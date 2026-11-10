// The story's last act, as things on (or beside) the road.
// Institute: Vey's archive holograms (pickups), the Engine bore, the Keystone's cradle, the launch rail.
// Orbit: the windows the fold has left open onto every realm crossed, Kestrel One's flight recorders
// (pickups) and its wreck.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Entity, placeOnTrack } from './base.js';
import { textPanel } from '../world/textures.js';
import { U } from '../world/materials.js';
import { REALMS } from '../world/realms.js';

const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const _v = new THREE.Vector3();

/** A line of lettering that always faces the camera. */
function label(lines, fg, glow, w = 6) {
  // sized to fit: the longest of these runs to two dozen letters
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const x = c.getContext('2d'), text = lines[0];
  let px = 46;
  do { x.font = `bold ${px}px Orbitron, Rajdhani, sans-serif`; px -= 2; } while (x.measureText(text).width > 480 && px > 14);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = fg; x.shadowColor = glow; x.shadowBlur = 16;
  x.fillText(text, 256, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1.6, 1.6, 1.6), transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(w, w / 4, 1);
  return sp;
}

// ------------------------------------------------------------------ hologram
/** Light that is only an outline, banded with scan lines, and never quite steady. */
function holoMaterial(color) {
  return new THREE.ShaderMaterial({
    ...ADD, side: THREE.DoubleSide,
    uniforms: { uTime: U.time, uColor: { value: new THREE.Color(color) }, uAlpha: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec3 vN, vV; varying float vY;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); vY = position.y;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uAlpha; uniform vec3 uColor;
      varying vec3 vN, vV; varying float vY;
      void main() {
        float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5);
        float scan = 0.6 + 0.4 * sin(vY * 46.0 - uTime * 7.0);
        float glitch = step(0.93, fract(sin(floor(uTime * 9.0) * 12.9898) * 43758.5453));
        float band = glitch * step(0.5, fract(vY * 2.3 + uTime * 3.0));
        float a = (0.2 + rim * 1.1) * scan * (1.0 - band * 0.7) * uAlpha;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
}

let _figure = null;
/** Dr. Vey as the archive remembers her: a standing figure in a lab coat, reading from a tablet. */
export function figureGeometry() {
  if (_figure) return _figure;
  const parts = [];
  const add = (g, x, y, z, rx = 0, rz = 0) => { g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); parts.push(g.toNonIndexed()); };
  for (const sd of [-1, 1]) add(new THREE.CylinderGeometry(0.1, 0.075, 0.86, 8), sd * 0.11, 0.43, 0);
  add(new THREE.CylinderGeometry(0.2, 0.33, 1.02, 12, 1, true), 0, 1.04, 0);                 // the coat
  add(new THREE.SphereGeometry(0.25, 12, 8).scale(1.12, 0.46, 0.78), 0, 1.5, 0);              // shoulders
  add(new THREE.CylinderGeometry(0.05, 0.06, 0.12, 8), 0, 1.63, 0);
  add(new THREE.SphereGeometry(0.15, 12, 10).scale(0.92, 1.08, 1), 0, 1.8, 0.01);             // head
  add(new THREE.SphereGeometry(0.075, 8, 6), 0, 1.9, -0.13);                                  // hair, pinned up
  add(new THREE.CylinderGeometry(0.055, 0.045, 0.72, 8), -0.31, 1.17, 0, 0, -0.07);           // left arm, at her side
  add(new THREE.CylinderGeometry(0.055, 0.05, 0.4, 8), 0.3, 1.32, 0.04, 0.2, 0.08);           // right arm, bent
  add(new THREE.CylinderGeometry(0.05, 0.042, 0.36, 8), 0.26, 1.13, 0.24, 1.25, 0);
  add(new THREE.BoxGeometry(0.24, 0.32, 0.02), 0.18, 1.2, 0.44, -0.5, 0);                     // the tablet
  _figure = mergeGeometries(parts);
  _figure.scale(1.75, 1.75, 1.75);
  _figure.computeVertexNormals();
  return _figure;
}

/**
 * An archive terminal in the Institute, still running: Vey's hologram stands in the road, dictating the log
 * it holds. Drive through it and ECHO plays the recording.
 */
export class HoloLog extends Entity {
  constructor(mgr, s, d, index, tag) {
    super(mgr, s, d);
    this.kind = 'deco';
    this.item = 'log'; this.index = index;
    const pink = new THREE.Color(1.0, 0.5, 0.82);
    this.mat = holoMaterial(pink.clone().multiplyScalar(2.2));
    this.figure = new THREE.Mesh(figureGeometry(), this.mat);
    // the projector: a plate in the floor and the cone of light it throws
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 0.12, 24), new THREE.MeshStandardMaterial({ color: 0x20262e, roughness: 0.5, metalness: 0.7 }));
    plate.position.y = 0.06;
    this.rim = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.05, 6, 40), new THREE.MeshBasicMaterial({ color: pink.clone().multiplyScalar(3) }));
    this.rim.rotation.x = Math.PI / 2; this.rim.position.y = 0.14;
    this.cone = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.2, 3.6, 20, 1, true), new THREE.MeshBasicMaterial({ color: pink.clone().multiplyScalar(0.5), opacity: 0.13, side: THREE.DoubleSide, ...ADD }));
    this.cone.position.y = 1.9;
    // the recording itself: a data core turning over her head, on a thread of light to the ceiling
    this.core = new THREE.Group();
    this.core.add(
      new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 3.0) })),
      new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), new THREE.MeshBasicMaterial({ color: pink.clone().multiplyScalar(2.4), wireframe: true })),
    );
    this.core.position.y = 4.5;
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 6, 6, 1, true), new THREE.MeshBasicMaterial({ color: pink.clone().multiplyScalar(1.6), opacity: 0.6, ...ADD }));
    this.beam.position.y = 8;
    this.tagSprite = label([`ARCHIVE · ${tag}`], '#ffd0ee', '#ff6ac8', 5.2);
    this.tagSprite.position.y = 5.7;
    this.obj.add(plate, this.rim, this.cone, this.figure, this.core, this.beam, this.tagSprite);
    placeOnTrack(this.obj, this.track, s, d, 0);
    this.fade = 1;
  }
  update(dt, t, car) {
    this.core.rotation.y += dt * 1.6; this.core.rotation.x = Math.sin(t * 1.1 + this.s) * 0.4;
    this.core.position.y = 4.5 + Math.sin(t * 2 + this.s) * 0.15;
    this.figure.rotation.y = Math.sin(t * 0.5 + this.s) * 0.3;
    this.rim.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
    const ds = car.s - this.s;
    if (this.taken || this.missed) {
      // the projection folds down into its plate (or, driven past, simply gives up)
      this.fade = Math.max(0, this.fade - dt * (this.taken ? 3.2 : 1.2));
      this.mat.uniforms.uAlpha.value = this.fade;
      this.figure.scale.set(1 + (1 - this.fade) * 0.5, this.taken ? this.fade : 1, 1 + (1 - this.fade) * 0.5);
      this.cone.material.opacity = 0.13 * this.fade; this.beam.material.opacity = 0.6 * this.fade;
      this.tagSprite.material.opacity = this.fade;
      if (this.taken) { this.core.position.lerp(_v.copy(car.pos).sub(this.obj.position).applyQuaternion(this.obj.quaternion.clone().invert()), 1 - Math.exp(-dt * 9)); this.core.scale.setScalar(Math.max(0.05, this.fade)); }
      if (this.fade <= 0) this.kill();
      return;
    }
    if (ds > -3.5 && ds < 7 && Math.abs(car.d - this.d) < 5.2 && car.h < 6) { this.taken = true; this.game.onStoryItem(this); }
    else if (ds >= 7) this.missed = true;
  }
}

