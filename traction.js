// traction.js : the Traction page (EE418 project). Stages, waveforms, turning, free drive, forces, safety and the project overview.
// The kart views and calculators run on traction-sim.js, live in the browser. The waveforms of the four stages can also come from the
// Simulink model itself (sim/*.bin, exported from EV_CEP.slx). This page sends nothing over Bluetooth and uses no live kart data.
(function () {
"use strict";
const T = window.TractionSim, root = $("view-traction"), RW = 0.288, WB = 1.97, KT = 1.5 * 4 * 0.0628, NB = "\u00a0";
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const el = (html) => { const d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstElementChild; };
const lerp = (a, b, k) => a + (b - a) * k, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const trapez = (t, a, b, c, d) => Math.max(0, Math.min(1, (t - a) / (b - a), (d - t) / (d - c)));
const notes = () => store.get("tractionNotes", "off") === "on";
const DISCLAIMER = "Simulation of a two-motor version of the kart. The real kart has one motor and no rear wheel-speed or steering sensors yet, so this page does not show live kart data.";

// ---------- the stages ----------
const STAGES = {
  1: { n: "1 Hill", title: "Stage 1: steady rated load", ask: "Steady-state rated operation", theme: "summer", grade: 0.42947547, start: "8 s, starts at 40.4 km/h",
    setup: "35 N·m per motor all the time, 45.8 % slope, 550 kg (two people), dry road.", ev: [[2, "Left turn, 40 m"], [7, "Straight again"]],
    text: "Each motor turns at about 4050 rpm. The battery gives 94 A at 329 V, that is 30.9 kW in and 29.1 kW out. In the turn the left (inner) wheel carries less weight, so it slips a bit more: 0.052 against 0.029. Control on and off look the same here. That is correct: slip never reaches the 0.10 limit, so the control has nothing to do.",
    note: "This is rated operation. Slip stays far below the 0.10 limit, so traction control does not need to act. That is why on and off look the same." },
  2: { n: "2 Ice", title: "Stage 2: torque steps up, then ice", ask: "Step increase in torque", theme: "cold", start: "4.5 s, from standstill",
    setup: "Torque steps 0, 5, 35 N·m per motor. Both rear wheels are on ice from 2.2 to 3.2 s.", ev: [[.4, "5 N·m"], [1.4, "35 N·m"], [2.2, "Ice"], [3.2, "Grip back"], [3.4, "Left turn, 25 m"]],
    text: "With control, slip peaks at 0.135 and settles at 0.10. The motor torque drops by itself from 35 to 2 N·m, because ice can't hold more, and comes back when the grip returns. Without control the wheels race to 62 km/h while the car does 16 km/h (slip 0.74). When the grip returns, the half-shaft gets 431 N·m instead of 323 N·m. The design limit is 400.",
    note: "Same road, same pedal. The only thing I changed is traction control.</p><p><b>If asked why the car without control ends a bit faster (40.5 against 38.6 km/h):</b> The racing motors work like flywheels and push the car when the grip returns. The price is 46 % more energy, an overloaded half-shaft and almost no side grip while the wheels spin." },
  3: { n: "3 Braking", title: "Stage 3: braking and regeneration", ask: "Step decrease in torque, regenerative braking", theme: "thaw", start: "4.2 s, starts at 32.4 km/h",
    setup: "35 N·m, then full braking from 1.0 s. Ice from 1.7 to 2.2 s, then a wet road with a 15 m turn.", ev: [[.5, "Pedal off"], [1, "Brake"], [1.7, "Ice"], [2.2, "Wet road"], [2.3, "Left turn, 15 m"], [3, "Less braking"], [3.8, "Brake off"]],
    text: "The motors brake with 20 N·m each and send up to 44 A back to the battery. The DC voltage rises to 355 V. The front brakes do the rest. With control, slip stays near -0.10 on ice (peak -0.116) and the car follows the turn. Without control the rear wheels lock (slip -1.0) and the car slides almost straight on: it turns 2 degrees instead of 11.",
    note: "Minus slip means the wheel turns slower than the road. The same controller works as an anti-lock brake." },
  4: { n: "4 Mixed", title: "Stage 4: changing pedal, changing road", ask: "Variable driving profile", theme: "rain", start: "6 s, starts at 3.6 km/h",
    setup: "Torque 5, 25, 15, 35, 0 N·m per motor (the 1-5-3-7-0 profile times 5). Wet turn, then ice under the left wheels only.",
    ev: [[0, "5 N·m"], [.8, "25 N·m"], [1.7, "Wet"], [1.8, "15 N·m"], [1.9, "Left turn, 20 m"], [3.5, "Straight"], [3.6, "35 N·m, dry"], [3.9, "Ice, left side"], [4.7, "Grip back"], [5, "Pedal off"]],
    text: "In the turn the right (outer) wheel runs 5.5 % faster: 24.2 against 22.9 km/h at 2.6 s. That is the electronic differential. On one-sided ice the left motor keeps 3 N·m and the right one 9 N·m, so the car stays straight. Without control the left wheel races to 60 km/h (slip 0.41).",
    note: "Each rear wheel has its own controller. Only the wheel on ice is cut. The other wheel may give at most 6 N·m more, so the car is not pulled to one side." },
  snowStart: { n: "Snow start", title: "Extra: full pedal on snow", ask: "Extra test, not part of the four mandatory scenarios", extra: true, theme: "snow", start: "4 s, from standstill", setup: "35 N·m per motor from standstill on snow.", ev: [[0, "Full pedal"]],
    text: "After 4 s the car with control does 12.8 km/h, without control 8.4 km/h, and the car without control uses 37.6 instead of 4.5 kJ." },
  snowCorner: { n: "Snow corner", title: "Extra: corner on snow", ask: "Extra test, not part of the four mandatory scenarios", extra: true, theme: "snow", start: "4 s, starts at 21.6 km/h", setup: "20 m left turn on snow, full pedal at 0.5 s.", ev: [[0, "Left turn, 20 m"], [.5, "Full pedal"]],
    text: "With control the car follows the corner. Without control it spins around: its heading passes 120 degrees." },
};
const TURN_EV = [[2, "Turn in"], [6, "End"]], FAULT_EV = [[.5, "Left inverter fails"]];
const TURN_TEXT = "With the electronic differential the motors need only 1 and 2 N·m. Without it they fight each other through the road: +30 against -20 N·m. The test uses 12.5 instead of 7.2 kJ.";
const FAULT_TEXT_ = "With protection both motors are at zero 10 ms after the fault and the car coasts through the turn. Without protection the right motor keeps pushing and turns the car into the bend: 0.98 rad/s against 0.44 rad/s with no fault. If the fault is not detected, the yaw control alone still holds 0.43 rad/s.";

// ---------- runs: calculated when first needed, then kept ----------
const cache = new Map();
function road(run, gain) {                                                   // the road is drawn from the steering angle at the distance the car has covered
  const S = run.S, pts = [], D = .5, back = 40, end = S[S.length - 1].s, start = S[0]; let i = 0, x = start.X, y = start.Y, h = start.psi;
  for (let k = 0; k * D <= back; k++) pts.unshift({ x: x - Math.cos(h) * k * D, y: y - Math.sin(h) * k * D, h, rL: start.rL, rR: start.rR });
  for (let s = D; s <= end + 140; s += D) {
    while (i < S.length - 1 && S[i + 1].s < s) i++; const q = S[i]; if (s <= end) h += D * gain * Math.tan(q.d) / WB;
    x += Math.cos(h) * D; y += Math.sin(h) * D; pts.push({ x, y, h, rL: q.rL, rR: q.rR });
  }
  run.road = pts; run.back = back; run.D = D;
}
function prep(run) {
  let s = 0, a = 0, b = 0, f = 0, turn = 0; const S = run.S;
  S.forEach((q, i) => { if (i) { const p = S[i - 1], dt = q.t - p.t, ds = Math.hypot(q.X - p.X, q.Y - p.Y); s += ds; a += (p.wL + q.wL) / 7.2 / RW * dt; b += (p.wR + q.wR) / 7.2 / RW * dt; f += (p.v + q.v) / 7.2 / RW * dt; turn += ds * Math.tan(p.d) / WB; } q.s = s; q.thL = a; q.thR = b; q.thF = f; });
  run.turn = turn; return run;
}
function get(id, make, ref) {                                                // ref: the run whose real turning sets how tight the road is drawn (tyres always slip a little sideways)
  if (!cache.has(id)) { const r = prep(make()); const g = ref || r; road(r, Math.abs(g.turn) > .05 ? g.S[g.S.length - 1].psi / g.turn : 1); cache.set(id, r); }
  return cache.get(id);
}
const stageRun = (k, c) => { const mk = m => () => STAGES[k].extra ? T.runExtra(k, m) : T.run(+k, m), a = get(k + ":1", mk(1)); return c === 1 ? a : get(k + ":" + c, mk(c), a); };
const turnRun = e => { const a = get("turn:1", () => T.runTurn(true)); return e ? a : get("turn:0", () => T.runTurn(false), a); };
const faultRun = m => { const a = get("fault:none", () => T.runFault("none")); return m === "none" ? a : get("fault:" + m, () => T.runFault(m), a); };
function at(run, t) {
  const S = run.S, x = clamp(t * 100, 0, S.length - 1), i = Math.min(S.length - 2, Math.floor(x)), k = x - i, a = S[i], b = S[i + 1], o = {};
  for (const n in a) o[n] = n === "rL" || n === "rR" || n === "aL" || n === "aR" || n === "trip" ? a[n] : lerp(a[n], b[n], k); o.t = t; return o;
}
const headingAt = (run, s) => { const R = run.road, i = clamp(Math.round((s + run.back) / run.D), 4, R.length - 5); return (R[i - 4].h + R[i].h + R[i + 4].h) / 3; };

// ---------- waveforms from the Simulink model ----------
const SIM = { idx: null, runs: new Map(), fast: new Map() };
const simIndex = () => SIM.idx ||= fetch("sim/index.json").then(r => { if (!r.ok) throw Error(r.status); return r.json(); }).catch(e => { SIM.idx = null; throw e; });
const simBuf = f => fetch("sim/" + f + ".bin").then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); });
function simRun(sc, c) {
  const id = "s" + sc + "_" + c;
  if (!SIM.runs.has(id)) SIM.runs.set(id, simIndex().then(ix => simBuf(ix[id].file + "_slow").then(b => { const m = ix[id], F = new Float32Array(b), n = m.names.length, S = []; let X = 0, Y = 0, psi = 0;
    for (let i = 0; i < m.n; i++) { const q = { t: i / 100 }, d = T.driver(q.t, sc); m.names.forEach((k, j) => q[k] = F[i * n + j]);
      q.v = q.vx * 3.6; if (i) { X += .01 * (q.vx * Math.cos(psi) - q.vy * Math.sin(psi)); Y += .01 * (q.vx * Math.sin(psi) + q.vy * Math.cos(psi)); psi += .01 * q.r; }
      const w = [q.wL, q.wR]; q.nL = 10.5 * w[0] * 30 / Math.PI; q.nR = 10.5 * w[1] * 30 / Math.PI; q.wL = w[0] * RW * 3.6; q.wR = w[1] * RW * 3.6;
      q.iL = Math.abs(q.TL) / KT; q.iR = Math.abs(q.TR) / KT; q.vL = vamp(q.TL, w[0]); q.vR = vamp(q.TR, w[1]); q.Pin = q.V * q.I / 1000; q.Pout = 10.5 * (q.TL * w[0] + q.TR * w[1]) / 1000;
      Object.assign(q, { Td: d.T, d: d.d, rL: d.rL, rR: d.rR, X, Y, psi, lam: null, rref: null }); S.push(q); }
    return { S, sim: true, meta: m, tEnd: m.n / 100 - .01 }; })).catch(e => { SIM.runs.delete(id); throw e; }));
  return SIM.runs.get(id);
}
const vamp = (T_, w) => { const iq = T_ / KT, we = 42 * w; return Math.hypot(.0474 * iq + we * .0628, we * .94e-3 * iq); };   // amplitude from torque and speed, 4 pole pairs
function simFast(sc, c) {                                                    // instantaneous phase voltage and current, 4000 samples a second
  const id = "s" + sc + "_" + c;
  if (!SIM.fast.has(id)) SIM.fast.set(id, simIndex().then(ix => simBuf(ix[id].file + "_fast").then(b => ({ dt: ix[id].dtf, n: ix[id].nf, F: new Int16Array(b) }))).catch(e => { SIM.fast.delete(id); throw e; }));
  return SIM.fast.get(id);
}

