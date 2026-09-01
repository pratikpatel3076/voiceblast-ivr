const router  = require("express").Router();
const bcrypt  = require("bcryptjs");
const jwt     = require("jsonwebtoken");
const User    = require("../models/User");

const sign = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET || "dev_secret", { expiresIn: "7d" });

// POST /api/auth/register
router.post("/register", async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;
    if (!name || !email || !password)
      return res.status(400).json({ error: "name, email and password are required" });

    if (await User.findOne({ email }))
      return res.status(400).json({ error: "Email already registered" });

    const passwordHash = await bcrypt.hash(password, 12);
    // Give new users 5,000 free demo credits valid for 90 days
    const user = await User.create({
      name, email, phone, passwordHash,
      creditBalance: 5000,
      creditExpiry: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
    });

    res.status(201).json({ token: sign(user._id), user: { id: user._id, name, email, creditBalance: user.creditBalance } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user || !(await bcrypt.compare(password, user.passwordHash)))
      return res.status(401).json({ error: "Invalid credentials" });

    res.json({ token: sign(user._id), user: { id: user._id, name: user.name, email, creditBalance: user.creditBalance, plan: user.plan } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/auth/me
router.get("/me", require("../middleware/auth"), (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
