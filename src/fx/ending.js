// The ending, shown rather than told: six shots (and a seventh for a Courier who found every recording),
// rendered in a scene of their own through the game's post-processing chain. The narrator speaks over them
// and his words run as captions; nothing else is written on the screen until the title.
//
//   fall      inside the hole: the Kestrel and the Keystone, and the light going out behind them
//   eye       from orbit: the hole in the sky closes like an eye
//   stitches  the patchwork Earth lets go of the Riftline and remembers where things belong
//   rain      Dr. Vey walks out of the Institute into ordinary rain
//   storm     the Unraveling stops on the horizon, and comes apart
//   road      the far side of the dark: still a road, and the Kestrel on it
//   (morning) the last transmission
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/rng.js';
import { REALMS, STORY_ORDER } from '../world/realms.js';
import { ENDING, EPILOGUE, LINES } from '../story/story.js';
import { textPanel } from '../world/textures.js';
import { figureGeometry } from '../entities/storyitems.js';

const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const ease = (x) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };
const seg = (k, a, b) => clamp((k - a) / (b - a), 0, 1);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

const NOISE = /* glsl */`
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`;
const UV_VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// ------------------------------------------------------------------ pieces
function stars(n = 2600, R = 3200) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pos[i * 3] = Math.cos(a) * r * R; pos[i * 3 + 1] = u * R; pos[i * 3 + 2] = Math.sin(a) * r * R;
    const b = Math.pow(Math.random(), 5) * 3.2 + 0.25, w = Math.random();
    col[i * 3] = b * (0.8 + w * 0.3); col[i * 3 + 1] = b * 0.9; col[i * 3 + 2] = b * (1.1 - w * 0.3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  m.frustumCulled = false;
  return m;
}

/** The Earth. uHeal 0: a patchwork of realms stitched together with light. uHeal 1: as it was. */
function planet(R) {
  const mat = new THREE.ShaderMaterial({
    fog: false,
    uniforms: { uHeal: { value: 0 }, uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(0.4, 0.5, 0.76).normalize() } },
    vertexShader: /* glsl */`
      varying vec3 vP, vN, vV;
      void main() {
        vP = position;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uHeal, uTime; uniform vec3 uSunDir;
      varying vec3 vP, vN, vV;
      ${NOISE}
      vec3 hash3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
      // x: distance to the nearest plate centre, y: distance to the plate's edge, z: the plate's own number
      vec3 plates(vec3 x) {
        vec3 i = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0, id = 0.0;
        for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
          vec3 g = vec3(float(a), float(b), float(c)); vec3 r = g + hash3(i + g) - f; float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = dot(i + g, vec3(7.0, 157.0, 113.0)); } else if (d < d2) d2 = d;
        }
        return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), fract(sin(id) * 43758.5453));
      }
      vec3 natural(vec3 p) {
        float land = fbm(p * 2.1 + 3.0), lat = abs(p.y), dry = fbm(p * 3.3 + 11.0);
        vec3 ocean = mix(vec3(0.015, 0.07, 0.2), vec3(0.03, 0.2, 0.34), smoothstep(0.38, 0.5, land));
        vec3 ground = mix(vec3(0.06, 0.22, 0.07), vec3(0.52, 0.4, 0.2), smoothstep(0.45, 0.62, dry) * (1.0 - smoothstep(0.35, 0.6, lat)));
        ground = mix(ground, vec3(0.3, 0.26, 0.22), smoothstep(0.62, 0.75, land));
        ground = mix(ground, vec3(0.6, 0.65, 0.7), smoothstep(0.72, 0.86, lat + (land - 0.5) * 0.25));
        vec3 c = mix(ocean, ground, smoothstep(0.5, 0.53, land));
        return mix(c, vec3(0.6, 0.65, 0.7), smoothstep(0.86, 0.93, lat));
      }
      vec3 realmCol(float id) {
        float k = floor(id * 8.0);
        if (k < 1.0) return vec3(0.06, 0.3, 0.09);
        if (k < 2.0) return vec3(0.14, 0.3, 0.24);
        if (k < 3.0) return vec3(0.62, 0.42, 0.18);
        if (k < 4.0) return vec3(0.5, 0.58, 0.66);
        if (k < 5.0) return vec3(0.5, 0.1, 0.03);
        if (k < 6.0) return vec3(0.22, 0.26, 0.3);
        if (k < 7.0) return vec3(0.14, 0.08, 0.26);
        return vec3(0.02, 0.3, 0.34);
      }
      void main() {
        vec3 p = normalize(vP);
        vec3 vo = plates(p * 3.3 + 2.0);
        // every plate lets go at a moment of its own
        float flip = smoothstep(vo.z * 0.82, vo.z * 0.82 + 0.1, uHeal);
        vec3 torn = realmCol(fract(vo.z * 7.31)) * (0.45 + 0.5 * noise(p * 15.0));
        vec3 col = mix(torn, natural(p), flip);
        vec3 n = normalize(vN);
        float day = smoothstep(-0.18, 0.4, dot(n, uSunDir));
        vec3 lit = col * (0.03 + day * 0.95);
        float cl = smoothstep(0.5, 0.72, fbm(p * 4.2 + vec3(uTime * 0.012, 0.0, 0.0))) * (0.12 + 0.7 * uHeal);
        lit = mix(lit, vec3(0.04 + day * 0.8), cl * 0.8);
        // the stitching between plates: violet while it holds, white as it lets go, then nothing
        float seam = smoothstep(0.045, 0.0, vo.y), flare = flip * (1.0 - flip) * 4.0;
        vec3 seamCol = mix(vec3(0.62, 0.16, 1.0), vec3(1.0, 0.9, 0.7), flare);
        lit += seamCol * seam * ((1.0 - flip) * (1.0 + 0.4 * sin(uTime * 3.0 + vo.z * 40.0)) + flare * 1.6);
        lit += vec3(1.0, 0.9, 0.7) * flare * 0.12 * day;
        float rim = pow(1.0 - max(dot(n, normalize(vV)), 0.0), 4.5);
        lit += mix(vec3(0.6, 0.18, 0.9), vec3(0.2, 0.5, 1.0), uHeal) * rim * (0.12 + day * 0.6);
        gl_FragColor = vec4(lit, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), mat);
  // the air: a halo just outside the limb
  const halo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.035, 64, 40), new THREE.ShaderMaterial({
    ...ADD, side: THREE.BackSide, fog: false,
    uniforms: { uHeal: mat.uniforms.uHeal, uSunDir: mat.uniforms.uSunDir },
    vertexShader: /* glsl */`varying vec3 vN, vV; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uHeal; uniform vec3 uSunDir; varying vec3 vN, vV;
      void main() {
        float a = pow(clamp(dot(normalize(vN), -normalize(vV)), 0.0, 1.0), 2.6);   // strongest at the limb
        float day = smoothstep(-0.5, 0.5, dot(-normalize(vN), uSunDir));
        gl_FragColor = vec4(mix(vec3(0.7, 0.2, 0.95), vec3(0.3, 0.6, 1.0), uHeal) * a * (0.25 + day * 1.3), 1.0);
      }`,
  }));
  m.add(halo);
  m.frustumCulled = halo.frustumCulled = false;
  return m;
}

/** The Riftline as it lay round the world: eight realms end to end, stitched with dashes of light. */
function riftBand(R) {
  const cols = STORY_ORDER.map((ri) => new THREE.Color(REALMS[ri].accentHex));
  const mat = new THREE.ShaderMaterial({
    ...ADD, side: THREE.DoubleSide, fog: false,
    uniforms: { uCols: { value: cols }, uLetGo: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; vec3 p = position; float a = uv.x * 6.2831853; p.z += sin(a * 3.0) * 26.0 + sin(a * 7.0 + 1.0) * 9.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uCols[8]; uniform float uLetGo, uTime; varying vec2 vUv;
      void main() {
        float s = vUv.x * 8.0; int i = int(floor(s));
        vec3 c = uCols[0];
        for (int k = 0; k < 8; k++) if (k == i) c = uCols[k];
        float across = abs(vUv.y - 0.5) * 2.0;
        float core = smoothstep(1.0, 0.3, across);
        float dash = 0.55 + 0.45 * step(0.5, fract(vUv.x * 160.0 - uTime * 0.2));
        // each realm lets go in turn, from the first driven to the last
        float gone = smoothstep(floor(s) / 8.0, floor(s) / 8.0 + 0.16, uLetGo);
        float a = core * dash * (1.0 - gone) * (1.0 + gone * 3.0 * (1.0 - gone));
        gl_FragColor = vec4(c * a * 2.4, 1.0);
      }`,
  });
  const g = new THREE.TorusGeometry(R, 9, 4, 400);
  g.scale(1, 1, 0.12);
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  return m;
}

