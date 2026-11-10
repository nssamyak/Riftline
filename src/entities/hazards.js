// Every living, falling, sweeping, exploding thing on the Riftline.
import * as THREE from 'three';
import { Entity, tplMesh, placeOnTrack } from './base.js';
import { Tpl, G, getTemplates } from '../world/props.js';
import { truckArtTexture } from '../world/textures.js';
import { clamp, lerp } from '../core/rng.js';
import { U } from '../world/materials.js';

const rand = (a, b) => a + Math.random() * (b - a);
const sgn = () => (Math.random() < 0.5 ? -1 : 1);
const tta = (e, car) => (e.s - car.s) / Math.max(car.fwdSpeed, 14);
const glowMat = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
const lit = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.8, flatShading: true, ...o });

// ------------------------------------------------------------------ animal models
const ANIMALS = {
  deer: { col: 0xa06a36, col2: 0xe8d8c0, body: [0.5, 0.6, 1.45], bodyY: 1.25, leg: 1.0, hip: [0.18, 0.55] },
  boar: { col: 0x4a3426, col2: 0x2a1e16, body: [0.7, 0.7, 1.3], bodyY: 0.78, leg: 0.48, hip: [0.24, 0.45] },
  cow: { col: 0xe6e2da, col2: 0x2a2624, body: [0.75, 0.8, 1.75], bodyY: 1.2, leg: 0.82, hip: [0.26, 0.62] },
  monkey: { col: 0x7a5a3a, col2: 0xc8a888, body: [0.3, 0.32, 0.55], bodyY: 0.5, leg: 0.36, hip: [0.1, 0.2] },
  camel: { col: 0xc8a060, col2: 0xa88040, body: [0.7, 0.8, 1.8], bodyY: 1.95, leg: 1.55, hip: [0.24, 0.6] },
  wolf: { col: 0x6c6c74, col2: 0xb8b8c0, body: [0.4, 0.45, 1.1], bodyY: 0.78, leg: 0.56, hip: [0.15, 0.4] },
  yak: { col: 0x2a2420, col2: 0x4a3a30, body: [1.0, 1.1, 1.9], bodyY: 1.3, leg: 0.78, hip: [0.34, 0.65] },
};
const animalTpls = {};
function animalBody(kind) {
  if (animalTpls[kind]) return animalTpls[kind];
  const a = ANIMALS[kind];
  const t = new Tpl(kind.length * 31);
  const [bw, bh, bl] = a.body, y = a.bodyY;
  t.add(G.box(bw, bh, bl), a.col, { y });
  switch (kind) {
    case 'deer':
      t.add(G.box(0.22, 0.75, 0.28), a.col, { y: y + 0.55, z: -0.62, rx: -0.45 });
      t.add(G.box(0.26, 0.28, 0.5), a.col, { y: y + 0.95, z: -0.92 });
      t.add(G.box(0.12, 0.1, 0.12), 0x111111, { y: y + 0.9, z: -1.18 });
      for (const sd of [-1, 1]) {
        t.add(G.cyl(0.025, 0.035, 0.6, 4), 0xd8c8a0, { x: sd * 0.12, y: y + 1.35, z: -0.85, rz: sd * 0.4 });
        t.add(G.cyl(0.02, 0.03, 0.3, 4), 0xd8c8a0, { x: sd * 0.28, y: y + 1.55, z: -0.9, rz: sd * -0.3 });
        t.add(G.box(0.06, 0.18, 0.1), a.col, { x: sd * 0.16, y: y + 1.15, z: -0.8, rz: sd * 0.6 });
      }
      t.add(G.box(0.12, 0.2, 0.1), 0xffffff, { y: y + 0.2, z: 0.75 });
      t.add(G.box(bw * 0.9, 0.1, bl * 0.8), a.col2, { y: y - bh / 2 });
      break;
    case 'boar':
      t.add(G.box(0.5, 0.48, 0.55), a.col, { y: y + 0.02, z: -0.85 });
      t.add(G.box(0.26, 0.22, 0.2), 0x6a4a3a, { y: y - 0.06, z: -1.18 });
      for (const sd of [-1, 1]) t.add(G.cone(0.04, 0.22, 4), 0xf0e8d0, { x: sd * 0.14, y: y + 0.04, z: -1.2, rx: -0.6 });
      t.add(G.box(0.14, 0.3, 1.0), a.col2, { y: y + 0.42, z: -0.1 });
      break;
    case 'cow':
      t.add(G.box(0.4, 0.5, 0.6), a.col, { y: y + 0.18, z: -1.05 });
      t.add(G.box(0.3, 0.2, 0.15), 0xd8b0a0, { y: y + 0.05, z: -1.38 });
      t.add(G.box(0.36, 0.4, 0.5), a.col, { y: y + 0.55, z: -0.5 }); // zebu hump
      for (const sd of [-1, 1]) t.add(G.cone(0.05, 0.35, 4), 0xd0c0a0, { x: sd * 0.16, y: y + 0.55, z: -1.0, rz: -sd * 0.6 });
      for (let k = 0; k < 4; k++) t.add(G.box(0.3, 0.32, 0.36), a.col2, { x: sgn() * 0.25, y: y + rand(-0.1, 0.2), z: rand(-0.5, 0.6) });
      t.add(G.box(0.1, 0.6, 0.1), a.col, { y: y - 0.2, z: 0.9, rx: 0.3 });
      // painted horns tips (festive)
      for (const sd of [-1, 1]) t.add(G.sphere(0.05, 4, 3), 0xff4a2a, { x: sd * 0.3, y: y + 0.68, z: -1.0 }, { glow: true, intensity: 1.2 });
      break;
    case 'monkey':
      t.add(G.sphere(0.18, 7, 5), a.col, { y: y + 0.22, z: -0.32 });
      t.add(G.sphere(0.11, 6, 4), a.col2, { y: y + 0.2, z: -0.45 });
      for (let k = 0; k < 5; k++) t.add(G.cyl(0.03, 0.03, 0.22, 4), a.col, { y: y + 0.05 + k * 0.12, z: 0.3 + Math.sin(k * 0.6) * 0.15, rx: 0.6 - k * 0.3 });
      break;
    case 'camel':
      t.add(G.sphere(0.5, 7, 5), a.col, { y: y + 0.5, sy: 0.9 });
      t.add(G.box(0.26, 1.2, 0.3), a.col, { y: y + 0.55, z: -1.05, rx: -0.7 });
      t.add(G.box(0.28, 0.3, 0.6), a.col, { y: y + 1.05, z: -1.55 });
      t.add(G.box(0.8, 0.12, 1.0), 0xb82a2a, { y: y + 0.42, z: 0.0 });
      t.add(G.box(0.82, 0.04, 1.02), 0xffd040, { y: y + 0.36 });
      break;
    case 'wolf':
      t.add(G.box(0.32, 0.32, 0.45), a.col, { y: y + 0.18, z: -0.7 });
      t.add(G.box(0.16, 0.14, 0.25), a.col2, { y: y + 0.1, z: -0.98 });
      for (const sd of [-1, 1]) t.add(G.cone(0.06, 0.16, 4), a.col, { x: sd * 0.1, y: y + 0.4, z: -0.66 });
      for (const sd of [-1, 1]) t.add(G.sphere(0.03, 4, 3), 0xffe080, { x: sd * 0.08, y: y + 0.24, z: -0.93 }, { glow: true, intensity: 3 });
      t.add(G.box(0.1, 0.1, 0.6), a.col, { y: y + 0.05, z: 0.75, rx: 0.5 });
      break;
    case 'yak':
      t.add(G.box(0.6, 0.6, 0.6), a.col, { y: y - 0.05, z: -1.15 });
      for (const sd of [-1, 1]) { t.add(G.cyl(0.05, 0.08, 0.6, 5), 0xe8e0d0, { x: sd * 0.4, y: y + 0.2, z: -1.15, rz: sd * 1.1 }); t.add(G.cyl(0.03, 0.05, 0.35, 5), 0xe8e0d0, { x: sd * 0.62, y: y + 0.42, z: -1.15, rz: sd * -0.2 }); }
      for (let k = 0; k < 8; k++) t.add(G.box(0.12, 0.6, 0.3), a.col2, { x: sgn() * 0.48, y: y - 0.5, z: rand(-0.8, 0.8) });
      t.add(G.box(0.9, 0.3, 1.6), a.col2, { y: y + 0.6 });
      break;
  }
  const leg = new Tpl(kind.length * 17);
  leg.add(G.box(a.body[0] * 0.22 + 0.04, a.leg, a.body[0] * 0.22 + 0.04), a.col, { y: -a.leg / 2 });
  leg.add(G.box(a.body[0] * 0.24 + 0.05, 0.08, a.body[0] * 0.26 + 0.05), 0x1a1612, { y: -a.leg + 0.04 });
  animalTpls[kind] = { body: t.finish(0), leg: leg.finish(0) };
  return animalTpls[kind];
}
function buildAnimal(kind) {
  const a = ANIMALS[kind];
  const T = animalBody(kind);
  const g = new THREE.Group();
  g.add(tplMesh(T.body));
  const legs = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const piv = new THREE.Group();
    piv.position.set(sx * a.hip[0], a.bodyY - a.body[1] * 0.35, sz * a.hip[1]);
    piv.add(tplMesh(T.leg));
    g.add(piv); legs.push(piv);
  }
  return { g, legs, a };
}

const CRY = { cow: 'moo', monkey: 'monkey', wolf: 'howl', camel: 'grunt', yak: 'grunt', deer: null, boar: 'grunt' };

