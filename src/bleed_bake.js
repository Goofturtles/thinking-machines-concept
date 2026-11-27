// The dye's liquid for the chapters' divisions (src/bleed.js), baked once in a worker with a fixed seed, so every
// machine plays the same frames. A dense, dyed liquid (the chapter's colour) lies on a clear one (the paper): gravity
// turns the flat interface into falling plumes with rolled heads and rising tongues of the clear liquid
// (Rayleigh-Taylor, 2D, Boussinesq). The clear liquid is stratified below the interface (denser the deeper), so the
// dye's plumes reach a level where they weigh no more than it, flatten and spread there, and come to rest on their own
// above whatever lies below; the clear tongues rise into the colour unhindered. Periodic across, walls above and below.
//   bake({ nx, ny, vf, at: [steps of the kept frames] (or frames, every, from), seed, edge, ... }, onFrame(k, c, d))
//     nx, ny: the dye's grid (cells); vf: dye cells per velocity cell (the flow is resolved at 1/vf of the dye, the dye
//     carried at full resolution with error-corrected advection, so it keeps threads finer than the flow)
//     frames kept from step `from`, every `every` steps (always whole steps: the liquid's time between kept frames is even)
//     onFrame(k, c: Uint8Array nx*ny (0 clear .. 255 full colour, row 0 at the top), d: Int8Array (nx/vf)*(ny/vf)*2:
//       how far the liquid moves over the next `every` steps at each velocity cell, in dye cells x DSCALE, x then y)
// In a worker it answers { cfg } messages with { k, c, d } per kept frame (buffers handed over) and { done, ms }.
'use strict';
const DSCALE = 12;      // (displacements stored as int8 in 1/12 dye cells: up to +-10.6 cells between kept frames)

