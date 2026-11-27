// Foundations, from the inside (the dive). The chapter's field shows one of the site's balls, large: black, glossy,
// smoked glass under a clear coat. The scroll flies the camera into it and through its shell, and inside is a dark
// room with a poured concrete slab for a floor, its saw cuts running off into the dark, and the chapter's three
// principles as three curved panels standing on it, each a sample of what foundations are made of: honed granite (the
// cornerstone), brushed stainless steel (infrastructure, screwed down for the long haul), and dichroic glass, which
// gives back azure and lets amber through, the site's two field colours, and so is two things at once (multimodal).
// They ride round a track on the slab (after jesperlandberg.com), each held in front while its paragraph is read,
// lit as a product is photographed: a softbox overhead (the pool of light on the slab, the panels' tops), a large dim
// softbox behind the camera (the soft gradient in every glossy face) and a louvred strip on the left (the steel's
// streak). The camera stands a little above the panels' tops, so none ever rises into the labels' band. At
// the end the camera draws back out of the ball, rising as it goes, so the little world is seen whole inside the glass
// before its lights go down and the ball stands black on the azure again. Everything on screen is a function of p alone
// (0 to 1 over the pinned field), so scrolling back plays it backward and a place is the same frame both ways.
//
// API (it touches nothing of the page but the field it is given):
//   const dive = new DiveFound(fieldPin [, { calm }]);
//   dive.prewarm();   a screen or two before the field: the context, the programs, the materials and the numerals, all
//                     in idle moments of a few ms each
//   dive.update(p);   each frame while the field is near (p: 0 to 1 over its pinned part); draws only when p changes
//   dive.resize();    on a change of the window's size (a ResizeObserver on the field calls it too)
//   dive.dark (0 or 1: the bar's and the index's labels stand on the ball's dark or the world inside), dive.darkFoot
//   (the same for the notice at the window's foot), dive.active (the paragraph being read, or -1)
// What it does to the page: a canvas of its own as the field's first child (aria-hidden); the class df-live on the
// field once its first frame is drawn (the CSS for the words is keyed to it, so without WebGL nothing changes); on
// the field --df-dark and the front panel's place at rest (--df-l, --df-t, --df-r, --df-b, CSS px); and on each of the
// three paragraphs (.stack-text p, the real words, left as they are) --df (0..1, how much it shows) and --dfx (how far
// its panel has moved from its place at rest, px), and the class df-on while it shows at all; and the class df-calm on
// the field in the calm version. (Nothing is set on the words themselves: a custom property on each word stops the
// browser sharing their styles, and every change of --dfx then restyles each word; measured, frames to 8 ms.)
//
// How it is drawn (WebGL2; linear light in half floats, finished as a camera would):
//   - baked once, in idle moments: the materials (the slab's concrete, the granite's crystals and their facets, the
//     steel's grain, the ball's own history of dust, smudges and fine scratches), procedurally, into one texture array
//     with its mipmaps, and the panels' numerals into a canvas;
//   - the world inside, multisampled: the slab as one pass over the window (each pixel's ray meets its plane: the
//     concrete, its saw cuts as grooves with a lit lip, the light of the three lamps on it as a Lambert surface sees a
//     rectangle (in closed form), the panels' shadows from each lamp found by a ray against their curves (soft as an
//     area light's: hard at a foot, wider away from it), the glass
//     panel's light amber behind it and azure before it, their feet's contact, and the panels' reflection, faint and
//     rough, from a target an eighth of the size); then the panels, rigid curved slabs with their real thickness,
//     each its own material under the same lamps (Lambert from the rectangle; the lamps and the slab given back as
//     each surface's roughness spreads them, the steel's along its grain), the glass drawn last (what lies behind it
//     filtered amber, then its azure added); the distance of each pixel kept for the lens;
//   - the lens on the world inside: a depth of field gathered at half the size, focused on the panel in front;
//   - the window: the ball, met in closed form per pixel: its coat gives back the studio it hangs in (an octabox with a
//     hot middle and a feathered edge, a fill, a strip, a dim room with its floor and, behind it, the field itself, which
//     wraps its rim)
//     as its roughness and a pixel's reach spread them, with a faint haze; its surface's history; through its smoked
//     glass the world inside, magnified as a glass ball does and darker toward its rim (the path through the glass is
//     longer there), brighter as the eye adapts while the ball fills the window; the reflections defocus as the lens
//     comes to the glass with its focus beyond it, and give way as it meets the glass, so the world through the glass
//     at the shell is the world itself, as it is with the camera inside: the crossing is one continuous picture;
//   - a glow from the light above white only, the colour fringes of the glass's thick wall while it is crossed, the
//     lens's own fall-off to the corners while the world fills the window, a highlight shoulder, a dither fixed to the
//     screen, into the window's sRGB.

const MAX_DPR = window.matchMedia && matchMedia('(pointer: coarse)').matches ? 1.5 : 2;      // (a desktop is drawn at its own pixel ratio, up to 2; a phone at most 1.5)
const NC = 48;                      // a panel's columns: its curve is drawn through these
const REFL = 0.125;                 // the slab's reflection is drawn at this share of the canvas's resolution
const DEG = Math.PI / 180;
const lin = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
const AZURE = lin([3, 135, 231]), AZURE_N = lin([0, 47, 82]);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = t => Math.min(1, Math.max(0, t));
const mix = (a, b, t) => a + (b - a) * t;
const bell = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const v3 = c => `vec3(${c.map(x => x.toFixed(6)).join(', ')})`;
const dir = (x, y, z) => { const l = Math.hypot(x, y, z); return v3([x / l, y / l, z / l]); };
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 50));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

// The course, as monotone cubics through keys (p, value, p, value, ...): nothing overshoots, a run of equal values is
// held exactly, and a turn (in, then out) comes to rest before it goes back (as ink3d.js).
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
  if (d[0] === 0) m[0] = 0;
  if (d[n - 2] === 0) m[n - 1] = 0;
  return x => {
    if (x <= t[0]) return v[0];
    if (x >= t[n - 1]) return v[n - 1];
    let i = 0;
    while (x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The beats (p over the pinned field; at 1440 x 900 it is three window heights of scroll):
//   0     to 0.04   the ball on the azure, still: black glass, the world inside it dark
//   0.04  to 0.22   the dive: the camera comes on; the lights inside come up (0.06 to 0.15) and the world is seen
//                   through the smoked glass, first out of focus (the lens on the glass), then sharp as the focus is
//                   pulled through it; the reflections swell and soften as the lens nears the glass; the first panel
//                   is already turning into the pool of light, face on, right of the middle with the light before it
//   0.21  to 0.225  the lens meets the glass: its reflections give way, and the world is seen as it is from inside
//   0.23  to 0.30   inside: the first panel comes on round the track to the front as the camera settles
//   0.30  to 0.84   the three principles, each held in front while it is read (0.30-0.44, 0.51-0.645, 0.715-0.84),
//                   the track carrying the next to the front between them
//   0.84  to 1      the camera draws back, high, and out through the shell (0.886); the world is seen whole inside
//                   the ball, and its lights go down (0.94 to 0.99), so the ball is black glass again
// the track: where along it the panels are, in panels (panel k is in front at k); the holds creep, so nothing stops dead
const RIBBON = curve([0.05, -1.9, 0.18, -0.9, 0.226, -0.45, 0.3, 0, 0.44, 0, 0.51, 1, 0.645, 1, 0.715, 2, 0.84, 2, 0.93, 2.32, 1, 2.5]);      // (each card held still while it is read)
// the camera inside (the world's units: the panel in front stands 10 away; its eye's height is added at rest); on the
// way out it draws back as far as it stood at the start, so the world inside the receding ball is a small whole one
const CAM_X = curve([0.05, 6.4, 0.226, 2.0, 0.3, 0, 0.84, 0, 0.93, -1.4, 1, -2.4]);
const CAM_Y = curve([0.05, 3.2, 0.226, 0.8, 0.3, 0, 0.84, 0, 0.93, 2.6, 0.965, 4.6, 1, 7.5]);
const CAM_Z = curve([0.05, 44, 0.12, 31, 0.18, 17, 0.226, 5.4, 0.3, 0, 0.84, -0.7, 0.93, 8, 0.965, 20, 1, 40]);
// the lights inside: off on the field (the ball is black glass), up as the camera comes, down as it leaves
const LIT = curve([0.055, 0, 0.15, 1, 0.94, 1, 0.99, 0]);
// the lens's focus: on the glass while far (the world inside soft), pulled through it as the camera comes (and back)
const PULL = curve([0.11, 0, 0.2, 1, 0.89, 1, 0.955, 0]);
// each paragraph: when it comes in and when it goes (as its panel settles in front, and as it sets off)
const READ = [[0.268, 0.298, 0.44, 0.462], [0.488, 0.512, 0.645, 0.667], [0.693, 0.717, 0.84, 0.862]];
// The scroll's p to the course's own time q: the course in seven parts (the dive in, hold, move, hold, move, hold, the
// way out), the dive in and the way out each the scroll it always had (0.9 and 0.48 of a window), the holds and moves
// sharing the rest in these weights (at four and a half windows: holds of 0.685, 0.675 and 0.665 of a window, unhurried
// moves of 0.55; at four, holds of 0.6 and moves of 0.48)
const Q_AT = [0, 0.3, 0.44, 0.51, 0.645, 0.715, 0.84, 1];
const MID_W = [0.7, 0.56, 0.69, 0.56, 0.68];
function paceMap(span) {
  const mid = Math.max(0.3, span - 0.9 - 0.48), wsum = MID_W.reduce((a, b) => a + b, 0);
  const len = [0.9, ...MID_W.map(w => w * mid / wsum), 0.48], at = [0];
  for (const l of len) at.push(at[at.length - 1] + l / (0.9 + mid + 0.48));
  return { at, q: p => { let i = 0; while (i < 6 && p > at[i + 1]) i++; return Q_AT[i] + (Q_AT[i + 1] - Q_AT[i]) * clamp01((p - at[i]) / Math.max(at[i + 1] - at[i], 1e-9)); },
    p: q => { let i = 0; while (i < 6 && q > Q_AT[i + 1]) i++; return at[i] + (at[i + 1] - at[i]) * clamp01((q - Q_AT[i]) / (Q_AT[i + 1] - Q_AT[i])); } };
}
// the calm version's cuts (where, and half the width of the cross-dissolve): the ball to the world inside, each panel in
// front to the next, the world inside to the ball
const CUTS = [[0.226, 0.02], [0.476, 0.018], [0.68, 0.018], [0.9, 0.02]];

// ---------------------------------------------------------------------------------------------------------------
// The layout, from the window's size: the camera's field, the panels' size, the floor, the eye and the lens's rise,
// the lights, and the ball's size and place on the field.
function layout(W, H) {
  const land = W / H >= 1.1, fovY = (land ? 40 : 54) * DEG, tanY = Math.tan(fovY / 2), f = H / 2 / tanY;
  const D = 10, hy = D * tanY, hx = hy * W / H;
  let A, hc, wc;
  if (land) { A = 1.55; hc = 0.39 * 2 * hy; wc = hc * A; if (wc > hx) { wc = hx; hc = wc / A; } }
  else { A = 1.32; wc = 0.84 * 2 * hx; hc = wc / A; if (hc > 0.34 * 2 * hy) { hc = 0.34 * 2 * hy; wc = hc * A; } }      // (a tall tablet: no taller than a third of the window)
  // The camera stands level, its eye a little above the panels' tops (so a panel, however near, never rises above the
  // horizon, and the labels at the window's top always stand on the dark above it), its lens risen as a view camera's
  // (the verticals stay vertical): the horizon at hz of the window from its top, the front panel's middle at cy.
  const cy = land ? 0.372 : 0.335, hz = land ? 0.135 : 0.15, shy = 1 - 2 * hz, eye = (shy - (1 - 2 * cy)) * D * tanY;
  // and in a wide window shifted sideways too, so the panel in front stands right of the middle (its centre at 58% of
  // the width), the panel leaving on the left and the dark beyond it the weight that balances it: never centred
  const shx = land ? 0.16 : 0;
  const yf = -hc / 2;
  // the panels: rigid curved slabs (a cylinder's section, its hollow toward the reader), standing on the slab
  const R = 1.35 * wc, PHI = wc / 2 / R;
  const rb = land ? Math.min(0.3 * H, 0.24 * W) : Math.min(0.37 * W, 0.24 * H);      // the ball's radius on the field (px)
  // the lamps (world), as a product is lit: the key, a softbox overhead just before the front panel's foot, its face
  // down (the pool of light on the slab, the panels' tops brighter than their feet, the edges' chamfers); the front, a
  // large dim softbox behind and above the camera (the broad soft gradient every glossy face shows in its upper part);
  // the strip, narrow and louvred, standing behind the camera on the left, the site's key side (the brushed steel's
  // streak). Each: its middle, its half sides, and its light (radiance, its beam's narrowness, its diffuser's fall).
  const hor = a => Math.hypot(a[0], a[2]), ver = a => Math.abs(a[1]);
  const rect = (c, n, up, hu, hv, light) => {
    const nn = norm(n), uu = norm(sub(up, scale(nn, dot(up, nn)))), vv = cross(nn, uu), u = scale(uu, hu), v = scale(vv, hv);
    return { c, u, v, light, a: [Math.max(hor(u), hor(v)), Math.max(ver(u), ver(v), Math.min(hor(u), hor(v)))] };      // (a: its half sizes across and up, for its shadows' penumbra)
  };
  const stage = [0, 0, -D];
  const fc = [0.1 * wc, yf + 0.78 * hc, 0.7 * wc], sc = [-0.62 * wc, yf + 1.5 * hc, 0.8 * wc];
  const lamps = [
    rect([0, yf + 1.65 * hc, -D + 0.12 * wc], [0, -1, -0.12], [1, 0, 0], 0.42 * wc, 0.26 * wc, [7.5, 0, 0.6]),
    rect(fc, sub([0, yf + 0.75 * hc, -D], fc), [1, 0, 0], 1.3 * wc, 0.55 * hc, [1.1, 2, 0.85]),
    rect(sc, sub(stage, sc), [0, 1, 0], 1.5 * hc, 0.07 * wc, [3.5, 0, 0.1]),
  ];
  return { W, H, land, tanY, tanX: tanY * W / H, f, D, hy, hx, A, hc, wc, yf, eye, shy, shx, R, PHI, P: wc * 1.06, rb, by: (land ? 0.485 : 0.45) * H,
    lamps, Z0: 1 / Math.sin(Math.atan(rb / f)), Z1: 1 / Math.sin(Math.atan(0.86 * rb / f)) };
}

// The track on the floor, by length along it (u, world units; 0 where the front panel's middle stands, 10 in front of
// the camera; the panels move toward lower u). Its heading: round the camera a little where the front panel stands,
// sweeping on round past the camera's left (where the panels go), and on the right turning away into the dark (where
// they come from).
function track(L) {
  const Ral = 0.72 * L.wc, Rar = 1.2 * L.wc, thL = -88 * DEG, thR = -50 * DEG, ui = 0.42 * L.wc, Lr = 0.75 * L.wc;
  const th = u => (u < 0 ? thL * Math.tanh(u / (thL * Ral)) : thR + (u / Rar - thR) * (1 - sstep(ui, ui + Lr, u)));
  const du = 0.02, n0 = 3000, n = 8000, X = new Float32Array(n), Z = new Float32Array(n), TH = new Float32Array(n);
  Z[n0] = -L.D;
  for (let i = n0 + 1; i < n; i++) { const u = (i - n0) * du, a = th(u - du), b = th(u); TH[i] = b; X[i] = X[i - 1] + 0.5 * du * (Math.cos(a) + Math.cos(b)); Z[i] = Z[i - 1] + 0.5 * du * (Math.sin(a) + Math.sin(b)); }
  for (let i = n0 - 1; i >= 0; i--) { const u = (i - n0) * du, a = th(u + du), b = th(u); TH[i] = b; X[i] = X[i + 1] - 0.5 * du * (Math.cos(a) + Math.cos(b)); Z[i] = Z[i + 1] - 0.5 * du * (Math.sin(a) + Math.sin(b)); }
  const out = [0, 0, 0];
  const at = u => {
    const fi = Math.min(n - 1.001, Math.max(0, u / du + n0)), i = Math.floor(fi), t = fi - i;
    out[0] = X[i] + (X[i + 1] - X[i]) * t; out[1] = Z[i] + (Z[i + 1] - Z[i]) * t; out[2] = TH[i] + (TH[i + 1] - TH[i]) * t;
    return out;
  };
  // (a panel's own turn on the right, where it comes from: one steady turn from turned away into the dark to face on,
  // never past face on and back; on the left, the track's)
  at.yaw = u => (u <= 0 ? th(u) : (u / Rar) * (1 - sstep(0, ui + Lr, u)) + thR * sstep(0, ui + Lr, u));
  return at;
}

// The panels' materials, in the order of the paragraphs, and each one's thickness (in panel heights)
const MATS = [0, 1, 2];                         // granite, steel, glass
const THICK = [0.05, 0.012, 0.02];
const GLASS = 2;                                // which panel is the glass

// A spectrum's colour, wavelength by wavelength (13 from 400 to 700 nm; 8 from 420 to 680 for the lens's fringes): the
// CIE 1931 observer (Wyman, Sloan and Shirley's fit) into linear sRGB, each channel scaled so a flat spectrum is white
function spectrum(n, l0, dl) {
  const g = (l, m, s1, s2) => { const t = (l - m) / (l < m ? s1 : s2); return Math.exp(-0.5 * t * t); };
  const out = [], sum = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const l = l0 + dl * i;
    const X = 1.056 * g(l, 599.8, 37.9, 31.0) + 0.362 * g(l, 442.0, 16.0, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2);
    const Y = 0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1);
    const Z = 1.217 * g(l, 437.0, 11.8, 36.0) + 0.681 * g(l, 459.0, 26.0, 13.8);
    const c = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.2040 * Y + 1.0570 * Z];
    out.push(...c); c.forEach((v, k) => { sum[k] += v; });
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] /= sum[k];
  return new Float32Array(out);
}
const SPEC13 = spectrum(13, 400, 25), SPEC8 = spectrum(8, 420, 260 / 7);
// The glass's dichroic coating: its reflectance, a band (middle mid nm face on, width wd nm, peak pk) that moves to
// shorter waves as the light comes in more steeply (n 2.1 in its film), as R, G, B at incidence cos 0, 1/8, ... 1. Face
// on it gives back azure and lets the rest through, amber.
function coatTable(mid, wd, pk) {
  const out = new Float32Array(27);
  for (let j = 0; j <= 8; j++) {
    const c = j / 8, lc = mid * Math.sqrt(Math.max(0, 1 - (1 - c * c) / (1.75 * 1.75)));
    for (let i = 0; i < 13; i++) { const x = (400 + 25 * i - lc) / wd, r = pk * Math.exp(-0.5 * x * x); for (let k = 0; k < 3; k++) out[j * 3 + k] += SPEC13[i * 3 + k] * r; }
    for (let k = 0; k < 3; k++) out[j * 3 + k] = clamp01(out[j * 3 + k]);
  }
  return out;
}
const COAT = coatTable(470, 55, 0.45);