// ------------------------------------------------------------------ crossing animals
export class Crosser extends Entity {
  constructor(mgr, s, kind, opts = {}) {
    const w = mgr.game.track.widthAt(s);
    const dir = opts.dir || sgn();
    const startD = -dir * (w / 2 + rand(4, 9));
    super(mgr, s, startD);
    this.kindName = kind;
    this.kind = 'animal';
    this.dir = dir;
    this.w = w;
    const diff = mgr.game.difficulty;
    const base = { deer: 9, boar: 8, cow: 1.6, monkey: 10, camel: 2.8, wolf: 11, yak: 2.4 }[kind];
    this.speed = base * (0.85 + Math.random() * 0.3) * (1 + diff * 0.25);
    this.stand = kind === 'cow' && Math.random() < 0.6;
    if (this.stand) { this.d = rand(-w / 2 + 2, w / 2 - 2); this.speed = 0.6; }
    // start so the animal reaches the middle of the road around when the car arrives
    this.lead = (Math.abs(this.d) / Math.max(this.speed, 0.5)) * rand(0.75, 1.15) + 0.2;
    if (this.stand) this.lead = 6;
    const { g, legs, a } = buildAnimal(kind);
    this.legs = legs; this.anim = a;
    this.obj.add(g);
    this.started = false;
    this.ph = Math.random() * 6;
    this.damage = { deer: 12, boar: 10, cow: 16, monkey: 6, camel: 18, wolf: 10, yak: 20 }[kind];
    this.weight = this.damage >= 16 ? 'heavy' : 'medium';
    this.mass = { deer: 120, boar: 110, cow: 520, monkey: 14, camel: 480, wolf: 45, yak: 600 }[kind];
    const L = a.body[2], r = Math.max(a.body[0], a.body[1]) * 0.75 + 0.1;
    this.addCollider(0, a.bodyY, -L * 0.3, r);
    this.addCollider(0, a.bodyY, L * 0.3, r);
    this.threat = kind === 'cow' || kind === 'camel' || kind === 'yak' ? null : 'CROSSING';
    this.cried = false;
    this.leapH = 0;
    this._place();
  }
  _place() {
    const yaw = this.speed > 0.8 || !this.stand ? (this.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : this.ph;
    placeOnTrack(this.obj, this.track, this.s, this.d, this.leapH, yaw);
  }
  update(dt, t, car) {
    const T = tta(this, car);
    if (!this.started && T < this.lead) {
      this.started = true;
      if (CRY[this.kindName] && Math.random() < 0.8) this.game.audio.play(CRY[this.kindName], { pan: this.pan(), vol: 0.9 });
    }
    if (this.started) {
      this.d += this.dir * this.speed * dt;
      this.ph += dt * this.speed * 1.6;
      if (this.kindName === 'deer') this.leapH = Math.abs(Math.sin(this.ph * 0.55)) * 1.1;
      if (Math.abs(this.d) > this.w / 2 + 12) this.kill();
    } else this.ph += dt * 0.5;
    const swing = this.started || this.stand ? Math.sin(this.ph * 2.2) * (this.speed > 3 ? 0.8 : 0.3) : 0;
    for (let i = 0; i < 4; i++) this.legs[i].rotation.x = swing * (i === 0 || i === 3 ? 1 : -1);
    this._place();
  }
  onHit() { this.phaseOut(); }
}

// pack of wolves = three crossers with staggered starts
export function wolfPack(mgr, s) {
  const dir = sgn();
  return [0, 1, 2].map((k) => { const c = new Crosser(mgr, s + k * 3.5 - 3.5, 'wolf', { dir }); c.lead += k * 0.25; return c; });
}

// ------------------------------------------------------------------ static obstacles
export class Static extends Entity {
  constructor(mgr, s, d, tpl, opts = {}) {
    super(mgr, s, d);
    this.kind = 'obstacle';
    this.obj.add(tplMesh(tpl));
    this.scale = opts.scale || 1;
    this.obj.scale.setScalar(this.scale);
    placeOnTrack(this.obj, this.track, s, d, opts.h || 0, opts.yaw ?? Math.random() * 6.28);
    for (const c of opts.colliders || [[0, 0.8, 0, 1.2]]) this.addCollider(c[0], c[1], c[2], c[3]);
    this.damage = opts.damage ?? 15;
    this.weight = opts.weight || 'heavy';
    this.breakable = !!opts.breakable;
    if (opts.mass != null) this.mass = opts.mass;
    this.shatterSpeed = opts.shatterSpeed || 0;
    this.color = opts.color || 0x8a7a6a;
    this.spin = opts.spin || 0;
    this.puff = opts.puff;
  }
  update(dt) { if (this.spin) this.obj.rotateY(this.spin * dt); }
  onHit(car, info) {
    // breakables always give way; solid things only break apart when hit hard enough
    if (this.breakable || (this.shatterSpeed && info && info.closing > this.shatterSpeed)) {
      if (this.puff) this.game.fx.dust(this.obj.position, this.puff, 16, 3, 2);
      this.shatter(this.color);
      this.game.audio.play('smash', { pan: this.pan() });
    }
  }
}

function snowmanTpl() {
  const t = new Tpl(5);
  t.add(G.sphere(0.75, 9, 7), 0xf4f8ff, { y: 0.7 }, { jit: 0.03 });
  t.add(G.sphere(0.55, 9, 7), 0xf4f8ff, { y: 1.75 }, { jit: 0.03 });
  t.add(G.sphere(0.38, 9, 7), 0xf4f8ff, { y: 2.5 }, { jit: 0.03 });
  t.add(G.cone(0.07, 0.4, 5), 0xff7a1a, { y: 2.5, z: -0.5, rx: -Math.PI / 2 });
  t.add(G.cyl(0.3, 0.3, 0.35, 8), 0x1a1a1a, { y: 2.95 });
  t.add(G.cyl(0.45, 0.45, 0.04, 8), 0x1a1a1a, { y: 2.78 });
  t.add(G.box(0.9, 0.12, 0.12), 0xd02020, { y: 2.15 });
  for (const y of [1.6, 1.85, 2.0]) t.add(G.sphere(0.05, 4, 3), 0x111111, { y, z: -0.54 });
  return t.finish(0);
}
function crateTpl(n) {
  const t = new Tpl(n);
  for (let k = 0; k < n; k++) {
    const x = (k % 2) * 1.3 - 0.65 * (n > 1 ? 1 : 0), y = k >= 2 ? 1.95 : 0.65;
    t.add(G.box(1.3, 1.3, 1.3), 0xb88a3a, { x, y, ry: rand(-0.2, 0.2) });
    t.add(G.box(1.34, 0.16, 1.34), 0x3a3a3a, { x, y: y + 0.4 });
    t.add(G.box(0.5, 0.5, 0.02), 0xffcc22, { x, y, z: -0.67 }, { glow: true, intensity: 0.8 });
  }
  return t.finish(0);
}
// jagged rock driven up through the road (lava realm), with the ground glowing where it split
function jagTpl(i) {
  const t = new Tpl(80 + i);
  const n = 3 + (i % 3);
  for (let k = 0; k < n; k++) {
    const hgt = rand(1.7, 3.6) * (k === 0 ? 1.25 : 0.8);
    t.add(G.cone(rand(0.45, 0.8), hgt, 5), k % 2 ? 0x2a211c : 0x1c1613, { x: k === 0 ? 0 : rand(-1.1, 1.1), y: hgt / 2 - 0.2, z: k === 0 ? 0 : rand(-0.9, 0.9), rx: rand(-0.3, 0.3), rz: rand(-0.35, 0.35) }, { noise: 0.1 });
  }
  t.add(G.cyl(1.3, 1.5, 0.5, 7), 0xff5a14, { y: 0.05 }, { glow: true, intensity: 2.0 });
  return t.finish(0);
}
const tplCache = {};
const cached = (k, fn) => tplCache[k] || (tplCache[k] = fn());

export function makeStatic(mgr, type, s, d) {
  const T = getTemplates();
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  switch (type) {
    case 'rock': return new Static(mgr, s, d, pick(T.rock), { scale: rand(1.1, 1.6), colliders: [[0, 0.7, 0, 1.3]], damage: 15, shatterSpeed: 30, color: 0x6a6a62 });
    case 'jag': { const v = Math.floor(Math.random() * 3); return new Static(mgr, s, d, cached('jag' + v, () => jagTpl(v)), { colliders: [[0, 0.9, 0, 1.15], [0, 2.2, 0, 0.7]], damage: 17, shatterSpeed: 38, color: 0x2a211c }); }
    case 'log': {
      const t = cached('log', () => { const x = new Tpl(3); x.add(G.cyl(0.5, 0.55, 7, 8), 0x5a3e28, { y: 0.5, rz: Math.PI / 2 }); x.add(G.cyl(0.46, 0.46, 0.05, 8), 0xb89a70, { x: 3.5, y: 0.5, rz: Math.PI / 2 }); x.add(G.cyl(0.46, 0.46, 0.05, 8), 0xb89a70, { x: -3.5, y: 0.5, rz: Math.PI / 2 }); for (let k = 0; k < 5; k++) x.add(G.ico(0.3, 0), 0x3a6a2a, { x: rand(-3, 3), y: 0.95, z: rand(-0.3, 0.3) }); return x.finish(0); });
      return new Static(mgr, s, d, t, { yaw: rand(-0.3, 0.3), colliders: [[-2.6, 0.5, 0, 0.7], [-1.3, 0.5, 0, 0.7], [0, 0.5, 0, 0.7], [1.3, 0.5, 0, 0.7], [2.6, 0.5, 0, 0.7]], damage: 14, breakable: true, mass: 300, color: 0x5a3e28 });
    }
    case 'wreck': return new Static(mgr, s, d, pick(T.wreck), { colliders: [[0, 0.7, -1.2, 1.1], [0, 0.7, 1.2, 1.1]], damage: 18, mass: 1400, shatterSpeed: 34, color: 0x3a2a24 });
    case 'rubble': return new Static(mgr, s, d, pick(T.rubble), { colliders: [[0, 0.6, 0, 1.8]], damage: 14, breakable: true, mass: 500, color: 0x5a5450, puff: 0x8a8070 });
    case 'cactusRoad': return new Static(mgr, s, d, pick(T.saguaro), { colliders: [[0, 1.5, 0, 0.6], [0, 3, 0, 0.6]], damage: 8, weight: 'medium', breakable: true, mass: 150, color: 0x4a7a3a });
    case 'frozenWreck': return new Static(mgr, s, d, cached('frozenWreck', frozenWreckTpl), { yaw: rand(-0.9, 0.9), colliders: [[0, 0.75, -1.2, 1.1], [0, 0.75, 1.2, 1.1]], damage: 18, mass: 1400, shatterSpeed: 33, color: 0x9ac8e8, puff: 0xffffff });
    case 'snowman': return new Static(mgr, s, d, cached('snowman', snowmanTpl), { yaw: Math.PI + rand(-0.4, 0.4), colliders: [[0, 0.8, 0, 0.8], [0, 1.9, 0, 0.6]], damage: 5, weight: 'light', breakable: true, mass: 60, color: 0xf4f8ff, puff: 0xffffff });
    case 'iceSpike': return new Static(mgr, s, d, pick(T.iceCrystal), { scale: rand(1.2, 1.7), colliders: [[0, 1.2, 0, 1.3]], damage: 14, shatterSpeed: 24, color: 0x80d8ff });
    case 'crate': { const n = 1 + Math.floor(Math.random() * 3); return new Static(mgr, s, d, cached('crate' + n, () => crateTpl(n)), { yaw: rand(-0.3, 0.3), colliders: [[-0.6, 0.7, 0, 0.9], [0.6, 0.7, 0, 0.9]], damage: 6, weight: 'light', breakable: true, mass: 45 * n, color: 0xb88a3a }); }
    case 'asteroid': return new Static(mgr, s, d, pick(T.asteroid), { scale: rand(0.9, 1.4), h: mgr.hAt(s, 1.2, 2.5), colliders: [[0, 0, 0, 1.9]], damage: 18, spin: rand(-0.6, 0.6), shatterSpeed: 32, color: 0x5a5550 });
  }
  return null;
}

// ------------------------------------------------------------------ falling tree (forest)
export class FallingTree extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    const side = sgn();
    super(mgr, s, side * (w / 2 + 3));
    this.side = side;
    this.threat = 'TIMBER';
    const T = getTemplates();
    const tree = tplMesh(T.oak[2]);
    tree.scale.setScalar(1.25);
    this.pivot = new THREE.Group();
    this.pivot.add(tree);
    this.obj.add(this.pivot);
    placeOnTrack(this.obj, this.track, s, this.d, 0, 0);
    this.angle = 0; this.falling = false; this.done = false;
    this.lead = 2.6;
    this.damage = 18;
    this.H = 12;
    this.shatterSpeed = 27; // a fallen trunk gives way if you hit it fast enough
    this.colY = [];
    for (let k = 1; k <= 7; k++) { this.addCollider(0, k * 1.5, 0, 0.7); this.colY.push(k * 1.5); }
    this.addCollider(0, 10.5, 0, 2.6); this.colY.push(10.5);
  }
  /** The trunk pivots at its foot toward the road; its colliders have to come down with it. */
  _layColliders() {
    const sn = -this.side * Math.sin(this.angle), cs = Math.cos(this.angle);
    for (let k = 0; k < this.colliders.length; k++) this.colliders[k].local.set(sn * this.colY[k], Math.max(0.65, cs * this.colY[k]), 0);
  }
  onHit(car, info) {
    if (info && info.closing > this.shatterSpeed) {
      const p = car.pos.clone();
      this.game.fx.chunks(p, 0x5a3e28, 14, 9, 0.4, p.y - 0.6);
      this.game.fx.burst(p, 24, 0x6a9a3a, 7, 1.0, 0.25, { soft: true, alpha: 0.9, grav: 4 });
      this.game.audio.play('smash', { pan: this.pan() });
      this.kill();
    }
  }
  update(dt, t, car) {
    if (!this.falling && tta(this, car) < this.lead) {
      this.falling = true; this.game.audio.play('creak', { pan: this.pan() });
      this.game.fx.dust(this.obj.position, 0x6a8a3a, 10, 2, 2);
    }
    if (this.falling && !this.done) {
      this.vel = (this.vel || 0.15) + dt * 1.6;
      this.angle = Math.min(Math.PI / 2 - 0.06, this.angle + this.vel * dt);
      if (this.angle >= Math.PI / 2 - 0.06) {
        this.done = true;
        this.game.audio.play('thud', { pan: this.pan(), vol: 1 });
        this.game.shake(0.35);
        const p = this.obj.localToWorld(new THREE.Vector3(-this.side * 7, 0.5, 0));
        this.game.fx.dust(p, 0x6a6040, 20, 4, 5);
        this.game.fx.burst(p, 30, 0x6a9a3a, 6, 1.2, 0.25, { soft: true, alpha: 0.9, grav: 4 });
      }
    }
    this.pivot.rotation.z = this.side * this.angle;
    this._layColliders();
  }
}

