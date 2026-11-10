// Ambient particle layers that wrap around the camera (zero CPU per particle).
import * as THREE from 'three';
import { damp } from '../core/rng.js';

const COMMON = /* glsl */`
uniform float uTime, uAlpha, uScale;
uniform vec3 uCamMod, uBox, uCarVel;
attribute vec4 aRand;
vec3 wrapPos(vec3 p) { return mod(p - uCamMod, uBox) - uBox * 0.5; }
float edgeFade(vec3 l) { vec3 e = smoothstep(uBox * 0.5, uBox * 0.32, abs(l)); return e.x * e.y * e.z; }
`;

const LAYERS = {
  rain: { count: 3200, box: [70, 44, 70], lines: true, color: [0.62, 0.7, 0.8], alpha: 0.42, motion: 'vec3(1.5, -34.0 - aRand.x * 8.0, 0.8) * uTime', streak: 0.05, fall: [1.5, -38, 0.8] },
  snow: { count: 3600, box: [80, 40, 80], color: [1, 1, 1], alpha: 0.9, size: 0.13, motion: 'vec3(sin(uTime * 0.6 + aRand.x * 6.28) * 1.2 + uTime * 1.5, -uTime * (1.6 + aRand.y * 1.4), cos(uTime * 0.5 + aRand.z * 6.28) * 1.2)' },
  sand: { count: 2600, box: [80, 22, 80], color: [0.95, 0.72, 0.48], alpha: 0.55, size: 0.07, motion: 'vec3(uTime * (14.0 + aRand.x * 8.0), sin(uTime * 2.0 + aRand.y * 6.28) * 0.8 - uTime * 0.3, uTime * 3.0)', low: 6 },
  dust: { count: 900, box: [60, 20, 60], color: [1.0, 0.92, 0.8], alpha: 0.35, size: 0.05, motion: 'vec3(sin(uTime * 0.3 + aRand.x * 6.28), sin(uTime * 0.2 + aRand.y * 6.28) * 0.5, cos(uTime * 0.25 + aRand.z * 6.28))', additive: true },
  embers: { count: 1100, box: [70, 40, 70], color: [2.8, 1.0, 0.25], alpha: 1, size: 0.09, motion: 'vec3(sin(uTime * 0.7 + aRand.x * 6.28) * 2.0 + uTime * 1.0, uTime * (1.8 + aRand.y * 2.2), cos(uTime * 0.6 + aRand.z * 6.28) * 2.0)', additive: true, flicker: true },
  ash: { count: 1800, box: [70, 40, 70], color: [0.45, 0.42, 0.4], alpha: 0.7, size: 0.08, motion: 'vec3(sin(uTime * 0.5 + aRand.x * 6.28) * 1.5 + uTime * 0.8, -uTime * (0.7 + aRand.y), cos(uTime * 0.4 + aRand.z * 6.28) * 1.5)' },
  fireflies: { count: 380, box: [110, 14, 110], color: [1.6, 2.4, 0.5], alpha: 1, size: 0.14, motion: 'vec3(sin(uTime * 0.4 + aRand.x * 9.0) * 3.0, sin(uTime * 0.7 + aRand.y * 9.0) * 1.2, cos(uTime * 0.35 + aRand.z * 9.0) * 3.0)', additive: true, blink: true, low: 3 },
  pollen: { count: 900, box: [60, 24, 60], color: [1.2, 1.15, 0.9], alpha: 0.5, size: 0.05, motion: 'vec3(sin(uTime * 0.25 + aRand.x * 6.28) * 2.0 + uTime * 0.4, sin(uTime * 0.3 + aRand.y * 6.28), cos(uTime * 0.2 + aRand.z * 6.28) * 2.0)', additive: true },
  leaves: { count: 500, box: [70, 30, 70], color: [0.85, 0.48, 0.15], alpha: 0.9, size: 0.2, motion: 'vec3(sin(uTime * 1.3 + aRand.x * 6.28) * 1.5 + uTime * 0.8, -uTime * (1.2 + aRand.y), cos(uTime * 1.1 + aRand.z * 6.28) * 1.5)', tint: true },
  mist: { count: 140, box: [140, 16, 140], color: [0.82, 0.86, 0.88], alpha: 0.12, size: 22, motion: 'vec3(uTime * 0.8, sin(uTime * 0.1 + aRand.x * 6.0), uTime * 0.3)', soft: true, low: 4 },
  marine: { count: 2400, box: [60, 34, 60], color: [0.85, 0.95, 1.0], alpha: 0.55, size: 0.06, motion: 'vec3(sin(uTime * 0.2 + aRand.x * 6.28) * 0.6 + uTime * 0.3, -uTime * (0.3 + aRand.y * 0.4), cos(uTime * 0.2 + aRand.z * 6.28) * 0.6)' },
  bubbles: { count: 800, box: [50, 34, 50], color: [0.8, 1.0, 1.1], alpha: 0.6, size: 0.12, motion: 'vec3(sin(uTime * 2.0 + aRand.x * 6.28) * 0.3, uTime * (2.0 + aRand.y * 2.0), cos(uTime * 1.7 + aRand.z * 6.28) * 0.3)', ring: true },
  spacedust: { count: 2000, box: [160, 90, 160], lines: true, color: [0.75, 0.8, 1.2], alpha: 0.75, motion: 'vec3(0.0)', streak: 0.045, additive: true, speedLines: true },
  motes: { count: 700, box: [50, 18, 50], lines: true, color: [0.9, 0.95, 1.0], alpha: 0.16, motion: 'vec3(0.0)', streak: 0.03, additive: true, speedLines: true },
};

