const router   = require("express").Router();
const auth     = require("../middleware/auth");
const Campaign = require("../models/Campaign");
const User     = require("../models/User");
const { launchCampaign } = require("../services/callingService");

// ── Sentiment classifier ──────────────────────────────────────────────────
const POSITIVE_KEYWORDS = [
  "yes","haan","ha","interested","interest","theek","okay","ok","sure",
  "bilkul","chahiye","batao","details","send","call back","callback","zaroor",
  "accha","bolo","sunna","sunraha","sunrahi","agree","approved","good"
];
const NEGATIVE_KEYWORDS = [
  "no","nahi","na","nope","not interested","remove","stop","don't call",
  "mat karo","band karo","busy","later","baad mein","nahi chahiye",
  "disturb","spam","block","wrong number","galat"
];

function classifySentiment(transcript) {
  if (!transcript) return "no_response";
  const t = transcript.toLowerCase();
  const posScore = POSITIVE_KEYWORDS.filter(k => t.includes(k)).length;
  const negScore = NEGATIVE_KEYWORDS.filter(k => t.includes(k)).length;
  if (posScore === 0 && negScore === 0) return "neutral";
  if (negScore > posScore) return "negative";
  if (posScore > negScore) return "positive";
  return "neutral";
}

// ── TwiML endpoint — plays audio THEN records response ────────────────────
router.get("/twiml", (req, res) => {
  const audio      = req.query.audio      || "";
  const campaignId = req.query.campaignId || "";
  const logId      = req.query.logId      || "";
  const base       = process.env.SERVER_URL || "http://localhost:5000";

  res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Play>${audio}</Play>
  <Record maxLength="10"
          playBeep="false"
          transcribe="true"
          transcribeCallback="${base}/api/campaigns/transcription/${campaignId}/${logId}"
          action="${base}/api/campaigns/recorded/${campaignId}/${logId}" />
</Response>`);
});

// ── Recording action webhook (fires immediately when recording ends) ───────
router.post("/recorded/:campaignId/:logId", async (req, res) => {
  // Twilio sends RecordingUrl here — we just acknowledge
  // Actual transcript arrives separately at /transcription
  res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?><Response></Response>`);
});

// ── Transcription webhook (fires ~30–60s after call ends) ─────────────────
router.post("/transcription/:campaignId/:logId", async (req, res) => {
  try {
    const { TranscriptionText, RecordingUrl } = req.body;
    const sentiment = classifySentiment(TranscriptionText);

    await Campaign.updateOne(
      { _id: req.params.campaignId, "callLogs._id": req.params.logId },
      { $set: {
          "callLogs.$.transcript":   TranscriptionText || "",
          "callLogs.$.recordingUrl": RecordingUrl      || "",
          "callLogs.$.sentiment":    sentiment,
          "callLogs.$.updatedAt":    new Date(),
      }}
    );
    res.sendStatus(200);
  } catch (e) {
    console.error("Transcription webhook error:", e.message);
    res.sendStatus(500);
  }
});

// ── MSG91 status webhook ───────────────────────────────────────────────────
router.post("/msg91-webhook/:campaignId/:logId", async (req, res) => {
  try {
    const { status, duration } = req.body;

    // MSG91 status values → our internal status
    const statusMap = {
      "ANSWER":    "answered",
      "BUSY":      "busy",
      "NOANSWER":  "no_answer",
      "FAILED":    "failed",
      "CANCEL":    "failed",
      "CONGESTION":"failed",
    };

    const mapped   = statusMap[String(status).toUpperCase()] || "failed";
    const dur      = parseInt(duration) || 0;

    await Campaign.updateOne(
      { _id: req.params.campaignId, "callLogs._id": req.params.logId },
      { $set: {
          "callLogs.$.status":    mapped,
          "callLogs.$.duration":  dur,
          "callLogs.$.updatedAt": new Date(),
          "callLogs.$.sentiment": mapped !== "answered" ? "no_response" : undefined,
      }}
    );

    const campaign = await Campaign.findById(req.params.campaignId);
    if (campaign) {
      const remaining = campaign.callLogs.filter(l => l.status === "initiated").length;
      if (remaining === 0)
        await Campaign.findByIdAndUpdate(req.params.campaignId, {
          status: "completed",
          completedAt: new Date(),
        });
    }
    res.sendStatus(200);
  } catch (e) {
    console.error("MSG91 webhook error:", e.message);
    res.sendStatus(500);
  }
});