// ------------------------------------------------------------------ trucks (ghats)
const truckTex = [];
export class Truck extends Entity {
  constructor(mgr, s, oncoming) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, oncoming ? w / 4 + 0.3 : -w / 4);
    this.oncoming = oncoming;
    this.threat = oncoming ? 'ONCOMING' : null;
    this.speed = oncoming ? rand(13, 19) * (1 + mgr.game.difficulty * 0.2) : rand(8, 12);
    if (!truckTex.length) for (let i = 0; i < 4; i++) truckTex.push(truckArtTexture(i * 13 + 5));
    const tex = truckTex[Math.floor(Math.random() * truckTex.length)];
    const pal = [0xe8452c, 0xf2b51d, 0x2a9d4a, 0x1f6fd1, 0xd63aa0, 0xff7a1a];
    const body = pal[Math.floor(Math.random() * pal.length)];
    const g = new THREE.Group();
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.2, 2.0), lit(body, { roughness: 0.5 }));
    cab.position.set(0, 1.9, -3.0);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 5.6), lit(0x7a5a2a));
    bed.position.set(0, 2.1, 0.9);
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.9, 5.4), lit(0x2a6a9a));
    tarp.position.set(0, 3.7, 0.9);
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.4, 8.0), lit(0x222222));
    chassis.position.set(0, 0.8, -0.4);
    const art = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.9, 0.9, 0.9) }));
    art.position.set(0, 2.3, 3.72);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.8), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.9, 0.9, 0.9) }));
    front.position.set(0, 2.6, -4.01); front.rotation.y = Math.PI;
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.8), new THREE.MeshStandardMaterial({ color: 0x0a1418, roughness: 0.1, metalness: 0.4 }));
    wind.position.set(0, 2.3, -4.01); wind.rotation.y = Math.PI; wind.position.y = 2.25; front.position.y = 3.15;
    g.add(cab, bed, tarp, chassis, art, front, wind);
    for (const sd of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.22, 12), glowMat(5, 4.6, 3.6)); hl.position.set(sd * 0.85, 1.25, -4.02); hl.rotation.y = Math.PI; g.add(hl);
      const tl = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), glowMat(4, 0.3, 0.2)); tl.position.set(sd * 1.0, 1.2, 3.72); g.add(tl);
      for (const z of [-2.8, 1.0, 2.6]) { const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), lit(0x111111)); wh.rotation.z = Math.PI / 2; wh.position.set(sd * 1.15, 0.55, z); g.add(wh); }
      // tassels
      const ts = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), glowMat(2, 0.3, 1.2)); ts.position.set(sd * 1.2, 0.4, -4.0); g.add(ts);
    }
    for (const m of g.children) m.castShadow = true;
    this.obj.add(g);
    this.yaw = oncoming ? Math.PI : 0;
    for (const z of [-3, 0, 3]) this.addCollider(0, 1.8, z, 1.55);
    this.damage = 32; this.weight = 'heavy'; this.mass = 9000;
    this.honked = false;
    this.active = false;
    placeOnTrack(this.obj, this.track, this.s, this.d, 0, this.yaw);
  }
  update(dt, t, car) {
    const dist = this.s - car.s;
    if (!this.active && dist < 420) this.active = true;
    if (!this.active) return;
    this.s += (this.oncoming ? -1 : 1) * this.speed * dt;
    if (this.oncoming && !this.honked && dist < 85 && dist > 0) { this.honked = true; this.game.audio.play('horn', { pan: this.pan() }); }
    if (this.s < car.s - 80 || this.s > this.track.sMax() - 20) { this.kill(); return; }
    placeOnTrack(this.obj, this.track, this.s, this.d, 0, this.yaw);
  }
  onHit() { this.speed *= 0.3; this.game.audio.play('horn', { pan: this.pan() }); }
}

// ------------------------------------------------------------------ rolling things (landslide boulders, avalanche snowballs, tumbleweeds)
export class Roller extends Entity {
  constructor(mgr, s, type, delay = 0, dir = null) {
    const w = mgr.game.track.widthAt(s);
    const fromLeft = type === 'boulder' ? true : type === 'tumbleweed' ? Math.random() < 0.5 : Math.random() < 0.5;
    const dirn = dir ?? (fromLeft ? 1 : -1);
    super(mgr, s, -dirn * (w / 2 + 10));
    this.type = type; this.dir = dirn; this.w = w;
    this.delay = delay;
    const diff = mgr.game.difficulty;
    this.r = type === 'snowball' ? 1.0 : type === 'tumbleweed' ? 0.8 : rand(1.1, 1.7);
    this.speed = (type === 'tumbleweed' ? rand(6, 9) : type === 'snowball' ? rand(10, 13) : rand(9, 12)) * (1 + diff * 0.2);
    this.h = type === 'tumbleweed' ? 1 : 7;
    this.vy = 0;
    const g = new THREE.Group();
    if (type === 'tumbleweed') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x9a7a4a, wireframe: true });
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(this.r, 1), mat));
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(this.r * 0.7, 1), mat));
      this.damage = 3; this.weight = 'light'; this.breakable = true; this.mass = 3;
    } else if (type === 'snowball') {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), lit(0xf2f6ff, { roughness: 0.9 }));
      m.castShadow = true; g.add(m);
      this.damage = 24; this.weight = 'heavy'; this.mass = 900;
      this.threat = 'AVALANCHE';
    } else {
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), lit(0x6a6658));
      m.castShadow = true; g.add(m);
      this.damage = 22; this.weight = 'heavy'; this.mass = 2500;
      this.threat = 'ROCKFALL';
    }
    this.ball = g;
    this.obj.add(g);
    this.col = this.addCollider(0, 0, 0, this.r);
    this.lead = (Math.abs(this.d) / this.speed) * rand(0.8, 1.1) + delay;
    this.started = false;
    this.roll = 0;
    placeOnTrack(this.obj, this.track, this.s, this.d, this.h + this.r);
  }
  update(dt, t, car) {
    if (!this.started && tta(this, car) < this.lead) {
      this.started = true;
      if (this.type !== 'tumbleweed' && !this.mgr.rumbled) { this.game.audio.play('rumble', { pan: this.pan() }); this.mgr.rumbled = true; setTimeout(() => (this.mgr.rumbled = false), 1500); }
    }
    if (!this.started) return;
    this.d += this.dir * this.speed * dt;
    const onRoad = Math.abs(this.d) < this.w / 2 + 1;
    if (this.type === 'snowball') { this.r = Math.min(2.3, this.r + dt * 0.5); this.col.r = this.r; this.ball.scale.setScalar(this.r); }
    // descend from the slope onto the road, then bounce
    this.vy -= 22 * dt;
    this.h += this.vy * dt;
    const ground = onRoad ? 0 : Math.abs(this.d) > this.w / 2 + 6 && this.dir * this.d > 0 ? -40 : Math.max(0, (Math.abs(this.d) - this.w / 2) * 0.8);
    if (this.h < ground) {
      this.h = ground;
      const bounce = this.type === 'tumbleweed' ? rand(4, 6) : this.vy < -6 ? -this.vy * 0.3 : 0;
      if (this.vy < -6 && onRoad && this.type !== 'tumbleweed') { this.game.fx.dust(this.obj.position, this.type === 'snowball' ? 0xffffff : 0x8a8070, 6, 2.5, 1); }
      this.vy = bounce;
    }
    if (this.type === 'snowball' && onRoad && Math.random() < dt * 30) this.game.fx.dust(this.obj.position, 0xffffff, 1, 1.4, 1);
    this.roll += (this.speed / this.r) * dt;
    this.ball.rotation.set(0, 0, -this.dir * this.roll);
    if (this.h < -35 || Math.abs(this.d) > this.w / 2 + 40) this.kill();
    placeOnTrack(this.obj, this.track, this.s, this.d, this.h + this.r);
  }
  onHit() {
    if (this.type === 'tumbleweed') { this.game.fx.chunks(this.obj.position, 0x9a7a4a, 8, 5, 0.15); this.kill(); }
    else if (this.type === 'snowball') { this.game.fx.dust(this.obj.position, 0xffffff, 24, 4, 3); this.kill(); }
    else { this.game.fx.chunks(this.obj.position, 0x6a6658, 8, 7, 0.5); this.kill(); }
  }
}
export function rollers(mgr, s, type) {
  const n = type === 'tumbleweed' ? 1 + (Math.random() < 0.4 ? 1 : 0) : 2 + Math.floor(Math.random() * 2);
  const dir = type === 'boulder' ? 1 : sgn();
  return Array.from({ length: n }, (_, k) => new Roller(mgr, s + rand(-6, 6) + k * 4, type, k * rand(0.3, 0.7), dir));
}

// ------------------------------------------------------------------ the sandworm
export class Sandworm extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    this.threat = 'SANDWORM';
    this.segs = [];
    this.N = 22;
    const skin = lit(0x8a5a3a, { roughness: 0.7 }), plate = lit(0x5a3a2a);
    for (let i = 0; i < this.N; i++) {
      const r = (1.75 - (i / this.N) * 0.9);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), i % 2 ? skin : plate);
      m.castShadow = true;
      this.obj.add(m);
      this.segs.push({ m, r, c: this.addCollider(0, -50, 0, r * 0.95) });
    }
    // head with teeth ring and glowing maw
    const head = this.segs[0].m;
    const maw = new THREE.Mesh(new THREE.CircleGeometry(1.2, 12), glowMat(3, 1.2, 0.3));
    maw.position.z = -1.6; maw.rotation.y = Math.PI; head.add(maw);
    for (let k = 0; k < 10; k++) { const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, 4), lit(0xf0e8d0)); const a = (k / 10) * Math.PI * 2; tooth.position.set(Math.cos(a) * 1.3, Math.sin(a) * 1.3, -1.6); tooth.rotation.x = -Math.PI / 2; head.add(tooth); }
    this.u = -0.1;
    this.started = false;
    this.damage = 26; this.weight = 'heavy';
    this.R = 8.5;
    placeOnTrack(this.obj, this.track, s, 0, 0);
  }
  pathAt(u, out) {
    const th = u * Math.PI;
    out.set(-this.R * Math.cos(th), -3 + 12.5 * Math.sin(th), 0);
    return out;
  }
  update(dt, t, car) {
    if (!this.started && tta(this, car) < 3.4) {
      this.started = true; this.game.audio.play('worm', { vol: 1.2 }); this.game.shake(0.4);
      this.game.fx.dust(this.obj.localToWorld(new THREE.Vector3(-this.R, 0, 0)), 0xd8985a, 30, 5, 4);
    }
    if (!this.started) { for (const sg of this.segs) sg.m.visible = false; return; }
    const prevU = this.u;
    this.u += dt * 0.36;
    if (prevU < 1 && this.u >= 1) this.game.fx.dust(this.obj.localToWorld(new THREE.Vector3(this.R, 0, 0)), 0xd8985a, 30, 5, 4);
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    let anyVisible = false;
    for (let i = 0; i < this.N; i++) {
      const sg = this.segs[i];
      const u = this.u - i * 0.042;
      if (u < 0 || u > 1) { sg.m.visible = false; sg.c.local.set(0, -60, 0); continue; }
      anyVisible = true;
      sg.m.visible = true;
      this.pathAt(u, p); this.pathAt(u + 0.01, q);
      sg.m.position.copy(p);
      sg.m.lookAt(this.obj.localToWorld(q.clone()));
      sg.c.local.copy(p);
    }
    if (!anyVisible && this.u > 1) this.kill();
  }
  onHit() { this.game.audio.play('worm', { vol: 0.8 }); }
}

