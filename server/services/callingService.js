const Campaign = require("../models/Campaign");
const User     = require("../models/User");

// ── Status distribution for simulation ────────────────────────────────────
const SIM_DIST = [
  { status: "answered",  weight: 78 },
  { status: "busy",      weight: 12 },
  { status: "no_answer", weight: 7  },
  { status: "failed",    weight: 3  },
];

const SIP_CAUSE = {
  answered:  "200 OK",
  busy:      "486 Busy Here",
  no_answer: "480 No Answer",
  failed:    "408 Request Timeout",
};

const MAX_RETRIES = 2;

function pickStatus() {
  const roll = Math.random() * 100;
  let acc = 0;
  for (const { status, weight } of SIM_DIST) {
    acc += weight;
    if (roll < acc) return status;
  }
  return "failed";
}

// ── Credit settlement: bill only answered calls ───────────────────────────
// On launch the full total is reserved. On completion/cancel we refund every
// non-answered call, so the net charge equals the number of answered calls.
async function settleCampaign(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign) return;

  const answered = campaign.callLogs.filter(l => l.status === "answered").length;
  const billable = answered;
  const refund   = Math.max(0, campaign.totalContacts - billable);

  if (refund > 0) {
    await User.findByIdAndUpdate(campaign.userId, { $inc: { creditBalance: refund } });
  }
  await Campaign.findByIdAndUpdate(campaignId, { creditsUsed: billable });
}

async function finalize(campaignId) {
  await settleCampaign(campaignId);
  await Campaign.findByIdAndUpdate(campaignId, { status: "completed", completedAt: new Date() });
}

// ── Simulation engine (pause / resume / speed aware) ──────────────────────
async function runSimulation(campaignId) {
  const BASE_TICK_MS = 1500;
  const BATCH        = 12;
  const CHECK_MS     = 600;

  const tick = async () => {
    let campaign = await Campaign.findById(campaignId);
    if (!campaign || campaign.status === "cancelled") return;

    // While paused, keep checking quickly so resume reacts fast.
    if (campaign.paused) {
      return setTimeout(tick, CHECK_MS);
    }

    const tickMs = Math.max(200, BASE_TICK_MS / (campaign.speed || 1));

    const pending = campaign.callLogs.filter(l => l.status === "initiated");
    if (pending.length === 0) {
      await finalize(campaignId);
      return;
    }

    const batch = pending.slice(0, BATCH);
    for (const log of batch) {
      const status = pickStatus();

      if (status === "busy" && log.retries < MAX_RETRIES) {
        // Retry busy numbers up to MAX_RETRIES times before giving up.
        await Campaign.updateOne(
          { _id: campaignId, "callLogs._id": log._id },
          { $set: {
              "callLogs.$.status": "initiated",
              "callLogs.$.retries": log.retries + 1,
              "callLogs.$.sipCause": SIP_CAUSE.busy,
              "callLogs.$.updatedAt": new Date(),
            } }
        );
        continue;
      }

      const duration = status === "answered" ? Math.floor(Math.random() * 14) + 8 : 0;
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: {
            "callLogs.$.status": status,
            "callLogs.$.duration": duration,
            "callLogs.$.sipCause": SIP_CAUSE[status],
            "callLogs.$.updatedAt": new Date(),
          } }
      );
    }

    campaign = await Campaign.findById(campaignId);
    const remaining = campaign.callLogs.filter(l => l.status === "initiated").length;
    if (remaining > 0) {
      setTimeout(tick, tickMs);
    } else {
      await finalize(campaignId);
    }
  };

  setTimeout(tick, 2000);
}

// ── Twilio real calls ─────────────────────────────────────────────────────
async function runTwilio(campaignId, audioPublicUrl) {
  const twilio = require("twilio");
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const from   = process.env.TWILIO_PHONE_NUMBER;

  const campaign = await Campaign.findById(campaignId);
  if (!campaign) return;

  for (const log of campaign.callLogs) {
    if (campaign.status === "cancelled") break;
    try {
      const call = await client.calls.create({
        url:  `${process.env.SERVER_URL}/api/campaigns/twiml?audio=${encodeURIComponent(audioPublicUrl)}`,
        to:   log.phone,
        from,
        statusCallbackMethod: "POST",
        statusCallback: `${process.env.SERVER_URL}/api/campaigns/webhook/${campaignId}/${log._id}`,
      });
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.twilioSid": call.sid, "callLogs.$.status": "initiated" } }
      );
      await new Promise(r => setTimeout(r, 300));
    } catch (err) {
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.status": "failed", "callLogs.$.sipCause": SIP_CAUSE.failed, "callLogs.$.updatedAt": new Date() } }
      );
    }
  }
}

// ── Instant complete: fast-forward remaining sim calls ────────────────────
async function instantComplete(campaignId) {
  const campaign = await Campaign.findById(campaignId);
  if (!campaign || campaign.mode === "real") return;

  const q = [];
  campaign.callLogs.forEach(log => {
    if (log.status === "initiated") {
      const final = Math.random() < 0.82 ? "answered" : "no_answer";
      const duration = final === "answered" ? Math.floor(Math.random() * 14) + 8 : 0;
      q.push(Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.status": final, "callLogs.$.duration": duration, "callLogs.$.sipCause": SIP_CAUSE[final], "callLogs.$.updatedAt": new Date() } }
      ));
    }
  });
  await Promise.all(q);
  await finalize(campaignId);
}

// ── Main dispatcher ───────────────────────────────────────────────────────
async function launchCampaign(campaignId, audioPublicUrl) {
  const useTwilio = !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN  &&
    process.env.TWILIO_PHONE_NUMBER
  );

  await Campaign.findByIdAndUpdate(campaignId, { status: "running", launchedAt: new Date(), mode: useTwilio ? "real" : "simulation" });

  if (useTwilio) {
    runTwilio(campaignId, audioPublicUrl).catch(console.error);
  } else {
    runSimulation(campaignId).catch(console.error);
  }
}

module.exports = { launchCampaign, settleCampaign, instantComplete };
