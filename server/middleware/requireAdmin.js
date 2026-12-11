// Single shared password for the panel (set ADMIN_PASSWORD).
// When ADMIN_PASSWORD is empty the panel stays open, which is only
// meant for local development; index.js refuses to start that way
// in production.
const crypto = require("crypto");
const config = require("../config");

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function secret() {
  // A dedicated SESSION_SECRET is best; falling back to a hash of the
  // password means changing the password also logs everyone out.
  return config.sessionSecret || crypto.createHash("sha256").update(`voiceblast:${config.adminPassword}`).digest("hex");
}

function sign(payload) {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

function issueToken() {
  const exp = String(Date.now() + TOKEN_TTL_MS);
  return { token: `${exp}.${sign(exp)}`, expiresAt: Number(exp) };
}

function verifyToken(token) {
  if (!token || typeof token !== "string") return false;
  const [exp, sig] = token.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const expected = Buffer.from(sign(exp));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

function passwordMatches(candidate) {
  const a = crypto.createHash("sha256").update(String(candidate || "")).digest();
  const b = crypto.createHash("sha256").update(config.adminPassword).digest();
  return crypto.timingSafeEqual(a, b);
}

const authRequired = () => !!config.adminPassword;

function requireAdmin(req, res, next) {
  if (!authRequired()) return next();
  const header = req.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (verifyToken(token)) return next();
  res.status(401).json({ error: "Please log in." });
}

module.exports = { requireAdmin, issueToken, verifyToken, passwordMatches, authRequired };