function bake(o, onFrame) {
  const NX = o.nx, NY = o.ny, VF = o.vf || 4, GX = NX / VF, GY = NY / VF, N = GX * GY, ND = NX * NY;
  let seed = (o.seed >>> 0) || 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => { const a = Math.max(1e-9, rnd()), b = rnd(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); };
  let u = new Float32Array(N), v = new Float32Array(N), u2 = new Float32Array(N), v2 = new Float32Array(N);
  const p = new Float32Array(N), div = new Float32Array(N), w = new Float32Array(N), rho = new Float32Array(N);
  let S = new Float32Array(N), S2 = new Float32Array(N);                    // the clear liquid's stratification (its extra weight)
  let c = new Float32Array(ND), c2 = new Float32Array(ND);
  const cf = new Float32Array(ND), ud = new Float32Array(ND), vd = new Float32Array(ND);
  const du = new Float32Array(N), dv = new Float32Array(N);                // the displacement gathered over a kept interval
  const L = new Int32Array(GX), R = new Int32Array(GX);
  for (let i = 0; i < GX; i++) { L[i] = (i - 1 + GX) % GX; R[i] = (i + 1) % GX; }
  const ru = new Float32Array(GX), rv = new Float32Array(GX), X0 = new Int32Array(NX), X1 = new Int32Array(NX), TX = new Float32Array(NX);
  for (let i = 0; i < NX; i++) { const x = (i + 0.5) / VF - 0.5, f = Math.floor(x); X0[i] = ((f % GX) + GX) % GX; X1[i] = (X0[i] + 1) % GX; TX[i] = x - f; }

  // the interface: at o.edge (0..1 from the top), disturbed broadband (every wavelength from a few cells to the whole
  // width, random amplitudes and phases), as a real one is by the pour, the table and the air; never one mode
  const modes = [];
  const kMax = Math.floor(NX / (o.minWave || 10));
  for (let k = 1; k <= kMax; k++) {
    const a = gauss() * Math.pow(k, -(o.slope || 0.85));
    modes.push([k, 2 * Math.PI * rnd(), a]);
  }
  let rms = 0;
  const hx = new Float32Array(NX);
  for (let i = 0; i < NX; i++) { let s = 0; const x = (i + 0.5) / NX; for (const [k, ph, a] of modes) s += a * Math.sin(2 * Math.PI * k * x + ph); hx[i] = s; rms += s * s; }
  rms = Math.sqrt(rms / NX) || 1;
  // (and unevenly along the edge: an envelope of a few broad lobes, so the plumes set off here before there, every
  // size at its own moment, and never as a row)
  const env = new Float32Array(NX), lobes = [];
  for (let k = 1; k <= 4; k++) lobes.push([k, 2 * Math.PI * rnd(), gauss() / k]);
  for (let i = 0; i < NX; i++) { let s = 0; const x = (i + 0.5) / NX; for (const [k, ph, a] of lobes) s += a * Math.sin(2 * Math.PI * k * x + ph); env[i] = s; }
  let eLo = Infinity, eHi = -Infinity;
  for (let i = 0; i < NX; i++) { eLo = Math.min(eLo, env[i]); eHi = Math.max(eHi, env[i]); }
  const eMin = o.envMin === undefined ? 1 : o.envMin;
  const ePow = o.envPow || 1;
  for (let i = 0; i < NX; i++) env[i] = eMin + (1 - eMin) * Math.pow((env[i] - eLo) / Math.max(1e-6, eHi - eLo), ePow) * 1.6;
  const yi = o.edge * NY, amp = (o.amp || 3) / rms;                         // (amp: the disturbance's rms height, dye cells)
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const d = (j + 0.5) - (yi + amp * env[i] * hx[i]);
    c[j * NX + i] = Math.min(1, Math.max(0, 0.5 - d / (o.soft || 2.5)));
  }
  // the stratification (rows as shares of the height from the top): the clear liquid heavier the deeper, from sC to sD
  // (its full extra weight sBot there and below), so the dye's plumes come to rest where it weighs as much as they do;
  // and the dyed liquid lighter the higher, from sA up to sB (sTop less there and above), so the clear tongues do too
  const yA = (o.sA || 0) * GY, yB = (o.sB || 0) * GY, yC = (o.sC === undefined ? 1 : o.sC) * GY, yD = (o.sD === undefined ? 1 : o.sD) * GY;
  for (let j = 0; j < GY; j++) {
    const y = j + 0.5;
    let s = 0;
    if (y > yC) s = (o.sBot || 0) * Math.min(1, (y - yC) / Math.max(1e-3, yD - yC));
    if (y < yA) s = -(o.sTop || 0) * Math.min(1, (yA - y) / Math.max(1e-3, yA - yB));
    for (let i = 0; i < GX; i++) S[j * GX + i] = s;
  }
  for (let q = 0; q < N; q++) { u[q] = (o.stir || 0.002) * gauss(); v[q] = (o.stir || 0.002) * gauss(); }

  const G = o.gravity || 0.1, DT = o.dt || 1, EPS = o.vort || 0.05, NU = o.visc || 0.02, ITER = o.iter || 18, OM = o.sor || 1.7;
  // bilinear sample of a velocity-grid field at (x, y) in velocity cells (centres at +0.5), periodic across, clamped
  const sampV = (f, x, y) => {
    x -= 0.5; y -= 0.5;
    if (y < 0) y = 0; else if (y > GY - 1) y = GY - 1;
    let x0 = Math.floor(x); const tx = x - x0; let y0 = Math.floor(y); const ty = y - y0;
    if (y0 >= GY - 1) y0 = GY - 2;
    x0 %= GX; if (x0 < 0) x0 += GX;
    const x1 = x0 + 1 === GX ? 0 : x0 + 1, a = y0 * GX, b = a + GX;
    return (f[a + x0] * (1 - tx) + f[a + x1] * tx) * (1 - (y - y0)) + (f[b + x0] * (1 - tx) + f[b + x1] * tx) * (y - y0);
  };
  const step = (gather) => {
    // advect the velocity (semi-Lagrangian)
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const q = j * GX + i, x = i + 0.5 - DT * u[q], y = j + 0.5 - DT * v[q];
      u2[q] = sampV(u, x, y); v2[q] = sampV(v, x, y);
      S2[q] = sampV(S, x, y);
    }
    [u, u2] = [u2, u]; [v, v2] = [v2, v]; [S, S2] = [S2, S];
    // buoyancy: the dye's weight (its VF x VF cells per velocity cell) and the stratification's, from each row's mean,
    // so a level weight (the hydrostatic part) moves nothing
    for (let j = 0; j < GY; j++) {
      let mean = 0;
      for (let i = 0; i < GX; i++) {
        let s = 0;
        for (let b = 0; b < VF; b++) { const r = (j * VF + b) * NX + i * VF; for (let a = 0; a < VF; a++) s += c[r + a]; }
        const q = j * GX + i, d = s / (VF * VF) + S[q];
        rho[q] = d; mean += d;
      }
      mean /= GX;
      for (let i = 0; i < GX; i++) { const q = j * GX + i; v[q] += DT * G * (rho[q] - mean); }
    }
    // the liquid's own viscosity (and what keeps the grid's smallest waves from growing first)
    if (NU > 0) {
      for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
        const q = j * GX + i, l = j * GX + L[i], r = j * GX + R[i], t = j > 0 ? q - GX : q, b = j < GY - 1 ? q + GX : q;
        u2[q] = u[q] + NU * (u[l] + u[r] + u[t] + u[b] - 4 * u[q]);
        v2[q] = v[q] + NU * (v[l] + v[r] + v[t] + v[b] - 4 * v[q]);
      }
      [u, u2] = [u2, u]; [v, v2] = [v2, v];
    }
    // a little vorticity confinement (the curls the grid smears, given back; kept low: high, it makes a row of scrolls)
    if (EPS > 0) {
      for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
        const q = j * GX + i, l = j * GX + L[i], r = j * GX + R[i], t = j > 0 ? q - GX : q, b = j < GY - 1 ? q + GX : q;
        w[q] = 0.5 * (v[r] - v[l]) - 0.5 * (u[b] - u[t]);
      }
      for (let j = 1; j < GY - 1; j++) for (let i = 0; i < GX; i++) {
        const q = j * GX + i, l = j * GX + L[i], r = j * GX + R[i];
        let gx = 0.5 * (Math.abs(w[r]) - Math.abs(w[l])), gy = 0.5 * (Math.abs(w[q + GX]) - Math.abs(w[q - GX]));
        const m = Math.hypot(gx, gy) + 1e-6; gx /= m; gy /= m;
        u[q] += DT * EPS * gy * w[q];
        v[q] -= DT * EPS * gx * w[q];
      }
    }
    for (let i = 0; i < GX; i++) { v[i] = 0; v[(GY - 1) * GX + i] = 0; }
    // incompressible: divergence, pressure by over-relaxed Gauss-Seidel (red, then black), its gradient taken away
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const q = j * GX + i, vt = j > 0 ? v[q - GX] : -v[q], vb = j < GY - 1 ? v[q + GX] : -v[q];
      div[q] = 0.5 * (u[j * GX + R[i]] - u[j * GX + L[i]] + vb - vt);
    }
    p.fill(0);
    for (let it = 0; it < ITER; it++) for (let par = 0; par < 2; par++) for (let j = 0; j < GY; j++) {
      for (let i = (j + par) & 1; i < GX; i += 2) {
        const q = j * GX + i, pt = j > 0 ? p[q - GX] : p[q], pb = j < GY - 1 ? p[q + GX] : p[q];
        const g = (p[j * GX + L[i]] + p[j * GX + R[i]] + pt + pb - div[q]) * 0.25;
        p[q] += OM * (g - p[q]);
      }
    }
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const q = j * GX + i, pt = j > 0 ? p[q - GX] : p[q], pb = j < GY - 1 ? p[q + GX] : p[q];
      u[q] -= 0.5 * (p[j * GX + R[i]] - p[j * GX + L[i]]);
      v[q] -= 0.5 * (pb - pt);
    }
    for (let i = 0; i < GX; i++) { v[i] = 0; v[(GY - 1) * GX + i] = 0; }
    if (gather) for (let q = 0; q < N; q++) { du[q] += DT * u[q] * VF; dv[q] += DT * v[q] * VF; }
    // the dye, at VF times the flow's resolution: back-and-forth error correction (it keeps its threads), held within
    // the range of the cells its path came from (no new extremes)
    // (the flow at each dye cell: for each dye row the two rows of the flow it lies between, blended once, then along
    // the row with the same few weights over and over)
    for (let j = 0; j < NY; j++) {
      let y = (j + 0.5) / VF - 0.5;
      if (y < 0) y = 0; else if (y > GY - 1) y = GY - 1;
      let y0 = Math.floor(y); if (y0 >= GY - 1) y0 = GY - 2;
      const ty = y - y0, a = y0 * GX, b = a + GX, k = DT * VF, r0 = j * NX;
      for (let i = 0; i < GX; i++) { ru[i] = k * (u[a + i] * (1 - ty) + u[b + i] * ty); rv[i] = k * (v[a + i] * (1 - ty) + v[b + i] * ty); }
      for (let i = 0; i < NX; i++) { const i0 = X0[i], i1 = X1[i], t = TX[i]; ud[r0 + i] = ru[i0] * (1 - t) + ru[i1] * t; vd[r0 + i] = rv[i0] * (1 - t) + rv[i1] * t; }
    }
    const sampD = (f, x, y) => {
      x -= 0.5; y -= 0.5;
      if (y < 0) y = 0; else if (y > NY - 1) y = NY - 1;
      let x0 = Math.floor(x); const tx = x - x0; let y0 = Math.floor(y);
      if (y0 >= NY - 1) y0 = NY - 2;
      const ty = y - y0;
      x0 %= NX; if (x0 < 0) x0 += NX;
      const x1 = x0 + 1 === NX ? 0 : x0 + 1, a = y0 * NX, b = a + NX;
      return (f[a + x0] * (1 - tx) + f[a + x1] * tx) * (1 - ty) + (f[b + x0] * (1 - tx) + f[b + x1] * tx) * ty;
    };
    for (let q = 0, j = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) cf[q] = sampD(c, i + 0.5 - ud[q], j + 0.5 - vd[q]);
    for (let q = 0, j = 0; j < NY; j++) for (let i = 0; i < NX; i++, q++) {
      const x = i + 0.5 - ud[q], y = j + 0.5 - vd[q];
      const back = sampD(cf, i + 0.5 + ud[q], j + 0.5 + vd[q]);
      let val = cf[q] + 0.5 * (c[q] - back);
      let xx = Math.floor(x - 0.5); xx %= NX; if (xx < 0) xx += NX;
      let yy = Math.floor(y - 0.5); if (yy < 0) yy = 0; else if (yy > NY - 2) yy = NY - 2;
      const x1 = xx + 1 === NX ? 0 : xx + 1, a = yy * NX, b = a + NX;
      const n0 = c[a + xx], n1 = c[a + x1], n2 = c[b + xx], n3 = c[b + x1];
      const lo = Math.min(n0, n1, n2, n3), hi = Math.max(n0, n1, n2, n3);
      c2[q] = val < lo ? lo : val > hi ? hi : val;
    }
    [c, c2] = [c2, c];
    // the reservoirs: the colour whole at the top, the clear liquid clear at the foot
    for (let j = 0; j < 2; j++) for (let i = 0; i < NX; i++) { c[j * NX + i] = 1; c[(NY - 1 - j) * NX + i] = 0; }
  };
  // the kept frames: at the steps listed in o.at (a dome's calm start every 4 steps, then the dye front every 3), or
  // evenly (o.frames from o.from every o.every)
  const AT = o.at || Array.from({ length: o.frames }, (_, k) => (o.from || 0) + k * (o.every || 2)), K = AT.length;
  const outC = () => { const b = new Uint8Array(ND); for (let q = 0; q < ND; q++) { const x = c[q]; b[q] = x <= 0 ? 0 : x >= 1 ? 255 : Math.round(255 * x); } return b; };
  const outD = () => {
    const b = new Int8Array(N * 2);
    for (let q = 0; q < N; q++) {
      b[2 * q] = Math.max(-127, Math.min(127, Math.round(du[q] * DSCALE)));
      b[2 * q + 1] = Math.max(-127, Math.min(127, Math.round(dv[q] * DSCALE)));
    }
    return b;
  };
  let n = 0;
  while (n < AT[0]) { step(false); n++; }
  for (let k = 0; k < K; k++) {
    const cNow = outC();
    du.fill(0); dv.fill(0);
    if (k < K - 1) while (n < AT[k + 1]) { step(true); n++; }
    onFrame(k, cNow, outD());
  }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { bake, DSCALE };
else if (typeof self !== 'undefined' && typeof postMessage === 'function') {
  self.onmessage = e => {
    const t0 = Date.now();
    bake(e.data.cfg, (k, c, d) => postMessage({ k, c, d }, [c.buffer, d.buffer]));
    postMessage({ done: true, ms: Date.now() - t0 });
  };
}