// ---------- the 3D scene: loaded when the page is first opened ----------
const gfx = store.get("gfx", "auto"); let T3 = null, t3state = window.kart3dLevel === "off" || gfx === "off" ? "off" : "idle", view = store.get("tractionView", "3d"), cam = store.get("tractionCam", "chase");
const flat = document.createElement("canvas"); flat.className = "tr-canvas"; let mount = null;
function load3d() {
  if (document.readyState === "loading") { document.addEventListener("DOMContentLoaded", load3d, { once: true }); return; }   // the import map comes after this script
  if (t3state !== "idle") return; if (window.kart3dLevel === "off") { t3state = "off"; return; } t3state = "loading"; if (mount) mount.dataset.load = "Loading the 3D road...";
  import("./terrain3d.js").then(m => m.create(gfx === "auto" ? (window.kart3dLevel || "balanced") : gfx)).then(o => { T3 = o; T3.canvas.className = "tr-canvas"; T3.camera = cam; t3state = "on"; placeCanvas(); dirty(); })
    .catch(e => { console.warn("3D road unavailable, using the top view:", e); t3state = "off"; placeCanvas(); dirty(); if (navigator.onLine !== false) toast("3D road not available, showing the flat view"); });
}
const is3d = () => view === "3d" && t3state === "on";
function placeCanvas(host = mount) {
  mount = host; if (!host) return; const c = is3d() ? T3.canvas : flat, other = c === flat ? T3 && T3.canvas : flat;
  if (other && other.parentNode) other.remove(); if (c.parentNode !== host) host.prepend(c); if (t3state !== "loading") delete host.dataset.load; else if (view === "3d") host.dataset.load = "Loading the 3D road...";
  worldKey = ""; document.querySelectorAll(".tr-cam").forEach(b => b.hidden = !is3d());
}
let worldKey = "";
// draws one or two karts into the mounted canvas. V: { runs, t, theme, grade, key }
function drawViews(V) {
  if (!mount) return; const r = mount.getBoundingClientRect(), n = V.runs.length, gap = n > 1 ? 8 : 0, w = (r.width - gap) / n, h = r.height; if (r.width < 10 || h < 10) return;
  if (is3d()) {
    T3.resize(r.width, h);
    if (worldKey !== V.key) { worldKey = V.key; T3.clear(); V.runs.forEach((q, i) => T3.setWorld(i, q, V.theme, V.grade || 0)); }
    T3.draw(V.runs.map((q, i) => { const st = at(q, V.t); return { i, st, hist: t => at(q, t), heading: headingAt(q, st.s), x: i * (w + gap), y: 0, w, h }; }));
  } else { const [g] = sizeCanvas(flat); g.clearRect(0, 0, r.width, h); V.runs.forEach((q, i) => drawTop(g, i * (w + gap), 0, w, h, at(q, V.t), q)); }
}
// the flat view from above: the kart points up, the road moves and bends under it
const RC = { 1: ["#4a4d52", "Dry"], 2: ["#3d5468", "Wet"], 3: ["#e6edf4", "Snow"], 4: ["#a9d6ee", "Ice"] };
const chassis = new Path2D("M62 14 Q80 8 98 14 L108 52 L116 120 L118 186 Q118 214 80 216 Q42 214 42 186 L44 120 L52 52 Z");
function drawTop(g, x, y, w, h, st, run) {
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip(); g.fillStyle = "#26301f"; g.fillRect(x, y, w, h);
  const k = clamp(h / 5.2, 26, 74), cx = x + w / 2, cy = y + h * .6; g.translate(cx, cy);
  const c = Math.cos(st.psi), s = Math.sin(st.psi), P = (X, Y) => { const dx = X - st.X, dy = Y - st.Y; return [-(-s * dx + c * dy) * k, -(c * dx + s * dy) * k]; };
  if (run && run.road) {
    const R = run.road, i0 = clamp(Math.floor((st.s + run.back - 8) / run.D), 0, R.length - 2), i1 = clamp(i0 + 34, 1, R.length - 1);
    const q = (p, l) => P(p.x - Math.sin(p.h) * l, p.y + Math.cos(p.h) * l);
    for (let i = i0; i < i1; i++) for (const [a, b, f] of [[3.4, 0, "rL"], [0, -3.4, "rR"]]) { g.fillStyle = g.strokeStyle = RC[R[i][f]][0]; g.beginPath(); [q(R[i], a), q(R[i], b), q(R[i + 1], b), q(R[i + 1], a)].forEach((p, j) => j ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.fill(); g.lineWidth = 1; g.stroke(); }
    g.strokeStyle = "rgba(255,255,255,.75)"; g.lineWidth = .1 * k;
    for (const l of [3.2, -3.2]) { g.beginPath(); for (let i = i0; i <= i1; i++) { const p = q(R[i], l); i === i0 ? g.moveTo(...p) : g.lineTo(...p); } g.stroke(); }
    for (let i = i0; i < i1 - 2; i++) if (i % 8 === 0) { g.beginPath(); g.moveTo(...q(R[i], 0)); g.lineTo(...q(R[i + 3], 0)); g.stroke(); }
  } else {
    for (const [a, b, f] of [[-w, 0, "rL"], [0, w, "rR"]]) { g.fillStyle = RC[st[f]][0]; g.fillRect(a, -h, b - a, h * 2); }
    g.strokeStyle = "rgba(255,138,31,.55)"; g.lineWidth = 2; const gx = Math.round(st.X / 2) * 2, gy = Math.round(st.Y / 2) * 2;
    for (let i = -12; i <= 12; i += 2) for (let j = -12; j <= 12; j += 2) { const a = P(gx + i - .15, gy + j), b = P(gx + i + .15, gy + j); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); }
  }
  // kart, real sizes: front axle 1.18 m ahead of the centre of gravity, rear axle 0.79 m behind it
  g.save(); g.scale(k * 1.97 / 122, k * 1.97 / 122); g.translate(-80, -56 - 73.2); g.fillStyle = "#24272b"; g.strokeStyle = "#ff8a1f"; g.lineWidth = 1.5; g.fill(chassis); g.stroke(chassis); g.fillStyle = "#121417"; g.fillRect(52, 92, 25, 40); g.fillRect(83, 92, 25, 40); g.restore();
  const slow = Math.max(st.v, st.wL, st.wR) < 3, tn = Math.tan(st.d);
  const wheel = (wx, wy, ang, th, col) => { g.save(); g.translate(wx * k, wy * k); g.rotate(ang); const ww = .2 * k, wl = .58 * k; g.fillStyle = col || "#0b0b0c"; g.beginPath(); g.roundRect(-ww / 2, -wl / 2, ww, wl, 3); g.fill(); g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1; g.stroke(); g.clip();
    const p = wl / 5, o = ((th * RW * k * .15) % p + p) % p; g.strokeStyle = col ? "rgba(0,0,0,.6)" : "rgba(255,255,255,.4)"; g.lineWidth = 2; for (let i = -4; i < 5; i++) { g.beginPath(); g.moveTo(-ww, i * p + o); g.lineTo(ww, i * p + o); g.stroke(); } g.restore(); };
  wheel(-.624, -1.182, -Math.atan(WB * tn / (WB - .624 * tn)), st.thF); wheel(.624, -1.182, -Math.atan(WB * tn / (WB + .624 * tn)), st.thF);
  for (const [sx, sl, th, tq] of [[-1, st.sL, st.thL, st.TL], [1, st.sR, st.thR, st.TR]]) { const a = Math.abs(sl), col = slow || a < .06 ? null : a <= .15 ? css("--warn") : css("--crit"); wheel(sx * .608, .788, 0, th, col);
    const len = tq / 35 * 1.1 * k; if (Math.abs(len) > 3) { const ax = sx * 1.0 * k, y0 = .788 * k, dir = Math.sign(len); g.strokeStyle = g.fillStyle = tq < 0 ? "#2fbf4a" : "#ff8a1f"; g.lineWidth = 4; g.beginPath(); g.moveTo(ax, y0); g.lineTo(ax, y0 - len); g.stroke(); g.beginPath(); g.moveTo(ax - 6, y0 - len); g.lineTo(ax + 6, y0 - len); g.lineTo(ax, y0 - len - 8 * dir); g.fill(); } }
  g.restore();
  g.font = "600 12px " + css("--font"); g.textAlign = "center"; [["rL", .25], ["rR", .75]].forEach(([f, p]) => { if (st[f] !== 1) { g.fillStyle = st[f] > 2 ? "#12202b" : "#fff"; g.fillText(RC[st[f]][1], x + w * p, y + h * .3); } });
}

// ---------- charts ----------
const slipOk = (q, k) => Math.max(q.v, k === "sL" ? q.wL : q.wR) >= 3 ? q[k] : null, worst = q => { const a = slipOk(q, "sL"), b = slipOk(q, "sR"); return a == null ? b : b == null ? a : Math.abs(a) >= Math.abs(b) ? a : b; };
const LR = (a, b, d = 0, na = "Left, inner", nb = "Right, outer") => [{ f: q => q[a], n: na, c: "--accent", d }, { f: q => q[b], n: nb, c: "--cool", d }];
const DEF = {
  slipAB: { t: "Wheel slip λ, A against B", u: "", d: 3, both: 1, f: worst, min: .2, extra: [{ f: q => q.lam == null ? null : q.Td < 0 ? -q.lam : q.lam, n: "Limit", c: "--fg2", dash: 1, d: 2 }] },
  slip: { t: "Wheel slip λ, left and right", u: "", d: 3, min: .1, s: [{ f: q => slipOk(q, "sL"), n: "Left", c: "--accent", d: 3 }, { f: q => slipOk(q, "sR"), n: "Right", c: "--cool", d: 3 }] },
  vdc: { t: "DC link voltage V<sub>DC</sub>", u: "V", free: 1, min: 4, s: [{ f: q => q.V, n: "V_DC", c: "--accent", d: 1 }] },
  idc: { t: "DC link current I<sub>DC</sub>", u: "A", min: 10, s: [{ f: q => q.I, n: "I_DC", c: "--accent", d: 1 }] },
  vph: { t: "Phase voltage V<sub>ph</sub>, amplitude", u: "V", min: 20, s: LR("vL", "vR", 0, "Left", "Right") },
  iph: { t: "Phase current I<sub>ph</sub>, amplitude", u: "A", min: 10, s: LR("iL", "iR", 1, "Left", "Right") },
  rpm: { t: "Motor speed ω", u: "rpm", min: 500, s: LR("nL", "nR") },
  tq: { t: "Motor torque T<sub>m</sub>", u: "N·m", min: 5, s: [...LR("TL", "TR", 1, "Left", "Right"), { f: q => q.Td, n: "Driver", c: "--fg2", dash: 1, d: 0 }] },
  pow: { t: "Power in and out", u: "kW", min: 2, s: [{ f: q => q.Pin, n: "P in (battery)", c: "--accent", d: 1 }, { f: q => q.Pout, n: "P out (motors)", c: "--cool", d: 1 }] },
  spd: { t: "Wheel speeds", u: "km/h", min: 5, s: [...LR("wL", "wR", 1), { f: q => q.v, n: "Car", c: "--fg2", dash: 1, d: 1 }] },
  yaw: { t: "Yaw rate", u: "rad/s", min: .1, s: [{ f: q => q.r, n: "Yaw rate", c: "--accent", d: 2 }, { f: q => q.rref, n: "Target", c: "--fg2", dash: 1, d: 2 }] },
  yawAB: { t: "Yaw rate, A against B", u: "rad/s", d: 2, both: 1, f: q => q.r, min: .1 },
  path: { t: "Path from above", u: "m", path: 1 },
};
function ticks(lo, hi) { const r = hi - lo, p = Math.pow(10, Math.floor(Math.log10(r / 4))), st = [1, 2, 2.5, 5, 10].map(m => m * p).find(x => r / x <= 4.6) || 10 * p, a = []; for (let v = Math.ceil(lo / st - 1e-6) * st; v <= hi + st * 1e-6; v += st) a.push(Math.abs(v) < st * 1e-6 ? 0 : v); return [a, st]; }
const roadTint = r => r === 2 ? "rgba(90,150,200,.16)" : r === 3 ? "rgba(200,215,230,.20)" : r === 4 ? "rgba(90,200,250,.24)" : null;
const seen = new IntersectionObserver(es => { for (const e of es) { const c = e.target._c; if (c) { c.vis = e.isIntersecting; if (c.vis) { c.key = ""; dirty(); } } } }, { rootMargin: "60px" });
class Chart {                                                                // P: the player it belongs to
  constructor(id, P) {
    this.D = DEF[id]; this.id = id; this.P = P; this.vis = false; const D = this.D;
    this.el = el(`<div class="card tr-chart"><div class="lbl"><span class="ct"></span><span class="src"></span></div><div class="cw"><canvas></canvas><i class="cur"></i></div><div class="leg num"></div></div>`);
    this.cv = this.el.querySelector("canvas"); this.cur = this.el.querySelector(".cur"); this.leg = this.el.querySelector(".leg"); this.el._c = this; seen.observe(this.el);
    if (!D.path) { let on = false; const go = e => { const r = this.cv.getBoundingClientRect(), [a, b] = this.win; P.seek(a + clamp((e.clientX - r.left - 40) / (r.width - 48), 0, 1) * (b - a), true); };
      this.cv.addEventListener("pointerdown", e => { on = true; this.cv.setPointerCapture(e.pointerId); go(e); }); this.cv.addEventListener("pointermove", e => on && go(e)); for (const n of ["pointerup", "pointercancel"]) this.cv.addEventListener(n, () => on = false); }
  }
  series() {
    const D = this.D, P = this.P, R = P.data(); if (D.path) return [];
    if (D.both) return [{ S: R.A.S, f: D.f, n: P.names[0], c: "--ok", d: D.d }, { S: R.B.S, f: D.f, n: P.names[1], c: "--crit", dash: 1, d: D.d }, ...(D.extra || []).map(e => ({ ...e, S: P.runs[0].S }))];
    const run = P.pick ? R.B : R.A; return D.s.map(s => ({ ...s, S: run.S })).filter(s => s.f(s.S[Math.min(20, s.S.length - 1)]) != null || s.S.some(q => s.f(q) != null));
  }
  draw(t) {
    if (!this.vis || this.el.hidden) return; const P = this.P, r = this.cv.getBoundingClientRect(); if (!r.width) return; this.win = P.window();
    const key = [P.stamp, P.pick, r.width, r.height, ...this.win.map(x => x.toFixed(4)), css("--bg")].join();
    if (key !== this.key) { this.key = key; this.ser = this.series(); this.D.path ? this.path() : this.lines(); this.legend(); }
    if (this.D.path) { this.dots.forEach((d, i) => { const q = at(this.ser[i], t), p = this.XY(q.X, q.Y); d.style.transform = `translate(${p[0] - 5}px,${p[1] - 5}px)`; }); return; }
    const [a, b] = this.win; this.cur.style.transform = `translateX(${40 + (r.width - 48) * (t - a) / (b - a)}px)`;
    this.ser.forEach((s, i) => { const S = s.S, v = s.f(S[clamp(Math.round(t * 100), 0, S.length - 1)]), o = this.vals[i]; if (o) { const x = v == null ? "--" : fmt(v, s.d); if (o.textContent !== x) o.textContent = x; } });
  }
  legend() {
    const D = this.D, P = this.P, R = P.data(); this.el.querySelector(".ct").innerHTML = (D.both ? D.t.replace("A against B", `${P.names[0].toLowerCase()} against ${P.names[1].toLowerCase()}`) : D.t) + (D.u ? ` <small>${D.u}</small>` : "");
    this.el.querySelector(".src").textContent = R.A.sim ? "Simulink" : "App model";
    this.leg.innerHTML = this.ser.map(s => `<span style="--c:var(${s.c})"><i class="${s.dash ? "dash" : ""}"></i>${s.n.replace(/_(\w+)/, "<sub>$1</sub>")}${D.path ? "" : " <b></b>"}</span>`).join("") + (D.path ? "" : `<em>${this.range}</em>`); this.vals = [...this.leg.querySelectorAll("b")];
  }
  lines() {
    const [g, w, h] = sizeCanvas(this.cv), D = this.D, [t0, t1] = this.win, L = 40, X = t => L + (w - 48) * (t - t0) / (t1 - t0), T0 = 6, B = 18, S0 = this.ser[0].S; g.clearRect(0, 0, w, h);
    const i0 = Math.max(0, Math.floor(t0 * 100) - 1), i1 = Math.min(S0.length - 1, Math.ceil(t1 * 100) + 1); let lo = Infinity, hi = -Infinity, pk = [Infinity, -Infinity];
    for (const s of this.ser) for (let i = 0; i < s.S.length; i++) { const v = s.f(s.S[i]); if (v == null || !isFinite(v) || (D.free && s.S[i].t < .02)) continue; if (i >= i0 && i <= i1) { lo = Math.min(lo, v); hi = Math.max(hi, v); } if (s.n !== "Driver" && s.n !== "Limit" && s.n !== "Target") { pk[0] = Math.min(pk[0], v); pk[1] = Math.max(pk[1], v); } }
    const dec = D.d ?? this.ser[0].d; this.range = `min ${fmt(pk[0], dec)} · max ${fmt(pk[1], dec)}`;
    if (!isFinite(lo)) { lo = 0; hi = 1; } if (!D.free) { lo = Math.min(0, lo); hi = Math.max(0, hi); } if (hi - lo < D.min) { const m = D.free ? (hi + lo) / 2 : lo < 0 && hi <= 0 ? lo : 0; if (D.free) { lo = m - D.min / 2; hi = m + D.min / 2; } else hi = lo + D.min; } const pad = (hi - lo) * .05; if (hi > 0 || D.free) hi += pad; if (lo < 0 || D.free) lo -= pad;
    const Y = v => T0 + (h - T0 - B) * (1 - (v - lo) / (hi - lo));
    for (let i = Math.max(1, i0), j; i <= i1; i = j) { const q = S0[i]; j = i + 1; while (j <= i1 && S0[j].rL === q.rL && S0[j].rR === q.rR && Math.abs(S0[j].d) > .004 === Math.abs(q.d) > .004) j++; const x0 = Math.max(L, X(S0[i - 1].t)), x1 = Math.min(w - 8, X(S0[j - 1].t)); if (x1 <= x0) continue; const a = roadTint(q.rL), b = roadTint(q.rR), hh = (h - T0 - B) / 2; if (a) { g.fillStyle = a; g.fillRect(x0, T0, x1 - x0, hh); } if (b) { g.fillStyle = b; g.fillRect(x0, T0 + hh, x1 - x0, hh); } if (Math.abs(q.d) > .004) { g.fillStyle = css("--fg3"); g.fillRect(x0, h - B, x1 - x0, 3); } }
    const [tk, st] = ticks(lo, hi), dp = Math.max(0, Math.min(3, -Math.floor(Math.log10(st) + 1e-9) + (st / Math.pow(10, Math.floor(Math.log10(st))) === 2.5 ? 1 : 0)));
    g.font = "11px " + css("--font"); g.textAlign = "right"; for (const v of tk) { const y = Y(v); g.strokeStyle = v === 0 ? css("--fg3") : css("--sep"); g.lineWidth = v === 0 ? 1.4 : .6; g.beginPath(); g.moveTo(L, y); g.lineTo(w - 8, y); g.stroke(); g.fillStyle = css("--fg2"); g.fillText(fmt(v, dp), L - 5, y + 4); }
    const span = t1 - t0, sx = ticks(t0, t1), dx = sx[1] < .01 ? 3 : sx[1] < .1 ? 2 : sx[1] < 1 ? 1 : 0; g.textAlign = "center"; for (const v of sx[0]) { const x = X(v); if (x > L + 6 && x < w - 24) g.fillText(fmt(v, sx[1] === 2.5 ? 1 : dx), x, h - 4); } g.textAlign = "right"; g.fillText("s", w - 8, h - 4);
    g.save(); g.beginPath(); g.rect(L, 0, w - 47, h); g.clip(); g.lineJoin = "round";
    for (const s of [...this.ser].reverse()) { g.strokeStyle = css(s.c); g.lineWidth = s.c === "--fg2" ? 1.4 : 2; g.setLineDash(s.dash ? [5, 4] : []); g.beginPath(); let up = true; const e = Math.min(s.S.length - 1, i1); for (let i = i0; i <= e; i++) { const v = D.free && s.S[i].t < .02 ? null : s.f(s.S[i]); if (v == null) { up = true; continue; } up ? g.moveTo(X(s.S[i].t), Y(v)) : g.lineTo(X(s.S[i].t), Y(v)); up = false; } g.stroke(); }
    g.restore(); g.setLineDash([]);
  }
  path() {
    const P = this.P, R = P.data(), [g, w, h] = sizeCanvas(this.cv); g.clearRect(0, 0, w, h); this.cur.hidden = true;
    this.ser = [{ S: R.A.S, n: P.names[0], c: "--ok" }, { S: R.B.S, n: P.names[1], c: "--crit", dash: 1 }]; let x0 = 0, x1 = 1, y0 = -1, y1 = 1; for (const s of this.ser) for (const q of s.S) { x0 = Math.min(x0, q.X); x1 = Math.max(x1, q.X); y0 = Math.min(y0, q.Y); y1 = Math.max(y1, q.Y); }
    const k = Math.min((w - 56) / (x1 - x0 + 1), (h - 30) / (y1 - y0 + 1)), ox = 40 + ((w - 48) - k * (x1 - x0)) / 2, oy = h - 22 - ((h - 28) - k * (y1 - y0)) / 2; this.XY = (X, Y) => [ox + (X - x0) * k, oy - (Y - y0) * k];
    g.font = "11px " + css("--font"); g.fillStyle = css("--fg2"); const [tk] = ticks(x0, x1), [ty] = ticks(y0, y1); g.lineWidth = .6; g.strokeStyle = css("--sep"); g.textAlign = "center"; for (const v of tk) { const p = this.XY(v, y0); g.beginPath(); g.moveTo(p[0], 6); g.lineTo(p[0], h - 18); g.stroke(); g.fillText(fmt(v, 0), p[0], h - 4); } g.textAlign = "right"; for (const v of ty) { const p = this.XY(x0, v); g.beginPath(); g.moveTo(40, p[1]); g.lineTo(w - 8, p[1]); g.stroke(); g.fillText(fmt(v, v % 1 ? 1 : 0), 35, p[1] + 4); }
    for (const s of [...this.ser].reverse()) { g.strokeStyle = css(s.c); g.lineWidth = 2.4; g.setLineDash(s.dash ? [6, 4] : []); g.beginPath(); s.S.forEach((q, i) => { const p = this.XY(q.X, q.Y); i ? g.lineTo(...p) : g.moveTo(...p); }); g.stroke(); } g.setLineDash([]);
    if (!this.dots) this.dots = this.ser.map(s => { const d = el(`<i class="dotm" style="background:var(${s.c})"></i>`); this.cv.parentNode.append(d); return d; }); this.range = "";
  }
}

