const mongoose = require("mongoose");

const SIP_CAUSES = {
  answered:  "200 OK",
  busy:      "486 Busy Here",
  no_answer: "480 No Answer",
  failed:    "408 Request Timeout",
};

const callLogSchema = new mongoose.Schema({
  phone:      { type: String, required: true },
  status:     { type: String, enum: ["initiated","answered","busy","no_answer","failed"], default: "initiated" },
  twilioSid:  { type: String },
  duration:   { type: Number, default: 0 },
  retries:    { type: Number, default: 0 },
  sipCause:   { type: String },
  calledAt:   { type: Date, default: Date.now },
  updatedAt:  { type: Date },
});

callLogSchema.methods.setStatus = function (status, duration = 0) {
  this.status = status;
  this.duration = duration;
  this.sipCause = SIP_CAUSES[status] || undefined;
  this.updatedAt = new Date();
};

const campaignSchema = new mongoose.Schema({
  userId:        { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  name:          { type: String, required: true },
  audioUrl:      { type: String, required: true },
  audioFilename: { type: String },
  totalContacts: { type: Number, default: 0 },
  creditsUsed:   { type: Number, default: 0 },
  status:        { type: String, enum: ["queued","running","completed","cancelled"], default: "queued" },
  paused:        { type: Boolean, default: false },
  speed:         { type: Number, default: 1 },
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
