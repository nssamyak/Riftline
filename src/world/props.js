// Low-poly prop templates. Each template is packed non-indexed geometry (positions + colors + sway weights)
// split into a lit "solid" channel and an unlit HDR "glow" channel. Chunks stamp many templates into
// a single merged mesh per channel, so a whole forest chunk is ~2 draw calls.
import * as THREE from 'three';
import { RNG, ihash } from '../core/rng.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

const geoCache = new Map();
function base(key, make) {
  let g = geoCache.get(key);
  if (!g) { g = make(); if (g.index) g = g.toNonIndexed(); geoCache.set(key, g); }
  return g;
}
export const G = {
  box: (w = 1, h = 1, d = 1) => base(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)),
  cyl: (rt, rb, h, seg = 7, open = false) => base(`c${rt},${rb},${h},${seg},${open}`, () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open)),
  cone: (r, h, seg = 7) => base(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)),
  ico: (r = 1, det = 0) => base(`i${r},${det}`, () => new THREE.IcosahedronGeometry(r, det)),
  dodec: (r = 1, det = 0) => base(`d${r},${det}`, () => new THREE.DodecahedronGeometry(r, det)),
  oct: (r = 1) => base(`o${r}`, () => new THREE.OctahedronGeometry(r, 0)),
  tet: (r = 1) => base(`t${r}`, () => new THREE.TetrahedronGeometry(r, 0)),
  sphere: (r = 1, ws = 8, hs = 6, ps = 0, pl = Math.PI * 2, ts = 0, tl = Math.PI) => base(`s${r},${ws},${hs},${ps},${pl},${ts},${tl}`, () => new THREE.SphereGeometry(r, ws, hs, ps, pl, ts, tl)),
  torus: (R, r, rs = 6, ts = 12, arc = Math.PI * 2) => base(`T${R},${r},${rs},${ts},${arc}`, () => new THREE.TorusGeometry(R, r, rs, ts, arc)),
  plane: (w, h) => base(`p${w},${h}`, () => new THREE.PlaneGeometry(w, h)),
};

function makeMatrix(tf) {
  _p.set(tf.x || 0, tf.y || 0, tf.z || 0);
  _e.set(tf.rx || 0, tf.ry || 0, tf.rz || 0, 'YXZ');
  _q.setFromEuler(_e);
  const s = tf.s ?? 1;
  _s.set((tf.sx ?? 1) * s, (tf.sy ?? 1) * s, (tf.sz ?? 1) * s);
  return _m.compose(_p, _q, _s);
}

class Channel {
  constructor() { this.pos = []; this.col = []; this.sway = []; }
}

export class Tpl {
  constructor(seed = 1) {
    this.rng = new RNG(seed);
    this.solid = new Channel();
    this.glow = new Channel();
    this.swayAmp = 0;
  }
  add(geo, color, tf = {}, o = {}) {
    const pos = geo.attributes.position.array;
    const m = makeMatrix(tf);
    const e = m.elements;
    _c.set(color);
    const ch = o.glow ? this.glow : this.solid;
    const inten = o.glow ? (o.intensity ?? 2.5) : 1;
    const jit = o.jit ?? 0.1;
    const noise = o.noise || 0;
    const sw = o.sway ?? 1;
    for (let i = 0; i < pos.length; i += 9) {
      const j = 1 + (this.rng.next() - 0.5) * 2 * jit;
      for (let v = 0; v < 9; v += 3) {
        let x = pos[i + v], y = pos[i + v + 1], z = pos[i + v + 2];
        if (noise) {
          const h = ihash(Math.round(x * 100), Math.round(y * 100) * 7 + Math.round(z * 100) * 13, this.noiseSeed || 3) - 0.5;
          const l = Math.hypot(x, y, z) || 1;
          const f = 1 + h * noise;
          x *= f; y *= f; z *= f; void l;
        }
        ch.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
        ch.col.push(_c.r * j * inten, _c.g * j * inten, _c.b * j * inten);
        ch.sway.push(sw);
      }
    }
    return this;
  }
  /** amp: sway displacement (m) at the top of the template. */
  finish(amp = 0) {
    let maxY = 0.001;
    for (const ch of [this.solid, this.glow]) for (let i = 1; i < ch.pos.length; i += 3) maxY = Math.max(maxY, ch.pos[i]);
    const pack = (ch) => {
      const n = ch.pos.length / 3;
      const sway = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = Math.max(0, ch.pos[i * 3 + 1] / maxY);
        sway[i] = amp * ch.sway[i] * t * t;
      }
      return { pos: new Float32Array(ch.pos), col: new Float32Array(ch.col), sway, count: n };
    };
    return { solid: pack(this.solid), glow: pack(this.glow), height: maxY };
  }
}

// ------------------------------------------------------------------ accumulator (per chunk)
class GrowBuf {
  constructor(n = 4096) { this.a = new Float32Array(n); this.n = 0; }
  reserve(k) {
    if (this.n + k > this.a.length) {
      let cap = this.a.length * 2;
      while (cap < this.n + k) cap *= 2;
      const b = new Float32Array(cap); b.set(this.a.subarray(0, this.n)); this.a = b;
    }
  }
  view() { return this.a.slice(0, this.n); }
}
class AccChannel {
  constructor() { this.pos = new GrowBuf(); this.col = new GrowBuf(); this.sway = new GrowBuf(1024); this.verts = 0; }
}

