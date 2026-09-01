const router = require("express").Router();
const multer = require("multer");
const path   = require("path");
const auth   = require("../middleware/auth");

const storage = multer.diskStorage({
  destination: path.join(__dirname, "../uploads"),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const ok = ["audio/mpeg","audio/mp3","audio/wav","audio/ogg","audio/x-wav"].includes(file.mimetype);
    cb(ok ? null : new Error("Only audio files allowed"), ok);
  },
});

// POST /api/upload/audio
router.post("/audio", auth, upload.single("audio"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No file uploaded" });
  const url = `/uploads/${req.file.filename}`;
  res.json({ url, filename: req.file.originalname, size: req.file.size });
});

module.exports = router;
