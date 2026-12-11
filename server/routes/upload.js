const router = require("express").Router();
const multer = require("multer");
const crypto = require("crypto");
const fs     = require("fs");
const path   = require("path");
const config = require("../config");
const { inspectAudio } = require("../services/audioInfo");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10MB
});

// POST /api/upload/audio
router.post("/audio", (req, res) => {
  upload.single("audio")(req, res, (err) => {
    if (err) {
      const msg = err.code === "LIMIT_FILE_SIZE" ? "File is larger than 10MB." : err.message;
      return res.status(400).json({ error: msg });
    }
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    // Trust the bytes, not the file name: a WAV renamed to .mp3 is saved as
    // .wav so it is served (and played by Twilio) with the right type.
    const info = inspectAudio(req.file.buffer);
    if (info.error) return res.status(400).json({ error: info.error });
    if (info.duration > config.maxAudioSeconds + 0.5) {
      return res.status(400).json({
        error: `The clip is ${Math.round(info.duration)}s long. Keep it under ${config.maxAudioSeconds}s; long messages make people hang up.`,
      });
    }

    const filename = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${info.ext}`;
    try {
      fs.writeFileSync(path.join(config.uploadDir, filename), req.file.buffer);
    } catch (e) {
      console.error("Upload write error:", e.message);
      return res.status(500).json({ error: "Could not save the file on the server." });
    }
    res.json({
      url: `/uploads/${filename}`,
      filename: req.file.originalname,
      size: req.file.size,
      format: info.format,
      duration: Math.round(info.duration * 10) / 10,
    });
  });
});

module.exports = router;