export class Accum {
  constructor() { this.solid = new AccChannel(); this.glow = new AccChannel(); }
  /**
   * Stamp a template. Transform: translate (x,y,z) relative to chunk origin, rotateY, uniform scale, optional tint.
   */
  stamp(tpl, x, y, z, rotY = 0, scale = 1, tint = null, tilt = null, solidOnly = false) {
    const c = Math.cos(rotY) * scale, s = Math.sin(rotY) * scale;
    for (const key of solidOnly ? ['solid'] : ['solid', 'glow']) { // solidOnly: a dead place, no lit windows
      const src = tpl[key];
      if (!src.count) continue;
      const dst = this[key];
      const n = src.count;
      dst.pos.reserve(n * 3); dst.col.reserve(n * 3); dst.sway.reserve(n);
      const P = dst.pos.a, C = dst.col.a, S = dst.sway.a;
      let pi = dst.pos.n, ci = dst.col.n, si = dst.sway.n;
      const sp = src.pos, sc = src.col, ss = src.sway;
      const tr = tint ? tint.r : 1, tg = tint ? tint.g : 1, tb = tint ? tint.b : 1;
      for (let i = 0; i < n; i++) {
        let lx = sp[i * 3], ly = sp[i * 3 + 1] * scale, lz = sp[i * 3 + 2];
        if (tilt) { lx += tilt.x * ly; lz += tilt.z * ly; }
        P[pi++] = x + c * lx + s * lz;
        P[pi++] = y + ly;
        P[pi++] = z - s * lx + c * lz;
        if (key === 'solid') { C[ci++] = sc[i * 3] * tr; C[ci++] = sc[i * 3 + 1] * tg; C[ci++] = sc[i * 3 + 2] * tb; }
        else { C[ci++] = sc[i * 3]; C[ci++] = sc[i * 3 + 1]; C[ci++] = sc[i * 3 + 2]; }
        S[si++] = ss[i] * scale;
      }
      dst.pos.n = pi; dst.col.n = ci; dst.sway.n = si; dst.verts += n;
    }
  }
  /** Raw triangle soup push (already in chunk-local coords). */
  pushTri(key, ax, ay, az, bx, by, bz, cx, cy, cz, r, g, b, sway = 0) {
    const d = this[key];
    d.pos.reserve(9); d.col.reserve(9); d.sway.reserve(3);
    const P = d.pos.a, C = d.col.a, S = d.sway.a;
    let p = d.pos.n, c = d.col.n, s = d.sway.n;
    P[p++] = ax; P[p++] = ay; P[p++] = az; P[p++] = bx; P[p++] = by; P[p++] = bz; P[p++] = cx; P[p++] = cy; P[p++] = cz;
    for (let k = 0; k < 3; k++) { C[c++] = r; C[c++] = g; C[c++] = b; S[s++] = sway; }
    d.pos.n = p; d.col.n = c; d.sway.n = s; d.verts += 3;
  }
  geometry(key) {
    const d = this[key];
    if (!d.verts) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.pos.view(), 3));
    g.setAttribute('color', new THREE.BufferAttribute(d.col.view(), 3));
    g.setAttribute('aSway', new THREE.BufferAttribute(d.sway.view(), 1));
    g.computeBoundingSphere();
    return g;
  }
}

// ------------------------------------------------------------------ templates
const T = {};
function variants(name, n, fn) { T[name] = []; for (let i = 0; i < n; i++) T[name].push(fn(new Tpl(name.length * 1000 + i * 77 + 5), i)); }

function pineInto(t, h, layers, cols, snow = false, x = 0, z = 0) {
  const r = t.rng;
  t.add(G.cyl(0.18, 0.32, h * 0.35, 6), 0x4a3424, { x, z, y: h * 0.17 }, { sway: 0.2 });
  for (let i = 0; i < layers; i++) {
    const f = i / layers;
    const rad = (1 - f * 0.7) * h * 0.24;
    const ch = h * 0.34;
    const y = h * 0.25 + f * h * 0.6 + ch / 2;
    t.add(G.cone(rad, ch, 7), r.pick(cols), { x, z, y, ry: r.next() * 6 });
    if (snow) t.add(G.cone(rad * 0.7, ch * 0.42, 7), 0xf2f6ff, { x, z, y: y + ch * 0.32, ry: r.next() * 6 }, { jit: 0.04 });
  }
}

