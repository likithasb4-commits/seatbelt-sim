import { useState, useEffect, useRef, useCallback } from "react";

const TERRAINS = {
  rocky: { label: "Rocky Off-Road", excitation: 0.9, bumpFreq: 3.2, noise: 0.18 },
  sand:  { label: "Sand Dunes",     excitation: 0.7, bumpFreq: 1.8, noise: 0.12 },
  flat:  { label: "Flat Trail",     excitation: 0.45, bumpFreq: 0.8, noise: 0.08 },
  static:{ label: "Vehicle Stopped",excitation: 0.0, bumpFreq: 0.0, noise: 0.04 },
};

const SCENARIOS = {
  worn:   { label: "Belt WORN",     baseForce: 0.62, contact: [1,1,1], mass: 75 },
  behind: { label: "Belt Behind",   baseForce: 0.11, contact: [0,0,1], mass: 75 },
  trick:  { label: "Weighted Trick",baseForce: 0.08, contact: [0,0,0], mass: 75 },
  empty:  { label: "Seat Empty",    baseForce: 0.04, contact: [0,0,0], mass: 3  },
};

const HIST_LEN = 120;

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807 + 0) % 2147483647; return (s - 1) / 2147483646; };
}

export default function App() {
  const [terrain, setTerrain]   = useState("rocky");
  const [scenario, setScenario] = useState("worn");
  const [running, setRunning]   = useState(true);
  const [tick, setTick]         = useState(0);

  const stateRef   = useRef({ t: 0, rng: seeded(42), history: { force: [], contact: [], imu: [], decision: [] }, debounce: 0 });
  const [snap, setSnap] = useState(null);

  const step = useCallback(() => {
    const S    = stateRef.current;
    const ter  = TERRAINS[terrain];
    const scen = SCENARIOS[scenario];
    S.t += 0.1;

    const bump  = ter.excitation * (0.5 + 0.5 * Math.sin(S.t * ter.bumpFreq));
    const noise = () => (S.rng() - 0.5) * 2 * ter.noise;

    // IMU (body acceleration)
    const imu = bump + noise() * 0.4;

    // Force signal
    let force;
    if (scenario === "worn") {
      force = scen.baseForce + bump * 0.38 + noise() * 0.5;
    } else {
      force = scen.baseForce + noise() * 0.3;
    }
    force = Math.max(0, Math.min(1, force));

    // Contact strips (add occasional noise)
    const contact = scen.contact.map((c, i) => {
      if (c === 1) return S.rng() > 0.05 ? 1 : 0;
      return S.rng() > 0.97 ? 1 : 0;
    });

    // LOGIC
    const F_mean = (S.history.force.slice(-50).reduce((a,b)=>a+b,0) / Math.max(1, Math.min(50, S.history.force.length)));
    const F_var  = Math.sqrt(S.history.force.slice(-50).reduce((a,b)=>a+(b-F_mean)**2,0) / Math.max(1,49));
    const imu_mean = (S.history.imu.slice(-50).reduce((a,b)=>a+b,0) / Math.max(1, Math.min(50, S.history.imu.length)));

    const C1_static  = F_mean > 0.2;
    const C1_corr    = ter.excitation > 0.1 ? (force > imu_mean * 0.6) && F_var > 0.04 : F_mean > 0.2;
    const C1 = C1_static && C1_corr;
    const C2 = contact.filter(Boolean).length >= 2;
    const C3 = scen.mass > 15;

    const decision_raw = C1 && C2 && C3;
    if (decision_raw) S.debounce = Math.min(30, S.debounce + 1);
    else              S.debounce = Math.max(0,  S.debounce - 2);
    const decision = S.debounce >= 10;

    // Push history
    const push = (arr, val) => { arr.push(val); if (arr.length > HIST_LEN) arr.shift(); };
    push(S.history.force,    force);
    push(S.history.contact,  contact.filter(Boolean).length / 3);
    push(S.history.imu,      imu);
    push(S.history.decision, decision ? 1 : 0);

    setSnap({
      t: S.t,
      force, imu, contact,
      C1, C2, C3,
      decision,
      F_mean: F_mean.toFixed(3),
      F_var:  F_var.toFixed(3),
      history: {
        force:    [...S.history.force],
        contact:  [...S.history.contact],
        imu:      [...S.history.imu],
        decision: [...S.history.decision],
      }
    });
    setTick(t => t + 1);
  }, [terrain, scenario]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(step, 80);
    return () => clearInterval(id);
  }, [running, step]);

  // Reset history on scenario/terrain change
  useEffect(() => {
    stateRef.current = { t: 0, rng: seeded(42 + Object.keys(TERRAINS).indexOf(terrain) * 7 + Object.keys(SCENARIOS).indexOf(scenario)), history: { force: [], contact: [], imu: [], decision: [] }, debounce: 0 };
  }, [terrain, scenario]);

  const s = snap;

  return (
    <div style={{ fontFamily: "'Courier New', monospace", background: "#0a0e17", minHeight: "100vh", color: "#e2e8f0", padding: "16px", boxSizing: "border-box" }}>
      {/* Header */}
      <div style={{ borderBottom: "1px solid #1e3a5f", paddingBottom: "10px", marginBottom: "16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: "11px", color: "#4a9fd4", letterSpacing: "3px", textTransform: "uppercase" }}>Off-Road Vehicle Safety</div>
          <div style={{ fontSize: "18px", fontWeight: "bold", color: "#fff", letterSpacing: "1px" }}>SEATBELT DETECTION · REAL-TIME SIM</div>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: running ? "#2ecc71" : "#e74c3c", boxShadow: running ? "0 0 8px #2ecc71" : "none", animation: running ? "pulse 1s infinite" : "none" }} />
          <button onClick={() => setRunning(r => !r)}
            style={{ background: running ? "#1e3a5f" : "#2ecc71", border: "1px solid #4a9fd4", color: running ? "#4a9fd4" : "#0a0e17", padding: "4px 14px", cursor: "pointer", fontSize: "11px", letterSpacing: "2px", fontFamily: "inherit" }}>
            {running ? "■ PAUSE" : "▶ RUN"}
          </button>
        </div>
      </div>

      {/* Controls */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
        <ControlPanel label="TERRAIN" options={TERRAINS} value={terrain} onChange={setTerrain} color="#4a9fd4" />
        <ControlPanel label="BELT SCENARIO" options={SCENARIOS} value={scenario} onChange={setScenario} color="#f0a500" />
      </div>

      {/* Main grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px", marginBottom: "10px" }}>
        <ChartPanel label="RETRACTOR FORCE" color="#4a9fd4" data={s?.history.force ?? []} threshold={0.2} unit="N (norm)" value={s?.force} />
        <ChartPanel label="IMU ACCEL (Z)" color="#a855f7" data={s?.history.imu ?? []} unit="g (norm)" value={s?.imu} />
        <ChartPanel label="CONTACT COVERAGE" color="#f0a500" data={s?.history.contact ?? []} threshold={0.66} unit="fraction" value={s?.contact ? s.contact.filter(Boolean).length/3 : 0} />
      </div>

      {/* Logic + decision */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
        <LogicPanel snap={s} />
        <DecisionPanel snap={s} scenario={scenario} />
      </div>

      {/* Contact strip + stats */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
        <StripPanel snap={s} />
        <StatsPanel snap={s} terrain={terrain} scenario={scenario} />
      </div>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.3} }
        @keyframes flash { 0%,100%{opacity:1} 50%{opacity:0.5} }
      `}</style>
    </div>
  );
}

function ControlPanel({ label, options, value, onChange, color }) {
  return (
    <div style={{ background: "#0f1622", border: `1px solid ${color}33`, padding: "10px" }}>
      <div style={{ fontSize: "9px", color, letterSpacing: "3px", marginBottom: "8px" }}>{label}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {Object.entries(options).map(([k, v]) => (
          <button key={k} onClick={() => onChange(k)}
            style={{ background: value===k ? color : "transparent", border: `1px solid ${color}66`, color: value===k ? "#0a0e17" : color, padding: "4px 10px", cursor: "pointer", fontSize: "10px", fontFamily: "inherit", fontWeight: value===k ? "bold" : "normal", transition: "all 0.15s" }}>
            {v.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function ChartPanel({ label, color, data, threshold, unit, value }) {
  const W = 240, H = 72;
  const pts = data.map((v, i) => {
    const x = (i / (HIST_LEN-1)) * W;
    const y = H - v * H;
    return `${x},${y}`;
  }).join(" ");
  const thY = threshold != null ? H - threshold * H : null;

  return (
    <div style={{ background: "#0f1622", border: "1px solid #1e3a5f", padding: "10px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
        <div style={{ fontSize: "9px", color, letterSpacing: "2px" }}>{label}</div>
        <div style={{ fontSize: "11px", color: "#fff", fontWeight: "bold" }}>
          {value != null ? value.toFixed(3) : "—"} <span style={{ fontSize: "8px", color: "#64748b" }}>{unit}</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "68px", display: "block" }}>
        <rect width={W} height={H} fill="#060a12" rx="2" />
        {/* Grid */}
        {[0.25,0.5,0.75].map(g => (
          <line key={g} x1={0} y1={H-g*H} x2={W} y2={H-g*H} stroke="#1e3a5f" strokeWidth="0.5" />
        ))}
        {/* Threshold */}
        {thY && <line x1={0} y1={thY} x2={W} y2={thY} stroke={color} strokeWidth="0.8" strokeDasharray="4,3" opacity="0.6" />}
        {/* Line */}
        {pts && <polyline points={pts} fill="none" stroke={color} strokeWidth="1.5" />}
        {/* Latest dot */}
        {data.length > 0 && (
          <circle cx={(data.length-1)/(HIST_LEN-1)*W} cy={H-data[data.length-1]*H} r="2.5" fill={color} />
        )}
      </svg>
    </div>
  );
}

function LogicPanel({ snap }) {
  const cond = [
    { id: "C1", label: "TENSION (Force + Correlation)", val: snap?.C1, detail: `Mean=${snap?.F_mean ?? "—"} | Var=${snap?.F_var ?? "—"}` },
    { id: "C2", label: "CONTACT (≥2 of 3 strips)", val: snap?.C2, detail: `Active strips: ${snap?.contact?.filter(Boolean).length ?? 0}/3` },
    { id: "C3", label: "OCCUPANCY (Seat mass >15kg)", val: snap?.C3, detail: `Seat: ${snap?.C3 ? "OCCUPIED" : "EMPTY"}` },
  ];

  return (
    <div style={{ background: "#0f1622", border: "1px solid #1e3a5f", padding: "10px" }}>
      <div style={{ fontSize: "9px", color: "#64748b", letterSpacing: "3px", marginBottom: "10px" }}>LOGIC CONDITIONS</div>
      {cond.map(c => (
        <div key={c.id} style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "8px", padding: "6px 8px", background: "#060a12", border: `1px solid ${c.val ? "#2ecc7133" : "#e74c3c33"}` }}>
          <div style={{ width: 28, height: 28, borderRadius: "50%", background: c.val ? "#2ecc71" : "#e74c3c", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "9px", fontWeight: "bold", color: "#0a0e17", flexShrink: 0, boxShadow: c.val ? "0 0 10px #2ecc71" : "0 0 10px #e74c3c", transition: "all 0.3s" }}>
            {c.id}
          </div>
          <div>
            <div style={{ fontSize: "9px", color: c.val ? "#2ecc71" : "#e74c3c", fontWeight: "bold" }}>{c.label}</div>
            <div style={{ fontSize: "8px", color: "#64748b" }}>{c.detail}</div>
          </div>
          <div style={{ marginLeft: "auto", fontSize: "10px", fontWeight: "bold", color: c.val ? "#2ecc71" : "#e74c3c" }}>{c.val ? "PASS" : "FAIL"}</div>
        </div>
      ))}
      <div style={{ fontSize: "8px", color: "#4a9fd4", marginTop: "4px", textAlign: "center" }}>AND GATE: C1 ∧ C2 ∧ C3</div>
    </div>
  );
}

function DecisionPanel({ snap, scenario }) {
  const worn = snap?.decision;
  const occupied = snap?.C3;
  let state = "UNOCCUPIED";
  let color = "#64748b";
  let border = "#1e3a5f";
  if (occupied && worn)       { state = "BELT WORN";     color = "#2ecc71"; border = "#2ecc71"; }
  else if (occupied && !worn) { state = "BELT NOT WORN"; color = "#e74c3c"; border = "#e74c3c"; }

  return (
    <div style={{ background: "#0f1622", border: `1px solid ${border}`, padding: "10px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <div style={{ fontSize: "9px", color: "#64748b", letterSpacing: "3px", marginBottom: "12px" }}>SYSTEM DECISION</div>
      <div style={{ width: 90, height: 90, borderRadius: "50%", border: `3px solid ${color}`, background: `${color}15`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: `0 0 20px ${color}44`, transition: "all 0.3s", animation: occupied && !worn ? "flash 0.8s infinite" : "none" }}>
        <div style={{ fontSize: "22px" }}>{worn ? "🟢" : occupied ? "🔴" : "⚫"}</div>
        <div style={{ fontSize: "7px", color, fontWeight: "bold", letterSpacing: "1px", marginTop: "4px", textAlign: "center" }}>{state}</div>
      </div>
      <div style={{ marginTop: "12px", fontSize: "9px", color: occupied && !worn ? "#e74c3c" : "#64748b", fontWeight: "bold", textAlign: "center" }}>
        {occupied && !worn ? "⚠ SPEED LIMIT ACTIVE" : occupied && worn ? "✓ FULL SPEED ALLOWED" : "— SENSOR STANDBY —"}
      </div>
      <div style={{ marginTop: "6px" }}>
        {["S0 INIT","S1 UNOCC","S2 CHECK","S3 WORN","S4 LIMIT"].map((st, i) => {
          const active = (!occupied && i===1) || (occupied && !snap?.C1 && !snap?.C2 && i===2) || (worn && i===3) || (occupied && !worn && snap?.C1 !== undefined && i===4);
          return (
            <span key={i} style={{ display: "inline-block", marginRight: "4px", padding: "2px 5px", fontSize: "7px", background: active ? "#1e3a5f" : "transparent", color: active ? "#4a9fd4" : "#2d3748", border: `1px solid ${active ? "#4a9fd4" : "#1e3a5f"}` }}>
              {st}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function StripPanel({ snap }) {
  const strips = snap?.contact ?? [0, 0, 0];
  const labels = ["SHOULDER", "CHEST", "WAIST"];
  return (
    <div style={{ background: "#0f1622", border: "1px solid #1e3a5f", padding: "10px" }}>
      <div style={{ fontSize: "9px", color: "#64748b", letterSpacing: "3px", marginBottom: "10px" }}>BELT CONTACT STRIPS</div>
      <div style={{ display: "flex", gap: "12px", justifyContent: "center", alignItems: "flex-end" }}>
        {/* Torso silhouette area */}
        <div style={{ position: "relative", width: 48, height: 100, background: "#060a12", border: "1px solid #1e3a5f", borderRadius: "4px 4px 0 0", display: "flex", flexDirection: "column", justifyContent: "space-around", alignItems: "center", padding: "8px 4px" }}>
          <div style={{ fontSize: "7px", color: "#2d3748", letterSpacing: "1px", writingMode: "vertical-rl", transform: "rotate(180deg)" }}>TORSO</div>
          {strips.map((active, i) => (
            <div key={i} style={{ width: 32, height: 14, background: active ? "#f0a500" : "#1e3a5f", border: `1px solid ${active ? "#f0a500" : "#2d3748"}`, borderRadius: "2px", boxShadow: active ? "0 0 8px #f0a500" : "none", transition: "all 0.2s" }} />
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px", justifyContent: "space-around", height: 100 }}>
          {strips.map((active, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: active ? "#f0a500" : "#2d3748", boxShadow: active ? "0 0 6px #f0a500" : "none", transition: "all 0.2s" }} />
              <div style={{ fontSize: "8px", color: active ? "#f0a500" : "#2d3748" }}>{labels[i]}</div>
              <div style={{ fontSize: "8px", color: active ? "#f0a500" : "#64748b", fontWeight: "bold" }}>{active ? "ON" : "OFF"}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ marginTop: "8px", fontSize: "8px", color: strips.filter(Boolean).length >= 2 ? "#2ecc71" : "#e74c3c", textAlign: "center", fontWeight: "bold" }}>
        {strips.filter(Boolean).length}/3 active — {strips.filter(Boolean).length >= 2 ? "C2 PASS" : "C2 FAIL"}
      </div>
    </div>
  );
}

function StatsPanel({ snap, terrain, scenario }) {
  const ter  = TERRAINS[terrain];
  const scen = SCENARIOS[scenario];
  const rows = [
    ["Terrain excitation", (ter.excitation*100).toFixed(0)+"%"],
    ["Bump frequency",     ter.bumpFreq.toFixed(1)+" Hz"],
    ["Sensor noise",       (ter.noise*100).toFixed(0)+"%"],
    ["Seat mass",          scen.mass+" kg"],
    ["Base force (norm)",  scen.baseForce.toFixed(2)],
    ["Loop rate",          "100 Hz"],
    ["Debounce hold",      "300 ms"],
    ["F threshold",        "0.20"],
    ["Corr threshold",     "0.65"],
    ["Strip threshold",    "≥2/3"],
  ];
  return (
    <div style={{ background: "#0f1622", border: "1px solid #1e3a5f", padding: "10px" }}>
      <div style={{ fontSize: "9px", color: "#64748b", letterSpacing: "3px", marginBottom: "8px" }}>SIMULATION PARAMETERS</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px" }}>
        {rows.map(([k, v]) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "3px 5px", background: "#060a12", fontSize: "8px" }}>
            <span style={{ color: "#64748b" }}>{k}</span>
            <span style={{ color: "#4a9fd4", fontWeight: "bold" }}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}