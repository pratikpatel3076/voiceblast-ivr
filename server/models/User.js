const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name:          { type: String, default: "Owner" },
  creditBalance: { type: Number, default: 0 },
  creditExpiry:  { type: Date },
  plan:          { type: String, enum: ["starter","business","admin"], default: "starter" },
}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);
