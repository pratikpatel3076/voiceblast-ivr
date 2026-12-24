const Campaign = require("../models/Campaign");
const config   = require("../config");

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const maskPhone = (p = "") => p.replace(/^(\+?\d{4})\d+(\d{2})$/, "$1••••$2");

// Campaigns whose dispatcher is running in this process (avoids double-dialling
// when a campaign is resumed after a restart while it is already running).
const activeDispatchers = new Set();

// ── Status distribution for simulation ────────────────────────────────────
const SIM_DIST = [
  { status: "answered",  weight: 78 },
  { status: "busy",      weight: 12 },
  { status: "no_answer", weight: 7  },
  { status: "failed",    weight: 3  },
];

const POS_TRANSCRIPTS = [
  "Haan, mujhe interest hai. Aage baat karte hain.",
  "Yes I am interested, please call me back.",
  "Theek hai, please send more details.",
  "Haan bilkul, batao kya offer hai.",
  "Yes okay, I want to know more about this.",
  "Sure, sounds good to me.",
];
const NEG_TRANSCRIPTS = [
  "Nahi chahiye, please mujhe call mat karo.",
  "Not interested, remove my number.",
  "No thank you, I don't want this.",
  "Mujhe nahi chahiye yeh service.",
  "Please don't call again, I am busy.",
  "No, not interested at all.",
];
const NEU_TRANSCRIPTS = [
  "Hello? Kaun bol raha hai?",
  "Haan bolo.",
  "Okay.",
  "Hmm.",
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function pickSimSentiment() {
  const roll = Math.random();
  if (roll < 0.45) return { sentiment: "positive", transcript: pick(POS_TRANSCRIPTS) };
  if (roll < 0.80) return { sentiment: "negative", transcript: pick(NEG_TRANSCRIPTS) };
  return { sentiment: "neutral", transcript: pick(NEU_TRANSCRIPTS) };
}

function pickStatus() {
  const roll = Math.random() * 100;
  let acc = 0;
  for (const { status, weight } of SIM_DIST) {
    acc += weight;
    if (roll < acc) return status;
  }
  return "failed";
}

// ── Shared helpers ────────────────────────────────────────────────────────
function setLog(campaignId, logId, fields) {
  const $set = {};
  for (const [k, v] of Object.entries(fields)) $set[`callLogs.$.${k}`] = v;
  return Campaign.updateOne({ _id: campaignId, "callLogs._id": logId }, { $set });
}

// Marks a running campaign completed once no call is still pending.
// Atomic, so concurrent webhooks can't race each other.
function completeIfDone(campaignId) {
  return Campaign.updateOne(
    { _id: campaignId, status: "running", "callLogs.status": { $ne: "initiated" } },
    { $set: { status: "completed", completedAt: new Date() } }
  );
}

function publicAudioUrl(audioUrl) {
  return /^https?:\/\//.test(audioUrl) ? audioUrl : `${config.publicBaseUrl()}${audioUrl}`;
}

// ── Simulation engine ─────────────────────────────────────────────────────
async function runSimulation(campaignId) {
  const BATCH   = 12;
  const TICK_MS = 1500;
  await sleep(2000);

  for (;;) {
    const campaign = await Campaign.findById(campaignId).select("status callLogs._id callLogs.status");
    if (!campaign || campaign.status !== "running") return;

    const batch = campaign.callLogs.filter(l => l.status === "initiated").slice(0, BATCH);
    if (batch.length === 0) break;

    for (const log of batch) {
      const status   = pickStatus();
      const duration = status === "answered" ? Math.floor(Math.random() * 14) + 8 : 0;
      const extra    = status === "answered"
        ? pickSimSentiment()
        : { sentiment: "no_response", transcript: null };
      await Campaign.updateOne(
        { _id: campaignId, callLogs: { $elemMatch: { _id: log._id, status: "initiated" } } },
        { $set: {
            "callLogs.$.status":     status,
            "callLogs.$.duration":   duration,
            "callLogs.$.updatedAt":  new Date(),
            "callLogs.$.sentiment":  extra.sentiment,
            "callLogs.$.transcript": extra.transcript,
        }}
      );
    }
    await sleep(TICK_MS);
  }
  await completeIfDone(campaignId);
}

// ── Twilio real calls ─────────────────────────────────────────────────────
let twilioClient = null;
function getTwilioClient() {
  if (!twilioClient) {
    const twilio = require("twilio");
    twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  }
  return twilioClient;
}

function describeTwilioError(err) {
  const hints = {
    20003: "Twilio rejected the Account SID / Auth Token.",
    21211: "The phone number is not a valid number.",
    21214: "The phone number cannot be reached.",
    21215: "Calls to India are disabled in Twilio's Voice Geographic Permissions.",
    21210: "TWILIO_PHONE_NUMBER is not a number owned by (or verified on) this Twilio account.",
    21212: "TWILIO_PHONE_NUMBER is not a valid caller ID.",
    21219: "Trial accounts can only call verified numbers. Verify this number in the Twilio console or upgrade the account.",
    20429: "Twilio rate limit hit. Increase TWILIO_CALL_INTERVAL_MS.",
  };
  const code = err && err.code;
  const base = `${code ? `Twilio ${code}: ` : ""}${(err && err.message) || "Unknown error"}`;
  return (hints[code] ? `${hints[code]} (${base})` : base).slice(0, 400);
}

async function runTwilio(campaignId) {
  const client = getTwilioClient();
  const from   = process.env.TWILIO_PHONE_NUMBER;
  const base   = config.publicBaseUrl();

  const campaign = await Campaign.findById(campaignId).select("status callLogs._id callLogs.phone callLogs.status callLogs.twilioSid");
  if (!campaign) return;

  for (const log of campaign.callLogs) {
    if (log.status !== "initiated" || log.twilioSid) continue;   // already dialled (e.g. resumed after restart)
    const fresh = await Campaign.findById(campaignId).select("status");
    if (!fresh || fresh.status !== "running") break;

    // Claim the number first: during a redeploy two servers dispatch the same
    // campaign, and only one of them may place this call.
    const claim = await Campaign.updateOne(
      { _id: campaignId, callLogs: { $elemMatch: { _id: log._id, status: "initiated", claimedAt: { $exists: false } } } },
      { $set: { "callLogs.$.claimedAt": new Date() } }
    );
    if (!claim.modifiedCount) continue;

    try {
      const call = await client.calls.create({
        to:   log.phone,
        from,
        url:    `${base}/api/campaigns/twiml/${campaignId}/${log._id}`,
        method: "POST",
        statusCallback:       `${base}/api/campaigns/webhook/${campaignId}/${log._id}`,
        statusCallbackMethod: "POST",
        statusCallbackEvent:  ["completed"],
        timeout: 30,
      });
      await setLog(campaignId, log._id, { twilioSid: call.sid, calledAt: new Date() });
    } catch (err) {
      const msg = describeTwilioError(err);
      console.error(`[twilio] call to ${maskPhone(log.phone)} failed: ${msg}`);
      await setLog(campaignId, log._id, { status: "failed", error: msg, sentiment: "no_response", updatedAt: new Date() });
      if (err && err.code === 20003) {
        // bad credentials: every remaining call would fail the same way
        await failRemaining(campaignId, msg);
        break;
      }
    }
    await sleep(config.twilioCallIntervalMs);
  }
  await completeIfDone(campaignId);
}

async function failRemaining(campaignId, reason) {
  const c = await Campaign.findById(campaignId).select("callLogs._id callLogs.status callLogs.twilioSid");
  if (!c) return;
  for (const l of c.callLogs) {
    if (l.status === "initiated" && !l.twilioSid) {
      await setLog(campaignId, l._id, { status: "failed", error: reason, sentiment: "no_response", updatedAt: new Date() });
    }
  }
}

// Twilio CallStatus → our status. A completed call with 0 seconds talk time
// still counts as answered (Twilio only reports "completed" after a pickup).
const TWILIO_STATUS_MAP = {
  completed:   "answered",
  busy:        "busy",
  "no-answer": "no_answer",
  failed:      "failed",
  canceled:    "failed",
};
const TWILIO_FINAL = new Set(Object.keys(TWILIO_STATUS_MAP));

async function applyTwilioStatus(campaignId, logId, callStatus, durationSec) {
  const status = TWILIO_STATUS_MAP[callStatus];
  if (!status) return false;                 // non-final status (ringing, in-progress, …)
  const fields = { status, duration: parseInt(durationSec, 10) || 0, updatedAt: new Date() };
  if (status !== "answered") fields.sentiment = "no_response";
  await setLog(campaignId, logId, fields);
  await completeIfDone(campaignId);
  return true;
}

// If status webhooks never arrive (wrong SERVER_URL, server was down, …)
// ask Twilio directly for calls that have been pending for a while.
async function reconcileTwilioCalls() {
  const cutoff = Date.now() - 3 * 60 * 1000;
  const giveUp = Date.now() - 60 * 60 * 1000;
  const campaigns = await Campaign.find({ status: "running", mode: "real" })
    .select("callLogs._id callLogs.status callLogs.twilioSid callLogs.calledAt callLogs.claimedAt");
  for (const c of campaigns) {
    for (const l of c.callLogs) {
      if (l.status === "initiated" && !l.twilioSid && l.claimedAt && l.claimedAt.getTime() < giveUp) {
        // the server stopped while placing this call; never redial it blindly
        await setLog(c._id, l._id, { status: "failed", error: "The server restarted while this call was being placed.", sentiment: "no_response", updatedAt: new Date() });
        continue;
      }
      if (l.status !== "initiated" || !l.twilioSid || !l.calledAt || l.calledAt.getTime() > cutoff) continue;
      try {
        const call = await getTwilioClient().calls(l.twilioSid).fetch();
        if (TWILIO_FINAL.has(call.status)) await applyTwilioStatus(c._id, l._id, call.status, call.duration);
        else if (l.calledAt.getTime() < giveUp) {
          await setLog(c._id, l._id, { status: "failed", error: `No final status from Twilio after 1 hour (last: ${call.status}).`, sentiment: "no_response", updatedAt: new Date() });
        }
      } catch (err) {
        console.error(`[twilio] status check for ${l.twilioSid} failed: ${describeTwilioError(err)}`);
      }
    }
    await completeIfDone(c._id);
  }
}

// ── Main dispatcher ───────────────────────────────────────────────────────
function dispatch(campaignId, mode) {
  const id = String(campaignId);
  if (activeDispatchers.has(id)) return;
  activeDispatchers.add(id);
  const run = mode === "real" ? runTwilio : runSimulation;
  run(id)
    .catch(err => console.error(`[calling] campaign ${id} dispatcher crashed:`, err))
    .finally(() => activeDispatchers.delete(id));
}

async function launchCampaign(campaignId) {
  const { mode, ready, problems } = config.callingStatus();
  if (!ready) throw new Error(`Calling is not configured: ${problems.join(" ")}`);
  await Campaign.findByIdAndUpdate(campaignId, { status: "running", launchedAt: new Date(), mode });
  dispatch(campaignId, mode);
}

// On boot: continue campaigns that were running when the server stopped,
// instead of leaving them "running" forever.
async function resumeRunningCampaigns() {
  const { mode, ready } = config.callingStatus();
  const running = await Campaign.find({ status: "running" }).select("_id mode name");
  for (const c of running) {
    if (c.mode === "simulation") {
      dispatch(c._id, "simulation");
    } else if (mode === "real" && ready) {
      dispatch(c._id, "real");
    } else {
      await failRemaining(c._id, "Server restarted and real calling is no longer configured.");
      await completeIfDone(c._id);
    }
  }
  if (running.length) console.log(`[calling] resumed ${running.length} running campaign(s)`);
}

let reconcileTimer = null;
function startBackgroundJobs() {
  if (config.callingStatus().mode === "real" && !reconcileTimer) {
    reconcileTimer = setInterval(() => reconcileTwilioCalls().catch(e => console.error("[twilio] reconcile:", e.message)), 60 * 1000);
    reconcileTimer.unref();
  }
}

module.exports = {
  launchCampaign,
  resumeRunningCampaigns,
  startBackgroundJobs,
  applyTwilioStatus,
  completeIfDone,
  publicAudioUrl,
  maskPhone,
  activeDispatchers,
};
