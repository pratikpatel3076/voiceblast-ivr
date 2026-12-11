import { useState } from "react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import api, { setToken } from "../lib/api";
import { Card, Btn, Input } from "../components/UI";

export default function Login() {
  const nav = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password) return;
    setBusy(true);
    try {
      const { data } = await api.post("/auth/login", { password });
      setToken(data.token);
      nav("/", { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.error || "Login failed");
    } finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <Card style={{ width: "100%", maxWidth: 380 }}>
        <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 4 }}>📣 Voice<span style={{ color: "var(--accent)" }}>Blast</span></div>
        <p style={{ color: "var(--muted)", fontSize: 13, marginBottom: 20 }}>Enter the panel password to continue.</p>
        <form onSubmit={submit}>
          <Input label="Password" type="password" autoFocus autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
          <Btn type="submit" disabled={busy || !password} style={{ width: "100%" }}>{busy ? "Checking…" : "Log in"}</Btn>
        </form>
      </Card>
    </div>
  );
}
