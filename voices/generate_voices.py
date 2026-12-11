#!/usr/bin/env python3
"""
Generate the ready-made call messages in voices/tones.json as audio files
for the panel's voice library (server/voice-library/ + library.json).

Two engines:
  sapi  (default) Windows' built-in voices through SAPI. Works offline, no
        extra install. Uses the classic SAPI voices *and* the newer OneCore
        voices (e.g. "George"). Output: 16 kHz mono WAV, which phone calls
        play fine. Messages whose language has no installed voice (Hindi on
        most PCs) are skipped with a hint.
  edge  Microsoft neural voices through the edge-tts package
        (pip install edge-tts). Needs internet. Gives Indian-English
        (Neerja/Prabhat) and Hindi (Swara/Madhur) voices. Output: MP3.

Examples (from the repo root):
  .venv\\Scripts\\python voices\\generate_voices.py --college "ABC College"
  .venv\\Scripts\\python voices\\generate_voices.py --only warm-caring firm-reminder
  .venv\\Scripts\\python voices\\generate_voices.py --engine edge --college "ABC College" --college-hi "एबीसी कॉलेज"
  .venv\\Scripts\\python voices\\generate_voices.py --list-voices
"""

import argparse
import json
import sys
import wave
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
TONES = Path(__file__).resolve().parent / "tones.json"
OUT_DIR = ROOT / "server" / "voice-library"
MANIFEST = OUT_DIR / "library.json"

# Windows language IDs (hex LCID as stored in the voice token)
LCIDS = {"en": ["4009", "809", "409", "c09", "1009"],   # en-IN first, then UK, US, AU, CA
         "hi": ["439"],
         "gu": ["447"]}
LANG_NAMES = {"en": "English", "hi": "Hindi", "gu": "Gujarati"}

# OneCore (newer, clearer) voices first, then the classic desktop ones
SAPI_CATEGORIES = [
    r"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech_OneCore\Voices",
    r"HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Speech\Voices",
]
SAFT16kHz16BitMono = 18
SSFMCreateForWrite = 3
SVSFIsXML = 8


# ── SAPI (Windows) ────────────────────────────────────────────────────────
def sapi_voices():
    import comtypes.client
    found, seen = [], set()
    for cat_id in SAPI_CATEGORIES:
        try:
            cat = comtypes.client.CreateObject("SAPI.SpObjectTokenCategory")
            cat.SetId(cat_id, False)
            tokens = cat.EnumerateTokens()
        except Exception:
            continue
        for i in range(tokens.Count):
            tok = tokens.Item(i)
            name = tok.GetAttribute("Name") or tok.GetDescription()
            if name in seen:
                continue
            seen.add(name)
            lcids = [x.strip().lower() for x in (tok.GetAttribute("Language") or "").split(";") if x.strip()]
            found.append({"token": tok, "name": name,
                          "gender": (tok.GetAttribute("Gender") or "").lower(), "lcids": lcids})
    return found


def pick_sapi_voice(voices, language, gender, prefer=()):
    """Best voice for a language: named preferences first, then LCID order, then gender."""
    lang_lcids = LCIDS.get(language, [])
    for want in prefer:
        for v in voices:
            if want.lower() in v["name"].lower() and any(l in v["lcids"] for l in lang_lcids):
                return v
    for lcid in lang_lcids:
        same_lang = [v for v in voices if lcid in v["lcids"]]
        if not same_lang:
            continue
        exact = [v for v in same_lang if v["gender"] == gender]
        return (exact or same_lang)[0]
    return None


def sapi_render(voice, text, settings, out_path):
    import comtypes.client
    rate = max(-10, min(10, int(settings.get("rate", 0))))
    pitch = max(-10, min(10, int(settings.get("pitch", 0))))
    body = escape(text).replace("|", '<silence msec="350"/>')
    xml = f'<pitch absmiddle="{pitch}">{body}</pitch>'

    sp = comtypes.client.CreateObject("SAPI.SpVoice")
    sp.Voice = voice["token"]
    sp.Rate = rate
    sp.Volume = 100
    fmt = comtypes.client.CreateObject("SAPI.SpAudioFormat")
    fmt.Type = SAFT16kHz16BitMono
    stream = comtypes.client.CreateObject("SAPI.SpFileStream")
    stream.Format = fmt
    stream.Open(str(out_path), SSFMCreateForWrite)
    try:
        sp.AudioOutputStream = stream
        sp.Speak(xml, SVSFIsXML)
    finally:
        stream.Close()
    return normalise_wav(out_path)


