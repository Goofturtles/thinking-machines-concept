// The hero: three machines on a bench, live.
// The scene is the Blender one (assets/poster.jpg): the same meshes, and light that was baked from that very
// room. What is live on top of it:
//   the ink on the screens, which flows around the words (ink.js)
//   the light, which follows the visitor's own clock from midday sun to a room lit by its screens (sky.js)
//   the story the scroll tells: the room, then the camera going into the largest machine's screen, where the
//     lab's aims are told on its page, each in an ink of its own (story.js)
//   the knobs, lamps and cases, which can be turned, switched and knocked (controls.js)

import * as THREE from '../vendor/three187/build/three.module.js';
import { EXRLoader } from '../vendor/three187/examples/jsm/loaders/EXRLoader.js';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, NoiseEffect, BlendFunction, DepthOfFieldEffect } from '../vendor/postprocessing639/build/index.js';
import { makeLit, makeTube, makeGlass, dayAndNight, orangePeel, sun } from './materials.js';
import { StaticPages } from './pages.js';
import { Sky, lookAt, LOWEST } from './sky.js';
import { Story, CUT, THROUGH, DIVE_END, DIVE_SPEED } from './story.js';
import { Controls } from './controls.js';
import { Site } from './site.js';
import { Visuals } from './visuals.js';
import { Glide } from './glide.js';

const LAB = 'assets/lab/';
const PAGES = 'assets/pages/';
const INSET = [1.03, 1.03];            // how far the picture reaches across the tube face: just past its edge all round, so the lit page meets the bezel and no dark surround shows beside it
const LINE_REACH = 0.945;              // how much of the face's width the warm-up line crosses (what the loader's still was drawn with: see the lines further down, and tools/wake_check.js)
const BARREL = 0.045;                  // how far the picture bulges
const STEP = Math.PI / 3;              // one click of a knob
const LINE = 0.2;                      // how far open a tube is while it shows only its warm-up line (see makeTube)
const MAX_PIXELS = 5.2e6;              // the most pixels the scene is ever drawn at
const NAMES = ['Inkling 2 Mini', 'Inkling 2 Small', 'Inkling'];
const PAGE_NAMES = ['the tagline', 'an aim of the lab', 'that aim in full', 'its size', 'a Tinker call', 'a research post'];
const COLOURS = [['#EF402C', 'red'], ['#0E9972', 'emerald'], ['#0387E7', 'azure'], ['#FFCE52', 'yellow']];      // the brand's own, for the machine that can be recoloured
const INK_OF = { '#FFCE52': '#F0A016' };   // a yellow machine writes in amber: plain yellow is lost on paper
const PAPER = '#F6F3EC';                   // the paper of every page
const REF = [1440, 900];                   // the picture the scene is composed in: every window shows this picture, scaled and placed to suit it (see measure() in story.js)
const BLANK = -1;                          // a page with nothing written on it
const DAY = { ink: [22, 19, 15], paper: [243, 243, 242] }, NIGHT = { ink: [241, 236, 228], paper: [14, 13, 12] };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = new URLSearchParams(location.search);
const beamBoost = +(query.get('beams') || 1);          // (for checking where the sunbeams fall: ?beams=10)

const root = document.documentElement;
const canvas = document.getElementById('lab');
const pin = document.getElementById('pin');
const wake = window.__wake || { set() {}, fail() {}, done: true };      // the loader in index.html: it shows how far along this is
const hint = document.getElementById('hint');
const clock = document.getElementById('clock');
const status = document.getElementById('status');

let failed = false;
function fail(err) {
  // No WebGL, or something failed to load: the finished still stands in for the live scene,
  // and the chapters become an ordinary page under it.
  if (failed) return;
  failed = true;
  console.error(err);
  wake.fail();
  for (const name of ['--ink', '--paper', '--rule', '--dark']) root.style.removeProperty(name);      // (NIGHT: the loader's fail() keeps the visitor's hour, and lays the night's still)
  const onWall = document.querySelector('.chapter[data-name="hero"]');      // the hero's caption was being placed on the wall: as plain text it has no such place
  if (onWall) onWall.style.transform = '';
  for (const el of document.querySelectorAll('.chapter.wide')) { el.style.transform = ''; el.style.visibility = ''; el.style.removeProperty('--ph'); el.classList.remove('on-card'); }      // (nor have the lab's captions their panels)
}

// the sections below the scene come up as they are reached
const reached = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('seen'); reached.unobserve(e.target); } }, { threshold: 0.12 });
document.querySelectorAll('.next').forEach(s => reached.observe(s));

start().catch(fail);

