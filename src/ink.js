// ink.js
// The picture-tube pages, written in ink.
//
// One tank of water is simulated on the GPU (stable fluids). It carries three inks, one per dye
// channel. Each page is a window onto that tank, and a wall stands down the middle of the hidden gap
// between two windows: ink pushed off a page drifts into the hidden water beside it, and never
// crosses into the next page (see SIDES).
//
// The words stand in the tank. Every written glyph, plus a narrow margin around it, is a solid
// the water cannot enter: ink that falls onto a word parts around it, runs along its edge and
// leaves eddies behind it. Each page is redrawn once a frame into its own texture, in two layers:
//   rgb    the paper and the ink in the water (and coloured type, which is pigment on the paper)
//   alpha  the black type, which the tube draws in front of the ink as raised letters
//
// Conventions, each handled in exactly one place:
//   tank uv    (0,0) is the bottom-left of the tank, y up. Inside the simulation lengths are in
//              tank heights (the tank is 1 high and tankAspect wide) and speeds in tank heights per
//              second.
//   page uv    (0,0) is the bottom-left of a page, v up. This is the uv of ink.textures and of
//              pointer(). A page's window maps page uv to tank uv: toTank / toPage in WINDOW.
//   line rows  pages.json counts pixel rows from the TOP of a page. They are turned into page v
//              once, in _install.
//   type       the caller's type textures are only ever sampled through typeUv() in TYPE, which
//              allows for texture.flipY. They are expected with straight alpha, as loaded.
//
// At most three pages: page i's ink is dye channel i.

import * as THREE from '../vendor/three187/build/three.module.js';

// ------------------------------------------------------------------------------------------------
// Tunables. Dye density 1 is dense ink.
// ------------------------------------------------------------------------------------------------

// Writing
const LINE_TIME = 0.9;         // seconds for the writing head to cross one line of type
const FOOT_TIME = 0.2;         // seconds for the last pass, which writes whatever sits outside the line boxes
const WRITE_FIRST = 0.3;       // writeAll(): seconds before page 0 starts
const WRITE_GAP = 0.6;         // writeAll(): seconds between one page starting and the next
const HEAD_MARGIN = 0.01;      // the head starts this far before a line's ink and stops this far after (page widths)
const APPEAR_TIME = 0.08;      // seconds for a glyph to fade in once the head reaches it
const DRY_TIME = 0.75;         // seconds for a wet glyph to turn from its ink colour to black
const WET_DENSITY = 1.2;       // ink density a wet glyph is drawn with
const LEAK_RATE = 1.1;         // dye density the water around a wet glyph takes up per second
const LEAK_STIR = 0.22;        // strength of the random push around wet glyphs (tank heights / s^2)
const STIR_SCALE = 14.0;       // swirls of that random push per tank height
const STIR_RATE = 1.2;         // how fast those swirls change (per second)
const DISSOLVE = 0.45;         // setPage(): seconds the old type takes to turn into ink before the new page is written
const RELEASE = 0.5;           // dye density a dissolving glyph leaves behind, at its densest
const FLUSH_TIME = 1.5;        // seconds after a new page goes in during which its window's old ink clears away
const FLUSH_RATE = 2.4;        // share of that ink lost per second while it does
const COVER_ABOVE = 0.05;      // setCover(): ink is thinned out over this stretch above words laid over a page (page heights)
const COVER_THIN = 0.7;        // ... at this share of FLUSH_RATE
const LOOSE_STIR = 0.5;        // strength of the random push on a dissolving page (tank heights / s^2)

// The words as solids
const HALO_RADIUS = 12.0;      // blur (Gaussian sigma) of the type's coverage, in pixels of a 1600-wide page
const MARGIN_LO = 0.03;        // the solid around a glyph starts where its blurred coverage reaches this ...
const MARGIN_HI = 0.07;        // ... and is complete here: about 18 to 23 pixels off a heavy stem on a 1600-wide page, and low
                               // enough that a line of small type stands in the ink's way too, so no word is ever under ink
const SOLID_EAT = 9.0;         // share of the dye caught inside a solid that is lost per second
const SPREAD = 7.0;            // how fast ink evens out with the water next to it (per second, at the dye grid's own scale)
const SHARPEN = 0.3;           // how much of the advection error is put back each step (0 = soft, 0.5 = sharpest, and blocky where ink is dense)

// Pointer
const BRUSH_RADIUS = 0.045;    // brush radius in page widths
const POINTER_PUSH = 7.0;      // water speed gained per tank height the pointer travels (1 / s)
const POINTER_MAX = 2.4;       // cap on the push from a single step (tank heights / s)
const HOVER_PUSH = 0.5;        // a pointer that is only moving over the page, not dragging, pushes this much as hard
const PAINT = 0.75;            // dye density a dragging pointer leaves per step at full speed
const PAINT_FULL = 0.03;       // the pointer is at full speed when it covers this much of the page in one step

// Drops
const DROP_EVERY = [6.0, 10.0];  // seconds between idle drops on a written page (random within this range)
const DROP_ZONE = [0.10, 0.90]; // where across the page an idle drop may land (page u)
const DROP_RADIUS = 0.07;      // drop radius in page heights
const DROP_DENSITY = 1.9;      // dye density at the heart of a drop
const DROP_SPEED = 0.95;       // downward speed a drop arrives with (tank heights / s)
const SWIRL = 1.6;             // speed near the rim of the eddy a turn of the ink knob sets going (tank heights / s)
const SWIRL_RADIUS = 0.3;      // its radius in page heights

// Water
const PRESSURE_ITERATIONS = 24; // Jacobi steps of the pressure solve
const PRESSURE_KEEP = 0.8;     // share of last frame's pressure used as the first guess
const CURL = 15.0;             // vorticity confinement: how hard small eddies are kept spinning (1 / s)
const BUOYANCY = 0.11;         // downward pull on the water per unit of dye density (tank heights / s^2)
const VELOCITY_DAMPING = 0.42; // share of the water's speed lost per second
const DYE_LIFE = 24.0;         // seconds for ink to fade to about a third
const DYE_MAX = 2.6;           // ceiling on dye density, so piled-up ink stays a colour rather than going black
const MAX_STEP = 1 / 30;       // the water never moves on by more than this in one step (seconds)
const MIN_STEP = 1 / 110;      // nor by less: on a 144 or 240 Hz screen it is moved on every second or third frame, not every one
const THRIFT_STEP = 1 / 36;    // ... and on a graphics card that cannot keep up, about thirty times a second

// Look
const INK_K = 2.2;             // Beer-Lambert strength: ink shows its own colour at density 1 / INK_K
const INK_K2 = 0.2;            // density-squared darkening, the body of dense ink
const INK_TOE = 0.08;          // densities well under this are hidden, so edges stay crisp and a faint haze never dirties the page
const GLYPH_SCALE = 4;         // the glyph field (coverage and halo) is the page size divided by this
const STATE_SCALE = 2;         // the written / wet state is the page size divided by this

// Seconds from a glyph starting to appear until its page's state has stopped changing, with slack
const SETTLE = APPEAR_TIME + DRY_TIME + 0.25;

// ------------------------------------------------------------------------------------------------
// Shaders (GLSL ES 3.00). Every pass draws one triangle that covers its whole target.
// ------------------------------------------------------------------------------------------------

const VERTEX = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const lit = (x) => x.toFixed(6);   // a number as a GLSL float literal