// ---------------------------------------------------------------------------------------------------------------
// GLSL
const COMMON = /* glsl */ `
const float PI = 3.14159265;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// (a light that is not a number is none: one stray pixel would spread through the glow and the lens)
vec3 safe3(vec3 c) { return (any(isnan(c)) || any(isinf(c))) ? vec3(0.0) : c; }
// an edge blurred over s either side (the integral of a normalised parabolic kernel: smoothstep)
float edge(float d, float s) { float t = clamp(d / max(s, 1e-6), -1.0, 1.0); return 0.5 + t * (0.75 - 0.25 * t * t); }
// a box of half width h at x, blurred by s (the blur keeps its light: narrower than the blur, it is dimmer, not cut)
float boxb(float x, float h, float s) { return max(edge(h - x, s) + edge(h + x, s) - 1.0, 0.0); }
// the split sum's scale and bias (Karis's fit), from a perceptual roughness and n.v
vec2 envAB(float r, float c) {
  vec4 k = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(k.x * k.x, exp2(-9.28 * c)) * k.x + k.y;
  return vec2(-1.04, 1.04) * a + k.zw;
}
`;

// The studio the dive's ball hangs in (the page's frame: x right, y up, z toward the viewer). Its key is visuals.js's
// (a large softbox above and to the left), but a softbox as a photograph shows one: its diffuser hottest in the middle
// and half as bright at its corners, its fabric edge feathered over a tenth of it, never a slab with a cut edge.
const BALL = /* glsl */ `
const vec3 KEY = ${dir(-0.45, 0.76, 0.47)};
const vec3 KEY_U = ${dir(0.47, 0, 0.45)};
const vec3 FILL = ${dir(0.8, 0.1, 0.6)};
const vec3 FILL_U = ${dir(0.6, 0, -0.8)};
const vec3 STRIP = ${dir(0.8, -0.1, -0.58)};
const vec3 STRIP_U = ${dir(-0.58, 0, -0.8)};
vec2 spin;
vec3 turn(vec3 v) { return vec3(spin.x * v.x - spin.y * v.y, spin.y * v.x + spin.x * v.y, v.z); }
// a softbox at unit distance toward c (its side u, half sizes hs in tangent units), its own fall (x, y weights, how
// much), seen through a spread of s (the coat, a pixel, the lens's defocus; tangent units)
float softbox(vec3 r, vec3 c, vec3 u, vec2 hs, float s, vec3 fall) {
  float z = dot(r, c);
  if (z <= 0.05) return 0.0;
  vec2 q = vec2(dot(r, u), dot(r, cross(c, u))) / z, f = 0.1 * hs;
  float b = boxb(q.x, hs.x, sqrt(s * s + f.x * f.x)) * boxb(q.y, hs.y, sqrt(s * s + f.y * f.y));
  vec2 e = q / hs * fall.xy;
  return b * max(1.0 - fall.z * dot(e, e), 0.0);
}
// the key: an octabox (an eight-sided softbox, as product photographers hang over a glossy thing), so its reflection is
// the soft oval catch-light of a photograph: hottest at its middle (the lamp behind the diffuser), falling to half at
// its rim, its fabric edge feathered; spread by s like the rest
float octabox(vec3 r, vec3 c, vec3 u, vec2 hs, float s) {
  float z = dot(r, c);
  if (z <= 0.05) return 0.0;
  vec2 q = abs(vec2(dot(r, u), dot(r, cross(c, u))) / z / hs);
  float d = mix(length(q), max(max(q.x, q.y), 0.7071 * (q.x + q.y) * 0.96), 0.3), w = sqrt(s * s / (hs.x * hs.y) + 0.03);
  return edge(1.0 - d, w) * max(1.0 - 0.5 * d * d, 0.0) / (1.0 + 1.6 * w * w);      // (spread wider, dimmer: its light kept, so a defocused key is a large dim disc)
}
// all of it: the field behind (every direction into the page meets it: the ball hangs well before it, so its rim
// gives the field back), a dim room before it (its ceiling a little lit by the key's spill), the key, a broad dim fill
// on the right (so the ball's right side has a form), and a narrow strip behind it on the right, tapered at its ends
// (the key an octabox: see above)
vec3 studio(vec3 rw, float s, vec3 ground, float key) {
  vec3 r = turn(rw);
  float back = edge(-r.z, s + 0.04);
  vec3 room = vec3(0.016, 0.0155, 0.015) * (1.0 + 1.5 * smoothstep(-0.1, 0.9, r.y)) + vec3(0.09, 0.087, 0.083) * (1.0 - edge(r.y + 0.12, s + 0.05)) * (0.5 + 0.5 * max(dot(r, normalize(vec3(-0.4, -1.0, 0.6))), 0.0));
  vec3 c = mix(room, ground, back);
  c += key * octabox(r, KEY, KEY_U, vec2(0.4, 0.33), s);
  c += 0.14 * octabox(r, FILL, FILL_U, vec2(0.65, 0.8), max(s, 0.3));      // (a round diffuser, feathered: no straight edge anywhere)
  c += 4.0 * softbox(r, STRIP, STRIP_U, vec2(0.035, 0.42), s, vec3(0.0, 1.0, 0.65));
  return c;
}
`;

// (for visuals.js, so the site's balls can be lit as this one is: plain GLSL ES 3.00 with no uniforms, defining PI,
// hash12, lum, safe3, edge, boxb, envAB, spin, turn, softbox and studio, which replace that file's own of those names)
export const BALL_STUDIO_GLSL = COMMON + BALL;

const VS_TRI = /* glsl */ `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// The materials, baked once (512 square each, tiling, one layer apiece): 0 the slab's concrete (its albedo's
// variation, roughness, scuffs), 1 the granite's crystals (albedo, coded as the square root of four times it; how much
// of a polished facet each crystal has), 2 the crystals' facets (their tilt, their roughness), 3 the steel's grain (fine
// and coarse, scratches, roughness), 4 the ball's history (dust, smudges and two prints, fine wiping scratches, a slow
// micro-roughness).
const FS_BAKE = /* glsl */ `#version 300 es
precision highp float;
uniform int uLayer;
out vec4 outColour;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p, vec2 P) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  float a = hash12(mod(i, P)), b = hash12(mod(i + vec2(1.0, 0.0), P)), c = hash12(mod(i + vec2(0.0, 1.0), P)), d = hash12(mod(i + 1.0, P));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p, vec2 P, int n) {
  float s = 0.0, a = 0.5, t = 0.0;
  for (int i = 0; i < 6; i++) { if (i >= n) break; s += a * vnoise(p, P); t += a; p *= 2.0; P *= 2.0; a *= 0.5; }
  return s / t;
}
// cells (Worley), tiling: x the nearest's distance, y the gap to the next, zw the nearest cell's own two numbers
vec4 cells(vec2 p, float P) {
  vec2 i = floor(p), f = fract(p), id = vec2(0.0);
  float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), c = mod(i + g, P), r = g + hash22(c + 0.37) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = hash22(c + 7.13); } else if (d < d2) d2 = d;
  }
  return vec4(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
vec2 wrap(vec2 d) { return d - floor(d + 0.5); }
void main() {
  vec2 uv = gl_FragCoord.xy / 512.0;
  vec4 o = vec4(0.0);
  if (uLayer == 0) {
    // power-trowelled concrete: a cloudy mottle, the fine aggregate, pores, the trowel's burnished swirls, scuffs
    float m = fbm(uv * 3.0, vec2(3.0), 5), m2 = fbm(uv * 11.0 + 7.0, vec2(11.0), 3);
    vec4 ag = cells(uv * 90.0, 90.0), pc = cells(uv * 170.0, 170.0);
    float fines = mix(0.9, 1.12, ag.z) * (0.95 + 0.05 * smoothstep(0.0, 0.08, ag.y));
    float pore = step(pc.z, 0.05) * (1.0 - smoothstep(0.12, 0.26, pc.x));
    float sw = 0.0;
    for (int i = 0; i < 7; i++) {
      vec2 d = wrap(uv - hash22(vec2(float(i), 3.7)));
      float r = length(d), h = hash12(vec2(float(i), 9.1));
      sw += (0.5 + 0.5 * sin(r * 6.2832 * (6.0 + 6.0 * h) + h * 6.0)) * exp(-r * r / (0.02 + 0.03 * h));
    }
    float alb = (0.78 + 0.44 * m) * (0.92 + 0.16 * m2) * fines * (1.0 - 0.55 * pore);
    float rough = clamp(0.55 + 0.3 * (m2 - 0.5) - 0.2 * min(sw, 1.0) + 0.25 * pore, 0.0, 1.0);
    float scuff = smoothstep(0.64, 0.82, fbm(uv * vec2(18.0, 4.0) + 3.0, vec2(18.0, 4.0), 3));
    o = vec4(0.5 * alb, rough, scuff, 1.0);
  } else if (uLayer == 1 || uLayer == 2) {
    // granite (a dark grey, as G654), honed: a matrix of grey feldspar crystals, each a little lighter or darker than
    // the next, and between them smaller grains, dark ones (biotite, hornblende) gathered where crystals meet, and a few
    // pale ones (quartz) in loose clusters; a stone's contrast, not a print's (the speckle of one size read as static)
    vec4 cL = cells(uv * 30.0, 30.0), cS = cells(uv * 92.0, 92.0);
    float k = fbm(uv * 4.0, vec2(4.0), 3), k2 = fbm(uv * 12.0 + 3.1, vec2(12.0), 2);
    float seam = 1.0 - smoothstep(0.04, 0.3, cL.y);
    float black = step(cS.z, 0.1 + 0.26 * seam + 0.1 * (1.0 - k2)), pale = step(0.945 - 0.05 * k, cS.z) * (1.0 - black);
    vec3 col = vec3(0.066, 0.066, 0.069) * (0.84 + 0.32 * cL.w) * (0.92 + 0.16 * k);
    col = mix(col, vec3(0.021, 0.021, 0.023) * (0.85 + 0.3 * cS.w), black);
    col = mix(col, vec3(0.15, 0.147, 0.14) * (0.85 + 0.3 * cS.w), pale);
    col *= 0.86 + 0.14 * smoothstep(0.0, 0.05, cL.y);
    // (the facets: each feldspar crystal's cleavage tilted its own way, and in alpha its square, so a mipmap's average of
    // both gives how much tilt the averaging has hidden, and a far or small crystal's glint is spread by it rather than
    // flickering on and off)
    vec2 ft = fract(cL.zw * vec2(13.7, 29.3));
    if (uLayer == 1) o = vec4(sqrt(col * 4.0), black > 0.5 ? 0.9 : pale > 0.5 ? 0.3 : 0.2 + 0.45 * cL.w);
    else o = vec4(ft, 0.3 + 0.5 * fract(cL.z * 51.1), 2.0 * dot(ft - 0.5, ft - 0.5));
  } else if (uLayer == 3) {
    // brushed stainless: fine lines along the grain (x), coarser streaks, a few fine scratches across it
    float fine = vnoise(vec2(uv.x * 3.0, uv.y * 512.0), vec2(3.0, 512.0));
    float med = vnoise(vec2(uv.x * 2.0, uv.y * 90.0), vec2(2.0, 90.0));
    float streak = fbm(vec2(uv.x, uv.y * 40.0), vec2(1.0, 40.0), 3);
    float sc = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 d = wrap(uv - hash22(vec2(float(i), 1.3))), a = normalize(hash22(vec2(float(i), 5.1)) - 0.5 + 1e-3);
      float along = dot(d, a), across = abs(d.x * a.y - d.y * a.x);
      sc += (1.0 - smoothstep(0.0, 0.0012, across)) * step(abs(along), 0.05 + 0.1 * hash12(vec2(float(i), 2.2)));
    }
    o = vec4(0.6 * fine + 0.4 * med, streak, min(sc, 1.0), vnoise(uv * 8.0, vec2(8.0)));
  } else {
    // the ball's history: dust specks; soft smudges and two fingerprints (whorled ridges in an oval); fine arcs where it
    // was wiped; a slow variation of its coat's roughness
    vec4 dc = cells(uv * 96.0, 96.0);
    float dust = step(dc.z, 0.016) * (1.0 - smoothstep(0.02, 0.04 + 0.1 * dc.w, dc.x));
    float sm = smoothstep(0.58, 0.82, fbm(uv * 3.0 + 1.7, vec2(3.0), 4));
    float pr = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 d = wrap(uv - (i == 0 ? vec2(0.31, 0.62) : vec2(0.74, 0.27)));
      float an = i == 0 ? 0.5 : -0.8;
      d = mat2(cos(an), sin(an), -sin(an), cos(an)) * d;
      float e = length(d * vec2(1.0, 1.35)), wob = fbm(uv * 20.0, vec2(20.0), 2);
      pr = max(pr, (0.5 + 0.5 * sin(e * 6.2832 * 52.0 + wob * 9.0)) * (1.0 - smoothstep(0.02, 0.07, e)) * (0.4 + 0.6 * wob));
    }
    float sc = 0.0;
    for (int i = 0; i < 12; i++) {
      vec2 d = wrap(uv - hash22(vec2(float(i), 11.3)));
      float R = 0.1 + 0.32 * hash12(vec2(float(i), 4.4)), a = atan(d.y, d.x), a0 = 6.2832 * hash12(vec2(float(i), 8.8));
      sc += (1.0 - smoothstep(0.0, 0.0011, abs(length(d) - R))) * smoothstep(0.8, 0.95, cos(a - a0)) * 0.7;
    }
    o = vec4(dust, max(sm * 0.6, pr * 0.45), min(sc, 1.0), fbm(uv * 16.0, vec2(16.0), 3));
  }
  outColour = o;
}`;

// The stage inside: the panels where they stand, the two lamps, the coating, the slab. Shared by the slab's pass and
// the panels'.
const STAGE = /* glsl */ `
uniform vec4 uPanels[3];      // each panel's place on the slab (x, z) and its heading (cos, sin)
uniform vec4 uShape;          // the panels' curve: its radius, half its arc (rad), their height, which is the glass
uniform float uFloorY;
// the lamps: 0 the key (a softbox overhead), 1 the front (a large softbox behind the camera), 2 the strip (a narrow
// louvred strip behind the camera on the left); each its middle, half its sides (vectors; its face looks along U x V),
// and its light: radiance (as the lamps are now), how narrow its beam (a cosine's power), its diffuser's fall
uniform vec3 uLampC[3];
uniform vec3 uLampU[3];
uniform vec3 uLampV[3];
uniform vec3 uLampL[3];
uniform vec2 uLampA[3];       // and its half sizes across and up, for its shadows' penumbra
uniform vec3 uCoatTab[9];     // the coating's reflectance (R, G, B) at incidence cos 0, 1/8, ... 1
uniform vec4 uSlab;           // the concrete's tile (world), the saw cuts' cell (world), its albedo, a cut's width (world)
uniform sampler2DArray uMat;
// the room's own dark, where no lamp reaches: its walls far off in the black, and the slab beyond the lamps' reach
const vec3 ROOM = vec3(0.00011, 0.00012, 0.00014);

