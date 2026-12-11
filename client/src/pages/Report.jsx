import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid } from "recharts";
import toast from "react-hot-toast";
import api from "../lib/api";
import { Navbar, StatCard, Card, Btn, StatusBadge } from "../components/UI";

const COLORS = { answered: "#10b981", busy: "#f59e0b", no_answer: "#818cf8", failed: "#ef4444", cancelled: "#64748b", initiated: "#475569" };

export default function Report() {
  const { id }  = useParams();
  const nav     = useNavigate();
  const [user, setUser] = useState({});
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [stopping, setStopping] = useState(false);

  const loadBalance = useCallback(() => {
    api.get("/credits/balance")
      .then(({ data }) => setUser({ creditBalance: data.balance, creditExpiry: data.expiry, plan: data.plan }))
      .catch(() => {});
  }, []);
  useEffect(() => { loadBalance(); }, [loadBalance]);

  const load = useCallback(async (silent = false) => {
    try {
      const res = await api.get(`/campaigns/${id}`);
      setData(res.data.campaign);
    } catch (e) {
      if (!silent) toast.error(e.response?.data?.error || "Failed to load report");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Poll while running
  const status = data?.status;
  useEffect(() => {
    if (status !== "running" && status !== "queued") return;
    const t = setInterval(() => load(true), 2000);
    return () => clearInterval(t);
  }, [status, load]);

  const download = async (format) => {
    const path = format === "xlsx" ? "report.xlsx" : "report";
    try {
      const res = await api.get(`/campaigns/${id}/${path}`, { responseType: "blob" });
      const url = window.URL.createObjectURL(res.data);
      const a   = document.createElement("a");
      a.href = url; a.download = `${data.name}-report.${format}`; a.click();
      window.URL.revokeObjectURL(url);
    } catch { toast.error("Could not download the report"); }
  };

  const stop = async () => {
    if (!window.confirm("Stop this campaign? Numbers that haven't been called yet will be skipped and their credits refunded.")) return;
    setStopping(true);
    try {
      const { data: r } = await api.delete(`/campaigns/${id}`);
      toast.success(`Campaign stopped. ${r.refunded} credit${r.refunded === 1 ? "" : "s"} refunded.`);
      load(true); loadBalance();
    } catch (e) {
      toast.error(e.response?.data?.error || "Could not stop the campaign");
    } finally { setStopping(false); }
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
    { name: "Cancelled", value: stats.cancelled || 0, key: "cancelled" },
    { name: "Pending",   value: stats.initiated || 0, key: "initiated" },
  ].filter(d => d.value > 0);

  const progress = stats.completionPct || 0;
  const isLive   = data.status === "running" || data.status === "queued";

  return (
    <div style={{ minHeight: "100vh" }}>
      <Navbar user={user} />
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 20px" }}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
              <button onClick={() => nav("/")} style={{ background: "none", border: "none", color: "var(--muted)", cursor: "pointer", fontSize: 18 }}>←</button>
              <h2 style={{ fontSize: 20, fontWeight: 700 }}>{data.name}</h2>
              <StatusBadge status={data.status} />
              {data.mode === "real" && <span style={{ fontSize: 11, color: "var(--success)", background: "rgba(16,185,129,.1)", padding: "3px 8px", borderRadius: 20 }}>🔴 Real Calls</span>}
              {data.mode === "simulation" && <span style={{ fontSize: 11, color: "var(--warn)", background: "rgba(245,158,11,.1)", padding: "3px 8px", borderRadius: 20 }}>🟡 Simulation</span>}
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)", marginLeft: 34 }}>
              Launched {data.launchedAt ? new Date(data.launchedAt).toLocaleString("en-IN") : "—"}
              {data.completedAt && ` · Completed ${new Date(data.completedAt).toLocaleString("en-IN")}`}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {isLive && <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--success)" }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--success)", display: "inline-block", animation: "pulse 1.5s infinite" }} />Live updating</div>}
            {isLive && <Btn variant="outline" onClick={stop} disabled={stopping} style={{ color: "var(--danger)", borderColor: "rgba(239,68,68,.4)" }}>{stopping ? "Stopping…" : "■ Stop campaign"}</Btn>}
            <Btn variant="outline" onClick={() => download("xlsx")}>↓ Download Excel</Btn>
            <Btn variant="outline" onClick={() => download("csv")}>↓ CSV</Btn>
          </div>
        </div>

        {/* Progress Bar */}
        {isLive && (
          <Card style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>Dispatch Progress</span>
              <span style={{ fontSize: 14, color: "var(--accent)", fontWeight: 700 }}>{progress}%</span>
            </div>
            <div style={{ background: "var(--bg3)", borderRadius: 8, height: 10, overflow: "hidden" }}>
              <div style={{ width: `${progress}%`, background: "linear-gradient(90deg, #3b82f6, #6366f1)", height: "100%", borderRadius: 8, transition: "width .5s ease" }} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6, fontSize: 12, color: "var(--muted)" }}>
              <span>{stats.done} processed</span>
              <span>{stats.initiated} pending</span>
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
          <StatCard label="Credits Used" value={data.creditsUsed?.toLocaleString("en-IN")} color="var(--muted)" />
        </div>

        {/* Sentiment stats */}
        {(() => {
          // counts come from the server and cover every call, not just the last 100
          const sc   = stats.sentiment || {};
          const pos  = sc.positive || 0;
          const neg  = sc.negative || 0;
          const neu  = sc.neutral || 0;
          const norsp= sc.no_response || 0;
          const total= pos + neg + neu + norsp;
          if (total === 0) return null;
          return (
            <Card style={{ marginBottom: 20, background: "rgba(16,185,129,.04)", borderColor: "rgba(16,185,129,.2)" }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12, color: "var(--text2)" }}>Response Sentiment</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
                {[
                  { label: "👍 Positive", value: pos,   color: "#10b981", bg: "rgba(16,185,129,.1)" },
                  { label: "👎 Negative", value: neg,   color: "#ef4444", bg: "rgba(239,68,68,.1)"  },
                  { label: "😐 Neutral",  value: neu,   color: "#94a3b8", bg: "rgba(148,163,184,.1)"},
                  { label: "🔇 No Response", value: norsp, color: "#64748b", bg: "rgba(100,116,139,.1)"},
                ].map(s => (
                  <div key={s.label} style={{ background: s.bg, borderRadius: 10, padding: "12px 14px" }}>
                    <div style={{ fontSize: 11, color: s.color, fontWeight: 600, marginBottom: 4 }}>{s.label}</div>
                    <div style={{ fontSize: 24, fontWeight: 800, color: s.color }}>{s.value}</div>
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      {total ? Math.round(s.value / total * 100) : 0}% of finished calls
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          );
        })()}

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
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,.05)" />
                <XAxis dataKey="name" tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: 8 }} />
                <Bar dataKey="value">
                  {[0,1,2,3,4].map(i => <Cell key={i} fill={["#10b981","#f59e0b","#818cf8","#ef4444","#475569"][i]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>

        {/* Call log sample */}
        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14, alignItems: "center" }}>
            <h3 style={{ fontSize: 14, fontWeight: 600 }}>Call Log (last 100)</h3>
            <span style={{ fontSize: 12, color: "var(--muted)" }}>Phone numbers masked for privacy</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)" }}>
                  {["#","Phone","Status","Sentiment","Transcript","Duration","Called At"].map(h => (
                    <th key={h} style={{ padding: "8px 12px", textAlign: "left", fontSize: 11, color: "var(--muted)", fontWeight: 600, textTransform: "uppercase" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(data.callLogs || []).map((log, i) => {
                  const sentMap = {
                    positive:    { icon: "👍", color: "#10b981", label: "Positive" },
                    negative:    { icon: "👎", color: "#ef4444", label: "Negative" },
                    neutral:     { icon: "😐", color: "#94a3b8", label: "Neutral"  },
                    no_response: { icon: "🔇", color: "#64748b", label: "—"        },
                  };
                  const sent = sentMap[log.sentiment] || null;
                  return (
                  <tr key={log._id} style={{ borderBottom: "1px solid rgba(255,255,255,.04)" }}>
                    <td style={{ padding: "8px 12px", color: "var(--muted)" }}>{i + 1}</td>
                    <td style={{ padding: "8px 12px", fontFamily: "monospace" }}>
                      {log.phone?.replace(/^(\+?\d{4})\d+(\d{2})$/, "$1••••$2")}
                    </td>
                    <td style={{ padding: "8px 12px" }} title={log.error || ""}>
                      <StatusBadge status={log.status} />
                      {log.error && <div style={{ fontSize: 11, color: "var(--danger)", marginTop: 4, maxWidth: 220, whiteSpace: "normal" }}>{log.error}</div>}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      {sent ? (
                        <span style={{ color: sent.color, fontSize: 12, fontWeight: 600 }}>
                          {sent.icon} {sent.label}
                        </span>
                      ) : "—"}
                    </td>
                    <td style={{ padding: "8px 12px", fontSize: 12, color: "var(--text2)", maxWidth: 200 }}>
                      <span title={log.transcript || ""} style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", display: "block" }}>
                        {log.transcript || "—"}
                      </span>
                      {log.recordingUrl && <a href={log.recordingUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: "var(--accent)" }}>▶ recording</a>}
                    </td>
                    <td style={{ padding: "8px 12px", color: "var(--muted)" }}>
                      {log.duration ? `${log.duration}s` : "—"}
                    </td>
                    <td style={{ padding: "8px 12px", color: "var(--muted)", fontSize: 12 }}>
                      {log.calledAt ? new Date(log.calledAt).toLocaleTimeString("en-IN") : "—"}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <style>{`@keyframes pulse { 0%,100% { opacity:1; } 50% { opacity:.4; } }`}</style>
    </div>
  );
}
