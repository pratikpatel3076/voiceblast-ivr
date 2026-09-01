import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api from "../lib/api";
import { Navbar, Card, Btn, Input } from "../components/UI";

export default function NewCampaign() {
  const nav     = useNavigate();
  const user    = JSON.parse(localStorage.getItem("user") || "{}");
  const fileRef = useRef();

  const [name, setName]         = useState("");
  const [audioUrl, setAudioUrl] = useState("");
  const [audioName, setAudioName] = useState("");
  const [contacts, setContacts] = useState("");
  const [uploading, setUploading] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [drag, setDrag]         = useState(false);

  const phoneCount       = contacts.split(/[\n,]+/).map(p => p.trim()).filter(p => p.length >= 7).length;
  const insufficient     = phoneCount > (user.creditBalance || 0);
  const canLaunch        = name.trim() && audioUrl && phoneCount > 0 && !insufficient;

  const uploadAudio = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("audio", file);
      const { data } = await api.post("/upload/audio", fd);
      setAudioUrl(data.url);
      setAudioName(data.filename);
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
    if (!name.trim())    return toast.error("Enter a campaign name");
    if (!audioUrl)       return toast.error("Upload an audio clip first");
    if (phoneCount === 0) return toast.error("Enter at least one phone number");
    if (user.creditBalance < phoneCount)
      return toast.error(`Need ${phoneCount} credits, you have ${user.creditBalance}`);

    setLaunching(true);
    try {
      const { data } = await api.post("/campaigns", { name: name.trim(), audioUrl, audioFilename: audioName, contacts });
      toast.success("Campaign launched!");
      nav(`/report/${data.campaign._id}`);
    } catch (e) {
      toast.error(e.response?.data?.error || "Launch failed");
    } finally { setLaunching(false); }
  };

  return (
    <div style={{ minHeight: "100vh" }}>
      <Navbar user={user} onLogout={() => { localStorage.clear(); nav("/login"); }} />
      <div style={{ maxWidth: 720, margin: "0 auto", padding: "32px 20px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
          <button onClick={() => nav("/")} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", fontSize: 20 }}>←</button>
          <h2 style={{ fontSize: 20, fontWeight: 700 }}>New Campaign</h2>
        </div>

        {/* Campaign Name */}
        <Card style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: "var(--text2)" }}>1 · Campaign Name</h3>
          <Input placeholder="e.g. Diwali Sale Promo" value={name} onChange={e => setName(e.target.value)} />
        </Card>

        {/* Audio Upload */}
        <Card style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: "var(--text2)" }}>2 · Voice Message (MP3 / WAV, max 15s)</h3>
          <div
            onDrop={handleDrop}
            onDragOver={e => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onClick={() => fileRef.current?.click()}
            style={{ border: `2px dashed ${drag ? "var(--accent)" : "var(--border)"}`, borderRadius: "var(--radius-sm)", padding: "32px 20px", textAlign: "center", cursor: "pointer", transition: "border-color .15s", background: drag ? "rgba(59,130,246,.05)" : "transparent" }}>
            {audioUrl ? (
              <div>
                <div style={{ fontSize: 28, marginBottom: 6 }}>🎙️</div>
                <div style={{ fontWeight: 600, color: "var(--success)" }}>{audioName}</div>
                <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>Click to replace</div>
                <audio controls src={`http://localhost:5000${audioUrl}`} style={{ marginTop: 12, width: "100%" }} />
              </div>
            ) : (
              <div>
                <div style={{ fontSize: 36, marginBottom: 8 }}>🎵</div>
                <div style={{ fontWeight: 600 }}>{uploading ? "Uploading…" : "Drop audio here or click to upload"}</div>
                <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}>MP3, WAV, OGG · max 10MB · max 15 seconds</div>
              </div>
            )}
          </div>
          <input ref={fileRef} type="file" accept="audio/*" style={{ display: "none" }} onChange={e => uploadAudio(e.target.files[0])} />
        </Card>

        {/* Contacts */}
        <Card style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--text2)" }}>3 · Phone Numbers</h3>
            {phoneCount > 0 && (
              <span style={{ fontSize: 13, color: "var(--accent)", fontWeight: 600 }}>
                {phoneCount.toLocaleString("en-IN")} numbers detected
              </span>
            )}
          </div>
          <textarea
            value={contacts}
            onChange={e => setContacts(e.target.value)}
            placeholder={"Paste numbers — one per line or comma-separated:\n9999999999\n8888888888\n+91 7777777777"}
            rows={8}
            style={{ width: "100%", background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "10px 14px", color: "var(--text)", fontSize: 14, outline: "none", resize: "vertical", fontFamily: "monospace" }}
          />
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 6 }}>
            You have <strong style={{ color: "var(--accent)" }}>{user.creditBalance?.toLocaleString("en-IN")}</strong> credits.
            Credits are reserved upfront and <strong>only answered calls are billed</strong> — the rest are refunded on completion.
          </div>
          {insufficient && (
            <div style={{ marginTop: 12, background: "rgba(239,68,68,.1)", border: "1px solid rgba(239,68,68,.35)", color: "var(--danger)", padding: "10px 14px", borderRadius: "var(--radius-sm)", fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}>
              <span>⚠️</span>
              <span>Insufficient credits. {phoneCount.toLocaleString("en-IN")} calls need credits — you have {user.creditBalance?.toLocaleString("en-IN")}. Top up balances or reduce the contact list.</span>
            </div>
          )}
        </Card>

        {/* Summary + Launch */}
        {phoneCount > 0 && audioUrl && name && (
          <Card style={{ marginBottom: 16, background: "rgba(59,130,246,.05)", borderColor: "rgba(59,130,246,.2)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, textAlign: "center" }}>
              <div><div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 2 }}>TOTAL CALLS</div><div style={{ fontSize: 22, fontWeight: 800 }}>{phoneCount.toLocaleString("en-IN")}</div></div>
              <div><div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 2 }}>CREDITS RESERVED</div><div style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>{phoneCount.toLocaleString("en-IN")}</div></div>
              <div><div style={{ fontSize: 11, color: "var(--muted)", marginBottom: 2 }}>MODE</div><div style={{ fontSize: 14, fontWeight: 700, color: "var(--warn)", marginTop: 4 }}>🟡 Simulation</div></div>
            </div>
            <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 10, textAlign: "center" }}>
              Billing model: reserve {phoneCount.toLocaleString("en-IN")}, bill only answered calls, refund the rest.
            </div>
          </Card>
        )}

        <div style={{ display: "flex", gap: 10 }}>
          <Btn variant="outline" onClick={() => nav("/")} style={{ flex: 1 }}>Cancel</Btn>
          <Btn onClick={launch} disabled={launching || !canLaunch} style={{ flex: 2, background: "linear-gradient(135deg, #3b82f6, #6366f1)" }}>
            {launching ? "Launching…" : insufficient ? `Insufficient credits` : `🚀 Launch Campaign (${phoneCount.toLocaleString("en-IN")} calls)`}
          </Btn>
        </div>
      </div>
    </div>
  );
}
