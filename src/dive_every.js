// Everyone, the amber chapter (REFS.md: La Boite a Slides' sphere of slides, bleibtgleich's sphere between two words).
// One of the site's black lacquer balls stands whole in the middle of the colour, the chapter's two lead-ins either
// side of it. It is a made thing, like a turned and lacquered case: fourteen thin lacquer shells, cut on a few great
// circles (an equator, three meridians through a band of six columns, two six-sided lids), and closed so precisely that
// its joins are only seen where the softbox's reflection steps across them as it turns. Each shell is black outside and
// gilt inside, and inside each is a photograph of the tools of one field of work (a folding camera, a microphone, a
// fountain pen, code on a screen, ...), toned as a print. One notch of the wheel past the chapter's opening and the ball
// opens by itself, at the pace it used to take under a steady scroll: every shell slides straight out along its own
// normal, together; then, the front first and on round the band, each turns over about its own upright, like a louvre,
// to show its print, going out to a sphere half as large again. The sphere is alive while it is read: it turns slowly on
// its tilted turntable, each shell holding its place with the faintest drift of its own; the shell under the pointer
// lifts toward it on a spring and its print comes up, its neighbours make room and the sphere leans a few degrees toward
// the pointer; it can be taken in the hand and turned (and it carries on with the hand's speed, slowing, back into its
// own turn). One notch past the chapter's close and it closes by itself: drawn in, the shells turn back in a wave (the
// front last), and it shuts, its joins now hairlines of gold (the black box, joined). The ball then leaves whole with the
// page. Nothing glows: every light is the studio's, given back.
//
// What follows the scroll: the lead-ins and the paragraphs, the sphere's own turn on its turntable (with the idle turn
// added), the ball coming forward, the page and its paper. What runs on the clock (asked for): the opening and the
// close, each played whole once its threshold is passed (backward once it is passed back); the idle turn and drift;
// hover; the hand's turn. A reader who arrives already past a threshold (a reload, a link, a jump) finds the state
// there at once, with no replay. Asked for less motion: no idle turn, no flourish (the states change in one calm
// cross-fade), and the hand turns it with no carry.
//
// How it is drawn: raw WebGL2, on a canvas only as large as the sphere and its shadow need.
//   - The cut (worked out once, at load: each cell's site, frame, corners and their inset directions, and the print
//     rectangle that fits it) is kept in a small float texture; every shell is one instance of a template (a fan of up
//     to seven sectors: its lacquered face, its gilt inside, its cut edge), all one instanced draw into a 4x
//     multisampled target.
//   - The studio stands still, as photographed: a large softbox above left, hot in its middle and falling off to its
//     frame; a strip and a bar behind; a broad dim fill behind the camera and a flag to its left; a dim warm room; and
//     the page itself filling the whole half-space behind at exactly its own colour, so the lacquer takes the amber at
//     its rim as a black ball takes the felt it stands on (and the paper, where the paper is behind it).
//   - The lacquer is a clear coat over black (orange peel, smudges and dust, in each panel's own frame); the gilt is
//     gold leaf burnished to a satin and lit as a photographer lights a metal, by a broad warm card round the camera,
//     the lamps flagged down for it and the page falling off toward its horizon, so it reads as warm, graded gold from
//     every side (deeper as it darkens, a pale gold at its brightest, never white); the prints are toned photographs
//     under a satin glaze; the cut edge is lacquered as the faces are, rounded over the shell's thickness, with a
//     hairline of the gilt at its inner rim. Every edge is rounded by about a pixel, worked out over the pixel's own
//     span so it never breaks up.
//   - The shadows come from a soft light by the camera: one shadow map (its moments, mipmapped) shades panel on panel
//     and is laid on the page blurred by each blocker's distance (a soft disc under the ball, dappled under the sphere).
//     Inside the shell, what a ray sees is cut by how much of the sky the shell still covers.
//   - Then a lens: the picture resolved with its depth, a little depth of field once the sphere has depth (focused on
//     its near panels), and a fine grain fixed to the screen (and where only a shadow is, its cover dithered).
//   - What the GPU can afford is measured once, out of sight (where a timer is offered): up to 2 device pixels a pixel
//     where it is cheap, fewer (and at the least no depth of field) where it is not.
// The camera's distance is worked out once, in idle time, for every state of the shell: far enough back that no piece of
// it can ever reach past REACH of the slot's radius whichever way it is turned (so the words beside it are never
// crossed), and eased so the pull back is smooth. As the field pins and lets go, the ball eases to rest and away inside
// its canvas (a short rise and settle, a function of the scroll), so it never stops dead with the page.
// The photographs come from Pexels' CDN as the chapter comes near, decoded off the main thread; a print that comes in
// is laid on its shell while that shell's inside is out of sight (so none is ever seen to arrive; only one kept facing
// the reader a long while develops on it, slowly, in its own time). Until one is in (or should it never come), gold.
// The context is made with the page (making one later would stall a frame of the scroll); everything else in idle steps
// of a few milliseconds once the chapter is within six windows.
//
// API:
//   const ev = new DiveEvery(fieldPin, { reduced })   fieldPin: the section's .field-pin.pair
//   ev.prewarm()        idle-time setup (programs, photographs, the camera's course, one frame out of sight and
//                       measured); again after release(), it makes the targets again in idle time
//   ev.release()        the field is far: let go of the big targets (kept: the context, its canvas, programs, course)
//   ev.resize()         after the window's size changes (and once the fonts are in)
//   ev.update(p, fb)    p: 0 to 1 through the pinned field; fb: where the field's foot is in the window (px). Once a
//                       frame while the chapter is near (it sets the CSS variables, steps what runs on the clock, and
//                       draws when anything has moved; nothing at all while the sphere is out of the window)
//   ev.ready / ev.failed, ev.dispose()
// It adds .ev-3d to the field-pin as soon as its context is made, with the page (the CSS lays the words out round the
// sphere's place from then on, so nothing moves when the world is ready; should the world fail, it takes it off again),
// and .ev-calm under prefers-reduced-motion. It puts .ev-hit over the sphere's disc for the pointer (grab; touch-action
// pan-y, so a finger's upward swipe still scrolls). CSS variables it sets on the pin: --ev-lead (the lead-ins), --ev-b1 /
// --ev-b2 (each body), --ev-x (phones: the first paragraph hands over to the second), --ev-drop (px: how far the second
// paragraph stands lower than the first, as far as the window's height allows).

const MAX_DPR = 1.5;           // (2 on a canvas as small as a phone's, or where a timer finds the GPU can afford it)
const TAU = Math.PI * 2;
const K = 1.36;                // the formed sphere's radius over the ball's: the shells keep their size, the gaps open (tight enough that the sphere reads as one thing, its far side mostly behind its near)
const R1 = 1;                  // the formed sphere (world units)
const R0 = R1 / K;             // the ball
const THICK = 0.026 * R0;      // a shell's thickness (thin lacquer plate, the same all over)
const KM = 1.2;                // how far out the shells slide all together (the exploded view), over their place in the ball
const D1 = 3.3;                // the camera's distance once the sphere is formed (its near panels 1.9 times its far ones)
const FR = Math.sqrt(D1 * D1 - R1 * R1) / R1;      // the lens: its focal length, in the slot's radius
const BALL = 0.8;              // the whole ball's size on screen, against the slot (the formed sphere's)
const REACH = 1.05;            // no piece of the shell ever reaches further from the slot's middle than this, in its radius (site.css keeps the words beyond it)
const CAP = 1.0;               // the camera draws back to keep the formed sphere within this, so REACH has slack for a lifted shell
const BOX = [1.14, 1.24, 1.64, 1.72];      // the canvas round the slot's middle, in its radius: left, top, right, bottom (the shell within REACH, the shadow's soft tail further down and right, and room above for the ball's ease as the field lets go)
const N_COURSE = 400;          // the camera's course, worked out at this many steps of the shell's state
const MAXS = 7;                // a cell's corners, at most
const NR = 4, NT = 6;          // a sector of a panel's face, in segments: from its middle out, and along its edge
const CW = 4 + 2 * MAXS;       // texels a cell in the cells' texture
const ZW = 1.3;                // the page's plane behind the sphere's middle (world units)
const SM = 512;                // the shadow map
const SR = 1.3;                // its reach either side of the middle (world units)
const PEN = 0.14;              // the shadows' light: the tangent of its half angle (how fast a shadow softens with distance)
const GAP = -0.0007;           // the panels' inset while whole (radians; less than none: each reaches a hair under its neighbours)
const LINE = 0.0018 * R0;      // the shut line's half width while the ball is whole (world: with the overlap, a line of about 0.7 device px at 1440 by 900)
const BEVEL = 0.0011;          // every edge's round (world)
// The gilt's light (see THE GILT in the panels' shader): [the card round the camera (linear rgb), the key's gain on the
// gold], [the tone's depth where the gold is dark and where it is bright, between these brightnesses], [the strip's and
// the bar's gains on the gold, how much dimmer the coats inside the shell give back the studio (a power of how open the
// shell is), how far the page falls off toward its horizon in the gold]
const TUNE = [[0.70, 0.63, 0.51, 1.1], [2.6, 1.3, 0.08, 1.6], [0.8, 0.55, 0.4, 0.6]];
const BUDGET = 2.4;            // the GPU time a frame of the world may take (ms, of the 3 a canvas may have), measured once (_probe)

// The thresholds, in p (at 1440 by 900 the pinned field is 2160 px of scroll; a notch of the wheel carries the page
// about 170 px with glide.js). Passing OPEN_AT plays the opening whole; passing CLOSE_AT plays the close whole; passing
// either back plays it backward. (HYST: a few pixels either way, so a page resting on a threshold never flutters.)
const OPEN_AT = 0.17, CLOSE_AT = 0.82, HYST = 0.005;
// How long they take (seconds). The opening is the time it took under a steady wheel scroll with glide.js (a notch every
// 94 ms, the page at 0.87 window heights a second, measured: from the first slide out to the last turn ended 0.99 s,
// each shell's flight 0.23 s with its turn over 0.19 s of it), so it is the very motion it was, played by itself.
const T_OPEN = 0.99;
// The close: drawn in with the prints out (the sphere never loses its outline), then the shells turn back in a wave
// round the band (the front last, so the last thing seen is the box closing on the reader), then it shuts.
const T_CLOSE = 0.9;
// The opening in its own time (0 to 1), as it was laid out in p from 0.17 to 0.53:
const OT = {
  apart: [0, 0.32],            // every shell slides out along its own normal, together (the exploded view) ...
  flip: [0.3, 1],              // ... then each, the front first and on round, turns over where it stands (in the first
  flight: 0.31,                // FLIP_U of its flight: 0.19 s, the time a turn took), dipping in a little as it turns
  dolly: [0, 0.45],            // so no edge of it passes the formed sphere, and glides out to the sphere; meanwhile the
};                             // camera draws back from the ball's distance to the formed sphere's
const FLIP_U = 0.62, GO_U = [0.42, 1], DIP = 0.13;
const CT = {
  draw: [0, 0.34],             // the sphere draws in to the exploded view, its prints still out ...
  turn: [0.3, 0.84],           // ... the shells turn back where they stand, a wave round the band, the front last ...
  flight: 0.24,
  shut: [0.8, 1],              // ... and it shuts
  dolly: [0.55, 1],
};
// The sphere on its turntable: the axis tipped toward the camera and a little on its side; the turn the scroll gives
// it as the chapter is read (radians, by p), and the idle turn added to it (radians a second).
const TILT = 0.32, ROLL = 0.07;
const SPIN = TAU / 52;
// What the pointer does: a shell lifts toward it by LIFT (world; a hair while the ball is shut), tilts toward it by up to
// TIP (radians), its neighbours make ROOM; the sphere leans toward it by up to LEAN (radians). The hand's carried turn
// slows by FRICTION (1 / s). SNAP_SPEED: a page moving faster than this (window heights a second) through a threshold
// is a jump (a link, the scroll bar), and finds the state already there.
const LIFT = 0.055, LIFT_SHUT = 0.012, TIP = 0.09, ROOM = 0.03, LEAN = 0.075, FRICTION = 1.7, SNAP_SPEED = 3.5;
// The words: [variable, from, to]. Wide windows: the lead-ins come in while the ball is whole, each paragraph's body
// as the sphere is read. Phones: one paragraph at a time under the sphere, the second taking over (--ev-x).
const WORDS = {
  wide: [['--ev-lead', 0.02, 0.15], ['--ev-b1', 0.47, 0.57], ['--ev-b2', 0.64, 0.74], ['--ev-x', 2, 3]],
  narrow: [['--ev-lead', 0.02, 0.12], ['--ev-b1', 0.36, 0.44], ['--ev-x', 0.62, 0.655], ['--ev-b2', 0.645, 0.73]],
};
const NARROW = '(max-width: 760px)';      // (site.css's own break)

