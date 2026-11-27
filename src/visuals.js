// The ink balls (BUILD-PLAN-inside.md): solid balls of polished black lacquer floating in depth over the site inside
// the screen, as La Boîte à Slides' glass floats over theirs, so that no screen of it is ever an empty page. Near balls
// are larger and pass quickly as the page scrolls, far ones are small and slow; they drift on a slow current wherever
// it takes them, behind the words too (a letter over a ball turns to the colour behind it), and keep out only of the
// bars, the notice and the paper veils; the pointer pushes them aside. Where the projects are dealt ("who") only two
// stay. On the paper they are ink, and take the colour of the next chapter as its title comes up, gathering
// before it floods in; on a colour they are ink, on the ink paper.
//
// They have a canvas of their own between the site's colours and its words (site.css keeps the layers). The balls
// come in clusters that stand at different distances, so two clusters never touch: each is drawn on its own, over
// the box it covers in the window, far ones first. Inside that box each pixel's ray meets the cluster's balls exactly
// (a sphere is met in closed form, no marching), the nearest first, its outline covered to the fraction of a pixel;
// each ball is a mirror under a clear coat, giving back a studio round it and the other balls of its cluster. The
// canvas is drawn smaller than the window and scaled up if frames come slowly. The motion is worked out here once a
// frame (main.js calls update() after the site's): places in the window and a distance for each ball.
import * as THREE from '../vendor/three187/build/three.module.js';

const MAX = 4;                          // balls in one cluster (a lead and up to three satellites)
const KO_MAX = 12;                      // the words' boxes one cluster can turn (see uMode in the shader)
const FZ = 10;                          // the depth of the forms (a chapter's own balls, in its own place): between the near balls and the far
const FS = 0.5;                         // the forms' size: half of what their slot holds (FORMS are written in the slot's half-size), the whole form scaled so they keep their touch
const PAR = 8.7;                        // the distance at which a ball would keep pace with the page: the near balls (6.2) overtake the words at 1.4 times their pace, the small far one (14) goes at 0.62, the one behind the words (22) at 0.4, so the three read as three depths
const linear = c => c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
const INK = { ink: linear([22, 19, 15]), paper: linear([239, 236, 229]), red: linear([239, 64, 44]), amber: linear([255, 206, 82]), azure: linear([3, 135, 231]) };
// what lies behind the balls (their edges give it back): the screen's paper, the chapters' colours, the ink
const GROUND = { paper: linear([244, 241, 234]), red: INK.red, amber: INK.amber, azure: INK.azure, ink: INK.ink };
const COLOURED = { red: 1, amber: 1, azure: 1 };
// NIGHT (night.css, SPEC.md): what lies behind the balls at night (the night page, the chapters' night colours, and
// Join, paper at night), and the words' night ink (sRGB). The balls stay the same black lacquer everywhere at night,
// Join's paper too: on the dark grounds they read by the studio's windows, a strip and a rim a third brighter, and a
// shadow darker than the page. The darkness is the room's own eased value (main.js writes it as --dark on the root;
// without it, html.night as 0 or 1); the night page counts only where the page under the site really is night
// (html.night-in), so after Join the day's paper is the day's again.
const NIGHT_GROUND = { paper: linear([14, 13, 12]), red: linear([82, 9, 0]), amber: linear([92, 44, 4]), azure: linear([0, 47, 82]), ink: linear([241, 236, 228]) };
const NIGHT_INK = [241, 236, 228], JOIN_INK = [14, 13, 12];
const BRIGHT = { red: [239, 64, 44], amber: [255, 206, 82], azure: [3, 135, 231] };      // (the titles' middle lines at night, night.css --b-red, --b-amber, --b-azure)
const srgbToLin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const nightNow = () => { const r = document.documentElement, v = parseFloat(r.style.getPropertyValue('--dark')); return Number.isFinite(v) ? v : r.classList.contains('night') ? 1 : 0; };
// (night.css --join-night: 1, Join is the one field of paper at night, its balls the black lacquer; 0, it stays the
// day's black field at night, its balls pale as by day. Read once: it is the page's one switch for it)
let JOIN_NIGHT = null;
const joinNight = () => {
  if (JOIN_NIGHT === null) { const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--join-night')); JOIN_NIGHT = Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; }
  return JOIN_NIGHT;
};

// The balls come in clusters: a lead ball and its satellites at one distance from the camera, which go round it, in
// front of it and behind, close in and away again. Clusters stand at distances far enough apart that two of them
// never touch, so a cluster only ever passes in front of another. [distance, the lead's radius, the satellites'
// radii, where it starts (fractions of the window), how far out of the window its lead may stand (0: wholly in, 0.5:
// its middle on the edge)]
const WIDE = [                                    // (at 1440 by 900: near, a ball of 66 px with one of 23 going round it; far, one of 27; farthest, one of 42 with one of 19)
  [6.2, 0.29, [0.1], [0.82, 0.6], 0.06],
  [14, 0.27, [], [0.4, 0.86], 0],
  [22, 0.66, [0.3], [0.3, 0.42], 0],
];
const NARROW = [
  [6.0, 0.33, [0.12], [0.82, 0.56], 0.08],
  [13, 0.28, [], [0.3, 0.84], 0],
  [22, 0.6, [0.27], [0.45, 0.45], 0],
];
// The slow current: the curl of a few long waves (so it neither bunches the balls up nor thins them out).
// [kx, ky (1/px), how fast it changes (1/s), phase]
const WAVES = [[0.0041, 0.0023, 0.11, 0.3], [-0.0019, 0.0047, 0.083, 2.1], [0.0033, -0.0036, 0.067, 4.4], [0.0057, 0.0012, 0.052, 1.2]];

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// The forms: a chapter's own balls, standing in its own place (site.js's slots, where its photographs were), placed
// as the chapter is read (p: 0 to 1 over it; t: the clock, for a slow life of their own). Each returns its balls as
// [x, y, z, r] in the slot's half-size (x right, y down, z toward the reader), at most four. They are solid: two
// may touch, never pass into each other (a ball behind another stands back from it in z), and only a turn of the whole
// moves balls that rest on one another.
const FORMS = {
  // Science is better when shared: two balls, touching, part
  split(p, t) {
    const s = smooth(0.18, 0.74, p), w = 0.035 * Math.sin(t * 0.8), r = 0.48, x = r + 0.006 + 0.27 * s, y = 0.06 * s + w;
    return [[-x, y, 0, r], [x, -y, 0, r]];
  },
  // AI that works for everyone: two balls come together to kiss (i); two small ones come out from behind them to
  // rest in the hollows above and below where the two meet (ii), and the four turn slowly as one
  merge(p, t) {
    const a = smooth(0, 0.42, p), b = smooth(0.56, 0.92, p), R = 0.42, r = 0.2, x = R + 0.006 + 0.5 * (1 - a);
    const yN = Math.sqrt((R + r + 0.012) ** 2 - (R + 0.006) ** 2);      // (touching both)
    const e1 = smooth(0, 0.6, b), e2 = smooth(0.35, 1, b), sx = (1 - e1) * (x - 0.12), sy = e1 * yN + (1 - e1) * 0.04, sz = -0.85 * (1 - e2);
    const balls = [[-x, 0, 0, R], [x, 0, 0, R], [-sx, -sy, sz, r], [sx, sy, sz, r]];
    const th = 0.15 * Math.sin(t * 0.17 + 0.4), ph = 0.4 * Math.sin(t * 0.11) * b, ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), sp = Math.sin(ph);
    return balls.map(([X, Y, Z, rr]) => { const x1 = X * ct - Y * st, y1 = X * st + Y * ct; return [x1 * cp + Z * sp, y1, Z * cp - x1 * sp, rr]; });
  },
  // Solid foundations matter: one ball, then a second comes up from behind it and over its top to rest on it, then a
  // third onto that: a column, each resting on the one below as it sways. (A ball still to come waits hidden behind
  // the one it will rest on, and rolls round it, touching, never through it; none grows out of nothing.)
  stack(p, t) {
    const b = smooth(0.28, 0.44, p), c = smooth(0.61, 0.77, p), r1 = 0.42, r2 = 0.36, r3 = 0.3;
    const l1 = 0.04 * Math.sin(t * 0.9), l2 = 0.05 * Math.sin(t * 0.9 + 0.7), d12 = r1 + r2 + 0.006, d23 = r2 + r3 + 0.006;
    const y1 = 1.08 - r1, u = Math.sin(0.5 * Math.PI * b) * d12, v = Math.sin(0.5 * Math.PI * c) * d23;
    const x2 = Math.sin(l1) * u, y2 = y1 - Math.cos(l1) * u, z2 = -Math.cos(0.5 * Math.PI * b) * d12;
    const x3 = x2 + Math.sin(l2) * v, y3 = y2 - Math.cos(l2) * v, z3 = z2 - Math.cos(0.5 * Math.PI * c) * d23;
    return [[0, y1, 0, r1], [x2, y2, z2, b > 0 ? r2 : 0], [x3, y3, z3, c > 0 ? r3 : 0]];
  },
  // Learning by doing: two small balls go round a larger one, in front of it and behind (each on a round of its own
  // width, so they never meet)
  orbit(p, t) {
    const a = t * 0.5 + p * 5, b = t * 0.37 + p * 4 + 2.1, d1 = 0.72 + 0.02 * Math.sin(t * 0.31 + 1), d2 = 1.12 + 0.02 * Math.sin(t * 0.27 + 2.6);
    return [[0, 0, 0, 0.46], [d1 * Math.cos(a), 0.35 * d1 * Math.sin(a), 0.9 * d1 * Math.sin(a), 0.18], [d2 * Math.cos(b), -0.4 * d2 * Math.sin(b), -0.9 * d2 * Math.sin(b), 0.14]];
  },
};

const VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uRect;          // the box the cluster covers (clip space: left, bottom, right, top)
in vec3 position;
void main() { gl_Position = vec4(mix(uRect.xy, uRect.zw, position.xy * 0.5 + 0.5), 0.0, 1.0); }
`;

const dir = (x, y, z) => { const l = Math.hypot(x, y, z); return `vec3(${[x, y, z].map(v => (v / l).toFixed(6)).join(', ')})`; };

const FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
#define MAX ${MAX}
#define KO_MAX ${KO_MAX}
uniform vec4 uDrop[MAX];     // each ball's centre (the camera's space: x right, y up, the camera at 0 looking down -z) and radius
uniform vec4 uTint[MAX];     // its colour (linear; a ball leaves by drawing itself in, never by fading)
uniform int uCount;
uniform vec3 uView;          // the window (CSS px): width, height, and the camera's focal length
uniform vec2 uBuf;           // the drawing buffer (px)
uniform vec3 uGround;        // what lies behind the balls (linear)
uniform float uSpin;         // how far the studio is turned about the view for this cluster (so no two highlights are the same)
// The words lie over the balls (this canvas is under them), and a second canvas over the words, blended by difference,
// turns any word over a ball to the colour behind the ball: there it lays uKey, and here the ball is drawn as uKey less
// itself, so that where no word is the difference gives the ball back exactly. Only inside the words' boxes.
uniform int uMode;           // 0: this canvas (under the words); 1: the canvas over them; 2: there, first, the cluster's shadow
uniform vec4 uKO[KO_MAX];    // the words' boxes over this cluster (drawing-buffer pixels: left, bottom, right, top)
uniform vec4 uKOc[KO_MAX];   // NIGHT: a box whose words are a colour of their own (a title's bright line): that colour (sRGB) and the
                             // brightness of the ball at which it turns (a = 0: the box's words are the page's, turned by uKey)
uniform int uKOn;
uniform vec3 uKey;           // what the canvas over the words lays where a ball is (sRGB): the words' colour plus what is behind the ball
uniform float uKeyAll;       // 1 for pale balls (on the ink): laid over the whole ball, its highlights too
uniform float uPale;         // NIGHT: how pale the words over the balls are (1 at night on the night page and fields; 0 by day, and on Join's paper at night)
uniform float uMid;          // NIGHT: the brightness of the ball at which a word over it turns (by day half way between the key and the words' ink)
uniform float uRimK;         // NIGHT: the strip and the rim behind the balls, a third brighter on the dark (their edge drawn by a thin line of light)
uniform vec4 uShade;         // the balls' shadow on the page: its offset (CSS px, x right, y down), how soft (px), how dark
out vec4 outColour;

// The cluster's shadow on the page at \`at\` (CSS px from the window's bottom left): each ball's disc, put down and to the
// right (the key light is up and to the left), softened, darkest under the ball.
float shadowAt(vec2 at) {
  float s = 0.0;
  for (int i = 0; i < MAX; i++) {
    if (i >= uCount) break;
    vec4 D = uDrop[i];
    float z = max(-D.z, 0.1), r = D.w / z * uView.z * 0.92, b = uShade.z + 0.22 * r;
    vec2 c = 0.5 * uView.xy + D.xy / z * uView.z + vec2(uShade.x, -uShade.y);
    s = max(s, 1.0 - smoothstep(r - 0.6 * b, r + b, length(at - c)));
  }
  return s * s * uShade.w;
}

// The studio round the balls. Its lights stand in a frame of their own, turned by uSpin about the view (x right, y up,
// z toward the camera), so no two clusters' highlights are the same; its sky, the page's bounce from below and the
// page behind stand in the window's own, so they stay level on every ball.
const vec3 KEY = ${dir(-0.45, 0.76, 0.47)};       // a large softbox above and to the left, leaning toward them
const vec3 KEY_U = ${dir(0.47, 0, 0.45)};             // (level, across it)
const vec3 SUN = ${dir(0.1, 0.63, 0.77)};         // a small hot lamp beside it: the glint
const vec3 STRIP = ${dir(0.8, -0.1, -0.58)};      // a narrow strip standing behind them on the right
const vec3 STRIP_U = ${dir(-0.58, 0, -0.8)};
const vec3 RIM = ${dir(0.3, 0.6, -0.74)};         // a short low bar behind them and above: their top edge
const vec3 RIM_U = ${dir(-0.74, 0, -0.3)};
vec2 spin;                   // (cos, sin) of uSpin

vec3 turn(vec3 v) { return vec3(spin.x * v.x - spin.y * v.y, spin.y * v.x + spin.x * v.y, v.z); }

// the clear coat's share of the light it gives back (Schlick, n = 1.5): a twenty-fifth face on, all of it at the edge
float coat(float c) { float k = 1.0 - c, k2 = k * k; return 0.04 + 0.96 * k2 * k2 * k; }

// highlights roll off instead of clipping (everything below them is let be, so an edge that gives back the page is the page)
vec3 roll(vec3 c) { return mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)), step(0.8, c)); }

// A rectangular light seen in the direction r: c its middle, u its width's direction, hs half its size and k the round
// of its corners (tangent units), e how soft its rim is (a lacquer gives back a sharp light, not a glow). Over its
// face, g: how much dimmer its foot is than its head (a softbox hung at an angle, hot along its top), and t: how much
// its ends fade (a strip's tube). fw is how much of the studio one pixel takes in (radians): where a light is narrower
// than that, the pixel takes its share of it and no more, so a small far ball's highlights never twinkle as it
// drifts, and a thin line on it is a fainter line, not a brighter haze.
float softbox(vec3 r, vec3 c, vec3 u, vec2 hs, float k, float e, float g, float t, float fw) {
  float z = dot(r, c);
  if (z <= 0.05) return 0.0;
  vec2 q = vec2(dot(r, u), dot(r, cross(c, u))) / z, a = abs(q) - hs + k, f = q / hs;
  float d = length(max(a, 0.0)) + min(max(a.x, a.y), 0.0) - k, s = e + 0.5 * fw / z;
  float m = 1.0 - smoothstep(-s, s, d), h = min(hs.x, hs.y) / s, o = 1.0 - h;
  if (h < 1.0) m /= 1.0 + 2.0 / h * (o * o * o / 8.0 - o * o * o * o / 32.0);      // (the light the smoothed edge adds back, taken off)
  return m * mix(1.0 - g, 1.0, smoothstep(-1.0, 0.85, f.y)) * (1.0 - 0.2 * g * f.x * f.x) * (1.0 - t * smoothstep(0.3, 1.0, abs(hs.x > hs.y ? f.x : f.y)));
}

// A small round lamp seen in the direction r: c its middle, a its angular radius. Where a pixel takes in more than the
// lamp, its light is spread over the pixel's reach and kept (a far ball's glint is a dimmer point, never one that
// comes and goes). Round it a faint glow, as a lens gives a bright lamp, spread the same way.
float glint(vec3 r, vec3 c, float a, float fw) {
  float f = 0.5 * fw, s = sqrt(a * a + f * f), e = 0.25 * a + f, l = length(r - c), gw = 0.0036 + f * f;
  return a * a / (s * s) * (1.0 - smoothstep(max(s - e, 0.0), s + e, l)) + 0.012 * 0.0036 / gw * exp(-l * l / gw);
}

// The studio, seen in the direction rw (the window's frame): dark all round, a soft sky lighter overhead (the top
// edge reads round); the page's own colour bouncing up from below and behind (a crescent low on the ball, its face
// kept black); behind the balls the page they float over, which only their very edge gives back; a large softbox
// above and to the left with crisp edges, hot along its top, and a small hot lamp beside it (the glint); a narrow
// strip behind them on the right (a thin line down that side, not a crescent across it); and a short low bar behind
// them and above (a line of light along the top edge). The two lines are short and fade at their ends: a ring of
// light round the edge would make a bubble of it.
vec3 studio(vec3 rw, float fw) {
  vec3 r = turn(rw);
  float up = clamp(rw.y, 0.0, 1.0);
  vec3 c = vec3(0.0016, 0.0015, 0.0014) + vec3(0.08, 0.077, 0.073) * up * up;
  c += uGround * 0.3 * (1.0 - smoothstep(-0.5, -0.08, rw.y)) * (1.0 - smoothstep(-0.45, 0.35, rw.z));
  c = mix(c, uGround, smoothstep(0.88, 0.985, -rw.z));
  c += 30.0 * softbox(r, KEY, KEY_U, vec2(0.48, 0.31), 0.08, 0.008, 0.58, 0.0, fw);
  c += 60.0 * glint(r, SUN, 0.026, fw);
  c += 9.0 * uRimK * softbox(r, STRIP, STRIP_U, vec2(0.03, 0.42), 0.03, 0.004, 0.0, 0.75, fw);
  c += 5.0 * uRimK * softbox(r, RIM, RIM_U, vec2(0.45, 0.035), 0.035, 0.006, 0.0, 0.75, fw);
  return c;
}

// The lacquer's own colour under its coat (n in the studio's frame): a dark ink all but black, lit softly by the key so
// that it reads round even where it gives back nothing; a pale one, paper on the ink, lit gently, so it stays the
// paper's own white; and a little of the page's light from below.
vec3 base(vec3 tint, vec3 n) {
  float pale = dot(tint, vec3(0.2126, 0.7152, 0.0722)), lit = clamp(dot(n, KEY) * 0.5 + 0.5, 0.0, 1.0);
  return tint * mix(0.06 + 0.64 * lit * lit, 0.45 + 0.55 * lit, pale) + uGround * tint * 0.2 * clamp(-n.y, 0.0, 1.0);
}

// What the ray r leaving ball i at p sees of the cluster's other balls: the nearest of them, in its own colour under
// its own coat (giving back the studio in turn), and how much of the ray's spread it takes (w: the spread where it
// leaves, a pixel wide; fw: how fast it widens), so the image of a ball in another has an outline as soft as a pixel.
vec4 others(int i, vec3 p, vec3 r, float w, float fw) {
  vec4 o = vec4(0.0);
  float near = 1e9;
  for (int j = 0; j < MAX; j++) {
    if (j >= uCount) break;
    if (j == i) continue;
    vec4 D = uDrop[j];
    vec3 q = D.xyz - p;
    float s = dot(q, r);
    if (s <= 0.0 || s >= near) continue;
    vec3 v = q - r * s;
    float d = sqrt(dot(v, v)), spread = w + fw * s, cov = clamp(0.5 - (d - D.w) / spread, 0.0, 1.0);
    if (cov <= 0.0) continue;
    vec3 n = normalize(p + r * (s - sqrt(max(D.w * D.w - d * d, 0.0))) - D.xyz);
    float c = max(dot(n, -r), 0.0);
    o = vec4(mix(base(uTint[j].rgb, turn(n)), studio(reflect(r, n), fw + 2.0 * spread / D.w * inversesqrt(max(c, 0.04))), coat(c)), cov);
    near = s;
  }
  return o;
}

// Ball i as the ray rd sees it (or, passing just outside it, its very edge): its coat over its colour, the
// highlights rolled off. w: a pixel's width where the ray meets it, which sets how much of the studio the pixel takes in.
vec3 look(int i, vec3 rd, float w) {
  vec4 D = uDrop[i];
  float b = dot(D.xyz, rd);
  vec3 v = D.xyz - rd * b;
  vec3 p = rd * (b - sqrt(max(D.w * D.w - dot(v, v), 0.0))), n = normalize(p - D.xyz);
  float c = max(dot(n, -rd), 0.0), fw = 2.0 * w / D.w * inversesqrt(max(c, 0.04));
  vec3 r = reflect(rd, n), env = studio(r, fw);
  vec4 o = others(i, p, r, w, fw);
  return roll(mix(base(uTint[i].rgb, turn(n)), mix(env, o.rgb, o.a), coat(c)));
}

// How much of this pixel ball i covers, and its colour there (premultiplied). Well inside its outline one ray is
// enough; near it, where the coat turns from black to a mirror within a pixel or two, four rays across the pixel
// outward from the ball's middle, each covering its own quarter of it. Between the two, over a pixel and a half,
// the one gives way to the four by degrees (a hard change there draws a faint ring that shimmers as the ball moves).
vec4 ball(int i, vec2 at, vec3 rd, float pix) {
  vec4 D = uDrop[i];
  float b = dot(D.xyz, rd), w = pix * b;
  vec3 v = D.xyz - rd * b;
  float k4 = smoothstep(-3.5, -2.0, (sqrt(dot(v, v)) - D.w) / w);
  vec4 acc = k4 < 1.0 ? vec4(look(i, rd, w), 1.0) * (1.0 - k4) : vec4(0.0);
  if (k4 > 0.0) {
    vec2 out1 = normalize(at - (0.5 * uView.xy + D.xy / -D.z * uView.z) + 1e-5) * (uView.x / uBuf.x);
    vec4 four = vec4(0.0);
    for (int k = 0; k < 4; k++) {
      vec3 rk = normalize(vec3((at + out1 * (float(k) * 0.25 - 0.375) - 0.5 * uView.xy) / uView.z, -1.0));
      float bk = dot(D.xyz, rk);
      vec3 vk = D.xyz - rk * bk;
      float cov = clamp(0.5 - 4.0 * (sqrt(dot(vk, vk)) - D.w) / w, 0.0, 1.0);
      if (cov > 0.0) four += vec4(look(i, rk, 0.5 * w) * cov, cov);
    }
    acc += 0.25 * k4 * four;
  }
  return acc;
}

// NIGHT: what the canvas over the words may lay (per channel) and still give the ball back exactly where no word is:
// at least the ball (laid as itself less the ball), or at most what leaves it room (laid as itself plus the ball). The
// value nearest c that is either.
vec3 room(vec3 c, vec3 col) {
  vec3 lo = 1.0 - col, gap = step(lo, c) * step(c, col) * step(0.5, col);
  return mix(c, mix(lo, col, step(0.5 * (lo + col), c)), gap);
}

void main() {
  bool ko = false;
  int ki = 0;
  for (int i = 0; i < KO_MAX; i++) {
    if (i >= uKOn) break;
    vec4 b = uKO[i];
    if (gl_FragCoord.x >= b.x && gl_FragCoord.x <= b.z && gl_FragCoord.y >= b.y && gl_FragCoord.y <= b.w) { ko = true; ki = i; break; }
  }
  if (uMode != 0 && !ko) discard;                                    // (the canvas over the words has nothing to do outside their boxes)
  vec2 at = gl_FragCoord.xy / uBuf * uView.xy;                       // CSS px from the window's bottom left
  float sh = uMode == 1 ? 0.0 : shadowAt(at);                        // (its shadow on the page, under the ball itself)
  // (in the canvas over the words, a pass of its own, blended to darken only what that canvas has laid already: what
  // it lays over a farther ball, where this cluster's shadow falls on that ball, as this canvas darkens the ball.
  // Without it the shadow on a farther ball comes out light inside the words' boxes.)
  if (uMode == 2) { if (sh < 0.002) discard; outColour = vec4(0.0, 0.0, 0.0, sh); return; }
  spin = vec2(cos(uSpin), sin(uSpin));
  vec3 rd = normalize(vec3((at - 0.5 * uView.xy) / uView.z, -1.0));
  float pix = uView.x / (uBuf.x * uView.z);                          // a pixel's width at a distance of 1
  // the balls whose outline this pixel reaches, each by how far along the ray it is met
  float far[MAX];
  bool any = false;
  for (int i = 0; i < MAX; i++) {
    far[i] = 1e9;
    if (i >= uCount) continue;
    vec4 D = uDrop[i];
    float b = dot(D.xyz, rd);
    vec3 v = D.xyz - rd * b;
    float d2 = dot(v, v);
    if (sqrt(d2) - D.w < 0.75 * pix * b) { far[i] = b - sqrt(max(D.w * D.w - d2, 0.0)); any = true; }
  }
  if (!any) { if (sh < 0.002) discard; outColour = vec4(0.0, 0.0, 0.0, sh); return; }
  // the nearest first, each laid over what is behind it, until the pixel is covered (a ball in front of another
  // simply hides it: they never meet)
  vec3 acc = vec3(0.0);
  float cover = 0.0;
  for (int k = 0; k < MAX; k++) {
    int i = -1;
    float t = 1e8;
    for (int j = 0; j < MAX; j++) if (far[j] < t) { t = far[j]; i = j; }
    if (i < 0) break;
    far[i] = 1e9;
    vec4 s = ball(i, at, rd, pix);
    acc += (1.0 - cover) * s.rgb;
    cover += (1.0 - cover) * s.a;
    if (cover > 0.999) break;
  }
  if (cover <= 0.0) { if (sh < 0.002) discard; outColour = vec4(0.0, 0.0, 0.0, sh); return; }
  // into the window's sRGB, with a dither of half a step (the long dark sweeps over the lacquer show no bands)
  vec3 col = acc / cover;
  col = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  col = clamp(col + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 0.0, 1.0);
  if (ko) {
    // (a word there takes whichever stands further from the ball: over its dark, the colour behind the ball; over its
    // highlights, bright or grey, nothing is laid and it stays the words' ink; the change made over a narrow band half
    // way between the two)
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    float s = smoothstep(uMid - 0.06, uMid + 0.06, dot(col, LUMA)), f = mix(mix(1.0 - s, s, uPale), 1.0, uKeyAll);
    // (NIGHT: the words are pale. Over the ball's dark they are let be; over its highlights (or a whole pale ball) the
    // canvas over them lays at least the ball's own colour, so the difference gives the ball back where no word is and
    // turns a word there to the colour behind the ball, as by day over its dark)
    vec3 S = uKey * f;
    S = mix(S, max(S, col * f), uPale);
    vec4 kc = uKOc[ki];
    if (kc.a > 0.0) {
      // (NIGHT: a title's bright line, red, amber or azure. Turned by the pale words' key it came out in its complement
      // over a highlight, a cyan block in the red 'better when'. Here the word shows whichever of its own colour and the
      // ground behind the ball is the lighter over the ball's dark, the darker over its lights (turning where the ball
      // is as far from the one as from the other, kc.a), per channel as nearly as the two canvases allow while still
      // giving the ball back exactly where no word is; so never a third colour)
      vec3 G = mix(uGround * 12.92, 1.055 * pow(uGround, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, uGround));
      bool wl = dot(kc.rgb, LUMA) >= dot(G, LUMA);
      vec3 T = mix(wl ? kc.rgb : G, wl ? G : kc.rgb, smoothstep(kc.a - 0.06, kc.a + 0.06, dot(col, LUMA)));
      vec3 c1 = room(clamp(kc.rgb - T, 0.0, 1.0), col), c2 = room(clamp(kc.rgb + T, 0.0, 1.0), col);
      S = mix(c1, c2, step(abs(abs(kc.rgb - c2) - T) + 1e-5, abs(abs(kc.rgb - c1) - T)));
    }
    S = mix(min(S, 1.0 - col), S, step(col, S));                     // (and where the ball is the brighter, no more than leaves it room: the two canvases then give it back exactly, its highlights' edges too)
    if (uMode == 1) { outColour = vec4(S * cover, cover); return; }
    col = mix(min(S + col, vec3(1.0)), S - col, step(col, S));
  }
  outColour = vec4(col * cover, cover + sh * (1.0 - cover));      // (the ball over its own shadow)
}
`;