// a point (world) in a panel's own frame (x along its chord, y up from the slab, z toward its hollow)
vec3 toPanel(int i, vec3 p) { vec4 P = uPanels[i]; vec3 d = vec3(p.x - P.x, p.y - uFloorY, p.z - P.y); return vec3(d.x * P.z + d.z * P.w, d.y, -d.x * P.w + d.z * P.z); }
// the coating's reflectance at incidence cos c: a band that moves to shorter waves as the light comes in more steeply
vec3 coatR(float c) { float x = clamp(c, 0.0, 1.0) * 8.0; int i = int(min(x, 7.0)); return mix(uCoatTab[i], uCoatTab[i + 1], x - float(i)); }
// how much of a rectangle of light (middle C, half sides U, V) a Lambert surface at P facing N sees (its form factor,
// in closed form; corners below the surface's horizon brought up to it)
float formFactor(vec3 P, vec3 N, vec3 C, vec3 U, vec3 V) {
  if (dot(P - C, cross(U, V)) <= 0.0) return 0.0;
  vec3 v[4];
  v[0] = C - U - V - P; v[1] = C + U - V - P; v[2] = C + U + V - P; v[3] = C - U + V - P;
  for (int i = 0; i < 4; i++) { float d = dot(v[i], N); if (d < 0.0) v[i] -= N * (d * 1.001 - 1e-4); v[i] = normalize(v[i]); }
  float s = 0.0;
  for (int i = 0; i < 4; i++) { vec3 a = v[i], b = v[(i + 1) & 3], c = cross(a, b); float l = length(c); if (l > 1e-6) s += acos(clamp(dot(a, b), -0.9999, 0.9999)) * dot(c / l, N); }
  return abs(s) / (2.0 * PI);
}
// a lamp's light on a Lambert surface at P facing N (its beam narrowed by its louvres)
float lampFF(int k, vec3 P, vec3 N) {
  vec3 C = uLampC[k], U = uLampU[k], V = uLampV[k];
  float f = formFactor(P, N, C, U, V);
  if (f > 0.0 && uLampL[k].y > 0.0) f *= pow(max(dot(normalize(cross(U, V)), normalize(P - C)), 0.0), uLampL[k].y);
  return f * uLampL[k].x;
}
// the same, roughly (the lamp as a point with its area), for what a glossy surface gives back of the slab
float lampPt(int k, vec3 q, vec3 N) {
  vec3 U = uLampU[k], V = uLampV[k], n = normalize(cross(U, V)), d = uLampC[k] - q;
  float r2 = dot(d, d), A = 4.0 * length(U) * length(V);
  vec3 l = d * inversesqrt(r2);
  float cl = max(dot(n, -l), 0.0);
  return uLampL[k].x * A * cl * (uLampL[k].y > 0.0 ? pow(cl, uLampL[k].y) : 1.0) * max(dot(N, l), 0.0) / (PI * (r2 + 0.25 * A));
}
// a lamp as a surface gives it back: where the reflected ray from P meets the lamp's plane, its light there (its own
// fall from its middle, its beam), spread by the surface (sa, sb: the ray's spread, rad, along the lamp's two sides).
// (No switch anywhere: as the ray turns edge on to the lamp's face its light fades over a few degrees, so a lamp's
// reflection slides onto a face as the face turns. The front softbox is a graduated scrim, as glass is lit for a
// photograph: its light falls from its top to nothing at its foot, its edges feathered, so a glossy face gives it back
// as a gradient, never as a flat block with a hard lower edge.)
float lampSpec(int k, vec3 P, vec3 R, float sa, float sb) {
  vec3 C = uLampC[k], U = uLampU[k], V = uLampV[k], n = normalize(cross(U, V));
  float dn = dot(R, n), face = smoothstep(0.0, 0.12, -dn);
  if (face <= 0.0) return 0.0;
  float t = dot(C - P, n) / dn;
  if (t <= 0.0) return 0.0;
  vec3 h = P + R * t - C;
  float lu = length(U), lv = length(V), cs = sqrt(-dn), fe = k == 1 ? 0.3 : 0.07;
  vec2 q = vec2(dot(h, U) / lu, dot(h, V) / lv), e = q / vec2(lu, lv);
  float m = boxb(q.x, lu, t * sa / cs + fe * lu) * boxb(q.y, lv, t * sb / cs + fe * lv);
  float g = k == 1 ? 1.0 - smoothstep(-0.75, 1.05, e.y) : 1.0;      // (the scrim's V runs down it)
  return face * g * uLampL[k].x * m * max(1.0 - uLampL[k].z * 0.5 * dot(e, e), 0.0) * pow(-dn, uLampL[k].y);
}
// what of a lamp's light on its way from q to its middle L gets past the panels: 1; 0 where a panel stands in it;
// through the glass, what its coating lets by. Each panel is met as its curve, and its outline (its ends, its top)
// shades over a band that widens with the distance from q, as an area light's shadow does (a: the lamp's half sizes,
// across and up): a shadow hard at a panel's foot and soft away from it.
vec3 pastPanels(vec3 q, vec3 L, vec2 a) {
  vec3 k = vec3(1.0);
  float reach = uShape.x * sin(uShape.y) * 1.05 + 0.1 + max(a.x, a.y);
  for (int i = 0; i < 3; i++) {
    vec2 a2 = q.xz - uPanels[i].xy, d2 = L.xz - q.xz;
    float s = clamp(-dot(a2, d2) / max(dot(d2, d2), 1e-8), 0.0, 1.0);
    if (length(a2 + d2 * s) > reach) continue;
    vec3 a0 = toPanel(i, q), d = toPanel(i, L) - a0;
    vec2 o = vec2(a0.x, a0.z - uShape.x);
    float A = dot(d.xz, d.xz), B = dot(o, d.xz), C = dot(o, o) - uShape.x * uShape.x, disc = B * B - A * C;
    if (disc <= 0.0 || A < 1e-8) continue;
    float t = (-B - sqrt(disc)) / A;
    if (t <= 0.0 || t >= 1.0) continue;
    vec3 h = a0 + d * t;
    float ph = atan(h.x, uShape.x - h.z);
    vec2 w = max(a * t, vec2(0.004 * uShape.z));
    float cov = clamp(0.5 + (uShape.y - abs(ph)) * uShape.x / (2.0 * w.x), 0.0, 1.0) * clamp(0.5 + (uShape.z - h.y) / (2.0 * w.y), 0.0, 1.0);
    if (cov <= 0.0) continue;
    vec3 through = float(i) == uShape.w ? 0.9 * (1.0 - coatR(abs(dot(normalize(d), vec3(-sin(ph), 0.0, cos(ph)))))) : vec3(0.0);
    k *= mix(vec3(1.0), through, cov);
  }
  return k;
}
// the key's light the glass gives back onto the slab before it: the ray from q toward the key's mirror image (in the
// pane's plane) through the pane
vec3 offGlass(vec3 q, vec3 L) {
  int i = int(uShape.w);
  if (i < 0) return vec3(0.0);
  vec3 a = toPanel(i, q), b = toPanel(i, L);
  if (a.z <= 0.05 || b.z <= 0.05) return vec3(0.0);
  b.z = -b.z;
  vec3 h = mix(a, b, a.z / (a.z - b.z));
  float m = boxb(h.x, uShape.x * sin(uShape.y), 0.05 * uShape.z) * edge(h.y, 0.03 * uShape.z) * edge(uShape.z - h.y, 0.03 * uShape.z);
  if (m <= 0.0) return vec3(0.0);
  vec3 d = b - a;
  float r2 = dot(d, d), A = 4.0 * length(uLampU[0]) * length(uLampV[0]), cy = max(d.y, 0.0) * inversesqrt(r2);
  return m * coatR(abs(d.z) * inversesqrt(r2)) * A * cy * cy / (PI * (r2 + 0.25 * A));
}
// the slab's light: the key's and the strip's (each as a point with its area: far enough above the slab that the closed
// form changes nothing of the pool), past the panels; the glass's azure off it (the front softbox is gridded: its light
// falls on the panels, never on the slab)
vec3 slabLight(vec3 q) {
  vec3 N = vec3(0.0, 1.0, 0.0), e = vec3(0.0);
  float f0 = lampPt(0, q, N), f2 = lampPt(2, q, N);
  if (f0 > 1e-6) e += f0 * pastPanels(q, uLampC[0], uLampA[0]) + uLampL[0].x * 0.5 * offGlass(q, uLampC[0]);
  if (f2 > 1e-6) e += f2 * pastPanels(q, uLampC[2], uLampA[2]);
  return e;
}
// the panels' feet: how near q is to one (world), for the contact's dark
float nearFoot(vec3 q) {
  float d = 1e9;
  for (int i = 0; i < 3; i++) {
    vec3 a = toPanel(i, q);
    float ph = clamp(atan(a.x, uShape.x - a.z), -uShape.y, uShape.y);
    d = min(d, length(a.xz - vec2(uShape.x * sin(ph), uShape.x - uShape.x * cos(ph))));
  }
  return d;
}
// the saw cuts (a groove every cell, both ways): x the share of the pixel in a groove's dark, y in its lit lip (the
// wall that faces the key, the far wall seen from before it); pw: a pixel's width there (world)
vec2 cuts(vec3 q, vec2 pw) {
  vec2 c = q.xz / uSlab.y + vec2(0.37, 0.21), f = fract(c + 0.5) - 0.5, d = f * uSlab.y;      // (the grid set off the camera's axis: no cut runs down the middle of the window, under the words)
  vec2 side = sign(uLampC[0].xz - q.xz), lipAt = -side * 0.75 * uSlab.w;
  vec2 ww = max(vec2(uSlab.w), pw), g = clamp((0.5 * ww - abs(d)) / pw + 0.5, 0.0, 1.0) * (uSlab.w / ww);
  vec2 lw = max(vec2(0.45 * uSlab.w), pw), l = clamp((0.5 * lw - abs(d - lipAt)) / pw + 0.5, 0.0, 1.0) * (0.45 * uSlab.w / lw);
  vec2 far = smoothstep(0.25, 0.7, pw / uSlab.y);          // (where a cell is under a pixel or two, its average)
  g = mix(g, vec2(uSlab.w / uSlab.y), far); l = mix(l, vec2(0.45 * uSlab.w / uSlab.y), far);
  return vec2(max(g.x, g.y), max(l.x, l.y) * (1.0 - max(g.x, g.y)));
}
// the slab, roughly, as a glossy panel gives it back: the lamps' light on its mean colour
vec3 slabSeen(vec3 q) {
  vec3 N = vec3(0.0, 1.0, 0.0);
  return vec3(uSlab.z) * (lampPt(0, q, N) + lampPt(2, q, N));
}
`;

// The slab: each pixel's ray meets its plane. Out: its light, and its distance (for the lens).
const FS_FLOOR = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec2 uVp;
uniform vec3 uCam;
uniform mat3 uRot;           // the camera's right, up and back
uniform vec2 uTan;
uniform vec2 uShift;         // the lens's shift sideways and its rise (NDC)
uniform sampler2D uRefl;     // the panels mirrored in it, small
uniform vec2 uReflPx;
uniform float uReflK;
uniform float uEnc;
${COMMON}
${STAGE}
out vec4 outColour;
void main() {
  vec2 ndc = gl_FragCoord.xy / uVp * 2.0 - 1.0;
  vec3 rd = normalize(uRot * vec3((ndc - uShift) * uTan, -1.0));
  // the dark of the room above the slab's horizon: as dark as the slab is where the lamps no longer reach it, so the far
  // floor meets it without a line (it was paler than the far slab: a dark band lay under the horizon, a box in the dark)
  vec3 sky = ROOM;
  float t = min((uFloorY - uCam.y) / min(rd.y, -1e-5), 1e4);
  vec3 q = uCam + rd * t, V = -rd;
  // the concrete (two scales of it, so its tile never repeats in view; fetched for every pixel, outside any branch)
  vec4 tx = texture(uMat, vec3(q.xz / uSlab.x, 0.0)), tx2 = texture(uMat, vec3(q.xz / (uSlab.x * 3.7) + 0.31, 0.0));
  vec2 pw = max(fwidth(q.xz), vec2(1e-5));
  vec3 col = sky;
  float dist = 1e3;
  if (rd.y < -1e-5) {
    dist = t;
    float alb = uSlab.z * (2.0 * tx.r) * (0.82 + 0.36 * tx2.r) * (1.0 + 0.25 * tx.b);
    float rough = clamp(0.62 * (0.75 + 0.5 * tx.g) * (0.85 + 0.3 * tx2.g) + 0.25 * tx.b, 0.25, 0.95);
    vec2 g = cuts(q, pw);
    vec3 E = slabLight(q);
    float foot = nearFoot(q), ao = 1.0 - 0.5 * exp(-foot / (0.035 * uShape.z)) - 0.18 * exp(-foot / (0.25 * uShape.z));
    vec3 amb = vec3(0.0012, 0.0012, 0.0013) * (1.0 - 0.5 * exp(-foot / (0.4 * uShape.z)));
    col = alb * (E * ao + amb);
    // the cuts: dark in them, their far wall lit by the key
    col *= 1.0 - 0.55 * g.x;
    col += g.y * alb * 1.2 * E;
    // its sheen: the lamps given back by a rough polished slab, more toward the horizon (Fresnel)
    float c = max(V.y, 0.0);
    vec2 AB = envAB(rough, c);
    float F = 0.04 * AB.x + AB.y, sp = 2.0 * rough * rough;
    vec3 R = reflect(rd, vec3(0.0, 1.0, 0.0));
    col += F * (lampSpec(0, q, R, sp, sp) + lampSpec(2, q, R, sp, sp)) * ao * (1.0 - 0.8 * g.x);
    // the panels in it: faint, smeared as a rough floor smears them (most down the window), stronger toward the horizon
    vec2 uv = gl_FragCoord.xy / uVp;
    vec3 rf = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      float fi = float(i) + 0.5, r = sqrt(fi / 4.0), a = fi * 2.39996;
      rf += textureLod(uRefl, uv + uReflPx * vec2(1.2 * cos(a), 4.0 * sin(a) - 1.5) * r * 2.0, 0.0).rgb;
    }
    col += rf / 4.0 * uReflK * F * 4.0 * (1.0 - 0.6 * rough) * (1.0 - 0.8 * g.x);
    col = mix(sky, col, smoothstep(0.0, 0.006, -rd.y));
  }
  col = safe3(col);
  outColour = vec4(uEnc > 0.5 ? col / (1.0 + col) : col, dist);
}`;

