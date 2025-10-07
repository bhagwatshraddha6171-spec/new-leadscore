import React, { useEffect, useMemo, useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";
import { Link } from "react-router-dom";
import "../styles.css";
import { db } from "../firebase";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  Timestamp,
} from "firebase/firestore";

// Types
type Distribution = { name: string; value: number };
type Bucket = { range: string; value: number };
type Source = { name: string; value: number };
type Lead = {
  score?: number | null;
  source?: string | null;
  createdAt?: Timestamp | null;
};

// Colors
const DONUT_COLORS = ["#ec4899", "#8b5cf6", "#10b981"];
const TOP_COLORS = ["#ec4899", "#8b5cf6", "#10b981"];

// Helpers
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const formatISODate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export default function Home() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Subscribe to leads in real time
  useEffect(() => {
    try {
      // If you add many leads per day and want only recent, add a where(createdAt >= X) filter
      const q = query(collection(db, "leads"), orderBy("createdAt", "desc"));
      const unsub = onSnapshot(
        q,
        (snap) => {
          const rows: Lead[] = snap.docs.map((d) => d.data() as Lead);
          setLeads(rows);
          setLoading(false);
        },
        (e) => {
          console.error(e);
          setErr(e.message || "Failed to load leads");
          setLoading(false);
        }
      );
      return () => unsub();
    } catch (e: any) {
      setErr(e.message || "Failed to subscribe");
      setLoading(false);
    }
  }, []);

  // === Derivations ===

  // 1) Leads Over Time — last 7 days
  const leadsOverTime = useMemo(() => {
    const today = startOfDay(new Date());
    const days: { [iso: string]: number } = {};

    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      days[formatISODate(d)] = 0;
    }

    leads.forEach((l) => {
      const ts = l.createdAt instanceof Timestamp ? l.createdAt.toDate() : null;
      if (!ts) return;
      const iso = formatISODate(startOfDay(ts));
      if (iso in days) days[iso] += 1;
    });

    return Object.entries(days).map(([date, leads]) => ({ date, leads }));
  }, [leads]);

  // 2) Donut — High/Medium/Low split
  const donutDistribution: Distribution[] = useMemo(() => {
    let high = 0,
      med = 0,
      low = 0;
    leads.forEach((l) => {
      const s = typeof l.score === "number" ? l.score : null;
      if (s === null) return;
      if (s >= 70) high += 1;
      else if (s >= 40) med += 1;
      else low += 1;
    });
    return [
      { name: "High", value: high },
      { name: "Medium", value: med },
      { name: "Low", value: low },
    ];
  }, [leads]);
