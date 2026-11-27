// The chapters' divisions as a liquid. Where a chapter's colour meets the paper, the colour is a dense dyed liquid
// lying on a clear one: its plumes fall into the paper with rolled heads, the paper rises into the colour in tongues,
// and inside them the two are half mixed and translucent (Rayleigh-Taylor, as ink let into water). One liquid is baked
// once, in a worker, with a fixed seed (bleed_bake.js): its kept frames, every second step of the liquid's time, and how
// far the liquid moves between them. The reader's place picks the time, so every frame is a function of the scroll
// alone, the same scrolling down or up; between two kept frames each is carried along the liquid's own motion to the
// moment between (never a cross-fade). The clear liquid is stratified below, so the plumes come to rest above the next
// chapter's words; the time eases in and out as the division crosses the window, so the motion never stops dead.
//
// The same periodic liquid serves every division: each takes its own stretch of it (and its mirror), at its own size.
// At a field's foot the colour lies above; at its top the liquid is turned over (the colour rises), as a lighter liquid
// below a heavier one does. A dome keeps its shape and its rise: the liquid's interface follows the dome's curve and its
// plumes still fall straight down, and there it is finer (a material edge, not a second dive).
// Colour: by day the dye absorbs (Beer-Lambert over the paper, so a thin tint is clean and the field is exactly its
// token); at night it is lit dye in dark water, giving back light where it is thick. Both read live from the page's
// tokens. Where the real paper lies under it, it is laid as the least cover over that paper (its grain shows through
// thin dye); where the field's colour has been cut back, opaque.
//
// One canvas, fixed over the window, under the visuals' balls and the words (site.css: the bl- block), drawn only while
// a division is in the window. site.js calls update() once a frame, after its own; it says where the liquid lies under
// the bar and the notice, for their veils and slips.
// (1536 cells across, so even the finer domes never repeat across a window; a phone, whose window is narrow, bakes half
// as wide, the same liquid in law)
const COARSE = matchMedia('(pointer: coarse)').matches;
// The kept frames: the liquid's calm start every 4 steps (the domes' material edge, steps 24 to 72), then the dye
// front every 3 (72 to 168): never a blend of two frames (each in-between is carried along the liquid's own motion),
// always the same number of steps between two frames of a stretch, so its pace never surges or stalls
const SEG = [24, 4, 72, 3, 168];
const AT = [];
for (let t = SEG[0]; t < SEG[2]; t += SEG[1]) AT.push(t);
for (let t = SEG[2]; t <= SEG[4]; t += SEG[3]) AT.push(t);
const BAKE = { nx: COARSE ? 768 : 1536, ny: 304, vf: 4, at: AT, frames: AT.length, seed: 11, gravity: 0.12, visc: 0.2, vort: 0.02, amp: 10, envMin: 0.05, envPow: 2,
  minWave: 40, slope: 0.6, edge: 0.4112, sA: 0.3937, sB: 0.2589, sTop: 1.4, sC: 0.66, sD: 0.96, sBot: 1.9 };