const VS_PANEL = /* glsl */ `#version 300 es
in vec4 aG;                  // its place on the panel: along its arc (-1..1), up it (0..1), through it (0 the face, 1 the back), its face (0 front, 1 back, 2 top, 3 an end)
uniform mat4 uVP;
uniform vec4 uPanel;         // where it stands (x, z) and its heading (cos, sin)
uniform vec4 uShape;
uniform float uThickness;
uniform float uFloorY;
uniform float uMirror;
uniform vec2 uVpx;           // the target (px)
// (centroid: in a multisampled pixel the face only partly covers, these are taken inside the face, never extrapolated
// past its edge, where a bevel's distance would go negative and light the pixel as if it were all bevel: the dots that
// ran along a panel's top edge)
centroid out vec3 vPos;
centroid out vec3 vN;
centroid out vec3 vT;
centroid out vec2 vFace;
flat out int vPart;
out float vThin;             // (the top and the ends: how much of the width they are drawn at they really are)
vec3 lpOf(vec4 g) { float ph = g.x * uShape.y, r = uShape.x + g.z * uThickness; return vec3(r * sin(ph), g.y * uShape.z, uShape.x - r * cos(ph)); }
vec3 wOf(vec3 lp) { vec4 P = uPanel; return vec3(P.x + P.z * lp.x - P.w * lp.z, uFloorY + lp.y, P.y + P.w * lp.x + P.z * lp.z); }
void main() {
  float ph = aG.x * uShape.y, R = uShape.x, sp = sin(ph), cp = cos(ph);
  vec3 lp = lpOf(aG);
  int part = int(aG.w + 0.5);
  vec3 ln = part == 0 ? vec3(-sp, 0.0, cp) : part == 1 ? vec3(sp, 0.0, -cp) : part == 2 ? vec3(0.0, 1.0, 0.0) : sign(aG.x) * vec3(cp, 0.0, sp);
  vec3 lt = vec3(cp, 0.0, sp);
  float arc = (aG.x + 1.0) * R * uShape.y;
  vFace = part == 3 ? vec2(aG.z * uThickness, lp.y) : part == 2 ? vec2(arc, aG.z * uThickness) : vec2(arc, lp.y);
  vec4 P = uPanel;
  vec3 w = vec3(P.x + P.z * lp.x - P.w * lp.z, uFloorY + lp.y, P.y + P.w * lp.x + P.z * lp.z);
  vN = vec3(P.z * ln.x - P.w * ln.z, ln.y, P.w * ln.x + P.z * ln.z);
  vT = vec3(P.z * lt.x - P.w * lt.z, lt.y, P.w * lt.x + P.z * lt.z);
  vPos = w;
  vPart = part;
  if (uMirror > 0.5) w.y = 2.0 * uFloorY - w.y;
  vec4 c = uVP * vec4(w, 1.0);
  vThin = 1.0;
  if (part >= 2 && uMirror < 0.5) {
    // (its partner through the panel's thickness: the two edges' distance on the screen is how wide it really is)
    vec4 co = uVP * vec4(wOf(lpOf(vec4(aG.xy, 1.0 - aG.z, aG.w))), 1.0);
    if (c.w > 1e-3 && co.w > 1e-3) {
      vec2 d = (c.xy / c.w - co.xy / co.w) * 0.5 * uVpx;
      float len = length(d);
      vThin = clamp(len / 2.0, 0.0, 1.0);
      if (aG.z > 0.5 && len < 2.0) c.xy += (len > 1e-3 ? d / len : vec2(0.0, 1.0)) * (2.0 - len) / (0.5 * uVpx) * c.w;
    }
  }
  gl_Position = c;
}`;

// A panel: its material under the three lamps. Granite: honed (a soft sheen), its crystals' facets glinting sharper,
// its numeral V-cut and left unpolished (paler). Steel: brushed along its length (the lamps drawn out across the grain),
// four countersunk screws, its numeral struck into it. Glass: a dichroic coating (azure given back, amber let through,
// both moving with the angle), its edges the green of float glass, its numeral sandblasted (frosted, milky). Each face
// gives back the lamps and the slab before it as its roughness spreads them. Out: its light, and its distance.
const FS_PANEL = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec3 uEye;
uniform float uMirror;
uniform int uMatId;
uniform int uPass;           // the glass: 0 what lies behind it, filtered (multiplied); 1 its own light (added)
uniform sampler2D uType;
uniform vec4 uMark;          // the numeral's box on the face (world, from its foot at the left end): x, y, size; its tile
uniform float uThickness;
uniform float uFpx;          // the camera's focal length (px of the drawing buffer)
uniform float uEnc;
centroid in vec3 vPos;
centroid in vec3 vN;
centroid in vec3 vT;
centroid in vec2 vFace;
flat in int vPart;
in float vThin;
out vec4 outColour;
${COMMON}
${STAGE}
// the room round the stage as a surface at P gives it back along R: the slab (lit), else the dark
vec3 roomSeen(vec3 P, vec3 R) {
  vec3 dark = ROOM;
  if (R.y > -0.01) return dark;
  return mix(dark, slabSeen(P + R * ((uFloorY - P.y) / R.y)), smoothstep(0.01, 0.08, -R.y));
}
float lamps(vec3 P, vec3 N) { return lampFF(0, P, N) + lampFF(1, P, N) + lampFF(2, P, N); }
// a lamp given back, over the height of the pixel where a chamfer is (four points up it: a lamp's edge crossing a bevel
// a pixel or two high is a line the pixel only partly holds, never a staircase of dashes along a slanting edge)
vec3 gdp = vec3(0.0);
float lspec(int k, vec3 P, vec3 R, float sa, float sb) {
  if (gdp.y == 0.0) return lampSpec(k, P, R, sa, sb);
  return 0.25 * (lampSpec(k, P - 0.375 * gdp, R, sa, sb) + lampSpec(k, P - 0.125 * gdp, R, sa, sb) + lampSpec(k, P + 0.125 * gdp, R, sa, sb) + lampSpec(k, P + 0.375 * gdp, R, sa, sb));
}
float lampsSpec(vec3 P, vec3 R, float s) { return lspec(0, P, R, s, s) + lspec(1, P, R, s, s) + lspec(2, P, R, s, s); }
void main() {
  vec3 P = vPos, N = normalize(vN), T = normalize(vT), V = normalize(uEye - P);
  if (uMirror > 0.5) V = normalize(vec3(uEye.x, 2.0 * uFloorY - uEye.y, uEye.z) - P);
  vec3 B = cross(N, T);
  B = dot(B, B) > 1e-8 ? normalize(B) : vec3(0.0, 1.0, 0.0);
  if (abs(B.y) < 0.5) B = vec3(0.0, 1.0, 0.0);
  float W = 2.0 * uShape.x * uShape.y, H = uShape.z;
  vec2 fw = vFace;
  vec2 dfw = fwidth(fw);
  float pxw = length(P - uEye) / uFpx, pw = pxw / max(abs(dot(N, V)), 0.2);      // (a pixel's size there, world)
  // the faces' chamfer: a bevel a few millimetres wide round the edge, turned 45 degrees out (its top catches the key)
  float kch = 0.0;
  vec3 Nch = N;
  if (vPart == 0 || vPart == 1) {
    float cw = 0.008 * H;
    vec4 d = vec4(fw.x, W - fw.x, fw.y, H - fw.y);
    float m = min(min(d.x, d.y), min(d.z, d.w));
    bool sideways = d.x == m || d.y == m;
    vec3 out1 = d.w == m ? vec3(0.0, 1.0, 0.0) : d.z == m ? vec3(0.0, -1.0, 0.0) : d.x == m ? -T : T;
    // (a pixel's reach across the bevel: on a panel turned away its edge slants across the window, and a pixel then
    // spans more of the bevel than its size says, so its own measure is taken too, across that edge only (the nearest
    // edge's distance changes its slope where two meet), or the bevel steps into dashes)
    float pe = max(sideways ? pxw / max(abs(dot(N, V)), 0.08) : pxw, sideways ? fwidth(fw.x) : fwidth(fw.y));
    // (its share of this pixel's footprint across the edge, of the part of it on the face (the rest is the edge's own
    // coverage); under two pixels the bevel is drawn two wide at its light's share, so the sum along the edge is even)
    float cwe = max(cw, 2.0 * pe), lo = max(m - 0.5 * pe, 0.0), hi = m + 0.5 * pe;
    kch = clamp(max(min(hi, cwe) - lo, 0.0) / max(hi - lo, 1e-6), 0.0, 1.0) * cw / cwe;
    Nch = normalize(N + out1);
    if (kch > 0.0) gdp = vec3(0.0, 1.0, 0.0) * pxw;
  }
  // (the top and the ends seen nearly edge on are thinner than a pixel: drawn two pixels wide, their light scaled down
  // to what they really cover, so the line keeps its light along its length)
  float sliver = vPart >= 2 ? vThin : 1.0;
  if (uMirror > 0.5) {
    // (in the slab's reflection: its colour, roughly, fading up off the slab)
    vec3 base = uMatId == 0 ? vec3(0.05) : uMatId == 1 ? vec3(0.2, 0.205, 0.21) : vec3(0.02, 0.06, 0.1);
    outColour = vec4(base * (lamps(P, N) + 0.03) * exp(-(P.y - uFloorY) / (0.14 * H)), 1.0);
    return;
  }
  // the numeral (front face only): its mask, and the groove's slope from a softened copy of it
  float mark = 0.0;
  vec2 mg = vec2(0.0);
  if (vPart == 0) {
    vec2 tuv = (fw - uMark.xy) / uMark.z;
    if (tuv.x > -0.02 && tuv.x < 1.02 && tuv.y > -0.02 && tuv.y < 1.02) {
      vec2 uv = vec2((uMark.w + clamp(tuv.x, 0.0, 1.0)) / 3.0, 1.0 - clamp(tuv.y, 0.0, 1.0));
      mark = textureLod(uType, uv, max(log2(max(dfw.x / uMark.z * 768.0 / 3.0, 1e-3)), 0.0)).r;
      vec2 du = vec2(2.0 / 768.0, 0.0), dv = vec2(0.0, 2.0 / 256.0);
      mg = vec2(textureLod(uType, uv + du, 1.6).r - textureLod(uType, uv - du, 1.6).r, textureLod(uType, uv - dv, 1.6).r - textureLod(uType, uv + dv, 1.6).r);
    }
  }
  vec3 bounce = slabSeen(vec3(P.x, uFloorY, P.z) + vec3(N.x, 0.0, N.z) * 0.3 * H) * 0.35 * max(0.4 - 0.6 * N.y, 0.0);
  vec3 col;
  // (how far the normal turns across this pixel: every highlight is spread by twice it, so one drawn on a chamfer or a
  // cut is never thinner than a pixel and never breaks into a staircase of dashes along a slanting edge)
  // (and a machined chamfer is a little rounded and brushed: its highlight soft, so its fade along an edge is long and
  // smooth rather than a flicker of dashes)
  float naa = 2.0 * min(length(fwidth(N)), 0.5);
  if (uMatId == 0) {
    // granite
    // (its crystals sampled a little softer than the pixel: stone that small at a pixel's scale shimmered as the panel
    // moved by a fraction of one)
    vec2 gt = fw / (0.45 * H);
    vec4 ga = texture(uMat, vec3(gt, 1.0), 0.5), gf = texture(uMat, vec3(gt, 2.0), 0.5), gc = texture(uMat, vec3(fw / (2.3 * H) + 0.17, 1.0));
    vec3 alb = ga.rgb * ga.rgb * 0.25 * (0.88 + 0.24 * gc.r);
    // the cut: its walls slope into it, its stone rough and pale at the bottom of the V
    float cut = smoothstep(0.12, 0.45, mark);
    N = normalize(N + 2.4 * (mg.x * T + mg.y * B));
    alb = mix(alb, vec3(0.3, 0.296, 0.288) * (0.85 + 0.3 * ga.a), cut);
    float rough = mix(0.32, 0.85, cut);
    float NoV = max(dot(N, V), 1e-3), ao = 1.0 - 0.3 * cut * smoothstep(0.75, 1.0, mark);
    vec3 R = reflect(-V, N);
    col = alb * (lamps(P, N) + bounce + 0.0012) * ao;
    vec2 AB = envAB(rough, NoV);
    float F = 0.045 * AB.x + AB.y, s = sqrt(4.0 * rough * rough * rough * rough + naa * naa);
    col += F * (lampsSpec(P, R, s) + roomSeen(P, R)) * ao;
    // the crystals' own faces, polished flat in the hone: each tilted a little, so some catch a lamp. Where a pixel
    // holds several crystals the mipmap gives their mean tilt, and the variance of their tilts widens the glint (its
    // light kept), so a crystal smaller than a pixel never twinkles as the camera moves
    vec2 tm = gf.rg - 0.5;
    float tvar = max(0.5 * gf.a - dot(tm, tm), 0.0);
    vec3 Nf = normalize(N + tm.x * 0.5 * T + tm.y * 0.5 * B);
    vec3 Rf = reflect(-V, Nf);
    float sf = sqrt(0.0009 + naa * naa + 2.5 * tvar);
    col += 0.04 * ga.a * (lspec(0, P, Rf, sf, sf) + lspec(2, P, Rf, sf, sf)) * (1.0 - cut);
    if (kch > 0.0) {      // (the bevel, polished in the hone: its own light, by its share of the pixel)
      vec3 Rb = reflect(-V, Nch);
      vec2 ABb = envAB(0.3, max(dot(Nch, V), 1e-3));
      col = mix(col, alb * (lamps(P, Nch) + 0.0012) + (0.045 * ABb.x + ABb.y) * (lampsSpec(P, Rb, 0.12) + roomSeen(P, Rb)), kch);
    }
  } else if (uMatId == 1) {
    // brushed stainless: a metal (no diffuse), its grain along T, the lamps drawn out across it
    vec4 sa = texture(uMat, vec3(fw / (0.35 * H), 3.0));
    // the screws: countersunk, flush, a hex socket each; the struck numeral: a recess with sloped walls, its floor
    // smooth (not brushed)
    float inset = 0.075 * H;
    vec2 sc = vec2(fw.x < 0.5 * W ? inset : W - inset, fw.y < 0.5 * H ? inset : H - inset);
    float rs = length(fw - sc), sr = 0.026 * H;
    float head = 1.0 - smoothstep(sr - pw, sr + pw, rs), gap = (1.0 - smoothstep(0.0, 1.5 * pw, abs(rs - sr))) * 0.8;
    vec2 hx = abs(fw - sc);
    float socket = 1.0 - smoothstep(-pw, pw, max(hx.x * 0.866 + hx.y * 0.5, hx.y) - 0.0095 * H);
    float rec = smoothstep(0.4, 0.6, mark);
    N = normalize(N + 1.6 * (mg.x * T + mg.y * B));
    float NoV = max(dot(N, V), 1e-3);
    vec3 R = reflect(-V, N);
    vec3 F0 = vec3(0.56, 0.565, 0.57) * (0.93 + 0.14 * sa.r) * (1.0 - 0.25 * sa.b);
    float flat1 = max(head, rec), ax = mix(0.035 * (0.8 + 0.4 * sa.a), 0.08, flat1), ay = mix(0.22 * (0.8 + 0.4 * sa.g), 0.08, flat1);
    F0 *= mix(1.0, 0.75, head) * (1.0 - 0.85 * socket) * (1.0 - gap) * (1.0 - 0.45 * rec);
    vec2 AB = envAB(sqrt(0.5 * (ax + ay)), NoV);
    vec3 F = F0 * AB.x + AB.y * (1.0 - 0.85 * socket);
    float spec = 0.0;
    for (int k = 0; k < 3; k++) {
      vec3 lu = normalize(uLampU[k]), lv = normalize(uLampV[k]);
      spec += lspec(k, P, R, length(vec3(6.0 * ax * dot(T, lu), 2.0 * ay * dot(B, lu), naa)), length(vec3(6.0 * ax * dot(T, lv), 2.0 * ay * dot(B, lv), naa)));      // (across the grain wider than its roughness: a satin brush)
    }
    // the slab given back as the grain spreads it: a Gaussian lobe of the grain's width up and down the plate (two
    // widths either way, eight taps) and a little across it, so the lit pool slides over the plate as a gradient as it
    // turns, never a patch that switches on and off
    vec3 room = vec3(0.0);
    float wr = 0.0;
    for (int i = 0; i < 8; i++) {
      float x = (float(i) - 3.5) / 3.5, wi = exp(-2.0 * x * x);
      room += wi * roomSeen(P, normalize(R + x * 4.0 * ay * B + (float(i & 1) - 0.5) * 4.0 * ax * T));
      wr += wi;
    }
    room /= wr;
    col = F * (vec3(spec) + room);
    if (kch > 0.0) {      // (the bevel, machined and a little rounded: a soft highlight, by its share of the pixel)
      vec3 Rb = reflect(-V, Nch);
      vec2 ABb = envAB(0.25, max(dot(Nch, V), 1e-3));
      col = mix(col, (F0 * ABb.x + ABb.y) * (vec3(lampsSpec(P, Rb, 0.1)) + roomSeen(P, Rb)), kch);
    }
  } else {
    // dichroic glass
    float NoV = max(dot(N, V), 1e-3);
    vec3 R = reflect(-V, N), Rc = coatR(NoV);
    float frost = smoothstep(0.4, 0.6, mark);
    if (vPart == 3 || vPart == 2) {
      // its edges: float glass's green, the light carried inside the pane coming out at them
      vec3 green = vec3(0.3, 0.7, 0.55);
      col = green * (0.06 * lamps(P, N) + 0.012 * uLampL[0].x) + 0.04 * lampsSpec(P, R, 0.02);
      outColour = uPass == 0 ? vec4(vec3(mix(1.0, 0.55, sliver)), 1.0) : vec4(col * sliver, length(P - uEye));
      return;
    }
    if (uPass == 0) {
      // what lies behind it (already drawn): let through what the coating does not give back, less where frosted
      outColour = vec4(0.92 * (1.0 - Rc) * (1.0 - 0.75 * frost), 1.0);
      return;
    }
    // (the strip is flagged off the glass, as a photographer flags a light off glass: its reflection a quiet bar)
    float sg = sqrt(0.000144 + naa * naa);
    vec3 spec = vec3(lspec(0, P, R, sg, sg) + lspec(1, P, R, sg, sg) + 0.35 * lspec(2, P, R, sg, sg)) + roomSeen(P, R);
    // both faces give back: the coated one by its band, the bare one a twenty-fifth (through the coating twice)
    float Fb = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
    col = spec * (Rc + Fb * (1.0 - Rc) * (1.0 - Rc)) * (1.0 - frost);
    // the frosted numeral: a milky scatter of the lamps' light, and of the light through it
    col += frost * (0.3 * lamps(P, N) + 0.2 * bounce + 0.015 * uLampL[0].x);
    if (kch > 0.0) {      // (the bevel, ground and polished: what its coat and its bare glass give back, by its share of the pixel)
      vec3 Rb = reflect(-V, Nch), Rcb = coatR(max(dot(Nch, V), 1e-3));
      float Fbb = 0.04 + 0.96 * pow(1.0 - max(dot(Nch, V), 1e-3), 5.0);
      col = mix(col, (vec3(lspec(0, P, Rb, 0.06, 0.06) + lspec(1, P, Rb, 0.06, 0.06) + 0.35 * lspec(2, P, Rb, 0.06, 0.06)) + roomSeen(P, Rb)) * (Rcb + Fbb * (1.0 - Rcb) * (1.0 - Rcb)), kch);
    }
  }
  col = safe3(col * sliver);
  outColour = vec4(uEnc > 0.5 ? col / (1.0 + col) : col, length(P - uEye));
}`;

// The lens on the world inside: a depth of field gathered at half the size (Gustafsson's single pass: a nearer, sharper
// pixel is never covered by a farther blur). Out: the blurred light, and its own blur (px of the full size).
const FS_DOF = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcPx;
uniform vec3 uFocus;         // the focus (world), the aperture's reach (px per unit of |1/z - 1/zf|), the most (px)
uniform float uBlur;         // a blur over all of it (px: the lens focused short of it, on the glass)
out vec4 outColour;
float coc(float z) { return min(uFocus.z, uFocus.y * abs(1.0 / max(z, 0.05) - 1.0 / uFocus.x)) + uBlur; }
void main() {
  vec2 uv = gl_FragCoord.xy * 2.0 * uSrcPx;
  vec4 c0 = textureLod(uSrc, uv, 0.0);
  float r0 = coc(c0.a), R = min(uFocus.z + uBlur, 40.0);
  vec3 acc = c0.rgb;
  float tot = 1.0;
  if (R > 0.6) {
    for (int i = 0; i < 24; i++) {
      float fi = float(i) + 0.5, rad = sqrt(fi / 24.0) * R, a = fi * 2.39996323;
      vec4 s = textureLod(uSrc, uv + vec2(cos(a), sin(a)) * rad * uSrcPx, 0.0);
      float rs = coc(s.a);
      if (s.a > c0.a) rs = min(rs, 2.0 * r0);
      float m = smoothstep(rad - 1.0, rad + 1.0, rs);
      acc += mix(acc / tot, s.rgb, m);
      tot += 1.0;
    }
  }
  outColour = vec4(acc / tot, r0);
}`;

