// Spawns and runs everything that lives on the road: shards, power-ups, hazards, creatures.
import * as THREE from 'three';
import { REALMS, CHUNK_LEN, POWERUPS, STORY_ORDER } from '../world/realms.js';
import { RNG } from '../core/rng.js';
import { LOGS, RECORDERS } from '../story/story.js';
import { HoloLog, Cradle, EngineBore, LaunchRail, RealmWindow, Recorder, WreckOne } from './storyitems.js';
import { SealedGate, Barricade, Drawbridge, Fan, MissilePod } from './blockers.js';
import { makeFrame } from '../world/track.js';
import { ShardField, PowerUp, BoostRing, Bouncer, Keystone, HullCell } from './base.js';
import {
  Crosser, wolfPack, makeStatic, FallingTree, Truck, rollers, Sandworm, FallingBuilding, Meteor, FireJet,
  Laser, BlastDoor, Sweeper, Drone, Electric, MeteorCross, Shark, Jelly, Mine, Ambient, Clutter, CLUTTER_TYPES, Tornado, Slide, Upthrust,
} from './hazards.js';

const CAR_SPHERES = [[0, 0.1, -1.45, 0.95], [0, 0.15, 0, 1.0], [0, 0.1, 1.45, 0.95]];
// Where the story's pickups stand, in chunks from the start of their realm (see realms.js for the lengths).
const LOG_CHUNKS = [6, 13, 20, 27, 34];        // the Institute: Vey's archive logs
const REC_CHUNKS = [21, 26, 31, 36];           // orbit: Kestrel One's recorders (the last is at the wreck)
const WINDOW_CHUNKS = [5, 7, 9, 11, 13, 15, 17]; // orbit: windows onto the seven realms already crossed
export const KEYSTONE_CHUNKS = 8;              // the Keystone waits this many chunks before the end (at mid-chunk)

