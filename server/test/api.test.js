// End-to-end API tests. Needs a local MongoDB (uses a throwaway database
// that is dropped afterwards). Twilio is replaced by test/helpers/fake-twilio.js,
// so no real calls are placed and nothing is sent to Twilio.
const test = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");
const mongoose = require("mongoose");
const twilio = require("twilio");

const SERVER_DIR = path.join(__dirname, "..");
const DB = `mongodb://localhost:27017/voicepanel_test_${Date.now()}`;
const PASSWORD = "test-password-123";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function startServer(env, { preload } = {}) {
  const port = 5600 + Math.floor(Math.random() * 300);
  const args = preload ? ["-r", preload, "index.js"] : ["index.js"];
  const child = spawn(process.execPath, args, {
    cwd: SERVER_DIR,
    env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), MONGO_URI: DB,
           UPLOAD_DIR: path.join(SERVER_DIR, "test", ".tmp-uploads"), ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  child.stdout.on("data", d => (log += d));
  child.stderr.on("data", d => (log += d));
  const base = `http://localhost:${port}`;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) break;
    try { if ((await fetch(`${base}/api/health`)).ok) return { base, child, log: () => log }; } catch {}
    await sleep(250);
  }
  child.kill();
  throw new Error(`server did not start:\n${log}`);
}

const stop = (s) => new Promise(r => { if (s.child.exitCode !== null) return r(); s.child.once("exit", r); s.child.kill(); });

function client(base, token) {
  const h = (extra = {}) => ({ ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra });
  return {
    get: (p) => fetch(base + p, { headers: h() }),
    post: (p, body) => fetch(base + p, { method: "POST", headers: h({ "Content-Type": "application/json" }), body: JSON.stringify(body) }),
    del: (p) => fetch(base + p, { method: "DELETE", headers: h() }),
    upload: (p, buf, name) => { const fd = new FormData(); fd.append("audio", new Blob([buf]), name); return fetch(base + p, { method: "POST", headers: h(), body: fd }); },
  };
}

async function waitFor(fn, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await sleep(300);
  }
}

test.after(async () => {
  await mongoose.connect(DB);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  fs.rmSync(path.join(SERVER_DIR, "test", ".tmp-uploads"), { recursive: true, force: true });
});