const DSCALE = 12;                      // (bleed_bake.js: displacements in 1/12 cells)
const IFACE = BAKE.edge * BAKE.ny;      // the interface's row at the start (from the top: the colour above)
const STOP = 250, STOP_EARLY = 230;    // the row the dye's plumes come to rest by (the deepest of them, every frame; and by step 56)
const HEAD = 36;                        // rows at the top that stay the colour whole in every frame
// each division: its size (1: the liquid as baked, about 1.9 css px a cell in a 900 px window), how far the dye may
// reach past the field's edge into the paper (css px: never to the next words), and where along the liquid it lies
// Every division is the whole dye front: the liquid from step `from` on, for `crown` steps at a curve's crown and
// `shoulder` at the window's sides (a rising dome stays calmer at its crown and rolls up at its shoulders; a flat edge
// runs whole everywhere). The domes keep their shape and their rise: the liquid's interface follows the curve and its
// plumes still fall straight down. Join's, between the page's darkest and lightest with its title close under the
// edge, has its interface on the curve itself (`reach` past what the liquid can reach: its row is then the interface's
// own), a little smaller and shorter, its stillest stretch under its title (`quietAt`, a share of the window's width):
// the ink rises out of the dome into the paper, and the paper's tongues in it never reach the title.
const EDGES = {
  'science:top': { size: 1, squash: 1, reach: 110, mirror: 1, from: 72, crown: 60, shoulder: 96 },
  'science:foot': { size: 1, squash: 1, reach: 100, mirror: -1, from: 72, crown: 60, shoulder: 96 },
  'everyone:top': { size: 1, squash: 1, reach: 110, mirror: 1, from: 72, crown: 70, shoulder: 96 },
  'everyone:foot': { size: 1, squash: 1, reach: 80, mirror: -1, from: 72, crown: 70, shoulder: 96 },
  'foundations:top': { size: 1, squash: 1, reach: 150, x: 0.83, mirror: -1, from: 72, crown: 96, shoulder: 96 },
  'foundations:foot': { size: 1, squash: 1, reach: 60, x: 0.05, mirror: 1, from: 72, crown: 96, shoulder: 96 },
  'join-us:top': { size: 0.55, squash: 1, reach: 400, mirror: 1, from: 72, crown: 24, shoulder: 56, quietAt: 0.3 },
};
const QUIET = COARSE ? 533 : 1400;      // (the stillest stretch of the baked liquid, measured: where a dome's crown lies)
const smooth = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

