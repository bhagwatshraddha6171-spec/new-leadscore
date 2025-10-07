// client/src/pages/Login.tsx
import React, { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth, db } from "../firebase";
import { doc, getDoc } from "firebase/firestore";
import { useNavigate } from "react-router-dom";

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setLoading(true);

    try {
      // 1. sign in
      const userCred = await signInWithEmailAndPassword(auth, email, password);

      // 2. fetch user data from Firestore
      const docRef = doc(db, "users", userCred.user.uid);
      const snap = await getDoc(docRef);

      if (snap.exists()) {
        console.log("User data:", snap.data());
      }

      localStorage.setItem("auth", "true");
      alert("✅ User logged in successfully!");
      navigate("/home");
    } catch (error: any) {
      setErr(error.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container">
      <form onSubmit={handleSubmit} className="form-card">
        <h2>Sign In</h2>
        <label>Email</label>
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />

        <label>Password</label>
        <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />

        {err && <div className="field-error">{err}</div>}

        <button className="btn-submit" type="submit" disabled={loading}>
          {loading ? "Signing in..." : "Login"}
        </button>
      </form>
    </div>
  );
}