function makeLayer(key, def) {
  const n = def.count;
  const geo = new THREE.BufferGeometry();
  const verts = def.lines ? n * 2 : n;
  const pos = new Float32Array(verts * 3), rand = new Float32Array(verts * 4), end = new Float32Array(verts);
  for (let i = 0; i < n; i++) {
    const p = [Math.random() * def.box[0], Math.random() * (def.low ? def.low : def.box[1]) + (def.low ? def.box[1] * 0.5 - 3 : 0), Math.random() * def.box[2]];
    const r = [Math.random(), Math.random(), Math.random(), Math.random()];
    const copies = def.lines ? 2 : 1;
    for (let k = 0; k < copies; k++) {
      const v = i * copies + k;
      pos.set(p, v * 3); rand.set(r, v * 4); end[v] = k;
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRand', new THREE.BufferAttribute(rand, 4));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const uniforms = {
    uTime: { value: 0 }, uAlpha: { value: 0 }, uScale: { value: 600 },
    uCamMod: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...def.box) }, uCarVel: { value: new THREE.Vector3() },
    uColor: { value: new THREE.Color(...def.color) },
  };
  let vs, fs;
  if (def.lines) {
    const fall = def.fall ? `vec3(${def.fall.map((x) => x.toFixed(2)).join(',')})` : 'vec3(0.0)';
    vs = COMMON + `
      attribute float aEnd; uniform vec3 uColor; varying float vA;
      void main(){
        vec3 l = wrapPos(position + ${def.motion});
        vec3 rel = ${fall} - uCarVel;
        float sl = ${def.streak.toFixed(3)} * ${def.speedLines ? 'clamp(length(uCarVel) / 30.0, 0.2, 3.0)' : '1.0'};
        l -= rel * sl * aEnd;
        vA = edgeFade(l) * uAlpha * (0.4 + aRand.w * 0.6) * (1.0 - aEnd * 0.7);
        ${def.speedLines ? 'vA *= smoothstep(4.0, 18.0, length(uCarVel)) * smoothstep(1.5, 8.0, length(l));' : 'vA *= smoothstep(0.5, 3.0, length(l));'}
        gl_Position = projectionMatrix * modelViewMatrix * vec4(l, 1.0);
      }`;
    fs = `uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor ${def.additive ? '* vA, 1.0' : ', vA'}); }`;
  } else {
    vs = COMMON + `
      uniform vec3 uColor; varying float vA; varying vec3 vCol;
      void main(){
        vec3 mo = ${def.motion};
        vec3 l = wrapPos(position + mo);
        ${def.low ? 'l.y = position.y - uBox.y * 0.5 + mo.y;' : ''}
        vec4 mv = modelViewMatrix * vec4(l, 1.0);
        float size = ${def.size.toFixed(3)} * (0.6 + aRand.w * 0.8);
        gl_PointSize = clamp(size * uScale / max(-mv.z, 0.1), 0.0, ${def.soft ? '600.0' : '64.0'});
        vA = edgeFade(l) * uAlpha * smoothstep(0.3, 2.0, -mv.z);
        ${def.blink ? 'vA *= pow(max(0.0, sin(uTime * (1.0 + aRand.x * 2.0) + aRand.y * 40.0)), 3.0);' : ''}
        ${def.flicker ? 'vA *= 0.6 + 0.4 * sin(uTime * 12.0 + aRand.x * 50.0);' : ''}
        vCol = uColor;
        ${def.tint ? 'vCol = mix(uColor, vec3(0.5, 0.65, 0.2), aRand.z);' : ''}
        gl_Position = projectionMatrix * mv;
      }`;
    fs = `varying float vA; varying vec3 vCol;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float d = length(c);
        ${def.ring ? 'float a = smoothstep(0.5, 0.42, d) * (0.35 + smoothstep(0.25, 0.42, d) * 0.65); vec2 hl = c - vec2(-0.15, -0.15); a += smoothstep(0.12, 0.0, length(hl)) * 0.8;' : def.soft ? 'float a = smoothstep(0.5, 0.0, d); a *= a;' : 'float a = smoothstep(0.5, 0.15, d);'}
        ${def.additive ? 'gl_FragColor = vec4(vCol * a * vA, 1.0);' : 'gl_FragColor = vec4(vCol, a * vA);'}
      }`;
  }
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: vs, fragmentShader: fs,
    transparent: true, depthWrite: false,
    blending: def.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const obj = def.lines ? new THREE.LineSegments(geo, mat) : new THREE.Points(geo, mat);
  obj.frustumCulled = false;
  obj.renderOrder = 15;
  obj.visible = false;
  return { key, def, obj, uniforms, target: 0 };
}