const DONUT_COLORS = ["#ec4899", "#8b5cf6", "#10b981"];

  const totalLeads = useMemo(
    () => donutDistribution.reduce((a, b) => a + b.value, 0),
    [donutDistribution]
  );

  const avgScore = useMemo(() => {
    const scores = leads.map((l) => (typeof l.score === "number" ? l.score : null)).filter((x): x is number => x !== null);
    if (scores.length === 0) return 0;
    return Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  }, [leads]);

  // 3) Score Buckets — 0–20 … 81–100
  const bucketDistribution: Bucket[] = useMemo(() => {
    const ranges: Bucket[] = [
      { range: "0–20", value: 0 },
      { range: "21–40", value: 0 },
      { range: "41–60", value: 0 },
      { range: "61–80", value: 0 },
      { range: "81–100", value: 0 },
    ];
    leads.forEach((l) => {
      const s = typeof l.score === "number" ? l.score : null;
      if (s === null) return;
      if (s <= 20) ranges[0].value++;
      else if (s <= 40) ranges[1].value++;
      else if (s <= 60) ranges[2].value++;
      else if (s <= 80) ranges[3].value++;
      else ranges[4].value++;
    });
    return ranges;
  }, [leads]);

  const barData = useMemo(() => bucketDistribution.map((b) => ({ name: b.range, value: b.value })), [bucketDistribution]);

  const WEEKDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

  const leadsByWeekday = useMemo(() => {
    const counts = Array(7).fill(0);
    leads.forEach((l) => {
      const t = l.createdAt instanceof Timestamp ? l.createdAt.toDate() : null;
        if (!t) return;
          counts[t.getDay()] += 1;
      });
    return WEEKDAYS.map((d, i) => ({ day: d, leads: counts[i] }));
  }, [leads]);

  // 4) Top Sources — percent share of count
  const topSources: Source[] = useMemo(() => {
    const counts: Record<string, number> = {};

    const entries = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    const total = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
    return entries.map(([name, c]) => ({ name, value: Math.round((c / total) * 100) }));
  }, [leads]);

  // Dashboard summary
  const DASH_SUMMARY = useMemo(() => {
    const hotLeads = leads.filter((l) => (typeof l.score === "number" ? l.score >= 70 : false)).length;
    const updated = new Date().toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "numeric" });
    return {
      avg: avgScore,
      hotLeads,
      recent: leadsOverTime.reduce((a, p) => a + p.leads, 0),
      updated,
      retrain: "weekly",
    };
  }, [avgScore, leadsOverTime, leads]);

  return (
    <div>
      {/* HERO Section */}
      <section className="hero">
        <div className="container hero-content">
          <h1 className="hero-title-pinkpurple">
            LeadScore Lite: Tiny AI,<br /> Big Impact
          </h1>
          <p className="hero-subtitle-effect">
            Prioritize incoming leads instantly with a lightweight, explainable scoring
            model. <br />
            <span className="highlight-pill">
              Submit a pitch, get a score, and focus your team on high-value opportunities.
            </span>
          </p>
        </div>
      </section>

      {/* Optional: loading / error */}
      {loading && (
        <div className="container" style={{ marginTop: 16 }}>
          <div className="small-muted">Loading live data…</div>
        </div>
      )}
      {err && (
        <div className="container" style={{ marginTop: 16, color: "crimson" }}>
          {err}
        </div>
      )}

      {/* DASHBOARD PREVIEW GRID */}
      <section className="container dashboard-preview" style={{ marginTop: 28, opacity: loading ? 0.6 : 1 }}>
        {/* Card 1 — Leads Over Time (Line) */}
        <div className="dashboard-card graph-box">
          <div className="card-header">
            <h3>Leads Over Time</h3>
            <div className="small-muted">Last 7 days</div>
          </div>
          <div className="card-content" style={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={leadsOverTime}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Line type="monotone" dataKey="leads" stroke="#7C4DFF" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 2 — Donut (Average) */}
        <div className="dashboard-card graph-box">
          <div className="card-header">
            <h3>Lead Score Distribution</h3>
            <div className="small-muted">High / Medium / Low</div>
          </div>

          <div className="card-content" style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <div style={{ width: 140, height: 140 }}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donutDistribution} dataKey="value" innerRadius={44} outerRadius={64} paddingAngle={6}>
                    {donutDistribution.map((_, i) => (
                      <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 28, fontWeight: 800 }}>{DASH_SUMMARY.avg}</div>
              <div className="small-muted">Average score</div>
            <div style={{ marginTop: 16 }}>
              <div className="donut-legend" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {donutDistribution.map((seg, i) => (
                  <span key={seg.name ?? i} style={{ display: "inline-flex", alignItems: "center" }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: "50%",
                        background: DONUT_COLORS[i % DONUT_COLORS.length],
                        display: "inline-block",
                        marginRight: 6,
                      }}
                      aria-hidden="true"
                    />
                    {seg.name ?? ["High", "Medium", "Low"][i] /* fallback if name missing */}
                  </span>
                ))}
              </div>
            </div>
            </div>
          </div>
        </div>

        {/* Card 3 — Score Distribution (Bar) */}
        <div className="dashboard-card graph-box">
          <div className="card-header">
            <h3>Score Buckets</h3>
            <div className="small-muted">Distribution by bucket</div>
          </div>

          <div className="card-content" style={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} layout="vertical" margin={{ left: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" width={80} />
                <Tooltip />
                <Bar dataKey="value" fill="#ec4899" radius={[6, 6, 6, 6]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Card 4 — Top Sources (Pie) */}
        <div className="dashboard-card graph-box">
          <div className="card-header">
            <h3>Leads by Weekday</h3>
            <div className="small-muted">When leads arrive</div>
          </div>
  
          <div className="card-content" style={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={leadsByWeekday} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="day" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="leads" fill="#8b5cf6" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        
            <div style={{ flex: 1 }}>
              {topSources.map((s, i) => (
                <div key={s.name} style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 10, height: 10, borderRadius: 6, background: TOP_COLORS[i % TOP_COLORS.length] }} />
                    <strong>{s.name}</strong>
                  </div>
                  <div style={{ fontWeight: 800 }}>{s.value}%</div>
                </div>
              ))}
            </div>
          
        </div>
      </section>
    </div>
  );
}
