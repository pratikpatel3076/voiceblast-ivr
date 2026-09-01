const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name:          { type: String, required: true },
  email:         { type: String, required: true, unique: true, lowercase: true },
  phone:         { type: String },
  passwordHash:  { type: String, required: true },
  creditBalance: { type: Number, default: 0 },
  creditExpiry:  { type: Date },
  plan:          { type: String, enum: ["starter","business","admin"], default: "starter" },
}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);
