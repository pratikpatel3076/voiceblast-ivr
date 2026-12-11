const router = require("express").Router();
const User   = require("../models/User");
const config = require("../config");
const { getAppUser } = require("../services/appUser");

const PLANS = {
  starter:  { credits: 25000, price: 4500,  validity: 120 },
  business: { credits: 50000, price: 9000,  validity: 120 },
  admin:    { credits: 100000, price: 16000, validity: 180 },
};

// GET /api/credits/balance
router.get("/balance", async (req, res) => {
  try {
    const user = await getAppUser();
    res.json({
      balance: user.creditBalance,
      expiry:  user.creditExpiry,
      plan:    user.plan,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/credits/plans
router.get("/plans", (req, res) => res.json(PLANS));

// POST /api/credits/demo-topup: adds free demo credits without Razorpay.
// Turn off with ALLOW_DEMO_TOPUP=false once credits mean real money.
router.post("/demo-topup", async (req, res) => {
  try {
    if (!config.allowDemoTopup) return res.status(403).json({ error: "Demo top-ups are switched off on this server." });
    const { plan } = req.body;
    const p = PLANS[plan];
    if (!p) return res.status(400).json({ error: "Invalid plan" });

    const expiry = new Date(Date.now() + p.validity * 24 * 60 * 60 * 1000);
    const appUser = await getAppUser();
    const user = await User.findByIdAndUpdate(
      appUser._id,
      { $inc: { creditBalance: p.credits }, creditExpiry: expiry, plan },
      { returnDocument: "after" }
    );
    res.json({ balance: user.creditBalance, expiry: user.creditExpiry, added: p.credits });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