// Start of every fragment shader, with the tunables the shaders need
const HEADER = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 fragColor;
const float APPEAR_TIME = ${lit(APPEAR_TIME)};
const float DRY_TIME = ${lit(DRY_TIME)};
const float DISSOLVE = ${lit(DISSOLVE)};
const float WET_DENSITY = ${lit(WET_DENSITY)};
const float STIR_SCALE = ${lit(STIR_SCALE)};
const float STIR_RATE = ${lit(STIR_RATE)};
const float MARGIN_LO = ${lit(MARGIN_LO)};
const float MARGIN_HI = ${lit(MARGIN_HI)};
const float COVER_ABOVE = ${lit(COVER_ABOVE)};
const float COVER_THIN = ${lit(COVER_THIN)};
const float DROP_RADIUS = ${lit(DROP_RADIUS)};
const float SHARPEN = ${lit(SHARPEN)};
const float CURL = ${lit(CURL)};
const float BUOYANCY = ${lit(BUOYANCY)};
const float DYE_MAX = ${lit(DYE_MAX)};
const float INK_K = ${lit(INK_K)};
const float INK_K2 = ${lit(INK_K2)};
const float INK_TOE = ${lit(INK_TOE)};
const int GLYPH_SCALE = ${GLYPH_SCALE};
`;

// A page's window onto the tank
const WINDOW = /* glsl */ `
uniform vec4 uWindow;        // xy = the window's bottom-left corner, zw = its size, in tank uv
vec2 toTank(vec2 pageUv) { return uWindow.xy + pageUv * uWindow.zw; }
vec2 toPage(vec2 tankUv) { return (tankUv - uWindow.xy) / uWindow.zw; }
float inPage(vec2 pageUv) {
  return step(0.0, pageUv.x) * step(pageUv.x, 1.0) * step(0.0, pageUv.y) * step(pageUv.y, 1.0);
}
`;

// Each page's own side of the tank. A wall stands down the middle of the hidden gap between two windows (the
// dividers pass), and the passes that carry water and ink along never read across one: a cell's water and ink
// only ever come from its own side, so no ink crosses from one page to another.
const SIDES = /* glsl */ `
uniform vec2 uSplit;         // tank u of the wall between the first two windows and of the one between the next two (2 = none)
vec2 ownSide(float here, vec2 p, float inset) {    // p, kept on the side of the cell at tank u = here and inset (tank u) clear of its walls
  float lo = here < uSplit.x ? -1.0 : here < uSplit.y ? uSplit.x + inset : uSplit.y + inset;
  float hi = here < uSplit.x ? uSplit.x - inset : here < uSplit.y ? uSplit.y - inset : 2.0;
  return vec2(clamp(p.x, lo, hi), p.y);
}
`;

// The pointer's brush and the shape of a drop. Both are measured in page heights, so they are
// round on the page whatever the shape of its window.
const BRUSH = /* glsl */ `
uniform float uAspect;       // page width / page height
uniform vec4 uStroke;        // the pointer's path this step in page uv, from xy to zw
uniform float uStroking;     // 1 on the page the pointer is dragging across, else 0
uniform float uBrushRadius;  // in page heights
float brush(vec2 pageUv) {
  vec2 scale = vec2(uAspect, 1.0);
  vec2 from = uStroke.xy * scale;
  vec2 path = uStroke.zw * scale - from;
  vec2 here = pageUv * scale - from;
  float along = clamp(dot(here, path) / max(dot(path, path), 1e-9), 0.0, 1.0);
  return uStroking * (1.0 - smoothstep(0.35 * uBrushRadius, uBrushRadius, length(here - path * along)));
}
float blob(vec2 pageUv, vec2 centre, float radius) {
  float d = length((pageUv - centre) * vec2(uAspect, 1.0)) / radius;
  return exp(-3.0 * d * d) * (1.0 - smoothstep(0.8, 1.3, d));                // dense at the heart, fading out softly
}
`;

// The caller's type texture. This is the one place that knows how it is stored: page uv has v up,
// and three's default flipY = true already puts the image's bottom row at v = 0; without flipY the
// rows run from the top.
const TYPE = /* glsl */ `
uniform sampler2D uType;
uniform float uTypeFlip;     // 1 when the texture was uploaded without flipY
vec2 typeUv(vec2 pageUv) { return vec2(pageUv.x, mix(pageUv.y, 1.0 - pageUv.y, uTypeFlip)); }
`;

// A smoothly changing random direction (value noise over tank position and time), about -1..1
const STIR = /* glsl */ `
float hash(ivec3 cell) {
  uvec3 q = uvec3(cell) * uvec3(1597334673u, 3812015801u, 2798796415u);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
  return float(n >> 8) * (1.0 / 16777216.0);
}
float valueNoise(vec3 x) {
  ivec3 cell = ivec3(floor(x));
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(cell), hash(cell + ivec3(1, 0, 0)), f.x),
        mix(hash(cell + ivec3(0, 1, 0)), hash(cell + ivec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(cell + ivec3(0, 0, 1)), hash(cell + ivec3(1, 0, 1)), f.x),
        mix(hash(cell + ivec3(0, 1, 1)), hash(cell + ivec3(1, 1, 1)), f.x), f.y),
    f.z);
}
vec2 stir(vec2 tank, float time) {
  vec3 x = vec3(tank * STIR_SCALE, time * STIR_RATE);
  return vec2(valueNoise(x), valueNoise(x + vec3(31.7, 17.3, 5.1))) * 2.0 - 1.0;
}
`;

// Which line of type a spot on the page belongs to decides whether fresh ink seeps from it: display type
// gives off ink while it is wet, small text never does (around small letters it would only look like dirt).
const SEEP = /* glsl */ `
uniform vec4 uLines[MAX_LINES];   // per line of type: x..y = its rows in page v (bottom..top), z = its writing head in page u
uniform float uSeeps[MAX_LINES];  // 1 for a line of display type
uniform int uLineCount;
float seepsAt(vec2 p) {
  float seeps = 0.0;
  for (int i = 0; i < MAX_LINES; i++) {
    if (i < uLineCount && p.y >= uLines[i].x && p.y <= uLines[i].y) seeps = uSeeps[i];   // where boxes overlap the lower line wins, as in the state pass
  }
  return seeps;
}
`;

const FRAGMENTS = {

  // Empties a buffer
  zero: /* glsl */ `
void main() {
  fragColor = vec4(0.0);
}
`,

  // The base of the tank's map of solids: the walls between the pages' sides (see SIDES), two or three cells thick,
  // so that no cell on one side ever has a neighbour on the other
  dividers: /* glsl */ `
uniform vec2 uSplit;
uniform vec2 uTexel;
void main() {
  vec2 cells = abs(vUv.x - uSplit) / uTexel.x;       // how many cells this one is from each wall
  fragColor = vec4(1.0 - step(1.5, min(cells.x, cells.y)), 0.0, 0.0, 0.0);
}
`,

  // Glyph field, step 1 (once per page): the type's alpha averaged over each block of its texels
  coverage: /* glsl */ `
${TYPE}
uniform vec2 uTypeTexel;     // one texel of the type texture, in uv
void main() {
  float alpha = 0.0;
  for (int j = 0; j < GLYPH_SCALE; j++) {
    for (int i = 0; i < GLYPH_SCALE; i++) {
      vec2 offset = (vec2(float(i), float(j)) + 0.5 - 0.5 * float(GLYPH_SCALE)) * uTypeTexel;
      alpha += textureLod(uType, typeUv(vUv + offset), 0.0).a;
    }
  }
  fragColor = vec4(alpha / float(GLYPH_SCALE * GLYPH_SCALE));
}
`,

  // Glyph field, steps 2 and 3 (once per page): one direction of a Gaussian blur, run across and
  // then down. Leaves r = blurred coverage (the halo) and carries the sharp coverage along in g.
  blur: /* glsl */ `
uniform sampler2D uSource;
uniform vec2 uBlurStep;      // one sigma along the blur direction, in uv
void main() {
  float sum = 0.0;
  float weights = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) * 0.375;                       // -3 to 3 sigmas
    float w = exp(-0.5 * x * x);
    sum += w * texture(uSource, vUv + uBlurStep * x).r;
    weights += w;
  }
  fragColor = vec4(sum / weights, texture(uSource, vUv).g, 0.0, 1.0);
}
`,

  // Added into the tank's map of solids, one page at a time: its written words and the margin around them
  solid: /* glsl */ `
${WINDOW}
uniform sampler2D uGlyph;    // this page: r = halo, g = glyph coverage
uniform sampler2D uState;    // this page: r = written, g = wet
uniform float uSolidOn;      // 0 while this page's type is dissolving: it no longer stands in the water's way
uniform float uFlush;        // 0..1 while this page's window is being cleared of old ink
uniform sampler2D uCover;    // words laid over this page from outside (see setCover): r = their halo
uniform float uCoverOn;      // 1 while there are any
uniform vec2 uCoverShift;    // how far the page has slid under those words since their picture was made (see setCoverShift)
void main() {
  vec2 p = toPage(vUv);
  float stands = smoothstep(MARGIN_LO, MARGIN_HI, texture(uGlyph, p).r) * texture(uState, p).r * uSolidOn;
  vec2 q = p - uCoverShift;    // where this place on the page was in that picture
  stands = max(stands, smoothstep(MARGIN_LO, MARGIN_HI, texture(uCover, q).r) * uCoverOn);
  // Ink sinks, and what came down onto words laid over the page would lie along their tops in a line. Over the
  // last stretch above such words it is thinned out instead, so it is gone by the time it would reach them.
  float below = max(texture(uCover, q - vec2(0.0, 0.5 * COVER_ABOVE)).r, texture(uCover, q - vec2(0.0, COVER_ABOVE)).r);
  float thinned = smoothstep(MARGIN_LO, MARGIN_HI, below) * uCoverOn * COVER_THIN;
  fragColor = vec4(stands, max(uFlush, thinned), 0.0, 0.0) * inPage(p);    // r = solid, g = being cleared
}
`,

  // For each cell, which of its four neighbours are solid (left, right, below, above)
  walls: /* glsl */ `
