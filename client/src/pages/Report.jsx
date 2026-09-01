import { useState, useEffect, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import { Pause, Play, Zap, Gauge } from "lucide-react";
import toast from "react-hot-toast";
import api from "../lib/api";
import { Navbar, StatCard, Card, Btn, StatusBadge } from "../components/UI";

const COLORS = { answered: "#10b981", busy: "#f59e0b", no_answer: "#818cf8", failed: "#ef4444", initiated: "#475569" };

const SIP_CHIP = {
  answered:  { color: "var(--success)", bg: "rgba(16,185,129,.12)", label: "Answered", code: "200 OK" },
  busy:      { color: "var(--warn)",     bg: "rgba(245,158,11,.12)", label: "Busy",     code: "486 Busy" },
  no_answer: { color: "#818cf8",         bg: "rgba(99,102,241,.12)", label: "No Ans",  code: "480 No Ans" },
  failed:    { color: "var(--danger)",   bg: "rgba(239,68,68,.12)",  label: "Failed",  code: "408 Timeout" },
  initiated: { color: "#94a3b8",         bg: "rgba(148,163,184,.1)", label: "Dialing", code: "Trying" },
};

function mask(p) {
  return (p || "").replace(/(\d{2})\d+(\d{2})/, (_, a, b) => `${a}${"•".repeat(Math.max(4, (p || "").length - 4))}${b}`);
}

export default function Report() {
  const { id }  = useParams();
  const nav     = useNavigate();
  const user    = JSON.parse(localStorage.getItem("user") || "{}");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");

  const streamRef = useRef(null);

  const fetch = async (silent = false) => {
    try {
      const res = await api.get(`/campaigns/${id}`);
      setData(res.data.campaign);
      if (!silent) setLoading(false);
    } catch (e) {
      toast.error("Failed to load report");
      setLoading(false);
    }
  };

  useEffect(() => { fetch(); }, [id]);

  useEffect(() => {
    if (!data) return;
    if (data.status !== "running" && data.status !== "queued") return;
    const t = setInterval(() => fetch(true), 2000);
    return () => clearInterval(t);
  }, [data?.status]);

  // Auto-scroll the CDR stream to the bottom on new entries.
  useEffect(() => {
    if (streamRef.current) streamRef.current.scrollTop = streamRef.current.scrollHeight;
  }, [data?.callLogs?.length]);

  const act = async (fn, label, silent) => {
    setBusyAction(label);
    try { await fn(); if (!silent) toast.success(label); }
    catch (_) { toast.error("Action failed"); }
    finally { setBusyAction(""); }
  };

  const togglePause = () => {
    if (data.paused) act(() => api.post(`/campaigns/${id}/resume`), "Resumed");
    else act(() => api.post(`/campaigns/${id}/pause`), "Paused");
  };

  const setSpeed = (s) => act(() => api.post(`/campaigns/${id}/speed`, { speed: s }), `Speed ${s}x`, true);

  const instant = () => act(() => api.post(`/campaigns/${id}/instant`), "Campaign complete");

  const download = async () => {
    const res = await api.get(`/campaigns/${id}/report`, { responseType: "blob" });
    const url = window.URL.createObjectURL(res.data);
    const a   = document.createElement("a");
    a.href = url; a.download = `${data.name}-report.csv`; a.click();
    window.URL.revokeObjectURL(url);
  };

  if (loading) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ color: "var(--muted)" }}>Loading report…</div>
    </div>
  );

  if (!data) return null;

  const stats = data.stats || {};
  const pieData = [
    { name: "Answered",  value: stats.answered  || 0, key: "answered" },
    { name: "Busy",      value: stats.busy      || 0, key: "busy" },
    { name: "No Answer", value: stats.no_answer || 0, key: "no_answer" },
    { name: "Failed",    value: stats.failed    || 0, key: "failed" },
    { name: "Pending",   value: stats.initiated || 0, key: "initiated" },
  ].filter(d => d.value > 0);

  const progress = stats.completionPct || 0;
  const isLive   = data.status === "running" || data.status === "queued";

  return (
    <div style={{ minHeight: "100vh" }}>
      <Navbar user={user} onLogout={() => { localStorage.clear(); nav("/login"); }} />
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 20px" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <button onClick={() => nav("/")} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", fontSize: 18 }}>←</button>
              <h2 style={{ fontSize: 20, fontWeight: 700 }}>{data.name}</h2>
              <StatusBadge status={data.status} />
              {data.paused && <span style={{ fontSize: 11, color: "var(--warn)", background: "rgba(245,158,11,.1)", padding: "3px 8px", borderRadius: 20 }}>⏸ Paused</span>}
              {data.mode === "real" && <span style={{ fontSize: 11, color: "var(--success)", background: "rgba(16,185,129,.1)", padding: "3px 8px", borderRadius: 20 }}>🔴 Real Calls</span>}
              {data.mode === "simulation" && <span style={{ fontSize: 11, color: "var(--warn)", background: "rgba(245,158,11,.1)", padding: "3px 8px", borderRadius: 20 }}>🟡 Simulation</span>}
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginLeft: 34 }}>
              Launched {data.launchedAt ? new Date(data.launchedAt).toLocaleString("en-IN") : "—"}
              {data.completedAt && ` · Completed ${new Date(data.completedAt).toLocaleString("en-IN")}`}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {isLive && <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--success)" }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--success)", display: "inline-block", animation: "pulse 1.5s infinite" }} />Live</div>}
            <Btn variant="outline" onClick={download}>↓ Download CSV</Btn>
          </div>
        </div>

        {/* Progress + live controls */}
        {isLive && (
          <Card style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Dispatch Progress</span>
              <span style={{ fontSize: 14, color: "var(--accent)", fontWeight: 700 }}>{progress}%</span>
            </div>
            <div style={{ background: "var(--bg3)", borderRadius: 8, height: 10, overflow: "hidden", display: "flex" }}>
              <div style={{ width: `${stats.done ? (stats.answered / stats.total) * 100 : 0}%`, background: "var(--success)", height: "100%", transition: "width .5s ease" }} />
              <div style={{ width: `${progress}%`, background: "linear-gradient(90deg, #3b82f6, #6366f1)", height: "100%", transition: "width .5s ease" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 12, color: "var(--muted)" }}>
              <span>{stats.done} processed</span>
              <span>{stats.initiated} pending</span>
            </div>

            {/* Controls */}
            <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
              <Btn variant="outline" onClick={togglePause} disabled={!!busyAction} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {data.paused ? <Play size={15} /> : <Pause size={15} />}
                {data.paused ? "Resume" : "Pause"}
              </Btn>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <Gauge size={15} style={{ color: "var(--muted)" }} />
                {[1, 2, 4].map(s => (
                  <button key={s} onClick={() => setSpeed(s)} disabled={!!busyAction}
                    style={{ background: data.speed === s ? "var(--accent)" : "transparent", color: data.speed === s ? "#fff" : "var(--text2)", border: "1px solid var(--border)", padding: "5px 12px", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
                    {s}x
                  </button>
                ))}
              </div>
              <Btn onClick={instant} disabled={!!busyAction || data.mode === "real"} style={{ display: "flex", alignItems: "center", gap: 6, background: "transparent", border: "1px solid var(--warn)", color: "var(--warn)" }}>
                <Zap size={15} /> Instant Complete
              </Btn>
            </div>
          </Card>
        )}

        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 20 }}>
          <StatCard label="Total Contacts" value={stats.total?.toLocaleString("en-IN") || data.totalContacts} />
          <StatCard label="Answered" value={stats.answered?.toLocaleString("en-IN") || 0} color="#10b981" sub={`${stats.deliveryPct || 0}% connect rate`} />
          <StatCard label="Busy" value={stats.busy || 0} color="#f59e0b" />
          <StatCard label="No Answer" value={stats.no_answer || 0} color="#818cf8" />
          <StatCard label="Failed" value={stats.failed || 0} color="#ef4444" />
          <StatCard label="Credits Billed" value={(data.creditsUsed ?? 0).toLocaleString("en-IN")} color="var(--accent)" sub="Only answered calls" />
        </div>

        {/* Charts */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 20 }}>
          <Card>
            <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Delivery Breakdown</h3>
            {pieData.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false} fontSize={11}>
                    {pieData.map((d) => <Cell key={d.key} fill={COLORS[d.key]} />)}
                  </Pie>
                  <Tooltip contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: 8 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--muted)" }}>Processing…</div>}
          </Card>

          <Card>
            <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 16 }}>Status Counts</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={[
                { name: "Answered", value: stats.answered || 0, fill: "#10b981" },
                { name: "Busy",     value: stats.busy     || 0, fill: "#f59e0b" },
                { name: "No Ans",   value: stats.no_answer || 0, fill: "#818cf8" },
                { name: "Failed",   value: stats.failed   || 0, fill: "#ef4444" },
                { name: "Pending",  value: stats.initiated || 0, fill: "#475569" },
              ]} barCategoryGap="30%">
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis dataKey="name" tick={{ fill: "var(--chart-axis)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "var(--chart-axis)", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Bar dataKey="value">
                  {[0,1,2,3,4].map(i => <Cell key={i} fill={["#10b981","#f59e0b","#818cf8","#ef4444","#475569"][i]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>

        {/* CDR terminal stream */}
        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14, alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <h3 style={{ fontSize: 14, fontWeight: 600 }}>Live CDR Stream</h3>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>Phone numbers masked for privacy · last {data.callLogs?.length || 0} events</span>
          </div>
          <div ref={streamRef}
            style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "12px 0", fontFamily: "'JetBrains Mono', Consolas, monospace", fontSize: 12.5, lineHeight: 1.9, maxHeight: 380, overflowY: "auto" }}>
            {(data.callLogs || []).length === 0 ? (
              <div style={{ padding: "8px 16px", color: "var(--muted)" }}>Initializing PRI / SIP telephony channels…</div>
            ) : (
              [...(data.callLogs || [])].reverse().map(log => {
                const chip = SIP_CHIP[log.status] || SIP_CHIP.initiated;
                return (
                  <div key={log._id} style={{ display: "flex", gap: 10, padding: "0 16px", alignItems: "center" }}>
                    <span style={{ color: "var(--muted)", flex: "0 0 auto", width: 30 }}>{log.phone?.slice(-2)}</span>
                    <span style={{ color: "var(--text2)", flex: "0 0 auto" }}>{mask(log.phone)}</span>
                    <span style={{ background: chip.bg, color: chip.color, fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 20, flex: "0 0 auto" }}>{chip.label}</span>
                    <span style={{ color: "var(--muted)", fontSize: 11 }}>{chip.code}</span>
                    {log.retries > 0 && <span style={{ color: "var(--warn)", fontSize: 11, flex: "0 0 auto" }}>retry #{log.retries}</span>}
                    <span style={{ color: "var(--muted)", fontSize: 11, marginLeft: "auto", flex: "0 0 auto" }}>
                      {log.status === "answered" ? `${log.duration}s talk` : log.duration ? `${log.duration}s` : ""}
                      {log.updatedAt ? ` · ${new Date(log.updatedAt).toLocaleTimeString("en-IN")}` : ""}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
