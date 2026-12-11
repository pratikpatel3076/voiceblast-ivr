import { getToken, clearToken } from "../lib/api";

const s = {
  nav: { background: "rgba(17,24,39,0.95)", borderBottom: "1px solid var(--border)", padding: "0 24px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", backdropFilter: "blur(12px)", position: "sticky", top: 0, zIndex: 50 },
  logo: { display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 17, letterSpacing: "-0.5px" },
  accent: { color: "var(--accent)" },
  navRight: { display: "flex", alignItems: "center", gap: 12 },
  creditBadge: { background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.3)", color: "var(--accent)", padding: "4px 12px", borderRadius: 20, fontSize: 13, fontWeight: 600 },
  card: { background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 20 },
  statCard: { background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: "16px 20px" },
  statLabel: { fontSize: 12, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 },
  statValue: { fontSize: 28, fontWeight: 800, letterSpacing: "-1px" },
  btn: { padding: "10px 20px", borderRadius: "var(--radius-sm)", border: "none", fontWeight: 600, fontSize: 14, cursor: "pointer", transition: "opacity .15s" },
  btnPrimary: { background: "var(--accent)", color: "#fff" },
  btnOutline: { background: "transparent", border: "1px solid var(--border)", color: "var(--text2)" },
  input: { width: "100%", background: "var(--bg3)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", padding: "10px 14px", color: "var(--text)", fontSize: 14, outline: "none" },
  label: { display: "block", fontSize: 13, color: "var(--text2)", marginBottom: 6, fontWeight: 500 },
};

export const Navbar = ({ user }) => {
  const loggedIn = !!getToken();
  const logout = () => { clearToken(); window.location.assign("/login"); };
  return (
    <nav style={s.nav}>
      <div style={s.logo}>📣 Voice<span style={s.accent}>Blast</span></div>
      <div style={s.navRight}>
        {user && <span style={s.creditBadge}>⚡ {user.creditBalance?.toLocaleString("en-IN") ?? "—"} credits</span>}
        {loggedIn && (
          <button onClick={logout} style={{ background: "none", border: "1px solid var(--border)", color: "var(--text2)", padding: "4px 10px", borderRadius: 20, fontSize: 12, cursor: "pointer" }}>
            Log out
          </button>
        )}
      </div>
    </nav>
  );
};

// Shows whether calls are real or simulated, and why real calling is blocked.
export const ModeBadge = ({ config, compact = false }) => {
  if (!config) return null;
  const pill = { fontSize: 12, padding: "3px 10px", borderRadius: 20, whiteSpace: "nowrap", display: "inline-block" };
  if (config.callMode === "simulation")
    return <span style={{ ...pill, color: "var(--warn)", background: "rgba(245,158,11,.1)" }}>🟡 Simulation{compact ? "" : ": no phones will ring"}</span>;
  if (!config.callingReady)
    return <span style={{ ...pill, color: "var(--danger)", background: "rgba(239,68,68,.1)" }}>⚠ {compact ? "Not ready" : "Real calling not ready"}</span>;
  return <span style={{ ...pill, color: "var(--success)", background: "rgba(16,185,129,.1)" }}>🔴 Real calls{compact ? "" : ` (${config.provider})`}</span>;
};

export const CallingProblems = ({ config }) => {
  if (!config || config.callingReady || !config.callingProblems?.length) return null;
  return (
    <div style={{ background: "rgba(239,68,68,.08)", border: "1px solid rgba(239,68,68,.3)", borderRadius: "var(--radius)", padding: "14px 18px", marginBottom: 20, fontSize: 13 }}>
      <div style={{ fontWeight: 700, color: "var(--danger)", marginBottom: 6 }}>Real calling is switched on but can't start yet. Fix these in the server settings:</div>
      <ul style={{ paddingLeft: 18, color: "var(--text2)", lineHeight: 1.6 }}>
        {config.callingProblems.map(p => <li key={p}>{p}</li>)}
      </ul>
    </div>
  );
};

export const StatCard = ({ label, value, color = "var(--text)", sub }) => (
  <div style={s.statCard}>
    <div style={s.statLabel}>{label}</div>
    <div style={{ ...s.statValue, color }}>{value}</div>
    {sub && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{sub}</div>}
  </div>
);

export const Card = ({ children, style }) => <div style={{ ...s.card, ...style }}>{children}</div>;

export const Btn = ({ children, onClick, variant = "primary", disabled, style, type = "button" }) => (
  <button type={type} onClick={onClick} disabled={disabled} style={{ ...s.btn, ...(variant === "primary" ? s.btnPrimary : s.btnOutline), opacity: disabled ? 0.5 : 1, ...style }}>
    {children}
  </button>
);

export const Input = ({ label, ...props }) => (
  <div style={{ marginBottom: 14 }}>
    {label && <label style={s.label}>{label}</label>}
    <input style={s.input} {...props} />
  </div>
);

export const StatusBadge = ({ status }) => {
  const map = {
    answered:  { bg: "rgba(16,185,129,.15)", color: "#10b981", label: "Answered" },
    busy:      { bg: "rgba(245,158,11,.15)", color: "#f59e0b", label: "Busy" },
    no_answer: { bg: "rgba(99,102,241,.15)", color: "#818cf8", label: "No Answer" },
    failed:    { bg: "rgba(239,68,68,.15)",  color: "#ef4444", label: "Failed" },
    initiated: { bg: "rgba(148,163,184,.1)", color: "#94a3b8", label: "Pending" },
    running:   { bg: "rgba(59,130,246,.15)", color: "#3b82f6", label: "Running" },
    queued:    { bg: "rgba(148,163,184,.1)", color: "#94a3b8", label: "Queued" },
    completed: { bg: "rgba(16,185,129,.15)", color: "#10b981", label: "Completed" },
    cancelled: { bg: "rgba(239,68,68,.1)",   color: "#ef4444", label: "Cancelled" },
  };
  const m = map[status] || map.initiated;
  return (
    <span style={{ background: m.bg, color: m.color, fontSize: 11, fontWeight: 600, padding: "3px 8px", borderRadius: 20, whiteSpace: "nowrap" }}>
      {m.label}
    </span>
  );
};

export const styles = s;
