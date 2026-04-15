const express = require("express");
const cors = require("cors");
const { execSync, exec } = require("child_process");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3001;
const OUTPUT_DIR = path.join(__dirname, "downloads");

if (!fs.existsSync(OUTPUT_DIR)) fs.mkdirSync(OUTPUT_DIR);

app.use(cors());
app.use("/downloads", express.static(OUTPUT_DIR));

// Cleanup files older than 30 minutes
setInterval(() => {
  const now = Date.now();
  fs.readdirSync(OUTPUT_DIR).forEach((file) => {
    const filePath = path.join(OUTPUT_DIR, file);
    const stat = fs.statSync(filePath);
    if (now - stat.mtimeMs > 30 * 60 * 1000) fs.unlinkSync(filePath);
  });
}, 5 * 60 * 1000);

app.get("/convert", async (req, res) => {
  const { url } = req.query;

  if (!url || typeof url !== "string") {
    return res.status(400).json({ error: "Missing or invalid YouTube URL." });
  }

  const ytRegex = /^(https?:\/\/)?(www\.)?(youtube\.com\/(watch\?v=|shorts\/)|youtu\.be\/)/;
  if (!ytRegex.test(url)) {
    return res.status(400).json({ error: "Invalid YouTube URL format." });
  }

  const id = crypto.randomBytes(8).toString("hex");
  const tempFile = path.join(OUTPUT_DIR, `${id}.%(ext)s`);
  const wavFile = path.join(OUTPUT_DIR, `${id}.wav`);

  try {
    // Get title
    const title = execSync(`yt-dlp --get-title "${url}"`, {
      timeout: 15000,
    })
      .toString()
      .trim();

    // Download best audio and convert to WAV via ffmpeg
    execSync(
      `yt-dlp -x --audio-format wav --audio-quality 0 -o "${tempFile}" "${url}"`,
      { timeout: 300000 }
    );

    if (!fs.existsSync(wavFile)) {
      return res.status(500).json({ error: "Conversion failed." });
    }

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    res.json({
      title,
      download: `${baseUrl}/downloads/${id}.wav`,
    });
  } catch (err) {
    console.error(err.message);
    if (err.message.includes("Private video")) {
      return res.status(403).json({ error: "This video is private." });
    }
    if (err.message.includes("age")) {
      return res.status(403).json({ error: "Age-restricted video." });
    }
    res.status(500).json({ error: "Failed to convert. Check the URL and try again." });
  }
});

app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
