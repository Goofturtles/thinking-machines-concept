// Materials for the lab.
// Light on the bench, the wall and the machine shells was baked in Blender as four pictures per surface:
//   a = the sky and the room (no sun, tubes off)        b = the sun's direct light with no window in its way
//   c = the sun's light after its first bounce            d = the light of the three tubes, one per colour channel
// A surface shows
//   colour * ( sky * a  +  sun * (b * window + c)  +  the three tubes' own colours * d )
// `window` is worked out here, live: the window's panes and bars, plus a slow cloud. `sky` and `sun` follow the
// visitor's clock (see sky.js), and each tube's colour is the average of the page it is showing at that moment.
// Reflections stay live: two pictures of the room taken from each machine's own position, one by day, one by night.

import * as THREE from '../vendor/three187/build/three.module.js';

const BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
BLACK.needsUpdate = true;

const shared = {
  uWinC: { value: new THREE.Vector3() }, uWinX: { value: new THREE.Vector3(1, 0, 0) }, uWinY: { value: new THREE.Vector3(0, 1, 0) },
  uPanes: { value: new THREE.Vector2(4, 3) }, uPane: { value: new THREE.Vector2(0.8, 0.62) },
  uBar: { value: 0.05 }, uSoft: { value: 0.02 }, uCloud: { value: 1 }, uTime: { value: 0 },
  uMirror: { value: 0 }, uBenchY: { value: 0.78 }, uLightScale: { value: 2.5 },
  // the light now
  uSkyCol: { value: new THREE.Vector3(1, 1, 1) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) },
  uTubeOn: { value: new THREE.Vector3(0, 0, 0) },                       // how brightly each tube lights its surroundings
  uPage0: { value: BLACK }, uPage1: { value: BLACK }, uPage2: { value: BLACK },
  uEnvDay: { value: new THREE.Vector3(1, 1, 1) }, uEnvDark: { value: 0 },
};

export const sun = {
  shared,
  /** `w` is the window from scene.json; `still` keeps the light steady for people who ask for less motion;
   *  `lightScale` is the brightest value the baked light pictures can hold; `benchTop` is the height of the
   *  bench's top, which mirrors what stands on it. */
  set(w, still, lightScale, benchTop) {
    shared.uLightScale.value = lightScale;
    shared.uBenchY.value = benchTop;
    shared.uWinC.value.fromArray(w.centre);
    shared.uWinX.value.fromArray(w.x);
    shared.uWinY.value.fromArray(w.y);
    shared.uPanes.value.fromArray(w.panes);
    shared.uPane.value.fromArray(w.pane);
    shared.uBar.value = w.bar;
    shared.uSoft.value = Math.max(0.012, w.soft);
    shared.uCloud.value = still ? 0 : 1;
  },
  tick(time) { shared.uTime.value = time; },
  /** While the scene is drawn upside down, for what the bench top mirrors, light is still looked up where things really are. */
  mirror(on) { shared.uMirror.value = on ? 1 : 0; },
  /** The three pages, whose average colours tint the light their tubes give. */
  pages(textures) { shared.uPage0.value = textures[0]; shared.uPage1.value = textures[1]; shared.uPage2.value = textures[2]; },
  /** The light now: see sky.js for what `look` holds. `tubes` = how brightly each tube lights its surroundings. */
  light(look, tubes) {
    shared.uSkyCol.value.fromArray(look.sky);
    shared.uSunCol.value.fromArray(look.sun);
    shared.uEnvDay.value.fromArray(look.envDay);
    shared.uEnvDark.value = look.envDark;
    shared.uTubeOn.value.fromArray(tubes);
  },
};

