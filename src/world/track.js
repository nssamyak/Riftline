// Procedural Riftline track: an endless 3D ribbon sampled every DS meters.
// Stores frames (position, tangent, banked normal, right), width, curvature and flags,
// plans per-chunk features (ramps, pads, gaps, portals...) and answers physics queries.
import * as THREE from 'three';
import { RNG, clamp, lerp, noise1, noise2, ihash, smoothstep } from '../core/rng.js';
import { REALMS, DS, CHUNK_SAMPLES, CHUNK_LEN } from './realms.js';

const CAP = 8192;
const F_GAP = 1;
const CELL = 16;

export class Track {
  /**
   * @param {number} seed
   * @param {(ci:number)=>{realm:number,cycle:number}} sequence  realm/cycle for a chunk index
   * @param {(ci:number)=>number} difficulty  0..1.5 difficulty at a chunk
   */
  constructor(seed, sequence, difficulty) {
    this.rng = new RNG(seed);
    this.seed = seed;
    this.seq = sequence;
    this.diff = difficulty;
    this.px = new Float64Array(CAP); this.py = new Float64Array(CAP); this.pz = new Float64Array(CAP);
    this.tx = new Float32Array(CAP); this.ty = new Float32Array(CAP); this.tz = new Float32Array(CAP);
    this.nx = new Float32Array(CAP); this.ny = new Float32Array(CAP); this.nz = new Float32Array(CAP);
    this.bx = new Float32Array(CAP); this.by = new Float32Array(CAP); this.bz = new Float32Array(CAP);
    this.w = new Float32Array(CAP); this.k = new Float32Array(CAP); this.bank = new Float32Array(CAP);
    this.flags = new Uint8Array(CAP); this.realm = new Uint8Array(CAP);
    this.first = 0;   // oldest global sample index kept
    this.count = 0;   // next global sample index to generate
    this.features = new Map(); // chunk index -> feature list
    this.portals = [];
    this.shift = new Map(); // slab key -> metres a slab of broken road (or ice floe) currently sits off its place
    this.hash = new Map();
    this.g = {
      x: 0, y: 0, z: 0, yaw: 0, pitch: 0, k: 0, kT: 0, pT: 0, bank: 0, width: 20,
      seg: null, pitchTimer: 0, pitchResp: 0.05,
    };
    this._tmp = new THREE.Vector3();
  }

  chunkInfo(ci) { return this.seq(Math.max(0, ci)); }
  realmAtS(s) { return this.chunkInfo(Math.floor(s / CHUNK_LEN)).realm; }
  sMax() { return (this.count - 1) * DS; }
  sMin() { return this.first * DS; }

  // ---------------------------------------------------------------- generation
  generateUntil(s) {
    const target = Math.ceil(s / DS);
    while (this.count <= target) this._genSample();
  }

  _calmZone(ci, within) {
    // calm (straight & level) near realm boundaries so portals sit on straight road
    const local = within; // meters into chunk
    const cur = this.chunkInfo(ci), next = this.chunkInfo(ci + 1), next2 = this.chunkInfo(ci + 2), prev = this.chunkInfo(ci - 1);
    if (ci === 0 && local < 60) return true;
    if (next.realm !== cur.realm || next.cycle !== cur.cycle) return true;
    if (next2.realm !== cur.realm && local > CHUNK_LEN * 0.4) return true;
    if (ci > 0 && (prev.realm !== cur.realm || prev.cycle !== cur.cycle) && local < 50) return true;
    return false;
  }

  /** The set piece chunk `ci` belongs to (a realm's `setPieces`, story only), or null. */
  setPieceAt(ci) {
    const info = this.chunkInfo(ci), sp = REALMS[info.realm].setPieces;
    if (!sp || !(info.len < 1e6)) return null;
    const k = ci - info.start;
    for (const name in sp) if (k >= sp[name][0] && k < sp[name][1]) return name;
    return null;
  }

  _distToRealmEnd(ci) {
    const cur = this.chunkInfo(ci);
    for (let n = 1; n < 60; n++) {
      const o = this.chunkInfo(ci + n);
      if (o.realm !== cur.realm || o.cycle !== cur.cycle) return (ci + n) * CHUNK_LEN - this.count * DS;
    }
    return 1e9;
  }