// ------------------------------------------------------------------ falling building (ashfall)
export class FallingBuilding extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    const side = sgn();
    super(mgr, s, side * (w / 2 + 5));
    this.side = side;
    this.threat = 'COLLAPSE';
    const T = getTemplates();
    this.height = 15 + w * 0.15;
    const b = tplMesh(T.ruin[Math.floor(Math.random() * T.ruin.length)]);
    const bb = new THREE.Box3().setFromObject(b);
    const sy = this.height / Math.max(1, bb.max.y);
    b.scale.set(0.7, sy, 0.7);
    this.pivot = new THREE.Group();
    this.pivot.add(b);
    this.obj.add(this.pivot);
    placeOnTrack(this.obj, this.track, s, this.d, 0, 0);
    this.angle = 0; this.falling = false; this.done = false;
    this.damage = 35; this.weight = 'heavy';
    this.colY = [];
    for (let k = 1; k <= 6; k++) { this.addCollider(0, (k / 6) * this.height - 1.5, 0, 2.6); this.colY.push((k / 6) * this.height - 1.5); }
  }
  /** The tower topples about its base across the road; the colliders topple with it. */
  _layColliders() {
    const sn = -this.side * Math.sin(this.angle), cs = Math.cos(this.angle);
    for (let k = 0; k < this.colliders.length; k++) this.colliders[k].local.set(sn * this.colY[k], Math.max(1.4, cs * this.colY[k]), 0);
  }
  update(dt, t, car) {
    if (!this.falling && tta(this, car) < 3.2) {
      this.falling = true; this.game.audio.play('collapse', { pan: this.pan(), vol: 1.2 });
      this.game.fx.dust(this.obj.position, 0x5a5450, 24, 5, 4);
    }
    if (this.falling && !this.done) {
      this.vel = (this.vel || 0.05) + dt * 0.9;
      this.angle = Math.min(Math.PI / 2 - 0.02, this.angle + this.vel * dt);
      if (Math.random() < dt * 20) this.game.fx.dust(this.obj.localToWorld(new THREE.Vector3(0, this.height * Math.random(), 0)), 0x5a5450, 2, 3, 2);
      if (this.angle >= Math.PI / 2 - 0.02) {
        this.done = true;
        this.game.audio.play('explosion', { pan: this.pan(), vol: 0.8 });
        this.game.shake(0.7);
        for (let k = 0; k < 4; k++) {
          const p = this.obj.localToWorld(new THREE.Vector3(-this.side * (k + 1) * this.height / 5, 1, 0));
          this.game.fx.dust(p, 0x5a5450, 14, 5, 3);
          this.game.fx.chunks(p, 0x4a4440, 6, 8, 0.8, p.y - 1);
        }
      }
    }
    this.pivot.rotation.z = this.side * this.angle;
    this._layColliders();
  }
}

// ------------------------------------------------------------------ meteors (ashfall impacts)
export class Meteor extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, rand(-w / 2 + 2.5, w / 2 - 2.5));
    this.threat = 'METEOR';
    this.state = 0; // 0 waiting, 1 falling, 2 burning
    this.rock = new THREE.Group();
    const core = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), lit(0x2a1a14, { emissive: new THREE.Color(1.2, 0.35, 0.05), emissiveIntensity: 1 }));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(2.0, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.2, 0.3), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.rock.add(core, fire);
    this.fire = fire;
    this.obj.add(this.rock);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(3.4, 4.2, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.3, 0.2), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.position.y = 0.08;
    this.obj.add(this.marker);
    placeOnTrack(this.obj, this.track, this.s, this.d, 0);
    this.rock.visible = false;
    this.fallTime = 2.0;
    this.damage = 30; this.weight = 'heavy';
    this.from = new THREE.Vector3(sgn() * rand(30, 60), 110, -rand(40, 90));
  }
  update(dt, t, car) {
    if (this.state === 0 && tta(this, car) < 2.6) { this.state = 1; this.ft = 0; this.rock.visible = true; this.game.audio.play('whistle', { pan: this.pan() }); }
    if (this.state === 1) {
      this.ft += dt;
      const k = Math.min(1, this.ft / this.fallTime);
      this.rock.position.lerpVectors(this.from, new THREE.Vector3(0, 0.8, 0), k * k);
      this.rock.rotation.x += dt * 4;
      this.marker.material.opacity = 0.3 + 0.5 * Math.abs(Math.sin(t * 10));
      this.marker.scale.setScalar(1.2 - k * 0.3);
      const wp = this.obj.localToWorld(this.rock.position.clone());
      this.game.fx.glow.spawn(wp.x, wp.y, wp.z, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 0.6, 2.0, 0.2, 3, 1.1, 0.3, 1, 1, 0);
      this.game.fx.soft.spawn(wp.x, wp.y, wp.z, 0, 0, 0, 1.6, 2.5, 5, 0.15, 0.1, 0.08, 0.5, 0.5, -1);
      if (k >= 1) {
        this.state = 2; this.burn = 7;
        const p = this.obj.position;
        this.game.fx.explosion(p, 1.3);
        this.game.audio.play('explosion', { pan: this.pan(), vol: 1.2 });
        const dist = this.game.car.pos.distanceTo(p);
        this.game.shake(Math.max(0.2, 1 - dist / 80));
        this.marker.visible = false;
        this.fire.scale.setScalar(0.6);
        this.addCollider(0, 0.8, 0, 1.6);
        if (dist < 7) this.game.onEntityHit(this, { point: p, normal: this.game.car.pos.clone().sub(p).normalize(), pen: 0, blast: 1 - dist / 7 });
      }
    }
    if (this.state === 2) {
      this.burn -= dt;
      this.fire.scale.setScalar(0.5 + Math.sin(t * 20) * 0.08);
      if (Math.random() < dt * 25) { const p = this.obj.position; this.game.fx.glow.spawn(p.x + rand(-1, 1), p.y + 1, p.z + rand(-1, 1), 0, rand(2, 5), 0, 0.8, 0.6, 0.1, 3, 1.0, 0.2, 1, 0.5, -2); }
      if (this.burn < 0) this.kill();
    }
  }
}

// ------------------------------------------------------------------ lava spouts (lava realm)
/**
 * A vent that throws a tall column of lava every few seconds. The ground round it flares before it goes.
 * On the road it burns whatever is over it; `far` ones stand off in the lava fields and are scenery.
 */
export class FireJet extends Entity {
  constructor(mgr, s, far = false) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, far ? sgn() * rand(w / 2 + 16, w / 2 + 95) : rand(-w / 2 + 3, w / 2 - 3));
    this.far = far;
    if (far) this.kind = 'ambient'; else this.threat = 'LAVA';
    this.R = far ? rand(2.4, 5) : 1.7;
    this.H = far ? rand(34, 62) : rand(17, 25);
    const R = this.R;
    this.vent = new THREE.Mesh(new THREE.CircleGeometry(R * 1.5, 14), glowMat(3, 0.8, 0.1));
    this.vent.rotation.x = -Math.PI / 2; this.vent.position.y = 0.06;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.1, R * 1.9, 0.8, 9, 1, true), lit(0x1c1512, { side: THREE.DoubleSide }));
    rim.position.y = 0.3;
    // the column: a bright core inside a darker, wider sheath, both stretched to the height of the eruption
    this.col = new THREE.Group();
    const sheath = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.5, R, 1, 12, 1, true), glowMat(3.0, 0.7, 0.06));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.28, R * 0.6, 1, 10, 1, true), glowMat(4.2, 2.6, 0.7));
    sheath.position.y = 0.5; core.position.y = 0.5;
    this.col.add(sheath, core);
    this.crown = new THREE.Mesh(new THREE.SphereGeometry(R * 1.25, 10, 7), glowMat(3.6, 1.5, 0.25));
    this.obj.add(this.vent, rim, this.col, this.crown);
    placeOnTrack(this.obj, this.track, s, this.d, far ? -3.5 : 0.3);
    this.period = far ? rand(4, 7.5) : 3.6; this.phase = Math.random() * this.period;
    this.damage = 14; this.weight = 'light';
    this.wasUp = false;
  }
  /** 0..1: how high the column stands right now. */
  level() {
    const p = (this.mgr.time + this.phase) % this.period;
    return p < 0.22 ? p / 0.22 : p < 1.3 ? 1 : p < 1.75 ? 1 - (p - 1.3) / 0.45 : 0;
  }
  update(dt, t, car) {
    const p = (this.mgr.time + this.phase) % this.period, k = this.level();
    const warn = p > this.period - 0.8;
    this.vent.material.color.setRGB(warn ? 5 + Math.sin(t * 40) : 3, warn ? 1.8 : 0.8, 0.1);
    const h = Math.max(0.001, k * this.H);
    this.col.scale.set(1, h, 1); this.col.visible = k > 0.01;
    this.crown.position.y = h; this.crown.visible = k > 0.05; this.crown.scale.setScalar(0.7 + 0.5 * k + Math.random() * 0.15);
    if (k > 0.05 && Math.abs(this.s - car.s) < 420) {
      // lava thrown off the top, falling back in arcs, and spatter round the foot
      const o = this.obj.position, fx = this.game.fx, R = this.R;
      for (let n = this.far ? 2 : 4; n > 0; n--) fx.glow.spawn(o.x + rand(-R, R), o.y + h * rand(0.75, 1), o.z + rand(-R, R), rand(-7, 7), rand(1, 9), rand(-7, 7), rand(0.9, 1.6), R * rand(0.7, 1.4), R * 0.3, 3.4, 1.1, 0.15, 1, 0.2, 1);
      if (Math.random() < dt * 20) fx.glow.spawn(o.x + rand(-R, R), o.y + 0.4, o.z + rand(-R, R), rand(-5, 5), rand(4, 10), rand(-5, 5), 0.8, R * 0.8, R * 0.2, 3.6, 1.6, 0.3, 1, 0.3, 1);
    }
    if (k > 0.5 && !this.wasUp) {
      const near = Math.abs(this.s - car.s);
      if (near < 160) this.game.audio.play('fire', { pan: this.pan(), vol: this.far ? 0.45 : 0.9 });
      if (!this.far && near < 45) this.game.shake(0.16);
    }
    this.wasUp = k > 0.5;
  }
  collide() {
    const car = this.game.car;
    if (this.far || this.level() < 0.3 || car.h > this.H) return null;
    if (Math.abs(car.s - this.s) < this.R + 1.7 && Math.abs(car.d - this.d) < this.R + 1.1) return { point: this.obj.position, normal: new THREE.Vector3(0, 1, 0), pen: 0, burn: true };
    return null;
  }
}

