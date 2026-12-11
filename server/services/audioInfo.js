// Identify an audio file from its bytes (not its extension) and estimate
// its duration. Twilio decides how to play a file from the Content-Type it
// is served with, and express.static picks that from the extension, so a
// WAV saved as ".mp3" (what pyttsx3 produces) cannot be played on a call.
// Only MP3 and WAV are accepted: those are the formats Twilio <Play> supports.

const MP3_BITRATES = {
  v1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  v2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const MP3_SAMPLE_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

function wavInfo(buf) {
  let off = 12, byteRate = 0, dataSize = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === "fmt " && off + 16 <= buf.length) byteRate = buf.readUInt32LE(off + 16);
    if (id === "data") { dataSize = Math.min(size, buf.length - off - 8); break; }
    off += 8 + size + (size % 2);
  }
  if (!byteRate || !dataSize) return null;
  return { format: "wav", ext: ".wav", mime: "audio/wav", duration: dataSize / byteRate };
}

function mp3Info(buf) {
  let off = 0;
  if (buf.toString("ascii", 0, 3) === "ID3" && buf.length >= 10) {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    off = 10 + size + ((buf[5] & 0x10) ? 10 : 0);
  }
  // find the first valid MPEG Layer III frame header
  for (; off + 4 <= buf.length; off++) {
    if (buf[off] !== 0xff || (buf[off + 1] & 0xe0) !== 0xe0) continue;
    const versionBits = (buf[off + 1] >> 3) & 0x03;   // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const layerBits   = (buf[off + 1] >> 1) & 0x03;   // 1 = Layer III
    const brIndex     = (buf[off + 2] >> 4) & 0x0f;
    const srIndex     = (buf[off + 2] >> 2) & 0x03;
    if (versionBits === 1 || layerBits !== 1 || brIndex === 0 || brIndex === 15 || srIndex === 3) continue;

    const v1 = versionBits === 3;
    const bitrate = (v1 ? MP3_BITRATES.v1 : MP3_BITRATES.v2)[brIndex] * 1000;
    const sampleRate = MP3_SAMPLE_RATES[versionBits][srIndex];
    const samplesPerFrame = v1 ? 1152 : 576;
    const mono = ((buf[off + 3] >> 6) & 0x03) === 3;

    // VBR files carry a Xing/Info header with the exact frame count
    const xingOff = off + 4 + (v1 ? (mono ? 17 : 32) : (mono ? 9 : 17));
    const tag = buf.toString("ascii", xingOff, xingOff + 4);
    if ((tag === "Xing" || tag === "Info") && (buf.readUInt32BE(xingOff + 4) & 0x1)) {
      const frames = buf.readUInt32BE(xingOff + 8);
      return { format: "mp3", ext: ".mp3", mime: "audio/mpeg", duration: (frames * samplesPerFrame) / sampleRate };
    }
    return { format: "mp3", ext: ".mp3", mime: "audio/mpeg", duration: ((buf.length - off) * 8) / bitrate };
  }
  return null;
}

// Returns { format, ext, mime, duration } or { error }.
function inspectAudio(buf) {
  if (!buf || buf.length < 1024) return { error: "The file is empty or too small to contain audio." };
  const head = buf.toString("ascii", 0, 4);
  if (head === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE") {
    return wavInfo(buf) || { error: "This WAV file has no readable audio data." };
  }
  if (head === "OggS") return { error: "OGG files can't be played on phone calls. Please convert it to MP3 or WAV." };
  if (head.startsWith("ID3") || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return mp3Info(buf) || { error: "This MP3 file has no readable audio frames." };
  }
  return { error: "Unsupported audio format. Please upload an MP3 or WAV file." };
}

module.exports = { inspectAudio };
