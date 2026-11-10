// Atmosphere: sky dome, horizon silhouettes, planets, sun/hemisphere lights, fog and IBL — blended between realms.
import * as THREE from 'three';
import { REALMS } from './realms.js';
import { makeBackdropTexture, planetTexture } from './textures.js';
import { damp } from '../core/rng.js';

const SKY_VS = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const SKY_FS = /* glsl */`
uniform vec3 uTop, uHorizon, uBottom, uSun, uSunDir, uCloudCol, uNebA, uNebB;
uniform float uSunSize, uStars, uAurora, uNebula, uClouds, uRift, uTime, uFlash, uWater, uRiftPulse;
varying vec3 vDir;

float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise3(p); p *= 2.03; a *= 0.5; } return s; }
float fbm2(vec2 p) { return fbm3(vec3(p, 0.37)); }
float fbmLo(vec2 p) { vec3 q = vec3(p, 0.37); return 0.55 * noise3(q) + 0.3 * noise3(q * 2.03) + 0.15 * noise3(q * 4.1); }

void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  vec3 col = y >= 0.0 ? mix(uHorizon, uTop, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(uHorizon, uBottom, pow(clamp(-y * 2.5, 0.0, 1.0), 0.6));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSun * pow(sd, 6.0) * 0.22 * (1.0 - abs(y));

  // stars (two layers) with twinkle
  if (uStars > 0.0) {
    for (int L = 0; L < 2; L++) {
      float sc = L == 0 ? 160.0 : 320.0;
      vec3 p = d * sc; vec3 id = floor(p); vec3 f = fract(p) - 0.5;
      float h = hash3(id);
      vec3 o = vec3(hash3(id + 3.1), hash3(id + 7.7), hash3(id + 1.3)) - 0.5;
      float star = step(L == 0 ? 0.992 : 0.985, h) * smoothstep(0.16, 0.0, length(f - o * 0.6));
      float tw = 0.65 + 0.35 * sin(uTime * (2.0 + h * 5.0) + h * 40.0);
      vec3 sc3 = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash3(id + 9.0));
      col += sc3 * star * tw * uStars * (L == 0 ? 1.6 : 0.8) * smoothstep(-0.3, 0.15, y);
    }
  }
  // nebula
  if (uNebula > 0.0) {
    float n = fbm3(d * 2.2 + vec3(0.0, 0.0, uTime * 0.004));
    float n2 = fbm3(d * 4.5 + 3.0);
    float m = pow(max(n - 0.35, 0.0) * 2.2, 1.6);
    col += mix(uNebA, uNebB, n2) * m * uNebula * 1.6;
    col += uNebB * pow(max(fbm3(d * 9.0) - 0.5, 0.0), 2.0) * uNebula * 2.0;
  }
  // aurora curtains
  if (uAurora > 0.0 && y > 0.02) {
    float az = atan(d.x, -d.z);
    float acc = 0.0;
    vec3 ac = vec3(0.0);
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float base = 0.22 + fi * 0.09 + 0.06 * sin(az * 2.0 + uTime * 0.05 + fi * 2.0) + 0.05 * fbm2(vec2(az * 1.5 + fi, uTime * 0.03));
      float band = smoothstep(base - 0.02, base + 0.01, y) * smoothstep(base + 0.28, base + 0.02, y);
      float rays = 0.45 + 0.55 * pow(noise3(vec3(az * 26.0 + fbm2(vec2(az * 3.0, uTime * 0.1)) * 6.0, uTime * 0.25, fi)), 2.0);
      float a = band * rays;
      acc += a;
      ac += mix(vec3(0.15, 1.0, 0.55), vec3(0.75, 0.25, 1.0), clamp((y - base) * 3.5, 0.0, 1.0)) * a;
    }
    col += ac * uAurora * 0.75;
  }
  // clouds
  if (uClouds > 0.0 && y > -0.02) {
    vec2 uv = d.xz / (y + 0.14) * 0.7 + vec2(uTime * 0.012, uTime * 0.004);
    float c = fbm2(uv * 1.3);
    c = smoothstep(0.62 - uClouds * 0.35, 0.95 - uClouds * 0.2, c + 0.15);
    float shade = fbmLo(uv * 1.3 + vec2(0.06, 0.04));
    vec3 cc = uCloudCol * (0.72 + 0.4 * (c - shade) + 0.35 * pow(sd, 4.0));
    col = mix(col, cc, c * min(1.0, uClouds * 1.15) * smoothstep(-0.02, 0.12, y));
  }
  // sun / moon disc
  if (uSunSize > 0.0) {
    float disc = smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.75, dot(d, uSunDir));
    col += uSun * disc * 2.2 + uSun * pow(sd, 900.0) * 0.6 + uSun * pow(sd, 60.0) * 0.12;
  }
  // underwater: bright rippling surface overhead (Snell's window)
  if (uWater > 0.0 && y > 0.0) {
    vec2 uv = d.xz / (y + 0.05) * 3.0;
    float r = noise3(vec3(uv * 1.5, uTime * 0.6)) * 0.6 + noise3(vec3(uv * 3.7, uTime * 0.9)) * 0.4;
    float win = smoothstep(0.55, 0.9, y);
    col += vec3(0.55, 0.95, 1.0) * (pow(r, 3.0) * 1.4 + 0.25) * win * uWater;
  }
  // the rift: a glowing tear across the sky that widens as the run goes on
  if (uRift > 0.0) {
    float az = atan(d.x, -d.z);
    float el = asin(clamp(y, -1.0, 1.0));
    float target = 0.55 + 0.14 * sin(az * 2.3 + 0.6) + (noise3(vec3(az * 14.0, 0.0, 1.0)) - 0.5) * 0.07 + (noise3(vec3(az * 55.0, 3.0, 1.0)) - 0.5) * 0.02;
    float dist = abs(el - target);
    float span = smoothstep(1.35, 0.5, abs(az + 0.2));
    float w = 0.0025 + 0.006 * uRift;
    float core = smoothstep(w, 0.0, dist);
    float halo = exp(-dist * (75.0 - 30.0 * uRift));
    float flow = noise3(vec3(az * 6.0 - uTime * 0.3, el * 6.0, uTime * 0.2));
    vec3 rc = mix(vec3(1.0, 0.25, 0.9), vec3(0.3, 0.9, 1.0), flow);
    col += (rc * core * 1.7 + rc * halo * 0.35) * span * uRift * (0.8 + 0.4 * uRiftPulse);
  }
  col += vec3(uFlash);
  gl_FragColor = vec4(col, 1.0);
}`;

