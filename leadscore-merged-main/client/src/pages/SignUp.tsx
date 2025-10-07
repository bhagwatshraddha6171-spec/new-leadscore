// client/src/pages/SignUp.tsx
import React, { useState } from "react";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { auth, db } from "../firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { useNavigate } from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_URL || "https://my-backend-877661634087.us-central1.run.app" || "http://127.0.0.1:8000";

type FormState = {
  name: string;
  email: string;
  phone: string;
  userType: "Internal" | "External";
  password: string;
};

export default function SignUp() {
  const navigate = useNavigate();

  const [form, setForm] = useState<FormState>({
    name: "",
    email: "",
    phone: "",
    userType: "Internal",
    password: "",
  });

  const [step, setStep] = useState<"fill" | "awaiting_code" | "verify">("fill");
  const [verifCode, setVerifCode] = useState("");
  const [sending, setSending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  function updateField(e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    const { name, value } = e.target;
    setForm((s) => ({ ...s, [name]: value }));
  }

  // Validate basic fields before requesting code
  const validateFields = (): string | null => {
    if (!form.name || form.name.trim().length < 2) return "Please enter your name (min 2 chars).";
    if (!form.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return "Please enter a valid email.";
    if (!form.password || form.password.length < 6) return "Password must be at least 6 characters.";
    return null;
  };

  // Step 1 -> ask backend to send verification code
  const sendVerification = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr(null);
    setMsg(null);

    const v = validateFields();
    if (v) {
      setErr(v);
      return;
    }

    setSending(true);
    try {
      const res = await fetch(`${API_BASE}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          userType: form.userType,
          email: form.email,
          password: form.password,
        }),
      });

      // backend returns JSON message
      const text = await res.text();
      let parsed: any = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }

      if (!res.ok) {
        const m = parsed?.detail || parsed?.message || parsed || res.statusText;
        throw new Error(String(m));
      }

      // success: code sent (or printed in server logs)
      setMsg("Verification code sent to your email (or printed to server logs if sending failed).");
      setStep("awaiting_code");
    } catch (err: any) {
      console.error("sendVerification error:", err);
      setErr(err?.message || "Failed to send verification code.");
    } finally {
      setSending(false);
    }
  };

  // Step 2 -> verify code with backend; on success create Firebase user + Firestore doc
  const createAccount = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErr(null);
    setMsg(null);

    if (!verifCode || verifCode.trim().length === 0) {
      setErr("Please enter the verification code sent to your email.");
      return;
    }

    setCreating(true);
    try {
      // call backend verify endpoint
      const res = await fetch(`${API_BASE}/auth/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.email, code: verifCode.trim() }),
      });

      const text = await res.text();
      let parsed: any = null;
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }

      if (!res.ok) {
        const m = parsed?.detail || parsed?.message || parsed || res.statusText;
        throw new Error(String(m));
      }

      // Verified by backend → now create user in Firebase Auth
      const userCred = await createUserWithEmailAndPassword(auth, form.email, form.password);

      // Save the user profile into Firestore 'users' collection keyed by uid
      await setDoc(doc(db, "users", userCred.user.uid), {
        uid: userCred.user.uid,
        name: form.name,
        email: form.email,
        phone: form.phone || "",
        userType: form.userType || "Internal",
        verified: true,
        createdAt: serverTimestamp(),
        verificationCodeStored: verifCode, // optional: store code reference (you can remove this if you don't want to save)
      });

      setMsg("Account created successfully. Please login.");
      setStep("fill");
      // clear sensitive fields
      setForm((s) => ({ ...s, password: "" }));
      setVerifCode("");

      // redirect to login after small delay so user sees message
      setTimeout(() => {
        navigate("/login");
      }, 900);
    } catch (err: any) {
      console.error("createAccount error:", err);
      setErr(err?.message || "Failed to create account.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="container">
      <section className="about-section">
        <h1 className="about-headline">Sign Up</h1>
        <p className="about-text">Create an account — we'll send a verification code to your email.</p>

        <form className="form-card" onSubmit={step === "fill" ? sendVerification : createAccount}>
          {/* Name */}
          <div className="form-grid">
            <div className="form-full">
              <label>Name</label>
              <input className="input" name="name" value={form.name} onChange={updateField} required />
            </div>

            {/* Email */}
            <div>
              <label>Email</label>
              <input className="input" name="email" type="email" value={form.email} onChange={updateField} required />
            </div>

            {/* Phone */}
            <div>
              <label>Phone</label>
              <input className="input" name="phone" value={form.phone} onChange={updateField} />
            </div>

            {/* User type */}
            <div className="form-full" style={{ marginTop: 8 }}>
              <label>User Type</label>
              <select className="input" name="userType" value={form.userType} onChange={updateField}>
                <option value="Internal">Internal</option>
                <option value="External">External</option>
              </select>
            </div>

            {/* Password */}
            <div>
              <label>Password</label>
              <input className="input" name="password" type="password" value={form.password} onChange={updateField} required />
            </div>
          </div>

          {err && <div className="field-error" style={{ marginTop: 12 }}>{err}</div>}
          {msg && <div style={{ color: "green", marginTop: 12 }}>{msg}</div>}

          {/* If we are awaiting code, show verification input and create account button */}
          {step === "awaiting_code" && (
            <>
              <div style={{ marginTop: 14 }}>
                <label>Verification Code</label>
                <input
                  className="input"
                  name="verification"
                  value={verifCode}
                  onChange={(e) => setVerifCode(e.target.value)}
                  placeholder="Enter verification code"
                />
              </div>
              <div style={{ marginTop: 12, display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn-submit"
                  onClick={createAccount}
                  disabled={creating}
                >
                  {creating ? "Creating..." : "Create account"}
                </button>

                <button
                  type="button"
                  className="btn-submit"
                  onClick={() => {
                    // allow user to resend code: go back to sendVerification step
                    setStep("fill");
                    // auto re-send immediately for convenience
                    setTimeout(() => sendVerification(), 50);
                  }}
                >
                  Resend code
                </button>
              </div>
            </>
          )}

          {/* initial step: send verification button */}
          {step === "fill" && (
            <div style={{ marginTop: 14 }}>
              <button className="btn-submit" type="submit" disabled={sending}>
                {sending ? "Sending code..." : "Send verification code"}
              </button>
            </div>
          )}
        </form>
      </section>
    </div>
  );
}
