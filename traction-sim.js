// Traction control + electronic differential, the same equations as the six MATLAB Function blocks in EV_CEP.slx
// (driver_scenario, e_differential, torque_vectoring, torque_limits, slip_controller, vehicle_tyres).
// Two-motor version of the kart (35 N·m, 15 kW each). The motor drive is a first-order lag instead of the full FOC model,
// and inverter losses are not included. Speeds in samples are km/h, slip has no unit, torques are N·m per motor.
(function (root) {
"use strict";
const P = { g: 9.81, L: 1.97, tf: 1.248, tr: 1.216, a: 0.6 * 1.97, b: 0.4 * 1.97, h: 0.40, m: 375, CdA: 0.8, rho: 1.204, Crr: 0.02, rw: 0.288,
  Jw: 0.8, G: 10.5, eta: 0.96, Bl: 1.5e-3, Kt: 1.5 * 4 * 0.0628, Imax: 125, Tmax: 40, Treg: 20 };
P.Iz = 375 * P.a * P.b; P.Jeq = 0.8 + 10.5 * 10.5 * 0.025;
const VOC = 110 * 3.15, RPACK = 0.185, RS = 0.0474, LQ = 0.94e-3, PSI = 0.0628;      // battery at 50 % charge, motor winding warm
const H = 125e-6, NC = 8;                                                            // plant step, control every 1 ms
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const ROADS = ["", "Dry", "Wet", "Snow", "Ice"];
const BURCK = [null, [1.2801, 23.99, 0.52], [0.8570, 33.822, 0.347], [0.1946, 94.129, 0.0646], [0.05, 306.39, 0]], MUMAX = [0, 1.1703, 0.8013, 0.1901, 0.05];
const trapez = (t, a, b, c, d) => Math.max(0, Math.min(1, (t - a) / (b - a), (d - t) / (d - c)));

// inputs of each scenario: torque demand per motor, steering, road left/right, slope, mass
function driver(t, sc) {
  let T = 0, d = 0, rL = 1, rR = 1, grade = 0, m = 375; const ge = x => (t >= x ? 1 : 0), L = P.L;
  if (sc === 1) { T = 35; grade = 0.42947547; m = 550; d = Math.atan(L / 40) * trapez(t, 2, 3, 6, 7); }
  else if (sc === 2) { T = 5 * ge(0.4) + 30 * ge(1.4); if (t >= 2.2 && t < 3.2) rL = rR = 4; d = Math.atan(L / 25) * trapez(t, 3.4, 3.8, 4.5, 5); }
  else if (sc === 3) { T = 35 * (1 - ge(0.5)) - 35 * ge(1) + 25 * ge(3) + 10 * ge(3.8); rL = t >= 2.2 ? 2 : t >= 1.7 ? 4 : 1; rR = rL; d = Math.atan(L / 15) * trapez(t, 2.3, 2.7, 3.5, 3.9); }
  else { T = 5 + 20 * ge(0.8) - 10 * ge(1.8) + 20 * ge(3.6) - 35 * ge(5); if (t >= 1.7 && t < 3.6) rL = rR = 2; if (t >= 3.9 && t < 4.7) rL = 4; d = Math.atan(L / 20) * trapez(t, 1.9, 2.3, 3.1, 3.5); }
  return { T, d, rL, rR, grade, m };
}
const TEND = [0, 8, 4.5, 4.2, 6], V0 = [0, 11.22706, 0, 9, 1], W0 = [0, 40.392, 0, 31.25, 3.4722];

class Car {
  // o: { v0 start speed m/s, ediff, tv (yaw control), speed: t => target speed m/s, fault: { t, protect } = left inverter fails }
  constructor(sc = 0, tcs = 1, o = {}) {
    this.o = Object.assign({ ediff: true, tv: true }, o); this.sp = [0, 0]; this.trip = false; this.dead = false; this.X = 0; this.Y = 0; this.psi = 0; this.lam = 0.10;
    this.x = [V0[sc], 0, 0, W0[sc], W0[sc], sc === 1 ? 4.085 : 0, 0]; this.tcs = tcs; this.n = 0;
    this.wF = [V0[sc] / P.rw, V0[sc] / P.rw]; this.iq = [0, 0]; this.iqr = [0, 0]; this.Ff = 0; this.mu = 0.9; this.vb = VOC; this.I = 0;
    this.tv = { x: 0, rf: 0, ks: 1 }; this.sl = { x: [0, 0], act: [0, 0], sgn: [1, 1], used: [0, 0], est: [0.9, 0.9] };
    this.slip = [0, 0]; this.Ths = [0, 0]; this.u = [0, 0]; this.v = V0[sc]; this.Te = [0, 0]; this.Pout = 0;
    if (o.v0 != null) { this.x[0] = o.v0; this.x[3] = this.x[4] = (o.w0 != null ? o.w0 : o.v0 / P.rw); this.wF = [o.v0 / P.rw, o.v0 / P.rw]; this.v = o.v0; }
  }
  get t() { return this.n * H; }
  control(q) {
    const { T: Td, d } = q, x = this.x, r = x[2], w = [x[3], x[4]], dt = 1e-3;
    // e_differential
    const Tn = Math.tan(d), kf = 0.5 * P.tf * Tn / P.L, k = 0.5 * P.tr * Tn / P.L;
    const v = 0.5 * P.rw * (this.wF[0] / Math.hypot(1 - kf, Tn) + this.wF[1] / Math.hypot(1 + kf, Tn)), u = this.o.ediff ? [v * (1 - k), v * (1 + k)] : [v, v];
    // torque_vectoring + stability cut
    const c = this.tv, rl = 0.85 * this.mu * P.g / Math.max(v, 1); c.rf += dt / 0.05 * (clamp(v * Tn / P.L, -rl, rl) - c.rf);
    let dT = 0;
    if (v < 2 || !this.o.tv || this.o.speed) c.x = 0; else { let e = c.rf - r; e -= clamp(e, -0.02, 0.02); c.x = clamp(c.x + 400 * e * dt - c.x * dt, -10, 10); dT = clamp(100 * e + c.x, -10, 10); }
    const kn = Td > 0 && v > 2 && this.o.tv && !this.o.speed ? clamp(1 - 16 * (Math.abs(r) - Math.abs(c.rf) - 0.03), 0, 1) : 1;
    c.ks = kn < c.ks ? kn : c.ks + dt / 0.3 * (kn - c.ks);
    let T = [c.ks * Td - dT, c.ks * Td + dT];
    if (this.o.speed) {                                                              // speed mode (6 m turn test): one speed PI per wheel
      const vc = this.o.speed(this.t), rf = this.o.ediff ? [vc * (1 - k), vc * (1 + k)] : [vc, vc], J = (P.Jeq + 0.5 * P.m * P.rw ** 2) / (P.G * P.eta), Kp = 10 * J, Ki = 25 * J;
      T = [0, 1].map(i => { const e = rf[i] / P.rw - w[i], Tu = Kp * e + this.sp[i], Ts = clamp(Tu, -P.Tmax, P.Tmax); this.sp[i] += dt * Ki * (e + (Ts - Tu) / Kp); return Ts; });
    }
    // torque_limits
    const wm = [P.G * w[0], P.G * w[1]], vb = this.vb;
    for (let i = 0; i < 2; i++) {
      const rpm = Math.abs(wm[i]) * 60 / (2 * Math.PI), cap = P.Tmax * clamp((6000 - rpm) / 500, 0, 1), we = 4 * Math.abs(wm[i]);
      const qq = RS * RS + (we * LQ) ** 2, bb = RS * we * PSI, D = bb * bb + qq * ((0.98 * vb) ** 2 / 3 - (we * PSI) ** 2);
      let dr = 0, br = 0; if (D > 0) { dr = P.Kt * Math.max(Math.sqrt(D) - bb, 0) / qq; br = P.Kt * (Math.sqrt(D) + bb) / qq; }
      T[i] = Math.max(Math.min(T[i], cap, dr), -Math.min(P.Treg, br));
      if (T[i] < 0) T[i] *= clamp((v - 0.5) / 1.5, 0, 1) * clamp(wm[i] / 10.47, 0, 1);
    }
    const Pm = T[0] * wm[0] + T[1] * wm[1];
    if (Pm > 150 * vb) T = T.map(z => z * 150 * vb / Pm); else if (Pm < -100 * vb) T = T.map(z => -z * 100 * vb / Pm);
    this.Ff = Td < 0 && !this.o.speed ? Math.max(0, -2 * Td + Math.min(T[0], 0) + Math.min(T[1], 0)) * P.G / (P.eta * P.rw) : 0;
    // slip_controller (PI limiter per wheel)
    const s = this.sl, kp = 100 * P.Jeq / (P.G * P.eta), ki = 2500 * P.Jeq / (P.G * P.eta), vmin = 0.5;
    const corner = Math.min(v * v * Math.abs(Tn) / P.L / 1.5, 1), grippy = clamp((Math.min(s.used[0], s.used[1]) - 0.3) / 0.3, 0, 1);
    let lam = 0.10 - 0.07 * corner * (1 - grippy); if (Td > 0) lam *= c.ks;
    this.lam = lam;
    if (this.tcs === 2) for (let i = 0; i < 2; i++) {                                 // threshold control: cut above 0.15, restore below 0.08
      const sg = T[i] < 0 ? -1 : 1, vw = w[i] * P.rw, sl = sg * (vw - u[i]) / Math.max(Math.abs(vw), Math.abs(u[i]), vmin);
      if (sl > 0.15) s.act[i] = 1; else if (sl < 0.08) s.act[i] = 0;
      if (s.act[i]) T[i] = 0;
    } else if (this.tcs) for (let i = 0; i < 2; i++) {
      const sg = T[i] < 0 ? -1 : 1; if (sg !== s.sgn[i]) { s.act[i] = 0; s.sgn[i] = sg; }
      const e = sg > 0 ? Math.max(u[i] / (1 - lam), u[i] + lam * vmin) / P.rw - w[i] : w[i] - Math.min(u[i] * (1 - lam), u[i] - lam * vmin) / P.rw, M = Math.abs(T[i]);
      if (!s.act[i] && e < 0 && M > 0) { s.act[i] = 1; s.x[i] = M; }
      if (s.act[i]) { s.x[i] = clamp(s.x[i] + ki * e * dt, 0, M); T[i] = sg * clamp(s.x[i] + kp * e, 0, M); if (s.x[i] >= M && e > 0) s.act[i] = 0; }
    } else s.act = [0, 0];
    if (s.act[0] || s.act[1]) { const hi = Math.min(Math.abs(T[0]), Math.abs(T[1])) + 6; T = T.map(z => clamp(z, -hi, hi)); }
    const kmu = P.G * P.eta / (P.rw * 0.5 * P.m * P.g * 0.6);
    for (let i = 0; i < 2; i++) {
      const now = Math.abs(T[i]) * kmu; s.used[i] += dt / 0.1 * (now - s.used[i]);
      if (s.act[i]) { if (c.ks > 0.9) s.est[i] += dt / 0.1 * (Math.hypot(now, v * r / P.g) - s.est[i]); } else s.est[i] += dt / 0.5 * (0.9 - s.est[i]);
    }
    this.mu = (s.est[0] + s.est[1]) / 2; this.iqr = T.map(z => clamp(z / P.Kt, -P.Imax, P.Imax)); this.v = v; this.u = u;
  }
  step(q) {
    if (this.n % NC === 0) this.control(q);
    const lag = H * 2 * Math.PI * 800, x = this.x, { d, rL, rR, grade, m } = q, ft = this.o.fault;
    if (ft && this.t >= ft.t) { this.dead = true; if (ft.protect && this.t >= ft.t + 0.01) this.trip = true; }   // found within 10 ms, then both motors off
    if (this.dead) this.iqr[0] = 0; if (this.trip) this.iqr = [0, 0];
    let pe = 0;
    for (let i = 0; i < 2; i++) { this.iq[i] += lag * (this.iqr[i] - this.iq[i]); this.Te[i] = P.Kt * this.iq[i]; pe += this.Te[i] * P.G * x[3 + i] + 1.5 * RS * this.iq[i] ** 2; }
    this.I = (VOC - Math.sqrt(Math.max(VOC * VOC - 4 * RPACK * pe, 0))) / (2 * RPACK); this.vb = VOC - RPACK * this.I;
    // vehicle_tyres
    const [vx, vy, r, wl, wr, axf, ayf] = x, w = [wl, wr], Iz = P.Iz * m / P.m, cg = Math.cos(grade), sg = Math.sin(grade), road = [rL, rR], side = [-1, 1];
    const Nf = m * (P.g * cg * P.b - axf * P.h) / P.L, Nr = m * (P.g * cg * P.a + axf * P.h) / P.L;
    const dNf = m * ayf * P.h * P.b / (P.L * P.tf), dNr = m * ayf * P.h * P.a / (P.L * P.tr), Tn = Math.tan(d);
    const df = [Math.atan(P.L * Tn / (P.L - 0.5 * P.tf * Tn)), Math.atan(P.L * Tn / (P.L + 0.5 * P.tf * Tn))], F = [0, 0]; let grip = 0;
    for (let i = 0; i < 2; i++) {
      const N = Math.max(0.5 * Nf + side[i] * dNf, 0), bx = vx + side[i] * r * P.tf / 2, by = vy + r * P.a, c = Math.cos(df[i]), s = Math.sin(df[i]), ux = c * bx + s * by, uy = -s * bx + c * by;
      F[i] = tyre(0, -uy / Math.max(Math.abs(ux), 0.3), N, road[i])[1]; this.wF[i] = ux / P.rw; grip += MUMAX[road[i]] * N;
    }
    const Fb = Math.min(this.Ff, grip), fc = Math.sqrt(Math.max(0, 1 - (Fb / Math.max(grip, 1)) ** 2)); F[0] *= fc; F[1] *= fc;
    const Fx = [0, 0], Fy = [0, 0], dw = [0, 0]; this.Pout = 0;
    for (let i = 0; i < 2; i++) {
      const N = Math.max(0.5 * Nr + side[i] * dNr, 0), ux = vx + side[i] * r * P.tr / 2, uy = vy - r * P.b, den = Math.max(Math.abs(w[i] * P.rw), Math.abs(ux), 0.3);
      this.slip[i] = (w[i] * P.rw - ux) / den; [Fx[i], Fy[i]] = tyre(this.slip[i], -uy / den, N, road[i]);
      const Ts = this.Te[i] - P.Bl * P.G * w[i], Tw = Ts * w[i] >= 0 ? P.G * Ts * P.eta : P.G * Ts / P.eta; this.Pout += Ts * P.G * w[i];
      dw[i] = (Tw - P.rw * Fx[i]) / P.Jeq; this.Ths[i] = P.rw * Fx[i] + P.Jw * dw[i];
    }
    const Fres = 0.5 * P.rho * P.CdA * vx * Math.abs(vx) + (P.Crr * m * P.g * cg + Fb) * Math.tanh(vx / 0.01);
    const s0 = Math.sin(df[0]), s1 = Math.sin(df[1]), c0 = Math.cos(df[0]), c1 = Math.cos(df[1]);
    const SX = Fx[0] + Fx[1] - s0 * F[0] - s1 * F[1], SY = Fy[0] + Fy[1] + c0 * F[0] + c1 * F[1];
    const Mz = P.a * (c0 * F[0] + c1 * F[1]) - P.b * (Fy[0] + Fy[1]) + P.tr / 2 * (Fx[1] - Fx[0]) + P.tf / 2 * (s0 * F[0] - s1 * F[1]);
    this.X += H * (vx * Math.cos(this.psi) - vy * Math.sin(this.psi)); this.Y += H * (vx * Math.sin(this.psi) + vy * Math.cos(this.psi)); this.psi += H * r;
    x[0] += H * (SX - Fres - m * P.g * sg + m * r * vy) / (m + 2 * P.Jw / P.rw ** 2); x[1] += H * (SY / m - r * vx); x[2] += H * Mz / Iz; x[3] += H * dw[0]; x[4] += H * dw[1];
    x[5] += H * ((SX - Fres) / m - axf) / 0.05; x[6] += H * (SY / m - ayf) / 0.05; this.n++;
  }
  vph(i) { const we = 4 * P.G * this.x[3 + i]; return Math.hypot(we * LQ * this.iq[i], RS * this.iq[i] + we * PSI); }   // phase voltage amplitude, V
  sample(q) {
    return { t: this.t, sL: this.slip[0], sR: this.slip[1], TL: this.Te[0], TR: this.Te[1], Td: q.T, v: this.x[0] * 3.6, wL: this.x[3] * P.rw * 3.6, wR: this.x[4] * P.rw * 3.6,
      I: this.I, V: this.vb, d: q.d, rL: q.rL, rR: q.rR, aL: this.sl.act[0], aR: this.sl.act[1], r: this.x[2], tv: (this.iqr[1] - this.iqr[0]) * P.Kt, hs: Math.max(Math.abs(this.Ths[0]), Math.abs(this.Ths[1])),
      uL: this.u[0] * 3.6, uR: this.u[1] * 3.6, nL: P.G * this.x[3] * 30 / Math.PI, nR: P.G * this.x[4] * 30 / Math.PI, iL: Math.abs(this.iq[0]), iR: Math.abs(this.iq[1]), vL: this.vph(0), vR: this.vph(1),
      Pin: this.vb * this.I / 1000, Pout: this.Pout / 1000, lam: this.lam, ks: this.tv.ks, rref: this.tv.rf, X: this.X, Y: this.Y, psi: this.psi, trip: this.trip ? 1 : 0 };
  }
}
function tyre(sx, sy, N, road) {
  const c = BURCK[road]; sy *= 0.6; const s = Math.hypot(sx, sy); if (s <= 1e-9) return [0, 0];
  const s1 = Math.min(s, 1), F = N * (c[0] * (1 - Math.exp(-c[1] * s1)) - c[2] * s1); return [F * sx / s, F * sy / s];
}
// runs a car for tEnd seconds; q(t) gives the inputs. Returns samples every 10 ms (S), the largest slip (peak), the largest half-shaft torque
// (hs, N·m), the largest battery current (Imax, A), the end speed (vEnd, m/s) and the battery energy used (E, kJ).
// Slip counts for the peak only while the car or the wheel is faster than vPeak (m/s): near standstill the ratio means nothing.
function test(car, q, tEnd, vPeak = 0) {
  const N = Math.round(tEnd / H), S = []; let pk = 0, hs = 0, Imax = 0, E = 0;
  for (let n = 0; n <= N; n++) {
    const i = q(n * H); car.step(i); E += car.vb * car.I * H;
    if (n * H > 0.02) {
      for (let k = 0; k < 2; k++) if (Math.abs(car.slip[k]) > Math.abs(pk) && Math.max(Math.abs(car.x[0]), Math.abs(car.x[3 + k] * P.rw)) >= vPeak) pk = car.slip[k];
      hs = Math.max(hs, Math.abs(car.Ths[0]), Math.abs(car.Ths[1])); Imax = Math.max(Imax, car.I);
    }
    if (n % 80 === 0) S.push(car.sample(i));
  }
  return { S, peak: pk, hs, Imax, vEnd: car.x[0], E: E / 1000, tEnd };
}
// one of the four mandatory scenarios (sc 1 to 4). tcs 1 = PI slip control, 2 = threshold control, 0 = off
function run(sc, tcs) { return { sc, tcs, ...test(new Car(sc, tcs), t => driver(t, sc), TEND[sc]) }; }
// extra tests on snow, not in the Simulink model's scenario list
const EXTRAS = {
  snowStart: { name: "Snow start", v0: 0, tEnd: 4, q: () => ({ T: 35, d: 0, rL: 3, rR: 3, grade: 0, m: 375 }) },
  snowCorner: { name: "Snow corner", v0: 6, tEnd: 4, q: t => ({ T: t < 0.5 ? 0 : 35, d: Math.atan(P.L / 20) * trapez(t, 0, 0.4, 9, 10), rL: 3, rR: 3, grade: 0, m: 375 }) },
};
function runExtra(key, tcs) { const x = EXTRAS[key]; return { key, tcs, ...test(new Car(0, tcs, { v0: x.v0 }), x.q, x.tEnd, 1) }; }
// 6 m turn at 4 m/s, both wheels under speed control. ediff true: Ackermann speeds; false: the same speed for both wheels
function runTurn(ediff) {
  const car = new Car(0, 0, { v0: 0, ediff, speed: t => 4 * Math.min(t / 1.5, 1) }), D = Math.atan(P.L / 6);
  return test(car, t => ({ T: 0, d: D * trapez(t, 2, 2.6, 6, 6.5), rL: 1, rR: 1, grade: 0, m: 375 }), 6);
}
// the left inverter fails at 0.5 s, in a 30 m left turn at full torque. mode: "none" (no fault), "detected" (both motors off within 10 ms),
// "unprotected" (nothing reacts), "yaw" (not detected, but the yaw control works)
function runFault(mode) {
  const car = new Car(0, 1, { v0: 8, tv: mode !== "unprotected", fault: mode === "none" ? null : { t: 0.5, protect: mode === "detected" } }), D = Math.atan(P.L / 30);
  return test(car, t => ({ T: 35, d: D * trapez(t, 0.05, 0.4, 2.4, 3), rL: 1, rR: 1, grade: 0, m: 375 }), 2.4);
}
// road load and the motor torque it needs. v km/h, grade %, mass kg, acc m/s^2 (all 0 or more). Forces in N, torque in N·m per motor, power in kW
function forces({ v = 0, grade = 0, mass = 375, acc = 0 }) {
  const u = v / 3.6, al = Math.atan(grade / 100), wm = P.G * u / P.rw;
  const aero = 0.5 * P.rho * P.CdA * u * u, roll = v > 0 || acc > 0 ? P.Crr * mass * P.g * Math.cos(al) : 0, slope = mass * P.g * Math.sin(al), inertia = (mass + 2 * (P.Jw + P.Jeq) / P.rw ** 2) * acc;
  const total = aero + roll + slope + inertia, torque = total * P.rw / (2 * P.G * P.eta) + P.Bl * wm;
  return { aero, roll, slope, inertia, total, torque, rpm: wm * 30 / Math.PI, power: 2 * torque * wm / 1000 };
}
// Ackermann speeds for a turn of radius R (m, left turn) at v km/h: steering and front wheel angles in degrees, wheel speeds in km/h, motor speeds in rpm
function ackermann({ v = 0, R = 6 }) {
  const Tn = P.L / R, k = 0.5 * P.tr / R, deg = 180 / Math.PI, inner = v * (1 - k), outer = v * (1 + k), rpm = u => P.G * u / 3.6 / P.rw * 30 / Math.PI;
  return { delta: Math.atan(Tn) * deg, frontInner: Math.atan(P.L / (R - P.tf / 2)) * deg, frontOuter: Math.atan(P.L / (R + P.tf / 2)) * deg, inner, outer, ratio: (1 + k) / (1 - k), rpmInner: rpm(inner), rpmOuter: rpm(outer), yaw: v / 3.6 / R };
}
const mu = (road, slip) => { const c = BURCK[road], s = Math.min(Math.abs(slip), 1); return c[0] * (1 - Math.exp(-c[1] * s)) - c[2] * s; };   // friction of a road (1 to 4) at a slip
// high-voltage start-up check: isolation in kilo-ohm, charger plugged in or not. Returns { ready, steps: [{ t, ok, text }] }
function startup({ riso = 2000, plugged = false } = {}) {
  const need = 0.5 * 401.5, steps = [];
  steps.push(riso >= need ? { t: 0.1, ok: true, text: `Isolation ${Math.round(riso)} k\u03a9, needs ${Math.round(need)} k\u03a9 or more` } : { t: 0.1, ok: false, text: `Isolation ${Math.round(riso)} k\u03a9 is below ${Math.round(need)} k\u03a9: contactors stay open` });
  if (riso < need) return { ready: false, steps };
  steps.push(plugged ? { t: 0.1, ok: false, text: "Charger plugged in: driving is blocked" } : { t: 0.1, ok: true, text: "No charger plugged in" });
  if (plugged) return { ready: false, steps };
  steps.push({ t: 0.1, ok: true, text: "Pre-charge through 500 \u03a9" }, { t: 1.27, ok: true, text: "Bus at 98 % of the battery: main contactor closes, ready to drive" });
  return { ready: true, steps };
}
const api = { Car, run, runExtra, EXTRAS, runTurn, runFault, forces, ackermann, mu, startup, driver, ROADS, MUMAX, TEND, H, P };
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TractionSim = api;
})(typeof window !== "undefined" ? window : globalThis);