// The window: the ball over the field (or, with the camera inside it, the world inside). Out: linear light,
// premultiplied (the field shows through where the ball is not).
const FS_COMP = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform vec3 uView;          // the window (CSS px): width, height, the camera's focal length
uniform vec2 uBuf;           // the drawing buffer (px)
uniform vec4 uBall;          // the ball's middle (the camera's space: x right, y up, the camera at 0 looking down -z) and radius
uniform vec3 uGround;        // the field behind it (linear)
uniform float uSpin;         // how far the studio is turned about the view
uniform float uKeyL;         // the studio's key (radiance)
uniform sampler2D uIn;       // the world inside, sharp
uniform sampler2D uDof;      // and as the lens sees it (its blur, px, in alpha)
uniform vec4 uMap;           // the world inside within the ball: its middle (CSS px, y up), its scale, its barrel
uniform float uDiscR;        // the ball's radius in the window (CSS px)
uniform vec3 uGlass;         // the smoked glass's light through it face on, how bright the eye has made the world through it, the world's lights
uniform float uRack;         // the reflections' defocus (tangent units): the lens's focus is beyond the glass
uniform float uInside;       // 1: the camera is inside the ball
uniform vec4 uShade;         // the ball's shadow on the field: offset (px, x right, y down), how soft (px), how dark
uniform float uDetail;       // how much of the surface's own history is seen (none while the ball is small)
uniform float uNear;         // how near the lens is to the glass (1: at it): the glass's own look gives way to the world through it
uniform float uEnc;
uniform sampler2DArray uMat;
out vec4 outColour;
${COMMON}
${BALL}
vec3 dec(vec3 c) { return uEnc > 0.5 ? c / max(1.0 - c, 1e-3) : c; }
vec3 insideAt(vec2 uv) {
  vec2 c = clamp(uv, 0.5 / uBuf, 1.0 - 0.5 / uBuf);
  vec3 a = dec(textureLod(uIn, c, 0.0).rgb);
  vec4 b = textureLod(uDof, c, 0.0);
  return mix(a, dec(b.rgb), smoothstep(0.5, 1.8, b.a));
}
// the surface's history, mapped on the ball from three sides
vec4 hist(vec3 n, float lod) {
  vec3 w = pow(abs(n), vec3(4.0)); w /= dot(w, vec3(1.0));
  vec3 q = n * 1.7 + 0.5;
  return textureLod(uMat, vec3(q.yz, 4.0), lod) * w.x + textureLod(uMat, vec3(q.xz, 4.0), lod) * w.y + textureLod(uMat, vec3(q.xy, 4.0), lod) * w.z;
}
// the lacquer's orange peel: a slow irregular ripple of the normal, as waves across the ball (its slope)
vec3 peel(vec3 n) {
  vec3 g = vec3(0.0);
  g += vec3(0.8, 0.3, -0.52) * cos(dot(n, vec3(0.8, 0.3, -0.52)) * 61.0 + 1.3);
  g += vec3(-0.2, 0.9, 0.39) * cos(dot(n, vec3(-0.2, 0.9, 0.39)) * 73.0 + 0.4);
  g += vec3(0.5, -0.4, 0.77) * cos(dot(n, vec3(0.5, -0.4, 0.77)) * 89.0 + 2.1);
  g += vec3(-0.66, -0.6, 0.45) * cos(dot(n, vec3(-0.66, -0.6, 0.45)) * 107.0 + 0.7);
  g += vec3(0.1, -0.35, -0.93) * cos(dot(n, vec3(0.1, -0.35, -0.93)) * 131.0 + 1.9);
  g += vec3(0.93, -0.1, 0.35) * cos(dot(n, vec3(0.93, -0.1, 0.35)) * 157.0 + 2.6);
  return g - n * dot(g, n);
}
// the ball as the ray rd sees it (w: a pixel's width there, in its radii; uvIn: where the world inside is seen)
vec3 look(vec3 rd, float w, vec2 uvIn) {
  vec4 D = uBall;
  float b = dot(D.xyz, rd);
  vec3 v = D.xyz - rd * b;
  vec3 p = rd * (b - sqrt(max(D.w * D.w - dot(v, v), 0.0))), n = normalize(p - D.xyz);
  float c = max(dot(n, -rd), 0.0);
  vec4 h = uDetail > 0.001 ? hist(n, log2(max(w * 870.0, 1.0)) + 5.0 * uRack) : vec4(0.0, 0.0, 0.0, 0.5);
  h.rgb *= uDetail;
  vec3 nn = normalize(n + 0.0011 * uDetail * peel(n));
  float cn = max(dot(nn, -rd), 0.0);
  // the coat's roughness (GGX alpha): a twenty-fifth, a little more or less over the ball, duller where it is smudged
  float rough = 0.04 * (1.0 + 0.5 * (h.a - 0.5)) * (1.0 + 2.5 * h.g);
  float fw = 2.0 * w / max(c, 0.15), s = sqrt(4.0 * rough * rough + fw * fw + uRack * uRack);
  vec3 r = reflect(rd, nn);
  vec3 env = mix(studio(r, s, uGround, uKeyL), studio(r, 0.5 + uRack, uGround, uKeyL), 0.03 + 0.1 * h.g);
  vec2 AB = envAB(sqrt(rough), cn);
  // (as the lens meets the glass, its reflection, its history and its longer path toward the rim give way, so at the
  // shell the picture is the world inside exactly as it is from within: the crossing is one continuous frame)
  float gone = 1.0 - uNear;
  float F = (0.04 * AB.x + AB.y) * gone;
  vec3 col = env * F;
  // the world inside, through the smoked glass: its path through the wall is longer toward the rim (Beer-Lambert)
  if (uGlass.z > 0.0) {
    float ct = sqrt(max(1.0 - (1.0 - c * c) / 2.25, 0.0)), tau = pow(uGlass.x, mix(1.0, 1.0 / max(ct, 0.3), gone));
    col += (1.0 - F) * tau * uGlass.y * insideAt(uvIn);
  }
  // dust and fine scratches catching the key's light (and, by the scratches, its reflection's nearness)
  // (out of focus as the lens's focus leaves the glass: a speck that near is a soft disc too faint to see, so they fade)
  float lit = max(dot(turn(n), KEY), 0.0), sharp = gone * (1.0 - smoothstep(0.04, 0.22, uRack));
  col += sharp * uKeyL * (0.003 * h.r * (0.1 + lit) + 0.001 * h.b * pow(lit, 3.0));
  col += sharp * 0.05 * h.b * studio(r, 0.3, uGround, uKeyL);
  return col;
}
// how much of this pixel the ball covers, and its colour there (premultiplied): one ray well inside its outline, four
// across the pixel near it, the one giving way to the four over a pixel and a half (as visuals.js does)
vec4 cover(vec2 at, vec3 rd, float pix, vec2 uvIn) {
  vec4 D = uBall;
  float b = dot(D.xyz, rd), w = pix * b;
  vec3 v = D.xyz - rd * b;
  float dd = (sqrt(dot(v, v)) - D.w) / w;
  if (dd > 0.75) return vec4(0.0);
  float k4 = smoothstep(-3.5, -2.0, dd);
  vec4 acc = k4 < 1.0 ? vec4(look(rd, w, uvIn), 1.0) * (1.0 - k4) : vec4(0.0);
  if (k4 > 0.0) {
    vec2 out1 = normalize(at - (0.5 * uView.xy + D.xy / -D.z * uView.z) + 1e-5) * (uView.x / uBuf.x);
    vec4 four = vec4(0.0);
    for (int i = 0; i < 4; i++) {
      vec3 rk = normalize(vec3((at + out1 * (float(i) * 0.25 - 0.375) - 0.5 * uView.xy) / uView.z, -1.0));
      float bk = dot(D.xyz, rk);
      vec3 vk = D.xyz - rk * bk;
      float cv = clamp(0.5 - 4.0 * (sqrt(dot(vk, vk)) - D.w) / w, 0.0, 1.0);
      if (cv > 0.0) four += vec4(look(rk, 0.5 * w, uvIn) * cv, cv);
    }
    acc += 0.25 * k4 * four;
  }
  return acc;
}
// its shadow on the field: it hangs well before it, so a broad soft shade below and to the right (the key is above
// and to the left), no hard disc and no contact
float shadowAt(vec2 at) {
  vec4 D = uBall;
  float z = max(-D.z, 0.1), r = D.w / z * uView.z;
  vec2 c = 0.5 * uView.xy + D.xy / z * uView.z + vec2(uShade.x, -uShade.y);
  float d = length(at - c) / (0.95 * r + uShade.z);
  return exp(-d * d * 1.6) * uShade.w;
}
void main() {
  spin = vec2(cos(uSpin), sin(uSpin));
  vec2 at = gl_FragCoord.xy / uBuf * uView.xy;
  vec4 o;
  if (uInside > 0.5) o = vec4(insideAt(gl_FragCoord.xy / uBuf), 1.0);
  else {
    vec3 rd = normalize(vec3((at - 0.5 * uView.xy) / uView.z, -1.0));
    vec2 rel = at - uMap.xy;
    float s = length(rel) / max(uDiscR, 1.0);
    vec2 uvIn = 0.5 + rel * uMap.z * (1.0 - uMap.w * min(s * s, 1.0)) / uView.xy;
    o = cover(at, rd, uView.x / (uBuf.x * uView.z), uvIn);
    if (uShade.w > 0.001 && o.a < 1.0) o += (1.0 - o.a) * vec4(0.0, 0.0, 0.0, shadowAt(at));
  }
  outColour = vec4(safe3(o.rgb), o.a);
}`;

// The glow: the light above white only, halved and halved again (13-tap averages), then added back up (tents).
const FS_DOWN = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcPx;
uniform float uFirst;        // 1: from the window itself (its light above white only, at the exposure)
uniform float uExpo;
out vec4 outColour;
void main() {
  vec2 uv = gl_FragCoord.xy * 2.0 * uSrcPx;
  vec3 c = vec3(0.0);
  c += 0.5 * (textureLod(uSrc, uv + vec2(-1.0, -1.0) * uSrcPx, 0.0).rgb + textureLod(uSrc, uv + vec2(1.0, -1.0) * uSrcPx, 0.0).rgb + textureLod(uSrc, uv + vec2(-1.0, 1.0) * uSrcPx, 0.0).rgb + textureLod(uSrc, uv + vec2(1.0, 1.0) * uSrcPx, 0.0).rgb) / 4.0;
  c += 0.125 * (textureLod(uSrc, uv + vec2(-2.0, 0.0) * uSrcPx, 0.0).rgb + textureLod(uSrc, uv + vec2(2.0, 0.0) * uSrcPx, 0.0).rgb + textureLod(uSrc, uv + vec2(0.0, -2.0) * uSrcPx, 0.0).rgb + textureLod(uSrc, uv + vec2(0.0, 2.0) * uSrcPx, 0.0).rgb);
  if (uFirst > 0.5) { c *= uExpo; float m = max(c.r, max(c.g, c.b)); c *= max(m - 1.0, 0.0) / max(m, 1e-4); c = min(c, vec3(24.0)); }
  outColour = vec4(c, 1.0);
}`;
const FS_UP = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform vec2 uSrcPx;
uniform vec2 uDstPx;
out vec4 outColour;
void main() {
  vec2 uv = gl_FragCoord.xy * uDstPx, d = uSrcPx;
  vec3 c = 4.0 * textureLod(uSrc, uv, 0.0).rgb;
  c += 2.0 * (textureLod(uSrc, uv + vec2(d.x, 0.0), 0.0).rgb + textureLod(uSrc, uv - vec2(d.x, 0.0), 0.0).rgb + textureLod(uSrc, uv + vec2(0.0, d.y), 0.0).rgb + textureLod(uSrc, uv - vec2(0.0, d.y), 0.0).rgb);
  c += textureLod(uSrc, uv + d, 0.0).rgb + textureLod(uSrc, uv - d, 0.0).rgb + textureLod(uSrc, uv + vec2(d.x, -d.y), 0.0).rgb + textureLod(uSrc, uv + vec2(-d.x, d.y), 0.0).rgb;
  outColour = vec4(c / 16.0, 1.0);
}`;

// Out to the window, as a camera would: while the glass is crossed, its colour fringes (eight wavelengths, each moved
// along the radius by its own share, growing toward the corners); the glow; the exposure, with the lens's fall-off to
// the corners while the world fills the window; a shoulder for the highlights (they roll off and whiten, never clip
// flat; nothing below the knee is touched, so the field's own colours stay exact); into sRGB with a dither fixed to
// the screen (a still picture stays still; nothing is re-seeded as the page moves).
const FS_FINAL = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSrc;
uniform sampler2D uBloom;
uniform vec2 uBuf;
uniform vec2 uLens;          // the glass's colour fringes (uv at the corner), the lens's fall-off to the corners
uniform vec3 uCA[8];
uniform float uExpo;
uniform float uGlow;
uniform float uAD;           // one step of the field's colour, in alpha: 1 / (255 x its green, the channel the eye reads)
out vec4 outColour;
${COMMON}
vec3 tone(vec3 c) {
  float L = lum(c);
  const float k = 0.6;
  if (L > k) { float y = (L - k) / (1.0 - k), Lt = k + (1.0 - k) * y / (1.0 + y); c *= Lt / L; L = Lt; }
  float m = max(c.r, max(c.g, c.b));
  if (m > 1.0) { c /= m; float l2 = L / m; c = mix(c, vec3(1.0), clamp((L - l2) / max(1.0 - l2, 1e-4), 0.0, 1.0)); }
  return c;
}
vec3 srgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec2 uv = gl_FragCoord.xy / uBuf, d = uv - 0.5, da = d * vec2(uBuf.x / uBuf.y, 1.0);
  float r2 = dot(da, da);
  vec4 o;
  if (uLens.x > 1e-6) {
    o = vec4(0.0);
    for (int i = 0; i < 8; i++) {
      float t = (float(i) + 0.5) / 8.0;
      vec4 s = textureLod(uSrc, uv - d * (uLens.x * (2.0 * t - 1.0) * r2 / 0.62), 0.0);
      o += vec4(s.rgb * uCA[i], s.a * 0.125);
    }
  } else o = textureLod(uSrc, uv, 0.0);
  vec3 glow = textureLod(uBloom, uv, 0.0).rgb * uGlow;
  float k = uExpo * (1.0 - uLens.y * smoothstep(0.0, 1.0, r2 / 0.89));      // (the lens's own fall-off to the corners: smooth to the last pixel, never a contour)
  vec3 rgb = vec3(0.0);
  if (o.a > 1e-4) rgb = srgb(tone(o.rgb / o.a * k + glow)) * o.a;
  rgb += srgb(tone(glow)) * (1.0 - o.a);
  // a dither, a little stronger in the shadows: a function of the pixel alone, fixed to the screen, so a still picture
  // is still and a moving one never fizzes (it only breaks the 8-bit steps; the materials carry their own grain)
  float n1 = hash12(gl_FragCoord.xy + vec2(17.0, 31.0)), n2 = hash12(gl_FragCoord.xy * 1.37 + vec2(5.0, 11.0)), tn = n1 + n2 - 1.0;
  float sh = 1.0 - smoothstep(0.0, 0.35, lum(rgb / max(o.a, 1e-4)));
  rgb += tn * ((0.6 + 0.6 * sh) / 255.0) * o.a;
  // where the field shows through (the ball's shadow on it is transparent black over the page's own colour), the
  // canvas's 8-bit alpha would step its soft edge into rings: dithered by about one step of the field's colour (uAD),
  // fading out with the shadow, so the page beyond it is never touched
  float a = o.a;
  if (a > 0.0 && a < 0.999) {
    float a2 = clamp(a + tn * uAD * smoothstep(0.0, 2.0 * uAD, a) * (1.0 - smoothstep(0.95, 0.999, a)), 0.0, 1.0);
    rgb *= a2 / a;
    a = a2;
  }
  outColour = vec4(clamp(rgb, 0.0, 1.0), a);
}`;