/** The hole in the sky, facing the camera. uClose shuts its lids; uLine draws the last line of light in. */
function blackHole() {
  return new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uClose: { value: 0 }, uLine: { value: 1 }, uTime: { value: 0 }, uGlow: { value: 0 } },
    vertexShader: UV_VERT,
    fragmentShader: /* glsl */`
      uniform float uClose, uLine, uTime, uGlow; varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p), a = atan(p.y, p.x);
        float hole = smoothstep(0.43, 0.41, r);
        float ring = smoothstep(0.035, 0.0, abs(r - 0.44)) * 2.4;
        float disc = smoothstep(0.98, 0.5, r) * smoothstep(0.42, 0.5, r) * (0.5 + 0.5 * sin(a * 5.0 - uTime * 1.6 + r * 24.0)) * (0.6 + 0.4 * sin(a * 2.0 + uTime * 0.7));
        vec3 hot = mix(vec3(1.0, 0.62, 0.25), vec3(0.7, 0.35, 1.0), smoothstep(0.45, 0.95, r));
        vec3 col = hot * disc * 1.8 + vec3(1.0, 0.92, 0.78) * ring;
        // the Keystone, burning at the centre of it
        col += vec3(1.0, 0.8, 0.4) * uGlow * smoothstep(0.3, 0.0, r) * 3.0;
        float alpha = max(hole, clamp(disc + ring, 0.0, 1.0));
        // the lids
        float lid = (1.0 - uClose) * (1.0 - p.x * p.x * 0.85) * 0.66;
        float inside = smoothstep(0.0, 0.03, lid - abs(p.y));
        float lash = smoothstep(0.04, 0.0, abs(abs(p.y) - lid)) * smoothstep(uLine, uLine * 0.75, abs(p.x)) * smoothstep(0.0, 0.2, uClose);
        col = col * inside + vec3(1.0, 0.93, 0.8) * lash * 3.0;
        alpha = alpha * inside + lash;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }`,
  }));
}

