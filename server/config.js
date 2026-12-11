// Central place for env-driven settings, so every route agrees on
// which calling mode is active and whether it is ready to dial.
const path = require("path");

const bool = (v, dflt) => {
  if (v === undefined || v === "") return dflt;
  return ["1", "true", "yes", "on"].includes(String(v).toLowerCase());
};
const int = (v, dflt) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : dflt;
};

const isProduction = process.env.NODE_ENV === "production";

function publicBaseUrl() {
  return (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, "");
}

function twilioCredsPresent() {
  return !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER);
}

// CALL_PROVIDER=simulation|twilio. When unset, Twilio is used only if all
// three Twilio variables are present (the old auto-detect behaviour).
function callProvider() {
  const explicit = (process.env.CALL_PROVIDER || "").trim().toLowerCase();
  if (explicit === "twilio" || explicit === "simulation") return explicit;
  return twilioCredsPresent() ? "twilio" : "simulation";
}

// Returns { provider, mode, ready, problems[] }. Real calls are refused
// (instead of failing silently per number) while problems is non-empty.
function callingStatus() {
  const provider = callProvider();
  if (provider === "simulation") {
    return { provider, mode: "simulation", ready: true, problems: [] };
  }

  const problems = [];
  const sid = process.env.TWILIO_ACCOUNT_SID || "";
  const from = process.env.TWILIO_PHONE_NUMBER || "";
  if (!sid) problems.push("TWILIO_ACCOUNT_SID is not set.");
  else if (!/^AC[0-9a-fA-F]{32}$/.test(sid)) problems.push("TWILIO_ACCOUNT_SID should look like AC followed by 32 hex characters.");
  if (!process.env.TWILIO_AUTH_TOKEN) problems.push("TWILIO_AUTH_TOKEN is not set.");
  if (!from) problems.push("TWILIO_PHONE_NUMBER is not set.");
  else if (!/^\+\d{8,15}$/.test(from)) problems.push("TWILIO_PHONE_NUMBER must be in E.164 format, e.g. +14155550100.");

  const base = publicBaseUrl();
  let host = "";
  try { host = new URL(base).hostname; } catch { problems.push(`SERVER_URL "${base}" is not a valid URL.`); }
  if (host && (/^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.)/.test(host) || host === "::1")) {
    problems.push("SERVER_URL points at this computer. Twilio must reach it from the internet: use your deployed https URL (or an ngrok https URL while testing).");
  } else if (host && !base.startsWith("https://")) {
    problems.push("SERVER_URL should start with https:// so Twilio can fetch the call instructions and audio.");
  }

  return { provider, mode: "real", ready: problems.length === 0, problems };
}

const uploadDir = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, "uploads");

module.exports = {
  isProduction,
  publicBaseUrl,
  callProvider,
  callingStatus,
  uploadDir,
  voiceLibraryDir: path.join(__dirname, "voice-library"),
  clientDistDir: path.join(__dirname, "..", "client", "dist"),
  adminPassword: process.env.ADMIN_PASSWORD || "",
  sessionSecret: process.env.SESSION_SECRET || "",
  allowDemoTopup: bool(process.env.ALLOW_DEMO_TOPUP, true),
  maxAudioSeconds: int(process.env.MAX_AUDIO_SECONDS, 45),
  maxContactsPerCampaign: int(process.env.MAX_CONTACTS_PER_CAMPAIGN, 5000),
  recordResponses: bool(process.env.RECORD_RESPONSES, true),
  validateTwilioSignature: !bool(process.env.TWILIO_SKIP_SIGNATURE_CHECK, false),
  twilioCallIntervalMs: int(process.env.TWILIO_CALL_INTERVAL_MS, 1100),
  corsOrigins: (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",").map(s => s.trim()).filter(Boolean),
};