uniform sampler2D uSolidMap;
uniform vec2 uTexel;
void main() {
  fragColor = vec4(
    step(0.5, texture(uSolidMap, vUv - vec2(uTexel.x, 0.0)).r),
    step(0.5, texture(uSolidMap, vUv + vec2(uTexel.x, 0.0)).r),
    step(0.5, texture(uSolidMap, vUv - vec2(0.0, uTexel.y)).r),
    step(0.5, texture(uSolidMap, vUv + vec2(0.0, uTexel.y)).r));
}
`,

  // Added onto the tank's dye, one page at a time: what that page gives off this step
  injectDye: /* glsl */ `
${WINDOW}
${BRUSH}
${SEEP}
uniform sampler2D uGlyph;
uniform sampler2D uState;
uniform vec3 uInk;           // this page's dye channel
uniform float uLeak;         // density the water around a fully wet glyph takes up this step
uniform float uRelease;      // density a dissolving glyph turns into this step
uniform float uPaint;        // density the dragging pointer leaves under its brush this step
uniform vec4 uDrop;          // xy = centre in page uv, z = density (0 = no drop), w = downward speed
void main() {
  vec2 p = toPage(vUv);
  vec4 state = texture(uState, p);
  vec2 glyph = texture(uGlyph, p).rg;
  // fresh ink seeps out of a wet glyph into the water just outside its solid
  float seep = smoothstep(0.006, 0.014, glyph.r) * (1.0 - smoothstep(0.75 * MARGIN_LO, 1.15 * MARGIN_LO, glyph.r)) * seepsAt(p);
  float density = seep * state.g * uLeak
                + glyph.g * state.r * uRelease
                + uPaint * brush(p)
                + uDrop.z * blob(p, uDrop.xy, DROP_RADIUS);
  fragColor = vec4(uInk * (density * inPage(p)), 0.0);
}
`,

  // Added onto the tank's velocity, one page at a time: the pushes that go with the dye above
  injectVelocity: /* glsl */ `
${WINDOW}
${BRUSH}
${STIR}
uniform sampler2D uGlyph;
uniform sampler2D uState;
uniform float uStir;         // speed the random push gives around a fully wet glyph this step
uniform float uLoose;        // the same for a page whose type is dissolving
uniform float uTime;
uniform float uTankAspect;
uniform vec2 uPush;          // velocity the pointer's stroke adds under the brush
uniform vec4 uDrop;
uniform vec4 uSwirl;         // xy = centre in page uv, z = speed near the rim (0 = none), w = radius in page heights
uniform vec2 uSlosh;         // a shove given to the whole page
void main() {
  vec2 p = toPage(vUv);
  vec4 state = texture(uState, p);
  float near = smoothstep(0.006, MARGIN_HI, texture(uGlyph, p).r);
  vec2 away = (p - uSwirl.xy) * vec2(uAspect, 1.0) / uSwirl.w;
  vec2 velocity = (near * state.g * uStir + near * state.r * uLoose) * stir(vUv * vec2(uTankAspect, 1.0), uTime)
                + uPush * brush(p)                                          // the water follows the stroke
                + (vec2(0.0, -uDrop.w) + 0.35 * uDrop.w * stir(vUv * vec2(uTankAspect, 1.0) * 1.7, uTime)) * blob(p, uDrop.xy, 2.2 * DROP_RADIUS)
                + uSwirl.z * vec2(-away.y, away.x) * exp(-dot(away, away))   // an eddy
                + uSlosh;
  fragColor = vec4(velocity * inPage(p), 0.0, 0.0);
}
`,

  // One page's state, per pixel: r = written (the type shows here), g = wet (freshly written, still ink-coloured)
  state: /* glsl */ `
uniform sampler2D uState;
uniform float uDt;
uniform vec4 uLines[MAX_LINES];   // per line of type: x..y = its rows in page v (bottom..top), z = its writing head in page u
uniform int uLineCount;
uniform float uFootHead;          // writing head of the last pass, for everything outside the line boxes
uniform float uDissolving;        // 1 while this page's type turns back into ink
void main() {
  vec4 state = texture(uState, vUv);

  // Which head writes this pixel. Line boxes overlap; there the lower line wins, because its
  // ascenders reach up into the box above. Pixels in no box belong to the last pass.
  float head = uFootHead;
  for (int i = 0; i < MAX_LINES; i++) {
    if (i < uLineCount && vUv.y >= uLines[i].x && vUv.y <= uLines[i].y) head = uLines[i].z;
  }
  float due = step(vUv.x, head);                 // 1 once the head has passed

  // Whatever is due fades in, and what has just appeared is wet
  float wet = max(max(state.g - uDt / DRY_TIME, 0.0), due * (1.0 - state.r));
  float written = min(state.r + due * uDt / APPEAR_TIME, 1.0);

  // A page on its way out simply fades
  float going = max(state.r - uDt / DISSOLVE, 0.0);
  fragColor = vec4(mix(written * due, going, uDissolving), mix(wet * due, 0.0, uDissolving), 0.0, 1.0);
}
`,

  // How fast the water spins at each cell (the curl of its velocity)
  curl: /* glsl */ `
uniform sampler2D uVelocity;
uniform vec2 uTexel;         // one cell of the velocity grid, in tank uv
void main() {
  float l = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).y;
  float r = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).y;
  float b = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).x;
  fragColor = vec4(0.5 * ((r - l) - (t - b)), 0.0, 0.0, 1.0);
}
`,

  // Forces on the water: vorticity confinement keeps small eddies from dying on the coarse grid,
  // and buoyancy lets ink, a little heavier than water, sink. Nothing moves inside a solid.
  forces: /* glsl */ `
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform sampler2D uSolidMap;
uniform vec2 uTexel;
uniform float uDt;
void main() {
  float l = texture(uCurl, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uCurl, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uCurl, vUv - vec2(0.0, uTexel.y)).x;
  float t = texture(uCurl, vUv + vec2(0.0, uTexel.y)).x;
  float c = texture(uCurl, vUv).x;
  vec2 toCore = 0.5 * vec2(abs(r) - abs(l), abs(t) - abs(b));   // towards where the spin is strongest
  toCore /= length(toCore) + 1e-6;
  vec2 force = CURL * c * vec2(toCore.y, -toCore.x);
  vec3 dye = texture(uDye, vUv).rgb;
  force.y -= BUOYANCY * (dye.r + dye.g + dye.b);
  float open = 1.0 - texture(uSolidMap, vUv).r;
  fragColor = vec4((texture(uVelocity, vUv).xy + force * uDt) * open, 0.0, 1.0);
}
`,

  // Where the water is being squeezed or stretched (the divergence of its velocity).
  // The velocity inside a solid is already zero, so nothing flows into one.
  divergence: /* glsl */ `
uniform sampler2D uVelocity;
uniform vec2 uTexel;
void main() {
  vec2 c = texture(uVelocity, vUv).xy;
  float l = texture(uVelocity, vUv - vec2(uTexel.x, 0.0)).x;
  float r = texture(uVelocity, vUv + vec2(uTexel.x, 0.0)).x;
  float b = texture(uVelocity, vUv - vec2(0.0, uTexel.y)).y;
  float t = texture(uVelocity, vUv + vec2(0.0, uTexel.y)).y;
  // Closed tank: beyond a wall the water moves the opposite way, so nothing flows through it
  if (vUv.x - uTexel.x < 0.0) l = -c.x;
  if (vUv.x + uTexel.x > 1.0) r = -c.x;
  if (vUv.y - uTexel.y < 0.0) b = -c.y;
  if (vUv.y + uTexel.y > 1.0) t = -c.y;
  fragColor = vec4(0.5 * (r - l + t - b), 0.0, 0.0, 1.0);
}
`,

  // One Jacobi step towards the pressure that would undo that squeezing.
  // A solid neighbour pushes back exactly as hard as this cell pushes on it.
  pressure: /* glsl */ `
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
uniform sampler2D uWalls;
uniform vec2 uTexel;
uniform float uKeep;         // PRESSURE_KEEP on the first step of a frame, then 1
void main() {
  float c = texture(uPressure, vUv).x;
  vec4 wall = texture(uWalls, vUv);
  float l = mix(texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x, c, wall.x);
  float r = mix(texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x, c, wall.y);
  float b = mix(texture(uPressure, vUv - vec2(0.0, uTexel.y)).x, c, wall.z);
  float t = mix(texture(uPressure, vUv + vec2(0.0, uTexel.y)).x, c, wall.w);
  float divergence = texture(uDivergence, vUv).x;
  fragColor = vec4(0.25 * (uKeep * (l + r + b + t) - divergence), 0.0, 0.0, 1.0);
}
`,

  // Subtract the pressure's gradient: what is left neither piles up nor crosses the walls
  project: /* glsl */ `