// ---------------------------------------------------------------------------------------------------------------
function compile(gl, vs, fs) {
  const p = gl.createProgram(), mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; };
  const v = mk(gl.VERTEX_SHADER, vs), f = mk(gl.FRAGMENT_SHADER, fs);
  if (vs === VS_PANEL) gl.bindAttribLocation(p, 0, 'aG');
  gl.linkProgram(p);
  return { prog: p, vs: v, fs: f, u: null };
}

// column-major 4 x 4: the projection (its lens risen by sy, NDC) times the view, from the camera's place and what it
// looks at
function viewProj(eye, target, tanX, tanY, sy, out, shx = 0) {
  const f = norm(sub(target, eye)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const n = 0.05, fr = 400, a = (fr + n) / (n - fr), b = 2 * fr * n / (n - fr), sx = 1 / tanX, syy = 1 / tanY;
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1];
  const P = [sx, 0, 0, 0, 0, syy, 0, 0, -shx, -sy, a, -1, 0, 0, b, 0];
  for (let c = 0; c < 4; c++) for (let rI = 0; rI < 4; rI++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += P[k * 4 + rI] * V[c * 4 + k];
    out[c * 4 + rI] = s;
  }
  return { r, u, f, sy, shx };
}

// a point's place in the window (CSS px, y down) as the camera (eye, its basis) sees it
function toScreen(L, eye, B, p) {
  const d = sub(p, eye), z = Math.max(dot(d, B.f), 1e-3);
  return [L.W / 2 + dot(d, B.r) / z * L.f + B.shx * L.W / 2, L.H / 2 - (dot(d, B.u) / z / L.tanY + B.sy) * L.H / 2];
}

