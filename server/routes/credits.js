const router = require("express").Router();
const auth   = require("../middleware/auth");
const User   = require("../models/User");

const PLANS = {
  starter:  { credits: 25000, price: 4500,  validity: 120 },
  business: { credits: 50000, price: 9000,  validity: 120 },
  admin:    { credits: 100000, price: 16000, validity: 180 },
};

// GET /api/credits/balance
router.get("/balance", auth, (req, res) => {
  res.json({
    balance: req.user.creditBalance,
    expiry:  req.user.creditExpiry,
    plan:    req.user.plan,
  });
});

// GET /api/credits/plans
router.get("/plans", (req, res) => res.json(PLANS));

// POST /api/credits/demo-topup  — adds free demo credits without Razorpay
router.post("/demo-topup", auth, async (req, res) => {
  try {
    const { plan } = req.body;
    const p = PLANS[plan];
    if (!p) return res.status(400).json({ error: "Invalid plan" });

    const expiry = new Date(Date.now() + p.validity * 24 * 60 * 60 * 1000);
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $inc: { creditBalance: p.credits }, creditExpiry: expiry, plan },
      { new: true }
    );
    res.json({ balance: user.creditBalance, expiry: user.creditExpiry, added: p.credits });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
