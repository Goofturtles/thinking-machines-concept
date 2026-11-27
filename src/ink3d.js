// The ink between the mission and the chapters (site.js), drawn live in 3D as the page is scrolled, never a film. Its
// frame is the whole window throughout and the camera holds still: nothing zooms, only the ink moves. A small drop of
// red ink falls in from above the window's top, slows, and rolls up into a cap, a tipped vortex ring that goes unstable
// and lets down legs of pink threads; out of the cap the cloud billows and spreads in place, wider and lower, its rim
// and its foot thinning into lighter, translucent veils as real ink's do, until it lies across much of the window, gone
// soft and ragged before any of the window's edges. Everything on screen is a function of p (no state stepped through
// time), so scrolling back up plays it backward, with one slow layer of time over it: at rest its billows go on churning
// a little, so it is never still. It plays while any of its frame is in the window, on past p = 1 as it is carried away
// (still spreading and thinning), and only once its frame is wholly out of the window does it stop and let go of what is
// quick to make again. API: new Ink3D(frame); prime(); update(p, band); idle().
//
// How it is drawn: one ray-march per pixel at 0.56 of the canvas's resolution, jittered by blue noise, its grain cleared
// by an edge-keeping pass and drawn up with a Catmull-Rom (sharp: it passes through the march's own pixels). The march
// goes through a density field of
//   - the cloud: three lopsided ellipsoids, blended, pushed out by inverted-Worley domes of three sizes (the cauliflower
//     lobes) looked up in a domain-warped material space that rides with the cloud and rolls about its vortex ring; the
//     lobes grow more slowly than the cloud, so new ones keep coming up at its rim;
//   - the drop: a teardrop that rolls up into a ring, in billows of its own, with legs of thin threads;
//   - threads under the cloud, and veils just off its surface (zero sheets of fbm), thin and translucent;
// lit as a red dye in water: Beer-Lambert extinction (red the least), a short march toward the key light for
// self-shadowing, diffuse light that carries the red deep into the ink (so its shadows stay a deep red, never black),
// and the water's own light, kept out of the creases. Laid over the page's paper as dye in water: the paper times the
// ink's coloured transmittance, plus the light the ink scatters, as premultiplied (paper * (c - lo), 1 - lo). Where
// there is no ink the canvas is clear, so there is no box; toward the window's edges the ink thins away along its own
// lobes, never at a ruled line.
//
// Its course runs in story seconds tau (p 0 to 1 is 0 to 7 s, and on to 9 s as it is carried away; the drop's fall and
// roll-up keep the reference footage's own timing), its measures in the window's units (its height is 2, y = 1 at its
// top, x = 0 at its middle).