// ── Twilio status webhook ─────────────────────────────────────────────────
router.post("/webhook/:campaignId/:logId", async (req, res) => {
  try {
    const { CallStatus, CallDuration } = req.body;
    const statusMap = {
      completed:   "answered",
      busy:        "busy",
      "no-answer": "no_answer",
      failed:      "failed",
      canceled:    "failed",
    };
    const status   = statusMap[CallStatus] || "failed";
    const duration = parseInt(CallDuration) || 0;

    await Campaign.updateOne(
      { _id: req.params.campaignId, "callLogs._id": req.params.logId },
      { $set: { "callLogs.$.status": status, "callLogs.$.duration": duration, "callLogs.$.updatedAt": new Date() } }
    );

    const campaign = await Campaign.findById(req.params.campaignId);
    if (campaign) {
      const remaining = campaign.callLogs.filter(l => l.status === "initiated").length;
      if (remaining === 0)
        await Campaign.findByIdAndUpdate(req.params.campaignId, { status: "completed", completedAt: new Date() });
    }
    res.sendStatus(200);
  } catch (e) {
    res.sendStatus(500);
  }
});

// ── POST /api/campaigns — create + launch ─────────────────────────────────
router.post("/", auth, async (req, res) => {
  try {
    const { name, audioUrl, audioFilename, contacts } = req.body;
    // contacts = array of phone strings OR raw CSV text
    if (!name || !audioUrl || !contacts)
      return res.status(400).json({ error: "name, audioUrl, and contacts are required" });

    function normalisePhone(raw) {
      let p = String(raw).replace(/\D/g, "");
      if (p.startsWith("91") && p.length === 12) p = p.slice(2);
      if (p.length === 10 && /^[6-9]/.test(p)) return "+91" + p;
      return null;
    }

    let phones = [];
    const raw = Array.isArray(contacts)
      ? contacts.map(String)
      : String(contacts).split(/[\n,]+/);

    const invalid = [];
    for (const entry of raw) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const normalised = normalisePhone(trimmed);
      if (normalised) phones.push(normalised);
      else if (trimmed.length > 3) invalid.push(trimmed);
    }

    if (phones.length === 0)
      return res.status(400).json({
        error: "No valid Indian mobile numbers found.",
        invalid: invalid.slice(0, 5),
      });

    // Remove duplicates
    phones = [...new Set(phones)];

    const user = await User.findById(req.user._id);
    if (user.creditBalance < phones.length)
      return res.status(400).json({ error: `Insufficient credits. Need ${phones.length}, have ${user.creditBalance}` });

    // Deduct credits
    await User.findByIdAndUpdate(req.user._id, { $inc: { creditBalance: -phones.length } });

    // Build call log entries
    const callLogs = phones.map(phone => ({ phone, status: "initiated" }));

    const campaign = await Campaign.create({
      userId: req.user._id,
      name,
      audioUrl,
      audioFilename: audioFilename || "audio.mp3",
      totalContacts: phones.length,
      creditsUsed:   phones.length,
      callLogs,
    });

    // Fire launch (non-blocking)
    const audioPublicUrl = audioUrl.startsWith("http")
      ? audioUrl
      : `${process.env.SERVER_URL || "http://localhost:5000"}${audioUrl}`;

    launchCampaign(campaign._id.toString(), audioPublicUrl).catch(console.error);

    res.status(201).json({ campaign: { _id: campaign._id, name, totalContacts: phones.length, status: "running" } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns — list user campaigns ──────────────────────────────
router.get("/", auth, async (req, res) => {
  try {
    const campaigns = await Campaign.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .select("-callLogs");
    res.json({ campaigns });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns/:id — detail + live stats ──────────────────────────
router.get("/:id", auth, async (req, res) => {
  try {
    const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!campaign) return res.status(404).json({ error: "Campaign not found" });

    // Return stats + last 100 call logs (avoid huge payload)
    const recent = campaign.callLogs.slice(-100);
    res.json({ campaign: { ...campaign.toJSON(), callLogs: recent } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns/:id/report — full CSV download ────────────────────
router.get("/:id/report", auth, async (req, res) => {
  try {
    const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!campaign) return res.status(404).json({ error: "Campaign not found" });

    const rows = ["Phone,Status,Sentiment,Transcript,Duration(s),Called At"];
    for (const log of campaign.callLogs) {
      const masked     = log.phone.replace(/(\d{2})\d{6}(\d{2})/, "$1XXXXXX$2");
      const transcript = (log.transcript || "").replace(/,/g, ";").replace(/\n/g, " ");
      rows.push(`${masked},${log.status},${log.sentiment || ""},${transcript},${log.duration},${log.calledAt?.toISOString() || ""}`);
    }

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename="${campaign.name}-report.csv"`);
    res.send(rows.join("\n"));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── DELETE /api/campaigns/:id — cancel ───────────────────────────────────
router.delete("/:id", auth, async (req, res) => {
  try {
    const campaign = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!campaign) return res.status(404).json({ error: "Not found" });

    const unprocessed = campaign.callLogs.filter(l => l.status === "initiated").length;
    await Campaign.findByIdAndUpdate(req.params.id, { status: "cancelled" });
    // Refund unused credits
    if (unprocessed > 0)
      await User.findByIdAndUpdate(req.user._id, { $inc: { creditBalance: unprocessed } });

    res.json({ refunded: unprocessed });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
