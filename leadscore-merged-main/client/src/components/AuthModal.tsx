// client/src/components/AuthModal.tsx
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";

//const API_BASE = import.meta.env.VITE_API_URL || "https://backend-68138027697.us-central1.run.app";
const API_BASE ="https://backend-68138027697.us-central1.run.app";

export default function AuthModal({ redirectPath }: { redirectPath?: string }) {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const doLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });

      const parsed = await res.json();
      if (!res.ok) throw new Error(parsed.detail || parsed.message || "Login failed");

      localStorage.setItem("auth", "true");
      if (redirectPath) navigate(redirectPath, { replace: true });
      else navigate("/home", { replace: true });
    } catch (err: any) {
      setError(err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 9999,
        padding: 16,
      }}
    >
      <div className="form-card" style={{ maxWidth: 480, width: "100%", padding: 20 }}>
        <h2 className="about-headline" style={{ marginBottom: 10 }}>Sign In</h2>

        <label>Email</label>
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />

        <label>Password</label>
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />

        {error && <div className="field-error">{error}</div>}

        <div style={{ marginTop: 15, display: "flex", gap: 10 }}>
          <button className="btn-submit" onClick={doLogin} disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </button>

          <button
            className="btn-submit"
            style={{ background: "#fff", color: "#333", border: "1px solid #ccc" }}
            onClick={() => navigate("/signup")}
          >
            New User? Sign Up
          </button>

          <button
            style={{ background: "transparent", border: "none", color: "#555", marginLeft: "auto" }}
            onClick={() => navigate("/forgot-password")}
          >
            Forgot Password?
          </button>
        </div>
      </div>
    </div>
  );
}