// ------------------------------------------------------------------ the Keystone's cradle
/** The cage the Keystone was built to sit in, at the far end of the Engine bore. It comes aboard by itself. */
export class Cradle extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    this.kind = 'deco';
    this.h = 3.2;
    const gold = new THREE.Color(3.0, 2.2, 0.9), pale = new THREE.Color(1.2, 2.2, 2.6);
    this.rings = [0, 1, 2].map((i) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(1.5 - i * 0.32, 0.07, 6, 40), new THREE.MeshBasicMaterial({ color: i === 1 ? pale : gold }));
      r.rotation.set(i * 1.2, i * 0.8, 0);
      return r;
    });
    // four claws around the place where the Keystone is not
    this.claws = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 5), new THREE.MeshBasicMaterial({ color: gold }));
      const a = (k / 4) * Math.PI * 2;
      c.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55); c.rotation.z = Math.cos(a) * 1.2; c.rotation.x = -Math.sin(a) * 1.2;
      this.claws.add(c);
    }
    const halo = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.75, 0.3), opacity: 0.16, ...ADD }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 16, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.1, 0.45), opacity: 0.45, ...ADD }));
    const tag = label(['KEYSTONE CRADLE'], '#ffe6b0', '#ffb040', 5.4);
    tag.position.y = 2.9;
    this.obj.add(...this.rings, this.claws, halo, beam, tag);
    placeOnTrack(this.obj, this.track, s, 0, this.h);
  }
  update(dt, t, car) {
    this.rings.forEach((r, i) => { r.rotation.x += dt * (0.7 + i * 0.35); r.rotation.y += dt * (0.5 - i * 0.3); });
    this.claws.rotation.y -= dt * 0.8;
    if (car.s > this.s - 45) {
      const p = this.obj.position;
      p.lerp(car.pos, 1 - Math.exp(-dt * 5));
      if (p.distanceTo(car.pos) < 4 || car.s > this.s + 6) { this.game.onCradle(this); this.kill(); }
    }
  }
}