// The prints: one photograph of the tools of a field of work for each shell, from Pexels (free to use, credit not
// required; each one's page is pexels.com/photo/<id>), seen at 400 px wide from its CDN (which allows a canvas to read it).
// Chosen for one object each, and no people, hands, makers' marks or words (but for the code and the equations of
// "programming and mathematics"). [id, what it shows, where the crop centres (x, y)], in the shells' order: the top lid,
// the band's upper row, its lower row, the bottom lid.
const PHOTOS = [
  [207483, 'clock wheels', 0.5, 0.5],
  [19153836, 'a folding camera', 0.45, 0.5], [18486639, 'a microphone', 0.55, 0.5], [19875634, 'a fountain pen', 0.5, 0.55],
  [707332, 'a microscope', 0.5, 0.45], [35269759, 'a radio telescope', 0.5, 0.5], [18126501, 'a piano', 0.5, 0.5],
  [6424584, 'code on a screen', 0.62, 0.55], [30351214, 'a caliper', 0.55, 0.5], [22690751, 'equations on a blackboard', 0.5, 0.5],
  [8544953, 'test tubes', 0.5, 0.55], [250646, 'a seedling', 0.5, 0.5], [12585206, 'a stethoscope', 0.55, 0.5],
  [5711899, 'carving tools', 0.5, 0.5],
];
const PHOTO_PX = 256;          // each print's layer in the photographs' texture (a print is at most about 160 device px wide)
const photoUrl = id => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=400`;

// The cut, worked out at load: a lantern of fourteen cells (two six-sided lids at CUT_LID from the poles, a band of six
// columns parted at the equator), every parting line an arc of a great circle. Each cell (as CELLS rows): its site (3),
// its frame east (3) and north (3), its print's middle and half size in that frame (4, gnomonic), how many corners (1),
// then each corner (3, counter-clockwise seen from outside) and the way it moves in as the cell is inset (3: an inset of
// d moves each edge in by d).
const CUT_LID = 35 * Math.PI / 180;
const CELLS = (() => {
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nz = a => mul(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
  const N = 6, ph = i => (i % N) * TAU / N, sl = Math.sin(CUT_LID), cl = Math.cos(CUT_LID);
  const Tp = i => [sl * Math.cos(ph(i)), cl, sl * Math.sin(ph(i))], Eq = i => [Math.cos(ph(i)), 0, Math.sin(ph(i))], Bt = i => [sl * Math.cos(ph(i)), -cl, sl * Math.sin(ph(i))];
  const polys = [[0, 1, 2, 3, 4, 5].map(Tp)];
  for (let i = 0; i < N; i++) polys.push([Tp(i), Tp(i + 1), Eq(i + 1), Eq(i)]);
  for (let i = 0; i < N; i++) polys.push([Eq(i), Eq(i + 1), Bt(i + 1), Bt(i)]);
  polys.push([0, 1, 2, 3, 4, 5].map(Bt));
  return polys.map(p0 => {
    const c = nz(p0.reduce(add, [0, 0, 0])), up = Math.abs(c[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0], e = nz(cr(up, c)), n = cr(c, e);
    const poly = [...p0].sort((a, b) => Math.atan2(dt(a, n), dt(a, e)) - Math.atan2(dt(b, n), dt(b, e)));
    const k = poly.length;
    const Ed = poly.map((a, j) => { let m = nz(cr(a, poly[(j + 1) % k])); if (dt(m, c) < 0) m = mul(m, -1); return m; });
    const ins = poly.map((v, j) => {
      const A = Ed[(j - 1 + k) % k], Bn = Ed[j], a = sub(A, mul(v, dt(A, v))), b = sub(Bn, mul(v, dt(Bn, v)));
      const ab = dt(a, b), aa = dt(a, a), bb = dt(b, b), det = aa * bb - ab * ab;
      return add(mul(a, (bb - ab) / det), mul(b, (aa - ab) / det));
    });
    // the print: the largest rectangle (4:3, square or 3:4, square to the cell's frame, gnomonic) inside the cell, kept a
    // tenth of the cell's own size from its edges
    const Q = poly.map(v => { const s = dt(v, c); return [dt(v, e) / s, dt(v, n) / s]; });
    let ar = 0;
    for (let i = 1; i + 1 < k; i++) { const A = poly[0], Bv = poly[i], C = poly[i + 1]; ar += 2 * Math.atan2(dt(A, cr(Bv, C)), 1 + dt(A, Bv) + dt(Bv, C) + dt(C, A)); }
    const R = Math.sqrt(Math.abs(ar) / Math.PI), MARGIN = 0.1 * R;
    const inside = (x, y) => { for (let j = 0; j < k; j++) { const [x0, y0] = Q[j], [x1, y1] = Q[(j + 1) % k], ex = x1 - x0, ey = y1 - y0; if (((x - x0) * ey - (y - y0) * ex) / Math.hypot(ex, ey) > -MARGIN) return false; } return true; };
    let best = null;
    for (const asp of [4 / 3, 1, 3 / 4]) for (let gx = -8; gx <= 8; gx++) for (let gy = -8; gy <= 8; gy++) {
      const cx = gx * R * 0.02, cy = gy * R * 0.02;
      let lo = 0, hi = 2 * R;
      for (let s = 0; s < 26; s++) { const m = (lo + hi) / 2, hh = m / asp; if (inside(cx - m, cy - hh) && inside(cx + m, cy - hh) && inside(cx - m, cy + hh) && inside(cx + m, cy + hh)) lo = m; else hi = m; }
      if (!best || lo * lo / asp > best[4] * 1.0001) best = [cx, cy, lo, lo / asp, lo * lo / asp];
    }
    const row = [...c, ...e, ...n, best[0], best[1], best[2], best[3], k];
    for (let j = 0; j < k; j++) row.push(...poly[j], ...ins[j]);
    return row;
  });
})();

const linear = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
const COL = {
  amber: linear([255, 206, 82]),       // the page behind by day: the chapter's amber
  amberNight: linear([92, 44, 4]),     // ... and at night (night.css --n-amber, read from the page itself once it is up: _tokens)
  paper: linear([239, 236, 229]),      // the paper rising at the field's foot by day (the page under the site)
  paperNight: linear([14, 13, 12]),    // ... and at night (night.css --n-paper)
  ink: linear([20, 18, 16]),           // the lacquer under its coat
  printD: linear([26, 22, 17]),        // a print's blacks (a print's darkest is never quite black)
  printL: linear([228, 206, 162]),     // ... and its lights: a warm cream, toned toward the gilt
};

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const s5 = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
const idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 900 }) : setTimeout(fn, 40));
const rnd = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const glslDir = (x, y, z) => { const v = norm([x, y, z]); return `vec3(${v.map(a => a.toFixed(6)).join(', ')})`; };
// 3x3 matrices, row-major arrays of 9
const mul3 = (a, b) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
const app3 = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
// (the same two, into arrays kept for the purpose: nothing made afresh on a frame)
const mul3To = (o, a, b) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]; return o; };
const axisAngleTo = (o, k, a) => {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = k;
  o[0] = t * x * x + c; o[1] = t * x * y - s * z; o[2] = t * x * z + s * y; o[3] = t * x * y + s * z; o[4] = t * y * y + c; o[5] = t * y * z - s * x; o[6] = t * x * z - s * y; o[7] = t * y * z + s * x; o[8] = t * z * z + c;
  return o;
};
const axisAngle = (k, a) => {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = k;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
};
// a monotone cubic through keys (p, v, p, v, ...): nothing overshoots or doubles back (as ink3d.js has it)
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
    if (x <= t[0]) return v[0] + (x - t[0]) * m[0];
    if (x >= t[n - 1]) return v[n - 1] + (x - t[n - 1]) * m[n - 1];
    let i = 0;
    while (x > t[i + 1]) i++;
    const h = t[i + 1] - t[i], s = (x - t[i]) / h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[i] + (s3 - 2 * s2 + s) * h * m[i] + (3 * s2 - 2 * s3) * v[i + 1] + (s3 - s2) * h * m[i + 1];
  };
}
// a table of p, eased without ever dropping below what it holds (a running maximum, then a blur, then the larger of
// the two): the camera never comes nearer than the shell's reach allows, and never jerks
function smoothUp(a, wide = 6, sigma = 2.5, keep = true) {
  const n = a.length, b = new Float64Array(n), c = new Float64Array(n), r = Math.ceil(3 * sigma), g = [];
  for (let i = 0; i < n; i++) { let m = -Infinity; for (let j = Math.max(0, i - wide); j <= Math.min(n - 1, i + wide); j++) m = Math.max(m, a[j]); b[i] = m; }
  for (let k = -r; k <= r; k++) g.push(Math.exp(-0.5 * (k / sigma) ** 2));
  for (let i = 0; i < n; i++) {
    let s = 0, w = 0;
    for (let k = -r; k <= r; k++) { const j = Math.min(n - 1, Math.max(0, i + k)); s += b[j] * g[k + r]; w += g[k + r]; }
    c[i] = keep ? Math.max(s / w, a[i]) : s / w;
  }
  return c;
}
const lookup = (tab, p) => { const x = clamp01(p) * (tab.length - 1), i = Math.min(tab.length - 2, Math.floor(x)), f = x - i; return tab[i] + (tab[i + 1] - tab[i]) * f; };

// ---------------------------------------------------------------------------------------------------------------
// The studio, shared by every program that looks into it. Its lights stand still (x right, y up, z toward the camera).
// The shadows are cast by a soft light by the camera, a little above it and to its left, so a shadow falls down and to
// the right of what casts it and shows from behind it, as the site's balls' shadows do. It is rigged with the camera
// (it stands at the camera's distance from the sphere's middle, toward LS).
const LS = norm([-0.12, 0.19, 1]);
const LS_U = norm(cross3([0, 1, 0], LS)), LS_V = cross3(LS, LS_U);
const RA = 0.42;               // the shadows' light: its radius (world units: a big box by the camera, so its shadows are soft)
const STUDIO = /* glsl */ `
const vec3 KEY = ${glslDir(-0.45, 0.76, 0.47)};     // a large softbox above and to the left, leaning toward the sphere
const vec3 KEY_U = ${glslDir(0.47, 0, 0.45)};
const vec3 STRIP = ${glslDir(0.8, -0.1, -0.58)};    // a narrow strip standing behind on the right
const vec3 STRIP_U = ${glslDir(-0.58, 0, -0.8)};
const vec3 RIM = ${glslDir(0.3, 0.6, -0.74)};       // a short low bar behind and above
const vec3 RIM_U = ${glslDir(-0.74, 0, -0.3)};
const vec3 FILL = ${glslDir(0.14, 0.05, 1)};        // a broad soft fill behind the camera, a little to its right (so gold turned to the lens reads as gold) ...
const vec3 FILL_U = ${glslDir(1, 0, -0.14)};
const vec3 FLAG = ${glslDir(-0.95, 0.02, 1)};       // ... and a black flag well to its left
const vec3 LS = vec3(${LS.map(a => a.toFixed(6)).join(', ')});
const vec3 LS_U = vec3(${LS_U.map(a => a.toFixed(6)).join(', ')});
const vec3 LS_V = vec3(${LS_V.map(a => a.toFixed(6)).join(', ')});
uniform vec3 uGround, uPaper;     // the page behind (linear) and the paper at the field's ends
uniform vec4 uArch, uArchTop;     // the paper's domes on the page's plane (world, from the sphere's middle): their middles and radii
                                  // (at the field's foot: paper inside it and below it; at its top: paper outside it and above it)
uniform vec4 uWin;                // the window on the page's plane (world: left, bottom, right, top): well beyond it the backdrop is the colour
uniform float uWallZ;             // the page's plane: how far behind the sphere's middle
uniform sampler2D uPageText;      // the lead-ins as they stand on the page (a mask, the window's size; its mips the softer)
uniform vec4 uPageMap;            // the page's plane (world) to that mask: u = x + y * W.x, v = z - w * W.y
uniform vec4 uInkT;               // the words' ink, and how far the lead-ins are in (0: none on the page)
uniform float uTexW;              // (the mask's width, texels)
uniform float uLights;            // the strip and the bar (a third brighter at night)
uniform sampler2D uShadow;        // the shadow map: (depth, depth squared, -, cover), its mips the softer
uniform float uSM;                // (1 when there is one)
uniform float uShade;             // how dark a whole shadow is on the page
uniform vec3 uLpos;               // the shadows' light (from the sphere's middle)
uniform vec3 uLproj;              // its lens: 1 / tan of its half angle, the near and far of what it sees

float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// value noise and its gradient
vec3 noised(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0)), c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}

// A light's face seen in the direction r: c its middle, u across it, hs its half size (in the tangent plane a unit
// from the eye), k its corners' round; soft: how soft its edge is (a pixel's reach and the surface's roughness, in
// radians), hot: how much dimmer its edges are than its middle, ends: how much a strip fades toward its ends. Its frame
// a rim a little darker, its diffuser not quite even. Spread wider than the light itself, it is the dimmer.
float lamp(vec3 r, vec3 c, vec3 u, vec2 hs, float k, float soft, float hot, float ends) {
  float z = dot(r, c);
  if (z <= 0.02) return 0.0;
  vec2 q = vec2(dot(r, u), dot(r, cross(c, u))) / z, f = q / hs, a = abs(q) - hs + k;
  float d = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0) - k, s = soft / z, h = min(hs.x, hs.y);
  float m = (1.0 - smoothstep(-s, s, d)) * h / max(h, 0.8 * s);
  float g = 1.0 - hot * (0.55 * dot(f, f) + 0.45 * max(f.x * f.x, f.y * f.y));
  g *= 1.0 - 0.06 * (1.0 - smoothstep(0.0, 0.035 * h + s, -d));
  g *= 1.0 - ends * smoothstep(0.3, 1.0, abs(hs.x > hs.y ? f.x : f.y));
  return m * max(g, 0.0);
}
// the key's diffuser, not quite even (a function of the direction, so it stays put on the light)
float fabric(vec3 r) { vec2 q = vec2(dot(r, KEY_U), dot(r, cross(KEY, KEY_U))) / max(dot(r, KEY), 0.02); return 0.97 + 0.06 * noised(q * 4.8 + 4.1).x; }

// The shadow map: where a point P (from the sphere's middle) falls on it, and how far it is from the light
vec3 smAt(vec3 P) {
  vec3 v = P - uLpos;
  float z = -dot(v, LS);
  return vec3(vec2(dot(v, LS_U), dot(v, LS_V)) / max(z, 0.05) * uLproj.x * 0.5 + 0.5, z);
}
// How much of the light by the camera reaches P: its moments over a little round (soft), the chance nothing nearer
// the light covers it
float keySees(vec3 P, float lod) {
  if (uSM < 0.5) return 1.0;
  vec3 l = smAt(P);
  vec4 m = textureLod(uShadow, l.xy, lod);
  if (m.a < 0.004) return 1.0;
  float mu = m.r / m.a, v = max(m.g / m.a - mu * mu, 3e-4), d = l.z - 0.02;
  float pm = d <= mu ? 1.0 : v / (v + (d - mu) * (d - mu));
  return mix(1.0, clamp((pm - 0.3) / 0.7, 0.0, 1.0), clamp(m.a * 1.15, 0.0, 1.0));
}
// The shadow on the page at W (a point of its plane, from the sphere's middle): how much of the light the shell covers
// there, blurred by how far its blockers stand from the page (a light this size: four looks at that level of the map)
float pageShadow(vec3 W) {
  if (uSM < 0.5) return 0.0;
  vec3 l = smAt(W);
  vec4 b = textureLod(uShadow, l.xy, 6.0);
  if (b.a < 0.0005) return 0.0;
  float db = b.r / b.a, pen = ${RA.toFixed(3)} * max(l.z - db, 0.05) / max(db, 0.3) / l.z * uLproj.x * 0.5;
  float lod = clamp(log2(pen * ${SM.toFixed(1)}), 0.0, 7.5), o = 0.5 * exp2(lod) / ${SM.toFixed(1)};
  return 0.25 * (textureLod(uShadow, l.xy + vec2(o, o), lod).a + textureLod(uShadow, l.xy - vec2(o, o), lod).a
    + textureLod(uShadow, l.xy + vec2(o, -o), lod).a + textureLod(uShadow, l.xy + vec2(-o, o), lod).a);
}
// (the same, as a reflection sees it: one soft look)
float pageShadowSoft(vec3 W) {
  if (uSM < 0.5) return 0.0;
  vec3 l = smAt(W);
  return textureLod(uShadow, l.xy, 5.5).a;
}
// The page where a ray from P meets its plane: the amber, or the paper at the field's ends; the sphere's shadow on it
vec3 pageAt(vec3 P, vec3 r, float blur) {
  float t = (-uWallZ - P.z) / min(r.z, -0.02);
  vec3 W = vec3(P.xy + t * r.xy, -uWallZ);
  vec2 e = (W.xy - uArch.xy) / uArch.zw, et = (W.xy - uArchTop.xy) / uArchTop.zw;
  float pp = max(max(1.0 - smoothstep(0.985, 1.015, dot(e, e)), step(W.y, uArch.y)), smoothstep(0.985, 1.015, dot(et, et)) * step(uArchTop.y, W.y));
  vec2 out2 = max(uWin.xy - W.xy, W.xy - uWin.zw);
  pp *= 1.0 - smoothstep(0.0, 0.35 * (uWin.w - uWin.y), max(out2.x, out2.y));
  vec3 c = mix(uGround, uPaper, pp);
  // the lead-ins printed on it, given back squeezed into a rim as in any photograph of a glossy thing on a printed page
  if (uInkT.a > 0.0) {
    vec2 uv = vec2(uPageMap.x + uPageMap.y * W.x, uPageMap.z - uPageMap.w * W.y);
    if (uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
      float lod = clamp(log2(max(1.0, (blur + 0.002) * t * uPageMap.y * uTexW)), 0.0, 6.0);
      c = mix(c, uInkT.rgb, textureLod(uPageText, uv, lod).r * uInkT.a);
    }
  }
  return c * (1.0 - uShade * pageShadowSoft(W));
}
// The studio seen from P (from the sphere's middle) in the direction r; blur: how widely it is seen (radians: a pixel's
// reach and the surface's roughness)
vec3 studio(vec3 P, vec3 r, float blur) {
  // the room on the camera's side: dim and warm, a little lighter overhead; the flag left of the camera, the scrim right
  vec3 c = vec3(0.010, 0.0088, 0.0074) * (0.55 + 0.9 * smoothstep(-0.5, 0.95, r.y));
  c *= 1.0 - 0.8 * smoothstep(0.7 - blur, 0.9, dot(r, FLAG));
  c += vec3(0.36, 0.333, 0.298) * lamp(r, FILL, FILL_U, vec2(0.62, 0.78), 0.2, 0.12 + blur, 0.45, 0.0);
  // the page: all of the half-space behind
  float back = smoothstep(0.04 + blur, -0.08 - blur, r.z);
  if (back > 0.0) c = mix(c, pageAt(P, r, blur), back);
  // the lights
  float key = lamp(r, KEY, KEY_U, vec2(0.48, 0.31), 0.05, 0.006 + blur, 0.36, 0.0);
  if (key > 0.0) c += 30.0 * key * fabric(r);
  c += 9.0 * uLights * lamp(r, STRIP, STRIP_U, vec2(0.03, 0.42), 0.02, 0.004 + blur, 0.25, 0.85);
  c += 5.0 * uLights * lamp(r, RIM, RIM_U, vec2(0.45, 0.035), 0.02, 0.005 + blur, 0.25, 0.85);
  return c;
}
// Film's shoulder: nothing up to white is touched (the page's own colour stays exactly itself); above it, a colour
// burns toward white the brighter it is, as on film, never to a flat pale hue
vec3 film(vec3 c) {
  float m = max(c.r, max(c.g, c.b));
  if (m <= 1.0) return c;
  return mix(c / m, vec3(1.0), 1.0 - 1.0 / (1.0 + 0.55 * (m - 1.0)));
}
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
`;

// The panels. One template, every panel an instance; its cell's data from the cells' texture by gl_InstanceID. A panel
// is a thin shell: its outer face a piece of the ball, its inside a piece of the sphere THICK within it (zp: that
// sphere's radius), its cut edge standing in the plane through the ball's middle and the edge.
// SHADOW: the same shapes, drawn from the shadows' light into the shadow map.
const VS = (shadow) => /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location = 0) in vec4 aT;      // the template: its sector, r (a cut edge's: 0 the back, 1 the face), t along the edge, kind (0 the lacquer, 1 the gilt back, 2 the cut edge)
layout(location = 1) in vec4 iA;      // the panel's turn, by columns (xyz), and its place (w)
layout(location = 2) in vec4 iB;
layout(location = 3) in vec4 iC;
layout(location = 4) in vec4 iD;      // x: how far it is turned over (0 to 1); y: its print shown (0 to 1); z: the pointer on it (0 to 1)
uniform sampler2D uCells;
uniform float uR, uGap;
${shadow ? `
const vec3 LS = vec3(${LS.map(a => a.toFixed(6)).join(', ')});
const vec3 LS_U = vec3(${LS_U.map(a => a.toFixed(6)).join(', ')});
const vec3 LS_V = vec3(${LS_V.map(a => a.toFixed(6)).join(', ')});
uniform vec3 uLpos, uLproj;
out float vDepth;` : `
uniform mat4 uProj;
uniform vec3 uCam;                    // the sphere's middle from the camera (the camera looks down -z, unturned)
out vec3 vPos, vNrm, vEdge, vFace, vLoc;
out float vH;
flat out vec3 vO0, vO1, vO2, vTN;
flat out vec4 vTE, vPrint, vInfo;
flat out float vHov;`}
invariant gl_Position;
vec4 cellAt(int i, int j) { return texelFetch(uCells, ivec2(j, i), 0); }
vec3 corner(int i, int j) { return normalize(cellAt(i, 4 + 2 * j).xyz + uGap * cellAt(i, 5 + 2 * j).xyz); }
void main() {
  int id = gl_InstanceID;
  vec4 c0 = cellAt(id, 0), c3 = cellAt(id, 3);
  int n = int(c0.w + 0.5), s = int(aT.x + 0.5);
  if (s >= n) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }      // (a cell of fewer corners: this sector is nothing)
  vec3 C = c0.xyz;
  float zp = c3.w;
  vec3 A0 = corner(id, (s + n - 1) % n), A = corner(id, s), B = corner(id, (s + 1) % n), B1 = corner(id, (s + 2) % n);
  vec3 E0 = normalize(cross(A0, A)), E1 = normalize(cross(A, B)), E2 = normalize(cross(B, B1));
  E0 *= sign(dot(E0, C)); E1 *= sign(dot(E1, C)); E2 *= sign(dot(E2, C));      // (each edge's plane, its normal into the cell)
  float kind = aT.w, h = 0.0;
  vec3 d = normalize(mix(A, B, aT.z)), X, nl;
  if (kind < 1.5) {
    d = normalize(mix(C, d, aT.y));
    if (kind < 0.5) { X = uR * d; nl = d; } else { X = d * zp; nl = -d; }
  } else {
    vec3 Xi = d * zp, Xo = uR * d;
    X = mix(Xi, Xo, aT.y); h = length(Xo - Xi); nl = -E1;
  }
  mat3 M = mat3(iA.xyz, iB.xyz, iC.xyz);
  vec3 w = M * (X - 0.5 * (uR + zp) * C) + vec3(iA.w, iB.w, iC.w);      // (from the sphere's middle)
${shadow ? `  vec3 v = w - uLpos;
  float z = -dot(v, LS);
  vDepth = z;
  gl_Position = vec4(vec2(dot(v, LS_U), dot(v, LS_V)) * uLproj.x, ((z - uLproj.y) / (uLproj.z - uLproj.y) * 2.0 - 1.0) * z, z);` : `  vPos = w + uCam;
  vNrm = M * nl;
  vFace = M * d;
  vEdge = vec3(dot(X, E0), dot(X, E1), dot(X, E2));
  vH = h;
  vec4 c1 = cellAt(id, 1), c2 = cellAt(id, 2);
  float cz = dot(d, C);
  vLoc = vec3(dot(d, c1.xyz) / cz, dot(d, c2.xyz) / cz, aT.y);
  vO0 = -(M * E0); vO1 = -(M * E1); vO2 = -(M * E2);
  vTE = vec4(M * c1.xyz, zp); vTN = M * c2.xyz;
  vPrint = vec4(c1.w, c2.w, c3.x, c3.y);
  vInfo = vec4(kind, c3.z, iD.y, float(id));
  vHov = iD.z;
  gl_Position = uProj * vec4(vPos, 1.0);`}
}`;

