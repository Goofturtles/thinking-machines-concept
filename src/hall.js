// The lab where the Inklings are made: part two of the story.
//
// The hall was modelled and lit in Blender (blender/lab_hall.py; blender/hall_export.py writes assets/hall/). Its
// still parts carry baked light, four pictures per kind of surface: a = the sky, b = the sun, c = the sun's bounce,
// d = the lab's own lights, one per colour channel (red = the lamps, green = the welding arc, blue = the paint booth).
// A surface shows its own texture set (colour, relief, roughness, metal) lit by
//   sky * a  +  sun * (b + c) under passing cloud  +  the lamps * d.r  +  the arc * d.g  +  the booth * d.b
// with live reflections from pictures of the hall taken where the line runs. The parts that move (the Inklings on
// the belt, the robot arms, the machine taken apart on the table, the three on the test bench) are lit by those
// pictures alone, and by the arc while it burns.
//
// Everything here moves the way the real thing does: the belt indexes one place at a time on a minimum-jerk
// profile (it sets off and stops without a jolt), the arms move their tools along the seams and between them on
// the same profile, the sparks fly, bounce and cool as hot metal does, and the walk is one smooth curve.

import * as THREE from '../vendor/three187/build/three.module.js';
import { EXRLoader } from '../vendor/three187/examples/jsm/loaders/EXRLoader.js';
import { dayAndNight } from './materials.js';
import { motes, SUN_GLSL } from './air.js';
import { THROUGH } from './story.js';

const HALL = 'assets/hall/';
const LAMP = new THREE.Vector3(1.0, 0.8, 0.58), ARC = new THREE.Vector3(0.78, 0.86, 1.0), BOOTH = new THREE.Vector3(1.0, 0.99, 0.97);
const PITCH = 0.85;                     // metres from one Inkling to the next on the belt
const FIRST = -0.4, COUNT = 21;         // the first place on the belt (inside the housing at its head) and how many places there are
const MOVE = 2.4, DWELL = 5.8;          // seconds the belt takes to move on one place, and how long it then stands while the arms work
const WELD_AT = 3.0, PAINT_AT = 11.5;   // the places where a frame is welded and a case is sprayed
const FIT = 4.275, SCREEN = 13.625;     // the housings where a case is fitted over its frame, and a screen and knobs into the case
const GONE = 17.0;                      // past here (inside the housing at the end of the line) an Inkling has left the hall
const BELT = 0.86;
const L1 = 0.61, L2 = 0.57, SHOULDER = 0.19;      // the arms' upper arm, forearm and shoulder height (as lab_hall.py builds them)

const B2T = (x, y, z) => new THREE.Vector3(x, z, -y);       // Blender's axes to three.js's
const clamp01 = x => Math.min(1, Math.max(0, x));
const jerkless = t => { t = clamp01(t); return t * t * t * (t * (6 * t - 15) + 10); };       // minimum jerk: no jolt at either end
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

// ---------- the walk ----------
// Where the visitor's eye goes (Blender coordinates, metres), and the stops along it: the welding cell under "Why",
// the machine taken apart on the table, the paint booth, the test bench at the end of the line.
const WALK = [[-1.9, -2.6, 1.98], [0.2, -2.1, 1.65], [3.0, -1.7, 1.63], [5.6, -1.2, 1.62], [7.1, -0.75, 1.62], [8.7, -1.7, 1.64],
  [9.9, -3.95, 1.68], [12.9, -3.75, 1.64], [15.3, -2.95, 1.58], [16.7, -1.9, 1.48], [17.95, -0.75, 1.36]];
const STATIONS = [
  { at: 1, look: [2.98, 0.78, 1.95], lens: 28, focus: [3.0, 0.0, 1.25] },
  { at: 4, look: [7.2, -3.6, 1.35], lens: 34, focus: [7.2, -3.2, 1.0] },
  { at: 6, look: [12.3, -0.35, 1.2], lens: 30, focus: [11.7, -0.6, 1.2] },
  { at: 10, look: [20.5, 0.3, 1.3], lens: 38, focus: [20.35, 0.05, 0.98] },
];
const WALKING_LENS = 30;

// ---------- shaders ----------
// thin cloud crossing the sun: its soft shadow drifts slowly over the hall (on the baked sunlight and on what moves alike)
const CLOUD_GLSL = /* glsl */`
uniform float uTime, uCloud;
float hh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
float cloud(vec3 p) {
  float n = vn(p.xz * 0.07 + vec2(uTime * 0.018, uTime * 0.007)) * 0.65 + vn(p.xz * 0.19 - vec2(uTime * 0.026, 0.0)) * 0.35;
  return mix(1.0, mix(0.5, 1.0, smoothstep(0.32, 0.66, n)), uCloud);
}
`;
const BAKED_PARS = /* glsl */`
uniform sampler2D uLightB, uLightC, uLightD;
uniform vec3 uSky, uSun, uLamp, uArc, uBooth, uKey, uPaint;
uniform float uLightScale, uPaintMix, uRelief, uExposure, uGrime;
uniform vec3 uBoxMin, uBoxMax, uProbeAt;
varying vec3 vWPos;
vec3 baked(sampler2D map, vec2 uv) {
  vec3 v = max(texture2D(map, uv).rgb + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, 0.0);
  return v * v * uLightScale;
}
${CLOUD_GLSL}
`;
const PAINT_MAP = /* glsl */`
#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, uPaint, uPaintMix );
  diffuseColor *= sampledDiffuseColor;
#endif
`;
const BAKED_SHADE = /* glsl */`
  vec3 bA = baked( lightMap, vLightMapUv ), bB = baked( uLightB, vLightMapUv ), bC = baked( uLightC, vLightMapUv ), bD = baked( uLightD, vLightMapUv );
  // ---------- the wear of a hall that is worked in ----------
  // Dirt gathers where little of the sky's light reaches (corners, under things), in patches, and along the foot of
  // whatever stands on the floor; the floor itself is dustier toward the walls, and the line leaves oil under it.
  // Dirt is matte; oil is dark and a little glossy.
  {
    vec3 wN = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
    float n = vn( vWPos.xz * 1.3 + vWPos.y * 0.7 ) * 0.6 + vn( vWPos.xz * 4.1 - vWPos.y * 2.3 + 7.0 ) * 0.4;
    float tucked = 1.0 - smoothstep( 0.04, 0.5, dot( bA, vec3( 0.2126, 0.7152, 0.0722 ) ) );
    float foot = ( 1.0 - abs( wN.y ) ) * smoothstep( 0.55, 0.02, vWPos.y );
    float onFloor = smoothstep( 0.6, 0.9, wN.y ) * step( vWPos.y, 0.05 );
    float walls = onFloor * smoothstep( 3.0, 5.4, abs( vWPos.z ) ) * 0.5;
    float dirt = uGrime * clamp( tucked * 0.85 + foot * 0.9 + walls, 0.0, 1.0 ) * smoothstep( 0.2, 0.75, n );
    float oil = uGrime * onFloor * smoothstep( 1.5, 0.5, abs( vWPos.z ) ) * smoothstep( 0.6, 0.78, vn( vWPos.xz * 2.2 + 3.1 ) );
    diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.6, 0.56, 0.5 ), dirt ) * ( 1.0 - 0.45 * oil );
    roughnessFactor = clamp( roughnessFactor + 0.25 * dirt - 0.3 * oil, 0.04, 1.0 );
  }
  float sunNow = cloud( vWPos );
  // where something that moves stands in the sun, its shadow: the baked sunlight is gone there (the sun's own map, of what moves alone)
  float moverShade = 1.0;
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    moverShade = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity,
      directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
  #endif
  vec3 light = uSky * bA + uSun * ( bB * sunNow * moverShade + bC * mix( 1.0, sunNow, 0.6 ) ) + uLamp * bD.r + uArc * bD.g + uBooth * bD.b;
  // the texture's own relief, lit from where most of the hall's light comes: the roof glass and the windows
  float relief = 1.0 + uRelief * ( dot( normal, uKey ) - dot( nonPerturbedNormal, uKey ) );
  totalEmissiveRadiance = diffuseColor.rgb * ( 1.0 - metalnessFactor ) * light * max( relief, 0.0 );
  float specOcc = clamp( dot( light, vec3( 0.2126, 0.7152, 0.0722 ) ) * 0.9, 0.12, 1.6 );
`;
// The picture of the hall that still surfaces reflect was taken at one place (a probe on the line). Looked up as it
// is, every window would be reflected as if seen from there; instead each reflected ray is followed to where it meets
// the hall's walls, and the picture is read in that direction from the probe (box projection), so a window's
// reflection on the floor lies where the window is.
const IBL_DIR = 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );';
const BOX_PROJECTED = IBL_DIR + `
    {
      vec3 far1 = ( uBoxMax - vWPos ) / reflectVec, far2 = ( uBoxMin - vWPos ) / reflectVec, farT = max( far1, far2 );
      reflectVec = normalize( vWPos + reflectVec * max( min( min( farT.x, farT.y ), farT.z ), 0.0 ) - uProbeAt );
    }`;
const NO_IBL_DIFFUSE = THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
if (NO_IBL_DIFFUSE === THREE.ShaderChunk.lights_fragment_maps) console.warn('hall: this three.js build lights differently; baked surfaces may look too bright');
// The sun as a three.js light lights only what moves, and only as far as the glass lets it in (air.js works that out
// from the hall's openings) under the same passing cloud; on a still surface its light is already baked, so it adds none.
const DIR_INFO = 'getDirectionalLightInfo( directionalLight, directLight );';
const SUN_GATED = 'float sunGate = sunAt( vWPos ) * cloud( vWPos );\n' + THREE.ShaderChunk.lights_fragment_begin.replace(DIR_INFO, DIR_INFO + '\n\t\tdirectLight.color *= sunGate;');
const SUN_NONE = THREE.ShaderChunk.lights_fragment_begin.replace(DIR_INFO, DIR_INFO + '\n\t\tdirectLight.color = vec3( 0.0 );');
if (!THREE.ShaderChunk.lights_fragment_begin.includes(DIR_INFO)) console.warn('hall: this three.js build lights differently; the sun on what moves is off');
if (!THREE.ShaderChunk.envmap_physical_pars_fragment.includes(IBL_DIR)) console.warn('hall: this three.js build reflects differently; reflections are not box-projected');
const SUN_STRENGTH = 4.6, SUN_TINT = new THREE.Color(1.0, 0.955, 0.89);       // (lab_hall.py's sun: the one the bake used)
// how worked-in each kind of still surface is (see the wear in BAKED_SHADE): the boards the words are on are kept clean
const GRIME = { floor: 1.0, walls: 0.85, roof: 0.35, line: 0.6, belt: 0.5, stations: 0.55, panels: 0.0 };