  _newSegment(style, calm, ci, d) {
    const r = this.rng;
    const g = this.g;
    if (calm) return { type: 'straight', len: 16, t: 0 };
    const realm = REALMS[this.chunkInfo(ci).realm];
    if (realm.features.gap && r.chance(realm.features.gap * (0.6 + d * 0.6)) && ci > 2 && this._distToRealmEnd(ci) > 320) {
      const gl = realm.gapLen;
      const gapLen = gl ? r.range(gl[0], gl[1]) + d * 4 : r.range(26, 46) + d * 22;
      return { type: 'gap', approach: 36, rampLen: 14, gapLen, landing: 36, len: 36 + 14 + gapLen + 36, t: 0, placed: false };
    }
    // a drawbridge over a gorge: a straight approach, the gap, a straight landing
    if (realm.bridge && r.chance(realm.bridge * (0.6 + d * 0.6)) && ci > 6 && this._distToRealmEnd(ci) > 420) {
      const gapLen = r.range(20, 28);
      return { type: 'bridge', approach: 80, gapLen, landing: 40, len: 80 + gapLen + 40, t: 0, placed: false };
    }
    const lim = style.yawLimit;
    if (style.hairpinP && r.chance(style.hairpinP * (0.7 + d * 0.5))) {
      const dir = g.yaw > 0.15 ? -1 : g.yaw < -0.15 ? 1 : r.sign();
      const yawT = dir * lim * r.range(0.75, 1.0);
      return { type: 'turn', yawT, R: style.radius[0] * r.range(0.85, 1.15) * (1 - d * 0.12), t: 0 };
    }
    if (r.chance(style.straightP)) {
      const seg = { type: 'straight', len: r.range(style.straight[0], style.straight[1]), t: 0 };
      if (r.chance(style.crestP)) seg.crest = { up: r.range(26, 40), pUp: r.range(0.09, 0.15), pDown: -r.range(0.08, 0.14) };
      return seg;
    }
    // turn: bias toward returning to the global forward direction
    const pNeg = clamp(0.5 + (g.yaw / lim) * 0.45, 0.05, 0.95);
    const sign = r.chance(pNeg) ? -1 : 1;
    const delta = THREE.MathUtils.degToRad(r.range(style.turnDeg[0], style.turnDeg[1])) * (1 + d * 0.2);
    const yawT = clamp(g.yaw + sign * delta, -lim, lim);
    if (Math.abs(yawT - g.yaw) < 0.12) return { type: 'straight', len: r.range(30, 70), t: 0 };
    const R = r.range(style.radius[0], style.radius[1]) * (1 - d * 0.22);
    return { type: 'turn', yawT, R, t: 0 };
  }

