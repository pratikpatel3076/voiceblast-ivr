import { useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api, { assetUrl } from "../lib/api";
import { parseContacts } from "../lib/phones";
import { Navbar, Card, Btn, Input, ModeBadge, CallingProblems } from "../components/UI";

const h3 = { fontSize: 14, fontWeight: 600, marginBottom: 12, color: "var(--text2)" };

export default function NewCampaign() {
  const nav     = useNavigate();
  const [user, setUser]     = useState({});
  const [config, setConfig] = useState(null);
  const [voices, setVoices] = useState([]);
  const fileRef = useRef();

  const [name, setName]           = useState("");
  const [audio, setAudio]         = useState(null);   // { url, name, duration, source }
  const [contacts, setContacts]   = useState("");
  const [uploading, setUploading] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [drag, setDrag]           = useState(false);

  useEffect(() => {
    api.get("/credits/balance")
      .then(({ data }) => setUser({ creditBalance: data.balance, creditExpiry: data.expiry, plan: data.plan }))
      .catch(() => toast.error("Failed to load credit balance"));
    api.get("/config").then(({ data }) => setConfig(data)).catch(() => {});
    api.get("/voices").then(({ data }) => setVoices(data.voices || [])).catch(() => {});
  }, []);

  const parsed     = useMemo(() => parseContacts(contacts), [contacts]);
  const phoneCount = parsed.phones.length;
  const maxSecs    = config?.maxAudioSeconds || 45;
  const realReady  = !config || config.callMode === "simulation" || config.callingReady;

  const uploadAudio = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("audio", file);
      const { data } = await api.post("/upload/audio", fd);
      setAudio({ url: data.url, name: data.filename, duration: data.duration, source: "upload" });
      toast.success("Audio uploaded ✓");
    } catch (e) {
      toast.error(e.response?.data?.error || "Upload failed");
    } finally { setUploading(false); }
  };

  const handleDrop = (e) => {
    e.preventDefault(); setDrag(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadAudio(file);
  };

  const launch = async () => {
    if (!name.trim())     return toast.error("Enter a campaign name");
    if (!audio)           return toast.error("Upload an audio clip or pick a ready-made voice");
    if (phoneCount === 0) return toast.error("Enter at least one valid mobile number");
    if (user.creditBalance < phoneCount)
      return toast.error(`Need ${phoneCount} credits, you have ${user.creditBalance}`);

    setLaunching(true);
    try {
      const { data } = await api.post("/campaigns", { name: name.trim(), audioUrl: audio.url, audioFilename: audio.name, contacts });
      toast.success("Campaign launched!");
      nav(`/report/${data.campaign._id}`);
    } catch (e) {
      toast.error(e.response?.data?.error || "Launch failed", { duration: 8000 });
    } finally { setLaunching(false); }
  };

  return (
    <div style={{ minHeight: "100vh" }}>
      <Navbar user={user} />
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "32px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
          <button onClick={() => nav("/")} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", fontSize: 20 }}>←</button>
          <h2 style={{ fontSize: 20, fontWeight: 700 }}>New Campaign</h2>
          <ModeBadge config={config} />
        </div>
        <CallingProblems config={config} />

        {/* Campaign Name */}
        <Card style={{ marginBottom: 16 }}>
          <h3 style={h3}>1 · Campaign Name</h3>
          <Input placeholder="e.g. BCA Sem 3 – attendance follow-up" maxLength={100} value={name} onChange={e => setName(e.target.value)} />
        </Card>

        {/* Audio */}
        <Card style={{ marginBottom: 16 }}>
          <h3 style={h3}>2 · Voice Message</h3>

          {voices.length > 0 && (
            <>
              <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10 }}>Pick a ready-made message…</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 10, marginBottom: 16 }}>
                {voices.map(v => {
                  const selected = audio?.url === v.url;
                  return (
                    <div key={v.id} style={{ border: `1px solid ${selected ? "var(--accent)" : "var(--border)"}`, background: selected ? "rgba(59,130,246,.08)" : "var(--bg3)", borderRadius: "var(--radius-sm)", padding: 12 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, fontSize: 13 }}>{v.title}</span>
                        <span style={{ fontSize: 11, color: "var(--muted)", whiteSpace: "nowrap" }}>{v.language} · {Math.round(v.duration)}s</span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text2)", marginBottom: 8, lineHeight: 1.4 }}>{v.tone}</div>
                      <audio controls preload="none" src={assetUrl(v.url)} style={{ width: "100%", height: 32, marginBottom: 8 }} />
                      <Btn variant={selected ? "primary" : "outline"} onClick={() => setAudio({ url: v.url, name: `${v.title}.mp3`, duration: v.duration, source: "library" })} style={{ width: "100%", padding: "6px 10px", fontSize: 12 }}>
                        {selected ? "✓ Selected" : "Use this message"}
                      </Btn>
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10 }}>…or upload your own recording:</div>
            </>
          )}

          <div
            onDrop={handleDrop}
            onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onClick={() => fileRef.current?.click()}
            style={{ border: `2px dashed ${drag ? "var(--accent)" : "var(--border)"}`, borderRadius: "var(--radius-sm)", padding: "28px 20px", textAlign: "center", cursor: "pointer", transition: "border-color .15s", background: drag ? "rgba(59,130,246,.05)" : "transparent" }}>
            {audio?.source === "upload" ? (
              <div>
                <div style={{ fontSize: 28, marginBottom: 6 }}>🎙️</div>
                <div style={{ fontWeight: 600, color: "var(--success)" }}>{audio.name}{audio.duration ? ` · ${audio.duration}s` : ""}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>Click to replace</div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: 32, marginBottom: 8 }}>🎵</div>
                <div style={{ fontWeight: 600 }}>{uploading ? "Uploading…" : "Drop audio here or click to upload"}</div>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>MP3 or WAV · max 10MB · max {maxSecs} seconds</div>
              </div>
            )}
          </div>
          {audio?.source === "upload" && (
            <audio controls src={assetUrl(audio.url)} style={{ marginTop: 12, width: "100%" }} />
          )}
          <input ref={fileRef} type="file" accept=".mp3,.wav,audio/mpeg,audio/wav" style={{ display: "none" }} onChange={e => { uploadAudio(e.target.files[0]); e.target.value = ""; }} />
        </Card>

        {/* Contacts */}
        <Card style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
            <h3 style={{ ...h3, marginBottom: 0 }}>3 · Phone Numbers</h3>
            {(phoneCount > 0 || parsed.invalid.length > 0) && (
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                <span style={{ color: "var(--accent)" }}>{phoneCount.toLocaleString("en-IN")} valid</span>
                {parsed.duplicates > 0 && <span style={{ color: "var(--muted)" }}> · {parsed.duplicates} duplicate</span>}
                {parsed.invalid.length > 0 && <span style={{ color: "var(--danger)" }} title={parsed.invalid.slice(0, 10).join("\n")}> · {parsed.invalid.length} invalid (skipped)</span>}
              </span>
            )}
          </div>
          <textarea
            value={contacts}
            onChange={e => setContacts(e.target.value)}
            placeholder={"Paste Indian mobile numbers, one per line or comma-separated:\n9876543210\n+91 98765 43211\n09876543212"}
            rows={8}
            style={{ width: "100%", background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "10px 14px", color: "var(--text)", fontSize: 14, outline: "none", resize: "vertical", fontFamily: "monospace" }}
          />
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
            You have <strong style={{ color: "var(--accent)" }}>{user.creditBalance?.toLocaleString("en-IN")}</strong> credits.
            This campaign will use <strong style={{ color: phoneCount > (user.creditBalance || 0) ? "var(--danger)" : "var(--text)" }}>{phoneCount.toLocaleString("en-IN")}</strong>.
          </div>
        </Card>

        {/* Summary + Launch */}
        {phoneCount > 0 && audio && name && (
          <Card style={{ marginBottom: 16, background: "rgba(59,130,246,.05)", borderColor: "rgba(59,130,246,.2)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, textAlign: "center" }}>
              <div><div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 2 }}>TOTAL CALLS</div><div style={{ fontSize: 22, fontWeight: 800 }}>{phoneCount.toLocaleString("en-IN")}</div></div>
              <div><div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 2 }}>CREDITS USED</div><div style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>{phoneCount.toLocaleString("en-IN")}</div></div>
              <div><div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 2 }}>MODE</div><div style={{ marginTop: 6 }}><ModeBadge config={config} compact /></div></div>
            </div>
          </Card>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <Btn variant="outline" onClick={() => nav("/")} style={{ flex: 1 }}>Cancel</Btn>
          <Btn onClick={launch} disabled={launching || !realReady || !name || !audio || phoneCount === 0} style={{ flex: 2, background: "linear-gradient(135deg, #3b82f6, #6366f1)" }}>
            {launching ? "Launching…" : `🚀 Launch Campaign (${phoneCount.toLocaleString("en-IN")} calls)`}
          </Btn>
        </div>
      </div>
    </div>
  );
}