export class Visuals {
  constructor(lab, site) {
    this.lab = lab;
    this.site = site;
    this.still = !!lab.still;
    this.frozen = new URLSearchParams(location.search).has('freeze');      // (for frame-difference films: no motion of their own)
    this.ok = false;
    this.on = false;
    const host = site && site.el;
    if (!host) return;
    const canvas = this.canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;display:none';
    host.insertBefore(canvas, host.firstChild);
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    } catch (e) {
      canvas.remove();      // (no second WebGL context: the site simply has no balls)
      return;
    }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; canvas.style.display = 'none'; if (this.canvasB) this.canvasB.style.display = 'none'; });
    const r = this.renderer;
    r.setClearColor(0x000000, 0);
    r.setPixelRatio(1);
    r.autoClear = false;                                     // (cleared once a frame, then each cluster drawn over it)
    // The canvas over the words (uMode in the shader): blended by difference, it turns a word over a ball to the colour
    // behind the ball. It lies under the paper veils (site.js adds them last), so they still fade what goes under them.
    const over = this.canvasB = document.createElement('canvas');
    over.setAttribute('aria-hidden', 'true');
    over.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;mix-blend-mode:difference;display:none';
    host.insertBefore(over, host.querySelector('.site-veil'));
    try {
      const rb = this.rendererB = new THREE.WebGLRenderer({ canvas: over, alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
      rb.setClearColor(0x000000, 0);
      rb.setPixelRatio(1);
      rb.autoClear = false;
      over.addEventListener('webglcontextlost', e => { e.preventDefault(); this.rendererB = null; over.style.display = 'none'; });
    } catch (e) {
      over.remove();      // (without it the balls are drawn plainly, under the words)
      this.rendererB = null;
    }
    const vec4s = () => ({ value: new Float32Array(4 * MAX) });
    this.u = { uDrop: vec4s(), uTint: vec4s(), uCount: { value: 0 }, uSpin: { value: 0 }, uRect: { value: new THREE.Vector4(-1, -1, 1, 1) },
      uView: { value: new THREE.Vector3() }, uBuf: { value: new THREE.Vector2() }, uGround: { value: new THREE.Vector3().fromArray(GROUND.paper) },
      uMode: { value: 0 }, uKO: { value: new Float32Array(4 * KO_MAX) }, uKOc: { value: new Float32Array(4 * KO_MAX) }, uKOn: { value: 0 }, uKey: { value: new THREE.Vector3(1, 1, 1) }, uKeyAll: { value: 0 },
      uShade: { value: new THREE.Vector4() }, uPale: { value: 0 }, uMid: { value: 0.5 }, uRimK: { value: 1 } };
    this.dark = 0;           // NIGHT: how far the ground under the balls is a dark one (their shadows and lines of light)
    this.gD = GROUND.paper.slice(); this.gN = NIGHT_GROUND.paper.slice();      // (the day's ground under them and the night's, each following the chapter under them; the hour mixes the two)
    this.labels = [];        // the labels outside the words' boxes (index rows, the ink's caption): kept out of at rest, turned over a ball
    this.keep = [];
    this.labelParts = new Map();
    this.koRect = new THREE.Vector4();
    this.rectA = new THREE.Vector4();
    this.ko = [];
    this.keyAll = 0;
    this.forms = [];
    this.drawList = [];
    const quad = new THREE.BufferGeometry();
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    // (premultiplied, each cluster over what is drawn already: the nearer over the farther)
    this.material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.u,
      depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
    // (the shadow's pass in the canvas over the words, uMode 2: it scales the colour laid there already and leaves its
    // cover as it is, so where nothing is laid it does nothing at all)
    this.shadeB = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.u,
      depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendEquationAlpha: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    const mesh = this.mesh = new THREE.Mesh(quad, this.material);
    mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(mesh);
    this.camera = new THREE.Camera();
    // How finely the balls are drawn: a share of the window's CSS pixels (times the screen's density, up to 1.5),
    // lowered if frames come slowly while they are shown and raised again once they are quick.
    this.quality = 1;
    this.ceiling = this.quality;
    this.pace = { sum: 0, n: 0, slow: 0, quick: 0 };
    this.t = 0;
    this.sy = 0;
    this.speed = 0;
    this.moving = 0;
    this.key = 'ink';
    this.changed = -1e9;
    this.clock = 0;
    this.veils = [false, false];
    this.pointer = { x: 0, y: 0, on: false };
    addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.on = true; }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { this.pointer.on = false; });
    addEventListener('resize', () => { this.sized = false; });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { this.sized = false; });      // (the titles' words measured again in their own type)
    this.sized = false;
    this.ok = true;
    this.resize();
    r.compile(this.scene, this.camera);      // (the program is built now, not on the first frame in the site)
    if (this.rendererB) this.rendererB.compile(this.scene, this.camera);
  }

  // ---------- on resize ----------

  /** The drawing buffer, the camera's focal length, and the boxes of the bars and the notice (fixed in the window).
   *  (Everything here is in the window as the canvas covers it, innerWidth by innerHeight; only a new width starts the
   *  arrangement again, so a phone's toolbar folding away as the page scrolls leaves the balls where they are.) */
  resize() {
    const W = innerWidth, H = innerHeight;
    if (W !== this.W) this.clusters = null;
    this.W = W;
    this.H = H;
    const narrow = W < 760;
    // (the focal length is set by the window's width, held to a desktop's proportions, so a ball has the same share
    // of a wide window or a tall one; in a narrow window the balls are drawn larger for its width)
    this.S = narrow ? 1.55 * W : 0.98 * Math.min(W, 1.6 * H);
    this.margin = narrow ? 30 : 40;
    const k = this.quality * Math.min(devicePixelRatio || 1, 2), bw = Math.max(2, Math.round(W * k)), bh = Math.max(2, Math.round(H * k));
    this.renderer.setSize(bw, bh, false);
    if (this.rendererB) this.rendererB.setSize(bw, bh, false);
    this.u.uView.value.set(W, H, this.S);
    this.u.uBuf.value.set(bw, bh);
    this.labelParts = new Map();
    const cap = document.querySelector('.zoom-cap');      // (the ink's caption, where it stands while the ink's frame is pinned)
    this.cap = cap && cap.offsetWidth ? [cap.offsetLeft, cap.offsetTop, cap.offsetWidth, cap.offsetHeight] : null;
    this.bars = [];
    for (const sel of ['.nav > .wordmark', '.nav .now-name', '.nav > .menu-toggle', '#pin .foot .note']) {
      const el = document.querySelector(sel), b = el && el.getBoundingClientRect();
      if (b && b.width) this.bars.push([b.left, b.top, b.width, b.height]);
    }
    // (site.js places a block by where the layout puts it, before any transform; the "who" paragraph stands moved up
    // by half its height, so its box is that much too low. How far its words are from where site.js's own block
    // says, inside the part that pins them, is kept here and added to that box (found by its place, width and height,
    // which no other box shares): nothing, once the two agree.)
    this.shift = new Map();
    const blocks = this.site.at && this.site.at.blocks;
    for (const el of this.site.el.querySelectorAll('.who')) {
      const pin = el.closest('.pin-box'), b = el.getBoundingClientRect(), key = Math.round(b.left) + '|' + el.offsetWidth + '|' + el.offsetHeight;
      const block = pin && blocks && blocks.find(k => k.pin && Math.round(k.x) + '|' + k.w + '|' + k.h === key);
      if (block) this.shift.set(key, b.top - pin.getBoundingClientRect().top - block.y);
    }
    // NIGHT: the titles' middle lines, bright at night (night.css), each found among site.js's boxes by its place across,
    // its width and its height, as above
    this.mids = [];
    for (const hue of ['red', 'amber', 'azure']) for (const l of this.site.el.querySelectorAll('.c-' + hue + ' .title .cl:nth-child(2)')) {
      if (l.offsetWidth) this.mids.push({ hue, x: l.getBoundingClientRect().left, w: l.offsetWidth, h: l.offsetHeight });
    }
    this.narrow = narrow;
    this.sized = true;
  }

  // ---------- the balls ----------

  /** The clusters for this window, placed where they start (the words do not move them: they float on behind them). */
  seed(v) {
    const set = this.narrow ? NARROW : WIDE, W = this.W, H = this.H, under = this.under(v), key = this.colourFor(under);
    this.key = key;
    this.u.uGround.value.fromArray(GROUND[under.ground] || GROUND.paper);
    this.gD = (GROUND[under.ground] || GROUND.paper).slice(); this.gN = (NIGHT_GROUND[under.ground] || NIGHT_GROUND.paper).slice();
    let n = 0;
    this.clusters = set.map(([z, r, kids, at, out], ci) => ({
      z, out, x: at[0] * W, y: at[1] * H, vx: 0, vy: 0, seed: ci * 1.618, vis: 1,
      members: [r, ...kids].map((rr, j) => ({
        r: rr, kid: j > 0, n: n++, size: 0, vis: 1, hidden: false, colour: [...INK[key]], P: [0, 0, 0], sx: 0, sy: 0, sr: 0,
        // a satellite's round: where it starts, which way and how fast it goes, the slow in-and-out that brings it
        // close to its lead and takes it away again, and how steeply its round stands toward the camera (steeply
        // enough that it passes in front of its lead and behind it)
        a0: 2.1 + ci * 1.7 + j * 2.6, w: (j % 2 ? -1 : 1) * (0.08 + 0.025 * ((ci + j) % 3)), T: 14 + 2.6 * ((ci * 3 + j) % 4), ph: ci * 1.3 + j * 2.2, tilt: 0.95 + 0.15 * j,
      })),
    }));
    this.order = this.clusters.slice().sort((a, b) => b.z - a.z);      // (drawn far to near)
    this.count = n;
    this.sy = v.sy;
    this.speed = 0;
    this.fewer(v, 1);      // (in the who section, only the two that stay there, from the start)
    for (const c of this.clusters) this.place(c, this.t);
  }

  /** Where the projects are dealt (site.js's "who"), only two balls stay, the leads of the two farther clusters: while
   *  any of that part is in the window (and from a little before it comes), the satellites and the nearest cluster
   *  leave by scaling down where they are, and come back the same way once it has gone. `step`: how far each goes in
   *  this frame (a half second's way, eased in pack(); 1: at once). */
  fewer(v, step) {
    const a = this.site.at, h = v.H || this.H, front = this.order[this.order.length - 1];
    this.few = !!a && a.whoH > 0 && v.sy > a.who - 1.1 * h && v.sy < a.who + a.whoH;
    for (const c of this.clusters) for (const m of c.members) {
      const want = this.few && (m.kid || c === front) ? 0 : 1;
      m.vis = m.vis < want ? Math.min(want, m.vis + step) : Math.max(want, m.vis - step);
    }
  }

  /** Where each ball of a cluster is this frame: in the camera's space, and in the window. A satellite goes round its
   *  lead on a tilted circle, never nearer than touching it (6% clear of it at the closest), so where the two meet in
   *  the window one is simply in front of the other. */
  place(c, t) {
    const W = this.W, H = this.H, S = this.S, z = c.z;
    const lead = c.members[0], X = (c.x - W / 2) / S * z, Y = -(c.y - H / 2) / S * z;
    lead.P[0] = X; lead.P[1] = Y; lead.P[2] = -z;
    for (const m of c.members) {
      if (m.kid) {
        const a = m.a0 + m.w * t, s = 0.5 + 0.5 * Math.sin(2 * Math.PI * t / m.T + m.ph), e = s * s * (3 - 2 * s);
        const sep = (lead.r * lead.size + m.r * m.size) * (1.06 + 0.4 * e);
        m.P[0] = X + sep * Math.cos(a);
        m.P[1] = Y + sep * Math.sin(a) * Math.cos(m.tilt);
        m.P[2] = -z + sep * Math.sin(a) * Math.sin(m.tilt);
      }
      const d = -m.P[2];
      m.sx = W / 2 + m.P[0] / d * S;
      m.sy = H / 2 - m.P[1] / d * S;
      m.sr = m.r * S / d;                 // (at its full size while still growing)
    }
  }

  /** The words' boxes this frame (put where the words are, where resize() found site.js's box elsewhere), and the bars'. */
  boxes(v) {
    if (!v.rects || !v.rects.length) return this.bars;
    const out = this.bars.slice();
    for (const r of v.rects) {
      const dy = this.shift.size ? this.shift.get(Math.round(r[0]) + '|' + r[2] + '|' + r[3]) : 0;
      out.push(dy ? [r[0], r[1] + dy, r[2], r[3], r[4]] : r);
    }
    return out;
  }

  /** The labels in the window outside the words' boxes, [x, y, w, h] (CSS px): each index row's number and name and its
   *  count (not its hairline), while it shows, and the ink's caption while the ink's frame is up. A ball keeps out of
   *  them at rest and, passing under one, turns its letters as it turns the words' (else a pale label over a pale
   *  highlight, or a dark one over the dark lacquer, is lost). Their parts are measured once (site.js keeps where each
   *  row is). */
  labelsAt(v) {
    const s = this.site, out = [], H = v.H || this.H, parts = this.labelParts;
    if (s.ixAt && s.winY) for (const o of s.ixAt) {
      if (!o.inn || !o.w) continue;
      const y = s.winY(o);
      if (y + o.h < 0 || y > H) continue;
      let p = parts.get(o.el);
      if (!p) {
        const name = o.el.querySelector('.ix-name'), end = o.el.querySelector('.ix-end');
        p = [name ? name.offsetLeft + name.offsetWidth : 0, end && end.offsetWidth ? end.offsetLeft : -1, end ? end.offsetWidth : 0];
        parts.set(o.el, p);
      }
      if (p[0] > 0) out.push([o.x, y, p[0], o.h]);
      if (p[1] >= 0) out.push([o.x + p[1], y, p[2], o.h]);
    }
    if (s.zoomBox && this.cap) out.push([this.cap[0], s.zoomBox[1] + this.cap[1], this.cap[2], this.cap[3]]);
    return out;
  }

  /** How far the circle (x, y, R) has to move to be clear of every box by the margin, [dx, dy], and how far into the
   *  nearest box itself it reaches (px: below 0, it is clear of every box by that much). */
  clear(x, y, R, boxes) {
    const m = this.margin + R;
    let dx = 0, dy = 0, into = -Infinity;
    for (const [bx, by, bw, bh] of boxes) {
      const nx = clamp(x, bx, bx + bw), ny = clamp(y, by, by + bh), ox = x - nx, oy = y - ny, d = Math.hypot(ox, oy);
      into = Math.max(into, R - d);
      if (d >= m) continue;
      if (d > 0.5) { dx += ox / d * (m - d); dy += oy / d * (m - d); continue; }
      // the middle is inside the box: out by its nearest side (sideways rather than up or down, where the two are
      // close: words that scroll past should part the balls, not shove them ahead)
      const l = x - bx, r = bx + bw - x, u = (y - by) * 1.35, b = (by + bh - y) * 1.35, e = Math.min(l, r, u, b);
      if (e === l) dx -= l + m; else if (e === r) dx += r + m; else if (e === u) dy -= y - by + m; else dy += by + bh - y + m;
      into = Math.max(into, R + Math.min(l, r, u, b));
    }
    return [dx, dy, into];
  }

  /** How far a cluster would be moved at rest, [dx, dy] (px): out of the bars and the notice by whichever of its balls
   *  is in deepest, and away from the pointer; back inside the window's sides at half that; and, gently, out from
   *  under the paper veils at the window's top and foot (a ball resting under one reads as a smudge). Nothing keeps it
   *  out of the words: it floats on behind them, and they are turned where it is (uMode in the shader). A ball on its
   *  way out (vis) counts the less. */
  nudge(c) {
    const H = this.H, p = this.pointer;
    let best = 0, mx = 0, my = 0, vy = 0;
    for (const m of c.members) {
      const w = m.vis * m.vis * (3 - 2 * m.vis);
      if (w <= 0) continue;
      const [dx, dy] = this.clear(m.sx, m.sy, m.sr, this.keep), d = Math.hypot(dx, dy) * w;
      if (d > best) { best = d; mx = dx * w; my = dy * w; }
      const top = m.sy - m.sr, bottom = m.sy + m.sr;
      let go = 0;
      if (this.veils[0] && top < 88 && bottom > 0) go = 88 - top < bottom ? 88 - top : -bottom;      // (down below it, or up out of the window: the nearer)
      else if (this.veils[1] && bottom > H - 70 && top < H) go = bottom - (H - 70) < H - top ? H - 70 - bottom : H - top;
      if (Math.abs(go * w) > Math.abs(vy)) vy = go * w;
    }
    if (p.on) for (const m of c.members) {
      const w = m.vis * m.vis * (3 - 2 * m.vis), ox = m.sx - p.x, oy = m.sy - p.y, d = Math.hypot(ox, oy), reach = 90 + 0.5 * m.sr;
      if (d < reach && d > 0.5) { mx += ox / d * (reach - d) * 0.5 * w; my += oy / d * (reach - d) * 0.5 * w; }
    }
    const lead = c.members[0], R = lead.r * this.S / c.z, lo = R * (1 - 2 * c.out), hi = this.W - lo;
    const side = lead.sx < lo ? lo - lead.sx : lead.sx > hi ? hi - lead.sx : 0;
    return [mx + 0.5 * side, my + vy];
  }

  /** Clusters keep a little apart in the window (lead to lead), so that two at rest do not sit one over the other
   *  (black on black, crowded balls read as one shapeless blot): how far each would be moved for it, added to `push`.
   *  (While the page moves a near one simply passes over a far one, as depth has it: step() gives this no share then.) */
  spread(push) {
    const cs = this.clusters, S = this.S, e = x => x * x * (3 - 2 * x);
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j], w = Math.min(e(a.members[0].vis), e(b.members[0].vis)), A = a.members[0].r * S / a.z, B = b.members[0].r * S / b.z;
      const ox = b.x - a.x, oy = b.y - a.y, d = Math.hypot(ox, oy) || 1, need = A + B + 30;
      if (d >= need || w <= 0) continue;
      const k = (need - d) * 0.5 * w / d;
      push[i][0] -= ox * k; push[i][1] -= oy * k;
      push[j][0] += ox * k; push[j][1] += oy * k;
    }
  }

  /** How far a cluster reaches in the window from its lead's middle (px). */
  reach(c) {
    const lead = c.members[0];
    let far = lead.r;
    for (const m of c.members) if (m.kid) far = Math.max(far, (lead.r + m.r) * 1.46 + m.r);
    return far * this.S / c.z;
  }

  /** A cluster that has left the window above (its shadow, which falls below it, too) comes back in below, or the other
   *  way when scrolling up, away from the others that show; while the projects are dealt, clear of their tiles. */
  wrap(c) {
    const H = this.H, near = clamp((PAR + 2 - c.z) / 8, 0, 1), R = 1.25 * this.reach(c) + 56 + 66 * near, span = H + 2 * R;
    let came = 0;
    if (c.y < -R) { c.y += span * Math.ceil((-R - c.y) / span); came = 1; }
    else if (c.y > H + R) { c.y -= span * Math.ceil((c.y - H - R) / span); came = -1; }
    if (!came) return;
    const lead = c.members[0], r = lead.r * this.S / c.z, lo = r * (1 - 2 * c.out), hi = this.W - lo;
    const band = came > 0 ? [H - 2.5 * r, H + r] : [-r, 2.5 * r], tile = this.few && this.site.tileBox;
    let best = c.x, top = -Infinity;
    for (let i = 0; i < 9; i++) {
      const x = lo + (hi - lo) * (i + 0.5 + (Math.random() - 0.5) * 0.7) / 9;
      let room = 400;
      if (tile) room = Math.min(room, Math.max(tile[0] - x, x - tile[0] - tile[2]) - r - this.margin);
      for (const o of this.clusters) if (o !== c && o.members[0].vis > 0.5 && o.y > band[0] - 200 && o.y < band[1] + 200) room = Math.min(room, Math.abs(o.x - x) - 0.5 * (r + this.reach(o)));
      const score = room + 60 * Math.random();
      if (score > top) { top = score; best = x; }
    }
    c.x = best;
  }

  // ---------- every frame ----------

  update(dt, time) {
    if (!this.ok) return;
    const v = this.site.visual, on = !!(v && v.active);
    if (on !== this.on) {
      this.on = on;
      this.canvas.style.display = on ? 'block' : 'none';
      if (this.rendererB) { this.canvasB.style.display = 'none'; this.bOn = false; }      // (the canvas over the words comes when a ball first lies under a word: draw())
      if (on) this.clusters = null;                        // (a new visit: a fresh arrangement)
    }
    if (!on) return;
    if (!this.sized) this.resize();
    if (!this.clusters) this.seed(v);
    this.step(Math.max(0, dt), v);
    this.draw();
    this.keepPace(dt);
  }

  step(dt, v) {
    const H = this.H;
    let dsy = v.sy - this.sy;
    this.sy = v.sy;
    if (Math.abs(dsy) > 1.5 * (v.H || H)) { this.seed(v); dsy = 0; }      // a jump (a link to a chapter): a fresh arrangement there
    const still = this.still, t = this.t += still || this.frozen ? 0 : dt;
    if (dt > 0) this.speed += (dsy / dt - this.speed) * (1 - Math.exp(-dt * 10));
    this.moving = still ? 0 : smooth(20, 120, Math.abs(this.speed));      // (how much the page is moving)
    // the words' boxes a ball may turn (uMode in the shader)
    this.labels = this.labelsAt(v);
    // (kept out of at rest: the bars, and the labels below the band under them; a label in that band is turned over a
    // ball but not kept out of, or a ball between it and the bar, pushed both ways, could not leave)
    this.keep = this.bars.concat(this.labels.filter(b => b[1] > 130));
    this.ko = this.boxes(v).slice(this.bars.length).filter(b => !b[4] || b[4] === 1).concat(this.labels);
    const root = document.documentElement.classList;
    this.veils = [root.contains('veil-top'), root.contains('veil-foot')];      // (site.js lays them over the paper only)
    this.fewer(v, still ? 1 : dt / 0.5);
    if (still) for (const c of this.clusters) this.place(c, t);
    else {
      // While the page moves nothing pushes a ball: each goes by at its own depth's pace (parallax and nothing else),
      // and the words that pass over it are turned to the colour behind it (uMode in the shader); the slow current
      // carries it on all the while, wherever it is, over the words or not. Once the page is still, what pushes it
      // (nudge(), spread()) moves it on a critically damped spring of its own, stepped exactly, which sets off and comes
      // to rest without a jolt however suddenly a push comes (a veil laid, a bar reached); while the page moves the
      // spring only lets what speed it had die away.
      const push = this.clusters.map(c => { this.place(c, t); return this.nudge(c); });
      this.spread(push);
      const OM = 2, E = Math.exp(-OM * dt), w = 1 - this.moving;      // (OM: how quickly; about two seconds to come to rest)
      this.clusters.forEach((c, i) => {
        const p = PAR / c.z;
        c.y -= dsy * p;                                    // parallax: the nearer, the faster it goes by
        let fx = 0, fy = 0;
        for (const [kx, ky, wv, ph] of WAVES) { const cs = Math.cos(kx * c.x + ky * c.y + wv * t + ph + c.seed), l = Math.hypot(kx, ky); fx += ky * cs / l; fy -= kx * cs / l; }
        const drift = this.frozen ? 0 : 6 * Math.pow(p, 0.7);
        const ex = -push[i][0] * w, ey = -push[i][1] * w, ax = (c.vx + OM * ex) * dt, ay = (c.vy + OM * ey) * dt;
        c.x += fx * drift * dt + (ex + ax) * E - ex;
        c.y += fy * drift * dt + (ey + ay) * E - ey;
        c.vx = (c.vx - OM * ax) * E;
        c.vy = (c.vy - OM * ay) * E;
        this.wrap(c);
        this.place(c, t);
      });
    }

    // how much of each ball there is: they gather as the site's first words leave and are gone before its last come
    // back (in step with the scroll; asked for less motion, they are simply there or not), one after another; and
    // they leave the same way while the site's worlds of their own are in the window (site.js: away)
    const total = v.total || this.site.at && this.site.at.total || 1e9, h = v.H || H;
    const here = smooth(0.12 * h, 0.8 * h, v.sy) * (1 - smooth(total - 1.5 * h, total - 0.95 * h, v.sy)) * (1 - (v.away || 0));
    const last = Math.max(1, this.count - 1);
    // and which colour they are (see the top of this file), each ball taking it a little after the one below it
    const under = this.under(v), key = this.colourFor(under);
    if (key !== this.key) { this.key = key; this.changed = this.clock; }
    if (under.ground !== this.onG) { this.onG = under.ground; this.onAt = this.clock; }
    this.clock += dt;
    const goal = INK[key], e = still ? 1 : 1 - Math.exp(-dt * 5.5);
    // NIGHT: on Join, once the balls have taken its colour (a second after arriving), a change of hour turns them with
    // its field, frame by frame, as the field passes the grey between them (where Join's words turn too, night.css
    // --nwc), never on a clock of their own: eased, each after its own delay, they were lost in the field mid-way and
    // still turning after it had settled. (byJoin: how far they are the black lacquer; -1 when not so held)
    const byJoin = under.ground === 'ink' && this.clock - this.onAt > 1.2 ? clamp((nightNow() * joinNight() - 0.19) / 0.08, 0, 1) : -1;
    const joinGoal = byJoin < 0 ? null : INK.paper.map((p, i) => p + (INK.ink[i] - p) * byJoin);
    // NIGHT: how far the ground under the balls is the night's (the paper only where the page under the site is night),
    // and how pale the words over them are (pale on the night page and fields; on Join's paper dark, as by day)
    const night = nightNow(), nightPaper = document.documentElement.classList.contains('night-in') ? night : 0, joinK = under.ground === 'ink' ? night * joinNight() : 0;
    const gk = under.ground === 'ink' ? joinK : under.ground === 'paper' || !GROUND[under.ground] ? nightPaper : night, paleW = under.ground === 'ink' ? 0 : gk;
    this.dark = paleW;
    this.u.uPale.value = paleW;
    this.u.uRimK.value = 1 + 0.35 * paleW;
    // (the day's ground and the night's each follow the chapter under the balls at the scroll's own ease; the hour mixes
    // the two frame by frame, with the page itself, never behind it)
    const gd = GROUND[under.ground] || GROUND.paper, gn = NIGHT_GROUND[under.ground] || NIGHT_GROUND.paper, D = this.gD, N = this.gN;
    for (let i = 0; i < 3; i++) { D[i] += (gd[i] - D[i]) * e; N[i] += (gn[i] - N[i]) * e; }
    const g = this.u.uGround.value;
    g.set(D[0] + (N[0] - D[0]) * gk, D[1] + (N[1] - D[1]) * gk, D[2] + (N[2] - D[2]) * gk);
    // what the canvas over the words lays where a ball is (uKey in the shader): the words' ink plus what lies behind the
    // balls, so a word over a ball comes out that colour; over pale balls (on the ink), white over all of them
    const pale = key === 'paper' ? 1 : 0;
    this.keyAll = joinGoal ? 1 - byJoin : this.keyAll + (pale - this.keyAll) * e;
    const srgb = x => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055), kA = this.keyAll;
    const word = [22, 19, 15].map((v, i) => v + (JOIN_INK[i] - v) * joinK);      // (the dark words: the day's ink; at night on Join's paper, the night page's)
    const dayKey = [g.x, g.y, g.z].map((x, i) => Math.min(1, srgb(x) + word[i] / 255) * (1 - kA) + kA);
    const nightKey = [g.x, g.y, g.z].map((x, i) => Math.max(0, NIGHT_INK[i] / 255 - srgb(x)));      // NIGHT: pale words turn to the colour behind the ball over its lights
    this.u.uKey.value.set(...dayKey.map((v, i) => v + (nightKey[i] - v) * paleW));
    this.u.uKeyAll.value = kA;
    const dayMid = 0.5 * (0.2126 * dayKey[0] + 0.7152 * dayKey[1] + 0.0722 * dayKey[2] + (0.2126 * word[0] + 0.7152 * word[1] + 0.0722 * word[2]) / 255);
    this.u.uMid.value = dayMid + (0.47 - dayMid) * paleW;      // (pale words: where the ball is as far from them as from the dark behind it)
    // NIGHT: the titles' bright lines, each its own colour as night.css sets it this frame (uKOc in the shader), and the
    // ball's brightness at which a word of it turns: where the ball is as far (WCAG) from the line as from the ground
    if (paleW > 0 && this.mids && this.mids.length && document.documentElement.classList.contains('night-in')) {
      const d = night, nwp = clamp((d - 0.755) / 0.08, 0, 1), nwb = clamp((d - 0.955) / 0.035, 0, 1), nwa = d > 0.7995 ? 1 : 0;
      const pale = NIGHT_INK.map((p, i) => p * nwp + [22, 19, 15][i] * (1 - nwp)), Lg = 0.2126 * g.x + 0.7152 * g.y + 0.0722 * g.z;
      for (const b of this.ko) {
        if (b[4] !== 1) continue;
        const m = this.mids.find(o => o.w === b[2] && o.h === b[3] && Math.abs(o.x - b[0]) < 3);
        if (!m) continue;
        const B = BRIGHT[m.hue], k = m.hue === 'amber' ? nwa : nwb, base = m.hue === 'amber' ? [22, 19, 15] : pale;
        const W = B.map((c, i) => (c * k + base[i] * (1 - k)) / 255), Lw = 0.2126 * srgbToLin(W[0]) + 0.7152 * srgbToLin(W[1]) + 0.0722 * srgbToLin(W[2]);
        b.kc = [W[0], W[1], W[2], Math.max(0.01, srgb(Math.sqrt((Lw + 0.05) * (Lg + 0.05)) - 0.05))];
      }
    }
    for (const c of this.clusters) {
      for (const m of c.members) {
        m.size = still ? (here > 0.5 ? 1 : 0) : smooth(0, 1, here * 1.6 - (m.n / last) * 0.6);
        if (joinGoal) for (let i = 0; i < 3; i++) m.colour[i] = joinGoal[i];
        else if (this.clock - this.changed > 0.32 * (1 - clamp(m.sy / H, 0, 1))) for (let i = 0; i < 3; i++) m.colour[i] += (goal[i] - m.colour[i]) * e;
      }
    }
    this.stepForms(v, t, joinGoal || goal, joinGoal ? 1 : e, still ? 1 : dt / 0.5);
  }

  /** The forms (FORMS): one cluster for each of site.js's slots, standing where its slot is in the window, its balls
   *  placed by how far its chapter has been read, at the forms' one depth (FZ), the colour of the other balls. A form
   *  faces the camera (its z runs along the ray through the slot's middle), so a ball set behind another is hidden by it.
   *  A slot that is off (its chapter drawn as a world of its own) has none: should it turn off or on while in the
   *  window, its form leaves or comes by scaling, `fade` of the way this frame. */
  stepForms(v, t, goal, e, fade) {
    const slots = v.slots || [], S = this.S, W = this.W, H = this.H, k = FZ / S;
    if (!this.formBy) this.formBy = new Map();
    for (const c of this.formBy.values()) c.live = false;
    this.forms.length = 0;
    for (const s of slots) {
      const make = FORMS[s.form];
      if (!make || s.y > 1.5 * H || s.y + s.h < -0.5 * H) continue;
      let c = this.formBy.get(s.form);
      if (!c) {      // (one cluster to each form, kept: its balls keep their colour as it comes and goes)
        const i = this.formBy.size;
        c = { z: FZ, seed: 5.3 + i * 1.618, vis: s.off ? 0 : 1, x: 0, y: 0, live: false,
          members: [0, 1, 2, 3].map(j => ({ r: 0, kid: j > 0, n: 20 + 4 * i + j, size: 1, vis: 1, colour: [...goal], P: [0, 0, -FZ], sx: 0, sy: 0, sr: 0 })) };
        this.formBy.set(s.form, c);
      }
      c.vis = s.off ? Math.max(0, c.vis - fade) : Math.min(1, c.vis + fade);
      if (!c.vis) continue;
      c.live = true;
      this.forms.push(c);
      const U = 0.5 * Math.min(s.w, s.h) * FS, cx = s.x + 0.5 * s.w, cy = s.y + 0.5 * s.h, balls = make(s.p, t);
      c.x = cx; c.y = cy;
      // the form's own frame: its middle at the forms' depth, z toward the camera, x level across the view
      const ox = (cx - 0.5 * W) / S * FZ, oy = -(cy - 0.5 * H) / S * FZ, l = Math.hypot(ox, oy, FZ);
      const zx = -ox / l, zy = -oy / l, zz = FZ / l, xl = Math.hypot(zz, zx), xx = zz / xl, xz = -zx / xl;
      const yx = zy * xz, yy = zz * xx - zx * xz, yz = -zy * xx;
      c.members.forEach((m, j) => {
        const d = balls[j];
        m.r = 0;
        if (!d || d[3] < 0.004) return;
        const X = d[0] * U * k, Y = -d[1] * U * k, Z = d[2] * U * k;
        m.P[0] = ox + X * xx + Y * yx + Z * zx;
        m.P[1] = oy + Y * yy + Z * zy;
        m.P[2] = -FZ + X * xz + Y * yz + Z * zz;
        const dd = -m.P[2];
        m.sx = 0.5 * W + m.P[0] / dd * S; m.sy = 0.5 * H - m.P[1] / dd * S;
        m.r = d[3] * U * k;
        m.sr = m.r * S / dd;
        for (let ch = 0; ch < 3; ch++) m.colour[ch] += (goal[ch] - m.colour[ch]) * e;
      });
    }
  }

  /** What lies under the middle of the window ('paper' or a chapter's colour), and the next colour below it with how
   *  far down its top is: as site.js's visuals() reads them, from the places it measured, with the distance as well. */
  under(v) {
    const chapters = this.site.at && this.site.at.chapters, H = v.H;
    if (!chapters) return { ground: v.ground || 'paper', next: v.next, top: v.next ? H : Infinity };
    let ground = 'paper', next = null, top = Infinity;
    for (const m of chapters) {
      if (m.field === null || m.field === undefined) continue;
      const k = (m.el.className.match(/\bc-(red|amber|azure|ink)\b/) || [])[1], ft = m.field - v.sy, fb = ft + m.fieldH;
      if (k && ft < H / 2 && fb - m.dome > H / 2) ground = k;
      if (k && !next && ft > H / 2) { next = k; top = ft; }
    }
    return { ground, next, top };
  }

  /** The balls' colour: ink on the paper, but the next chapter's colour while its title is coming up (gathering
   *  before its colour floods in); ink on a colour; paper on the ink. */
  colourFor(u) {
    if (u.ground === 'ink') return nightNow() * joinNight() > 0.5 ? 'ink' : 'paper';      // (NIGHT: Join is paper at night, and its balls the black lacquer)
    return 'ink';
  }

  /** The picture: cleared, then each cluster over the box it covers, far to near (the forms at their own depth among
   *  them); and over the words, where a cluster lies under some, its part of the canvas that turns them (uMode). */
  draw() {
    const r = this.renderer, rb = this.rendererB, list = this.drawList, u = this.u;
    r.clear(true, false, false);
    if (rb && this.bOn) rb.clear(true, false, false);
    this.shown = 0;
    list.length = 0;
    for (const c of this.order) if (c.z > FZ) list.push(c);
    for (const c of this.forms) if (c.live) list.push(c);
    for (const c of this.order) if (c.z <= FZ) list.push(c);
    for (const c of list) {
      if (!this.pack(c)) continue;
      u.uMode.value = 0;
      this.material.uniformsNeedUpdate = true;
      r.render(this.scene, this.camera);
      if (rb && u.uKOn.value) {
        if (!this.bOn) { this.bOn = true; this.canvasB.style.display = 'block'; rb.clear(true, false, false); }      // (shown in the very frame it is first drawn in)
        this.bAt = this.clock;
        this.rectA.copy(u.uRect.value);
        u.uRect.value.copy(this.koRect);
        u.uMode.value = 2;                                   // (its shadow there first, then the balls over it)
        this.mesh.material = this.shadeB;
        this.shadeB.uniformsNeedUpdate = true;
        rb.render(this.scene, this.camera);
        this.mesh.material = this.material;
        u.uMode.value = 1;
        this.material.uniformsNeedUpdate = true;
        rb.render(this.scene, this.camera);
        u.uRect.value.copy(this.rectA);
      }
    }
    // (blended by difference across the whole window, the canvas over the words costs every frame it is shown: once no
    // ball has lain under a word for a second it is taken away, cleared, and it comes back in the frame one does)
    if (rb && this.bOn && this.clock - this.bAt > 1) { this.bOn = false; this.canvasB.style.display = 'none'; }
  }

  /** A cluster's balls into the shader's uniforms, and the box they cover; false if none of it shows. */
  pack(c) {
    const D = this.u.uDrop.value, T = this.u.uTint.value, W = this.W, H = this.u.uView.value.y;
    let n = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const m of c.members) {
      const r = m.r * m.size * m.vis * m.vis * (3 - 2 * m.vis) * c.vis * c.vis * (3 - 2 * c.vis);
      if (r < 0.004) continue;
      const i = 4 * n;
      D[i] = m.P[0]; D[i + 1] = m.P[1]; D[i + 2] = m.P[2]; D[i + 3] = r;
      T[i] = m.colour[0]; T[i + 1] = m.colour[1]; T[i + 2] = m.colour[2]; T[i + 3] = 1;
      // the box it covers in the window (a ball off the axis looks a little longer toward the window's edge)
      const R = r * this.S / -m.P[2] * 1.2 + 3;
      x0 = Math.min(x0, m.sx - R); x1 = Math.max(x1, m.sx + R); y0 = Math.min(y0, m.sy - R); y1 = Math.max(y1, m.sy + R);
      n++;
    }
    if (!n || x1 < 0 || y1 < 0 || x0 > W || y0 > H) return false;
    this.u.uCount.value = n;
    this.u.uSpin.value = ((c.seed * 0.618034) % 1 - 0.5) * 0.7;
    // its shadow on the page: the nearer the ball, the farther and softer it falls (the box drawn takes it in too)
    const near = clamp((PAR + 2 - c.z) / 8, 0, 1), ox = 10 + 26 * near, oy = 16 + 40 * near, blur = 10 + 26 * near;
    this.u.uShade.value.set(ox, oy, blur, (0.11 + 0.08 * near) * (1 + 2.4 * this.dark));      // (NIGHT: on a dark ground a shadow must be the darker to be one, never lighter than it)
    const grow = blur + 0.22 * 0.5 * Math.max(x1 - x0, y1 - y0), X0 = x0 - grow, Y0 = y0 - grow, X1 = x1 + ox + 2 * grow, Y1 = y1 + oy + 2 * grow;
    this.u.uRect.value.set(Math.max(-1, X0 / W * 2 - 1), Math.max(-1, 1 - Y1 / H * 2), Math.min(1, X1 / W * 2 - 1), Math.min(1, 1 - Y0 / H * 2));
    // the words' boxes it lies under, or its shadow does (a little wider, for the italics' overhang), in the drawing
    // buffer's pixels, and the box round them all (the canvas over the words draws only there)
    let kn = 0;
    if (this.rendererB) {
      const KO = this.u.uKO.value, KC = this.u.uKOc.value, bx = this.u.uBuf.value.x / W, by = this.u.uBuf.value.y / H;
      let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
      for (const b of this.ko) {
        const l = Math.max(X0, b[0] - 6), t = Math.max(Y0, b[1] - 6), rr = Math.min(X1, b[0] + b[2] + 6), bt = Math.min(Y1, b[1] + b[3] + 6);
        if (rr <= l || bt <= t) continue;
        const i = 4 * kn, kc = b.kc;
        KO[i] = l * bx; KO[i + 1] = (H - bt) * by; KO[i + 2] = rr * bx; KO[i + 3] = (H - t) * by;
        KC[i] = kc ? kc[0] : 0; KC[i + 1] = kc ? kc[1] : 0; KC[i + 2] = kc ? kc[2] : 0; KC[i + 3] = kc ? kc[3] : 0;
        a0 = Math.min(a0, l); b0 = Math.min(b0, t); a1 = Math.max(a1, rr); b1 = Math.max(b1, bt);
        if (++kn === KO_MAX) break;
      }
      // (the quad a little wider than the boxes: the shader decides each pixel by the boxes themselves, and a pixel on
      // a box's very edge must be drawn by both canvases, or the ball shows a hairline of itself turned there)
      if (kn) this.koRect.set(Math.max(-1, (a0 - 3) / W * 2 - 1), Math.max(-1, 1 - (b1 + 3) / H * 2), Math.min(1, (a1 + 3) / W * 2 - 1), Math.min(1, 1 - (b0 - 3) / H * 2));
    }
    this.u.uKOn.value = kn;
    this.shown += n;
    return true;
  }

  /** If frames come slowly while the balls are shown, draw them with fewer pixels; once they are quick again, more. */
  keepPace(dt) {
    if (this.still || dt <= 0.004 || dt >= 0.1) return;
    const P = this.pace;
    P.sum += dt; P.n++;
    if (P.n < 90) return;
    const mean = P.sum / P.n;
    P.sum = P.n = 0;
    const capped = Math.abs(mean - 1 / 30) < 0.0016;             // (a screen or a battery saver that allows thirty a second)
    if (mean > 0.0215 && !capped) { P.slow++; P.quick = 0; } else if (mean < 0.0178) { P.quick++; P.slow = 0; } else P.slow = P.quick = 0;
    if (P.slow >= 2 && this.quality > 0.5) { this.quality = Math.max(0.5, this.quality * 0.82); P.slow = 0; this.sized = false; }
    else if (P.quick >= 8 && this.quality < this.ceiling) { this.quality = Math.min(this.ceiling, this.quality / 0.85); P.quick = 0; this.sized = false; }
  }
}
