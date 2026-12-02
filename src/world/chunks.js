// Builds the visible world chunk by chunk (64 m each) along the generated track.
import * as THREE from 'three';
import { REALMS, CHUNK_SAMPLES, CHUNK_LEN, DS } from './realms.js';
import { Accum, getTemplates, landmarkTpl } from './props.js';
import { Mats } from './materials.js';
import { RNG, fbm2, ridge2, noise2, ihash, smoothstep, clamp, lerp } from '../core/rng.js';
import { ROAD_TEX_LEN, textPanel } from './textures.js';
import { makeFrame } from './track.js';

const RINGS = [0, 1.5, 4, 8, 14, 22, 33, 48, 68, 95, 130, 175];
// widest spacing to a neighbouring ring: a triangle can bridge this far between two capped vertices
const RING_GAP = RINGS.map((u, r) => Math.max(r > 0 ? u - RINGS[r - 1] : 0, r < RINGS.length - 1 ? RINGS[r + 1] - u : 0));
const BIG_PROPS = { bones: 9, ruin: 14, ruinTall: 18, spire: 9, cabin: 12, rainTree: 7, oak: 6, pillar: 6, desertRock: 6, frozenRock: 4, shrine: 8 };
const NEAR_PROPS = new Set(['bush', 'fern', 'mushroom', 'rock', 'stump', 'barrel', 'anemone', 'clam', 'coral', 'brainCoral', 'skull', 'rubble', 'wreck', 'lamp', 'frozenRock', 'iceCrystal', 'seaRock']);

/** Faulted blocks: flat-topped plates at different levels with steep steps between (0..1). */
function plates(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const tx = smoothstep(0.38, 0.62, x - xi), tz = smoothstep(0.38, 0.62, z - zi);
  const a = ihash(xi, zi, seed), b = ihash(xi + 1, zi, seed), c = ihash(xi, zi + 1, seed), d = ihash(xi + 1, zi + 1, seed);
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}

// ------------------------------------------------------------------ terrain shape per realm
export function terrainHeight(profile, side, u, wx, wz) {
  switch (profile) {
    case 'lava': {
      // terraced basalt over a lava sea: the low ground between the plates lies under the molten surface
      const n = fbm2(wx * 0.016, wz * 0.016, 4, 7), r = ridge2(wx * 0.012, wz * 0.012, 3, 4);
      const h = Math.floor((n * 13 + r * 9 - 4.5) / 1.6) * 1.6 + fbm2(wx * 0.09, wz * 0.09, 2, 2) * 0.7;
      const teeth = Math.pow(Math.max(0, noise2(wx * 0.11, wz * 0.11, 5)), 6) * 18; // jagged rock jutting up
      return smoothstep(2.5, 16, u) * (h + teeth) + fbm2(wx * 0.2, wz * 0.2, 2, 3) * 0.35 * smoothstep(0.5, 3, u);
    }
    case 'hills': {
      const n = fbm2(wx * 0.011, wz * 0.011, 4, 5);
      const bump = fbm2(wx * 0.07, wz * 0.07, 2, 9) * 0.7;
      const ditch = -0.35 * smoothstep(0, 1.5, u) * (1 - smoothstep(1.5, 4, u));
      return ditch + smoothstep(2, 30, u) * (n * 16 + 5) + u * 0.05 + bump * smoothstep(1, 5, u);
    }
    case 'ghats': {
      const n = fbm2(wx * 0.02, wz * 0.02, 4, 3);
      if (side < 0) {
        const rise = smoothstep(1.2, 7, u);
        return rise * (u * 0.9 + ridge2(wx * 0.008, wz * 0.008, 4, 3) * u * 0.7 + n * 4 + 2);
      }
      const drop = smoothstep(2.2, 16, u);
      return -drop * (48 + n * 22) - Math.max(0, u - 16) * 0.12 + fbm2(wx * 0.05, wz * 0.05, 2, 1) * 2 * drop;
    }
    case 'dunes': {
      const berm = smoothstep(0.5, 5, u) * (1 - smoothstep(6, 16, u)) * 1.7;
      const w = fbm2(wx * 0.008, wz * 0.008, 3, 2) * 3;
      const ridge = 1 - Math.abs(Math.sin(wx * 0.022 + wz * 0.012 + w));
      const dune = (ridge * ridge * 11 + fbm2(wx * 0.02, wz * 0.02, 3, 4) * 3) * smoothstep(6, 40, u);
      return berm + dune;
    }
    case 'mountains': {
      const bank = smoothstep(0.3, 3, u) * 1.8 * (1 - 0.5 * smoothstep(3, 9, u));
      const rise = smoothstep(4, 28, u) * (u * 0.62 + ridge2(wx * 0.01, wz * 0.01, 4, 6) * 34 - 6);
      return bank + rise + fbm2(wx * 0.06, wz * 0.06, 2, 7) * smoothstep(2, 8, u);
    }
    case 'wastes': {
      const n = fbm2(wx * 0.02, wz * 0.02, 4, 7);
      const r = ridge2(wx * 0.015, wz * 0.015, 3, 4);
      let h = smoothstep(3, 22, u) * (n * 9 + r * 12 + 1);
      if (h > 13) h = 13 + (h - 13) * 0.2;
      return h + fbm2(wx * 0.1, wz * 0.1, 2, 2) * 0.6 * smoothstep(1, 4, u);
    }
    case 'seabed': {
      const n = fbm2(wx * 0.02, wz * 0.02, 4, 6);
      const r = ridge2(wx * 0.012, wz * 0.012, 3, 8);
      return smoothstep(2, 22, u) * (n * 6 + 2 + r * r * 16 * smoothstep(30, 90, u)) + fbm2(wx * 0.12, wz * 0.12, 2, 3) * 0.4;
    }
  }
  return 0;
}

const _ca = new THREE.Color(), _cb = new THREE.Color();
function terrainColor(profile, pal, h, u, slope, wx, wz, out) {
  const n = fbm2(wx * 0.05, wz * 0.05, 2, 11) * 0.5 + 0.5;
  const steep = clamp(slope * 0.9, 0, 1);
  switch (profile) {
    case 'hills':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[1]), n).lerp(_cb.setHex(pal[4]), clamp(h / 30, 0, 1) * 0.4);
      if (u < 2.2) out.lerp(_ca.setHex(pal[2]), 0.8);
      out.lerp(_ca.setHex(0x6a6458), steep * 0.6);
      break;
    case 'ghats':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[1]), n).lerp(_cb.setHex(pal[4]), fbm2(wx * 0.01, wz * 0.01, 2, 4) * 0.5 + 0.25);
      out.lerp(_ca.setHex(pal[3]), clamp((steep - 0.5) * 1.6, 0, 0.85));
      if (u < 2.5) out.lerp(_ca.setHex(pal[2]), 0.85);
      break;
    case 'dunes':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[1]), n * 0.7 + clamp(h / 14, 0, 1) * 0.3).lerp(_cb.setHex(pal[2]), steep * 0.5);
      break;
    case 'mountains':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[1]), n);
      out.lerp(_ca.setHex(pal[2]), clamp((steep - 0.55) * 2.2, 0, 1));
      if (fbm2(wx * 0.02, wz * 0.02, 2, 9) > 0.35 && steep < 0.3) out.lerp(_ca.setHex(pal[3]), 0.5);
      break;
    case 'lava':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[1]), n).lerp(_cb.setHex(pal[2]), clamp(h / 16, 0, 1) * 0.6);
      out.lerp(_ca.setHex(pal[3]), steep * 0.7);
      if (h < -2.5) out.lerp(_ca.setHex(pal[4]), clamp((-2.5 - h) / 3.5, 0, 1) * 0.85); // rock glowing near the lava
      break;
    case 'wastes':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[2]), n).lerp(_cb.setHex(pal[1]), clamp(fbm2(wx * 0.013, wz * 0.013, 2, 5) + 0.2, 0, 0.7));
      out.lerp(_ca.setHex(pal[3]), steep * 0.5);
      break;
    case 'seabed':
      out.setHex(pal[0]).lerp(_ca.setHex(pal[1]), n).lerp(_cb.setHex(pal[2]), clamp((steep - 0.3) * 1.5, 0, 1));
      if (fbm2(wx * 0.03, wz * 0.03, 2, 2) > 0.3) out.lerp(_ca.setHex(pal[3]), 0.55);
      break;
    default: out.setHex(pal[0]);
  }
  return out;
}

// ------------------------------------------------------------------ geometry helpers
const _v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const _cross = new THREE.Vector3();
const CORNERS = [
  [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]],
  [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]],
  [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]],
  [[1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, -1, -1]],
  [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]],
  [[-1, 1, -1], [1, 1, -1], [1, -1, -1], [-1, -1, -1]],
];
/** Oriented box from center c and half-extent axis vectors (any handedness). */
export function pushBox(acc, key, c, ax, ay, az, col, skipBottom = true) {
  _cross.crossVectors(ax, ay);
  const flip = _cross.dot(az) < 0 ? -1 : 1;
  for (let f = 0; f < 6; f++) {
    if (skipBottom && f === 3) continue;
    const q = CORNERS[f];
    for (let k = 0; k < 4; k++) {
      const [sx, sy, sz] = q[k];
      _v[k].copy(c).addScaledVector(ax, sx).addScaledVector(ay, sy).addScaledVector(az, sz * flip);
    }
    const [a, b, cc, d] = flip > 0 ? [_v[0], _v[1], _v[2], _v[3]] : [_v[3], _v[2], _v[1], _v[0]];
    acc.pushTri(key, a.x, a.y, a.z, b.x, b.y, b.z, cc.x, cc.y, cc.z, col.r, col.g, col.b);
    acc.pushTri(key, a.x, a.y, a.z, cc.x, cc.y, cc.z, d.x, d.y, d.z, col.r, col.g, col.b);
  }
}
const _bc = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
/** Beam between points A and B with up hint N. */
export function pushBeam(acc, key, A, B, N, halfW, halfH, col) {
  _bc.addVectors(A, B).multiplyScalar(0.5);
  _bz.subVectors(B, A).multiplyScalar(0.5);
  _bx.crossVectors(N, _bz).normalize().multiplyScalar(halfW);
  _by.crossVectors(_bz, _bx).normalize().multiplyScalar(halfH);
  pushBox(acc, key, _bc, _bx, _by, _bz, col, false);
}

