// Test-only: preload with `node -r ./test/helpers/fake-twilio.js index.js`.
// Replaces the Twilio REST client with an in-memory fake (no network, no
// real calls) while keeping the real signature helpers (validateRequest).
const Module = require("module");
const realTwilio = require("twilio");

let n = 0;
function fakeFactory() {
  const calls = {
    async create(opts) {
      if (!/^https:\/\//.test(opts.url) || opts.method !== "POST") throw new Error("bad TwiML url/method");
      if (opts.to.endsWith("99")) {
        throw Object.assign(new Error("The number +91… is unverified."), { code: 21219, status: 400 });
      }
      if (process.env.FAKE_TWILIO_LOG) require("fs").appendFileSync(process.env.FAKE_TWILIO_LOG, `${opts.to}\n`);
      n += 1;
      return { sid: `CA${String(n).padStart(32, "0")}` };
    },
  };
  const client = (sid) => ({ fetch: async () => ({ sid, status: "completed", duration: "7" }) });
  client.create = calls.create;
  return { calls: client };
}
Object.assign(fakeFactory, realTwilio);

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "twilio") return fakeFactory;
  return origLoad.call(this, request, parent, isMain);
};