const COLOR_KEYS = ['top', 'horizon', 'bottom', 'sun', 'cloudColor', 'nebulaA', 'nebulaB'];
const SKY_NUM_KEYS = ['sunSize', 'stars', 'aurora', 'nebula', 'clouds', 'rift'];

export class Atmosphere {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.uniforms = {
      uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uBottom: { value: new THREE.Color() },
      uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uCloudCol: { value: new THREE.Color() },
      uNebA: { value: new THREE.Color() }, uNebB: { value: new THREE.Color() },
      uSunSize: { value: 0 }, uStars: { value: 0 }, uAurora: { value: 0 }, uNebula: { value: 0 }, uClouds: { value: 0 },
      uRift: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uWater: { value: 0 }, uRiftPulse: { value: 0 },
    };
    this.skyMat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), this.skyMat);
    this.dome.renderOrder = -1000;
    this.dome.frustumCulled = false;
    scene.add(this.dome);

    // horizon silhouette bands (crossfaded)
    this.bandGeo = new THREE.CylinderGeometry(1700, 1700, 520, 64, 1, true);
    this.bands = [0, 1].map(() => {
      const m = new THREE.Mesh(this.bandGeo, new THREE.MeshBasicMaterial({ transparent: true, fog: false, depthWrite: false, side: THREE.BackSide, opacity: 0 }));
      m.renderOrder = -999; m.frustumCulled = false; m.visible = false;
      scene.add(m);
      return m;
    });
    this.bandTex = {};
    this.activeBand = 0;

    // planets (space)
    this.space = new THREE.Group();
    this.space.visible = false;
    const earth = new THREE.Mesh(new THREE.SphereGeometry(700, 64, 32), new THREE.MeshLambertMaterial({ map: planetTexture('earth', 2), emissive: 0x0a1a30, emissiveIntensity: 0.4 }));
    earth.position.set(-400, -1100, -2200); earth.rotation.z = 0.4;
    const atmo = new THREE.Mesh(new THREE.SphereGeometry(740, 48, 24), new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0.35, 0.65, 1.0) } },
      vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uColor; varying vec3 vN; varying vec3 vV; void main(){ float r = 1.0 - max(dot(vN, vV), 0.0); gl_FragColor = vec4(uColor * pow(r, 3.0) * 2.0, pow(r, 2.0)); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.FrontSide,
    }));
    atmo.position.copy(earth.position);
    const giant = new THREE.Mesh(new THREE.SphereGeometry(360, 48, 24), new THREE.MeshLambertMaterial({ map: planetTexture('giant', 5) }));
    giant.position.set(1500, 500, -1900); giant.rotation.z = -0.3;
    const ringTexC = document.createElement('canvas'); ringTexC.width = 256; ringTexC.height = 4;
    const rctx = ringTexC.getContext('2d');
    for (let x = 0; x < 256; x++) { const a = Math.max(0, Math.sin(x * 0.12) * 0.4 + Math.sin(x * 0.53) * 0.3 + 0.4) * (x > 20 ? 1 : 0); rctx.fillStyle = `rgba(230,200,160,${a.toFixed(3)})`; rctx.fillRect(x, 0, 1, 4); }
    const ringTex = new THREE.CanvasTexture(ringTexC); ringTex.colorSpace = THREE.SRGBColorSpace;
    const ringGeo = new THREE.RingGeometry(460, 820, 96, 1);
    const pos = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) { const r = Math.hypot(pos.getX(i), pos.getY(i)); uv.setXY(i, (r - 460) / 360, 0.5); }
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    ring.position.copy(giant.position); ring.rotation.set(-1.25, 0.2, 0.3);
    const moon = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.MeshLambertMaterial({ map: planetTexture('moon', 8) }));
    moon.position.set(-1300, 350, -1600);
    for (const m of [earth, atmo, giant, ring, moon]) { m.frustumCulled = false; if (m.material) m.material.fog = false; this.space.add(m); }
    this.planets = { earth, giant, moon };
    scene.add(this.space);

    // lights
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 20; sc.far = 300;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    scene.add(this.sun); scene.add(this.sun.target);

    this.fog = new THREE.Fog(0x888888, 50, 600);
    scene.fog = this.fog;

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envCache = new Map();
    this.envScene = new THREE.Scene();
    this.envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(this.uniforms), vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false }));
    this.envScene.add(this.envDome);

    this.cur = null;
    this.target = null;
    this.flashV = 0;
    this.alarm = 0;
    this.realm = null;
    this.blendRate = 1.2;
  }

  _realmParams(r) {
    const p = {};
    for (const k of COLOR_KEYS) p[k] = new THREE.Color(r.sky[k] || 0);
    for (const k of SKY_NUM_KEYS) p[k] = r.sky[k] || 0;
    p.sunDir = new THREE.Vector3(...r.sky.sunDir).normalize();
    p.fogColor = new THREE.Color(r.fog.color); p.fogNear = r.fog.near; p.fogFar = r.fog.far;
    p.sunCol = new THREE.Color(r.light.sun); p.sunI = r.light.sunI;
    p.hemiSky = new THREE.Color(r.light.hemiSky); p.hemiGround = new THREE.Color(r.light.hemiGround); p.hemiI = r.light.hemiI;
    p.water = r.id === 'sea' ? 1 : 0;
    p.envI = r.id === 'lab' ? 0.35 : r.id === 'space' ? 0.3 : r.id === 'snow' ? 0.3 : r.id === 'ash' ? 0.4 : 0.55;
    return p;
  }

  envFor(ri) {
    if (this.envCache.has(ri)) return this.envCache.get(ri);
    const p = this._realmParams(REALMS[ri]);
    const u = this.envDome.material.uniforms;
    this._applyUniforms(u, p, 0);
    u.uRift.value = 0;
    // no hard sun disc in reflections: it blooms into a glare spot on the hood
    u.uSunSize.value = 0;
    const rt = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 200);
    this.envCache.set(ri, rt.texture);
    return rt.texture;
  }

  _applyUniforms(u, p, t) {
    u.uTop.value.copy(p.top); u.uHorizon.value.copy(p.horizon); u.uBottom.value.copy(p.bottom);
    u.uSun.value.copy(p.sun); u.uCloudCol.value.copy(p.cloudColor); u.uNebA.value.copy(p.nebulaA); u.uNebB.value.copy(p.nebulaB);
    u.uSunDir.value.copy(p.sunDir);
    u.uSunSize.value = p.sunSize; u.uStars.value = p.stars; u.uAurora.value = p.aurora; u.uNebula.value = p.nebula;
    u.uClouds.value = p.clouds; u.uRift.value = p.rift; u.uWater.value = p.water; u.uTime.value = t;
  }

  /** Switch to a realm. instant=true snaps everything (used on run start). */
  setRealm(ri, instant = false, riftBoost = 0) {
    const r = REALMS[ri];
    this.realm = r;
    this.realmIndex = ri;
    this.target = this._realmParams(r);
    this.target.rift = Math.min(1.4, this.target.rift + riftBoost);
    if (instant || !this.cur) {
      this.cur = this._realmParams(r);
      this.cur.rift = this.target.rift;
    }
    // backdrop band
    const next = this.activeBand === 0 ? 1 : 0;
    const key = r.backdrop;
    if (key !== 'none') {
      if (!this.bandTex[key]) this.bandTex[key] = makeBackdropTexture(key, r.fog.color);
      const t = this.bandTex[key];
      if (t) { t.repeat.set(2, 1); this.bands[next].material.map = t; this.bands[next].material.needsUpdate = true; this.bands[next].visible = true; }
      if (instant) { this.bands[next].material.opacity = 1; const other = this.bands[1 - next]; other.material.opacity = 0; other.visible = false; }
      this.activeBand = next;
    } else {
      this.activeBand = -1;
      if (instant) for (const b of this.bands) { b.visible = false; b.material.opacity = 0; }
    }
    this.space.visible = r.id === 'space';
    this.scene.environment = this.envFor(ri);
    this.scene.environmentIntensity = this.target.envI;
  }

  flash(v = 1) { this.flashV = Math.max(this.flashV, v); }

  update(dt, t, camera, focus) {
    const c = this.cur, g = this.target;
    if (!c) return;
    const k = this.blendRate;
    for (const key of COLOR_KEYS) c[key].lerp(g[key], 1 - Math.exp(-k * dt));
    for (const key of SKY_NUM_KEYS) c[key] = damp(c[key], g[key], k, dt);
    c.sunDir.lerp(g.sunDir, 1 - Math.exp(-k * dt)).normalize();
    c.fogColor.lerp(g.fogColor, 1 - Math.exp(-k * dt));
    c.fogNear = damp(c.fogNear, g.fogNear, k, dt); c.fogFar = damp(c.fogFar, g.fogFar, k, dt);
    c.sunCol.lerp(g.sunCol, 1 - Math.exp(-k * dt)); c.sunI = damp(c.sunI, g.sunI, k, dt);
    c.hemiSky.lerp(g.hemiSky, 1 - Math.exp(-k * dt)); c.hemiGround.lerp(g.hemiGround, 1 - Math.exp(-k * dt)); c.hemiI = damp(c.hemiI, g.hemiI, k, dt);
    c.water = damp(c.water, g.water, k, dt);
    this.flashV = Math.max(0, this.flashV - dt * 2.5);

    const u = this.uniforms;
    this._applyUniforms(u, c, t);
    u.uFlash.value = this.flashV * 0.8;
    u.uRiftPulse.value = 0.5 + 0.5 * Math.sin(t * 1.7);

    this.dome.position.copy(camera.position);
    for (let i = 0; i < 2; i++) {
      const b = this.bands[i];
      const want = i === this.activeBand ? 1 : 0;
      b.material.opacity = damp(b.material.opacity, want, 1.6, dt);
      if (b.material.opacity < 0.01 && want === 0) b.visible = false;
      b.position.set(camera.position.x, camera.position.y + 170, camera.position.z);
    }
    this.space.position.copy(camera.position);
    this.planets.earth.rotation.y += dt * 0.004;
    this.planets.giant.rotation.y += dt * 0.01;

    this.fog.color.copy(c.fogColor).multiplyScalar(1 + this.flashV * 0.6);
    this.fog.near = c.fogNear; this.fog.far = c.fogFar;

    const flash = this.flashV;
    this.hemi.color.copy(c.hemiSky); this.hemi.groundColor.copy(c.hemiGround);
    this.hemi.intensity = c.hemiI * (1 + flash * 2.5);
    if (this.realm && this.realm.id === 'lab') {
      const pulse = Math.pow(Math.max(0, Math.sin(t * 2.6)), 6) * (0.4 + this.alarm * 0.6);
      this.hemi.color.lerp(new THREE.Color(1, 0.15, 0.1), pulse * 0.55);
    }
    this.sun.color.copy(c.sunCol);
    this.sun.intensity = c.sunI * (1 + flash);
    if (focus) {
      this.sun.position.copy(focus).addScaledVector(c.sunDir, 160);
      this.sun.target.position.copy(focus);
      // texel snapping keeps shadow edges stable while driving
      this.sun.target.updateMatrixWorld();
    }
    this.renderer.setClearColor(c.fogColor);
  }
}