// ------------------------------------------------------------------ the Engine bore
/** One hoop of the bore: an ellipse wide enough to span the road and low enough to clear the ceiling. */
const HOOP_W = 10.1, HOOP_H = 5.5, HOOP_Y = 5.3;
let _hoopGeo = null, _stripGeo = null;
function hoopGeo() { return _hoopGeo || (_hoopGeo = new THREE.TorusGeometry(1, 0.075, 8, 72).scale(HOOP_W, HOOP_H, 9)); }
function stripGeo() { return _stripGeo || (_stripGeo = new THREE.TorusGeometry(0.93, 0.016, 5, 72).scale(HOOP_W, HOOP_H, 9)); }

/**
 * The Meridian Engine's primary bore: the road runs down the middle of the machine, hoop after hoop. It is
 * still trying to fire (a pulse runs down it, over and over), and it wakes properly once the cradle is aboard.
 */
export class EngineBore extends Entity {
  constructor(mgr, s, count, spacing, withSign) {
    super(mgr, s + (count - 1) * spacing * 0.5, 0);
    this.kind = 'deco';
    this.obj.matrixAutoUpdate = false;
    this.hoops = [];
    const frame = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.42, metalness: 0.75 });
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(hoopGeo(), frame);
      const strip = new THREE.Mesh(stripGeo(), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      ring.position.y = strip.position.y = HOOP_Y;
      const runners = [0, 1, 2].map(() => {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 1.6) }));
        g.add(r); return r;
      });
      g.add(ring, strip);
      placeOnTrack(g, this.track, s + i * spacing, 0, 0);
      this.obj.add(g);
      this.hoops.push({ g, strip, runners, s: s + i * spacing, i });
    }
    if (withSign) {
      const tex = textPanel(['MERIDIAN ENGINE · PRIMARY BORE', 'NO ENTRY WHILE THE FOLD IS OPEN'], { w: 1024, h: 256, bg: '#14100a', fg: '#ffd88a', font: 'bold 38px Orbitron, Rajdhani, sans-serif', glow: '#ff9a20', border: '#6a4a16' });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.25), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.5, 1.5, 1.5) }));
      placeOnTrack(sign, this.track, s - 10, 0, 8.6);
      this.obj.add(sign);
    }
    this.wake = 0;
  }
  update(dt, t) {
    this.wake += ((this.game.run.cradle ? 1 : 0) - this.wake) * (1 - Math.exp(-dt * 1.5));
    const w = this.wake, rate = 3.2 + w * 5;
    for (const h of this.hoops) {
      // a pulse travelling down the bore, toward the cradle
      const p = Math.pow(Math.max(0, Math.sin(t * rate - h.i * 0.8 - this.s * 0.01)), 5);
      const k = 0.28 + p * 2.6 + w * 0.9;
      h.strip.material.color.setRGB((1.0 - w * 0.55) * k, (0.72 + w * 0.2) * k, (0.26 + w * 0.95) * k);
      const dir = h.i % 2 ? -1 : 1;
      h.runners.forEach((r, j) => {
        const a = t * (0.9 + w * 2.2) * dir + j * 2.094 + h.i;
        r.position.set(Math.cos(a) * HOOP_W * 0.93, HOOP_Y + Math.sin(a) * HOOP_H * 0.93, 0);
        r.rotation.z = a;
        r.visible = r.position.y > 0.2;
      });
    }
  }
}

