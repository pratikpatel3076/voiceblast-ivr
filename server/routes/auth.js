const router = require("express").Router();
const { issueToken, verifyToken, passwordMatches, authRequired } = require("../middleware/requireAdmin");

// Small in-memory brute-force guard: 10 wrong passwords per IP per 15 minutes.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;
const fails = new Map();

function tooManyAttempts(ip) {
  const entry = fails.get(ip);
  if (!entry) return false;
  if (Date.now() - entry.first > WINDOW_MS) { fails.delete(ip); return false; }
  return entry.count >= MAX_FAILS;
}
function recordFail(ip) {
  const entry = fails.get(ip);
  if (!entry || Date.now() - entry.first > WINDOW_MS) fails.set(ip, { first: Date.now(), count: 1 });
  else entry.count++;
}

// GET /api/auth/status: is a password needed, and is this token still valid?
router.get("/status", (req, res) => {
  const header = req.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  res.json({ required: authRequired(), loggedIn: !authRequired() || verifyToken(token) });
});

// POST /api/auth/login { password }
router.post("/login", (req, res) => {
  if (!authRequired()) return res.json({ token: null, expiresAt: null });
  const ip = req.ip;
  if (tooManyAttempts(ip)) return res.status(429).json({ error: "Too many wrong attempts. Try again in 15 minutes." });
  if (!passwordMatches(req.body && req.body.password)) {
    recordFail(ip);
    return res.status(401).json({ error: "Wrong password." });
  }
  fails.delete(ip);
  res.json(issueToken());
});

module.exports = router;