test("simulation mode with a password", async (t) => {
  const s = await startServer({ CALL_PROVIDER: "simulation", ADMIN_PASSWORD: PASSWORD });
  t.after(() => stop(s));
  const anon = client(s.base);

  assert.deepEqual(await (await anon.get("/api/auth/status")).json(), { required: true, loggedIn: false });
  assert.equal((await anon.get("/api/campaigns")).status, 401);
  assert.equal((await anon.post("/api/auth/login", { password: "nope" })).status, 401);
  const { token } = await (await anon.post("/api/auth/login", { password: PASSWORD })).json();
  assert.ok(token);
  const api = client(s.base, token);

  // uploads: broken file rejected, WAV-named-.mp3 stored as .wav and served as audio/wav
  const tiny = await api.upload("/api/upload/audio", Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x09\x05\x00\x00\x00\x00\x00\x00\x00\x00\x00"), "x.mp3");
  assert.equal(tiny.status, 400);
  const up = await (await api.upload("/api/upload/audio", fs.readFileSync(path.join(SERVER_DIR, "voice-library/short-direct.wav")), "renamed.mp3")).json();
  assert.match(up.url, /^\/uploads\/.+\.wav$/);
  assert.equal(up.format, "wav");
  assert.match((await fetch(s.base + up.url)).headers.get("content-type"), /audio\/(x-)?wav/);

  const { voices } = await (await api.get("/api/voices")).json();
  assert.ok(voices.length >= 5, "voice library is listed");

  const before = (await (await api.get("/api/credits/balance")).json()).balance;
  const created = await api.post("/api/campaigns", {
    name: "उपस्थिति test", audioUrl: voices[0].url,
    contacts: "9876543210\n+91 98765 43210\n98765 43211, 12345\n9876543212",
  });
  assert.equal(created.status, 201);
  const { campaign, skipped } = await created.json();
  assert.equal(campaign.totalContacts, 3);
  assert.deepEqual(skipped, { invalid: 1, duplicates: 1 });
  assert.equal((await (await api.get("/api/credits/balance")).json()).balance, before - 3);

  const done = await waitFor(async () => {
    const c = (await (await api.get(`/api/campaigns/${campaign._id}`)).json()).campaign;
    return c.status === "completed" && c;
  });
  assert.equal(done.stats.done, 3);
  const sc = done.stats.sentiment;
  assert.equal(sc.positive + sc.negative + sc.neutral + sc.no_response, 3);

  // CSV with a Hindi name used to crash with ERR_INVALID_CHAR
  const csv = await api.get(`/api/campaigns/${campaign._id}/report`);
  assert.equal(csv.status, 200);
  assert.match(csv.headers.get("content-disposition"), /filename\*=UTF-8''/);
  assert.match(await csv.text(), /Phone,Status,Sentiment/);

  // Excel report: same Hindi name, valid workbook with one row per call
  const xlsx = await api.get(`/api/campaigns/${campaign._id}/report.xlsx`);
  assert.equal(xlsx.status, 200);
  assert.match(xlsx.headers.get("content-type"), /spreadsheetml/);
  assert.match(xlsx.headers.get("content-disposition"), /filename\*=UTF-8''/);
  const book = new (require("exceljs").Workbook)();
  await book.xlsx.load(Buffer.from(await xlsx.arrayBuffer()));
  assert.equal(book.getWorksheet("Call report").actualRowCount, 1 + 3);
  assert.equal((await api.get("/api/campaigns/not-an-id/report.xlsx")).status, 404);

  assert.equal((await api.del(`/api/campaigns/${campaign._id}`)).status, 400, "finished campaign can't be cancelled");
  assert.equal((await api.get("/api/campaigns/not-an-id")).status, 404);

  // cancel refunds only undialled numbers, and only once
  const many = Array.from({ length: 60 }, (_, i) => `98${String(10000000 + i)}`).join("\n");
  const big = (await (await api.post("/api/campaigns", { name: "big", audioUrl: up.url, contacts: many })).json()).campaign;
  const afterLaunch = (await (await api.get("/api/credits/balance")).json()).balance;
  const r1 = await api.del(`/api/campaigns/${big._id}`);
  assert.equal(r1.status, 200);
  const { refunded } = await r1.json();
  assert.ok(refunded > 0 && refunded <= 60);
  assert.equal((await api.del(`/api/campaigns/${big._id}`)).status, 400, "second cancel refused");
  assert.equal((await (await api.get("/api/credits/balance")).json()).balance, afterLaunch + refunded);
  await sleep(2500);
  const bigAfter = (await (await api.get(`/api/campaigns/${big._id}`)).json()).campaign;
  assert.equal(bigAfter.status, "cancelled");
  assert.equal(bigAfter.stats.cancelled, refunded);

  // audio must be one of ours
  const evil = await api.post("/api/campaigns", { name: "x", audioUrl: "https://evil.example/a.mp3", contacts: "9876543210" });
  assert.equal(evil.status, 400);
});

test("twilio mode (fake Twilio client)", async (t) => {
  const TOKEN = "fake_auth_token_for_tests";
  const PUBLIC = "https://panel.example-college.test";
  const s = await startServer({
    CALL_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: `AC${"1".repeat(32)}`, TWILIO_AUTH_TOKEN: TOKEN,
    TWILIO_PHONE_NUMBER: "+15005550006", SERVER_URL: PUBLIC, TWILIO_CALL_INTERVAL_MS: "50",
  }, { preload: "./test/helpers/fake-twilio.js" });
  t.after(() => stop(s));
  const api = client(s.base);   // no ADMIN_PASSWORD in this run

  const cfg = await (await api.get("/api/config")).json();
  assert.equal(cfg.callMode, "real");
  assert.equal(cfg.callingReady, true, JSON.stringify(cfg.callingProblems));

  const res = await api.post("/api/campaigns", { name: "real", audioUrl: "/voices/short-direct.wav", contacts: "9876543210\n9876543211\n9876543299" });
  assert.equal(res.status, 201);
  const id = (await res.json()).campaign._id;

  const c = await waitFor(async () => {
    const c = (await (await api.get(`/api/campaigns/${id}`)).json()).campaign;
    return c.callLogs.every(l => l.twilioSid || l.status === "failed") && c;
  });
  assert.equal(c.mode, "real");
  const failed = c.callLogs.find(l => l.phone.endsWith("99"));
  assert.equal(failed.status, "failed");
  assert.match(failed.error, /verified/i, "trial-account error is explained");
  const [a, b] = c.callLogs.filter(l => l.twilioSid);

  // TwiML: POST (Twilio's default) works and must be signed
  const twimlPath = `/api/campaigns/twiml/${id}/${a._id}`;
  const unsigned = await fetch(s.base + twimlPath, { method: "POST" });
  assert.equal(unsigned.status, 403);
  const sign = (p, params = {}) => twilio.getExpectedTwilioSignature(TOKEN, PUBLIC + p, params);
  const twiml = await (await fetch(s.base + twimlPath, { method: "POST", headers: { "X-Twilio-Signature": sign(twimlPath) } })).text();
  assert.match(twiml, new RegExp(`<Play>${PUBLIC}/voices/short-direct.wav</Play>`));
  assert.match(twiml, /<Record [^>]*action="https:\/\/panel\.example-college\.test\/api\/campaigns\/recorded\//);

  // status webhooks complete the campaign
  const post = (p, params) => fetch(s.base + p, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": sign(p, params) },
    body: new URLSearchParams(params),
  });
  assert.equal((await post(`/api/campaigns/webhook/${id}/${a._id}`, { CallStatus: "completed", CallDuration: "14" })).status, 200);
  assert.equal((await post(`/api/campaigns/webhook/${id}/${b._id}`, { CallStatus: "no-answer", CallDuration: "0" })).status, 200);
  assert.equal((await post(`/api/campaigns/transcription/${id}/${a._id}`, { TranscriptionText: "Yes I will come from tomorrow", TranscriptionStatus: "completed" })).status, 200);

  const fin = (await (await api.get(`/api/campaigns/${id}`)).json()).campaign;
  assert.equal(fin.status, "completed");
  const la = fin.callLogs.find(l => l._id === a._id);
  assert.equal(la.status, "answered");
  assert.equal(la.duration, 14);
  assert.equal(la.sentiment, "positive");
  assert.equal(fin.callLogs.find(l => l._id === b._id).status, "no_answer");
});

test("twilio switched on but misconfigured: launch refused, no credits taken", async (t) => {
  const s = await startServer({ CALL_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "", SERVER_URL: "http://localhost:5000" });
  t.after(() => stop(s));
  const api = client(s.base);
  const cfg = await (await api.get("/api/config")).json();
  assert.equal(cfg.callingReady, false);
  assert.ok(cfg.callingProblems.some(p => /SERVER_URL/.test(p)));
  const before = (await (await api.get("/api/credits/balance")).json()).balance;
  const res = await api.post("/api/campaigns", { name: "x", audioUrl: "/voices/short-direct.wav", contacts: "9876543210" });
  assert.equal(res.status, 400);
  assert.equal((await (await api.get("/api/credits/balance")).json()).balance, before);
});

test("production refuses to start without ADMIN_PASSWORD", async () => {
  const child = spawn(process.execPath, ["index.js"], { cwd: SERVER_DIR, env: { PATH: process.env.PATH, NODE_ENV: "production", MONGO_URI: DB }, stdio: "ignore" });
  const code = await new Promise(r => child.once("exit", r));
  assert.equal(code, 1);
});