def normalise_wav(path, target_peak=0.89):
    """Scale 16-bit PCM so every message plays at a similar loudness on the phone."""
    import array
    with wave.open(str(path)) as w:
        params = w.getparams()
        samples = array.array("h", w.readframes(w.getnframes()))
    peak = max((abs(s) for s in samples), default=0)
    if peak > 0:
        gain = (target_peak * 32767) / peak
        samples = array.array("h", (max(-32768, min(32767, int(s * gain))) for s in samples))
    with wave.open(str(path), "wb") as w:
        w.setparams(params)
        w.writeframes(samples.tobytes())
    return params.nframes / params.framerate


# ── edge-tts (optional) ───────────────────────────────────────────────────
def edge_render(text, settings, out_path):
    import asyncio
    import edge_tts  # pip install edge-tts
    plain = " ".join(part.strip() for part in text.split("|"))
    comm = edge_tts.Communicate(plain, settings["voice"],
                                rate=settings.get("rate", "+0%"), pitch=settings.get("pitch", "+0Hz"))
    asyncio.run(comm.save(str(out_path)))
    # edge-tts writes 24 kHz / 48 kbps mono MP3
    return out_path.stat().st_size * 8 / 48000


# ── main ──────────────────────────────────────────────────────────────────
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--engine", choices=["sapi", "edge"], default="sapi")
    ap.add_argument("--college", default="your college", help='Name used in English messages, e.g. "ABC College"')
    ap.add_argument("--college-hi", default="आपके कॉलेज", help="Name used in Hindi messages")
    ap.add_argument("--only", nargs="*", help="Only these message ids")
    ap.add_argument("--list-voices", action="store_true", help="Show the Windows voices this script can use")
    args = ap.parse_args()

    if sys.platform != "win32" and args.engine == "sapi":
        sys.exit("The sapi engine needs Windows. Use --engine edge instead.")

    if args.list_voices:
        for v in sapi_voices():
            print(f"{v['name']:<40} gender={v['gender'] or '?':<7} lang={','.join(v['lcids'])}")
        return

    messages = json.loads(TONES.read_text(encoding="utf-8"))["messages"]
    if args.only:
        messages = [m for m in messages if m["id"] in set(args.only)]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    library = []
    if MANIFEST.exists():
        library = json.loads(MANIFEST.read_text(encoding="utf-8"))
    by_id = {e["id"]: e for e in library}

    voices = sapi_voices() if args.engine == "sapi" else None
    made, skipped = 0, []

    for m in messages:
        text = m["text"].replace("{college}", args.college).replace("{college_hi}", args.college_hi)
        lang_name = LANG_NAMES.get(m["language"], m["language"])
        if args.engine == "sapi":
            v = pick_sapi_voice(voices, m["language"], m["sapi"].get("gender", "female"), m["sapi"].get("prefer", []))
            if not v:
                skipped.append((m["id"], f"no {lang_name} voice installed in Windows"))
                continue
            out = OUT_DIR / f"{m['id']}.wav"
            duration = sapi_render(v, text, m["sapi"], out)
            voice_name = v["name"]
        else:
            out = OUT_DIR / f"{m['id']}.mp3"
            duration = edge_render(text, m["edge"], out)
            voice_name = m["edge"]["voice"]

        # drop an older file of the other format for this id
        for old in OUT_DIR.glob(f"{m['id']}.*"):
            if old != out and old.suffix in (".wav", ".mp3"):
                old.unlink()

        by_id[m["id"]] = {
            "id": m["id"], "title": m["title"], "tone": m["tone"],
            "language": lang_name, "voice": voice_name, "engine": args.engine,
            "duration": round(duration, 1), "file": out.name, "text": text.replace(" | ", " ").replace("|", ""),
        }
        made += 1
        print(f"  ✓ {m['id']:<18} {duration:5.1f}s  {voice_name}  → {out.relative_to(ROOT)}")

    order = {m["id"]: i for i, m in enumerate(json.loads(TONES.read_text(encoding="utf-8"))["messages"])}
    library = sorted(by_id.values(), key=lambda e: order.get(e["id"], 999))
    MANIFEST.write_text(json.dumps(library, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"\n{made} message(s) written to {OUT_DIR.relative_to(ROOT)} (library.json updated).")
    if skipped:
        print("\nSkipped:")
        for mid, why in skipped:
            print(f"  - {mid}: {why}")
        print("\nTo get Hindi / Indian-English voices, either:\n"
              "  • Windows Settings → Time & language → Speech → Add voices → Hindi (India) / English (India),\n"
              "    then run this script again, or\n"
              "  • pip install edge-tts, then run with --engine edge (needs internet).")


if __name__ == "__main__":
    main()
