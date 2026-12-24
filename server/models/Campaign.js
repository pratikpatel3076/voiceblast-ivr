const mongoose = require("mongoose");

const callLogSchema = new mongoose.Schema({
  phone:      { type: String, required: true },
  // "cancelled" = never dialled because the campaign was stopped (credit refunded)
  status:     { type: String, enum: ["initiated","answered","busy","no_answer","failed","cancelled"], default: "initiated" },
  twilioSid:  { type: String },
  claimedAt:  { type: Date },                    // set just before dialling, so a number is dialled only once
  error:      { type: String, default: null },   // why a call failed (shown in the report)
  duration:   { type: Number, default: 0 },
  calledAt:     { type: Date, default: Date.now },
  updatedAt:    { type: Date },
  sentiment:    { type: String, enum: ["positive","negative","neutral","no_response", null], default: null },
  transcript:   { type: String, default: null },
  recordingUrl: { type: String, default: null },
});

const campaignSchema = new mongoose.Schema({
  userId:        { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  name:          { type: String, required: true },
  audioUrl:      { type: String, required: true },
  audioFilename: { type: String },
  totalContacts: { type: Number, default: 0 },
  creditsUsed:   { type: Number, default: 0 },
  status:        { type: String, enum: ["queued","running","completed","cancelled"], default: "queued" },
  mode:          { type: String, enum: ["simulation","real"], default: "simulation" },
  callLogs:      [callLogSchema],
  launchedAt:    { type: Date },
  completedAt:   { type: Date },
}, { timestamps: true });

// Virtual stats, computed over ALL call logs (the detail endpoint only
// returns the latest 100 logs, so the UI must not recount from those).
campaignSchema.virtual("stats").get(function () {
  const logs = this.callLogs || [];
  const count = (pred) => logs.filter(pred).length;
  const total     = logs.length;
  const answered  = count(l => l.status === "answered");
  const busy      = count(l => l.status === "busy");
  const no_answer = count(l => l.status === "no_answer");
  const failed    = count(l => l.status === "failed");
  const cancelled = count(l => l.status === "cancelled");
  const initiated = count(l => l.status === "initiated");
  const done = total - initiated;
  const sentiment = {
    positive:    count(l => l.sentiment === "positive"),
    negative:    count(l => l.sentiment === "negative"),
    neutral:     count(l => l.sentiment === "neutral"),
    no_response: count(l => l.sentiment === "no_response"),
  };
  return { total, answered, busy, no_answer, failed, cancelled, initiated, done, sentiment,
           deliveryPct: total ? Math.round((answered / total) * 100) : 0,
           completionPct: total ? Math.round((done / total) * 100) : 0 };
});

campaignSchema.set("toJSON", { virtuals: true });

module.exports = mongoose.model("Campaign", campaignSchema);