function buildAll() {
  // ---------------- forest
  variants('pine', 3, (t, i) => { pineInto(t, 13 + i * 3, 4, [0x2a5a2a, 0x2f6a30, 0x23502a]); return t.finish(0.35); });
  variants('oak', 3, (t, i) => {
    const r = t.rng;
    const h = 7 + i * 1.5;
    t.add(G.cyl(0.35, 0.6, h * 0.6, 6), 0x5a3e28, { y: h * 0.3 }, { sway: 0.1 });
    t.add(G.cyl(0.15, 0.25, 2.5, 5), 0x5a3e28, { y: h * 0.55, x: 0.8, rz: -0.7 });
    for (let k = 0; k < 6; k++) {
      t.add(G.ico(r.range(1.6, 2.6), 0), r.pick([0x4a7a2a, 0x5a8a30, 0x3e6a26, 0x6a9a3a]),
        { x: r.range(-1.8, 1.8), y: h * 0.7 + r.range(-0.5, 2.2), z: r.range(-1.8, 1.8), ry: r.next() * 6 });
    }
    return t.finish(0.3);
  });
  variants('birch', 2, (t, i) => {
    const r = t.rng; const h = 11 + i * 2;
    t.add(G.cyl(0.16, 0.22, h * 0.8, 6), 0xe8e4d8, { y: h * 0.4 }, { sway: 0.4 });
    for (let k = 0; k < 6; k++) t.add(G.box(0.34, 0.06, 0.34), 0x222222, { y: r.range(1, h * 0.7), ry: r.next() * 3 });
    for (let k = 0; k < 5; k++) t.add(G.ico(r.range(1.0, 1.7), 0), r.pick([0x9ab83a, 0x7aa030, 0xb8c848]), { x: r.range(-1, 1), y: h * 0.72 + r.range(0, 3), z: r.range(-1, 1) });
    return t.finish(0.45);
  });
  variants('bush', 3, (t) => {
    const r = t.rng;
    for (let k = 0; k < 4; k++) t.add(G.ico(r.range(0.7, 1.3), 0), r.pick([0x3a6a28, 0x4a7a2e, 0x2e5a22]), { x: r.range(-0.8, 0.8), y: 0.5, z: r.range(-0.8, 0.8), sy: 0.75 });
    return t.finish(0.12);
  });
  variants('fern', 3, (t) => {
    const r = t.rng;
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * 6.28 + r.next() * 0.5;
      t.add(G.cone(0.25, 1.6, 3), r.pick([0x4a8a30, 0x5a9a38, 0x3a7a2a]), { x: Math.cos(a) * 0.5, z: Math.sin(a) * 0.5, y: 0.6, rz: Math.cos(a) * 0.9, rx: -Math.sin(a) * 0.9, sz: 0.2 });
    }
    return t.finish(0.18);
  });
  variants('rock', 3, (t) => {
    t.noiseSeed = t.rng.int(1, 99);
    t.add(G.dodec(1.2, 0), t.rng.pick([0x6a6a62, 0x5a5e58, 0x7a7466]), { y: 0.5, sy: 0.7 }, { noise: 0.5, jit: 0.12 });
    t.add(G.dodec(0.9, 0), 0x4a6a34, { y: 0.95, sy: 0.25, x: 0.1 }, { noise: 0.3 });
    return t.finish(0);
  });
  variants('mushroom', 3, (t, i) => {
    const r = t.rng;
    const glowCol = [0x40e0ff, 0xa060ff, 0x60ffa0][i];
    for (let k = 0; k < 3; k++) {
      const x = r.range(-0.8, 0.8), z = r.range(-0.8, 0.8), h = r.range(0.6, 1.6);
      t.add(G.cyl(0.08, 0.12, h, 5), 0xe8e0d0, { x, z, y: h / 2 });
      t.add(G.sphere(h * 0.42, 7, 4, 0, 6.28, 0, 1.6), glowCol, { x, z, y: h }, { glow: true, intensity: 2.2 });
    }
    return t.finish(0);
  });
  variants('stump', 2, (t) => {
    t.add(G.cyl(0.6, 0.75, 0.8, 7), 0x5a4030, { y: 0.4 });
    t.add(G.cyl(0.55, 0.55, 0.05, 7), 0xb89a70, { y: 0.82 });
    return t.finish(0);
  });
  variants('floatIsland', 2, (t, i) => {
    const r = t.rng; t.noiseSeed = 9 + i;
    t.add(G.cone(9, 16, 7), 0x6a5a48, { y: -8, rx: Math.PI }, { noise: 0.3 });
    t.add(G.cyl(9.2, 9, 1.4, 7), i ? 0x3a7a2e : 0x4a8a34, { y: 0.4 });
    pineInto(t, 9, 3, [0x2a5a2a, 0x2f6a30], false, 2, 1);
    pineInto(t, 7, 3, [0x2a5a2a, 0x2f6a30], false, -3, -2);
    t.add(G.box(0.8, 22, 0.2), 0xe8f8ff, { y: -11, x: 8.6, ry: 0.3 }, { glow: true, intensity: 1.4 });
    return t.finish(0);
  });

  // ---------------- ghats
  variants('rainTree', 3, (t, i) => {
    const r = t.rng; const h = 10 + i * 2;
    t.add(G.cyl(0.4, 0.7, h * 0.7, 6), 0x4a3a2a, { y: h * 0.35 }, { sway: 0.1 });
    for (let k = 0; k < 7; k++) {
      const a = r.next() * 6.28, d = r.range(0, 3.5);
      t.add(G.ico(r.range(2, 3), 0), r.pick([0x2a6a24, 0x347a2a, 0x2a5a20, 0x3e8a30]), { x: Math.cos(a) * d, z: Math.sin(a) * d, y: h * 0.8 + r.range(-0.5, 1), sy: 0.5 });
    }
    // hanging vines
    for (let k = 0; k < 5; k++) t.add(G.box(0.08, 3, 0.08), 0x3a6a2a, { x: r.range(-3, 3), z: r.range(-3, 3), y: h * 0.62 });
    return t.finish(0.3);
  });
  variants('bamboo', 3, (t) => {
    const r = t.rng;
    for (let k = 0; k < 9; k++) {
      const x = r.range(-1.2, 1.2), z = r.range(-1.2, 1.2), h = r.range(8, 14), lean = r.range(-0.12, 0.12);
      t.add(G.cyl(0.09, 0.11, h, 5), r.pick([0x7aa83a, 0x6a9830, 0x8ab848]), { x, z, y: h / 2, rz: lean, rx: r.range(-0.1, 0.1) }, { jit: 0.05 });
      for (let n = 0; n < 3; n++) t.add(G.cone(0.6, 1.6, 3), 0x5a9a30, { x: x - lean * h * 0.8 * (0.7 + n * 0.1), z, y: h * (0.7 + n * 0.1), rz: 1.2 * r.sign(), sz: 0.15 });
    }
    return t.finish(0.6);
  });
  variants('palm', 3, (t) => {
    const r = t.rng; const h = r.range(9, 13); const bend = r.range(0.1, 0.3);
    let x = 0, y = 0;
    for (let k = 0; k < 6; k++) { const seg = h / 6; t.add(G.cyl(0.18, 0.24, seg, 5), 0x8a7050, { x, y: y + seg / 2, rz: -bend * k * 0.3 }); x += Math.sin(bend * k * 0.3) * seg; y += seg; }
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 6.28;
      t.add(G.box(0.5, 0.06, 4), r.pick([0x3a7a2a, 0x4a8a30]), { x: x + Math.cos(a) * 1.6, y: y - 0.5, z: Math.sin(a) * 1.6, ry: -a + Math.PI / 2, rx: 0.5 });
    }
    t.add(G.sphere(0.5, 5, 4), 0x6a5a20, { x, y: y - 0.4 });
    return t.finish(0.5);
  });
  variants('milestone', 1, (t) => {
    t.add(G.box(0.5, 0.7, 0.25), 0xf0f0e8, { y: 0.35 }, { jit: 0.02 });
    t.add(G.cyl(0.25, 0.25, 0.25, 8, false), 0xf0b818, { y: 0.72, rx: Math.PI / 2, sz: 1 }, { jit: 0.02 });
    return t.finish(0);
  });
  variants('shrine', 1, (t) => {
    t.add(G.box(3, 0.5, 3), 0xd8d0c0, { y: 0.25 });
    t.add(G.box(2.2, 2, 2.2), 0xe86a2a, { y: 1.5 });
    t.add(G.cone(1.6, 2.4, 4), 0xd8a030, { y: 3.7, ry: Math.PI / 4 });
    t.add(G.box(0.05, 2, 0.05), 0xffffff, { y: 5.6 });
    t.add(G.box(0.8, 0.5, 0.02), 0xff5a10, { y: 6.2, x: 0.4 }, { sway: 1 });
    t.add(G.sphere(0.15, 6, 4), 0xffb040, { y: 1.2, z: 1.15 }, { glow: true, intensity: 3 });
    return t.finish(0.1);
  });

  // ---------------- desert
  variants('saguaro', 3, (t, i) => {
    const r = t.rng; const h = r.range(4, 7); const col = [0x4a7a3a, 0x5a8a40, 0x3e6a32][i];
    t.add(G.cyl(0.38, 0.42, h, 7), col, { y: h / 2 });
    t.add(G.sphere(0.38, 7, 4, 0, 6.28, 0, 1.6), col, { y: h });
    for (let k = 0; k < r.int(1, 3); k++) {
      const side = k % 2 ? 1 : -1, ay = r.range(h * 0.35, h * 0.6), ah = r.range(1.2, 2.2);
      t.add(G.cyl(0.24, 0.24, 1.0, 6), col, { x: side * 0.6, y: ay, rz: Math.PI / 2 });
      t.add(G.cyl(0.24, 0.26, ah, 6), col, { x: side * 1.05, y: ay + ah / 2 });
      t.add(G.sphere(0.24, 6, 3, 0, 6.28, 0, 1.6), col, { x: side * 1.05, y: ay + ah });
    }
    return t.finish(0);
  });
  variants('barrel', 2, (t) => {
    t.add(G.sphere(0.6, 8, 6), 0x5a8a40, { y: 0.45, sy: 0.9 });
    t.add(G.sphere(0.2, 6, 4), 0xff5a8a, { y: 0.98 }, { glow: true, intensity: 1.5 });
    return t.finish(0);
  });
  variants('deadTree', 2, (t, i) => {
    const r = t.rng; const col = i ? 0x5a4a3e : 0x6a5a4a;
    t.add(G.cyl(0.15, 0.3, 5, 5), col, { y: 2.5, rz: 0.08 });
    for (let k = 0; k < 4; k++) t.add(G.cyl(0.05, 0.12, r.range(1.5, 2.5), 4), col, { y: r.range(2.5, 4.5), x: r.sign() * 0.5, rz: r.range(-1, 1), ry: r.next() * 6 });
    return t.finish(0);
  });
  variants('desertRock', 3, (t) => {
    const r = t.rng; t.noiseSeed = r.int(1, 99);
    let y = 0;
    for (let k = 0; k < r.int(2, 4); k++) { const w = r.range(2, 4) * (1 - k * 0.18), h = r.range(1, 2.2); t.add(G.box(w, h, w * r.range(0.7, 1.1)), r.pick([0xa86a40, 0x985a38, 0xb87a48]), { y: y + h / 2, ry: r.next() * 6, x: r.range(-0.3, 0.3) }, { noise: 0.15 }); y += h; }
    return t.finish(0);
  });
  variants('pillar', 2, (t) => {
    const r = t.rng; const h = r.range(5, 9);
    t.add(G.box(1.6, 0.6, 1.6), 0xc8a070, { y: 0.3 });
    t.add(G.cyl(0.55, 0.6, h, 8), 0xd8b080, { y: h / 2 + 0.6 });
    t.add(G.box(1.4, 0.5, 1.4), 0xc8a070, { y: h + 0.85, rz: r.range(-0.2, 0.2) });
    return t.finish(0);
  });
  variants('skull', 1, (t) => {
    t.add(G.sphere(1.0, 7, 5), 0xe8dcc0, { y: 0.8, sz: 1.3 });
    t.add(G.cone(0.25, 2.2, 5), 0xe8dcc0, { y: 1.5, x: 1.1, rz: -1.0 });
    t.add(G.cone(0.25, 2.2, 5), 0xe8dcc0, { y: 1.5, x: -1.1, rz: 1.0 });
    return t.finish(0);
  });

  // ---------------- snow
  variants('snowPine', 3, (t, i) => { pineInto(t, 11 + i * 3, 4, [0x1e3e34, 0x24483a, 0x1a362e], true); return t.finish(0.2); });
  variants('frozenRock', 3, (t) => {
    t.noiseSeed = t.rng.int(1, 99);
    t.add(G.dodec(1.4, 0), 0x4a5262, { y: 0.6, sy: 0.75 }, { noise: 0.5 });
    t.add(G.dodec(1.2, 0), 0xf0f4ff, { y: 1.0, sy: 0.3 }, { noise: 0.3, jit: 0.04 });
    return t.finish(0);
  });
  variants('iceCrystal', 3, (t) => {
    const r = t.rng;
    for (let k = 0; k < 5; k++) t.add(G.oct(1), r.pick([0x60c8ff, 0x80e0ff, 0x40a0ff]), { x: r.range(-1, 1), z: r.range(-1, 1), y: 1.2, sy: r.range(2, 3.5), sx: 0.35, sz: 0.35, rz: r.range(-0.4, 0.4), rx: r.range(-0.4, 0.4) }, { glow: true, intensity: 1.6 });
    return t.finish(0);
  });
  variants('cabin', 1, (t) => {
    t.add(G.box(5, 3, 4), 0x5a3a2a, { y: 1.5 });
    t.add(G.cone(4.2, 2.4, 4), 0xf0f4ff, { y: 4.2, ry: Math.PI / 4, sz: 0.8 });
    t.add(G.box(1, 0.9, 0.05), 0xffb050, { y: 1.6, z: 2.03, x: -1.2 }, { glow: true, intensity: 3 });
    t.add(G.box(1, 0.9, 0.05), 0xffb050, { y: 1.6, z: 2.03, x: 1.2 }, { glow: true, intensity: 3 });
    t.add(G.box(0.6, 2, 0.6), 0x3a3a3a, { y: 4.5, x: 1.4 });
    return t.finish(0);
  });

  // ---------------- ash wastes
  variants('ruin', 4, (t, i) => {
    const r = t.rng; const w = r.range(6, 10), d = r.range(6, 10), h = r.range(10, 22);
    const col = r.pick([0x4a4440, 0x3a3634, 0x5a524a]);
    t.add(G.box(w, h, d), col, { y: h / 2 }, { jit: 0.06 });
    // broken top chunks
    for (let k = 0; k < 4; k++) t.add(G.box(r.range(1, 3), r.range(1, 4), r.range(1, 3)), col, { x: r.range(-w / 2, w / 2), z: r.range(-d / 2, d / 2), y: h + r.range(0, 1.5), rz: r.range(-0.5, 0.5) });
    // window grid: dark recesses + rare glowing ones
    for (let fy = 2; fy < h - 1; fy += 3) for (let fx = -w / 2 + 1.2; fx < w / 2 - 0.8; fx += 2) {
      for (const side of [-1, 1]) {
        if (r.chance(0.12)) t.add(G.box(0.9, 1.2, 0.05), r.pick([0xff8a3a, 0xffb060]), { x: fx, y: fy, z: side * (d / 2 + 0.03) }, { glow: true, intensity: 2.2 });
        else t.add(G.box(0.9, 1.2, 0.05), 0x141010, { x: fx, y: fy, z: side * (d / 2 + 0.03) }, { jit: 0.02 });
      }
    }
    return t.finish(0);
  });
  variants('ruinTall', 2, (t) => {
    const r = t.rng; const w = 8, h = r.range(28, 40);
    t.add(G.box(w, h, w), 0x3e3a38, { y: h / 2 });
    t.add(G.box(w * 0.7, 6, w * 0.7), 0x3e3a38, { y: h + 2, rz: 0.4, x: 1.5 });
    for (let fy = 3; fy < h; fy += 3.2) for (const side of [-1, 1]) for (let fx = -3; fx <= 3; fx += 2) {
      if (r.chance(0.1)) t.add(G.box(1, 1.4, 0.05), 0xff7a2a, { x: fx, y: fy, z: side * (w / 2 + 0.03) }, { glow: true, intensity: 2 });
      else t.add(G.box(1, 1.4, 0.05), 0x121010, { x: fx, y: fy, z: side * (w / 2 + 0.03) });
    }
    t.add(G.sphere(0.4, 6, 4), 0xff2020, { y: h + 0.5 }, { glow: true, intensity: 4 });
    return t.finish(0);
  });
  variants('wreck', 3, (t) => {
    const r = t.rng; const col = r.pick([0x3a2a24, 0x4a3020, 0x2a2420]);
    t.add(G.box(1.9, 0.8, 4.2), col, { y: 0.6 });
    t.add(G.box(1.6, 0.6, 2), 0x1a1614, { y: 1.3, z: 0.2 });
    for (const [x, z] of [[-0.9, 1.3], [0.9, 1.3], [-0.9, -1.3], [0.9, -1.3]]) t.add(G.cyl(0.35, 0.35, 0.3, 6), 0x111111, { x, z, y: 0.3, rz: Math.PI / 2 });
    t.add(G.sphere(0.25, 5, 3), 0xff6a20, { y: 1.1, z: 1.8 }, { glow: true, intensity: 2.5 });
    return t.finish(0);
  });
  variants('rubble', 3, (t) => {
    const r = t.rng; t.noiseSeed = r.int(1, 50);
    for (let k = 0; k < 7; k++) t.add(r.chance(0.5) ? G.box(1, 1, 1) : G.dodec(0.7), r.pick([0x5a5450, 0x4a4440, 0x6a5a50]), { x: r.range(-2, 2), z: r.range(-2, 2), y: r.range(0.2, 1), s: r.range(0.6, 1.6), ry: r.next() * 6, rx: r.next() }, { noise: 0.2 });
    t.add(G.cyl(0.04, 0.04, 3, 3), 0x7a4a2a, { y: 1, rz: 0.7 });
    return t.finish(0);
  });
  variants('spire', 3, (t) => {
    const r = t.rng; t.noiseSeed = r.int(1, 50);
    const h = r.range(8, 18);
    t.add(G.cone(r.range(2, 3.5), h, 6), r.pick([0x3a2e2a, 0x4a3a32]), { y: h / 2, rz: r.range(-0.15, 0.15) }, { noise: 0.25 });
    t.add(G.box(0.2, h * 0.6, 0.2), 0xff5a10, { y: h * 0.3, x: 0.9, rz: 0.1 }, { glow: true, intensity: 2 });
    return t.finish(0);
  });
  variants('lamp', 2, (t, i) => {
    const bend = i ? 0.5 : 0.15;
    t.add(G.cyl(0.08, 0.12, 7, 5), 0x3a3a3a, { y: 3.5, rz: bend * 0.4 });
    t.add(G.box(1.6, 0.12, 0.12), 0x3a3a3a, { y: 7, x: -0.8 + bend * 1.2, rz: bend });
    t.add(G.box(0.5, 0.2, 0.3), i ? 0x222222 : 0xffd080, { y: 6.9 - bend * 0.7, x: -1.4 + bend * 1.5 }, { glow: !i, intensity: 3 });
    return t.finish(0);
  });

  // the picked-clean remains of something enormous (desert)
  variants('bones', 3, (t, i) => {
    const r = t.rng, bone = 0xe6dcc2, L = 7 + i * 2;
    t.add(G.cyl(0.28, 0.34, L, 6), bone, { y: 1.5, rx: Math.PI / 2 }, { jit: 0.04 });
    for (let k = 0; k < 5 + i; k++) {
      const z = -L / 2 + 0.8 + k * ((L - 2.4) / (4 + i)), h = r.range(2.4, 3.4);
      for (const sd of [-1, 1]) {
        if (r.chance(0.15)) continue; // some ribs have gone
        t.add(G.box(0.16, h, 0.16), bone, { x: sd * 0.9, y: 1.5 - h * 0.15, z, rz: sd * 0.75 });
        t.add(G.box(0.14, h * 0.6, 0.14), bone, { x: sd * 1.75, y: 0.45, z, rz: sd * 0.12 });
      }
    }
    t.add(G.sphere(0.75, 7, 5), bone, { y: 1.5, z: -L / 2 - 0.7, sz: 1.5 }, { jit: 0.05 });
    t.add(G.box(0.7, 0.3, 1.2), bone, { y: 1.05, z: -L / 2 - 1.3 });
    for (const sd of [-1, 1]) t.add(G.cone(0.14, 1.3, 5), bone, { x: sd * 0.7, y: 2.1, z: -L / 2 - 0.5, rz: sd * -0.7 });
    return t.finish(0);
  });

  // ---------------- space
  variants('asteroid', 4, (t, i) => {
    t.noiseSeed = 20 + i;
    t.add(G.dodec(2, 1), t.rng.pick([0x5a5550, 0x6a6058, 0x4a4a4e, 0x7a6a5a]), { sy: 0.8 }, { noise: 0.45, jit: 0.15 });
    return t.finish(0);
  });
  // coarse rocks for the walls of the asteroid tunnel, where there are hundreds in view
  variants('asteroidLo', 4, (t, i) => {
    t.noiseSeed = 60 + i;
    t.add(G.dodec(2, 0), t.rng.pick([0x5a5550, 0x6a6058, 0x4a4a4e, 0x7a6a5a]), { sy: 0.8 }, { noise: 0.5, jit: 0.22 });
    return t.finish(0);
  });
  variants('crystalRock', 2, (t, i) => {
    t.noiseSeed = 40 + i; const r = t.rng;
    t.add(G.dodec(1.8, 0), 0x3a3a44, {}, { noise: 0.4 });
    for (let k = 0; k < 5; k++) t.add(G.oct(1), r.pick([0xc060ff, 0x60e0ff]), { x: r.range(-1, 1), y: r.range(0.5, 1.5), z: r.range(-1, 1), sy: r.range(1.5, 2.5), sx: 0.3, sz: 0.3, rz: r.range(-0.8, 0.8) }, { glow: true, intensity: 2.4 });
    return t.finish(0);
  });
  variants('satellite', 2, (t) => {
    t.add(G.box(1.6, 1.6, 2.4), 0xc8c8d0, {});
    t.add(G.cyl(0.3, 0.3, 1.5, 6), 0xa0a0a8, { z: 1.8, rx: Math.PI / 2 });
    t.add(G.box(6, 0.05, 1.8), 0x1a3a8a, { x: 4 }, { jit: 0.02 });
    t.add(G.box(6, 0.05, 1.8), 0x1a3a8a, { x: -4 }, { jit: 0.02 });
    t.add(G.sphere(0.2, 5, 4), 0xff3030, { y: 0.9 }, { glow: true, intensity: 4 });
    return t.finish(0);
  });
  variants('debris', 3, (t) => {
    const r = t.rng;
    for (let k = 0; k < 4; k++) t.add(G.box(r.range(0.4, 2), r.range(0.1, 0.5), r.range(0.4, 2.5)), r.pick([0x8a8a90, 0x6a6a70, 0xa08a50]), { x: r.range(-1.5, 1.5), y: r.range(-1, 1), z: r.range(-1.5, 1.5), rx: r.next() * 3, ry: r.next() * 3 });
    return t.finish(0);
  });

  // ---------------- sea
  variants('coral', 4, (t, i) => {
    const r = t.rng; const col = [0xff6a8a, 0xff9a4a, 0xb86aff, 0xffd04a][i];
    const branch = (x, y, z, len, ang, depth) => {
      const ex = x + Math.sin(ang) * len * 0.5, ey = y + len;
      t.add(G.cyl(0.08 + depth * 0.03, 0.12 + depth * 0.04, len, 5), col, { x: (x + ex) / 2, y: y + len / 2, z, rz: -ang });
      if (depth > 0) { branch(ex, ey, z, len * 0.75, ang + 0.5, depth - 1); branch(ex, ey, z, len * 0.75, ang - 0.5, depth - 1); }
      else t.add(G.sphere(0.12, 5, 3), 0xffffff, { x: ex, y: ey, z }, { glow: true, intensity: 1.2 });
    };
    for (let k = 0; k < 3; k++) branch(r.range(-0.5, 0.5), 0, r.range(-0.5, 0.5), r.range(0.8, 1.2), r.range(-0.3, 0.3), 2);
    return t.finish(0.12);
  });
  variants('brainCoral', 2, (t, i) => {
    t.add(G.sphere(1.2, 9, 6, 0, 6.28, 0, 1.7), i ? 0xd86a6a : 0xc8a84a, { y: 0, sy: 0.8 }, { jit: 0.2 });
    return t.finish(0);
  });
  variants('kelp', 3, (t) => {
    const r = t.rng;
    for (let k = 0; k < 4; k++) {
      const x = r.range(-1, 1), z = r.range(-1, 1), h = r.range(8, 16);
      for (let s = 0; s < 6; s++) {
        const seg = h / 6;
        t.add(G.box(0.5, seg, 0.06), r.pick([0x4a6a2a, 0x5a7a30, 0x3a5a24]), { x: x + Math.sin(s * 0.9 + k) * 0.3, y: s * seg + seg / 2, z, ry: s * 0.5 + k }, { jit: 0.08 });
        t.add(G.sphere(0.12, 4, 3), 0x8a9a3a, { x: x + 0.3, y: s * seg + seg * 0.8, z });
      }
    }
    return t.finish(1.4);
  });
  variants('anemone', 3, (t, i) => {
    const r = t.rng; const col = [0x50ffd0, 0xff60c0, 0x80a0ff][i];
    t.add(G.cyl(0.5, 0.6, 0.5, 7), 0x8a4a6a, { y: 0.25 });
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * 6.28;
      t.add(G.cyl(0.03, 0.06, 1, 4), 0xd0a0c0, { x: Math.cos(a) * 0.3, z: Math.sin(a) * 0.3, y: 0.9, rz: Math.cos(a) * 0.4, rx: -Math.sin(a) * 0.4 });
      t.add(G.sphere(0.07, 4, 3), col, { x: Math.cos(a) * 0.5, z: Math.sin(a) * 0.5, y: 1.4 }, { glow: true, intensity: 3 });
    }
    return t.finish(0.25);
  });
  variants('seaRock', 3, (t, i) => {
    t.noiseSeed = 60 + i;
    t.add(G.dodec(1.6, 0), 0x4a5a5a, { y: 0.6, sy: 0.8 }, { noise: 0.5 });
    t.add(G.dodec(1.2, 0), 0x3a6a4a, { y: 1.1, sy: 0.25 }, { noise: 0.3 });
    return t.finish(0);
  });
  variants('clam', 1, (t) => {
    t.add(G.sphere(1, 8, 4, 0, 6.28, 0, 1.57), 0x8a7a9a, { sy: 0.4 });
    t.add(G.sphere(1, 8, 4, 0, 6.28, 0, 1.57), 0x9a8aaa, { y: 0.3, rx: -2.4, sy: 0.4, z: -0.3 });
    t.add(G.sphere(0.25, 6, 4), 0xfff0ff, { y: 0.3 }, { glow: true, intensity: 3 });
    return t.finish(0);
  });
  variants('sunkenPillar', 2, (t, i) => {
    const h = 6 + i * 3;
    t.add(G.cyl(0.6, 0.7, h, 8), 0x8a9a8a, { y: h / 2, rz: i * 0.25 });
    t.add(G.box(1.8, 0.5, 1.8), 0x7a8a7a, { y: h, rz: i * 0.25, x: -i * 0.8 });
    t.add(G.box(0.2, h * 0.5, 0.2), 0x40ffd0, { y: h * 0.4, z: 0.65 }, { glow: true, intensity: 1.2 });
    return t.finish(0);
  });

  // ---------------- lab furniture
  variants('tank', 2, (t, i) => {
    t.add(G.cyl(1.3, 1.3, 0.5, 10), 0x30343a, { y: 0.25 });
    t.add(G.cyl(1.3, 1.3, 0.5, 10), 0x30343a, { y: 5.25 });
    t.add(G.cyl(1.05, 1.05, 4.5, 10), i ? 0x30ff80 : 0x30d0ff, { y: 2.75 }, { glow: true, intensity: 0.9 });
    t.add(G.ico(0.5, 0), 0x0a1a10, { y: 2.8 });
    for (let k = 0; k < 4; k++) t.add(G.box(0.12, 4.5, 0.12), 0x50565e, { x: Math.cos(k * 1.57) * 1.2, z: Math.sin(k * 1.57) * 1.2, y: 2.75 });
    return t.finish(0);
  });
  variants('server', 2, (t) => {
    const r = t.rng;
    t.add(G.box(1.4, 3, 1.2), 0x1e2228, { y: 1.5 });
    for (let k = 0; k < 10; k++) t.add(G.box(0.1, 0.06, 0.02), r.pick([0x30ff60, 0x30c0ff, 0xff4040]), { x: r.range(-0.5, 0.5), y: r.range(0.4, 2.8), z: 0.61 }, { glow: true, intensity: 4 });
    return t.finish(0);
  });
  variants('console', 1, (t) => {
    t.add(G.box(2.4, 1.1, 1), 0x2a3038, { y: 0.55 });
    t.add(G.box(2.2, 0.06, 0.8), 0x30d8ff, { y: 1.12, rx: -0.4, z: 0.05 }, { glow: true, intensity: 1.5 });
    return t.finish(0);
  });
}