export class Weather {
  constructor(scene) {
    this.layers = {};
    for (const k in LAYERS) {
      const L = makeLayer(k, LAYERS[k]);
      L.obj.layers.set(1);
      scene.add(L.obj);
      this.layers[k] = L;
    }
    this.extra = {}; // temporary boosts (sandstorm etc)
  }
  setScale(s) { for (const k in this.layers) this.layers[k].uniforms.uScale.value = s; }
  setRealm(realm, instant = false) {
    for (const k in this.layers) {
      const L = this.layers[k];
      L.target = (realm.weather[k] || 0);
      if (k === 'motes') L.target = realm.id === 'space' ? 0 : 1;
      if (instant) L.uniforms.uAlpha.value = L.target * L.def.alpha;
    }
  }
  setExtra(key, v) { this.extra[key] = v; }
  update(dt, t, camPos, carVel) {
    for (const k in this.layers) {
      const L = this.layers[k];
      const want = (L.target + (this.extra[k] || 0)) * L.def.alpha;
      L.uniforms.uAlpha.value = damp(L.uniforms.uAlpha.value, want, 1.2, dt);
      const vis = L.uniforms.uAlpha.value > 0.003;
      L.obj.visible = vis;
      if (!vis) continue;
      L.uniforms.uTime.value = t;
      const b = L.def.box;
      L.uniforms.uCamMod.value.set(((camPos.x % b[0]) + b[0]) % b[0], ((camPos.y % b[1]) + b[1]) % b[1], ((camPos.z % b[2]) + b[2]) % b[2]);
      L.uniforms.uCarVel.value.copy(carVel);
      L.obj.position.copy(camPos);
    }
  }
}
