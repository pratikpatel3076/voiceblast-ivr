# VoiceBlast IVR: Bulk Voice Call Panel

Upload or pick a voice message, paste phone numbers, launch a campaign and
watch a live report (answered / busy / no answer / failed, plus the reply
each person recorded after the beep). Built for calling students about
attendance, but works for any short announcement.

- **Simulation mode** (default): fake results, no phone rings. Good for demos.
- **Real mode**: calls go out through Twilio once it is configured (see below).
- **Ready-made voice messages** in several tones (warm, formal, firm,
  motivational, short, for parents, Hindi), generated from
  [`voices/tones.json`](voices/tones.json).
- **Password-protected** when `ADMIN_PASSWORD` is set (required in production).

---

## Run it on your computer

Prerequisites: Node.js 22.12+ and MongoDB running locally (or a MongoDB Atlas URI).

```bash
cd server
cp .env.example .env      # defaults work for simulation mode
npm install
npm run dev               # http://localhost:5000
```

```bash
cd client
npm install
npm run dev               # http://localhost:5173  (proxies /api to :5000)
```

Open http://localhost:5173. Without `ADMIN_PASSWORD` there is no login on your
own machine.

Run the tests (needs local MongoDB; uses a throwaway database and a fake
Twilio client, so no real calls are made):

```bash
cd server && npm test
```

---

## Real calls with Twilio

Real calling is driven by `server/.env`:

```
CALL_PROVIDER=twilio
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=xxxxxxxx
TWILIO_PHONE_NUMBER=+1XXXXXXXXXX
SERVER_URL=https://your-deployed-url        # NOT localhost
```

**Why `SERVER_URL` matters:** during a call Twilio downloads the call
instructions and the audio from your server, so it must be a public **https**
address: your deployed URL, or an `ngrok http 5000` URL while testing. If
anything is missing, the dashboard shows a red box listing exactly what to fix
and the Launch button stays disabled (credits are never taken for a campaign
that can't dial).

Twilio checklist:

1. **Trial accounts** can only call numbers you have verified in the Twilio
   console, and play a short trial notice first. Add balance / upgrade before
   calling students.
2. **Enable India** under Voice → Settings → Geo Permissions, otherwise every
   call fails with error 21215.
3. Failed calls show the reason in the report (e.g. "Trial accounts can only
   call verified numbers…").
4. After the message, the student's reply (up to 15 s, after a beep) is
   recorded. Twilio's built-in transcription is **English-only**, so Hindi
   replies are recorded and linked in the report but the transcript/sentiment
   will be poor.
5. Twilio allows ~1 new call per second by default; the dialler waits
   `TWILIO_CALL_INTERVAL_MS` (1100 ms) between numbers.
6. Calling regulations: when calling Indian numbers from an international
   Twilio number the caller ID may not show as you expect, and automated calls
   are regulated in India (TRAI/DND). Check with your college and Twilio's India
   guidelines before calling at scale. An Indian provider (Exotel, Plivo, MSG91…)
   can be added later as another `CALL_PROVIDER`.

Webhooks from Twilio are verified with the `X-Twilio-Signature` header. If
`SERVER_URL` doesn't exactly match the public URL, Twilio's requests are
rejected (403) and logged; fix `SERVER_URL` (or temporarily set
`TWILIO_SKIP_SIGNATURE_CHECK=true` to debug).

---

## Voice messages

Ready-made messages live in `server/voice-library/` and appear on the
**New Campaign** page. To change the wording, the college name, or add tones,
edit [`voices/tones.json`](voices/tones.json) and regenerate:

```bash
.venv\Scripts\python voices\generate_voices.py --college "ABC College of Science"
.venv\Scripts\python voices\generate_voices.py --list-voices
```

- Default engine: Windows' built-in voices (offline, no extra install; output
  16 kHz WAV, loudness-normalised for phone calls).
- **Hindi messages need a Hindi voice.** Either add one in Windows (Settings →
  Time & language → Speech → Add voices → Hindi (India); add English (India)
  too for an Indian accent) and rerun, or install the neural engine
  (`.venv\Scripts\pip install edge-tts`, needs internet) and run with
  `--engine edge --college-hi "आपका कॉलेज नाम"`.
- Any MP3/WAV up to `MAX_AUDIO_SECONDS` (45 s) can also be uploaded. Files are
  checked by their content, so a WAV named `.mp3` (what pyttsx3 produces) is
  stored and served correctly. OGG isn't supported on phone calls.

---

## Put it online (Railway)

The repo root has `package.json` (`npm run build` builds the React app and
installs the server; `npm start` runs Express, which also serves the app) and
`railway.json` (build/start commands, `/api/health` health check). The same two
commands work on Render or any Linux server.

1. Create a Railway project from this GitHub repo.
2. Add a MongoDB database (Railway's MongoDB, or a free MongoDB Atlas cluster)
   and set `MONGO_URI`.
3. Add a volume mounted at `/data` and set `UPLOAD_DIR=/data/uploads`, so
   uploaded recordings survive redeploys.
4. Set variables: `NODE_ENV=production`, `ADMIN_PASSWORD` (long, shared only
   with staff), `SESSION_SECRET` (random string), `ALLOW_DEMO_TOPUP=false` if
   credits should be controlled, and, for real calls, the Twilio variables
   with `SERVER_URL` = the Railway public URL.
5. Generate a domain, open it, log in with the password.

The server refuses to start in production without `ADMIN_PASSWORD`.

---

## Environment variables

See [`server/.env.example`](server/.env.example) for the full list with
comments. The important ones: `MONGO_URI`, `ADMIN_PASSWORD`, `CALL_PROVIDER`,
`TWILIO_*`, `SERVER_URL`, `UPLOAD_DIR`.

---

## Project structure

```
├── package.json / railway.json      # deploy: build client + run server
├── voices/                          # tones.json + generate_voices.py
├── server/
│   ├── index.js                     # Express app, serves client/dist in production
│   ├── config.js                    # env settings, "is real calling ready?"
│   ├── middleware/requireAdmin.js   # panel password
│   ├── models/                      # User (credits), Campaign (+ call logs)
│   ├── routes/
│   │   ├── auth.js                  # login / status
│   │   ├── campaigns.js             # create, list, report CSV, stop (password)
│   │   ├── telephony.js             # Twilio TwiML + webhooks (public, signed)
│   │   ├── upload.js                # audio upload (format + length checks)
│   │   ├── voices.js                # ready-made voice library
│   │   └── credits.js               # balance, demo top-up
│   ├── services/
│   │   ├── callingService.js        # simulation + Twilio dialler, resume, reconcile
│   │   ├── audioInfo.js             # detect MP3/WAV from bytes, duration
│   │   └── sentiment.js             # keyword sentiment (English + Hinglish)
│   ├── voice-library/               # generated messages + library.json
│   └── test/                        # node --test (unit + end-to-end)
└── client/src/
    ├── pages/                       # Login, Dashboard, NewCampaign, Report
    ├── components/UI.jsx
    └── lib/                         # api (axios + token), phones (number parsing)
```

## Credits and payments

Credits are an internal counter (1 credit = 1 number dialled). The dashboard's
demo top-up buttons add free credits; turn them off with `ALLOW_DEMO_TOPUP=false`.
Your real cost is what Twilio charges per call. Razorpay is not wired up.