const C = (hex, i = 1) => new THREE.Color(hex).multiplyScalar(i);

class Chunk {
  constructor(ci) {
    this.ci = ci; this.group = new THREE.Group(); this.disposables = []; this.portal = null;
  }
  add(mesh) { this.group.add(mesh); if (mesh.geometry) this.disposables.push(mesh.geometry); return mesh; }
  dispose() {
    for (const d of this.disposables) d.dispose();
    this.group.removeFromParent();
    if (this.portal) this.portal.dispose();
  }
}

export class World {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.chunks = new Map();
    this.nextBuild = 0;
    this.f = makeFrame();
    this.f2 = makeFrame();
    this.root = new THREE.Group();
    this.root.name = 'world';
    this.scene.add(this.root);
    this.waterfalls = []; // zones that splash the windshield
    this.slabAnims = new Map(); // road slabs and ice floes in motion (see shiftSlab)
    this.labSignTex = null;
  }

  reset(track, startS = 0) {
    for (const ch of this.chunks.values()) ch.dispose();
    this.chunks.clear();
    this.building = null;
    this.slabAnims.clear();
    this.track = track;
    this.nextBuild = Math.max(0, Math.floor((startS - 200) / CHUNK_LEN));
    this.waterfalls.length = 0;
  }

  /**
   * Stream chunks in ahead of the car. Building is split into stages and spread over frames within
   * `budgetMs`, so a chunk never costs a whole frame; a chunk the car is about to reach is finished at once.
   */
  update(carS, maxBuilds = 2, budgetMs = Infinity) {
    const realm = REALMS[this.track.realmAtS(carS)];
    // a flight corridor bends out of sight long before the fog ends, so it needs less built ahead
    const ahead = clamp(realm.fog.far + 260, 520, realm.flight ? 900 : 1350);
    const target = Math.floor((carS + ahead) / CHUNK_LEN);
    const t0 = performance.now();
    const overBudget = () => performance.now() - t0 > budgetMs && this.nextBuild * CHUNK_LEN > carS + 380;
    let built = 0;
    while (this.nextBuild <= target && built < maxBuilds) {
      if (!this.building) {
        const ci = this.nextBuild;
        this.track.generateUntil((ci + 1) * CHUNK_LEN + DS * 4);
        this.building = this.buildChunkStages(ci);
      }
      let done = false;
      while (!(done = this.building.next().done)) if (overBudget()) break;
      if (!done) break; // carry on next frame
      this.building = null;
      this.nextBuild++; built++;
      if (overBudget()) break;
    }
    for (const [ci, ch] of this.chunks) {
      if ((ci + 1) * CHUNK_LEN < carS - 260) {
        this.game.entities?.removeChunk(ci);
        ch.dispose(); this.chunks.delete(ci);
      }
    }
    while (this.waterfalls.length && this.waterfalls[0].s1 < carS - 50) this.waterfalls.shift();
    return built;
  }

  /**
   * Move the slab of broken road (or the ice floe) under (s, d). 'jolt': kicked from below, it jumps by
   * `amp` metres and settles a little off where it was. 'sink': it breaks off and goes under. The wheels
   * feel it too (track.shift). Returns false if that slab is already moving or already gone.
   */
  shiftSlab(s, d, kind = 'jolt', amp = 0.5) {
    const tr = this.track, key = tr._plate(s, d).key;
    if (this.slabAnims.has(key)) return false;
    const from = tr.shift.get(key) || 0;
    if (from < -1) return false;
    this.slabAnims.set(key, { key, s, kind, amp, t: 0, from, rest: kind === 'sink' ? -1.9 : from * 0.4 + (Math.random() - 0.5) * 0.44 });
    return true;
  }

  /** Motion that belongs to the world itself: slabs settling or sinking, the drifting shells of the asteroid tunnel. */
  animate(dt) {
    for (const a of this.slabAnims.values()) {
      a.t += dt;
      const t = a.t, done = t > (a.kind === 'sink' ? 1.15 : 1.1);
      let off = a.rest;
      if (!done) {
        off = a.kind === 'sink'
          ? a.from + 0.1 * Math.sin(t * 9) * Math.exp(-t * 3) + (a.rest - a.from) * smoothstep(0.12, 1.05, t)
          : a.rest + (a.from - a.rest) * Math.exp(-t * 5) + a.amp * (t < 0.07 ? t / 0.07 : Math.exp(-(t - 0.07) * 5.5) * Math.cos((t - 0.07) * 15));
      }
      this.track.shift.set(a.key, off);
      const c0 = Math.floor((a.s - 9) / CHUNK_LEN), c1 = Math.floor((a.s + 9) / CHUNK_LEN);
      for (let ci = c0; ci <= c1; ci++) {
        const ch = this.chunks.get(ci), list = ch && ch.slabs && ch.slabs.get(a.key);
        if (!list) continue;
        const P = ch.roadPos.array, B = ch.roadBase, N = ch.roadNrm;
        for (let n = 0; n < list.length; n++) { const i = list[n] * 3; P[i] = B[i] + N[i] * off; P[i + 1] = B[i + 1] + N[i + 1] * off; P[i + 2] = B[i + 2] + N[i + 2] * off; }
        ch.roadPos.needsUpdate = true;
      }
      if (done) this.slabAnims.delete(a.key);
    }
    for (const ch of this.chunks.values()) {
      if (!ch.spinners) continue;
      for (const sp of ch.spinners) if (sp.speed) sp.obj.rotateOnWorldAxis(sp.axis, sp.speed * dt);
    }
  }

  buildChunk(ci) {
    const stages = this.buildChunkStages(ci);
    while (!stages.next().done);
  }

  *buildChunkStages(ci) {
    const tr = this.track;
    const info = tr.chunkInfo(ci);
    const realm = REALMS[info.realm];
    const ch = new Chunk(ci);
    ch.realm = info.realm;
    const g0 = ci * CHUNK_SAMPLES, g1 = g0 + CHUNK_SAMPLES;
    const s0 = g0 * DS;
    const f = this.f;
    tr.frameAt(s0, f);
    const ox = f.p.x, oy = f.p.y, oz = f.p.z;
    ch.group.position.set(ox, oy, oz);
    ch.origin = new THREE.Vector3(ox, oy, oz);
    const rng = new RNG(tr.seed * 7919 + ci * 104729);
    const acc = new Accum();
    const frames = [];
    for (let g = g0; g <= g1; g++) {
      const fr = tr.frameAt(g * DS, makeFrame());
      fr.gapRaw = (tr.flags[g % tr.flags.length] & 1) !== 0;
      fr.p.x -= ox; fr.p.y -= oy; fr.p.z -= oz;
      fr.s = g * DS;
      frames.push(fr);
    }
    ch.frames = frames;
    yield;
    const fl = realm.flight; // realms the car flies through have no road, kerbs or barriers
    let broken = false; // a road that is smooth all the way keeps the cheap two-vertex ribbon
    for (let i = 0; i < frames.length - 1 && !broken; i += 4) broken = tr.roughAt(frames[i].s, ci) > 0.01;
    if (!fl && broken) this._roughRoad(ch, realm, info, frames, ox, oy, oz);
    else if (!fl) this._road(ch, realm, info, frames, ox, oy, oz);
    if (realm.terrain.profile !== 'none' && realm.terrain.profile !== 'lab') {
      yield;
      this._terrain(ch, realm, info, frames, ox, oy, oz, ci, [-1]);
      yield;
      this._terrain(ch, realm, info, frames, ox, oy, oz, ci, [1]);
    }
    yield;
    if (realm.road.interior) this._tunnel(ch, realm, frames, acc, rng, ci);
    if (realm.road.voidEdges) this._slab(ch, realm, frames, acc);
    if (fl) this._corridor(ch, realm, frames, acc, rng, ci);
    else this._barriers(ch, realm, frames, acc, rng, ci);
    yield;
    this._props(ch, realm, info, frames, acc, rng, ox, oy, oz, ci);
    if (realm.breakup) this._breakup(ch, realm, frames, acc, rng, ci);
    if (realm.physics.lava != null) this._lava(ch, realm, frames, acc);
    yield;
    this._features(ch, realm, ci, ox, oy, oz, acc);
    this._landmarks(ch, realm, info, frames, acc, rng, ox, oy, oz, ci);
    yield;

    const solid = acc.geometry('solid');
    if (solid) {
      const m = ch.add(new THREE.Mesh(solid, Mats.props(info.realm)));
      m.castShadow = realm.light.shadows; m.receiveShadow = true;
    }
    const glow = acc.geometry('glow');
    if (glow) ch.add(new THREE.Mesh(glow, Mats.glow()));

    // portal on this chunk boundary
    const portal = tr.portals.find((p) => p.s === ci * CHUNK_LEN);
    if (portal && this.game.makePortal) {
      ch.portal = this.game.makePortal(portal);
    }

    this.root.add(ch.group);
    this.chunks.set(ci, ch);
    this.game.entities?.spawnChunk(ci, ch);
  }

  // ---------------------------------------------------------------- road surface
  _road(ch, realm, info, frames, ox, oy, oz) {
    const n = frames.length;
    const pos = [], uv = [], nor = [], idx = [];
    for (let i = 0; i < n; i++) {
      const fr = frames[i];
      const hw = fr.w / 2;
      for (const sd of [-1, 1]) {
        pos.push(fr.p.x + fr.b.x * hw * sd, fr.p.y + fr.b.y * hw * sd, fr.p.z + fr.b.z * hw * sd);
        nor.push(fr.n.x, fr.n.y, fr.n.z);
        uv.push(sd < 0 ? 0 : 1, fr.s / ROAD_TEX_LEN);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      if (frames[i].gapRaw || frames[i + 1].gapRaw) continue;
      const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, b, c, b, d, c);
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = ch.add(new THREE.Mesh(g, Mats.road(info.realm)));
    m.receiveShadow = true;
  }

  // ---------------------------------------------------------------- broken road surface
  /**
   * A road that has heaved and cracked: a dense mesh (half-metre rows, one-metre columns) shaped by
   * track.roughHeight(), the same slabs the wheels ride over, with the fissures between them cut in. A
   * glowing sheet lies just under the surface and shows only through those fissures. A skirt along each
   * edge hides the drop under a lifted slab.
   */
  _roughRoad(ch, realm, info, frames, ox, oy, oz) {
    const tr = this.track, f = this.f2, ci = ch.ci;
    const STEP = DS / 4, ROWS = (frames.length - 1) * 4, COLS = 20, W = COLS + 3;
    const s0 = frames[0].s;
    const lake = !!realm.lakes; // here the "broken road" is the floes of a frozen lake
    const pos = [], uv = [], col = [], idx = [], under = [], uidx = [], base = [], nrm = [];
    const slabs = new Map();
    const p = new THREE.Vector3();
    const lift = realm.physics.lava != null ? 3.0 : 1; // scorched tarmac is nearly black: lift it so the slabs read
    for (let r = 0; r <= ROWS; r++) {
      const s = s0 + r * STEP;
      tr.frameAt(s, f);
      const a = tr.roughAt(s, ci);
      for (let c = -1; c <= COLS + 1; c++) {
        const cc = clamp(c, 0, COLS), d = -f.w / 2 + (cc / COLS) * f.w;
        const skirt = c < 0 || c > COLS;
        const pl = tr._plate(s, d), key = pl.key, tone = pl.tone, edge = pl.edge;
        // the slab's place at rest, and where it sits now if it has already been moved
        const moved = skirt ? 0 : tr.shift.get(key) || 0;
        const h = skirt ? -0.9 : a > 0 ? tr.roughHeight(s, d, a, true) - moved : 0;
        p.copy(f.p).addScaledVector(f.b, d).addScaledVector(f.n, h);
        base.push(p.x - ox, p.y - oy, p.z - oz);
        nrm.push(f.n.x, f.n.y, f.n.z);
        pos.push(p.x - ox + f.n.x * moved, p.y - oy + f.n.y * moved, p.z - oz + f.n.z * moved);
        uv.push(cc / COLS, s / ROAD_TEX_LEN);
        if (!skirt && a > 0) { let list = slabs.get(key); if (!list) slabs.set(key, list = []); list.push(pos.length / 3 - 1); }
        // each slab a slightly different tone, and darker down in the cracks
        const crack = 1 - smoothstep(0.12, 0.55, edge);
        const shade = skirt ? 0.35 : lake ? (0.86 + 0.14 * tone) * (1 - 0.5 * crack * Math.min(1, a * 7)) : lift * (1 - a * 0.3 + a * 0.3 * tone) * (1 - a * 0.75 * crack);
        col.push(shade, shade, shade);
      }
      // what lies under the road and shows through its cracks (for a lake: water, deep enough for a floe to go under)
      for (const sd of [-1, 1]) { p.copy(f.p).addScaledVector(f.b, sd * f.w / 2).addScaledVector(f.n, lake ? -0.3 : -0.16); under.push(p.x - ox, p.y - oy, p.z - oz); }
    }
    for (let r = 0; r < ROWS; r++) {
      if (tr.isGap(s0 + (r + 0.5) * STEP)) continue;
      for (let c = 0; c < W - 1; c++) {
        const a = r * W + c, b = a + 1, c2 = a + W, d = c2 + 1;
        idx.push(a, b, c2, b, d, c2);
      }
      const q = r * 2; uidx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
    if (!idx.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.boundingSphere.radius += 3;
    const m = ch.add(new THREE.Mesh(g, lake ? Mats.lakeIce() : Mats.roadRough(info.realm)));
    m.receiveShadow = true;
    ch.slabs = slabs; ch.roadPos = g.attributes.position; ch.roadBase = new Float32Array(base); ch.roadNrm = new Float32Array(nrm);
    const ug = new THREE.BufferGeometry();
    ug.setAttribute('position', new THREE.Float32BufferAttribute(under, 3));
    ug.setIndex(uidx);
    ug.computeBoundingSphere();
    ch.add(new THREE.Mesh(ug, Mats.fissure(lake ? 'water' : realm.physics.lava != null ? 'lava' : 'rift')));
  }

  /** A realm breaking apart: ground torn loose and hanging in the air (the road's own cracks are in its mesh). */
  _breakup(ch, realm, frames, acc, rng, ci) {
    const tr = this.track, T = getTemplates();
    const s0 = frames[0].s, hw = frames[0].w / 2;
    const k = tr.breakAt(s0 + CHUNK_LEN / 2, ci);
    if (k < 0.03) return;
    ch.spinners = ch.spinners || [];
    const clumps = Math.round(k * 5 + rng.next() * k * 2);
    for (let n = 0; n < clumps; n++) {
      const fr = frames[rng.int(2, frames.length - 3)];
      const grp = new THREE.Group();
      grp.position.copy(fr.p).addScaledVector(fr.b, rng.sign() * (fr.w / 2 + rng.range(3, 42)));
      grp.position.y += rng.range(4, 26) * (0.4 + k * 0.6);
      const sub = new Accum();
      for (let q = rng.int(2, 5); q > 0; q--) sub.stamp(rng.pick(T.rock), rng.range(-3, 3), rng.range(-2, 2), rng.range(-3, 3), rng.next() * 6.28, rng.range(0.8, 2.6));
      if (rng.chance(0.5)) sub.stamp(rng.pick(T.pine), rng.range(-1, 1), 0.5, rng.range(-1, 1), rng.next() * 6.28, rng.range(0.6, 1), null, { x: rng.range(-0.8, 0.8), z: rng.range(-0.8, 0.8) });
      const solid = sub.geometry('solid');
      if (solid) { const m = new THREE.Mesh(solid, Mats.props(ch.realm)); m.castShadow = true; grp.add(m); ch.disposables.push(solid); }
      ch.group.add(grp);
      ch.spinners.push({ obj: grp, axis: new THREE.Vector3(rng.range(-0.3, 0.3), 1, rng.range(-0.3, 0.3)).normalize(), speed: rng.range(0.08, 0.3) * rng.sign() });
    }
  }

  /**
   * The lava sea under a realm: a glowing sheet a few metres below the road, wide enough to reach the fog.
   * Where a bridge has fallen (a gap), girders run along the deck either side and piers go down into it.
   */
  _lava(ch, realm, frames, acc) {
    const depth = realm.physics.lava - 0.4, W = 320;
    const pos = [], idx = [];
    for (let i = 0; i < frames.length; i++) {
      const fr = frames[i];
      let hx = fr.b.x, hz = fr.b.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      for (const sd of [-1, 1]) pos.push(fr.p.x + hx * W * sd, fr.p.y + depth, fr.p.z + hz * W * sd);
      if (i < frames.length - 1) { const q = i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    ch.add(new THREE.Mesh(g, Mats.lava()));
    const steel = C(0x3a3632), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
    const P = (fr, dd, h, out) => out.copy(fr.p).addScaledVector(fr.b, dd).addScaledVector(fr.n, h);
    for (let i = 0; i < frames.length - 1; i++) {
      const f0 = frames[i], f1 = frames[i + 1];
      if (f0.gapRaw || f1.gapRaw) continue;
      let near = false;
      for (let q = -7; q <= 8 && !near; q++) { const fr = frames[i + q]; if (fr && fr.gapRaw) near = true; }
      if (!near) continue;
      for (const sd of [-1, 1]) {
        const e0 = sd * (f0.w / 2 + 0.35), e1 = sd * (f1.w / 2 + 0.35);
        P(f0, e0, 1.0, a); P(f1, e1, 1.0, b); pushBeam(acc, 'solid', a, b, f0.n, 0.1, 0.1, steel);
        P(f0, e0, -0.25, a); P(f1, e1, -0.25, b); pushBeam(acc, 'solid', a, b, f0.n, 0.14, 0.45, steel);
        if (Math.round(f0.s) % 4 === 0) { P(f0, e0, 0.5, a); P(f0, e0, 1.0, b); pushBeam(acc, 'solid', a, b, f0.t, 0.07, 0.07, steel); }
        if (Math.round(f0.s) % 8 === 0) { P(f0, e0 * 0.8, -5.5, c); pushBox(acc, 'solid', c, ax.copy(f0.b).multiplyScalar(0.7), ay.set(0, 5.2, 0), az.copy(f0.t).multiplyScalar(0.7), C(0x2c2622)); }
      }
    }
  }

  // ---------------------------------------------------------------- terrain strips
  _terrain(ch, realm, info, frames, ox, oy, oz, ci, sides = [-1, 1]) {
    const tr = this.track;
    const prevInfo = tr.chunkInfo(ci - 1);
    const prevRealm = REALMS[prevInfo.realm];
    const blendPrev = prevInfo.realm !== info.realm && prevRealm.terrain.profile !== 'none' && prevRealm.terrain.profile !== 'lab';
    const profile = realm.terrain.profile, pal = realm.terrain.palette;
    const n = frames.length, R = RINGS.length;
    const near = { dist: 0, y: 0, g: -1 };
    const col = new THREE.Color(), col2 = new THREE.Color();
    const crowded = this._crowded(frames, ox, oz);
    const fl = realm.flight, tb = {};
    for (const side of sides) {
      const pos = new Float32Array(n * R * 3), cols = new Float32Array(n * R * 3);
      const hs = new Float32Array(R);
      for (let i = 0; i < n; i++) {
        const fr = frames[i];
        // under a flight corridor the ground runs unbroken beneath the centre line, well below it
        const hw = fl ? 0 : fr.w / 2;
        const drop = fl ? (fl.drop || 0) * tr.tube(fr.s, tb, ci).k : 0;
        // a realm breaking apart faults the land into blocks; a fallen bridge has a chasm under it
        const brk = realm.breakup ? tr.breakAt(fr.s, ci) : 0;
        const lk = realm.lakes ? tr.lakeAt(fr.s, ci) : 0;
        let chasm = 0;
        for (let q = -3; q <= 3; q++) { const g2 = frames[i + q]; if (g2 && g2.gapRaw) chasm = Math.max(chasm, 1 - Math.abs(q) * 0.3); }
        // edge point (slightly below the road edge)
        const ex = fr.p.x + fr.b.x * hw * side, ey = fr.p.y + fr.b.y * hw * side - 0.04 - drop, ez = fr.p.z + fr.b.z * hw * side;
        let hx = fr.b.x, hz = fr.b.z; const hl = Math.hypot(hx, hz) || 1; hx = (hx / hl) * side; hz = (hz / hl) * side;
        const inner = Math.sign(fr.k) === side && Math.abs(fr.k) > 1e-4;
        const uMax = inner ? Math.max(3, 0.82 / Math.abs(fr.k) - hw) : 1e9;
        const tBlend = blendPrev ? smoothstep(0, CHUNK_LEN, fr.s - ci * CHUNK_LEN) : 1;
        for (let r = 0; r < R; r++) {
          const u = Math.min(RINGS[r], uMax);
          const wx = ex + hx * u + ox, wz = ez + hz * u + oz;
          let h = terrainHeight(profile, side, u, wx, wz);
          if (tBlend < 1) h = lerp(terrainHeight(prevRealm.terrain.profile, side, u, wx, wz), h, tBlend);
          if (brk > 0) h += brk * (plates(wx / 13, wz / 13, 17) - 0.42) * 15 * smoothstep(1.5, 10, u);
          // (over lava the chasm only needs to reach the lava; a drawbridge's gorge goes deeper than a car can fall)
          if (chasm > 0) h = lerp(h, Math.min(h, realm.physics.lava != null ? -9.5 : -40), chasm * (1 - smoothstep(16, 46, u)));
          if (lk > 0) h = lerp(h, -0.1, lk * (1 - smoothstep(120, 210, u))); // the lake: level ice out to its shore
          let y = ey + h;
          if (crowded && u > 2) y = this._capUnderRoad(wx, wz, fr.s, y, RING_GAP[r], oy);
          hs[r] = h;
          const o = (i * R + r) * 3;
          pos[o] = ex + hx * u; pos[o + 1] = y; pos[o + 2] = ez + hz * u;
        }
        for (let r = 0; r < R; r++) {
          const du = Math.max(0.5, (RINGS[Math.min(R - 1, r + 1)] - RINGS[Math.max(0, r - 1)]));
          const slope = Math.abs(hs[Math.min(R - 1, r + 1)] - hs[Math.max(0, r - 1)]) / du;
          const o = (i * R + r) * 3;
          terrainColor(profile, pal, hs[r], RINGS[r], slope, pos[o] + ox, pos[o + 2] + oz, col);
          if (tBlend < 1) { terrainColor(prevRealm.terrain.profile, prevRealm.terrain.palette, hs[r], RINGS[r], slope, pos[o] + ox, pos[o + 2] + oz, col2); col.lerp(col2, 1 - tBlend); }
          if (brk > 0) col.lerp(col2.setHex(0x4a4038), brk * 0.4 + Math.min(0.4, slope * 0.3) * brk); // bared rock
          if (lk > 0) col.lerp(col2.setHex(0xb4dcee), lk * (1 - smoothstep(120, 210, RINGS[r])) * 0.92);
          cols[o] = col.r; cols[o + 1] = col.g; cols[o + 2] = col.b;
        }
      }
      const idx = [];
      for (let i = 0; i < n - 1; i++) for (let r = 0; r < R - 1; r++) {
        const a = i * R + r, b = a + 1, c = a + R, d = c + 1;
        if (side > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = ch.add(new THREE.Mesh(g, Mats.terrain(info.realm)));
      m.receiveShadow = true;
    }
  }

  /** Is another stretch of the road (e.g. the other leg of a hairpin) anywhere near this chunk? */
  _crowded(frames, ox, oz) {
    const tr = this.track;
    for (const i of [0, 16, frames.length - 1]) {
      const fr = frames[i];
      if (tr.anyOtherWithin(fr.p.x + ox, fr.p.z + oz, fr.s, 70, 240)) return true;
    }
    return false;
  }

  /**
   * Keep terrain and props from rising over another stretch of road: near it they must stay below it,
   * and can only climb gently with distance (an embankment), so no triangle can bridge over the road.
   */
  _capUnderRoad(wx, wz, s, yLocal, gap, oy) {
    return Math.min(yLocal, this.track.capHeight(wx, wz, s, 70, gap) - oy);
  }

  // ---------------------------------------------------------------- lab tunnel
  _tunnel(ch, realm, frames, acc, rng, ci) {
    const H = 11, side = 4.2;
    const wallCol = C(0xd6dde4), wallDark = C(0x8a96a2), floorCol = C(0x4a525c), ceilCol = C(0x2a3038), rib = C(0x3a424c);
    const tr = this.track;
    const prev = tr.chunkInfo(ci - 1), next = tr.chunkInfo(ci + 1);
    const isFirst = prev.realm !== ch.realm, isLast = next.realm !== ch.realm;
    const P = (fr, d, h, out) => out.copy(fr.p).addScaledVector(fr.b, d).addScaledVector(fr.n, h);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
    const tri = (key, A, B, Cc, col) => acc.pushTri(key, A.x, A.y, A.z, B.x, B.y, B.z, Cc.x, Cc.y, Cc.z, col.r, col.g, col.b);
    const quad = (key, A, B, Cc, D, col) => { tri(key, A, B, Cc, col); tri(key, A, Cc, D, col); };
    for (let i = 0; i < frames.length - 1; i++) {
      const f0 = frames[i], f1 = frames[i + 1];
      const hw0 = f0.w / 2, hw1 = f1.w / 2;
      const windowSeg = (Math.floor(f0.s / 24) % 3 === 1);
      const panelShade = (Math.floor(f0.s / 6) % 2) ? wallCol : wallDark;
      for (const sd of [-1, 1]) {
        // sidewalk
        P(f0, sd * hw0, 0, a); P(f0, sd * (hw0 + side), 0, b); P(f1, sd * (hw1 + side), 0, c); P(f1, sd * hw1, 0, d);
        if (sd > 0) quad('solid', a, b, c, d, floorCol); else quad('solid', a, d, c, b, floorCol);
        // walls (right wall has windows into the Engine hall)
        const skipWin = sd > 0 && windowSeg;
        const yA = skipWin ? 3 : 0, yB = skipWin ? 8.5 : H;
        P(f0, sd * (hw0 + side), 0, a); P(f1, sd * (hw1 + side), 0, b);
        P(f1, sd * (hw1 + side), H, c); P(f0, sd * (hw0 + side), H, d);
        if (skipWin) {
          const a2 = new THREE.Vector3(), b2 = new THREE.Vector3(), c2 = new THREE.Vector3(), d2 = new THREE.Vector3();
          P(f0, sd * (hw0 + side), yA, d2); P(f1, sd * (hw1 + side), yA, c2);
          if (sd > 0) quad('solid', a, d2, c2, b, panelShade); else quad('solid', a, b, c2, d2, panelShade);
          P(f0, sd * (hw0 + side), yB, a2); P(f1, sd * (hw1 + side), yB, b2);
          if (sd > 0) quad('solid', a2, d, c, b2, panelShade); else quad('solid', a2, b2, c, d, panelShade);
          // window frame glow
          P(f0, sd * (hw0 + side - 0.05), yA, a2); P(f1, sd * (hw1 + side - 0.05), yA, b2);
          pushBeam(acc, 'glow', a2, b2, f0.n, 0.06, 0.06, C(0x40e8ff, 2));
          P(f0, sd * (hw0 + side - 0.05), yB, a2); P(f1, sd * (hw1 + side - 0.05), yB, b2);
          pushBeam(acc, 'glow', a2, b2, f0.n, 0.06, 0.06, C(0x40e8ff, 2));
        } else {
          if (sd > 0) quad('solid', a, d, c, b, panelShade); else quad('solid', a, b, c, d, panelShade);
        }
        // LED strip at 1 m
        P(f0, sd * (hw0 + side - 0.05), 1.0, a); P(f1, sd * (hw1 + side - 0.05), 1.0, b);
        pushBeam(acc, 'glow', a, b, f0.n, 0.04, 0.05, C(sd > 0 ? 0x30e0ff : 0x30e0ff, 2.2));
      }
      // ceiling
      P(f0, -(hw0 + side), H, a); P(f0, hw0 + side, H, b); P(f1, hw1 + side, H, c); P(f1, -(hw1 + side), H, d);
      quad('solid', a, d, c, b, ceilCol);
      // ceiling light strips (broken every so often)
      if ((Math.floor(f0.s / 4) % 7) !== 3) {
        for (const off of [-3.2, 3.2]) {
          P(f0, off, H - 0.15, a); P(f1, off, H - 0.15, b);
          pushBeam(acc, 'glow', a, b, f0.n, 0.35, 0.06, C(0xe8f8ff, 2.6));
        }
      }
      // structural ribs every 8 m
      if (Math.floor(f0.s) % 8 === 0) {
        for (const sd of [-1, 1]) {
          P(f0, sd * (hw0 + side - 0.3), 0, a); P(f0, sd * (hw0 + side - 0.3), H, b);
          pushBeam(acc, 'solid', a, b, f0.t, 0.3, 0.4, rib);
        }
        P(f0, -(hw0 + side), H - 0.4, a); P(f0, hw0 + side, H - 0.4, b);
        pushBeam(acc, 'solid', a, b, f0.t, 0.4, 0.3, rib);
        if (Math.floor(f0.s) % 24 === 0) {
          for (const sd of [-1, 1]) { P(f0, sd * (hw0 + side - 0.6), 7.5, a); pushBox(acc, 'glow', a, f0.b.clone().multiplyScalar(0.2), f0.n.clone().multiplyScalar(0.35), f0.t.clone().multiplyScalar(0.2), C(0xff2030, 4)); }
        }
      }
      // pipes along walls
      for (const [sd, hgt, r, colHex] of [[-1, 7.2, 0.25, 0x6a727c], [-1, 7.9, 0.18, 0xc8a040], [1, 9.2, 0.3, 0x5a626c]]) {
        P(f0, sd * (hw0 + side - 0.5), hgt, a); P(f1, sd * (hw1 + side - 0.5), hgt, b);
        pushBeam(acc, 'solid', a, b, f0.n, r, r, C(colHex));
      }
      // low glass railing at the physical barrier
      for (const sd of [-1, 1]) {
        P(f0, sd * (hw0 + 0.2), 1.0, a); P(f1, sd * (hw1 + 0.2), 1.0, b);
        pushBeam(acc, 'glow', a, b, f0.n, 0.05, 0.05, C(0x60ffe8, 1.6));
        if (i % 3 === 0) { P(f0, sd * (hw0 + 0.2), 0, a); P(f0, sd * (hw0 + 0.2), 1.0, b); pushBeam(acc, 'solid', a, b, f0.t, 0.08, 0.08, C(0x8a929c)); }
      }
    }
    // furniture on the sidewalks
    const T = getTemplates();
    for (let k = 0; k < 10; k++) {
      const i = rng.int(0, frames.length - 1); const fr = frames[i];
      const sd = rng.sign();
      const type = rng.pick(['tank', 'server', 'server', 'console']);
      const tpl = rng.pick(T[type]);
      const pnt = P(fr, sd * (fr.w / 2 + 2.6), 0, a);
      const rot = Math.atan2(-fr.b.z, fr.b.x) + (sd > 0 ? -Math.PI / 2 : Math.PI / 2);
      acc.stamp(tpl, pnt.x, pnt.y, pnt.z, rot + Math.PI, type === 'tank' ? 0.8 : 1);
    }
    // engine hall glimpses through the windows
    for (let i = 0; i < frames.length; i += 16) {
      const fr = frames[i];
      const pnt = P(fr, fr.w / 2 + 50, 18, a);
      pushBox(acc, 'glow', pnt, fr.b.clone().multiplyScalar(0.6), fr.n.clone().multiplyScalar(22), fr.t.clone().multiplyScalar(0.6), C(0xff8a30, 2.5));
      pushBox(acc, 'solid', P(fr, fr.w / 2 + 52, 18, b), fr.b.clone().multiplyScalar(3), fr.n.clone().multiplyScalar(26), fr.t.clone().multiplyScalar(3), C(0x1a1e24));
    }
    // facade at the entrance
    if (isFirst) {
      const fr = frames[0];
      const hw = fr.w / 2 + side;
      const facade = C(0xc8d0d8);
      for (const [d0, d1, h0, h1] of [[-hw - 40, -hw, 0, 40], [hw, hw + 40, 0, 40], [-hw, hw, H, 40]]) {
        const cc = P(fr, (d0 + d1) / 2, (h0 + h1) / 2, a);
        pushBox(acc, 'solid', cc, fr.b.clone().multiplyScalar((d1 - d0) / 2), fr.n.clone().multiplyScalar((h1 - h0) / 2), fr.t.clone().multiplyScalar(1.5), facade, false);
      }
      P(fr, -hw, H + 0.5, a); P(fr, hw, H + 0.5, b);
      pushBeam(acc, 'glow', a, b, fr.n, 0.3, 0.3, C(0x40e8ff, 3));
      // sign
      if (!this.labSignTex) this.labSignTex = textPanel(['HALCYON INSTITUTE', 'MERIDIAN WING · FOLD RESEARCH'], { w: 1024, h: 256, bg: '#0a1218', fg: '#bff6ff', font: 'bold 64px Orbitron, Rajdhani, sans-serif', glow: '#40e8ff' });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(22, 5.5), new THREE.MeshBasicMaterial({ map: this.labSignTex, color: new THREE.Color(1.6, 1.6, 1.6) }));
      const sp = P(fr, 0, H + 6.5, new THREE.Vector3()).addScaledVector(fr.t, -1.6);
      sign.position.copy(sp);
      sign.lookAt(sp.clone().sub(fr.t));
      ch.add(sign);
    }
    void isLast;
  }

  // ---------------------------------------------------------------- floating causeway slab (space)
  _slab(ch, realm, frames, acc) {
    const under = C(0x1a1a28), edge = C(0x40d8ff, 2.4);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
    const P = (fr, dd, h, out) => out.copy(fr.p).addScaledVector(fr.b, dd).addScaledVector(fr.n, h);
    for (let i = 0; i < frames.length - 1; i++) {
      const f0 = frames[i], f1 = frames[i + 1];
      if (f0.gapRaw || f1.gapRaw) continue;
      const hw0 = f0.w / 2, hw1 = f1.w / 2;
      for (const sd of [-1, 1]) {
        P(f0, sd * hw0, 0, a); P(f1, sd * hw1, 0, b); P(f1, sd * hw1 * 0.8, -1.6, c); P(f0, sd * hw0 * 0.8, -1.6, d);
        const t1 = sd > 0 ? [a, d, c, b] : [a, b, c, d];
        acc.pushTri('solid', t1[0].x, t1[0].y, t1[0].z, t1[1].x, t1[1].y, t1[1].z, t1[2].x, t1[2].y, t1[2].z, under.r, under.g, under.b);
        acc.pushTri('solid', t1[0].x, t1[0].y, t1[0].z, t1[2].x, t1[2].y, t1[2].z, t1[3].x, t1[3].y, t1[3].z, under.r, under.g, under.b);
        P(f0, sd * hw0 * 0.9, -0.8, a); P(f1, sd * hw1 * 0.9, -0.8, b);
        pushBeam(acc, 'glow', a, b, f0.n, 0.05, 0.05, edge);
      }
      P(f0, -hw0 * 0.8, -1.6, a); P(f0, hw0 * 0.8, -1.6, b); P(f1, hw1 * 0.8, -1.6, c); P(f1, -hw1 * 0.8, -1.6, d);
      acc.pushTri('solid', a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z, under.r, under.g, under.b);
      acc.pushTri('solid', a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z, under.r, under.g, under.b);
      if (i % 4 === 0) {
        P(f0, 0, -1.7, a);
        pushBox(acc, 'glow', a, f0.b.clone().multiplyScalar(hw0 * 0.5), f0.n.clone().multiplyScalar(0.05), f0.t.clone().multiplyScalar(0.4), C(0x8040ff, 2));
      }
    }
  }

  // ---------------------------------------------------------------- flight corridors (space, sea)
  /**
   * What the player sees instead of a road. Space: a tunnel of loose asteroids in slowly turning shells,
   * with beacons marking the edge of the flyable space. Sea: a sleeve of streaming water with faint hoops.
   * Both follow track.tube(), so they neck down to the gate at each end of the realm.
   */
  _corridor(ch, realm, frames, acc, rng, ci) {
    const tr = this.track, T = getTemplates(), tb = {};
    const P = (fr, dd, hh, out) => out.copy(fr.p).addScaledVector(fr.b, dd).addScaledVector(fr.n, hh);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
    if (realm.id === 'space') {
      const SPAN = 8; // frames per shell (16 m)
      ch.spinners = [];
      for (let i0 = 0; i0 < frames.length - 1; i0 += SPAN) {
        const mid = frames[Math.min(frames.length - 1, i0 + SPAN / 2)];
        const sub = new Accum();
        let open = true;
        for (let k = 0; k < 18; k++) {
          const fr = frames[i0 + rng.int(0, SPAN - 1)];
          if (tr.tube(fr.s, tb, ci).k < 0.98) open = false;
          const ang = rng.next() * 6.283;
          const sc = rng.range(0.9, 2.6) * (rng.chance(0.12) ? 1.8 : 1);
          // far enough out that even the biggest rock stays clear of the flyable space
          const out = 2.2 + sc * 1.7 + Math.pow(rng.next(), 2) * 9;
          P(fr, Math.cos(ang) * (tb.rd + out), tb.c + Math.sin(ang) * (tb.rh + out), a).sub(mid.p);
          // the big rocks get the detailed model, the rest a coarse one
          sub.stamp(rng.chance(0.08) ? rng.pick(T.crystalRock) : rng.pick(sc > 2.1 ? T.asteroid : T.asteroidLo), a.x, a.y, a.z, rng.next() * 6.283, sc);
        }
        const grp = new THREE.Group();
        grp.position.copy(mid.p);
        const solid = sub.geometry('solid');
        if (solid) { grp.add(new THREE.Mesh(solid, Mats.props(ch.realm))); ch.disposables.push(solid); }
        const glow = sub.geometry('glow');
        if (glow) { grp.add(new THREE.Mesh(glow, Mats.glow())); ch.disposables.push(glow); }
        ch.group.add(grp);
        // shells only turn where the corridor is round; in the neck near a gate they would sweep through it
        ch.spinners.push({ obj: grp, axis: mid.t.clone(), speed: open ? rng.range(0.02, 0.06) * rng.sign() : 0 });
      }
      for (let i = 0; i < frames.length - 1; i += 8) {
        const fr = frames[i];
        tr.tube(fr.s, tb, ci);
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * 6.283 + (fr.s / 16) * 0.39;
          P(fr, Math.cos(ang) * (tb.rd + 1.3), tb.c + Math.sin(ang) * (tb.rh + 1.3), a);
          pushBox(acc, 'glow', a, ax.copy(fr.b).multiplyScalar(0.11), ay.copy(fr.n).multiplyScalar(0.11), az.copy(fr.t).multiplyScalar(0.55), k % 2 ? C(0xc060ff, 2.2) : C(0x40d8ff, 2.2), false);
        }
      }
      return;
    }
    // the current
    const SEG = 20;
    const pos = [], uv = [], idx = [];
    const v0 = (ci % 16) * CHUNK_LEN - frames[0].s;
    for (let i = 0; i < frames.length; i++) {
      const fr = frames[i];
      tr.tube(fr.s, tb, ci);
      for (let k = 0; k <= SEG; k++) {
        const ang = (k / SEG) * 6.283;
        P(fr, Math.cos(ang) * (tb.rd + 1.0), tb.c + Math.sin(ang) * (tb.rh + 1.0), a);
        pos.push(a.x, a.y, a.z);
        uv.push(k / SEG, (fr.s + v0) / 16);
      }
    }
    for (let i = 0; i < frames.length - 1; i++) for (let k = 0; k < SEG; k++) {
      const p0 = i * (SEG + 1) + k, p1 = p0 + 1, p2 = p0 + SEG + 1, p3 = p2 + 1;
      idx.push(p0, p2, p1, p1, p2, p3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = ch.add(new THREE.Mesh(g, Mats.current()));
    m.renderOrder = 4;
    const hoop = C(realm.accentHex, 0.85);
    for (let i = 0; i < frames.length - 1; i += 8) {
      const fr = frames[i];
      tr.tube(fr.s, tb, ci);
      for (let k = 0; k < 24; k++) {
        const a0 = (k / 24) * 6.283, a1 = ((k + 1) / 24) * 6.283;
        P(fr, Math.cos(a0) * (tb.rd + 1.0), tb.c + Math.sin(a0) * (tb.rh + 1.0), a);
        P(fr, Math.cos(a1) * (tb.rd + 1.0), tb.c + Math.sin(a1) * (tb.rh + 1.0), b);
        pushBeam(acc, 'glow', a, b, fr.t, 0.045, 0.045, hoop);
      }
    }
  }

  // ---------------------------------------------------------------- barriers
  _barriers(ch, realm, frames, acc, rng, ci) {
    const type = realm.road.barrier;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const P = (fr, dd, h, out) => out.copy(fr.p).addScaledVector(fr.b, dd).addScaledVector(fr.n, h);
    const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3();
    const post = (fr, sd, off, hw, hh, col, key = 'solid', y0 = 0) => {
      P(fr, sd * (fr.w / 2 + off), y0 + hh, c);
      ax.copy(fr.b).multiplyScalar(hw); ay.set(0, hh, 0); az.copy(fr.t).multiplyScalar(hw);
      pushBox(acc, key, c, ax, ay, az, col);
    };
    for (let i = 0; i < frames.length - 1; i++) {
      const f0 = frames[i], f1 = frames[i + 1];
      if (f0.gapRaw || f1.gapRaw) continue;
      const sI = Math.round(f0.s);
      // where a realm is breaking up, stretches of its barrier have already gone
      if (realm.breakup && rng.chance(this.track.breakAt(f0.s, ci) * 0.55)) continue;
      switch (type) {
        case 'wood':
          for (const sd of [-1, 1]) {
            P(f0, sd * (f0.w / 2 + 0.35), 0.75, a); P(f1, sd * (f1.w / 2 + 0.35), 0.75, b);
            pushBeam(acc, 'solid', a, b, f0.n, 0.09, 0.14, C(0x7a5a3a));
            if (sI % 4 === 0) post(f0, sd, 0.35, 0.14, 0.5, C(0x5a4028));
          }
          break;
        case 'parapet':
          if (sI % 4 === 0) {
            const block = (sI / 4) % 2 ? C(0xf2f2ee) : C(0x1a1a1a);
            P(f0, f0.w / 2 + 0.4, 0.35, c);
            ax.copy(f0.b).multiplyScalar(0.25); ay.set(0, 0.35, 0); az.copy(f0.t).multiplyScalar(0.95);
            pushBox(acc, 'solid', c, ax, ay, az, block);
          }
          if (sI % 2 === 0) { P(f0, -f0.w / 2 - 0.6, -0.25, a); P(f1, -f1.w / 2 - 0.6, -0.25, b); pushBeam(acc, 'solid', a, b, f0.n, 0.4, 0.1, C(0x5a5a52)); }
          break;
        case 'berm':
          if (sI % 30 === 0) for (const sd of [-1, 1]) { post(f0, sd, 0.6, 0.08, 0.6, C(0xe8e0d0)); P(f0, sd * (f0.w / 2 + 0.6), 1.1, c); pushBox(acc, 'glow', c, ax.copy(f0.b).multiplyScalar(0.09), ay.set(0, 0.08, 0), az.copy(f0.t).multiplyScalar(0.09), C(0xff4020, 3)); }
          break;
        case 'snowbank':
          if (sI % 14 === 0) for (const sd of [-1, 1]) {
            post(f0, sd, 0.5, 0.05, 1.1, C(0xff6a1a));
            P(f0, sd * (f0.w / 2 + 0.5), 2.0, c);
            pushBox(acc, 'glow', c, ax.copy(f0.b).multiplyScalar(0.07), ay.set(0, 0.12, 0), az.copy(f0.t).multiplyScalar(0.07), C(0xff5020, 3));
          }
          break;
        case 'jersey':
          if (sI % 4 === 0) for (const sd of [-1, 1]) {
            if (rng.chance(0.12)) continue;
            P(f0, sd * (f0.w / 2 + 0.4), 0.42, c);
            ax.copy(f0.b).multiplyScalar(0.32); ay.set(rng.range(-0.05, 0.05), 0.42, 0); az.copy(f0.t).multiplyScalar(1.8);
            pushBox(acc, 'solid', c, ax, ay, az, C(rng.chance(0.3) ? 0x8a8478 : 0x6a665e));
            if (rng.chance(0.15)) { P(f0, sd * (f0.w / 2 + 0.4), 0.9, c); pushBox(acc, 'glow', c, ax.copy(f0.b).multiplyScalar(0.06), ay.set(0, 0.06, 0), az.copy(f0.t).multiplyScalar(0.06), C(0xff6020, 3)); }
          }
          break;
        case 'basalt':
          if (sI % 4 === 0) for (const sd of [-1, 1]) {
            if (rng.chance(0.22)) continue;
            P(f0, sd * (f0.w / 2 + 0.8), -0.15, c);
            acc.stamp(rng.pick(getTemplates().rubble), c.x, c.y, c.z, rng.next() * 6.28, rng.range(0.4, 0.8));
          }
          break;
        case 'neon':
          for (const sd of [-1, 1]) {
            P(f0, sd * (f0.w / 2 + 0.2), 0.7, a); P(f1, sd * (f1.w / 2 + 0.2), 0.7, b);
            pushBeam(acc, 'glow', a, b, f0.n, 0.06, 0.06, C(0x40d8ff, 2.6));
            P(f0, sd * (f0.w / 2 + 0.2), 1.6, a); P(f1, sd * (f1.w / 2 + 0.2), 1.6, b);
            pushBeam(acc, 'glow', a, b, f0.n, 0.04, 0.04, C(0xc060ff, 2.2));
            if (sI % 6 === 0) post(f0, sd, 0.2, 0.08, 0.85, C(0x3a3a4a));
          }
          break;
        case 'reef':
          if (sI % 8 === 0) for (const sd of [-1, 1]) {
            const tpl = rng.pick(getTemplates()[rng.chance(0.6) ? 'seaRock' : 'coral']);
            P(f0, sd * (f0.w / 2 + 1.2), -0.2, c);
            acc.stamp(tpl, c.x, c.y, c.z, rng.next() * 6.28, rng.range(0.5, 0.9));
            if (sI % 16 === 0) { P(f0, sd * (f0.w / 2 + 0.4), 0.3, c); pushBox(acc, 'glow', c, ax.copy(f0.b).multiplyScalar(0.12), ay.set(0, 0.12, 0), az.copy(f0.t).multiplyScalar(0.12), C(0x40ffd0, 3)); }
          }
          break;
      }
    }
    void ci;
  }

  // ---------------------------------------------------------------- scattered props
  _props(ch, realm, info, frames, acc, rng, ox, oy, oz, ci) {
    const T = getTemplates();
    const tr = this.track;
    const types = realm.props.types;
    if (!Object.keys(types).length) return;
    const count = Math.round(78 * realm.props.density);
    const near = { dist: 0, y: 0 };
    const crowded = this._crowded(frames, ox, oz);
    // realm bleed: near the end of a realm, props from the next realm seep through
    let bleedTypes = null, bleedP = 0;
    for (let k = 1; k <= 4; k++) {
      const nx = tr.chunkInfo(ci + k);
      if (nx.realm !== info.realm) {
        const nr = REALMS[nx.realm];
        if (Object.keys(nr.props.types).length) { bleedTypes = nr.props.types; bleedP = (5 - k) * 0.09; }
        break;
      }
    }
    const space = realm.terrain.profile === 'none';
    const tintCol = realm.props.tint ? new THREE.Color(realm.props.tint[0], realm.props.tint[1], realm.props.tint[2]) : null;
    const fl = realm.flight, tb = {};
    for (let n = 0; n < count; n++) {
      const useBleed = bleedTypes && rng.chance(bleedP);
      const type = rng.weighted(useBleed ? bleedTypes : types);
      const list = T[type];
      if (!list) continue;
      const tpl = rng.pick(list);
      const side = rng.sign();
      const isNear = NEAR_PROPS.has(type);
      // under a flight corridor nothing tall grows where it would poke up into the flyable space
      const minU = BIG_PROPS[type] || (fl && !space ? fl.radius + 4 : 4);
      let u = isNear ? 1.5 + Math.pow(rng.next(), 1.4) * 34 : minU + Math.pow(rng.next(), 1.6) * (129 - minU);
      const i = rng.int(0, frames.length - 2);
      const fr = frames[i];
      const hw = fl && !space ? 0 : fr.w / 2;
      const inner = Math.sign(fr.k) === side && Math.abs(fr.k) > 1e-4;
      if (inner && u + hw > 0.8 / Math.abs(fr.k)) continue;
      let hx = fr.b.x, hz = fr.b.z; const hl = Math.hypot(hx, hz) || 1; hx = (hx / hl) * side; hz = (hz / hl) * side;
      if (space) {
        u = 28 + Math.pow(rng.next(), 1.1) * 240;
        const px = fr.p.x + fr.b.x * hw * side + hx * u, pz = fr.p.z + fr.b.z * hw * side + hz * u;
        const py = fr.p.y + rng.range(-70, 50);
        acc.stamp(tpl, px, py, pz, rng.next() * 6.28, rng.range(0.8, 5));
        continue;
      }
      const ex = fr.p.x + fr.b.x * hw * side, ey = fr.p.y + fr.b.y * hw * side, ez = fr.p.z + fr.b.z * hw * side;
      const wx = ex + hx * u + ox, wz = ez + hz * u + oz;
      if (tr.nearestOther(wx, wz, fr.s, 50, near) < 12) continue;
      if (realm.lakes && u < 125 && tr.lakeAt(fr.s, ci) > 0.4) continue; // nothing grows on the lake
      let h = terrainHeight(realm.terrain.profile, side, u, wx, wz);
      let y = ey + h - 0.15 - (fl ? (fl.drop || 0) * tr.tube(fr.s, tb, ci).k : 0);
      if (crowded) {
        const capped = this._capUnderRoad(wx, wz, fr.s, y, 6, oy);
        if (capped < y - 0.5) continue; // the hillside was pulled down here; don't leave a tree floating
        y = capped;
      }
      // ghats: keep the cliff side mostly to the valley floor
      if (realm.terrain.profile === 'ghats' && side > 0 && u > 2.5 && u < 16) continue;
      const sc = rng.range(0.75, 1.3) * (isNear ? 1 : rng.range(0.9, 1.25));
      const brk = realm.breakup ? tr.breakAt(fr.s, ci) : 0;
      if (brk > 0.05) {
        // the land is coming apart: trees lean, and some have torn loose and hang in the air
        if (rng.chance(brk * 0.22)) y += rng.range(1.5, 9) * brk;
        acc.stamp(tpl, wx - ox, y, wz - oz, rng.next() * 6.28, sc, null, { x: rng.range(-0.7, 0.7) * brk, z: rng.range(-0.7, 0.7) * brk });
      } else acc.stamp(tpl, wx - ox, y, wz - oz, rng.next() * 6.28, sc, tintCol, null, !!realm.props.noGlow);
    }
    // near-road details
    if (realm.id === 'ghats' && ci % 3 === 0) {
      const fr = frames[8];
      const p = fr.p.clone().addScaledVector(fr.b, -(fr.w / 2 + 1.2));
      acc.stamp(T.milestone[0], p.x, p.y, p.z, Math.atan2(-fr.b.z, fr.b.x) + Math.PI / 2, 1);
    }
    // floating rift islands (imaginative: chunks of land torn loose by the fold)
    if (realm.props.landmarks.floatIsland && rng.chance(0.18 * realm.props.landmarks.floatIsland)) {
      const fr = frames[rng.int(0, frames.length - 1)];
      const side = rng.sign();
      const p = fr.p.clone().addScaledVector(fr.b, side * rng.range(50, 140));
      p.y += rng.range(35, 70);
      acc.stamp(rng.pick(T.floatIsland), p.x, p.y, p.z, rng.next() * 6.28, rng.range(0.8, 1.6));
    }
  }

  // ---------------------------------------------------------------- road features (ramps, pads, ice, puddles)
  _features(ch, realm, ci, ox, oy, oz, acc) {
    const tr = this.track;
    const list = tr.features.get(ci) || [];
    const f = this.f2;
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    const s0c = ci * CHUNK_LEN, s1c = s0c + CHUNK_LEN;
    const rampCol = { forest: 0x8a6a42, ghats: 0x6a6a62, desert: 0xc8905a, snow: 0xbfe0ff, ash: 0x6a625a, lab: 0xd8b020, space: 0x2a2a44, sea: 0x8a8a7a }[realm.id] || 0x888888;
    const padPos = [], padUv = [], padCol = [], padIdx = [];
    const decal = { ice: [], puddle: [], sand: [] };
    const accent = new THREE.Color(realm.accentHex);
    for (const ft of list) {
      if (ft.type === 'ramp') {
        // only build the part inside this chunk
        const sA = Math.max(ft.s0, s0c), sB = Math.min(ft.s0 + ft.len, s1c);
        if (sB <= sA) continue;
        const steps = Math.max(1, Math.ceil((sB - sA) / 1));
        const hw = ft.full ? tr.widthAt(ft.s0) / 2 : ft.w / 2;
        let prevL = null, prevR = null;
        for (let k = 0; k <= steps; k++) {
          const s = sA + ((sB - sA) * k) / steps;
          tr.frameAt(s, f);
          const x = (s - ft.s0) / ft.len;
          const h = ft.h * Math.pow(x, 1.6);
          const L = f.p.clone().addScaledVector(f.b, ft.d - hw).addScaledVector(f.n, h + 0.02).sub({ x: ox, y: oy, z: oz });
          const R = f.p.clone().addScaledVector(f.b, ft.d + hw).addScaledVector(f.n, h + 0.02).sub({ x: ox, y: oy, z: oz });
          const Lb = f.p.clone().addScaledVector(f.b, ft.d - hw).sub({ x: ox, y: oy, z: oz });
          const Rb = f.p.clone().addScaledVector(f.b, ft.d + hw).sub({ x: ox, y: oy, z: oz });
          const col = new THREE.Color(rampCol).multiplyScalar(0.85 + 0.15 * (k % 2));
          if (prevL) {
            acc.pushTri('solid', prevL.x, prevL.y, prevL.z, prevR.x, prevR.y, prevR.z, L.x, L.y, L.z, col.r, col.g, col.b);
            acc.pushTri('solid', prevR.x, prevR.y, prevR.z, R.x, R.y, R.z, L.x, L.y, L.z, col.r, col.g, col.b);
            const dark = col.clone().multiplyScalar(0.6);
            acc.pushTri('solid', prevL.pb.x, prevL.pb.y, prevL.pb.z, prevL.x, prevL.y, prevL.z, L.x, L.y, L.z, dark.r, dark.g, dark.b);
            acc.pushTri('solid', prevL.pb.x, prevL.pb.y, prevL.pb.z, L.x, L.y, L.z, Lb.x, Lb.y, Lb.z, dark.r, dark.g, dark.b);
            acc.pushTri('solid', prevR.pb.x, prevR.pb.y, prevR.pb.z, R.x, R.y, R.z, prevR.x, prevR.y, prevR.z, dark.r, dark.g, dark.b);
            acc.pushTri('solid', prevR.pb.x, prevR.pb.y, prevR.pb.z, Rb.x, Rb.y, Rb.z, R.x, R.y, R.z, dark.r, dark.g, dark.b);
          }
          L.pb = Lb; R.pb = Rb;
          prevL = L; prevR = R;
        }
        // lip face + glowing chevrons
        if (ft.s0 + ft.len <= s1c && prevL) {
          const dark = new THREE.Color(rampCol).multiplyScalar(0.45);
          acc.pushTri('solid', prevL.x, prevL.y, prevL.z, prevR.x, prevR.y, prevR.z, prevR.pb.x, prevR.pb.y, prevR.pb.z, dark.r, dark.g, dark.b);
          acc.pushTri('solid', prevL.x, prevL.y, prevL.z, prevR.pb.x, prevR.pb.y, prevR.pb.z, prevL.pb.x, prevL.pb.y, prevL.pb.z, dark.r, dark.g, dark.b);
          a.copy(prevL).addScaledVector(f.n, 0.03); b.copy(prevR).addScaledVector(f.n, 0.03);
          pushBeam(acc, 'glow', a, b, f.n, 0.12, 0.03, accent.clone().multiplyScalar(2.5));
        }
      } else if (ft.type === 'pad') {
        if (ft.s0 < s0c || ft.s0 >= s1c) continue;
        const base = padPos.length / 3;
        for (let k = 0; k <= 4; k++) {
          const s = ft.s0 + (ft.len * k) / 4;
          tr.frameAt(s, f);
          for (const sd of [-1, 1]) {
            const p = f.p.clone().addScaledVector(f.b, ft.d + sd * ft.w / 2).addScaledVector(f.n, 0.05);
            padPos.push(p.x - ox, p.y - oy, p.z - oz);
            padUv.push(sd < 0 ? 0 : 1, k / 4);
            padCol.push(accent.r, accent.g, accent.b);
          }
          if (k > 0) { const q = base + (k - 1) * 2; padIdx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
        }
      } else if (ft.type === 'ice' || ft.type === 'puddle' || ft.type === 'sand') {
        if (ft.s0 < s0c || ft.s0 >= s1c) continue;
        const pts = decal[ft.type];
        const steps = Math.ceil((ft.s1 - ft.s0) / 2);
        const seed = Math.floor(ft.s0 * 13);
        let prev = null;
        for (let k = 0; k <= steps; k++) {
          const s = ft.s0 + ((ft.s1 - ft.s0) * k) / steps;
          tr.frameAt(s, f);
          const taper = Math.sin((k / steps) * Math.PI) * 0.7 + 0.3;
          const wob = noise2(s * 0.2, seed, 3) * 0.2;
          // sand drifts run out past the edge of the road, so they read as part of the shoulder
          const hwRoad = f.w / 2 + 0.3;
          const L = f.p.clone().addScaledVector(f.b, Math.max(-hwRoad, ft.d - (ft.w / 2) * (taper + wob))).addScaledVector(f.n, 0.03).sub({ x: ox, y: oy, z: oz });
          const R = f.p.clone().addScaledVector(f.b, Math.min(hwRoad, ft.d + (ft.w / 2) * (taper - wob))).addScaledVector(f.n, 0.03).sub({ x: ox, y: oy, z: oz });
          if (prev) pts.push(prev[0], prev[1], L, prev[1], R, L);
          prev = [L, R];
        }
      } else if (ft.type === 'waterfall') {
        // handled by landmark
      }
    }
    if (padIdx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(padPos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(padUv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(padCol, 3));
      g.setIndex(padIdx);
      ch.add(new THREE.Mesh(g, Mats.pad()));
    }
    for (const key of ['ice', 'puddle', 'sand']) {
      const pts = decal[key];
      if (!pts.length) continue;
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      g.computeVertexNormals();
      ch.add(new THREE.Mesh(g, key === 'ice' ? Mats.ice() : key === 'sand' ? Mats.sand() : Mats.puddle())).receiveShadow = true;
    }
  }

  // ---------------------------------------------------------------- landmarks + special effects
  _landmarks(ch, realm, info, frames, acc, rng, ox, oy, oz, ci) {
    const tr = this.track;
    const lm = realm.props.landmarks || {};
    const midFr = frames[16];
    const straight = frames.every((fr) => Math.abs(fr.k) < 0.006);
    const calm = tr.chunkInfo(ci + 1).realm !== info.realm || tr.chunkInfo(ci - 1).realm !== info.realm || ci < 3;
    const rot = Math.atan2(-midFr.b.z, midFr.b.x);
    const feats = tr.features.get(ci) || [];
    const busy = feats.some((f) => f.type === 'gap' || f.type === 'ramp' || f.type === 'bridge');
    // light shafts
    if (realm.shafts) {
      const pos = [], al = [], uvs = [];
      const sun = new THREE.Vector3(...realm.sky.sunDir).normalize();
      for (let k = 0; k < 5; k++) {
        const fr = frames[rng.int(0, frames.length - 1)];
        const base = fr.p.clone().addScaledVector(fr.b, rng.range(-fr.w, fr.w));
        const top = base.clone().addScaledVector(sun, 46);
        const side = new THREE.Vector3().crossVectors(sun, new THREE.Vector3(0, 1, 0.2)).normalize().multiplyScalar(rng.range(2, 5));
        const q = [base.clone().sub(side), base.clone().add(side), top.clone().add(side), top.clone().sub(side)];
        const v = [q[0], q[1], q[2], q[0], q[2], q[3]];
        const av = [0.0, 0.0, 1, 0.0, 1, 1];
        const uv = [0, 1, 1, 0, 1, 0];
        for (let j = 0; j < 6; j++) { pos.push(v[j].x, v[j].y, v[j].z); al.push(av[j] * 0.6 + 0.15); uvs.push(uv[j], j < 3 ? 0 : 1); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('aAlpha', new THREE.Float32BufferAttribute(al, 1));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      const m = ch.add(new THREE.Mesh(g, Mats.shaft()));
      m.renderOrder = 5; m.frustumCulled = false;
    }
    // mountain-side waterfalls (ghats): a ribbon laid on the slope itself, flowing down toward the road
    if (realm.id === 'ghats' && rng.chance(0.45) && !this._crowded(frames, ox, oz)) {
      const fr = frames[rng.int(4, frames.length - 5)];
      const hw = fr.w / 2;
      let hx = -fr.b.x, hz = -fr.b.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      const u0 = rng.range(5, 9), u1 = u0 + rng.range(25, 45);
      const ex = fr.p.x - fr.b.x * hw, ey = fr.p.y - fr.b.y * hw, ez = fr.p.z - fr.b.z * hw;
      const pt = (u) => new THREE.Vector3(ex + hx * u, ey + terrainHeight('ghats', -1, u, ex + hx * u + ox, ez + hz * u + oz) + 0.9, ez + hz * u);
      const lo = pt(u0), hi = pt(u1);
      const across = fr.t.clone().multiplyScalar(rng.range(1.5, 3.5));
      const verts = [lo.clone().sub(across), lo.clone().add(across), hi.clone().add(across), hi.clone().sub(across)];
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([verts[0], verts[1], verts[2], verts[0], verts[2], verts[3]].flatMap((v) => [v.x, v.y, v.z]), 3));
      // v runs bottom (0) to top (1) so the shader's flow scrolls downhill
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
      ch.add(new THREE.Mesh(g, Mats.waterfall()));
    }
    if (calm || busy || !straight) return;
    const options = Object.keys(lm).filter((k) => k !== 'floatIsland');
    if (!options.length || !rng.chance(0.14)) return;
    const name = rng.weighted(Object.fromEntries(options.map((k) => [k, lm[k]])));
    if (name === 'shrine') {
      const p = midFr.p.clone().addScaledVector(midFr.b, -(midFr.w / 2 + 6));
      acc.stamp(getTemplates().shrine[0], p.x, p.y, p.z, rot + Math.PI / 2, 1);
      return;
    }
    const tpl = landmarkTpl(name, midFr.w, name === 'rockArch' && realm.id === 'sea' ? 2 : ci);
    if (!tpl) return;
    // under a flight corridor, landmarks stand on the ground far below it
    const sink = realm.flight && realm.flight.drop ? realm.flight.drop * tr.tube(midFr.s, {}, ci).k : 0;
    acc.stamp(tpl, midFr.p.x, midFr.p.y - sink, midFr.p.z, rot, 1);
    if (name === 'waterfallRoad') {
      // the waterfall itself: a curtain falling onto the left half of the road
      const W = midFr.w;
      const g = new THREE.PlaneGeometry(W * 0.6, 16.5, 1, 1);
      const m = ch.add(new THREE.Mesh(g, Mats.waterfall()));
      const p = midFr.p.clone().addScaledVector(midFr.b, -W * 0.22).addScaledVector(midFr.n, 8.2);
      m.position.copy(p);
      m.rotation.y = rot;
      this.waterfalls.push({ s0: midFr.s - 3, s1: midFr.s + 3, d0: -W * 0.52, d1: W * 0.08 });
    }
  }
}