const MARCH_RES = 0.56;             // the march's share of the canvas's resolution
const MAX_DPR = 1.5;
const N_MAIN = 128;                 // the billow noise (tiling)
const N_WARP = 32;                  // the warp field (tiling)
const N_BLUE = 64;                  // the blue noise (tiling)
const STEPS = 200;                  // most steps a ray may take (rays end early once the ink is opaque)
const TAU = 7;                      // p (0 to 1) runs the story's 7 seconds (the cloud goes on spreading: never frozen)
const DRIFT = 0.05;                 // the material's own age goes on at rest, this much a second (the course ages it 0.19 a story second)
const SWAY_T = 0.05;                // and its sway's phase, this much a second
const DRIFT_MS = 31;                // at rest it is drawn this often (the drift is a few pixels a second: never a step)
const FULL = [0, 1];                // the whole of the frame in the window (from its top, to its foot)
const YAW = -0.06;                  // the camera's turn about the ink, held
const DS = 0.72;                    // the drop's size, as its measures from the footage are scaled to the window
const PAPER_S = [244 / 255, 241 / 255, 234 / 255];
const lin = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const PAPER_L = PAPER_S.map(lin);
const LIGHT = (() => { const v = [-0.45, 0.8, 0.4], l = Math.hypot(...v); return v.map(x => x / l); })();      // toward the key: upper left
// NIGHT (night.css, SPEC.md): over the night page a dye that only takes light away is not seen.
// At night the ink is lit as the photographs of red ink in black water are (REFS 3a, lit from the side): one lamp above
// it, to the left and a little behind, so its lobes are modelled, their crowns lit and their creases deep; the red stays
// red all the way (#3d0001 in the thickest, #660002, #890001, #a50001, #c80120, and #e01831 on the brightest crowns,
// a slight crimson at the top, never pink or orange); the water round it stays the page, with no halo. Its colour is
// then laid over the page as light: premultiplied, the page's own grain kept wherever the ink lets it through.
// (Lit from behind, the photographs' other way, the thin veils glow coral and pink round the whole outline: tried, it
// reads as a halo round a flat dark mass, so the side light was kept.) The lamp lights the middle of the tank: toward
// the frame's edges its light falls away into the dark water, so where the frame cuts the cloud (a phone's narrow
// window, the frame carried off the top of the window) there is never a lit edge. Between day and night (the room's
// 0.6 s ease, main.js --dark) the light, the dye and the page under it go over together, frame by frame.
const NIGHT = {
  light: (() => { const v = [-0.45, 0.85, -0.25], l = Math.hypot(...v); return v.map(x => x / l); })(),      // toward the lamp: above the ink, to the left, a little behind
  key: 1.8,                    // the lamp's strength
  fill: 0.14,                  // the water's own light, all round (kept out of the creases: the cloud's base keeps its billows; its cores stay a deep red, never black)
  ktl: [1.8, 4.5, 4.2],        // the light's extinction on its way in: red too dies in thick ink, so its cores are dark
  alb: [0.985, 0.006, 0.02],   // the dye's albedo: a crimson red (the photographs' B/R up to .22 at the brightest, G all but none)
  ground: [14 / 255, 13 / 255, 12 / 255],      // the night page (sRGB), what the canvas is laid over
};
const toS = c => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
// The lamp's pool in a frame of this shape (width / height): [where its fall begins and ends (the radius of an oval of
// the frame's own shape, 1 at the middle of each edge), the oval's power (2 an ellipse; more, squarer), how far its edge
// follows the lobes] and [its fall with depth in the tank: from (the tank's y where it has gone) to (full light), and
// how much the water's light is kept out of the creases, red too (so the cloud's base keeps its billows)]. A wide frame holds
// the whole cloud, and only its far reaches fall away; a narrow one sees across the middle of a cloud wider than itself,
// and the pool is drawn in so the cloud sinks into the dark before either side: there is never a lit edge, side or corner.
function nightLamp(asp) {
  const w = sstep(0.45, 1.5, asp);
  return [[0.24 + (0.74 - 0.24) * w, 0.98 + (1.06 - 0.98) * w, 2.2, 0.5], [-0.95, 0.35, 1.1]];
}
const nightNow = () => {      // 0 by day, 1 at night (only where the page under the site is night), eased with the room
  const r = document.documentElement, v = parseFloat(r.style.getPropertyValue('--dark'));
  return r.classList.contains('night-in') ? Math.min(1, Math.max(0, Number.isFinite(v) ? v : r.classList.contains('night') ? 1 : 0)) : 0;
};
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------------------------------------------
// The course, as monotone cubics through keys (t, v, t, v, ...): nothing overshoots or doubles back.
function curve(keys) {
  const t = [], v = [], m = [], d = [];
  for (let i = 0; i < keys.length; i += 2) { t.push(keys[i]); v.push(keys[i + 1]); }
  const n = t.length;
  for (let i = 0; i < n - 1; i++) d.push((v[i + 1] - v[i]) / (t[i + 1] - t[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) { m[i] = 0; continue; }
    const h0 = t[i] - t[i - 1], h1 = t[i + 1] - t[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
  }
  return x => {
    if (x <= t[0]) return v[0];
    if (x >= t[n - 1]) return v[n - 1];
    let i = 0;
    while (x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
// the drop's centre, measured from the footage: in from above the window's top, slowing as it rolls up
const DROP = curve([0, 1.22, 0.15, 0.94, 0.35, 0.73, 0.6, 0.53, 0.9, 0.38, 1.2, 0.26, 1.85, 0.1, 2.7, -0.08, 4, -0.3, 7, -0.6]);
// and the cloud that billows out of its cap: its half-width (hidden in the drop until it comes out of the cap, at
// 1.2 s), growing on to the end; and its middle, with the drop until then, then sinking more slowly than the drop as
// it spreads (wider and lower)
const WIDE = curve([0, 0.004, 0.9, 0.004, 1.2, 0.05, 1.7, 0.15, 2.4, 0.31, 3.3, 0.52, 4.3, 0.73, 5.3, 0.9, 6.2, 1.04, 7, 1.15, 8, 1.24, 9, 1.31]);
const MID = curve([0, 1.22, 0.15, 0.94, 0.35, 0.73, 0.6, 0.53, 0.9, 0.38, 1.2, 0.26, 1.6, 0.18, 2.2, 0.1, 2.9, 0.03, 3.8, -0.06, 4.8, -0.16, 5.9, -0.26, 7, -0.36, 8, -0.43, 9, -0.49]);
// and the rest, keyed at these times (after 7 s, as it is carried away, it goes on spreading and thinning)
const TK = [0, 0.344, 0.774, 1.204, 1.634, 2.28, 3.14, 4.0, 7.0, 9.0];
const keyed = vals => curve(TK.flatMap((t, i) => [t, vals[i]]));
const TRACK = {
  ks:    keyed([2.0, 2.0, 1.6, 1.2, 1.0, 0.9, 0.85, 0.8, 0.75, 0.7]),                 // the billows' reach, never more than this x the cloud's radius
  swell: keyed([0.1, 0.1, 0.15, 0.3, 0.42, 0.55, 0.62, 0.64, 0.6, 0.56]),           // a slow swell under them (x its radius): great lumps, no ellipsoid shows
  fine:  keyed([0.002, 0.002, 0.003, 0.005, 0.008, 0.012, 0.015, 0.017, 0.02, 0.022]), // the small billows' reach
  fineS: keyed([6, 6, 5, 4, 3.2, 2.6, 2.3, 2.2, 2.0, 1.9]),                           // and their scale
  lsoft: keyed([0.004, 0.004, 0.005, 0.007, 0.01, 0.013, 0.016, 0.019, 0.026, 0.03]),  // the ink's edge as the light sees it (soft: shadows are)
  rho:   keyed([170, 170, 160, 140, 120, 100, 85, 70, 60, 46]),                       // its density (it thins as it spreads; the veils carry the rest)
  step:  keyed([0.003, 0.003, 0.0035, 0.004, 0.0048, 0.0058, 0.007, 0.008, 0.0105, 0.0125]),
  roll:  keyed([0, 0, 0, 0.3, 0.6, 0.9, 1.15, 1.35, 1.6, 1.75]),                      // how far the cloud has rolled about its ring
  wisp:  keyed([0, 0, 0.15, 0.6, 0.9, 0.9, 0.55, 0.3, 0.1, 0.04]),                    // the threads below it
  veil:  keyed([0, 0, 0.1, 0.3, 0.5, 0.7, 0.9, 1.0, 1.0, 1.0]),                       // and the thin veils at its edge
};

// ---------------------------------------------------------------------------------------------------------------
// Blue noise, 64 x 64 (void and cluster: each rank goes to the largest gap the ones before it left), made once off the
// main thread: the march's jitter, so its grain has no pattern (no diagonal hatch) and a 3 x 3 pass clears it.
function blueNoise(N) {
  const n = N * N, R = 6, s2 = 2 * 1.9 * 1.9, K = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) K.push(x, y, Math.exp(-(x * x + y * y) / s2));
  const E = new Float64Array(n), on = new Uint8Array(n), rank = new Float64Array(n);
  const splat = (i, s) => {
    const x0 = i % N, y0 = (i / N) | 0;
    for (let k = 0; k < K.length; k += 3) E[((y0 + K[k + 1] + N) % N) * N + ((x0 + K[k] + N) % N)] += s * K[k + 2];
  };
  const best = (want, sign) => { let b = -1, bv = -Infinity; for (let i = 0; i < n; i++) if (on[i] === want && sign * E[i] > bv) { bv = sign * E[i]; b = i; } return b; };
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const m = n >> 4;
  for (let c = 0; c < m;) { const i = (rnd() * n) | 0; if (!on[i]) { on[i] = 1; splat(i, 1); c++; } }
  for (let it = 0; it < n; it++) {      // (spread the first points evenly: the tightest moved to the largest gap)
    const c = best(1, 1); on[c] = 0; splat(c, -1);
    const v = best(0, -1); on[v] = 1; splat(v, 1);
    if (v === c) break;
  }
  const on0 = on.slice(), E0 = E.slice();
  for (let r = m - 1; r >= 0; r--) { const c = best(1, 1); on[c] = 0; splat(c, -1); rank[c] = r; }
  on.set(on0); E.set(E0);
  for (let r = m; r < n; r++) { const v = best(0, -1); on[v] = 1; splat(v, 1); rank[v] = r; }
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = Math.floor((rank[i] + 0.5) * 256 / n);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
const VS = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// The noise, made once on the GPU a few slices at a time: tiling, so the march can wrap it.
//   main: rgb = 1 - F1 of Worley cells 4, 8 and 16 to the tile (billows of three sizes), a = gradient fbm
//   warp: rgb = a smooth vector fbm (periods 2 and 4)
const GEN = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform float uZ;
uniform float uSize;
uniform int uMode;
out vec4 outC;

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 hash3(vec3 cell, float seed) {
  uint s = uint(seed);
  uvec3 u = uvec3(cell + 0.5) + uvec3(s * 1031u, s * 2053u + 7u, s * 4099u + 13u);
  return vec3(pcg3d(u) >> 8u) * (1.0 / 16777216.0);
}
float worley(vec3 x, float per, float seed) {
  vec3 p = x * per;
  vec3 i = floor(p);
  vec3 f = p - i;
  float d = 9.0;
  for (int k = 0; k < 27; k++) {
    vec3 c = vec3(float(k % 3), float((k / 3) % 3), float(k / 9)) - 1.0;
    vec3 r = c + hash3(mod(i + c, per), seed) - f;
    d = min(d, dot(r, r));
  }
  return sqrt(d);
}
float grad(vec3 i, vec3 f, vec3 o, float per, float seed) {
  vec3 g = hash3(mod(i + o, per), seed) * 2.0 - 1.0;
  return dot(g, f - o);
}
float perlin(vec3 x, float per, float seed) {
  vec3 p = x * per;
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = grad(i, f, vec3(0.0, 0.0, 0.0), per, seed), n100 = grad(i, f, vec3(1.0, 0.0, 0.0), per, seed);
  float n010 = grad(i, f, vec3(0.0, 1.0, 0.0), per, seed), n110 = grad(i, f, vec3(1.0, 1.0, 0.0), per, seed);
  float n001 = grad(i, f, vec3(0.0, 0.0, 1.0), per, seed), n101 = grad(i, f, vec3(1.0, 0.0, 1.0), per, seed);
  float n011 = grad(i, f, vec3(0.0, 1.0, 1.0), per, seed), n111 = grad(i, f, vec3(1.0, 1.0, 1.0), per, seed);
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y), mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}
void main() {
  vec3 x = vec3(gl_FragCoord.xy / uSize, uZ);
  if (uMode == 0) {
    vec3 w = vec3(worley(x, 4.0, 1.0), worley(x, 8.0, 2.0), worley(x, 16.0, 3.0));
    float f = perlin(x, 4.0, 4.0) * 0.5 + perlin(x, 8.0, 5.0) * 0.25 + perlin(x, 16.0, 6.0) * 0.125 + perlin(x, 32.0, 7.0) * 0.0625;
    outC = vec4(clamp(1.0 - w, 0.0, 1.0), clamp(0.5 + 0.9 * f, 0.0, 1.0));
  } else {
    vec3 v = vec3(perlin(x, 2.0, 11.0), perlin(x, 2.0, 12.0), perlin(x, 2.0, 13.0)) * 0.66
           + vec3(perlin(x, 4.0, 14.0), perlin(x, 4.0, 15.0), perlin(x, 4.0, 16.0)) * 0.34;
    outC = vec4(clamp(0.5 + 0.8 * v, 0.0, 1.0), 1.0);
  }
}`;

// The march. Writes c = the colour over the paper divided by the paper (sRGB), 1 where there is no ink.
const MARCH = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
precision highp sampler2D;

in vec2 vUv;
out vec4 outC;

uniform sampler3D uN;
uniform sampler3D uW;
uniform sampler2D uBN;
uniform vec3 uRay;      // aspect x tan, tan, the camera's distance
uniform vec3 uCam;      // its height; the cosine and sine of its turn about the ink
uniform vec3 uBMin;
uniform vec3 uBMax;
uniform vec3 uHead;     // the cloud's centre
uniform vec3 uHR;       // its radii
uniform vec4 uLobe1;    // two more parts of it, lopsided: offset from its centre, size (x its radii)
uniform vec4 uLobe2;
uniform vec4 uDisp;     // the billows' reach, its cap (x the cloud's radius), the small billows' reach, the furthest anything reaches out
uniform vec4 uScale;    // coarse, fine and warp lookup scales, warp amplitude
uniform vec4 uRoll;     // angle, ring radius, falloff, ring height
uniform vec4 uMed;      // density, soft edge, step, -
uniform vec2 uLit;      // the light march's soft edge, its first step
uniform vec4 uWispC;    // centre, amount
uniform vec4 uWispR;    // radii, lookup scale
uniform vec2 uVeil;     // the veils' density (x the ink's) and reach
uniform float uSwell;   // the swell's reach (x the cloud's radius)
uniform vec4 uFoot;     // the foot thinned into veils: from this height, down to this one, by this much, following its lobes this far
uniform vec4 uRim;      // its rim as seen thinned too: from this much of its radii out from its middle to this much, by this much, its skin this many times softer there
uniform vec4 uWin;      // and toward the window's edges: the bands at its foot, its top and its sides; how far they follow its lobes
uniform vec4 uFade;     // the window's edges themselves: anything gone this close, over this band (top and foot), following its lobes this far; the band at the sides
uniform vec3 uSway;     // the ink's sway: two amplitudes and a phase
uniform vec3 uDrift;    // the material's drift
uniform vec3 uWarpPh;   // the warp field's phase
uniform vec3 uTD;       // the drop's own slow drift at rest (its billows and threads)
uniform vec4 uD0;       // the first drop: centre height, ring radius, core radius, roll
uniform vec4 uD1;       // ... ring-ness (0 a falling drop, 1 a ring), the drop's radius, its cap, density
uniform vec4 uD2;       // ... instability, lobes, leg length, leg spread
uniform vec4 uD3;       // ... tail length, the billows' reach, their scale, the legs' threads' scale
uniform vec4 uDB;       // ... its bound in its own frame: up, down, across; its threads' density
uniform mat3 uDRot;     // ... its tilt
uniform vec3 uL;        // toward the key light
uniform vec3 uPaperL;
uniform vec3 uPaperS;
uniform int uSteps;
uniform float uNight;   // NIGHT: 0 by day, 1 at night (lit by its lamp, laid over the night page as light), between them in the room's ease
uniform vec3 uNightK;   // NIGHT: the light's strength, the water's own light, unused
uniform vec3 uKtlN;     // NIGHT: the light's extinction on its way in
uniform vec3 uAlbN;     // NIGHT: the dye's albedo
uniform vec3 uGroundS;  // NIGHT: the page under the canvas now (sRGB): the day's paper going over to the night's
uniform vec4 uNL;       // NIGHT: the lamp's pool in the frame: where its fall begins and ends (an oval radius), the oval's power, how far it follows the lobes
uniform vec3 uNL2;      // NIGHT: its fall with depth in the tank (from its foot, to full light), the water's light kept out of the creases (red)

// a red dye: extinction per unit density (red the least) and single-scattering albedo; and the attenuation of the
// light that has diffused through it (red travels deep, so its shadows stay a deep red; green and blue die in the
// creases, so no grey or green is left in them)
const vec3 KT = vec3(1.0, 2.05, 2.35);
const vec3 ALB = vec3(0.985, 0.25, 0.145);
const vec3 SEFF = vec3(0.05, 10.0, 12.0);
const vec3 KTL = vec3(0.6, 2.1, 2.5);       // the key's own extinction on its way in (the ink scatters it forward)
const float KEY = 0.44;      // the key light, straight through the ink above (the ink scatters forward: it goes deep)
const float FILL = 0.36;     // the key diffused through the ink, and the water's light from all round

float sdEll(vec3 p, vec3 r) {
  float k0 = length(p / r);
  float k1 = length(p / (r * r));
  return k0 * (k0 - 1.0) / max(k1, 1e-6);
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float swayX(float y) {
  return uSway.x * sin(1.9 * y + uSway.z) + uSway.y * sin(4.6 * y + 1.3 - 0.7 * uSway.z);
}

// the cloud's outline: three lopsided parts, blended, so it is never a ball and its sides are never a vase's
float cloudShape(vec3 q) {
  vec3 h = q - uHead;
  float kl = 0.25 * uHR.x;
  float dh = sdEll(h, 0.82 * uHR);
  dh = smin(dh, sdEll(h - uLobe1.xyz, uLobe1.w * uHR), kl);
  return smin(dh, sdEll(h - uLobe2.xyz, uLobe2.w * uHR), kl);
}

// where the ink now at h (from a vortex ring's centre) was: it rolls about the ring's core (out at the front, up the
// sides, in over the top), the cross-section turning together near the core and less further out
vec3 rolled(vec3 h, vec4 r) {
  float rr = length(h.xz);
  vec2 rc = vec2(rr - r.y, h.y - r.w);
  float an = r.x * exp(-dot(rc, rc) / (r.z * r.z)) * smoothstep(0.0, 0.6 * r.y, rr);
  float ca = cos(an), sa = sin(an);
  rc = vec2(ca * rc.x + sa * rc.y, ca * rc.y - sa * rc.x);
  float rn = max(rc.x + r.y, 0.0);
  vec2 dir = h.xz / max(rr, 1e-5);
  return vec3(dir.x * rn, rc.y + r.w, dir.y * rn);
}

vec3 matCoord(vec3 q) {
  return rolled(q - uHead, uRoll) + uDrift;
}

float billow3(vec3 n) {
  vec3 f = 1.0 - n;
  float ball = sqrt(max(1.0 - 1.38 * f.x * f.x, 0.0));
  vec2 dome = 1.0 - f.yz * f.yz;
  return 0.62 * ball + 0.26 * dome.x + 0.12 * dome.y;
}

// threads where two of fbm's zero sheets cross (thin ink: pink, translucent)
float threads(vec3 u, float lo) {
  float a1 = textureLod(uN, u, 0.0).a;
  float a2 = textureLod(uN, u * 1.37 + vec3(0.21, 0.47, 0.83), 0.0).a;
  return smoothstep(lo, 0.99, 1.0 - abs(a1 * 2.0 - 1.0)) * smoothstep(0.55, 0.95, 1.0 - abs(a2 * 2.0 - 1.0));
}

float wisps(vec3 q, vec3 mw) {
  vec3 wq = (q - uWispC.xyz) / uWispR.xyz;
  float r2 = dot(wq, wq);
  if (r2 >= 1.0) return 0.0;
  float mask = (1.0 - r2) * (1.0 - r2);
  return uMed.x * 0.16 * uWispC.w * mask * threads(mw * vec3(1.0, 0.6, 1.0) * uWispR.w, 0.9);
}

// how much the cloud's ink is thinned where it has spread through more water, as real ink's is: toward its foot, and
// toward its rim as seen (across the view: its face keeps its lobes, its outline goes light and translucent). lob: its
// own lobes and swells there, which it thins along (a crown holds out, a crease goes first), never on a line
float footThin(float y, float lob) {
  return uFoot.z * (1.0 - smoothstep(uFoot.y, uFoot.x, y + uFoot.w * lob));
}

float rimThin(vec3 q, float lob) {
  vec3 h = q - uHead;
  return uRim.z * smoothstep(uRim.x, uRim.y, length(vec2((h.x * uCam.y - h.z * uCam.z) / uHR.x, h.y / uHR.y)) - 0.12 * lob);
}

// what is left of ink thinned by th: most of it until it is well thinned, then little, so it fades over a wide band
// where it is thin enough to see through, never at a line; none at th = 1
float keep(float th) {
  return max((exp2(-8.0 * th) - 0.00390625) * 1.00392157, 0.0);
}

// the cloud's ink: the billows reach out by their own size (uDisp.x), never more than uDisp.y x its radius; under them a
// slow swell from the warp field (uSwell x its radius); where it is thinned (and toward the window's edges: we, how far
// the pixel is from its foot, its top and its sides) its skin softens, and toward its foot its veils thicken. thn: how
// much it is thinned there
float density(vec3 q, float de, vec3 we, out float bump, out vec3 warp, out float swell, out float dOut, out float vy, out float thn) {
  vec3 m = matCoord(q);
  vec3 wn = textureLod(uW, m * uScale.z + uWarpPh, 0.0).xyz * 2.0 - 1.0;
  warp = wn * uScale.w;
  vec3 mw = m + warp;
  vec4 nc = textureLod(uN, mw * uScale.x, 0.0);
  float B = billow3(nc.rgb);
  float A = min(uDisp.x, uDisp.y * uHR.x);
  swell = wn.y;
  float d = de - A * (B - 0.6) - uSwell * uHR.x * wn.y;
  float lob = B - 0.6 + 0.35 * wn.y;
  we += uWin.w * lob;
  float wth = 1.0 - min(min(smoothstep(0.0, uWin.x, we.x), smoothstep(0.0, uWin.y, we.y)), smoothstep(0.0, uWin.z, we.z));
  float tf = footThin(q.y, lob), th = max(max(tf, rimThin(q, lob)), wth);
  thn = th;
  vy = uVeil.y * (1.0 + 3.0 * tf);
  float Af = min(uDisp.z, 0.3 * uHR.x);
  float rho0 = 0.0;
  if (d < 0.34 * Af + vy && d > -(Af + uMed.y)) {
    vec4 nf = textureLod(uN, mw * uScale.y + vec3(0.37, 0.61, 0.13), 0.0);
    vec2 ff = 1.0 - nf.gb;
    float Bf = dot(1.0 - ff * ff, vec2(0.62, 0.38));
    d -= Af * (Bf - 0.7);
    B = mix(B, Bf, 0.3);
    // thin veils just off the surface: streaks of the ink drawn out into the water (fbm's zero sheets), translucent
    if (d > 0.0 && d < vy) rho0 = uMed.x * uVeil.x * (1.0 + 5.0 * tf) * (1.0 - wth) * (1.0 - smoothstep(0.0, vy, d)) * smoothstep(0.8, 0.98, 1.0 - abs(2.0 * nf.a - 1.0));
  }
  bump = B;
  dOut = d;
  float rho = uMed.x * smoothstep(0.0, uMed.y * (1.0 + uRim.w * th * th), -d) * (0.6 + 0.4 * nc.a) * keep(th) + rho0;
  if (uWispC.w > 0.001) rho += wisps(q, mw);
  return rho;
}

// the first drop, in its own frame (its centre, tipped): a teardrop with a thin tail while it falls, rolling up into a
// ring with a cap of ink over it; the ring goes unstable into lobes, and from each a leg hangs, its own length and
// lean, curling as it goes. leg: how far from the leg's axis; lt: how far down it (0 to 1); lf: from the puff at its
// foot; rl: the leg's radius there; core: from the ring's core
float sdDrop(vec3 q, out float leg, out float lt, out float lf, out float rl, out float core) {
  float hr = uD1.y;
  float s = sdEll(q - vec3(0.0, 0.35 * hr, 0.0), vec3(hr, 1.45 * hr, hr));
  if (uD3.x > 0.001) {
    float y0 = -0.7 * hr, y1 = -1.05 * hr - uD3.x;
    float t = clamp((y0 - q.y) / (y0 - y1), 0.0, 1.0);
    s = smin(s, max(length(q.xz) - hr * mix(0.3, 0.05, t), max(q.y - y0, y1 - q.y)), 0.3 * hr);
  }
  leg = 1e3; lt = 0.0; lf = 1e3; rl = 0.0; core = 1e3;
  if (uD1.x <= 0.0) return s;
  float R = uD0.y, a = uD0.z;
  float rr = length(q.xz);
  float n = uD2.y, sec = 6.2831853 / n;
  float phi = atan(q.z + 1e-6, q.x);
  float k = floor(phi / sec + 0.5), pl = phi - k * sec;
  float hk = fract(sin((mod(k, n) + 7.0) * 78.233) * 43758.5453);
  float c = cos(pl * n), amp = uD2.x;
  core = length(vec2(rr - R, q.y));
  float rg = length(vec2(rr - R * (1.0 + 0.12 * amp * c), q.y + 0.8 * amp * a * max(c, 0.0))) - a * max(1.0 + 0.7 * amp * c, 0.3);
  if (uD1.z > 0.001) rg = smin(rg, sdEll(q - vec3(0.0, -0.3 * a * uD1.z, 0.0), max(vec3(R + 0.6 * a, 0.7 * a, R + 0.6 * a) * uD1.z, vec3(1e-3))), 0.4 * a);
  s = mix(s, rg, uD1.x);
  if (uD2.z > 0.001) {
    float L = uD2.z * (0.3 + 0.95 * hk);
    float sw = uD2.w * (0.4 + 1.1 * fract(hk * 7.31));
    float ln = (fract(hk * 3.17) - 0.5) * 0.45 * sec;
    float lx = rr * cos(pl - ln), lz = rr * sin(pl - ln);
    float t = clamp(-q.y / L, 0.0, 1.0);
    float zc = 1.2 * a * sin(t * (3.0 + 3.0 * hk) + hk * 6.2831853) * t;
    leg = length(vec3(lx - R - sw * L * t * t, q.y + t * L, lz - zc));
    lt = t;
    rl = mix(0.9, 2.0, t) * a;
    lf = length(vec3(lx - R - sw * L, q.y + L, lz - 1.2 * a * sin(3.0 + 3.0 * hk + hk * 6.2831853)));
  }
  return s;
}

float dropBound(vec3 dq) {
  return max(length(dq.xz) - uDB.z, max(dq.y - uDB.x, -uDB.y - dq.y));
}

// the first drop's ink: its body (dense, in small billows that roll about its ring), the threads of its legs (thin,
// pink) and a small puff at each leg's foot
float dropRho(vec3 q, out float bump, out float dOut, out float inLeg) {
  float leg, lt, lf, rl, core;
  float s = sdDrop(q, leg, lt, lf, rl, core);
  vec4 nc = textureLod(uN, (rolled(q, vec4(uD0.w, uD0.y, 1.4 * uD0.z, 0.0)) + uTD) * uD3.z + vec3(0.53, 0.21, 0.77), 0.0);
  float B = billow3(nc.rgb);
  s -= uD3.y * (B - 0.6);
  bump = B;
  dOut = s;
  inLeg = 0.0;
  float rho = uD1.w * smoothstep(0.0, uMed.y, -s) * (0.6 + 0.4 * nc.a);
  // the tangle of threads about the ring (the ink it sheds as it rolls)
  if (uDB.w > 0.0 && core < 2.8 * uD0.z) {
    rho += uDB.w * (1.0 - smoothstep(1.2 * uD0.z, 2.8 * uD0.z, core)) * smoothstep(0.3, 0.7, nc.a) * threads((q + uTD) * vec3(1.0, 0.7, 1.0) * uD3.w * 1.4 + vec3(0.3, 0.1, 0.6), 0.84);
    inLeg = 1.0;
  }
  if (uD2.z > 0.001 && rl > 0.0) {
    float mask = (1.0 - smoothstep(0.35 * rl, rl, leg)) * smoothstep(0.04, 0.2, lt);
    if (leg < rl) inLeg = 1.0;
    if (mask > 0.0) rho += uDB.w * mask * threads((q + uTD) * vec3(1.0, 0.45, 1.0) * uD3.w, 0.86);
    float pf = lf - 0.55 * uD0.z - uD3.y * (B - 0.6);
    rho = max(rho, 0.9 * uD1.w * smoothstep(0.0, uMed.y, -pf));
    dOut = min(dOut, pf);
  }
  return rho;
}

// the light march's density: the outlines and the large billows only (the warp taken from where the march began), their
// edge as soft as ls
float densityL(vec3 P, vec3 warp, float swell, float ls) {
  vec3 q = vec3(P.x - swayX(P.y), P.y, P.z);
  float de = cloudShape(q);
  float A = min(uDisp.x, uDisp.y * uHR.x), Asw = uSwell * uHR.x;
  float r = 0.0;
  if (de < 0.4 * A + Asw + ls) {
    float B = billow3(textureLod(uN, (matCoord(q) + warp) * uScale.x, 0.0).rgb);
    r = uMed.x * smoothstep(-0.5 * ls, 1.5 * ls, -(de - A * (B - 0.6) - Asw * swell)) * keep(max(footThin(q.y, 0.0), rimThin(q, 0.0)));
  }
  if (uD1.w > 0.0) {
    vec3 dq = uDRot * (q - vec3(0.0, uD0.x, 0.0));
    if (dropBound(dq) < 0.0) {
      float leg, lt, lf, rl, core;
      r = max(r, uD1.w * smoothstep(-0.5 * ls, 1.5 * ls, -sdDrop(dq, leg, lt, lf, rl, core)));
    }
  }
  return r;
}

// toward the key light, in n steps that double, each taken at its middle and each seeing the ink as soft as half its
// own length (as a cone does: far ink casts a soft shadow). Neither jittered nor sharp: the far steps carry most of the
// shadow, and a sharp or jittered far step made each pixel's shadow all or nothing, a stipple of dark specks on lit
// lobes; the field they read is smooth, so steps in fixed places show no bands.
float lightTau(vec3 P, vec3 warp, float swell, int n) {
  float tau = 0.0, s = uLit.y, x = 0.0;
  for (int i = 0; i < 5; i++) {
    if (i >= n) break;
    tau += densityL(P + uL * (x + 0.5 * s), warp, swell, max(uLit.x, 0.5 * s)) * s;
    x += s;
    s *= 2.0;
  }
  return tau;
}

vec3 toSRGB(vec3 c) {
  c = max(c, vec3(0.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec2 edge = 1.0 - abs(ndc);
  // the camera, turned about the ink by uCam.yz
  vec3 ro = vec3(uCam.z * uRay.z, uCam.x, uCam.y * uRay.z);
  vec3 dc = normalize(vec3(ndc.x * uRay.x, ndc.y * uRay.y, -1.0));
  vec3 rd = vec3(uCam.y * dc.x + uCam.z * dc.z, dc.y, uCam.y * dc.z - uCam.z * dc.x);
  vec3 inv = 1.0 / rd;
  vec3 t0 = (uBMin - ro) * inv, t1 = (uBMax - ro) * inv;
  vec3 tlo = min(t0, t1), thi = max(t0, t1);
  float tn = max(max(tlo.x, tlo.y), max(tlo.z, 0.0));
  float tf = min(min(thi.x, thi.y), thi.z);
  if (tf <= tn) { outC = uNight > 0.0 ? vec4(uGroundS, 1.0) : vec4(1.0); return; }      // (NIGHT: a ray that misses the ink sees the page as it is now)
  float bn = texelFetch(uBN, ivec2(gl_FragCoord.xy) & 63, 0).r;
  float t = tn + bn * uMed.z;
  // toward the window's edges the cloud thins away into the water, as at its own rim: over a wide band at the foot and
  // narrower ones at the top and the sides, along its own lobes (density()), so where the window cuts it there is never
  // a line. wth: how much, here, before its lobes
  vec3 we = vec3(1.0 + ndc.y, 1.0 - ndc.y, edge.x);
  float wth = 1.0 - min(min(smoothstep(0.0, uWin.x, we.x), smoothstep(0.0, uWin.y, we.y)), smoothstep(0.0, uWin.z, we.z));
  // NIGHT: the lamp's pool. It lights the middle of the tank; toward every edge of the frame (an oval of the frame's own
  // shape, er its radius here) its light falls away along the ink's own lobes, and so does the ink's shade on the water
  // (vis), so the cloud sinks into the dark water before any edge of the frame, and no edge or corner of it is drawn
  vec2 ea = pow(abs(ndc), vec2(uNL.z));
  float er = pow(ea.x + ea.y, 1.0 / uNL.z);
  float vis = 1.0 - smoothstep(uNL.x, uNL.y + 0.08, er);
  vec3 T = vec3(1.0), S = vec3(0.0);
  float fRay = 1.0, lastDt = 0.0, lastS = 1e3, tIn = t;
  int back = 0;
  for (int i = 0; i < uSteps; i++) {
    if (t > tf || T.r < 0.03) break;      // (what is left behind would not show)
    vec3 P = ro + rd * t;
    vec3 q = vec3(P.x - swayX(P.y), P.y, P.z);
    float de = cloudShape(q);
    float dw = uWispC.w > 0.001 ? sdEll(q - uWispC.xyz, uWispR.xyz) : 1e3;
    vec3 dq = uDRot * (q - vec3(0.0, uD0.x, 0.0));
    float db = uD1.w > 0.0 ? dropBound(dq) : 1e3;
    float near = min(de - uDisp.w, dw);
    float skip = min(near, db);
    if (skip > uMed.z) { lastDt = 0.9 * skip; lastS = 1e3; t += lastDt; continue; }      // (nothing near: on to the ink)
    float rho = 0.0, bump = 0.6, dS = 1e3, swell = 0.0, vy = 0.0, thin = 0.0, thn = 0.0;
    vec3 warp = vec3(0.0);
    if (near <= uMed.z) {
      rho = density(q, de, we, bump, warp, swell, dS, vy, thn);
      thin = (dw < 0.0 || dS < vy) ? 1.0 : 0.0;
    }
    if (db <= uMed.z) {
      float bD, dD, inLeg;
      float rD = dropRho(dq, bD, dD, inLeg);
      if (rD > rho) bump = bD;
      rho = max(rho, rD);
      dS = min(dS, dD);
      thin = max(thin, inLeg);
    }
    // a step from the water that came down deep in the ink, past its skin, is taken back by halves: the lobes' sides are
    // steep, so a step can cross a skin this crisp, and a ray that begins deep in the ink sees only its shadowed inside
    // (a dark speck on a lit lobe). Known by the step itself (from the water, lastS, to deep in the ink), not by how
    // little the ray has seen, which in thinned ink stays little well inside it; taken back until the step is half a
    // skin, at every skin the ray meets (a ray that ran out of halvings at its first lobes left specks on the next)
    if (dS < -uMed.y && lastS > 0.0 && back < 16 && lastDt > 0.5 * uMed.y) {
      back++;
      lastDt *= 0.5;
      t -= lastDt;
      continue;
    }
    lastS = dS;
    if (dS >= -uMed.y) tIn = t;      // (where the ray was last in the water or the skin: it is never deeper in the ink than it has gone)
    // and at the window's edges themselves anything left is gone, along its own lobes (the drop comes in through the
    // top here, crisp)
    float lob = uFade.z * (bump - 0.6 + 0.35 * swell);
    float f = smoothstep(uFade.x, uFade.x + uFade.y, edge.y + lob) * smoothstep(uFade.x, uFade.x + uFade.w, edge.x + lob);
    if (rho > 0.3) fRay = min(fRay, f);
    if (fRay < 0.02) break;      // (thinned to nothing: nothing further along this ray can be seen)
    f = min(f, fRay);
    float g = f * exp2(-8.0 * (1.0 - f));
    rho *= g;
    // the step: through the ink's skin finely (a crisp edge, and no contours), deep in it by its own step (longer as
    // what is behind matters less, and as much longer as the ink is thinned toward the window's edge or as it spreads,
    // so each step holds as much ink: else a thinned ray would cross the whole cloud a step at a time), through threads
    // and veils by that step too, and in the water toward the nearest skin
    float dt;
    if (dS < -uMed.y) dt = uMed.z * (1.0 + 1.5 * (1.0 - T.r)) / max(g * sqrt(keep(thn)), 0.15);
    else if (dS < 0.0) dt = 0.5 * uMed.y;
    else if (thin > 0.0) dt = min(uMed.z, max(0.5 * uMed.y, 0.5 * dS));
    else dt = max(0.5 * uMed.y, 0.5 * (dS - vy));
    // (every step of a pixel's ray is scaled by that pixel's own blue noise, never by the step's count: rays that took
    // different numbers of steps to get here would have jitters no longer blue but white, which clump into the dark
    // pairs and dashes on the lobes that the edge-keeping pass keeps)
    dt *= 0.9 + 0.2 * bn;
    // (thinned ink is taken in however thin: a long way through faint ink shows, and stopping at a threshold of it
    // would draw a line where it crossed the threshold)
    if (rho > 0.02) {
      // (ink thinned toward the window's edge is lit as thin ink: else the ray sees deep into the shadowed cloud there,
      // and the edge shows as a dark band; and so is the cloud's own thinned rim and foot, lighter)
      float tauR = lightTau(P, warp, swell, T.r > 0.5 ? 4 : 2) * f, tauL = tauR * (1.0 - wth);      // (fewer taps where little of it is seen)
      // the creases, and depth (no more than the ray has gone in: on a lobe's steep side the field says deeper than it is)
      float occ = (1.8 * (1.0 - bump) + 8.0 * min(max(-dS, 0.0), t - tIn)) * f * (1.0 - 0.6 * thn);
      // (and the small lobes' own shadows, which the light march is too coarse to find: a lobe's crown is lit, its
      // flanks and the creases between lobes much less)
      float crown = mix(0.42, 1.0, smoothstep(0.2, 0.85, bump));
      vec3 Lin, alb = ALB;
      if (uNight <= 0.0) Lin = KEY * crown * exp(-KTL * tauL) + FILL * exp(-SEFF * (0.35 * tauL + occ));
      else {      // (NIGHT: its lamp; between day and night, both lights, mixed)
        // (the lamp lights the middle of the tank: toward the frame's edges, and as the cloud sinks out of the window's
        // foot, its light falls away and the ink there, shadowed by itself as it really is, sinks into the dark water;
        // lit as thin ink there it glowed, a lit band along the frame. So does the light on the cloud's own spreading
        // foot, along its lobes: lit as thin veils it was a smooth glowing base under the billows)
        // (the pool: its oval, along the lobes; its fall with depth in the tank, the lamp being above it, so the cloud's
        // base sinks into the dark water; and the water's own light kept out of the creases, red too, so the base
        // keeps its billows instead of glowing as one smooth slab)
        float lb = bump - 0.6 + 0.35 * swell;
        float pool = 1.0 - smoothstep(uNL.x, uNL.y, er - uNL.w * lb), foot = max(1.0 - footThin(q.y, lb), 0.0);
        float lamp = pool * pool * smoothstep(uNL2.x, uNL2.y, P.y + uNL.w * lb) * foot * sqrt(foot);
        Lin = lamp * (uNightK.x * crown * exp(-uKtlN * tauR) + uNightK.y * exp(-vec3(uNL2.z, SEFF.yz) * (0.35 * tauR + occ)));
        if (uNight < 1.0) Lin = mix(KEY * crown * exp(-KTL * tauL) + FILL * exp(-SEFF * (0.35 * tauL + occ)), Lin, uNight);
        alb = mix(ALB, uAlbN, uNight);
      }
      vec3 Ts = exp(-KT * rho * dt);
      S += T * alb * Lin * (1.0 - Ts);
      T *= Ts;
    }
    lastDt = dt;
    t += dt;
  }
  vec3 c = toSRGB(uPaperL * T + S) / uPaperS;
  if (uNight > 0.0) {      // NIGHT: the colour itself over the page (the light it gives rolled off as film takes it, so its brightest crowns never clip); between day and night, the day's colour going over to it
    // (the day's colour is laid over the page as it is now, not over the day's paper: where there is no ink both are the
    // page exactly, at every step of a change of hour, so the canvas adds nothing there; over the day's paper it lit a
    // box over the whole frame mid-way, up to 57 levels over the page round it)
    vec3 gL = pow((uGroundS + 0.055) / 1.055, vec3(2.4));
    c = mix(min(c, vec3(1.0)) * uGroundS, toSRGB(gL * mix(vec3(1.0), T, vis) + (1.0 - exp(-S))), uNight);
  }
  outC = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// The march's grain (its blue-noise jitter) smoothed away, edge-keeping: a speck brighter or darker than all of its
// neighbours is pulled back to them, then neighbours are weighted by how alike they are, so the billows' edges and
// creases stay sharp.
const DEN = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uC;
uniform ivec2 uMax;
out vec4 outC;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec3 nb[8];
  vec3 lo = vec3(1e9), hi = vec3(-1e9);
  int k = 0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      if (i == 0 && j == 0) continue;
      vec3 c = texelFetch(uC, clamp(p + ivec2(i, j), ivec2(0), uMax), 0).rgb;
      nb[k++] = c;
      lo = min(lo, c);
      hi = max(hi, c);
    }
  }
  vec3 c0 = clamp(texelFetch(uC, p, 0).rgb, lo, hi);
  vec3 acc = c0;
  float ws = 1.0;
  for (int n = 0; n < 8; n++) {
    vec3 dc = nb[n] - c0;
    float w = exp(-150.0 * dot(dc, dc)) * ((n == 1 || n == 3 || n == 4 || n == 6) ? 1.0 : 0.7);
    acc += nb[n] * w;
    ws += w;
  }
  outC = vec4(acc / ws, 1.0);
}`;

// Up to the canvas: a Catmull-Rom from five bilinear taps (sharp, where a B-spline blurs), a last narrow fade at the
// window's edges (whatever ink the march left there is gone at the edge itself), half a level of blue-noise dither,
// and laid over the paper as premultiplied colour.
const OUT = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uC;
uniform sampler2D uBN;
uniform vec2 uCRes;     // the march's size, in its pixels
uniform vec2 uTex;      // its target's size
uniform vec3 uPaperS;
uniform float uNight;   // NIGHT: 0 by day, 1 at night
uniform vec3 uGroundS;  // NIGHT: the page under the canvas now (sRGB)
in vec2 vUv;
out vec4 outC;

vec3 tap(vec2 sp) {
  return textureLod(uC, clamp(sp, vec2(0.5), uCRes - 0.5) / uTex, 0.0).rgb;
}

void main() {
  vec2 sp = vUv * uCRes, t1 = floor(sp - 0.5) + 0.5, f = sp - t1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t12 = t1 + w2 / w12, t0 = t1 - 1.0, t3 = t1 + 2.0;
  vec3 c = tap(vec2(t12.x, t0.y)) * (w12.x * w0.y) + tap(vec2(t0.x, t12.y)) * (w0.x * w12.y)
         + tap(t12) * (w12.x * w12.y) + tap(vec2(t3.x, t12.y)) * (w3.x * w12.y) + tap(vec2(t12.x, t3.y)) * (w12.x * w3.y);
  c = clamp(c / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0, 1.0);
  vec2 fq = min(vUv, 1.0 - vUv);
  float m = smoothstep(0.0, 0.025, fq.y) * smoothstep(0.0, 0.02, fq.x);
  if (uNight > 0.0) {      // NIGHT: laid over the page as light: as much of the page as the ink lets through, and the light it gives
    // (the lamp's pool has already let the cloud sink into the dark water toward the frame's edges, along its lobes: no
    // ruled fade here, which drew the frame's straight sides and corners)
    c = mix(uGroundS, c, m);
    float n = texelFetch(uBN, ivec2(gl_FragCoord.xy) & 63, 0).r;
    c = clamp(c + (n - 0.5) / 255.0, 0.0, 1.0);
    vec3 k3 = c / max(uGroundS, vec3(1e-4));
    float k = clamp(min(k3.r, min(k3.g, k3.b)), 0.0, 1.0);
    outC = vec4(c - k * uGroundS, 1.0 - k);
    return;
  }
  c = mix(vec3(1.0), c, m);
  float lo = min(c.r, min(c.g, c.b));
  if (lo < 0.997) {      // (on the ink only: none on bare paper)
    float n = texelFetch(uBN, ivec2(gl_FragCoord.xy) & 63, 0).r;
    c = clamp(c + (n - 0.5) / 255.0, 0.0, 1.0);
    lo = min(c.r, min(c.g, c.b));
  }
  outC = vec4(uPaperS * (c - lo), 1.0 - lo);
}`;

// ---------------------------------------------------------------------------------------------------------------
function program(gl, fsSrc) {
  const p = gl.createProgram(), vs = gl.createShader(gl.VERTEX_SHADER), fs = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(vs, VS); gl.compileShader(vs);
  gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
  gl.attachShader(p, vs); gl.attachShader(p, fs);
  gl.linkProgram(p);
  return { prog: p, vs, fs, u: null };
}

function setUniform(gl, loc, v) {
  if (loc == null) return;
  if (typeof v === 'number') gl.uniform1f(loc, v);
  else if (v.length === 2) gl.uniform2fv(loc, v);
  else if (v.length === 3) gl.uniform3fv(loc, v);
  else if (v.length === 4) gl.uniform4fv(loc, v);
  else if (v.length === 9) gl.uniformMatrix3fv(loc, false, v);
}

const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1200 }) : setTimeout(fn, 60));

export class Ink3D {
  constructor(frame) {
    this.frame = frame;
    frame.classList.add('is-bloom');      // (the photograph stands in only where the ink cannot be drawn: never while it is made)
    this.ready = false;
    this.failed = false;
    this.primed = false;
    this.shown = false;
    this.on = false;       // (whether any of its frame is in the window: update() says it is, idle() that it is not)
    this.want = null;      // (the last p asked for, drawn as soon as everything is ready)
    this.band = FULL;      // (and the part of the frame in the window)
    this.lp = -1;          // (the p, band and time last drawn)
    this.lb = FULL;
    this.lt = 0;
    this.bw = 0;
    this.bh = 0;
  }

  /** Make the context, compile the programs and build the noises, in idle moments and off the main thread (called as
   *  the page nears the bloom): nothing of it lands on a frame that is seen. */
  prime() {
    if (this.primed) return;
    this.primed = true;
    this.t0 = performance.now();
    this._blue();
    idle(() => this._start());
  }

  // the ink cannot be drawn here: the photograph comes back in its place
  _fail() {
    this.failed = true;
    this.ready = false;
    this.frame.classList.remove('is-bloom');
  }

  _blue() {
    const done = data => { this.bn = data; this._next(); };
    try {
      const src = `const blueNoise = ${blueNoise.toString()};\nonmessage = e => { const r = blueNoise(e.data); postMessage(r, [r.buffer]); };`;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const w = new Worker(url);
      w.onmessage = ev => { w.terminate(); URL.revokeObjectURL(url); done(ev.data); };
      w.onerror = ev => { if (ev.preventDefault) ev.preventDefault(); w.terminate(); URL.revokeObjectURL(url); idle(() => done(blueNoise(N_BLUE))); };
      w.postMessage(N_BLUE);
    } catch (err) {
      idle(() => done(blueNoise(N_BLUE)));
    }
  }

  _start() {
    const canvas = document.createElement('canvas');
    canvas.className = 'zoom-ink';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false,
        powerPreference: 'high-performance', preserveDrawingBuffer: false });
    } catch (err) { gl = null; }
    if (!gl) { this._fail(); return; }      // (no WebGL2: the photograph comes back)
    this.canvas = canvas;
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', ev => {
      ev.preventDefault();
      this._fail();
      canvas.remove();
    });
    this.float = !!gl.getExtension('EXT_color_buffer_float');
    const par = gl.getExtension('KHR_parallel_shader_compile');
    this.progs = { gen: program(gl, GEN), march: program(gl, MARCH), den: program(gl, DEN), out: program(gl, OUT) };
    const all = Object.values(this.progs);
    const wait = () => {
      if (par && !all.every(p => gl.getProgramParameter(p.prog, par.COMPLETION_STATUS_KHR))) { setTimeout(wait, 30); return; }
      idle(() => this._bake());
    };
    wait();
  }

  // the programs' uniforms, and the noise baked a few slices per idle moment
  _bake() {
    const gl = this.gl;
    if (gl.isContextLost()) { this._fail(); return; }
    for (const [name, p] of Object.entries(this.progs)) {
      if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
        this.error = name + ': ' + (gl.getShaderInfoLog(p.fs) || '') + ' ' + (gl.getShaderInfoLog(p.vs) || '') + ' ' + (gl.getProgramInfoLog(p.prog) || '');
        console.error('[ink3d]', this.error);
        this._fail();
        return;
      }
      p.u = {};
      const n = gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p.prog, i); p.u[info.name] = gl.getUniformLocation(p.prog, info.name); }
    }
    gl.bindVertexArray(gl.createVertexArray());
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    // (half floats where they can be drawn into: no 8-bit steps in the billows to show on a crisp skin)
    this.noise = this._tex3D(N_MAIN);
    this.warp = this._tex3D(N_WARP);
    const jobs = [];
    for (let z = 0; z < N_MAIN; z += 32) jobs.push([this.noise, N_MAIN, 0, z, 32]);
    jobs.push([this.warp, N_WARP, 1, 0, N_WARP]);
    const run = () => {
      if (gl.isContextLost()) { this._fail(); return; }
      this._slices(...jobs.shift());
      if (jobs.length) { idle(run); return; }
      this.baked = true;
      this._next();
    };
    idle(run);
  }

  _tex3D(n) {
    const gl = this.gl;
    const make = fmt => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, tex);
      gl.texStorage3D(gl.TEXTURE_3D, 1, fmt, n, n, n);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.REPEAT);
      gl.bindTexture(gl.TEXTURE_3D, null);
      return tex;
    };
    if (this.float) {
      const tex = make(gl.RGBA16F), fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      if (ok) return tex;
      gl.deleteTexture(tex);
    }
    return make(gl.RGBA8);
  }

  _slices(tex, n, mode, z0, count) {
    const gl = this.gl, fb = gl.createFramebuffer(), P = this.progs.gen;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.useProgram(P.prog);
    gl.viewport(0, 0, n, n);
    gl.disable(gl.SCISSOR_TEST);
    gl.uniform1f(P.u.uSize, n);
    gl.uniform1i(P.u.uMode, mode);
    for (let z = z0; z < Math.min(n, z0 + count); z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
      gl.uniform1f(P.u.uZ, (z + 0.5) / n);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
  }

  // once the programs, the noise and the blue noise are all in: one frame drawn out of sight (so the driver has
  // everything ready before the first that is seen), then ready, and whatever was last asked for is drawn
  _next() {
    if (!this.baked || !this.bn || this.failed || this.ready) return;
    idle(() => {
      if (this.failed || this.ready) return;
      const gl = this.gl;
      this.blue = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.blue);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, N_BLUE, N_BLUE);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N_BLUE, N_BLUE, gl.RED, gl.UNSIGNED_BYTE, this.bn);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this._resize();
      this.render(0.5);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this.buildMs = Math.round(performance.now() - this.t0);
      this.ready = true;
      if (this.on) this._draw();
      else this.idle();      // (its frame not in the window yet: what that frame needed is let go until it is)
    });
  }

  // the march's targets, at its share of the canvas's resolution
  _resize() {
    const gl = this.gl, k = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    const bw = Math.max(2, Math.round(innerWidth * k)), bh = Math.max(2, Math.round(innerHeight * k));
    if (bw === this.bw && bh === this.bh) return false;
    this.bw = bw; this.bh = bh;
    this.canvas.width = bw; this.canvas.height = bh;
    this.mwMax = Math.max(2, Math.round(bw * MARCH_RES));
    this.mhMax = Math.max(2, Math.round(bh * MARCH_RES));
    if (this.target) { gl.deleteTexture(this.target); gl.deleteTexture(this.target2); }
    if (!this.fb) { this.fb = gl.createFramebuffer(); this.fb2 = gl.createFramebuffer(); }
    const make = (fmt, fb) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, this.mwMax, this.mhMax);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return tex;
    };
    let fmt = this.float ? gl.RGBA16F : gl.RGBA8;
    this.target = make(fmt, this.fb);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteTexture(this.target); fmt = gl.RGBA8; this.target = make(fmt, this.fb); }
    this.target2 = make(fmt, this.fb2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /** Every frame while any of its frame is in the window. p: how far along its course the ink is, from the drop just
   *  above the window's top (0) to the cloud spread across it (1), and on past 1 as it is carried away; band: the part
   *  of the frame in the window, [top, bottom] as shares of its height from its top (only that is drawn). Drawn when
   *  either moves, and between, at rest, a few times a second for its slow drift. */
  update(p, band) {
    this.want = p;
    this.band = band || FULL;
    this.on = true;
    if (this.ready) this._draw();
  }

  /** Its frame wholly out of the window: it is not drawn again until update(), and lets go of what is quick to make
   *  again (the march's targets and the canvas's pixels); the programs and the noise are kept, so it comes back at
   *  once. */
  idle() {
    this.on = false;
    if (!this.ready || !this.bw) return;
    const gl = this.gl;
    gl.deleteTexture(this.target);
    gl.deleteTexture(this.target2);
    this.target = this.target2 = null;
    this.bw = this.bh = 0;
    this.canvas.width = this.canvas.height = 1;
    this.lp = -1;
  }

  _draw() {
    const p = this.want, b = this.band, now = performance.now();
    const resized = this._resize();
    if (this.shown && !resized) {
      if (p <= 0 && this.lp === 0) return;      // (clear water, and already drawn so: nothing in it moves)
      if (p === this.lp && b[0] === this.lb[0] && b[1] === this.lb[1] && now - this.lt < DRIFT_MS && nightNow() === this.ln) return;      // (nothing has moved but the slow drift, drawn a few times a second; and not the hour)
    }
    this.lp = Math.max(p, 0); this.lb = b; this.lt = now;
    if (!this.shown) {      // (the canvas goes in only now, with the first frame of the ink)
      this.frame.insertBefore(this.canvas, this.frame.firstChild);
      this.shown = true;
    }
    this.render(p, (now - this.t0) / 1000, b);
  }

  // the drop and its cloud at story time tau, for a march mh pixels high, t seconds into its drift
  _shape(tau, mh, t = 0) {
    const T = TRACK;
    // the camera holds still, square to the window (the frame's height is 2 at the ink), turned a little about it: it
    // never comes in, looks elsewhere or turns, so only the ink moves
    const D = 6, th = 1 / D, asp = this.bw / this.bh, camY = 0, yaw = YAW;
    // the cloud: it comes out of the drop's ring as the dome of its cap (hidden in it, and clear, until then), billows
    // up as tall as it is wide, then spreads wider than it is tall as it sinks
    const R = WIDE(tau), yh = MID(tau);
    const rh = 0.9 * R, rv = R * (0.65 + 0.35 * sstep(1.2, 2.6, tau) - 0.2 * sstep(3.0, 6.0, tau));
    // (its two lopsided parts, one high on the right and one low on the left, drifting a little round it: kept to its
    // sides, for one turned to the camera reads as a great round boss in the middle of the cloud)
    const th1 = -0.2 + 0.05 * tau;
    const lobe1 = [0.42 * rh * Math.cos(th1), 0.28 * rv, 0.42 * rh * Math.sin(th1), 0.62];
    const lobe2 = [-0.45 * rh * Math.cos(th1), -0.3 * rv, -0.45 * rh * Math.sin(th1), 0.6];
    // its lobes grow more slowly than it does, so new ones keep coming up at its rim instead of the old ones swelling
    const cell = Math.max(0.035, 0.29 * Math.pow(rh, 0.6));
    const ks = T.ks(tau), sw = T.swell(tau), fine = T.fine(tau), fineS = T.fineS(tau), step = T.step(tau);
    const rho = T.rho(tau) * sstep(0.95, 1.35, tau);
    const roll = T.roll(tau), wisp = T.wisp(tau), veil = T.veil(tau), veilW = veil > 0.001 ? 0.12 * cell : 0;
    // the ink's skin as crisp as the march's pixels allow (one of them is 2 / mh at the ink)
    const soft = 0.002 + 1.8 * (2 / mh) + 0.004 * cell;
    // as it spreads through more water its foot thins into translucent veils, and so does its rim as seen, lighter
    // there and soft-skinned, never a hard edge
    const foot = yh - rv, footAmt = 0.9 * sstep(2.4, 3.6, tau), footTop = foot + (0.9 + 0.3 * sstep(3.5, 7, tau)) * rv;
    const rimAmt = 0.97 * sstep(1.8, 4.5, tau);

    // the drop: falls in from above the window's top, slows, rolls up into a ring (tipped a little, as a ring of ink
    // goes) with a cap of ink over it, goes unstable and lets down legs; the cloud swells out of its cap and over it
    const dy = DROP(tau), ring = sstep(0.5, 1.1, tau), hr = 0.082 * DS;
    const dR = DS * (0.022 + 0.07 * ring + 0.06 * Math.max(0, tau - 1.1)), da = DS * (0.04 - 0.012 * ring);
    const leg = DS * (0.34 * sstep(1.0, 2.2, tau) + 0.05 * Math.max(0, tau - 2.2)), spread = 0.35;
    const tail = DS * 0.13 * sstep(0.1, 0.45, tau) * (1 - sstep(0.55, 1.0, tau));
    const gone = 1 - sstep(2.4, 3.3, tau);      // (by then the cloud is over it, legs and all)
    const dDen = T.rho(tau) * (1 - 0.72 * sstep(0.75, 1.5, tau)) * gone, dThr = 0.4 * T.rho(tau) * sstep(0.6, 1.2, tau) * gone;
    const dReach = DS * (0.03 - 0.01 * ring);
    const ta = 0.38 * ring, tb = 0.22 * ring, ca = Math.cos(ta), sa = Math.sin(ta), cb = Math.cos(tb), sb = Math.sin(tb);
    const dRot = [cb, sb, 0, -sb * ca, cb * ca, sa, sb * sa, -cb * sa, ca];      // (columns: about z after x)
    const Lmax = 1.25 * leg;
    const up = Math.max(1.8 * hr * (1 - ring), 2.2 * da) + dReach + 0.02;
    const down = Math.max(1.05 * hr + tail, leg > 0 ? Lmax + 1.6 * da : 1.6 * da) + dReach + 0.03;
    const across = Math.max(1.1 * hr, 1.12 * dR + 3.0 * da + 0.53 * Lmax + 2.0 * da) + dReach + 0.02;
    const dropOn = dDen > 0.5, dropR = dropOn ? Math.hypot(across, Math.max(up, down)) : 0;

    const rmax = 1.08 * rh;
    const maxOut = 0.54 * cell + sw * rmax + 0.34 * fine + veilW * (1 + 3 * footAmt) + 0.004;
    const Rw = 0.6 * rh + 0.03, Lw = 0.6 * rh + 0.06, wy = yh - 0.75 * rv - 0.75 * Lw, hasW = wisp > 0.001;
    const sw1 = 0.035, sw2 = 0.012;
    const Rall = Math.max(rmax + maxOut, hasW ? Rw : 0, dropR) + sw1 + sw2 + 0.01;
    // (the box is as wide as it is deep, as the camera turns; never clamped to the view's width, which would cut the
    // cloud's front with the box's face: the picture's own rectangle bounds the march across)
    const vis = (D + Rall) * th, xz = Rall;
    const ymin = Math.max(Math.min(yh - rv - maxOut, hasW ? wy - Lw : 1e3, dropOn ? dy - dropR : 1e3) - 0.01, camY - vis - 0.05);
    const ymax = Math.min(Math.max(yh + rv + maxOut, dropOn ? dy + dropR : -1e3) + 0.01, camY + vis + 0.05);
    const ma = 0.07 + 0.19 * tau + DRIFT * t;      // (the material's own age: the course's, and a little more every second, so at rest its billows churn on)
    const td = 0.14 * DRIFT * t;                    // (and the drop's, as much for its smaller billows)
    return {
      D, th, asp, camY, yaw, xz, ymin, ymax,
      u: {
        uRay: [asp * th, th, D], uCam: [camY, Math.cos(yaw), Math.sin(yaw)],
        uBMin: [-xz, ymin, -xz], uBMax: [xz, ymax, xz],
        uHead: [0, yh, 0], uHR: [rh, rv, rh], uLobe1: lobe1, uLobe2: lobe2,
        uDisp: [1.35 * cell, ks, fine, maxOut], uSwell: sw,
        uScale: [1 / (4 * cell), fineS, 1 / (3 * (0.5 * cell + 0.3 * rh)), 0.3 * cell],
        uRoll: [roll, Math.max(0.55 * rh, 1e-3), Math.max(0.75 * rh, 1e-3), -0.12 * rv],
        uMed: [rho, soft, step, 0], uLit: [1.4 * T.lsoft(tau), 0.08 * cell],
        uWispC: [0, wy, 0, hasW ? wisp : 0], uWispR: [Rw, Lw, Rw, 1 / (4 * 0.65 * cell)],
        uVeil: [0.025 * veil, Math.max(veilW, 1e-4)],
        uFoot: [footTop, foot - 0.05, footAmt, 0.3 * rv],
        uRim: [0.7, 1.15, rimAmt, 6 * sstep(1.8, 4.5, tau)],
        // (the cloud thins away over a wide band at the window's foot, where it sinks out of it, and over narrower ones
        // at its top and sides, the same on any window; at the edges themselves only a narrow band, crisp enough for the
        // drop to come in through the top)
        uWin: [0.6, 0.3, Math.min(0.6, 0.5 / asp), 0.25],
        uFade: [0.005, 0.07, 0.12, 0.05],
        uSway: [sw1, sw2, 0.6 + 0.2 * tau + SWAY_T * t],
        uDrift: [0.05 * ma, 0.16 * ma, -0.04 * ma], uWarpPh: [0.21 * ma, -0.33 * ma, 0.27 * ma], uTD: [0.05 * td, 0.16 * td, -0.04 * td],
        uD0: [dy, dR, da, 1.6 * Math.max(0, tau - 0.5)],
        uD1: [ring, hr, 1 - 0.6 * sstep(1.0, 1.8, tau), dropOn ? dDen : 0],
        uD2: [0.45 * sstep(0.95, 1.5, tau), 4, leg, spread],
        uD3: [tail, dReach, 1 / (4 * 0.04 * DS), 1 / (4 * 0.05 * DS)],
        uDB: [up, down, across, dThr], uDRot: dRot,
      },
    };
  }

  // the bloom's box, as a rectangle of a target w x h (null if it is off the frame)
  _rect(s, w, h) {
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), ro = [sy * s.D, s.camY, cy * s.D];
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
    for (const X of [-s.xz, s.xz]) for (const Y of [s.ymin, s.ymax]) for (const Zc of [-s.xz, s.xz]) {
      const vx = X - ro[0], vy = Y - ro[1], vz = Zc - ro[2];
      const depth = -(sy * vx + cy * vz);      // (along the view)
      if (depth < 0.05) return [0, 0, w, h];
      const nx = (cy * vx - sy * vz) / (depth * s.asp * s.th), ny = vy / (depth * s.th);
      x0 = Math.min(x0, nx); x1 = Math.max(x1, nx); y0 = Math.min(y0, ny); y1 = Math.max(y1, ny);
    }
    x0 = Math.max(x0, -1); y0 = Math.max(y0, -1); x1 = Math.min(x1, 1); y1 = Math.min(y1, 1);
    if (x1 <= x0 || y1 <= y0) return null;
    const px0 = Math.max(0, Math.floor((x0 * 0.5 + 0.5) * w) - 2), py0 = Math.max(0, Math.floor((y0 * 0.5 + 0.5) * h) - 2);
    const px1 = Math.min(w, Math.ceil((x1 * 0.5 + 0.5) * w) + 2), py1 = Math.min(h, Math.ceil((y1 * 0.5 + 0.5) * h) + 2);
    return [px0, py0, px1 - px0, py1 - py0];
  }

  /** Draw the ink at p, t seconds into its drift, the band of its frame in the window only; whatever was drawn last. */
  render(p, t = 0, band = FULL) {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    if (p <= 0) {      // (clear water: the drop is still above the window)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.bw, this.bh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return;
    }
    const mw = this.mwMax, mh = this.mhMax;
    const s = this._shape(p * TAU, mh, t);
    const box = this._rect(s, mw, mh);
    // (and of it only the rows of the frame that are in the window, with a few more round them for the passes after the
    // march: the smoothing reads a pixel round, the drawing up two)
    const rows = (pad, h) => [Math.max(0, Math.floor((1 - band[1]) * h) - pad), Math.min(h, Math.ceil((1 - band[0]) * h) + pad)];
    const cut = pad => {
      if (!box) return null;
      const [y0, y1] = rows(pad, mh), a = Math.max(box[1], y0), b = Math.min(box[1] + box[3], y1);
      return b > a ? [box[0], a, box[2], b - a] : null;
    };
    const r = cut(8), rd = cut(5);
    // the march, inside the bloom's box only
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, mw, mh);
    // NIGHT: how night (eased); the page under the canvas now and the light's direction, the day's going over to the night's
    const night = this.ln = nightNow(), NK = NIGHT;
    // (the page under the canvas goes over in light, as the screen's page does and night.css's slips and veils: so it
    // is mixed here in light too, and the canvas is laid over the very page under it at every step of a change of hour)
    const ground = PAPER_L.map((v, i) => toS(v + (lin(NK.ground[i]) - v) * night)), dirL = LIGHT.map((v, i) => v + (NK.light[i] - v) * night), dl = Math.hypot(...dirL) || 1;
    if (night > 0) gl.clearColor(ground[0], ground[1], ground[2], 1); else gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (r) {
      const P = this.progs.march, u = P.u;
      gl.useProgram(P.prog);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, this.noise);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, this.warp);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.blue);
      gl.uniform1i(u.uN, 0); gl.uniform1i(u.uW, 1); gl.uniform1i(u.uBN, 4);
      for (const [name, v] of Object.entries(s.u)) setUniform(gl, u[name], v);
      setUniform(gl, u.uL, night > 0 ? dirL.map(v => v / dl) : LIGHT);
      setUniform(gl, u.uPaperL, PAPER_L);
      setUniform(gl, u.uPaperS, PAPER_S);
      gl.uniform1f(u.uNight, night);
      gl.uniform3f(u.uNightK, NK.key, NK.fill, 0);
      gl.uniform3fv(u.uKtlN, NK.ktl);
      gl.uniform3fv(u.uAlbN, NK.alb);
      gl.uniform3fv(u.uGroundS, ground);
      const [nl, nl2] = nightLamp(this.bw / this.bh);
      gl.uniform4fv(u.uNL, nl);
      gl.uniform3fv(u.uNL2, nl2);
      gl.uniform1i(u.uSteps, STEPS);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(r[0], r[1], r[2], r[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    // its grain smoothed away (edges kept), at the same resolution
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb2);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (rd) {
      const P = this.progs.den, u = P.u;
      gl.useProgram(P.prog);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.target);
      gl.uniform1i(u.uC, 2);
      gl.uniform2i(u.uMax, mw - 1, mh - 1);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(rd[0], rd[1], rd[2], rd[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.disable(gl.SCISSOR_TEST);
    }
    // up to the canvas, over the paper
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.bw, this.bh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (rd) {
      const P = this.progs.out, u = P.u, kx = this.bw / mw, ky = this.bh / mh;
      const [c0, c1] = rows(2, this.bh);
      const x = Math.max(0, Math.floor(box[0] * kx) - 3), y = Math.max(c0, Math.floor(box[1] * ky) - 3);
      const y1 = Math.min(c1, Math.ceil((box[1] + box[3]) * ky) + 3);
      if (y1 > y) {
        gl.useProgram(P.prog);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.target2);
        gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.blue);
        gl.uniform1i(u.uC, 3); gl.uniform1i(u.uBN, 4);
        gl.uniform2f(u.uCRes, mw, mh);
        gl.uniform2f(u.uTex, this.mwMax, this.mhMax);
        gl.uniform3fv(u.uPaperS, PAPER_S);
        gl.uniform1f(u.uNight, night);
        gl.uniform3fv(u.uGroundS, ground);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x, y, Math.min(this.bw - x, Math.ceil(box[2] * kx) + 6), y1 - y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.SCISSOR_TEST);
      }
    }
  }
}