const VERT = `#version 300 es
void main() { vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
uniform sampler2DArray uC;     // the dye, each kept frame a layer (0 clear .. 1 the colour)
uniform sampler2DArray uD;     // how far the liquid moves from each kept frame to the next (cells / ${(127 / DSCALE).toFixed(4)})
uniform vec2 uBuf, uWin;       // the canvas (device px), the window (css px)
uniform float uDpr;
uniform vec3 uEdge;            // the edge: its apex (window y, css px), the dome's height (px), 1 at a field's foot / -1 at its top
uniform vec4 uMap;             // cells per css px across, the edge's row in the liquid, where along it (cells), 1 or -1 (mirrored)
uniform float uSy;             // cells per css px down
uniform vec4 uTime;            // how far through its course the division is (0..1, eased), how many kept frames, the liquid's
                               // step at the start, and (unused)
uniform vec2 uSpan;            // how many steps the liquid runs on over the course: at a dome's crown, at its shoulders
uniform vec4 uSeg;             // the kept frames' schedule: the first's step, steps between, the step that changes at, steps between after
uniform vec3 uPaper, uCol;     // the paper and the chapter's colour (sRGB)
uniform float uNight;          // 0: the dye absorbs (by day); 1: it scatters (the dark night page)
uniform vec4 uLamp;            // night: how bright, the window's middle (y, css px), how tall its pool, how far its rows keep dark (px)
uniform float uBi;             // 1: plain bilinear taps (a phone's GPU)
uniform float uLod;            // the liquid's level of detail where it is drawn finer than a pixel (a fine dome edge): never a crawl
uniform vec4 uKeep;            // the notice's box in the window (css px), and
uniform float uKeepA;          // how far the liquid keeps its tongues out from under it (Foundations' foot, while the notice
                               // stands pale on the ball's dark and the ball's rim crosses it: its words never on paper there)
out vec4 oc;
const vec2 SIZE = vec2(${BAKE.nx}.0, ${BAKE.ny}.0);
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 srgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float tap(float k, vec2 p) { return textureLod(uC, vec3(p / SIZE, k), 0.0).r; }
float soft(float k, vec2 p, float l) { return textureLod(uC, vec3(p / SIZE, k), l).r; }
// a kept frame at p (cells), Catmull-Rom between its cells (9 bilinear taps): its threads stay fine
float frameAt(float k, vec2 p) {
  if (uBi > 0.5 || uLod > 0.5) return textureLod(uC, vec3(p / SIZE, k), uLod).r;
  vec2 t1 = floor(p - 0.5) + 0.5, f = p - t1;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = t1 - 1.0, t3 = t1 + 2.0, t12 = t1 + w2 / w12;
  float r = (tap(k, vec2(t0.x, t0.y)) * w0.x + tap(k, vec2(t12.x, t0.y)) * w12.x + tap(k, vec2(t3.x, t0.y)) * w3.x) * w0.y
          + (tap(k, vec2(t0.x, t12.y)) * w0.x + tap(k, vec2(t12.x, t12.y)) * w12.x + tap(k, vec2(t3.x, t12.y)) * w3.x) * w12.y
          + (tap(k, vec2(t0.x, t3.y)) * w0.x + tap(k, vec2(t12.x, t3.y)) * w12.x + tap(k, vec2(t3.x, t3.y)) * w3.x) * w3.y;
  return clamp(r, 0.0, 1.0);
}
// the liquid at p at time t: the kept frame before carried forward along the liquid's own motion, the one after carried
// back, so an edge travels between them instead of dissolving (k0, k1, f: the frames and how far between; pa, pb: where
// the liquid at p was in each)
void around(vec2 p, float t, out float k0, out float k1, out float f, out vec2 pa, out vec2 pb) {
  k0 = floor(t); f = t - k0; k1 = min(k0 + 1.0, uTime.y - 1.0);
  vec2 D = textureLod(uD, vec3(p / SIZE, k0), 0.0).rg * ${(127 / DSCALE).toFixed(4)};
  pa = p - f * D; pb = p + (1.0 - f) * D;
}
void main() {
  vec2 css = vec2(gl_FragCoord.x, uBuf.y - gl_FragCoord.y) / uDpr;
  float u = (css.x - 0.5 * uWin.x) / (0.64 * uWin.x);
  float yc = uEdge.x + uEdge.y * (1.0 - sqrt(max(0.0, 1.0 - u * u)));
  float d = css.y - yc;                                   // below the edge (+), css px
  float row = uMap.y + uEdge.z * d * uSy;
  float col = uMap.w * css.x * uMap.x + uMap.z;
  float tau = uTime.z + uTime.x * mix(uSpan.x, uSpan.y, pow(clamp(abs(u) / 0.78, 0.0, 1.0), 1.5));
  float t = clamp(tau < uSeg.z ? (tau - uSeg.x) / uSeg.y : (uSeg.z - uSeg.x) / uSeg.y + (tau - uSeg.z) / uSeg.w, 0.0, uTime.y - 1.0);
  // the near slice, sharp, and a far one deeper in the tank (the same liquid, mirrored and further along), out of focus:
  // their optical densities add, so where both are whole the colour is exactly the field's
  float k0, k1, f; vec2 pa, pb;
  around(vec2(col, row), t, k0, k1, f, pa, pb);
  float cn = mix(frameAt(k0, pa), frameAt(k1, pb), f);
  // (how thick the dye is there, front to back: a real plume is a body, thick through its middle and thin at its edges
  // and in its threads, which the light passes through; the dye blurred over a few cells stands for it)
  float th = clamp(mix(soft(k0, pa, 2.0 + uLod), soft(k1, pb, 2.0 + uLod), f), 0.0, 1.0);
  // (the near slice in focus: where its dye changes quickly, an edge, drawn crisp; where it changes slowly, the
  // half-mixed inside of a plume, left as it is)
  float g = length(vec2(dFdx(cn), dFdy(cn))) * uDpr;
  float crisp = 0.8 * smoothstep(0.03, 0.12, g);
  cn = mix(cn, smoothstep(0.02, 0.98, cn), 0.6);
  cn = mix(cn, smoothstep(0.3, 0.7, cn), crisp);
  around(vec2(0.37 * SIZE.x - col, row + 2.0), t, k0, k1, f, pa, pb);
  float cf = mix(soft(k0, pa, 2.6 + uLod), soft(k1, pb, 2.6 + uLod), f);
  float Dn = clamp(0.78 * cn * (0.35 + 0.65 * pow(th, 0.75)) + 0.22 * cf, 0.0, 1.0);
  if (uKeepA > 0.0) {
    vec2 o = max(uKeep.xy - css, css - uKeep.zw);
    float out1 = length(max(o, 0.0)) + min(max(o.x, o.y), 0.0);
    Dn = mix(Dn, 1.0, uKeepA * (1.0 - smoothstep(0.0, 56.0, out1)) * (1.0 - smoothstep(-40.0, 0.0, uEdge.z * d)));
  }
  vec3 P = lin(uPaper), A = lin(uCol);
  vec3 ab = P * pow(max(A, vec3(1e-4)) / max(P, vec3(1e-4)), vec3(Dn));
  const float KS = 1.6;
  vec3 sc = P + (A - P) * (1.0 - exp(-KS * Dn)) / (1.0 - exp(-KS));
  vec3 O = mix(ab, sc, uNight);
  // night: the dye lit where it is thick and part-mixed, in a pool of light in the window's middle, falling off to the
  // window's sides and dark in the rows of the bar and the notice; never in the pure colour (the field stays its token)
  if (uLamp.x > 0.0) {
    float mixd = clamp(4.0 * Dn * (1.0 - Dn) + 0.6 * (1.0 - smoothstep(0.85, 1.0, Dn)) * Dn, 0.0, 1.0);
    float ux = (css.x - 0.5 * uWin.x) / (0.5 * uWin.x);
    float pool = exp(-1.4 * ux * ux) * smoothstep(0.0, uLamp.w, css.y) * smoothstep(uWin.y, uWin.y - uLamp.w, css.y);
    O += uLamp.x * pool * mixd * (A - P);
  }
  vec3 Os = srgb(O);
  float n = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  // laid as the least cover that gives this colour over the paper: the page's own paper lies under all of it (site.js
  // draws the page while the liquid is in the window, even where the field's cut-back colour would have hidden it), so
  // the paper's grain shows through thin dye and the paper's tongues are the paper itself
  vec3 Pp = uPaper;
  vec3 a3 = max(1.0 - Os / max(Pp, vec3(1e-4)), (Os - Pp) / max(1.0 - Pp, vec3(1e-4)));
  float a = clamp(max(max(a3.r, a3.g), a3.b), 0.0, 1.0);
  // (and the colour whole, opaque: where the field's own flat colour still lies under the liquid's edge, the two are
  // then exactly one colour, whatever the paper's sample says)
  a = max(a, smoothstep(0.93, 0.995, Dn));
  oc = vec4(max(Os - (1.0 - a) * Pp, 0.0) + n * a, a);
}`;