const WINDOW = /* glsl */`
uniform sampler2D uLightB, uLightC, uLightD, uPage0, uPage1, uPage2;
uniform vec3 uTint, uTintFrom, uWinC, uWinX, uWinY, uSkyCol, uSunCol, uTubeOn;
uniform vec2 uPanes, uPane, uWipe;
uniform float uBar, uSoft, uCloud, uTime, uLightScale;
varying vec3 vWPos;

// Baked light is stored as sqrt(light / uLightScale) in 8 bits. Half a step of noise before squaring hides the steps.
vec3 baked(sampler2D map, vec2 uv) {
  vec3 v = max(texture2D(map, uv).rgb + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 0.0);
  return v * v * uLightScale;
}
#ifdef BENCH_MIRROR
uniform sampler2D uSeen;
uniform vec2 uFrame;
#endif

// 1 inside a pane, 0 behind a bar or outside the window, with a soft edge the width of the sun's penumbra
float panes(float c, float count, float size) {
  float total = count * size + (count - 1.0) * uBar;
  float q = c + total * 0.5;
  float cell = mod(q + uBar * 0.5, size + uBar) - (size + uBar) * 0.5;
  float open = 1.0 - smoothstep(size * 0.5 - uSoft, size * 0.5 + uSoft, abs(cell));
  float inside = smoothstep(-uSoft, uSoft, q) * (1.0 - smoothstep(total - uSoft, total + uSoft, q));
  return min(open, inside);
}
float hash21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float windowLight(vec3 p) {
  vec3 d = p - uWinC;
  vec2 s = vec2(dot(d, uWinX), dot(d, uWinY));           // where this point sits in the window, looking down the sunbeam
  float w = panes(s.x, uPanes.x, uPane.x) * panes(s.y, uPanes.y, uPane.y);
  // a thin cloud crossing the sun: its soft edge travels slowly across the room
  float n = vnoise(s * 0.45 + vec2(uTime * 0.035, uTime * 0.012)) * 0.65 + vnoise(s * 1.2 - vec2(uTime * 0.05, 0.0)) * 0.35;
  return w * mix(1.0, mix(0.6, 1.0, smoothstep(0.3, 0.62, n)), uCloud);
}
`;

const SHADE = /* glsl */`
  // A change of colour runs down a case from the top, like ink poured over it: above the front (uWipe.x, a
  // height in the room, with a ragged edge) it has its new colour already, and the front itself is a darker, wet line.
  float front = uWipe.x + 0.028 * ( vnoise( vWPos.xz * 11.0 + 3.7 ) + vnoise( vec2( vWPos.x + vWPos.z, vWPos.y ) * 23.0 ) - 1.0 );
  vec3 tint = mix( uTintFrom, uTint, smoothstep( front - 0.008, front + 0.008, vWPos.y ) );
  tint *= 1.0 - 0.25 * uWipe.y * ( 1.0 - smoothstep( 0.0, 0.03, abs( vWPos.y - front ) ) );
#ifdef USE_EMISSIVEMAP
  vec3 surface = texture2D( emissiveMap, vEmissiveMapUv ).rgb * tint;
#else
  vec3 surface = tint;
#endif
  vec3 fromTubes = baked( uLightD, vLightMapUv ) * uTubeOn;
  vec3 glow = fromTubes.r * textureLod( uPage0, vec2( 0.5 ), 20.0 ).rgb
            + fromTubes.g * textureLod( uPage1, vec2( 0.5 ), 20.0 ).rgb
            + fromTubes.b * textureLod( uPage2, vec2( 0.5 ), 20.0 ).rgb;
  totalEmissiveRadiance = surface * ( uSkyCol * baked( lightMap, vLightMapUv )
    + uSunCol * ( baked( uLightB, vLightMapUv ) * windowLight( vWPos ) + baked( uLightC, vLightMapUv ) ) + glow );
#ifdef BENCH_MIRROR
  // what stands on the bench, seen in its satin finish: a blurred mirror image, strongest at a glancing angle
  vec3 seen = textureLod( uSeen, gl_FragCoord.xy / uFrame, 3.5 ).rgb;
  float glance = pow( 1.0 - saturate( dot( normalize( vViewPosition ), normal ) ), 5.0 );
  totalEmissiveRadiance += seen * ( 0.04 + 0.96 * glance ) * 0.2;
#endif
`;