// ---------- oscilloscope: the real phase voltage and phase current ----------
class Scope {
  constructor(P) {
    this.P = P; this.w = .02; this.m = 0; this.vis = false;
    this.el = el(`<div class="card tr-scope"><div class="lbl"><span class="ct">Oscilloscope: phase voltage V<sub>a</sub> and phase current I<sub>a</sub></span><span class="src"></span></div>
      <div class="tr-row"><div class="seg" data-g="m"><button type="button" data-v="0">Left motor</button><button type="button" data-v="1">Right motor</button></div><div class="seg" data-g="w"><button type="button" data-v="0.01">10 ms</button><button type="button" data-v="0.02">20 ms</button><button type="button" data-v="0.05">50 ms</button><button type="button" data-v="0.2">200 ms</button><button type="button" data-v="9">Whole run</button></div></div>
      <div class="cw"><canvas></canvas></div><div class="leg num"></div><p class="note"></p></div>`);
    this.cv = this.el.querySelector("canvas"); this.leg = this.el.querySelector(".leg"); this.el._c = this; seen.observe(this.el);
    this.el.addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (!b) return; this[b.parentNode.dataset.g] = +b.dataset.v; this.key = ""; this.ui(); dirty(); }); this.ui();
    let on = false, x0 = 0, tt = 0; this.cv.addEventListener("pointerdown", e => { on = true; x0 = e.clientX; tt = P.t; this.cv.setPointerCapture(e.pointerId); }); this.cv.addEventListener("pointermove", e => { if (!on) return; const r = this.cv.getBoundingClientRect(); P.seek(this.w > 1 ? clamp((e.clientX - r.left - 40) / (r.width - 48), 0, 1) * P.tEnd : tt - (e.clientX - x0) / (r.width - 48) * this.w, true); }); for (const n of ["pointerup", "pointercancel"]) this.cv.addEventListener(n, () => on = false);
  }
  ui() { for (const s of this.el.querySelectorAll(".seg")) for (const b of s.children) b.setAttribute("aria-pressed", String(+b.dataset.v === this[s.dataset.g])); }
  source() {                                                                 // Simulink samples for the four stages; for the extra tests the sine is rebuilt from the app model
    const P = this.P, c = P.pick ? P.ctrlB : 1; if (P.src === "sim" && !STAGES[P.key].extra) { const id = P.key + ":" + c; if (this.id !== id) { this.id = id; this.fast = null; simFast(+P.key, c).then(f => { if (this.id === id) { this.fast = f; this.key = ""; dirty(); } }).catch(() => { if (this.id === id) { this.fast = "fail"; dirty(); } }); }
      if (!this.fast) return null; if (this.fast !== "fail") { const f = this.fast, o = this.m * 2; return { sim: true, dt: f.dt, n: f.n, V: i => f.F[i * 4 + o] / 10, I: i => f.F[i * 4 + o + 1] / 10 }; } }
    const run = P.runs[P.pick], id = "app" + P.stamp + P.pick + this.m; if (this.id !== id) { this.id = id; const dt = 1 / 4000, n = Math.floor(run.tEnd / dt), V = new Float32Array(n), I = new Float32Array(n); let th = 0; for (let i = 0; i < n; i++) { const x = i * dt * 100, j = Math.min(run.S.length - 2, Math.floor(x)), k = x - j, a = run.S[j], b = run.S[j + 1], q = f => lerp(a[f], b[f], k), we = 4 * q(this.m ? "nR" : "nL") * Math.PI / 30, iq = q(this.m ? "TR" : "TL") / KT, vq = .0474 * iq + we * .0628, vd = we * .94e-3 * iq; th += we * dt; I[i] = iq * Math.sin(th); V[i] = Math.hypot(vq, vd) * Math.sin(th + Math.atan2(vd, vq)); } this.app = { dt, n, V: i => V[i], I: i => I[i] }; } return this.app;
  }
  draw(t) {
    if (!this.vis || this.el.hidden) return; const r = this.cv.getBoundingClientRect(); if (!r.width) return; const P = this.P, s = this.source(), key = [t.toFixed(5), this.w, this.m, P.stamp, P.pick, r.width, css("--bg"), !!s].join(); if (key === this.key) return; this.key = key;
    const [g, w, h] = sizeCanvas(this.cv); g.clearRect(0, 0, w, h); if (!s) { g.fillStyle = css("--fg2"); g.font = "13px " + css("--font"); g.fillText("Loading the waveform...", 48, 30); return; }
    this.el.querySelector(".src").textContent = s.sim ? "Simulink" : "App model"; this.el.querySelector(".note").textContent = s.sim ? "Samples of the Simulink model, 4000 per second. The inverter is averaged, so the 16 kHz switching ripple is not in the picture." : "Rebuilt from the amplitude and motor angle of the app model, because Simulink was only run for the four stages.";
    const L = 40, all = this.w > 1, W = Math.min(this.w, P.tEnd), a = all ? 0 : clamp(t - W / 2, 0, P.tEnd - W), i0 = Math.floor(a / s.dt), i1 = Math.min(s.n - 2, Math.ceil((a + W) / s.dt)), X = x => L + (w - 48) * (x - a) / W, half = (h - 22) / 2, out = [];
    const n = (this.m ? "nR" : "nL"), rpm = at(P.data()[P.pick ? "B" : "A"], t)[n], freq = Math.abs(4 * rpm / 60);
    [["V", s.V, "--accent"], ["A", s.I, "--cool"]].forEach(([u, f, c], j) => {
      const mid = 6 + half * j + half / 2; let m = 0; for (let i = i0; i <= i1; i++) m = Math.max(m, Math.abs(f(i))); const top = Math.max(u === "V" ? 20 : 10, niceMax(Math.max(m * 1.08, .1))), Y = v => mid - v / top * (half / 2 - 5);
      g.font = "11px " + css("--font"); g.textAlign = "right"; for (const v of [-top, 0, top]) { g.strokeStyle = v ? css("--sep") : css("--fg3"); g.lineWidth = v ? .6 : 1.2; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(w - 8, Y(v)); g.stroke(); g.fillStyle = css("--fg2"); g.fillText(fmt(v, 0), L - 5, Y(v) + 4); } g.textAlign = "left"; g.fillText(u, L + 4, Y(top) + 13);
      g.save(); g.beginPath(); g.rect(L, 0, w - 47, h); g.clip(); g.strokeStyle = css(c); g.lineWidth = all ? 1 : 2; g.lineJoin = "round"; g.beginPath();
      const px = (i1 - i0) / (w - 48); if (px > 1.5) for (let x = 0; x < w - 48; x++) { let lo = 1e9, hi = -1e9; for (let i = Math.floor(i0 + x * px); i <= i0 + (x + 1) * px && i <= i1; i++) { const v = f(i); lo = Math.min(lo, v); hi = Math.max(hi, v); } if (lo <= hi) { g.moveTo(L + x, Y(lo) + .5); g.lineTo(L + x, Y(hi) - .5); } }
      else for (let i = i0; i <= i1; i++) { const p0 = f(Math.max(0, i - 1)), p1 = f(i), p2 = f(i + 1), p3 = f(Math.min(s.n - 1, i + 2)); for (let k = 0; k < 4; k++) { const q = k / 4, v = p1 + .5 * q * (p2 - p0 + q * (2 * p0 - 5 * p1 + 4 * p2 - p3 + q * (3 * (p1 - p2) + p3 - p0))), x = X((i + q) * s.dt); i === i0 && !k ? g.moveTo(x, Y(v)) : g.lineTo(x, Y(v)); } } g.stroke(); g.restore();
      // RMS over whole cycles around the cursor (up to 5), peak in the window
      let rms = null; if (freq > 8) { const cyc = Math.max(1, Math.min(5, Math.floor(W * freq))), len = Math.round(cyc / freq / s.dt), c0 = clamp(Math.round(t / s.dt) - (len >> 1), 0, s.n - len - 1); if (len > 4 && c0 >= 0) { let q = 0; for (let i = c0; i < c0 + len; i++) q += f(i) ** 2; rms = Math.sqrt(q / len); } } out.push([u, m, rms]);
    });
    g.fillStyle = css("--fg2"); g.textAlign = "left"; g.fillText(all ? "0 s" : fmt(a * 1000, 0) + " ms", L, h - 3); g.textAlign = "right"; g.fillText(all ? fmt(P.tEnd, 1) + " s" : fmt((a + W) * 1000, 0) + " ms", w - 8, h - 3); g.strokeStyle = css("--fg"); g.lineWidth = 1; g.beginPath(); g.moveTo(X(t), 4); g.lineTo(X(t), h - 16); g.stroke();
    this.leg.innerHTML = out.map(([u, p, q], j) => `<span style="--c:var(${j ? "--cool" : "--accent"})"><i></i>${j ? "I" : "V"}<sub>a</sub> peak <b>${fmt(p, 0)}</b> ${u} · RMS <b>${fmt(q, 0)}</b> ${u}</span>`).join("") + `<span>Frequency <b>${fmt(freq, 0)}</b> Hz</span><span>Motor <b>${fmt(rpm, 0)}</b> rpm</span>`;
  }
}