async function start() {
  if (query.has('nogl')) throw new Error('the plain page was asked for with ?nogl');      // for looking at the page as it is without WebGL
  let shown = false;                                      // whether the live scene has taken the loader's place
  let late = false;                                       // the page was opened already scrolled into the story (a link to a chapter, a reload part-way down): no opening is played
  const alive = () => { if (wake.failed) throw new Error('the page fell back to its plain form before the scene was ready'); };
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('WebGL 2 is needed');
  if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) throw new Error('this graphics card cannot draw to half-float pictures');
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvas.addEventListener('webglcontextlost', ev => {
    ev.preventDefault();
    fail(new Error('the graphics context was lost'));
    if (shown) {                                          // it was running: say what happened, from the top of the page it has become
      const note = document.getElementById('stopped');
      if (note) note.hidden = false;
      scrollTo({ top: 0, behavior: 'instant' });
    }
  });
  alive();
  status.textContent = 'The scene is loading.';

  // ---------- the light of the hour ----------
  const asked = /^(\d{1,2}):(\d{2})$/.exec(query.get('t') || '');
  const sky = new Sky({ fixed: asked ? (+asked[1] % 24) * 60 + (+asked[2] % 60) : null });
  let look = sky.step(0);

  // ---------- load ----------
  const small = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;      // phones and tablets (not a narrow window on a desktop): lighter ink, smaller page pictures, later pages fetched afterwards
  let done = 0, wanted = 0;
  const total = small ? 41 : 56;                          // how many downloads the loader waits for
  const track = p => { wanted++; return p.then(v => { done++; wake.set(0.05 + 0.9 * done / Math.max(wanted, total)); return v; }); };
  // Downloads go a few at a time, and one that fails is tried again: a busy or flaky connection should not cost the visitor the scene.
  let flying = 0;
  const waiting = [];
  const fetching = async (job, tries = 3) => {
    if (flying >= 4) await new Promise(go => waiting.push(go)); else flying++;
    try {
      for (let n = 1; ; n++) {
        try { return await job(); } catch (err) { if (n >= tries) throw err; await new Promise(r => setTimeout(r, 350 * n)); }
      }
    } finally {
      const next = waiting.shift();
      if (next) next(); else flying--;
    }
  };
  const get = (url, as) => fetching(() => fetch(url).then(r => { if (!r.ok) throw new Error(url + ' answered ' + r.status); return r[as](); }));
  const [data, parts, bin, book] = await Promise.all([
    track(get(LAB + 'scene.json', 'json')), track(get(LAB + 'lab.json', 'json')), track(get(LAB + 'lab.bin', 'arrayBuffer')), track(get(PAGES + 'pages.json', 'json')),
  ]);
  alive();

  const exr = new EXRLoader();
  const img = new THREE.TextureLoader();
  const bitmaps = typeof createImageBitmap === 'function' ? new THREE.ImageBitmapLoader() : null;
  if (bitmaps && small) bitmaps.setOptions({ premultiplyAlpha: 'none', resizeWidth: book.size[0] / 2, resizeHeight: book.size[1] / 2, resizeQuality: 'high' });
  const lightMap = async name => {
    const t = await track(fetching(() => img.loadAsync(LAB + name)));
    t.channel = 1; t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    return t;
  };
  const light = async l => { const [a, b, c, d] = await Promise.all([lightMap(l.a), lightMap(l.b), lightMap(l.c), lightMap(l.d)]); return { a, b, c, d }; };
  const colour = async (url, repeat) => {
    const t = await track(fetching(() => img.loadAsync(url)));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  // A page's type: decoded off the main thread where the browser can, and never mip-mapped (it is drawn 1:1 into its page)
  const type = async url => {
    let t;
    if (bitmaps) { t = new THREE.Texture(await fetching(() => bitmaps.loadAsync(url))); t.flipY = false; t.needsUpdate = true; }
    else t = await fetching(() => img.loadAsync(url));
    t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter;
    return t;
  };
  const pmrem = new THREE.PMREMGenerator(renderer);
  const probe = async url => {
    const t = await track(fetching(() => exr.loadAsync(LAB + url)));
    t.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(t).texture;
    t.dispose();
    return env;
  };

  const flats = Promise.all([light(data.light.bench), light(data.light.upstand), light(data.light.wall), colour(LAB + 'oak.jpg', true)]);
  const machines = await Promise.all(data.machines.map(async (m, k) => {
    const [lit, env, night, plate, first] = await Promise.all([light(m.light), probe(m.probe), probe(m.probe_night), colour(LAB + m.plate + '.png'), track(type(PAGES + book.machines[k][0].type))]);
    return {
      ...m, index: k, name: NAMES[k], light: lit, env, night, plate, types: [first],
      channel: 0,                       // which of its pages it shows
      power: true,                      // switched on by its lamp
      started: false,                   // turns true when the opening reaches it
      on: 0, lamp: 0, written: false,   // how far the tube has opened, how bright its lamp is, whether its page has been written
      rock: new THREE.Vector2(), rockSpeed: new THREE.Vector2(),      // how far it is tipped on its feet, back and to the side (radians), and how fast that is changing
      shade: COLOURS.findIndex(c => c[0] === m.colour),      // which of the brand's colours its case is now
    };
  }));

  // Every page of every machine is fetched and handed to the graphics card before the scene is shown, so turning
  // to one never waits for a download or a picture being decoded. (Phones fetch the later pages once the scene is up.)
  alive();
  const nothing = new THREE.CanvasTexture(Object.assign(document.createElement('canvas'), { width: 4, height: 4 }));      // the type of a blank page: none
  nothing.colorSpace = THREE.SRGBColorSpace; nothing.generateMipmaps = false; nothing.minFilter = nothing.magFilter = THREE.LinearFilter;
  const typeLoads = new Map();
  const ensureType = (k, c) => {
    if (c === BLANK) return Promise.resolve(nothing);
    if (machines[k].types[c]) return Promise.resolve(machines[k].types[c]);
    const key = k + ':' + c;
    if (!typeLoads.has(key)) {
      typeLoads.set(key, type(PAGES + book.machines[k][c].type).then(t => { machines[k].types[c] = t; renderer.initTexture(t); return t; },
        err => { typeLoads.delete(key); throw err; }));                            // a page that failed is asked for again next time
    }
    return typeLoads.get(key);
  };
  const later = [];
  for (let c = 1; c < book.channels.length; c++) for (let k = 0; k < machines.length; k++) later.push([k, c]);
  const [bench, upstand, wall, oak] = await flats;
  if (!small) await Promise.all(later.map(([k, c]) => track(ensureType(k, c))));
  pmrem.dispose();
  alive();

  // ---------- the ink on the screens ----------
  // One shared tank of ink seen through three windows. If the graphics card cannot do it, the pages are plain pictures.
  const half = data.tube.half;
  const win = machines.map(m => {
    const w = half[0] * INSET[0] * m.scale, h = half[1] * INSET[1] * m.scale, cy = m.centre[1] + 0.03 * m.scale;
    return { x0: m.centre[0] - w, x1: m.centre[0] + w, y0: cy - h, y1: cy + h };
  });
  const tx0 = Math.min(...win.map(w => w.x0)) - 0.02, tx1 = Math.max(...win.map(w => w.x1)) + 0.02;
  const ty0 = Math.min(...win.map(w => w.y0)) - 0.02, ty1 = Math.max(...win.map(w => w.y1)) + 0.02;
  const windows = win.map(w => ({ x0: (w.x0 - tx0) / (tx1 - tx0), x1: (w.x1 - tx0) / (tx1 - tx0), y0: (w.y0 - ty0) / (ty1 - ty0), y1: (w.y1 - ty0) / (ty1 - ty0) }));
  const pageOf = (k, c) => c === BLANK ? { type: nothing, lines: [] } : { type: machines[k].types[c], lines: book.machines[k][c].lines };
  const inkOf = hex => INK_OF[hex] || hex;
  const pageWide = small ? 1200 : 1600;                   // how many pixels across a page's picture is drawn (a page is 5 wide to 4 high)
  let ink;
  try {
    if (query.has('static')) throw new Error('plain pages were asked for with ?static');
    const { InkPages } = await import('./ink.js');
    ink = new InkPages(renderer, {
      pages: machines.map((m, k) => pageOf(k, 0)), pageSize: book.size, windows, colours: machines.map(m => inkOf(m.colour)),
      paper: PAPER, tankAspect: (tx1 - tx0) / (ty1 - ty0), simHeight: small ? 128 : 176, dyeHeight: small ? 384 : 720,
      texWidth: pageWide, texHeight: pageWide * 0.8,
      maxLines: Math.max(1, ...book.machines.flat().map(p => p.lines.length)),
    });
  } catch (err) {
    console.warn('Live ink is off:', err.message);
    ink = new StaticPages(machines.map((m, k) => pageOf(k, 0)), book.size, PAPER, [1, 2, 3].map(n => PAGES + 'page' + n + '.png'));
  }
  if (still) machines.forEach((m, k) => ink.setIdle(k, false));          // with reduced motion no drops fall by themselves
  sun.pages(ink.textures);

  // ---------- the scene ----------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#ebe6df');
  sun.set(data.window, still, data.light_scale, data.bench_z);
  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.colorSpace = THREE.SRGBColorSpace;
  white.needsUpdate = true;
  const peel = orangePeel();
  peel.repeat.set(14, 6);

  // the bench's satin finish shows what stands on it: the scene is drawn once more, upside down, into this picture
  const seen = new THREE.WebGLRenderTarget(768, 480, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const frameSize = { value: new THREE.Vector2(1, 1) };
  // the scene upside down about the bench top
  const flipped = new THREE.Matrix4().makeTranslation(0, data.bench_z, 0).multiply(new THREE.Matrix4().makeScale(1, -1, 1)).multiply(new THREE.Matrix4().makeTranslation(0, -data.bench_z, 0));
  // One clipping plane, always there so no shader is ever rebuilt for it. Normally it sits far overhead and cuts
  // nothing; for the upside-down view it drops to the bench top, to keep only what really stands above it.
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e4);
  renderer.clippingPlanes = [cut];
  const flat = [];                                        // what the bench's own reflection leaves out: the bench itself, and the strip at the foot of the wall

  // Each machine hangs on its own pivot at the middle of its footprint, so it can rock on its rubber feet.
  const view = e => new Float32Array(bin, e.position, e.vertices * 3);
  const pivots = machines.map((m, k) => {
    const box = new THREE.Box3();
    for (const e of parts) if (e.machine === k && e.name.endsWith('_shell')) box.union(new THREE.Box3().setFromArray(view(e)));
    m.group = new THREE.Group();
    m.group.position.set((box.min.x + box.max.x) / 2, data.bench_z, (box.min.z + box.max.z) / 2);
    m.home = m.group.position.clone();
    m.localBox = new THREE.Box3(box.min.clone().sub(m.home), box.max.clone().sub(m.home)).expandByVector(new THREE.Vector3(0.02 * m.scale, 0, 0));      // its case and knobs, measured from where it stands
    m.localBox.min.y = 0;                              // down to its feet
    scene.add(m.group);
    return m.home;
  });

  // A tube's own axes in the room, from its picture's uv: used to give the page depth behind the glass.
  const frameOf = e => {
    const p = view(e), uv = new Float32Array(bin, e.uv, e.vertices * 2), n = e.vertices;
    const mean = [0, 0, 0, 0, 0];
    for (let i = 0; i < n; i++) { mean[0] += p[3 * i]; mean[1] += p[3 * i + 1]; mean[2] += p[3 * i + 2]; mean[3] += uv[2 * i]; mean[4] += uv[2 * i + 1]; }
    for (let j = 0; j < 5; j++) mean[j] /= n;
    const right = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3();
    let uu = 0, vv = 0;
    for (let i = 0; i < n; i++) {
      d.set(p[3 * i] - mean[0], p[3 * i + 1] - mean[1], p[3 * i + 2] - mean[2]);
      right.addScaledVector(d, uv[2 * i] - mean[3]);
      up.addScaledVector(d, uv[2 * i + 1] - mean[4]);
      uu += (uv[2 * i] - mean[3]) ** 2;
      vv += (uv[2 * i + 1] - mean[4]) ** 2;
    }
    // a point on the tube face from its uv: centre + across * (u - 0.5) + along * (v - 0.5)
    const fit = { centre: new THREE.Vector3(mean[0], mean[1], mean[2]), across: right.clone().divideScalar(uu), along: up.clone().divideScalar(vv) };
    fit.centre.addScaledVector(fit.across, 0.5 - mean[3]).addScaledVector(fit.along, 0.5 - mean[4]);
    right.normalize(); up.normalize();
    return { right, up, normal: new THREE.Vector3().crossVectors(right, up).normalize(), fit };
  };
  const lightFrom = new THREE.Vector3().fromArray(data.sun.travel).negate().normalize();

  const tubes = [], knobs = [], lamps = [];
  const shared = {};                                   // small parts of one kind share a material per machine
  const material = e => {
    const m = machines[e.machine], name = e.material, key = e.machine + name, mid = machines[1];
    if (name.startsWith('lacquer')) {
      const mat = makeLit({ albedo: white, tint: m.colour, light: m.light, env: m.env, night: m.night, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.045, peel });
      m.lacquer = mat;
      return mat;
    }
    if (name === 'recess' && e.uv1 !== undefined) return makeLit({ albedo: white, tint: '#161617', light: m.light, env: m.env, night: m.night, roughness: 0.3 });
    if (name === 'oak') return e.name.startsWith('bench')
      ? makeLit({ albedo: oak, light: bench, env: mid.env, night: mid.night, roughness: 0.5, envIntensity: 0.06, mirror: { seen: seen.texture, frame: frameSize } })
      : makeLit({ albedo: oak, light: upstand, env: mid.env, night: mid.night, roughness: 0.5, envIntensity: 0.06 });
    if (name === 'wall') return makeLit({ albedo: white, tint: data.wall_colour, light: wall, env: mid.env, night: mid.night, roughness: 0.92, envIntensity: 0.15 });
    if (name === 'tube glass') return (m.glass = makeGlass(m.env, m.night));
    if (name.startsWith('tube ')) { m.frame = frameOf(e); return (m.tube = makeTube(ink.textures[e.machine], { strength: data.tube.strength, inset: INSET, line: LINE_REACH / INSET[0], barrel: BARREL, layered: !!ink.layered, frame: m.frame, lightFrom })); }
    if (name.startsWith('lens')) return (m.lens = new THREE.MeshBasicMaterial({ color: 0x000000 }));
    if (shared[key]) return shared[key];
    let mat;
    if (name.startsWith('plate')) mat = new THREE.MeshStandardMaterial({ map: m.plate, metalness: 1, roughness: 0.36, envMap: m.env });
    else if (name.includes('aluminium')) mat = new THREE.MeshStandardMaterial({ color: '#c9cbcc', metalness: 1, roughness: name.startsWith('knurled') ? 0.34 : 0.26, envMap: m.env });
    else if (name === 'rubber') mat = new THREE.MeshStandardMaterial({ color: '#1a1a1b', roughness: 0.8, envMap: m.env, envMapIntensity: 0.6 });
    else mat = new THREE.MeshStandardMaterial({ color: '#161617', roughness: 0.35, envMap: m.env, envMapIntensity: 0.7 });
    return (shared[key] = dayAndNight(mat, m.night));
  };

  const unseen = new THREE.MeshBasicMaterial({ visible: false });
  for (const e of parts) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, e.position, e.vertices * 3).slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(bin, e.normal, e.vertices * 3), 3));
    if (e.uv !== undefined) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, e.uv, e.vertices * 2), 2));
    if (e.uv1 !== undefined) g.setAttribute('uv1', new THREE.BufferAttribute(new Float32Array(bin, e.uv1, e.vertices * 2), 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, e.index, e.indices), 1));
    if (e.machine < 0) {                                  // the room itself: its wall, its bench, the strip at the wall's foot
      const piece = new THREE.Mesh(g, material(e));
      piece.name = e.name;
      if (e.material === 'oak') flat.push(piece);
      scene.add(piece);
      continue;
    }
    const mesh = new THREE.Mesh(g, material(e));
    mesh.name = e.name;
    if (e.material === 'tube glass') mesh.renderOrder = 3;

    const m = machines[e.machine], pivot = pivots[e.machine];
    mesh.userData.machine = e.machine;
    if (e.material.startsWith('tube ') && e.material !== 'tube glass') tubes.push(mesh);
    if (e.name.endsWith('_power_light')) {
      // the lamp is a few millimetres across: an unseen ball around it is what the pointer finds
      g.computeBoundingBox();
      const reach = new THREE.Mesh(new THREE.SphereGeometry(0.017 * m.scale, 10, 8), unseen);
      reach.visible = false;                                 // never drawn, only found by the pointer
      g.boundingBox.getCenter(reach.position).sub(pivot);
      reach.userData.lamp = m;
      m.lampAt = reach;
      m.group.add(reach);
      lamps.push(reach);
    }
    if (e.knob >= 0) {
      // a knob turns about its own axis: hang it on a pivot placed on that axis
      const spec = m.knobs[e.knob];
      let k = knobs.find(n => n.machine === e.machine && n.index === e.knob);
      if (!k) {
        const turner = new THREE.Group();
        turner.position.fromArray(spec.origin).sub(pivot);
        m.group.add(turner);
        const reach = new THREE.Mesh(new THREE.SphereGeometry(spec.radius * 1.9, 12, 8), unseen);
        reach.visible = false;
        reach.position.fromArray(spec.origin).sub(pivot).addScaledVector(new THREE.Vector3().fromArray(spec.axis), 0.008);
        m.group.add(reach);
        k = { machine: e.machine, index: e.knob, pivot: turner, reach, axis: new THREE.Vector3().fromArray(spec.axis), angle: 0, speed: 0, goal: 0, step: 0, idle: 9 };
        reach.userData.knob = k;
        knobs.push(k);
      }
      g.translate(-spec.origin[0], -spec.origin[1], -spec.origin[2]);
      k.pivot.add(mesh);
    } else {
      g.translate(-pivot.x, -pivot.y, -pivot.z);
      m.group.add(mesh);
    }
  }

  alive();

  // ---------- a machine as a box: for fitting it in the picture, and for finding it under the pointer ----------
  machines.forEach(m => {
    const corners = [], inverse = new THREE.Matrix4(), ray = new THREE.Ray();
    for (const x of [m.localBox.min.x, m.localBox.max.x]) for (const y of [0, m.localBox.max.y]) for (const z of [m.localBox.min.z, m.localBox.max.z]) corners.push(new THREE.Vector3(x, y, z));
    /** the corners of its case, measured from where it stands */
    m.outline = () => corners;
    /** whether a ray through the room passes through the machine's own box */
    m.overBox = from => ray.copy(from).applyMatrix4(inverse.copy(m.group.matrixWorld).invert()).intersectsBox(m.localBox);
    m.wipe = 1;                                              // how far a change of colour has run down the case (1 = all the way)
  });

  // ---------- camera ----------
  // The camera always takes the same picture, REF across and down. Each window is shown that picture scaled and
  // placed to suit it: setView draws it `s` times its size with its top left corner at (x, y) in the canvas.
  const hfov = 2 * Math.atan(data.camera.sensor / 2 / data.camera.lens);
  const refFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) * REF[1] / REF[0]));
  const camera = new THREE.PerspectiveCamera(refFov, REF[0] / REF[1], 0.1, 40);
  const size = { w: 0, h: 0 };                            // the canvas, in CSS pixels
  const setView = (s, x, y) => { if (size.w) camera.setViewOffset(REF[0], REF[1], -x / s, -y / s, size.w / s, size.h / s); };

  // ---------- picture: bloom on the brightest glints, the same tone curve as the Blender still, a little vignette and grain ----------
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: Math.min(4, renderer.capabilities.maxSamples) });
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.5, luminanceSmoothing: 0.2, intensity: 0.5, radius: 0.7 });
  const vignette = new VignetteEffect({ offset: 0.28, darkness: 0.42 });
  const effects = [bloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), vignette];
  let grain = null;
  if (!still) {
    grain = new NoiseEffect({ blendFunction: BlendFunction.SOFT_LIGHT, premultiply: false });
    grain.blendMode.opacity.value = 0.075;
    effects.push(grain);
  }
  const roomPass = new EffectPass(camera, ...effects);
  composer.addPass(roomPass);

  // ---------- size, and how many pixels this graphics card can keep up with ----------
  let scale = 1, ceiling = 1;                             // share of the full pixel count being drawn, and the most it may return to
  let roomDue = true, roomOwed = 0;                       // (the room's picture must be drawn on the next frame; the time since it last was, s)
  // (`pixelsOnly` = true when only the share of pixels drawn has changed: the window, and so the story's place in it, has not)
  const footEl = document.querySelector('.foot');
  function resize(pixelsOnly) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (w * h))) * scale);
    renderer.setSize(w, h, false);
    roomDue = true;                                       // (a canvas given its size again is blank until it is drawn)
    composer.setSize(w, h);
    size.w = w; size.h = h;
    renderer.getDrawingBufferSize(frameSize.value);
    // what the floor mirrors is drawn at a little over half the picture's own size: a polished floor's image is a soft one
    seen.setSize(Math.min(1600, Math.round(frameSize.value.x * 0.6)), Math.min(1000, Math.round(frameSize.value.y * 0.6)));
    if (hall) hall.resize(w, h);
    // (how far up the window the foot reaches: in a narrow window the lab's card of words sits just above it, see main.css)
    if (footEl) document.documentElement.style.setProperty('--foot-top', Math.round(innerHeight - footEl.getBoundingClientRect().top) + 'px');
    if (pixelsOnly !== true) story.resize();                // works out how the picture is placed in this window (the other callers hand over an event, or nothing)
  }

  // ---------- the lab (part two) ----------
  // It is fetched once the room is up and handed to the graphics card well before the walk in (see hall.js), so
  // the dive never waits. Until it is ready the dive holds at the page (story.ready).
  let hall = null, hallPass = null, hallLoading = null, dof = null, hallBloom = null, shafts = null, hallShare = 0, grade = null, hallVignette = null, hallGrain = null, portal = null;
  const saveData = !!(navigator.connection && navigator.connection.saveData);      // (a visitor saving data fetches the lab only once they set off for it)
  const sunNow = new THREE.Vector3();
  function loadHall() {
    if (hallLoading) return;
    if (query.has('nolab')) { story.noLab = true; hallLoading = Promise.resolve(); setScene(story.stops[story.stop]); return; }      // (for checking the page without its lab: ?nolab)
    hallLoading = Promise.all([import('./hall.js'), import('./air.js')]).then(([{ createHall }, { Shafts, Grade }]) => createHall({ renderer, get, fetching, still, small, progress: s => { hallShare = s; } }).then(async h => {
      await h.warm(composer.inputBuffer);
      h.resize(size.w || innerWidth, size.h || innerHeight);
      hallBloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.05, luminanceSmoothing: 0.3, intensity: 0.55, radius: 0.78 });
      dof = new DepthOfFieldEffect(h.camera, { focusDistance: 4, focusRange: 2.8, bokehScale: small ? 0.9 : 1.45, resolutionScale: 0.5 });
      dof.target = new THREE.Vector3();
      shafts = new Shafts(h.camera, { sunDir: h.data.sun.travel, steps: small ? 10 : 22, still });
      grade = new Grade(1);
      hallVignette = new VignetteEffect({ offset: 0.28, darkness: 0.46 });
      const fx = [dof, shafts, hallBloom, new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }), grade, hallVignette];      // (the tone curve of the Blender stills: Khronos PBR Neutral; the beams after the depth of field, which reads the picture before them)
      if (!still) { hallGrain = new NoiseEffect({ blendFunction: BlendFunction.SOFT_LIGHT, premultiply: false }); hallGrain.blendMode.opacity.value = 0.075; fx.push(hallGrain); }
      hallPass = new EffectPass(h.camera, ...fx);
      composer.addPass(hallPass);
      composer.autoRenderToScreen = false;                    // (which of the two picture chains ends on the screen is chosen every frame: see draw())
      hallPass.enabled = false; hallPass.renderToScreen = false; roomPass.renderToScreen = true;
      // The three on the test bench are the room's three: their screens show the room's own live pages. Each gets the
      // room tube's material with its own axes (worked out from its own tube), so the page's depth and the type's
      // shadows fall the right way however it stands; the light it reads is the lab's.
      const labLight = new THREE.Vector3(0.35, 1.0, -0.25).normalize();
      const screenFor = (src, mesh, ownOn) => {
        const f = tubeAxes(mesh), u = { ...src.uniforms };
        u.uRight = { value: f.right }; u.uUp = { value: f.up }; u.uNormal = { value: f.normal };
        u.uLight = { value: new THREE.Vector3(labLight.dot(f.right), labLight.dot(f.up), Math.max(0.35, labLight.dot(f.normal))) };
        if (ownOn) u.uOn = { value: 0 };
        return new THREE.ShaderMaterial({ uniforms: u, vertexShader: src.vertexShader, fragmentShader: src.fragmentShader });
      };
      for (const b of h.benches) { const k = ['page1', 'page2', 'page3'].indexOf(b.page); if (k >= 0 && b.tube) b.tube.material = screenFor(machines[k].tube, b.tube, false); }
      h.screen(mesh => screenFor(machines[1].tube, mesh, true));      // (the red one taken apart on the table is the room's middle machine: whole again, it shows that machine's page)
      portal = makePortal(h, tubes.find(t => t.userData.machine === story.into), machines[story.into].tube);
      // The lab's whole picture, drawn once out of sight: every shader it needs (the effects', the sun's shadow map's,
      // the page carried in through the portal) is built now, while the room is on the screen, and none on the way in.
      portal.twin.visible = true;
      // (three keeps one program per kind of target: these are built for where the lab is really drawn, the composer's buffer)
      renderer.setRenderTarget(composer.inputBuffer);
      const compiling = renderer.compileAsync(h.scene, h.camera);
      renderer.setRenderTarget(null);
      try { await compiling; } catch (e) { /* the draw below builds it */ }
      {
        const keep = { scene: renderPass.scene, cam: renderPass.camera, room: roomPass.enabled, roomTo: roomPass.renderToScreen };
        renderPass.mainScene = h.scene; renderPass.mainCamera = h.camera;
        roomPass.enabled = false; roomPass.renderToScreen = false; hallPass.enabled = true; hallPass.renderToScreen = false;
        h.update(0, 0, look, 1, true);
        dof.target.copy(h.focus());
        composer.render(0);
        renderPass.mainScene = keep.scene; renderPass.mainCamera = keep.cam;
        roomPass.enabled = keep.room; roomPass.renderToScreen = keep.roomTo; hallPass.enabled = false; hallPass.renderToScreen = false;
      }
      // ... and the lab's effects as they are drawn to the screen (a program of their own), off the page's thread
      if (hallPass.scene && hallPass.camera) {
        hallPass.renderToScreen = true;
        renderer.setRenderTarget(null);
        try { await renderer.compileAsync(hallPass.scene, hallPass.camera); } catch (e) { /* its first frame builds it */ }
        hallPass.renderToScreen = false;
      }
      portal.twin.visible = false;
      hall = h;
      lab.hall = h;
      if (window.lab) window.lab.hall = h;                   // (for checking the page from the console)
    })).catch(err => {
      // The lab could not be loaded: part two is told on the screen's page instead, as it was before there was a lab.
      console.error('the lab could not be loaded', err);
      story.noLab = true;
      setScene(story.stops[story.stop]);                     // (the page under the words turns to a clean sheet, if the visitor is already past the room)
      status.textContent = 'The lab could not be loaded; its words are on the page.';
    });
  }
  // The words of each stop lie on the panel at its station: the caption's box is mapped onto the panel's corners as
  // they are in the picture (a perspective map, so the words are printed on the panel, whatever the angle).
  const onPanels = [...document.querySelectorAll('.chapter.wide')];
  const corner = new THREE.Vector3();
  const LEGIBLE = 0.42;                                   // the least the 1000-pixel caption box may be drawn at on its panel (its body type is then 15 px, its discs 27 px)
  function placePanels() {
    const W = size.w, H = size.h;
    for (const el of onPanels) {
      const p = hall.panels.find(q => q.name === el.dataset.name);
      if (!p) continue;
      const q = [];
      let behind = false;
      for (const c of p.corners) {
        corner.copy(c).applyMatrix4(hall.camera.matrixWorldInverse);
        if (corner.z > -0.05) behind = true;
        corner.applyMatrix4(hall.camera.projectionMatrix);
        q.push([(corner.x + 1) / 2 * W, (1 - corner.y) / 2 * H]);
      }
      const card = behind || Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / 1000 < LEGIBLE;
      el.classList.toggle('on-card', card);
      if (card) { el.style.transform = ''; continue; }
      const boxH = 1000 * p.corners[3].distanceTo(p.corners[0]) / p.corners[1].distanceTo(p.corners[0]);
      el.style.setProperty('--ph', boxH.toFixed(1) + 'px');
      el.style.transform = toQuad(q, 1000, boxH);
    }
  }
  // ---------- the way in: the screen's page carried into the lab ----------
  // A twin of the screen the camera dives into stands in the lab, S times its size, where the dive comes out, with
  // the room's own page on it (its uniforms are the room tube's, so it is the same live page). The room's camera is
  // carried into the lab by the same move (R), so at the moment the lab is drawn instead of the room the picture is
  // the same picture. Then the page's letters open onto the lab behind them, the paper melts, and the camera goes on
  // through. (The twin is drawn over everything, and writes its depth where it is not open, so the depth of field
  // keeps the page sharp and the lab through its letters soft.)
  const S = 12;
  const DONE = 'gl_FragColor = vec4(mix(vec3(0.004), lit, step(0.0005, uOn)), 1.0);';
  function makePortal(h, tube, src) {
    if (!src.fragmentShader.includes(DONE)) console.warn('portal: the tube shader has changed; the page will not open');
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...src.uniforms, uRight: { value: new THREE.Vector3() }, uUp: { value: new THREE.Vector3() }, uNormal: { value: new THREE.Vector3() }, uReveal: { value: new THREE.Vector2() } },
      vertexShader: src.vertexShader,
      fragmentShader: src.fragmentShader.replace('uniform sampler2D uPage;', 'uniform sampler2D uPage;\nuniform vec2 uReveal;').replace(DONE,
        `float gone = clamp(max(face * uReveal.x, uReveal.y), 0.0, 1.0);
        if (gone > 0.985) discard;
        gl_FragColor = vec4(mix(vec3(0.004), lit, step(0.0005, uOn)), 1.0 - gone);`),
      transparent: true, depthTest: false, depthWrite: true,
    });
    const twin = new THREE.Mesh(tube.geometry, mat);
    twin.matrixAutoUpdate = false;
    twin.frustumCulled = false;
    twin.renderOrder = 50;
    twin.visible = false;
    h.scene.add(twin);
    return { twin, mat, tube, R: new THREE.Matrix4(), lab: new THREE.Matrix4(), room: new THREE.Matrix4(), rot: new THREE.Matrix4(), q: new THREE.Quaternion(),
      pos: new THREE.Vector3(), quat: new THREE.Quaternion(), proj: new THREE.Matrix4(), focus: new THREE.Vector3(), end: new THREE.Vector3(), dir: new THREE.Vector3(),
      plane: new THREE.Plane(), at: new THREE.Vector3(), labProj: new THREE.Matrix4() };
  }
  const yUp = new THREE.Vector3(0, 1, 0), rightL = new THREE.Vector3(), upL = new THREE.Vector3(), normalL = new THREE.Vector3(), centreL = new THREE.Vector3(), dotOff = new THREE.Vector3();
  function placePortal() {
    const P = portal, way = story.way, stop = hall.firstStop();
    // the lab's end of it: the page square to the first stop's view, 1.5 m short of where the camera stands for it, and
    // placed so that the letter the camera goes through lies on the line to that stop: the way on from it is straight
    P.dir.copy(stop.look).sub(stop.pos).normalize();
    normalL.copy(P.dir).negate();
    upL.copy(yUp).addScaledVector(P.dir, -P.dir.y).normalize();
    rightL.crossVectors(upL, normalL).normalize();
    dotOff.copy(way.dot).sub(way.centre);
    centreL.copy(stop.pos).addScaledVector(P.dir, -1.5).addScaledVector(rightL, -S * dotOff.dot(way.right)).addScaledVector(upL, -S * dotOff.dot(way.up));
    P.lab.makeBasis(rightL, upL, normalL).scale(new THREE.Vector3(S, S, S)).setPosition(centreL);
    P.room.makeBasis(way.right, way.up, way.normal).setPosition(way.centre);
    P.R.multiplyMatrices(P.lab, P.room.invert());
    // the twin, and the room's camera, carried across by R
    P.twin.matrix.multiplyMatrices(P.R, P.tube.matrixWorld);
    P.twin.matrixWorld.copy(P.twin.matrix);
    P.twin.visible = true;
    P.mat.uniforms.uRight.value.copy(rightL); P.mat.uniforms.uUp.value.copy(upL); P.mat.uniforms.uNormal.value.copy(normalL);
    P.pos.copy(camera.position).applyMatrix4(P.R);
    P.quat.setFromRotationMatrix(P.rot.extractRotation(P.R)).multiply(camera.quaternion);
    P.proj.copy(camera.projectionMatrix);
    const n = camera.near * S, f = 90, e = P.proj.elements;      // (the same lens, its near plane S times further, as everything else is)
    e[10] = -(f + n) / (f - n); e[14] = -2 * f * n / (f - n);
    // ... and from the start of the dive to the first stop, the room's long lens becomes that stop's lens by how near
    // the camera has come to what the stop looks at (hall.lensOnWayIn): what it looks at only ever grows, so the
    // whole way in reads as going in, and it stops there
    hall.lensOnWayIn(P.proj, P.labProj.copy(P.proj), P.at.copy(centreL).addScaledVector(normalL, S * way.stand).distanceTo(stop.look), P.pos.distanceTo(stop.look));      // (where the dive starts: the page's width back from its middle)
    // the letters open first, then the paper melts
    const p = THREE.MathUtils.clamp((story.f - CUT) / (THROUGH - CUT), 0, 1);
    // The focus: on the page while it is what the picture holds, then pulled through to the lab as the letter opens round
    // the lens, by equal steps of blur (the inverse of the distance), to where the walk's own focus starts: 4 m on.
    const pull = THREE.MathUtils.smoothstep(p, 0.5, 1), toPage = Math.max(0.02, P.pos.distanceTo(centreL));
    P.focus.copy(P.dir).multiplyScalar(1 / THREE.MathUtils.lerp(1 / toPage, 1 / 4, pull)).add(P.pos);
    hall.drive(P);
    // where the push ends (just past the page), so the walk on to the first stop starts there, goes the same way, and
    // at the same speed (metres of the lab per unit of f)
    P.end.copy(way.dot).addScaledVector(way.normal, way.stand * DIVE_END).applyMatrix4(P.R);
    hall.entry(P.end, P.dir, S * way.stand * DIVE_SPEED);
    // the page's plane in the lab: while the camera is still in front of it, nothing of the lab on this side of it is
    // drawn (the lab is only to be seen through the letters; the camera may even stand outside the hall's walls then)
    P.plane.setFromNormalAndCoplanarPoint(P.dir, P.at.copy(way.dot).applyMatrix4(P.R));
    P.mat.uniforms.uReveal.value.set(Math.pow(THREE.MathUtils.smoothstep(p, 0.03, 0.6), 1.6), THREE.MathUtils.smoothstep(p, 0.86, 1.0));      // (the letters hollow out slowly, over most of the push, the first of it gentlest)      // (the paper is not faded over the lab: it leaves the frame as the letter grows past the window, and only what is left melts)
  }
  function unplacePanels() { for (const el of onPanels) { el.style.transform = ''; el.style.removeProperty('--ph'); el.classList.remove('on-card'); } }
  let panelled = false;

  // ---------- the hero's caption is on the wall ----------
  // Its words are set in the page, but they belong to the wall: they are placed where the wall is in the picture
  // and at the wall's scale, every frame, so they move and grow with it as the camera does (and, set as ink that
  // takes the light of what it lies on, they are in the wall's sun and shadow). When the wall has gone they are
  // simply words on the page. `wallText` = where on the wall the caption's top left corner is, and a step of
  // 1000 CSS pixels across and 500 down from there, found by looking through the camera at rest.
  const caption = document.querySelector('.chapter[data-name="hero"]');
  const wallText = (() => {
    const eye = new THREE.PerspectiveCamera(refFov, REF[0] / REF[1], 0.1, 40), ray = new THREE.Raycaster(), wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), data.wall_y);
    eye.position.fromArray(data.camera.position);
    eye.lookAt(new THREE.Vector3().fromArray(data.camera.target));
    eye.updateMatrixWorld(true);
    const on = (x, y) => { ray.setFromCamera(new THREE.Vector2(x / REF[0] * 2 - 1, 1 - y / REF[1] * 2), eye); return ray.ray.intersectPlane(wallPlane, new THREE.Vector3()); };
    return [on(56, 118), on(1056, 118), on(56, 618)];
  })();
  const wallSpot = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const navBar = document.querySelector('.nav'), foot = document.querySelector('.foot');
  // On the way into the screen, that screen passes under the navigation: first the black face round it, then its
  // bright page. No one ink reads on both. So a second copy of the navigation, in the other ink, lies over the
  // first for that stretch, cut to the part of the picture the first cannot be read on (lightUp() moves the cut,
  // along the model's own outlines): by day the navigation is dark and its copy pale, seen only over the black
  // face; at night the navigation is pale and its copy dark, seen only over the page. In a narrow window the
  // notice and the hour at the foot lie over the picture as well, and have a copy of the same kind. (Once the
  // camera is inside, they themselves are dark ink on the page.)
  const NOTHING = 'inset(100%)';                            // a cut that leaves nothing of a copy to be seen
  const shadeOf = el => {
    const copy = el.cloneNode(true);
    copy.classList.add('shade');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    copy.style.clipPath = NOTHING;                          // (it is in the page for as long as the scene is live, cut away to nothing until it is wanted)
    el.after(copy);
    return copy;
  };
  const navShade = shadeOf(navBar), footShade = shadeOf(foot), clockShade = footShade.querySelector('#clock'), hintShade = footShade.querySelector('#hint');
  for (const el of footShade.querySelectorAll('[id]')) el.removeAttribute('id');      // (a name is the original's alone; what the two share is styled by class)
  // A link that has the keyboard's focus shows its ring in the copy as well, so that the ring, like the words, is
  // in the ink that reads where it lies. (The copy itself can never have the focus.)
  const navLinks = [...navBar.querySelectorAll('a')], shadeLinks = [...navShade.querySelectorAll('a')];
  navBar.addEventListener('focusin', ev => { const i = navLinks.indexOf(ev.target); if (i >= 0) shadeLinks[i].classList.toggle('has-focus', ev.target.matches(':focus-visible')); });
  navBar.addEventListener('focusout', ev => { const i = navLinks.indexOf(ev.target); if (i >= 0) shadeLinks[i].classList.remove('has-focus'); });
  // The outlines such a copy is cut to, from the model of the machine the story goes into: the edge of its screen
  // (where the glass ends) and the lip of the black face round the screen (where the lacquer begins). Each is an
  // open edge of a mesh: a loop of points, kept here as they stand on the machine (it may rock on its feet).
  // (The export splits a vertex wherever two faces meet at an angle: points at one place are one point.)
  const openLoops = mesh => {
    const pos = mesh.geometry.attributes.position, index = mesh.geometry.index.array, ids = new Map(), id = [], where = [];
    for (let i = 0; i < pos.count; i++) {
      const key = Math.round(pos.getX(i) * 1e5) + ',' + Math.round(pos.getY(i) * 1e5) + ',' + Math.round(pos.getZ(i) * 1e5);
      if (!ids.has(key)) { ids.set(key, where.length); where.push(new THREE.Vector3().fromBufferAttribute(pos, i)); }
      id.push(ids.get(key));
    }
    const used = new Map();                                 // how many faces each edge belongs to: an open edge belongs to one
    for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = id[index[t + k]], b = id[index[t + (k + 1) % 3]];
      if (a !== b) { const edge = a < b ? a * 1e6 + b : b * 1e6 + a; used.set(edge, (used.get(edge) || 0) + 1); }
    }
    const next = new Map(), join = (a, b) => { if (!next.has(a)) next.set(a, []); next.get(a).push(b); };
    for (const [edge, n] of used) if (n === 1) { const a = Math.floor(edge / 1e6), b = edge % 1e6; join(a, b); join(b, a); }
    const seen = new Set(), loops = [];
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const loop = [start];
      seen.add(start);
      for (let at = start, from = -1; ;) {
        const to = next.get(at).find(v => v !== from && !seen.has(v));
        if (to === undefined) break;
        loop.push(to); seen.add(to); from = at; at = to;
      }
      loops.push(loop.map(v => where[v]));
    }
    return loops;
  };
  let edges = null;                                       // { screen, lip }: found once the story has said which machine it goes into
  const outlines = m => {
    const meshes = m.group.children.filter(o => o.isMesh), thin = loop => loop.filter((p, i) => i % 2 === 0);      // (every other point is fine enough for a cut)
    const forward = loop => loop.reduce((sum, p) => sum + p.dot(m.frame.normal), 0) / loop.length;
    const glass = meshes.find(o => o.material === m.glass), face = meshes.find(o => o.name.endsWith('_shell') && o.material !== m.lacquer);
    // the black face has several open edges: the one that meets the lacquer round the screen is the one nearest the viewer
    return { screen: thin(openLoops(glass)[0]), lip: thin(openLoops(face).sort((a, b) => forward(b) - forward(a))[0]) };
  };
  // What of a closed line of points (x, y, x, y ...) lies on one side of a straight edge: `axis` 0 for an upright
  // edge at x = `at`, 1 for a level one at y = `at`; `under` keeps what is left of it or above it, else what is
  // right of it or below it.
  const within = (loop, axis, at, under) => {
    const kept = [], n = loop.length;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, a = loop[i + axis], b = loop[j + axis], inA = under ? a <= at : a >= at, inB = under ? b <= at : b >= at;
      if (inA) kept.push(loop[i], loop[i + 1]);
      if (inA !== inB) { const t = (at - a) / (b - a); kept.push(loop[i] + (loop[j] - loop[i]) * t, loop[i + 1] + (loop[j + 1] - loop[i + 1]) * t); }      // where the line crosses the edge
    }
    return kept;
  };
  // Cut a copy to what lies inside an odd number of `loops` (closed lines of points in the window) and above
  // `floor`. `box` = where the copy lies in the window. Only what of each loop crosses the copy's own strip of
  // the window is put in the cut (a few points, or none), and the cut is only written when it has changed: the
  // browser draws the copy again for every change, on the graphics card the scene is drawn with.
  const cuts = new Map();
  const cutTo = (copy, box, loops, floor) => {
    const x0 = box.left - 8, x1 = box.right + 8, y0 = box.top - 8, y1 = Math.min(box.bottom + 8, floor);      // (a little over its edges: a link's focus ring is drawn outside it)
    let path = '';
    for (const loop of loops) {
      const part = within(within(within(within(loop, 0, x0, false), 0, x1, true), 1, y0, false), 1, y1, true);
      if (part.length < 6) continue;
      for (let i = 0; i < part.length; i += 2) path += (i ? 'L' : 'M') + (part[i] - box.left).toFixed(1) + ' ' + (part[i + 1] - box.top).toFixed(1);
      path += 'Z';
    }
    recut(copy, path ? 'path(evenodd, "' + path + '")' : NOTHING);
  };
  const recut = (copy, cut) => { if ((cuts.get(copy) || NOTHING) !== cut) { cuts.set(copy, cut); copy.style.clipPath = cut; } };
  const onWall = matchMedia('(min-width: 761px)');
  let capM = null;                                          // (NIGHT: the caption's place on the wall, as its matrix: roomWords reads under its lines)
  function placeCaption() {
    if (!onWall.matches || !size.w) { capM = null; if (caption.style.transform) caption.style.transform = ''; return; }
    wallText.forEach((p, i) => { wallSpot[i].copy(p).project(camera); wallSpot[i].set((wallSpot[i].x * 0.5 + 0.5) * size.w, (-wallSpot[i].y * 0.5 + 0.5) * size.h, 0); });
    const [o, x, y] = wallSpot, n = v => +v.toFixed(5);
    // (in a window much wider than it is tall the wall's own place for the words is above the window: they are
    // then set as high as the navigation allows, still at the wall's scale)
    const top = Math.max(o.y, navBar.offsetTop + navBar.offsetHeight + 14), left = Math.max(o.x, 20);
    const grow = Math.max(1, 0.85 / Math.max((x.x - o.x) / 1000, 0.05));      // and in a small window they are never set smaller than can be read
    capM = [n(grow * (x.x - o.x) / 1000), n(grow * (x.y - o.y) / 1000), n(grow * (y.x - o.x) / 500), n(grow * (y.y - o.y) / 500), n(left), n(top)];
    caption.style.transform = 'matrix(' + capM.join(',') + ')';
  }

  // ---------- inside the screen, the story's words stand in the ink ----------
  // The captions of part two are set by the browser over the screen's page. The ink is told where they are: every
  // line is drawn, where it lies on that page as the camera sees it, into a picture the size of a page, and the
  // ink goes round what is in that picture as it does round a screen's own type (ink.setCover). A large word is
  // drawn letter by letter; a line of small type, a name in the navigation and the row of colours are one band each.
  const cover = Object.assign(document.createElement('canvas'), { width: book.size[0] / 4, height: book.size[1] / 4 });      // (a quarter of a page each way: as fine as the ink's own map of where words stand, and quick to hand over)
  const pen = cover.getContext('2d');
  const coverPicture = new THREE.CanvasTexture(cover);
  coverPicture.generateMipmaps = false; coverPicture.minFilter = coverPicture.magFilter = THREE.LinearFilter;
  // what the picture was last drawn for, how far aside the camera stood then, and where under the words a chapter's
  // ink may be let go: a band of the window, as shares of its height up from the bottom (null = the words leave no room)
  const covered = { state: -1, w: 0, h: 0, fonts: false, x: 0, y: 0, band: [0.38, 0.54] };
  // The words keep their place in the window, but the page slides a little under them as the camera breathes and
  // glances toward the pointer (it is square to the page then, so everything on the page slides alike). The ink is
  // told how far, every frame, and stands the words that far the other way (ink.setCoverShift). `coverStep` = how
  // much of the page, in uv, a metre of that is (across, and up).
  let coverStep = null;
  let fontsIn = false;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fontsIn = true; });
  function coverWords() {
    const into = story.into;
    // drawn when a chapter arrives, and once more when the camera has come to rest on it (and whenever the window or the type changes)
    const state = story.inside ? 1 + 2 * story.stop + (Math.abs(story.f - story.stop) < 0.04 ? 1 : 0) : 0;
    if (!coverStep) { const fit = machines[into].frame.fit; coverStep = [1 / (INSET[0] * fit.across.length()), 1 / (INSET[1] * fit.along.length())]; }
    if (state) ink.setCoverShift(into, (story.aside.x - covered.x) * coverStep[0], (story.aside.y - covered.y) * coverStep[1]);
    if (state === covered.state && size.w === covered.w && size.h === covered.h && fontsIn === covered.fonts) return;
    covered.state = state; covered.w = size.w; covered.h = size.h; covered.fonts = fontsIn;
    if (!state) { ink.setCover(into, null); return; }
    covered.x = story.aside.x; covered.y = story.aside.y;
    ink.setCoverShift(into, 0, 0);
    const W = cover.width, H = cover.height;
    const on = (x, y) => { const hit = controls.find(x, y, false); return hit && hit.tube === into ? [hit.u * W, (1 - hit.v) * H] : null; };      // a place in the window, as a place in the picture
    const band = (left, top, right, bottom) => { const a = on(left, top), b = on(right, bottom); if (a && b) pen.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); };
    pen.clearRect(0, 0, W, H);
    pen.fillStyle = '#000';
    pen.textBaseline = 'alphabetic';
    const shown = story.articles.find(a => a.classList.contains('is-on')), box = canvas.getBoundingClientRect();
    let low = box.top, floor = box.bottom;                    // how far down the window the words reach, and where what lies under them begins (the foot, in a narrow window)
    for (const line of shown ? shown.querySelectorAll('.ln') : []) {
      const words = line.firstElementChild, r = line.getBoundingClientRect();      // (the line's own box: its words may still be rising inside it)
      if (!words || !r.width || !r.height) continue;
      low = Math.max(low, r.bottom);
      const style = getComputedStyle(words), px = parseFloat(style.fontSize), tall = parseFloat(style.lineHeight) || 1.25 * px;
      const top = r.top + 0.1 * px;                           // where the words' own line begins, under the room .ln leaves above it
      if (px < 30) { band(r.left - 2, top + 0.16 * tall, r.right + 2, top + 0.86 * tall); continue; }
      const text = style.textTransform === 'uppercase' ? words.textContent.toUpperCase() : words.textContent;
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + px + 'px ' + style.fontFamily;
      const m = pen.measureText(text), up = m.fontBoundingBoxAscent || 0.8 * px, down = m.fontBoundingBoxDescent || 0.2 * px;
      const base = top + (tall - up - down) / 2 + up, a = on(r.left, base), b = on(r.right, base);
      if (!a || !b) continue;
      const k = (b[0] - a[0]) / r.width;                      // pixels of the picture to one of the window
      pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + px * k + 'px ' + style.fontFamily;
      if ('letterSpacing' in pen) pen.letterSpacing = (parseFloat(style.letterSpacing) || 0) * k + 'px';
      pen.fillText(text, a[0], a[1], b[0] - a[0]);
      if ('letterSpacing' in pen) pen.letterSpacing = '0px';
    }
    for (const el of document.querySelectorAll('.nav > .wordmark, .nav > .now-name, .nav > .menu-toggle, .chapter.is-on .swatches, .foot .note, #clock')) {      // (the bar's own words, never the menu's; the last two lie over the page only in a narrow window)
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      band(r.left - 3, r.top + 0.12 * r.height, r.right + 3, r.bottom - 0.12 * r.height);
      if (el.closest('.foot')) floor = Math.min(floor, r.top); else if (el.closest('.chapter')) low = Math.max(low, r.bottom);
    }
    // The ink is let go under the words and over the foot, in the upper part of what room there is. Where they
    // leave none (a small window, a page zoomed far in) none is let go: the page keeps its words clear.
    const top = Math.min(0.54, (box.bottom - low) / box.height - 0.05), bottom = Math.max(top - 0.16, (box.bottom - floor) / box.height + 0.04, 0.1);
    covered.band = top - bottom >= 0.1 ? [bottom, top] : null;
    coverPicture.needsUpdate = true;
    ink.setCover(into, coverPicture);
  }

  // ---------- what the page can do ----------
  let time = 0;                                           // seconds since the scene was shown
  let sayUntil = 0;
  const say = text => {                                   // a line for the eye (bottom right; in a narrow window, in the hour's place) and for screen readers
    hint.textContent = hintShade.textContent = text;
    status.textContent = text;
    sayUntil = time + 3.4;
  };

  function setChannel(k, c) {
    const m = machines[k];
    if (m.channel === c) return;
    m.channel = c;
    ensureType(k, c).then(() => { if (m.channel === c) ink.setPage(k, pageOf(k, c)); }, () => {});
  }

  // the machine the story has put forward to be recoloured (-1 = none), when it is next to change by itself, and
  // the ink being let go inside the screen: { at: when the next drop is due, left: how many are still to come, n: how many have gone }
  let custom = -1, demo = 0, pour = null, idleDrop = 0;
  let detail = pageWide;                                  // how many pixels across the page of the screen the story goes into is drawn right now
  const swatchBox = document.querySelector('.swatches'), swatches = [...swatchBox.querySelectorAll('button')];
  // Give a machine the next (dir = 1) or the last (-1) of the lab's colours. The new colour runs down its case from
  // the top (lightUp moves it) and its ink turns as the colour passes the screen; `wipe: false` changes both at once.
  function recolour(k, dir, { said = true, wipe = true } = {}) {
    const m = machines[k], own = m.lacquer.userData.own;
    m.shade = ((m.shade + dir) % COLOURS.length + COLOURS.length) % COLOURS.length;
    own.uTintFrom.value.copy(own.uTint.value);
    own.uTint.value.set(COLOURS[m.shade][0]);
    m.wipe = wipe && !still ? 0 : 1;
    m.inkDue = { at: time + (m.wipe < 1 ? 0.36 : 0), colour: inkOf(COLOURS[m.shade][0]) };
    if (k === +swatchBox.dataset.machine) swatches.forEach(b => b.setAttribute('aria-pressed', +b.dataset.shade === m.shade ? 'true' : 'false'));
    if (said) say(m.name + ' is ' + COLOURS[m.shade][1] + ' now, case and ink.');
  }
  // Turn a machine to its next or last page. (Not the machine the story is being told on: its screen is the
  // story's page until the camera is back in the room.)
  function page(k, dir) {
    const m = machines[k], n = book.channels.length;
    if (story.stops[story.stop].pages[k] === BLANK) { say(m.name + ' is telling the story: its pages turn in the room.'); return; }
    setChannel(k, ((Math.max(m.channel, -1) + dir) % n + n) % n);
    say(m.name + ': page ' + (m.channel + 1) + ' of ' + n + ', ' + PAGE_NAMES[m.channel] + '.');
    // (the page's words are a picture on the screen: readers that do not use the eye are told them)
    const words = book.machines[k][m.channel].text;
    if (words) status.textContent = m.name + ', page ' + (m.channel + 1) + ' of ' + n + '. ' + words;
  }
  // the four discs beside the caption do what that machine's knobs do
  swatches.forEach(b => b.addEventListener('click', () => {
    const k = +swatchBox.dataset.machine, to = +b.dataset.shade;
    if (hall && story.hall) {
      hall.paint(COLOURS[to][0]);
      swatches.forEach(s => s.setAttribute('aria-pressed', s === b ? 'true' : 'false'));
      say('The next case through the booth will be ' + COLOURS[to][1] + '.');
      return;
    }
    demo = 0;
    if (machines[k].shade !== to) recolour(k, to - machines[k].shade);
  }));

  // a knob's click: the top one turns the page, the second lets ink fall and stirs it, the third moves the hour.
  // On the machine put forward to be recoloured, every knob changes its colour.
  function click(knob, dir) {
    const m = machines[knob.machine];
    if (knob.machine === custom) {
      demo = 0;
      recolour(knob.machine, dir);
    } else if (knob.index === 0) {
      page(knob.machine, dir);
    } else if (knob.index === 1) {
      if (m.on > 0.9) { ink.drop(knob.machine); ink.swirl(knob.machine, dir); }
      say(m.name + ': a drop of ink, stirred ' + (dir > 0 ? 'one way.' : 'the other way.'));
    } else {
      sky.offset += dir;
      say('The room is lit for ' + sky.clock() + ', ' + sky.word() + '.');
    }
  }

  function turn(knob, radians) {
    knob.goal += radians;
    knob.idle = 0;
    const step = Math.round(knob.goal / STEP), dir = Math.sign(step - knob.step);
    while (knob.step !== step) { knob.step += dir; click(knob, dir); }      // one click for every detent passed
  }

  // What a stop of the story asks of the scene: which page each machine shows (a moment apart, their top knobs
  // turning with it), which machine is put forward to be recoloured, and, for a stop inside the screen, the ink
  // its chapter is told in: the last chapter's is cleared from the page and the new one's is let go.
  function setScene(s) {
    const into = story.into, turned = machines[into].channel !== s.pages[into], inside = s.ink !== undefined;
    machines.forEach((m, k) => { m.due = { channel: s.pages[k], at: time + k * 0.12 }; });      // (the screen gone into keeps its page: inside, its printed words are handed to the site, see handOver)
    const was = custom;
    custom = s.custom === undefined ? -1 : s.custom;
    if (was >= 0 && was !== custom) {                       // the machine that was recoloured goes back to its own colour
      const m = machines[was], own = COLOURS.findIndex(c => c[0] === m.colour);
      if (m.shade !== own) recolour(was, own - m.shade, { said: false, wipe: false });
    }
    // Once its ink is in the water that machine changes colour once by itself, to show that it can (see frame()).
    demo = custom >= 0 && !still ? time + 4.2 : 0;
    ink.setInk(into, inside ? s.ink : into);
    ink.setIdle(into, !inside && !still);                   // inside, no drop falls by itself from the top of the page, through the words: frame() lets them go lower down
    if (!(inside && turned)) ink.flush(into);               // a chapter's ink goes as the next arrives, and as the camera starts back out (going in, the page is turned and cleared anyway: the words that were on it leave as ink first)
    pour = inside && s.pour && !still ? { at: time + (turned ? 2.1 : 1.1), left: s.pour, n: 0 } : null;
  }

  // (The machine the story is told on stays lit from the moment the camera sets off for it: see frame().)
  function power(k, on = !machines[k].power) {
    const m = machines[k];
    if (k === story.into && story.away) { say(m.name + ' stays lit while the story is on its screen.'); return; }
    m.power = on;
    m.started = true;
    say(m.name + (on ? ' is switched on.' : ' is switched off.'));
  }

  // a knock on a case (at `point` in the room, or squarely if none is given): it rocks on its feet and the ink inside sloshes
  function knock(k, point) {
    const m = machines[k];
    const side = point ? THREE.MathUtils.clamp(m.group.worldToLocal(point.clone()).x / (0.17 * m.scale), -1, 1) : 0;      // which side of its own middle was hit
    m.rockSpeed.x -= 0.2;                                  // tips back,
    m.rockSpeed.y -= 0.16 * side;                          // and away from the side that was hit
    if (m.on > 0.9) ink.slosh(k, -0.5 * side, 0.25);
  }

  // the machine taken apart on the table: put back together, or taken apart again
  for (const b of document.querySelectorAll('[data-do="assemble"]')) b.addEventListener('click', () => {
    if (!hall) { say('The lab is still loading.'); return; }
    const whole = hall.assemble();
    b.textContent = whole ? 'Take it apart' : 'Put it back together';
    say(whole ? 'Inkling, put back together.' : 'Inkling, taken apart.');
  });
  const lab = { renderer, scene, camera, canvas, pin, data, book, machines, knobs, lamps, tubes, ink, sky, still, small, STEP, INSET, BARREL, REF, refFov, size,
    setView, turn, power, knock, say, setScene, custom: () => custom, time: () => time };
  const story = lab.story = new Story(lab);
  story.noLab = true;                                     // inside the screen is the site (site.js), not the 3D lab of an earlier version
  story.ready = () => !!hall;                             // the dive waits at the page until the lab is ready (all of it: `hall` is set last)
  const controls = lab.controls = new Controls(lab);
  edges = outlines(machines[story.into]);
  addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas);
  resize();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(resize);      // a caption is as large as its type: once the type has arrived, the picture is fitted to the captions again
  // A place on the screen's page (in the page's own pixels, 1600 by 1280 from its top left) as a place in the window,
  // as the camera sees it now: the face of the tube, flat once the camera is inside (see makeTube and story.measure).
  const pagePoint = new THREE.Vector3();
  lab.pageToScreen = (x, y) => {
    const fit = machines[story.into].frame.fit;
    pagePoint.copy(fit.centre).addScaledVector(fit.across, (x / 1600 - 0.5) * INSET[0]).addScaledVector(fit.along, (0.5 - y / 1280) * INSET[1]).project(camera);
    return { x: (pagePoint.x * 0.5 + 0.5) * size.w, y: (-pagePoint.y * 0.5 + 0.5) * size.h };
  };
  // The same, measured on the face itself (it is not quite flat): rays through five places in the window onto the tube,
  // each as [page x, page y, window x, window y]. site.js corrects pageToScreen by them once a visit.
  const faceRay = new THREE.Raycaster(), faceAt = new THREE.Vector2();
  lab.pageRay = () => {
    const mesh = tubes.find(t => t.userData.machine === story.into), b = BARREL * (1 - story.deep), out = [];
    if (!mesh) return null;
    camera.updateMatrixWorld();
    for (const [sx, sy] of [[0.12, 0.14], [0.88, 0.14], [0.12, 0.86], [0.88, 0.86], [0.5, 0.5]]) {
      faceRay.setFromCamera(faceAt.set(sx * 2 - 1, 1 - sy * 2), camera);
      const hit = faceRay.intersectObject(mesh, false)[0];
      if (!hit || !hit.uv) continue;
      const px = hit.uv.x * 2 - 1, py = hit.uv.y * 2 - 1, k = (1 + b * (px * px + py * py)) / (1 + b);      // (as makeTube reads its page)
      out.push([(px * k / INSET[0] * 0.5 + 0.5) * 1600, (0.5 - py * k / INSET[1] * 0.5) * 1280, sx * size.w, sy * size.h]);
    }
    return out.length >= 3 ? out : null;
  };
  const glide = lab.glide = story.glide = new Glide(still);      // the wheel's notches, glided (glide.js)
  const site = lab.site = new Site(lab, story);           // inside the middle screen: the site (site.js)
  glide.rests = () => site.rests();                       // (PACE: the site's resting places, for the glide's detents)
  const visuals = lab.visuals = new Visuals(lab, site);   // and the ink drops floating over it (visuals.js)
  // (The scroll cue's line runs for ever, and each step of it costs the page a repaint, seen or not: it is held while
  // the cue is out of the window, and runs on from where it was when it comes back.)
  const cueing = new IntersectionObserver(es => {
    for (const e of es) for (const a of e.target.getAnimations({ subtree: true })) if (a.effect && a.effect.getTiming().iterations === Infinity) { if (e.isIntersecting) a.play(); else a.pause(); }
  });
  document.querySelectorAll('.cue').forEach(el => cueing.observe(el));

  // the same controls for keyboards and screen readers
  document.querySelectorAll('.models button').forEach(b => {
    const k = +b.dataset.machine;
    b.addEventListener('click', () => {
      if (b.dataset.do === 'page') page(k, 1);
      else if (b.dataset.do === 'lamp') power(k);
      else if (b.dataset.do === 'knock') { knock(k, null); say(machines[k].name + ' rocks on its feet.'); }
      else if (b.dataset.do === 'ink') { machines.forEach((m, i) => { if (m.on > 0.9) ink.drop(i); }); say('A drop of ink falls on every lit screen.'); }
      else if (b.dataset.do === 'hour') { sky.offset += 1; say('The room is lit for ' + sky.clock() + ', ' + sky.word() + '.'); }
    });
  });

  // ---------- one picture ----------
  // the ink moves on, the upside-down picture is drawn, then the scene itself
  function draw(dt) {
    sun.tick(time);
    ink.update(dt, time);
    if (hall && story.hall) {
      renderPass.mainScene = hall.scene; renderPass.mainCamera = hall.camera;
      roomPass.enabled = false; roomPass.renderToScreen = false;
      hallPass.enabled = true; hallPass.renderToScreen = true;
      dof.target.copy(hall.focus());
      // At the change the lab's picture is drawn exactly as the room's was (its page is the room's page): no depth of
      // field, beams, grade or vignette, and the room's bloom. They come in as the page opens onto the lab.
      const p = THREE.MathUtils.clamp((story.f - CUT) / (THROUGH - CUT), 0, 1), lab = THREE.MathUtils.smoothstep(p, 0.3, 1);
      shafts.set(sunNow.fromArray(look.sun).multiplyScalar(hall.exposure()), still ? 0 : time, 0.24 * beamBoost * THREE.MathUtils.smoothstep(p, 0.25, 1));
      shafts.uniforms.get('uSteps').value = small ? 10 : scale < 0.9 ? 13 : 22;      // (where the pixels have had to give, the beams take fewer steps too)
      hallBloom.intensity = look.bloom + ((0.32 + 0.25 * look.day) - look.bloom) * lab;
      hallBloom.luminanceMaterial.threshold = look.bloomAt + ((1.05 + 0.9 * (1 - look.day)) - look.bloomAt) * lab;
      dof.bokehScale = (small ? 0.9 : 1.45) * THREE.MathUtils.smoothstep(p, 0.06, 0.4);      // (the page sharp, the lab through its letters soft, until the camera is through)
      grade.uniforms.get('uAmount').value = lab;
      hallVignette.darkness = 0.46 * lab;
      const front = portal && portal.twin.visible && portal.plane.distanceToPoint(hall.camera.position) < 0;
      if (front) cut.copy(portal.plane);                    // (the page's one clipping plane, borrowed: see makePortal's plane)
      composer.render(dt);
      if (front) { cut.normal.set(0, -1, 0); cut.constant = 1e4; }
      return;
    }
    if (hallPass) {
      renderPass.mainScene = scene; renderPass.mainCamera = camera;
      roomPass.enabled = true; roomPass.renderToScreen = true;
      hallPass.enabled = false; hallPass.renderToScreen = false;
    }
    // What the bench top shows of what stands on it. (Not once the camera is inside the screen: no bench is in the picture then.)
    if (story.deep < 0.999) {
      for (const o of flat) o.visible = false;              // the bench leaves itself out of its own reflection
      scene.matrixAutoUpdate = false;
      scene.matrix.copy(flipped);
      scene.updateMatrixWorld(true);
      sun.mirror(true);
      cut.constant = data.bench_z;
      renderer.setRenderTarget(seen);
      renderer.clear();
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      cut.constant = 1e4;
      sun.mirror(false);
      scene.matrix.identity();
      scene.updateMatrixWorld(true);
      for (const o of flat) o.visible = true;
    }
    composer.render(dt);
  }

  // The page keeps the room's hour: dark ink on paper by day, pale ink on a dark page at night. `dark` runs from
  // 0 to 1 between the two, and the page's colours are set from it.
  let dark = 1, darkGoal = 1, darkSet = -1;
  // The light on the wall (its luminance, before the picture's tone curve) under which the page turns to night, and
  // over which it turns back to day: either side of the light in which dark ink and pale ink read equally well on
  // the wall behind the navigation and the hero's caption (measured in the picture: the sun about a degree up).
  const NIGHT_BELOW = 0.24, DAY_ABOVE = 0.26;
  function theme(dt) {
    dark = dark < darkGoal ? Math.min(darkGoal, dark + dt / 0.6) : Math.max(darkGoal, dark - dt / 0.6);
    if (dark === darkSet) return;
    darkSet = dark;
    const e = dark * dark * (3 - 2 * dark), mix = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * e));
    const inkNow = mix(DAY.ink, NIGHT.ink), paper = mix(DAY.paper, NIGHT.paper);
    root.style.setProperty('--ink', 'rgb(' + inkNow + ')');
    root.style.setProperty('--paper', 'rgb(' + paper + ')');
    root.style.setProperty('--rule', 'rgba(' + inkNow + ',0.16)');
    root.classList.toggle('night', dark > 0.5);
    darkE = e;                                              // NIGHT: the same eased darkness, for the screen's page and the site's canvases
    root.style.setProperty('--dark', e.toFixed(3));         // (and for night.css, which mixes the site's colours by it)
  }
  // NIGHT (night.css; SPEC.md says why): inside the screen the story goes into, the page turns to night as the camera
  // arrives at it, under a dome of the night paper rising up the window (the site's own curved edge, 64% of the
  // window across and 46% of it deep), in step with the scroll: from where the screen's page first covers the whole
  // window (by f 0.80 at 1440 x 900, 390 x 844 and 710 x 900; later in a window where it covers later, as it is found
  // there) to f 0.955, before the site takes the page over at 0.96. It turns back to the day's paper unseen, under
  // Join's field (paper at night) while that covers the whole window, so the way out of the screen is the day's own. On
  // the root: `night-in`, the page under the site is night (to the degree of --dark: set from the first of the hour's
  // ease); `night-wipe`, the dome is crossing the window (the navigation's dark copy is cut to its white part);
  // `night-foot`, the dome has covered the band under the notice (see nightInside()).
  const NIGHT_IN = [0.8, 0.92, 0.955];      // the dome's start: never before the first, never after the second; it is over the whole window by the third
  const FOOT_VEIL = 176;                    // (night.css: the height of the night's veil over a narrow window's foot, px)
  let darkE = 1, snKey = '', coverAt = NIGHT_IN[1], coverW = 0, coverH = 0, coverFound = false, nfootV = -1, pullV = -1;
  // a loop of points on machine m (see outlines()) as a closed line of points in the window, as the camera sees it now
  const inWindowOf = (m, loop, box) => {
    const at = [];
    for (const p of loop) {
      spot.copy(p).applyMatrix4(m.group.matrixWorld).project(camera);
      at.push(box.left + (spot.x * 0.5 + 0.5) * box.width, box.top + (-spot.y * 0.5 + 0.5) * box.height);
    }
    return at;
  };
  // the screen's page as it is really seen, in the window: the glass's outline cut by the lip of the case's black face
  // (the face stands in front of the glass's rim, and hides the page's edge when the screen is seen from the side)
  let allEdges = null;
  const pageSeen = (k, box, inset = 0) => {
    if (!allEdges) allEdges = machines.map(m => outlines(m));      // (every machine's: a lit screen beside the story's can pass under the navigation too)
    const m = machines[k], e = allEdges[k], seen = clipTo(inWindowOf(m, e.screen, box), inWindowOf(m, e.lip, box));
    if (inset > 0 && seen.length >= 6) {      // (drawn in from its edge by `inset` px, off the shading the page's own edge has)
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < seen.length; i += 2) { x0 = Math.min(x0, seen[i]); x1 = Math.max(x1, seen[i]); y0 = Math.min(y0, seen[i + 1]); y1 = Math.max(y1, seen[i + 1]); }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, kx = Math.max(0, 1 - 2 * inset / Math.max(1, x1 - x0)), ky = Math.max(0, 1 - 2 * inset / Math.max(1, y1 - y0));
      for (let i = 0; i < seen.length; i += 2) { seen[i] = cx + (seen[i] - cx) * kx; seen[i + 1] = cy + (seen[i + 1] - cy) * ky; }
    }
    return seen;
  };
  // The story's machine as the camera sees it: a lit screen beside it is partly behind it, so that screen's page is cut
  // to what of it the case leaves seen. The case (its lacquer shell, its black face and its feet) is convex, so its
  // outline in the window is the outline round the points of it that stand furthest out, as the camera sees them. Those
  // points are found once, as the page opens (the case's furthest point in each of 320 directions round it); each frame
  // they are seen through the camera and their outline taken, a pixel wider all round, so the copy's letters never
  // touch the case's own soft edge. (Cut off straight up and down at the case's furthest reach in the bar's strip, the
  // pages lost what lay under the case's curved top corner, which crosses that strip on a slant: the bar's words stood
  // pale on the white of the page beside it, f 2.39 to 2.44.) (null: some of the case is behind the camera, so near
  // that it fills the window.)
  let caseHull = null, caseHullMs = 0, caseBehind = [];
  function findCaseHull() {
    const t0 = performance.now(), m = machines[story.into], pts = [], seenAt = new Set();
    for (const o of m.group.children) {
      if (!o.isMesh || !/_(shell|foot)/.test(o.name)) continue;
      o.updateMatrix();
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrix), key = Math.round(p.x * 1e4) + ',' + Math.round(p.y * 1e4) + ',' + Math.round(p.z * 1e4);
        if (!seenAt.has(key)) { seenAt.add(key); pts.push(p); }
      }
    }
    const far = new Set(), n = 320, step = Math.PI * (3 - Math.sqrt(5));
    for (let k = 0; k < n; k++) {
      const y = 1 - 2 * (k + 0.5) / n, r = Math.sqrt(1 - y * y), dx = r * Math.cos(step * k), dz = r * Math.sin(step * k);
      let best = -Infinity, at = -1;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], d = p.x * dx + p.y * y + p.z * dz; if (d > best) { best = d; at = i; } }
      far.add(at);
    }
    caseHull = [...far].map(i => pts[i]);
    // (and which of the other machines stand behind it: the three are staggered along the bench, the left one forward of
    // the story's, the right one back; the case hides only the pages of those behind it)
    const at = new THREE.Vector3();
    caseBehind = machines.map((o, k) => k !== story.into && m.group.worldToLocal(o.group.localToWorld(at.copy(o.localBox.min).add(o.localBox.max).multiplyScalar(0.5))).z < 0);
    caseHullMs = performance.now() - t0;
  }
  const caseOutline = box => {
    const m = machines[story.into], at = [];
    if (!caseHull) findCaseHull();
    for (const p of caseHull) {
      spot.copy(p).applyMatrix4(m.group.matrixWorld).project(camera);
      if (spot.z > 1 || spot.z < -1) return null;
      at.push([box.left + (spot.x * 0.5 + 0.5) * box.width, box.top + (-spot.y * 0.5 + 0.5) * box.height]);
    }
    return grown(outlineOf(at), 1);
  };
  // the outline round points in the window (Andrew's monotone chain), as a closed line of points x, y, x, y ...
  function outlineOf(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    for (const p of pts) { while (lo.length >= 2 && turn(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length >= 2 && turn(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    lo.pop(); hi.pop();
    const out = [];
    for (const p of lo.concat(hi)) out.push(p[0], p[1]);
    return out;
  }
  // a closed convex line of points drawn out by d px all round, from its middle
  function grown(loop, d) {
    const n = loop.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < loop.length; i += 2) { cx += loop[i] / n; cy += loop[i + 1] / n; }
    for (let i = 0; i < loop.length; i += 2) {
      const dx = loop[i] - cx, dy = loop[i + 1] - cy, l = Math.hypot(dx, dy) || 1;
      loop[i] += dx / l * d; loop[i + 1] += dy / l * d;
    }
    return loop;
  }
  const holds = (pts, x, y) => {      // (a point in a closed line of points: the crossing rule)
    let c = false;
    for (let i = 0, n = pts.length, j = n - 2; i < n; j = i, i += 2) {
      const xi = pts[i], yi = pts[i + 1], xj = pts[j], yj = pts[j + 1];
      if ((yi > y) !== (yj > y) && x < xi + (xj - xi) * (y - yi) / (yj - yi)) c = !c;
    }
    return c;
  };
  // Where the dome starts: the f at which the screen's page has been found to cover the whole window (kept for the
  // window's size, found again after a resize; until it is found, the latest start). The page covers the window from
  // some f on and for every f after it, so the first f it is seen to cover it at is that f, to a frame's step.
  const covers = box => {      // (the screen's page as the camera sees it now: over all four corners of the window?)
    const seen = pageSeen(story.into, box), x0 = box.left + 1, x1 = box.right - 1, y0 = box.top + 1, y1 = box.bottom - 1;
    return seen.length >= 6 && holds(seen, x0, y0) && holds(seen, x1, y0) && holds(seen, x0, y1) && holds(seen, x1, y1);
  };
  function findCover(box) {
    const f = story.f;
    if (!box) return;
    if (box.width !== coverW || box.height !== coverH) { coverW = box.width; coverH = box.height; coverAt = NIGHT_IN[1]; coverFound = false; }
    // (a page opened past the dome's start, by a link or a reload inside the site, has never passed through it: so the
    // start is found once, the first time the room is drawn on this side of the site, by posing the camera along the
    // way in (the pose is the scroll's alone) and putting it back. However the page was reached, the dome then comes
    // and goes over the same stretch of the scroll; found only as it was passed, it drained in 54 px going back up)
    if (!coverFound && f >= 0.6 && f < 1) {
      coverFound = true;
      const at = g => { story.pose(g, 1, 0); return covers(box); };
      let lo = 0.6, hi = NIGHT_IN[1];
      if (at(lo)) hi = lo;
      else if (!at(hi)) lo = hi;
      else for (let i = 0; i < 9; i++) { const mid = 0.5 * (lo + hi); if (at(mid)) hi = mid; else lo = mid; }
      coverAt = Math.min(coverAt, hi);
      story.pose(story.fe, 1, 0);
    }
    if (f < 0.6 || f > NIGHT_IN[2]) return;
    const all = covers(box);
    if (all && f < coverAt) coverAt = f;
    else if (!all && f >= coverAt && f < NIGHT_IN[1]) coverAt = Math.min(NIGHT_IN[1], f + 0.002);
  }
  function nightRise() {
    const f = story.f;
    if (f >= 2 || f < NIGHT_IN[0]) return 0;
    if (f < 1) return THREE.MathUtils.smoothstep(f, Math.min(NIGHT_IN[1], Math.max(NIGHT_IN[0], coverAt)), NIGHT_IN[2]);
    const at = site.at, j = at && at.chapters && at.chapters.find(c => c.id === 'join-us');
    const sy = story.yOf(f) - story.yOf(1), H = site.H || innerHeight;
    const flip = j && j.field !== null && j.field !== undefined ? j.field + 0.5 * j.fieldH - 0.5 * H : at ? at.total - 3 * H : Infinity;
    return sy < flip ? 1 : 0;
  }
  let rise = 0;
  function nightInside(box) {
    findCover(box);
    rise = nightRise();
    const m = machines[story.into];
    for (const k of machines) { k.tube.uniforms.uNight.value = 0; k.tube.uniforms.uRise.value = 0; }
    if (m) { m.tube.uniforms.uNight.value = darkE; m.tube.uniforms.uRise.value = rise; m.tube.uniforms.uRes.value.copy(frameSize.value); }
    // (from the first frame of a change of hour, never only past its middle: all that follows is mixed by --dark, so
    // nothing of it snaps at the middle)
    const on = darkE > 0 && rise > 0, H = site.H || innerHeight;
    // (and `night-foot`: the dome has covered the band at the window's foot, under the notice, and the page's own words
    // are still there: in a narrow window the screen's last line, "17B active parameters", runs there, and night.css
    // lays a veil of the night's paper over the band so it fades out under the notice instead of being cut by its slip;
    // --nfoot, how far the dome has gone on past the band, brings the veil in with it rather than in one frame)
    const band = (0.1725 + FOOT_VEIL / H) / 1.2;
    const low = on && (story.f < 1 ? rise >= band : story.yOf(story.f) - story.yOf(1) < 1.5 * H);
    const nf = low ? (story.f < 1 ? Math.round(1000 * THREE.MathUtils.smoothstep(rise, band, band + 0.15)) / 1000 : 1) : 0;
    if (nf !== nfootV) { nfootV = nf; root.style.setProperty('--nfoot', nf); }
    // (and --pull: the camera's first stretch of the way back out, f 2 to 2.03, over which the notice, on the day's paper
    // after Join, goes over to its night slip before anything but that paper is behind it: night.css)
    const pull = darkE > 0 && story.f >= 2 && story.f < 3 ? Math.round(1000 * THREE.MathUtils.clamp((story.f - 2) / 0.03, 0, 1)) / 1000 : 0;
    if (pull !== pullV) { pullV = pull; root.style.setProperty('--pull', pull); root.classList.toggle('pulling', pull > 0 && pull < 1); }      // (pulling: the night slip is being wiped in across the notice, night.css)
    // (night-in from the first of the hour's ease, so what follows --dark follows it all the way; and `dusk`, the hour
    // is night or on its way to or from it, wherever the page is: Join's field and what stands on it follow --dark too,
    // after the page under it has turned back)
    // (and `night-ease` for the length of a change of hour itself: night.css lets the night's selection colours go for it,
    // as a highlight's style is worked out for every element whenever the page is restyled, and through a change of
    // hour the whole page is restyled every frame)
    const key = (darkE > 0 && rise >= 1 ? 'a' : '-') + (on && rise < 1 && story.f < 1 ? 'w' : '-') + (low ? 'f' : '-') + (darkE > 0 ? 'd' : '-') + (darkE > 0 && darkE < 1 ? 'e' : '-');
    if (key !== snKey) {
      snKey = key;
      root.classList.toggle('night-in', key[0] === 'a');
      root.classList.toggle('night-wipe', key[1] === 'w');
      root.classList.toggle('night-foot', key[2] === 'f');
      root.classList.toggle('dusk', key[3] === 'd');
      root.classList.toggle('night-ease', key[4] === 'e');
    }
  }
  // the part of the window still white while the dome crosses it (above its edge), as a closed line of points
  function dayPart(box) {
    const W = box.width, H = box.height, pts = [box.left - 60, box.top - 60, box.right + 60, box.top - 60], n = 48;
    for (let i = n; i >= 0; i--) {
      const x = -60 + (W + 120) * i / n, u = Math.max(-1, Math.min(1, (x / W - 0.5) / 0.64));
      pts.push(box.left + x, box.top + (1 - 1.2 * rise + 0.46 * (1 - Math.sqrt(1 - u * u))) * H);
    }
    return pts;
  }
  // what of a closed line of points lies inside a convex one (Sutherland-Hodgman)
  function clipTo(loop, hull) {
    const n = hull.length / 2;
    let area = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; area += hull[2 * i] * hull[2 * j + 1] - hull[2 * j] * hull[2 * i + 1]; }
    const s = area > 0 ? 1 : -1;
    let out = loop;
    for (let i = 0; i < n && out.length >= 6; i++) {
      const j = (i + 1) % n, ax = hull[2 * i], ay = hull[2 * i + 1], bx = hull[2 * j], by = hull[2 * j + 1];
      const side = (x, y) => s * ((bx - ax) * (y - ay) - (by - ay) * (x - ax));
      const from = out;
      out = [];
      for (let k = 0; k < from.length; k += 2) {
        const q = (k + 2) % from.length, px = from[k], py = from[k + 1], qx = from[q], qy = from[q + 1], sp = side(px, py), sq = side(qx, qy);
        if (sp >= 0) out.push(px, py);
        if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push(px + (qx - px) * t, py + (qy - py) * t); }
      }
    }
    return out;
  }

  const wallA = data.light.wall.mean_a, wallB = data.light.wall.mean_b, wallC = data.light.wall.mean_c;
  const backdrop = new THREE.Color(data.wall_colour);
  const wallLit = l => [0, 1, 2].map(i => l.sky[i] * wallA[i] + l.sun[i] * (0.5 * wallB[i] + wallC[i]));      // the light on the wall behind the words
  function lightUp(dt) {
    const deep = story.deep;                                // how far the screen the story goes into has taken the window over
    theme(dt);
    const box = story.away && !story.hall && (story.f < 1 || !story.inside) ? canvas.getBoundingClientRect() : null;      // (NIGHT: the canvas in the window, wherever a copy may be cut or the dome's start found)
    nightInside(box);                                       // NIGHT: the screen's page at night, and the root's night-in, night-wipe
    machines.forEach((m, k) => {
      m.tube.uniforms.uOn.value = m.on;
      m.tube.uniforms.uStrength.value = look.tube;
      m.tube.uniforms.uScan.value = k === story.into ? 1 - deep : 1;
      // going into a screen it becomes a flat page: its bulge, its edge shading and the room's reflection on its glass
      // all go as the page takes the window over, so the site inside it lies on it as on paper
      m.tube.uniforms.uBarrel.value = BARREL * (k === story.into ? 1 - deep : 1);
      m.tube.uniforms.uFlat.value = k === story.into ? deep : 0;
      // (inside, the site holds a copy of the page's words in their place) (NIGHT: under the night's page, once the copy is
      // up over them, the screen's own words go from under it in one step: fading there, 2 px off the copy, they gave
      // each of its letters a grey edge for a few frames)
      m.tube.uniforms.uHideType.value = k === story.into ? (darkE > 0 && rise >= 1 && site.hide > 0 ? 1 : site.hide) : 0;
      // (NIGHT: a narrow window's notice stands on its night slip over this page from the moment the camera sets off: the
      // page's own type fades out toward it, materials.js, so its last line is never cut by the slip)
      m.tube.uniforms.uFoot.value.set(FOOT_VEIL * frameSize.value.y / Math.max(1, size.h), k === story.into && story.narrow.matches && story.away && (story.f > 0.6 && story.f < 1 || story.f >= 2) ? darkE : 0);      // (on the way in, and on the way back out over the day's page)
      // (a page written behind the site's copy, opened deep in the site: its dye kept off it until the copy is given back)
      if (m.quiet && site.hide < 0.999) m.quiet = false;
      m.tube.uniforms.uQuiet.value = m.quiet ? 1 : 0;
      m.glass.envMapIntensity = 0.85 * (k === story.into ? 1 - deep : 1);
      m.lens.color.setRGB(0.06 + 2.2 * m.lamp, 0.03 + 1.6 * m.lamp, 0.015 + 1.05 * m.lamp);
      // a change of colour on its way down the case
      if (m.wipe < 1) m.wipe = Math.min(1, m.wipe + dt / 0.95);
      const high = m.localBox.max.y + 0.08;
      m.lacquer.userData.own.uWipe.value.set(m.wipe >= 1 ? -1e3 : m.group.position.y + high - m.wipe * (high + 0.14), m.wipe >= 1 ? 0 : 1);
    });
    sun.light(look, machines.map(m => m.on * m.on * look.tube * look.glow * 0.9));
    bloom.luminanceMaterial.threshold = look.bloomAt;
    bloom.intensity = look.bloom;
    vignette.darkness = 0.42 * (1 - deep);                  // (inside the screen the page is paper edge to edge: the tube's own falling-off toward its corners is all the darkening there is)
    // The copies of the navigation and, in a narrow window, of the foot (see shadeOf()) are cut to where that
    // screen is in the window right now: at night to its page, by day to the black face between its page and the
    // lip of its case. The foot's is cut off as well at the top of the sheet of paper that is still drawing back
    // from under it: over that sheet the foot is as it is over the room.
    // NIGHT: the notice stands on a slip of the night's paper wherever the screen can be behind it (night.css), so it
    // never needs its copy. The navigation's dark copy is cut to each lit screen's page as it is really seen (the glass's
    // outline cut by the lip: the outline alone reached onto the bezel on the close way out, and the copy's letters drew
    // dark on the black there, the ghost letters); while the night's dome crosses the window, to the page's white part.
    if (box && darkE > 0 && root.classList.contains('night-wipe')) {
      const seen = pageSeen(story.into, box), white = dayPart(box);
      cutTo(navShade, navBar.getBoundingClientRect(), [seen.length >= 6 ? clipTo(white, seen) : white], 1e9);
      recut(footShade, NOTHING);
    } else if (story.away && !story.inside && !story.hall) {
      const m = machines[story.into];
      if (dark > 0.5) {
        const nb = navBar.getBoundingClientRect(), loops = [];
        let hull;
        machines.forEach((other, k) => {
          if (k !== story.into && other.on <= 0.5) return;
          const seen = pageSeen(k, box, 3);
          if (seen.length < 6) return;
          if (caseBehind[k]) {
            if (hull === undefined) hull = caseOutline(box);
            if (!hull) return;                                // (the story's case fills the window: nothing beside it is seen)
            const behind = clipTo(hull, seen);                  // (what of that page the case hides: the cut is even-odd, so it is taken out)
            if (behind.length >= 6) loops.push(behind);
          }
          loops.push(seen);
        });
        cutTo(navShade, nb, loops, 1e9);
        // (a narrow window's foot: its pale copy over the black face fades out through a change of hour, night.css, and
        // so is still cut to the day's face until the hour is wholly night)
        if (story.narrow.matches && darkE < 1) cutTo(footShade, foot.getBoundingClientRect(), [inWindowOf(m, edges.lip, box), inWindowOf(m, edges.screen, box)], story.drawn < 1 ? box.top + box.height * (0.5 + 0.5 * story.drawn) : 1e9);
        else recut(footShade, NOTHING);
      } else {
        const loops = [inWindowOf(m, edges.lip, box), inWindowOf(m, edges.screen, box)];
        cutTo(navShade, navBar.getBoundingClientRect(), loops, 1e9);
        if (story.narrow.matches) cutTo(footShade, foot.getBoundingClientRect(), loops, story.drawn < 1 ? box.top + box.height * (0.5 + 0.5 * story.drawn) : 1e9);
        else recut(footShade, NOTHING);
      }
    } else {                                                // in the room, and inside the screen, neither copy is to be seen
      recut(navShade, NOTHING);
      recut(footShade, NOTHING);
    }
    // Behind everything: the wall's own colour in its light (seen only past the wall's ends, in a very wide window).
    const lit = wallLit(look);
    scene.background.setRGB(backdrop.r * lit[0], backdrop.g * lit[1], backdrop.b * lit[2]);
    // The page keeps the room's hour: pale ink on a dark page once the light on the wall is low (with some
    // give, so it never flutters). Until the scene has been shown it stays as the loader has it.
    if (shown || still) hour(lit);
  }
  // Whether the page is the day's or the night's, from the light on the wall behind its words.
  function hour(lit) {
    const behind = 0.2126 * lit[0] + 0.7152 * lit[1] + 0.0722 * lit[2];
    if (darkGoal === 0 && behind < NIGHT_BELOW) darkGoal = 1;
    else if (darkGoal === 1 && behind > DAY_ABOVE) darkGoal = 0;
  }
  // The scene is out of the window (the page has been scrolled on past it, or was opened below it), and nothing of
  // it is drawn. The page still keeps the hour: its colours go straight to those of the visitor's own time,
  // whatever the scene was in the middle of.
  let offAt = -1e9;
  function offstage(now) {
    if (now - offAt < 1000) return;
    offAt = now;
    hour(wallLit(lookAt(sky.target())));
    dark = darkGoal;
    theme(0);
  }

  // NIGHT (night.css, html.rw): the room's own words, the bar's name, its chapter's name and Menu, and the caption on the
  // wall, each in the ink that reads on the picture behind it. Through a change of hour (a turn of the time knob, the
  // real dusk) the room relights well before and after the page's hour turns, and the wall under each of them passes
  // the grey on which the day's ink and the night's read alike at its own moment (under Menu, in the window's shadow,
  // long before the caption's sunlit patch): each is turned there, at a step. That grey is read off the picture itself:
  // a few rows of pixels under each, copied on the graphics card and read back a frame or two later, never waited on.
  // Over a machine's screen the copies (above) are what reads, so its face is left out. By day at midday that is the
  // day's ink everywhere and at night the night's, as before; only where the wall under a word is too dark for the
  // day's ink, or too light for the night's, does that word take the other.
  const roomWords = (() => {
    const gl = renderer.getContext();
    if (!gl || typeof gl.fenceSync !== 'function') return null;      // (WebGL 2 only)
    const LIN = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const v = i / 255; LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    const PALE = 0.8346 + 0.05, DARK = 0.0066 + 0.05;      // (the two inks' luminances, plus WCAG's flare: rgb(241, 236, 228) and rgb(22, 19, 15))
    const CHUNK = 24;                                          // (a word's worth of a line, CSS px: what a reader takes in at once)
    // the groups that turn on their own: the bar's name, its chapter's name and its Menu, and each line of the caption
    const groups = [...navBar.querySelectorAll(':scope > :is(.wordmark, .now-name, .menu-toggle)')].map(el => ({ el, nav: true }))
      .concat([...caption.querySelectorAll('.say .ln, .touch .ln')].map(el => ({ el, nav: false })));
    const menu = navBar.querySelector(':scope > .menu');
    let pbo = null, sync = null, stale = false, data = new Uint8Array(0), reads = [], last = -1e9, measured = -1, on = false, np = null, cp = null;
    // (where each group's words stand: the bar's in the window; the caption's lines in the caption's own box, which
    // placeCaption() lays on the wall by capM)
    const measure = () => {
      measured = size.w * 1e5 + size.h;
      for (const g of groups) {
        if (!g.el.offsetWidth) { g.box = null; continue; }
        if (g.nav) { const b = g.el.getBoundingClientRect(); g.box = [b.left, b.top, b.width, b.height]; continue; }
        let x = 0, y = 0;
        for (let e = g.el; e && e !== caption; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; }
        g.box = [x, y, g.el.offsetWidth, g.el.offsetHeight];
      }
    };
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { measured = -1; });
    // (the page's own hour, where no room is to be seen under a word: pale from the middle of a change of hour; over the
    // night's dome as it crosses the window, from where the dome passes the grey, as night.css turns the bar there)
    const hourInk = () => root.classList.contains('night-wipe') ? darkE > 0.7895 : darkE > 0.5;
    const set = (g, pale) => {
      g.pale = pale;
      g.el.classList.toggle('rw-p', pale);
      const n = groups.some(o => o.nav && o.pale), c = groups.some(o => !o.nav && o.pale);
      if (n !== np) { np = n; navBar.classList.toggle('rw-np', n); }      // (main.css multiplies the day's ink into the wall: not under a pale word)
      if (c !== cp) { cp = c; caption.classList.toggle('rw-cp', c); }      // (on the two themselves, never the root: a class there restyles the whole page)
    };
    // what of the row y (CSS px) is over a machine's face, as spans [x0, x1, ...] (where its lip's outline crosses the row)
    const faceSpans = (loops, y) => {
      const out = [];
      for (const loop of loops) {
        const xs = [];
        for (let i = 0, n = loop.length, j = n - 2; i < n; j = i, i += 2) { const yi = loop[i + 1], yj = loop[j + 1]; if ((yi > y) !== (yj > y)) xs.push(loop[i] + (loop[j] - loop[i]) * (y - yi) / (yj - yi)); }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) out.push(xs[k], xs[k + 1]);
      }
      return out;
    };
    // the reading laid out a frame or two ago, if the graphics card has finished it: each group's ink. Its rows are cut
    // in chunks a word or so long; each ink's contrast on the group is its worst chunk's (on a chunk's mean ground), and
    // the group takes the ink whose worst chunk reads the better: at rest once it is clearly better; while the light is
    // moving (one way only: nothing to flutter), a little ahead of the crossing, toward the ink it is going to
    const take = toward => {
      if (!sync) return;
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) return;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data, 0, data.length);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(sync); sync = null;
      gl.deleteBuffer(pbo); pbo = null;      // (a buffer of its own for each reading: one written again before it was read lost the driver's quick copy of it)
      if (stale) { stale = false; return; }      // (laid before the room was last left: read, so the buffer is free, and let go)
      for (const g of groups) {
        let worstP = Infinity, worstD = Infinity, n = 0;
        for (const r of reads) {
          if (r.g !== g) continue;
          for (let c0 = 0; c0 < r.w; c0 += r.chunk) {
            let sum = 0, k = 0;
            for (let i = c0, c1 = Math.min(r.w, c0 + r.chunk); i < c1; i++) {
              if (r.skip && r.skip(i)) continue;
              const o = r.at + 4 * i;
              sum += 0.2126 * LIN[data[o]] + 0.7152 * LIN[data[o + 1]] + 0.0722 * LIN[data[o + 2]]; k++;
            }
            if (k < 0.5 * r.chunk) continue;
            const L = sum / k + 0.05;
            worstP = Math.min(worstP, PALE / L); worstD = Math.min(worstD, L / DARK); n++;
          }
        }
        let pale;
        if (!n) pale = hourInk();      // (nothing of the room under it, only a screen, whose copies read there: the page's own hour)
        else {
          // (where the two change places: while the light moves, a little ahead of the crossing toward the ink it is going
          // to, as the reading is a frame or two old by the time it shows; and either way only once the other ink reads
          // clearly better, so a word never flutters on a wall that is all but still)
          const lead = toward < 0 ? 1.12 : toward > 0 ? 1 / 1.12 : 1;
          pale = g.pale ? worstP * 1.06 >= lead * worstD : worstP > 1.06 * lead * worstD;
        }
        if (pale !== g.pale) set(g, pale);
      }
    };
    // a few rows of pixels under each group, copied on the graphics card right after the picture is drawn
    const lay = () => {
      const W = frameSize.value.x, H = frameSize.value.y, kx = W / size.w, ky = H / size.h;
      const away = story.away, loops = away ? machines.map((m, k) => { if (!allEdges) allEdges = machines.map(o => outlines(o)); return inWindowOf(m, allEdges[k].lip, { left: 0, top: 0, width: size.w, height: size.h }); }) : [];
      const rows = [];
      const row = (g, x0, x1, y) => {
        const X0 = Math.max(0, Math.round(x0 * kx)), X1 = Math.min(W, Math.round(x1 * kx)), Y = Math.round(H - y * ky);
        if (X1 - X0 < 4 || Y < 0 || Y >= H) return;
        const spans = away ? faceSpans(loops, y) : null;
        rows.push({ g, x: X0, y: Y, w: X1 - X0, chunk: Math.max(4, Math.round(CHUNK * kx)), skip: spans && spans.length ? i => { const x = (X0 + i) / kx; for (let k = 0; k < spans.length; k += 2) if (x >= spans[k] && x <= spans[k + 1]) return true; return false; } : null });
      };
      const wall = !!capM && !away && onWall.matches;      // (the caption is on the wall only in a wide window, and only until the camera sets off)
      for (const g of groups) {
        if (!g.box) continue;
        const [x, y, w, h] = g.box;
        if (g.nav) { for (const t of [0.35, 0.7]) row(g, x, x + w, y + t * h); continue; }
        if (!wall) continue;
        const [a, b, c, d, e, f] = capM;
        for (const t of [0.42, 0.72]) { const ly = y + t * h; row(g, a * x + c * ly + e, a * (x + w) + c * ly + e, b * (x + 0.5 * w) + d * ly + f); }
      }
      if (!rows.length) { const p = hourInk(); for (const g of groups) if (g.pale !== p) set(g, p); return; }
      let bytes = 0;
      for (const r of rows) { r.at = bytes; bytes += 4 * r.w; }
      if (data.length !== bytes) data = new Uint8Array(bytes);
      pbo = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
      renderer.setRenderTarget(null);
      for (const r of rows) gl.readPixels(r.x, r.y, r.w, 1, gl.RGBA, gl.UNSIGNED_BYTE, r.at);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      reads = rows;
    };
    return {
      // each frame the room was drawn: take the last reading, and lay the next (every frame while the light is
      // changing, twice a second while it is still)
      after(now) {
        const room = !story.inside && !story.hall && !root.classList.contains('beyond') && !(menu && menu.open) && shown;
        if (room !== on) {
          on = room;
          if (on) { const p = hourInk(); for (const g of groups) set(g, p); stale = !!sync; }      // (from the page's own hour, until the picture says otherwise)
          root.classList.toggle('rw', on);
        }
        if (!on) return;
        const rising = sky.target() - look.height, moving = Math.abs(rising) > 0.05 || (dark > 0 && dark < 1);
        take(Math.abs(rising) > 0.05 ? (rising > 0 ? -1 : 1) : dark > 0 && dark < 1 ? (darkGoal > 0.5 ? 1 : -1) : 0);      // (which way the light is going: 1 toward the night, -1 toward the day)
        if (measured !== size.w * 1e5 + size.h) measure();
        if (!sync && (moving || now - last > 0.5)) { last = now; lay(); }
      },
    };
  })();

  // Where each tube's warm-up line and each lamp are in the picture right now, as fractions of its width and
  // height (0,0 = top left). The loader draws the same lines over its still, so the two can change places unseen.
  const spot = new THREE.Vector3();
  const place = p => { spot.copy(p).project(camera); return [+(spot.x * 0.5 + 0.5).toFixed(5), +(-spot.y * 0.5 + 0.5).toFixed(5)]; };
  const lines = () => machines.map(m => {
    const f = m.frame.fit, reach = 0.5 * LINE_REACH * (1 - Math.pow(1 - LINE * 2.6, 3));      // half the line's length, in u
    return {
      from: place(f.centre.clone().addScaledVector(f.across, -reach)),
      to: place(f.centre.clone().addScaledVector(f.across, reach)),
      lamp: place(m.lampAt.getWorldPosition(new THREE.Vector3())),
    };
  });

  // For making stills from the console (window.lab.freeze): hold the scene at one moment.
  // { height: the sun's, on, lamp, f: where along the story, opened: 0..1, plain: the room as wide as the window and centred }
  let held = null;
  const freeze = o => { held = o; root.classList.toggle('shot', !!o); if (grain) grain.blendMode.opacity.value = o ? 0 : 0.075; };

  // Build every shader and put every picture on the graphics card before anything is shown: first without holding
  // up the loader's own animation where the browser can do that, then two real draws with everything in view and
  // every part of the ink at work.
  story.pose(0, 0);
  scene.updateMatrixWorld(true);
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* the draws below build whatever is left */ }
  scene.traverse(o => { o.frustumCulled = false; });
  machines.forEach((m, k) => { ink.write(k, 60); ink.drop(k); m.on = 1; });
  lightUp(0);
  draw(1 / 60);
  draw(1 / 60);
  ink.clear();
  scene.traverse(o => { if (o.isMesh && o.material !== unseen) o.frustumCulled = true; });
  findCaseHull();                                         // (NIGHT: the story case's outermost points, found once while the page opens, never while it is scrolled)

  // The scene starts exactly as the loader's still shows it: night, the camera standing back, every lamp lit and
  // every tube showing its warm-up line. From there the tubes open, the day arrives and the camera walks in.
  machines.forEach(m => { m.lamp = 1; m.on = still ? 0 : LINE; });
  story.pose(0, 0);
  if (!still) sky.start(LOWEST);
  wake.set(1);

  // ---------- run ----------
  let visible = true, last = performance.now(), clockText = '';
  let slow = 0, quick = 0, sum = 0, count = 0, lastFix = 0, gave = false, refit = false;
  // (a pin that only touches the window's edge, as it does when the page rests exactly on the section after the scene, counts as out of it)
  new IntersectionObserver(es => { visible = es[es.length - 1].isIntersecting; last = performance.now(); roomDue = true; }, { rootMargin: '-1px 0px' }).observe(pin);
  document.addEventListener('visibilitychange', () => { last = performance.now(); });

  const ease = t => t * t * (3 - 2 * t);
  const toward = (v, goal, by) => v < goal ? Math.min(goal, v + by) : Math.max(goal, v - by);

  // Frames at an even pace, in step with the screen: every refresh is drawn while the frames keep up with it (240 a
  // second on a 240 Hz screen). Only if they come late for a sustained while is every second refresh drawn (or every
  // third...), so that each frame keeps the same time: frames dropped all the while read as a stutter where an even
  // rate does not. It goes back up as soon as the frames have fitted the faster rate for a while. (Below about 60 a
  // second it is the number of pixels that gives, as before.)
  //  - the screen's refresh: the gap between refreshes in the lowest cluster of the last 120 (a stretch of slow frames,
  //    whose gaps are two refreshes or more, never halves the rate it sees: a new reading is taken only when two agree)
  //  - a frame's cost, in refreshes: how many refreshes on from a drawn frame the next refresh came (one skipped costs
  //    nothing, so this is the drawn frame's own time, whatever the rate being drawn)
  //  - down: more than a fifth of the frames late (a refresh or more after their time) for a second, to the rate that
  //    nine frames in ten fit; up: 92 frames in 100 fitting a faster rate (well inside the fifth that would bring it
  //    down again) and hardly any late, for a second (longer after a try that did not hold: twice as long each time,
  //    up to 16 seconds), so it never flips between two rates
  const pace = { vsync: 0, every: 1, prev: 0, drawn: 0, gaps: [], ticks: 0, read: 0, cost: false,
    win: 0, n: 0, late: 0, fit: new Array(9).fill(0), hot: 0, calm: 0, goal: 1, wait: 1000, up: -1e9, down: -1e9 };
  const menuSheet = document.querySelector('.menu .sheet');     // (bars.js: .is-flat once the menu lies open across the window)
  const unpaced = query.has('nopace');                       // (?nopace: every refresh drawn, for measuring)
  function refresh() {
    const s = pace.gaps.slice().sort((a, b) => a - b), lo = s[Math.floor(s.length * 0.1)];
    let sum = 0, n = 0;
    for (const g of s) { if (g > 1.3 * lo) break; sum += g; n++; }
    if (n < 0.15 * s.length) return;                        // (too few at the bottom to be the screen's own)
    const r = sum / n;
    if (!pace.vsync) pace.vsync = r;
    else if (Math.abs(r - pace.vsync) <= 0.06 * pace.vsync) { pace.vsync += (r - pace.vsync) * 0.5; pace.read = 0; }      // (the same screen: kept in step with it)
    else if (++pace.read >= 2) { pace.vsync = r; pace.read = 0; }      // (another screen: once two readings in a row say so)
  }
  function review(now) {                                    // (twice a second)
    const top = Math.max(1, Math.min(8, Math.floor(20 / pace.vsync))), all = pace.fit[0];      // (never slower than about 50 a second)
    const fits = m => !all || pace.fit[m] >= (m < pace.every ? 0.92 : 0.9) * all;
    if (pace.n >= 8) {
      pace.hot = pace.late > 0.2 * pace.n ? pace.hot + 1 : 0;
      let up = pace.every;
      while (up > 1 && fits(up - 1)) up--;
      if (pace.hot >= 2 && pace.every < top) {              // late for a second: down to the rate nine frames in ten fit
        let m = pace.every + 1;
        while (m < top && !fits(m)) m++;
        if (now - pace.up < 4000) pace.wait = Math.min(16000, 2 * pace.wait);      // (the faster rate was tried and did not hold)
        pace.every = m; pace.down = now; pace.hot = 0; pace.calm = 0;
      } else if (up < pace.every && pace.late <= 0.02 * pace.n) {
        pace.goal = pace.calm ? Math.max(pace.goal, up) : up;      // (the slowest of the rates the frames have fitted all the while)
        pace.calm += now - pace.win;
        if (pace.calm >= pace.wait) { pace.every = pace.goal; pace.up = now; pace.calm = 0; }
      } else pace.calm = 0;
      if (pace.up > pace.down && now - pace.up > 10000) pace.wait = 1000;      // (the faster rate has held for a long while)
    }
    pace.win = now; pace.n = pace.late = 0; pace.fit.fill(0);
  }
  function paced(now) {
    if (unpaced) return true;
    const g = pace.prev ? now - pace.prev : 0;
    pace.prev = now;
    if (g > 1.5 && g < 50) { pace.gaps.push(g); if (pace.gaps.length > 120) pace.gaps.shift(); }
    if (++pace.ticks % 30 === 0 && pace.gaps.length >= 30) refresh();
    if (!pace.vsync) return true;
    if (g > 100) { pace.drawn = 0; pace.cost = false; pace.win = 0; }      // (after a pause, or a hitch: nothing in it to go by)
    if (pace.cost) {                                        // the last frame drawn: how many refreshes it took
      pace.cost = false;
      const k = Math.round((now - pace.drawn) / pace.vsync);
      pace.fit[0]++;
      for (let m = Math.max(1, k); m <= 8; m++) pace.fit[m]++;
    }
    // by the time since the last frame drawn, not by counting refreshes: a refresh missed while a frame was drawn is not counted twice
    if (pace.drawn && now - pace.drawn < (pace.every - 0.5) * pace.vsync) return false;
    if (pace.drawn) { pace.n++; if (now - pace.drawn > (pace.every + 0.5) * pace.vsync) pace.late++; }      // (late: by half a refresh or more)
    if (!pace.win) pace.win = now;
    else if (now - pace.win >= 500) review(now);
    pace.drawn = now;
    pace.cost = true;
    return true;
  }

  function frame(now) {
    if (failed) return;
    if (wake.failed) { fail(new Error('the page fell back to its plain form')); return; }
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (!paced(now)) return;
    glide.step(now);                                      // (on the frames drawn: the page, and all that the site and the scene set by it, move at one rate; a page
                                                          // gliding at 240 a second under cards and drops placed at 120 shudders against them)
    // Out of the window nothing is drawn. (A page opened below the scene still takes the loader's place once,
    // unseen, so that the page is the live one: its hour's colours, the navigation out of the way.)
    if (!visible && (shown || !wake.done)) { if (shown) offstage(now); return; }
    const real = (now - last) / 1000;
    const dt = Math.min(Math.max(real, 0), 0.1);          // follow the real clock, even when frames come slowly
    last = now;
    if (refit) { refit = false; resize(true); }           // a change in how many pixels are drawn (see the end of this function) is made before the frame's picture, never after it
    if (held) {
      look = lookAt(held.height);
      machines.forEach(m => { m.on = held.on; m.lamp = held.lamp; });
      story.sway.set(0, 0, 0);
      story.pose(held.f || 0, held.opened === undefined ? 1 : held.opened);
      if (held.plain) setView(size.w / REF[0], 0, (size.h - REF[1] * size.w / REF[0]) / 2);
      placeCaption();
      scene.updateMatrixWorld(true);
      lightUp(0);
      if (dark !== darkGoal) { dark = darkGoal; lightUp(0); }      // the page's colours go straight to the held hour's
      draw(0);
      roomDue = true;                                     // (once let go, the room is drawn again at once, as it now stands)
      return;
    }
    if (!shown) {
      if (!wake.done) return;                             // the loader's lines are still finishing
      shown = true;                                       // the first frame: change places with the loader's still, and start the clock
      time = 0;
      late = story.late = !still && story.scrolled() > 0.25;
      root.classList.remove('loading');
      root.classList.add('live');
      if (late) {                                           // straight to the visitor's own hour, with every tube lit: the opening is the room's, and the page is not showing the room
        sky.start(sky.target());
        machines.forEach(m => { m.started = true; m.on = 1; });
      }
      // (NIGHT: and a page opened below the room is in the visitor's own hour from its first frame: the loader's night
      // is not eased out of in front of the site, which by day would show it in the night's colours turning to the day's)
      if (story.scrolled() > 0.25) { hour(wallLit(lookAt(sky.target()))); dark = darkGoal; }
      if (!late) {
        root.classList.add('opening');                      // `opening` holds the words back until the screens have been written
        setTimeout(() => root.classList.remove('opening'), 5200);
      }
      status.textContent = 'The scene is ready.';
      if (small) later.forEach(([k, c], i) => setTimeout(() => ensureType(k, c).catch(() => {}), 6000 + 400 * i));
    }
    time += dt;
    const spring = Math.min(dt, 1 / 30);                  // springs are stepped gently, so a slow frame cannot throw them

    // the light: the opening runs the day forward from night to the visitor's own hour, then the room simply keeps their time
    if (time < 4.0 && !still && !late) { sky.start(LOWEST + (sky.target() - LOWEST) * ease(THREE.MathUtils.clamp((time - 0.5) / 3.4, 0, 1))); look = sky.step(0); }
    // (NIGHT: a turn of the time knob relights the room on the sky's own ease; through the twilight in which no one ink
    // reads on the wall, the sun from about half a degree to three up, it passes some five times quicker, so the room's
    // words, turned at their own grey (roomWords), are not left on a wall of their own lightness for half a second. At
    // the real clock's pace the sun's shown height keeps up with it, and nothing changes)
    else look = sky.step(dt, 1.15 * (1 + 5 * Math.exp(-Math.pow((look.height - 1.7) / 1.3, 2))));

    // the tubes: lamp first, then the picture opens, then the page is written; a lamp that is pressed closes it again
    machines.forEach((m, k) => {
      if (!m.started && (still || story.away || time > 0.45 + k * 0.34)) m.started = true;      // (a visitor who sets off for the screen before the opening has reached a tube does not find it dark)
      if (k === story.into && story.away) m.power = true;      // the screen the story is told on is lit for it, whatever its lamp was left at
      const awake = m.power;
      const goal = !awake ? 0 : m.started ? 1 : LINE;      // before the opening reaches it, a tube holds its warm-up line
      m.lamp = toward(m.lamp, awake ? 1 : 0, dt / 0.14);
      m.on = still ? goal : toward(m.on, m.lamp > 0.9 ? goal : Math.min(goal, m.on), dt / (goal ? 0.7 : 0.38));
      if (goal === 1 && !m.written && m.on > 0.6) {
        m.written = true; ink.write(k, still ? 0 : 0.1); m.drop = still ? 0 : time + 2.6;
        // (a page written while the site holds its words, opened deep in the site or reached in the first seconds: its
        // letters, wet, give off their red, which showed behind the site as great red letters, and at night lit; kept off
        // the page until the site gives its words back, by when it has long gone: lightUp())
        const s = story.scrolled();
        m.quiet = k === story.into && (site.hide >= 0.999 || (late && time < 1 && s > 0.99 && s < 2));
      }
      if (!goal && m.written && m.on === 0) { m.written = false; m.drop = 0; ink.blank(k); }
      if (m.drop && time > m.drop && m.on === 1) { m.drop = 0; if (!(k === story.into && story.away)) ink.drop(k); }      // once a page is written, its first drop of ink falls (not through the words, if the camera is on its way into that screen or inside it)
      if (m.inkDue && time >= m.inkDue.at) { ink.setColour(k, m.inkDue.colour); m.inkDue = null; }      // a new colour reaching the screen
      if (m.due && time >= m.due.at) {
        const c = m.due.channel, top = knobs.find(n => n.machine === k && n.index === 0);
        m.due = null;
        if (top && c !== m.channel) { top.step += c - m.channel; top.goal = top.step * STEP; top.idle = 9; }
        setChannel(k, c);
      }
      // rocking on its feet: a soft spring that takes a few swings to settle
      m.rockSpeed.x += (-260 * m.rock.x - 9 * m.rockSpeed.x) * spring;
      m.rockSpeed.y += (-260 * m.rock.y - 9 * m.rockSpeed.y) * spring;
      m.rock.addScaledVector(m.rockSpeed, spring);
      m.group.rotation.set(m.rock.x, 0, m.rock.y);
    });

    // knobs: follow the hand, settle into the nearest click, and overshoot it a hair the way a sprung detent does
    for (const k of knobs) {
      k.idle += dt;
      if (k.idle > 0.16 && !controls.dragging(k)) k.goal += (k.step * STEP - k.goal) * Math.min(1, dt * 14);
      k.speed += ((k.goal - k.angle) * 420 - k.speed * 30) * spring;
      k.angle += k.speed * spring;
      k.pivot.quaternion.setFromAxisAngle(k.axis, -k.angle);
    }

    // The lab is fetched a moment after the room is up (on a data saver only once the visitor sets off into the story),
    // and at once for a page opened part-way down. Until it is ready the dive waits at the page and says so.
    // (the 3D lab of an earlier version is not loaded: inside the screen is the site, see site.js)
    if (!hall && !story.noLab && story.f > 0.5) {
      const t = 'Loading the lab, ' + Math.round(100 * hallShare) + '%';
      if (hint.textContent !== t) hint.textContent = hintShade.textContent = t;
      sayUntil = time + 0.6;
    }
    // (the colour discs choose the next case in the lab, and recolour the room's middle machine out of it)
    const swatchFor = story.hall ? 'Colour of the next case' : 'Colour of Inkling 2 Small';
    if (swatchBox.getAttribute('aria-label') !== swatchFor) {
      swatchBox.setAttribute('aria-label', swatchFor);
      const m = machines[+swatchBox.dataset.machine];
      swatches.forEach(b => b.setAttribute('aria-pressed', !story.hall && +b.dataset.shade === m.shade ? 'true' : 'false'));
    }
    story.update(dt, time);                               // the camera
    site.update(dt, time);                                // the site inside the screen, and what it asks of the scene
    visuals.update(dt, time);                             // its ink drops (drawn on their own canvas, even while a colour hides the scene)
    if (hall && portal) { if (story.hall && story.f < THROUGH) placePortal(); else { hall.drive(null); portal.twin.visible = false; } }
    if (hall && story.f > 0.45) hall.update(dt, time, look, story.f);      // the lab runs from a little before it is seen
    if (hall && story.hall && story.f >= THROUGH && !story.narrow.matches) { placePanels(); panelled = true; } else if (panelled) { unplacePanels(); panelled = false; }      // (not while the page is still in the picture: no card of words may cross its letters)      // (in a narrow window the words are on a card at the foot of the lab instead: see main.css)

    // Inside the screen a chapter's ink is let go once the page has all but come to its stop, or to rest short of it: drop after drop
    // across what the window shows of the page, in the band under the words that coverWords() found, each a stride
    // along from the last; it sinks through the rest of the page from there. A long pour (the last chapter's) is
    // stirred as well. After that a drop now and then keeps the water alive. The machine put forward to be
    // recoloured changes once by itself when its ink is in. (Where the words leave no room under them, no ink is
    // let go at all.)
    // (From the moment the camera sets off, that screen's page is drawn as finely as the window will show it, up
    // to twice its usual size, so its ink is as sharp across a whole window as it was on a small screen; it stays so
    // until the camera is through it into the lab: redrawn smaller on the way, it would show half-drawn for a frame.)
    const wide = story.away && (!story.hall || story.f < THROUGH) && !small ? Math.min(2 * pageWide, renderer.capabilities.maxTextureSize, Math.max(pageWide, 80 * Math.ceil(frameSize.value.x / (story.seen.u1 - story.seen.u0) / 80))) : pageWide;
    if (wide !== detail) { detail = wide; ink.setDetail(story.into, wide, wide * 0.8); }
    if (!story.hall) coverWords();                          // (in the lab the screen's page is not in the picture)
    const arrived = Math.abs(story.f - story.stop) < 0.1 || (story.inside && Math.abs(story.speed) < 0.02), into = story.into, part = story.seen;      // (the page may rest anywhere short of the first aim: nothing carries it down from "Why")
    // (a drop goes in already on its way down, so it is a plume from the first moment and never a round blot; `up` = how far up the band, 0..1)
    const room = covered.band;
    const letGo = (across, up, strength) => ink.dropAt(into, part.u0 + (part.u1 - part.u0) * across, part.v0 + (part.v1 - part.v0) * (room[0] + (room[1] - room[0]) * up), strength, 0.85);
    if (pour) {
      if (!arrived || machines[into].on < 0.9) pour.at = Math.max(pour.at, time + 0.3);
      else if (!room) pour = null;
      else if (time > pour.at) {
        letGo(0.14 + 0.72 * ((0.31 + pour.n * 0.618034) % 1), (pour.n * 0.381966) % 1, 0.95);
        if (pour.left > 5 && pour.n % 3 === 1) ink.swirl(into, pour.n % 2 ? 1 : -1);
        pour.n++;
        pour.at = time + 0.46;
        idleDrop = time + 4;
        if (--pour.left <= 0) pour = null;
      }
    } else if (story.inside && !story.hall && !still && room && time > idleDrop && !site.active) {      // (in the site the ink keeps to the side its words leave free: site.js)
      letGo(0.1 + 0.8 * Math.random(), Math.random(), 0.7);
      idleDrop = time + 3 + 2.5 * Math.random();
    }
    if (demo && custom >= 0) {
      if (!arrived || pour) demo = Math.max(demo, time + 1.6);
      else if (time > demo) { demo = 0; recolour(custom, 1, { said: false }); }
    }

    if (!story.hall) controls.frame();
    if (!story.away) placeCaption();                        // the hero's caption keeps its place on the wall (once the camera has set off its words have left: it stays where it was)
    lightUp(dt);
    // (under the menu's sheet, lying flat and opaque across the whole window, nothing of the scene shows: it is not
    // drawn; nor under one of the site's colours while it fills the window)
    if (!(menuSheet && menuSheet.classList.contains('is-flat')) && !site.covered()) {
      // (Inside the site, with the camera through the screen and the page's words held by the site, the room's picture
      // is the paper under the site's words and all but still: only its grain and the camera's faint breath move on
      // it. There it is drawn every 11.5 ms or so (every third refresh at 240 Hz, every second at 144) rather than at
      // every refresh, the time between saved up for the next draw; until it is, the canvas keeps the last picture.)
      roomOwed += dt;
      const paper = story.inside && site.active && !story.hall && story.deep >= 0.999 && site.hide >= 1 && !site.wantSample;
      if (roomDue || !paper || roomOwed >= 0.0115) {
        draw(roomOwed);
        if (site.wantSample) site.sample(renderer);       // (the colour the screen gives its ink, read the frame before the site takes its words)
        if (roomWords) roomWords.after(time);             // (NIGHT: the room's words, each in the ink that reads on what is behind it)
        roomOwed = 0;
        roomDue = false;
      }
    } else { roomOwed = 0; roomDue = true; }              // (and drawn at once when it shows again)

    // the line at the bottom right goes back to rest, and the clock keeps the minute
    if (sayUntil && time > sayUntil) { sayUntil = 0; hint.textContent = hintShade.textContent = ''; }
    const text = 'Lit for ' + sky.clock() + (sky.offset ? ', set by the third knob.' : ', your time.');
    if (text !== clockText) clock.textContent = clockShade.textContent = clockText = text;

    // Keep up: if frames come slowly for a while, draw fewer pixels; if the screen's own rate is held again, go back
    // up. Frames far apart (a tab in the background, a hitch) say nothing about the graphics card and are left out.
    if (real > 0.004 && real < 0.1 && time > 6) { sum += real; count++; }
    if (count >= 90) {
      const mean = sum / count;
      sum = count = 0;
      const capped = Math.abs(mean - 1 / 30) < 0.0016;        // a screen or a battery saver that allows thirty frames a second is not a slow graphics card
      if (mean > 0.0215 && !capped) { slow++; quick = 0; } else if (mean < 0.0178) { quick++; slow = 0; } else slow = quick = 0;
      if (slow >= 2 && scale > 0.6 && !gave) {
        if (lastFix && mean > lastFix * 0.93) { gave = true; scale = 1; ink.setThrift(true); }      // fewer pixels did not help: it is not the pixel count, so the ink is stepped less often instead
        else { ceiling = scale; scale = Math.max(0.6, scale * 0.84); lastFix = mean; if (scale <= 0.61) ink.setThrift(true); }
        slow = 0;
        refit = true;
      } else if (quick >= 8 && scale < ceiling * 0.93) {
        scale = Math.min(ceiling * 0.93, scale / 0.9);
        quick = 0;
        refit = true;
      }
    }
  }
  requestAnimationFrame(frame);

  // for checking the page from the console
  window.lab = { ...lab, story, controls, draw, composer, seen, lines, freeze, look: () => look,
    quality: () => ({ scale, ceiling, gave, pixelRatio: renderer.getPixelRatio(), vsync: +pace.vsync.toFixed(2), every: pace.every }),
    night: () => ({ dark: +darkE.toFixed(3), rise: +rise.toFixed(3), from: +Math.min(NIGHT_IN[1], Math.max(NIGHT_IN[0], coverAt)).toFixed(3), coverAt: +coverAt.toFixed(3),
      hull: caseHull ? caseHull.length : 0, hullMs: +caseHullMs.toFixed(1), outline: () => caseOutline(canvas.getBoundingClientRect()) }) };      // (NIGHT: for looking at it from the console)
}