// Reflections come from two pictures of the surroundings: the daytime one, tinted by the hour, and the night one.
const ENV = THREE.ShaderChunk.envmap_physical_pars_fragment.replaceAll('textureLod( envMap, ', 'labEnv( ');
if (ENV === THREE.ShaderChunk.envmap_physical_pars_fragment) console.warn('materials: the reflection code of this three.js build has changed; night reflections are off');
const ENV_PARS = /* glsl */`
#ifdef USE_ENVMAP
  uniform samplerCube uEnvNight;
  uniform vec3 uEnvDay;
  uniform float uEnvDark, uEnvMirror;
  vec4 labEnv( vec3 towards, float lod ) {
    vec3 direction = vec3( towards.x, mix( towards.y, -towards.y, uEnvMirror ), towards.z );      // the upside-down view for the bench's reflection looks things up the right way round
    return vec4( textureLod( envMap, direction, lod ).rgb * uEnvDay + textureLod( uEnvNight, direction, lod ).rgb * uEnvDark, 1.0 );
  }
#endif
` + ENV;

/** Give a three.js material the day-and-night reflections. `night` is the night picture of its surroundings.
 *  Call it once per material; `extra(shader)` can make further changes to the shader, and `kind` names them. */
export function dayAndNight(material, night, { extra = null, kind = 'plain' } = {}) {
  material.onBeforeCompile = sh => {
    sh.uniforms.uEnvNight = { value: night };
    sh.uniforms.uEnvDay = shared.uEnvDay;
    sh.uniforms.uEnvDark = shared.uEnvDark;
    sh.uniforms.uEnvMirror = shared.uMirror;
    sh.fragmentShader = sh.fragmentShader.replace('#include <envmap_physical_pars_fragment>', ENV_PARS);
    if (extra) extra(sh);
  };
  material.customProgramCacheKey = () => 'lab ' + kind;      // one program per kind of change, never one shared between two kinds
  return material;
}

/**
 * A surface lit by baked light. Its own colour comes from `albedo` (a texture) times `tint`.
 * The material's ordinary colour is black, so nothing else adds light; reflections come from `env` and `night`.
 * `light` = { a, b, c, d } textures. `peel` is an optional normal map for the clear coat (orange peel).
 * `mirror` = { seen: a picture of the scene upside down, frame: a Vector2 uniform with that picture's size } for
 * a surface that shows what stands on it (the bench top).
 * Its colour can be changed while it runs: set userData.own.uTintFrom to the old colour, uTint to the new, and run
 * uWipe.x (a height in the room) down the surface with uWipe.y at 1; far below everything with uWipe.y at 0 is at rest.
 */
export function makeLit({ albedo, tint = '#ffffff', light, env, night, roughness = 0.5, clearcoat = 0, clearcoatRoughness = 0.04, envIntensity = 1, mirror = null, peel = null }) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x000000, emissive: 0xffffff, emissiveMap: albedo, lightMap: light.a,
    roughness, metalness: 0, clearcoat, clearcoatRoughness, envMap: env, envMapIntensity: envIntensity,
  });
  if (peel) { m.clearcoatNormalMap = peel; m.clearcoatNormalScale = new THREE.Vector2(0.05, 0.05); }
  const own = { uLightB: { value: light.b }, uLightC: { value: light.c }, uLightD: { value: light.d }, uTint: { value: new THREE.Color(tint) },
    uTintFrom: { value: new THREE.Color(tint) }, uWipe: { value: new THREE.Vector2(-1e3, 0) } };
  m.userData.own = own;
  if (mirror) {
    m.defines = { ...m.defines, BENCH_MIRROR: '' };
    own.uSeen = { value: mirror.seen };
    own.uFrame = mirror.frame;
  }
  return dayAndNight(m, night, { kind: 'lit', extra: sh => {
    Object.assign(sh.uniforms, shared, own);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform float uMirror, uBenchY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvWPos.y = mix( vWPos.y, 2.0 * uBenchY - vWPos.y, uMirror );');      // (drawn upside down for the bench's reflection, light is still looked up where things really are)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WINDOW)
      .replace('#include <emissivemap_fragment>', SHADE);
  } });
}

// Small pictures made here rather than loaded -------------------------------------------------------------

// The glass sits back inside the bezel, so near its rim it reflects the bezel and not the room.
// This picture fades the room's reflection out toward the rim (white in the middle, black at the edge).
let rim;
function rimFade() {
  if (rim) return rim;
  const n = 128, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d'), im = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = Math.abs((x + 0.5) / n * 2 - 1), py = Math.abs((y + 0.5) / n * 2 - 1);
    const r = Math.pow(Math.pow(px, 5) + Math.pow(py, 5), 0.2);                  // the same rounded square as the tube
    const v = 255 * (1 - THREE.MathUtils.smoothstep(r, 0.62, 0.97));
    im.data.set([v, v, v, 255], (y * n + x) * 4);
  }
  g.putImageData(im, 0, 0);
  rim = new THREE.CanvasTexture(c);
  return rim;
}

