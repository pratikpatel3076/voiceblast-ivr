// Protected campaign routes (mounted behind requireAdmin).
// The public Twilio routes live in telephony.js.
const fs       = require("fs");
const path     = require("path");
const mongoose = require("mongoose");
const router   = require("express").Router();
const Campaign = require("../models/Campaign");
const User     = require("../models/User");
const config   = require("../config");
const { launchCampaign, maskPhone } = require("../services/callingService");
const { getAppUser } = require("../services/appUser");
const { buildCampaignWorkbook, safeFilename } = require("../services/reportService");

// Indian mobile numbers → +91XXXXXXXXXX (null if not a valid mobile)
function normalisePhone(raw) {
  let p = String(raw).replace(/\D/g, "");
  if (String(raw).includes("+") && !(p.length === 12 && p.startsWith("91"))) return null;   // another country's number
  if (p.length === 12 && p.startsWith("91")) p = p.slice(2);
  else if (p.length === 11 && p.startsWith("0")) p = p.slice(1);
  if (p.length === 10 && /^[6-9]/.test(p)) return "+91" + p;
  return null;
}

// The campaign audio must be a file this server can serve to Twilio:
// an upload (/uploads/…) or a ready-made voice (/voices/…).
function resolveAudio(audioUrl) {
  const m = /^\/(uploads|voices)\/([A-Za-z0-9._-]+)$/.exec(String(audioUrl || ""));
  if (!m) return null;
  const dir = m[1] === "uploads" ? config.uploadDir : config.voiceLibraryDir;
  const file = path.join(dir, m[2]);
  return fs.existsSync(file) ? file : null;
}

function validId(req, res) {
  if (mongoose.isValidObjectId(req.params.id)) return true;
  res.status(404).json({ error: "Campaign not found" });
  return false;
}