  _genSample() {
    const gi = this.count;
    const g = this.g;
    const ci = Math.floor(gi / CHUNK_SAMPLES);
    const local = (gi % CHUNK_SAMPLES) * DS;
    const info = this.chunkInfo(ci);
    const realm = REALMS[info.realm];
    const style = realm.style;
    const d = this.diff(ci);
    // a frozen lake is level and nearly straight, and the way across it is wide
    const lake = realm.lakes ? this.lakeAt(gi * DS, ci) : 0;
    const calm = this._calmZone(ci, local) || lake > 0 || !!this.setPieceAt(ci);
    let gapFlag = false;

    if (gi % CHUNK_SAMPLES === 0) {
      if (!this.features.has(ci)) this.features.set(ci, []);
      const prev = this.chunkInfo(ci - 1);
      if (ci > 0 && (prev.realm !== info.realm || prev.cycle !== info.cycle)) {
        const p = { type: 'portal', s: ci * CHUNK_LEN, from: prev.realm, to: info.realm, cycle: info.cycle, engine: info.cycle !== prev.cycle };
        this.portals.push(p);
        this._addFeature(p, p.s - 10, p.s + 10);
      }
    }

    // ---- segment logic
    if (!g.seg || (g.seg.type !== 'turn' && g.seg.t >= g.seg.len) || (g.seg.type === 'turn' && Math.abs(g.seg.yawT - g.yaw) < 0.01)) {
      g.seg = this._newSegment(style, calm, ci, d);
    }
    const seg = g.seg;
    if (calm && seg.type !== 'straight' && seg.type !== 'gap' && seg.type !== 'bridge') g.seg = { type: 'straight', len: 16, t: 0 };

    let kResp = 0.07;
    let pitchTarget = g.pT;
    let pResp = 0.05;
    if (g.seg.type === 'turn') {
      const dy = g.seg.yawT - g.yaw;
      g.kT = Math.sign(dy) * Math.min(1 / g.seg.R, Math.abs(dy) * 0.055 + 0.0006);
      kResp = 0.09;
    } else {
      g.kT = 0;
    }

    // pitch: wander + bias toward a baseline height, crests when planned
    g.pitchTimer -= DS;
    if (g.pitchTimer <= 0) {
      g.pitchTimer = this.rng.range(30, 90);
      g.pT = this.rng.range(-style.pitch, style.pitch) + (style.climb || 0) + (style.descend || 0);
    }
    const baseY = (style.climb ? 40 : 0);
    pitchTarget = g.pT + clamp((baseY - g.y) * 0.0012, -0.05, 0.05);
    if (g.seg.type === 'straight' && g.seg.crest && !calm) {
      const c = g.seg.crest;
      if (g.seg.t < c.up) { pitchTarget = c.pUp; pResp = 0.07; }
      else if (g.seg.t < c.up + 22) { pitchTarget = c.pDown; pResp = 0.28; }
    }
    if (g.seg.type === 'gap') {
      const sg = g.seg;
      pitchTarget = 0.0; pResp = 0.1;
      if (!sg.placed) {
        sg.placed = true;
        const s0 = gi * DS;
        const rampS = s0 + sg.approach;
        const ramp = { type: 'ramp', s0: rampS, len: sg.rampLen, d: 0, w: 40, h: 1.7, full: true };
        this._addFeature(ramp, rampS, rampS + sg.rampLen);
        const gs0 = rampS + sg.rampLen, gs1 = gs0 + sg.gapLen;
        const gap = { type: 'gap', s0: gs0, s1: gs1 };
        this._addFeature(gap, gs0, gs1);
        // a boost ring mid-gap on the jump arc
        const ring = { type: 'ring', s: (gs0 + gs1) * 0.5 - 4, d: 0, h: 4.5 };
        this._addFeature(ring, ring.s - 2, ring.s + 2);
        sg.gs0 = gs0; sg.gs1 = gs1;
      }
      const sNow = gi * DS;
      if (sNow > sg.gs0 && sNow < sg.gs1) gapFlag = true;
    }
    if (g.seg.type === 'bridge') {
      const sg = g.seg;
      pitchTarget = 0.0; pResp = 0.12;
      if (!sg.placed) {
        sg.placed = true;
        const gs0 = gi * DS + sg.approach, gs1 = gs0 + sg.gapLen;
        // `down` (0 raised .. 1 lowered) is shared with the Drawbridge entity; the road over the gap
        // exists only once it is 1
        const br = { type: 'bridge', s0: gs0, s1: gs1, down: 0 };
        this._addFeature(br, gs0 - 12, gs1 + 4);
        sg.gs0 = gs0; sg.gs1 = gs1;
      }
      const sNow = gi * DS;
      if (sNow > sg.gs0 && sNow < sg.gs1) gapFlag = true;
    }
    if (calm) { pitchTarget = 0; pResp = 0.06; }
    pitchTarget = clamp(pitchTarget, -0.2, 0.2);

    g.k += (g.kT - g.k) * Math.min(1, kResp * DS);
    g.pitch += (pitchTarget - g.pitch) * Math.min(1, pResp * DS);
    g.yaw += g.k * DS;
    g.seg.t += DS;

    // width eases toward the realm width (narrows with difficulty)
    const wT = lerp(realm.road.width * (1 - 0.12 * Math.min(1, d)), 34, lake);
    g.width += (wT - g.width) * (gi === 0 ? 1 : 0.04);
    // banking into turns
    const bankMax = 0.24 * style.bankMul;
    const bankT = clamp(g.k * 9 * style.bankMul, -bankMax, bankMax);
    g.bank += (bankT - g.bank) * 0.08;

    // advance
    const cp = Math.cos(g.pitch);
    const dx = Math.sin(g.yaw) * cp, dy = Math.sin(g.pitch), dz = -Math.cos(g.yaw) * cp;
    if (gi > 0) { g.x += dx * DS; g.y += dy * DS; g.z += dz * DS; }

    // frame: T, B0 = T x up, U0 = B0 x T, N = U0 cos + B0 sin, B = T x N
    let b0x = -dz, b0z = dx; // T x (0,1,0) = (-tz, 0, tx)
    const bl = Math.hypot(b0x, b0z) || 1; b0x /= bl; b0z /= bl;
    // U0 = B0 x T with B0 = (b0x, 0, b0z)
    const U0x = -b0z * dy, U0y = b0z * dx - b0x * dz, U0z = b0x * dy;
    const cb = Math.cos(g.bank), sb = Math.sin(g.bank);
    let nx = U0x * cb + b0x * sb, ny = U0y * cb, nz = U0z * cb + b0z * sb;
    const nl = Math.hypot(nx, ny, nz); nx /= nl; ny /= nl; nz /= nl;
    // B = T x N
    let bx = dy * nz - dz * ny, by = dz * nx - dx * nz, bz = dx * ny - dy * nx;
    const bbl = Math.hypot(bx, by, bz); bx /= bbl; by /= bbl; bz /= bbl;

    const i = gi % CAP;
    this.px[i] = g.x; this.py[i] = g.y; this.pz[i] = g.z;
    this.tx[i] = dx; this.ty[i] = dy; this.tz[i] = dz;
    this.nx[i] = nx; this.ny[i] = ny; this.nz[i] = nz;
    this.bx[i] = bx; this.by[i] = by; this.bz[i] = bz;
    this.w[i] = g.width; this.k[i] = g.k; this.bank[i] = g.bank;
    this.flags[i] = gapFlag ? F_GAP : 0;
    this.realm[i] = info.realm;
    this._hashAdd(gi);
    this.count++;

    if ((gi + 1) % CHUNK_SAMPLES === 0) this._planChunkFeatures(ci);
    if (this.count - this.first >= CAP - 4) this.trimBefore((this.first + 512) * DS);
  }