const FS_SHADOW = /* glsl */ `#version 300 es
precision highp float;
in float vDepth;
out vec4 outC;
void main() { outC = vec4(vDepth, vDepth * vDepth, 0.0, 1.0); }`;

const FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision mediump sampler2DArray;
in vec3 vPos, vNrm, vEdge, vFace, vLoc;
in float vH;
flat in vec3 vO0, vO1, vO2, vTN;
flat in vec4 vTE, vPrint, vInfo;
flat in float vHov;
uniform vec3 uCam;
uniform float uR, uPx;
uniform float uLine;      // the shut line's half width (world; nothing once the shell opens)
uniform float uJoin;      // how far the joins are gold (once the ball has closed again: the black box, joined)
uniform float uBevel;     // every edge's round (world)
uniform float uShell;     // the shell's radius now (where its panels are, on the whole)
uniform float uCover;     // how much of the sky the shell covers there (1 whole; less as it opens)
uniform vec3 uInk, uPrintD, uPrintL;
uniform sampler2DArray uPhotos;
uniform float uPhotoOn;   // (1 once any photograph is in)
uniform vec2 uLevels[16]; // each print's levels: its black and its white, as read from it (a print is laid in as it came)
uniform vec4 uGT0, uGT1, uGT2;      // the gilt's light (TUNE): the card's colour and the key's gain; the tone's depth; the strip's and the bar's gains, how dim the inside is, how the page falls off
${STUDIO}
out vec4 outC;

const vec3 GOLD = vec3(1.0, 0.766, 0.336);      // gold's own reflectance (linear)
float coat(float c) { float k = 1.0 - c, k2 = k * k; return 0.04 + 0.96 * k2 * k2 * k; }
vec3 metal(vec3 f0, float c) { float k = 1.0 - c, k2 = k * k; return f0 + (1.0 - f0) * k2 * k2 * k; }
// how much of the studio a ray from P in the direction r sees past the shell: from inside it the ray crosses the shell
// once, from outside heading through it twice
float past(vec3 P, vec3 r) {
  float rho = uShell, b = dot(P, r), c = dot(P, P) - rho * rho, open = 1.0 - uCover;
  float inside = smoothstep(0.012, -0.012, length(P) - rho);
  float hit = smoothstep(0.0, 0.08 * rho * rho, b * b - c) * smoothstep(0.02, -0.12, b);
  return mix(mix(1.0, open * open, hit), open, inside);
}
// the light a matte surface takes in: the soft light by the camera (as much as reaches it: kv), the softbox above left,
// the page behind giving back its colour, the scrim and the room
vec3 lit(vec3 P, vec3 n, float kv) {
  vec3 e = vec3(1.0, 0.975, 0.94) * 1.45 * max(dot(n, normalize(uLpos - P)), 0.0) * kv;
  e += vec3(1.0, 0.97, 0.93) * 0.75 * max(dot(n, KEY), 0.0);
  e += uGround * 0.45 * clamp(0.15 - n.z, 0.0, 1.0);
  e += vec3(0.36, 0.333, 0.298) * 0.3 * clamp(dot(n, FILL) * 0.5 + 0.5, 0.0, 1.0);
  return e * past(P, n);
}
vec3 lacquer(vec3 P, vec3 rd, vec3 n, float blur, float kv) {
  vec3 r = reflect(rd, n);
  // (inside the shell a coat gives back the studio dimmer still: the sphere's near half stands between it and the
  // lights, so the far shells' backs stand back, ghosted, never white flares in the gaps)
  float ps = past(P, r) * mix(1.0, pow(1.0 - uCover, uGT2.z), smoothstep(0.012, -0.012, length(P) - uShell));
  return mix(uInk * lit(P, n, kv) * 0.6, studio(P, r, blur) * ps, coat(max(dot(n, -rd), 0.0)));
}
// THE GILT, as the museum photographs of gold on black lacquer show it: warm, graded gold on every face, never a white
// card, a black hole or the page's own flat colour. A photographer lights a metal for itself: the gold sees the studio
// through a broad warm card round the camera (BOUNCE: a face turned to the lens gives back a bright, graded gold, a
// little brighter toward the top), the lamps flagged down to what a metal takes (their reflections peak a pale gold),
// and the page behind falling off toward its horizon (a face turned edge-on is a deep, graded orange, never the page's
// own flat colour). (The black lacquer keeps the studio as it is: a coat that gives back a twenty-fifth of what it sees
// would only go grey under the card.)
vec3 studioG(vec3 P, vec3 r, float blur) {
  float up = smoothstep(-0.5, 0.95, r.y);
  vec3 c = vec3(0.010, 0.0088, 0.0074) * (0.55 + 0.9 * up);
  c += uGT0.rgb * smoothstep(-0.2 - blur, 0.85, r.z) * (0.6 + 0.4 * up) * (1.0 - 0.3 * smoothstep(0.62 - blur, 0.95, dot(r, FLAG)));
  float back = smoothstep(0.04 + blur, -0.08 - blur, r.z);
  if (back > 0.0) c = mix(c, pageAt(P, r, blur) * (1.0 - uGT2.w + uGT2.w * smoothstep(0.0, -0.75, r.z)), back);
  float key = lamp(r, KEY, KEY_U, vec2(0.48, 0.31), 0.05, 0.006 + blur, 0.36, 0.0);
  if (key > 0.0) c += uGT0.a * key * fabric(r);
  c += uGT2.x * uLights * lamp(r, STRIP, STRIP_U, vec2(0.03, 0.42), 0.02, 0.004 + blur, 0.25, 0.85);
  c += uGT2.y * uLights * lamp(r, RIM, RIM_U, vec2(0.45, 0.035), 0.02, 0.005 + blur, 0.25, 0.85);
  return c;
}
// gold's colour as a photograph gives it: its own reflectance where it is bright (toward white at grazing, as any
// metal's), deeper and warmer as it darkens (the leaf's crinkle gives back the gold beside it); its highlights roll off
// in its own hue to a pale gold, never to white
vec3 goldTone(vec3 e, float cs) {
  vec3 f = metal(GOLD, cs);
  float I = dot(e, vec3(0.2126, 0.7152, 0.0722));
  vec3 c = e * pow(f, vec3(mix(uGT1.x, uGT1.y, smoothstep(uGT1.z, uGT1.w, I))));
  float m = max(c.r, max(c.g, c.b));
  return m <= 1.0 ? c : c * (1.0 + (m - 1.0) / (1.0 + 0.8 * (m - 1.0))) / m;
}
vec3 gilt(vec3 P, vec3 rd, vec3 n, float blur) {
  vec3 r = reflect(rd, n);
  return goldTone(studioG(P, r, blur) * past(P, r), max(dot(n, -rd), 0.0));
}
// the part of a pixel's span of e (centred on e, w across) that falls in [lo, hi)
float span(float e, float w, float lo, float hi) { return clamp((min(hi, e + 0.5 * w) - max(lo, e - 0.5 * w)) / w, 0.0, 1.0); }