// ── POST /api/campaigns: create + launch ─────────────────────────────────
router.post("/", async (req, res) => {
  try {
    const { audioUrl, audioFilename, contacts } = req.body;
    const name = String(req.body.name || "").trim().slice(0, 100);
    if (!name || !audioUrl || !contacts)
      return res.status(400).json({ error: "name, audioUrl, and contacts are required" });

    if (!resolveAudio(audioUrl))
      return res.status(400).json({ error: "The audio file was not found. Please upload it again or pick a ready-made voice." });

    const calling = config.callingStatus();
    if (!calling.ready)
      return res.status(400).json({ error: `Real calling is switched on but not set up correctly: ${calling.problems.join(" ")}` });

    const raw = Array.isArray(contacts) ? contacts.map(String) : String(contacts).split(/[\n,;]+/);
    const valid = [];
    const invalid = [];
    for (const entry of raw) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const normalised = normalisePhone(trimmed);
      if (normalised) valid.push(normalised);
      else invalid.push(trimmed);
    }
    const phones = [...new Set(valid)];
    const duplicates = valid.length - phones.length;

    if (phones.length === 0)
      return res.status(400).json({ error: "No valid Indian mobile numbers found.", invalid: invalid.slice(0, 5) });
    if (phones.length > config.maxContactsPerCampaign)
      return res.status(400).json({ error: `A campaign can have at most ${config.maxContactsPerCampaign} numbers. Split the list into smaller campaigns.` });

    // Deduct credits atomically: the balance check and the deduction are one
    // operation, so two launches at the same time can't overdraw.
    const owner = await getAppUser();
    const user = await User.findOneAndUpdate(
      { _id: owner._id, creditBalance: { $gte: phones.length } },
      { $inc: { creditBalance: -phones.length } },
      { returnDocument: "after" }
    );
    if (!user)
      return res.status(400).json({ error: `Insufficient credits. Need ${phones.length}, have ${owner.creditBalance}` });

    let campaign;
    try {
      campaign = await Campaign.create({
        userId: user._id,
        name,
        audioUrl,
        audioFilename: String(audioFilename || "audio").slice(0, 200),
        totalContacts: phones.length,
        creditsUsed:   phones.length,
        callLogs:      phones.map(phone => ({ phone, status: "initiated" })),
      });
    } catch (err) {
      await User.updateOne({ _id: user._id }, { $inc: { creditBalance: phones.length } });  // refund
      throw err;
    }

    try {
      await launchCampaign(campaign._id);
    } catch (err) {
      await Campaign.updateOne({ _id: campaign._id }, { status: "cancelled" });
      await User.updateOne({ _id: user._id }, { $inc: { creditBalance: phones.length } });
      return res.status(400).json({ error: err.message });
    }

    res.status(201).json({
      campaign: { _id: campaign._id, name, totalContacts: phones.length, status: "running", mode: calling.mode },
      skipped: { invalid: invalid.length, duplicates },
    });
  } catch (e) {
    console.error("Create campaign error:", e);
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns: list ──────────────────────────────────────────────
router.get("/", async (req, res) => {
  try {
    const campaigns = await Campaign.find().sort({ createdAt: -1 }).select("-callLogs");
    res.json({ campaigns });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns/:id: detail + live stats ──────────────────────────
router.get("/:id", async (req, res) => {
  if (!validId(req, res)) return;
  try {
    const campaign = await Campaign.findById(req.params.id);
    if (!campaign) return res.status(404).json({ error: "Campaign not found" });
    // stats cover every call; only the latest 100 logs are sent to keep it light
    const recent = campaign.callLogs.slice(-100);
    res.json({ campaign: { ...campaign.toJSON(), callLogs: recent } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns/:id/report: full CSV download ────────────────────
const csvCell = (v) => {
  let s = v === null || v === undefined ? "" : String(v).replace(/\r?\n/g, " ");
  if (/^[=+\-@\t]/.test(s)) s = `'${s}`;          // stop Excel treating it as a formula
  return /[",]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

router.get("/:id/report", async (req, res) => {
  if (!validId(req, res)) return;
  try {
    const campaign = await Campaign.findById(req.params.id);
    if (!campaign) return res.status(404).json({ error: "Campaign not found" });

    const rows = [["Phone", "Status", "Sentiment", "Transcript", "Duration(s)", "Called At", "Error", "Recording"].join(",")];
    for (const log of campaign.callLogs) {
      rows.push([
        maskPhone(log.phone), log.status, log.sentiment || "", log.transcript || "",
        log.duration, log.calledAt ? log.calledAt.toISOString() : "", log.error || "", log.recordingUrl || "",
      ].map(csvCell).join(","));
    }

    // Header values must be ASCII; non-English names go in filename*.
    const asciiName = campaign.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition",
      `attachment; filename="${asciiName}-report.csv"; filename*=UTF-8''${encodeURIComponent(`${campaign.name}-report.csv`)}`);
    res.send("\uFEFF" + rows.join("\r\n"));  // BOM so Excel reads Hindi text correctly
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── GET /api/campaigns/:id/report.xlsx: formatted Excel download ────────
router.get("/:id/report.xlsx", async (req, res) => {
  if (!validId(req, res)) return;
  try {
    const campaign = await Campaign.findById(req.params.id);
    if (!campaign) return res.status(404).json({ error: "Campaign not found" });

    const buffer = await buildCampaignWorkbook(campaign);
    const asciiName = safeFilename(campaign.name);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition",
      `attachment; filename="${asciiName}-report.xlsx"; filename*=UTF-8''${encodeURIComponent(`${campaign.name}-report.xlsx`)}`);
    res.send(buffer);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── DELETE /api/campaigns/:id: stop a running campaign ──────────────────
router.delete("/:id", async (req, res) => {
  if (!validId(req, res)) return;
  try {
    // Only a running/queued campaign can be stopped, and only once,
    // so the refund can't be paid twice.
    const campaign = await Campaign.findOneAndUpdate(
      { _id: req.params.id, status: { $in: ["running", "queued"] } },
      { $set: { status: "cancelled", completedAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!campaign) {
      const exists = await Campaign.exists({ _id: req.params.id });
      return res.status(exists ? 400 : 404).json({ error: exists ? "This campaign has already finished." : "Not found" });
    }

    // Refund only calls that were never dialled. Calls already handed to
    // Twilio (claimedAt set) will still report their own status.
    let refunded = 0;
    for (const l of campaign.callLogs) {
      if (l.status !== "initiated" || l.claimedAt || l.twilioSid) continue;
      const r = await Campaign.updateOne(
        { _id: campaign._id, callLogs: { $elemMatch: { _id: l._id, status: "initiated", claimedAt: { $exists: false }, twilioSid: { $exists: false } } } },
        { $set: { "callLogs.$.status": "cancelled", "callLogs.$.updatedAt": new Date() } }
      );
      refunded += r.modifiedCount;   // a call the dialler reached first is not refunded
    }
    if (refunded > 0) {
      const user = await getAppUser();
      await User.updateOne({ _id: user._id }, { $inc: { creditBalance: refunded } });
    }
    res.json({ refunded });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
module.exports.normalisePhone = normalisePhone;
