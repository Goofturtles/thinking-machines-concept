// The air in the lab: sunbeams through the windows and the roof glass, and the dust that drifts in them.
//
// Where the sun reaches inside the hall is worked out from the hall's own openings (blender/lab_hall.py builds
// them; these numbers are the same): a point is in sunlight if, looking from it back toward the sun, the eye
// passes through the band of windows in the right-hand wall or through the glazing in a step of the sawtooth roof,
// and not through a mullion or a transom. The beams are the light that the dust in the air throws toward the eye
// along each view ray, up to whatever surface that ray meets (the scene's depth): a few dozen steps per pixel,
// jittered, with the forward glow a real beam has when one looks toward the sun. The motes sparkle only where they
// float in a beam. Both dim with the same passing cloud as the baked sunlight (hall.js), so the room stays one light.

import * as THREE from '../vendor/three187/build/three.module.js';
import { Effect, EffectAttribute, BlendFunction } from '../vendor/postprocessing639/build/index.js';

// GLSL shared by the beams and the motes: is point p (three.js axes, metres) in sunlight? `uSunDir` is the way the light travels.
export const SUN_GLSL = /* glsl */`
uniform vec3 uSunDir;
// the band of windows in the right-hand wall: the wall's inner face at z = 5.5 and its outer face at z = 5.9, open
// from y = 2.3 to 3.7, with mullions every 1.5 m (from x = -2.25) and a transom across the middle
float sideWindow(vec3 p) {
  float t0 = (5.5 - p.z) / -uSunDir.z, t1 = (5.9 - p.z) / -uSunDir.z;
  if (t0 < 0.0) return 0.0;
  vec3 a = p - uSunDir * t0, b = p - uSunDir * t1, m = p - uSunDir * ((5.7 - p.z) / -uSunDir.z);
  float open = step(2.3, a.y) * step(a.y, 3.7) * step(2.3, b.y) * step(b.y, 3.7) * step(-3.0, m.x) * step(m.x, 21.0);
  float cell = mod(m.x + 2.25 + 0.75, 1.5) - 0.75;                      // distance from the nearest mullion
  float bars = smoothstep(0.035, 0.05, abs(cell)) * smoothstep(0.025, 0.04, abs(m.y - 3.0));
  return open * bars;
}
// the glazing in each step of the roof: vertical, at x = 0, 3, ... 18, from y = 4.25 to 5.85, across the hall;
// mullions every 1.25 m across and a transom at 5.05
float roofGlass(vec3 p) {
  float xh = floor(p.x / 3.0) * 3.0;
  if (xh < 0.0 || xh > 18.0) return 0.0;
  float t = (p.x - xh) / uSunDir.x;
  vec3 q = p - uSunDir * t;
  float open = step(4.25, q.y) * step(q.y, 5.85) * step(-5.5, q.z) * step(q.z, 5.5);
  float cell = mod(q.z + 4.25 + 0.625, 1.25) - 0.625;
  float bars = smoothstep(0.022, 0.035, abs(cell)) * smoothstep(0.02, 0.035, abs(q.y - 5.05));
  return open * bars;
}
float sunAt(vec3 p) { return min(1.0, sideWindow(p) + roofGlass(p)); }
float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
`;

const SHAFTS = /* glsl */`
uniform mat4 uInvProj, uCamWorld;
uniform vec3 uCamPos, uSunCol;
uniform float uDensity, uTime, uSteps, uCloudOn;
${SUN_GLSL}
float hh2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hh2(i), hh2(i + vec2(1, 0)), f.x), mix(hh2(i + vec2(0, 1)), hh2(i + vec2(1, 1)), f.x), f.y); }
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 v = uInvProj * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec3 world = (uCamWorld * vec4(v.xyz / v.w, 1.0)).xyz;
  vec3 ray = world - uCamPos;
  float far = min(length(ray), 26.0);
  vec3 dir = normalize(ray);
  // forward scattering (Henyey-Greenstein, g = 0.55): a beam glows when one looks toward the sun along it
  float c = dot(uSunDir, -dir), g = 0.55;
  float phase = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.25 + 0.06;
  float stepLen = far / uSteps, jitter = hh2(gl_FragCoord.xy + fract(uTime * 7.31) * 61.0);
  float light = 0.0;
  for (int i = 0; i < 40; i++) {
    if (float(i) >= uSteps) break;
    vec3 p = uCamPos + dir * (float(i) + jitter) * stepLen;
    float s = sunAt(p);
    if (s > 0.0) {
      float swirl = n3(p * 1.7 + vec3(uTime * 0.05, uTime * 0.016, uTime * 0.03)) * n3(p * 0.45 - vec3(0.0, uTime * 0.01, 0.0));
      float dust = 0.2 + 1.6 * swirl * swirl;                 // (dust hangs in drifting skeins, not an even fog)
      light += s * dust;
    }
  }
  // the same slow cloud that crosses the baked sunlight
  float cl = vn2(uCamPos.xz * 0.07 + vec2(uTime * 0.018, uTime * 0.007)) * 0.65 + vn2(uCamPos.xz * 0.19 - vec2(uTime * 0.026, 0.0)) * 0.35;
  float cloud = mix(1.0, mix(0.5, 1.0, smoothstep(0.32, 0.66, cl)), uCloudOn);
  outputColor = vec4(inputColor.rgb + uSunCol * light * stepLen * uDensity * phase * cloud, inputColor.a);
}
`;