// ------------------------------------------------------------------ the launch rail
/**
 * The last stretch of the Institute: accelerator hoops down a straight bore, and the fold open at the end of
 * it. Each hoop the car passes throws it forward (there is no aiming to do; the hoops span the road).
 */
export class LaunchRail extends Entity {
  constructor(mgr, s, count, spacing, first, total) {
    super(mgr, s + (count - 1) * spacing * 0.5, 0);
    this.kind = 'deco';
    this.obj.matrixAutoUpdate = false;
    this.hoops = [];
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const ring = new THREE.Mesh(hoopGeo(), mat);
      ring.position.y = HOOP_Y;
      // chevrons on the floor, pointing the way
      const chev = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.2, 2.6), opacity: 0.7, side: THREE.DoubleSide, ...ADD }));
      chev.rotation.x = -Math.PI / 2; chev.position.set(0, 0.06, 0);
      g.add(ring, chev);
      placeOnTrack(g, this.track, s + i * spacing, 0, 0);
      this.obj.add(g);
      this.hoops.push({ g, mat, chev, s: s + i * spacing, n: first + i, hit: 0, passed: false });
    }
    this.total = total;
  }
  update(dt, t, car) {
    for (const h of this.hoops) {
      h.hit = Math.max(0, h.hit - dt * 2.5);
      // light chases down the rail toward the fold, faster than the car
      const p = Math.pow(Math.max(0, Math.sin(t * 9 - h.n * 0.9)), 4);
      const k = 0.5 + p * 2.2 + h.hit * 5;
      h.mat.color.setRGB(0.35 * k, 1.0 * k, 1.15 * k);
      h.chev.material.opacity = 0.25 + p * 0.6;
      h.g.scale.setScalar(1 + h.hit * 0.06);
      if (!h.passed && car.s > h.s) {
        h.passed = true; h.hit = 1;
        this.game.onLaunchHoop(h.n, this.total);
      }
    }
  }
}

// ------------------------------------------------------------------ orbit: windows onto the realms
function windowMaterial(realm) {
  const sky = realm.sky, pal = realm.terrain.palette;
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false,
    uniforms: {
      uTime: U.time, uSeed: { value: Math.random() * 10 },
      uTop: { value: new THREE.Color(sky.top) }, uHor: { value: new THREE.Color(sky.horizon) }, uSun: { value: new THREE.Color(sky.sun) },
      uGround: { value: new THREE.Color(pal[0]) }, uGround2: { value: new THREE.Color(pal[2]) }, uAccent: { value: new THREE.Color(realm.accentHex) },
      uFog: { value: new THREE.Color(realm.fog.color) },
    },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uSeed; uniform vec3 uTop, uHor, uSun, uGround, uGround2, uAccent, uFog;
      varying vec2 vUv;
      float h1(float x) { return fract(sin(x * 127.1 + uSeed) * 43758.5453); }
      float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h1(i), h1(i + 1.0), f); }
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        // the view through: a sky, a far ridge, a near ridge, and the road running into it
        float drift = uTime * 0.03;
        vec3 col = mix(uHor, uTop, smoothstep(-0.1, 0.9, p.y));
        col += uSun * 0.9 * smoothstep(0.22, 0.0, length(p - vec2(0.35, 0.3)));
        float far = -0.05 + n1(p.x * 2.2 + drift + 3.0) * 0.34 + n1(p.x * 7.0 + drift * 2.0) * 0.07;
        col = mix(col, mix(uGround2, uFog, 0.55), smoothstep(0.012, -0.012, p.y - far));
        float near = -0.42 + n1(p.x * 3.4 - drift * 3.0 + 9.0) * 0.26 + n1(p.x * 11.0 - drift * 5.0) * 0.05;
        col = mix(col, uGround * 0.75, smoothstep(0.012, -0.012, p.y - near));
        float road = smoothstep(0.03 + (-p.y - 0.4) * 0.5, 0.0, abs(p.x - 0.1 * sin(p.y * 3.0))) * step(p.y, -0.45);
        col = mix(col, vec3(0.05), road * 0.8);
        // the torn edge of the window: the realm's own colour, crawling
        float a = atan(p.y, p.x);
        float edge = 0.86 + 0.06 * sin(a * 7.0 + uTime * 1.3 + uSeed) + 0.04 * sin(a * 13.0 - uTime * 2.1);
        float rim = smoothstep(edge - 0.12, edge, r);
        col = mix(col * 0.8, uAccent * 1.9, rim);
        if (r > edge + 0.07 + 0.05 * sin(a * 5.0 - uTime)) discard;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

