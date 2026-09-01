const router   = require("express").Router();
const auth     = require("../middleware/auth");
const Campaign = require("../models/Campaign");
const User     = require("../models/User");
const { launchCampaign, settleCampaign, instantComplete } = require("../services/callingService");
const { parse } = require("csv-parse/sync");

// ── TwiML endpoint (public — Twilio fetches this) ─────────────────────────
router.get("/twiml", (req, res) => {
  const audio = req.query.audio || "";
  res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Play>${audio}</Play>
</Response>`);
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
      { $set: { "callLogs.$.status": status, "callLogs.$.duration": duration, "callLogs.$.sipCause": { answered:"200 OK", busy:"486 Busy Here", no_answer:"480 No Answer", failed:"408 Request Timeout" }[status], "callLogs.$.updatedAt": new Date() } }
    );

    const campaign = await Campaign.findById(req.params.campaignId);
    if (campaign) {
      const remaining = campaign.callLogs.filter(l => l.status === "initiated").length;
      if (remaining === 0) {
        await settleCampaign(req.params.campaignId);
        await Campaign.findByIdAndUpdate(req.params.campaignId, { status: "completed", completedAt: new Date() });
      }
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

    // Parse contacts — accept array or CSV string
    let phones = [];
    if (Array.isArray(contacts)) {
      phones = contacts.map(p => p.trim()).filter(Boolean);
    } else {
      // Raw CSV or newline-separated
      const lines = String(contacts).split(/[\n,]+/).map(l => l.trim()).filter(Boolean);
      phones = lines;
    }

    if (phones.length === 0)
      return res.status(400).json({ error: "No valid phone numbers found" });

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

    const rows = ["Phone,Status,Duration(s),SIP Cause,Retries,Called At"];
    for (const log of campaign.callLogs) {
      const masked = log.phone.replace(/(\d{2})\d{6}(\d{2})/, "$1XXXXXX$2");
      rows.push(`${masked},${log.status},${log.duration},${log.sipCause || ""},${log.retries || 0},${log.calledAt?.toISOString() || ""}`);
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

    const answered = campaign.callLogs.filter(l => l.status === "answered").length;
    const refund   = Math.max(0, campaign.totalContacts - answered);

    await Campaign.findByIdAndUpdate(req.params.id, { status: "cancelled", paused: false, creditsUsed: answered });
    if (refund > 0)
      await User.findByIdAndUpdate(req.user._id, { $inc: { creditBalance: refund } });

    res.json({ refunded: refund });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── POST /api/campaigns/:id/pause ────────────────────────────────────────
router.post("/:id/pause", auth, async (req, res) => {
  try {
    const c = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!c) return res.status(404).json({ error: "Not found" });
    await c.updateOne({ paused: true });
    res.json({ paused: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/campaigns/:id/resume ───────────────────────────────────────
router.post("/:id/resume", auth, async (req, res) => {
  try {
    const c = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!c) return res.status(404).json({ error: "Not found" });
    await c.updateOne({ paused: false });
    res.json({ paused: false });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/campaigns/:id/speed ────────────────────────────────────────
router.post("/:id/speed", auth, async (req, res) => {
  try {
    const c = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!c) return res.status(404).json({ error: "Not found" });
    const speed = Math.min(4, Math.max(1, parseInt(req.body.speed) || 1));
    await c.updateOne({ speed });
    res.json({ speed });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── POST /api/campaigns/:id/instant ──────────────────────────────────────
router.post("/:id/instant", auth, async (req, res) => {
  try {
    const c = await Campaign.findOne({ _id: req.params.id, userId: req.user._id });
    if (!c) return res.status(404).json({ error: "Not found" });
    if (c.mode === "real") return res.status(400).json({ error: "Instant complete only works in simulation mode" });
    await instantComplete(req.params.id);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
