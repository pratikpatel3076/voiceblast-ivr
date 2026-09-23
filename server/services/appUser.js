const User = require("../models/User");

const DEFAULT_CREDIT_BALANCE = 5000;
const DEFAULT_CREDIT_VALIDITY_DAYS = 90;

async function getAppUser() {
  const existing = await User.findOne().sort({ createdAt: 1 });
  if (existing) return existing;

  return User.create({
    name: "Owner",
    creditBalance: DEFAULT_CREDIT_BALANCE,
    creditExpiry: new Date(
      Date.now() + DEFAULT_CREDIT_VALIDITY_DAYS * 24 * 60 * 60 * 1000
    ),
  });
}

module.exports = { getAppUser };