/** A sky to stand under. uDawn takes it from the slate of the last night to morning; uScar is the tear in it. */
function skyDome(R = 2600) {
  return new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, fog: false, depthWrite: false,
    uniforms: { uDawn: { value: 0 }, uScar: { value: 1 }, uTime: { value: 0 }, uSunY: { value: -0.05 } },
    vertexShader: `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uDawn, uScar, uTime, uSunY; varying vec3 vP;
      ${NOISE}
      void main() {
        vec3 d = normalize(vP);
        float h = clamp(d.y, -0.2, 1.0);
        vec3 top = mix(vec3(0.035, 0.045, 0.07), vec3(0.2, 0.36, 0.62), uDawn);
        vec3 hor = mix(vec3(0.1, 0.11, 0.14), vec3(1.0, 0.72, 0.5), uDawn);
        vec3 col = mix(hor, top, pow(smoothstep(-0.05, 0.75, h), 0.6));
        // cloud: heavy, and breaking up as the light comes
        float c = fbm(vec3(d.xz / (0.35 + max(d.y, 0.0)) * 1.6 + uTime * 0.006, 1.0));
        float cover = smoothstep(0.35 + uDawn * 0.22, 0.75, c) * smoothstep(0.0, 0.2, d.y);
        col = mix(col, mix(vec3(0.05, 0.055, 0.07), vec3(0.9, 0.78, 0.74), uDawn), cover * (0.85 - uDawn * 0.35));
        // the sun, low, straight ahead (-z)
        float sd = length(d.xy - vec2(0.0, uSunY)) * step(d.z, 0.0) + step(0.0, d.z) * 9.0;
        col += vec3(1.0, 0.75, 0.45) * uDawn * (smoothstep(0.5, 0.0, sd) * 0.6 + smoothstep(0.045, 0.03, sd) * 4.0);
        // the tear the fold left across the sky
        float line = abs(d.y - 0.42 - 0.1 * sin(d.x * 5.0 + 1.0) - 0.05 * noise(vec3(d.x * 22.0, 0.0, 3.0)));
        float scar = smoothstep(0.02, 0.0, line) * step(d.z, 0.3);
        col += vec3(0.75, 0.3, 1.0) * scar * uScar * (1.6 + 0.5 * sin(uTime * 5.0 + d.x * 30.0));
        col += vec3(0.4, 0.15, 0.6) * smoothstep(0.16, 0.0, line) * uScar * 0.25;
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
}

let _glowTex = null;
/** A soft round light that faces the camera. */
function glowSprite(r, g, b, size) {
  if (!_glowTex) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.1, 'rgba(255,255,255,0.6)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.2)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.05)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    _glowTex = new THREE.CanvasTexture(c);
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: _glowTex, color: new THREE.Color(r, g, b), ...ADD, fog: false }));
  sp.scale.setScalar(size);
  return sp;
}

/** A copy of the Kestrel with lamps of its own, so they can be switched without touching the real car. */
function kestrel(game) {
  const cm = game.carModel, g = new THREE.Group();
  const ext = cm.exterior.clone(true);
  ext.visible = true;
  const lamps = { head: new THREE.MeshBasicMaterial({ color: 0x000000 }), tail: new THREE.MeshBasicMaterial({ color: 0x000000 }), accent: new THREE.MeshBasicMaterial({ color: 0x000000 }) };
  const paint = new THREE.MeshStandardMaterial({ color: 0x0f5a70, metalness: 0.5, roughness: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x04070a, metalness: 0.6, roughness: 0.1 });
  let under = null;
  const beam = cm.beamMat.clone();
  beam.uniforms.uI.value = 0;
  const relamp = (m) => {
    if (!m.isMesh) return;
    m.castShadow = false; m.frustumCulled = false;
    const s = m.material;
    if (s === cm.headMat) m.material = lamps.head;
    else if (s === cm.tailMat) m.material = lamps.tail;
    else if (s === cm.accentMat || s === cm.hoodGlow) m.material = lamps.accent;
    else if (s === cm.paint) m.material = paint;
    else if (s === cm.glass) m.material = glass;
    else if (s === cm.beamMat) m.material = beam;
    else if (s.blending === THREE.AdditiveBlending && s.map) { under = m; m.material = s.clone(); }
    else if (s.blending === THREE.AdditiveBlending) m.visible = false;
    else if (s.isMeshBasicMaterial) m.material = new THREE.MeshBasicMaterial({ color: 0x000000 });
  };
  ext.traverse(relamp);
  g.add(ext);
  const wheels = [];
  for (const w of cm.wheelGroups) { const c = w.steerG.clone(true); c.visible = true; c.rotation.set(0, 0, 0); c.traverse(relamp); g.add(c); wheels.push(c.children[0]); }
  // the Keystone in its hold: a light that is too bright for the car that carries it
  const key = new THREE.Group();
  key.position.set(0, 0.72, 1.35);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.8, 1.6) }));
  const halo = glowSprite(2.2, 1.5, 0.55, 3.4);
  const light = new THREE.PointLight(0xffc870, 0, 40, 1.6);
  light.position.set(0, 0.9, 0.2);
  key.add(core, halo, light);
  g.add(key);
  return { g, lamps, under, beam, wheels, key, keyCore: core, keyHalo: halo, keyLight: light };
}
function setLamps(k, on, accent = 0x40e8ff) {
  k.lamps.head.color.setRGB(4 * on, 4 * on, 3.6 * on);
  k.lamps.tail.color.setRGB(3.5 * on, 0.15 * on, 0.2 * on);
  k.lamps.accent.color.set(accent).multiplyScalar(2.2 * on);
  if (k.under) k.under.material.opacity = on;
  k.beam.uniforms.uI.value = k.beams ? on : 0;
}

// ------------------------------------------------------------------ the film
export class Ending {
  /**
   * @param game
   * @param opts {complete: every log and recorder found (adds the last transmission), onCard: called when the
   *              film is over and the end card should come up}
   */
  constructor(game, opts = {}) {
    this.game = game;
    this.opts = opts;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);
    this.camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 9000);
    this.t = 0; this.shotT = 0; this.index = -1; this.over = false; this.carded = false;
    this.voiceT = 0;
    this.dom = {
      root: document.getElementById('cine'), cap: document.getElementById('cineCap'), who: document.getElementById('cineWho'),
      text: document.getElementById('cineText'), title: document.getElementById('cineTitle'), skip: document.getElementById('cineSkip'),
    };
    this._build();
    this.shots = [this.fall, this.eye, this.stitches, this.rain, this.storm, this.road];
    if (opts.complete) { this.shots.push(this.morning); this.road.out = ['black', 1.3]; }
    this._onSkip = () => this.skip();
    this.dom.skip.addEventListener('click', this._onSkip);
  }

  // ---------------------------------------------------------------- building
  _group() { const g = new THREE.Group(); g.visible = false; this.scene.add(g); return g; }

  _build() {
    const game = this.game;
    this.stars = stars();
    this.stars.visible = false;
    this.scene.add(this.stars);
    this.planet = planet(500);
    this.planet.visible = false;
    this.scene.add(this.planet);
    this.sky = skyDome();
    this.sky.visible = false;
    this.scene.add(this.sky);
    this.k = kestrel(game);
    this.k.g.visible = false;
    this.scene.add(this.k.g);

    // ---- fall: the inside of the hole
    {
      const g = this._group();
      const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(46, 46, 2600, 48, 1, true).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
        side: THREE.BackSide, fog: false, uniforms: { uTime: { value: 0 }, uLight: { value: 1 } }, vertexShader: UV_VERT,
        fragmentShader: /* glsl */`
          uniform float uTime, uLight; varying vec2 vUv;
          float h1(float x) { return fract(sin(x * 91.7) * 43758.5453); }
          void main() {
            // vUv.y: 0 far ahead in the dark, 1 behind, at the mouth
            float col = floor(vUv.x * 120.0 + vUv.y * 9.0), n = h1(col);
            float run = fract(vUv.y * (5.0 + n * 9.0) - uTime * (0.5 + n * 1.3) + n * 7.0);
            float streak = step(0.55, n) * smoothstep(0.0, 0.08, run) * smoothstep(0.75, 0.15, run) * smoothstep(0.5, 0.15, abs(fract(vUv.x * 120.0 + vUv.y * 9.0) - 0.5));
            vec3 c = mix(vec3(0.5, 0.25, 1.0), vec3(1.0, 0.78, 0.45), smoothstep(0.35, 0.8, vUv.y));
            float depth = smoothstep(0.12, 0.62, vUv.y);
            vec3 outc = c * streak * 2.6 * depth + c * 0.06 * depth * (0.5 + 0.5 * sin(vUv.x * 18.85 + vUv.y * 30.0 - uTime));
            gl_FragColor = vec4(outc * uLight, 1.0);
          }`,
      }));
      // the way in, falling away behind
      const mouth = new THREE.Mesh(new THREE.CircleGeometry(46, 48), new THREE.ShaderMaterial({
        fog: false, side: THREE.DoubleSide, uniforms: { uLight: tunnel.material.uniforms.uLight, uOpen: { value: 1 } }, vertexShader: UV_VERT,
        fragmentShader: /* glsl */`uniform float uLight, uOpen; varying vec2 vUv;
          void main() { float r = length(vUv * 2.0 - 1.0); float a = smoothstep(uOpen, uOpen * 0.2, r);
            gl_FragColor = vec4(mix(vec3(0.9, 0.5, 1.0), vec3(1.0, 0.95, 0.85), a) * a * 3.0 * uLight, 1.0); }`,
      }));
      // grit going past
      const n = 360, pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, r = 4 + Math.random() * 34; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = Math.sin(a) * r; pos[i * 3 + 2] = -400 + Math.random() * 520; }
      const grit = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.PointsMaterial({ size: 0.32, color: new THREE.Color(1.8, 1.3, 2.4), ...ADD, fog: false }));
      grit.frustumCulled = false;
      const hemi = new THREE.HemisphereLight(0xb090ff, 0x100818, 0.9);
      const back = new THREE.DirectionalLight(0xffd6a0, 2.2);
      back.position.set(0.3, 0.6, 1);
      g.add(tunnel, mouth, grit, hemi, back);
      this.fall = { id: 'fall', g, tunnel, mouth, grit, back, hemi, min: 13, in: ['white', 1.3], out: ['black', 1.2],
        lines: [{ at: 0.9, who: 'ECHO', text: LINES.farewell.text, wait: true }, { gap: 0.9, who: 'NARRATOR', text: ENDING[0] }] };
    }

    // ---- eye: the hole, from orbit
    {
      const g = this._group();
      const hole = blackHole();
      hole.scale.setScalar(300);
      const shock = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 1.5), side: THREE.DoubleSide, opacity: 0, ...ADD, fog: false }));
      const spark = new THREE.Mesh(new THREE.SphereGeometry(1.6, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.5, 2), fog: false }));
      g.add(hole, shock, spark);
      this.eye = { id: 'eye', g, hole, shock, spark, min: 8.5, in: ['black', 1.0], out: ['white', 0.5], lines: [{ at: 1.4, who: 'NARRATOR', text: ENDING[1] }] };
    }

    // ---- stitches: the world lets go of the Riftline
    {
      const g = this._group();
      const band = riftBand(590);
      band.rotation.set(1.18, 0.0, 0.35);
      // what the Riftline was made of, going home
      const n = 1400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), from = [], to = [], when = [];
      const m4 = new THREE.Matrix4().makeRotationFromEuler(band.rotation);
      for (let i = 0; i < n; i++) {
        const u = Math.random(), a = u * Math.PI * 2;
        const p = new THREE.Vector3(Math.cos(a) * 590, Math.sin(a) * 590, Math.sin(a * 3) * 26 + (Math.random() - 0.5) * 14).applyMatrix4(m4);
        const q = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 240, (Math.random() - 0.5) * 240, (Math.random() - 0.5) * 240)).normalize().multiplyScalar(503);
        from.push(p); to.push(q); when.push(u * 0.62 + Math.random() * 0.1);
        const c = new THREE.Color(REALMS[STORY_ORDER[Math.min(7, Math.floor(u * 8))]].accentHex);
        col[i * 3] = c.r * 2.2; col[i * 3 + 1] = c.g * 2.2; col[i * 3 + 2] = c.b * 2.2;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const motes = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.2, sizeAttenuation: false, vertexColors: true, ...ADD, fog: false }));
      motes.frustumCulled = false;
      const pivot = new THREE.Group();
      pivot.add(band, motes);
      g.add(pivot);
      this.stitches = { id: 'stitches', g, pivot, band, motes, from, to, when, base: col.slice(), min: 12, in: ['white', 1.1], out: ['black', 1.0], lines: [{ at: 1.0, who: 'NARRATOR', text: ENDING[2] }] };
    }

    // ---- rain: the Institute, and Dr. Vey
    {
      const g = this._group();
      const wall = new THREE.MeshStandardMaterial({ color: 0x8e99a4, roughness: 0.7, metalness: 0.2 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x23282f, roughness: 0.6, metalness: 0.4 });
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ color: 0x1c2228, roughness: 0.3, metalness: 0.35 }));
      ground.rotation.x = -Math.PI / 2;
      const box = (w, h, d, x, y, z, m = wall) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); g.add(b); return b; };
      // facade: two halves either side of the doorway, a lintel over it, wings stepping back
      box(42, 26, 12, -24.2, 13, -42); box(42, 26, 12, 24.2, 13, -42); box(6.4, 19.5, 12, 0, 16.25, -42);
      box(60, 16, 20, -70, 8, -54, dark); box(60, 16, 20, 70, 8, -54, dark); box(30, 44, 16, 14, 22, -62, dark);
      for (let i = -5; i <= 5; i++) if (i) box(0.5, 26, 0.6, i * 7.4, 13, -35.8, dark);
      const light = (w, h, x, y, z, r, gr, b) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, gr, b), fog: false })); m.position.set(x, y, z); g.add(m); return m; };
      const door = light(6.2, 6.5, 0, 3.25, -36.2, 1.9, 1.8, 1.5);
      light(88, 0.25, 0, 26.1, -35.9, 0.4, 2.2, 2.6);
      const rng = (a) => { const x = Math.sin(a * 91.7) * 43758.5453; return x - Math.floor(x); };
      for (let i = 0; i < 70; i++) {
        const col = Math.floor(rng(i) * 11) - 5, row = Math.floor(rng(i + 40) * 4);
        if (!col || rng(i + 80) < 0.45) continue;
        light(3.2, 1.6, col * 7.4 + 3.7 * (rng(i + 9) < 0.5 ? 1 : -1) * 0.5, 12 + row * 4.0, -35.95, 0.3, 0.5, 0.62);
      }
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), new THREE.MeshBasicMaterial({ transparent: true, fog: false, color: new THREE.Color(1.3, 1.3, 1.3),
        map: textPanel(['HALCYON INSTITUTE'], { w: 1024, h: 128, bg: 'rgba(0,0,0,0)', fg: '#bff6ff', font: 'bold 74px Orbitron, Rajdhani, sans-serif', glow: '#40e8ff' }) }));
      sign.position.set(0, 8.3, -35.9);
      // the doorway's light, lying on the wet ground
      const pool = new THREE.Mesh(new THREE.PlaneGeometry(7, 34), new THREE.ShaderMaterial({ ...ADD, uniforms: { uK: { value: 1 } }, vertexShader: UV_VERT,
        fragmentShader: `uniform float uK; varying vec2 vUv; void main() { float a = smoothstep(0.5, 0.0, abs(vUv.x - 0.5)) * pow(vUv.y, 2.2); gl_FragColor = vec4(vec3(1.0, 0.96, 0.82) * a * 0.3 * uK, 1.0); }` }));
      pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.03, -19);
      const doorLight = new THREE.PointLight(0xfff0d8, 70, 90, 1.6);
      doorLight.position.set(0, 4.5, -30);
      const hemi = new THREE.HemisphereLight(0x8090a8, 0x101216, 0.9);
      const sun = new THREE.DirectionalLight(0xffd8b0, 0);
      sun.position.set(-0.4, 0.5, 1);
      // rain
      const nR = 1100, rp = new Float32Array(nR * 6);
      for (let i = 0; i < nR; i++) { const x = (Math.random() - 0.5) * 70, y = Math.random() * 30, z = 6 - Math.random() * 60; rp.set([x, y, z, x + 0.08, y - 0.9, z], i * 6); }
      const rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rp, 3)), new THREE.LineBasicMaterial({ color: new THREE.Color(0.75, 0.82, 0.9), transparent: true, opacity: 0.4, depthWrite: false }));
      rain.frustumCulled = false;
      // Vey
      const vey = new THREE.Group();
      const body = new THREE.Mesh(figureGeometry(), new THREE.MeshStandardMaterial({ color: 0x8f98a2, roughness: 0.8 }));
      body.scale.setScalar(0.53);
      const dev = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.03), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      dev.position.set(0.17, 1.13, 0.43); dev.rotation.x = -0.5;
      const devLight = new THREE.PointLight(0x50c8ff, 0, 5, 1.8);
      devLight.position.set(0.3, 1.35, 1.0);
      vey.add(body, dev, devLight);
      g.add(ground, door, sign, pool, doorLight, hemi, sun, rain, vey);
      this.rain = { id: 'rain', g, vey, body, dev, devLight, doorLight, pool, rainMesh: rain, hemi, sun, min: 12, in: ['black', 1.4], out: ['black', 1.0], lines: [{ at: 1.2, who: 'NARRATOR', text: ENDING[3] }] };
      this.morning = { id: 'morning', g, min: 9, in: ['black', 1.4], out: ['black', 1.4],
        lines: [{ at: 1.6, who: 'VEY', text: EPILOGUE[0].text }, { gap: 1.3, who: 'ECHO', text: EPILOGUE[1].text }] };
    }

    // ---- storm: the Unraveling, stopping
    {
      const g = this._group();
      const n1 = (x, s) => { const i = Math.floor(x), f = x - i, h = (k) => { const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }; const u = f * f * (3 - 2 * f); return h(i) * (1 - u) + h(i + 1) * u; };
      const ridge = (z, base, amp, color, seed) => {
        const geo = new THREE.PlaneGeometry(2600, 1, 220, 1), p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), top = p.getY(i) > 0;
          const valley = 1 - Math.exp(-(x * x) / (2 * 260 * 260)) * 0.75;     // the road's valley, down the middle
          p.setY(i, top ? base + (n1(x * 0.006 + seed, seed) * 0.7 + n1(x * 0.021 + seed * 3, seed + 1) * 0.3) * amp * valley : -30);
        }
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
        m.position.z = z; g.add(m); land.push({ mat: m.material, base: new THREE.Color(color) }); return m;
      };
      const land = [];
      ridge(-1500, 60, 300, 0x5c6a86, 1); ridge(-1050, 30, 210, 0x445470, 2);
      // the storm stands between the far ridges and the near ones
      const wallMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, fog: false,
        uniforms: { uTime: { value: 0 }, uGone: { value: 0 }, uBolt: { value: 0 }, uBoltX: { value: 0.5 } },
        vertexShader: UV_VERT,
        fragmentShader: /* glsl */`
          uniform float uTime, uGone, uBolt, uBoltX; varying vec2 vUv;
          ${NOISE}
          void main() {
            vec2 p = vUv;
            float n = fbm(vec3(p.x * 9.0, p.y * 3.0 - uTime * 0.35, uTime * 0.05));
            float streak = fbm(vec3(p.x * 46.0, p.y * 1.4 - uTime * 0.9, 2.0));
            vec3 col = mix(vec3(0.03, 0.012, 0.06), vec3(0.2, 0.08, 0.34), n * streak * 1.6);
            // lightning inside it
            float bx = abs(p.x - uBoltX - 0.02 * sin(p.y * 40.0) - 0.01 * sin(p.y * 97.0));
            col += vec3(0.85, 0.6, 1.0) * uBolt * (smoothstep(0.004, 0.0, bx) * 3.0 * step(0.2, p.y) + smoothstep(0.2, 0.0, bx) * 0.3 * smoothstep(0.08, 0.45, p.y));
            // and as it goes, it goes pale, and thins from the top down
            col = mix(col, vec3(0.75, 0.7, 0.8), uGone * 0.55);
            float body = smoothstep(1.0, 0.72, p.y + n * 0.25) * smoothstep(0.0, 0.03, p.x) * smoothstep(1.0, 0.97, p.x);
            float eaten = smoothstep(uGone * 1.5 - 0.35, uGone * 1.5, 1.0 - p.y + n * 0.7);
            gl_FragColor = vec4(col, body * mix(1.0, eaten, step(0.001, uGone)) * (1.0 - smoothstep(0.75, 1.0, uGone)));
          }`,
      });
      const wallMesh = new THREE.Mesh(new THREE.PlaneGeometry(3400, 900), wallMat);
      wallMesh.position.set(0, 400, -800);
      ridge(-560, 14, 120, 0x2c3a4c, 3); ridge(-330, 8, 70, 0x1c2a34, 4); ridge(-170, 4, 34, 0x122027, 5);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1800), new THREE.MeshBasicMaterial({ color: 0x16262a }));
      ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.2, -700);
      land.push({ mat: ground.material, base: new THREE.Color(0x16262a) });
      // the road, running out toward where the storm was
      const rp = [], ri = [], N = 140;
      const rx = (z) => Math.sin(z * 0.006) * 34 + Math.sin(z * 0.017) * 6;
      for (let i = 0; i <= N; i++) { const z = 30 - i * 9, x = rx(z); rp.push(x - 5, 0, z, x + 5, 0, z); if (i < N) { const a = i * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
      const roadGeo = new THREE.BufferGeometry();
      roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); roadGeo.setIndex(ri);
      const road = new THREE.Mesh(roadGeo, new THREE.MeshBasicMaterial({ color: 0x05080a, side: THREE.DoubleSide }));
      const dashes = new THREE.Group();
      for (let i = 0; i < 70; i++) { const z = 24 - i * 18, d = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.85, 0.7) })); d.rotation.x = -Math.PI / 2; d.rotation.z = -Math.cos(z * 0.006) * 0.2; d.position.set(rx(z), 0.05, z); dashes.add(d); }
      // pieces of other realms, still hanging where the fold left them
      const lumps = [];
      const rock = new THREE.MeshBasicMaterial({ color: 0x18222a }), turf = new THREE.MeshBasicMaterial({ color: 0x24402c }), pine = new THREE.MeshBasicMaterial({ color: 0x15301f });
      for (let i = 0; i < 9; i++) {
        const L = new THREE.Group(), r = 14 + (i * 7 % 5) * 5;
        const under = new THREE.Mesh(new THREE.ConeGeometry(r, r * 1.5, 7), rock); under.rotation.x = Math.PI; under.position.y = -r * 0.75;
        const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.6, 7), turf);
        L.add(under, top);
        for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.ConeGeometry(2.2, 9, 5), pine); t.position.set((k - 1.5) * r * 0.35, 5, ((k * 3) % 4 - 1.5) * r * 0.3); L.add(t); }
        const side = i % 2 ? 1 : -1, x = side * (130 + i * 52), z = -260 - (i * 83 % 330);
        const rest = -r * 0.1 + 6 + (i % 3) * 5, up = 70 + (i * 37 % 70);
        L.position.set(x, rest + up, z);
        lumps.push({ L, rest, up, at: 0.2 + (i * 0.37 % 1) * 0.3, tilt: (i % 2 ? 1 : -1) * (0.12 + i * 0.02) });
        g.add(L);
      }
      const sunGlow = new THREE.Mesh(new THREE.CircleGeometry(1, 40), new THREE.ShaderMaterial({ ...ADD, fog: false, uniforms: { uK: { value: 0 } }, vertexShader: UV_VERT,
        fragmentShader: `uniform float uK; varying vec2 vUv; void main() { float r = length(vUv * 2.0 - 1.0); gl_FragColor = vec4(vec3(1.0, 0.78, 0.5) * pow(smoothstep(1.0, 0.0, r), 2.0) * 0.6 * uK, 1.0); }` }));
      sunGlow.scale.setScalar(520); sunGlow.position.set(0, 60, -1300);
      g.add(wallMesh, ground, road, dashes, sunGlow);
      this.storm = { id: 'storm', g, wall: wallMat, wallMesh, lumps, sunGlow, land, min: 9.5, in: ['black', 1.2], out: ['black', 1.3], lines: [{ at: 1.3, who: 'NARRATOR', text: ENDING[4] }] };
    }

    // ---- road: the far side of the dark
    {
      const g = this._group();
      const cols = STORY_ORDER.map((ri) => new THREE.Color(REALMS[ri].accentHex));
      const LEN = 1500, N = 300;
      const cx = (s) => Math.sin(Math.max(0, s - 60) * 0.0052) * 46, cy = (s) => Math.max(0, s - 120) * Math.max(0, s - 120) * 0.00006;
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const s = (i / N) * LEN, x = cx(s), dx = cx(s + 1) - x, l = Math.hypot(dx, 1), nx = 1 / l, nz = dx / l;
        pos.push(x - nx * 6, cy(s), -s - nz * 6, x + nx * 6, cy(s), -s + nz * 6); uv.push(0, s / LEN, 1, s / LEN);
        if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
      const road = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        side: THREE.DoubleSide, fog: false, uniforms: { uCols: { value: cols }, uTime: { value: 0 }, uLit: { value: 0 }, uCar: { value: 0 } }, vertexShader: UV_VERT,
        fragmentShader: /* glsl */`
          uniform vec3 uCols[8]; uniform float uTime, uLit, uCar; varying vec2 vUv;
          void main() {
            float s = vUv.y * 8.0; int i = int(floor(s)); vec3 c = uCols[0];
            for (int k = 0; k < 8; k++) if (k == i) c = uCols[k];
            float edge = smoothstep(0.06, 0.02, min(vUv.x, 1.0 - vUv.x)) ;
            float dash = smoothstep(0.012, 0.004, abs(vUv.x - 0.5)) * step(0.5, fract(vUv.y * 125.0));
            // the road wakes ahead of the car, a realm at a time
            float lit = smoothstep(uLit + 0.02, uLit - 0.08, vUv.y);
            float pulse = 0.75 + 0.25 * sin(vUv.y * 260.0 - uTime * 5.0);
            vec3 col = vec3(0.012, 0.014, 0.02) + c * edge * (0.12 + 2.3 * lit * pulse) + vec3(0.9, 0.9, 0.8) * dash * (0.08 + 0.9 * lit);
            // the headlamps' pool on the road
            float d = (vUv.y - uCar) * 1500.0;
            col += vec3(0.5, 0.5, 0.45) * smoothstep(0.0, 6.0, d) * smoothstep(60.0, 8.0, d) * smoothstep(0.5, 0.1, abs(vUv.x - 0.5)) * step(0.0001, uCar);
            gl_FragColor = vec4(col, 1.0);
          }`,
      }));
      const neb = (x, y, z, s, r, gr, b) => { const m = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.ShaderMaterial({ ...ADD, fog: false, uniforms: { uC: { value: new THREE.Color(r, gr, b) } }, vertexShader: UV_VERT,
        fragmentShader: `uniform vec3 uC; varying vec2 vUv; void main() { float r = length(vUv * 2.0 - 1.0); gl_FragColor = vec4(uC * pow(smoothstep(1.0, 0.0, r), 2.2), 1.0); }` })); m.position.set(x, y, z); m.scale.setScalar(s); g.add(m); return m; };
      neb(-900, 380, -2400, 1700, 0.11, 0.03, 0.19); neb(1100, 120, -2600, 1500, 0.02, 0.09, 0.14); neb(100, 760, -2500, 1000, 0.08, 0.04, 0.03);
      const hemi = new THREE.HemisphereLight(0x8fa0ff, 0x0a0812, 0.55);
      const keyL = new THREE.DirectionalLight(0xcfd8ff, 1.6);
      keyL.position.set(-0.6, 0.9, 0.5);
      g.add(road, hemi, keyL);
      this.road = { id: 'road', g, roadMat: road.material, cx, cy, LEN, min: 13.5, in: ['black', 1.6], out: null, lines: [{ at: 1.2, who: 'NARRATOR', text: ENDING[5] }] };
    }
  }

  // ---------------------------------------------------------------- running it
  start() {
    const game = this.game, post = game.post, u = post.u;
    this.restore = {
      scene: post.renderPass.scene, camera: post.renderPass.camera,
      bloom: [post.bloom.strength, post.bloom.radius, post.bloom.threshold], exposure: game.renderer.toneMappingExposure,
    };
    post.renderPass.scene = this.scene; post.renderPass.camera = this.camera;
    post.bloom.strength = 0.7; post.bloom.radius = 0.5; post.bloom.threshold = 1.0;
    game.renderer.toneMappingExposure = 1.0;
    u.uFlash.value = 0; u.uFade.value = 0; u.uWhite.value = 1;
    this._lens();
    this.dom.root.classList.add('on');
    this.dom.title.classList.remove('on');
    this.dom.cap.classList.remove('on');
    const clips = game.story.clips;
    for (const s of this.shots) for (const l of s.lines) clips.prepare(l.who, l.text);
    // compile everything now, behind the white, so no shot begins with a hitch
    const vis = [];
    this.scene.traverse((o) => { if (o !== this.scene && !o.visible) { vis.push(o); o.visible = true; } });
    game.renderer.compile(this.scene, this.camera);
    for (const o of vis) o.visible = false;
    this._enter(0);
  }

  /** A clean lens: nothing of the windscreen, the realm's grade or the hole's pull is left on the picture. */
  _lens() {
    const u = this.game.post.u;
    for (const k of ['uRain', 'uSnowGlass', 'uFrost', 'uHeat', 'uWater', 'uRift', 'uDesat', 'uDamage', 'uCrackAmt', 'uRadial', 'uAberr', 'uSplash', 'uDriveSpeed']) u[k].value = 0;
    u.uWipeClean.value = -1; u.uWipeRegrow.value = 1;
    u.uSat.value = 1.05; u.uContrast.value = 1.06; u.uTint.value.set(1, 1, 1); u.uVignette.value = 0.42;
  }

  _dur(shot) {
    // a shot lasts as long as what is said over it takes to say
    const game = this.game, clips = game.story.clips, voiced = game.story.voice && game.audio.ctx;
    let t = 0;
    for (const l of shot.lines) {
      l.t0 = l.at != null ? l.at : t + l.gap;
      const d = voiced ? clips.duration(l.who, l.text) : 0;
      l.dur = d || 1.6 + l.text.split(/\s+/).length * 0.34;
      l.spoken = d > 0;
      t = l.t0 + l.dur;
    }
    return Math.max(shot.min, t + 1.7);
  }

  _enter(i) {
    const prev = this.shots[this.index];
    if (prev) prev.g.visible = false;
    this.index = i;
    const s = this.shots[i];
    this.shotT = 0;
    s.dur = this._dur(s);
    for (const l of s.lines) l.done = false;
    s.g.visible = true;
    const id = s.id;
    this.stars.visible = id === 'eye' || id === 'stitches' || id === 'road';
    this.planet.visible = id === 'eye' || id === 'stitches';
    this.sky.visible = id === 'rain' || id === 'storm' || id === 'morning';
    this.k.g.visible = id === 'fall' || id === 'road';
    this.scene.fog = id === 'rain' || id === 'morning' ? new THREE.Fog(id === 'rain' ? 0x10141a : 0x8fa0b4, 30, id === 'rain' ? 190 : 420) : id === 'storm' ? new THREE.Fog(0x3a4660, 300, 2600) : null;
    this.dom.title.classList.remove('on');
    const audio = this.game.audio;
    if (id === 'fall') audio.music?.setStyle('ending');
    if (id === 'eye') audio.play('whoosh', { vol: 0.5 });
    if (id === 'rain') audio.setRealm?.(REALMS[1]);   // the ghats' rain bed
    if (id === 'storm' || id === 'road') audio.setRealm?.(REALMS[6]);
    this.holdT = 0;
    const bloom = this.game.post.bloom;
    bloom.strength = { fall: 0.7, eye: 0.5, stitches: 0.32, rain: 0.55, morning: 0.4, storm: 0.45, road: 0.65 }[id];
    this._shot(s, 0, 0);
  }

  caption(who, text, dur) {
    const d = this.dom;
    d.who.textContent = who === 'ECHO' ? 'ECHO' : who === 'VEY' ? 'DR. AMARA VEY' : '';
    d.cap.className = 'cine-cap on' + (who === 'NARRATOR' ? '' : who === 'VEY' ? ' vey' : ' echo');
    d.text.textContent = who === 'VEY' ? text.replace(/^\.\.\.\s*/, '') : text;
    this.capUntil = this.t + dur + 0.5;
  }

  update(dt) {
    const game = this.game, u = game.post.u, clips = game.story.clips;
    this.t += dt;
    u.uTime.value = game.time;
    this._lens();
    const asp = Math.max(0.2, innerWidth / Math.max(1, innerHeight));
    if (this.camera.aspect !== asp) { this.camera.aspect = asp; }
    if (this.over) { this._shot(this.road, this.road.dur, dt, true); this.camera.updateProjectionMatrix(); return; }

    const s = this.shots[this.index];
    // the first line waits for whatever the radio was still saying when the car went in
    const waiting = s.lines.some((l) => l.wait && !l.done && this.shotT >= l.t0 && clips.speaking && this.holdT < 7);
    if (waiting) this.holdT += dt; else this.shotT += dt;
    for (const l of s.lines) {
      if (!l.done && this.shotT >= l.t0) {
        l.done = true;
        if (l.spoken) clips.play(l.who, l.text, { glitch: l.who === 'VEY' ? 0.2 : 0 });
        if (l.who !== 'NARRATOR') game.audio.play('radio', { ui: true });
        this.caption(l.who, l.text, l.dur);
        game.audio.duck(0.55, l.dur + 0.4);
      }
    }
    if (this.capUntil && this.t > this.capUntil) { this.dom.cap.classList.remove('on'); this.capUntil = 0; }

    const k = clamp(this.shotT / s.dur, 0, 1);
    this._shot(s, k, dt);
    // in and out
    let white = 0, black = 0;
    if (s.in) { const a = 1 - clamp((this.shotT + this.holdT) / s.in[1], 0, 1); if (s.in[0] === 'white') white = a * a; else black = a; }
    if (s.out) { const a = clamp((this.shotT - (s.dur - s.out[1])) / s.out[1], 0, 1); if (s.out[0] === 'white') white = Math.max(white, a * a); else black = Math.max(black, a); }
    u.uWhite.value = white; u.uFade.value = black;
    u.uFlash.value = Math.max(0, u.uFlash.value - dt * 1.4);
    this.camera.updateProjectionMatrix();

    const inp = game.input;
    if (this.t > 2.5 && (inp.pressed('pause') || (inp.down.has('Enter') && !this.enterWas))) { this.skip(); return; }
    this.enterWas = inp.down.has('Enter');
    if (this.shotT >= s.dur) {
      if (this.index < this.shots.length - 1) this._enter(this.index + 1);
      else this._finish();
    }
    // the title comes up over the road, once the Kestrel has gone
    if (s.id === 'road' && k > 0.7 && !this.opts.complete) this.dom.title.classList.add('on');
  }

  /** The film is over: leave the road and the stars running under the title and the end card. */
  _finish() {
    if (this.over) return;
    this.over = true;
    const s = this.shots[this.index];
    if (s !== this.road) { s.g.visible = false; this.index = this.shots.indexOf(this.road); this.road.g.visible = true; }
    this.road.dur = this.road.dur || this._dur(this.road);
    this.stars.visible = true; this.planet.visible = false; this.sky.visible = false; this.k.g.visible = false;
    this.scene.fog = null;
    const u = this.game.post.u;
    u.uWhite.value = 0; u.uFade.value = 0;
    this.dom.cap.classList.remove('on');
    this.dom.title.classList.add('on');
    this.dom.skip.classList.add('gone');
    this.overT = 0;
    if (!this.carded) { this.carded = true; this.opts.onCard?.(); }
  }

  skip() {
    if (this.over) return;
    const game = this.game;
    if (game.story.clips.speaking) game.story.clips.stop();
    game.audio.duck(1, 0.01);
    this._finish();
  }

  /** Hand the screen back to the game. */
  dispose() {
    const game = this.game, post = game.post, r = this.restore;
    if (r) {
      post.renderPass.scene = r.scene; post.renderPass.camera = r.camera;
      [post.bloom.strength, post.bloom.radius, post.bloom.threshold] = r.bloom;
      game.renderer.toneMappingExposure = r.exposure;
    }
    post.u.uWhite.value = 0; post.u.uFade.value = 0;
    this.dom.root.classList.remove('on');
    this.dom.title.classList.remove('on');
    this.dom.cap.classList.remove('on');
    this.dom.skip.classList.remove('gone');
    this.dom.skip.removeEventListener('click', this._onSkip);
    // free what was built for the film (the Kestrel's meshes are the real car's, borrowed: leave those)
    this.scene.remove(this.k.g);
    const fig = figureGeometry();
    this.scene.traverse((o) => {
      if (o.geometry && o.geometry !== fig) o.geometry.dispose?.();
      const m = o.material; if (m) for (const x of [].concat(m)) { x.map?.dispose?.(); x.dispose?.(); }
    });
  }

  // ---------------------------------------------------------------- the shots
  _shot(s, k, dt, loop = false) {
    const t = this.game.time, cam = this.camera, K = this.k;
    switch (s.id) {
      case 'fall': {
        const tu = s.tunnel.material.uniforms;
        tu.uTime.value = t;
        // the light behind goes out; by the end there is the Keystone and nothing else
        const light = 1 - ease(seg(k, 0.36, 0.74));
        tu.uLight.value = light;
        s.mouth.position.z = lerp(170, 1280, Math.pow(seg(k, 0.0, 0.62), 1.5));
        s.back.intensity = 2.2 * light; s.hemi.intensity = 0.9 * light + 0.03;
        const p = s.grit.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { let z = p.getZ(i) + dt * (150 + (i % 7) * 30); if (z > 120) z -= 520; p.setZ(i, z); }
        p.needsUpdate = true;
        s.grit.material.opacity = light;
        K.g.position.set(Math.sin(t * 0.7) * 0.5, Math.sin(t * 0.9) * 0.3, 0);
        K.g.rotation.set(Math.sin(t * 1.3) * 0.04 - 0.03, Math.sin(t * 0.4) * 0.05, Math.sin(t * 0.8) * 0.16);
        setLamps(K, 0.25 + light * 0.75, 0xc08bff);
        const beat = 0.75 + 0.25 * Math.pow(Math.max(0, Math.sin(t * 5.2)), 6);
        K.keyLight.intensity = 55 * beat; K.keyHalo.scale.setScalar(4.5 + beat * 2.5); K.beams = false;
        K.keyCore.rotation.y = t * 2;
        K.key.visible = true;
        // ahead of it, looking back at the way in; round its side as the light goes; then letting it go on alone
        const a = ease(seg(k, 0.0, 0.46)), b = ease(seg(k, 0.48, 1.0));
        const th = lerp(0.42, 2.86, a), rad = lerp(9.5, 7.5, a);
        cam.position.set(Math.sin(th) * rad + b * 2, lerp(0.9, 2.0, a) + b * 7, -Math.cos(th) * rad + b * b * 150);
        cam.lookAt(_v.set(0, 0.5, 0));
        cam.fov = lerp(58, 34, b);
        break;
      }
      case 'eye': {
        cam.position.set(0, 0, 0);
        const aim = _v.set(lerp(0.2, 0.3, k), lerp(0.1, 0.19, k), -1);
        cam.lookAt(aim);
        cam.fov = lerp(56, 43, ease(k));
        this.planet.position.set(-470, -640, -1050);
        this.planet.rotation.set(0.3, t * 0.008, 0.2);
        this.planet.material.uniforms.uHeal.value = 0; this.planet.material.uniforms.uTime.value = t;
        this.planet.material.uniforms.uSunDir.value.set(0.55, 0.35, 0.76).normalize();
        const hp = _v2.set(330, 215, -1050);
        s.hole.position.copy(hp); s.hole.quaternion.copy(cam.quaternion);
        const hu = s.hole.material.uniforms;
        hu.uTime.value = t;
        // the Kestrel, a spark, goes in; the Keystone lights; the lids come together; the line of light draws in
        const sp = ease(seg(k, 0.02, 0.24));
        s.spark.position.set(lerp(40, hp.x, sp), lerp(-60, hp.y, sp), lerp(-200, hp.z, sp));
        s.spark.scale.setScalar(lerp(1.4, 0.5, sp)); s.spark.visible = k < 0.25;
        hu.uGlow.value = seg(k, 0.24, 0.34) * (1 - seg(k, 0.5, 0.62));
        hu.uClose.value = ease(seg(k, 0.36, 0.62));
        hu.uLine.value = 1 - ease(seg(k, 0.64, 0.74)) * 0.985;
        s.hole.visible = k < 0.75;
        const sh = seg(k, 0.745, 1);
        s.shock.position.copy(hp); s.shock.quaternion.copy(cam.quaternion);
        s.shock.scale.setScalar(4 + Math.pow(sh, 0.6) * 1500); s.shock.material.opacity = sh > 0 ? (1 - sh) * 0.9 : 0;
        if (k >= 0.745 && !s.popped) { s.popped = true; this.game.post.u.uFlash.value = 0.85; this.game.post.u.uFlashCol.value.set(1, 0.93, 0.8); this.game.audio.play('portal', { vol: 0.8 }); }
        if (k < 0.1) s.popped = false;
        break;
      }
      case 'stitches': {
        const pu = this.planet.material.uniforms;
        this.planet.position.set(0, -395, -900);
        this.planet.rotation.set(0.25, 1.0 + t * 0.012, 0.1);
        s.pivot.position.copy(this.planet.position); s.pivot.rotation.y = this.planet.rotation.y * 0.6;
        pu.uTime.value = t;
        const heal = ease(seg(k, 0.16, 0.88));
        pu.uHeal.value = heal;
        const a = lerp(-0.5, 0.25, ease(k));                       // the sun comes round
        pu.uSunDir.value.set(Math.sin(a), 0.45, Math.cos(a)).normalize();
        const bu = s.band.material.uniforms;
        bu.uTime.value = t; bu.uLetGo.value = seg(k, 0.06, 0.72) * 1.2;
        s.band.scale.setScalar(1 + bu.uLetGo.value * 0.05);
        // the motes: each leaves the band when its realm lets go, and falls home
        const p = s.motes.geometry.attributes.position, c = s.motes.geometry.attributes.color;
        for (let i = 0; i < s.from.length; i++) {
          const q = ease(seg(k, 0.08 + s.when[i], 0.3 + s.when[i]));
          const f = s.from[i], g = s.to[i];
          const lift = Math.sin(q * Math.PI) * 30;
          p.setXYZ(i, lerp(f.x, g.x, q) + lift * 0.2, lerp(f.y, g.y, q) + lift, lerp(f.z, g.z, q));
          const vis = (q > 0.002 ? 1 : 0) * (1 - seg(q, 0.9, 1));
          c.setXYZ(i, s.base[i * 3] * vis, s.base[i * 3 + 1] * vis, s.base[i * 3 + 2] * vis);
        }
        p.needsUpdate = true; c.needsUpdate = true;
        cam.position.set(lerp(-60, 60, ease(k)), lerp(30, 70, k), 0);
        cam.lookAt(_v.set(0, lerp(-250, -190, ease(k)), -900));
        cam.fov = lerp(60, 52, k);
        break;
      }
      case 'rain': case 'morning': {
        const R = this.rain, morning = s.id === 'morning';
        const su = this.sky.material.uniforms;
        su.uTime.value = t;
        const dawn = morning ? 1 : lerp(0.02, 0.5, ease(seg(k, 0.25, 1)));
        su.uDawn.value = dawn; su.uScar.value = morning ? 0 : 1 - ease(seg(k, 0.3, 0.85)); su.uSunY.value = morning ? 0.16 : -0.12;
        this.sky.position.copy(cam.position);
        this.sky.rotation.y = morning ? Math.PI : 0;        // by morning the sun is over the plaza, behind the camera's shoulder
        this.scene.background.setRGB(0, 0, 0);
        R.hemi.intensity = morning ? 2.2 : lerp(1.6, 3.2, dawn); R.sun.intensity = morning ? 1.7 : dawn * 0.8;
        R.doorLight.intensity = morning ? 20 : 70; R.pool.material.uniforms.uK.value = morning ? 0.25 : 1;
        if (this.scene.fog) { this.scene.fog.color.setRGB(lerp(0.05, 0.42, dawn), lerp(0.06, 0.48, dawn), lerp(0.08, 0.58, dawn)); this.scene.fog.far = lerp(190, 700, dawn); }
        // rain: ordinary rain
        const p = R.rainMesh.geometry.attributes.position;
        for (let i = 0; i < p.count; i += 2) {
          let y = p.getY(i) - dt * 26; if (y < 0) y += 30;
          p.setY(i, y); p.setY(i + 1, y - 0.9);
        }
        p.needsUpdate = true;
        R.rainMesh.material.opacity = morning ? 0.12 : 0.42;
        const vey = R.vey;
        if (morning) {
          vey.position.set(0, 0, -15); vey.rotation.set(0, 0.25, 0);
          // the little blue light answers
          const said = s.lines[1].done ? clamp((this.shotT - s.lines[1].t0) / 0.5, 0, 1) : 0;
          const talk = said * (0.7 + 0.3 * Math.abs(Math.sin(t * 11) * Math.sin(t * 3.1)));
          R.dev.material.color.setRGB(0.3 + 2.6 * talk, 1.0 + 3.0 * talk, 1.4 + 3.4 * talk);
          R.devLight.intensity = 0.5 + 3.0 * talk;
          R.body.rotation.x = lerp(0.07, -0.05, ease(said));
          cam.position.set(lerp(2.6, 2.1, k), 1.5, lerp(-9.2, -10.2, ease(k)));
          cam.lookAt(_v.set(0.1, 1.5, -15));
          cam.fov = 33;
        } else {
          // out of the doorway, across the plaza, and then she stops and looks up
          const w = ease(seg(k, 0.06, 0.62));
          const step = (1 - seg(k, 0.56, 0.62)) * (k > 0.06 ? 1 : 0);
          vey.position.set(0.4 * Math.sin(w * 3), Math.abs(Math.sin(this.shotT * 5.2)) * 0.05 * step, lerp(-34.5, -9.5, w));
          vey.rotation.set(0, 0, Math.sin(this.shotT * 5.2) * 0.03 * step);
          R.body.rotation.x = lerp(0.05, -0.16, ease(seg(k, 0.64, 0.8)));
          const play = seg(k, 0.66, 0.74) * (0.75 + 0.25 * Math.sin(t * 7));
          R.dev.material.color.setRGB(0.25 * play, 1.6 * play, 2.6 * play);
          R.devLight.intensity = 1.6 * play;
          cam.position.set(lerp(7.5, 3.4, ease(k)), lerp(1.9, 1.25, ease(k)), lerp(-2, -3.8, ease(k)));
          cam.lookAt(_v.set(0, lerp(4.2, 1.9, ease(k)), lerp(-30, -16, ease(k))));
          cam.fov = lerp(46, 40, k);
        }
        break;
      }
      case 'storm': {
        const su = this.sky.material.uniforms, wu = s.wall.uniforms;
        this.sky.position.copy(cam.position); this.sky.rotation.y = 0;
        const dawn = lerp(0.3, 1, ease(seg(k, 0.15, 0.95)));
        su.uDawn.value = dawn; su.uScar.value = 0; su.uTime.value = t;
        if (this.scene.fog) this.scene.fog.color.setRGB(lerp(0.16, 0.86, dawn), lerp(0.2, 0.68, dawn), lerp(0.3, 0.6, dawn));
        for (const L of s.land) L.mat.color.copy(L.base).multiplyScalar(lerp(0.9, 2.3, dawn)).offsetHSL(0, 0, 0);
        // it churns, slows, stops; then there is less of it, and then none
        s.churn = (s.churn || 0) + dt * (1 - ease(seg(k, 0.05, 0.36)));
        wu.uTime.value = s.churn;
        wu.uGone.value = ease(seg(k, 0.36, 0.92));
        s.boltT = (s.boltT || 0) - dt;
        if (k < 0.3 && s.boltT <= 0) { s.boltT = 0.35 + Math.random() * 0.9; s.bolt = 1; wu.uBoltX.value = 0.2 + Math.random() * 0.6; if (dt > 0) this.game.audio.play('thunder', { vol: 0.35 }); }
        s.bolt = Math.max(0, (s.bolt || 0) - dt * 4);
        wu.uBolt.value = s.bolt;
        s.sunGlow.material.uniforms.uK.value = ease(seg(k, 0.4, 0.95));
        s.sunGlow.position.y = lerp(20, 130, ease(k));
        su.uSunY.value = (s.sunGlow.position.y - cam.position.y) / (1300 + cam.position.z);
        for (const L of s.lumps) {
          const q = ease(seg(k, L.at, L.at + 0.45));
          L.L.position.y = L.rest + L.up * (1 - q) + Math.sin(t * 0.8 + L.up) * 1.5 * (1 - q);
          L.L.rotation.z = L.tilt * (1 - q); L.L.rotation.y = t * 0.03 * (1 - q) + L.up;
        }
        cam.position.set(lerp(-3, 2, k), lerp(2.2, 12, ease(k)), lerp(34, 10, ease(k)));
        cam.lookAt(_v.set(0, lerp(70, 110, ease(k)), -900));
        cam.fov = 50;
        break;
      }
      case 'road': {
        const tt = loop ? s.dur + (this.overT = (this.overT || 0) + dt) : this.shotT;
        s.roadMat.uniforms.uTime.value = t;
        this.stars.rotation.y = t * 0.002;
        // dark; lamps; a moment; and away
        const on = tt < 1.9 ? 0 : tt < 2.05 ? 1 : tt < 2.2 ? 0.15 : 1;
        const go = Math.max(0, tt - 4.6), v = Math.min(95, 15 * go), dist = go < 95 / 15 ? 7.5 * go * go : 7.5 * (95 / 15) ** 2 + 95 * (go - 95 / 15);
        const sCar = 26 + dist;
        K.beams = true;
        setLamps(K, on, 0x40e8ff);
        K.keyLight.intensity = 0; K.key.visible = false;
        const x = s.cx(sCar), y = s.cy(sCar);
        K.g.visible = !loop && sCar < s.LEN - 40;
        K.g.position.set(x, y + 0.95, -sCar);
        K.g.rotation.set(Math.atan2(s.cy(sCar + 2) - y, 2) + (go > 0 && go < 1.2 ? -0.03 : 0), -Math.atan2(s.cx(sCar + 2) - x, 2), 0);
        for (const w of K.wheels) w.rotation.x -= (v * dt) / 0.36;
        s.roadMat.uniforms.uLit.value = on ? clamp((sCar + 120 + go * 260) / s.LEN, 0, 1.2) : 0;
        s.roadMat.uniforms.uCar.value = on && K.g.visible ? sCar / s.LEN : 0;
        if (on && !s.lit) { s.lit = true; this.game.audio.play('powerup', { vol: 0.5 }); }
        if (go > 0 && !s.gone) { s.gone = true; this.game.audio.play('boostStart', { vol: 0.9 }); }
        // low behind it while it waits; then the camera stays, and rises, and watches it go
        const rise = ease(seg(tt, 4.6, 12));
        cam.position.set(lerp(-3.4, -6, rise), lerp(1.15, 26, rise), lerp(-17, -4, rise));
        const look = Math.min(sCar, 26 + 420 * rise + 30);
        cam.lookAt(_v.set(s.cx(look) * 0.85, s.cy(look) + lerp(0.8, 6, rise), -look));
        cam.fov = lerp(50, 44, rise);
        break;
      }
    }
  }
}