uniform sampler2D uVelocity;
uniform sampler2D uPressure;
uniform sampler2D uWalls;
uniform sampler2D uSolidMap;
uniform vec2 uTexel;
void main() {
  float c = texture(uPressure, vUv).x;
  vec4 wall = texture(uWalls, vUv);
  float l = mix(texture(uPressure, vUv - vec2(uTexel.x, 0.0)).x, c, wall.x);
  float r = mix(texture(uPressure, vUv + vec2(uTexel.x, 0.0)).x, c, wall.y);
  float b = mix(texture(uPressure, vUv - vec2(0.0, uTexel.y)).x, c, wall.z);
  float t = mix(texture(uPressure, vUv + vec2(0.0, uTexel.y)).x, c, wall.w);
  vec2 velocity = texture(uVelocity, vUv).xy - 0.5 * vec2(r - l, t - b);
  if (vUv.x < uTexel.x || vUv.x > 1.0 - uTexel.x) velocity.x = 0.0;   // the outermost cells are the walls
  if (vUv.y < uTexel.y || vUv.y > 1.0 - uTexel.y) velocity.y = 0.0;
  fragColor = vec4(velocity * (1.0 - texture(uSolidMap, vUv).r), 0.0, 1.0);
}
`,

  // Carry the dye along with the water, first half of MacCormack: a plain step back along the flow
  predict: /* glsl */ `
${SIDES}
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform vec2 uStep;          // seconds this step times (1 / tankAspect, 1): velocity -> distance in tank uv
uniform vec2 uDyeSize;
void main() {
  vec2 moved = texture(uVelocity, vUv).xy * uStep;
  fragColor = vec4(texture(uDye, ownSide(vUv.x, vUv - moved, 1.5 / uDyeSize.x)).rgb, 1.0);   // (1.5 texels clear: the filter reads none across)
}
`,

  // Second half: carry the first result back again, and add half of what that round trip lost.
  // This is what keeps filaments sharp. Ink caught inside a solid is lost.
  correct: /* glsl */ `
${SIDES}
uniform sampler2D uVelocity;
uniform sampler2D uDye;
uniform sampler2D uPredicted;
uniform sampler2D uSolidMap;
uniform vec2 uStep;
uniform vec2 uDyeSize;       // dye texture size in texels
uniform float uDecay;        // share of the dye kept this step
uniform float uEat;          // share of the dye inside a solid lost this step
uniform float uSpread;       // how far the dye evens out with its neighbours this step (0..1)
uniform float uFlushed;      // share of the dye lost this step where a window is being cleared
void main() {
  vec2 moved = texture(uVelocity, vUv).xy * uStep;
  vec2 texel = 1.0 / uDyeSize;
  float inset = 1.5 * texel.x;                         // every read stays on this cell's side, as in predict
  vec3 ahead = texture(uPredicted, vUv).rgb;
  vec3 back = texture(uPredicted, ownSide(vUv.x, vUv + moved, inset)).rgb;
  vec3 dye = ahead + SHARPEN * (texture(uDye, vUv).rgb - back);
  // Limiter: the result may not leave the range of the four texels the plain step read from
  vec2 corner = (floor(ownSide(vUv.x, vUv - moved, inset) * uDyeSize - 0.5) + 0.5) / uDyeSize;
  vec3 d00 = texture(uDye, corner).rgb;
  vec3 d10 = texture(uDye, corner + vec2(texel.x, 0.0)).rgb;
  vec3 d01 = texture(uDye, corner + vec2(0.0, texel.y)).rgb;
  vec3 d11 = texture(uDye, corner + texel).rgb;
  vec3 low = min(min(d00, d10), min(d01, d11)), high = max(max(d00, d10), max(d01, d11));
  dye = clamp(dye, low, high);
  // ink spreads a very little by itself
  vec3 around = 0.25 * (texture(uPredicted, ownSide(vUv.x, vUv + vec2(texel.x, 0.0), inset)).rgb + texture(uPredicted, ownSide(vUv.x, vUv - vec2(texel.x, 0.0), inset)).rgb
                      + texture(uPredicted, vUv + vec2(0.0, texel.y)).rgb + texture(uPredicted, vUv - vec2(0.0, texel.y)).rgb);
  dye = mix(dye, around, uSpread);
  vec2 solid = texture(uSolidMap, vUv).rg;
  dye *= uDecay * (1.0 - uEat * solid.r) * (1.0 - uFlushed * solid.g);
  fragColor = vec4(min(dye, vec3(DYE_MAX)), 1.0);
}
`,

  // Carry the water's own motion along with itself, slightly damped
  advect: /* glsl */ `
${SIDES}
uniform sampler2D uVelocity;
uniform sampler2D uSolidMap;
uniform vec2 uStep;
uniform vec2 uTexel;
uniform float uDamping;      // share of the speed kept this step
void main() {
  vec2 moved = texture(uVelocity, vUv).xy * uStep;
  vec2 from = ownSide(vUv.x, vUv - moved, 1.5 * uTexel.x);
  fragColor = vec4(uDamping * (1.0 - texture(uSolidMap, vUv).r) * texture(uVelocity, from).xy, 0.0, 1.0);
}
`,

  // The finished page in two layers. rgb = paper and the ink in its window (linear colour);
  // alpha = the black type, which the tube draws in front of that as raised letters.
  page: /* glsl */ `
${WINDOW}
${TYPE}
uniform sampler2D uDye;
uniform sampler2D uState;
uniform sampler2D uGlyph;
uniform vec2 uDyeSize;
uniform vec2 uPageSize;      // the page's own size in type pixels
uniform float uTypeDecode;   // 1 when the type texture holds sRGB values that still need decoding
uniform float uSolidOn;
uniform mat3 uAbsorb;        // column j = how strongly ink j absorbs red, green and blue
uniform vec3 uInk;
uniform vec3 uPaper;

// The dye through a Catmull-Rom filter (9 bilinear taps). The tank is several times coarser than
// the page, and plain bilinear filtering would show its grid along thin filaments.
vec3 dyeAt(vec2 uv) {
  vec2 position = uv * uDyeSize;
  vec2 centre = floor(position - 0.5) + 0.5;
  vec2 f = position - centre;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (centre - 1.0) / uDyeSize;
  vec2 t12 = (centre + w2 / w12) / uDyeSize;
  vec2 t3 = (centre + 2.0) / uDyeSize;
  vec3 row0 = texture(uDye, vec2(t0.x, t0.y)).rgb * w0.x + texture(uDye, vec2(t12.x, t0.y)).rgb * w12.x + texture(uDye, vec2(t3.x, t0.y)).rgb * w3.x;
  vec3 row12 = texture(uDye, vec2(t0.x, t12.y)).rgb * w0.x + texture(uDye, vec2(t12.x, t12.y)).rgb * w12.x + texture(uDye, vec2(t3.x, t12.y)).rgb * w3.x;
  vec3 row3 = texture(uDye, vec2(t0.x, t3.y)).rgb * w0.x + texture(uDye, vec2(t12.x, t3.y)).rgb * w12.x + texture(uDye, vec2(t3.x, t3.y)).rgb * w3.x;
  return max(row0 * w0.y + row12 * w12.y + row3 * w3.y, 0.0);
}

