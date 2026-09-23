const mongoose = require("mongoose");

const callLogSchema = new mongoose.Schema({
  phone:      { type: String, required: true },
  status:     { type: String, enum: ["initiated","answered","busy","no_answer","failed"], default: "initiated" },
  twilioSid:  { type: String },
  duration:   { type: Number, default: 0 },
  calledAt:     { type: Date, default: Date.now },
  updatedAt:    { type: Date },
  sentiment:    { type: String, enum: ["positive","negative","neutral","no_response"], default: null },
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

// Virtual stats
campaignSchema.virtual("stats").get(function () {
  const logs = this.callLogs || [];
  const total = logs.length;
  const answered  = logs.filter(l => l.status === "answered").length;
  const busy      = logs.filter(l => l.status === "busy").length;
  const no_answer = logs.filter(l => l.status === "no_answer").length;
  const failed    = logs.filter(l => l.status === "failed").length;
  const initiated = logs.filter(l => l.status === "initiated").length;
  const done = total - initiated;
  return { total, answered, busy, no_answer, failed, initiated, done,
           deliveryPct: total ? Math.round((answered / total) * 100) : 0,
           completionPct: total ? Math.round((done / total) * 100) : 0 };
});

campaignSchema.set("toJSON", { virtuals: true });

module.exports = mongoose.model("Campaign", campaignSchema);