/** The sunbeams, as a postprocessing effect: put it first in the lab's EffectPass. */
export class Shafts extends Effect {
  constructor(camera, { sunDir, steps = 24, still = false } = {}) {
    super('Shafts', SHAFTS, {
      attributes: EffectAttribute.DEPTH,
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([
        ['uInvProj', new THREE.Uniform(new THREE.Matrix4())], ['uCamWorld', new THREE.Uniform(new THREE.Matrix4())], ['uCamPos', new THREE.Uniform(new THREE.Vector3())],
        ['uSunDir', new THREE.Uniform(new THREE.Vector3().fromArray(sunDir).normalize())], ['uSunCol', new THREE.Uniform(new THREE.Vector3(1, 0.96, 0.9))],
        ['uDensity', new THREE.Uniform(0.03)], ['uTime', new THREE.Uniform(0)], ['uSteps', new THREE.Uniform(steps)], ['uCloudOn', new THREE.Uniform(still ? 0 : 1)],
      ]),
    });
    this.view = camera;
  }
  /** The light now: `sun` = the sun's colour and strength (look.sun times the picture's exposure), `time` in seconds. */
  set(sun, time, density) {
    this.uniforms.get('uSunCol').value.copy(sun);
    this.uniforms.get('uTime').value = time;
    this.uniforms.get('uDensity').value = density;
  }
  update() {
    const c = this.view;
    this.uniforms.get('uInvProj').value.copy(c.projectionMatrixInverse);
    this.uniforms.get('uCamWorld').value.copy(c.matrixWorld);
    c.getWorldPosition(this.uniforms.get('uCamPos').value);
  }
}

/** Dust motes: a few hundred specks in a box that travels with the camera, drifting; lit only where a beam is. */
export function motes(count, sunDir) {
  const g = new THREE.BufferGeometry(), seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: new THREE.Vector3().fromArray(sunDir).normalize() }, uSunCol: { value: new THREE.Vector3(1, 0.96, 0.9) },
      uCentre: { value: new THREE.Vector3() }, uTime: { value: 0 }, uScale: { value: 600 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 seed;
      uniform vec3 uCentre, uSunCol; uniform float uTime, uScale;
      varying vec3 vCol; varying float vA;
      ${SUN_GLSL}
      void main() {
        // each speck has a home in a 7 m box round the camera, wraps as the camera walks, and drifts on slow currents
        vec3 box = vec3(7.0, 3.2, 7.0);
        vec3 home = seed.xyz * box + vec3(uTime * 0.012, sin(uTime * 0.1 + seed.w * 6.28) * 0.06, uTime * 0.008);
        home += 0.05 * vec3(sin(uTime * 0.37 + seed.w * 40.0), sin(uTime * 0.29 + seed.x * 31.0), sin(uTime * 0.41 + seed.y * 23.0));
        vec3 p = uCentre - box * 0.5 + mod(home - (uCentre - box * 0.5), box);
        p.y = clamp(p.y, 0.3, 4.0);
        float lit = sunAt(p);
        vec4 view = modelViewMatrix * vec4(p, 1.0);
        float twinkle = 0.55 + 0.45 * sin(uTime * (1.3 + seed.w * 2.0) + seed.x * 20.0);
        vCol = uSunCol * lit * twinkle * mix(0.5, 1.4, seed.w);
        vA = lit;
        gl_PointSize = clamp(uScale * mix(0.0016, 0.0032, seed.w) / -view.z, 1.0, 6.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vCol; varying float vA;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        float r = dot(q, q);
        if (r > 1.0 || vA <= 0.0) discard;
        gl_FragColor = vec4(vCol * exp(-r * 3.0) * 2.2, 1.0);
      }`,
  });
  const points = new THREE.Points(g, m);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return points;
}

// A light grade after the tone curve, as a colourist would give a film: the shadows a breath cooler, the highlights
// a breath warmer, and a little more density in the mid-tones. `amount` 0 leaves the picture exactly as it is.
const GRADE = /* glsl */`
uniform float uAmount;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 cool = vec3(-0.012, 0.004, 0.018), warm = vec3(0.022, 0.008, -0.016);
  vec3 g = c + cool * (1.0 - smoothstep(0.0, 0.45, l)) + warm * smoothstep(0.45, 1.0, l);
  g = mix(vec3(l), g, 1.06);                                   // (a touch richer)
  g = g + (g - 0.5) * 0.11 * (1.0 - abs(2.0 * l - 1.0));       // (more contrast through the middle: the room reads in depth, as a photograph of it would)
  outputColor = vec4(mix(c, clamp(g, 0.0, 1.0), uAmount), inputColor.a);
}
`;
export class Grade extends Effect {
  constructor(amount = 1) {
    super('Grade', GRADE, { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['uAmount', new THREE.Uniform(amount)]]) });
  }
}
