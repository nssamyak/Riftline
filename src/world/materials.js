// Shared material factory + shader patches (wind/water sway, underwater caustics).
import * as THREE from 'three';
import { REALMS } from './realms.js';
import { makeRoadTextures } from './textures.js';

export const U = {
  time: { value: 0 },
  caustics: { value: 0 },
  swaySpeed: { value: 1 },
  causticColor: { value: new THREE.Color(0.45, 0.95, 1.0) },
};

const CAUSTIC_GLSL = /* glsl */`
uniform float uCaustics;
uniform vec3 uCausticColor;
varying vec3 vWPos;
float causticPattern(vec2 p, float time) {
  vec2 i = p; float c = 1.0; float inten = 0.005;
  for (int n = 0; n < 4; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 4.0; c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 2.0);
}
`;

/** Adds aSway vertex displacement and/or caustics to a built-in material. */
export function patch(mat, { sway = false, caustics = false, key = '' } = {}) {
  if (!sway && !caustics) return mat;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = U.time;
    shader.uniforms.uSwaySpeed = U.swaySpeed;
    shader.uniforms.uCaustics = U.caustics;
    shader.uniforms.uCausticColor = U.causticColor;
    let vs = shader.vertexShader;
    vs = 'uniform float uTime;\nuniform float uSwaySpeed;\n' + (sway ? 'attribute float aSway;\n' : '') + (caustics ? 'varying vec3 vWPos;\n' : '') + vs;
    if (sway) {
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 swp = modelMatrix * vec4(transformed, 1.0);
          float ph = swp.x * 0.07 + swp.z * 0.05;
          float tt = uTime * uSwaySpeed;
          transformed.x += (sin(tt * 1.4 + ph) + 0.35 * sin(tt * 3.1 + ph * 2.0)) * aSway;
          transformed.z += cos(tt * 1.1 + ph * 1.3) * aSway * 0.7;
        }`);
    }
    if (caustics) {
      vs = vs.replace('#include <project_vertex>', `#include <project_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    }
    shader.vertexShader = vs;
    if (caustics) {
      let fs = shader.fragmentShader;
      fs = 'uniform float uTime;\n' + CAUSTIC_GLSL + fs;
      fs = fs.replace('#include <opaque_fragment>', `#include <opaque_fragment>
        if (uCaustics > 0.001) {
          vec2 cp = mod(vWPos.xz * 0.16, 6.2831853) - 250.0;
          float cst = causticPattern(cp, uTime * 0.55);
          gl_FragColor.rgb += uCausticColor * cst * uCaustics * 0.55 * (0.4 + 0.6 * diffuseColor.rgb);
        }`);
      shader.fragmentShader = fs;
    }
  };
  mat.customProgramCacheKey = () => `p${sway ? 1 : 0}${caustics ? 1 : 0}${key}`;
  return mat;
}

const cache = new Map();
function get(key, make) { let m = cache.get(key); if (!m) { m = make(); cache.set(key, m); } return m; }

