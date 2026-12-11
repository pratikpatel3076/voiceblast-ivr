// Routes Twilio calls during a live call. They are PUBLIC on purpose
// (Twilio can't log in), so instead of a password they check Twilio's
// X-Twilio-Signature header. Never put requireAdmin on these.
const router   = require("express").Router();
const mongoose = require("mongoose");
const Campaign = require("../models/Campaign");
const config   = require("../config");
const { applyTwilioStatus, publicAudioUrl } = require("../services/callingService");
const { classifySentiment } = require("../services/sentiment");

const xml = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const sendTwiml = (res, body) => res.type("text/xml").send(`<?xml version="1.0" encoding="UTF-8"?>\n<Response>${body}</Response>`);
const validIds = (req) => mongoose.isValidObjectId(req.params.campaignId) && mongoose.isValidObjectId(req.params.logId);

function verifyTwilio(req, res, next) {
  if (!config.validateTwilioSignature || config.callingStatus().mode !== "real") return next();
  const twilio = require("twilio");
  const url = `${config.publicBaseUrl()}${req.originalUrl}`;
  const ok = twilio.validateRequest(
    process.env.TWILIO_AUTH_TOKEN,
    req.get("X-Twilio-Signature") || "",
    url,
    req.method === "POST" ? req.body : {}
  );
  if (ok) return next();
  console.warn(`[twilio] rejected unsigned/invalid request to ${req.originalUrl}. If SERVER_URL is not exactly your public URL, fix it (or set TWILIO_SKIP_SIGNATURE_CHECK=true while debugging).`);
  res.sendStatus(403);
}

// ── TwiML: play the campaign audio, then record the student's reply ───────
// Twilio fetches this with POST by default; GET is accepted too.
router.all("/twiml/:campaignId/:logId", verifyTwilio, async (req, res) => {
  try {
    if (!validIds(req)) return sendTwiml(res, "<Hangup/>");
    const campaign = await Campaign.findById(req.params.campaignId).select("audioUrl status");
    if (!campaign || campaign.status === "cancelled") return sendTwiml(res, "<Hangup/>");

    const base  = config.publicBaseUrl();
    const ids   = `${req.params.campaignId}/${req.params.logId}`;
    const audio = publicAudioUrl(campaign.audioUrl);

    let body = `<Play>${xml(audio)}</Play>`;
    if (config.recordResponses) {
      body += `<Record maxLength="15" timeout="5" playBeep="true" trim="trim-silence"`
        + ` transcribe="true" transcribeCallback="${xml(`${base}/api/campaigns/transcription/${ids}`)}"`
        + ` action="${xml(`${base}/api/campaigns/recorded/${ids}`)}" method="POST"/>`
        + `<Say>Thank you. Goodbye.</Say>`;
    }
    sendTwiml(res, body);
  } catch (e) {
    console.error("TwiML error:", e.message);
    sendTwiml(res, "<Hangup/>");
  }
});

// ── Recording finished (fires right after the reply is recorded) ──────────
router.post("/recorded/:campaignId/:logId", verifyTwilio, async (req, res) => {
  try {
    if (validIds(req) && req.body.RecordingUrl) {
      await Campaign.updateOne(
        { _id: req.params.campaignId, "callLogs._id": req.params.logId },
        { $set: { "callLogs.$.recordingUrl": req.body.RecordingUrl, "callLogs.$.updatedAt": new Date() } }
      );
    }
  } catch (e) {
    console.error("Recording webhook error:", e.message);
  }
  sendTwiml(res, "<Say>Thank you. Goodbye.</Say><Hangup/>");
});

// ── Transcription (arrives ~30–60s after the call ends; English only) ─────
router.post("/transcription/:campaignId/:logId", verifyTwilio, async (req, res) => {
  try {
    if (!validIds(req)) return res.sendStatus(404);
    const { TranscriptionText, TranscriptionStatus, RecordingUrl } = req.body;
    const text = TranscriptionStatus === "failed" ? "" : (TranscriptionText || "");
    const $set = {
      "callLogs.$.transcript": text,
      "callLogs.$.sentiment":  classifySentiment(text),
      "callLogs.$.updatedAt":  new Date(),
    };
    if (RecordingUrl) $set["callLogs.$.recordingUrl"] = RecordingUrl;
    await Campaign.updateOne({ _id: req.params.campaignId, "callLogs._id": req.params.logId }, { $set });
    res.sendStatus(200);
  } catch (e) {
    console.error("Transcription webhook error:", e.message);
    res.sendStatus(500);
  }
});

// ── Call status (fires when each call ends) ───────────────────────────────
router.post("/webhook/:campaignId/:logId", verifyTwilio, async (req, res) => {
  try {
    if (!validIds(req)) return res.sendStatus(404);
    await applyTwilioStatus(req.params.campaignId, req.params.logId, req.body.CallStatus, req.body.CallDuration);
    res.sendStatus(200);
  } catch (e) {
    console.error("Status webhook error:", e.message);
    res.sendStatus(500);
  }
});

module.exports = router;