/** The CSS transform that maps a box `w` by `h` (its top left at the origin) onto the quad `q` (four [x, y] corners:
 *  top left, top right, bottom right, bottom left), perspective and all. */
function toQuad(q, w, h) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
  const a = x1 - x0 + g * x1, c = x3 - x0 + k * x3, b = y1 - y0 + g * y1, d = y3 - y0 + k * y3;
  const m = [a / w, b / w, 0, g / w, c / h, d / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return 'matrix3d(' + m.map(v => +v.toFixed(8)).join(',') + ')';
}

/** A tube's own axes in the world, from how its picture's uv runs across it: right (u growing), up (v growing), and
 *  the face's normal. (For a tube in the lab; the room's come from frameOf.) */
function tubeAxes(mesh) {
  const g = mesh.geometry, p = g.attributes.position, t = g.attributes.uv, n = p.count;
  const mid = new THREE.Vector3(), v = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
  let mu = 0, mv = 0;
  for (let i = 0; i < n; i++) { mid.add(v.fromBufferAttribute(p, i)); mu += t.getX(i); mv += t.getY(i); }
  mid.divideScalar(n); mu /= n; mv /= n;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i).sub(mid); right.addScaledVector(v, t.getX(i) - mu); up.addScaledVector(v, t.getY(i) - mv); }
  mesh.updateWorldMatrix(true, false);
  right.transformDirection(mesh.matrixWorld);
  up.transformDirection(mesh.matrixWorld);
  const normal = new THREE.Vector3().crossVectors(right, up).normalize();
  up.crossVectors(normal, right).normalize();
  return { right, up, normal };
}