// ---------- the player: two karts, one clock ----------
let active = null, on = false, raf = 0, needs = true, lastNow = 0; const dirty = () => { needs = true; if (on && !raf) raf = requestAnimationFrame(loop); };
const CAMS = [["chase", "Chase"], ["side", "Side"], ["wheel", "Wheel"], ["top", "Above"]];
const camBar = () => `<div class="tr-cam">${CAMS.map(([k, n]) => `<button type="button" data-cam="${k}">${n}</button>`).join("")}</div>`;
function setCam(k) { cam = k; store.set("tractionCam", k); if (T3) T3.camera = k; for (const b of document.querySelectorAll("[data-cam]")) b.setAttribute("aria-pressed", b.dataset.cam === k); dirty(); }
function setView(v) { view = v; store.set("tractionView", v); for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", b.dataset.view === v); if (v === "3d") load3d(); placeCanvas(); dirty(); }
document.addEventListener("click", e => { const b = e.target.closest("[data-cam],[data-view]"); if (!b) return; if (b.dataset.view === "3d" && t3state === "off" && window.kart3dLevel !== "off") t3state = "idle"; b.dataset.cam ? setCam(b.dataset.cam) : setView(b.dataset.view); });
const hudHtml = i => `<div class="tr-hud" data-k="${i}"><div class="hd"><b class="nm"></b><span class="lamp">TC</span></div><div class="surf"></div><div class="ft num"><span class="sp"><b></b> km/h</span><span class="sl l"></span><span class="sl r"></span></div></div>`;
const slipCls = s => s > .15 ? "crit" : s > .06 ? "warn" : "ok";
function hud(box, st, name, tcOff) {
  const q = s => box.querySelector(s), set = (n, x) => { if (n.textContent !== x) n.textContent = x; }; set(q(".nm"), name); const L = q(".lamp"); L.hidden = tcOff == null; if (tcOff != null) { set(L, tcOff ? "TC off" : "TC"); L.dataset.on = tcOff ? "off" : st.aL || st.aR ? "1" : "0"; }
  set(q(".sp b"), fmt(st.v, 0)); [["l", "sL", "wL", "Left"], ["r", "sR", "wR", "Right"]].forEach(([c, s, w, n]) => { const o = q("." + c), slow = Math.max(st.v, st[w]) < 3; set(o, `${n} slip ${slow ? "--" : fmt(st[s], 2)}`); o.dataset.s = slow ? "ok" : slipCls(Math.abs(st[s])); });
  set(q(".surf"), st.rL === st.rR ? T.ROADS[st.rL] : `${T.ROADS[st.rL]} left · ${T.ROADS[st.rR]} right`); q(".surf").dataset.r = Math.max(st.rL, st.rR);
}
class Player {
  constructor(o) {                                                           // o: { charts, scope, bSel: [[value, name]], onB, tc }
    this.o = o; this.t = 0; this.speed = .5; this.playing = false; this.pick = 0; this.src = o.sim ? store.get("tractionSrc", "sim") : "app"; this.zoom = 0; this.stamp = 0; this.runs = null; this.names = ["", ""]; this.tEnd = 1; this.simData = null;
    this.el = el(`<div class="tr-player"><div class="tr-top"><div class="tr-view">${hudHtml(0)}${hudHtml(1)}${camBar()}<div class="tr-busy">Calculating...</div></div>
      <table class="tr-num num"><thead><tr><th></th><th></th><th></th></tr></thead><tbody></tbody></table></div>
      <div class="tr-ctl"><button class="btn primary tr-play" type="button" aria-label="Play"><svg class="ico"><use href="#i-play"/></svg></button><button class="btn tr-re" type="button" aria-label="Restart">↺</button>
        <div class="tr-slide"><input type="range" min="0" max="1" step="0.01" value="0" aria-label="Time"><div class="marks"></div></div><span class="tm num"></span>
        <div class="seg sp"><button type="button" data-s="1">1x</button><button type="button" data-s="0.5">½x</button><button type="button" data-s="0.25">¼x</button><button type="button" data-s="0.05">1/20</button></div>
        ${o.bSel ? `<select class="tr-sel" aria-label="Second kart">${o.bSel.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select>` : ""}</div>
      <div class="tr-ev"></div><div class="tr-say"></div>
      <div class="tr-row tr-tools"><div class="seg pick"><button type="button" data-p="0"></button><button type="button" data-p="1"></button></div>
        ${o.sim ? '<div class="seg srcs"><button type="button" data-src="sim">Simulink</button><button type="button" data-src="app">App model</button></div>' : ""}
        <div class="seg zm"><button type="button" data-z="0">Whole run</button><button type="button" data-z="1">1 s</button><button type="button" data-z="0.2">0.2 s</button></div></div>
      <div class="tr-charts"></div></div>`);
    const q = this.q = s => this.el.querySelector(s); this.host = q(".tr-view"); this.huds = [...this.el.querySelectorAll(".tr-hud")];
    this.charts = o.charts.map(id => new Chart(id, this)); if (o.scope) this.charts.splice(3, 0, this.scope = new Scope(this)); q(".tr-charts").append(...this.charts.map(c => c.el));
    q(".tr-play").onclick = () => this.play(!this.playing); q(".tr-re").onclick = () => { this.seek(0); this.play(true); }; this.range = q("input[type=range]"); this.range.oninput = () => this.seek(+this.range.value, true);
    this.el.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset; if (d.s) this.speed = +d.s; else if (d.p) { this.pick = +d.p; if (this.scope) this.scope.key = ""; } else if (d.src) { this.src = d.src; store.set("tractionSrc", d.src); this.stamp++; this.loadSim(); } else if (d.z) this.zoom = +d.z; else if (d.e) this.seek(Math.max(0, +d.e - .1), true); else return; this.ui(); dirty(); });
    if (o.bSel) q(".tr-sel").onchange = e => o.onB(e.target.value); this.ui();
  }
  ui() { const P = (s, f) => this.el.querySelectorAll(s).forEach(b => b.setAttribute("aria-pressed", String(f(b.dataset)))); P(".sp button", d => +d.s === this.speed); P(".pick button", d => +d.p === this.pick); P(".srcs button", d => d.src === this.src); P(".zm button", d => +d.z === this.zoom);
    P("[data-cam]", d => d.cam === cam); const u = this.q(".tr-play use"); u.setAttribute("href", this.playing ? "#i-pause" : "#i-play"); this.q(".tr-play").setAttribute("aria-label", this.playing ? "Pause" : "Play"); }
  data() { return this.src === "sim" && this.simData ? this.simData : { A: this.runs[0], B: this.runs[1] }; }
  window() { if (!this.zoom || this.zoom >= this.tEnd) return [0, this.tEnd]; const a = clamp(this.t - this.zoom / 2, 0, this.tEnd - this.zoom); return [a, a + this.zoom]; }
  loadSim() { this.simData = null; const sr = this.q(".srcs"); if (sr) sr.hidden = !!STAGES[this.key].extra; if (!this.o.sim || this.src !== "sim" || STAGES[this.key].extra) return; const id = this.key + ":" + this.ctrlB; Promise.all([simRun(+this.key, 1), simRun(+this.key, this.ctrlB)]).then(([A, B]) => { if (id === this.key + ":" + this.ctrlB && this.src === "sim") { this.simData = { A, B }; this.stamp++; dirty(); } }).catch(() => toast("Simulink data not available, showing the app model")); }
  // S: { key, make: () => [runA, runB], names, ev, theme, grade, tcOff: [bool|null, bool|null], say, t0 }
  set(S, keep) {
    this.busy(true); this.play(false); const job = this.job = {}; this.key = S.key;
    setTimeout(() => { if (this.job !== job) return; const runs = S.make(); this.S = S; this.runs = runs; this.names = S.names; this.tEnd = runs[0].tEnd; this.stamp++; this.t = keep ? Math.min(this.t, this.tEnd) : S.t0 || 0; if (this.scope) this.scope.id = "";
      this.range.max = this.tEnd; const pc = t => (t / this.tEnd * 100).toFixed(2); this.q(".marks").innerHTML = S.ev.map(([t]) => `<i style="left:${pc(t)}%"></i>`).join(""); this.q(".tr-ev").innerHTML = S.ev.map(([t, n]) => `<button type="button" data-e="${t}"><b class="num">${fmt(t, 1)} s</b> ${n}</button>`).join(""); this.q(".tr-say").innerHTML = S.say || "";
      this.el.querySelectorAll("thead th").forEach((h, i) => h.textContent = i ? S.short ? S.short[i - 1] : S.names[i - 1] : ""); this.el.querySelectorAll(".pick button").forEach((b, i) => b.textContent = "Show: " + S.names[i].toLowerCase());
      this.busy(false); if (this.o.sim) this.loadSim(); this.ui(); dirty(); if (!keep && !reduce && active === this) this.play(true); else if (keep && this.was) this.play(true); this.was = false; }, 30);
  }
  busy(x) { this.q(".tr-busy").hidden = !x; }
  play(x) { if (x && this.t >= this.tEnd - 1e-3) this.t = 0; this.playing = x && !!this.runs; this.ui(); dirty(); }
  seek(t, stop) { this.t = clamp(t, 0, this.tEnd); if (stop && this.playing) this.play(false); dirty(); }
  show() { active = this; placeCanvas(this.host); if (view === "3d") load3d(); dirty(); }
  hide() { this.play(false); }
  frame(dt) {
    if (!this.runs) return; if (this.playing) { this.t += dt * this.speed; if (this.t >= this.tEnd) { this.t = this.tEnd; this.play(false); } }
    const S = this.S, t = this.t, st = this.runs.map(r => at(r, t)); const r = this.host.getBoundingClientRect();
    if (r.bottom > 60 && r.top < innerHeight) drawViews({ runs: this.runs, t, theme: S.theme, grade: S.grade, key: S.key + this.stamp });
    st.forEach((s, i) => hud(this.huds[i], s, S.names[i], S.tcOff ? S.tcOff[i] : null)); this.range.value = t; this.q(".tm").textContent = `${fmt(t, 2)} s`; this.numbers(st); for (const c of this.charts) c.draw(t); if (this.o.onFrame) this.o.onFrame(st, t);
  }
  numbers(st) {
    const f = (s, a, b, d) => `${fmt(s[a], d)} / ${fmt(s[b], d)}`, sl = s => ["sL", "sR"].map((k, i) => { const slow = Math.max(s.v, i ? s.wR : s.wL) < 3; return `<span data-s="${slow ? "ok" : slipCls(Math.abs(s[k]))}">${slow ? "--" : fmt(s[k], 2)}</span>`; }).join(" / ");
    const rows = [["Slip L / R", sl], ["Torque L / R <small>N·m</small>", s => f(s, "TL", "TR", 1)], ["Wheel L / R <small>km/h</small>", s => f(s, "wL", "wR", 0)], ["Car speed <small>km/h</small>", s => fmt(s.v, 1)], ["Battery <small>V · A</small>", s => `${fmt(s.V, 0)} · ${fmt(s.I, 0)}`], ["Power in <small>kW</small>", s => fmt(s.Pin, 1)]];
    const b = this.q("tbody"); if (!b.children.length) b.innerHTML = rows.map(([n]) => `<tr><th>${n}</th><td></td><td></td></tr>`).join(""); rows.forEach(([, g], i) => st.forEach((s, j) => { const c = b.children[i].children[j + 1], h = g(s); if (c._h !== h) { c._h = h; c.innerHTML = h; } }));
  }
}

// ---------- pages of the tab bar ----------
const pages = {}, TABS = [["stages", "Stages"], ["turn", "Turning"], ["free", "Free drive"], ["forces", "Forces"], ["safety", "Safety"], ["details", "Details"], ["project", "Project"]];
const noteBox = h => `<div class="card tr-note" data-note><b>Note</b><p>${h}</p></div>`, foot = () => el(`<p class="note tr-foot">${DISCLAIMER}</p>`);
const say = (title, sub, setup, text, note) => `<div class="card"><h4>${title}</h4>${sub ? `<div class="sub2">${sub}</div>` : ""}${setup ? `<p><b>Setup.</b> ${setup}</p>` : ""}<p><b>What happens.</b> ${text}</p></div>${note ? noteBox(note) : ""}`;
let stage = store.get("tractionStage", "2"); if (!STAGES[stage]) stage = "2"; let ctrlB = 0;
const CTRL = { 0: "Control off", 1: "Control on", 2: "Threshold control" };
const stageSet = (k, b) => { const D = STAGES[k]; return { key: k, make: () => [stageRun(k, 1), stageRun(k, b)], names: ["Control on", CTRL[b]], short: ["On (PI)", b === 2 ? "Threshold" : "Off"], ev: D.ev, theme: D.theme, grade: D.grade, tcOff: [false, b === 0], say: say(D.title, `${D.ask} · ${D.start}`, D.setup, D.text, D.note) }; };