  _addFeature(f, s0, s1) {
    const c0 = Math.floor(s0 / CHUNK_LEN), c1 = Math.floor(s1 / CHUNK_LEN);
    for (let c = c0; c <= c1; c++) {
      if (!this.features.has(c)) this.features.set(c, []);
      this.features.get(c).push(f);
    }
  }

  _planChunkFeatures(ci) {
    const info = this.chunkInfo(ci);
    const realm = REALMS[info.realm];
    const fp = realm.features;
    const r = this.rng;
    const d = this.diff(ci);
    const s0 = ci * CHUNK_LEN, s1 = s0 + CHUNK_LEN;
    if (ci < 2) return;
    if (this._calmZone(ci, 0) && this._calmZone(ci, CHUNK_LEN - 2)) return;
    if (this.setPieceAt(ci)) return;
    const list = this.features.get(ci) || [];
    if (list.some((f) => f.type === 'bridge')) return; // nothing else is laid around a drawbridge
    const hasGap = list.some((f) => f.type === 'gap' || f.type === 'ramp');
    const straightAt = (s, len) => {
      for (let x = s; x <= s + len; x += DS * 2) if (Math.abs(this.kAt(x)) > 0.006) return false;
      return true;
    };
    const w = this.widthAt(s0 + 32);
    const broken = this.roughAt(s0 + 32) > 0.15; // nothing delicate is laid on a broken road
    // and nothing at all is built on a frozen lake
    if (realm.lakes && (this.lakeAt(s0 - 20, ci) > 0.05 || this.lakeAt(s0 + 32, ci) > 0.05 || this.lakeAt(s1 + 20, ci) > 0.05)) return;
    if (!hasGap && fp.ramp && r.chance(fp.ramp)) {
      const s = s0 + r.range(8, 34);
      if (straightAt(s, 16) && !this._calmZone(ci, s - s0) && !this._calmZone(ci, s - s0 + 16)) {
        const rw = r.chance(0.35) ? w : r.range(5, 8);
        const rd = rw >= w ? 0 : r.range(-w / 2 + rw / 2 + 1, w / 2 - rw / 2 - 1);
        this._addFeature({ type: 'ramp', s0: s, len: 12, d: rd, w: rw, h: r.range(1.2, 1.8), full: rw >= w }, s, s + 12);
      }
    }
    if (fp.pad && !broken && r.chance(fp.pad)) {
      const s = s0 + r.range(6, 52);
      const pd = r.range(-w / 2 + 3, w / 2 - 3);
      this._addFeature({ type: 'pad', s0: s, len: 7, d: pd, w: 4.5 }, s, s + 7);
    }
    if (fp.bouncer && !broken && r.chance(fp.bouncer)) {
      const s = s0 + r.range(10, 50);
      if (straightAt(s - 6, 12)) this._addFeature({ type: 'bouncer', s, d: r.range(-w / 2 + 3, w / 2 - 3), r: 2.6 }, s - 3, s + 3);
    }
    if (fp.ice && r.chance(fp.ice * (0.6 + d * 0.6))) {
      const s = s0 + r.range(0, 30), len = r.range(18, 40);
      const iw = r.range(6, w);
      this._addFeature({ type: 'ice', s0: s, s1: s + len, d: r.range(-(w - iw) / 2, (w - iw) / 2), w: iw }, s, s + len);
    }
    if (fp.puddle && r.chance(fp.puddle)) {
      const s = s0 + r.range(0, 50), len = r.range(6, 12);
      const iw = r.range(4, 8);
      this._addFeature({ type: 'puddle', s0: s, s1: s + len, d: r.range(-(w - iw) / 2, (w - iw) / 2), w: iw }, s, s + len);
    }
    if (fp.current && r.chance(fp.current)) {
      const s = s0 + r.range(0, 20), len = r.range(30, 50);
      this._addFeature({ type: 'current', s0: s, s1: s + len, dir: r.sign(), strength: r.range(5, 9) + d * 4 }, s, s + len);
    }
    if (fp.sand && r.chance(fp.sand)) {
      // sand blown across the road: mostly drifts creeping in from one shoulder, sometimes a patch mid-road
      const s = s0 + r.range(0, 34), len = r.range(14, 32);
      const iw = r.range(5, 11);
      const dd = r.chance(0.7) ? r.sign() * (w / 2 - iw / 2 + 0.6) : r.range(-(w - iw) / 2, (w - iw) / 2);
      this._addFeature({ type: 'sand', s0: s, s1: s + len, d: dd, w: iw }, s, s + len);
    }
    if (fp.ring && r.chance(fp.ring) && !hasGap) {
      const s = s0 + r.range(10, 50);
      const fl = realm.flight;
      const ring = fl ? { type: 'ring', s, d: r.range(-0.55, 0.55) * fl.radius, h: r.range(-0.5, 0.5) * fl.radius }
        : { type: 'ring', s, d: r.range(-w / 2 + 4, w / 2 - 4), h: r.range(2.2, 5) };
      this._addFeature(ring, s - 2, s + 2);
    }
  }