export class Bleed {
  constructor(site) {
    this.site = site;
    this.root = document.documentElement;
    this.ready = false;                 // baked, uploaded, its program made and drawn once
    this.on = false;                    // the fields cut back and the liquid drawn in their place
    this.failed = false;
    this.edges = [];
    this.flags = { top: false, foot: false, footVeil: false, shown: false };
    this.colKey = '';
    this.drawn = '';
    this.queue = [];
    this.got = 0;
    this.uploaded = 0;
    this.coarse = COARSE;
    const c = this.canvas = document.createElement('canvas');
    c.className = 'bl-canvas';
    c.setAttribute('aria-hidden', 'true');
    site.el.appendChild(c);
    this.probe = document.createElement('i');
    this.probe.className = 'bl-probe';
    this.probe.setAttribute('aria-hidden', 'true');
    site.el.appendChild(this.probe);
    this.foot = document.querySelector('.site-foot');
    window.__bleed = this;      // (for the tools that picture and time it)
    if (/[?&]bl=0(&|$)/.test(location.search)) { this.failed = true; c.style.display = 'none'; return; }      // (?bl=0: the hard edges, to compare)
    // (after site.js's own: its listeners were added first, so the site is measured before the liquid is)
    addEventListener('resize', () => this.resize());
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this.resize());
    this.later(() => this.start());
  }

  /** In an idle moment (with a timeout, so it is never put off for good). */
  later(fn) {
    if (window.requestIdleCallback) requestIdleCallback(d => fn(d), { timeout: 1500 });
    else setTimeout(() => fn({ timeRemaining: () => 8 }), 40);
  }

  fail(why) {
    this.failed = true;
    this.ready = false;
    this.cut(false);
    this.canvas.style.display = 'none';
    if (this.worker) { this.worker.terminate(); this.worker = null; }
    console.warn('[bleed] off:', why);
  }

  // ---------- made ready in idle moments, long before the first division ----------

  start() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) { this.fail('no WebGL2'); return; }
    this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.fail('context lost'); });
    // (sized now, while the page loads: a big canvas's first sizing, made later during a glide, cost up to 19 ms)
    this.measure();
    this.size();
    // the liquid, off the main thread
    try {
      this.worker = new Worker(new URL('./bleed_bake.js', import.meta.url));
      this.worker.onmessage = e => { if (e.data.done) { this.bakeMs = e.data.ms; this.worker.terminate(); this.worker = null; return; } this.queue.push(e.data); this.got++; };
      this.worker.onerror = () => this.fail('bake failed');
      this.worker.postMessage({ cfg: BAKE });
    } catch (e) { this.fail('no worker'); return; }
    const K = BAKE.frames, NX = BAKE.nx, NY = BAKE.ny, V = BAKE.vf;
    this.texC = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texC);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 4, gl.R8, NX, NY, K);      // (and three smaller levels: the dye's thickness, and the far slice out of focus)
    this.params(gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    this.texD = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texD);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG8_SNORM, NX / V, NY / V, K);
    this.params(gl.REPEAT);
    this.vao = gl.createVertexArray();
    // the program: compiled in parallel where the driver can, and asked after only in later idle moments
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    const p = this.prog = gl.createProgram();
    this.vs = sh(gl.VERTEX_SHADER, VERT); this.fs = sh(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(p, this.vs); gl.attachShader(p, this.fs);
    gl.linkProgram(p);
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    this.later(d => this.prepare(d));
  }

  params(wrapS) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, wrapS);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** One idle step (each a few milliseconds at most): the program's link asked after, a kept frame or two uploaded, and
   *  once all is in, a first draw (so nothing is compiled on the way into a division). */
  prepare(d) {
    if (this.failed) return;
    const gl = this.gl, t0 = performance.now(), left = () => Math.min(4, d && d.timeRemaining ? d.timeRemaining() : 4) - (performance.now() - t0);
    if (!this.linked) {
      if (this.par && !gl.getProgramParameter(this.prog, this.par.COMPLETION_STATUS_KHR)) { this.later(dd => this.prepare(dd)); return; }
      if (!gl.getProgramParameter(this.prog, gl.LINK_STATUS)) { this.fail('link: ' + (gl.getShaderInfoLog(this.fs) || gl.getProgramInfoLog(this.prog))); return; }
      this.linked = true;
      const u = this.u = {}, n = gl.getProgramParameter(this.prog, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(this.prog, i); u[a.name] = gl.getUniformLocation(this.prog, a.name); }
    }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    while (this.queue.length && left() > 0.8) {
      const f = this.queue.shift(), NX = BAKE.nx, NY = BAKE.ny, V = BAKE.vf;
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texC);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, f.k, NX, NY, 1, gl.RED, gl.UNSIGNED_BYTE, f.c);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texD);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, f.k, NX / V, NY / V, 1, gl.RG, gl.BYTE, f.d);
      this.uploaded++;
    }
    if (this.uploaded < BAKE.frames) { this.later(dd => this.prepare(dd)); return; }
    if (!this.mipped) { this.mipped = true; gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texC); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.later(dd => this.prepare(dd)); return; }
    // a first draw, into one pixel, where no one sees it
    this.measure();
    this.colours();
    this.size();
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    if (this.edges.length) this.drawEdge(this.edges[0], { tk: 0.5, apex: 0 });
    gl.disable(gl.SCISSOR_TEST);
    this.ready = true;
    console.log('[bleed] ready: baked in ' + this.bakeMs + ' ms');
  }

  // ---------- geometry ----------

  /** Where each division lies (from site.js's own measure), the size of its liquid, and how far the field's flat colour
   *  is cut back to make room for it. On resize, and once when ready. */
  measure() {
    const site = this.site, at = site.at;
    if (!at) return;
    const H = this.H = site.H || innerHeight, W = this.W = document.documentElement.clientWidth;
    this.siteTop = site.story.top + site.el.offsetTop;          // (the site's top in the document: its place in the window is the scroll's)
    const cpx = Math.min(2.4, Math.max(1.4, H / 480));           // css px a cell of the liquid at size 1
    const edges = [];
    for (const m of at.chapters) {
      if (m.field === null) continue;
      const key = (m.el.className.match(/\bc-(red|amber|azure|ink)\b/) || [])[1];
      const dome = m.el.querySelector('.field > .dome'), field = m.el.querySelector('.field');
      for (const kind of ['top', 'foot']) {
        const o = EDGES[m.id + ':' + kind];
        if (!o || !key || !dome) continue;
        const cps = cpx * o.size, cpy = cps * o.squash, flip = kind === 'foot' ? 1 : -1;
        const stop = o.from + Math.max(o.crown, o.shoulder) <= 56 ? STOP_EARLY : STOP;
        const lineRow = Math.max(IFACE + 12, Math.min(BAKE.ny - 8, stop - o.reach / cpy));
        const d = m.dome;
        // (where along the liquid: a dome's crown, the window's middle, on its stillest stretch)
        const x = d > 0 ? (((QUIET - o.mirror * (o.quietAt === undefined ? 0.5 : o.quietAt) * W / cps) % BAKE.nx) + BAKE.nx) % BAKE.nx : o.x * BAKE.nx;
        const e = { id: m.id, kind, key, m, field, dome, flip, cps, cpy, lineRow, d,
          apexDoc: kind === 'top' ? m.field : m.field + m.fieldH - d,          // (the curve's highest point, in the site)
          colourExt: lineRow * cpy, paperExt: (BAKE.ny - lineRow) * cpy, ifaceExt: (lineRow - IFACE) * cpy, reach: o.reach,
          x, mirror: o.mirror, from: o.from, crown: o.crown, shoulder: o.shoulder, sag: d * (1 - Math.sqrt(1 - Math.pow(0.5 / 0.64, 2))) };     // (how much lower the curve is at the window's sides)
        e.cut = Math.max(0, e.colourExt - 0.6 * HEAD * cpy);
        edges.push(e);
      }
    }
    this.edges = edges;
    this.noteAt();
    if (this.on) this.cut(true);
  }

  /** The notice's box in the window (its copy over the site; measured once it is laid out, which is only in the site). */
  noteAt() {
    const nb = this.foot && this.foot.querySelector('.note'), r = nb ? nb.getBoundingClientRect() : null, H = this.H, W = this.W;
    this.noteOk = !!(r && r.height);
    this.note = this.noteOk ? [r.top - 8, r.bottom + 8] : [H - 72, H - 16];
    this.noteBox = this.noteOk ? [r.left - 8, r.top - 8, r.right + 8, r.bottom + 8] : [16, H - 72, 0.5 * W, H - 16];
  }

  size() {
    const dpr = this.dpr = Math.min(devicePixelRatio || 1, this.coarse ? 1.25 : 1.5);
    const w = Math.round(this.W * dpr), h = Math.round(this.H * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.drawn = '';
  }

  resize() {
    if (!this.gl || this.failed) return;
    this.measure();
    this.size();
    this.colKey = '';
  }

  /** The fields' flat colour cut back to where the liquid begins (or given back). Set on each field, never the root. */
  cut(on) {
    for (const m of this.site.at ? this.site.at.chapters : []) {
      const f = m.el.querySelector('.field');
      if (!f) continue;
      if (!on) { f.classList.remove('bl-on'); continue; }
      const top = this.edges.find(e => e.m === m && e.kind === 'top'), foot = this.edges.find(e => e.m === m && e.kind === 'foot');
      f.style.setProperty('--bl-top', (top ? top.cut : 0).toFixed(1) + 'px');
      f.style.setProperty('--bl-foot', (foot ? foot.cut : 0).toFixed(1) + 'px');
      f.classList.add('bl-on');
    }
  }

  // ---------- colours, read from the page's own tokens when the hour (or the paper's sample) changes ----------

  colours() {
    const st = this.root.style, cl = this.root.classList;
    const key = st.getPropertyValue('--dark') + '|' + st.getPropertyValue('--gl-paper') + '|' + cl.contains('night-in') + cl.contains('dusk');
    if (key === this.colKey) return false;
    this.colKey = key;
    const cv = this.px || (this.px = document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
    const rgb = s => {
      const m = /^color\((srgb-linear|srgb)\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)/.exec(s);
      if (m) { const v = [+m[2], +m[3], +m[4]].map(x => Math.min(1, Math.max(0, x))); return m[1] === 'srgb' ? v : v.map(x => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)); }
      cv.clearRect(0, 0, 1, 1); cv.fillStyle = '#000'; cv.fillStyle = s; cv.fillRect(0, 0, 1, 1);
      const d = cv.getImageData(0, 0, 1, 1).data;
      return [d[0] / 255, d[1] / 255, d[2] / 255];
    };
    this.probe.style.color = 'var(--gl-paper, rgb(246, 243, 236))';
    this.paper = rgb(getComputedStyle(this.probe).color);
    const L = c => c.map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
    const Lp = L(this.paper);
    this.col = {};
    for (const e of this.edges) {
      if (this.col[e.key]) continue;
      const c = rgb(getComputedStyle(e.dome).backgroundColor), dl = L(c) - Lp;
      this.col[e.key] = { c, scat: Math.min(1, Math.max(0, 0.5 + dl / 0.02)) };      // (a colour lighter than its paper scatters; a darker one absorbs)
    }
    this.night = Math.min(1, Math.max(0, (0.25 - Lp) / 0.2));        // (how dark the page is: the lamp's share)
    this.drawn = '';
    return true;
  }

  // ---------- every frame ----------

  /** Once a frame, from site.js update(), after the site has placed everything. Returns where the liquid lies under the
   *  bar's and the notice's rows (for their veils and slips). */
  update(active) {
    const fl = this.flags;
    fl.top = fl.foot = fl.footVeil = fl.shown = false;
    if (!this.ready || this.failed) return fl;
    if (!active) { if (this.shown) { this.shown = false; this.canvas.style.display = 'none'; } this.drawn = ''; return fl; }
    const H = this.H, sy = scrollY - this.siteTop, still = this.site.still;
    if (!this.noteOk) this.noteAt();
    if (!this.noteEl) this.noteEl = this.foot && this.foot.querySelector('.note');
    // what of each division is in the window
    const vis = [];
    for (const e of this.edges) {
      const apex = e.apexDoc - sy, lo = apex, hi = apex + e.sag;
      const top = e.flip > 0 ? lo - e.colourExt : lo - e.paperExt, bot = e.flip > 0 ? hi + e.paperExt : hi + e.colourExt;
      if (bot <= 0 || top >= H) continue;
      // its time: from the moment the liquid's working part (the interface to the plumes' reach) comes up into the
      // window to the moment it has gone out of the top, eased at both ends; (asked for less motion: one still moment)
      const zt = e.flip > 0 ? lo - e.ifaceExt - 40 : lo - e.reach, zb = e.flip > 0 ? hi + e.reach : hi + e.ifaceExt + 40;
      const s = Math.min(1, Math.max(0, (H - zt) / (H + zb - zt)));
      const tk = still ? 0.62 : smooth(s);
      // (Foundations' foot: while the camera comes out of its ball the notice stands pale on the ball's dark, and the
      // ball's rim then crosses it; the liquid there keeps its tongues of paper out from under the notice until the
      // ball has gone from under it, and lets them come as the division comes on: a function of the scroll alone)
      // (and whatever the window's shape, never while site.js has the notice pale on the ball: its own class, as the
      // site set it for the frame before; at 1440x900 the ball leaves the notice at s 0.07, inside the eased part)
      const pale = this.noteEl && this.noteEl.classList.contains('df-pale');
      const keep = e.id === 'foundations' && e.kind === 'foot' ? (pale ? 1 : 1 - smooth((s - 0.09) / 0.06)) : 0;
      vis.push({ e, apex, top: Math.max(0, top), bot: Math.min(H, bot), tk, keep });
      if (top < 104 && bot > 0) fl.top = true;
      if (bot > H - 86) fl.footVeil = true;
      // (the notice stands in ink on any mix of a colour and the paper; on Join's, whose two sides are the page's
      // darkest and lightest, it keeps its slip, as it does at every hard edge, and site.js turns it at the edge)
      if (e.id !== 'join-us' && top < this.note[1] && bot > this.note[0]) fl.foot = true;
    }
    if (!this.on) {
      if (vis.length) { fl.top = fl.foot = fl.footVeil = false; return fl; }      // (never swapped in while a division is in the window: it waits until none is)
      this.on = true;
      this.cut(true);
    }
    const show = fl.shown = vis.length > 0;
    if (show !== this.shown) { this.shown = show; this.canvas.style.display = show ? 'block' : 'none'; }
    if (!show) { this.drawn = ''; return fl; }
    this.colours();
    const key = vis.map(v => v.e.id + v.e.kind + v.apex.toFixed(2) + ':' + v.tk.toFixed(4) + ':' + v.keep.toFixed(3)).join('|') + this.colKey;
    if (key === this.drawn) return fl;
    this.drawn = key;
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    for (const v of vis) {
      const y0 = Math.floor(v.top * this.dpr), y1 = Math.ceil(v.bot * this.dpr);
      gl.scissor(0, this.canvas.height - y1, this.canvas.width, y1 - y0);
      this.drawEdge(v.e, v);
    }
    gl.disable(gl.SCISSOR_TEST);
    return fl;
  }

  drawEdge(e, v) {
    const gl = this.gl, u = this.u, col = (this.col && this.col[e.key]) || { c: [0.5, 0.5, 0.5], scat: 0 };
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texC); gl.uniform1i(u.uC, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texD); gl.uniform1i(u.uD, 1);
    gl.uniform2f(u.uBuf, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uWin, this.W, this.H);
    gl.uniform1f(u.uDpr, this.canvas.width / this.W);
    gl.uniform3f(u.uEdge, v.apex, e.d, e.flip);
    gl.uniform4f(u.uMap, 1 / e.cps, e.lineRow, e.x, e.mirror);
    gl.uniform1f(u.uSy, 1 / e.cpy);
    gl.uniform4f(u.uTime, v.tk, BAKE.frames, e.from, 0);
    gl.uniform2f(u.uSpan, e.crown, e.shoulder);
    gl.uniform4f(u.uSeg, SEG[0], SEG[1], SEG[2], SEG[3]);
    gl.uniform3fv(u.uPaper, this.paper || [0.96, 0.95, 0.93]);
    gl.uniform3fv(u.uCol, col.c);
    gl.uniform1f(u.uNight, col.scat);
    gl.uniform4f(u.uLamp, 1.2 * (this.night || 0) * col.scat, 0.5 * this.H, 0.42 * this.H, 110);
    gl.uniform1f(u.uBi, this.coarse ? 1 : 0);
    gl.uniform1f(u.uLod, Math.max(0, Math.log2(Math.max(1 / e.cps, 1 / e.cpy) * this.W / this.canvas.width)));
    gl.uniform4fv(u.uKeep, this.noteBox || [0, 0, 0, 0]);
    gl.uniform1f(u.uKeepA, v.keep || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // ---------- for checking (tools only) ----------

  /** The canvas's pixels as they are drawn for the place the page is at, as one number (tools only: the same place
   *  reached from above and from below must give the same number, the frame being the scroll's alone). */
  checksum() {
    if (!this.shown) return null;
    this.drawn = '';
    this.update(true);
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height, px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let a = 0;
    for (let i = 0; i < px.length; i += 4) a = (Math.imul(a, 31) + px[i] + px[i + 1] * 3 + px[i + 2] * 7 + px[i + 3] * 11) >>> 0;
    return a;
  }

  /** Try other settings for one division (tools only): bleed.tune('join-us:top', { size: 0.8 }). */
  tune(key, o) { Object.assign(EDGES[key], o); this.measure(); this.drawn = ''; return EDGES[key]; }

  /** The GPU's time for one full frame of what is drawn now (n draws in one timer query), ms. */
  async gpu(n = 24) {
    const gl = this.gl, ext = gl && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return 'no timer';
    if (!this.shown) return 'nothing drawn here';
    const q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    for (let i = 0; i < n; i++) { this.drawn = ''; this.update(true); }
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    for (let k = 0; k < 300; k++) {
      await new Promise(r => requestAnimationFrame(r));
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) {
        const bad = gl.getParameter(ext.GPU_DISJOINT_EXT), ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
        gl.deleteQuery(q);
        return bad ? 'disjoint' : +(ns / 1e6 / n).toFixed(3);
      }
    }
    return 'timeout';
  }
}