export class EntityManager {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.list = [];
    this.byChunk = new Map();
    this.shards = new ShardField(game.scene);
    this.root = new THREE.Group();
    this.root.name = 'entities';
    game.scene.add(this.root);
    this.frame = makeFrame();
    this.carSpheres = CAR_SPHERES.map(() => ({ x: 0, y: 0, z: 0, r: 1 }));
    this.time = 0;
    this.rumbled = false;
    this.lastHazardS = -1e9;
  }

  reset() {
    for (const e of this.list) e.dispose();
    this.list.length = 0;
    this.byChunk.clear();
    this.shards.clear();
    this.lastHazardS = -1e9;
  }

  add(e, ci) {
    if (!e) return;
    if (Array.isArray(e)) { e.forEach((x) => this.add(x, ci)); return; }
    e.ci = ci;
    this.root.add(e.obj);
    this.list.push(e);
    if (!this.byChunk.has(ci)) this.byChunk.set(ci, []);
    this.byChunk.get(ci).push(e);
  }

  removeChunk(ci) {
    const arr = this.byChunk.get(ci);
    if (arr) {
      for (const e of arr) {
        // movers that are still in play survive their chunk
        if (e.alive && e.s > this.game.car.s - 120 && (e instanceof Truck)) continue;
        e.dispose(); e.alive = false; e.removed = true;
      }
      this.byChunk.delete(ci);
    }
    this.shards.removeChunk(ci);
  }

  /** Height for something spawned at s: lo..hi above the road, or anywhere across a flight corridor. */
  hAt(s, lo, hi) {
    const tb = this.game.track.tube(s, this._tb || (this._tb = {}));
    if (!tb) return lo + Math.random() * (hi - lo);
    return tb.c + (Math.random() * 2 - 1) * tb.rh * 0.62;
  }

  /** Shards along a path through a flight corridor. at(k) gives [across, up] as fractions of its radius. */
  _shardCurve(ci, s0, len, at) {
    const tr = this.game.track, tb = this._tb || (this._tb = {});
    const n = Math.max(3, Math.round(len / 5));
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), s = s0 + k * len;
      if (!tr.tube(s, tb)) continue;
      const [x, y] = at(k);
      tr.pointAt(s, x * tb.rd, tb.c + y * tb.rh, p);
      this.shards.add(p, s, ci);
    }
  }

  _shardLine(ci, s0, len, d0, d1, h0 = 0.9, arc = 0) {
    const tr = this.game.track;
    const n = Math.max(3, Math.round(len / 5));
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const s = s0 + k * len;
      if (tr.isGap(s) && !arc) continue;
      const d = d0 + (d1 - d0) * k;
      const h = h0 + Math.sin(k * Math.PI) * arc;
      tr.pointAt(s, d, h + tr.surface(s, d, this._sf || (this._sf = {})).ramp, p);
      this.shards.add(p, s, ci);
    }
  }

  spawnChunk(ci, chunk) {
    const g = this.game;
    const tr = g.track;
    const info = tr.chunkInfo(ci);
    const realm = REALMS[info.realm];
    const rng = new RNG(tr.seed * 31 + ci * 7717);
    const s0 = ci * CHUNK_LEN, s1 = s0 + CHUNK_LEN;
    const diff = g.difficultyAt(ci);
    const w = tr.widthAt(s0 + 32);
    const feats = tr.features.get(ci) || [];
    const prev = tr.chunkInfo(ci - 1), next = tr.chunkInfo(ci + 1);
    const nearPortal = prev.realm !== info.realm || next.realm !== info.realm || prev.cycle !== info.cycle;
    const safe = s0 < g.run.safeUntil || nearPortal;
    this.spawnRealm = realm;

    // ---- the Keystone waits a few hundred metres before the end of the story's last realm
    const story1 = g.mode === 'story' && info.cycle === 1;
    if (story1 && info.stage === STORY_ORDER.length - 1 && ci === info.start + info.len - KEYSTONE_CHUNKS) this.add(new Keystone(this, s0 + 32), ci);

    // ---- the last act: what the Institute and orbit have to say
    const k = ci - info.start, piece = tr.setPieceAt(ci);
    let storyS = null; // hazards keep clear of a story pickup
    if (realm.id === 'lab') {
      if (piece === 'hall' && k > realm.setPieces.hall[0]) {
        this.add(new EngineBore(this, s0 + 8, 4, 16, k === realm.setPieces.hall[0] + 1), ci);
        if (story1 && k === realm.setPieces.hall[1] - 1) this.add(new Cradle(this, s0 + 44), ci);
      }
      if (piece === 'rail' && k > realm.setPieces.rail[0]) {
        const first = realm.setPieces.rail[0] + 1, last = k === info.len - 1;
        this.add(new LaunchRail(this, s0 + 16, last ? 1 : 2, 32, (k - first) * 2, (info.len - 1 - first) * 2 + 1), ci);
      }
      const li = story1 ? LOG_CHUNKS.indexOf(k) : -1;
      if (li >= 0) { storyS = s0 + 32; this.add(new HoloLog(this, storyS, rng.range(-3.2, 3.2), li, LOGS[li].tag), ci); }
    }
    if (realm.id === 'space' && story1) {
      const wi = WINDOW_CHUNKS.indexOf(k);
      if (wi >= 0) this.add(new RealmWindow(this, s0 + 32, STORY_ORDER[wi], wi % 2 ? 1 : -1), ci);
      const ri = REC_CHUNKS.indexOf(k);
      if (ri >= 0) {
        storyS = s0 + 24;
        const side = rng.sign(), last = ri === RECORDERS.length - 1;
        if (last) this.add(new WreckOne(this, s0 + 44, side), ci);
        this.add(new Recorder(this, storyS, last ? side * 0.55 : rng.range(-0.8, 0.8), last ? 0.1 : rng.range(-0.7, 0.7), ri), ci);
      }
    }

    // ---- feature entities
    for (const f of feats) {
      if (f.type === 'bouncer' && f.s >= s0 && f.s < s1) this.add(new Bouncer(this, f), ci);
      if (f.type === 'ring' && f.s >= s0 && f.s < s1) this.add(new BoostRing(this, f.s, f.d, f.h), ci);
      if (f.type === 'bridge' && f.s0 >= s0 && f.s0 < s1) this.add(new Drawbridge(this, f), ci);
      if (f.type === 'ramp' && f.s0 >= s0 && f.s0 < s1) {
        // reward the jump with an arc of shards
        const sd = f.full ? 0 : f.d;
        this._shardLine(ci, f.s0 + f.len + 4, 30, sd, sd, 2.0, 3.5);
      }
    }

    // ---- shards
    const patterns = rng.int(1, 2);
    const flying = !!realm.flight;
    for (let k = 0; flying && k < patterns; k++) {
      // in a flight corridor the trails use the whole cross-section: straight runs, diagonals and corkscrews
      const s = s0 + rng.range(4, 30);
      const kind = rng.next();
      const x0 = rng.range(-0.6, 0.6), y0 = rng.range(-0.6, 0.6);
      if (kind < 0.4) this._shardCurve(ci, s, rng.range(20, 30), () => [x0, y0]);
      else if (kind < 0.7) { const x1 = rng.range(-0.6, 0.6), y1 = rng.range(-0.6, 0.6); this._shardCurve(ci, s, 32, (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]); }
      else { const ph = rng.next() * 6.283, turns = rng.sign() * rng.range(0.6, 1.1), rad = rng.range(0.3, 0.6); this._shardCurve(ci, s, 40, (t) => [Math.cos(ph + t * turns * 6.283) * rad, Math.sin(ph + t * turns * 6.283) * rad]); }
    }
    for (let k = 0; !flying && k < patterns; k++) {
      const s = s0 + rng.range(4, 34);
      const kind = rng.next();
      const side = rng.range(-w / 2 + 2.5, w / 2 - 2.5);
      if (kind < 0.45) this._shardLine(ci, s, rng.range(20, 30), side, side);
      else if (kind < 0.8) { const a = rng.range(-w / 2 + 3, 0), b = rng.range(0, w / 2 - 3); this._shardLine(ci, s, 30, rng.chance(0.5) ? a : b, rng.chance(0.5) ? b : a); }
      else this._shardLine(ci, s, 22, side, side, 1.0, 2.2);
    }

    // ---- power-up
    if (g.mode !== 'attract' && (!safe || s0 > 300)) {
      if (rng.chance(0.16 + (g.hull < 40 ? 0.06 : 0))) {
        const weights = { shield: 1, overdrive: 1, magnet: 0.9, repair: g.hull < 60 ? 2.2 : 1.0, chrono: 0.6, shockwave: 0.7 };
        const type = rng.weighted(weights);
        const s = s0 + rng.range(10, 54);
        if (!tr.isGap(s)) this.add(new PowerUp(this, s, rng.range(-w / 2 + 3, w / 2 - 3), type, this.hAt(s, 1.6, 1.6)), ci);
      }
    }

    // ---- missile pods: where there are things to blow up, and more often when the launcher is low
    if (realm.blockers && g.mode !== 'attract' && s0 > 300 && rng.chance(0.05 + (g.kit.ammo < 2 ? 0.08 : 0))) {
      const s = s0 + rng.range(8, CHUNK_LEN - 8);
      if (!tr.isGap(s)) this.add(new MissilePod(this, s, flying ? 0 : rng.range(-w / 2 + 3, w / 2 - 3), this.hAt(s, 1.4, 1.4)), ci);
    }

    // ---- hull cells: small repairs lying on the road, about one every 200 m, and more when the car is hurt
    if (g.mode !== 'attract' && s0 > 200) {
      const cells = (rng.chance(0.32) ? 1 : 0) + (g.hull < 60 && rng.chance(0.3) ? 1 : 0) + (g.hull < 30 && rng.chance(0.3) ? 1 : 0);
      for (let k = 0; k < cells; k++) {
        const s = s0 + rng.range(6, CHUNK_LEN - 6);
        if (!tr.isGap(s)) this.add(new HullCell(this, s, rng.range(-w / 2 + 2.5, w / 2 - 2.5), this.hAt(s, 1.2, 1.2)), ci);
      }
    }

    // ---- scenery that moves: lava spouting in the fields beside the road, tornadoes on the horizon
    if (realm.id === 'ash') for (let k = 0; k < 2; k++) if (rng.chance(0.42)) this.add(new FireJet(this, s0 + rng.range(0, CHUNK_LEN), true), ci);
    if (realm.id === 'desert' && rng.chance(0.14)) this.add(new Tornado(this, s0 + rng.range(0, CHUNK_LEN), true), ci);

    // ---- ambient life
    if (rng.chance(0.16)) {
      const amb = { forest: 'birds', ghats: 'birds', desert: 'vultures', ash: 'skyMeteor', space: 'leviathan', sea: rng.chance(0.75) ? 'fish' : 'whale' }[realm.id];
      if (amb) this.add(new Ambient(this, s0 + rng.range(10, 50), amb), ci);
    }
    if (realm.id === 'sea' && rng.chance(0.3)) this.add(new Ambient(this, s0 + rng.range(10, 50), 'fish'), ci);
    if (realm.id === 'ash' && rng.chance(0.25)) this.add(new Ambient(this, s0 + rng.range(0, 60), 'skyMeteor'), ci);

    // ---- clutter (lab): harmless things to plough through, away from the start line and the gates
    if (realm.clutter && !nearPortal && !piece && s0 > 200) {
      let n = 0; { const L = Math.exp(-realm.clutter); let p = 1; do { n++; p *= rng.next(); } while (p > L && n < 7); n -= 1; }
      for (let k = 0; k < n; k++) {
        const s = s0 + rng.range(3, CHUNK_LEN - 3);
        if (tr.isGap(s)) continue;
        this.add(new Clutter(this, s, rng.range(-w / 2 + 1.6, w / 2 - 1.6), rng.pick(CLUTTER_TYPES)), ci);
      }
    }

    if (safe || piece) return; // a set piece is its own event: nothing else is laid in it

    // ---- blockers: a gate, a barricade or a fan across the whole road (see blockers.js)
    const used = [];
    const nearBig = (s) => feats.some((f) => (f.type === 'ramp' || f.type === 'gap' || f.type === 'pad' || f.type === 'bridge') && s > (f.s0 ?? f.s) - 60 && s < (f.s1 ?? (f.s0 ?? f.s) + (f.len || 4)) + 30);
    const bk = realm.blockers;
    if (bk && g.mode !== 'attract' && rng.chance(bk.rate * (0.6 + diff * 0.8))) {
      const type = rng.weighted(bk.types), s = s0 + rng.range(12, CHUNK_LEN - 12);
      if (!tr.isGap(s) && !tr.isGap(s - 20) && !tr.isGap(s + 20) && !nearBig(s) && s - this.lastHazardS > 40) {
        this.add(type === 'gate' ? new SealedGate(this, s) : type === 'fan' ? new Fan(this, s) : new Barricade(this, s), ci);
        used.push(s); this.lastHazardS = s + 20;
        // a barricade always comes with the means to clear it
        if (type === 'barricade') this.add(new MissilePod(this, s - 150, rng.range(-w / 4, w / 4), this.hAt(s - 150, 1.4, 1.4)), ci);
      }
    }

    // ---- hazards
    const lambda = realm.hazardRate * (0.42 + 1.0 * diff);
    let n = 0; { let L = Math.exp(-lambda), p = 1; do { n++; p *= rng.next(); } while (p > L && n < 6); n -= 1; }
    n = Math.min(n, 3);
    for (let k = 0; k < n; k++) {
      let s = 0, ok = false;
      for (let tries = 0; tries < 6 && !ok; tries++) {
        s = s0 + rng.range(4, CHUNK_LEN - 4);
        ok = s - this.lastHazardS > 20 && used.every((u) => Math.abs(u - s) > 20) && !tr.isGap(s) && !tr.isGap(s + 6) && !tr.isGap(s - 6);
        if (storyS != null && Math.abs(s - storyS) < 18) ok = false;
        if (ok) for (const f of feats) if ((f.type === 'ramp' || f.type === 'gap' || f.type === 'pad' || f.type === 'bridge') && s > (f.s0 ?? f.s) - 12 && s < (f.s0 ?? f.s) + (f.len || (f.s1 ? f.s1 - f.s0 : 4)) + 14) ok = false;
      }
      if (!ok) continue;
      used.push(s);
      this.lastHazardS = Math.max(this.lastHazardS, s);
      const type = rng.weighted(realm.hazards);
      this.add(this.makeHazard(type, s, w, rng), ci);
    }
  }

  makeHazard(type, s, w, rng) {
    const d = rng.range(-w / 2 + 2.5, w / 2 - 2.5);
    switch (type) {
      case 'deer': case 'boar': case 'cow': case 'monkey': case 'camel': case 'yak': return new Crosser(this, s, type);
      case 'wolf': return wolfPack(this, s);
      case 'fallingTree': return new FallingTree(this, s);
      case 'tornado': return new Tornado(this, s);
      case 'jag': case 'frozenWreck': case 'log': case 'rock': case 'wreck': case 'rubble': case 'cactusRoad': case 'snowman': case 'iceSpike': case 'crate': case 'asteroid':
        return makeStatic(this, type, s, type === 'log' ? rng.range(-w / 4, w / 4) : d);
      case 'truck': return new Truck(this, s + 200, rng.chance(0.7));
      case 'landslide': return rollers(this, s, 'boulder');
      case 'tumbleweed': return rollers(this, s, 'tumbleweed');
      case 'snowball': return rollers(this, s, 'snowball');
      case 'sandworm': return new Sandworm(this, s);
      case 'fallingBuilding': return new FallingBuilding(this, s);
      case 'meteor': return new Meteor(this, s);
      case 'fireJet': return new FireJet(this, s);
      case 'laser': return new Laser(this, s);
      case 'blastDoor': return new BlastDoor(this, s);
      case 'roboArm': return new Sweeper(this, s, 'roboArm');
      case 'tentacle': return new Sweeper(this, s, 'tentacle');
      case 'spinner': return new Sweeper(this, s, 'spinner');
      case 'drone': return new Drone(this, s);
      case 'electric': return new Electric(this, s);
      case 'meteorCross': return new MeteorCross(this, s);
      case 'shark': return new Shark(this, s);
      case 'jelly': return [0, 1, 2].map((k) => new Jelly(this, s + k * 5 - 5));
      case 'mine': return [0, 1].map((k) => new Mine(this, s + k * 9));
    }
    return null;
  }

  /** A landslide off the slope above the road, timed against the car (see Slide). k: how violent, 0..1. */
  spawnSlide(k) {
    const car = this.game.car;
    const e = new Slide(this, car, k);
    this.add(e, Math.floor(car.s / CHUNK_LEN));
    return e;
  }

  /** A slab of ground driven up beside the road at s (see Upthrust). */
  spawnUpthrust(s, molten) {
    const e = new Upthrust(this, s, Math.random() < 0.5 ? -1 : 1, molten);
    this.add(e, Math.floor(s / CHUNK_LEN));
    return e;
  }

  /** Destroy hazards ahead (shockwave power-up). */
  shockwave(range = 160) {
    const car = this.game.car;
    let n = 0;
    for (const e of this.list) {
      if (!e.alive || e.permanent || e.cleared || e.kind === 'powerup' || e.kind === 'ambient' || e.kind === 'deco' || e.kind === 'ring' || e.kind === 'clutter' || e.kind === 'keystone') continue;
      if (e.s > car.s - 5 && e.s < car.s + range) {
        if (e.blast) { e.blast(); n++; continue; }
        const p = e.obj.position.clone().add(new THREE.Vector3(0, 1, 0));
        this.game.fx.rift(p);
        e.kill(); n++;
      }
    }
    return n;
  }

  update(dt, t, timeScale) {
    const g = this.game, car = g.car;
    this.time += dt * timeScale;
    const et = this.time;
    // car collision spheres
    for (let i = 0; i < 3; i++) {
      const c = CAR_SPHERES[i], cs = this.carSpheres[i];
      const v = new THREE.Vector3(c[0], c[1], c[2]).applyQuaternion(car.quat).add(car.pos);
      cs.x = v.x; cs.y = v.y; cs.z = v.z; cs.r = c[3];
    }
    const threats = [];
    let write = 0;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (e.removed) continue;
      if (!e.alive) { e.dispose(); continue; }
      this.list[write++] = e;
      const ds = e.s - car.s;
      if (ds > 900 || ds < -150) continue;
      e.t += dt * timeScale;
      e.update(dt * timeScale, et, car);
      if (!e.alive) continue;
      if (e.kind === 'ambient' || e.kind === 'deco' || e.kind === 'ring' || e.kind === 'keystone') continue;
      if (Math.abs(ds) < 45) {
        e.updateColliders(t);
        if (e.hitCooldown > 0) e.hitCooldown -= dt;
        else {
          const hit = e.collide(this.carSpheres);
          if (hit) {
            if (e.kind === 'powerup') { g.onPowerup(e); e.kill(); continue; }
            if (e.kind === 'clutter') { e.smash(car); g.onClutter(e); continue; }
            // 'hit' = a real crash; 'bump' = a touch too slow to hurt (resolved physically, nothing else)
            const result = g.onEntityHit(e, hit);
            e.nearMissDone = true;
            if (result === 'bump') e.hitCooldown = 0.2;
            else { e.hitCooldown = e.blocker ? 0.15 : 1.0; e.wasHit = true; } // (a wall stays a wall: no driving through it while it recovers)
          }
        }
        if (e.kind !== 'powerup' && e.kind !== 'clutter' && !e.wasHit && !e.nearMissDone && e.colliders.length) {
          const dd = e.distTo(this.carSpheres);
          if (dd < e.minDist) e.minDist = dd;
          if (ds < -3 && e.minDist < 1.6 && car.speed > 18) { e.nearMissDone = true; g.onNearMiss(e); }
        }
      }
      if (e.threat && ds > 0 && ds < 140 && e.alive) threats.push({ e, ds });
    }
    this.list.length = write;
    this.shards.update(dt, t, g.camera.position, car, g.powerups.magnet, (sh) => g.onShard(sh));
    return threats;
  }
}