// ------------------------------------------------------------------ desert: tornadoes
const TWISTER_GLSL = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }`;
let twisterMat = null;
const twister = () => twisterMat || (twisterMat = new THREE.ShaderMaterial({
  uniforms: { uTime: U.time },
  vertexShader: `uniform float uTime; varying vec2 vUv;
    void main(){ vUv = uv; vec3 p = position; float k = uv.y;
      // the funnel leans and writhes more the higher it goes
      p.x += sin(k * 4.0 + uTime * 1.3) * k * k * 0.16 * position.y; p.z += cos(k * 3.1 + uTime * 0.9) * k * k * 0.13 * position.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
  fragmentShader: TWISTER_GLSL + `uniform float uTime; varying vec2 vUv;
    void main(){
      // sand wound round the funnel, racing sideways and climbing
      float n = fbm(vec2(vUv.x * 7.0 - uTime * 2.4 + vUv.y * 4.0, vUv.y * 6.0 - uTime * 0.9));
      float a = smoothstep(0.28, 0.7, n) * (0.5 + 0.5 * (1.0 - vUv.y)) + 0.22;
      vec3 col = mix(vec3(0.5, 0.36, 0.22), vec3(0.98, 0.8, 0.54), n);
      gl_FragColor = vec4(col, a * 0.9 * smoothstep(1.0, 0.8, vUv.y) * smoothstep(0.0, 0.04, vUv.y));
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
}));

/**
 * A tornado wandering across the road. It drags the car toward it, gently from a distance and harder close
 * in; drive into the funnel and it throws the car. `far` ones stalk the horizon and do nothing.
 */
export class Tornado extends Entity {
  constructor(mgr, s, far = false) {
    const w = mgr.game.track.widthAt(s), side = sgn();
    super(mgr, s, far ? side * rand(110, 260) : side * (w / 2 + 6));
    this.far = far; this.w = w;
    if (far) this.kind = 'ambient'; else this.threat = 'TORNADO';
    this.H = far ? rand(110, 170) : rand(48, 66);
    this.R = far ? rand(9, 16) : 3.6;
    const geo = new THREE.CylinderGeometry(this.R * 3.4, this.R * 0.45, this.H, 22, 14, true);
    geo.translate(0, this.H / 2, 0);
    this.funnel = new THREE.Mesh(geo, twister());
    this.funnel.renderOrder = 6;
    this.obj.add(this.funnel);
    this.bits = [];
    if (!far) {
      const g = new THREE.TetrahedronGeometry(0.5), m = lit(0x8a6a48);
      for (let k = 0; k < 26; k++) { const b = new THREE.Mesh(g, m); b.userData = { a: rand(0, 6.28), y: rand(0.5, 26), r: rand(0.8, 1.5), sp: rand(2.5, 5) }; this.obj.add(b); this.bits.push(b); }
    }
    this.ph = Math.random() * 6; this.s0 = s;
    this.damage = 22; this.weight = 'heavy';
    placeOnTrack(this.obj, this.track, s, this.d, 0);
  }
  update(dt, t, car) {
    if (!this.far) {
      // back and forth across the road, drifting along it a little
      this.d = Math.sin(t * 0.33 + this.ph) * (this.w / 2 + 5);
      this.s = this.s0 + Math.sin(t * 0.19 + this.ph * 2) * 9;
    }
    placeOnTrack(this.obj, this.track, this.s, this.d, 0);
    this.funnel.rotation.y -= dt * 2.2;
    for (const b of this.bits) { const u = b.userData; u.a += dt * u.sp; u.y += dt * 4; if (u.y > 28) u.y = 0.5; const rr = this.R * (0.6 + u.y * 0.09) * u.r; b.position.set(Math.cos(u.a) * rr, u.y, Math.sin(u.a) * rr); b.rotation.set(u.a * 2, u.a, 0); }
    if (this.far) return;
    const o = this.obj.position;
    if (Math.random() < dt * 14) this.game.fx.dust(o, 0xd8a468, 2, 3.2, this.R * 1.6);
    // the pull: nothing beyond 75 m, a firm tug close in
    const dx = o.x - car.pos.x, dz = o.z - car.pos.z, dist = Math.hypot(dx, dz);
    this.near = dist;
    if (dist < 75 && dist > 0.5) {
      const k = 1 - dist / 75, a = 15 * k * k;
      car.vel.x += (dx / dist) * a * dt; car.vel.z += (dz / dist) * a * dt;
      if (!this.heard && dist < 60) { this.heard = true; this.game.audio.play('whoosh', { pan: this.pan(), vol: 0.9 }); }
    }
  }
  collide() {
    const car = this.game.car;
    if (this.far || !(this.near < this.R + 1.8) || car.h > 14) return null;
    const p = this.obj.position;
    return { point: p, normal: car.pos.clone().sub(p).setY(0).normalize(), pen: 0, blast: 0.65 };
  }
  onHit(car) {
    // picked up and thrown
    car.vel.y += 9; car.angVel.y += 3.5 * sgn();
    this.game.audio.play('whoosh', { vol: 1 }); this.game.shake(0.6);
  }
}

// ------------------------------------------------------------------ ghats: the mountainside coming down
const slideGeo = new THREE.DodecahedronGeometry(1, 0);
let slideMat = null;
/**
 * A landslide: boulders and mud breaking off the slope above the road. It is timed to come down just behind
 * the car as long as the car keeps its speed (the point is the fright, not the hit); brake hard and it
 * lands on you. About one in five comes down ahead instead and leaves a rock lying on the road.
 */
export class Slide extends Entity {
  constructor(mgr, car, k) {
    const T = rand(1.5, 2.3); // seconds until it reaches the road
    const ahead = Math.random() < 0.2;
    super(mgr, car.s + Math.max(car.fwdSpeed, 8) * T + (ahead ? rand(30, 60) : -rand(7, 24)), 0);
    this.kind = 'ambient';
    this.T = T; this.age = 0; this.ahead = ahead;
    const w = this.track.widthAt(this.s);
    this.w = w;
    slideMat = slideMat || lit(0x6a5c4c);
    this.rocks = [];
    const n = 3 + Math.floor(k * 4 + Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const size = rand(0.6, 1.5) * (i === 0 ? 1.5 : 1);
      const m = new THREE.Mesh(slideGeo, slideMat);
      m.scale.set(size, size * rand(0.7, 1), size * rand(0.8, 1.2)); m.castShadow = true;
      this.mgr.root.add(m);
      // a rock that lands ahead lands on the side of the road the car is not on
      const d1 = ahead && i === 0 ? clamp(-Math.sign(car.d || 1) * rand(2, w / 2 - 2), -w / 2 + 2, w / 2 - 2) : rand(-w / 2 + 1, w / 2 - 1);
      this.rocks.push({ m, size, s: this.s + rand(-6, 6), d0: -(w / 2 + rand(16, 42)), d1, delay: rand(0, 0.45), spin: rand(2, 6), landed: false, y: 0 });
    }
    this.damage = 15; this.weight = 'heavy';
    this.game.audio.play('collapse', { pan: -0.6, vol: 0.35 + k * 0.35 });
  }
  update(dt, t, car) {
    this.age += dt;
    const tr = this.track, w = this.w, g = this.game;
    let live = 0;
    for (const r of this.rocks) {
      const tau = (this.age - r.delay) / this.T;
      if (tau < 0) { r.m.visible = false; live++; continue; }
      r.m.visible = true;
      let d, h;
      if (tau < 1) {
        // bounding down the slope
        d = lerp(r.d0, r.d1, Math.pow(tau, 1.25));
        h = Math.max(0, -d - w / 2) * 1.15 + Math.abs(Math.sin(tau * 10)) * 2.6 * (1 - tau) + r.size * 0.5;
        if (Math.random() < dt * 9) g.fx.dust(r.m.position, 0x8a7460, 2, 2.4, 1.5);
      } else {
        if (!r.landed) {
          r.landed = true;
          tr.pointAt(r.s, r.d1, 0.4, _p);
          const dist = _p.distanceTo(car.pos);
          g.fx.dust(_p, 0x8a7460, 14, 4, 3); g.fx.chunks(_p, 0x5a4e40, 6, 8, 0.35, _p.y - 0.3);
          if (dist < 90) { g.audio.play('thud', { pan: this.pan(), vol: clamp(1.2 - dist / 80, 0.2, 1) }); g.shake(clamp(0.5 - dist / 120, 0, 0.45)); }
          if (dist < r.size + 2.3) g.onEntityHit(this, { point: _p.clone(), normal: car.pos.clone().sub(_p).setY(0).normalize(), pen: 0, blast: 0.6 });
          if (this.ahead && r === this.rocks[0]) { this.mgr.add(makeStatic(this.mgr, 'rock', r.s, r.d1), Math.floor(r.s / 64)); r.m.visible = false; r.dead = true; continue; }
        }
        if (r.dead) continue;
        // across the road and over the edge into the valley
        const x = (tau - 1) * this.T;
        d = r.d1 + x * 9;
        h = d < w / 2 ? r.size * 0.5 + Math.abs(Math.sin(x * 6)) * 0.8 * Math.exp(-x) : r.size * 0.5 - Math.pow(d - w / 2, 1.6) * 0.5;
        if (h < -40) { r.dead = true; r.m.visible = false; continue; }
      }
      tr.pointAt(r.s, d, h, r.m.position);
      r.m.rotation.x += dt * r.spin; r.m.rotation.z += dt * r.spin * 0.7;
      live++;
    }
    if (!live) this.kill();
  }
  kill() { super.kill(); for (const r of this.rocks) r.m.removeFromParent(); }
  dispose() { super.dispose(); for (const r of this.rocks) r.m.removeFromParent(); }
}
const _p = new THREE.Vector3();

// ------------------------------------------------------------------ the ground thrown up beside the road
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const thrustMats = {};
/**
 * A slab of ground the size of a house, driven up out of the earth and tipped on end beside the road, the
 * way the crust buckles where two plates meet. It rises in under a second with a lurch, shedding dust and
 * rock. Scenery: its foot is off the road, though the near ones lean out over it.
 */
export class Upthrust extends Entity {
  constructor(mgr, s, side, molten) {
    const w = mgr.game.track.widthAt(s);
    const near = Math.random() < 0.45;
    super(mgr, s, side * (w / 2 + (near ? rand(4, 7) : rand(8, 30))));
    this.kind = 'ambient';
    const M = thrustMats[molten ? 1 : 0] || (thrustMats[molten ? 1 : 0] = {
      rock: lit(molten ? 0x2c221c : 0x5c4a38), dark: lit(molten ? 0x1a1411 : 0x3c3026),
      skin: molten ? glowMat(2.4, 0.6, 0.07) : lit(0x3f6a2e), // what used to be the surface: turf, or a seam of lava
    });
    const H = rand(10, 24) * (near ? 0.8 : 1), L = rand(11, 28), T = rand(3, 7);
    this.H = H; this.L = L;
    this.slab = new THREE.Group();
    const box = (mat, sx, sy, sz, x, y, z, rz = 0, ry = 0) => { const m = new THREE.Mesh(unitBox, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.set(0, ry, rz); m.castShadow = true; this.slab.add(m); return m; };
    box(M.rock, T, H, L, 0, H / 2, 0);
    box(M.skin, 0.4, H, L * 1.005, side * (T / 2 + 0.2), H / 2, 0);       // the old ground surface, now a wall
    box(M.dark, T * 0.8, H * rand(0.45, 0.7), L * rand(0.35, 0.6), -side * T * 0.9, H * 0.25, rand(-L / 4, L / 4), side * rand(0.15, 0.4), rand(-0.3, 0.3));
    box(M.rock, T * 0.7, H * rand(0.3, 0.55), L * rand(0.25, 0.45), side * T * 0.8, H * 0.18, rand(-L / 3, L / 3), -side * rand(0.2, 0.5), rand(-0.4, 0.4));
    this.lean = side * rand(0.18, 0.62) * (near ? 0.8 : 1); // tipped toward the road
    this.obj.add(this.slab);
    placeOnTrack(this.obj, this.track, s, this.d, 0, rand(-0.4, 0.4));
    this.slab.position.y = -H * 1.1; this.slab.rotation.z = this.lean * 0.2;
    this.age = 0; this.rise = rand(0.5, 0.9); this.boomed = false; this.molten = molten;
  }
  update(dt, t, car) {
    if (this.age < this.rise + 0.1) {
      this.age += dt;
      const x = Math.min(1, this.age / this.rise);
      const e = 1 - Math.pow(1 - x, 3) + Math.sin(x * Math.PI) * 0.1; // fast, lurching a little past the mark
      this.slab.position.y = -this.H * 1.1 * (1 - e) - this.H * 0.1;
      this.slab.rotation.z = this.lean * (0.2 + 0.8 * e);
      const g = this.game, o = this.obj.position;
      if (Math.random() < dt * 45) { _p.copy(o); _p.x += rand(-this.L, this.L) * 0.4; _p.z += rand(-this.L, this.L) * 0.4; g.fx.dust(_p, this.molten ? 0x3a2418 : 0x7a6a56, 3, 4.5, 3); }
      if (!this.boomed && x > 0.12) {
        this.boomed = true;
        const dist = o.distanceTo(car.pos);
        g.audio.play('collapse', { pan: this.pan(), vol: clamp(1.3 - dist / 110, 0.25, 1.1) });
        g.shake(clamp(0.55 - dist / 200, 0.08, 0.5));
        g.fx.chunks(o, this.molten ? 0x2c221c : 0x5c4a38, 12, 13, 0.7, o.y);
        if (this.molten) for (let k = 0; k < 8; k++) g.fx.glow.spawn(o.x + rand(-4, 4), o.y + 1, o.z + rand(-4, 4), rand(-8, 8), rand(6, 16), rand(-8, 8), 1.2, 1.4, 0.3, 3.4, 1.1, 0.15, 1, 0.3, 1);
      }
    }
    if (this.s < car.s - 150) this.kill();
  }
}

// ------------------------------------------------------------------ ice realm: what the cold kept
function frozenWreckTpl() {
  const t = new Tpl(91);
  t.add(G.box(1.9, 0.6, 4.3), 0x3a4654, { y: 0.55 }, { jit: 0.05 });
  t.add(G.box(1.7, 0.6, 2.1), 0x2c3642, { y: 1.15, z: 0.25 }, { jit: 0.05 });
  for (const [x, z] of [[-0.95, -1.4], [0.95, -1.4], [-0.95, 1.4], [0.95, 1.4]]) t.add(G.cyl(0.36, 0.36, 0.3, 8), 0x14161a, { x, y: 0.36, z, rz: Math.PI / 2 });
  t.add(G.box(2.1, 0.24, 4.5), 0xf2f7ff, { y: 1.55, z: 0.1 }, { jit: 0.08 }); // drifted snow on the roof
  t.add(G.box(1.95, 0.16, 1.3), 0xf2f7ff, { y: 0.93, z: -1.55 }, { jit: 0.06 });
  for (let k = 0; k < 8; k++) t.add(G.oct(0.34), 0x9ad8ff, { x: rand(-1.1, 1.1), y: rand(0.2, 1.9), z: rand(-2.2, 2.2), sy: rand(1.6, 3.4), rz: rand(-0.6, 0.6), rx: rand(-0.5, 0.5) });
  for (let k = 0; k < 6; k++) t.add(G.cone(0.07, rand(0.4, 0.9), 4), 0xc8ecff, { x: (k % 2 ? 1 : -1) * 0.97, y: 0.6, z: rand(-2, 2), rx: Math.PI });
  return t.finish(0);
}

// ------------------------------------------------------------------ lab: laser gates
export class Laser extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    const w = mgr.game.track.widthAt(s);
    this.w = w;
    const r = Math.random();
    const diff = mgr.game.difficulty;
    this.mode = r < 0.4 ? 'low' : r < 0.75 ? 'sweep' : 'scan';
    this.threat = 'LASER';
    const em = lit(0x2a3038, { metalness: 0.7, roughness: 0.3 });
    for (const sd of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 0.5), em);
      post.position.set(sd * (w / 2 + 0.5), 2.1, 0); this.obj.add(post);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.8, 0.1), glowMat(3, 0.2, 0.2)); led.position.set(sd * (w / 2 + 0.22), 2.1, 0); this.obj.add(led);
    }
    if (this.mode === 'scan') { const top = new THREE.Mesh(new THREE.BoxGeometry(w + 1.5, 0.3, 0.4), em); top.position.y = 4.3; this.obj.add(top); }
    const beamGeo = this.mode === 'scan' ? new THREE.CylinderGeometry(0.08, 0.08, 4.2, 6) : new THREE.CylinderGeometry(0.08, 0.08, w + 1, 6);
    if (this.mode !== 'scan') beamGeo.rotateZ(Math.PI / 2);
    this.beam = new THREE.Mesh(beamGeo, glowMat(9, 0.5, 0.35));
    this.glow = new THREE.Mesh(this.mode === 'scan' ? new THREE.CylinderGeometry(0.4, 0.4, 4.2, 10, 1, true) : new THREE.CylinderGeometry(0.4, 0.4, w + 1, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 0.08, 0.06), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
    // floor warning strip under the grid
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.1, 0.08), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    warn.rotation.x = -Math.PI / 2; warn.position.y = 0.04; this.obj.add(warn); this.warnStrip = warn;
    if (this.mode !== 'scan') this.glow.rotation.z = Math.PI / 2;
    this.obj.add(this.beam, this.glow);
    this.period = (this.mode === 'sweep' ? 2.4 : 2.8) / (1 + diff * 0.25);
    this.phase = Math.random() * 6;
    this.damage = 10; this.weight = 'light';
    this.bh = 0.7; this.bx = 0;
    placeOnTrack(this.obj, this.track, s, 0, 0);
    this.hum = false;
  }
  update(dt, t) {
    const ph = (t / this.period) * Math.PI * 2 + this.phase;
    if (this.mode === 'low') this.bh = 0.75;
    else if (this.mode === 'sweep') this.bh = 1.8 + Math.sin(ph) * 1.45;
    else { this.bh = 2.1; this.bx = Math.sin(ph) * (this.w / 2 - 0.5); }
    if (this.mode === 'scan') { this.beam.position.set(this.bx, 2.1, 0); this.glow.position.copy(this.beam.position); }
    else { this.beam.position.set(0, this.bh, 0); this.glow.position.copy(this.beam.position); }
    this.glow.material.opacity = 0.45 + Math.random() * 0.25;
    this.warnStrip.material.opacity = 0.25 + 0.2 * Math.sin(t * 8);
  }
  collide() {
    const car = this.game.car;
    if (Math.abs(car.s - this.s) > 2.3) return null;
    if (this.mode === 'scan') {
      if (Math.abs(car.d - this.bx) < 1.15 && car.h < 4) return { point: this.obj.position, normal: new THREE.Vector3(0, 1, 0), pen: 0, burn: true };
      return null;
    }
    const lo = car.h - 0.55, hi = car.h + 0.62;
    if (this.bh > lo && this.bh < hi) return { point: this.obj.position, normal: new THREE.Vector3(0, 1, 0), pen: 0, burn: true };
    return null;
  }
  onHit() { this.game.audio.play('zap', {}); this.game.fx.sparks(this.game.car.pos, new THREE.Vector3(0, 1, 0), 30, 0xff4040, 10); }
}

// ------------------------------------------------------------------ lab: blast doors
export class BlastDoor extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    const w = mgr.game.track.widthAt(s);
    this.w = w;
    this.threat = 'BLAST DOOR';
    const frameM = lit(0xd8a818, { metalness: 0.5, roughness: 0.4 });
    const H = 7.5;
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, H, 1.6), frameM); p.position.set(sd * (w / 2 + 0.7), H / 2, 0); this.obj.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(w + 2.8, 1.2, 1.6), frameM); top.position.y = H + 0.6; this.obj.add(top);
    this.lights = [];
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w + 2.4, 0.35, 0.1), glowMat(0.3, 2.5, 0.6)); bar.position.set(0, H + 0.25, 0.85); this.obj.add(bar); this.lights.push(bar);
    for (const sd of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.2, H - 1, 0.1), glowMat(0.3, 2.5, 0.6)); l.position.set(sd * (w / 2 + 0.05), H / 2, 0.85); this.obj.add(l); this.lights.push(l); }
    const panelM = lit(0x8a929c, { metalness: 0.6, roughness: 0.4 });
    this.panels = [];
    for (const sd of [-1, 1]) {
      const p = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w / 2, H, 0.6), panelM); slab.position.set(sd * w / 4, H / 2, 0); slab.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(w / 2, 0.5, 0.62), lit(0xe8b818)); stripe.position.set(sd * w / 4, 1.2, 0);
      const stripe2 = stripe.clone(); stripe2.position.y = H - 1.2;
      p.add(slab, stripe, stripe2);
      p.position.x = sd * (w / 2);
      this.obj.add(p); this.panels.push({ g: p, sd });
    }
    const diff = mgr.game.difficulty;
    this.period = 4.4 / (1 + diff * 0.2);
    this.phase = Math.random() * this.period;
    this.open = 1;
    this.damage = 30; this.weight = 'heavy';
    placeOnTrack(this.obj, this.track, s, 0, 0);
    this.lastState = 'open';
  }
  update(dt) {
    const p = (this.mgr.time + this.phase) % this.period;
    const P = this.period;
    // open .55P, closing .15P, closed .15P, opening .15P
    let o;
    if (p < 0.55 * P) o = 1; else if (p < 0.7 * P) o = 1 - (p - 0.55 * P) / (0.15 * P); else if (p < 0.85 * P) o = 0; else o = (p - 0.85 * P) / (0.15 * P);
    const state = o === 0 ? 'closed' : o === 1 ? 'open' : 'moving';
    if (state === 'closed' && this.lastState !== 'closed' && Math.abs(this.s - this.game.car.s) < 160) this.game.audio.play('door', { pan: 0 });
    this.lastState = state;
    this.open = o;
    for (const pn of this.panels) pn.g.position.x = pn.sd * o * (this.w / 2);
    const warn = p > 0.45 * P && p < 0.85 * P;
    for (const l of this.lights) l.material.color.setRGB(warn ? 4 : 0.3, warn ? 0.3 : 2.5, warn ? 0.2 : 0.6);
  }
  collide() {
    const car = this.game.car;
    if (Math.abs(car.s - this.s) > 2.6) return null;
    const gapHalf = this.open * this.w / 2;
    if (Math.abs(car.d) + 1.0 > gapHalf) return { point: this.obj.position.clone(), normal: new THREE.Vector3(0, 0, 0), pen: 0, wall: true };
    return null;
  }
}

// ------------------------------------------------------------------ swinging arms (lab robot arm / sea tentacle) & spinners (space)
export class Sweeper extends Entity {
  constructor(mgr, s, type) {
    const w = mgr.game.track.widthAt(s);
    const side = sgn();
    super(mgr, s, type === 'spinner' ? 0 : side * (w / 2 + 1.6));
    this.type = type; this.side = side; this.w = w;
    const diff = mgr.game.difficulty;
    this.period = (type === 'spinner' ? 3.6 : 3.0) / (1 + diff * 0.2);
    this.phase = Math.random() * 6;
    this.arm = new THREE.Group();
    const L = type === 'spinner' ? w * 0.42 : w * 0.72;
    this.L = L;
    if (type === 'roboArm') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 1.6, 10), lit(0xe8b818, { metalness: 0.4 })); base.position.y = 0.8; this.obj.add(base);
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, L), lit(0xe8b818, { metalness: 0.5, roughness: 0.4 })); seg.position.z = -L / 2;
      const claw = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.8, 0.6), lit(0x2a3038)); claw.position.z = -L;
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), glowMat(4, 0.4, 0.2)); led.position.set(0, 0.45, -L);
      this.arm.add(seg, claw, led); this.arm.position.y = 1.3;
      for (let k = 1; k <= 5; k++) this.addCollider(0, 0, 0, 0.75);
      this.damage = 20;
    } else if (type === 'tentacle') {
      const mat = lit(0x8a3a6a, { roughness: 0.6 });
      for (let k = 0; k < 10; k++) { const r = 0.85 - k * 0.06; const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat); m.position.z = -(k / 9) * L; this.arm.add(m); const sucker = new THREE.Mesh(new THREE.SphereGeometry(r * 0.35, 6, 4), glowMat(1.5, 0.4, 1.2)); sucker.position.set(0, -r * 0.8, -(k / 9) * L); this.arm.add(sucker); }
      this.arm.position.y = 1.0;
      for (let k = 1; k <= 5; k++) this.addCollider(0, 0, 0, 0.8);
      this.damage = 22;
      this.threat = 'TENTACLE';
    } else {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 10), lit(0x6a6a78, { metalness: 0.7 })); hub.position.y = 1.4; this.obj.add(hub);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, L * 2), lit(0x9aa0aa, { metalness: 0.7, roughness: 0.3 }));
      const panels = [-1, 1].map((sd) => { const p = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 2.6), lit(0x1a3a8a, { metalness: 0.3, roughness: 0.2 })); p.position.z = sd * L * 0.8; return p; });
      const tips = [-1, 1].map((sd) => { const p = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), glowMat(4, 0.4, 0.4)); p.position.z = sd * L; return p; });
      this.arm.add(bar, ...panels, ...tips); this.arm.position.y = 1.4;
      for (let k = -4; k <= 4; k++) if (k) this.addCollider(0, 0, 0, 0.8);
      this.damage = 16;
      this.threat = 'SPINNER';
    }
    this.obj.add(this.arm);
    const flying = !!mgr.game.track.tube(s, {});
    placeOnTrack(this.obj, this.track, s, this.d, type === 'spinner' ? 0 : mgr.hAt(s, 0, 0));
    // in a flight corridor a spinner turns like a propeller across it, so there is always a gap to thread
    if (flying && type === 'spinner') this.obj.rotateX(Math.PI / 2);
    this.angle = 0;
  }
  update(dt, t) {
    const ph = (t / this.period) * Math.PI * 2 + this.phase;
    if (this.type === 'spinner') this.angle = ph * 0.5;
    else {
      // swing between parallel-to-road (safe) and across the road (blocking)
      const k = (Math.sin(ph) + 1) / 2;
      this.angle = this.side * (Math.PI / 2) * k;
      if (this.type === 'tentacle') this.arm.rotation.x = Math.sin(t * 2) * 0.2;
    }
    this.arm.rotation.y = this.angle;
    // colliders along the arm in obj space
    // arm points along local -Z rotated by angle: dir = (-sin, 0, -cos)
    const cs = Math.cos(this.angle), sn = Math.sin(this.angle);
    let i = 0;
    if (this.type === 'spinner') {
      for (let k = -4; k <= 4; k++) { if (!k) continue; const z = (k / 4) * this.L; this.colliders[i++].local.set(-sn * z, this.arm.position.y, -cs * z); }
    } else {
      for (let k = 1; k <= 5; k++) { const z = (k / 5) * this.L; this.colliders[i++].local.set(-sn * z, this.arm.position.y, -cs * z); }
    }
  }
}

// ------------------------------------------------------------------ lab drones
export class Drone extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, 0);
    this.w = w;
    this.threat = 'DRONE';
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), lit(0xd8dde4, { metalness: 0.6, roughness: 0.3 }));
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), glowMat(5, 0.3, 0.3)); eye.position.z = 0.5;
    this.rotors = [];
    for (const [x, z] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.03, 0.1), lit(0x222222)); r.position.set(x, 0.35, z); this.obj.add(r); this.rotors.push(r); }
    const scan = new THREE.Mesh(new THREE.ConeGeometry(2.0, 4, 16, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 0.05, 0.05), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    scan.position.y = -2; this.obj.add(scan);
    this.obj.add(body, eye);
    this.addCollider(0, 0, 0, 0.9);
    this.phase = Math.random() * 6; this.period = 3.2 / (1 + mgr.game.difficulty * 0.3);
    this.damage = 12; this.weight = 'medium'; this.breakable = true; this.mass = 60;
    this.h = 1.5;
  }
  update(dt, t) {
    const x = Math.sin((t / this.period) * Math.PI * 2 + this.phase) * (this.w / 2 - 1.5);
    this.d = x;
    for (const r of this.rotors) r.rotation.y += dt * 40;
    placeOnTrack(this.obj, this.track, this.s, x, this.h + Math.sin(t * 3) * 0.2, Math.PI);
  }
  onHit() { this.game.fx.explosion(this.obj.position, 0.5); this.game.audio.play('explosion', { vol: 0.5 }); this.kill(); }
}

// ------------------------------------------------------------------ lab electrified floor
export class Electric extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, rand(-w / 2 + 3.5, w / 2 - 3.5));
    this.size = 6;
    this.pad = new THREE.Mesh(new THREE.PlaneGeometry(this.size, this.size), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.6, 1.5), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.pad.rotation.x = -Math.PI / 2; this.pad.position.y = 0.06;
    const frame = new THREE.Mesh(new THREE.RingGeometry(this.size * 0.68, this.size * 0.72, 4, 1), glowMat(2.4, 2, 0.2));
    frame.rotation.x = -Math.PI / 2; frame.rotation.z = Math.PI / 4; frame.position.y = 0.07;
    this.obj.add(this.pad, frame);
    placeOnTrack(this.obj, this.track, s, this.d, 0);
    this.period = 2.4; this.phase = Math.random() * 3;
    this.damage = 8; this.weight = 'light';
  }
  on() { return ((this.mgr.time + this.phase) % this.period) < 1.1; }
  update(dt) {
    const on = this.on();
    this.pad.material.opacity = on ? 0.6 + Math.random() * 0.4 : 0.08;
    if (on && Math.random() < dt * 30) {
      const p = this.obj.position;
      this.game.fx.sparks(new THREE.Vector3(p.x + rand(-2.5, 2.5), p.y + 0.2, p.z + rand(-2.5, 2.5)), new THREE.Vector3(0, 1, 0), 3, 0x60c0ff, 5, 0.25);
    }
  }
  collide() {
    const car = this.game.car;
    if (!this.on() || car.h > 1.6) return null;
    if (Math.abs(car.s - this.s) < this.size / 2 + 1.5 && Math.abs(car.d - this.d) < this.size / 2 + 0.6) return { point: this.obj.position, normal: new THREE.Vector3(0, 1, 0), pen: 0, burn: true };
    return null;
  }
  onHit() { this.game.audio.play('zap', {}); }
}

// ------------------------------------------------------------------ space: meteors crossing the causeway
export class MeteorCross extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    this.dir = sgn();
    this.threat = 'INCOMING';
    this.speed = rand(38, 48) * (1 + mgr.game.difficulty * 0.15);
    this.startD = -this.dir * 90;
    this.d = this.startD;
    this.h = mgr.hAt(s, 0.8, 3.0);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 0), lit(0x4a3a30, { emissive: new THREE.Color(0.8, 0.3, 0.9), emissiveIntensity: 0.6 }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.5, 2.0), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.obj.add(rock, halo); this.rock = rock;
    this.addCollider(0, 0, 0, 1.8);
    this.started = false;
    this.damage = 25; this.weight = 'heavy';
    this.lead = 90 / this.speed + rand(-0.15, 0.25);
    this.obj.visible = false;
  }
  update(dt, t, car) {
    if (!this.started && tta(this, car) < this.lead) { this.started = true; this.obj.visible = true; this.game.audio.play('whoosh', { pan: -this.dir }); }
    if (!this.started) return;
    this.d += this.dir * this.speed * dt;
    this.rock.rotation.x += dt * 3; this.rock.rotation.y += dt * 2;
    placeOnTrack(this.obj, this.track, this.s, this.d, this.h);
    const p = this.obj.position;
    this.game.fx.glow.spawn(p.x, p.y, p.z, 0, 0, 0, 0.9, 1.6, 0.1, 1.6, 0.6, 2.4, 1, 0, 0);
    if (Math.abs(this.d) > 95) this.kill();
  }
  onHit() { this.game.fx.explosion(this.obj.position, 0.8); this.kill(); }
}

// ------------------------------------------------------------------ sea: sharks, jellyfish, mines
export class Shark extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    const dir = sgn();
    super(mgr, s, -dir * (w / 2 + 14));
    this.dir = dir; this.w = w;
    this.threat = 'SHARK';
    this.speed = rand(12, 16) * (1 + mgr.game.difficulty * 0.2);
    this.h = mgr.hAt(s, 0.8, 2.6);
    const g = new THREE.Group();
    const skin = lit(0x5a6a7a, { roughness: 0.5 }), belly = lit(0xd8dde0);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), skin); body.scale.set(0.65, 0.6, 2.2);
    const bel = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), belly); bel.scale.set(0.55, 0.4, 2.0); bel.position.y = -0.2;
    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.1, 4), skin); dorsal.position.set(0, 0.85, 0.1); dorsal.scale.z = 0.3;
    this.tail = new THREE.Group(); this.tail.position.z = 2.0;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.8), skin); fin.position.z = 0.5; fin.rotation.x = 0.4; this.tail.add(fin);
    for (const sd of [-1, 1]) { const pf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.06, 0.5), skin); pf.position.set(sd * 0.75, -0.3, -0.4); pf.rotation.z = sd * -0.4; g.add(pf); const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 5, 4), glowMat(0.2, 0.2, 0.2)); eye.position.set(sd * 0.35, 0.15, -1.6); g.add(eye); }
    g.add(body, bel, dorsal, this.tail);
    g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    this.body = g;
    this.obj.add(g);
    this.addCollider(0, 0, -1.0, 0.9); this.addCollider(0, 0, 0.6, 0.85);
    this.lead = (Math.abs(this.d) / this.speed) * rand(0.8, 1.1);
    this.started = false;
    this.damage = 18; this.weight = 'medium'; this.mass = 450;
  }
  update(dt, t, car) {
    if (!this.started && tta(this, car) < this.lead) this.started = true;
    if (this.started) this.d += this.dir * this.speed * dt;
    this.tail.rotation.y = Math.sin(t * 9) * 0.5;
    this.body.rotation.y = Math.sin(t * 9 + 1) * 0.08;
    placeOnTrack(this.obj, this.track, this.s, this.d, this.h + Math.sin(t * 2) * 0.2, this.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
    if (Math.abs(this.d) > this.w / 2 + 30) this.kill();
  }
  onHit() { this.phaseOut(); }
}

export class Jelly extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, rand(-w / 2 + 2, w / 2 - 2));
    const hue = Math.random();
    const col = new THREE.Color().setHSL(0.75 + hue * 0.3, 0.9, 0.6);
    this.bell = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(3) }));
    core.position.y = 0.25;
    this.obj.add(this.bell, core);
    const pts = [];
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; for (let j = 0; j < 6; j++) { pts.push(new THREE.Vector3(Math.cos(a) * 0.6, -j * 0.4, Math.sin(a) * 0.6), new THREE.Vector3(Math.cos(a) * 0.6, -(j + 1) * 0.4, Math.sin(a) * 0.6)); } }
    this.tent = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(1.5), transparent: true, opacity: 0.6 }));
    this.obj.add(this.tent);
    this.base = mgr.hAt(s, 1.0, 4.5); this.ph = Math.random() * 6;
    this.addCollider(0, 0, 0, 1.0);
    this.addCollider(0, -1.4, 0, 0.7);
    this.damage = 7; this.weight = 'light'; this.mass = 8; this.touchy = true; // a sting is a sting at any speed
  }
  update(dt, t) {
    const pulse = Math.sin(t * 2.5 + this.ph);
    this.bell.scale.set(1 + pulse * 0.12, 1 - pulse * 0.15, 1 + pulse * 0.12);
    this.h = this.base + Math.sin(t * 0.7 + this.ph) * 1.2;
    placeOnTrack(this.obj, this.track, this.s, this.d, this.h);
  }
  onHit() { this.game.audio.play('zap', { vol: 0.6 }); this.game.fx.burst(this.obj.position, 30, 0xff80ff, 6, 0.6, 0.4); this.kill(); }
}

export class Mine extends Entity {
  constructor(mgr, s) {
    const w = mgr.game.track.widthAt(s);
    super(mgr, s, rand(-w / 2 + 2, w / 2 - 2));
    this.h = mgr.hAt(s, 1.0, 4.0);
    this.threat = null;
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), lit(0x2a2e30, { metalness: 0.7, roughness: 0.4 }));
    this.obj.add(ball);
    for (let k = 0; k < 12; k++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, 0.5, 5), lit(0x5a5e60)); const v = new THREE.Vector3().randomDirection(); sp.position.copy(v).multiplyScalar(0.95); sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v); ball.add(sp); }
    this.blink = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 4), glowMat(5, 0.4, 0.2)); this.blink.position.y = 0.95; ball.add(this.blink);
    const chainLen = mgr.game.track.tube(s, {}) ? 18 : this.h; // moored to the seabed far below the current
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, chainLen, 4), lit(0x4a4a4a)); chain.position.y = -chainLen / 2; this.obj.add(chain);
    this.ball = ball;
    this.addCollider(0, 0, 0, 1.2);
    this.damage = 28; this.weight = 'heavy'; this.touchy = true; // it explodes however gently you touch it
    placeOnTrack(this.obj, this.track, s, this.d, this.h);
  }
  update(dt, t) { this.ball.rotation.y += dt * 0.5; this.blink.visible = Math.sin(t * 6) > 0; }
  onHit() { this.game.fx.explosion(this.obj.position, 1.1); this.game.audio.play('explosion', { vol: 1 }); this.game.shake(0.8); this.kill(); }
}

// ------------------------------------------------------------------ ambient life (no collisions)
export class Ambient extends Entity {
  constructor(mgr, s, type) {
    super(mgr, s, 0);
    this.kind = 'ambient';
    this.type = type;
    this.t0 = 0;
    const g = new THREE.Group();
    const w = mgr.game.track.widthAt(s);
    switch (type) {
      case 'birds': case 'vultures': {
        this.birds = [];
        const n = type === 'birds' ? 14 : 5;
        const mat = lit(type === 'birds' ? 0x222222 : 0x3a2a20, { side: THREE.DoubleSide });
        for (let i = 0; i < n; i++) {
          const b = new THREE.Group();
          for (const sd of [-1, 1]) { const wing = new THREE.Mesh(new THREE.PlaneGeometry(type === 'birds' ? 0.7 : 2.2, type === 'birds' ? 0.25 : 0.6), mat); wing.position.x = sd * (type === 'birds' ? 0.35 : 1.1); wing.rotation.x = -Math.PI / 2; const piv = new THREE.Group(); piv.add(wing); b.add(piv); b['w' + sd] = piv; }
          b.position.set(rand(-8, 8), rand(-2, 2), rand(-6, 6));
          b.ph = Math.random() * 6;
          g.add(b); this.birds.push(b);
        }
        this.dir = sgn();
        this.hh = type === 'birds' ? rand(14, 26) : rand(35, 50);
        this.d = -this.dir * 70;
        break;
      }
      case 'whale': case 'leviathan': {
        const space = type === 'leviathan';
        const mat = space ? new THREE.MeshStandardMaterial({ color: 0x2a2050, emissive: new THREE.Color(0.25, 0.1, 0.6), emissiveIntensity: 0.8, roughness: 0.5, flatShading: true }) : lit(0x3a4a5a, { roughness: 0.6 });
        const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), mat); body.scale.set(5, 4.5, 20);
        const tail = new THREE.Group(); tail.position.z = 19;
        const fluke = new THREE.Mesh(new THREE.BoxGeometry(16, 0.6, 5), mat); fluke.position.z = 3; tail.add(fluke);
        g.add(body, tail);
        for (const sd of [-1, 1]) { const fin = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 3), mat); fin.position.set(sd * 6, -2, -4); fin.rotation.z = sd * -0.4; g.add(fin); }
        if (space) for (let k = 0; k < 14; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), glowMat(1.5, 2.5, 4)); l.position.set(rand(-4, 4), rand(1, 4), rand(-16, 16)); g.add(l); }
        this.tailG = tail;
        g.scale.setScalar(space ? 3 : 1.3);
        this.dir = sgn();
        this.d = -this.dir * (space ? 260 : 120);
        this.hh = space ? rand(60, 120) : rand(18, 30);
        this.speed = space ? 26 : 9;
        if (!space) mgr.game.audio.play('whale', { vol: 0.8 });
        break;
      }
      case 'fish': {
        this.fish = [];
        const cols = [0xffa040, 0x40c0ff, 0xffe060, 0xff6080];
        const col = cols[Math.floor(Math.random() * cols.length)];
        const geo = new THREE.ConeGeometry(0.18, 0.7, 5); geo.rotateX(Math.PI / 2);
        const mat = lit(col, { metalness: 0.4, roughness: 0.3, emissive: new THREE.Color(col), emissiveIntensity: 0.15 });
        for (let i = 0; i < 40; i++) { const f = new THREE.Mesh(geo, mat); f.ph = Math.random() * 6; f.r = rand(2, 6); f.y = rand(-1.5, 1.5); f.sp = rand(0.6, 1.2); g.add(f); this.fish.push(f); }
        this.d = sgn() * rand(w / 2 - 4, w / 2 + 6);
        this.hh = rand(2.5, 5);
        this.scatter = 0;
        break;
      }
      case 'skyMeteor': {
        const m = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), glowMat(4, 2, 0.6));
        g.add(m);
        this.from = new THREE.Vector3(rand(-300, 300), rand(160, 260), -rand(300, 600));
        this.vel = new THREE.Vector3(rand(-80, 80), -rand(60, 120), rand(-20, 40));
        this.life = 3;
        break;
      }
    }
    this.obj.add(g);
    this.g = g;
    placeOnTrack(this.obj, this.track, s, this.d, this.hh || 0);
    if (type === 'skyMeteor') { this.obj.position.add(this.from); this.obj.quaternion.identity(); }
    this.started = false;
  }
  update(dt, t, car) {
    const dist = this.s - car.s;
    if (!this.started && dist < (this.type === 'leviathan' ? 700 : 260)) this.started = true;
    if (!this.started) return;
    this.t0 += dt;
    switch (this.type) {
      case 'birds': case 'vultures':
        this.d += this.dir * (this.type === 'birds' ? 14 : 5) * dt;
        for (const b of this.birds) { const f = Math.sin(t * (this.type === 'birds' ? 14 : 4) + b.ph) * 0.7; b.w1.rotation.z = f; b['w-1'].rotation.z = -f; }
        if (this.type === 'vultures') this.g.rotation.y += dt * 0.3;
        placeOnTrack(this.obj, this.track, this.s, this.d, this.hh, this.type === 'birds' ? (this.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : 0);
        if (Math.abs(this.d) > 90) this.kill();
        break;
      case 'whale': case 'leviathan':
        this.d += this.dir * this.speed * dt;
        this.tailG.rotation.x = Math.sin(t * 1.2) * 0.3;
        placeOnTrack(this.obj, this.track, this.s, this.d, this.hh + Math.sin(t * 0.5) * 2, this.dir > 0 ? -Math.PI / 2 : Math.PI / 2);
        if (Math.abs(this.d) > 300) this.kill();
        break;
      case 'fish': {
        const near = Math.abs(car.s - this.s) < 14 && Math.abs(car.d - this.d) < 8;
        this.scatter = near ? Math.min(1, this.scatter + dt * 4) : Math.max(0, this.scatter - dt * 0.5);
        for (const f of this.fish) {
          f.ph += dt * f.sp * (1 + this.scatter * 3);
          const r = f.r * (1 + this.scatter * 2.5);
          f.position.set(Math.cos(f.ph) * r, f.y + Math.sin(f.ph * 2) * 0.4, Math.sin(f.ph) * r);
          f.rotation.y = -f.ph;
        }
        placeOnTrack(this.obj, this.track, this.s, this.d, this.hh);
        if (car.s > this.s + 60) this.kill();
        break;
      }
      case 'skyMeteor':
        this.obj.position.addScaledVector(this.vel, dt);
        this.life -= dt;
        { const p = this.obj.position; this.game.fx.glow.spawn(p.x, p.y, p.z, 0, 0, 0, 1.2, 6, 1, 3, 1.4, 0.4, 1, 0, 0); }
        if (this.life < 0) this.kill();
        break;
    }
  }
}

// ------------------------------------------------------------------ lab clutter: things to smash through, harmlessly
const CLUTTER = {
  books() {
    const t = new Tpl(71);
    const cols = [0x8a2a2a, 0x2a4a8a, 0x2a6a4a, 0xc8a040, 0x5a3a7a, 0xd8d0c0];
    for (const [px, n] of [[-0.3, 8], [0.35, 5]]) {
      for (let k = 0; k < n; k++) t.add(G.box(0.5, 0.085, 0.36), cols[(k + n) % cols.length], { x: px + rand(-0.04, 0.04), y: 0.045 + k * 0.088, z: rand(-0.04, 0.04), ry: rand(-0.35, 0.35) });
    }
    t.add(G.box(0.34, 0.012, 0.25), 0xf2f0e8, { x: 0.35, y: 0.5, ry: 0.5 });
    return { tpl: t.finish(0), r: 0.75, y: 0.4, color: 0xd8d0c0, paper: true };
  },
  trolley() {
    const t = new Tpl(72);
    const steel = 0xb8c0c8;
    for (const y of [0.22, 0.86]) t.add(G.box(0.95, 0.04, 0.6), steel, { y });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      t.add(G.box(0.04, 0.72, 0.04), 0x8a929a, { x: sx * 0.44, y: 0.52, z: sz * 0.27 });
      t.add(G.cyl(0.07, 0.07, 0.05, 8), 0x1a1a1a, { x: sx * 0.44, y: 0.07, z: sz * 0.27, rz: Math.PI / 2 });
    }
    t.add(G.box(0.04, 0.3, 0.6), 0x8a929a, { x: 0.5, y: 1.0 });
    // glassware
    for (const [x, z, c] of [[-0.25, 0.1, 0x40ffb0], [0.0, -0.12, 0xff60c0], [0.22, 0.12, 0x60c0ff]]) t.add(G.cyl(0.06, 0.08, 0.26, 7), c, { x, y: 1.01, z }, { glow: true, intensity: 1.8 });
    t.add(G.box(0.4, 0.16, 0.3), 0xe8e8e0, { x: -0.1, y: 0.33 });
    return { tpl: t.finish(0), r: 0.8, y: 0.6, color: steel, glass: true };
  },
  chair() {
    const t = new Tpl(73);
    t.add(G.box(0.5, 0.08, 0.5), 0x2a2e36, { y: 0.5 });
    t.add(G.box(0.48, 0.55, 0.07), 0x2a2e36, { y: 0.85, z: 0.24, rx: 0.12 });
    t.add(G.cyl(0.035, 0.035, 0.4, 6), 0x8a8a90, { y: 0.28 });
    for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283; t.add(G.box(0.34, 0.035, 0.05), 0x6a6a70, { x: Math.cos(a) * 0.17, y: 0.07, z: Math.sin(a) * 0.17, ry: -a }); }
    return { tpl: t.finish(0), r: 0.6, y: 0.5, color: 0x2a2e36 };
  },
  boxes() {
    const t = new Tpl(74);
    const card = 0xb89868;
    for (const [x, y, z, s, ry] of [[-0.3, 0.3, 0, 0.6, 0.2], [0.36, 0.26, 0.1, 0.52, -0.3], [0.0, 0.84, 0.05, 0.5, 0.5]]) {
      t.add(G.box(s, s, s), card, { x, y, z, ry });
      t.add(G.box(s * 1.01, 0.03, s * 0.16), 0x8a6a3a, { x, y: y + s / 2, z, ry });
    }
    return { tpl: t.finish(0), r: 0.8, y: 0.5, color: card, paper: true };
  },
  cones() {
    const t = new Tpl(75);
    for (const [x, z] of [[-0.45, 0.1], [0.1, -0.2], [0.55, 0.25]]) {
      t.add(G.cone(0.19, 0.6, 8), 0xff6a1a, { x, y: 0.32, z });
      t.add(G.cyl(0.125, 0.15, 0.1, 8), 0xf4f4f0, { x, y: 0.3, z });
      t.add(G.box(0.4, 0.04, 0.4), 0xd85a14, { x, y: 0.02, z });
    }
    return { tpl: t.finish(0), r: 0.75, y: 0.35, color: 0xff6a1a };
  },
  monitor() {
    const t = new Tpl(76);
    t.add(G.box(0.9, 0.05, 0.6), 0xd0d4d8, { y: 0.74 });
    for (const sx of [-1, 1]) t.add(G.box(0.05, 0.72, 0.5), 0x8a929a, { x: sx * 0.4, y: 0.36 });
    t.add(G.box(0.6, 0.38, 0.04), 0x16181c, { y: 1.08, z: 0.1 });
    t.add(G.box(0.54, 0.32, 0.01), 0x40c8ff, { y: 1.08, z: 0.075 }, { glow: true, intensity: 1.4 });
    t.add(G.box(0.08, 0.14, 0.08), 0x2a2e36, { y: 0.84, z: 0.1 });
    t.add(G.box(0.4, 0.02, 0.14), 0x2a2e36, { y: 0.78, z: -0.14 });
    return { tpl: t.finish(0), r: 0.75, y: 0.7, color: 0xd0d4d8, glass: true };
  },
};
const clutterCache = {};
export const CLUTTER_TYPES = Object.keys(CLUTTER);

/** Lab clutter. Driving through it scatters it; it costs nothing but a little pride. */
export class Clutter extends Entity {
  constructor(mgr, s, d, type) {
    super(mgr, s, d);
    this.kind = 'clutter';
    const def = clutterCache[type] || (clutterCache[type] = CLUTTER[type]());
    this.def = def;
    this.obj.add(tplMesh(def.tpl));
    placeOnTrack(this.obj, this.track, s, d, 0, Math.random() * 6.283);
    this.addCollider(0, def.y, 0, def.r);
    this.damage = 0; this.weight = 'light'; this.mass = 12; this.breakable = true;
  }
  /** Hit by the car: fly apart. No damage, no lost multiplier. */
  smash(car) {
    const g = this.game, p = this.obj.position.clone().add(_up.set(0, this.def.y, 0).applyQuaternion(this.obj.quaternion));
    const v = Math.min(1, car.speed / 40);
    g.fx.chunks(p, this.def.color, 9, 6 + v * 9, 0.22, this.obj.position.y);
    if (this.def.paper) g.fx.burst(p, 16, 0xf4f2ea, 4 + v * 5, 1.6, 0.16, { grav: 3 });
    if (this.def.glass) g.fx.sparks(p, _up.set(0, 1, 0), 10, 0x80e0ff, 7, 0.35);
    g.audio.play('smash', { pan: this.pan(), vol: 0.35 + v * 0.3 });
    car.vel.multiplyScalar(0.99);
    this.kill();
  }
}
const _up = new THREE.Vector3();