/** A tiling normal map of soft bumps: the slight waviness ("orange peel") every sprayed lacquer has. */
export function orangePeel(size = 256, cells = 28) {
  const rand = new Float32Array(cells * cells);
  let seed = 7;
  for (let i = 0; i < rand.length; i++) { seed = (seed * 16807) % 2147483647; rand[i] = seed / 2147483647; }
  const at = (x, y) => rand[((y % cells + cells) % cells) * cells + (x % cells + cells) % cells];
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = x / size * cells, fy = y / size * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    let tx = fx - ix, ty = fy - iy;
    tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
    height[y * size + x] = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
  }
  const data = new Uint8Array(size * size * 4), h = (x, y) => height[((y + size) % size) * size + (x + size) % size];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (h(x + 1, y) - h(x - 1, y)) * 2.2, dy = (h(x, y + 1) - h(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1);
    data.set([127.5 - 127.5 * dx / l, 127.5 - 127.5 * dy / l, 127.5 + 127.5 / l, 255], (y * size + x) * 4);
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** The curved front glass: nothing but its reflections, added over the picture behind it. */
export function makeGlass(env, night) {
  return dayAndNight(new THREE.MeshPhysicalMaterial({
    color: 0x000000, metalness: 0, roughness: 0.035, envMap: env, envMapIntensity: 0.85, alphaMap: rimFade(),
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }), night, { kind: 'glass' });
}

/**
 * The lit face of a picture tube.
 * `page` is the finished page (linear colour, uv 0,0 at its bottom-left). When `layered`, its rgb is the paper
 * and the ink, and its alpha is the black type: the tube then shows the paper a little way behind the glass,
 * the type as letters standing up from it, and their shadows on the paper, so the page has depth as the camera moves.
 * `frame` = { right, up, normal }: the tube's own axes in the world (unit vectors). `lightFrom` = the direction
 * the room's light comes from.
 * The picture bulges and dims a little toward its edges. `inset` = how far across the tube face it reaches (past
 * 1, the lit page runs under the bezel and no dark surround shows). uOn runs 0..1 as the tube switches on: a
 * bright line, `line` of the picture's full width, that opens into the picture.
 */
export function makeTube(page, { strength, inset, line = 1, barrel, layered, frame, lightFrom }) {
  const towardLight = new THREE.Vector3(lightFrom.dot(frame.right), lightFrom.dot(frame.up), Math.max(0.35, lightFrom.dot(frame.normal)));
  return new THREE.ShaderMaterial({
    uniforms: {
      uPage: { value: page }, uStrength: { value: strength }, uInset: { value: new THREE.Vector2(inset[0], inset[1]) }, uLine: { value: line },
      uBarrel: { value: barrel }, uOn: { value: 0 }, uLayered: { value: layered ? 1 : 0 },
      uScan: { value: 1 },                                                    // how much of its scan lines show: all, but none once the camera is inside the screen, where they would only be stripes across the ink
      uFlat: { value: 0 },                                                    // inside the screen the picture is a flat page: no shading at its edge, no darker corners (main.js ramps it with the bulge)
      uHideType: { value: 0 },                                                // the page's printed words taken away, paper and ink left: the site inside the screen has a copy of them in their place
      uRight: { value: frame.right.clone() }, uUp: { value: frame.up.clone() }, uNormal: { value: frame.normal.clone() }, uLight: { value: towardLight },
      uDepth: { value: 0.024 },                                               // how far behind the glass the paper lies, in page heights
      uMirror: shared.uMirror,
      // NIGHT: the page at night (main.js sets these on the screen the story goes into, night.css says why): uNight the
      // hour's darkness (0 by day, 1 at night, eased with the room's own 0.6 s), uRise how far up the window the night's
      // dome has risen (0: not yet; 1: over the whole window), uRes the drawing buffer (the dome is the window's own)
      uNight: { value: 0 }, uRise: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) },
      // (uFoot: in a narrow window at night, the band at the window's foot where the notice stands on its night slip: the
      // page's type fades out into its own paper toward it, whatever colour that paper is there: its height in drawing
      // buffer pixels, and how much)
      uFoot: { value: new THREE.Vector2(0, 0) },
      // (uQuiet: 1 while the site holds the page's words and the page was written behind the site, as for a page opened
      // deep in the site: its wet letters' dye is kept off the page until the site gives the words back, main.js)
      uQuiet: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4( position, 1.0 );
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uPage;
      uniform vec2 uInset;
      uniform vec3 uRight, uUp, uNormal, uLight;
      uniform float uStrength, uBarrel, uOn, uLayered, uDepth, uMirror, uLine, uScan, uFlat, uHideType;
      uniform float uNight, uRise, uQuiet;
      uniform vec2 uRes, uFoot;
      varying vec2 vUv;
      varying vec3 vWorld;
      const vec3 INK_BLACK = vec3(0.0103);                                    // #1A1A1A
      float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }

      // ---- NIGHT (reference-led night look) ----
      // The values the screen is given so that, through the composer's tone curve (Khronos PBR Neutral), they come out
      // exactly the night page's own colours (tools/tone.cjs): the paper rgb(14,13,12) and the type rgb(241,236,228),
      // the outer page's night pair, so the page inside the screen and the page round it are one page.
      const vec3 N_PAPER = vec3(0.02497, 0.02460, 0.02425);
      const vec3 N_TYPE = vec3(1.03849, 0.99133, 0.91857);
      const vec3 D_PAPER = vec3(0.92158, 0.89627, 0.83880);                   // the day paper #F6F3EC (linear), as ink.js lays it
      // a wanted colour (linear, after the curve) back to what the curve must be given: its compression, then its toe
      vec3 untone(vec3 t) {
        float np = max(t.r, max(t.g, t.b));
        vec3 y = t;
        if (np >= 0.76) {
          float peak = 0.0576 / max(1.0 - np, 1e-3) - 0.24 + 0.76, k = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
          y = (t - k * np) / (1.0 - k) * peak / np;
        }
        float ym = max(min(y.r, min(y.g, y.b)), 0.0);
        return y + (ym < 0.04 ? 0.4 * sqrt(ym) - ym : 0.04);
      }
      // and the curve itself (Khronos PBR Neutral, as the composer's ToneMappingEffect gives it): what a colour given to
      // it comes out as (linear); untone() is its exact inverse
      vec3 tone(vec3 c) {
        float x = min(c.r, min(c.g, c.b));
        c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
        float peak = max(c.r, max(c.g, c.b));
        if (peak < 0.76) return c;
        float np = 1.0 - 0.0576 / (peak + 0.24 - 0.76);
        c *= np / peak;
        return mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (peak - np) + 1.0));
      }
      // How much of this pixel is night: the hour's darkness, under the night's dome. The dome is the site's own curved
      // edge (a chapter's colour comes up the window under it: 64% of the window's width across, 46% of its height
      // deep), rising from the window's foot to over its top as uRise runs 0 to 1, crisp to a pixel.
      float nightHere() {
        if (uNight <= 0.0) return 0.0;
        vec2 w = gl_FragCoord.xy / uRes;
        float u = (w.x - 0.5) / 0.64, edge = 1.0 - 1.2 * uRise + 0.46 * (1.0 - sqrt(max(0.0, 1.0 - u * u)));
        float y = 1.0 - w.y, px = 1.0 / uRes.y;
        return uNight * smoothstep(edge - px, edge + px, y);
      }
      // The page at night: its paper goes down to the night paper (its grain kept), and the red dye, which on paper
      // takes light away, gives light back instead: red ink lit in dark water, as ink3d.js lights the ink in the site
      // (REFS 3a, lit from the side): thin, a crimson red; thick, a deep crimson, never black; the paper round it stays
      // the paper, no halo.
      vec3 nightOf(vec3 page) {
        vec3 tr = clamp(page / D_PAPER, 0.0, 1.2);
        float grain = tr.r;                                                   // (the red dye takes little red: the rest of red is the paper's grain)
        float dens = max(0.0, log(max(tr.r, 1e-3)) - log(max(tr.g, 1e-3)) - 0.03);      // the dye, by how much more green than red it takes (a little of it let be: the paper itself)
        // how much of the page the dye covers: only real ink (a drop, a stroke), never the faint haze the letters seep
        // into the paper round them, which, lit, drew the hidden letters' outlines in red light
        float amount = (1.0 - exp(-2.2 * dens)) * smoothstep(0.3, 1.0, dens);
        // the light it gives back: crimson where thin, a deep crimson where thick, never black (the thickest ink is lit
        // through too: falling away as exp(-dens), its cores went black inside a lit rim, a red outline round a black core)
        // (thin, a crimson #9a0213; at its thickest a deep #4d0001, the ink3d cloud's own shadowed red: the ramp of red ink
        // lit from the side in black water)
        vec3 lit = vec3(0.58, 0.0006, 0.016) * mix(0.55, 0.13, smoothstep(0.8, 4.0, dens)) * amount;
        vec3 want = N_PAPER * grain * (1.0 - amount) + untone(lit);
        return want / uStrength;
      }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;                                             // -1..1 across the tube face
        vec2 q = p * (1.0 + uBarrel * dot(p, p)) / (1.0 + uBarrel);           // the bulge
        float ex = 1.0 - pow(1.0 - clamp(uOn * 2.6, 0.0, 1.0), 3.0);          // switching on: first a line across,
        float ey = 1.0 - pow(1.0 - clamp((uOn - 0.2) / 0.8, 0.0, 1.0), 3.0);  // then the line opens upward and downward
        vec2 open = vec2(mix(0.02, 1.0, ex) * mix(uLine, 1.0, ey), mix(0.008, 1.0, ey));      // (the warm-up line stops short of the bezel, uLine of the way; the picture widens to the bezel as it opens)
        vec2 size = uInset * open;
        vec2 aspect = vec2(1.25, 1.0);                                        // the tube is 5 wide to 4 high
        float d = box(q * aspect, size * aspect, 0.15 * min(open.x, open.y)); // below zero inside the picture
        vec2 uvp = q / size * 0.5 + 0.5;
        float px = fwidth(d);
        float inside = 1.0 - smoothstep(-px, px, d);

        // How the eye looks into the tube, in the page's own axes. The paper lies uDepth behind the glass,
        // so it is seen a little to one side of where the eye meets the glass.
        vec3 eye = normalize(cameraPosition - vWorld);
        vec3 look = vec3(dot(eye, uRight), dot(eye, uUp), dot(eye, uNormal));
        vec2 perDepth = vec2(0.8, 1.0) * uDepth * uLayered * (1.0 - uMirror) * (1.0 - uFlat);      // one page height of depth, in page uv (none on a flat page: the type lies on the paper)
        vec2 shift = look.xy / max(look.z, 0.3) * perDepth;
        vec2 uvPaper = uvp - shift;
        vec3 page = texture2D(uPage, uvPaper).rgb;
        // (a page written behind the site's copy of its words: its dye kept off it, its paper's grain kept)
        if (uQuiet > 0.0) page = mix(page, D_PAPER * clamp(page.r / D_PAPER.r, 0.98, 1.02), uQuiet);
        float lay = uLayered * (1.0 - uHideType);                             // 1 where the type is kept apart from the page, in its alpha (and still printed)
        float relief = lay * (1.0 - uFlat);                                   // its shadow and its lit edge: none once the page is flat (the site's copy of the words has neither)

        // The letters stand on the paper and reach the glass. Their shadow falls away from the room's light,
        // their sides show on whichever side the eye is, and their faces sit on the glass.
        vec2 fall = -uLight.xy / uLight.z * perDepth;
        float shadow = max(texture2D(uPage, uvPaper + fall * 0.35, 1.6).a, texture2D(uPage, uvPaper + fall * 0.8, 2.8).a);
        float face = texture2D(uPage, uvp).a * lay;
        // The letters' sides are kept thin (never more than about two pixels of the page), so that small type
        // stays as sharp from the side as it is from the front.
        vec2 thick = shift * min(1.0, 0.0015 / max(length(shift), 1e-6));
        float side = max(texture2D(uPage, uvp - thick * 0.5).a, texture2D(uPage, uvp - thick).a) * lay;
        float catches = 0.5 + 0.5 * dot(normalize(shift + 1e-6), normalize(uLight.xy));       // sides turned toward the light are paler
        float edge = clamp(face - texture2D(uPage, uvp + normalize(uLight.xy) * vec2(0.0013, 0.0016)).a * lay, 0.0, 1.0) * (1.0 - uFlat);   // the edge of each face that meets the light
        // NIGHT: a narrow window's foot (main.js uFoot): the type fades out toward the notice's night slip, into the paper
        // under it, white or the dome's night (its slip cut "17B active parameters" in two until the foot's veil came)
        if (uFoot.y > 0.0) { float ff = mix(1.0, smoothstep(0.36 * uFoot.x, uFoot.x, gl_FragCoord.y), uFoot.y); face *= ff; side *= ff; edge *= ff; }
        // NIGHT: under the night's dome the paper is the night paper, the dye gives back light, and the type is the
        // night's pale ink (its sides a shade of it, by the same light; its shadow on the dark page all but nothing)
        float nh = nightHere();
        vec3 typeInk = INK_BLACK, sideInk = INK_BLACK * mix(1.15, 2.4, catches);
        if (nh > 0.0) {
          // (through a change of hour the day's page and the night's are mixed as they come out of the curve, in light,
          // and the mix given back to it: so the page goes over exactly as night.css mixes the slips and veils on it.
          // Mixed before the curve, the day's bright paper, deep in its compression, held on and then fell: mid-way the
          // page stood up to 38 levels paler than the notice's slip on it)
          vec3 nightPage = nightOf(page);
          page = nh < 1.0 ? untone(mix(tone(page * uStrength), tone(nightPage * uStrength), nh)) / uStrength : nightPage;
          // (the type, through a change of hour, turns at a step where the page under it passes the grey of equal contrast,
          // --dark 0.79, as night.css turns the site's words and the bar there: mixed with the page, the two were one grey
          // for some nine frames. The dome's own edge, nh / uNight, is kept as it is)
          float nt = nh / max(uNight, 1e-4) * smoothstep(0.785, 0.795, uNight);
          typeInk = nt < 1.0 ? untone(mix(tone(INK_BLACK * uStrength), tone(N_TYPE), nt)) / uStrength : N_TYPE / uStrength;      // (the same way: the hand-over's copy of the words, night.css, is mixed in light)
          sideInk = mix(sideInk, N_TYPE / uStrength * mix(0.42, 0.7, catches), nt);
        }
        page *= 1.0 - 0.17 * shadow * (1.0 - face) * relief;
        page = mix(page, sideInk, clamp(side - face, 0.0, 1.0));
        vec3 inkFace = typeInk + vec3(0.022) * edge;
        // (on a flat page the type is blended as a browser blends its own, in the display's gamma rather than in
        // light, so the screen's words have exactly the weight of the site's copy of them at the hand-over)
        vec3 gammaMix = pow(mix(pow(max(page, 0.0), vec3(1.0 / 2.2)), pow(inkFace, vec3(1.0 / 2.2)), face), vec3(2.2));
        page = mix(mix(page, inkFace, face), gammaMix, uFlat);

        float shade = mix(0.8 + 0.2 * pow(clamp(-d / 0.045, 0.0, 1.0), 1.5), 1.0, uFlat);      // the surround's shadow on the page
        float lines = 300.0;                                                  // scanlines, hidden when they would shimmer
        float scan = 1.0 - 0.06 * uScan * (0.5 - 0.5 * cos(uvp.y * lines * 6.2831853)) * clamp(1.5 - fwidth(uvp.y) * lines * 2.0, 0.0, 1.0);
        float corner = mix(1.0 - 0.15 * (pow(abs(p.x), 4.0) + pow(abs(p.y), 4.0)), 1.0, uFlat);
        float flash = 1.0 + 1.6 * (1.0 - ey);                                 // the line is brighter than the picture it becomes
        vec3 spill = texture2D(uPage, clamp(uvp, 0.03, 0.97), 6.0).rgb * 0.36 * exp(-max(d, 0.0) / 0.05);      // (round the warm-up line, and round the picture as it opens)
        vec3 lit = mix(vec3(0.003) + spill, page * shade * scan, inside) * corner * flash * uStrength;
        gl_FragColor = vec4(mix(vec3(0.004), lit, step(0.0005, uOn)), 1.0);
      }`,
  });
}