// The panel's mesh, once (its shape is uniforms): the face, the back, the top, the two ends, each wound to face out
function panelMesh() {
  const v = [], idx = [];
  const at = (x, y, z, part) => { v.push(x, y, z, part); return v.length / 4 - 1; };
  // (the winding checked against the face's outward normal, with a typical shape)
  const R = 6, PHI = 0.37, H = 2.8, T = 0.1;
  const pos = i => { const x = v[i * 4], y = v[i * 4 + 1], z = v[i * 4 + 2], ph = x * PHI, r = R + z * T; return [r * Math.sin(ph), y * H, R - r * Math.cos(ph)]; };
  const normal = (part, x) => { const ph = x * PHI; return part === 0 ? [-Math.sin(ph), 0, Math.cos(ph)] : part === 1 ? [Math.sin(ph), 0, -Math.cos(ph)] : part === 2 ? [0, 1, 0] : scale([Math.cos(ph), 0, Math.sin(ph)], Math.sign(x)); };
  const tri = (a, b, c, part) => {
    const A = pos(a), B = pos(b), C = pos(c), n = cross(sub(B, A), sub(C, A)), want = normal(part, (v[a * 4] + v[b * 4] + v[c * 4]) / 3);
    if (dot(n, want) >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  };
  const strip = (part, side, yFix) => {
    const row = [];
    for (let j = 0; j <= NC; j++) {
      const x = -1 + 2 * j / NC;
      row.push(yFix === null ? [at(x, 0, side, part), at(x, 1, side, part)] : [at(x, yFix, 0, part), at(x, yFix, 1, part)]);
    }
    for (let j = 0; j < NC; j++) { const [a, b] = row[j], [c, d] = row[j + 1]; tri(a, c, b, part); tri(b, c, d, part); }
  };
  strip(0, 0, null);          // the face
  strip(1, 1, null);          // the back
  strip(2, 0, 1);             // the top
  for (const x of [-1, 1]) {  // the ends
    const a = at(x, 0, 0, 3), b = at(x, 1, 0, 3), c = at(x, 0, 1, 3), d = at(x, 1, 1, 3);
    tri(a, b, c, 3); tri(b, d, c, 3);
  }
  return { verts: new Float32Array(v), index: new Uint16Array(idx) };
}

export class DiveFound {
  constructor(pin, opts = {}) {
    this.pin = pin;
    this.paras = pin ? [...pin.querySelectorAll('.stack-text p')] : [];
    this.ready = false;
    this.failed = false;
    this.primed = false;
    this.shown = false;
    this.want = null;
    this.lp = -1;
    this.lg = '';
    this.dark = 0;
    this.darkFoot = 0;
    this.active = -1;
    this.dirty = true;
    const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.calm = opts.calm !== undefined ? !!opts.calm : !!(mq && mq.matches);
    if (mq && opts.calm === undefined && mq.addEventListener) mq.addEventListener('change', () => { this.calm = mq.matches; this.lp = -1; if (this.ready && this.want !== null) this._draw(this.want); });
    this.vis = this.paras.map(() => -1);
    this.dx = this.paras.map(() => null);
    this.pl = [0, 1, 2].map(() => new Float32Array(4));
    this.plAll = new Float32Array(12);
    this.vp = new Float32Array(16);
    this.ground = AZURE.slice();
    this.night = 0;
    if (pin && window.ResizeObserver) { this.ro = new ResizeObserver(() => { this.dirty = true; }); this.ro.observe(pin); }
    // (a move to a screen of another density changes no size the observer sees: measure again then too)
    const dpr = () => {
      const m = window.matchMedia && matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
      if (m && m.addEventListener) m.addEventListener('change', () => { this.dirty = true; this.lp = -1; dpr(); }, { once: true });
    };
    if (pin) dpr();
    // (a visitor who opens the menu, or reaches for this chapter's link, may jump here at once: the world is made ready
    // from that moment, in its idle steps, not only within six windows of it)
    if (pin) {
      const early = e => { const t = e.target; if (!this.primed && t && t.closest && t.closest('.menu-toggle, a[href="#foundations"]')) this.prewarm(); };
      document.addEventListener('pointerover', early, { passive: true });
      document.addEventListener('focusin', early);
    }
  }

  /** Make the context, compile the programs, bake the materials and the numerals, in idle moments (call it a screen or
   *  two before the field): nothing of it lands on a frame that is seen. */
  prewarm() {
    if (this.primed || !this.pin) return;
    this.primed = true;
    this.t0 = performance.now();
    idle(() => this._start());
  }

  _start() {
    const canvas = document.createElement('canvas');
    canvas.className = 'df-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;z-index:0;pointer-events:none;';
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    } catch (err) { gl = null; }
    if (!gl) { this.failed = true; return; }
    this.canvas = canvas;
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', ev => {
      ev.preventDefault();
      this.ready = false;
      this.failed = true;
      canvas.remove();
      this.pin.classList.remove('df-live');
    });
    this.float = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    const par = gl.getExtension('KHR_parallel_shader_compile');
    this.progs = {
      bake: compile(gl, VS_TRI, FS_BAKE), floor: compile(gl, VS_TRI, FS_FLOOR), panel: compile(gl, VS_PANEL, FS_PANEL), dof: compile(gl, VS_TRI, FS_DOF),
      comp: compile(gl, VS_TRI, FS_COMP), down: compile(gl, VS_TRI, FS_DOWN), up: compile(gl, VS_TRI, FS_UP), final: compile(gl, VS_TRI, FS_FINAL),
    };
    const all = Object.values(this.progs);
    const wait = () => {
      if (par && !all.every(p => gl.getProgramParameter(p.prog, par.COMPLETION_STATUS_KHR))) { setTimeout(wait, 30); return; }
      idle(() => this._link());
    };
    wait();
  }

  _link() {
    const gl = this.gl;
    if (gl.isContextLost()) { this.failed = true; return; }
    for (const [name, p] of Object.entries(this.progs)) {
      if (!gl.getProgramParameter(p.prog, gl.LINK_STATUS)) {
        this.error = name + ': ' + (gl.getShaderInfoLog(p.fs) || '') + ' ' + (gl.getShaderInfoLog(p.vs) || '') + ' ' + (gl.getProgramInfoLog(p.prog) || '');
        console.error('[dive_found]', this.error);
        this.failed = true;
        return;
      }
      p.u = {};
      const n = gl.getProgramParameter(p.prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p.prog, i); p.u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p.prog, info.name); }
    }
    this.triVao = gl.createVertexArray();
    // the panel's mesh: built once, its shape set by uniforms
    const mesh = panelMesh();
    this.panelVao = gl.createVertexArray();
    gl.bindVertexArray(this.panelVao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);
    this.panelCount = mesh.index.length;
    gl.bindVertexArray(null);
    // multisampling for the world inside (the panels' edges are geometry), where the format allows it
    const ms = this.float ? gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) : gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES);
    this.samples = ms && ms.length ? Math.min(4, Math.max(...ms)) : 0;
    const fonts = document.fonts && document.fonts.load ? document.fonts.load('400 200px "Instrument Serif"') : Promise.resolve();
    Promise.race([fonts, new Promise(r => setTimeout(r, 2500))]).catch(() => {}).then(() => idle(() => this._warm()));
  }

  // the materials, baked on the GPU: one draw a layer, then their mipmaps
  _bake() {
    const gl = this.gl, P = this.progs.bake, tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 10, gl.RGBA8, 512, 512, 5);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.viewport(0, 0, 512, 512);
    gl.useProgram(P.prog);
    gl.bindVertexArray(this.triVao);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    for (let l = 0; l < 5; l++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, l);
      gl.uniform1i(P.u.uLayer, l);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(this.aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.matTex = tex;
  }

  // the numerals, one tile each, in Instrument Serif: cut into the stone, struck into the steel, frosted into the glass
  _type() {
    const gl = this.gl, cv = document.createElement('canvas');
    cv.width = 768; cv.height = 256;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 768, 256);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    for (let k = 0; k < 3; k++) {
      ctx.font = '400 236px "Instrument Serif", Georgia, serif';
      ctx.fillText('0' + (k + 1), k * 256 + 14, 214);
    }
    if (!this.typeTex) this.typeTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.typeTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // a step an idle moment, each a few ms at most: the window's measure and targets, the materials, the numerals, one
  // frame of each kind drawn out of sight (so the driver has everything ready before the first that is seen); then
  // ready, and the first frame drawn at once (whatever was last asked for, else the start), so the canvas and the
  // words' new places come in while the field is still out of sight
  _warm() {
    const gl = this.gl, steps = [
      () => this.resize(),
      () => this._bake(),
      () => { this.fontsIn = true; this._type(); },
      () => this._frame(0.2, true),
      () => this._frame(0.6, true),
      () => { this._frame(0.93, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); },
      () => { this.buildMs = Math.round(performance.now() - this.t0); this.ready = true; this._draw(this.want !== null ? this.want : 0); void this.pin.offsetWidth; },
    ];
    const run = () => {
      if (this.failed || gl.isContextLost()) return;
      steps.shift()();
      if (steps.length) idle(run);
    };
    run();
  }

  /** Measure again: the field's size, the layout, the track, the targets (also on a ResizeObserver's word). */
  resize() {
    this.dirty = false;
    if (!this.gl || !this.pin) return;
    const gl = this.gl, W = Math.max(2, this.pin.clientWidth || innerWidth), H = Math.max(2, this.pin.clientHeight || innerHeight);
    const k = Math.min(window.devicePixelRatio || 1, MAX_DPR), bw = Math.max(2, Math.round(W * k)), bh = Math.max(2, Math.round(H * k));
    if (this.L && this.L.W === W && this.L.H === H && this.bw === bw && this.bh === bh) return;
    this.L = layout(W, H);
    this.track = track(this.L);
    this._tokens();
    this.lp = -1;
    if (bw !== this.bw || bh !== this.bh) {
      this.bw = bw; this.bh = bh;
      this.canvas.width = bw; this.canvas.height = bh;
      this._targets(bw, bh);
    }
    // the front panel's place at rest, for the words beside it (CSS px)
    const L = this.L, eye = [0, L.eye, 0], B = viewProj(eye, [0, L.eye, -10], L.tanX, L.tanY, L.shy, new Float32Array(16), L.shx), rect = [1e9, 1e9, -1e9, -1e9];
    for (let j = 0; j <= 16; j++) {
      const ph = (j / 16 - 0.5) * 2 * L.PHI, x = L.R * Math.sin(ph), z = -L.D + L.R * (1 - Math.cos(ph));
      for (const y of [L.yf, L.yf + L.hc]) {
        const q = toScreen(L, eye, B, [x, y, z]);
        rect[0] = Math.min(rect[0], q[0]); rect[1] = Math.min(rect[1], q[1]); rect[2] = Math.max(rect[2], q[0]); rect[3] = Math.max(rect[3], q[1]);
      }
    }
    this.rest = rect;
    // the pace: the pinned part's length in windows (the field's height less one), and the scroll's p to the course's q;
    // each card's resting place, where it stands still and its words are whole (p: from, to), for the page's pacing
    const field = this.pin.parentElement, span = field && field.offsetHeight > H ? field.offsetHeight / H - 1 : 4;
    this.pace = paceMap(span);
    this.rests = READ.map(([a, b, c]) => ({ from: +this.pace.p(b).toFixed(4), to: +this.pace.p(c).toFixed(4) }));
    this._labels();
    const st = this.pin.style;
    st.setProperty('--df-l', rect[0].toFixed(1) + 'px'); st.setProperty('--df-t', rect[1].toFixed(1) + 'px');
    st.setProperty('--df-r', rect[2].toFixed(1) + 'px'); st.setProperty('--df-b', rect[3].toFixed(1) + 'px');
  }

  // where the window's labels stand (CSS px in the window): the bar's name, its chapter's name and menu, the field's
  // index row; and the notice at the foot. Measured here (a resize, never a frame), each as its corners and middle;
  // where one is not laid out yet, where the site's own layout puts it.
  _labels() {
    const L = this.L, pr = this.pin.getBoundingClientRect(), out = { top: [], foot: [] };
    const pts = (el, ox = 0, oy = 0) => {
      if (!el) return [];
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return [];
      const a = r.left - ox, b = r.top - oy, c = r.right - ox, d = r.bottom - oy;
      return [[a, b], [c, b], [a, d], [c, d], [(a + c) / 2, (b + d) / 2]];
    };
    for (const q of ['.nav > .wordmark', '.nav > .now-name', '.nav > .menu-toggle']) out.top.push(...pts(document.querySelector(q)));
    out.top.push(...pts(this.pin.querySelector(':scope > .ix .ix-n'), pr.left, pr.top), ...pts(this.pin.querySelector(':scope > .ix .ix-name'), pr.left, pr.top));
    out.foot = pts(document.querySelector('.site-foot .note'));
    if (out.top.length < 10) out.top = [[56, 48], [245, 64], [56, 120], [190, 120], [L.W - 260, 44], [L.W - 56, 70]];
    if (!out.foot.length) out.foot = [[56, L.H - 62], [300, L.H - 62], [56, L.H - 30], [300, L.H - 30], [178, L.H - 46]];
    this.labelPts = out;
  }

  // the targets, for a drawing buffer of bw x bh: the world inside (multisampled, then resolved), its reflection, the
  // lens's half-size gather, the window in linear light, and the glow's chain
  _targets(bw, bh) {
    const gl = this.gl, T = this.T || (this.T = {});
    for (const t of Object.values(T)) { if (t instanceof WebGLTexture) gl.deleteTexture(t); else if (t instanceof WebGLFramebuffer) gl.deleteFramebuffer(t); else if (t instanceof WebGLRenderbuffer) gl.deleteRenderbuffer(t); }
    for (const k of Object.keys(T)) delete T[k];
    const fmt = this.float ? gl.RGBA16F : gl.RGBA8;
    const target = (w, h, name) => {
      const tex = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      T[name + 'Tex'] = tex; T[name + 'Fb'] = fb;
      return { tex, fb, w, h };
    };
    const inT = target(bw, bh, 'in');
    if (this.samples > 1) {
      T.msFb = gl.createFramebuffer();
      T.msCol = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, T.msCol);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, fmt, bw, bh);
      T.msDepth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, T.msDepth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, gl.DEPTH_COMPONENT24, bw, bh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.msFb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, T.msCol);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.msDepth);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { console.warn('[dive_found] no multisampling here'); this.samples = 0; }
    }
    if (!(this.samples > 1)) {
      T.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, T.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, bw, bh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, inT.fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.depth);
    }
    this.rw = Math.max(2, Math.round(bw * REFL)); this.rh = Math.max(2, Math.round(bh * REFL));
    target(this.rw, this.rh, 'refl');
    this.hw = Math.max(2, Math.ceil(bw / 2)); this.hh = Math.max(2, Math.ceil(bh / 2));
    target(this.hw, this.hh, 'dof');
    target(bw, bh, 'comp');
    this.glowSizes = [];
    let w = bw, h = bh;
    for (let i = 0; i < 4; i++) { w = Math.max(2, Math.ceil(w / 2)); h = Math.max(2, Math.ceil(h / 2)); target(w, h, 'g' + i); this.glowSizes.push([w, h]); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** p (0 to 1): how far through the pinned field. Drawn only when it (or the field's size, or the hour) changes. */
  update(p) {
    this.want = p;
    if (this.ready) this._draw(p);
  }

  // the page's own azure by day and at night (night.css --b-azure and --n-azure), read from its computed style in a
  // resize (the first warm-up step is one), never in a frame, so the world's field can never drift from the page's
  _tokens() {
    const cs = getComputedStyle(document.documentElement);
    const rd = (n, def) => {
      const s = cs.getPropertyValue(n).trim(), h = /^#([0-9a-f]{6})$/i.exec(s), c = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
      return h ? lin([0, 2, 4].map(i => parseInt(h[1].slice(i, i + 2), 16))) : c ? lin([+c[1], +c[2], +c[3]]) : def;
    };
    this.az = rd('--b-azure', AZURE);
    this.azN = rd('--n-azure', AZURE_N);
  }

  // the field's colour now (NIGHT: night.css mixes Foundations' azure to its night colour in light by --dark, on the
  // night page): the hour read from the root's own style, never a computed one
  _ground() {
    const r = document.documentElement, az = this.az || AZURE, azN = this.azN || AZURE_N;
    let k = 0;
    if (r.classList.contains('night-in')) { const v = parseFloat(r.style.getPropertyValue('--dark')); k = Number.isFinite(v) ? clamp01(v) : r.classList.contains('dusk') ? 1 : 0; }
    this.night = k;
    for (let i = 0; i < 3; i++) this.ground[i] = mix(az[i], azN[i], k);
    return k.toFixed(3);
  }

  _draw(p) {
    if (this.dirty) this.resize();
    const g = this._ground();
    if (this.shown && p === this.lp && g === this.lg) return;
    this.lp = p;
    this.lg = g;
    this._frame(p, false);
    if (!this.shown) {      // (the canvas goes in, and the words take their places beside the panels, only with its first frame)
      this.pin.insertBefore(this.canvas, this.pin.firstChild);
      this.pin.classList.add('df-live');
      this.shown = true;
    }
    if (this.calmShown !== this.calm) { this.calmShown = this.calm; this.pin.classList.toggle('df-calm', this.calm); }
  }

  // ---------- one frame: the state at p, the world inside, the window ----------
  _state(p, into) {
    const L = this.L, calm = this.calm, S = into || this.S || (this.S = {});
    S.p = p;
    // (the calm version: no camera moves and nothing travels; the ball, the world inside and each panel in front give
    // way to the next by a cross-dissolve at its cuts, CUTS, both stills drawn and mixed in _frame: never through black)
    if (calm) {
      S.dim = 0;
      S.inside = p > 0.226 && p < 0.9;
      S.Z = p < 0.5 ? L.Z0 : L.Z1;
      S.lit = S.inside ? 1 : 0;
      S.pull = 1;
      S.s = p < 0.476 ? 0 : p < 0.68 ? 1 : 2;
      S.cam = [0, L.eye, 0];
      S.target = [0, L.eye, -10];
      S.shift = L.shy; S.shiftX = L.shx;
      S.shade = p < 0.226 || p > 0.9 ? 1 : 0;
      S.ca = 0; S.vig = 0; S.near = 0;
    } else {
      S.dim = 0;
      const out = p > 0.5;
      S.Z = out ? this._zOut(p) : this._zIn(p);
      S.inside = S.Z < 1;
      S.lit = LIT(p);
      S.pull = PULL(p);
      S.s = RIBBON(p);
      // the camera inside: it follows the first panel in, looks straight ahead (level, its lens risen) while the three
      // are read, and rises and turns to look down on the track as it draws back
      S.cam = [CAM_X(p), CAM_Y(p) + L.eye, CAM_Z(p)];
      // (coming in, it looks a third of the way from the first panel to the pool of light it is coming into, so the
      // panel stands right of the middle with the light before it: never a small dark slab in the dead centre)
      const c0 = this.track((0 - S.s) * L.P), first = [mix(c0[0], 0, 0.35), 0, mix(c0[1], -L.D, 0.35)], ahead = [S.cam[0], S.cam[1], S.cam[2] - 10];
      const w1 = 1 - sstep(0.226, 0.3, p), w2 = sstep(0.84, 0.95, p), rib = [-1.8, L.yf + 0.45 * L.hc, -9];
      S.target = [0, 1, 2].map(i => mix(mix(ahead[i], first[i], w1), rib[i], w2));
      S.shift = L.shy * (1 - w1) * (1 - w2);
      S.shiftX = L.shx * (1 - w1) * (1 - w2);
      S.shade = 1 - sstep(0.02, 0.09, p) + sstep(0.95, 1, p);
      // the crossing, continuous: no dark and no push (the frame went black for a moment there, and pulsed: a blink);
      // the glass's own look gives way to the world itself as the lens meets it (near, below), the colour fringes of
      // its thick curved wall swell and pass, and the lens's own fall-off to the corners is there whenever the world
      // fills the window
      S.ca = 0.0016 * bell(p, 0.218, 0.02) + 0.0012 * bell(p, 0.892, 0.018);      // (at the corners at most a sixth of a percent of the width each way)
      S.near = sstep(L.land ? 2.4 : 2.9, 1.15, S.Z);      // (from where the ball about fills the window's width to just short of the shell: over the whole approach, as a lens focused beyond the glass loses them, so its soft reflections leave gradually and never as a panel, a band or a blob held at the window's edge)
      S.vig = 0.2 * sstep(1.8, 1.25, S.Z);
    }
    // the words: each as its panel settles in front, gone as it sets off
    S.read = READ.map(([a, b, c, d]) => sstep(a, b, p) * (1 - sstep(c, d, p)));
    // the ball in the window: its middle and radius (CSS px, y down)
    const Z = Math.max(S.Z, 1.0005), w = sstep(1.7, Math.max(L.Z0, L.Z1) * 0.92, Z), dy = -(L.by - L.H / 2) / L.f * w, dl = Math.hypot(dy, 1);
    S.bc = [0, dy / dl * Z, -1 / dl * Z];
    S.disc = [L.W / 2, L.H / 2 - L.f * S.bc[1] / -S.bc[2], L.f / Math.sqrt(Z * Z - 1)];
    // how far the window's labels (the bar's name and menu, the index's label, the notice at the foot) stand on the
    // ball's dark: all of them once its outline has passed the farthest of them; inside, all of it
    if (calm) S.dark = S.darkFoot = S.inside ? 1 : 0;
    else if (S.inside) S.dark = S.darkFoot = 1;
    else {
      const [cx, cy, r] = S.disc, lp = this.labelPts, under = pts => pts.some(([x, y]) => Math.hypot(x - cx, y - cy) < r + 6);
      S.dark = lp && under(lp.top) ? 1 : 0;
      S.darkFoot = lp && under(lp.foot) ? 1 : 0;
    }
    return S;
  }

  // the outside camera's distance from the ball's middle (in its radii), coming in: still, then falling in, slowing
  // only a little as the surface fills the window, through at 0.2245
  _zIn(p) {
    if (!this.zIn || this.zInFor !== this.L) {
      const Z0 = this.L.Z0;
      this.zIn = curve([0, Z0, 0.04, Z0 * 0.97, 0.11, Z0 * 0.6, 0.155, 2.0, 0.18, 1.45, 0.2, 1.17, 0.215, 1.045, 0.226, 0.997, 0.25, 0.95]);
      this.zInFor = this.L;
    }
    return this.zIn(p);
  }

  // and going out: back through the surface at 0.8856, then away to where it stands at the end
  _zOut(p) {
    if (!this.zOut || this.zOutFor !== this.L) {
      this.zOut = curve([0.84, 0.95, 0.885, 0.995, 0.905, 1.1, 0.93, 1.5, 0.96, 2.6, 1, this.L.Z1]);
      this.zOutFor = this.L;
    }
    return this.zOut(p);
  }

  // each panel's place on the slab now: where along the track its middle stands, and its heading there
  _place(S) {
    const L = this.L, w = (this.calm ? 1 : sstep(0.3, 0.44, S.p));      // (the dive in keeps the track's own turn; from the first hold on, the steady one)
    for (let k = 0; k < 3; k++) {
      const u = (k - S.s) * L.P, t = this.track(u), a = mix(t[2], this.track.yaw(u), w), c = Math.cos(a), s = Math.sin(a);
      this.pl[k].set([t[0], t[1], c, s]);
    }
  }

  _frame(p0, warm) {
    const p = this.pace ? this.pace.q(p0) : p0;      // (the course's own time at this place of the scroll)
    const S = this._state(p);
    // (the calm version cuts from one still to the next by a cross-dissolve: both drawn, the second mixed over the first)
    const cut = this.calm && !warm ? CUTS.find(([c, w]) => Math.abs(p - c) < w) : null;
    if (cut) {
      const [c, w] = cut, k = sstep(c - w, c + w, p);
      if (k < 1) this._window(this._state(c - w, this.SA || (this.SA = {})), 0, false);
      if (k > 0) this._window(this._state(c + w, this.SB || (this.SB = {})), k < 1 ? k : 0, false);
    } else this._window(S, 0, warm);
    this._finish(S, warm);
  }

  // ---- the window, in linear light: the ball over the field, or the world inside (k > 0: mixed over what is there) ----
  _window(S, k, warm) {
    const gl = this.gl, L = this.L, p = S.p, bw = this.bw, bh = this.bh, T = this.T, enc = this.float ? 0 : 1;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    if (warm || S.inside || S.lit > 0.0005) this._inside(S);
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.compFb);
    gl.viewport(0, 0, bw, bh);
    if (k > 0) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, k); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
    const C = this.progs.comp, u = C.u;
    gl.useProgram(C.prog);
    gl.bindVertexArray(this.triVao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.matTex);
    gl.uniform1i(u.uMat, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, T.inTex);
    gl.uniform1i(u.uIn, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, T.dofTex);
    gl.uniform1i(u.uDof, 2);
    const Z = Math.max(S.Z, 1.0005), bc = S.bc, [dcx, dcy, rho] = S.disc;
    gl.uniform3f(u.uView, L.W, L.H, L.f);
    gl.uniform2f(u.uBuf, bw, bh);
    gl.uniform4f(u.uBall, bc[0], bc[1], bc[2], 1);
    gl.uniform3fv(u.uGround, this.ground);
    // (the studio turns a little with p; as the camera comes, a little more, so the key's reflection leaves the
    // window by its top, between the bar's words, rather than under them)
    gl.uniform1f(u.uSpin, -0.35 + 0.9 * p + (L.land ? 0.5 : -1.1) * sstep(0.1, 0.21, p) * (1 - sstep(0.89, 0.96, p)));      // (in a tall window, out by its side, below the bar)
    gl.uniform1f(u.uKeyL, 22);
    // the world inside within the ball: the whole of the inside camera's picture held in the ball while it is small
    // (a glass ball's magnification, compressed toward its rim, never folded), one to one as it fills the window
    const fill = sstep(0.5 * L.H, 1.7 * L.H, rho), kap = 0.25 * (1 - fill);
    gl.uniform4f(u.uMap, dcx, L.H - dcy, mix(0.45 * L.H / (rho * (1 - kap)), 1, fill), kap);
    gl.uniform1f(u.uDiscR, rho);
    // the smoked glass lets a fifth through face on; the eye adapts as the camera comes, so the world comes up by light
    // (by the shell it is seen as it is), and stays adapted on the way out until the ball is small (the world held in it)
    const tau = 0.2, adapt = this.calm ? 1 / tau : mix(1, 1 / tau, p < 0.5 ? sstep(0.06, 0.205, p) : 1 - sstep(0.93, 0.985, p));
    gl.uniform3f(u.uGlass, tau, adapt, S.lit);
    // the reflections defocus as the lens nears the glass with its focus pulled beyond it
    gl.uniform1f(u.uRack, this.calm ? 0 : Math.min(0.7, 0.3 * S.pull / Math.max(Z - 1, 0.02)));
    gl.uniform1f(u.uInside, S.inside ? 1 : 0);
    const rpx = L.f / Math.sqrt(Z * Z - 1);
    gl.uniform4f(u.uShade, 0.22 * rpx, 0.34 * rpx, 0.35 * rpx, (0.16 + 0.1 * this.night) * clamp01(S.shade));
    gl.uniform1f(u.uDetail, sstep(0.9 * L.H, 2.4 * L.H, 2 * rho));
    gl.uniform1f(u.uNear, S.near);
    gl.uniform1f(u.uEnc, enc);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
  }

  // ---- the glow (the light above white, halved four times, and added back up); then out to the window ----
  _finish(S, warm) {
    const gl = this.gl, bw = this.bw, bh = this.bh, T = this.T;
    const D = this.progs.down, U = this.progs.up, expo = 1;
    gl.useProgram(D.prog);
    let src = T.compTex, sw = bw, sh = bh;
    for (let i = 0; i < 4; i++) {
      const [w, h] = this.glowSizes[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, T['g' + i + 'Fb']);
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, src);
      gl.uniform1i(D.u.uSrc, 1);
      gl.uniform2f(D.u.uSrcPx, 1 / sw, 1 / sh);
      gl.uniform1f(D.u.uFirst, i === 0 ? 1 : 0);
      gl.uniform1f(D.u.uExpo, expo);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = T['g' + i + 'Tex']; sw = w; sh = h;
    }
    gl.useProgram(U.prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 3; i > 0; i--) {
      const [w, h] = this.glowSizes[i - 1], [ws, hs] = this.glowSizes[i];
      gl.bindFramebuffer(gl.FRAMEBUFFER, T['g' + (i - 1) + 'Fb']);
      gl.viewport(0, 0, w, h);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, T['g' + i + 'Tex']);
      gl.uniform1i(U.u.uSrc, 1);
      gl.uniform2f(U.u.uSrcPx, 1 / ws, 1 / hs);
      gl.uniform2f(U.u.uDstPx, 1 / w, 1 / h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    // ---- out to the window ----
    const Fp = this.progs.final, fu = Fp.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, bw, bh);
    gl.useProgram(Fp.prog);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, T.compTex);
    gl.uniform1i(fu.uSrc, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, T.g0Tex);
    gl.uniform1i(fu.uBloom, 2);
    gl.uniform2f(fu.uBuf, bw, bh);
    gl.uniform2f(fu.uLens, S.ca, S.vig);
    gl.uniform3fv(fu.uCA, SPEC8);
    gl.uniform1f(fu.uExpo, expo);
    gl.uniform1f(fu.uGlow, this.float ? 0.05 : 0);
    const gG = this.ground[1] <= 0.0031308 ? this.ground[1] * 12.92 : 1.055 * Math.pow(this.ground[1], 1 / 2.4) - 0.055;
    gl.uniform1f(fu.uAD, 1 / (255 * Math.max(gG, 0.1)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    if (!warm) this._words(S);
  }

  // the uniforms the slab's pass and the panels' share: where the panels stand, the lamps, the coating, the slab
  _stage(P, S) {
    const gl = this.gl, L = this.L, u = P.u, lit = S.lit;
    for (let k = 0; k < 3; k++) this.plAll.set(this.pl[k], 4 * k);
    gl.uniform4fv(u.uPanels, this.plAll);
    gl.uniform4f(u.uShape, L.R, L.PHI, L.hc, GLASS);
    gl.uniform1f(u.uFloorY, L.yf);
    if (!this.lampBuf || this.lampFor !== L) {
      this.lampFor = L;
      this.lampBuf = ['c', 'u', 'v', 'a'].map(k => new Float32Array(L.lamps.flatMap(l => l[k])));
      this.lampL = new Float32Array(9);
    }
    L.lamps.forEach((l, i) => this.lampL.set([l.light[0] * lit, l.light[1], l.light[2]], 3 * i));
    gl.uniform3fv(u.uLampC, this.lampBuf[0]); gl.uniform3fv(u.uLampU, this.lampBuf[1]); gl.uniform3fv(u.uLampV, this.lampBuf[2]);
    gl.uniform3fv(u.uLampL, this.lampL);
    gl.uniform2fv(u.uLampA, this.lampBuf[3]);
    gl.uniform3fv(u.uCoatTab, COAT);
    gl.uniform4f(u.uSlab, 0.9 * L.wc, 1.2 * L.wc, 0.11, 0.005 * L.hc);      // (saw cuts as a slab has them, metres apart: not a grid of tiles)
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.matTex);
    gl.uniform1i(u.uMat, 0);
  }

  // the world inside, into its target: the panels' reflection, the slab, the panels; then the lens
  _inside(S) {
    const gl = this.gl, L = this.L, T = this.T, vw = this.bw, vh = this.bh, enc = this.float ? 0 : 1;
    const eye = S.cam, basis = this.basis = viewProj(eye, S.target, L.tanX, L.tanY, S.shift, this.vp, S.shiftX);
    this._place(S);
    // the panels far to near (for the reflection, painted over one another), the glass last of all in the world
    const order = [0, 1, 2].map(k => [k, (this.pl[k][0] - eye[0]) ** 2 + (this.pl[k][1] - eye[2]) ** 2]).sort((a, b) => b[1] - a[1]).map(a => a[0]);
    // ---- the reflection: the panels mirrored in the slab, small ----
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.reflFb);
    gl.viewport(0, 0, this.rw, this.rh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.CULL_FACE);
    gl.frontFace(gl.CW);
    this._panels(S, order, eye, 1, enc);
    gl.frontFace(gl.CCW);
    // ---- the slab, then the panels ----
    const ms = this.samples > 1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms ? T.msFb : T.inFb);
    gl.viewport(0, 0, vw, vh);
    gl.disable(gl.CULL_FACE);
    const F = this.progs.floor, u = F.u;
    gl.useProgram(F.prog);
    gl.bindVertexArray(this.triVao);
    this._stage(F, S);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, T.reflTex);
    gl.uniform1i(u.uRefl, 1);
    gl.uniform2f(u.uVp, vw, vh);
    gl.uniform3f(u.uCam, eye[0], eye[1], eye[2]);
    gl.uniformMatrix3fv(u.uRot, false, [...basis.r, ...basis.u, -basis.f[0], -basis.f[1], -basis.f[2]]);
    gl.uniform2f(u.uTan, L.tanX, L.tanY);
    gl.uniform2f(u.uShift, S.shiftX, S.shift);
    gl.uniform2f(u.uReflPx, 1 / this.rw, 1 / this.rh);
    gl.uniform1f(u.uReflK, 0.5);
    gl.uniform1f(u.uEnc, enc);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    this._panels(S, order, eye, 0, enc);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    if (ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.msFb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.inFb);
      gl.blitFramebuffer(0, 0, vw, vh, 0, 0, vw, vh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    }
    // ---- the lens: its depth of field, at half the size ----
    const Dp = this.progs.dof, du = Dp.u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.dofFb);
    gl.viewport(0, 0, this.hw, this.hh);
    gl.useProgram(Dp.prog);
    gl.bindVertexArray(this.triVao);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, T.inTex);
    gl.uniform1i(du.uSrc, 1);
    gl.uniform2f(du.uSrcPx, 1 / vw, 1 / vh);
    // (focused on the panel in front's place; an aperture of about f/2.8 at this scale; while the lens is on the glass,
    // all of the world inside a little soft)
    const fp = this.track(0), focus = Math.hypot(fp[0] - eye[0], L.yf + 0.5 * L.hc - eye[1], fp[1] - eye[2]);
    const pxPerUnit = vw / L.W * L.f;
    gl.uniform3f(du.uFocus, focus, this.float ? 0.03 * pxPerUnit : 0, 16 * vw / L.W);
    gl.uniform1f(du.uBlur, this.calm ? 0 : 5 * (1 - S.pull) * vw / L.W);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _panels(S, order, eye, mirror, enc) {
    const gl = this.gl, L = this.L, P = this.progs.panel, u = P.u;
    gl.useProgram(P.prog);
    gl.bindVertexArray(this.panelVao);
    this._stage(P, S);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.typeTex);
    gl.uniform1i(u.uType, 1);
    gl.uniformMatrix4fv(u.uVP, false, this.vp);
    gl.uniform1f(u.uMirror, mirror);
    gl.uniform3f(u.uEye, eye[0], eye[1], eye[2]);
    gl.uniform1f(u.uEnc, enc);
    gl.uniform1f(u.uFpx, this.bw / L.W * L.f);
    gl.uniform2f(u.uVpx, mirror ? this.rw : this.bw, mirror ? this.rh : this.bh);
    const draw = (k, pass) => {
      gl.uniform4fv(u.uPanel, this.pl[k]);
      gl.uniform1f(u.uThickness, THICK[k] * L.hc);
      gl.uniform1i(u.uMatId, MATS[k]);
      gl.uniform1i(u.uPass, pass);
      gl.uniform4f(u.uMark, (MATS[k] === 1 ? 0.15 : 0.06) * L.hc, 0.045 * L.hc, 0.24 * L.hc, k);      // (on the steel, clear of its screw)
      gl.drawElements(gl.TRIANGLES, this.panelCount, gl.UNSIGNED_SHORT, 0);
    };
    if (mirror) { gl.disable(gl.BLEND); for (const k of order) draw(k, 1); return; }
    gl.disable(gl.BLEND);
    for (const k of order) if (MATS[k] !== 2) draw(k, 1);
    // the glass: what lies behind it filtered by it, then its own light added (its distance kept for the lens)
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ZERO, gl.SRC_COLOR, gl.ZERO, gl.ONE);
    for (const k of order) if (MATS[k] === 2) draw(k, 0);
    gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ZERO);
    for (const k of order) if (MATS[k] === 2) draw(k, 1);
    gl.disable(gl.BLEND);
  }

  // the words: each paragraph's share of the window, and how far its panel has moved from its place at rest
  _words(S) {
    const L = this.L;
    let act = -1, best = 0.02;
    this.paras.forEach((el, i) => {
      const v = Math.round(S.read[i] * 1000) / 1000;
      if (v > best) { best = v; act = i; }
      if (v !== this.vis[i]) { this.vis[i] = v; el.style.setProperty('--df', v); el.classList.toggle('df-on', v > 0); }
      let px = 0;
      if (v > 0 && !this.calm && this.basis) {
        const c = this.track((i - S.s) * L.P), q = toScreen(L, S.cam, this.basis, [c[0], 0, c[1]]);
        px = Math.round((q[0] - (this.rest[0] + this.rest[2]) / 2) * 10) / 10;
      }
      if (px !== this.dx[i]) { this.dx[i] = px; el.style.setProperty('--dfx', px + 'px'); }
    });
    this.active = act;
    const d = Math.round(S.dark * 1000) / 1000;
    if (d !== this.dark) { this.dark = d; this.pin.style.setProperty('--df-dark', d); }
    this.darkFoot = S.darkFoot;
  }

  /** Let the context go (the canvas comes out; the words are left as they are). */
  destroy() {
    if (this.ro) this.ro.disconnect();
    if (this.canvas) this.canvas.remove();
    if (this.pin) this.pin.classList.remove('df-live');
    const lose = this.gl && this.gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    this.ready = false;
  }
}