float tooth(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec4 state = texture(uState, vUv);
  float written = state.r;
  float wet = state.g * state.g * (3.0 - 2.0 * state.g);
  vec4 type = texture(uType, typeUv(vUv));
  vec3 decoded = mix(type.rgb / 12.92, pow((type.rgb + 0.055) / 1.055, vec3(2.4)), step(0.04045, type.rgb));
  vec3 typeColour = mix(type.rgb, decoded, uTypeDecode);
  float glyph = type.a * written;                      // glyph coverage showing at this pixel

  // The ink in the water. Its faintest haze is dropped so edges stay crisp. Where a word stands
  // there is no water, so no ink: the contour is the one the flow itself runs along.
  vec3 dye = dyeAt(toTank(vUv));
  float total = dye.r + dye.g + dye.b;
  dye *= total / max(total + INK_TOE, 1e-6);
  float stands = smoothstep(MARGIN_LO, MARGIN_HI, texture(uGlyph, vUv).r) * written * uSolidOn;
  dye *= 1.0 - stands;

  // A wet glyph is a deposit of this page's own ink
  dye += uInk * (glyph * wet * WET_DENSITY);

  // Subtractive colour: every ink takes its share out of the light coming off the paper
  // (Beer-Lambert), and a density-squared term makes dense ink darker and richer.
  total = dye.r + dye.g + dye.b;
  float grain = 1.0 - 0.02 * (tooth(vUv * uPageSize) + tooth(vUv * uPageSize / 3.0) - 1.0);   // the paper's tooth
  vec3 colour = uPaper * grain * exp(-(INK_K * (uAbsorb * dye) + INK_K2 * total * total));

  // Dry type. Coloured type (a full stop in the machine's own ink) is pigment lying on the paper;
  // black type goes out in alpha, for the tube to raise off the page.
  float chroma = max(max(typeColour.r, typeColour.g), typeColour.b) - min(min(typeColour.r, typeColour.g), typeColour.b);
  float pigment = smoothstep(0.06, 0.2, chroma);
  float dry = glyph * (1.0 - wet);
  colour = mix(colour, typeColour, dry * pigment);
  fragColor = vec4(colour, dry * (1.0 - pigment));
}
`,
};

// ------------------------------------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------------------------------------

// '#RRGGBB' (sRGB) -> linear red, green, blue
function linear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [16, 8, 0].map((shift) => {
    const c = ((n >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

// A half-float buffer: linear filtering, clamped edges, no depth, no mipmaps
function field(width, height) {
  return new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
}

// The same in 8 bits, for masks
function mask(width, height) {
  return new THREE.WebGLRenderTarget(width, height, { depthBuffer: false });
}

// Two buffers for something that is read and rewritten: passes read `read`, write `write`, then swap
function pair(width, height) {
  return { read: field(width, height), write: field(width, height) };
}

function swap(buffers) {
  const read = buffers.read;
  buffers.read = buffers.write;
  buffers.write = read;
}

const between = (range) => range[0] + Math.random() * (range[1] - range[0]);

// ------------------------------------------------------------------------------------------------

export class InkPages {

  /** The pages' textures hold two layers: see the top of this file. */
  get layered() { return true; }

  constructor(renderer, {
    pages, pageSize, windows, colours,
    paper = '#F6F3EC',
    tankAspect = 4.2, simHeight = 160, dyeHeight = 384,
    texWidth = pageSize[0], texHeight = pageSize[1],
    maxLines = Math.max(1, ...pages.map((page) => page.lines.length)),   // the most lines any page given to setPage will have
  }) {
    const extensions = renderer.extensions;
    if (!extensions.has('EXT_color_buffer_float') && !extensions.has('EXT_color_buffer_half_float')) {
      throw new Error('InkPages: this device cannot render to half-float textures.');
    }
    maxLines = Math.max(1, maxLines);

    this._renderer = renderer;
    this._tankAspect = tankAspect;
    this._saved = { target: null, face: 0, mip: 0, autoClear: true, xr: false };
    this._owed = 0;                                    // seconds of water not yet stepped
    this._stale = false;                               // a page's picture has been emptied (see setDetail) and must be drawn again at the next update, step due or not
    this._minStep = MIN_STEP;

    // The tank. Velocity, pressure and the solids live on the coarse grid, dye on the fine one.
    const simWidth = Math.round(simHeight * tankAspect);
    const dyeWidth = Math.round(dyeHeight * tankAspect);
    this._velocity = pair(simWidth, simHeight);        // rg = velocity
    this._pressure = pair(simWidth, simHeight);
    this._curl = field(simWidth, simHeight);
    this._divergence = field(simWidth, simHeight);
    this._solid = mask(simWidth, simHeight);           // r = how solid each cell is
    this._walls = mask(simWidth, simHeight);           // which neighbours are solid
    this._dye = pair(dyeWidth, dyeHeight);             // rgb = density of ink 0, 1, 2
    this._predicted = field(dyeWidth, dyeHeight);

    // The pages
    const [pageWidth, pageHeight] = pageSize;
    const stateWidth = Math.ceil(pageWidth / STATE_SCALE), stateHeight = Math.ceil(pageHeight / STATE_SCALE);
    const glyphWidth = Math.ceil(pageWidth / GLYPH_SCALE), glyphHeight = Math.ceil(pageHeight / GLYPH_SCALE);
    this._pageSize = [pageWidth, pageHeight];
    this._glyphSize = [glyphWidth, glyphHeight];
    this._maxLines = maxLines;
    this._scratch = mask(glyphWidth, glyphHeight);
    this._pixels = new Uint8Array(glyphWidth * glyphHeight * 4);
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this._pages = pages.map((page, i) => {
      const w = windows[i];
      const picture = new THREE.WebGLRenderTarget(texWidth, texHeight, {
        colorSpace: THREE.SRGBColorSpace,              // 8 bits with the sRGB curve: fine steps in the darks, a quarter of the memory of half floats
        generateMipmaps: true,                         // three regenerates them after every render into it
        minFilter: THREE.LinearMipmapLinearFilter,
        depthBuffer: false,
      });
      picture.texture.anisotropy = anisotropy;
      return {
        type: page.type,
        source: page.lines,
        window: new THREE.Vector4(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0),
        ink: new THREE.Vector3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0),
        lines: new Float32Array(4 * maxLines),         // per line: bottom v, top v, writing head, seconds it takes to write
        seeps: new Float32Array(maxLines),             // per line: 1 if it is display type, which gives off ink while wet
        lineCount: 0,
        spans: new Float32Array(2 * (maxLines + 1)),   // inked span (from u, to u) of each line, then of the rest of the page
        footHead: -1,                                  // writing head of the last pass
        writeTime: 0,
        pending: null,                                 // the page setPage() is about to install
        dissolving: false,                             // its type is turning back into ink
        flush: 0,                                      // seconds its window will go on being cleared of old ink
        clock: -Infinity,                              // seconds since this page's writing began; -Infinity = unwritten
        busy: 0,                                       // seconds its state will go on changing
        drops: [],                                     // drops waiting to fall: { u, v, density, speed }
        swirl: 0,                                      // an eddy waiting to be set going: its direction, +1 or -1
        slosh: null,                                   // a shove waiting to be given: [x, y] in tank heights / s
        idle: true,                                    // whether drops fall by themselves
        cover: null,                                   // the halo of words laid over the page from outside, once there have been any (see setCover)
        covered: false,                                // whether there are any now
        covering: undefined,                           // what setCover() was last given, until it has been taken in
        coverShift: new THREE.Vector2(),               // how far the page has slid under those words since (page uv, see setCoverShift)
        nextDrop: between(DROP_EVERY),
        state: pair(stateWidth, stateHeight),
        glyph: mask(glyphWidth, glyphHeight),          // r = halo, g = coverage
        picture,
      };
    });
    this.textures = this._pages.map((page) => page.picture.texture);

    // Everything clear() empties
    this._clearable = [this._velocity.read, this._velocity.write, this._pressure.read, this._pressure.write, this._dye.read, this._dye.write];
    for (const page of this._pages) this._clearable.push(page.state.read, page.state.write);

    // The pointer while it drags: as last reported and as it was at the previous step
    this._pointerPage = -1; this._pointerU = 0; this._pointerV = 0; this._pointerPaint = true;
    this._lastPage = -1; this._lastU = 0; this._lastV = 0;

    // The walls between the pages' sides of the tank (see SIDES): one down the middle of each hidden gap between two
    // windows, from left to right; 2 = no wall
    const across = this._pages.map((page) => [page.window.x, page.window.x + page.window.z]).sort((a, b) => a[0] - b[0]);
    const split = [2, 2];
    for (let k = 1; k < across.length; k++) split[k - 1] = (across[k - 1][1] + across[k][0]) / 2;

    // One table of uniforms shared by every pass; a shader picks out the ones it declares
    const absorb = new Float32Array(9);                // column j = -ln(colour of ink j)
    colours.forEach((hex, j) => linear(hex).forEach((c, k) => { absorb[3 * j + k] = -Math.log(Math.max(c, 0.02)); }));
    this._uniforms = {
      // the tank: these three follow the buffers currently holding it, see _render
      uVelocity: { value: null }, uDye: { value: null }, uPressure: { value: null },
      uCurl: { value: this._curl.texture },
      uDivergence: { value: this._divergence.texture },
      uPredicted: { value: this._predicted.texture },
      uSolidMap: { value: this._solid.texture },
      uWalls: { value: this._walls.texture },
      uTexel: { value: new THREE.Vector2(1 / simWidth, 1 / simHeight) },
      uDyeSize: { value: new THREE.Vector2(dyeWidth, dyeHeight) },
      uTankAspect: { value: tankAspect },
      uSplit: { value: new THREE.Vector2(split[0], split[1]) },
      // this step
      uDt: { value: 0 }, uTime: { value: 0 }, uStep: { value: new THREE.Vector2() },
      uDamping: { value: 1 }, uDecay: { value: 1 }, uKeep: { value: 1 }, uEat: { value: 0 }, uSpread: { value: 0 }, uFlushed: { value: 0 },
      uLeak: { value: 0 }, uStir: { value: 0 },
      // the page being worked on, see _usePage
      uType: { value: null }, uTypeFlip: { value: 0 }, uTypeDecode: { value: 0 },
      uGlyph: { value: null }, uState: { value: null },
      uWindow: { value: null }, uInk: { value: null },
      uLines: { value: null }, uSeeps: { value: null }, uLineCount: { value: 0 }, uFootHead: { value: -1 },
      uSolidOn: { value: 1 }, uDissolving: { value: 0 }, uFlush: { value: 0 },
      uCover: { value: null }, uCoverOn: { value: 0 }, uCoverShift: { value: new THREE.Vector2() },
      // what happens on that page this step
      uStroke: { value: new THREE.Vector4() }, uStroking: { value: 0 }, uPush: { value: new THREE.Vector2() }, uPaint: { value: 0 },
      uDrop: { value: new THREE.Vector4() }, uSwirl: { value: new THREE.Vector4(0.5, 0.5, 0, SWIRL_RADIUS) }, uSlosh: { value: new THREE.Vector2() },
      uRelease: { value: 0 }, uLoose: { value: 0 },
      // fixed
      uAspect: { value: pageWidth / pageHeight },
      uPageSize: { value: new THREE.Vector2(pageWidth, pageHeight) },
      uBrushRadius: { value: BRUSH_RADIUS * pageWidth / pageHeight },
      uAbsorb: { value: absorb },
      uPaper: { value: new THREE.Vector3(...linear(paper)) },
      // building the glyph fields
      uTypeTexel: { value: new THREE.Vector2(1 / pageWidth, 1 / pageHeight) },
      uSource: { value: null }, uBlurStep: { value: new THREE.Vector2() },
    };

    this._materials = {};
    for (const name in FRAGMENTS) {
      const additive = name === 'injectDye' || name === 'injectVelocity' || name === 'solid';
      this._materials[name] = new THREE.RawShaderMaterial({
        name: 'ink_' + name,
        glslVersion: THREE.GLSL3,
        vertexShader: VERTEX,
        fragmentShader: HEADER + FRAGMENTS[name],
        uniforms: this._uniforms,
        defines: { MAX_LINES: maxLines },
        depthTest: false,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NoBlending,
        premultipliedAlpha: additive,                  // with additive blending: plain source + destination
      });
    }

    // One triangle that covers any target, and a camera three needs but the shaders ignore
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this._quad = new THREE.Mesh(triangle, this._materials.zero);
    this._quad.frustumCulled = false;
    this._camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._begin();

    // The extension can be listed and the buffers still be unusable: check a real one
    const gl = renderer.getContext();
    renderer.setRenderTarget(this._velocity.read);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      this._end();
      this.dispose();
      throw new Error('InkPages: this device cannot render to half-float textures.');
    }

    for (const page of this._pages) this._install(page, page.type, page.source);

    this._end();
    this.clear();
  }

  // Call once per frame, before rendering whatever shows the pages. dt and time in seconds.
  // The water moves on in one or two steps; the pages are redrawn once.
  update(dt, time) {
    // On a fast screen frames come quicker than the water needs stepping: time is saved up until a step is due,
    // and until then the pages stand as they were drawn. (A dt of 0 always redraws: it is how a still is made.)
    this._owed += Math.max(dt, 0);
    if (dt > 0 && this._owed < this._minStep && !this._clearPending && !this._stale) return;
    this._stale = false;
    dt = this._owed;
    this._owed = 0;
    const steps = dt > MAX_STEP ? 2 : 1;
    const step = Math.min(dt / steps, MAX_STEP);
    this._begin();

    if (this._clearPending) {
      for (let i = 0; i < this._clearable.length; i++) this._render(this._materials.zero, this._clearable[i]);
      this._clearPending = false;
    }
    if (step > 0) for (let s = 1; s <= steps; s++) this._step(step, time - dt + dt * s / steps);

    for (let i = 0; i < this._pages.length; i++) {
      this._usePage(this._pages[i]);
      this._render(this._materials.page, this._pages[i].picture);
    }

    this._end();
  }

  // (Re)write page i after `delay` seconds: the page goes blank at once, then its lines appear
  // left to right, one after another.
  write(i, delay = 0) {
    const page = this._pages[i];
    page.clock = -delay;
    page.busy = delay + page.writeTime + SETTLE;
  }

  // The load sequence: the pages write themselves one after another
  writeAll() {
    for (let i = 0; i < this._pages.length; i++) this.write(i, WRITE_FIRST + i * WRITE_GAP);
  }

  // Blank page i at once (a tube that has been switched off). write() brings it back.
  blank(i) {
    const page = this._pages[i];
    page.clock = -Infinity;
    page.busy = 0;
    page.dissolving = false;
    page.blankPending = true;
    if (page.pending) { const next = page.pending; page.pending = null; page.install = next; }
  }

  // Swap page i to other type: what is written there turns into ink over DISSOLVE seconds, then the new
  // page writes itself in. `next` = { type: texture, lines: [{ y0, y1, x0?, x1?, dur? }] }.
  // Called again mid-swap, the newest page wins. The textures stay the caller's; they are never disposed here.
  setPage(i, next, delay = 0) {
    const page = this._pages[i];
    const showing = page.clock > -Infinity;
    if (!showing) { page.install = { type: next.type, lines: next.lines }; page.pending = null; return; }   // nothing to dissolve: the type is simply changed
    if (!page.pending) page.dissolving = true;
    page.pending = { type: next.type, lines: next.lines, delay, wait: page.pending ? page.pending.wait : DISSOLVE };
    page.busy = Math.max(page.busy, DISSOLVE + SETTLE);
  }

  // The pointer is moving across page i at page uv (u right, v up); i = -1 when it is on none. It pushes the
  // water along with it; with `paint` (a drag) it also leaves a trail of that page's ink, and pushes harder.
  pointer(i, u, v, paint = true) {
    if (i < 0) this._lastPage = -1;                    // lifted: whatever comes next begins a new stroke, wherever the last one ended
    this._pointerPage = i;
    this._pointerU = u;
    this._pointerV = v;
    this._pointerPaint = paint;
  }

  // Let one drop of page i's ink fall from the top of its window
  drop(i) {
    const page = this._pages[i];
    page.drops.push({ u: between(page.zone || DROP_ZONE), v: 1 - DROP_RADIUS, density: DROP_DENSITY, speed: DROP_SPEED });
  }

  // Where across page i its drops may fall from now on ([u0, u1] in page u), or null for anywhere (DROP_ZONE)
  setDropZone(i, zone) {
    this._pages[i].zone = zone;
  }

  // Let a drop of page i's ink into the water at page uv (u, v). `strength` and `speed` = how dense it is and how
  // fast it is going down, as shares of a falling drop's.
  dropAt(i, u, v, strength = 0.8, speed = 0.3) {
    this._pages[i].drops.push({ u, v, density: DROP_DENSITY * strength, speed: DROP_SPEED * speed });
  }

  // Set an eddy going on page i: direction +1 (anticlockwise) or -1
  swirl(i, direction) {
    this._pages[i].swirl = direction >= 0 ? 1 : -1;
  }

  // Shove all the water in page i's window: x to the right, y up, in tank heights per second
  slosh(i, x, y) {
    this._pages[i].slosh = [x, y];
  }

  // Give page i's ink another colour ('#RRGGBB'). What is already in the water changes with it.
  setColour(i, hex) {
    linear(hex).forEach((c, k) => { this._uniforms.uAbsorb.value[3 * i + k] = -Math.log(Math.max(c, 0.02)); });
  }

  // Which of the three inks page i's drops, strokes and wet type are made of from now on (0, 1 or 2: its own, i, to begin with)
  setInk(i, j) {
    this._pages[i].ink.set(j === 0 ? 1 : 0, j === 1 ? 1 : 0, j === 2 ? 1 : 0);
  }

  // Clear page i's window of the ink that is in it, over the next FLUSH_TIME seconds, as a page that is turned is cleared
  flush(i) {
    this._pages[i].flush = FLUSH_TIME;
  }

  // Words laid over page i from outside (the story's captions, once the camera is inside a screen). `words` is a
  // picture of them the size of a page, their coverage in its alpha, or null when there are none. They stand in
  // the water as the page's own type does: it goes round them, and no ink is left under them. Nothing is drawn of
  // them here. Takes effect at the next step; the picture is read then, and stays the caller's.
  setCover(i, words) {
    this._pages[i].covering = words || null;
  }

  // The words laid over page i keep their place in the window while the page slides a little under them (the
  // camera's breath, its glance toward the pointer). Say how far the page has slid since the picture given to
  // setCover() was made, in page uv (u right, v up), and the words are stood that far the other way on it.
  setCoverShift(i, du, dv) {
    this._pages[i].coverShift.set(du, dv);
  }

  // Draw page i's picture at another size, in pixels: finer while it is looked at from close to, the size it was
  // made with otherwise. ink.textures[i] stays the same texture.
  setDetail(i, width, height) {
    const picture = this._pages[i].picture;
    if (picture.width === width && picture.height === height) return;
    picture.setSize(width, height);
    this._stale = true;
  }

  // Step the water less often, for a graphics card that is struggling
  setThrift(on) {
    this._minStep = on ? THRIFT_STEP : MIN_STEP;
  }

  // Whether drops fall on page i by themselves every few seconds
  setIdle(i, on) {
    this._pages[i].idle = on;
  }

  // Empty the tank and blank the pages (type unwritten). Takes effect at the next update().
  clear() {
    this._clearPending = true;
    this._lastPage = -1;
    for (const page of this._pages) {
      page.clock = -Infinity;
      page.busy = 0;
      page.drops.length = 0;
      page.swirl = 0;
      page.slosh = null;
      page.dissolving = false;
      if (page.pending) { page.install = { type: page.pending.type, lines: page.pending.lines }; page.pending = null; }
    }
  }

  dispose() {
    for (const buffers of [this._velocity, this._pressure, this._dye]) {
      buffers.read.dispose();
      buffers.write.dispose();
    }
    for (const target of [this._curl, this._divergence, this._predicted, this._solid, this._walls, this._scratch]) target.dispose();
    for (const page of this._pages) {
      page.state.read.dispose();
      page.state.write.dispose();
      page.glyph.dispose();
      if (page.cover) page.cover.dispose();
      page.picture.dispose();
    }
    for (const name in this._materials) this._materials[name].dispose();
    this._quad.geometry.dispose();
  }

  // One step of the water, and of everything the pages do to it
  _step(dt, time) {
    const u = this._uniforms, m = this._materials, pages = this._pages;
    const velocity = this._velocity, pressure = this._pressure, dye = this._dye;

    u.uDt.value = dt;
    u.uTime.value = time;
    u.uStep.value.set(dt / this._tankAspect, dt);
    u.uDamping.value = Math.exp(-VELOCITY_DAMPING * dt);
    u.uDecay.value = Math.exp(-dt / (this.dyeLife || DYE_LIFE));      // (the site inside the screen shortens it: site.js)
    u.uEat.value = Math.min(1, SOLID_EAT * dt);
    u.uSpread.value = 1 - Math.exp(-SPREAD * dt);
    u.uFlushed.value = 1 - Math.exp(-FLUSH_RATE * dt);
    u.uLeak.value = LEAK_RATE * dt;
    u.uStir.value = LEAK_STIR * dt;

    // The pointer made a stroke if it stayed on one page and moved since the last step
    const du = this._pointerU - this._lastU, dv = this._pointerV - this._lastV;
    const stroked = this._pointerPage === this._lastPage && (du !== 0 || dv !== 0) ? this._pointerPage : -1;
    u.uStroke.value.set(this._lastU, this._lastV, this._pointerU, this._pointerV);
    this._lastPage = this._pointerPage;
    this._lastU = this._pointerU;
    this._lastV = this._pointerV;

    // --- The pages: what each one does to the tank this step, and its own state ----------------
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];

      // A page whose type was changed while nothing was written on it, or that was switched off
      if (page.install) {
        this._install(page, page.install.type, page.install.lines);
        page.install = null;
        page.blankPending = true;
        if (page.clock > -Infinity) page.busy = Math.max(page.busy, page.writeTime + SETTLE - Math.min(page.clock, 0));   // it was already told to write: allow for the new type's length
      }
      if (page.blankPending) {
        this._render(m.zero, page.state.read);
        this._render(m.zero, page.state.write);
        page.blankPending = false;
      }
      if (page.covering !== undefined) {               // words laid over it from outside have changed
        page.covered = page.covering !== null;
        if (page.covered) this._cover(page, page.covering);
        page.covering = undefined;
      }

      // Writing heads: each line in turn sweeps its inked span, then one pass takes the rest of the page
      page.clock += dt;
      let start = 0;
      for (let l = 0; l <= page.lineCount; l++) {
        const duration = l < page.lineCount ? page.lines[4 * l + 3] : FOOT_TIME;
        const p = (page.clock - start) / duration;
        const from = page.spans[2 * l], to = page.spans[2 * l + 1];
        const head = p <= 0 ? -1 : p >= 1 ? 2 : from + (to - from) * p * p * (3 - 2 * p);   // ease in-out
        if (l < page.lineCount) page.lines[4 * l + 2] = head; else page.footHead = head;
        start += duration;
      }

      // Idle life: on a written page a drop falls every few seconds
      if (page.idle && page.clock > page.writeTime && !page.dissolving) {
        page.nextDrop -= dt;
        if (page.nextDrop <= 0) {
          this.drop(i);
          page.nextDrop = between(DROP_EVERY);
        }
      }
      const drop = page.clock > -Infinity ? page.drops.shift() : (page.drops.length = 0, undefined);
      if (drop) u.uDrop.value.set(drop.u, drop.v, drop.density, drop.speed); else u.uDrop.value.set(0, 0, 0, 0);

      // The pointer's stroke pushes the water along with it and leaves a trail of this page's ink
      if (i === stroked) {
        const push = POINTER_PUSH * (this._pointerPaint ? 1 : HOVER_PUSH);
        let pushX = du * page.window.z * this._tankAspect * push;   // page uv -> tank heights
        let pushY = dv * page.window.w * push;
        const speed = Math.hypot(pushX, pushY);
        if (speed > POINTER_MAX) { pushX *= POINTER_MAX / speed; pushY *= POINTER_MAX / speed; }
        u.uPush.value.set(pushX, pushY);
        u.uStroking.value = 1;
        u.uPaint.value = this._pointerPaint ? PAINT * Math.min(1, Math.hypot(du, dv) / PAINT_FULL) : 0;
      } else {
        u.uPush.value.set(0, 0);
        u.uStroking.value = 0;
        u.uPaint.value = 0;
      }

      // An eddy from the ink knob, a shove from a knock on the case
      u.uSwirl.value.set(0.3 + 0.4 * Math.random(), 0.3 + 0.4 * Math.random(), page.swirl * SWIRL, SWIRL_RADIUS);
      if (page.slosh) u.uSlosh.value.set(page.slosh[0], page.slosh[1]); else u.uSlosh.value.set(0, 0);
      const pushed = page.swirl !== 0 || page.slosh !== null;
      page.swirl = 0;
      page.slosh = null;

      // A page being swapped: its type fades into ink, then the new page goes in and writes itself
      u.uRelease.value = page.dissolving ? RELEASE * 2 * dt / DISSOLVE : 0;
      u.uLoose.value = page.dissolving ? LOOSE_STIR * dt : 0;
      let installed = false;
      if (page.pending && (page.pending.wait -= dt) <= 0) {
        const next = page.pending;
        page.pending = null;
        page.dissolving = false;
        this._install(page, next.type, next.lines);
        this._render(m.zero, page.state.read);
        this._render(m.zero, page.state.write);
        page.clock = -next.delay;
        page.busy = next.delay + page.writeTime + SETTLE;
        page.flush = FLUSH_TIME;
        page.nextDrop = 0.5 + Math.random();          // and soon after it is written, a first drop of ink falls on it
        installed = true;
      }

      // A page that is written, dry and untouched adds nothing and does not change
      if (installed) { if (drop) page.drops.unshift(drop); continue; }      // the new page goes in on this step; a drop that was due waits for the next
      if (page.busy <= 0 && !drop && i !== stroked && !pushed && !page.dissolving) continue;
      page.busy -= dt;
      this._usePage(page);
      this._render(m.injectDye, dye.read);             // its leaks, dissolving glyphs, brush and drop, added to the dye
      this._render(m.injectVelocity, velocity.read);   // the matching pushes, added to the velocity
      this._render(m.state, page.state.write);         // written / wet move on
      swap(page.state);
    }

    // --- Where the words stand ---------------------------------------------------------------
    this._render(m.dividers, this._solid);             // the walls between the pages' sides, then each page's words on its own side
    for (let i = 0; i < pages.length; i++) {
      const page = pages[i];
      page.flush = Math.max(0, page.flush - dt);
      if ((page.clock === -Infinity || page.dissolving) && !page.covered) continue;
      this._usePage(page);
      u.uFlush.value = Math.min(1, page.flush / 0.4);        // fades out over its last moments
      this._render(m.solid, this._solid);
    }
    this._render(m.walls, this._walls);

    // --- The water ---------------------------------------------------------------------------
    this._render(m.curl, this._curl);
    this._render(m.forces, velocity.write);
    swap(velocity);
    this._render(m.divergence, this._divergence);
    for (let k = 0; k < PRESSURE_ITERATIONS; k++) {
      u.uKeep.value = k === 0 ? PRESSURE_KEEP : 1;
      this._render(m.pressure, pressure.write);
      swap(pressure);
    }
    this._render(m.project, velocity.write);
    swap(velocity);
    this._render(m.predict, this._predicted);          // the dye rides the divergence-free velocity
    this._render(m.correct, dye.write);
    swap(dye);
    this._render(m.advect, velocity.write);
    swap(velocity);
  }

  // Give a page its type: where its lines are, how long each takes to write, and its glyph field
  // (g = the type's coverage, r = that coverage blurred: the halo that marks out the solid around each word).
  // Each line's inked span comes from the caller (x0, x1) or, failing that, from reading the field back.
  _install(page, type, source) {
    const u = this._uniforms, m = this._materials;
    const [pageWidth, pageHeight] = this._pageSize, [glyphWidth, glyphHeight] = this._glyphSize;
    page.type = type;
    page.lineCount = Math.min(source.length, this._maxLines);
    page.writeTime = FOOT_TIME;
    const marked = source.some((line) => line.big);       // pages that mark their display lines seep only from those
    for (let l = 0; l < page.lineCount; l++) {
      const line = source[l];
      // pages.json counts rows from the top of the page; page v runs up from the bottom
      page.lines[4 * l] = 1 - line.y1 / pageHeight;
      page.lines[4 * l + 1] = 1 - line.y0 / pageHeight;
      page.lines[4 * l + 2] = -1;
      page.lines[4 * l + 3] = line.dur || LINE_TIME;
      page.seeps[l] = marked ? (line.big ? 1 : 0) : 1;
      page.writeTime += page.lines[4 * l + 3];
    }
    page.footHead = -1;

    this._usePage(page);
    const sigma = HALO_RADIUS * (pageWidth / 1600) / GLYPH_SCALE;   // in glyph-field texels
    this._render(m.coverage, page.glyph);
    u.uSource.value = page.glyph.texture;
    u.uBlurStep.value.set(sigma / glyphWidth, 0);
    this._render(m.blur, this._scratch);
    u.uSource.value = this._scratch.texture;
    u.uBlurStep.value.set(0, sigma / glyphHeight);
    this._render(m.blur, page.glyph);

    const spans = page.spans;
    const given = source.slice(0, page.lineCount).every((line) => line.x1 > line.x0);     // (true of a page with no lines at all: nothing on it need be looked for)
    if (given) {
      for (let l = 0; l < page.lineCount; l++) {
        spans[2 * l] = source[l].x0 / pageWidth - HEAD_MARGIN;
        spans[2 * l + 1] = source[l].x1 / pageWidth + HEAD_MARGIN;
      }
      spans[2 * page.lineCount] = 0;
      spans[2 * page.lineCount + 1] = 1;
      return;
    }
    const pixels = this._pixels;
    this._renderer.readRenderTargetPixels(page.glyph, 0, 0, glyphWidth, glyphHeight, pixels);
    for (let l = 0; l <= page.lineCount; l++) { spans[2 * l] = glyphWidth; spans[2 * l + 1] = -1; }
    for (let y = 0; y < glyphHeight; y++) {
      const v = (y + 0.5) / glyphHeight;             // row 0 of a render target is the bottom of the page
      let l = page.lineCount;                        // same rule as the state shader: the lower line wins, else the last pass
      for (let k = 0; k < page.lineCount; k++) if (v >= page.lines[4 * k] && v <= page.lines[4 * k + 1]) l = k;
      for (let x = 0; x < glyphWidth; x++) {
        if (pixels[4 * (y * glyphWidth + x) + 1] > 16) {
          spans[2 * l] = Math.min(spans[2 * l], x);
          spans[2 * l + 1] = Math.max(spans[2 * l + 1], x + 1);
        }
      }
    }
    for (let l = 0; l <= page.lineCount; l++) {
      const empty = spans[2 * l + 1] < 0;            // no type found there: sweep the full width
      spans[2 * l] = empty ? 0 : spans[2 * l] / glyphWidth - HEAD_MARGIN;
      spans[2 * l + 1] = empty ? 1 : spans[2 * l + 1] / glyphWidth + HEAD_MARGIN;
    }
  }

  // Take in a picture of words laid over a page (see setCover): its halo, made as a page's own type's is
  _cover(page, words) {
    const u = this._uniforms, m = this._materials;
    const [glyphWidth, glyphHeight] = this._glyphSize;
    if (!page.cover) page.cover = mask(glyphWidth, glyphHeight);
    u.uType.value = words;
    u.uTypeFlip.value = words.flipY ? 0 : 1;
    const sigma = HALO_RADIUS * (this._pageSize[0] / 1600) / GLYPH_SCALE;
    this._render(m.coverage, page.cover);
    u.uSource.value = page.cover.texture;
    u.uBlurStep.value.set(sigma / glyphWidth, 0);
    this._render(m.blur, this._scratch);
    u.uSource.value = this._scratch.texture;
    u.uBlurStep.value.set(0, sigma / glyphHeight);
    this._render(m.blur, page.cover);
  }

  // Point the page uniforms at one page
  _usePage(page) {
    const u = this._uniforms;
    u.uCover.value = page.cover ? page.cover.texture : page.glyph.texture;      // (some picture must be there; uCoverOn says whether it counts)
    u.uCoverOn.value = page.covered ? 1 : 0;
    u.uCoverShift.value = page.coverShift;
    u.uType.value = page.type;
    u.uTypeFlip.value = page.type.flipY ? 0 : 1;
    u.uTypeDecode.value = page.type.colorSpace === THREE.NoColorSpace ? 1 : 0;   // otherwise the GPU hands over linear values
    u.uGlyph.value = page.glyph.texture;
    u.uState.value = page.state.read.texture;
    u.uWindow.value = page.window;
    u.uInk.value = page.ink;
    u.uLines.value = page.lines;
    u.uSeeps.value = page.seeps;
    u.uLineCount.value = page.lineCount;
    u.uFootHead.value = page.footHead;
    u.uSolidOn.value = page.dissolving ? 0 : 1;
    u.uDissolving.value = page.dissolving ? 1 : 0;
  }

  // Draw one pass with `material` into `target`. The tank samplers always point at the buffers
  // currently holding the tank, and a pass either writes a pair's other buffer (the caller then
  // swaps) or adds into the current one without sampling it, so nothing reads what it writes.
  _render(material, target) {
    const u = this._uniforms;
    u.uVelocity.value = this._velocity.read.texture;
    u.uDye.value = this._dye.read.texture;
    u.uPressure.value = this._pressure.read.texture;
    this._quad.material = material;
    this._renderer.setRenderTarget(target);
    this._renderer.render(this._quad, this._camera);
  }

  // Renderer state around our passes. They only ever draw into this module's own targets, which
  // carry their own viewport and scissor, and nothing is ever cleared, so the caller's viewport,
  // scissor and clear colour are never touched; putting the caller's target back restores the rest.
  _begin() {
    const renderer = this._renderer, saved = this._saved;
    saved.target = renderer.getRenderTarget();
    saved.face = renderer.getActiveCubeFace();
    saved.mip = renderer.getActiveMipmapLevel();
    saved.autoClear = renderer.autoClear;
    saved.xr = renderer.xr.enabled;
    renderer.autoClear = false;
    renderer.xr.enabled = false;
  }

  _end() {
    const renderer = this._renderer, saved = this._saved;
    renderer.setRenderTarget(saved.target, saved.face, saved.mip);
    renderer.autoClear = saved.autoClear;
    renderer.xr.enabled = saved.xr;
  }
}