pages.details = () => {
  const box = el(`<div><div class="seg tr-stages" role="group" aria-label="Stage">${Object.entries(STAGES).map(([k, D]) => `<button type="button" data-k="${k}">${D.n}</button>`).join("")}</div></div>`);
  const P = new Player({ sim: 1, scope: 1, charts: ["slipAB", "tq", "spd", "slip", "vdc", "idc", "vph", "iph", "rpm", "pow", "yaw", "path"], bSel: [[0, "Against: off"], [2, "Against: threshold"]], onB: v => { ctrlB = +v; P.was = P.playing; go(true); }, onFrame: (st) => { live = st[P.pick]; } });
  const go = keep => { P.ctrlB = ctrlB; P.set(stageSet(stage, ctrlB), keep); for (const b of box.querySelectorAll(".tr-stages button")) b.setAttribute("aria-pressed", b.dataset.k === stage); };
  box.querySelector(".tr-stages").onclick = e => { const b = e.target.closest("button"); if (b) { stage = b.dataset.k; store.set("tractionStage", stage); go(); } };
  box.append(P.el, resultsCard(), foot()); let first = true;
  return { el: box, player: P, open(k, b) { if (k) stage = k; if (b != null) { ctrlB = b; P.q(".tr-sel").value = b; } first = false; P.show(); go(); }, show() { P.show(); if (first) { first = false; go(); } }, hide() { P.hide(); }, frame: dt => P.frame(dt) };
};
// ---------- the simple stage page: one kart, one switch, three graphs that grow with the video ----------
// [time, sentence with control on, sentence with control off (if it differs)]
const STORY = {
  1: [[0, "Full rated torque up a steep hill."], [2, "Left turn. The outer wheel turns a little faster."], [7, "Slip stayed below the limit, so on and off look the same."]],
  2: [[0, "The car stands still."], [.4, "Light pedal: 5 N·m."], [1.4, "Full pedal: 35 N·m. The car speeds up."], [2.2, "Ice! The control cuts the torque and the wheels keep their grip.", "Ice! The wheels spin, but the car does not speed up."], [3.2, "Grip is back, and so is the torque.", "Grip is back. The wheels slow down again."]],
  3: [[0, "Full torque on a dry road."], [.5, "Pedal released."], [1, "Braking. The motors charge the battery."], [1.7, "Ice! The control brakes less, so the wheels keep turning.", "Ice! The wheels lock and slide."], [2.3, "Wet left turn. The car follows the turn.", "Wet left turn, but the locked car slides almost straight on."], [3, "Less braking. The car is almost stopped."]],
  4: [[0, "Light pedal: 5 N·m."], [.8, "More pedal: 25 N·m."], [1.7, "Wet road."], [1.9, "Left turn. The outer wheel turns faster: the electronic differential."], [3.5, "Straight again."], [3.6, "Full pedal on a dry road."], [3.9, "Ice on the left! The control cuts the left motor and the car stays straight.", "Ice on the left! The left wheel spins."], [4.7, "Grip is back."], [5, "Pedal released."]],
};
const GROUPS = { grip: ["Grip", ["slip", "spd", "tq"]], motor: ["Motor", ["rpm", "vph", "iph"]], battery: ["Battery", ["vdc", "idc", "pow"]] };
const PLAIN = { slip: "Wheel slip λ", spd: "Wheel and car speed", tq: "Motor torque T<sub>m</sub>", rpm: "Motor speed ω", vph: "Phase voltage V<sub>ph</sub>", iph: "Phase current I<sub>ph</sub>", vdc: "Battery voltage V<sub>DC</sub>", idc: "Battery current I<sub>DC</sub>", pow: "Power in and out" };
class LiveChart {                                                            // axes and lines are drawn once, the lines are uncovered up to the time of the video
  constructor(id, P) {
    this.id = id; this.P = P; this.D = DEF[id]; this.S = [...this.D.s.map(s => ({ ...s, n: s.n.replace(", inner", "").replace(", outer", "") })), ...(id === "slip" ? DEF.slipAB.extra : [])];
    this.el = el(`<div class="card tr-live"><div class="lbl"><span class="ct">${PLAIN[id]}${this.D.u ? ` <small>${this.D.u}</small>` : ""}</span><span class="leg">${this.S.map(s => `<span style="--c:var(${s.c})"><i class="${s.dash ? "dash" : ""}"></i>${s.n.replace(/_(\w+)/, "<sub>$1</sub>")}</span>`).join("")}</span></div><div class="cw"><canvas></canvas><canvas class="ln"></canvas><i class="cur"></i>${this.S.map(s => `<i class="dotm" style="background:var(${s.c})"></i>`).join("")}</div></div>`);
    [this.ax, this.ln] = this.el.querySelectorAll("canvas"); this.cur = this.el.querySelector(".cur"); this.dots = [...this.el.querySelectorAll(".dotm")]; const cw = this.el.querySelector(".cw");
    let on = false; const go = e => { const r = cw.getBoundingClientRect(); P.seek(clamp((e.clientX - r.left - 40) / (r.width - 48), 0, 1) * P.tEnd, true); };
    cw.addEventListener("pointerdown", e => { on = true; cw.setPointerCapture(e.pointerId); go(e); }); cw.addEventListener("pointermove", e => on && go(e)); for (const n of ["pointerup", "pointercancel"]) cw.addEventListener(n, () => on = false);
  }
  draw(t) {
    const P = this.P, r = this.ax.getBoundingClientRect(); if (!r.width) return; const key = [P.stamp, P.mode, r.width, r.height, css("--bg")].join(); if (key !== this.key) { this.key = key; this.paint(); }
    const x = this.X(t); this.ln.style.clipPath = `inset(0 ${Math.max(0, r.width - x)}px 0 0)`; this.cur.style.transform = `translateX(${x}px)`; const tx = fmt(t, 2) + " s"; if (this.cur.dataset.t !== tx) this.cur.dataset.t = tx; this.cur.style.setProperty("--sh", `${clamp(-22, 2 - x, r.width - x - 46)}px`);
    const Q = this.run.S, q = Q[clamp(Math.round(t * 100), 2, Q.length - 1)]; this.S.forEach((s, i) => { const v = s.n === "Limit" ? null : s.f(q), d = this.dots[i]; d.hidden = v == null; if (v != null) d.style.transform = `translate(${x - 5}px,${this.Y(v) - 5}px)`; });
  }
  paint() {
    const P = this.P, D = this.D, R = P.data(), run = this.run = P.mode ? R.A : R.B, lim = P.runs[0].S, L = 40, T0 = 8, B = 17, [g, w, h] = sizeCanvas(this.ax); this.X = t => L + (w - 48) * t / P.tEnd; const X = this.X;
    // the scale covers both runs, so the graph does not jump when the switch is used
    let lo = Infinity, hi = -Infinity; for (const Q of [R.A.S, R.B.S]) for (const s of this.S) for (const q of Q) { const v = q.t < .02 ? null : s.f(q); if (v == null || !isFinite(v)) continue; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!isFinite(lo)) { lo = 0; hi = 1; } if (!D.free) { lo = Math.min(0, lo); hi = Math.max(0, hi); } if (hi - lo < D.min) { const m = (hi + lo) / 2; if (D.free) { lo = m - D.min / 2; hi = m + D.min / 2; } else hi = lo + D.min; } const pad = (hi - lo) * .06; if (hi > 0 || D.free) hi += pad; if (lo < 0 || D.free) lo -= pad;
    const Y = this.Y = v => T0 + (h - T0 - B) * (1 - (v - lo) / (hi - lo)), S0 = run.S; g.clearRect(0, 0, w, h); g.font = "11px " + css("--font");
    for (let i = 1, j; i < S0.length; i = j) { const q = S0[i]; j = i + 1; while (j < S0.length && S0[j].rL === q.rL && S0[j].rR === q.rR) j++; const x0 = X(S0[i - 1].t), x1 = X(S0[j - 1].t), hh = (h - T0 - B) / 2; [[q.rL, 0], [q.rR, hh]].forEach(([k, y]) => { const c = roadTint(k); if (c) { g.fillStyle = c; g.fillRect(x0, T0 + y, x1 - x0, hh); } }); const k = Math.max(q.rL, q.rR); if (k > 1 && x1 - x0 > 26) { g.fillStyle = css("--fg2"); g.textAlign = "center"; g.fillText(q.rL === q.rR ? T.ROADS[k] : x1 - x0 > 52 ? T.ROADS[k] + (q.rL > q.rR ? " left" : " right") : T.ROADS[k], (x0 + x1) / 2, T0 + 11); } }
    const n = h < 84 ? .5 : 1, [tk0, st] = ticks(lo, hi), tk = n < 1 && tk0.length > 3 ? tk0.filter((v, i) => Math.abs(Math.round(v / st)) % 2 === 0) : tk0, dp = Math.max(0, Math.min(3, -Math.floor(Math.log10(st) + 1e-9) + (st / Math.pow(10, Math.floor(Math.log10(st))) === 2.5 ? 1 : 0)));
    g.textAlign = "right"; for (const v of tk) { const y = Y(v); g.strokeStyle = v === 0 ? css("--fg3") : css("--sep"); g.lineWidth = v === 0 ? 1.4 : .6; g.beginPath(); g.moveTo(L, y); g.lineTo(w - 8, y); g.stroke(); g.fillStyle = css("--fg2"); g.fillText(fmt(v, dp), L - 5, y + 4); }
    g.textAlign = "center"; for (let v = 1; v < P.tEnd; v++) if (X(v) < w - 24) g.fillText(v, X(v), h - 3); g.textAlign = "right"; g.fillText("s", w - 8, h - 3);
    const [k] = sizeCanvas(this.ln); k.clearRect(0, 0, w, h); k.lineJoin = "round";
    for (const s of [...this.S].reverse()) { const c = s.n === "Limit" ? g : k, Q = s.n === "Limit" ? lim : S0; c.strokeStyle = css(s.c); c.lineWidth = s.c === "--fg2" ? 1.5 : 2.4; c.setLineDash(s.dash ? [5, 4] : []); c.beginPath(); let up = true; for (const q of Q) { const v = q.t < .02 ? null : s.f(q); if (v == null) { up = true; continue; } up ? c.moveTo(X(q.t), Y(v)) : c.lineTo(X(q.t), Y(v)); up = false; } c.stroke(); c.setLineDash([]); }
  }
}
class StagePlayer {
  constructor() {
    this.t = 0; this.tEnd = 1; this.mode = 1; this.speed = .5; this.playing = false; this.stamp = 0; this.group = "grip"; this.runs = this.simData = null; this.charts = {}; const seg = (c, a) => `<div class="seg ${c}">${a.map(([k, n]) => `<button type="button" data-v="${k}">${n}</button>`).join("")}</div>`;
    this.el = el(`<div class="tr-simple"><div class="tr-pickrow">${seg("tr-stages", [1, 2, 3, 4].map(k => [k, STAGES[k].n]))}<div class="seg tr-onoff" role="group" aria-label="Traction control"><button type="button" data-v="1">Control on</button><button type="button" data-v="0">Control off</button></div></div>
      <div class="tr-duo"><div class="tr-left"><div class="tr-view solo">${hudHtml(0)}${camBar()}<div class="tr-busy">Calculating...</div></div><p class="tr-story" aria-live="off"></p>
        <div class="tr-ctl"><button class="btn primary tr-play" type="button" aria-label="Play"><svg class="ico"><use href="#i-play"/></svg></button><button class="btn tr-re" type="button" aria-label="Restart">↺</button><div class="tr-slide"><input type="range" min="0" max="1" step="0.01" value="0" aria-label="Time"><div class="marks"></div></div><span class="tm num"></span><button class="btn tr-spd num" type="button" aria-label="Speed"></button></div></div>
      <div class="tr-right"><div class="tr-grouprow">${seg("tr-group", Object.entries(GROUPS).map(([k, g]) => [k, g[0]]))}<span class="src"></span></div><div class="tr-lives"></div></div></div></div>`);
    const q = this.q = s => this.el.querySelector(s); this.host = q(".tr-view"); this.hud = q(".tr-hud"); this.range = q("input[type=range]"); this.range.oninput = () => this.seek(+this.range.value, true);
    q(".tr-play").onclick = () => this.play(!this.playing); q(".tr-re").onclick = () => { this.seek(0); this.play(true); }; q(".tr-spd").onclick = () => { this.speed = { .5: .25, .25: 1, 1: .5 }[this.speed]; this.ui(); };
    const pick = (c, f) => q(c).onclick = e => { const b = e.target.closest("button"); if (b) f(b.dataset.v); };
    pick(".tr-stages", k => { stage = k; store.set("tractionStage", k); this.set(); }); pick(".tr-onoff", v => { this.mode = +v; this.ui(); dirty(); }); pick(".tr-group", k => { this.group = k; this.ui(); dirty(); });
  }
  ui() {
    const P = (s, v) => this.el.querySelectorAll(s + " button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === String(v)))); P(".tr-stages", stage); P(".tr-onoff", this.mode); P(".tr-group", this.group); for (const b of this.el.querySelectorAll("[data-cam]")) b.setAttribute("aria-pressed", String(b.dataset.cam === cam));
    this.q(".tr-play use").setAttribute("href", this.playing ? "#i-pause" : "#i-play"); this.q(".tr-play").setAttribute("aria-label", this.playing ? "Pause" : "Play"); this.q(".tr-spd").textContent = { 1: "1x", .5: "½x", .25: "¼x" }[this.speed];
    const L = GROUPS[this.group][1].map(id => this.charts[id] ||= new LiveChart(id, this)), box = this.q(".tr-lives"); if (box.firstChild !== L[0].el) box.replaceChildren(...L.map(c => c.el)); this.shown = L;
  }
  data() { return this.simData || { A: this.runs[0], B: this.runs[1] }; }
  set() {
    if (!STAGES[stage] || STAGES[stage].extra) stage = "2"; const k = stage, job = this.job = {}, D = STAGES[k]; this.play(false); this.q(".tr-busy").hidden = false; const sim = Promise.all([simRun(+k, 1), simRun(+k, 0)]).then(([A, B]) => ({ A, B })).catch(() => null);
    setTimeout(async () => { const runs = [stageRun(k, 1), stageRun(k, 0)], sd = await sim; if (this.job !== job) return; this.runs = runs; this.simData = sd; this.stamp++; this.t = 0; this.tEnd = this.range.max = runs[0].tEnd; this.q(".src").textContent = sd ? "Simulink data" : "App model";
      this.q(".marks").innerHTML = STORY[k].slice(1).map(([t]) => `<i style="left:${(t / this.tEnd * 100).toFixed(2)}%"></i>`).join(""); this.q(".tr-busy").hidden = true; if (active === this && !reduce) this.play(true); dirty(); }, 30);
  }
  play(x) { if (x && this.t >= this.tEnd - 1e-3) this.t = 0; this.playing = x && !!this.runs; this.ui(); dirty(); }
  seek(t, stop) { this.t = clamp(t, 0, this.tEnd); if (stop && this.playing) this.play(false); dirty(); }
  frame(dt) {
    if (!this.runs) return; if (this.playing) { this.t += dt * this.speed; if (this.t >= this.tEnd) { this.t = this.tEnd; this.play(false); } }
    const D = STAGES[stage], t = this.t, run = this.runs[this.mode ? 0 : 1], st = at(run, t), r = this.host.getBoundingClientRect(); if (r.bottom > 60 && r.top < innerHeight) drawViews({ runs: [run], t, theme: D.theme, grade: D.grade, key: "one" + stage + this.mode + this.stamp });
    hud(this.hud, st, this.mode ? "Control on" : "Control off", !this.mode); live = st; const s = STORY[stage].filter(x => x[0] <= t + 1e-6).pop(), txt = !this.mode && s[2] || s[1], p = this.q(".tr-story"); if (p.textContent !== txt) p.textContent = txt;
    this.range.value = t; this.q(".tm").textContent = `${fmt(t, 2)} s`; for (const c of this.shown) c.draw(t);
  }
}
pages.stages = () => {
  const P = new StagePlayer(), box = el("<div></div>"); box.append(P.el, foot()); let shown = null; const show = () => { active = P; placeCanvas(P.host); if (view === "3d") load3d(); P.ui(); if (shown !== stage || !P.runs) { shown = stage; P.set(); } dirty(); };
  return { el: box, player: P, open(k) { stage = k; shown = null; show(); }, show, hide() { P.play(false); shown = stage; }, frame: dt => P.frame(dt) };
};
function resultsCard() {
  const c = el(`<div class="card tr-res"><h4>Results, app model against Simulink</h4><div class="tr-scroll"><table class="num"><thead><tr><th>Stage</th><th>Control</th><th>Peak slip</th><th>Simulink</th><th>End speed <small>km/h</small></th><th>Simulink</th><th>Battery peak <small>A</small></th><th>Simulink</th><th>Half-shaft <small>N·m</small></th><th>Energy <small>kJ</small></th></tr></thead><tbody></tbody></table></div>
    <p class="note">A check mark means both peak slips agree within 0.005 (for threshold control within 0.01). Half-shaft torque above the 400 N·m design limit is red. Simulink shows a short start-up peak of 102 A in stage 1; after that the current settles at 94 A, like in the app model. Inverter losses are left out in both.</p></div>`);
  const b = c.querySelector("tbody"); new IntersectionObserver((e, o) => { if (!e[0].isIntersecting) return; o.disconnect(); fill(); }).observe(c);
  async function fill() { let ix = {}; try { ix = await simIndex(); } catch (e) {} for (const k of [1, 2, 3, 4]) for (const m of [1, 0, 2]) { await new Promise(r => setTimeout(r, 15)); const r = stageRun(String(k), m), s = ix[`s${k}_${m}`], good = s && Math.abs(r.peak - s.peak) <= (m === 2 ? .01 : .005);
    b.append(el(`<table><tbody><tr${m === 1 ? ' class="first"' : ""}><td>${m === 1 ? STAGES[k].n : ""}</td><td>${["Off", "PI", "Threshold"][m]}</td><td data-s="${slipCls(Math.abs(r.peak))}">${fmt(r.peak, 3)}</td><td>${s ? fmt(s.peak, 3) + (good ? " ✓" : " ✗") : "--"}</td><td>${fmt(r.vEnd * 3.6, 1)}</td><td>${s ? fmt(s.vEnd * 3.6, 1) : "--"}</td><td>${fmt(r.Imax, 1)}</td><td>${s ? fmt(s.I, 1) : "--"}</td><td${r.hs > 400 ? ' data-s="crit"' : ""}>${fmt(r.hs, 0)}</td><td>${fmt(r.E, 1)}</td></tr></tbody></table>`).querySelector("tr")); } }
  return c;
}

pages.turn = () => {
  const box = el(`<div><div class="tr-two"><div class="card"><canvas class="tr-acker"></canvas></div><div class="card"><h4>Electronic differential</h4>
    <label class="tr-in">Turn radius <b class="num"></b><input type="range" min="4" max="50" step="0.5" value="6" data-i="R"></label><label class="tr-in">Speed <b class="num"></b><input type="range" min="0" max="40" step="0.1" value="14.4" data-i="v"></label><div class="tr-kv num"></div><p class="tr-eq num"></p></div></div>
    <h3>Test: 6 m turn at 14.4 km/h, both wheels under speed control</h3></div>`), cv = box.querySelector("canvas"), I = Object.fromEntries([...box.querySelectorAll("[data-i]")].map(i => [i.dataset.i, i])); let key = "";
  const P = new Player({ charts: ["spd", "tq", "path"] }); box.append(P.el, foot());
  const S = { key: "turn", make: () => [turnRun(true), turnRun(false)], names: ["E-diff on", "E-diff off"], ev: TURN_EV, theme: "summer", tcOff: [null, null], say: say("Electronic differential on against off", "E-diff off means the same speed for both wheels", "", TURN_TEXT, "In this test both wheels are speed controlled, to show the split clearly. In the four stages the pedal sets the torque. Then the speeds split by themselves, both torques stay almost equal like with a mechanical differential, and the electronic differential gives each slip controller its correct reference speed.") };
  function geo() {
    const R = +I.R.value, v = +I.v.value, a = T.ackermann({ v, R }), k = 1.216 / 2 / R; I.R.previousElementSibling.textContent = `${fmt(R, 1)} m`; I.v.previousElementSibling.textContent = `${fmt(v, 1)} km/h`;
    box.querySelector(".tr-kv").innerHTML = [["Steering angle", fmt(a.delta, 1) + "°"], ["Front wheels, in / out", `${fmt(a.frontInner, 1)}° / ${fmt(a.frontOuter, 1)}°`], ["Inner wheel (left)", `${fmt(a.inner, 1)} km/h`], ["Outer wheel (right)", `${fmt(a.outer, 1)} km/h`], ["Speed ratio", fmt(a.ratio, 3)], ["Motor speeds", `${fmt(a.rpmInner, 0)} / ${fmt(a.rpmOuter, 0)} rpm`]].map(([n, x]) => `<div><span>${n}</span><b>${x}</b></div>`).join("");
    box.querySelector(".tr-eq").innerHTML = `wheel speed = v · (1 ∓ track / (2·R))<br>${fmt(v, 1)} · (1 ∓ 1.216 / (2 · ${fmt(R, 1)})) = ${fmt(v, 1)} · (1 ∓ ${fmt(k, 3)}) = <b>${fmt(a.inner, 1)}</b> and <b>${fmt(a.outer, 1)}</b> km/h`; ackerDraw(cv, R, a);
  }
  box.addEventListener("input", e => { if (e.target.dataset.i) geo(); }); let first = true;
  return { el: box, player: P, show() { P.show(); geo(); if (first) { first = false; P.set(S); } }, hide() { P.hide(); }, frame(dt) { const k = cv.clientWidth + css("--bg"); if (k !== key) { key = k; geo(); } P.frame(dt); }, S };
};
function ackerDraw(cv, R, a) {
  const [g, w, h] = sizeCanvas(cv); g.clearRect(0, 0, w, h); if (w < 20) return; const k = Math.min((w - 60) / (R + 1.8), (h - 40) / 3.4), cx = w - 30 - .9 * k, cy = h / 2 + .8 * k, ox = cx - R * k;
  g.font = "12px " + css("--font"); g.lineWidth = 1.2; const P = [[-.608, 0], [.608, 0], [-.624, -1.97], [.624, -1.97]], ang = [0, 0, a.frontInner, a.frontOuter];
  P.forEach(([x, y], i) => { g.strokeStyle = css(i % 2 ? "--cool" : "--accent"); g.setLineDash(i > 1 ? [5, 4] : []); g.beginPath(); g.moveTo(ox, cy); g.lineTo(cx + x * k, cy + y * k); g.stroke(); if (i < 2) { g.globalAlpha = .5; g.beginPath(); g.arc(ox, cy, (R + x) * k, -.5, .25); g.stroke(); g.globalAlpha = 1; } }); g.setLineDash([]);
  g.save(); g.translate(cx, cy); g.scale(k * 1.97 / 122, k * 1.97 / 122); g.translate(-80, -178); g.fillStyle = css("--card2"); g.strokeStyle = css("--fg2"); g.lineWidth = 1.5; g.fill(chassis); g.stroke(chassis); g.restore();
  P.forEach(([x, y], i) => { g.save(); g.translate(cx + x * k, cy + y * k); g.rotate(-ang[i] * Math.PI / 180); g.fillStyle = css(i % 2 ? "--cool" : "--accent"); g.beginPath(); g.roundRect(-.1 * k, -.29 * k, .2 * k, .58 * k, 2); g.fill(); g.restore(); });
  g.fillStyle = css("--fg"); g.beginPath(); g.arc(ox, cy, 4, 0, 7); g.fill(); g.textAlign = "left"; g.fillStyle = css("--fg2"); g.fillText("Turn centre", Math.max(4, ox - 26), cy + 20); g.textAlign = "center"; g.fillText(`R = ${fmt(R, 1)} m`, (ox + cx - .9 * k) / 2, cy + 20); g.textAlign = "left"; g.fillStyle = css("--accent"); g.fillText(`inner ${fmt(a.inner, 1)} km/h`, 10, 18); g.fillStyle = css("--cool"); g.fillText(`outer ${fmt(a.outer, 1)} km/h`, 10, 35);
}

pages.free = () => {
  const seg = (g, l) => `<div class="tr-lab"><span>${l}</span><div class="seg" data-g="${g}">${[1, 2, 3, 4].map(r => `<button type="button" data-v="${r}">${T.ROADS[r]}</button>`).join("")}</div></div>`;
  const box = el(`<div class="tr-free"><div class="tr-view solo">${hudHtml(0)}${camBar()}</div>
    <div class="tr-pads"><label class="tr-in">Steering <b class="num"></b><input type="range" min="-0.15" max="0.15" step="0.001" value="0" data-i="d" aria-label="Steering, left to right"></label><label class="tr-in">Pedal <b class="num"></b><input type="range" min="-35" max="35" step="0.5" value="0" data-i="T" aria-label="Pedal, brake to drive"></label></div>
    <div class="card tr-freeset">${seg("rL", "Road, left side")}${seg("rR", "Road, right side")}<div class="tr-lab"><span>Slip control</span><div class="seg" data-g="tcs"><button type="button" data-v="1">PI</button><button type="button" data-v="2">Threshold</button><button type="button" data-v="0">Off</button></div></div><div class="btns"><button class="btn" type="button" data-a="ice">Both on ice for 1 s</button><button class="btn" type="button" data-a="both">Same road on both sides</button><button class="btn" type="button" data-a="reset">Reset</button></div></div>
    <div class="tr-charts two"><div class="card tr-chart"><div class="lbl"><span>Wheel slip λ, last 10 s</span></div><div class="cw"><canvas data-c="s"></canvas></div><div class="leg num"><span style="--c:var(--accent)"><i></i>Left <b data-o="sL"></b></span><span style="--c:var(--cool)"><i></i>Right <b data-o="sR"></b></span></div></div><div class="card tr-chart"><div class="lbl"><span>Motor torque, last 10 s <small>N·m</small></span></div><div class="cw"><canvas data-c="T"></canvas></div><div class="leg num"><span style="--c:var(--accent)"><i></i>Left <b data-o="TL"></b></span><span style="--c:var(--cool)"><i></i>Right <b data-o="TR"></b></span><span style="--c:var(--fg2)"><i class="dash"></i>Pedal <b data-o="Td"></b></span></div></div></div>
    <p class="note">Hold the pedal to drive, pull it left to brake. Both sliders spring back. On a laptop: arrow up and down for the pedal, left and right to steer. Try full pedal on ice with the control off, then switch to PI.</p></div>`); box.append(foot());
  const st = { rL: 1, rR: 1, tcs: 1 }, I = Object.fromEntries([...box.querySelectorAll("[data-i]")].map(i => [i.dataset.i, i])), held = {}, keys = {}; let car, H, acc = 0, th, ice = 0, head = 0, up = false;
  const reset = () => { car = new T.Car(0, st.tcs); H = []; th = [0, 0, 0]; ice = 0; head = 0; push({ T: 0, d: 0, rL: st.rL, rR: st.rR, grade: 0, m: 375 }); };
  const push = q => { const s = car.sample(q); s.thL = th[0]; s.thR = th[1]; s.thF = th[2]; H.push(s); if (H.length > 1100) H.splice(0, 100); return s; };
  const ui = () => { for (const s of box.querySelectorAll(".seg[data-g]")) for (const b of s.children) b.setAttribute("aria-pressed", String(+b.dataset.v === st[s.dataset.g])); };
  for (const [k, i] of Object.entries(I)) { i.addEventListener("pointerdown", () => held[k] = true); for (const n of ["pointerup", "pointercancel", "lostpointercapture"]) i.addEventListener(n, () => { held[k] = false; }); }
  box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.v && b.parentNode.dataset.g) { st[b.parentNode.dataset.g] = +b.dataset.v; car.tcs = st.tcs; ui(); } else if (b.dataset.a === "ice") ice = car.t + 1; else if (b.dataset.a === "reset") reset(); else if (b.dataset.a === "both") { st.rR = st.rL; ui(); } });
  const key = e => { if (!up || !e.key.startsWith("Arrow")) return; keys[e.key] = e.type === "keydown"; if (e.type === "keydown") e.preventDefault(); }; document.addEventListener("keydown", key); document.addEventListener("keyup", key); reset(); ui();
  const hist = t => H[clamp(H.length - 1 - Math.round((H[H.length - 1].t - t) * 100), 0, H.length - 1)], theme = (a, b) => a === b ? ["", "summer", "rain", "snow", "ice"][a] : Math.max(a, b) > 2 ? "cold" : "rain"; let shown = 0;
  return { el: box, live: true, show() { up = true; acc = 0; active = null; placeCanvas(box.querySelector(".tr-view")); if (view === "3d") load3d(); dirty(); }, hide() { up = false; for (const k in keys) keys[k] = false; for (const k in I) { held[k] = false; I[k].value = 0; } },
    frame(dt) {
      const spring = (k, n, p, max, rate) => { const i = I[k]; let v = +i.value; const g = (keys[p] ? max : 0) - (keys[n] ? max : 0); if (g) v += clamp(g - v, -rate * dt, rate * dt); else if (!held[k]) v = Math.abs(v) < max * .02 ? 0 : v * Math.exp(-dt * 9); i.value = v; return v; };
      const Td = spring("T", "ArrowDown", "ArrowUp", 35, 160), d = -spring("d", "ArrowLeft", "ArrowRight", .15, .35), onIce = car.t < ice, q = { T: Math.abs(Td) < .3 ? 0 : Td, d, rL: onIce ? 4 : st.rL, rR: onIce ? 4 : st.rR, grade: 0, m: 375 };
      I.d.previousElementSibling.textContent = Math.abs(d) < .002 ? "straight" : `${fmt(Math.abs(d) * 180 / Math.PI, 1)}° ${d > 0 ? "left" : "right"}`; I.T.previousElementSibling.textContent = `${fmt(q.T, 0)} N·m`;
      acc = Math.min(acc + dt, .1); while (acc >= .01) { for (let i = 0; i < 80; i++) car.step(q); th[0] += car.x[3] * .01; th[1] += car.x[4] * .01; th[2] += car.x[0] / RW * .01; acc -= .01; push(q); }
      const s = { ...H[H.length - 1] }; s.t = car.t; head += (s.psi - head) * (1 - Math.exp(-dt * 2.6)); const v = box.querySelector(".tr-view"), r = v.getBoundingClientRect();
      if (r.bottom > 60) { if (is3d()) { T3.resize(r.width, r.height); if (worldKey !== "free") { worldKey = "free"; T3.clear(); } T3.setField(q.rL, q.rR, theme(q.rL, q.rR)); T3.draw([{ field: true, st: s, hist, heading: head, x: 0, y: 0, w: r.width, h: r.height }]); } else { const [g] = sizeCanvas(flat); g.clearRect(0, 0, r.width, r.height); drawTop(g, 0, 0, r.width, r.height, s, null); } }
      hud(box.querySelector(".tr-hud"), s, `${fmt(s.TL, 0)} / ${fmt(s.TR, 0)} N·m`, st.tcs === 0); if (++shown % 3) return;
      for (const o of box.querySelectorAll("[data-o]")) { const k = o.dataset.o; o.textContent = k[0] === "s" && Math.max(s.v, s[k === "sL" ? "wL" : "wR"]) < 3 ? "--" : fmt(s[k], k[0] === "s" ? 2 : 0); }
      for (const c of box.querySelectorAll("canvas[data-c]")) { if (c.getBoundingClientRect().top > innerHeight) continue; const [g, w, h] = sizeCanvas(c), sl = c.dataset.c === "s", lo = sl ? -1 : -40, hi = sl ? 1 : 40, X = t => 40 + (w - 48) * (1 - (s.t - t) / 10), Y = x => 6 + (h - 12) * (1 - (x - lo) / (hi - lo)); g.clearRect(0, 0, w, h); g.font = "11px " + css("--font"); g.textAlign = "right"; for (const x of [lo, lo / 2, 0, hi / 2, hi]) { g.strokeStyle = css(x ? "--sep" : "--fg3"); g.lineWidth = x ? .6 : 1.3; g.beginPath(); g.moveTo(40, Y(x)); g.lineTo(w - 8, Y(x)); g.stroke(); g.fillStyle = css("--fg2"); g.fillText(fmt(x, sl ? 1 : 0), 35, Y(x) + 4); }
        for (const [f, col, ds] of sl ? [[a => slipOk(a, "sL"), "--accent"], [a => slipOk(a, "sR"), "--cool"]] : [[a => a.Td, "--fg2", 1], [a => a.TL, "--accent"], [a => a.TR, "--cool"]]) { g.strokeStyle = css(col); g.lineWidth = ds ? 1.3 : 2; g.setLineDash(ds ? [5, 4] : []); g.beginPath(); let pen = false; for (let i = 0; i < H.length; i += 2) { const a = H[i]; if (s.t - a.t > 10) continue; const y = f(a); if (y == null) { pen = false; continue; } pen ? g.lineTo(X(a.t), Y(y)) : g.moveTo(X(a.t), Y(y)); pen = true; } g.stroke(); } g.setLineDash([]); }
    }, test: { get car() { return car; }, st, I, held } };
};