const MOVER_PARS = /* glsl */`
uniform vec3 uPaint, uArcView, uArc;
uniform float uPaintMix, uExposure, uArcOn;
uniform vec3 uFrom, uTo;
uniform float uFront, uSpray;
uniform vec3 uBoxMin, uBoxMax, uProbeAt;
varying vec3 vWPos;
`;
// a part that moves takes the arc's light while it burns (a point of blue-white light, falling off with distance),
// and a case being sprayed changes colour from the top down as the gun passes over it
const MOVER_SHADE = /* glsl */`
  #include <emissivemap_fragment>
  {
    vec3 toArc = uArcView + vViewPosition;
    float d2 = dot( toArc, toArc );
    totalEmissiveRadiance += diffuseColor.rgb * ( 1.0 - metalnessFactor ) * uArc * uArcOn * max( dot( normal, toArc * inversesqrt( d2 ) ), 0.0 ) / ( d2 + 0.04 );
  }
`;
const SPRAY_COLOUR = /* glsl */`
  #include <color_fragment>
  if ( uSpray > 0.5 ) {
    float edge = uFront + 0.012 * ( sin( vWPos.x * 61.0 + vWPos.z * 37.0 ) + sin( vWPos.x * 23.0 - vWPos.z * 71.0 ) );
    diffuseColor.rgb = mix( uFrom, uTo, smoothstep( edge - 0.012, edge + 0.012, vWPos.y ) );
  }
`;

/** Load the hall and build it. `get(url, as)` fetches (as 'json' or 'arrayBuffer'); `fetching(job)` runs a download
 *  through the page's queue, which tries a failed one again; `progress(share)` hears how much of the hall has arrived. */