// ------------------------------------------------------------------ landmarks (large set pieces, built on demand at chunk build time)
export function landmarkTpl(name, w, seed = 1) {
  const t = new Tpl(seed);
  const r = t.rng;
  const W = w / 2 + 3;
  switch (name) {
    case 'treeArch': {
      // two giant roots grow from either side and braid overhead
      for (const side of [-1, 1]) {
        for (let k = 0; k < 9; k++) {
          const a = (k / 8) * Math.PI * 0.55;
          const x = side * (W + 2 - Math.sin(a) * (W - 1)), y = Math.sin(a * 1.2) * 14 + k * 0.5;
          t.add(G.cyl(1.0 - k * 0.06, 1.3 - k * 0.06, 4.2, 6), 0x5a4030, { x, y, rz: side * (0.4 + a * 1.1) }, { jit: 0.08 });
        }
      }
      for (let k = 0; k < 14; k++) t.add(G.ico(r.range(2.5, 4), 0), r.pick([0x3a6a28, 0x4a7a2e, 0x5a8a30]), { x: r.range(-W, W), y: r.range(15, 19), z: r.range(-3, 3) });
      for (let k = 0; k < 8; k++) t.add(G.box(0.12, r.range(2, 6), 0.12), 0x4a7a2e, { x: r.range(-W + 2, W - 2), y: r.range(11, 14), z: r.range(-2, 2) }, { sway: 1 });
      for (let k = 0; k < 6; k++) t.add(G.sphere(0.3, 5, 4), 0xc8ff80, { x: r.range(-W, W), y: r.range(12, 16), z: r.range(-2, 2) }, { glow: true, intensity: 2.5 });
      return t.finish(0.2);
    }
    case 'waterfallRoad': {
      // rock overhang on the mountain (left) side spilling a waterfall across the road
      // a jagged rock lip grows out of the cliff and reaches over the left lanes; no flat slabs
      t.noiseSeed = 5;
      for (let k = 0; k < 7; k++) t.add(G.dodec(4, 0), r.pick([0x55574e, 0x4a4c44]), { x: -W - 4 + r.range(-2, 2), y: 2 + k * 2.6, z: r.range(-3, 3) }, { noise: 0.4 });
      for (let k = 0; k < 6; k++) {
        const f = k / 5;
        t.add(G.dodec(3.4 - f * 1.4, 0), r.pick([0x55574e, 0x4e5048, 0x5a5c52]), { x: -W - 2 + f * (W * 0.9), y: 17.5 - f * 1.5 + r.range(-0.5, 0.5), z: r.range(-1.5, 1.5), ry: r.next() * 6 }, { noise: 0.45 });
      }
      for (let k = 0; k < 7; k++) t.add(G.ico(r.range(1.2, 2.2), 0), 0x3a7a2e, { x: r.range(-W - 2, -W * 0.2), y: 19 + r.range(-0.5, 1), z: r.range(-2.5, 2.5) });
      for (let k = 0; k < 6; k++) t.add(G.box(0.1, r.range(2, 5), 0.1), 0x3e7a2e, { x: r.range(-W, -W * 0.2), y: 14, z: r.range(-2, 2) }, { sway: 1 });
      return t.finish(0.15);
    }
    case 'ribcage': {
      for (let k = -2; k <= 2; k++) {
        const z = k * 7;
        const sc = 1 - Math.abs(k) * 0.12;
        t.add(G.torus(W * 1.05 * sc, 0.7, 5, 16, Math.PI), 0xe8dcc0, { z, y: -2, sy: 1.5 }, { jit: 0.06 });
      }
      t.add(G.cyl(1.2, 1.4, 36, 8), 0xd8ccb0, { y: W * 1.05 * 1.5 - 2, rx: Math.PI / 2 });
      for (let k = -5; k <= 5; k++) t.add(G.cone(0.6, 2.4, 5), 0xd8ccb0, { y: W * 1.05 * 1.5 - 0.6, z: k * 3.2 });
      return t.finish(0);
    }
    case 'rockArch': {
      t.noiseSeed = 11;
      const sea = seed === 2;
      t.add(G.torus(W * 1.1, 2.6, 6, 14, Math.PI), sea ? 0x3a4a4a : 0xb06e40, { y: -1, sy: 1.25 }, { noise: 0.15, jit: 0.15 });
      if (sea) for (let k = 0; k < 12; k++) {
        const a = r.next() * Math.PI;
        t.add(G.sphere(0.4, 5, 4), r.pick([0x40ffd0, 0xff60c0, 0x80a0ff]), { x: Math.cos(a) * W * 1.1, y: Math.sin(a) * W * 1.1 * 1.25 + 1.2, z: r.range(-1, 1) }, { glow: true, intensity: 2.5 });
      }
      return t.finish(0);
    }
    case 'obelisk': {
      const x = (r.sign()) * (W + 6);
      t.add(G.box(3, 22, 3), 0x1a1614, { x, y: 11 });
      t.add(G.cone(2.2, 3, 4), 0x1a1614, { x, y: 23.5, ry: Math.PI / 4 });
      for (let k = 0; k < 7; k++) t.add(G.box(1.6, 0.25, 0.05), 0xffa040, { x, y: 4 + k * 2.4, z: 1.53 }, { glow: true, intensity: 3 });
      return t.finish(0);
    }
    case 'iceArch': {
      for (let k = 0; k < 3; k++) t.add(G.torus(W * (1.0 + k * 0.08), 0.9 - k * 0.2, 5, 14, Math.PI), [0xbfe8ff, 0x9ad8ff, 0xe0f4ff][k], { y: -1, z: k * 1.4 - 1.4, sy: 1.2 }, { jit: 0.1 });
      for (let k = 0; k < 16; k++) { const a = (k / 15) * Math.PI; t.add(G.cone(0.25, r.range(1, 3), 4), 0x80d8ff, { x: Math.cos(a) * W, y: Math.sin(a) * W * 1.2 - 2.5, rx: Math.PI }, { glow: true, intensity: 1.4 }); }
      return t.finish(0);
    }
    case 'brokenBridge': {
      for (const side of [-1, 1]) {
        t.add(G.box(3, 12, 3), 0x5a5450, { x: side * (W + 3), y: 6 });
        t.add(G.box(W * 0.85, 1.6, 10), 0x6a625a, { x: side * (W * 0.55 + 1), y: 12.5, rz: side * -0.08 });
        for (let k = 0; k < 6; k++) t.add(G.cyl(0.05, 0.05, 2.5, 3), 0x8a4a2a, { x: side * (W * 0.12 + 1), y: 12.5 - k * 0.1, z: -4 + k * 1.6, rz: side * 1.2 });
      }
      t.add(G.box(3, 1.2, 10), 0xff4010, { x: 0, y: 30, z: 0 }, { glow: false });
      return t.finish(0);
    }
    case 'stationArch': {
      t.add(G.torus(W * 1.3, 0.8, 6, 24), 0x8a8a98, { y: 2 }, { jit: 0.04 });
      t.add(G.torus(W * 1.3, 0.25, 4, 24), 0xc080ff, { y: 2, z: 0.9 }, { glow: true, intensity: 3 });
      for (let k = 0; k < 12; k++) { const a = (k / 12) * 6.28; t.add(G.box(1.6, 3, 2.4), 0x6a6a78, { x: Math.cos(a) * W * 1.3, y: 2 + Math.sin(a) * W * 1.3, rz: a }); t.add(G.sphere(0.3, 5, 4), k % 2 ? 0xff4060 : 0x40e0ff, { x: Math.cos(a) * W * 1.4, y: 2 + Math.sin(a) * W * 1.4 }, { glow: true, intensity: 4 }); }
      return t.finish(0);
    }
    case 'shipwreck': {
      const x = r.sign() * (W + 10);
      t.add(G.box(8, 7, 34), 0x4a3a2a, { x, y: 2, rz: 0.35, ry: 0.4 }, { jit: 0.15 });
      t.add(G.cone(4.2, 9, 4), 0x4a3a2a, { x: x + 3, y: 2, z: -20, rx: -Math.PI / 2, ry: 0.4 });
      t.add(G.cyl(0.3, 0.4, 18, 5), 0x3a2a1a, { x: x - 2, y: 11, rz: 0.6 });
      t.add(G.box(5, 0.2, 3), 0x8a8070, { x: x - 6, y: 15, rz: 0.6 }, { sway: 1 });
      t.add(G.sphere(0.6, 6, 4), 0xffd080, { x: x + 2, y: 5, z: 8 }, { glow: true, intensity: 2 });
      return t.finish(0.1);
    }
    case 'skeletonArch': {
      for (let k = -3; k <= 3; k++) t.add(G.torus(W * (1.05 - Math.abs(k) * 0.06), 0.5, 5, 14, Math.PI), 0xd8d4c4, { z: k * 5, y: -1.5, sy: 1.1 }, { jit: 0.06 });
      t.add(G.cyl(0.9, 1.1, 40, 8), 0xc8c4b4, { y: W * 1.1 - 1, rx: Math.PI / 2 });
      return t.finish(0);
    }
    case 'gantry': {
      for (const side of [-1, 1]) t.add(G.box(1, 10, 1), 0x3a4048, { x: side * (W - 2.4), y: 5 });
      t.add(G.box(w + 2, 1.2, 1.2), 0x3a4048, { y: 9 });
      t.add(G.box(w + 2, 0.15, 0.4), 0xffcc22, { y: 8.35, z: 0.45 }, { glow: true, intensity: 1.4 });
      for (let k = -3; k <= 3; k++) t.add(G.box(0.5, 0.3, 0.5), k % 2 ? 0xff3030 : 0x30e0ff, { x: k * (w / 8), y: 8.3 }, { glow: true, intensity: 4 });
      return t.finish(0);
    }
  }
  return null;
}

let built = false;
export function getTemplates() {
  if (!built) { buildAll(); built = true; }
  return T;
}
