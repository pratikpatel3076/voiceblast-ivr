const test = require("node:test");
const assert = require("node:assert");
const { inspectAudio } = require("../services/audioInfo");
const { classifySentiment } = require("../services/sentiment");
const { normalisePhone } = require("../routes/campaigns");

function wav(seconds, rate = 8000) {
  const data = Buffer.alloc(seconds * rate * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8);
  h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

function mp3(seconds) {
  // MPEG1 Layer III, 128 kbps, 44.1 kHz, mono: 417-byte frames
  const frame = Buffer.alloc(417);
  frame[0] = 0xff; frame[1] = 0xfb; frame[2] = 0x90; frame[3] = 0xc0;
  const frames = Math.round((seconds * 44100) / 1152);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
}

test("audio: WAV is detected by its bytes even when it is named .mp3", () => {
  const info = inspectAudio(wav(3));
  assert.equal(info.format, "wav");
  assert.equal(info.ext, ".wav");
  assert.ok(Math.abs(info.duration - 3) < 0.01);
});

test("audio: MP3 duration is estimated", () => {
  const info = inspectAudio(mp3(10));
  assert.equal(info.format, "mp3");
  assert.ok(Math.abs(info.duration - 10) < 0.3, `got ${info.duration}`);
});

test("audio: tiny, OGG and random files are rejected", () => {
  assert.ok(inspectAudio(Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00")).error);
  assert.match(inspectAudio(Buffer.concat([Buffer.from("OggS"), Buffer.alloc(2000)])).error, /OGG/);
  assert.match(inspectAudio(Buffer.alloc(4000, 7)).error, /Unsupported/);
});

test("sentiment: whole words only, negations win", () => {
  assert.equal(classifySentiment("Not interested, remove my number."), "negative");
  assert.equal(classifySentiment("not interested"), "negative");
  assert.equal(classifySentiment("Mujhe nahi chahiye yeh service."), "negative");
  assert.equal(classifySentiment("Yes, I will come from tomorrow"), "positive");
  assert.equal(classifySentiment("Haan bilkul, kal se aaunga"), "positive");
  // used to be "positive"/"negative" because of substrings (ha in that, no in know)
  assert.equal(classifySentiment("I know that"), "neutral");
  assert.equal(classifySentiment(""), "no_response");
  assert.equal(classifySentiment(null), "no_response");
});

test("phones: Indian mobile formats normalise to +91", () => {
  assert.equal(normalisePhone("9876543210"), "+919876543210");
  assert.equal(normalisePhone("+91 98765 43210"), "+919876543210");
  assert.equal(normalisePhone("919876543210"), "+919876543210");
  assert.equal(normalisePhone("09876543210"), "+919876543210");
  assert.equal(normalisePhone("5876543210"), null);    // not a mobile range
  assert.equal(normalisePhone("12345"), null);
});

test("phones: a foreign number is refused, not turned into an Indian one", async () => {
  const client = await import("../../client/src/lib/phones.js");
  for (const normalise of [normalisePhone, client.normalisePhone]) {
    for (const foreign of ["+65 9123 4567", "+64 21 123 456", " +65-9123-4567", "+91 23456789"])
      assert.equal(normalise(foreign), null, foreign);
    assert.equal(normalise("+91 98765 43210"), "+919876543210");
  }
});