function muChart(cv) {
  const [g, w, h] = sizeCanvas(cv); if (w < 20) return; g.clearRect(0, 0, w, h); const X = s => 40 + (w - 52) * s, Y = m => 8 + (h - 34) * (1 - m / 1.25), cols = ["", "--accent", "--cool", "--fg2", "--ok"]; g.font = (h > 300 ? 15 : 11) + "px " + css("--font");
  g.textAlign = "right"; for (const m of [0, .25, .5, .75, 1]) { g.strokeStyle = css(m ? "--sep" : "--fg3"); g.lineWidth = .7; g.beginPath(); g.moveTo(40, Y(m)); g.lineTo(w - 12, Y(m)); g.stroke(); g.fillStyle = css("--fg2"); g.fillText(fmt(m, 2), 35, Y(m) + 4); } g.textAlign = "center"; for (const s of [0, .2, .4, .6, .8, 1]) g.fillText(fmt(s, 1), X(s), h - 12); g.fillText("slip", X(.5), h - 1);
  g.fillStyle = "rgba(47,191,74,.13)"; g.fillRect(X(.06), 8, X(.17) - X(.06), h - 34); g.strokeStyle = css("--crit"); g.setLineDash([5, 4]); g.beginPath(); g.moveTo(X(.1), 8); g.lineTo(X(.1), h - 26); g.stroke(); g.setLineDash([]);
  for (const r of [1, 2, 3, 4]) { g.strokeStyle = css(cols[r]); g.lineWidth = 2.2; g.beginPath(); for (let i = 0; i <= 300; i++) { const s = (i / 300) ** 2; i ? g.lineTo(X(s), Y(T.mu(r, s))) : g.moveTo(X(s), Y(T.mu(r, s))); } g.stroke(); g.fillStyle = css(cols[r]); g.textAlign = "right"; g.fillText(T.ROADS[r], w - 14, Y(T.mu(r, 1)) - 6); } g.textAlign = "left"; g.fillStyle = css("--crit"); g.fillText("limit 0.10", X(.1) + 5, 20);
}
pages.forces = () => {
  const sl = (k, n, a, b, s, v) => `<label class="tr-in">${n} <b class="num"></b><input type="range" min="${a}" max="${b}" step="${s}" value="${v}" data-i="${k}"></label>`, U = { v: "km/h", grade: "%", mass: "kg", acc: "m/s²" }, PRE = [["Flat road 40 km/h", [40, 0, 375, 0]], ["Stage 1 hill", [39.6, 45.8, 550, 0]], ["Full acceleration", [0, 0, 375, 4.92]]];
  const box = el(`<div><div class="btns tr-pre">${PRE.map(([n], i) => `<button class="btn" type="button" data-p="${i}">${n}</button>`).join("")}</div><div class="tr-two"><div class="card">${sl("v", "Speed", 0, 60, .1, 40)}${sl("grade", "Slope", 0, 50, .1, 0)}${sl("mass", "Mass", 300, 600, 5, 375)}${sl("acc", "Acceleration", 0, 5, .01, 0)}<canvas class="tr-fbd"></canvas></div><div class="card"><h4>Forces on the car</h4><div class="tr-bars num"></div><div class="tr-kv num"></div></div></div>
    <div class="card"><h4>Tractive force equation</h4><p class="tr-eq">F = ½·ρ·C<sub>d</sub>A·v² + C<sub>rr</sub>·m·g·cos α + m·g·sin α + m<sub>eff</sub>·a</p><p class="tr-eq2 num"></p><p>Steady state: a = 0, so the motors only fight drag, rolling and slope. Dynamic: the last term is added. ρ = 1.204 kg/m³, C<sub>d</sub>A = 0.8 m², C<sub>rr</sub> = 0.02. m<sub>eff</sub> is 480 kg for the 375 kg car, because the wheels and motors also have to be spun up.</p></div>
    <div class="card"><h4>Grip against slip on the four roads</h4><canvas class="tr-mu"></canvas><p>Grip is best at a slip of about 0.06 to 0.17. More slip means less grip. That is why the limit is 0.10.</p></div></div>`); box.append(foot());
  const I = Object.fromEntries([...box.querySelectorAll("[data-i]")].map(i => [i.dataset.i, i])); let k0 = "";
  function calc() {
    const p = {}; for (const k in I) { p[k] = +I[k].value; I[k].previousElementSibling.textContent = `${fmt(p[k], k === "acc" ? 2 : k === "mass" ? 0 : 1)} ${U[k]}`; } const f = T.forces(p), mx = Math.max(500, f.total);
    box.querySelector(".tr-bars").innerHTML = [["Air drag", f.aero, "--cool"], ["Rolling", f.roll, "--ok"], ["Slope", f.slope, "--accent"], ["Acceleration", f.inertia, "--warn"]].map(([n, x, c]) => `<div><span>${n}</span><i><s style="width:${x / mx * 100}%;background:var(${c})"></s></i><b>${fmt(x, 0)} N</b></div>`).join("");
    const tq = Math.round(f.torque * 10) / 10, z = tq <= 35 ? ["ok", "rated"] : tq <= 40 ? ["warn", "short peak"] : ["crit", "too much for the motors"]; box.querySelector(".tr-kv").innerHTML = `<div><span>Total force</span><b>${fmt(f.total, 0)} N</b></div><div><span>Torque per motor</span><b data-s="${z[0]}">${fmt(f.torque, 1)} N·m, ${z[1]}</b></div><div><span>Motor speed</span><b>${fmt(f.rpm, 0)} rpm</b></div><div><span>Power, both motors</span><b>${fmt(f.power, 1)} kW</b></div>`;
    box.querySelector(".tr-eq2").innerHTML = `= ${fmt(f.aero, 0)} + ${fmt(f.roll, 0)} + ${fmt(f.slope, 0)} + ${fmt(f.inertia, 0)} = <b>${fmt(f.total, 0)} N</b>, torque per motor = F·r<sub>w</sub> / (2·G·η) + bearing drag = <b>${fmt(f.torque, 1)} N·m</b>`; fbd(box.querySelector(".tr-fbd"), p, f);
  }
  function fbd(cv, p, f) { const [g, w, h] = sizeCanvas(cv); if (w < 20) return; g.clearRect(0, 0, w, h); const al = Math.atan(p.grade / 100); g.save(); g.translate(w / 2, h * .66); g.rotate(-al); g.strokeStyle = css("--fg3"); g.lineWidth = 3; g.beginPath(); g.moveTo(-w, 0); g.lineTo(w, 0); g.stroke(); const s = Math.min(w / 6.5, h / 2.6); g.fillStyle = css("--card2"); g.strokeStyle = css("--accent"); g.lineWidth = 2; g.beginPath(); g.moveTo(-1.35 * s, -.3 * s); g.lineTo(-1.2 * s, -.62 * s); g.lineTo(-.6 * s, -.62 * s); g.lineTo(-.45 * s, -1.05 * s); g.lineTo(-.1 * s, -.62 * s); g.lineTo(1.35 * s, -.42 * s); g.lineTo(1.35 * s, -.22 * s); g.closePath(); g.fill(); g.stroke(); for (const x of [-.98, .98]) { g.fillStyle = css("--tyre"); g.strokeStyle = css("--fg2"); g.beginPath(); g.arc(x * s, -.29 * s, .29 * s, 0, 7); g.fill(); g.stroke(); }
    const ar = (x, y, l, c, n) => { if (Math.abs(l) < 4) return; g.strokeStyle = g.fillStyle = css(c); g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke(); const d = Math.sign(l); g.beginPath(); g.moveTo(x + l, y - 6); g.lineTo(x + l + 9 * d, y); g.lineTo(x + l, y + 6); g.fill(); g.font = "600 12px " + css("--font"); g.textAlign = d > 0 ? "left" : "right"; g.fillText(n, x + l + 13 * d, y + 4); }; const q = x => x / Math.max(1500, f.total) * 1.35 * s; ar(1.4 * s, -.3 * s, q(f.total), "--fg", "Drive"); ar(-1.4 * s, -.56 * s, -q(f.aero), "--cool", "Air"); ar(-1.4 * s, -.12 * s, -q(f.roll), "--ok", "Rolling"); ar(-1.4 * s, -.34 * s, -q(f.slope), "--accent", "Slope"); g.restore(); }
  box.addEventListener("input", calc); box.querySelector(".tr-pre").onclick = e => { const b = e.target.closest("button"); if (!b) return; ["v", "grade", "mass", "acc"].forEach((k, i) => I[k].value = PRE[+b.dataset.p][1][i]); calc(); };
  return { el: box, show() { active = null; k0 = ""; dirty(); }, hide() {}, frame() { const k = innerWidth + css("--bg"); if (k !== k0) { k0 = k; calc(); muChart(box.querySelector(".tr-mu")); } } };
};