void main() {
  vec3 rd = normalize(vPos), P = vPos - uCam;
  int kind = int(vInfo.x + 0.5), id = int(vInfo.w + 0.5);
  float px = length(vPos) * uPx;                                // a device pixel's width here (world)
  vec3 n0 = normalize(vNrm);
  if (dot(n0, rd) > 0.0) n0 = -n0;
  float kv = keySees(P + n0 * 0.006, 1.0);
  vec2 L = vLoc.xy;                                             // (the cell's own plane: fixed on the panel, so all of this travels with it)
  float seed = float(id) * 7.31, zp = vTE.w;
  vec3 TE = vTE.xyz, col;
  if (kind < 2) {
    // a face: how far this point is from the panel's edge (world) and the way out over it (the nearest edge, the two
    // nearest blended at a corner); how much of the pixel lies on the shut line, on the round over the edge, on the face
    float e = min(vEdge.x, min(vEdge.y, vEdge.z));
    vec3 wt = max(vec3(0.0), 1.0 - (vEdge - e) / (0.6 * uBevel + px));
    vec3 o = normalize(wt.x * vO0 + wt.y * vO1 + wt.z * vO2 + 1e-5 * n0);
    float w = max(fwidth(e), 0.05 * px), lw = kind == 0 ? uLine : 0.0;
    float on = max(1.0 - span(e, w, -1.0, 0.0), 1e-3);
    float cLine = span(e, w, 0.0, lw) / on, cLip = span(e, w, lw, lw + uBevel) / on, cFace = max(0.0, 1.0 - cLine - cLip);
    vec3 nLip = normalize(n0 * 0.9239 + o * 0.3827);           // (the round's middle, 22.5 degrees over; it sweeps 45 of the studio)
    if (kind == 0) {
      // the lacquer: a clear coat over black, a little orange peel (only where a pixel is fine enough to carry it),
      // smudges where it is a little rougher, and now and then a fleck of dust
      float pk = smoothstep(1.2, 3.5, 0.016 * uR / px);
      vec3 g1 = noised(L * 62.0 + seed), g2 = noised(L * 141.0 - seed);
      vec3 n = normalize(n0 + 0.0035 * pk * ((g1.y + 0.5 * g2.y) * TE + (g1.z + 0.5 * g2.z) * vTN) / 1.5);
      float sm = smoothstep(0.58, 0.86, noised(L * 4.3 + seed * 1.7).x) * smoothstep(0.3, 0.7, noised(L * 9.1 - seed).x);
      float fw = 2.0 * px / uR * inversesqrt(max(dot(n, -rd), 0.05));
      vec3 face = lacquer(P, rd, n, 0.022 + 0.05 * sm + fw, kv);
      vec2 dq = L * 230.0, di = floor(dq);
      if (hash12(di + seed) > 0.9993) {
        vec2 dp = fract(dq) - 0.5 - 0.3 * (vec2(hash12(di + 3.1), hash12(di + 7.7)) - 0.5);
        float cell = uR / 230.0, cov = (1.0 - smoothstep(0.14, 0.14 + px / cell, length(dp))) * smoothstep(0.6, 1.3, cell / px);
        face = mix(face, vec3(0.3, 0.28, 0.25) * (0.05 + 0.4 * max(dot(n, KEY), 0.0)), 0.7 * cov);
      }
      vec3 lip = cLip > 0.0 ? lacquer(P, rd, nLip, 0.75, kv) : vec3(0.0);
      vec3 line = vec3(0.0016, 0.0014, 0.0012);
      if (uJoin > 0.0 && cLine > 0.0) line = mix(line, gilt(P, rd, normalize(n0 + 0.35 * o), 0.3), uJoin);      // (gold laid in the join, a little proud: it catches the light as a hairline)
      col = face * cFace + lip * cLip + line * cLine;
    } else {
      // the gilt inside: gold leaf laid in squares and burnished to a satin, each leaf a hair its own way and a little
      // rougher or smoother than the next, their seams faint, a very fine crinkle; metal only, giving back the studio as
      // the gold sees it (studioG). On it, the print.
      float ang = hash12(vec2(seed, 1.3)) * 1.2;
      mat2 rot = mat2(cos(ang), sin(ang), -sin(ang), cos(ang));
      vec2 lq = rot * L / 0.105 + hash12(vec2(seed, 2.9)), li = floor(lq), lf = fract(lq);
      float seam = 1.0 - smoothstep(0.0, 0.02 + px / (0.105 * zp), min(min(lf.x, 1.0 - lf.x), min(lf.y, 1.0 - lf.y)));
      seam *= 0.35 + 0.35 * noised(lq * 3.1 + seed).x;      // (an overlap shows here and there, not as a drawn grid)
      vec2 tilt = 0.003 * (vec2(hash12(li + seed), hash12(li - seed)) - 0.5);
      float pk = smoothstep(1.2, 3.5, 0.02 * zp / px);
      vec3 cr2 = noised(L * 110.0 + seed * 0.3);
      vec2 g = tilt + pk * 0.006 * cr2.yz;
      vec3 n = normalize(n0 + g.x * TE + g.y * vTN), rg = reflect(rd, n);
      float fw = 2.0 * px / 4.0, rough = 0.19 + 0.07 * hash12(li + seed * 1.7) + 0.06 * seam;
      vec3 face = goldTone(studioG(P, rg, rough + fw) * past(P, rg), max(dot(n, -rd), 0.0)) * (1.0 - 0.05 * seam);
      if (uPhotoOn > 0.5 && vInfo.y >= 0.0 && vInfo.z > 0.0) {
        // the print: a photograph toned in the gilt's own warm black and cream, laid on the gold with a hair of margin,
        // under a glaze that gives back the studio
        vec2 pu = (L - vPrint.xy) / vPrint.zw;
        float de = min((1.0 - abs(pu.x)) * vPrint.z, (1.0 - abs(pu.y)) * vPrint.w) * zp;
        float inP = clamp(de / max(fwidth(de), 1e-6) + 0.5, 0.0, 1.0) * vInfo.z;
        if (inP > 0.0) {
          float y = dot(texture(uPhotos, vec3(0.5 - 0.5 * pu.x, 0.5 - 0.5 * pu.y, vInfo.y)).rgb, vec3(0.2126, 0.7152, 0.0722));
          vec2 lv = uLevels[int(vInfo.y + 0.5)];
          y = pow(clamp((y - lv.x) / max(lv.y - lv.x, 0.09), 0.0, 1.0), 0.9);
          y = mix(y, clamp((y - 0.5) * 1.2 + 0.57, 0.0, 1.0), vHov);      // (under the pointer: its print comes up, as a print does under a better light)
          vec3 alb = mix(uPrintD, uPrintL, y);
          vec3 r0 = reflect(rd, n0), sg = studio(P, r0, 0.42 + fw) * past(P, r0);
          sg /= 1.0 + 0.6 * max(max(sg.r, sg.g), sg.b);      // (a satin varnish: a light's sheen on it, never a white sheet over the picture)
          vec3 pc = mix(alb * lit(P, n0, kv) * 0.62, sg, coat(max(dot(n0, -rd), 0.0)) * 0.42);      // (and a print's whites stay a print's cream under the lights, never burnt to card)
          face = mix(face, pc, inP);
        }
      }
      vec3 lip = cLip > 0.0 ? gilt(P, rd, nLip, 0.75) : vec3(0.0);
      col = face * cFace + lip * cLip;
    }
  } else {
    // the cut edge, lacquered as the faces are (a made thing is finished all over): one black coat rounded over the
    // shell's thickness, its normal sweeping from the inside's to the outside's, so it gives back the studio as a fine
    // line along it; at its inner rim a hairline of the gilt
    float h = max(vH, 1e-4), a = vLoc.z;
    vec3 fo = normalize(vFace);
    float w = max(fwidth(a * h), 0.05 * px), cGil = span(a * h, w, -1.0, 0.0011), th = (a - 0.5) * 2.6;
    vec3 nE = normalize(n0 * cos(th) + fo * sin(th));
    vec3 lac = lacquer(P, rd, nE, 0.03 + 2.0 * px / (8.0 * uR), kv);
    vec3 gil = gilt(P, rd, normalize(n0 - 0.6 * fo), 0.3);
    col = mix(lac, gil, cGil);
  }
  col = srgb(film(col));
  col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  outC = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// The shadow on the page, under everything: each pixel of the canvas is a point of the page's plane behind the sphere.
const VS_PAGE = /* glsl */ `#version 300 es
void main() { vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }`;
const FS_PAGE = /* glsl */ `#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec4 uView;      // the sphere's middle in the buffer (x, y from its bottom left), the focal length (buffer px), the camera's distance
uniform vec4 uDisc;      // (without a shadow map: a soft disc instead, as the site's balls cast: its middle (buffer px), radius, softness)
uniform vec3 uFeather;   // the buffer's size (px) and how far in from its edges a shadow fades to nothing (px): never a cut
${STUDIO}
out vec4 outC;
void main() {
  vec2 q = (gl_FragCoord.xy - uView.xy) / uView.z;
  vec3 W = vec3(q * (uView.w + uWallZ), -uWallZ);
  float a = pageShadow(W);
  if (uSM < 0.5) { a = 1.0 - smoothstep(uDisc.z - 0.6 * uDisc.w, uDisc.z + uDisc.w, length(gl_FragCoord.xy - uDisc.xy)); a *= a * mix(1.0, 0.4, uDisc.w / max(uDisc.z, 1.0) - 0.37); }
  vec2 q2 = min(gl_FragCoord.xy, uFeather.xy - gl_FragCoord.xy);
  a *= smoothstep(0.0, uFeather.z, q2.x) * smoothstep(0.0, uFeather.z, q2.y);
  // (dithered by a level either way where there is any: a soft shadow on a dark page would else step in rings)
  a *= uShade;
  outC = vec4(0.0, 0.0, 0.0, clamp(a + (hash12(gl_FragCoord.xy) + hash12(gl_FragCoord.yx + 17.3) - 1.0) / 255.0 * step(0.25 / 255.0, a), 0.0, 1.0));
}`;

// The lens, last: the picture resolved out of the multisampled target with its depth, then a little depth of field (the
// far panels soft, the near ones sharp: each pixel gathers what is blurred far enough to reach it, and a panel never
// takes in what it hides), and a fine grain fixed to the screen where there is picture, as on film.
const VS_POST = /* glsl */ `#version 300 es
void main() { vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }`;
const FS_POST = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uCol, uDep;
uniform vec2 uTexel;
uniform vec4 uLens;      // the aperture (device px of blur for 1 / distance), the focus's distance, the near and far planes
uniform float uMaxC, uGrain;
uniform float uFade;     // (1; less while one picture is cross-faded into the next, asked for less motion)
out vec4 outC;
float cocAt(vec2 uv) {
  float d = texture(uDep, uv).r;
  if (d >= 1.0) return 0.0;
  float z = 2.0 * uLens.z * uLens.w / (uLens.w + uLens.z - (2.0 * d - 1.0) * (uLens.w - uLens.z));
  return min(uMaxC, uLens.x * abs(1.0 / uLens.y - 1.0 / z));
}
void main() {
  vec2 uv = gl_FragCoord.xy * uTexel;
  vec4 c = texture(uCol, uv);
  if (uLens.x > 0.01) {
    float r0 = cocAt(uv), rm = r0;
    for (int i = 0; i < 4; i++) { float a = 1.5708 * float(i) + 0.785; rm = max(rm, cocAt(uv + vec2(cos(a), sin(a)) * uMaxC * 0.8 * uTexel)); }
    if (rm > 0.6) {
      vec4 acc = c;
      float ws = 1.0;
      for (int i = 0; i < 20; i++) {
        float f = (float(i) + 0.5) / 20.0, a = float(i) * 2.39996323;
        vec2 o = vec2(cos(a), sin(a)) * sqrt(f) * uMaxC, suv = uv + o * uTexel;
        vec4 sc = texture(uCol, suv);
        float rs = cocAt(suv), l = length(o);
        float spread = clamp(rs - l + 0.5, 0.0, 1.0);
        float own = clamp(r0 - l + 0.5, 0.0, 1.0) * (1.0 - step(r0 + 0.75, rs)) * (1.0 - sc.a * step(rs + 0.75, r0));
        float w = mix(spread, own, c.a);
        acc += sc * w;
        ws += w;
      }
      c = acc / ws;
    }
  }
  float g = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  float g2 = fract(sin(dot(gl_FragCoord.xy, vec2(39.3468, 11.135))) * 24634.6345) - 0.5;
  // (the grain on the picture; and where only a shadow is (part cover), its cover dithered by a level either way)
  float a = c.a + (g + g2) / 255.0 * step(0.25 / 255.0, c.a) * step(c.a, 0.996);
  outC = vec4(c.rgb + g * uGrain * c.a, clamp(a, 0.0, 1.0)) * uFade;
}`;

// ---------------------------------------------------------------------------------------------------------------
// The template: for each of MAXS sectors (centre to corner s to corner s+1) its lacquered face and its gilt face (NR
// rings out by NT steps along the edge) and its cut edge (inner rim to outer rim by NT steps); each triangle wound to
// face out of the slab (checked against the shader's own normals on a sample hexagon).
// (made a few sectors at a time, each call a short slice of an idle moment: it returns the template once all are made)
function template(st) {
  const V = st.V, I = st.I;
  const C = [0, 0, 1], corners = [];
  for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; corners.push(norm([0.3 * Math.cos(a), 0.3 * Math.sin(a), 1])); }
  const posOf = (s, r, t, kind) => {
    const A = corners[s % 6], B = corners[(s + 1) % 6];
    let d = norm(A.map((x, i) => x + (B[i] - x) * t));
    if (kind < 2) { d = norm(C.map((x, i) => x + (d[i] - x) * r)); return d.map(x => x * (kind === 0 ? 1 : 0.9)); }
    return d.map(x => x * (0.9 + 0.1 * r));
  };
  const nrmOf = (s, r, t, kind) => {
    const A = corners[s % 6], B = corners[(s + 1) % 6];
    let d = norm(A.map((x, i) => x + (B[i] - x) * t));
    if (kind < 2) { d = norm(C.map((x, i) => x + (d[i] - x) * r)); return kind === 0 ? d : d.map(x => -x); }
    let E = norm(cross3(A, B)); if (dot3(E, C) < 0) E = E.map(x => -x);
    return E.map(x => -x);
  };
  const tri = (a, b, c) => {
    const P = [a, b, c].map(k => posOf(V[k * 4], V[k * 4 + 1], V[k * 4 + 2], V[k * 4 + 3]));
    const e1 = P[1].map((x, i) => x - P[0][i]), e2 = P[2].map((x, i) => x - P[0][i]);
    const cr = cross3(e1, e2);
    if (Math.hypot(...cr) < 1e-12) { I.push(a, b, c); return; }      // (at a fan's middle: nothing to wind)
    const k = [a, b, c].map(k => k * 4), mid = [0, 1, 2].map(i => (V[k[0] + i] + V[k[1] + i] + V[k[2] + i]) / 3);
    const N = nrmOf(V[k[0]], mid[1], mid[2], V[k[0] + 3]);
    if (dot3(cr, N) >= 0) I.push(a, b, c); else I.push(a, c, b);
  };
  for (let s = st.s, s1 = Math.min(MAXS, st.s + 2); s < s1; s++, st.s++) {
    for (const kind of [0, 1]) {
      const base = V.length / 4;
      for (let i = 0; i <= NR; i++) for (let j = 0; j <= NT; j++) V.push(s, i / NR, j / NT, kind);
      for (let i = 0; i < NR; i++) for (let j = 0; j < NT; j++) {
        const a = base + i * (NT + 1) + j, b = a + 1, c = a + NT + 1, d = c + 1;
        tri(a, c, d); tri(a, d, b);
      }
    }
    const base = V.length / 4;
    for (let i = 0; i <= 1; i++) for (let j = 0; j <= NT; j++) V.push(s, i, j / NT, 2);
    for (let j = 0; j < NT; j++) {
      const a = base + j, b = a + 1, c = base + NT + 1 + j, d = c + 1;
      tri(a, b, d); tri(a, d, c);
    }
  }
  if (st.s < MAXS) return null;
  return { verts: new Float32Array(V), idx: new Uint16Array(I) };
}

function compile(gl, vs, fs) {
  const p = gl.createProgram(), v = gl.createShader(gl.VERTEX_SHADER), f = gl.createShader(gl.FRAGMENT_SHADER);
  gl.shaderSource(v, vs); gl.compileShader(v);
  gl.shaderSource(f, fs); gl.compileShader(f);
  gl.attachShader(p, v); gl.attachShader(p, f);
  gl.linkProgram(p);
  return { prog: p, vs: v, fs: f, u: null };
}

const IDENT = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const tr3To = (o, a) => { o[0] = a[0]; o[1] = a[3]; o[2] = a[6]; o[3] = a[1]; o[4] = a[4]; o[5] = a[7]; o[6] = a[2]; o[7] = a[5]; o[8] = a[8]; return o; };
// a turn kept a turn (its rows made square to each other again: a turn built up from many small ones drifts)
const orthoTo = m => {
  let l = Math.hypot(m[0], m[1], m[2]); m[0] /= l; m[1] /= l; m[2] /= l;
  let d = m[0] * m[3] + m[1] * m[4] + m[2] * m[5]; m[3] -= d * m[0]; m[4] -= d * m[1]; m[5] -= d * m[2];
  l = Math.hypot(m[3], m[4], m[5]); m[3] /= l; m[4] /= l; m[5] /= l;
  m[6] = m[1] * m[5] - m[2] * m[4]; m[7] = m[2] * m[3] - m[0] * m[5]; m[8] = m[0] * m[4] - m[1] * m[3];
  return m;
};
// the larger of two, softened (no kink where the larger changes)
const smax = (a, b, k) => 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));
// a damped spring (its value at a[i], its speed at a[i + 1]), stepped in slices of a 120th of a second
const spring = (a, i, to, w, z, dt) => {
  for (let h = dt; h > 1e-6; h -= 1 / 120) { const s = Math.min(h, 1 / 120); a[i + 1] += (w * w * (to - a[i]) - 2 * z * w * a[i + 1]) * s; a[i] += a[i + 1] * s; }
};

export class DiveEvery {
  constructor(pin, opts = {}) {
    this.pin = pin;
    this.reduced = opts.reduced !== undefined ? !!opts.reduced : !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.ready = false;
    this.failed = false;
    this.primed = false;
    this.want = null;
    this.foot = null;
    this.drawn = null;
    this.vars = {};
    this.narrow = false;
    this.paras = [...pin.querySelectorAll(':scope > p')];
    // the sphere's place: a box the CSS sets (.ev-slot), measured on resize
    this.slot = pin.querySelector(':scope > .ev-slot');
    if (!this.slot) {
      this.slot = document.createElement('i');
      this.slot.className = 'ev-slot';
      this.slot.setAttribute('aria-hidden', 'true');
      pin.appendChild(this.slot);
    }
    if (this.reduced) pin.classList.add('ev-calm');
    // what runs on the clock (the head of the file says what, and why)
    this.s = 0;                                  // the shell: 0 shut, 1 open (the sphere), 2 shut again (joined in gold); between, on its way
    this.order = { open: null, close: null };    // when each shell sets off, in the opening's and the close's own time
    this.time = 0;                               // the module's own seconds, while the sphere is in the window
    this.theta = 0;                              // the turntable's idle turn (radians)
    this.spinRamp = 1;                           // (the idle turn stops while the sphere is held, and comes back by degrees)
    this.Qd = IDENT.slice();                     // the hand's turn of the sphere, on its turntable
    this.omega = [0, 0, 0];                      // ... carried on after a release (radians a second, in the window)
    this.leanS = new Float64Array(4);            // the lean toward the pointer: x, its speed, y, its speed
    this.G = IDENT.slice();                      // the sphere's turn in the window, this frame
    this._RA = IDENT.slice(); this._L = IDENT.slice(); this._B = IDENT.slice();
    this.ptr = null;                             // the pointer over the sphere's disc (client px)
    this.drag = null;                            // the sphere held
    this.over = false;
    this.oy = 0;                                 // the ball's ease inside its canvas as the field pins and lets go (CSS px, down)
    this.leave = 0;                              // how far the field has let go (site.js --leave, worked out here in step)
    this.pinTop = 0;
    this.pinLeft = 0;
    this.visible = false;
    this.seen = false;
    this.fade = null;                            // (asked for less motion: one state's picture cross-fading into the next)
    this.tLast = undefined;
    this.envR = R0;
    this.Dnow = 0;
    this._m = { a: new Array(9), b: new Array(9), c: new Array(9), d: new Array(9), k: [0, 0, 1] };      // (scratch: nothing made afresh on a frame)
    this.appear = 1;                             // (the world's picture coming up, should it be made ready in view: a reload mid-field)
    this.waitP = new Float32Array(CELLS.length); // (how long a print that came in has waited for its shell to face away)
    this.lastScroll = 0;
    addEventListener('scroll', () => { this.lastScroll = performance.now(); }, { passive: true });
    try { this._context(); } catch (err) { console.warn('[dive_every]', err); this._fail(); }      // (never the site's own making undone by the world's)
  }

  // The context, made now, while the page loads: making one waits on the GPU process (7 to 25 ms measured), which on a
  // frame of a scroll would be a stall; its canvas made at once the size it will be drawn at (a canvas's buffer made
  // again later waits as long). With it the words stand round the sphere's place from the first (.ev-3d), so nothing of
  // the page moves when the world is ready. Everything else is made in idle moments once the chapter is near.
  _context() {
    const canvas = this.canvas = document.createElement('canvas');
    canvas.className = 'ev-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:2px;height:2px;pointer-events:none;z-index:0;';
    const hit = this.hit = document.createElement('i');
    hit.className = 'ev-hit';
    hit.setAttribute('aria-hidden', 'true');
    this.pin.insertBefore(canvas, this.pin.firstChild);
    canvas.after(hit);
    this.pin.classList.add('ev-3d');
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    } catch (err) { gl = null; }
    if (!gl) { this._fail(); return; }      // (no WebGL2: the chapter keeps the site's own layout)
    this.gl = gl;
    canvas.addEventListener('webglcontextlost', ev => { ev.preventDefault(); this._fail(); });
    // (a shadow map wants a float target: without one, the page gets no shadow and nothing shades anything)
    this.floatRT = !!gl.getExtension('EXT_color_buffer_float');
    this.maxSamples = gl.getParameter(gl.MAX_SAMPLES) || 4;      // (asked once, here: a query of the GPU waits on all that went before it)
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    this.parallel = !!this.par;
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');      // (to measure a frame once, out of sight: the quality it can afford)
    this._size(false);
    canvas.width = this.wantW; canvas.height = this.wantH;
    this._bind(hit);
    this._lines();
  }

  // (the world cannot be drawn here: the chapter goes back to the site's own layout)
  _fail() {
    this.failed = true;
    this.ready = false;
    this.pin.classList.remove('ev-3d');
    if (this.canvas) this.canvas.remove();
    if (this.hit) this.hit.remove();
  }

  /** Compile the programs, work out the camera's course, ask for the photographs, in idle moments (call it well before
   *  the chapter is near: nothing of it lands on a frame that is seen). After release(), make the targets again. */
  prewarm() {
    if (this.failed) return;
    if (this.primed) { if (this.released && !this._re && this.ready) { this._re = true; idle(() => this._remake()); } return; }
    this.primed = true;
    this.t0 = performance.now();
    idle(() => this._start());
  }

  /** The field is far: let go of the big targets (they are made again in idle time when it comes near; the canvas keeps
   *  its own buffer, which would wait on the GPU process to be made again). */
  release() {
    if (!this.ready || this.released || !this.gl) return;
    const gl = this.gl;
    if (this.fb) { gl.deleteFramebuffer(this.fb); gl.deleteRenderbuffer(this.rbC); gl.deleteRenderbuffer(this.rbD); gl.deleteFramebuffer(this.rfb); this.fb = null; }
    if (this.rtC) { gl.deleteTexture(this.rtC); gl.deleteTexture(this.rtD); this.rtC = this.rtD = null; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);      // (no old picture kept on it)
    this.bw = this.bh = this.dW = this.dH = 0;
    this.released = true;
    this.drawn = null;
    this.drag = null; this.ptr = null;
  }

  _remake() {
    this._re = false;
    if (!this.released || this.failed || !this.gl || this.gl.isContextLost()) return;
    this.released = false;
    this._size(true);      // (all three at once: with the canvas's own buffer kept, each is a fraction of a millisecond)
    this.drawn = null;
  }

  _start() {
    const gl = this.gl, par = this.par;
    if (this.failed || !gl || gl.isContextLost()) return;
    this._fetch();
    // each program asked for in an idle step of its own (its compile and link run off the main thread); then asked
    // after, every tenth of a second, until all are done (a link asked for before it is done waits for it, seconds)
    this.progs = [];
    const list = [['prog', () => compile(gl, VS(false), FS)], ['page', () => compile(gl, VS_PAGE, FS_PAGE)], ['post', () => compile(gl, VS_POST, FS_POST)]];
    if (this.floatRT) list.push(['shad', () => compile(gl, VS(true), FS_SHADOW)]);
    const wait = () => {
      if (this.failed || gl.isContextLost()) return;
      if (par && !this.progs.every(p => p.done || (p.done = gl.getProgramParameter(p.prog, par.COMPLETION_STATUS_KHR)))) { setTimeout(wait, 100); return; }
      idle(() => this._build());
    };
    const next = () => {
      if (this.failed || gl.isContextLost()) return;
      if (!list.length) { setTimeout(wait, 100); return; }
      const [k, mk] = list.shift();
      this[k] = mk();
      this.progs.push(this[k]);
      idle(next);
    };
    idle(next);
  }

  _build() {
    const gl = this.gl;
    if (gl.isContextLost()) { this._fail(); return; }
    // (each program's link checked and its uniforms listed in an idle step of its own)
    const progs = [...this.progs];
    this.steps = {};
    let linked = null;
    const steps = [['link', () => {
      const t0 = performance.now();
      this.linkT = this.linkT || [];
      if (!linked) {
        linked = progs[0];
        const ok = gl.getProgramParameter(linked.prog, gl.LINK_STATUS);
        this.linkT.push('status ' + (performance.now() - t0).toFixed(1));
        if (!ok) {
          this.error = (gl.getShaderInfoLog(linked.vs) || '') + ' ' + (gl.getShaderInfoLog(linked.fs) || '') + ' ' + (gl.getProgramInfoLog(linked.prog) || '');
          console.error('[dive_every]', this.error);
          this._fail();
          return true;
        }
        return false;
      }
      const P = progs.shift();
      linked = null;
      P.u = {};
      const nu = gl.getProgramParameter(P.prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < nu; i++) { const info = gl.getActiveUniform(P.prog, i); P.u[info.name] = gl.getUniformLocation(P.prog, info.name); }
      this.linkT.push('uniforms ' + nu + ' ' + (performance.now() - t0).toFixed(1));
      return progs.length ? false : true;
    }], ['layout', () => this._layout()], ['course', () => this._course()], ['geometry', () => this._geometry()], ['shadow', () => this._shadowMap()], ['photos', () => this._photos()], ['first', () => this._first()]];
    this.emptyVao = gl.createVertexArray();
    // the rest a step per idle moment, each short (a step that returns false goes on in the next; timed in
    // this.steps: the longest slice of each, ms)
    const run = dl => {
      if (this.failed || gl.isContextLost()) { this._fail(); return; }
      // (a program's first word back from the GPU waits on all the GPU has still to do: asked only in a real lull, a
      // whole frame's idle time ahead, unless it has waited long)
      if (steps[0][0] === 'link' && !linked && dl && !dl.didTimeout && dl.timeRemaining() < 12 && (this._lw = (this._lw || 0) + 1) < 40) { idle(run); return; }
      const [name, fn] = steps[0], t0 = performance.now();
      if (fn() !== false) steps.shift();
      this.steps[name] = Math.max(this.steps[name] || 0, Math.round((performance.now() - t0) * 10) / 10);
      if (steps.length && !this.failed) idle(run);
    };
    idle(run);
  }

  // ---------- the shells, and where each one goes ----------
  _layout() {
    // the turntable's turn as the chapter is read (radians, by p): slow while the ball is whole, round as the sphere is
    // read, slower again as it closes (the idle turn is added to it)
    this.yaw = curve([0, 0.3, OPEN_AT, 0.62, CLOSE_AT, 2.3, 1, 2.55]);
    this.tilt = mul3(rotZ(ROLL), rotX(TILT));
    this.axisW = app3(this.tilt, [0, 1, 0]);
    const zp = R0 - THICK, piv = R0 - THICK / 2;
    this.panels = CELLS.map((row, id) => {
      const c = row.slice(0, 3), e = row.slice(3, 6), nn = row.slice(6, 9), k = row[13];
      const v = [], ins = [];
      for (let j = 0; j < k; j++) { v.push(row.slice(14 + 6 * j, 17 + 6 * j)); ins.push(row.slice(17 + 6 * j, 20 + 6 * j)); }
      const vin = v.map((q, j) => norm(q.map((x, i) => x + GAP * ins[j][i])));
      // the points of its outline (for its reach): its corners and the middles of its edges, and its middle, on its
      // face and its inside, from its pivot (halfway through its middle)
      const ring = [];
      for (let j = 0; j < k; j++) ring.push(vin[j], norm(vin[j].map((x, i) => x + vin[(j + 1) % k][i])));
      ring.push(c);
      const pts = [];
      for (const q of ring) for (const rr of [R0, zp]) pts.push(...q.map((x, i) => rr * x - piv * c[i]));
      // its edges' planes, each normal into it (for the pointer: which shell a point is on)
      const E = vin.map((a, j) => { let m = norm(cross3(a, vin[(j + 1) % k])); if (dot3(m, c) < 0) m = m.map(x => -x); return m; });
      let r = 0;
      for (let j = 0; j < pts.length; j += 3) r = Math.max(r, Math.hypot(pts[j], pts[j + 1], pts[j + 2]));
      // its drift while the sphere is open: a breath out and in, and a tilt about an axis of its own, each on its own slow
      // period (never two alike)
      const rr = rnd(1000 + id * 7919), a = TAU * rr(), dax = norm(e.map((x, i) => Math.cos(a) * x + Math.sin(a) * nn[i]));
      return {
        id, c, e, n: nn, v, ins, k, axis: nn, pts, E, r, zp, piv, rhoM: KM * piv, rho1: R1 - THICK / 2, row, dip: k === 4 ? DIP : 0,      // (the lids, ringed by the band, turn where they stand)
        drift: [0.33 + 0.22 * rr(), TAU * rr(), 0.27 + 0.2 * rr(), TAU * rr()], dax,
        M: new Array(9).fill(0), T: [0, 0, 0], R: new Array(9), W: new Array(9), X: new Array(9), tip: [0, 0, 1], tipF: 0,
      };
    });
    // making room: for a shell under the pointer, each other's way away from it (in its own tangent plane), and how much
    this.room = this.panels.map(a => this.panels.map(b => {
      if (a === b) return null;
      const w = s5(Math.cos(1.9), Math.cos(0.95), dot3(a.c, b.c));
      if (w <= 0) return null;
      const t = b.c.map((x, i) => x - a.c[i]), d = dot3(t, b.c);
      return [...norm(t.map((x, i) => x - b.c[i] * d)), w];
    }));
    const n = this.panels.length;
    this.hov = new Float64Array(2 * n);
    this.shown = new Float32Array(n);      // (its print laid on it: only ever while its inside is out of sight)
    this.inP = new Uint8Array(n);          // (its photograph in its layer)
    this.levels = new Float32Array(32);
    for (let i = 0; i < 16; i++) this.levels[2 * i + 1] = 1;
    this.order.open = this._orderBy(this.tilt, false);
    this.order.close = this._orderBy(this.tilt, true);
    this._tokens();
  }

  // the night's ground, paper and ink, read from the page's own tokens (night.css), so the world's page is exactly the
  // page's at every hour and can never drift from it (an idle step, and again on a resize)
  _tokens() {
    let cs = null;
    try { cs = getComputedStyle(document.documentElement); } catch (err) { cs = null; }
    const read = (name, fb) => {
      const v = cs ? cs.getPropertyValue(name).trim() : '', h = v.match(/^#([0-9a-f]{6})$/i), r = v.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
      return h ? linear([0, 2, 4].map(i => parseInt(h[1].slice(i, i + 2), 16))) : r ? linear([+r[1], +r[2], +r[3]]) : fb;
    };
    this.night = { amber: read('--n-amber', COL.amberNight), paper: read('--n-paper', COL.paperNight), ink: read('--n-ink', linear([241, 236, 228])) };
  }

  // when each shell sets off: the opening the front first and on round, left to right; the close the back first, the
  // front last (as the sphere stands in the window now)
  _orderBy(G, back) {
    const S = norm([-0.1, 0.14, 1]), n = this.panels.length;
    const key = this.panels.map(pl => { const w = app3(G, pl.c); return Math.acos(Math.max(-1, Math.min(1, dot3(w, S)))) + 0.32 * w[0] - 0.1 * w[1]; });
    const idx = key.map((_, i) => i).sort((a, b) => (back ? key[b] - key[a] : key[a] - key[b]));
    const span = back ? CT.turn : OT.flip, fl = back ? CT.flight : OT.flight, f0 = new Float64Array(n);
    idx.forEach((i, r) => { f0[i] = span[0] + (span[1] - fl - span[0]) * r / (n - 1); });
    return f0;
  }

  // how open the sphere is (for what only the open sphere does: a lifted shell's full lift, room made, the drift)
  _open(s) { return s <= 1 ? s5(0.55, 1, s) : 1 - s5(1, 1.35, s); }

  // every shell's pose at the shell's state s, the sphere turned by G: fn(panel, M (its turn, row-major), T (its pivot,
  // from the sphere's middle), f (how far it is turned over), rho (how far out)). live: with what the pointer and the
  // idle add (each shell's lift and tilt toward the pointer, the room its neighbours make, its drift)
  _pose(s, G, fn, live) {
    const opening = s <= 1, q = opening ? s : s - 1, ord = opening ? this.order.open : this.order.close;
    const a = opening ? s5(OT.apart[0], OT.apart[1], q) : 1 - s5(CT.shut[0], CT.shut[1], q);
    const dr = opening ? 0 : s5(CT.draw[0], CT.draw[1], q);
    const open = live ? this._open(s) : 0, calm = this.reduced, t = this.time, m = this._m;
    for (const pl of this.panels) {
      let f, rho;
      if (opening) {
        const u = clamp01((q - ord[pl.id]) / OT.flight);
        f = s5(0, FLIP_U, u);
        rho = pl.piv + (pl.rhoM - pl.piv) * a + (pl.rho1 - pl.rhoM) * s5(GO_U[0], GO_U[1], u) * a - pl.dip * Math.sin(Math.PI * f);
      } else {
        const u = clamp01((q - ord[pl.id]) / CT.flight);
        f = 1 - s5(0, 0.82, u);
        rho = pl.piv + (pl.rho1 + (pl.rhoM - pl.rho1) * dr - pl.piv) * a - pl.dip * Math.sin(Math.PI * f);
      }
      let R = f > 0 ? axisAngleTo(pl.R, pl.axis, Math.PI * f) : IDENT;
      let ox = 0, oy = 0, oz = 0;
      if (live && !calm) {
        const h = this.hov[2 * pl.id];
        rho += (LIFT_SHUT + (LIFT - LIFT_SHUT) * open) * h;
        if (open > 0) {
          rho += 0.004 * open * Math.sin(t * pl.drift[0] + pl.drift[1]);
          axisAngleTo(pl.W, pl.dax, 0.007 * open * Math.sin(t * pl.drift[2] + pl.drift[3]));
          R = mul3To(pl.X, pl.W, R);
          for (const o of this.panels) {
            const ho = this.hov[2 * o.id];
            if (ho < 1e-4) continue;
            const rm = this.room[o.id][pl.id];
            if (!rm) continue;
            const k = ROOM * open * ho * rm[3];
            ox += rm[0] * k; oy += rm[1] * k; oz += rm[2] * k;
          }
        }
        if (Math.abs(h) > 1e-4 && pl.tipF > 0) { axisAngleTo(pl.W, pl.tip, TIP * h * pl.tipF * (0.12 + 0.88 * open)); R = mul3To(m.a, pl.W, R); }      // (shut, a shell only rises a hair: it has no room to tip)
      }
      mul3To(pl.M, G, R);
      const c = pl.c, px = c[0] * rho + ox, py = c[1] * rho + oy, pz = c[2] * rho + oz;
      pl.T[0] = G[0] * px + G[1] * py + G[2] * pz;
      pl.T[1] = G[3] * px + G[4] * py + G[5] * pz;
      pl.T[2] = G[6] * px + G[7] * py + G[8] * pz;
      fn(pl, pl.M, pl.T, f, rho);
    }
  }

  // ---------- the camera, worked out once ----------
  // How far the shell can reach at every state of it, whichever way it is turned: for a shell of the band and a lid (every
  // other is one of these, turned), the furthest point of its outline over every moment of its own flight it can be at
  // then. The camera's hard limit keeps that (with all the pointer can add) within REACH of the slot's radius; the formed
  // sphere's own distance keeps it within CAP. Worked out a slice at a time (well under a millisecond each).
  _course() {
    const N = N_COURSE, SLICE = 24;
    const c = this._cs || (this._cs = { k: 0, rho: new Float64Array(N + 1) });
    const reps = [this.panels[1], this.panels[0]];
    const ext = (pl, f, rho) => {
      const R = f > 0 ? axisAngle(pl.axis, Math.PI * f) : IDENT, P = pl.pts, cc = pl.c;
      let m = 0;
      for (let j = 0; j < P.length; j += 3) {
        const x = R[0] * P[j] + R[1] * P[j + 1] + R[2] * P[j + 2] + cc[0] * rho, y = R[3] * P[j] + R[4] * P[j + 1] + R[5] * P[j + 2] + cc[1] * rho, z = R[6] * P[j] + R[7] * P[j + 1] + R[8] * P[j + 2] + cc[2] * rho;
        m = Math.max(m, x * x + y * y + z * z);
      }
      return Math.sqrt(m);
    };
    const end = Math.min(N, c.k + SLICE - 1);
    for (; c.k <= end; c.k++) {
      const s = 2 * c.k / N, opening = s <= 1, q = opening ? s : s - 1;
      const span = opening ? OT.flip : CT.turn, fl = opening ? OT.flight : CT.flight;
      const u0 = clamp01((q - (span[1] - fl)) / fl), u1 = clamp01((q - span[0]) / fl);
      const a = opening ? s5(OT.apart[0], OT.apart[1], q) : 1 - s5(CT.shut[0], CT.shut[1], q), dr = opening ? 0 : s5(CT.draw[0], CT.draw[1], q);
      let m = 0;
      for (let i = 0; i <= 12; i++) {
        const u = u0 + (u1 - u0) * i / 12;
        for (const pl of reps) {
          const f = opening ? s5(0, FLIP_U, u) : 1 - s5(0, 0.82, u);
          const rho = (opening ? pl.piv + (pl.rhoM - pl.piv) * a + (pl.rho1 - pl.rhoM) * s5(GO_U[0], GO_U[1], u) * a : pl.piv + (pl.rho1 + (pl.rhoM - pl.rho1) * dr - pl.piv) * a) - pl.dip * Math.sin(Math.PI * f);
          m = Math.max(m, ext(pl, f, rho));
        }
      }
      c.rho[c.k] = m;
    }
    if (c.k <= N) return false;
    const hard = new Float64Array(N + 1), rAvg = reps[0].r;
    for (let k = 0; k <= N; k++) { const o = this._open(2 * k / N); hard[k] = (c.rho[k] + LIFT_SHUT + (LIFT - LIFT_SHUT + ROOM + TIP * rAvg + 0.006) * o) * Math.sqrt(1 + (FR / REACH) ** 2); }
    // (drawn back no faster than SLOPE a unit of the state: the camera sets off as the shell starts to open, so the ball
    // never grows and then shrinks on the screen)
    const SLOPE = 7 * 2 / N;
    for (let k = 1; k <= N; k++) hard[k] = Math.max(hard[k], hard[k - 1] - SLOPE);
    for (let k = N - 1; k >= 0; k--) hard[k] = Math.max(hard[k], hard[k + 1] - SLOPE);
    this.camHard = smoothUp(hard, 3, 2);
    this.rhoForm = c.rho[N / 2];
    this.camDe = this.rhoForm * Math.sqrt(1 + (FR / CAP) ** 2);
    this._cs = null;
    return true;
  }

  // the camera's distance at state s, at p: the ball's (coming forward a little as the chapter starts) drawn back to the
  // formed sphere's as it opens, and never nearer than the hard limit
  _camD(s, p) {
    const Db = R0 * Math.sqrt(1 + (FR / (BALL * (0.95 + 0.05 * s5(0, 0.16, p)))) ** 2);
    const w = s <= 1 ? s5(OT.dolly[0], OT.dolly[1], s) : 1 - s5(CT.dolly[0], CT.dolly[1], s - 1);
    return smax(Db + (Math.max(this.camDe, Db) - Db) * w, lookup(this.camHard, s / 2), 0.04);
  }

  _geometry() {
    const ts = this._ts || (this._ts = { V: [], I: [], s: 0 });      // (the template in slices of their own, then the uploads)
    if (!ts.tpl) { ts.tpl = template(ts); return false; }
    const gl = this.gl, tpl = ts.tpl;
    this._ts = null;
    this.count = tpl.idx.length;
    // the cells' texture: a row of CW texels for each (see CELLS)
    const n = this.panels.length, data = new Float32Array(n * CW * 4);
    this.panels.forEach((pl, i) => {
      const o = i * CW * 4, r = pl.row;
      data.set([...pl.c, pl.k], o);
      data.set([...pl.e, r[9]], o + 4);
      data.set([...pl.n, r[10]], o + 8);
      data.set([r[11], r[12], i, pl.zp], o + 12);
      for (let j = 0; j < pl.k; j++) { data.set([...pl.v[j], 0], o + 16 + 8 * j); data.set([...pl.ins[j], 0], o + 20 + 8 * j); }
    });
    const tex = this.cellTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, CW, n, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const vao = this.vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, tpl.verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tpl.idx, gl.STATIC_DRAW);
    this.inst = new Float32Array(n * 16);
    const b = this.instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, this.inst.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 64, 16 * i); gl.vertexAttribDivisor(1 + i, 1); }
    gl.bindVertexArray(null);
    // (no photographs yet: an empty layer, so the sampler is always complete)
    this.photoTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.photoTex);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }

  // the shadow map: moments in a float target with its mips, and a depth buffer to draw it with
  _shadowMap() {
    if (!this.floatRT) return;
    const gl = this.gl;
    const t = this.smTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, Math.log2(SM) + 1, gl.RGBA16F, SM, SM);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const d = this.smDepth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, d);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SM, SM);
    const f = this.smFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    // (no status asked: with EXT_color_buffer_float a half-float texture and a 16-bit depth buffer of one size are complete,
    // and asking would wait on every upload before it)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // the photographs: asked for all at once as the chapter comes near (prewarm), each fetched, decoded, cropped to its
  // shell's print and scaled by the browser off the main thread; then each laid into its layer by _photos
  _fetch() {
    const n = CELLS.length, ph = this._ph = { tex: null, cx: null, ready: [], left: n };
    if (!(window.createImageBitmap && window.fetch)) { ph.left = 0; return; }
    for (let i = 0; i < n; i++) {
      const [id, , fx, fy] = PHOTOS[i % PHOTOS.length], ta = CELLS[i][11] / CELLS[i][12];
      fetch(photoUrl(id), { mode: 'cors', credentials: 'omit' })
        .then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
        .then(b => createImageBitmap(b))
        .then(full => {
          const w = full.width, h = full.height;
          let sw = w, sh = h;
          if (w / h > ta) sw = h * ta; else sh = w / ta;
          const sx = Math.max(0, Math.min(w - sw, fx * w - sw / 2)), sy = Math.max(0, Math.min(h - sh, fy * h - sh / 2));
          return Promise.all([
            createImageBitmap(full, sx, sy, sw, sh, { resizeWidth: PHOTO_PX, resizeHeight: PHOTO_PX, resizeQuality: 'high' }),
            createImageBitmap(full, sx, sy, sw, sh, { resizeWidth: 16, resizeHeight: 16, resizeQuality: 'medium' }),
          ]).finally(() => full.close());
        })
        .then(([big, small]) => { if (this._ph === ph) ph.ready.push([i, big, small]); else { big.close(); small.close(); } },
          () => { ph.left--; });
    }
  }
  // each photograph that has come laid into its layer in an idle step of its own (its levels read from a 16 by 16 copy
  // of it). A shell shows its print only once its inside is out of sight (see _step), so no print is ever seen to
  // arrive; a photograph that never comes leaves its shell gilt. Returns true when it is done, or when it waits on the
  // network (it then goes on by itself).
  _photos() {
    const gl = this.gl, ph = this._ph;
    if (!ph) return true;
    if (!ph.tex) {
      const tex = ph.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(PHOTO_PX) + 1, gl.RGBA8, PHOTO_PX, PHOTO_PX, CELLS.length);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (this.photoTex) gl.deleteTexture(this.photoTex);
      this.photoTex = tex;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 16;
      ph.cx = cv.getContext('2d', { willReadFrequently: true });
      return false;
    }
    if (ph.ready.length) {
      const [i, big, small] = ph.ready.shift();
      try {
        ph.cx.clearRect(0, 0, 16, 16);
        ph.cx.drawImage(small, 0, 0);
        const d = ph.cx.getImageData(0, 0, 16, 16).data, Y = new Float32Array(256);
        for (let k = 0; k < 256; k++) Y[k] = (0.2126 * d[4 * k] + 0.7152 * d[4 * k + 1] + 0.0722 * d[4 * k + 2]) / 255;
        Y.sort();
        this.levels[2 * i] = Y[2];
        this.levels[2 * i + 1] = Math.max(Y[2] + 0.09, Y[254]);
      } catch (err) { /* (unread: laid in as it is) */ }
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, ph.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try {
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, PHOTO_PX, PHOTO_PX, 1, gl.RGBA, gl.UNSIGNED_BYTE, big);
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
        this.inP[i] = 1;
        this.photosIn = true;
      } catch (err) { /* (a photograph the canvas may not read: its shell stays gilt) */ }
      big.close();
      small.close();
      ph.left--;
      this.drawn = null;
    }
    if (ph.left > 0) {
      if (!ph.ready.length) { setTimeout(() => idle(() => this._photoStep()), 120); return true; }      // (waiting on the network: looked at again shortly)
      return false;
    }
    this._ph = null;
    return true;
  }
  _photoStep() { if (this._ph && !this.failed && this._photos() === false) idle(() => this._photoStep()); }

  // once everything is in: one frame drawn out of sight (so the driver has it all ready before the first that is
  // seen), then ready, and whatever was last asked for is drawn
  _first() {
    if (this.failed) return;
    const gl = this.gl;
    // (the targets in a slice of their own, then a frame out of sight a pass at a time, so no first draw of any program
    // lands on a frame that is seen and no slice is long; the page's own work in the slice after)
    const w = this._warm || 0, t0 = performance.now(), note = k => { this.warmT = this.warmT || {}; this.warmT[k] = Math.round((performance.now() - t0) * 10) / 10; };
    if (w === 0) { this._size('rb'); this._warm = 0.25; note('targets'); return false; }
    if (w === 0.25) { this._size('rbd'); this._warm = 0.5; note('depth'); return false; }
    if (w === 0.5) { this._size('tex'); this._warm = 1; note('resolve'); return false; }
    if (w <= 4) {
      this._render(0.5, 1, false, 1 << (w - 1));
      note(['shadow', 'page', 'panels', 'lens'][w - 1]);
      if (w === 4) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      this._warm = w + 1;
      return false;
    }
    // (then the frame's cost measured, and the quality set by it; the measures; the lead-ins' mask; ready)
    if (w === 5) { if (this._probe() === false) return false; this._warm = 6; note('probe'); return false; }
    if (w === 6) { this._size(true); this._warm = 7; note('measure'); return false; }
    if (w === 7) { this._pageText('draw'); this._warm = 7.5; note('mask'); return false; }
    if (w === 7.5) { this._pageText('up'); this._warm = 8; note('mask up'); return false; }
    this.buildMs = Math.round(performance.now() - this.t0);
    this.ready = true;
    this.appear = this.near ? 0 : 1;      // (made ready while in view, a reload mid-field: its picture comes up in half a second)
    this.drawn = null;
    this.vars = {};
    this.tLast = undefined;
    if (this.want !== null) this._words(this.want);
    note('ready');
  }

  // What the GPU can afford, measured once out of sight: a whole frame of the formed sphere timed twice (the least of
  // the two kept). A frame over BUDGET is drawn at fewer device pixels a pixel, a quarter at a time, until it is within
  // (and at one, if still over, without the lens's depth of field). Its canvas is made again only while the page is at
  // rest (a new canvas buffer waits on the GPU process). Without a timer, the canvas stays as it was made (MAX_DPR).
  _probe() {
    const gl = this.gl, t = this.timer, pr = this._pq || (this._pq = { n: 0, q: null, ms: [], waits: 0, k: null });
    if (pr.k === null) {
      if (!t) return true;
      if (pr.q) {
        if (!gl.getQueryParameter(pr.q, gl.QUERY_RESULT_AVAILABLE)) return ++pr.waits > 90 ? true : false;
        if (!gl.getParameter(t.GPU_DISJOINT_EXT)) pr.ms.push(gl.getQueryParameter(pr.q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(pr.q);
        pr.q = null;
      }
      if (pr.n < 2) {
        // (the frame at its dearest: every print shown, as on the formed sphere once all have come)
        const q = pr.q = gl.createQuery(), pin = this.photosIn, sh = this.shown.slice();
        this.photosIn = true; this.shown.fill(1);
        gl.beginQuery(t.TIME_ELAPSED_EXT, q);
        this._render(1);
        gl.endQuery(t.TIME_ELAPSED_EXT);
        this.photosIn = pin; this.shown.set(sh);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        pr.n++;
        pr.waits = 0;
        return false;
      }
      if (!pr.ms.length) return true;
      const ms = this.gpuMs = Math.min(...pr.ms);
      let k = this.k;
      while (k > 1 && ms * (k / this.k) ** 2 > BUDGET) k = Math.max(1, k - 0.25);
      this.dof = ms * (k / this.k) ** 2 <= BUDGET;
      this.tier = k + (this.dof ? '' : ', no depth of field');
      if (k >= this.k) return true;
      pr.k = k;
      this.kCap = k;
    }
    // (the canvas made again at the new size, once the page has been still for a moment, or after two seconds of waiting)
    if (performance.now() - this.lastScroll < 300 && (pr.waits = pr.waits + 1) < 120) return false;
    this._size(false);
    if (this.canvas.width !== this.wantW || this.canvas.height !== this.wantH) { this.canvas.width = this.wantW; this.canvas.height = this.wantH; }
    this.bw = this.bh = this.dW = this.dH = 0;
    return true;
  }

  /** After the window's size changes, or the fonts come in: the canvas, the sphere's place, the words' lines. */
  resize() {
    if (this.failed || !this.gl) return;
    this._tokens();
    this._size(this.ready && !this.released);
    if (!this.ready && (this.canvas.width !== this.wantW || this.canvas.height !== this.wantH)) { this.canvas.width = this.wantW; this.canvas.height = this.wantH; }
    this._lines();
    if (this.ready) this._pageText();
    this.drawn = null;
    this.vars = {};
    if (this.want !== null) this._words(this.want);
  }

  // the canvas round the slot (only as large as the sphere and its shadow need, within the pin), its multisampled target
  // (no more than 1.5 device pixels a pixel, or 2 where a timer has found the GPU can afford it; 2 on a canvas as small
  // as a phone's), and the pointer's disc over the sphere; alloc: make the target now (else only the canvas is placed)
  _size(alloc) {
    const gl = this.gl;
    const W = Math.max(2, this.pin.clientWidth || innerWidth), H = Math.max(2, this.pin.clientHeight || innerHeight);
    const pr = this.pin.getBoundingClientRect(), sr = this.slot.getBoundingClientRect();
    let cx, cy, rs;
    if (sr.width > 4) { cx = sr.left - pr.left + sr.width / 2; cy = sr.top - pr.top + sr.height / 2; rs = sr.width / 2; }
    else { cx = W / 2; cy = H / 2; rs = 0.31 * Math.min(W, H); }
    this.narrow = !!(window.matchMedia && matchMedia(NARROW).matches);
    const x0 = Math.max(0, Math.floor(cx - BOX[0] * rs)), y0 = Math.max(0, Math.floor(cy - BOX[1] * rs));
    const x1 = Math.min(W, Math.ceil(cx + BOX[2] * rs)), y1 = Math.min(H, Math.ceil(cy + BOX[3] * rs));
    const cw = Math.max(2, x1 - x0), ch = Math.max(2, y1 - y0);
    const k = Math.min(window.devicePixelRatio || 1, this.kCap || (cw * ch <= 320000 || this.timer ? 2 : MAX_DPR));
    // the field round the pin: its height (the paper rises at its foot as it ends)
    const field = this.pin.parentElement;
    this.fieldH = field ? field.offsetHeight : 3.4 * H;
    this.pinLeft = pr.left;
    Object.assign(this, { W, H, k, rs, cx: cx - x0, cy: cy - y0, cw, ch, x0, y0 });
    const st = this.canvas.style;
    st.left = x0 + 'px'; st.top = y0 + 'px'; st.width = cw + 'px'; st.height = ch + 'px';
    st.transformOrigin = this.cx.toFixed(1) + 'px ' + this.cy.toFixed(1) + 'px';      // (the sphere's middle: should the page scale the canvas, it is about the sphere)
    if (this.hit) { const r = REACH * rs, hs = this.hit.style; hs.left = (cx - r).toFixed(1) + 'px'; hs.top = (cy - r).toFixed(1) + 'px'; hs.width = hs.height = (2 * r).toFixed(1) + 'px'; }
    const bw = Math.max(2, Math.round(cw * k)), bh = Math.max(2, Math.round(ch * k));
    this.wantW = bw; this.wantH = bh;
    if (!alloc) return;
    // (in three parts, each light enough for an idle slice of its own: 'rb' the canvas and the multisampled colour, 'rbd'
    // its depth, 'tex' the resolve target; true all three)
    const samples = Math.min(this.maxSamples || 4, 4);
    if ((alloc === true || alloc === 'rb') && !(bw === this.bw && bh === this.bh && this.fb)) {
      this.bw = bw; this.bh = bh;
      if (this.canvas.width !== bw || this.canvas.height !== bh) { this.canvas.width = bw; this.canvas.height = bh; }      // (made at its size with the context: only a new size of the window makes it again)
      if (!this.fb) { this.fb = gl.createFramebuffer(); this.rbC = gl.createRenderbuffer(); this.rbD = gl.createRenderbuffer(); this.rfb = gl.createFramebuffer(); }
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rbC);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, bw, bh);
      this.samples = samples;
    }
    if ((alloc === true || alloc === 'rbd') && this.fb && !(this.dW === this.bw && this.dH === this.bh)) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.rbD);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT16, this.bw, this.bh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, this.rbC);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.rbD);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.dW = this.bw; this.dH = this.bh;
    }
    if ((alloc === true || alloc === 'tex') && this.fb && !(this.rtC && this.texW === this.bw && this.texH === this.bh)) this._makeTex(this.bw, this.bh);
  }
  _makeTex(bw, bh) {
    const gl = this.gl;
    // (the picture resolved, with its depth, for the lens)
    if (this.rtC) { gl.deleteTexture(this.rtC); gl.deleteTexture(this.rtD); }
    const tex = (fmt, filt) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, bw, bh); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
    this.rtC = tex(gl.RGBA8, gl.LINEAR);
    this.rtD = tex(gl.DEPTH_COMPONENT16, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rfb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.rtC, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.rtD, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.texW = bw; this.texH = bh;
  }

  // the lead-ins as they stand on the page, drawn into a small mask (half the window's size) in their own faces at their
  // places in the layout (their rise left out), for the page's reflection in the rims
  _pageText(part) {
    const gl = this.gl, s = 0.5, W = this.W, H = this.H;
    const cv = this._ptc || (this._ptc = document.createElement('canvas'));
    if (part === 'up') { this._ptUp(cv); return; }
    cv.width = Math.max(2, Math.round(W * s)); cv.height = Math.max(2, Math.round(H * s));
    const cx = cv.getContext('2d');
    cx.fillStyle = '#000';
    cx.fillRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#fff';
    cx.textBaseline = 'alphabetic';
    for (const p of this.paras) {
      const em = p.querySelector('em');
      if (!em) continue;
      const cs = getComputedStyle(em), size = parseFloat(cs.fontSize) || 40;
      cx.font = `${cs.fontStyle} ${cs.fontWeight} ${(size * s).toFixed(1)}px ${cs.fontFamily}`;
      for (const w of em.querySelectorAll('.w')) {
        let x = 0, y = 0, e = w;
        while (e && e !== this.pin) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
        cx.fillText(w.textContent, x * s, (y + 0.8 * w.offsetHeight) * s);
      }
    }
    if (part !== 'draw') this._ptUp(cv);
  }
  // (the mask into its texture: in a slice of its own while the world is made ready)
  _ptUp(cv) {
    const gl = this.gl;
    if (!this.textTex) this.textTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.textTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textW = cv.width;
  }

  // each paragraph's lines, counted within its lead-in and within its body, for the CSS to bring in line by line; and
  // the second paragraph a little lower than the first, as far as the window's height allows (the two lead-ins, the
  // sphere and the bodies then stand on a diagonal: no mirror)
  _lines() {
    for (const p of this.paras) {
      for (const blk of [p.querySelector('em'), p.querySelector('.rest')]) {
        if (!blk) continue;
        let line = -1, prev = null;
        for (const w of blk.querySelectorAll('.w')) {
          const t = w.offsetTop;
          if (prev === null || Math.abs(t - prev) > 6) { line++; prev = t; }
          w.style.setProperty('--el', line);
        }
        blk.style.setProperty('--en', Math.max(1, line + 1));
      }
    }
    const p2 = this.paras[1];
    if (p2) {
      let drop = 0;
      if (!this.narrow) { const was = this.dropNow || 0, top = p2.offsetTop - was; drop = Math.max(0, Math.min(0.13 * this.H, this.H - 72 - (top + p2.offsetHeight))); }
      drop = Math.round(drop);
      if (drop !== this.dropNow) { this.dropNow = drop; this.pin.style.setProperty('--ev-drop', drop + 'px'); }
    }
  }

  // ---------- the pointer ----------
  _bind(el) {
    el.addEventListener('pointerdown', e => this._down(e));
    el.addEventListener('pointermove', e => this._move(e));
    el.addEventListener('pointerup', e => this._up(e, false));
    el.addEventListener('pointercancel', e => this._up(e, true));
    el.addEventListener('pointerleave', e => { if (!this.drag && e.pointerType !== 'touch') { this.ptr = null; this._cursor(); } });
    el.addEventListener('dragstart', e => e.preventDefault());
  }
  _now() { return this.clock ? this.clock() : performance.now(); }
  // the pointer from the sphere's middle (CSS px, y down): the pin is where the page has it (computed, never read back)
  _xy(p) { return [p.x - this.pinLeft - this.x0 - this.cx, p.y - this.pinTop - this.y0 - this.cy - this.oy]; }
  // the ray from the camera through a point of the window (x, y from the sphere's middle), in the sphere's own frame: from
  // (0, 0, D), the camera looking down -z
  _ray(x, y) { const f = this.rs * FR, a = x / f, b = -y / f, l = Math.hypot(a, b, 1); return [a / l, b / l, -1 / l]; }
  // where it meets a sphere of radius rho about the middle (the near side; off it, its rim): the arcball's point
  _onSphere(x, y, rho) {
    const d = this._ray(x, y), D = this.Dnow, b = -D * d[2], disc = b * b - (D * D - rho * rho);
    const t = disc >= 0 ? b - Math.sqrt(disc) : b, q = [d[0] * t, d[1] * t, D + d[2] * t];
    if (disc < 0) { const l = Math.hypot(q[0], q[1], q[2]) || 1; q[0] *= rho / l; q[1] *= rho / l; q[2] *= rho / l; }
    return q;
  }
  _isOver(x, y) { const d = this._ray(x, y), D = this.Dnow, b = -D * d[2]; return D > 0 && b * b - (D * D - this.envR * this.envR) >= 0; }
  _screenR() { const D = this.Dnow, r = this.envR; return this.rs * FR * r / Math.sqrt(Math.max(1e-6, D * D - r * r)); }
  _cursor() {
    if (!this.hit) return;
    const over = !!this.ptr && this.over, held = !!this.drag;
    if (over !== this._co) { this._co = over; this.hit.classList.toggle('is-over', over); }
    if (held !== this._ch) { this._ch = held; this.hit.classList.toggle('is-held', held); }
  }
  _down(e) {
    if (!this.ready || this.released || !this.Dnow || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.ptr = { x: e.clientX, y: e.clientY, type: e.pointerType };
    const [x, y] = this._xy(this.ptr);
    if (!this._isOver(x, y)) return;      // (on the disc but off the sphere: the page's)
    if (e.pointerType !== 'touch') e.preventDefault();      // (no text is selected, nothing is dragged away)
    try { this.hit.setPointerCapture(e.pointerId); } catch (err) { /* (a pointer already gone) */ }
    this.drag = { id: e.pointerId, v: this._onSphere(x, y, this.envR), hist: [] };
    this.omega[0] = this.omega[1] = this.omega[2] = 0;
    this.over = true;
    this._cursor();
  }
  _move(e) {
    this.ptr = { x: e.clientX, y: e.clientY, type: e.pointerType };
    if (!this.drag || e.pointerId !== this.drag.id || !this.Dnow) return;
    const [x, y] = this._xy(this.ptr), v = this._onSphere(x, y, this.envR), u = this.drag.v;
    const ax = cross3(u, v), sl = Math.hypot(ax[0], ax[1], ax[2]), an = Math.atan2(sl, dot3(u, v));
    if (sl > 1e-9 && an > 1e-6) {
      const k = [ax[0] / sl, ax[1] / sl, ax[2] / sl];
      this._turnBy(k, an);
      this.drag.hist.push([this._now(), k[0] * an, k[1] * an, k[2] * an]);
      if (this.drag.hist.length > 16) this.drag.hist.shift();
      this.drawn = null;
    }
    this.drag.v = v;
  }
  _up(e, cancel) {
    if (!this.drag || (e && e.pointerId !== this.drag.id)) return;
    const d = this.drag, now = this._now();
    this.drag = null;
    if (!cancel && !this.reduced) {
      // the hand's speed as it let go: its turn over the last 90 ms (none if it had stopped)
      let sx = 0, sy = 0, sz = 0, t0 = now;
      for (const h of d.hist) if (now - h[0] < 90) { sx += h[1]; sy += h[2]; sz += h[3]; t0 = Math.min(t0, h[0]); }
      const span = Math.max(16, now - t0 + 8) / 1000, w = [sx / span, sy / span, sz / span], l = Math.hypot(w[0], w[1], w[2]);
      this.omega = l > 9 ? w.map(x => x * 9 / l) : w;
    }
    if (e && e.pointerType === 'touch') this.ptr = null;
    this._cursor();
  }
  // the sphere turned by the hand (or its carry) about k (a unit axis in the window) by an: kept as the turn on its
  // turntable (Qd = Bt dR B Qd, B the lean and the turntable's own turn), so the turntable turns it on from there
  _turnBy(k, an) {
    const m = this._m;
    axisAngleTo(m.a, k, an);
    tr3To(m.b, this._B); mul3To(m.c, m.b, m.a); mul3To(m.d, m.c, this._B); mul3To(m.a, m.d, this.Qd);
    orthoTo(m.a);
    for (let i = 0; i < 9; i++) this.Qd[i] = m.a[i];
    this._orient();
  }
  // the sphere's turn in the window: the lean x the turntable (its scroll turn and its idle turn about its tipped axis) x
  // the hand's turn x the tip
  _orient() {
    const m = this._m, th = this.yaw(this.want === null ? 0 : this.want) + this.theta;
    axisAngleTo(this._RA, this.axisW, th);
    const lx = this.leanS[0], ly = this.leanS[2], ll = Math.hypot(lx, ly);
    if (ll > 1e-6) { m.k[0] = -ly / ll; m.k[1] = lx / ll; m.k[2] = 0; axisAngleTo(this._L, m.k, LEAN * Math.min(1.2, ll)); }
    else for (let i = 0; i < 9; i++) this._L[i] = IDENT[i];
    mul3To(this._B, this._L, this._RA);
    mul3To(m.a, this._B, this.Qd);
    mul3To(this.G, m.a, this.tilt);
  }
  // which shell the pointer is over (the nearest it meets, on the reader's side), and where (for its tilt toward it)
  _pick(x, y) {
    const d = this._ray(x, y), Oz = this.Dnow;
    let best = -1, bt = Infinity, hx = 0, hy = 0, hz = 0;
    for (const pl of this.panels) {
      const M = pl.M, T = pl.T, tl = Math.hypot(T[0], T[1], T[2]) || 1;
      if (T[2] / tl < -0.25) continue;
      const ox = -T[0], oy = -T[1], oz = Oz - T[2], c = pl.c, pv = pl.piv;
      const lo0 = M[0] * ox + M[3] * oy + M[6] * oz + pv * c[0], lo1 = M[1] * ox + M[4] * oy + M[7] * oz + pv * c[1], lo2 = M[2] * ox + M[5] * oy + M[8] * oz + pv * c[2];
      const ld0 = M[0] * d[0] + M[3] * d[1] + M[6] * d[2], ld1 = M[1] * d[0] + M[4] * d[1] + M[7] * d[2], ld2 = M[2] * d[0] + M[5] * d[1] + M[8] * d[2];
      for (const rr of [R0, pl.zp]) {
        const b = lo0 * ld0 + lo1 * ld1 + lo2 * ld2, cc = lo0 * lo0 + lo1 * lo1 + lo2 * lo2 - rr * rr, disc = b * b - cc;
        if (disc < 0) continue;
        const sq = Math.sqrt(disc);
        for (const t of [-b - sq, -b + sq]) {
          if (t <= 0 || t >= bt) continue;
          const X0 = lo0 + t * ld0, X1 = lo1 + t * ld1, X2 = lo2 + t * ld2;
          let ok = X0 * c[0] + X1 * c[1] + X2 * c[2] > 0;
          for (const E of pl.E) if (ok && X0 * E[0] + X1 * E[1] + X2 * E[2] < 0) ok = false;
          if (ok) { bt = t; best = pl.id; hx = d[0] * t; hy = d[1] * t; hz = Oz + d[2] * t; }
        }
      }
    }
    if (best >= 0) {
      // where on it, in the sphere's own frame, from its middle along its tangent plane: it tips that side toward the pointer
      const G = this.G, pl = this.panels[best], c = pl.c, rho = Math.hypot(pl.T[0], pl.T[1], pl.T[2]);
      const qx = G[0] * hx + G[3] * hy + G[6] * hz - c[0] * rho, qy = G[1] * hx + G[4] * hy + G[7] * hz - c[1] * rho, qz = G[2] * hx + G[5] * hy + G[8] * hz - c[2] * rho;
      const qc = qx * c[0] + qy * c[1] + qz * c[2], tx = qx - c[0] * qc, ty = qy - c[1] * qc, tz = qz - c[2] * qc, tl = Math.hypot(tx, ty, tz);
      if (tl > 1e-6) {
        // (about the axis square to it in the tangent plane, so the side under the pointer comes up)
        const ax = ty * c[2] - tz * c[1], ay = tz * c[0] - tx * c[2], az = tx * c[1] - ty * c[0], al = Math.hypot(ax, ay, az);
        pl.tip[0] = ax / al; pl.tip[1] = ay / al; pl.tip[2] = az / al;
        pl.tipF = Math.min(1, tl / (0.7 * pl.r));
      }
    }
    return best;
  }

  // ---------- the state ----------
  // where the shell should be for p: shut before the opening's threshold, open between, shut again past the close's (a
  // few pixels either way of each, from the side it is on)
  _goal(p) {
    const at = this.s < 0.5 ? 0 : this.s < 1.5 ? 1 : 2;
    const a = at === 0 ? OPEN_AT + HYST : OPEN_AT - HYST, b = at === 2 ? CLOSE_AT - HYST : CLOSE_AT + HYST;
    return p < a ? 0 : p < b ? 1 : 2;
  }
  // as it leaves a rest, the order its shells go in (as the sphere stands now)
  _orders(at, up) {
    if ((at === 0 && up) || (at === 1 && !up)) this.order.open = this._orderBy(this.G, false);
    if ((at === 1 && up) || (at === 2 && !up)) this.order.close = this._orderBy(this.G, true);
  }
  // on its way toward g, at the opening's pace (0 to 1) or the close's (1 to 2), dt seconds of it
  _steer(g, dt) {
    let x = this.s, r = dt;
    while (r > 1e-9 && x !== g) {
      const up = g > x;
      if (x === 0 || x === 1 || x === 2) this._orders(x, up);
      const seg = up ? Math.floor(x + 1e-9) : Math.ceil(x - 1e-9) - 1, T = seg === 0 ? T_OPEN : T_CLOSE;
      const lim = up ? Math.min(g, seg + 1) : Math.max(g, seg), need = Math.abs(lim - x) * T;
      if (need <= r) { r -= need; x = lim; } else { x += (up ? 1 : -1) * r / T; r = 0; }
    }
    this.s = x;
  }

  /** p: 0 to 1 through the pinned field; fb (px, optional): where the field's foot is in the window. Called once a frame
   *  while the chapter is near. */
  update(p, fb) {
    const now = this._now(), gap = this.tLast === undefined ? Infinity : (now - this.tLast) / 1000;
    this.tLast = now;
    const dt = Math.min(Math.max(gap, 0), 0.1);
    p = clamp01(+p || 0);
    const p0 = this.want;
    this.want = p;
    this.foot = Number.isFinite(fb) ? fb : null;
    // (how far the field has let go: site.js sets --leave from the same foot this same frame, after this call; worked
    // out here as it does, so the rims' reflection of the lead-ins fades with them in the very frame, either way)
    const H0 = this.H || innerHeight, lv = this.foot === null ? 0 : clamp01((H0 - this.foot) / (0.25 * H0));
    this.leave = Math.round(1000 * lv * lv * (3 - 2 * lv)) / 1000;
    this._words(p);
    if (this.failed || !this.gl) return;
    this._place();
    if (!this.ready) { this.near = this.visible; return; }
    if (this.released) { this._remake(); if (this.released) return; }
    // the shell's state: found where it should be at once on arriving (from out of sight, after a pause, or by a jump),
    // else played toward it on the clock (asked for less motion: changed in one cross-fade)
    const g = this._goal(p), g0 = this.g;
    this.g = g;
    const speed = p0 === null || dt <= 0 ? 0 : Math.abs(p - p0) * (this.fieldH - this.H) / this.H / dt;
    const jump = p0 === null || gap > 0.25 || !this.seen || (g !== g0 && (Math.abs(p - p0) > 0.2 || speed > SNAP_SPEED));
    if (jump) { this.s = g; this.fade = null; for (let i = 0; i < this.shown.length; i++) if (this.inP[i]) this.shown[i] = 1; }      // (arriving: nothing of it has been seen, so every print that is in is simply there)
    else if (this.reduced) { if (g !== this.s) { this.fade = { from: this.s, t: 0 }; this.s = g; } }
    else this._steer(g, dt);
    this.seen = this.visible;
    if (!this.visible) { this.drawn = null; for (let i = 0; i < this.shown.length; i++) if (this.inP[i]) this.shown[i] = 1; return; }
    this._step(dt);
    this._draw();
  }

  // where the pin is in the window, the ball's ease inside its canvas, and whether the canvas is in the window at all
  _place() {
    const H = this.H, fh = this.fieldH, span = Math.max(1, fh - H);
    if (this.foot === null) { this.pinTop = 0; this.oy = 0; this.visible = true; return; }
    const fb = this.foot, ft = fb - fh;
    this.pinTop = Math.min(Math.max(ft, 0), fb - H);
    // as the field pins (its top through the window's) and lets go (its foot through the window's foot): a short rise and
    // settle, a function of the scroll, so the ball's speed on the screen dies away and builds up instead of stepping
    const d = 0.08 * span, u = fb - H;
    const ein = (ft >= d ? ft : ft <= -d ? 0 : (ft + d) * (ft + d) / (4 * d)) - Math.max(ft, 0);
    const eout = (u >= d ? 0 : u <= -d ? u : -(d - u) * (d - u) / (4 * d)) - Math.min(0, u);
    this.oy = this.reduced ? 0 : ein + eout;
    this.visible = this.pinTop + this.y0 < H && this.pinTop + this.y0 + this.ch > 0;
  }

  // a frame of what runs on the clock
  _step(dt) {
    const calm = this.reduced;
    this.time += dt;
    if (this.fade) { this.fade.t += dt / 0.6; if (this.fade.t >= 1) this.fade = null; }
    if (this.appear < 1) this.appear = Math.min(1, this.appear + dt / 0.5);
    // the turntable's idle turn: stopped while the sphere is held, and back by degrees after it is let go
    if (this.drag) this.spinRamp = 0;
    else if (!calm) { this.spinRamp = Math.min(1, this.spinRamp + dt / 1.8); this.theta += SPIN * s5(0, 1, this.spinRamp) * dt; }
    this._orient();
    // the hand's turn, carried on, slowing
    if (!this.drag && !calm) {
      const om = this.omega, w = Math.hypot(om[0], om[1], om[2]);
      if (w > 1e-4) {
        const m = this._m;
        m.k[0] = om[0] / w; m.k[1] = om[1] / w; m.k[2] = om[2] / w;
        this._turnBy([m.k[0], m.k[1], m.k[2]], w * dt);
        const k = Math.exp(-FRICTION * dt), w2 = w * k - 0.05 * dt;
        if (w2 <= 0.01) om[0] = om[1] = om[2] = 0; else { const s = w2 / w; om[0] *= s; om[1] *= s; om[2] *= s; }
      }
    }
    // the pointer: over the sphere, which shell, and the lean toward it
    let target = -1, lx = 0, ly = 0;
    const p = this.ptr;
    this.over = false;
    if (p && p.type !== 'touch' && this.Dnow) {
      const [x, y] = this._xy(p);
      this.over = this._isOver(x, y);
      if (this.over && !this.drag) {
        const sr = this._screenR();
        lx = x / sr; ly = -y / sr;
        const l = Math.hypot(lx, ly);
        if (l > 1) { lx /= l; ly /= l; }
        target = this._pick(x, y);
      }
    }
    this._cursor();
    for (const pl of this.panels) spring(this.hov, 2 * pl.id, pl.id === target ? 1 : 0, calm ? 20 : 15, calm ? 1 : 0.72, dt);
    spring(this.leanS, 0, calm ? 0 : lx, 7, 0.85, dt);
    spring(this.leanS, 2, calm ? 0 : ly, 7, 0.85, dt);
    this._orient();
    // the prints that have come in: each laid on its shell at once while its inside is out of sight (the ball shut, or
    // that shell facing away); one that comes in while its shell faces the reader waits for it to turn away, and only if
    // that is long in coming (the sphere held still) develops on it, slowly, each in its own time: never a pop, never
    // all at once
    const shut = this.s < 0.03 || this.s > 1.97;
    for (const pl of this.panels) {
      const i = pl.id;
      if (this.shown[i] >= 1 || !this.inP[i]) continue;
      const M = pl.M, c = pl.c, nz = -(M[6] * c[0] + M[7] * c[1] + M[8] * c[2]);
      if (shut || nz < -0.1) { this.shown[i] = 1; continue; }
      this.waitP[i] += dt;
      if (this.waitP[i] > 2.4 + 0.11 * ((i * 5) % 14)) this.shown[i] = Math.min(1, this.shown[i] + dt / 1.4);
    }
  }

  // the CSS variables that bring the words in (set only when they change)
  _words(p) {
    const set = (name, v) => { if (this.vars[name] !== v) { this.vars[name] = v; this.pin.style.setProperty(name, String(v)); } };
    for (const [name, a, b] of WORDS[this.narrow ? 'narrow' : 'wide']) {
      let v = s5(a, b, p);
      if (this.reduced) v = name === '--ev-x' ? (this.narrow && p > 0.53 ? 1 : 0) : 1;      // (still: every word shown; on a phone the second paragraph simply takes the first's place)
      set(name, Math.round(v * 1000) / 1000);
    }
  }

  // drawn only when something has moved (the canvas keeps its picture)
  _draw() {
    const cur = this._cur || (this._cur = new Float64Array(24)), was = this._was || (this._was = new Float64Array(24));
    let i = 0;
    cur[i++] = this.s; for (let k = 0; k < 9; k++) cur[i++] = this.G[k];
    let hv = 0, sh = 0;
    for (let k = 0; k < this.shown.length; k++) { hv += this.hov[2 * k] * (k + 1); sh += this.shown[k] * (k + 1); }
    cur[i++] = hv; cur[i++] = sh; cur[i++] = this.oy; cur[i++] = this.want; cur[i++] = this._night(); cur[i++] = this._shadeOut(this.want);
    cur[i++] = this.leave; cur[i++] = this.fade ? this.fade.t : -1; cur[i++] = !this.reduced && this._open(this.s) > 0 ? this.time : 0; cur[i++] = this.photosIn ? 1 : 0; cur[i++] = this.appear;
    let same = this.drawn !== null;
    for (let k = 0; k < i && same; k++) if (Math.abs(cur[k] - was[k]) > 1e-7) same = false;
    if (same) return;
    was.set(cur);
    this.drawn = true;
    if (this.fade) {
      const e = s5(0, 1, this.fade.t);
      this._render(this.fade.from, 1 - e, false);
      this._render(this.s, e, true);
    } else this._render(this.s);
  }

  // as the field lets go and its ball goes out of the top of the window, its shadow on the page goes with it (else, the
  // ball gone, a grey cloud would stay behind it on the next chapter's paper): 1 while the ball is in the window
  _shadeOut(p) {
    if (this.foot === null || p < 1 || !this.H) return 1;
    const y = this.foot - this.H + this.y0 + this.cy + this.oy, r = this.rs || 100;      // (the ball's middle in the window, px)
    return s5(-0.9 * r, 0.25 * r, y);
  }

  // NIGHT (night.css): the page's darkness (main.js --dark on the root), where the page under the site is night
  _night() {
    const r = document.documentElement, v = parseFloat(r.style.getPropertyValue('--dark'));
    const d = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : r.classList.contains('night') ? 1 : 0;
    return r.classList.contains('night-in') ? d : 0;
  }

  // the picture of the shell at state st: fade (and add) cross-fade it with what the canvas already has (asked for less
  // motion); passes: 1 the shadow map, 2 the page's shadow, 4 the panels, 8 the lens (all by default)
  _render(st, fade = 1, add = false, passes = 15) {
    const gl = this.gl, P = this.prog, n = this.panels.length, F = this.inst, p = this.want === null ? 0 : this.want;
    if (!this.fb || !this.rtC || this.texW !== this.bw || this.texH !== this.bh || this.dW !== this.bw || this.dH !== this.bh) return;
    // the lens: the sphere's middle on the slot's (eased as the field pins and lets go), its formed size the slot's
    const f = this.rs * FR, cyE = this.cy + this.oy;
    const D = this._camD(st, p), near = Math.max(0.05, D - 1.6), far = D + 1.7;
    if (fade === 1 || add) this.Dnow = D;
    const pr = this._pr || (this._pr = new Float32Array(16));
    pr[0] = 2 * f / this.cw; pr[5] = 2 * f / this.ch;
    pr[8] = 1 - 2 * this.cx / this.cw; pr[9] = 2 * cyE / this.ch - 1;
    pr[10] = -(far + near) / (far - near); pr[11] = -1; pr[14] = -2 * far * near / (far - near);
    let cover = 0, rhoSum = 0, tMax = 0;
    this._pose(st, this.G, (pl, M, Tc, fl, rho) => {
      const o = pl.id * 16;
      F[o] = M[0]; F[o + 1] = M[3]; F[o + 2] = M[6]; F[o + 3] = Tc[0];
      F[o + 4] = M[1]; F[o + 5] = M[4]; F[o + 6] = M[7]; F[o + 7] = Tc[1];
      F[o + 8] = M[2]; F[o + 9] = M[5]; F[o + 10] = M[8]; F[o + 11] = Tc[2];
      F[o + 12] = fl; F[o + 13] = this.shown[pl.id]; F[o + 14] = Math.max(0, Math.min(1, this.hov[2 * pl.id])); F[o + 15] = 0;
      cover += (pl.piv / rho) ** 2 * Math.abs(Math.cos(Math.PI * fl));
      rhoSum += rho;
      tMax = Math.max(tMax, Math.hypot(Tc[0], Tc[1], Tc[2]));
    }, st === this.s);
    cover /= n;
    // (the sphere's envelope, for the pointer: the ball's own surface while it is shut, the shells' reach as it opens)
    if (fade === 1 || add) { const pv = this.panels[0].piv, o = clamp01((tMax - pv) / (this.panels[0].rho1 - pv)); this.envR = R0 + ((this.rhoForm || R1) * 0.97 - R0) * o; }
    const dk = this._night();
    const nt = this.night || { amber: COL.amberNight, paper: COL.paperNight, ink: linear([241, 236, 228]) };
    const ground = COL.amber.map((v, i) => v + (nt.amber[i] - v) * dk), paper = COL.paper.map((v, i) => v + (nt.paper[i] - v) * dk);
    // the paper rising at the field's foot, on the page's plane (world): the field's foot from the pin's top, as the
    // dome's ellipse (site.css: 64% of the width across, 30vh high, its middle on the field's foot)
    const footY = this.H + (1 - p) * Math.max(0, this.fieldH - this.H), domeH = 0.3 * this.H;
    const sc = (D + ZW) / f;      // (CSS px on screen to world on the page's plane)
    const mx = (this.W / 2 - this.x0 - this.cx) * sc, my = this.y0 + cyE, topY = -p * Math.max(0, this.fieldH - this.H) + domeH;
    const arch = [mx, (my - footY) * sc, 0.64 * this.W * sc, domeH * sc], archTop = [mx, (my - topY) * sc, 0.64 * this.W * sc, domeH * sc];
    const win = [-(this.x0 + this.cx) * sc, (my - this.H) * sc, (this.W - this.x0 - this.cx) * sc, my * sc];
    // (the lead-ins on the page: the mask's place on the page's plane, the words' ink by the hour, how far they are in)
    const pmap = [(this.x0 + this.cx) / this.W, 1 / (sc * this.W), my / this.H, 1 / (sc * this.H)];
    const wp = clamp01((dk - 0.755) / 0.08), ink = linear([22, 19, 15]).map((v, i) => v + (nt.ink[i] - v) * wp);
    const leave = this.leave;
    const inkT = [...ink, this.textTex ? (this.reduced ? 1 : s5(0.02, 0.15, p)) * (1 - Math.min(1, 2.2 * leave)) : 0];
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, F);
    // the shadows' light: by the camera (at its distance), seeing the whole of the sphere's reach
    const lpos = LS.map(x => x * D), lproj = [Math.sqrt(D * D - SR * SR) / SR, D - 1.45, D + 1.5];
    const common = U => {
      gl.uniform3fv(U.uLpos, lpos);
      gl.uniform3fv(U.uLproj, lproj);
      gl.uniform3fv(U.uGround, ground);
      gl.uniform3fv(U.uPaper, paper);
      gl.uniform4fv(U.uArch, arch);
      gl.uniform4fv(U.uArchTop, archTop);
      gl.uniform4fv(U.uWin, win);
      gl.uniform4fv(U.uPageMap, pmap);
      gl.uniform4fv(U.uInkT, inkT);
      gl.uniform1f(U.uTexW, this.textW || 1);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, this.textTex || this.cellTex);
      gl.uniform1i(U.uPageText, 5);
      gl.uniform1f(U.uWallZ, ZW);
      gl.uniform1f(U.uLights, 1 + 0.33 * dk);
      gl.uniform1f(U.uSM, this.floatRT ? 1 : 0);
      gl.uniform1f(U.uShade, 0.22 * (1 + 1.4 * dk) * this._shadeOut(p));
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.floatRT ? this.smTex : this.cellTex);
      gl.uniform1i(U.uShadow, 1);
    };
    // 1. the shadow map, from the shadows' light
    if (this.floatRT && (passes & 1)) {
      const S = this.shad;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.smFb);
      gl.viewport(0, 0, SM, SM);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(S.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
      gl.uniform1i(S.u.uCells, 0);
      gl.uniform1f(S.u.uR, R0);
      gl.uniform1f(S.u.uGap, GAP);
      gl.uniform3fv(S.u.uLpos, lpos);
      gl.uniform3fv(S.u.uLproj, lproj);
      gl.bindVertexArray(this.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, n);
      gl.bindVertexArray(null);
      gl.bindTexture(gl.TEXTURE_2D, this.smTex);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    if (!(passes & 14)) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.viewport(0, 0, this.bw, this.bh);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND);
    // 2. the shadow on the page (its soft disc, should there be no shadow map)
    if (passes & 2) {
      const S = this.page;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(S.prog);
      common(S.u);
      gl.uniform4f(S.u.uView, this.cx * this.k, this.bh - cyE * this.k, f * this.k, D);
      gl.uniform3f(S.u.uFeather, this.bw, this.bh, 56 * this.k);
      if (!this.floatRT) {
        const rr = f * this.k * (rhoSum / n) / Math.sqrt(Math.max(1e-4, D * D - (rhoSum / n) ** 2)), open = 1 - Math.min(1, cover);
        gl.uniform4f(S.u.uDisc, this.cx * this.k + 0.16 * rr, this.bh - cyE * this.k - 0.25 * rr, 0.92 * rr, (0.37 + 0.45 * open) * rr);
      }
      gl.bindVertexArray(this.emptyVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // 3. the panels
    if (passes & 4) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.useProgram(P.prog);
      const U = P.u;
      common(U);
      gl.uniformMatrix4fv(U.uProj, false, pr);
      gl.uniform3f(U.uCam, 0, 0, -D);
      gl.uniform1f(U.uR, R0);
      gl.uniform1f(U.uGap, GAP);
      gl.uniform1f(U.uPx, 1 / (f * this.k));
      gl.uniform1f(U.uBevel, BEVEL);
      // (the shut lines while the ball is whole; gone as it opens; back, and gold, once it has shut again)
      const joined = s5(1.93, 2, st), whole = 1 - s5(0, 0.07, st) * (1 - joined);
      gl.uniform1f(U.uLine, LINE * whole * (1 + 0.7 * joined));
      gl.uniform1f(U.uJoin, joined);
      gl.uniform1f(U.uShell, rhoSum / n);
      gl.uniform1f(U.uCover, Math.min(1, cover));
      gl.uniform3fv(U.uInk, COL.ink);
      gl.uniform3fv(U.uPrintD, COL.printD);
      gl.uniform3fv(U.uPrintL, COL.printL);
      gl.uniform1f(U.uPhotoOn, this.photosIn ? 1 : 0);
      const T = this.tune || TUNE;
      gl.uniform4fv(U.uGT0, T[0]); gl.uniform4fv(U.uGT1, T[1]); gl.uniform4fv(U.uGT2, T[2]);
      if (U['uLevels[0]']) gl.uniform2fv(U['uLevels[0]'], this.levels);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.cellTex);
      gl.uniform1i(U.uCells, 0);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.photoTex);
      gl.uniform1i(U.uPhotos, 2);
      gl.bindVertexArray(this.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, n);
      gl.bindVertexArray(null);
    }
    if (!(passes & 8)) return;
    // resolved (the picture and its depth), then through the lens to the canvas: the depth of field opens as the sphere
    // does (the whole ball is sharp), focused on its near shells
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.rfb);
    gl.blitFramebuffer(0, 0, this.bw, this.bh, 0, 0, this.bw, this.bh, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.bw, this.bh);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const Q = this.post, k15 = this.k / 1.5;
    gl.useProgram(Q.prog);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.rtC);
    gl.uniform1i(Q.u.uCol, 3);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.rtD);
    gl.uniform1i(Q.u.uDep, 4);
    gl.uniform2f(Q.u.uTexel, 1 / this.bw, 1 / this.bh);
    const aper = (this.dof === false ? 0 : 32) * k15 * (st <= 1 ? s5(0.15, 0.85, st) : 1 - s5(1.05, 1.6, st));      // (the far side of the open sphere soft, as a lens this close would have it)
    gl.uniform4f(Q.u.uLens, aper, D - 0.97 * (rhoSum / n), near, far);
    gl.uniform1f(Q.u.uMaxC, 7 * k15);
    gl.uniform1f(Q.u.uGrain, 2.4 / 255);
    gl.uniform1f(Q.u.uFade, fade * s5(0, 1, this.appear));
    if (add) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    if (add) gl.disable(gl.BLEND);
  }

  dispose() {
    if (this.gl) { const ext = this.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
    if (this.canvas) this.canvas.remove();
    if (this.hit) this.hit.remove();
    this.pin.classList.remove('ev-3d', 'ev-calm');
    this.ready = false;
  }
}

// (for checking the shell's mechanism offline: the cut and the course of a shell, nothing of the page)
export const __test = { CELLS, OT, CT, T_OPEN, T_CLOSE, R0, R1, THICK, KM };