export async function createHall({ renderer, get, fetching = job => job(), track = p => p, progress = () => {}, still = false, small = false }) {
  const [data, tree, packed] = await Promise.all([get(HALL + 'scene.json', 'json'), get(HALL + 'hall.json', 'json'), get(HALL + 'hall.geo', 'arrayBuffer')]);
  const bin = await unpack(packed);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);         // (the sky seen through the windows and the roof glass: set from the hour in update())
  scene.fog = new THREE.FogExp2(0x000000, 0.016);           // the air of a big hall: far things sit back in it a little (its colour: the hour's, in update())
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 90);
  camera.position.copy(B2T(...WALK[0]));

  // ---------- the sun, as a light for what moves ----------
  // One shadow map, of the moving parts alone, seen from the sun the bake used: it takes the baked sunlight away where
  // an Inkling or an arm stands in it, and three.js lights the moving parts themselves where the sun reaches them.
  renderer.shadowMap.enabled = true;                       // (before anything here is compiled; the room has no light that throws a shadow, so it is untouched)
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;                   // (drawn once a frame, in update())
  const sunLight = new THREE.DirectionalLight(0xffffff, SUN_STRENGTH);
  sunLight.castShadow = true;
  {
    // the floor where the line, the table and the bench stand, up to the arms' reach (three's axes), seen from the sun
    const travel = new THREE.Vector3().fromArray(data.sun.travel).normalize();
    const lo = new THREE.Vector3(-2.4, 0, -4.4), hi = new THREE.Vector3(21.4, 3.0, 5.6), centre = lo.clone().add(hi).multiplyScalar(0.5);
    sunLight.position.copy(centre).addScaledVector(travel, -30);
    sunLight.target.position.copy(centre);
    const toLight = new THREE.Matrix4().lookAt(sunLight.position, centre, new THREE.Vector3(0, 1, 0)).setPosition(sunLight.position).invert();
    const box = new THREE.Box3(), c = new THREE.Vector3();
    for (let i = 0; i < 8; i++) box.expandByPoint(c.set(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).applyMatrix4(toLight));
    const cam = sunLight.shadow.camera;
    Object.assign(cam, { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: Math.max(0.1, -box.max.z - 1), far: -box.min.z + 1 });
    cam.updateProjectionMatrix();
    const most = Math.min(small ? 1024 : 2048, renderer.capabilities.maxTextureSize), w = box.max.x - box.min.x, h = box.max.y - box.min.y;
    sunLight.shadow.mapSize.set(w >= h ? most : Math.round(most * w / h), w >= h ? Math.round(most * h / w) : most);      // (square texels)
    sunLight.shadow.bias = -0.00012;
    sunLight.shadow.normalBias = 0.012;
    sunLight.shadow.radius = 1.6;
  }
  scene.add(sunLight, sunLight.target);
  const sunTint = new THREE.Color();

  // ---------- pictures ----------
  // (how many there are to fetch, so the page can say how far along the hall is while the dive waits for it)
  const wanted = new Set();
  for (const r of Object.values(data.materials)) for (const u of [r.texture, ...Object.values(r.maps || {})]) if (u) wanted.add(u);
  let arrived = 0;
  const expected = wanted.size + Object.keys(data.light).length * 4 + data.probes.length * 2;
  const counted = p => p.then(v => { arrived++; progress(Math.min(1, arrived / expected)); return v; });
  // (decoded off the page's own thread, as bitmaps: loading the lab never stalls the room while it is scrolled)
  const bitmaps = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const img = { loadAsync: url => bitmaps.loadAsync(url).then(b => { const t = new THREE.Texture(b); t.flipY = false; t.needsUpdate = true; return t; }) };
  const textures = new Map();
  const picture = (url, colour, repeat = true) => {
    const key = url + (colour ? ':c' : ':d');
    if (!textures.has(key)) textures.set(key, counted(track(fetching(() => img.loadAsync(HALL + url)))).then(t => {
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return t;
    }));
    return textures.get(key);
  };
  const lightMap = async url => {
    const t = await counted(track(fetching(() => img.loadAsync(HALL + url))));
    t.channel = 1; t.colorSpace = THREE.NoColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    return t;
  };
  const lights = {};
  await Promise.all(Object.entries(data.light).map(async ([kind, l]) => {
    const [a, b, c, d] = await Promise.all([lightMap(l.a), lightMap(l.b), lightMap(l.c), lightMap(l.d)]);
    lights[kind] = { a, b, c, d };
  }));
  const exr = new EXRLoader(), pmrem = new THREE.PMREMGenerator(renderer);
  const probe = async url => {
    const t = await counted(track(fetching(() => exr.loadAsync(HALL + url))));
    t.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(t).texture;
    t.dispose();
    return env;
  };
  const probes = await Promise.all(data.probes.map(async p => ({ at: new THREE.Vector3().fromArray(p.at), day: await probe(p.day), night: await probe(p.night) })));
  pmrem.dispose();
  const probeNear = x => probes.reduce((best, p) => Math.abs(p.at.x - x) < Math.abs(best.at.x - x) ? p : best, probes[0]);

  // ---------- the light now (main.js sets it from the hour) ----------
  const U = {
    uSky: { value: new THREE.Vector3(1, 1, 1) }, uSun: { value: new THREE.Vector3(1, 1, 1) }, uLamp: { value: new THREE.Vector3() },
    uArc: { value: new THREE.Vector3() }, uBooth: { value: BOOTH.clone() }, uKey: { value: new THREE.Vector3(0, 1, 0) },
    uLightScale: { value: data.light_scale }, uRelief: { value: 0.42 }, uTime: { value: 0 }, uCloud: { value: still ? 0 : 1 },
    uExposure: { value: 1 }, uArcView: { value: new THREE.Vector3() }, uArcOn: { value: 0 },
    uBoxMin: { value: new THREE.Vector3(-3.0, 0.0, -5.5) }, uBoxMax: { value: new THREE.Vector3(21.0, 5.6, 5.5) },      // (the hall inside its walls, three's axes)
    uProbeAt: { value: probes[1].at.clone() },              // (the probe the still surfaces reflect)
  };
  const exposeOnly = (sh, kind) => {
    sh.uniforms.uExposure = U.uExposure;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uExposure;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= uExposure;\n#include <opaque_fragment>');
    return kind;
  };
  // what moves takes the sun where it stands in it (`hasPos`: the shader already has the world position, vWPos)
  const SUN_DIR = { value: new THREE.Vector3().fromArray(data.sun.travel).normalize() };
  function sunlit(sh, hasPos) {
    Object.assign(sh.uniforms, { uSunDir: SUN_DIR, uTime: U.uTime, uCloud: U.uCloud });
    if (!hasPos) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (hasPos ? '' : 'varying vec3 vWPos;\n') + CLOUD_GLSL + SUN_GLSL)
      .replace('#include <lights_fragment_begin>', SUN_GATED);
  }

  // ---------- materials ----------
  const mats = data.materials;
  const built = new Map();
  const paintOf = rec => new THREE.Color(rec.paint || '#ffffff');
  async function surface(rec, m) {
    // the texture set, or a scanned prop's own pictures, or a plain colour
    const maps = { ...(rec.maps || {}) };
    for (const k of Object.keys(maps)) if (k !== 'diff' && /_diff_/.test(maps[k])) { maps.diff = maps.diff || maps[k]; delete maps[k]; }      // (an older export read "arm" in a desk lamp's name, or "metal" in a tool chest's, as the map's role)
    const diff = maps.diff || rec.texture;
    const useRough = maps.rough && (rec.rough === null || !rec.set), useMetal = rec.metallic === -1 && maps.metal;
    const [tDiff, tNor, tRough, tArm, tMetal] = await Promise.all([diff && picture(diff, true, !!rec.tile), maps.nor && picture(maps.nor, false, !!rec.tile),
      useRough && picture(maps.rough, false, !!rec.tile), !useRough && maps.arm && picture(maps.arm, false, false), useMetal && picture(maps.metal, false, !!rec.tile)]);
    if (tDiff) m.map = tDiff;
    if (tNor) { m.normalMap = tNor; m.normalScale.setScalar(rec.bump ?? 1); }
    if (tRough) { m.roughnessMap = tRough; m.roughness = rec.set ? (rec.rough_mul ?? 1) : 1; }
    else if (tArm) { m.roughnessMap = m.metalnessMap = tArm; m.roughness = 1; m.metalness = 1; }
    else m.roughness = rec.rough ?? 0.5;
    if (tMetal) { m.metalnessMap = tMetal; m.metalness = 1; }
    else if (!tArm) m.metalness = rec.metallic ?? rec.metal ?? 0;
    m.color.set(diff ? 0xffffff : (rec.colour || '#cccccc'));
    if (rec.coat) { m.clearcoat = rec.coat; m.clearcoatRoughness = 0.04; }
    return m;
  }
  const glowOf = rec => new THREE.Color(rec.glow_colour || rec.colour || '#ffffff').multiplyScalar(rec.glow);
  // a lamp or a lit panel: its own light, which follows the lab's lamps or the booth
  function glowMaterial(name, rec) {
    const m = new THREE.MeshBasicMaterial({ color: glowOf(rec) });
    m.userData.glow = { base: glowOf(rec), name };
    m.onBeforeCompile = sh => exposeOnly(sh);
    m.customProgramCacheKey = () => 'hall glow';
    return m;
  }
  function glassMaterial(env, night, moves = false) {
    const m = dayAndNight(new THREE.MeshPhysicalMaterial({ color: 0x000000, metalness: 0, roughness: 0.04, envMap: env, envMapIntensity: 0.9,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), night,
      { kind: moves ? 'hall glass moving' : 'hall glass', extra: sh => { exposeOnly(sh); if (moves) sunlit(sh, false); else sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', SUN_NONE); } });      // (no haze: it adds its light to what is behind it, which already has its own)
    return m;
  }
  // a still surface: baked light on its own textures
  async function bakedMaterial(name, kind) {
    const key = name + '|' + kind;
    if (built.has(key)) return built.get(key);
    const rec = mats[name] || { colour: '#cccccc', rough: 0.6, metal: 0 }, light = lights[kind], p = probes[1];
    let m;
    if (rec.glow && rec.glow_colour !== '#000000') m = glowMaterial(name, rec);
    else {
      m = new (rec.coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ lightMap: light.a, lightMapIntensity: 0, envMap: p.day, envMapIntensity: 1 });
      await surface(rec, m);
      if (kind === 'floor') m.roughness *= 0.7;              // (a sealed concrete floor: a soft sheen, the windows smeared across it)
      const own = { uLightB: { value: light.b }, uLightC: { value: light.c }, uLightD: { value: light.d }, uPaint: { value: paintOf(rec) }, uPaintMix: { value: rec.paint_mix || 0 },
        uGrime: { value: GRIME[kind] ?? 0.5 } };
      dayAndNight(m, p.night, { kind: 'hall baked', extra: sh => {
        Object.assign(sh.uniforms, U, own);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + BAKED_PARS)
          .replace('#include <map_fragment>', PAINT_MAP)
          .replace('#include <emissivemap_fragment>', BAKED_SHADE)
          .replace('#include <lights_fragment_begin>', SUN_NONE)
          .replaceAll(IBL_DIR, BOX_PROJECTED)
          .replace('#include <lights_fragment_maps>', NO_IBL_DIFFUSE)
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= specOcc;')
          .replace('#include <opaque_fragment>', 'outgoingLight *= uExposure;\n#include <opaque_fragment>');
      } });
    }
    built.set(key, m);
    return m;
  }
  // a part that moves: its textures, lit by the picture of the hall nearest it, by day and by night
  const moverCache = new Map(), moverPending = new Map();
  function moverMaterial(name, near) {
    const key = name + '|' + probes.indexOf(near);
    if (!moverPending.has(key)) moverPending.set(key, makeMover(name, near, key));
    return moverPending.get(key);
  }
  async function makeMover(name, near, key) {
    const rec = mats[name] || { colour: '#cccccc', rough: 0.5, metal: 0 };
    let m;
    if (rec.glow && rec.glow_colour !== '#000000') m = glowMaterial(name, rec);
    else if (name === 'tube glass') m = glassMaterial(near.day, near.night, true);
    else {
      m = new (rec.coat ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ envMap: near.day, envMapIntensity: 1 });
      await surface(rec, m);
      if (/^tube /.test(name) && rec.texture) {                                // a screen's picture: it gives its own light
        m.emissive.set(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 1.3; m.color.set(0x000000);
      }
      m.userData.own = { uPaint: { value: paintOf(rec) }, uPaintMix: { value: rec.paint_mix || 0 }, uFrom: { value: new THREE.Color() },
        uTo: { value: new THREE.Color() }, uFront: { value: -10 }, uSpray: { value: 0 }, uProbeAt: { value: near.at } };
      moverPatch(m, near.night);
    }
    m.name = name;
    moverCache.set(key, m);
    return m;
  }
  function moverPatch(m, night) {
    const own = m.userData.own;
    dayAndNight(m, night, { kind: 'hall mover', extra: sh => {
      Object.assign(sh.uniforms, own, { uExposure: U.uExposure, uArcView: U.uArcView, uArc: U.uArc, uArcOn: U.uArcOn,
        uBoxMin: U.uBoxMin, uBoxMax: U.uBoxMax, uProbeAt: own.uProbeAt || U.uProbeAt });      // (its reflections box-projected from its own probe, as the still surfaces' are)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + MOVER_PARS)
        .replace('#include <map_fragment>', PAINT_MAP)
        .replace('#include <color_fragment>', SPRAY_COLOUR)
        .replace('#include <emissivemap_fragment>', MOVER_SHADE)
        .replaceAll(IBL_DIR, BOX_PROJECTED)
        .replace('#include <opaque_fragment>', 'outgoingLight *= uExposure;\n#include <opaque_fragment>');
      sunlit(sh, true);
    } });
  }

  // ---------- geometry ----------
  const geometry = (p, toFloat) => {
    const n = p.vertices, g = new THREE.BufferGeometry(), [x0, y0, z0, x1, y1, z1] = p.box;
    const q = new Uint16Array(bin, p.position, n * 3), pos = new Float32Array(n * 3);
    const sx = (x1 - x0) / 65535, sy = (y1 - y0) / 65535, sz = (z1 - z0) / 65535;
    for (let i = 0; i < n; i++) { pos[i * 3] = x0 + q[i * 3] * sx; pos[i * 3 + 1] = y0 + q[i * 3 + 1] * sy; pos[i * 3 + 2] = z0 + q[i * 3 + 2] * sz; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const nq = new Int8Array(bin, p.normal, n * 3);
    if (toFloat) { const nf = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) nf[i] = Math.max(-1, nq[i] / 127); g.setAttribute('normal', new THREE.BufferAttribute(nf, 3)); }
    else g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nq), 3, true));
    if (p.uv !== undefined) {
      const h = new Uint16Array(bin, p.uv, n * 2);
      if (toFloat) {                                         // (a moving part's are read again on the page, to join an item's parts)
        const uv = new Float32Array(n * 2);
        for (let i = 0; i < n * 2; i++) uv[i] = THREE.DataUtils.fromHalfFloat(h[i]);
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      } else g.setAttribute('uv', new THREE.Float16BufferAttribute(h, 2));      // (a still part's go to the graphics card as they are)
    }
    if (p.uv1 !== undefined) g.setAttribute('uv1', new THREE.BufferAttribute(new Uint16Array(bin.slice(p.uv1, p.uv1 + n * 4)), 2, true));
    const ix = p.index_bits === 32 ? new Uint32Array(bin, p.index, p.indices) : new Uint16Array(bin, p.index, p.indices);
    g.setIndex(new THREE.BufferAttribute(ix.slice(), 1));
    g.computeBoundingSphere();
    return g;
  };

  // ---------- the still hall ----------
  const still_ = new THREE.Group();
  still_.name = 'hall';
  scene.add(still_);
  const glassMat = glassMaterial(probes[1].day, probes[1].night);
  const pairs = new Map();
  for (const p of tree.parts) if (p.kind !== 'node' && p.kind !== 'glass') pairs.set(p.material + '|' + p.kind, [p.material, p.kind]);
  await Promise.all([...pairs.values()].map(([n, k]) => bakedMaterial(n, k)));      // (all their pictures in flight together)
  for (const p of tree.parts) {
    if (p.kind === 'node') continue;
    const mat = p.kind === 'glass' ? glassMat : await bakedMaterial(p.material, p.kind);
    const mesh = new THREE.Mesh(geometry(p, false), mat);
    mesh.name = p.name;
    mesh.matrixAutoUpdate = false;
    if (p.kind === 'glass') mesh.renderOrder = 2;
    still_.add(mesh);
  }
  // the belt's own surface slides along with what it carries (its colour picture is its own copy, so the mat on the table keeps still)
  const beltMesh = still_.children.find(m => m.name === 'hall belt');
  const beltMap = beltMesh && beltMesh.material.map ? beltMesh.material.map.clone() : null;
  if (beltMap) {
    const was = beltMesh.material;
    beltMesh.material = was.clone();
    beltMesh.material.onBeforeCompile = was.onBeforeCompile;          // (a clone does not take its original's shader changes: the baked light is in them)
    beltMesh.material.customProgramCacheKey = was.customProgramCacheKey;
    beltMesh.material.map = beltMap;
    if (was.normalMap) beltMesh.material.normalMap = was.normalMap.clone();
  }
  const beltTile = (mats.belt && mats.belt.tile) || 0.35;

  // ---------- the moving parts, as small trees of nodes ----------
  const nodeOf = new Map();
  async function build(t, near) {
    const objs = [];
    for (let k = 0; k < t.count; k++) {
      const n = tree.nodes[t.root + k], o = new THREE.Object3D();
      o.name = n.name;
      new THREE.Matrix4().fromArray(n.matrix).decompose(o.position, o.quaternion, o.scale);
      if (n.home) { o.userData.home = new THREE.Matrix4().fromArray(n.home); o.userData.away = new THREE.Matrix4().fromArray(n.matrix); }
      objs.push(o);
      if (n.parent >= 0) objs[n.parent - t.root].add(o);
    }
    const mine = tree.parts.filter(p => p.kind === 'node' && p.node >= t.root && p.node < t.root + t.count);
    const mats = await Promise.all(mine.map(p => moverMaterial(p.material, near)));
    for (const [i, p] of mine.entries()) {
      const mesh = new THREE.Mesh(geometry(p, true), mats[i]);
      mesh.name = p.name;
      if (mesh.material.blending === THREE.AdditiveBlending) mesh.renderOrder = 2;
      objs[p.node - t.root].add(mesh);
    }
    nodeOf.set(t, objs);
    return objs[0];
  }
  // An item's parts never move against each other, so they are joined, one mesh per material, for drawing quickly.
  function joinTree(root) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), byMat = new Map();
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push({ g: o.geometry, m });
    });
    const g = new THREE.Group();
    for (const [mat, list] of byMat) {
      const mesh = new THREE.Mesh(merge(list), mat);
      mesh.name = mat.name || '';
      if (mat.blending === THREE.AdditiveBlending) mesh.renderOrder = 2;
      g.add(mesh);
    }
    return g;
  }

  const trees = tree.trees;
  const kinds = {}, benches = [];
  for (const t of trees) {
    if (t.kind === 'robot' || t.kind === 'opened' || t.kind === 'opened chassis') continue;
    const x = new THREE.Matrix4().fromArray(tree.nodes[t.root].matrix).elements[12];
    const r = await build(t, probeNear(t.kind === 'finished' ? 14.5 : x));
    const joined = joinTree(r);
    const key = t.kind === 'finished' ? 'finished:' + t.colour : t.kind;
    kinds[key] = { group: joined, colour: t.colour, lacquer: joined.children.find(m => /^lacquer|^primer/.test(m.material.name || '')) };
    // the three finished on the test bench stand where the room's three stand
    for (const also of t.also || []) {
      if (also.kind !== 'bench') continue;
      const b = await build(t, probes[2]);
      new THREE.Matrix4().fromArray(also.matrix).decompose(b.position, b.quaternion, b.scale);
      b.userData.page = also.page;
      scene.add(b);
      let tube = null;
      b.traverse(o => { if (o.isMesh && o.name === 'tube') tube = o; });
      benches.push({ group: b, page: also.page, colour: t.colour, tube });
    }
  }
  const lacquers = new Map();
  const lacquerIn = (hex, near) => {
    const key = hex + near.at.x;
    if (!lacquers.has(key)) {
      const base = [...moverCache.values()].find(m => /^lacquer/.test(m.name) && m.envMap === near.day) || [...moverCache.values()].find(m => /^lacquer/.test(m.name));
      const m = base.clone();
      m.color.set(hex);
      m.userData.own = { ...base.userData.own, uPaint: { value: new THREE.Color() }, uPaintMix: { value: 0 }, uFrom: { value: new THREE.Color() }, uTo: { value: new THREE.Color() }, uFront: { value: -10 }, uSpray: { value: 0 }, uProbeAt: { value: near.at } };
      m.envMap = near.day;
      moverPatch(m, near.night);
      lacquers.set(key, m);
    }
    return lacquers.get(key);
  };

  // the robot arms
  const robots = [];
  for (const t of trees.filter(t => t.kind === 'robot')) {
    const x = new THREE.Matrix4().fromArray(tree.nodes[t.root].matrix).elements[12];
    const r = await build(t, probeNear(x));
    scene.add(r);
    const find = s => r.getObjectByName(r.name + ' ' + s);
    robots.push({ root: r, j1: find('j1'), j2: find('j2'), j3: find('j3'), j4: find('j4'), tip: find('tip'), tool: t.tool, name: r.name,
      reach: t.tool === 'torch' ? 0.30 : 0.16, home: null, aim: new THREE.Vector3(), pitch: t.tool === 'torch' ? -55 : -25 });
  }
  // the machine taken apart on the table, and the frame with its board
  const openedTree = trees.find(t => t.kind === 'opened'), chassisTree = trees.find(t => t.kind === 'opened chassis');
  const opened = openedTree ? await build(openedTree, probes[0]) : null;
  const openedChassis = chassisTree ? await build(chassisTree, probes[0]) : null;
  if (opened) scene.add(opened);
  if (openedChassis) scene.add(openedChassis);
  const parts = [];
  if (opened) opened.traverse(o => { if (o.userData.home) parts.push(o); });
  for (const o of parts) {
    const s = new THREE.Vector3(), u = o.userData;
    u.ap = new THREE.Vector3(); u.aq = new THREE.Quaternion(); u.hp = new THREE.Vector3(); u.hq = new THREE.Quaternion();
    u.away.decompose(u.ap, u.aq, s); u.home.decompose(u.hp, u.hq, s);
  }
  // (the frame with its board goes into the case first, from behind: it is hidden by the case once it is in)
  const frameAway = openedChassis ? { p: openedChassis.position.clone(), q: openedChassis.quaternion.clone() } : null;
  const frameHome = opened && openedChassis ? { p: opened.position.clone().add(new THREE.Vector3(0, 0.03, 0)), q: opened.quaternion.clone() } : null;
  let openedTube = null, unpowered = null, powered = null, powerOn = 0, makeScreen = null;
  if (opened) opened.traverse(o => { if (o.isMesh && o.name === 'tube') { openedTube = o; unpowered = o.material; } });

  // ---------- the arms' cables ----------
  // A welding arm carries its torch cable, and the painter its paint hose, clamped along the arm and hanging a
  // little between the clamps. Each is a tube drawn through points on the arm's own parts, rebuilt every frame.
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.62, envMap: probes[0].day, envMapIntensity: 0.8 });
  cableMat.onBeforeCompile = sh => { exposeOnly(sh); sunlit(sh, false); };
  cableMat.customProgramCacheKey = () => 'hall cable';
  function cable(r) {
    const SEG = 56, RAD = 10, radius = r.tool === 'torch' ? 0.017 : 0.011;
    const pos = new Float32Array((SEG + 1) * RAD * 3), nor = new Float32Array((SEG + 1) * RAD * 3), idx = [];
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
      const a = i * RAD + j, b = i * RAD + (j + 1) % RAD, c = (i + 1) * RAD + j, d = (i + 1) * RAD + (j + 1) % RAD;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, cableMat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    // where it is held: on the turret, along the top of the upper arm and the forearm, into the tool
    const holds = [[r.j1, 0.0, SHOULDER + 0.13, -0.07], [r.j2, 0.14, 0.095, 0], [r.j2, L1 - 0.1, 0.09, 0], [r.j3, 0.16, 0.075, 0], [r.j3, L2 - 0.06, 0.07, 0], [r.j4, 0.1, 0.045, 0]];
    const pts = holds.map(() => new THREE.Vector3()), curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const P = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
    return () => {
      holds.forEach(([o, x, y, z], k) => pts[k].set(x, y, z).applyMatrix4(o.matrixWorld));
      // between clamps it hangs: the middle of each span drops a little, more for a longer span
      for (let k = 1; k < pts.length - 1; k++) pts[k].y -= 0.004;
      N.set(0, 0, 0);
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG;
        curve.getPoint(t, P);
        curve.getPoint(Math.min(1, t + 0.004), T);
        curve.getPoint(Math.max(0, t - 0.004), v);
        T.sub(v).normalize();
        const sag = 0.025 * Math.sin(Math.PI * ((t * (pts.length - 1)) % 1));
        P.y -= sag * 0.35;
        if (i === 0) N.copy(up).cross(T).normalize();
        B.copy(T).cross(N).normalize();
        N.copy(B).cross(T).normalize();                      // (carried along the tube without twisting)
        for (let j = 0; j < RAD; j++) {
          const a = j / RAD * Math.PI * 2;
          v.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
          const q = (i * RAD + j) * 3;
          nor[q] = v.x; nor[q + 1] = v.y; nor[q + 2] = v.z;
          pos[q] = P.x + v.x * radius; pos[q + 1] = P.y + v.y * radius; pos[q + 2] = P.z + v.z * radius;
        }
      }
      geo.attributes.position.needsUpdate = geo.attributes.normal.needsUpdate = true;
    };
  }
  for (const r of robots) r.cable = cable(r);

  // ---------- the line ----------
  const COLOURS = ['#0387E7', '#FFCE52', '#EF402C', '#0E9972'];
  const lineGroup = new THREE.Group();
  scene.add(lineGroup);
  const items = [];
  let painted = 0, nextColour = null;
  const finishedKeys = Object.keys(kinds).filter(k => k.startsWith('finished:'));
  function dress(item) {
    if (item.obj) lineGroup.remove(item.obj);
    const key = item.stage === 0 ? 'chassis' : item.stage === 1 ? 'primer' : item.stage === 2 ? 'painted' : finishedKeys[((item.n % finishedKeys.length) + finishedKeys.length) % finishedKeys.length];
    const k = kinds[key] || kinds.primer;
    const o = k.group.clone();
    if (item.stage >= 2 && k.lacquer) {
      const near = probeNear(item.x);
      const i = k.group.children.indexOf(k.lacquer);
      o.children[i].material = lacquerIn(item.colour, near);
    }
    item.obj = o;
    lineGroup.add(o);
    place(item);
  }
  function place(item) {
    item.obj.position.set(item.x, BELT, 0);
  }
  for (let k = -1; k < COUNT; k++) {
    const x = FIRST + k * PITCH;
    const item = { x, home: x, n: k + 100, stage: x > SCREEN ? 3 : x > PAINT_AT ? 2 : x > FIT ? 1 : 0, colour: COLOURS[(k + 4) % 4], obj: null };
    dress(item);
    items.push(item);
  }
  const cycle = { t: 0, moving: false };

  // ---------- the arms' work ----------
  // Each welder burns two seams on its own side of the frame standing at WELD_AT: down the corner posts, from the
  // top joint a few centimetres down, weaving a little as a welder's torch does. The painter makes three passes
  // over the case standing in the booth. Between seams and passes the tool moves on a minimum-jerk path that lifts
  // clear of the work.
  const W = new THREE.Vector3();
  const seams = side => [[-0.15, side], [0.15, side]].map(([dx, dz]) => ({
    from: new THREE.Vector3(WELD_AT + dx + Math.sign(dx) * 0.012, BELT + 0.29, dz * 0.14 + Math.sign(dz) * 0.014),
    to: new THREE.Vector3(WELD_AT + dx + Math.sign(dx) * 0.012, BELT + 0.215, dz * 0.14 + Math.sign(dz) * 0.014),
  }));
  for (const r of robots) {
    r.base = r.root.position.clone();
    if (r.tool === 'torch') {
      const side = r.base.z > 0 ? 1 : -1;
      r.home_ = new THREE.Vector3(WELD_AT, BELT + 0.62, side * 0.36);
      r.program = [];
      const s = seams(side), lag = side > 0 ? 0.35 : 0;
      let t = 0.35 + lag;
      for (const seam of s) {
        r.program.push({ kind: 'travel', t0: t, t1: t + 0.75, to: seam.from });
        t += 0.75;
        r.program.push({ kind: 'weld', t0: t, t1: t + 1.15, from: seam.from, to: seam.to });
        t += 1.15;
        r.program.push({ kind: 'travel', t0: t, t1: t + 0.28, to: seam.to.clone().add(new THREE.Vector3(0, 0.05, side * 0.05)) });
        t += 0.28;
      }
      r.program.push({ kind: 'travel', t0: t, t1: t + 1.1, to: r.home_ });      // (home again while the belt moves on: the program's clock runs through the move)
    } else {
      r.home_ = new THREE.Vector3(PAINT_AT, BELT + 0.78, -0.28);
      r.program = [];
      let t = 0.4;
      const passes = [[0.5, -0.04], [0.36, -0.1], [0.22, -0.16]];
      passes.forEach(([h, z], i) => {
        const a = new THREE.Vector3(PAINT_AT + (i % 2 ? 0.26 : -0.26), BELT + h + 0.2, z - 0.18), b = a.clone().setX(PAINT_AT + (i % 2 ? -0.26 : 0.26));
        r.program.push({ kind: 'travel', t0: t, t1: t + 0.55, to: a });
        t += 0.55;
        r.program.push({ kind: 'spray', t0: t, t1: t + 1.05, from: a, to: b, pass: i });
        t += 1.05;
      });
      r.program.push({ kind: 'travel', t0: t, t1: t + 0.9, to: r.home_ });
    }
    r.tipAt = r.home_.clone();
    r.aimV = new THREE.Vector3();
    r.from = r.home_.clone();
    r.on = 0;
  }
  // Inverse kinematics, as lab_hall.py poses the arms: the base turns to face the target, the shoulder and elbow
  // bring the wrist to where the tool, held at `pitch` degrees, reaches it.
  const solve = (r, aim) => {
    const d = W.copy(aim).sub(r.base);
    const yaw = Math.atan2(-d.z, d.x), u = Math.hypot(d.x, d.z), v = d.y - SHOULDER, phi = THREE.MathUtils.degToRad(r.pitch);
    const wu = u - r.reach * Math.cos(phi), wv = v - r.reach * Math.sin(phi);
    const dist = Math.min(Math.hypot(wu, wv), L1 + L2 - 1e-3);
    const c2 = Math.max(-1, Math.min(1, (dist * dist - L1 * L1 - L2 * L2) / (2 * L1 * L2)));
    const th2 = -Math.acos(c2), th1 = Math.atan2(wv, wu) - Math.atan2(L2 * Math.sin(th2), L1 + L2 * Math.cos(th2)), th3 = phi - th1 - th2;
    r.j1.quaternion.setFromAxisAngle(Y, yaw);
    r.j2.quaternion.setFromAxisAngle(Z, th1);
    r.j3.quaternion.setFromAxisAngle(Z, th2);
    r.j4.quaternion.setFromAxisAngle(Z, th3);
  };
  const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
  const lifted = (a, b, t, lift) => {
    const s = jerkless(t);
    W.copy(a).lerp(b, s);
    W.y += lift * 4 * s * (1 - s);
    return W;
  };

  // ---------- sparks ----------
  const SPARKS = small ? 500 : 1100;
  const sp = { pos: new Float32Array(SPARKS * 3), vel: new Float32Array(SPARKS * 3), life: new Float32Array(SPARKS), age: new Float32Array(SPARKS), next: 0 };
  sp.age.fill(1e9);
  const sparkGeo = new THREE.InstancedBufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  sparkGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3), iVel = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3), 3), iHeat = new THREE.InstancedBufferAttribute(new Float32Array(SPARKS), 1);
  iPos.setUsage(THREE.DynamicDrawUsage); iVel.setUsage(THREE.DynamicDrawUsage); iHeat.setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute('iPos', iPos); sparkGeo.setAttribute('iVel', iVel); sparkGeo.setAttribute('iHeat', iHeat);
  sparkGeo.instanceCount = 0;
  const sparkMat = new THREE.ShaderMaterial({
    uniforms: { uExposure: U.uExposure, uShutter: { value: 1 / 50 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec3 iPos, iVel; attribute float iHeat;
      uniform float uShutter;
      varying float vHeat; varying vec2 vQ;
      void main() {
        // a streak from where the spark was a shutter's time ago to where it is: how a camera sees a spark
        vec3 tail = iPos - iVel * uShutter;
        vec4 a = viewMatrix * vec4(tail, 1.0), b = viewMatrix * vec4(iPos, 1.0);
        vec3 along = b.xyz - a.xyz;
        vec3 side = normalize(cross(along + vec3(0.0, 0.0, 1e-5), b.xyz)) * mix(0.0011, 0.0024, iHeat);
        vec3 p = mix(a.xyz, b.xyz, position.x) + side * position.y;
        vHeat = iHeat; vQ = position.xy;
        gl_Position = projectionMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uExposure;
      varying float vHeat; varying vec2 vQ;
      void main() {
        // hot metal: white-yellow, then orange, then a dull red as it cools
        float h = clamp(vHeat, 0.0, 1.0);
        vec3 c = mix(vec3(0.9, 0.16, 0.02), vec3(1.0, 0.5, 0.12), smoothstep(0.0, 0.45, h));
        c = mix(c, vec3(1.0, 0.92, 0.72), smoothstep(0.55, 1.0, h));
        float glow = (1.0 - abs(vQ.y)) * smoothstep(0.0, 0.25, vQ.x);
        gl_FragColor = vec4(c * glow * mix(0.6, 26.0, h * h) * uExposure, 1.0);
      }`,
  });
  const sparks = new THREE.Mesh(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 3;
  scene.add(sparks);
  const emit = (at, away, n) => {
    for (let i = 0; i < n; i++) {
      const k = sp.next; sp.next = (sp.next + 1) % SPARKS;
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      let vx = r * Math.cos(a), vy = Math.abs(u) * 0.9 + 0.25, vz = r * Math.sin(a);
      vx += away.x * 0.7; vz += away.z * 0.7;
      const speed = 0.9 + Math.random() * Math.random() * 3.8, len = Math.hypot(vx, vy, vz);
      sp.pos[k * 3] = at.x + (Math.random() - 0.5) * 0.006; sp.pos[k * 3 + 1] = at.y + (Math.random() - 0.5) * 0.006; sp.pos[k * 3 + 2] = at.z + (Math.random() - 0.5) * 0.006;
      sp.vel[k * 3] = vx / len * speed; sp.vel[k * 3 + 1] = vy / len * speed; sp.vel[k * 3 + 2] = vz / len * speed;
      sp.age[k] = 0; sp.life[k] = 0.45 + Math.random() * 1.1;
    }
  };
  function stepSparks(dt) {
    let n = 0;
    const drag = Math.exp(-0.7 * dt);
    for (let k = 0; k < SPARKS; k++) {
      if (sp.age[k] >= sp.life[k]) continue;
      sp.age[k] += dt;
      const j = k * 3;
      sp.vel[j + 1] -= 9.81 * dt;
      sp.vel[j] *= drag; sp.vel[j + 1] *= drag; sp.vel[j + 2] *= drag;
      sp.pos[j] += sp.vel[j] * dt; sp.pos[j + 1] += sp.vel[j + 1] * dt; sp.pos[j + 2] += sp.vel[j + 2] * dt;
      // they bounce on the belt (and skitter along it) or on the floor, losing most of their speed each time
      const onBelt = Math.abs(sp.pos[j + 2]) < 0.37 && sp.pos[j] > -1 && sp.pos[j] < 17.2;
      const floor = onBelt ? BELT : 0.0;
      if (sp.pos[j + 1] < floor && sp.vel[j + 1] < 0) {
        sp.pos[j + 1] = floor;
        sp.vel[j + 1] *= -0.32;
        sp.vel[j] *= 0.62; sp.vel[j + 2] *= 0.62;
        sp.age[k] += 0.08;
      }
      const heat = 1 - sp.age[k] / sp.life[k];
      iPos.array[n * 3] = sp.pos[j]; iPos.array[n * 3 + 1] = sp.pos[j + 1]; iPos.array[n * 3 + 2] = sp.pos[j + 2];
      iVel.array[n * 3] = sp.vel[j]; iVel.array[n * 3 + 1] = sp.vel[j + 1]; iVel.array[n * 3 + 2] = sp.vel[j + 2];
      iHeat.array[n] = heat * heat;
      n++;
    }
    sparkGeo.instanceCount = n;
    iPos.needsUpdate = iVel.needsUpdate = iHeat.needsUpdate = true;
    iPos.clearUpdateRanges(); iVel.clearUpdateRanges(); iHeat.clearUpdateRanges();
    if (n) { iPos.addUpdateRange(0, n * 3); iVel.addUpdateRange(0, n * 3); iHeat.addUpdateRange(0, n); }
  }
  // the arc itself: a small fierce point of light at the torch, flickering
  const arcMat = new THREE.SpriteMaterial({ map: softDot(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  arcMat.onBeforeCompile = sh => exposeOnly(sh);
  const arcs = robots.filter(r => r.tool === 'torch').map(() => { const s = new THREE.Sprite(arcMat.clone()); s.scale.setScalar(0.05); s.renderOrder = 4; scene.add(s); return s; });
  arcs.forEach(s => { s.material.onBeforeCompile = sh => exposeOnly(sh); });

  // ---------- the weld: a bead that glows where the torch has been and cools, and smoke off the arc ----------
  // Each glowing spot belongs to the frame it was welded on, so it travels with it when the belt moves on.
  const BEADS = 240, beadPos = new Float32Array(BEADS * 3), beadHeat = new Float32Array(BEADS);
  const beads = [];                                          // { item, off: Vector3, born }
  const beadGeo = new THREE.BufferGeometry();
  beadGeo.setAttribute('position', new THREE.BufferAttribute(beadPos, 3).setUsage(THREE.DynamicDrawUsage));
  beadGeo.setAttribute('heat', new THREE.BufferAttribute(beadHeat, 1).setUsage(THREE.DynamicDrawUsage));
  const beadMat = new THREE.ShaderMaterial({
    uniforms: { uExposure: U.uExposure }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute float heat; varying float vHeat;
      void main() { vHeat = heat; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(14.0 / -v.z, 1.5, 12.0); gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */`
      uniform float uExposure; varying float vHeat;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot(q, q); if (r > 1.0 || vHeat <= 0.0) discard;
        float h = vHeat;
        vec3 c = mix(vec3(0.55, 0.05, 0.0), vec3(1.0, 0.36, 0.05), smoothstep(0.0, 0.5, h));
        c = mix(c, vec3(1.0, 0.85, 0.55), smoothstep(0.6, 1.0, h));
        gl_FragColor = vec4(c * exp(-r * 2.5) * mix(0.25, 9.0, h * h) * uExposure, 1.0);
      }`,
  });
  const beadPoints = new THREE.Points(beadGeo, beadMat);
  beadPoints.frustumCulled = false;
  beadPoints.renderOrder = 3;
  scene.add(beadPoints);
  const SMOKE = small ? 60 : 130;
  const smoke = { pos: new Float32Array(SMOKE * 3), vel: new Float32Array(SMOKE * 3), age: new Float32Array(SMOKE).fill(1e9), life: new Float32Array(SMOKE), next: 0 };
  const smokeGeo = new THREE.InstancedBufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  smokeGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const sPos = new THREE.InstancedBufferAttribute(new Float32Array(SMOKE * 4), 4).setUsage(THREE.DynamicDrawUsage);
  smokeGeo.setAttribute('iPos', sPos);
  smokeGeo.instanceCount = 0;
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: { uExposure: U.uExposure, uLight: { value: new THREE.Vector3(1, 1, 1) } }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 iPos; varying vec2 vQ; varying float vA;
      void main() {
        float size = mix(0.015, 0.22, sqrt(iPos.w));
        vec4 c = viewMatrix * vec4(iPos.xyz, 1.0);
        c.xy += position.xy * size;
        vQ = position.xy; vA = (1.0 - iPos.w) * smoothstep(0.0, 0.12, iPos.w);
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uLight; uniform float uExposure; varying vec2 vQ; varying float vA;
      void main() { float r = dot(vQ, vQ); gl_FragColor = vec4(vec3(0.72, 0.73, 0.75) * uLight * uExposure, exp(-r * 3.0) * vA * 0.085); }`,
  });
  const smokeMesh = new THREE.Mesh(smokeGeo, smokeMat);
  smokeMesh.frustumCulled = false;
  smokeMesh.renderOrder = 2;
  scene.add(smokeMesh);
  const puff = at => {
    const k = smoke.next; smoke.next = (smoke.next + 1) % SMOKE;
    smoke.pos.set([at.x, at.y + 0.01, at.z], k * 3);
    smoke.vel.set([(Math.random() - 0.5) * 0.05, 0.16 + Math.random() * 0.12, (Math.random() - 0.5) * 0.05], k * 3);
    smoke.age[k] = 0; smoke.life[k] = 2.2 + Math.random() * 1.6;
  };
  function stepWeld(dt, time) {
    // the bead cools over a few seconds: white-yellow, orange, a dull red, then plain metal
    let n = 0;
    for (let i = beads.length - 1; i >= 0; i--) if (time - beads[i].born > 4.5 || !beads[i].item.obj || !items.includes(beads[i].item)) beads.splice(i, 1);
    for (const b of beads) {
      if (n >= BEADS) break;
      const p = b.item.obj.position;
      beadPos[n * 3] = p.x + b.off.x; beadPos[n * 3 + 1] = p.y + b.off.y; beadPos[n * 3 + 2] = p.z + b.off.z;
      beadHeat[n] = Math.max(0, 1 - (time - b.born) / 4.5);
      n++;
    }
    for (let i = n; i < BEADS; i++) beadHeat[i] = 0;
    beadGeo.attributes.position.needsUpdate = beadGeo.attributes.heat.needsUpdate = true;
    beadGeo.setDrawRange(0, n);
    let m = 0;
    for (let k = 0; k < SMOKE; k++) {
      if (smoke.age[k] >= smoke.life[k]) continue;
      smoke.age[k] += dt;
      const j = k * 3, swirl = Math.sin(time * 1.7 + k) * 0.03;
      smoke.vel[j] += swirl * dt; smoke.vel[j + 2] += Math.cos(time * 1.3 + k) * 0.03 * dt;
      smoke.pos[j] += smoke.vel[j] * dt; smoke.pos[j + 1] += smoke.vel[j + 1] * dt; smoke.pos[j + 2] += smoke.vel[j + 2] * dt;
      const o = m * 4;
      sPos.array[o] = smoke.pos[j]; sPos.array[o + 1] = smoke.pos[j + 1]; sPos.array[o + 2] = smoke.pos[j + 2]; sPos.array[o + 3] = smoke.age[k] / smoke.life[k];
      m++;
    }
    smokeGeo.instanceCount = m;
    sPos.needsUpdate = true;
  }

  // ---------- paint mist ----------
  const MIST = small ? 140 : 260;
  const mist = { pos: new Float32Array(MIST * 3), vel: new Float32Array(MIST * 3), age: new Float32Array(MIST).fill(1e9), life: new Float32Array(MIST), next: 0 };
  const mistGeo = new THREE.InstancedBufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  mistGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const mPos = new THREE.InstancedBufferAttribute(new Float32Array(MIST * 4), 4);
  mPos.setUsage(THREE.DynamicDrawUsage);
  mistGeo.setAttribute('iPos', mPos);
  mistGeo.instanceCount = 0;
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uColour: { value: new THREE.Color(COLOURS[0]) }, uExposure: U.uExposure, uLight: { value: new THREE.Vector3(1, 1, 1) } },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 iPos; varying vec2 vQ; varying float vA;
      void main() {
        float size = mix(0.025, 0.2, iPos.w);
        vec4 c = viewMatrix * vec4(iPos.xyz, 1.0);
        c.xy += position.xy * size;
        vQ = position.xy; vA = (1.0 - iPos.w) * smoothstep(0.0, 0.08, iPos.w);
        gl_Position = projectionMatrix * c;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColour, uLight; uniform float uExposure; varying vec2 vQ; varying float vA;
      void main() {
        float r = dot(vQ, vQ);
        float a = exp(-r * 3.2) * vA * 0.16;
        gl_FragColor = vec4(uColour * uLight * uExposure, a);
      }`,
  });
  const mistMesh = new THREE.Mesh(mistGeo, mistMat);
  mistMesh.frustumCulled = false;
  mistMesh.renderOrder = 3;
  scene.add(mistMesh);
  const spray = (at, dir, n) => {
    for (let i = 0; i < n; i++) {
      const k = mist.next; mist.next = (mist.next + 1) % MIST;
      const s = 1.6 + Math.random() * 1.2;
      const jx = (Math.random() - 0.5) * 0.55, jy = (Math.random() - 0.5) * 0.55, jz = (Math.random() - 0.5) * 0.55;
      mist.pos[k * 3] = at.x; mist.pos[k * 3 + 1] = at.y; mist.pos[k * 3 + 2] = at.z;
      mist.vel[k * 3] = (dir.x + jx) * s; mist.vel[k * 3 + 1] = (dir.y + jy) * s; mist.vel[k * 3 + 2] = (dir.z + jz) * s;
      mist.age[k] = 0; mist.life[k] = 1.1 + Math.random() * 1.2;
    }
  };
  function stepMist(dt) {
    let n = 0;
    const drag = Math.exp(-3.4 * dt);
    for (let k = 0; k < MIST; k++) {
      if (mist.age[k] >= mist.life[k]) continue;
      mist.age[k] += dt;
      const j = k * 3;
      mist.vel[j] *= drag; mist.vel[j + 1] = mist.vel[j + 1] * drag - 0.05 * dt; mist.vel[j + 2] *= drag;
      mist.pos[j] += mist.vel[j] * dt; mist.pos[j + 1] += mist.vel[j + 1] * dt; mist.pos[j + 2] += mist.vel[j + 2] * dt;
      mPos.array[n * 4] = mist.pos[j]; mPos.array[n * 4 + 1] = mist.pos[j + 1]; mPos.array[n * 4 + 2] = mist.pos[j + 2]; mPos.array[n * 4 + 3] = mist.age[k] / mist.life[k];
      n++;
    }
    mistGeo.instanceCount = n;
    mPos.needsUpdate = true;
    mPos.clearUpdateRanges();
    if (n) mPos.addUpdateRange(0, n * 4);
  }

  // ---------- soft contact shadows under what stands on the belt ----------
  const shadowMat = new THREE.MeshBasicMaterial({ map: softDot(), color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false });
  shadowMat.blending = THREE.CustomBlending;
  shadowMat.blendSrc = THREE.ZeroFactor; shadowMat.blendDst = THREE.OneMinusSrcAlphaFactor;
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.42).rotateX(-Math.PI / 2), shadowMat, items.length + 6 + benches.length);
  // the three on the test bench stand on it too: a soft shadow under each, as wide as it is (worked out once: they stay put)
  const benchBlobs = benches.map(b => {
    const bb = new THREE.Box3().setFromObject(b.group), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    return new THREE.Matrix4().compose(new THREE.Vector3(c.x, bb.min.y + 0.0015, c.z), new THREE.Quaternion(), new THREE.Vector3(sz.x * 1.2 / 0.5, 1, sz.z * 1.2 / 0.42));
  });
  shadows.frustumCulled = false;
  shadows.renderOrder = 1;
  scene.add(shadows);

  // ---------- dust in the air, lit where a beam is ----------
  const dust = motes(small ? 320 : 760, data.sun.travel);
  scene.add(dust);

  // ---------- what throws a shadow in the sun: whatever moves (the still hall's own shadows are in its baked light) ----------
  const throwsShadow = root => root.traverse(o => {
    if (!o.isMesh || o.parent === still_) return;
    const m = o.material;
    if (m.transparent || m.isShaderMaterial || m.isMeshBasicMaterial) return;
    o.castShadow = o.receiveShadow = o.userData.throws = true;
  });
  for (const k of Object.values(kinds)) throwsShadow(k.group);           // (what is put on the belt later is a copy of one of these)
  throwsShadow(scene);
  // The map is drawn only while something that moves stands in the sun (worked out as air.js does, from the hall's
  // openings), and only those things are drawn into it: most of the time nothing is, and the map costs nothing. (Only
  // what is itself in the sun can shade a sunlit surface: the ray from that surface to the sun passes through it.)
  const D_SUN = new THREE.Vector3().fromArray(data.sun.travel).normalize(), box3 = new THREE.Box3();
  function sunlitAt(x, y, z) {
    const d = D_SUN, t0 = (5.5 - z) / -d.z, t1 = (5.9 - z) / -d.z;
    if (t0 >= 0) {
      const ay = y - d.y * t0, by = y - d.y * t1, mx = x - d.x * ((5.7 - z) / -d.z);
      if (ay >= 2.2 && ay <= 3.8 && by >= 2.2 && by <= 3.8 && mx >= -3 && mx <= 21) return true;
    }
    const xh = Math.floor(x / 3) * 3;
    if (xh < 0 || xh > 18) return false;
    const t = (x - xh) / d.x, qy = y - d.y * t, qz = z - d.z * t;
    return qy >= 4.15 && qy <= 5.95 && qz >= -5.6 && qz <= 5.6;
  }
  function inSun(o) {
    box3.setFromObject(o);
    const a = box3.min, b = box3.max;
    for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) for (let k = 0; k <= 2; k++)
      if (sunlitAt(a.x + (b.x - a.x) * i / 2, a.y + (b.y - a.y) * j / 2, a.z + (b.z - a.z) * k / 2)) return true;
    return false;
  }
  let castLast = true;
  function sunShadows(sunUp, every) {
    let any = false;
    for (const o of [...items.map(it => it.obj), ...robots.map(r => r.root), opened, openedChassis, ...benches.map(b => b.group)]) {
      if (!o) continue;
      const on = every || (sunUp && inSun(o));
      if (o.userData.casting !== on) { o.userData.casting = on; o.traverse(m => { if (m.isMesh && m.userData.throws) m.castShadow = on; }); }
      any = any || on;
    }
    renderer.shadowMap.needsUpdate = (sunUp || every) && (any || castLast);      // (once more after the last has left the sun: the map is cleared)
    castLast = any;
  }

  // ---------- the panels the words are set on ----------
  const panels = data.panels.map(p => ({ name: p.name.replace('panel ', ''), corners: [1, 0, 3, 2].map(i => new THREE.Vector3().fromArray(p.corners[i])) }));      // (seen from the front, the panel's own +x runs to the viewer's left: left and right are swapped)

  // ---------- the walk ----------
  let pts, path, lengths, total, stations, arriveU, shift = 0;
  const uAt = i => lengths[Math.round(i / (pts.length - 1) * 600)] / total;          // how far along the walk each of its points is
  function buildWalk(list, offset) {
    pts = list;
    shift = offset;
    path = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
    lengths = path.getLengths(600);
    total = lengths[lengths.length - 1];
    stations = STATIONS.map(s => ({ ...s, u: uAt(s.at + shift), look: B2T(...s.look), focus: B2T(...s.focus) }));
    arriveU = uAt(0);
  }
  buildWalk(WALK.map(p => B2T(...p)), 0);
  let drive = null, driven = false, entryAt = null, entrySpeed = 0;
  const entryDir = new THREE.Vector3(1, 0, 0);
  const lastProj = new THREE.Matrix4();
  const view = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), focus: new THREE.Vector3(), lens: 35, aspect: 16 / 9 };
  const tmp = new THREE.Vector3(), ahead = new THREE.Vector3();
  function walk(f, time) {
    // Through the page (main.js drives the camera then, from the room's own camera carried into the lab)
    if (drive) {
      camera.position.copy(drive.pos);
      camera.quaternion.copy(drive.quat);
      camera.updateMatrixWorld();
      camera.projectionMatrix.copy(drive.proj);
      camera.projectionMatrixInverse.copy(drive.proj).invert();
      lastProj.copy(drive.proj);
      driven = true;
      view.focus.copy(drive.focus);
      return;
    }
    // where along the walk: from the page to "Why" the camera glides on and settles; between stops it walks at an even pace
    let u;
    if (f <= 1) {
      // on from the page to "Why": at first the speed it came through the page at, then easing to a stop (a Hermite curve)
      const s = clamp01((f - THROUGH) / (1 - THROUGH)), span = stations[0].u - arriveU;
      const m0 = Math.min(2.5 * span, entrySpeed * (1 - THROUGH) / total);
      u = arriveU + span * s * s * (3 - 2 * s) + m0 * s * (1 - s) * (1 - s);
    }
    else {
      const i = Math.min(stations.length - 2, Math.floor(f - 1)), s = f - 1 - i;
      u = stations[i].u + (stations[i + 1].u - stations[i].u) * s;
    }
    const t = path.getUtoTmapping(u);
    path.getPoint(t, view.pos);
    path.getTangent(t, ahead);
    ahead.y -= 0.07 * (f >= 1 ? 1 : smooth(THROUGH, 1, f));      // (a walker looks a little down; through the page the eye still looks the way it dived)
    ahead.normalize();
    // Coming in, the eye turns from the way it is moving to what the first stop is about. Between two stops it pans
    // from the one's subject to the next's (and, half-way, partly the way it is walking), so it never rests on a wall.
    if (f <= 1) {
      const s0 = stations[0], w = smooth(THROUGH, 1, f);      // (through the page the eye looks the way it dived; it turns to the stop's subject only after)
      // (through the page the eye keeps the way it dived, and turns to what the stop is about; the path's own bend
      // toward the next stop has no say here, or the eye would kick as the camera reaches it)
      const way = driven ? entryDir : ahead;
      view.dir.copy(s0.look).sub(view.pos).normalize().multiplyScalar(w).addScaledVector(way, 1 - w).normalize();
      view.focus.copy(s0.focus).multiplyScalar(w).addScaledVector(tmp.copy(view.pos).addScaledVector(way, 4), 1 - w);
      view.lens = s0.lens * w + WALKING_LENS * (1 - w);
    } else {
      const i = Math.min(stations.length - 2, Math.floor(f - 1)), s = Math.min(1, f - 1 - i), a = stations[i], b = stations[i + 1], e = jerkless(s);
      tmp.lerpVectors(a.look, b.look, e).sub(view.pos).normalize();
      view.dir.copy(tmp).addScaledVector(ahead, 0.2 * Math.sin(Math.PI * s)).normalize();      // (a glance the way it walks, never long enough to end up facing a wall)
      view.focus.lerpVectors(a.focus, b.focus, e);
      view.lens = a.lens + (b.lens - a.lens) * e - 4 * Math.sin(Math.PI * s);      // (a touch wider while walking)
    }
    // a hand-held camera's breath: a few millimetres, never still, never a wobble
    if (!still) {
      view.pos.x += Math.sin(time * 0.61) * 0.004 + Math.sin(time * 1.37) * 0.0015;
      view.pos.y += Math.sin(time * 0.83 + 1.3) * 0.003;
      view.pos.z += Math.sin(time * 0.47 + 2.1) * 0.003;
    }
    camera.position.copy(view.pos);
    camera.lookAt(tmp.copy(view.pos).add(view.dir));
    // the lens: its width across for a wide window. A tall window (a phone) sees most of that width, and what the
    // stop is about sits in its upper part, above the card its words are on (the picture is the lower part of a
    // taller one whose middle is where the camera looks).
    lensTo(camera, view.lens);
    // from the page to "Why" the lens is still on its way from the room's to the stop's (see inLens)
    if (driven && lensIn.ready && f < 1) {
      inLens(camera.projectionMatrix, view.pos.distanceTo(stations[0].look));
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.updateMatrixWorld();
  }

  // A lens (mm, on a 36 mm frame) as the camera's projection, for this window: wide windows see the lens's whole
  // width; a tall window (a phone) sees most of it, and what the stop is about sits in its upper part.
  function lensTo(cam, lens) {
    const hfov = 2 * Math.atan(18 / lens);
    if (view.aspect >= 1) {
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / Math.max(view.aspect, 1.45)));
      cam.aspect = view.aspect;
      if (cam.view) cam.clearViewOffset();
    } else {
      const LIFT = 1.26, across = 0.74 * hfov;
      cam.fov = Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / view.aspect * LIFT)));
      cam.aspect = view.aspect / LIFT;
      cam.setViewOffset(1000, 1000 / view.aspect * LIFT, 0, 1000 / view.aspect * (LIFT - 1), 1000, 1000 / view.aspect);
    }
    cam.updateProjectionMatrix();
  }
  const lensCam = new THREE.PerspectiveCamera();
  // The lens on the way in: the room's long lens where the dive starts, the first stop's own lens at the stop, and in
  // between set by how near the camera is to what that stop looks at, as a power of that distance chosen so that what
  // it looks at only ever grows in the picture. (A wider lens takes from its size; coming nearer adds more.) So the way
  // in never reads as a pull back, however the two lenses differ.
  const lensIn = { from: new THREE.Matrix4(), to: new THREE.Matrix4(), dCut: 1, dStop: B2T(...STATIONS[0].look).distanceTo(B2T(...WALK[1])), beta: 1, ready: false };
  function inLens(out, d) {
    const a = lensIn.from.elements, b = lensIn.to.elements, o = out.elements;
    const k = Math.pow(Math.min(1, Math.max(d, lensIn.dStop) / lensIn.dCut), lensIn.beta);       // (the share of the room's 1/tan left)
    const w = Math.min(1, Math.max(0, (a[5] * k - a[5]) / (b[5] - a[5] || 1e-6)));
    for (let i = 0; i < 16; i++) o[i] = a[i] + (b[i] - a[i]) * w;
    return out;
  }

  // ---------- interactions ----------
  let assembled = 0, assembleGoal = 0;        // the machine on the table: 0 = in pieces on the mat, 1 = whole
  const benchOn = [0, 0, 0];

  // ---------- one step of the hall ----------
  const keyWorld = new THREE.Vector3(0.35, 1.0, -0.25).normalize();
  const scratchM = new THREE.Matrix4();
  const torches = robots.filter(r => r.tool === 'torch');
  const arcAt = new THREE.Vector3();
  let lineTime = 0;
  function update(dt, time, look, f, everyShadow = false) {
    walk(f, time);                                           // (first: the lights below are worked out in the camera's own space)
    U.uTime.value = time;
    // the light of the hour; the lamps come on as the day goes
    U.uSky.value.fromArray(look.sky);
    U.uSun.value.fromArray(look.sun);
    sunLight.color.copy(SUN_TINT).multiply(sunTint.fromArray(look.sun));
    const lampsOn = 1 - smooth(-4, 4, look.height);
    U.uLamp.value.copy(LAMP).multiplyScalar(lampsOn * 0.6);                     // (at night the lab is lit by its lamps: pools of warm light, not a floodlit hall)
    U.uBooth.value.copy(BOOTH).multiplyScalar(0.32 + 0.68 * lampsOn);         // (by day the booth's lamps are a little less than the daylight around them)
    // the sky outside the glass: the baked sky's own colour and strength (lab_hall.py: 0.72, 0.82, 1.0 at 3.6), in the hour's light
    scene.background.setRGB(0.72 * 3.6 * look.sky[0], 0.82 * 3.6 * look.sky[1], 1.0 * 3.6 * look.sky[2]).multiplyScalar(U.uExposure.value);
    scene.fog.color.setRGB(0.78 * look.sky[0] + 0.3 * U.uLamp.value.x, 0.8 * look.sky[1] + 0.24 * U.uLamp.value.y, 0.84 * look.sky[2] + 0.17 * U.uLamp.value.z).multiplyScalar(0.55 * U.uExposure.value);
    for (const m of built.values()) {
      const g = m.userData && m.userData.glow;
      if (!g) continue;
      // the lamps by day are only their diffusers in the daylight; at night they are lit
      if (/bulb|line light/.test(g.name)) m.color.copy(g.base).multiplyScalar(lampsOn * (/bulb/.test(g.name) ? 28 : 5.5)).addScalar(0.32 * (1 - lampsOn));
      else m.color.copy(g.base);
    }
    U.uKey.value.copy(keyWorld).transformDirection(camera.matrixWorldInverse);
    // how bright the picture is: by day a little over, as the Blender stills were; the hall develops out of the full stop
    const base = Math.pow(2, 0.05 + 1.05 * look.day);           // (2^1.1 by day, as the Blender stills; near 1 at night)
    U.uExposure.value = base;

    // the line: it stands while the arms work, then moves every Inkling on one place
    if (!still) lineTime += dt;
    const c = lineTime % (DWELL + MOVE), moving = c >= DWELL, k = Math.floor(lineTime / (DWELL + MOVE));
    const shift = moving ? PITCH * jerkless((c - DWELL) / MOVE) : 0;
    if (cycle.k !== k) {                                       // a new cycle: each Inkling now stands one place on
      if (cycle.k !== undefined) for (const it of items) it.home += PITCH;
      cycle.k = k;
      // one leaves the hall at the end of the line, and a new frame comes in at its head
      for (let i = items.length - 1; i >= 0; i--) if (items[i].home > GONE) { lineGroup.remove(items[i].obj); items.splice(i, 1); }
      while (items.length && items[0].home > FIRST - PITCH + 0.01) {
        const it = { home: items[0].home - PITCH, x: 0, n: items[0].n - 1, stage: 0, colour: COLOURS[painted % 4], obj: null };
        it.x = it.home;
        dress(it);
        items.unshift(it);
      }
    }
    for (const it of items) {
      const x = it.home + shift;
      // inside a housing it becomes what that housing makes of it
      if (it.stage === 0 && it.x < FIT && x >= FIT) { it.x = x; it.stage = 1; dress(it); }
      else if (it.stage === 2 && it.x < SCREEN && x >= SCREEN) { it.x = x; it.stage = 3; dress(it); }
      it.x = x;
      it.obj.visible = x > -0.62 && x < GONE;            // (in and out of sight inside the housings at either end of the line)
      place(it);
    }
    if (beltMap) {
      beltMap.offset.x = -(k * PITCH + shift) / beltTile;
      if (beltMesh.material.normalMap) beltMesh.material.normalMap.offset.x = beltMap.offset.x;      // (its relief slides with its colour)
    }
    // contact shadows
    const M = scratchM;
    items.forEach((it, i) => { M.makeTranslation(it.x, BELT + 0.0015, 0); shadows.setMatrixAt(i, M); });
    benchBlobs.forEach((m, k) => shadows.setMatrixAt(items.length + k, m));
    shadows.count = items.length + benchBlobs.length;
    shadows.instanceMatrix.needsUpdate = true;

    // the arms: each runs its program while the line stands, and waits at home while it moves
    let arcOn = 0;
    const painting = items.find(it => Math.abs(it.home - PAINT_AT) < 0.05 && it.stage === 1);
    for (const r of robots) {
      const at = c;                                            // (the program's own clock: the last move home may run into the belt's move; nothing burns or sprays then)
      let aim = r.home_, on = 0;
      if (!still) {
        let prev = r.home_;
        for (const step of r.program) {
          if (at < step.t0) { aim = prev; break; }
          if (at <= step.t1) {
            const t = (at - step.t0) / (step.t1 - step.t0);
            if (step.kind === 'travel') aim = r.aimV.copy(lifted(prev, step.to, t, 0.06));
            else {
              // along the seam (or the pass) at an even speed, easing in and out over its first and last few per cent
              const e = t < 0.08 ? 0.5 * t * t / 0.08 : t > 0.92 ? 1 - 0.5 * (1 - t) * (1 - t) / 0.08 - 0.08 : t - 0.04;
              aim = r.aimV.copy(step.from).lerp(step.to, clamp01(e / 0.92));
              if (step.kind === 'weld') { aim.x += Math.sin(at * 2 * Math.PI * 3.2) * 0.0025; on = moving ? 0 : 1; }
              else { on = moving ? 0 : 2; r.pass = step.pass; r.passT = t; }
            }
            break;
          }
          prev = step.to;
          aim = prev;
        }
      }
      r.on = on;
      r.tipAt.lerp(aim, 1 - Math.exp(-dt * 40));             // (a servo's last few millimetres)
      solve(r, r.tipAt);
      r.root.updateMatrixWorld(true);
      r.cable();
      if (on === 1) {
        r.tip.getWorldPosition(arcAt);
        const flick = 0.65 + 0.35 * hash(Math.floor(time * 31) + r.base.z) + 0.25 * Math.sin(time * 97);
        arcOn = Math.max(arcOn, flick);
        const away = tmp.copy(arcAt).sub(r.base).setY(0).normalize();
        const burst = hash(Math.floor(time * 7) + r.base.x) > 0.8 ? 3 : 1;
        if (!still) emit(arcAt, away, Math.round((90 + 160 * burst) * dt * (0.6 + Math.random())));
        // where the torch is, the bead: a glowing spot on the frame it is welding (one every few millimetres)
        const welded = items.find(it => Math.abs(it.x - WELD_AT) < 0.05 && it.stage === 0);
        if (welded && !still && (!r.lastBead || r.lastBead.distanceTo(arcAt) > 0.004)) {
          beads.push({ item: welded, off: arcAt.clone().sub(welded.obj.position).add(tmp.copy(away).multiplyScalar(-0.006)), born: time });
          r.lastBead = arcAt.clone();
        }
        if (!still && Math.random() < dt * 7) puff(arcAt);
        U.uArcView.value.copy(arcAt).applyMatrix4(camera.matrixWorldInverse);
      }
      if (on === 2 && painting && !still) {
        r.tip.getWorldPosition(arcAt);
        const dir = tmp.set(1, 0, 0).transformDirection(r.tip.matrixWorld);
        spray(arcAt, dir, Math.round(170 * dt * (0.6 + Math.random() * 0.8)));
      }
    }
    // the arc's light on the hall (its baked green channel) and on the parts that move
    U.uArc.value.copy(ARC).multiplyScalar(arcOn * (1.1 + 1.6 * lampsOn));
    U.uArcOn.value = arcOn * 0.18;
    arcs.forEach((s, i) => {
      const r = torches[i];
      s.visible = r.on === 1;
      if (s.visible) { r.tip.getWorldPosition(s.position); s.scale.setScalar(0.035 + 0.03 * Math.random()); s.material.color.setRGB(14, 15, 18).multiplyScalar(0.7 + 0.3 * Math.random()); }
    });
    // the case in the booth takes its colour from the top down, pass by pass
    if (painting) {
      const painter = robots.find(r => r.tool === 'gun');
      const shell = painting.obj.children.find(m => /^primer/.test(m.material.name || ''));
      if (!painting.colour || !painting.latched) { painting.colour = nextColour || COLOURS[painted % 4]; painting.latched = true; nextColour = null; }
      const colour = painting.colour;                        // (chosen when this case started through the booth: a swatch pressed now is for the next)
      if (shell) {
        if (!shell.userData.spray) {
          shell.userData.spray = true;
          const was = shell.material;                       // (a clone's user data is copied through JSON, colours and all: the uniforms come from the original)
          shell.material = was.clone();
          shell.material.userData.own = { ...was.userData.own, uFrom: { value: new THREE.Color('#CBCAC4') }, uTo: { value: new THREE.Color(colour) }, uFront: { value: 9 }, uSpray: { value: 1 } };
          moverPatch(shell.material, probes[1].night);
        }
        // (only ever further down: between passes the gun is off, and what is painted stays painted)
        painting.done = Math.max(painting.done || 0, painter && painter.on === 2 ? (painter.pass + painter.passT) / 3 : 0);
        shell.material.userData.own.uFront.value = BELT + 0.4 - painting.done * 0.44;
      }
      mistMat.uniforms.uColour.value.set(colour);
      if (moving && painting.stage === 1) { painting.stage = 2; painted++; dress(painting); }
    }
    stepSparks(still ? 0 : dt);
    stepMist(still ? 0 : dt);
    stepWeld(still ? 0 : dt, time);
    smokeMat.uniforms.uLight.value.fromArray(look.sky).multiplyScalar(0.8).add(U.uLamp.value);

    // the machine on the table, put together or taken apart: the frame goes in first, then the tube, the glass and
    // the knobs, each lifted clear of the mat on its way; once it is whole its screen switches on, warm-up line first
    if (parts.length) {
      assembled += (assembleGoal - assembled) * (1 - Math.exp(-dt * 1.6));
      if (frameHome) {
        const t = jerkless(assembled * 1.6);
        openedChassis.position.lerpVectors(frameAway.p, frameHome.p, t);
        openedChassis.position.y += 0.1 * Math.sin(Math.PI * t);
        openedChassis.quaternion.slerpQuaternions(frameAway.q, frameHome.q, t);
        openedChassis.scale.setScalar(1 - 0.14 * t);
      }
      if (openedTube && !powered && makeScreen && assembled > 0.985) powered = makeScreen(openedTube);
      if (openedTube && powered) {
        const whole = assembleGoal > 0.5 && assembled > 0.985;
        powerOn = whole ? Math.min(1, powerOn + dt / 1.3) : 0;
        openedTube.material = powerOn > 0 ? powered : unpowered;
        powered.uniforms.uOn.value = powerOn;
      }
      parts.forEach((o, i) => {
        const t = jerkless((assembled * 1.35 - 0.25 - i * 0.06) / 0.75);
        const u = o.userData;
        o.position.lerpVectors(u.ap, u.hp, t);
        o.position.y += 0.12 * Math.sin(Math.PI * t);         // lifted clear of the mat on its way
        o.quaternion.slerpQuaternions(u.aq, u.hq, t);
      });
    }

    dust.material.uniforms.uCentre.value.copy(camera.position);
    dust.material.uniforms.uTime.value = still ? 0 : time;
    dust.material.uniforms.uSunCol.value.fromArray(look.sun).multiplyScalar(U.uExposure.value);
    sunShadows(look.sun[0] + look.sun[1] + look.sun[2] > 0.003, everyShadow);      // (last: everything has moved to where it is drawn)
  }

  // ---------- size ----------
  function resize(w, h) { view.aspect = w / h; }

  return {
    scene, camera, panels, update, resize, view, data, benches,
    stations: stations.map(s => s.focus),
    focus: () => view.focus,
    exposure: () => U.uExposure.value,
    assemble(on = assembleGoal < 0.5) { assembleGoal = on ? 1 : 0; return on; },
    /** The camera through the page: { pos, quat, proj, focus } each frame, or null to walk. */
    drive(d) { drive = d; },
    /** Where the push through the page ends and which way it goes: the walk's first stretch starts there. */
    entry(end, dir, speed = 0) {
      entrySpeed = speed;
      entryDir.copy(dir);
      if (entryAt && entryAt.distanceToSquared(end) < 1e-8) return;
      entryAt = end.clone();
      buildWalk([end.clone(), end.clone().addScaledVector(dir, 0.6), ...WALK.slice(1).map(p => B2T(...p))], 1);
    },
    /** The projection the walk starts with past the page (its walking lens), with the given near and far planes:
     *  the dive's lens becomes this one on the way in, so the lens never widens after the page (it would read as a pull back). */
    entryProj(out, near, far) { lensCam.near = near; lensCam.far = far; lensTo(lensCam, WALKING_LENS); return out.copy(lensCam.projectionMatrix); },
    /** The way in's lens: `roomProj` = the room camera's (near plane already scaled into the lab), `dCut` = how far the
     *  first stop's subject is from the camera where the dive starts; `d` = how far it is now. Writes into `out`. */
    lensOnWayIn(out, roomProj, dCut, d) {
      lensIn.from.copy(roomProj);
      lensCam.near = camera.near; lensCam.far = camera.far; lensTo(lensCam, STATIONS[0].lens); lensIn.to.copy(lensCam.projectionMatrix);
      lensIn.dCut = Math.max(dCut, lensIn.dStop * 1.05);
      const ratio = lensIn.from.elements[5] / lensIn.to.elements[5];           // (how much wider the stop's lens is, as tangents)
      const beta = Math.log(ratio) / Math.log(lensIn.dCut / lensIn.dStop);      // (under 1, as it is here, the subject grows all the way; exact, so the lens lands on the stop's)
      lensIn.beta = Number.isFinite(beta) && beta > 0 ? beta : 1;
      lensIn.ready = true;
      return inLens(out, d);
    },
    /** The first stop: where the camera stands, and what it looks at. */
    firstStop: () => ({ pos: B2T(...WALK[1]), look: B2T(...STATIONS[0].look) }),
    /** The page the machine taken apart shows once it is whole: a tube material of the room's (its uniforms are
     *  shared, so the page is the live one; only its switching on is its own). */
    screen(make) { makeScreen = make; },
    paint(hex) { nextColour = hex; },
    benchOn,
    /** Everything the hall draws, handed to the graphics card ahead of time, so walking in never waits. */
    async warm(target = null) {
      const list = [];
      scene.traverse(o => { if (o.material) for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'lightMap', 'envMap', 'emissiveMap']) if (m[k] && !list.includes(m[k])) list.push(m[k]); });
      for (const l of Object.values(lights)) for (const t of [l.a, l.b, l.c, l.d]) if (!list.includes(t)) list.push(t);
      // (handed over a few at a time: at most about 5 ms of uploading in a frame, so the room keeps its pace meanwhile)
      for (let i = 0; i < list.length;) {
        const until = performance.now() + 5;
        do renderer.initTexture(list[i++]); while (i < list.length && performance.now() < until);
        await new Promise(r => requestAnimationFrame(r));
      }
      walk(1, 0);
      renderer.setRenderTarget(target);                     // (built for where it is drawn: three keeps one program per kind of target)
      const compiling = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      try { await compiling; } catch (e) { /* the first draw builds what is left */ }
    },
  };
}

// ---------- small helpers ----------
async function unpack(buf) {
  const b = new Uint8Array(buf);
  if (b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

let dot = null;
function softDot() {
  if (dot) return dot;
  const n = 64, c = Object.assign(document.createElement('canvas'), { width: n, height: n }), g = c.getContext('2d');
  const r = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, n, n);
  dot = new THREE.CanvasTexture(c);
  return dot;
}

/** Join several geometries (each with its own matrix) into one: positions, normals and uvs. */
function merge(list) {
  let nv = 0, ni = 0;
  for (const { g } of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const nm = new THREE.Matrix3(), v = new THREE.Vector3();
  let ov = 0, oi = 0;
  for (const { g, m } of list) {
    nm.getNormalMatrix(m);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m); pos.set([v.x, v.y, v.z], (ov + i) * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], (ov + i) * 3);
      if (u) uv.set([u.getX(i), u.getY(i)], (ov + i) * 2);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi + i] = g.index.getX(i) + ov;
    else for (let i = 0; i < p.count; i++) idx[oi + i] = ov + i;
    ov += p.count; oi += g.index ? g.index.count : p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}
