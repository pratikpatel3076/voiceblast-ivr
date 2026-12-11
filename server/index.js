require("dotenv").config({ path: require("path").join(__dirname, ".env") });
const express  = require("express");
const cors     = require("cors");
const mongoose = require("mongoose");
const fs       = require("fs");
const path     = require("path");
const config   = require("./config");
const { requireAdmin, authRequired } = require("./middleware/requireAdmin");
const calling  = require("./services/callingService");

if (config.isProduction && !config.adminPassword) {
  console.error("Refusing to start: set ADMIN_PASSWORD in production, otherwise anyone with the link can place calls.");
  process.exit(1);
}

fs.mkdirSync(config.uploadDir, { recursive: true });

const app = express();
app.set("trust proxy", 1);   // behind Railway/Render/nginx: use the real client IP
app.disable("x-powered-by");

app.use(cors({ origin: config.corsOrigins }));
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Audio must stay public: Twilio downloads it during the call.
app.use("/uploads", express.static(config.uploadDir, { maxAge: "1h" }));
app.use("/voices",  express.static(config.voiceLibraryDir, { maxAge: "1h" }));

app.get("/api/health", (req, res) => {
  const db = mongoose.connection.readyState === 1;
  res.status(db ? 200 : 503).json({ ok: db, db: db ? "connected" : "disconnected" });
});

app.use("/api/auth", require("./routes/auth"));
app.use("/api/campaigns", require("./routes/telephony"));                 // public, Twilio-signed
app.use("/api/campaigns", requireAdmin, require("./routes/campaigns"));
app.use("/api/credits",   requireAdmin, require("./routes/credits"));
app.use("/api/upload",    requireAdmin, require("./routes/upload"));
app.use("/api/voices",    requireAdmin, require("./routes/voices"));

// What the UI needs to know about this server
app.get("/api/config", requireAdmin, (req, res) => {
  const status = config.callingStatus();
  res.json({
    callMode: status.mode,
    provider: status.provider,
    callingReady: status.ready,
    callingProblems: status.problems,
    maxAudioSeconds: config.maxAudioSeconds,
    maxContactsPerCampaign: config.maxContactsPerCampaign,
    allowDemoTopup: config.allowDemoTopup,
    authRequired: authRequired(),
  });
});

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

// Serve the built React app (client/dist) from the same server in production.
if (fs.existsSync(path.join(config.clientDistDir, "index.html"))) {
  app.use(express.static(config.clientDistDir, { index: false, maxAge: "1h" }));
  app.get(/^\/(?!api\/|uploads\/|voices\/).*/, (req, res) =>
    res.sendFile(path.join(config.clientDistDir, "index.html")));
}

app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: "Something went wrong on the server." });
});

async function start() {
  const uri = process.env.MONGO_URI || "mongodb://localhost:27017/voicepanel";
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    console.log("MongoDB connected");
  } catch (e) {
    console.error("MongoDB error:", e.message);
    process.exit(1);
  }

  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    const status = config.callingStatus();
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Calling mode: ${status.mode}${status.mode === "real" ? ` (${status.provider})` : ""}`);
    if (!status.ready) console.warn(`Real calling is NOT ready:\n - ${status.problems.join("\n - ")}`);
    if (!authRequired()) console.warn("ADMIN_PASSWORD is not set: the panel is open to anyone who can reach it (fine for local development only).");
  });

  calling.resumeRunningCampaigns().catch(e => console.error("Resume error:", e.message));
  calling.startBackgroundJobs();
}

start();
