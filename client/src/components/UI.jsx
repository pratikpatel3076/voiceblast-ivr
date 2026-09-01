import { useNavigate } from "react-router-dom";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "../lib/theme";

const s = {
  nav: { background: "var(--nav-bg)", borderBottom: "1px solid var(--border)", padding: "0 24px", height: 56, display: "flex", alignItems: "center", justifyContent: "space-between", backdropFilter: "blur(12px)", position: "sticky", top: 0, zIndex: 50 },
  logo: { display: "flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 17, letterSpacing: "-0.5px" },
  accent: { color: "var(--accent)" },
  navRight: { display: "flex", alignItems: "center", gap: 12 },
  creditBadge: { background: "rgba(59,130,246,0.1)", border: "1px solid rgba(59,130,246,0.3)", color: "var(--accent)", padding: "4px 12px", borderRadius: 20, fontSize: 13, fontWeight: 600 },
  iconBtn: { background: "transparent", border: "1px solid var(--border)", color: "var(--text2)", padding: "6px", borderRadius: "var(--radius-sm)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", lineHeight: 0 },
  logoutBtn: { background: "transparent", border: "1px solid var(--border)", color: "var(--text2)", padding: "5px 14px", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: 13 },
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

export const ThemeToggle = ({ size = 18 }) => {
  const { theme, toggle } = useTheme();
  return (
    <button style={s.iconBtn} onClick={toggle} title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
      {theme === "dark" ? <Sun size={size} /> : <Moon size={size} />}
    </button>
  );
};

export const Navbar = ({ user, onLogout }) => {
  const nav = useNavigate();
  return (
    <nav style={s.nav}>
      <div style={{ ...s.logo, cursor: "pointer" }} onClick={() => nav("/")}>📣 Voice<span style={s.accent}>Blast</span></div>
      <div style={s.navRight}>
        {user && <span style={s.creditBadge}>⚡ {user.creditBalance?.toLocaleString("en-IN") ?? "—"} credits</span>}
        <ThemeToggle />
        <button style={{ ...s.btn, ...s.btnOutline }} onClick={onLogout}>Logout</button>
      </div>
    </nav>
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
