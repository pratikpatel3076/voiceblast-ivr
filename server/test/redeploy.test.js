// A redeploy briefly runs two copies of the server against one database (the
// new one resumes running campaigns while the old one is still dialling).
// Every number must still be dialled exactly once.
const test = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const mongoose = require("mongoose");

const SERVER_DIR = path.join(__dirname, "..");
const DB = `mongodb://localhost:27017/voicepanel_redeploy_${Date.now()}`;
const DIALLED = path.join(os.tmpdir(), `voiceblast-dialled-${process.pid}.log`);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function boot(port) {
  const child = spawn(process.execPath, ["-r", "./test/helpers/fake-twilio.js", "index.js"], {
    cwd: SERVER_DIR, stdio: "ignore",
    env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), MONGO_URI: DB,
           UPLOAD_DIR: path.join(os.tmpdir(), "voiceblast-redeploy-uploads"), CALL_PROVIDER: "twilio",
           TWILIO_ACCOUNT_SID: `AC${"1".repeat(32)}`, TWILIO_AUTH_TOKEN: "fake", TWILIO_PHONE_NUMBER: "+15005550006",
           SERVER_URL: "https://panel.example.test", TWILIO_CALL_INTERVAL_MS: "150", FAKE_TWILIO_LOG: DIALLED },
  });
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(`${base}/api/health`)).ok) return { base, child }; } catch {}
    await sleep(100);
  }
  child.kill();
  throw new Error("server did not start");
}

test("overlapping servers dial each number once", async (t) => {
  fs.rmSync(DIALLED, { force: true });
  const oldServer = await boot(5910);
  t.after(() => oldServer.child.kill());
  const contacts = Array.from({ length: 20 }, (_, i) => `98000000${String(i).padStart(2, "0")}`);
  const res = await fetch(`${oldServer.base}/api/campaigns`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "redeploy", audioUrl: "/voices/short-direct.wav", contacts }),
  });
  assert.equal(res.status, 201);

  const newServer = await boot(5911);          // resumes the running campaign on boot
  t.after(() => newServer.child.kill());
  await sleep(5000);

  const dialled = fs.readFileSync(DIALLED, "utf8").trim().split("\n");
  const twice = [...new Set(dialled.filter((n, i) => dialled.indexOf(n) !== i))];
  assert.equal(new Set(dialled).size, 20, "every number is dialled");
  assert.deepEqual(twice, [], `${twice.length} of 20 numbers were called more than once`);
});

test.after(async () => {
  fs.rmSync(DIALLED, { force: true });
  await mongoose.connect(DB);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
