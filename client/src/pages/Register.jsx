import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import api from "../lib/api";
import { Input, Btn } from "../components/UI";

export default function Register() {
  const nav = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "" });
  const [loading, setLoading] = useState(false);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const { data } = await api.post("/auth/register", form);
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      toast.success("Account created! 5,000 free demo credits added.");
      nav("/");
    } catch (e) {
      toast.error(e.response?.data?.error || "Registration failed");
    } finally { setLoading(false); }
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ width: "100%", maxWidth: 400 }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ fontSize: 36, marginBottom: 8 }}>📣</div>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Create your panel</h1>
          <p style={{ color: "var(--muted)", fontSize: 13, marginTop: 4 }}>Get 5,000 free demo credits on signup</p>
        </div>
        <div style={{ background: "var(--bg2)", border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 28 }}>
          <form onSubmit={submit}>
            <Input label="Full Name" value={form.name} onChange={set("name")} placeholder="Pratik Patel" required />
            <Input label="Email" type="email" value={form.email} onChange={set("email")} placeholder="you@example.com" required />
            <Input label="Phone (optional)" value={form.phone} onChange={set("phone")} placeholder="+91 9999999999" />
            <Input label="Password" type="password" value={form.password} onChange={set("password")} placeholder="min 8 characters" required />
            <Btn type="submit" disabled={loading} style={{ width: "100%", marginTop: 4 }}>
              {loading ? "Creating account…" : "Create Account — Free"}
            </Btn>
          </form>
          <p style={{ textAlign: "center", fontSize: 13, color: "var(--muted)", marginTop: 16 }}>
            Already registered? <Link to="/login" style={{ color: "var(--accent)" }}>Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
