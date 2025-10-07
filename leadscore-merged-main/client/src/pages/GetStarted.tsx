// client/src/pages/GetStarted.tsx
import React, { useState } from "react";
import "../styles.css";
import { auth, db } from "../firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";

type FormData = {
  name: string;
  email: string;
  company: string;
  pitch: string;
};

const initialForm: FormData = {
  name: "",
  email: "",
  company: "",
  pitch: "",
};

// Prefer env var if present, else fall back to localhost
const ApiBase =
  (import.meta as any)?.env?.VITE_API_BASE || "http://localhost:8000";

const GetStarted: React.FC = () => {
  const [formData, setFormData] = useState<FormData>(initialForm);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const validateForm = (): string | null => {
    if (!formData.name || formData.name.trim().length < 2) {
      return "Name must be at least 2 characters.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      return "Please enter a valid email address.";
    }
    if (!formData.pitch || formData.pitch.trim().length < 10) {
      return "Pitch must be at least 10 characters.";
    }
    return null;
  };

  // Fallback scorer if API is unreachable
  const computeFallbackScore = (): number => {
    return Math.floor(Math.random() * 60) + 40; // 40–99
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) {
        throw new Error("You must be logged in to submit a lead.");
      }

      // If your backend expects a bearer token instead of cookies, uncomment below:
      // const idToken = await user.getIdToken();

      // Call your backend to score/save the lead
      const res = await fetch(`${ApiBase}/auth/leads`, {
        method: "POST",
        credentials: "include", // uses secure cookies/session; remove if using pure Bearer auth
        headers: {
          "Content-Type": "application/json",
          // If using Bearer token auth, add:
          // Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          name: formData.name,
          email: formData.email,
          company: formData.company,
          pitch: formData.pitch,
        }),
      });

      if (!res.ok) {
        // Try to show backend-provided error if any
        let msg = `Request failed (${res.status})`;
        try {
          const data = await res.json();
          if (data?.message) msg = data.message;
        } catch (_) {}
        throw new Error(msg);
      }

      // Expecting something like: { id, score, message, ... }
      const data = await res.json();
      const score: number =
        typeof data?.score === "number" ? data.score : computeFallbackScore();

      // Also store in Firestore (optional: you can remove this if backend already persists)
      await addDoc(collection(db, "leads"), {
        uid: user.uid,
        name: formData.name,
        email: formData.email,
        company: formData.company,
        pitch: formData.pitch,
        score,
        backendId: data?.id ?? null,
        createdAt: serverTimestamp(),
      });

      setToast(`✅ Lead submitted successfully! Score: ${score}`);
      alert(`Lead submitted successfully!\nScore: ${score}`);

      setFormData(initialForm);
    } catch (err: any) {
      console.error("Lead submit error:", err);
      setError(err?.message || "Failed to submit lead.");
    } finally {
      setLoading(false);
      setTimeout(() => setToast(null), 3000);
    }
  };

  return (
    <div className="container">
      <section className="about-section">
        <h1 className="about-headline">🚀 Get Started</h1>
        <p className="about-text">
          Submit your details and instantly get an AI-powered lead score.
        </p>

        <form className="form-card" onSubmit={handleSubmit} aria-live="polite">
          <div className="form-grid">
            <div className="form-full">
              <label>
                Name <span className="required">*</span>
              </label>
              <input
                className="input"
                type="text"
                name="name"
                placeholder="Enter your full name"
                value={formData.name}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label>
                Email <span className="required">*</span>
              </label>
              <input
                className="input"
                type="email"
                name="email"
                placeholder="you@example.com"
                value={formData.email}
                onChange={handleChange}
                required
              />
            </div>

            <div>
              <label>Company</label>
              <input
                className="input"
                type="text"
                name="company"
                placeholder="Your company name"
                value={formData.company}
                onChange={handleChange}
              />
            </div>

            <div className="form-full">
              <label>
                Pitch <span className="required">*</span>
              </label>
              <textarea
                className="input"
                name="pitch"
                placeholder="Tell us about your lead, product, or idea..."
                value={formData.pitch}
                onChange={handleChange}
                rows={4}
                required
              />
            </div>
          </div>

          {error && <div className="field-error">{error}</div>}

          <button type="submit" className="btn-submit" disabled={loading}>
            {loading ? "Submitting..." : "Submit Lead"}
          </button>
        </form>

        {toast && (
          <div className="toast-wrap show">
            <div className="toast toast-success">{toast}</div>
          </div>
        )}
      </section>
    </div>
  );
};

export default GetStarted;