/**
 * A place where the fold is worn through: a window, hanging outside the tunnel, onto one of the realms the
 * Courier crossed to get here.
 */
export class RealmWindow extends Entity {
  constructor(mgr, s, realmIndex, side) {
    super(mgr, s, 0);
    this.kind = 'deco';
    const realm = REALMS[realmIndex];
    const tb = this.track.tube(s, {}) || { rd: 12, rh: 12, c: 2 };
    const R = 24;
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(R, 48), windowMaterial(realm));
    const accent = new THREE.Color(realm.accentHex);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(R * 0.98, 0.22, 6, 64), new THREE.MeshBasicMaterial({ color: accent.clone().multiplyScalar(2.2), fog: false }));
    const tag = label([`${realm.numeral} · ${realm.name.toUpperCase()}`], '#ffffff', realm.accent, 30);
    tag.position.y = -R - 4.5;
    this.obj.add(this.disc, this.ring, tag);
    this.d = side * (tb.rd + R + 46); this.h = tb.c + 16;
    // stand it out beyond the tunnel's wall, turned to face the car as it comes
    placeOnTrack(this.obj, this.track, s, this.d, this.h, side * -0.8);
    this.spin = side;
  }
  update(dt) { this.ring.rotation.z += dt * 0.25 * this.spin; }
}

// ------------------------------------------------------------------ orbit: Kestrel One
/** A flight recorder, adrift in the tunnel and still pinging. Fly through it and ECHO plays what is on it. */
export class Recorder extends Entity {
  constructor(mgr, s, x, y, index) {
    super(mgr, s, 0);
    this.kind = 'deco';
    this.item = 'recorder'; this.index = index;
    const tb = this.track.tube(s, {}) || { rd: 12, rh: 12, c: 2 };
    this.d = x * tb.rd * 0.6; this.h = tb.c + y * tb.rh * 0.6;
    this.rd = tb.rd; this.rh = tb.rh; this.c = tb.c;
    const orange = new THREE.Color(3.2, 1.25, 0.25);
    this.box = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 2.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 0.36, 0.05) }));
    this.box.add(body);
    for (const z of [-0.55, 0.55]) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.54, 1.04, 0.22), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.3, 1.3, 1.3) })); st.position.z = z; this.box.add(st); }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.5, 1.5) }));
    mast.position.set(0.4, 1.1, -0.6);
    this.strobe = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.strobe.position.set(0.4, 1.9, -0.6);
    this.box.add(mast, this.strobe);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(2.8, 0.07, 6, 48), new THREE.MeshBasicMaterial({ color: orange }));
    // the ping: a ring that swells out of it and fades
    this.ping = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 5, 48), new THREE.MeshBasicMaterial({ color: orange, opacity: 1, ...ADD }));
    const glow = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.45, 0.1), opacity: 0.14, ...ADD }));
    const tag = label([`KESTREL ONE · RECORDER ${index + 1}`], '#ffe0b0', '#ff8a20', 7);
    tag.position.y = 4;
    this.obj.add(this.box, this.halo, this.ping, glow, tag);
    this.f = placeOnTrack(this.obj, this.track, s, this.d, this.h);
  }
  update(dt, t, car) {
    this.box.rotation.x += dt * 0.5; this.box.rotation.y += dt * 0.8;
    const ph = (t * 0.8 + this.index * 0.3) % 1;
    this.ping.scale.setScalar(2.6 + ph * 9); this.ping.material.opacity = (1 - ph) * 0.9;
    const blink = (t * 1.4) % 1 < 0.12 ? 1 : 0.06;
    this.strobe.material.color.setRGB(6 * blink, 6 * blink, 6 * blink);
    this.halo.rotation.z += dt * 0.6;
    const ds = this.s - car.s;
    if (this.done) return;
    // it drifts toward the car's line as the car closes: enough to reward aiming for it, not enough to do it for you
    if (ds < 70 && ds > 0) {
      const k = Math.min(1, dt * 3.2 / (Math.hypot(car.d - this.d, car.h - this.h) || 1));
      this.d += (car.d - this.d) * k; this.h += (car.h - this.h) * k;
      placeOnTrack(this.obj, this.track, this.s, this.d, this.h);
    }
    if (ds < 3.5 && ds > -7) {
      if (Math.hypot(car.d - this.d, car.h - this.h) < 5.5) { this.done = true; this.game.onStoryItem(this); this.kill(); }
    } else if (ds <= -7) this.done = true;
  }
}