export const Mats = {
  anisotropy: 8,
  road(ri) {
    return get('road' + ri, () => {
      const r = REALMS[ri];
      const tex = makeRoadTextures(r.road.tex, this.anisotropy);
      const m = new THREE.MeshStandardMaterial({
        map: tex.map, roughness: r.road.roughness, metalness: r.road.metalness,
        roughnessMap: tex.roughnessMap || null,
      });
      if (tex.emissiveMap) { m.emissiveMap = tex.emissiveMap; m.emissive = new THREE.Color(r.id === 'ash' ? 2.2 : 1.6, r.id === 'ash' ? 2.2 : 1.6, r.id === 'ash' ? 2.2 : 1.6); }
      return patch(m, { caustics: !!REALMS[ri].caustics, key: 'road' });
    });
  },
  /** The same road, faceted, for stretches that have heaved and cracked (see World._roughRoad). */
  roadRough(ri) {
    return get('roadRough' + ri, () => {
      const base = this.road(ri);
      const m = new THREE.MeshStandardMaterial({ map: base.map, roughnessMap: base.roughnessMap, roughness: base.roughness, metalness: base.metalness, flatShading: true, vertexColors: true });
      if (base.emissiveMap) { m.emissiveMap = base.emissiveMap; m.emissive = base.emissive.clone(); }
      return patch(m, { caustics: !!REALMS[ri].caustics, key: 'roadR' });
    });
  },
  /** What shows through the cracks of a broken road: molten rock, the light of the rift, or black lake water. */
  fissure(kind) {
    const col = { lava: [2.5, 0.62, 0.07], rift: [1.5, 0.22, 1.9], water: [0.012, 0.05, 0.085] }[kind];
    return get('fissure' + kind, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(col[0], col[1], col[2]) }));
  },
  /** Lake ice: pale, glassy floes (see World._roughRoad). */
  lakeIce() {
    return get('lakeIce', () => new THREE.MeshStandardMaterial({ color: 0xc4e6f6, roughness: 0.16, metalness: 0.12, flatShading: true, vertexColors: true }));
  },
  /** Molten rock: slow glowing currents under drifting plates of dark crust. */
  lava() {
    return get('lava', () => new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uFog: { value: new THREE.Color(0x58291b) } },
      vertexShader: `varying vec3 vW; varying float vDist;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uFog; varying vec3 vW; varying float vDist;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * n(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
        void main(){
          vec2 p = vW.xz * 0.03;
          float a = fbm(p + vec2(uTime * 0.012, -uTime * 0.009));
          float b = fbm(p * 2.6 - vec2(uTime * 0.02, uTime * 0.014) + a * 1.5);
          float crust = smoothstep(0.44, 0.6, b);
          vec3 hot = mix(vec3(2.4, 0.42, 0.04), vec3(3.2, 1.7, 0.35), smoothstep(0.25, 0.75, a));
          vec3 col = mix(hot, vec3(0.06, 0.02, 0.012), crust * 0.94);
          gl_FragColor = vec4(mix(col, uFog, smoothstep(140.0, 430.0, vDist)), 1.0);
        }`,
    }));
  },
  terrain(ri) {
    return get('terrain' + ri, () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 }), { caustics: !!REALMS[ri].caustics, key: 'ter' }));
  },
  props(ri) {
    return get('props' + ri, () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.82, metalness: ri === 5 ? 0.35 : 0.02 }), { sway: true, caustics: !!REALMS[ri].caustics, key: 'prop' }));
  },
  glow() {
    return get('glow', () => patch(new THREE.MeshBasicMaterial({ vertexColors: true }), { sway: true, key: 'glow' }));
  },
  lit() { // generic lit vertex color material without patches (entities)
    return get('lit', () => new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 }));
  },
  ice() { return get('ice', () => new THREE.MeshStandardMaterial({ color: 0xcfeaff, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); },
  puddle() { return get('puddle', () => new THREE.MeshStandardMaterial({ color: 0x1a2024, roughness: 0.02, metalness: 0.3, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); },
  sand() { return get('sand', () => new THREE.MeshStandardMaterial({ color: 0xe0a662, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); },
  /** The sea realm's current: streaks of light streaming down the inside of a see-through sleeve. */
  current() {
    return get('current', () => new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uColor: { value: new THREE.Color(0.35, 1.0, 0.9) } },
      vertexShader: `varying vec2 vUv; varying float vDist;
        void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv; varying float vDist;
        float h(vec2 p){ p.x = mod(p.x, 28.0); return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          // long streaks running with the flow (v counts 16 m steps along the tube, u goes once around it)
          vec2 p = vec2(vUv.x * 28.0, vUv.y * 0.9 - uTime * 1.5);
          float streak = smoothstep(0.55, 0.9, n(p)) * (0.55 + 0.45 * n(vec2(p.x * 2.0, p.y * 5.0)));
          float pulse = 0.5 + 0.5 * sin(vUv.y * 1.5708 - uTime * 3.2);
          float a = streak * (0.55 + 0.6 * pulse) + 0.035;
          a *= smoothstep(3.0, 14.0, vDist) * (1.0 - smoothstep(110.0, 185.0, vDist));
          gl_FragColor = vec4(uColor * a, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
  },
  pad() {
    return get('pad', () => new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uColor: { value: new THREE.Color(1, 0.6, 0.15) } },
      vertexShader: `varying vec2 vUv; varying vec3 vCol; attribute vec3 color; void main(){ vUv = uv; vCol = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vCol;
        void main(){
          float y = fract(vUv.y * 3.0 - uTime * 2.2);
          float x = abs(vUv.x - 0.5) * 2.0;
          float chev = smoothstep(0.08, 0.0, abs(y - (0.35 + x * 0.35)) - 0.06);
          float edge = smoothstep(0.92, 1.0, x) + smoothstep(0.05, 0.0, vUv.y) + smoothstep(0.95, 1.0, vUv.y);
          float a = chev * (1.0 - x * 0.3) + edge * 0.5 + 0.12;
          gl_FragColor = vec4(vCol * a * 2.2, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    }));
  },
  waterfall() {
    return get('waterfall', () => new THREE.ShaderMaterial({
      uniforms: { uTime: U.time },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec2 p = vec2(vUv.x * 9.0, vUv.y * 3.0 + uTime * 3.2);
          float s = n(p) * 0.6 + n(p * 2.3 + 7.0) * 0.4;
          float edge = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.85, vUv.x);
          float a = (0.45 + s * 0.55) * edge;
          gl_FragColor = vec4(vec3(0.85, 0.93, 1.0) * (0.9 + s * 0.6), a * 0.85);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
  },
  shaft() {
    return get('shaft', () => new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uColor: { value: new THREE.Color(1, 0.95, 0.8) }, uStrength: { value: 0.0 } },
      vertexShader: `attribute float aAlpha; varying float vA; varying vec2 vUv; varying float vDist;
        void main(){ vA = aAlpha; vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; uniform float uStrength; uniform float uTime; varying float vA; varying vec2 vUv; varying float vDist;
        void main(){
          float edge = sin(vUv.x * 3.14159);
          float flick = 0.8 + 0.2 * sin(uTime * 0.7 + vUv.x * 4.0);
          float fade = smoothstep(4.0, 30.0, vDist) * smoothstep(320.0, 120.0, vDist);
          gl_FragColor = vec4(uColor * vA * edge * edge * flick * fade * uStrength, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    }));
  },
};

export function setRealmUniforms(realm, blend = 1) {
  U.caustics.value = (realm.caustics || 0) * blend;
  U.swaySpeed.value = realm.id === 'sea' ? 0.45 : realm.id === 'ghats' ? 1.5 : 1.0;
  Mats.shaft().uniforms.uStrength.value = realm.shafts ? (realm.id === 'sea' ? 0.22 : 0.14) : 0;
  Mats.shaft().uniforms.uColor.value.set(realm.id === 'sea' ? 0x8ff4ff : 0xfff0c8);
  Mats.pad().uniforms.uColor.value.set(realm.accentHex);
}
