import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api from "../lib/api";
import { Navbar, StatCard, Btn, StatusBadge, ModeBadge, CallingProblems } from "../components/UI";

const PLANS = {
  starter:  { credits: 25000, price: 4500,  label: "Starter" },
  business: { credits: 50000, price: 9000,  label: "Business" },
  admin:    { credits: 100000, price: 16000, label: "Admin" },
};

export default function Dashboard() {
  const nav = useNavigate();
  const [user, setUser]           = useState({});
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [config, setConfig]       = useState(null);

  useEffect(() => {
    api.get("/config").then(({ data }) => setConfig(data)).catch(() => {});
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const [balanceRes, campRes] = await Promise.all([api.get("/credits/balance"), api.get("/campaigns")]);
      setUser({
        creditBalance: balanceRes.data.balance,
        creditExpiry: balanceRes.data.expiry,
        plan: balanceRes.data.plan,
      });
      setCampaigns(campRes.data.campaigns);
    } catch { toast.error("Failed to load data"); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Poll while any campaign is running
  useEffect(() => {
    const hasRunning = campaigns.some(c => c.status === "running" || c.status === "queued");
    if (!hasRunning) return;
    const id = setInterval(fetchAll, 4000);
    return () => clearInterval(id);
  }, [campaigns, fetchAll]);

  const topup = async (plan) => {
    try {
      const { data } = await api.post("/credits/demo-topup", { plan });
      toast.success(`Added ${PLANS[plan].credits.toLocaleString("en-IN")} credits!`);
      setUser(u => ({ ...u, creditBalance: data.balance }));
    } catch (e) { toast.error(e.response?.data?.error || "Failed"); }
  };

  const totalCalls     = campaigns.reduce((a, c) => a + (c.totalContacts || 0), 0);
  const activeCampaigns = campaigns.filter(c => c.status === "running").length;

  return (
    <div style={{ minHeight: "100vh" }}>
      <Navbar user={user} />

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "28px 20px" }}>
        <div style={{ marginBottom: 16 }}><ModeBadge config={config} /></div>
        <CallingProblems config={config} />
        {/* Stats */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginBottom: 28 }}>
          <StatCard label="Credit Balance" value={user.creditBalance?.toLocaleString("en-IN") ?? "—"} color="var(--accent)" sub="Available calls" />
          <StatCard label="Total Campaigns" value={campaigns.length} sub="All time" />
          <StatCard label="Total Calls" value={totalCalls.toLocaleString("en-IN")} sub="Across all campaigns" />
          <StatCard label="Active Now" value={activeCampaigns} color="var(--success)" sub="Running campaigns" />
        </div>

        {/* Actions */}
        <div style={{ display: "flex", gap: 10, marginBottom: 24, flexWrap: "wrap" }}>
          <Btn onClick={() => nav("/new")}>＋ New Campaign</Btn>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {config?.allowDemoTopup !== false && Object.entries(PLANS).map(([key, p]) => (
              <button key={key} onClick={() => topup(key)} style={{ background: "rgba(99,102,241,.1)", border: "1px solid rgba(99,102,241,.3)", color: "#818cf8", padding: "8px 14px", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
                + {p.credits.toLocaleString("en-IN")} credits (demo)
              </button>
            ))}
          </div>
        </div>

        {/* Campaign table */}
        <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "var(--radius)", overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 600 }}>Your Campaigns</span>
            {loading && <span style={{ fontSize: 13, color: "var(--muted)" }}>Loading…</span>}
          </div>

          {campaigns.length === 0 && !loading ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "var(--muted)" }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
              <p>No campaigns yet. Launch your first bulk voice call!</p>
              <Btn onClick={() => nav("/new")} style={{ marginTop: 16 }}>Create Campaign</Btn>
            </div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)" }}>
                  {["Campaign", "Contacts", "Credits Used", "Status", "Mode", ""].map(h => (
                    <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontSize: 12, color: "var(--muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: .5 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {campaigns.map(c => (
                  <tr key={c._id} style={{ borderBottom: "1px solid var(--border)" }}
                    onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,.02)"}
                    onMouseLeave={e => e.currentTarget.style.background = ""}>
                    <td style={{ padding: "12px 16px" }}>
                      <div style={{ fontWeight: 600 }}>{c.name}</div>
                      <div style={{ fontSize: 12, color: "var(--muted)" }}>
                        {new Date(c.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                      </div>
                    </td>
                    <td style={{ padding: "12px 16px" }}>{c.totalContacts?.toLocaleString("en-IN")}</td>
                    <td style={{ padding: "12px 16px" }}>{c.creditsUsed?.toLocaleString("en-IN")}</td>
                    <td style={{ padding: "12px 16px" }}><StatusBadge status={c.status} /></td>
                    <td style={{ padding: "12px 16px" }}>
                      <span style={{ fontSize: 12, color: c.mode === "real" ? "var(--success)" : "var(--muted)" }}>
                        {c.mode === "real" ? "🔴 Real" : "🟡 Sim"}
                      </span>
                    </td>
                    <td style={{ padding: "12px 16px" }}>
                      <button onClick={() => nav(`/report/${c._id}`)}
                        style={{ background: "transparent", border: "1px solid var(--border)", color: "var(--accent)", padding: "5px 12px", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: 12 }}>
                        View Report →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