/**
 * The first Kestrel, where the fold left it: dark, turning slowly, one tail light still trying. It is scenery
 * (nothing to hit), and its last recorder floats beside it.
 */
export class WreckOne extends Entity {
  constructor(mgr, s, side) {
    super(mgr, s, 0);
    this.kind = 'deco';
    const tb = this.track.tube(s, {}) || { rd: 12, rh: 12, c: 2 };
    this.d = side * tb.rd * 0.5; this.h = tb.c + tb.rh * 0.05;
    const scorched = new THREE.MeshStandardMaterial({ color: 0x6a625a, roughness: 0.8, metalness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.6, metalness: 0.4 });
    const cm = mgr.game.carModel;
    this.hull = cm.exterior.clone(true);
    this.hull.visible = true;
    this.tails = [];
    this.hull.traverse((m) => {
      if (!m.isMesh) return;
      m.castShadow = false;
      const src = m.material;
      if (src.blending === THREE.AdditiveBlending) { m.visible = false; return; }
      if (src.isMeshBasicMaterial) {
        // lamps and light strips: all dead, except one tail light
        m.material = new THREE.MeshBasicMaterial({ color: 0x050505 });
        if (src === cm.tailMat) this.tails.push(m);
      } else m.material = src === cm.paint ? scorched : dark;
    });
    this.hull.scale.setScalar(2.1);
    this.spinner = new THREE.Group();
    this.spinner.add(this.hull);
    this.spinner.rotation.set(0.5, 0.3, 2.4);
    // what came off it, still keeping it company
    this.bits = [];
    for (let k = 0; k < 14; k++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.2 + Math.random() * 0.7, 0.05 + Math.random() * 0.2, 0.2 + Math.random() * 0.9), k % 3 ? dark : scorched);
      b.userData = { r: 5 + Math.random() * 6, a: Math.random() * 6.28, y: (Math.random() - 0.5) * 5, w: (0.1 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1) };
      this.bits.push(b); this.obj.add(b);
    }
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(5.5, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.3, 0.1), opacity: 0.08, ...ADD }));
    const tag = label(['KESTREL MK-I'], '#ffd0b0', '#ff5a20', 7);
    tag.position.y = 6.5;
    // enough light of its own to be read against the dark
    const lamp = new THREE.PointLight(0xffd0a8, 420, 60, 1.5);
    lamp.position.set(-side * 5, 4, 7);
    this.obj.add(this.spinner, beacon, tag, lamp);
    placeOnTrack(this.obj, this.track, s, this.d, this.h);
  }
  update(dt, t) {
    this.spinner.rotation.x += dt * 0.07; this.spinner.rotation.y += dt * 0.11;
    // the tail light: mostly out, sometimes not
    const on = Math.sin(t * 2.3) > 0.55 && Math.sin(t * 17) > -0.3 ? 1 : 0.03;
    for (const m of this.tails) m.material.color.setRGB(3.6 * on, 0.14 * on, 0.18 * on);
    for (const b of this.bits) {
      const u = b.userData; u.a += u.w * dt;
      b.position.set(Math.cos(u.a) * u.r, u.y + Math.sin(u.a * 0.7) * 0.6, Math.sin(u.a) * u.r);
      b.rotation.x += dt * u.w * 2; b.rotation.z += dt * u.w * 1.4;
    }
  }
}