const TRIPS = ["", "drive overcurrent or overvoltage", "winding too hot", "insulation fault", "charger plugged in", "converter fault"];
pages.safety = () => {
  const box = el(`<div><div class="tr-two"><div class="card"><h4>Start-up check</h4><label class="tr-in">Insulation resistance <b class="num"></b><input type="range" min="50" max="3000" step="10" value="2000" data-i="riso"></label><label class="rowi tr-sw"><span>Charger plugged in</span><input class="switch" type="checkbox"></label><div class="btns"><button class="btn primary" type="button" data-a="go">Switch on</button></div><ol class="tr-steps num"></ol><p class="sub2">The standard asks for 500 Ω per volt. The full battery has 401.5 V, so at least 201 kΩ is needed (UN R100, ISO 6469). Simulation only: this button switches nothing on the kart.</p></div>
    <div class="card"><h4>Charging check, control pilot (SAE J1772 / IEC 62196)</h4><div class="tr-cp">${[["A", "12 V", "not plugged in"], ["B", "9 V", "plugged in, waiting"], ["C", "6 V", "charging allowed"], ["D", "3 V", "charging with ventilation"]].map(([a, b, c]) => `<button type="button" data-cp="${a}"><b>${a}</b><span>${b}</span><small>${c}</small></button>`).join("")}</div><p class="tr-cptx"></p><label class="tr-in">Pilot duty cycle <b class="num"></b><input type="range" min="10" max="85" step="1" value="25" data-i="duty"></label><p class="sub2">The car asks for power (state C) only after the insulation test and the pre-charge are passed. It can't drive while it is plugged in. Largest charging current = duty cycle x 60 A.</p></div></div>
    <h3>Inverter fault in a 30 m left turn at full torque</h3></div>`);
  const P = new Player({ charts: ["yawAB", "tq", "path"], bSel: [["unprotected", "Against: no protection"], ["yaw", "Against: yaw control only"], ["none", "Against: no fault"]], onB: v => { b = v; go(true); } }); let b = "unprotected"; const NM = { unprotected: "No protection", yaw: "Yaw control only", none: "No fault" };
  const S = m => ({ key: "fault" + m, make: () => [faultRun("detected"), faultRun(m)], names: ["Protection on", NM[m]], ev: FAULT_EV, theme: "summer", tcOff: [null, null], say: say("Left inverter fails at 0.5 s", "Zero torque on both motors is the safe state (ISO 26262)", "", FAULT_TEXT_) }), go = k => P.set(S(b), k);
  const sup = el(`<div class="card"><h4>Safety supervisor in the Simulink model</h4><div class="seg tr-sup"><button type="button" data-f="1">Converter fault</button><button type="button" data-f="2">Insulation fault</button><button type="button" data-f="3">Charger plugged in</button></div><canvas class="tr-supc"></canvas><div class="leg num"><span style="--c:var(--accent)"><i></i>Left motor</span><span style="--c:var(--cool)"><i class="dash"></i>Right motor</span></div><p class="tr-suptx"></p></div>`);
  const lim = el(`<div class="card"><h4>Design limits</h4><table class="tr-lim num"><tbody>${[["Phase current", "125 A in software, 165 A hardware trip"], ["DC link", "trip at 440 V"], ["Motor winding", "less torque from 120 °C, off at 150 °C"], ["Braking by the motors", "20 N·m per motor"], ["Motor speed", "6000 rpm"], ["Insulation", "201 kΩ or more"]].map(([a, c]) => `<tr><td>${a}</td><td>${c}</td></tr>`).join("")}</tbody></table></div>`);
  box.append(P.el, sup, lim, foot()); const ri = box.querySelector("[data-i=riso]"), du = box.querySelector("[data-i=duty]"), sw = box.querySelector(".switch"), steps = box.querySelector(".tr-steps"); let timers = [], f = 1, k0 = "", first = true;
  const lab = () => { ri.previousElementSibling.textContent = `${ri.value} kΩ`; du.previousElementSibling.textContent = `${du.value} % = ${fmt(du.value * .6, 0)} A`; }; box.addEventListener("input", lab); lab();
  const stop = () => { timers.forEach(clearTimeout); timers = []; };
  box.querySelector("[data-a=go]").onclick = () => { stop(); steps.innerHTML = ""; const r = T.startup({ riso: +ri.value, plugged: sw.checked }); let t = 0; r.steps.forEach(s => { t += s.t; const at_ = t; timers.push(setTimeout(() => steps.append(el(`<li data-s="${s.ok ? "ok" : "crit"}"><b>${fmt(at_, 2)} s</b> ${s.text}</li>`)), at_ * 1000)); }); timers.push(setTimeout(() => steps.append(el(`<li class="end" data-s="${r.ready ? "ok" : "crit"}">${r.ready ? "Ready to drive" : "Contactors stay open"}</li>`)), t * 1000 + 250)); };
  const cp = { A: "No car on the plug. The charger gives no power. Driving is possible.", B: "The plug is in. The car runs its insulation test and pre-charge. Driving is blocked.", C: "Tests passed. The car asks for power and the charger closes its contactor.", D: "Same as C, but the place must be ventilated. Lithium batteries like this one don't need it." }; const setCp = a => { for (const x of box.querySelectorAll("[data-cp]")) x.setAttribute("aria-pressed", x.dataset.cp === a); box.querySelector(".tr-cptx").textContent = cp[a]; }; box.querySelector(".tr-cp").onclick = e => { const x = e.target.closest("button"); if (x) setCp(x.dataset.cp); }; setCp("A");
  async function supDraw() {
    for (const x of sup.querySelectorAll("[data-f]")) x.setAttribute("aria-pressed", String(+x.dataset.f === f)); const cv = sup.querySelector("canvas"), me = f; let m, F; try { const ix = await simIndex(); m = ix["f" + f]; F = new Float32Array(await simBuf("f" + f + "_slow")); } catch (e) { sup.querySelector(".tr-suptx").textContent = "Simulink data not available."; return; } if (me !== f) return;
    const n = m.names.length, c = Object.fromEntries(m.names.map((x, i) => [x, i])), [g, w, h] = sizeCanvas(cv), X = i => 40 + (w - 48) * i / (m.n - 1), Y = v => 8 + (h - 28) * (1 - (v + 2) / 42); g.clearRect(0, 0, w, h); g.font = "11px " + css("--font"); g.textAlign = "right"; for (const v of [0, 10, 20, 30, 40]) { g.strokeStyle = css(v ? "--sep" : "--fg3"); g.lineWidth = .7; g.beginPath(); g.moveTo(40, Y(v)); g.lineTo(w - 8, Y(v)); g.stroke(); g.fillStyle = css("--fg2"); g.fillText(v, 35, Y(v) + 4); } g.textAlign = "center"; for (let i = 0; i < m.n; i += Math.round((m.n - 1) / 4)) g.fillText(fmt(i / 100, 2) + " s", clamp(X(i), 54, w - 24), h - 4); g.textAlign = "left"; g.fillText("N·m", 44, 16);
    for (const [k, col, d] of [["TL", "--accent"], ["TR", "--cool", 1]]) { g.strokeStyle = css(col); g.lineWidth = 2.2; g.setLineDash(d ? [6, 4] : []); g.beginPath(); for (let i = 0; i < m.n; i++) { const y = Y(F[i * n + c[k]]); i ? g.lineTo(X(i), y) : g.moveTo(X(i), y); } g.stroke(); } g.setLineDash([]); let k = 0; while (k < m.n && !F[k * n + c.trip]) k++; const code = F[(m.n - 1) * n + c.trip]; if (k < m.n) { g.strokeStyle = css("--crit"); g.beginPath(); g.moveTo(X(k), 8); g.lineTo(X(k), h - 20); g.stroke(); g.fillStyle = css("--crit"); const rt = X(k) > w - 90; g.textAlign = rt ? "right" : "left"; g.fillText("trip " + code, X(k) + (rt ? -5 : 5), 30); }
    sup.querySelector(".tr-suptx").textContent = f === 1 ? "The left inverter fails at 1.0 s in stage 1. About 10 ms later the supervisor switches off both motors (trip code 5, converter fault). By 1.02 s both torques are zero and the car coasts." : f === 2 ? "Insulation is only 100 kΩ, below the 201 kΩ limit. The supervisor never enables the motors: trip code 3, torque stays at zero although the driver asks for 35 N·m." : "The charger plug is in. The supervisor never enables the motors: trip code 4, torque stays at zero although the driver asks for 35 N·m.";
  }
  sup.querySelector(".tr-sup").onclick = e => { const x = e.target.closest("button"); if (x) { f = +x.dataset.f; supDraw(); } };
  return { el: box, player: P, S, show() { P.show(); k0 = ""; if (first) { first = false; go(); } }, hide() { stop(); P.hide(); }, frame(dt) { const k = innerWidth + css("--bg"); if (k !== k0) { k0 = k; supDraw(); } P.frame(dt); } };
};

