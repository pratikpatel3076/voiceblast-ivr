const Campaign = require("../models/Campaign");
const User     = require("../models/User");
const axios    = require("axios");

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

function pickSimSentiment() {
  const roll = Math.random();
  if (roll < 0.45) return { sentiment: "positive", transcript: POS_TRANSCRIPTS[Math.floor(Math.random() * POS_TRANSCRIPTS.length)] };
  if (roll < 0.80) return { sentiment: "negative", transcript: NEG_TRANSCRIPTS[Math.floor(Math.random() * NEG_TRANSCRIPTS.length)] };
  return { sentiment: "neutral", transcript: NEU_TRANSCRIPTS[Math.floor(Math.random() * NEU_TRANSCRIPTS.length)] };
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

// ── Simulation engine ─────────────────────────────────────────────────────
async function runSimulation(campaignId) {
  const BATCH   = 12;
  const TICK_MS = 1500;

  const tick = async () => {
    const campaign = await Campaign.findById(campaignId);
    if (!campaign || campaign.status === "cancelled") return;

    const initiated = campaign.callLogs.filter(l => l.status === "initiated");
    if (initiated.length === 0) {
      await Campaign.findByIdAndUpdate(campaignId, { status: "completed", completedAt: new Date() });
      return;
    }

    const batch = initiated.slice(0, BATCH);
    for (const log of batch) {
      const status   = pickStatus();
      const duration = status === "answered" ? Math.floor(Math.random() * 14) + 8 : 0;
      const extra    = status === "answered"
        ? pickSimSentiment()
        : { sentiment: "no_response", transcript: null };
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: {
            "callLogs.$.status":     status,
            "callLogs.$.duration":   duration,
            "callLogs.$.updatedAt":  new Date(),
            "callLogs.$.sentiment":  extra.sentiment,
            "callLogs.$.transcript": extra.transcript,
        }}
      );
    }

    const updated   = await Campaign.findById(campaignId);
    const remaining = updated.callLogs.filter(l => l.status === "initiated").length;
    if (remaining > 0) setTimeout(tick, TICK_MS);
    else await Campaign.findByIdAndUpdate(campaignId, { status: "completed", completedAt: new Date() });
  };

  setTimeout(tick, 2000);
}

// ── MSG91 real calls ──────────────────────────────────────────────────────
async function runMSG91(campaignId, audioPublicUrl) {
  const authKey   = process.env.MSG91_AUTH_KEY;
  const senderId  = process.env.MSG91_SENDER_ID;
  const base      = process.env.SERVER_URL || "http://localhost:5000";

  const campaign = await Campaign.findById(campaignId);
  if (!campaign) return;

  for (const log of campaign.callLogs) {
    if ((await Campaign.findById(campaignId)).status === "cancelled") break;
    try {
      // MSG91 OBD API call
      const response = await axios.post(
        "https://api.msg91.com/api/v5/obd/call",
        {
          mobile:    log.phone.replace("+", ""),   // MSG91 expects 91XXXXXXXXXX format
          audio_url: audioPublicUrl,
          sender_id: senderId,
          callback_url: `${base}/api/campaigns/msg91-webhook/${campaignId}/${log._id}`,
        },
        {
          headers: {
            "authkey":      authKey,
            "Content-Type": "application/json",
          },
        }
      );

      const callId = response.data?.data?.call_id || null;
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.twilioSid": callId, "callLogs.$.status": "initiated" } }
      );

      // 300ms between calls to avoid rate limiting
      await new Promise(r => setTimeout(r, 300));
    } catch (err) {
      console.error("MSG91 call error:", err.response?.data || err.message);
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.status": "failed", "callLogs.$.updatedAt": new Date() } }
      );
    }
  }
}

// ── Twilio real calls (kept as fallback) ──────────────────────────────────
async function runTwilio(campaignId, audioPublicUrl) {
  const twilio = require("twilio");
  const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  const from   = process.env.TWILIO_PHONE_NUMBER;
  const base   = process.env.SERVER_URL || "http://localhost:5000";

  const campaign = await Campaign.findById(campaignId);
  if (!campaign) return;

  for (const log of campaign.callLogs) {
    if ((await Campaign.findById(campaignId)).status === "cancelled") break;
    try {
      const twimlUrl = `${base}/api/campaigns/twiml`
        + `?audio=${encodeURIComponent(audioPublicUrl)}`
        + `&campaignId=${campaignId}`
        + `&logId=${log._id}`;

      const call = await client.calls.create({
        url:  twimlUrl,
        to:   log.phone,
        from,
        statusCallbackMethod: "POST",
        statusCallback: `${base}/api/campaigns/webhook/${campaignId}/${log._id}`,
      });
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.twilioSid": call.sid, "callLogs.$.status": "initiated" } }
      );
      await new Promise(r => setTimeout(r, 300));
    } catch (err) {
      await Campaign.updateOne(
        { _id: campaignId, "callLogs._id": log._id },
        { $set: { "callLogs.$.status": "failed", "callLogs.$.updatedAt": new Date() } }
      );
    }
  }
}

// ── Main dispatcher ───────────────────────────────────────────────────────
async function launchCampaign(campaignId, audioPublicUrl) {
  const useMSG91 = !!(process.env.MSG91_AUTH_KEY && process.env.MSG91_SENDER_ID);
  const useTwilio = !!(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN  &&
    process.env.TWILIO_PHONE_NUMBER
  );

  const mode = useMSG91 ? "real" : useTwilio ? "real" : "simulation";
  await Campaign.findByIdAndUpdate(campaignId, {
    status: "running",
    launchedAt: new Date(),
    mode,
  });

  if (useMSG91) {
    runMSG91(campaignId, audioPublicUrl).catch(console.error);
  } else if (useTwilio) {
    runTwilio(campaignId, audioPublicUrl).catch(console.error);
  } else {
    runSimulation(campaignId).catch(console.error);
  }
}

module.exports = { launchCampaign };