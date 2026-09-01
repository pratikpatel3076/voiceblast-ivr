# VoiceBlast IVR — Bulk Voice Call Panel

## What's built
- Register / Login with JWT auth
- Credit balance system (5,000 free credits on signup)
- Audio clip upload (MP3/WAV, max 15s)
- Contact input (paste numbers or CSV)
- Campaign launch with live delivery progress
- Live report: pie chart + bar chart + call log table
- CSV report download
- **Simulation mode** (default — fake delivery data, instant results)
- **Real mode** (auto-enabled when Twilio .env vars are set)

---

## Prerequisites
- Node.js 18+
- MongoDB running locally (or MongoDB Atlas URI)

---

## Setup — 5 minutes

### 1. Clone / open the project
```bash
cd bulk-voice-panel
```

### 2. Configure backend
```bash
cd server
cp .env.example .env
```

Edit `.env`:
```
MONGO_URI=mongodb://localhost:27017/voicepanel   # or your Atlas URI
JWT_SECRET=any_random_string_here
PORT=5000
```

### 3. Start backend
```bash
cd server
npm run dev
# Server running on http://localhost:5000
```

### 4. Start frontend
```bash
cd client
npm run dev
# Frontend running on http://localhost:5173
```

### 5. Open the panel
Visit **http://localhost:5173** → Register → you get 5,000 demo credits.

---

## Running a demo campaign

1. Click **+ New Campaign**
2. Enter a name
3. Upload any MP3/WAV file (record on your phone, 5–15s)
4. Paste 10–50 phone numbers (any format — 10 digits, +91 prefix, spaces — all accepted)
5. Click **Launch Campaign**
6. Watch the live report update in real time (simulation completes in ~15–30 seconds)
7. Download the CSV report

---
based 
## Enabling real Twilio calls

### Step 1 — Get a free Twilio trial account
1. Go to https://www.twilio.com/try-twilio
2. Sign up (free, no credit card)
3. Verify your personal phone number (this is the only number you can call on trial)
4. Go to Console → get your **Account SID** and **Auth Token**
5. Get a free Twilio phone number (India: +1 numbers work for testing)

### Step 2 — Add to .env
```
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_PHONE_NUMBER=+1XXXXXXXXXX
SERVER_URL=http://localhost:5000
```

### Step 3 — For webhooks (Twilio needs to reach your localhost)
```bash
# Install ngrok
npm install -g ngrok

# In a new terminal
ngrok http 5000

# Copy the https URL e.g. https://abc123.ngrok.io
# Update SERVER_URL in .env to that URL
```

### Step 4 — Restart server
```bash
# Stop server (Ctrl+C) and restart
npm run dev
```

Now when you launch a campaign, real calls fire to the verified number.
The panel auto-detects Twilio credentials — no code change needed.

---

## Credit top-up (demo)
On the dashboard, click the **+ 25,000 credits (demo)** / **+ 50,000** / **+ 1,00,000** buttons.
These simulate plan purchases without Razorpay.

---

## Project structure
```
bulk-voice-panel/
├── server/
│   ├── index.js                  # Express entry point
│   ├── .env.example              # Config template
│   ├── models/
│   │   ├── User.js               # User + credit balance
│   │   └── Campaign.js           # Campaign + call logs
│   ├── routes/
│   │   ├── auth.js               # Register, login, /me
│   │   ├── credits.js            # Balance, plans, demo topup
│   │   ├── campaigns.js          # Create, list, detail, report, webhook
│   │   └── upload.js             # Audio file upload
│   ├── middleware/
│   │   └── auth.js               # JWT verification
│   ├── services/
│   │   └── callingService.js     # Simulation + Twilio dispatcher
│   └── uploads/                  # Uploaded audio files (auto-created)
└── client/
    └── src/
        ├── pages/
        │   ├── Login.jsx
        │   ├── Register.jsx
        │   ├── Dashboard.jsx      # Campaign list + credit top-up
        │   ├── NewCampaign.jsx    # Upload + launch
        │   └── Report.jsx        # Live charts + call log
        ├── components/
        │   └── UI.jsx             # Shared components
        └── lib/
            └── api.js             # Axios instance
```

---

## To add Razorpay later (Phase 2)
Replace the `/api/credits/demo-topup` endpoint with:
1. `POST /credits/order` → create Razorpay order
2. `POST /credits/verify` → verify payment signature → add credits
3. Razorpay webhook for async confirmation

The credit deduction logic is already atomic and production-ready.