  _hashKey(x, z) { return (Math.floor(x / CELL) * 73856093) ^ (Math.floor(z / CELL) * 19349663); }
  _hashAdd(gi) {
    const i = gi % CAP;
    const key = this._hashKey(this.px[i], this.pz[i]);
    let arr = this.hash.get(key);
    if (!arr) { arr = []; this.hash.set(key, arr); }
    arr.push(gi);
  }

  /** Smallest horizontal distance from (x,z) to a road sample whose s differs from sSelf by more than minDs. */
  nearestOther(x, z, sSelf, minDs, out) {
    let best = Infinity, bestG = -1;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      const arr = this.hash.get(((cx + a) * 73856093) ^ ((cz + b) * 19349663));
      if (!arr) continue;
      for (let n = 0; n < arr.length; n++) {
        const gi = arr[n];
        if (gi < this.first || gi >= this.count) continue;
        if (Math.abs(gi * DS - sSelf) < minDs) continue;
        const i = gi % CAP;
        const dd = Math.hypot(this.px[i] - x, this.pz[i] - z) - this.w[i] * 0.5;
        if (dd < best) { best = dd; bestG = gi; }
      }
    }
    if (out) { out.dist = best; out.y = bestG >= 0 ? this.py[bestG % CAP] : 0; out.g = bestG; }
    return best;
  }

  /**
   * Highest terrain may rise at (x,z) without covering any OTHER stretch of road (|s - sSelf| > minDs):
   * below each such road, climbing `slope` m per m once more than `gap` m away from its edge.
   * Considers every road within reach, not just the nearest (switchbacks stack at different heights).
   */
  capHeight(x, z, sSelf, minDs, gap, slope = 0.65) {
    const reach = gap + 30;
    const cr = Math.ceil(reach / CELL);
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let cap = Infinity;
    for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
      const arr = this.hash.get(((cx + a) * 73856093) ^ ((cz + b) * 19349663));
      if (!arr) continue;
      for (let n = 0; n < arr.length; n += 3) {
        const gi = arr[n];
        if (gi < this.first || gi >= this.count) continue;
        if (Math.abs(gi * DS - sSelf) < minDs) continue;
        const i = gi % CAP;
        const dist = Math.hypot(this.px[i] - x, this.pz[i] - z) - this.w[i] * 0.5;
        if (dist > reach) continue;
        const c = this.py[i] - 2 + Math.max(0, dist - gap) * slope;
        if (c < cap) cap = c;
      }
    }
    return cap;
  }

  /**
   * Has the road doubled back near (x,z)? True when some stretch more than minDs away along the road
   * lies within `radius` m AND is much closer in a straight line than along the road (a hairpin's
   * other leg), as opposed to the same road simply continuing ahead.
   */
  anyOtherWithin(x, z, sSelf, minDs, radius) {
    const cr = Math.ceil(radius / CELL);
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
      const arr = this.hash.get(((cx + a) * 73856093) ^ ((cz + b) * 19349663));
      if (!arr) continue;
      for (let n = 0; n < arr.length; n += 4) {
        const gi = arr[n];
        if (gi < this.first || gi >= this.count || Math.abs(gi * DS - sSelf) < minDs) continue;
        const i = gi % CAP;
        const d = Math.hypot(this.px[i] - x, this.pz[i] - z);
        // the same road continuing has d close to its distance along the road; a doubled-back leg doesn't
        if (d < radius && Math.abs(gi * DS - sSelf) - d > 45) return true;
      }
    }
    return false;
  }

  trimBefore(s) {
    const target = Math.min(Math.floor(s / DS), this.count - 2);
    while (this.first < target) {
      const i = this.first % CAP;
      const key = this._hashKey(this.px[i], this.pz[i]);
      const arr = this.hash.get(key);
      if (arr) {
        const idx = arr.indexOf(this.first);
        if (idx >= 0) arr.splice(idx, 1);
        if (!arr.length) this.hash.delete(key);
      }
      this.first++;
    }
    const uiMin = Math.floor((this.first * DS - 60) / 5.3);
    for (const k of this.shift.keys()) if (Math.floor(k / 2048) < uiMin) this.shift.delete(k);
    const minChunk = Math.floor(this.first / CHUNK_SAMPLES) - 2;
    for (const c of this.features.keys()) if (c < minChunk) this.features.delete(c);
    while (this.portals.length && this.portals[0].s < this.first * DS - 400) this.portals.shift();
  }

  // ---------------------------------------------------------------- queries
  _gIdx(s) { return clamp(Math.floor(s / DS), this.first, this.count - 2); }

  kAt(s) { const g = this._gIdx(s); return this.k[g % CAP]; }
  widthAt(s) {
    const g = this._gIdx(s), f = clamp(s / DS - g, 0, 1);
    return lerp(this.w[g % CAP], this.w[(g + 1) % CAP], f);
  }
  isGap(s) { const g = this._gIdx(s); return (this.flags[g % CAP] & F_GAP) !== 0 || (this.flags[(g + 1) % CAP] & F_GAP) !== 0; }

  /** Interpolated frame at s. out: {p,t,n,b:Vector3, w, k, bank} */
  frameAt(s, out) {
    const g = this._gIdx(s), f = clamp(s / DS - g, 0, 1);
    const i = g % CAP, j = (g + 1) % CAP;
    out.p.set(lerp(this.px[i], this.px[j], f), lerp(this.py[i], this.py[j], f), lerp(this.pz[i], this.pz[j], f));
    out.t.set(lerp(this.tx[i], this.tx[j], f), lerp(this.ty[i], this.ty[j], f), lerp(this.tz[i], this.tz[j], f)).normalize();
    out.n.set(lerp(this.nx[i], this.nx[j], f), lerp(this.ny[i], this.ny[j], f), lerp(this.nz[i], this.nz[j], f)).normalize();
    out.b.set(lerp(this.bx[i], this.bx[j], f), lerp(this.by[i], this.by[j], f), lerp(this.bz[i], this.bz[j], f)).normalize();
    out.w = lerp(this.w[i], this.w[j], f);
    out.k = lerp(this.k[i], this.k[j], f);
    out.bank = lerp(this.bank[i], this.bank[j], f);
    out.s = s;
    return out;
  }

  /** World point at (s, d, h) in the road frame. */
  pointAt(s, d, h, out, frame = this._f || (this._f = makeFrame())) {
    this.frameAt(s, frame);
    return out.copy(frame.p).addScaledVector(frame.b, d).addScaledVector(frame.n, h);
  }

  /** Project world point onto the track. Returns out {s, d, h}. */
  project(x, y, z, hintS, out) {
    let g = this._gIdx(hintS);
    let along = 0;
    for (let it = 0; it < 64; it++) {
      const i = g % CAP, j = (g + 1) % CAP;
      const dx = this.px[j] - this.px[i], dy = this.py[j] - this.py[i], dz = this.pz[j] - this.pz[i];
      along = ((x - this.px[i]) * dx + (y - this.py[i]) * dy + (z - this.pz[i]) * dz) / (dx * dx + dy * dy + dz * dz);
      if (along < 0 && g > this.first) g--;
      else if (along > 1 && g < this.count - 2) g++;
      else break;
    }
    along = clamp(along, 0, 1);
    const i = g % CAP, j = (g + 1) % CAP;
    const cx = lerp(this.px[i], this.px[j], along), cy = lerp(this.py[i], this.py[j], along), cz = lerp(this.pz[i], this.pz[j], along);
    let nx = lerp(this.nx[i], this.nx[j], along), ny = lerp(this.ny[i], this.ny[j], along), nz = lerp(this.nz[i], this.nz[j], along);
    let bx = lerp(this.bx[i], this.bx[j], along), by = lerp(this.by[i], this.by[j], along), bz = lerp(this.bz[i], this.bz[j], along);
    const nl = Math.hypot(nx, ny, nz), bl = Math.hypot(bx, by, bz);
    const rx = x - cx, ry = y - cy, rz = z - cz;
    out.s = (g + along) * DS;
    out.d = (rx * bx + ry * by + rz * bz) / bl;
    out.h = (rx * nx + ry * ny + rz * nz) / nl;
    out.w = lerp(this.w[i], this.w[j], along);
    return out;
  }

  /**
   * Flight corridor at s, for realms with no road: how far the car may stray across (rd) and up or down
   * (rh) from the centre line, which is raised by c. The corridor necks down to a low, road-wide gate at
   * each end of the realm, where it meets the neighbouring realm's road. Returns null on ordinary road.
   */
  tube(s, out, ci = Math.floor(s / CHUNK_LEN)) {
    // (a chunk being built passes its own index, so its last sample, which sits exactly on the next chunk's
    // first, still belongs to it)
    const info = this.chunkInfo(ci);
    const fl = REALMS[info.realm].flight;
    if (!fl) return null;
    let near = 1e9;
    for (let n = 1; n <= 3 && ci - n >= 0; n++) {
      const a = this.chunkInfo(ci - n);
      if (a.realm !== info.realm || a.cycle !== info.cycle) { near = Math.min(near, s - (ci - n + 1) * CHUNK_LEN); break; }
    }
    for (let n = 1; n <= 3; n++) {
      const b = this.chunkInfo(ci + n);
      if (b.realm !== info.realm || b.cycle !== info.cycle) { near = Math.min(near, (ci + n) * CHUNK_LEN - s); break; }
    }
    const k = smoothstep(0, 150, near);
    out.k = k; out.radius = fl.radius;
    out.rd = lerp(6, fl.radius, k); out.rh = lerp(1.7, fl.radius, k); out.c = lerp(2.3, 0, k);
    return out;
  }

  featuresNear(s) {
    const c = Math.floor(s / CHUNK_LEN);
    return this.features.get(c) || EMPTY;
  }

  /** Surface offset along the normal (ramps), grip multiplier and whether surface exists at (s,d). */
  surface(s, d, out) {
    out.exists = !this.isGap(s);
    out.ramp = 0; out.grip = 1; out.pad = null; out.puddle = false; out.ice = false; out.sand = false; out.current = 0;
    const realm = REALMS[this.realmAtS(s)];
    const w = this.widthAt(s);
    if (realm.road.voidEdges && Math.abs(d) > w / 2 + 0.6) out.exists = false;
    // loose shoulders (desert): grip fades over the last stretch before the edge
    const se = realm.road.softEdge;
    if (se) {
      const e = clamp((Math.abs(d) - (w / 2 - se.width)) / 0.9, 0, 1);
      if (e > 0) { out.grip = lerp(1, se.grip, e); out.sand = e > 0.5; }
    }
    const list = this.featuresNear(s);
    let onBridge = false;
    for (let n = 0; n < list.length; n++) {
      const f = list[n];
      switch (f.type) {
        case 'bridge':
          // a lowered drawbridge carries the road over its gap (flat: no broken slabs on the deck)
          if (s >= f.s0 - 0.6 && s <= f.s1 + 0.6) { onBridge = true; if (f.down >= 1 && Math.abs(d) < w / 2 + 0.3) out.exists = true; }
          break;
        case 'ramp':
          if (s >= f.s0 && s <= f.s0 + f.len && (f.full || Math.abs(d - f.d) < f.w / 2)) {
            const x = (s - f.s0) / f.len;
            out.ramp = Math.max(out.ramp, f.h * Math.pow(x, 1.6));
          }
          break;
        case 'pad':
          if (s >= f.s0 && s <= f.s0 + f.len && Math.abs(d - f.d) < f.w / 2) out.pad = f;
          break;
        case 'ice':
          if (s >= f.s0 && s <= f.s1 && Math.abs(d - f.d) < f.w / 2) { out.grip = Math.min(out.grip, 0.58); out.ice = true; }
          break;
        case 'puddle':
          if (s >= f.s0 && s <= f.s1 && Math.abs(d - f.d) < f.w / 2) { out.grip = Math.min(out.grip, 0.6); out.puddle = true; }
          break;
        case 'sand':
          if (s >= f.s0 && s <= f.s1 && Math.abs(d - f.d) < f.w / 2) { out.grip = Math.min(out.grip, 0.5); out.sand = true; }
          break;
        case 'current':
          if (s >= f.s0 && s <= f.s1) out.current = f.dir * f.strength;
          break;
      }
    }
    if (realm.lakes && this.lakeAt(s) > 0.5) { out.grip = Math.min(out.grip, 0.62); out.ice = true; }
    const a = onBridge ? 0 : this.roughAt(s);
    if (a > 0) out.ramp += this.roughHeight(s, d, a);
    return out;
  }

  /** How much of a frozen lake the road is on at s (0..1), for realms with `lakes`. */
  lakeAt(s, ci = Math.floor(s / CHUNK_LEN)) {
    const info = this.chunkInfo(ci), lk = REALMS[info.realm].lakes;
    if (!lk) return 0;
    if (!(info.len < 1e6)) { const q = ((s % 1100) + 1100) % 1100; return smoothstep(560, 600, q) * (1 - smoothstep(800, 840, q)); } // Free Drive: one every 1.1 km
    const p = (s / CHUNK_LEN - info.start) / info.len, e = 0.012;
    let k = smoothstep(lk.final - e, lk.final + e, p);
    for (const z of lk.zones) k = Math.max(k, smoothstep(z[0] - e, z[0] + e, p) * (1 - smoothstep(z[1] - e, z[1] + e, p)));
    return k;
  }
  /** Is s on the last lake of its realm, the one that breaks up under the car? */
  lakeFinal(s) {
    const info = this.chunkInfo(Math.floor(s / CHUNK_LEN)), lk = REALMS[info.realm].lakes;
    return !!lk && info.len < 1e6 && (s / CHUNK_LEN - info.start) / info.len > lk.final + 0.012;
  }

  /** How far a realm has broken up at s (0..1): only realms with `breakup`, and only toward their end. */
  breakAt(s, ci = Math.floor(s / CHUNK_LEN)) {
    const info = this.chunkInfo(ci), bk = REALMS[info.realm].breakup;
    if (!bk || !(info.len < 1e6)) return 0;
    return smoothstep(bk.from, 0.97, (s / CHUNK_LEN - info.start) / info.len);
  }
  /** How broken the road surface is at s: 0 smooth .. 1 shattered. */
  roughAt(s, ci = Math.floor(s / CHUNK_LEN)) {
    const info = this.chunkInfo(ci), realm = REALMS[info.realm];
    const a = realm.physics.rough || 0;
    if (realm.lakes) return Math.max(a, this.lakeAt(s, ci) * 0.14); // lake ice: floes, nearly flat
    return realm.breakup ? Math.max(a, this.breakAt(s, ci)) : a;
  }
  /** The heaved slab under (s, d): its surface height at full roughness and the distance to its edge (m). */
  _plate(s, d) {
    // slabs about 5 m by 4 m on a grid that is bent out of true, each lifted and tipped its own way
    const ws = s + noise2(s * 0.11, d * 0.11, 71) * 2.4, wd = d + noise2(s * 0.13 + 9, d * 0.13, 72) * 1.9;
    const u = ws / 5.3, v = wd / 4.2 + 64;
    const ui = Math.floor(u), vi = Math.floor(v), fu = u - ui, fv = v - vi;
    _pl.h = ihash(ui, vi, 911) * 0.16 + (fu - 0.5) * (ihash(ui, vi, 912) * 2 - 1) * 0.2 + (fv - 0.5) * (ihash(ui, vi, 913) * 2 - 1) * 0.12;
    _pl.edge = Math.min(Math.min(fu, 1 - fu) * 5.3, Math.min(fv, 1 - fv) * 4.2);
    _pl.tone = ihash(ui, vi, 914);
    _pl.key = ui * 2048 + vi;
    return _pl;
  }
  /**
   * Height (m) of the broken surface above the smooth road at (s, d) for roughness a: tipped slabs with
   * steps between them and rubble on top. `visual` adds the fissures between slabs, which open as a grows;
   * the wheels use the plain version, bridging the cracks and rounding the slab edges a little.
   */
  roughHeight(s, d, a, visual = false) {
    const rubble = (noise2(s * 0.45, d * 0.45, 37) * 0.5 + 0.5) * 0.07 + (noise2(s * 1.3, d * 1.3, 53) * 0.5 + 0.5) * 0.03;
    const moved = this.shift.size > 0; // slabs that have been kicked or have sunk sit off their place
    if (visual) { const p = this._plate(s, d); return a * (p.h + 0.1 + rubble - (1 - smoothstep(0.1, 0.42, p.edge)) * 0.5) + (moved ? this.shift.get(p.key) || 0 : 0); }
    const p1 = this._plate(s - 0.25, d), h1 = p1.h, k1 = p1.key, p2 = this._plate(s + 0.25, d);
    return a * ((h1 + p2.h) * 0.5 + 0.1 + rubble) + (moved ? ((this.shift.get(k1) || 0) + (this.shift.get(p2.key) || 0)) * 0.5 : 0);
  }
}

const _pl = { h: 0, edge: 0, tone: 0, key: 0 };
const EMPTY = [];
export function makeFrame() {
  return { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3(), w: 0, k: 0, bank: 0, s: 0 };
}
export { F_GAP, CAP };