// ---------- project overview ----------
let live = null;
const BOX = [["Driver", "driver_scenario", s => [`T ${fmt(s.Td, 0)} N·m`, `δ ${fmt(s.d * 180 / Math.PI, 1)}°`]], ["Electronic differential", "e_differential", s => [`L ${fmt(s.uL, 1)} km/h`, `R ${fmt(s.uR, 1)} km/h`]], ["Torque vectoring", "torque_vectoring", s => [`ΔT ${fmt(s.tv, 1)} N·m`, `cut ${fmt(s.ks, 2)}`], s => Math.abs(s.tv) > .5 || s.ks < .99], ["Limits", "torque_limits", s => [`L ${fmt(s.TL, 1)} N·m`, `R ${fmt(s.TR, 1)} N·m`]], ["Slip control", "slip_controller", s => [`limit ${fmt(s.lam, 2)}`, `L ${s.aL ? "on" : "off"} · R ${s.aR ? "on" : "off"}`], s => s.aL || s.aR], ["Motors", "FOC, one per wheel", s => [`L ${fmt(s.iL, 0)} A`, `R ${fmt(s.iR, 0)} A`]], ["Tyres and car", "vehicle_tyres", s => [`slip ${fmt(s.sL, 2)} / ${fmt(s.sR, 2)}`, `${fmt(s.v, 0)} km/h`]]];
const flow = () => el(`<div class="tr-flow num">${BOX.map(([n, b]) => `<div><b>${n}</b><code>${b}</code><span></span><span></span></div>`).join("")}<p>↩ back from the car to the electronic differential: speed of the free front wheels</p></div>`);
const flowFill = (f, s) => BOX.forEach(([, , v, on_], i) => { const d = f.children[i], x = v(s); d.children[2].textContent = x[0]; d.children[3].textContent = x[1]; d.classList.toggle("on", !!(on_ && on_(s))); });
const tradeRows = () => { const a = stageRun("2", 1), b = stageRun("2", 0), c = stageRun("2", 2); return [["Grip or speed", `Stage 2: control uses ${fmt(a.E, 1)} instead of ${fmt(b.E, 1)} kJ, but the car ends ${fmt((1 - a.vEnd / b.vEnd) * 100, 0)} % slower.`], ["PI or threshold", `Stage 2: peak slip ${fmt(a.peak, 3)} against ${fmt(c.peak, 3)}, half-shaft ${fmt(a.hs, 0)} against ${fmt(c.hs, 0)} N·m. Threshold is simpler, but switches the torque on and off.`], ["Straight or fast", "One wheel on ice: at most 6 N·m difference. More difference would be faster, but pulls the car sideways."], ["Regeneration or grip", "Only 20 N·m per motor, because only the rear wheels regenerate. More could lock them. The front brakes do the rest."], ["Two motors or one", "Each wheel gets its own torque, but it needs two motors, two inverters and more safety checks."]]; };
const QA = [["Is this the real kart?", "No. The real kart has one 30 kW motor and a mechanical differential. An electronic differential needs one motor per wheel, so I split that motor into two halves in the simulation."], ["What is slip?", "The difference between wheel speed and road speed. 0 = rolling, 1 = spinning on the spot, −1 = locked."], ["How does the car know its real speed when the rear wheels spin?", "From the front wheels. They are not driven, so they roll with the road."], ["Does the torque split in turns?", "Mainly the speeds split. The torques stay almost equal, and torque vectoring shifts a few N·m to help the car turn."], ["Why PI and not only a threshold?", "The threshold switches the torque off and on, so slip and torque swing. The PI settles at one value."], ["What happens if one inverter fails?", "Both motors go to zero within 10 ms. Otherwise the working motor would turn the car."], ["How do you know the app is right?", "It uses the same equations as my Simulink model, and the results agree (table in Details)."]];
pages.project = () => {
  const req = [["Vehicle forces: drag, rolling, slope (Task B.1)", "Forces", "forces"], ["Ackermann electronic differential (Task B.2)", "Turning", "turn"], ["Threshold or PI slip control (Task B.3)", "Stage 2, PI against threshold", "details", "2", 2], ["1. Steady-state rated operation", "Stage 1", "stages", "1"], ["2. Step increase in torque", "Stage 2", "stages", "2"], ["3. Step decrease, regenerative braking", "Stage 3", "stages", "3"], ["4. Variable driving profile", "Stage 4", "stages", "4"], ["V_DC, I_DC, V_ph, I_ph, ω, T_m, P_in, P_out, slip, wheel speeds", "Stages and Details", "details"], ["Insulation, zero-torque shutdown, control pilot", "Safety", "safety"], ["Trade-offs", "Below", "#tr-trade"]];
  const box = el(`<div><div class="card"><h4>What the project asks and where it is</h4><div class="tr-req">${req.map(([a, b], i) => `<button type="button" data-r="${i}"><span>${a.replace(/_(DC|ph|m|in|out)/g, "<sub>$1</sub>")}</span><b>${b} ›</b></button>`).join("")}</div></div><div class="card tr-how"><h4>How the control works</h4><p class="sub2">Live numbers from the stage and time that are open in Stages. A box lights up while it is acting.</p></div>
    <div class="card" id="tr-trade"><h4>Trade-offs</h4><dl></dl></div><div class="card"><h4>Why these settings</h4><dl>${[["Slip limit 0.10", "Near the best grip of dry, wet and snowy roads, and above the 0.05 that normal driving needs."], ["PI: Kp 35.3, Ki 882", "Both poles at 50 rad/s. Faster gets too close to the 18 Hz twisting of the half-shaft."], ["Threshold", "Off above 0.15, on again below 0.08."], ["Torque vectoring", "Kp 100, Ki 400, at most ±10 N·m."], ["Left/right difference", "6 N·m while slip control acts."]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl></div>
    <div class="card"><h4>What is simulated and what is assumed</h4><p>The karts, free drive and calculators run live in this app with the equations of the Simulink control blocks. The motor drive is simplified to a fast delay. The waveforms marked Simulink are recorded from the full model with field-oriented control. Inverter losses and switching ripple are left out in both. Centre of gravity, drag area, rolling resistance and wheel and rotor inertia are assumed values, not measured on the kart.</p><p>The scenery is only for show. The road is drawn from the steering angle of each run, and the colours on the tyres, the arrows and the spray follow the simulated slip and torque.</p></div>
    <div data-note class="card tr-note"><b>Note: possible questions</b>${QA.map(([a, b]) => `<details><summary>${a}</summary><p>${b}</p></details>`).join("")}</div><div class="group"><label class="rowi"><span>Speaker notes</span><input class="switch" type="checkbox"></label></div></div>`), F = flow();
  box.querySelector(".tr-how").append(F, el(`<div class="tr-eq"><p>slip λ = (wheel speed − road speed) / the larger of the two</p><p>PI: T = x + K<sub>p</sub>·e, x grows with K<sub>i</sub>·e, kept between 0 and the driver's torque</p><p>Motor: i<sub>q</sub> = T / 0.377, i<sub>d</sub> = 0</p></div>`)); box.append(foot());
  const sw = box.querySelector(".group .switch"); sw.checked = notes(); sw.onchange = () => { store.set("tractionNotes", sw.checked ? "on" : "off"); noteUi(); }; box.querySelector(".tr-req").onclick = e => { const b = e.target.closest("button"); if (!b) return; const r = req[b.dataset.r]; if (r[2][0] === "#") return box.querySelector(r[2]).scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" }); open(r[2], r[3], r[4]); };
  return { el: box, show() { active = null; if (!live) live = at(stageRun(stage, 1), 2.6 > stageRun(stage, 1).tEnd ? 1 : 2.6); flowFill(F, live); const d = box.querySelector("#tr-trade dl"); if (!d.children.length) d.innerHTML = tradeRows().map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join(""); }, hide() {}, frame() {} };
};
function noteUi() { root.classList.toggle("notes", notes()); }

// ---------- present mode: the story, one screen at a time ----------
let present = null;
const big = rows => `<div class="tp-big num">${rows.map(([v, l, s]) => `<div data-s="${s || ""}"><b>${v}</b><span>${l}</span></div>`).join("")}</div>`;
function slides() {
  const r = (k, c) => stageRun(k, c), x = (q, t, f, d) => fmt(at(q, t)[f], d);
  const drive = (k, b, title, line, nums, o = {}) => ({ title, line, nums, run: () => ({ ...stageSet(k, b), ...o }), ...o });
  return [
    { title: "Traction control and electronic differential", line: "Two motors, one per rear wheel. No mechanical differential. Software keeps the grip.", run: () => ({ ...stageSet("4", 0), names: ["Two-motor kart", ""], tcOff: [null, null], one: 1 }), from: 3.4, to: 6, cam: "side", hero: 1 },
    { title: "The problem: wheels that spin", line: "35 N·m on ice, no control. The wheels race, the car hardly moves and has no side grip.", run: () => ({ ...stageSet("2", 0), make: () => [r("2", 0), r("2", 0)], names: ["Control off", ""], tcOff: [true, true], one: 1 }), from: 1.9, to: 3.4, cam: "wheel", speed: .25, nums: () => [[x(r("2", 0), 3, "wL", 0) + " km/h", "wheel speed", "crit"], [x(r("2", 0), 3, "v", 0) + " km/h", "car speed"], [x(r("2", 0), 3, "sL", 2), "slip", "crit"]] },
    { title: "How the control works", line: "Seven blocks, 1000 decisions a second. A box lights up while it acts.", html: () => { const f = flow(); flowFill(f, at(r("2", 1), 2.6)); return f; }, sub: "Numbers from stage 2 at 2.6 s, on ice" },
    { title: "Road forces", line: "What the motors must beat: air, rolling, slope and acceleration.", html: () => { const f = T.forces({ v: 39.6, grade: 45.8, mass: 550 }); return el(`<div><p class="tr-eq">F = ½·ρ·C<sub>d</sub>A·v² + C<sub>rr</sub>·m·g·cos α + m·g·sin α + m<sub>eff</sub>·a</p>${big([[fmt(f.aero, 0) + " N", "air drag"], [fmt(f.roll, 0) + " N", "rolling"], [fmt(f.slope, 0) + " N", "slope"], [fmt(f.torque, 1) + " N·m", "per motor", "ok"]])}<p class="tp-sub">Stage 1 hill: 39.6 km/h, 45.8 % slope, 550 kg. The motors are rated for 35 N·m.</p></div>`); } },
    { title: "Electronic differential", line: "In a turn the outer wheel must run faster. The software splits the speeds.", run: () => ({ key: "turn", make: () => [turnRun(true), turnRun(false)], names: ["E-diff on", "E-diff off"], theme: "summer", tcOff: [null, null] }), from: 1.6, to: 6, cam: "top", speed: 1, nums: () => [[`${x(turnRun(true), 5.5, "wL", 1)} / ${x(turnRun(true), 5.5, "wR", 1)}`, "inner / outer km/h", "ok"], [`${x(turnRun(true), 5.5, "TL", 0)} / ${x(turnRun(true), 5.5, "TR", 0)} N·m`, "torque with e-diff", "ok"], [`${x(turnRun(false), 5.5, "TL", 0)} / ${x(turnRun(false), 5.5, "TR", 0)} N·m`, "without: motors fight", "crit"]] },
    { title: "Why the slip limit is 0.10", line: "Grip is best at a slip of about 0.06 to 0.17. More slip means less grip.", html: () => el('<canvas class="tp-mu"></canvas>'), after: h => muChart(h.querySelector("canvas")) },
    drive("1", 0, "Stage 1: rated load uphill", "Steady 35 N·m per motor on a 45.8 % slope. Slip stays small, so the control stays quiet.", () => [[x(r("1", 1), 1.5, "nL", 0) + " rpm", "motor speed"], [`${x(r("1", 1), 1.5, "Pin", 1)} → ${x(r("1", 1), 1.5, "Pout", 1)} kW`, "power in → out"], [fmt(r("1", 1).peak, 3), "peak slip", "ok"]], { from: 0, to: 8, cam: "chase", speed: 1 }),
    drive("2", 0, "Stage 2: full torque, then ice", "Same road, same pedal. Left has traction control, right has not.", () => [[fmt(r("2", 1).peak, 3), "peak slip, control on", "ok"], [fmt(r("2", 0).peak, 3), "peak slip, control off", "crit"], [`${fmt(r("2", 1).hs, 0)} / ${fmt(r("2", 0).hs, 0)} N·m`, "half-shaft, on / off (limit 400)"]], { from: 1.2, to: 4.5, cam: "chase" }),
    drive("3", 0, "Stage 3: braking on ice", "The motors brake and charge the battery. Control works like an anti-lock brake.", () => [[fmt(r("3", 1).peak, 2), "peak slip, control on", "ok"], [fmt(r("3", 0).peak, 2), "control off: wheels lock", "crit"], [fmt(Math.max(...r("3", 1).S.map(q => q.V)), 0) + " V", "DC link while regenerating"]], { from: .8, to: 4.2, cam: "wheel" }),
    drive("4", 0, "Stage 4: one wheel on ice", "Changing pedal, wet turn, then ice under the left wheels only.", () => [[`${x(r("4", 1), 4.3, "TL", 0)} / ${x(r("4", 1), 4.3, "TR", 0)} N·m`, "left / right torque", "ok"], [fmt(r("4", 1).peak, 2), "peak slip, control on", "ok"], [fmt(r("4", 0).peak, 2), "peak slip, control off", "crit"]], { from: 1.5, to: 6, cam: "chase" }),
    drive("2", 2, "PI or threshold control?", "Both save the grip. The threshold switches the torque on and off, the PI settles.", () => [[`${fmt(r("2", 1).peak, 3)} / ${fmt(r("2", 2).peak, 3)}`, "peak slip, PI / threshold"], [`${fmt(r("2", 1).hs, 0)} / ${fmt(r("2", 2).hs, 0)} N·m`, "half-shaft, PI / threshold"]], { from: 2, to: 3.6, cam: "wheel", speed: .25 }),
    { title: "Safety: one inverter fails", line: "Both motors go to zero within 10 ms. Otherwise the good motor turns the car.", run: () => ({ key: "faultunprotected", make: () => [faultRun("detected"), faultRun("unprotected")], names: ["Protection on", "No protection"], theme: "summer", tcOff: [null, null] }), from: 0, to: 2.4, cam: "top", nums: () => [["10 ms", "to zero torque", "ok"], [x(faultRun("detected"), 2.4, "r", 2) + " rad/s", "yaw rate, protected", "ok"], [x(faultRun("unprotected"), 2.4, "r", 2) + " rad/s", "without protection", "crit"]] },
    { title: "The app agrees with Simulink", line: "Same equations, calculated live here, compared with the full model.", html: () => { const d = el('<div class="tp-table num"><p>Loading...</p></div>'); simIndex().then(ix => { d.innerHTML = `<table><thead><tr><th>Peak slip</th><th>App, on</th><th>Simulink, on</th><th>App, off</th><th>Simulink, off</th></tr></thead><tbody>${["1", "2", "3", "4"].map(k => `<tr><td>${STAGES[k].n}</td><td>${fmt(r(k, 1).peak, 3)}</td><td>${fmt(ix[`s${k}_1`].peak, 3)}</td><td>${fmt(r(k, 0).peak, 3)}</td><td>${fmt(ix[`s${k}_0`].peak, 3)}</td></tr>`).join("")}</tbody></table>`; }).catch(() => d.textContent = "Simulink data not available."); return d; } },
    { title: "Trade-offs", line: "Every choice gives something and costs something.", html: () => el(`<dl class="tp-dl">${tradeRows().map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`) },
    { title: "What it shows", line: "Grip on ice, no locked wheels, speeds that split by themselves and a safe stop.", html: () => el(`<div>${big([[`${fmt(r("2", 0).peak, 3)} → ${fmt(r("2", 1).peak, 3)}`, "slip on ice", "ok"], [`${fmt(r("3", 0).peak, 1)} → ${fmt(r("3", 1).peak, 2)}`, "slip when braking", "ok"], [`${fmt(r("2", 0).E, 0)} → ${fmt(r("2", 1).E, 0)} kJ`, "energy, stage 2", "ok"]])}<p class="tp-sub">Next: measured tyre data, inverter losses, and tests on the kart with wheel-speed and steering sensors.</p></div>`) },
  ];
}
function openPresent(i = 0) {
  if (present) return; if (!on) goTab("traction"); const L = slides(), box = el(`<div class="tr-present" role="dialog" aria-label="Present"><header><span class="tp-n num"></span><button class="btn" type="button" data-a="x" aria-label="Close">Close</button></header><div class="tp-body"><h2></h2><p class="tp-line"></p><div class="tr-view">${hudHtml(0)}${hudHtml(1)}<div class="tr-busy">Calculating...</div></div><div class="tp-html"></div><div class="tp-nums"></div></div><footer><button class="btn" type="button" data-a="p">Back</button><button class="btn" type="button" data-a="s">Pause</button><button class="btn primary" type="button" data-a="n">Next</button></footer><p class="tp-dis">Simulation of a two-motor version of the kart, not live kart data.</p></div>`);
  document.body.append(box); document.body.classList.add("tr-presenting"); const prev = pageNow, oldCam = cam, q = s => box.querySelector(s); let entered = false; if (prev) prev.hide();
  if (document.fullscreenEnabled && !document.fullscreenElement && !matchMedia("(display-mode: fullscreen)").matches) document.documentElement.requestFullscreen().then(() => { entered = true; }).catch(() => {});
  const P = present = { box, frame(dt) { const s = this.s; if (!s || !this.V) return; if (!this.pause) { this.t += dt * (s.speed || .5); if (this.t >= s.to) { this.hold = (this.hold || 0) + dt; this.t = s.to; if (this.hold > 1.2) { this.t = s.from; this.hold = 0; } } } const V = this.V, one = V.one, runs = one ? V.R.slice(0, 1) : V.R; drawViews({ runs, t: this.t, theme: V.theme, grade: V.grade, key: "p" + this.i + V.key }); const H = box.querySelectorAll(".tr-hud"); H[1].hidden = !!one; H[0].classList.toggle("full", !!one); runs.forEach((r, j) => hud(H[j], at(r, this.t), V.names[j], V.tcOff ? V.tcOff[j] : null)); }, live: true,
    go(n) { this.i = n = clamp(n, 0, L.length - 1); const s = this.s = L[n]; this.V = null; this.t = s.from || 0; this.hold = 0; q(".tp-n").textContent = `${n + 1} / ${L.length}`; q("h2").textContent = s.title; q(".tp-line").textContent = s.line; box.classList.toggle("hero", !!s.hero); const v = q(".tr-view"), h = q(".tp-html"); v.hidden = !s.run; h.hidden = !s.html; h.innerHTML = ""; q(".tp-nums").innerHTML = ""; q("[data-a=s]").hidden = !s.run; q("[data-a=p]").disabled = !n; q("[data-a=n]").textContent = n === L.length - 1 ? "Finish" : "Next"; q(".tr-busy").hidden = false; T3 && (T3.camera = s.cam || "chase");
      setTimeout(() => { if (this.i !== n || present !== this) return; if (s.html) { const e = s.html(); h.append(e); if (s.sub) h.append(el(`<p class="tp-sub">${s.sub}</p>`)); if (s.after) requestAnimationFrame(() => s.after(h)); } if (s.run) { const V = s.run(); V.R = V.make(); placeCanvas(v); this.V = V; } if (s.nums) q(".tp-nums").innerHTML = big(s.nums()); q(".tr-busy").hidden = true; dirty(); }, 40); dirty(); },
    close() { present = null; box.remove(); document.body.classList.remove("tr-presenting"); document.removeEventListener("keydown", key, true); setCam(oldCam); if (entered && document.fullscreenElement) document.exitFullscreen().catch(() => {}); if (prev) prev.show(); dirty(); } };
  const key = e => { if (e.key === "Escape") P.close(); else if (["ArrowRight", "PageDown", "Enter"].includes(e.key)) P.i === L.length - 1 && e.key === "Enter" ? P.close() : P.go(P.i + 1); else if (["ArrowLeft", "PageUp"].includes(e.key)) P.go(P.i - 1); else if (e.key === " ") q("[data-a=s]").click(); else return; e.preventDefault(); e.stopPropagation(); }; document.addEventListener("keydown", key, true);
  box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const a = b.dataset.a; b.blur(); if (a === "x") P.close(); else if (a === "p") P.go(P.i - 1); else if (a === "n") P.i === L.length - 1 ? P.close() : P.go(P.i + 1); else if (a === "s") { P.pause = !P.pause; b.textContent = P.pause ? "Play" : "Pause"; dirty(); } }); if (view === "3d") load3d(); P.go(i);
}

// ---------- the page itself ----------
let built = {}, pageNow = null, tab = store.get("tractionTab", "stages"); if (!pages[tab]) tab = "stages";
root.append(el(`<div class="tr-bar"><div class="seg tr-tabs" role="group" aria-label="Traction pages">${TABS.map(([k, n]) => `<button type="button" data-t="${k}">${n}</button>`).join("")}</div><div class="seg tr-vw"><button type="button" data-view="3d">3D</button><button type="button" data-view="top">Flat</button></div><button class="btn primary tr-pres" type="button">Present</button></div>`), el('<div class="tr-page"></div>'));
function open(k, ...a) {
  if (pageNow) { pageNow.hide(); pageNow.el.hidden = true; } tab = k; store.set("tractionTab", k); if (!built[k]) { built[k] = pages[k](); root.querySelector(".tr-page").append(built[k].el); }
  pageNow = built[k]; pageNow.el.hidden = false; for (const b of root.querySelectorAll(".tr-tabs button")) b.setAttribute("aria-pressed", b.dataset.t === k); root.querySelector(".tr-vw").hidden = k === "forces" || k === "project"; noteUi(); window.scrollTo(0, 0); a.length && a[0] != null && pageNow.open ? pageNow.open(...a) : pageNow.show(); dirty();
}
root.querySelector(".tr-tabs").onclick = e => { const b = e.target.closest("button"); if (b) open(b.dataset.t); }; root.querySelector(".tr-pres").onclick = () => openPresent(0);
function loop(now) {
  raf = 0; if (!on || document.hidden) { lastNow = 0; return; } const dt = lastNow ? Math.min(.1, (now - lastNow) / 1000) : 0; lastNow = now; needs = false;
  if (present) present.frame(dt); else if (pageNow) pageNow.frame(dt);
  if (needs || (present ? present.V && !present.pause : pageNow && (pageNow.live || (pageNow.player && pageNow.player.playing)))) raf = raf || requestAnimationFrame(loop); else lastNow = 0;
}
window.tractionShow = x => { if (x === on) { if (x) dirty(); return; } on = x; if (x) { setView(view); setCam(cam); pageNow ? (pageNow.el.hidden = false, pageNow.show()) : open(tab); } else { if (present) present.close(); if (pageNow) pageNow.hide(); cancelAnimationFrame(raf); raf = 0; lastNow = 0; } };
document.addEventListener("visibilitychange", () => { if (document.hidden) { if (pageNow && pageNow.player) pageNow.player.play(false); } else if (on) dirty(); });
window.addEventListener("resize", () => { if (on) { worldKey = worldKey && is3d() ? worldKey : ""; dirty(); } }); matchMedia("(prefers-color-scheme: light)").addEventListener("change", dirty);
document.addEventListener("keydown", e => { if (!on || present || !pageNow || !pageNow.player || e.target.closest("input,select,textarea")) return; const P = pageNow.player; if (e.key === " ") { if (e.target.closest("button")) e.target.blur(); P.play(!P.playing); } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") P.seek(P.t + (e.key === "ArrowRight" ? .05 : -.05), true); else return; e.preventDefault(); });
// a short way from Drive to the stages
const jump = el(`<div class="tr-jump" role="group" aria-label="Project stages"><span>CEP stages</span>${[1, 2, 3, 4].map(k => `<button type="button" data-k="${k}" aria-label="${STAGES[k].title}">${k}</button>`).join("")}</div>`); document.querySelector("#view-drive .stage").append(jump); jump.onclick = e => { const b = e.target.closest("button"); if (!b) return; stage = b.dataset.k; store.set("tractionStage", stage); tab = "stages"; const was = !!built.stages; goTab("traction"); if (was || pageNow !== built.stages) open("stages", stage); };
window.tractionTest = { get page() { return pageNow; }, get t3() { return T3; }, get state() { return t3state; }, stageRun, turnRun, faultRun, simRun, open, openPresent, get present() { return present; }, at };
noteUi(); tractionShow(document.body.dataset.tab === "traction");
})();
