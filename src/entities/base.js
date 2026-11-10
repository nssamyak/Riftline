// Entity framework: base class, mesh helpers, the shard field (instanced) and power-ups.
import * as THREE from 'three';
import { Mats } from '../world/materials.js';
import { makeFrame } from '../world/track.js';
import { POWERUPS } from '../world/realms.js';
import { iconTexture } from '../world/textures.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _y = new THREE.Vector3(0, 1, 0);

/** Build (and cache) a mesh group from a packed template {solid, glow}. */
export function tplMesh(tpl, castShadow = true) {
  if (!tpl._geo) {
    tpl._geo = {};
    for (const key of ['solid', 'glow']) {
      const src = tpl[key];
      if (!src.count) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(src.pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(src.col, 3));
      g.computeBoundingSphere();
      tpl._geo[key] = g;
    }
  }
  const grp = new THREE.Group();
  if (tpl._geo.solid) { const m = new THREE.Mesh(tpl._geo.solid, Mats.lit()); m.castShadow = castShadow; grp.add(m); }
  if (tpl._geo.glow) grp.add(new THREE.Mesh(tpl._geo.glow, entityGlowMat()));
  return grp;
}
let _egm = null;
export function entityGlowMat() { return _egm || (_egm = new THREE.MeshBasicMaterial({ vertexColors: true })); }

/** Orient obj to the road frame at (s, d, h). yaw rotates about the road normal (0 = facing down the road). */
export function placeOnTrack(obj, track, s, d, h = 0, yaw = 0, frame = null) {
  const f = track.frameAt(s, frame || placeOnTrack._f || (placeOnTrack._f = makeFrame()));
  obj.position.copy(f.p).addScaledVector(f.b, d).addScaledVector(f.n, h);
  _m.makeBasis(f.b, f.n, _tmp.copy(f.t).negate());
  obj.quaternion.setFromRotationMatrix(_m);
  if (yaw) obj.quaternion.multiply(_q.setFromAxisAngle(_y, yaw));
  return f;
}
const _tmp = new THREE.Vector3();

export class Entity {
  constructor(mgr, s, d) {
    this.mgr = mgr; this.game = mgr.game; this.track = mgr.game.track;
    this.s = s; this.d = d; this.h = 0;
    this.obj = new THREE.Group();
    this.alive = true;
    this.colliders = [];
    this.kind = 'obstacle';
    this.damage = 15;
    this.weight = 'heavy'; // light | medium | heavy
    this.mass = null;        // kg; null = from the weight class (heavy = immovable)
    this.shatterSpeed = 0;   // solid things break apart when hit faster than this (m/s); 0 = never
    this.touchy = false;     // true: any contact counts at full strength (mines, stings)
    this.breakable = false;
    this.hitCooldown = 0;
    this.minDist = 1e9;
    this.nearMissDone = false;
    this.passed = false;
    this.threat = null; // HUD warning label
    this.t = 0;
  }
  /** Mass in kg used for momentum exchange (Infinity = immovable). */
  get massKg() {
    if (this.mass != null) return this.mass;
    return this.weight === 'light' ? 40 : this.weight === 'medium' ? 250 : Infinity;
  }
  addCollider(x, y, z, r) {
    const c = { local: new THREE.Vector3(x, y, z), world: new THREE.Vector3(), prev: new THREE.Vector3(), vel: new THREE.Vector3(), seen: -1, r };
    this.colliders.push(c); return c;
  }
  /** Refresh world-space colliders and measure how fast each one is actually moving. */
  updateColliders(now = 0) {
    this.obj.updateMatrixWorld();
    for (const c of this.colliders) {
      c.world.copy(c.local).applyMatrix4(this.obj.matrixWorld);
      const dt = now - c.seen;
      if (c.seen >= 0 && dt > 1e-4 && dt < 0.12) { c.vel.subVectors(c.world, c.prev).divideScalar(dt); if (c.vel.lengthSq() > 120 * 120) c.vel.setLength(120); }
      else if (dt >= 0.12 || c.seen < 0) c.vel.set(0, 0, 0);
      c.prev.copy(c.world); c.seen = now;
    }
  }
  /** custom collision (return {point, normal} or null); default uses sphere colliders */
  collide(carSpheres) {
    for (const c of this.colliders) {
      for (const cs of carSpheres) {
        const dx = cs.x - c.world.x, dy = cs.y - c.world.y, dz = cs.z - c.world.z;
        const rr = c.r + cs.r;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < rr * rr) {
          const l = Math.sqrt(d2) || 1;
          const normal = new THREE.Vector3(dx / l, dy / l, dz / l);
          return { point: c.world, normal, pen: rr - l, vel: c.vel, contact: c.world.clone().addScaledVector(normal, c.r) };
        }
      }
    }
    return null;
  }
  distTo(carSpheres) {
    let m = 1e9;
    for (const c of this.colliders) for (const cs of carSpheres) {
      const d = Math.hypot(cs.x - c.world.x, cs.y - c.world.y, cs.z - c.world.z) - c.r - cs.r;
      if (d < m) m = d;
    }
    return m;
  }
  update(dt, t, car) {}
  onHit(car, info) {
    if (this.breakable || (this.shatterSpeed && info && info.closing > this.shatterSpeed)) this.shatter();
  }
  shatter(color = 0x8a7a6a) {
    const p = this.obj.position;
    this.game.fx.chunks(p, color, 10, 7, 0.45, p.y);
    this.game.fx.dust(p, 0xb0a090, 6, 2);
    this.kill();
  }
  phaseOut() {
    this.game.fx.rift(this.obj.position.clone().add(new THREE.Vector3(0, 1, 0)));
    this.game.audio.play('phase', { pan: this.pan() });
    this.kill();
  }
  pan() { return Math.max(-1, Math.min(1, (this.d - this.game.car.d) / 15)); }
  kill() { this.alive = false; this.colliders.length = 0; this.obj.visible = false; }
  dispose() { this.obj.removeFromParent(); }
}

// ------------------------------------------------------------------ shard field
export class ShardField {
  constructor(scene) {
    this.max = 600;
    const geo = new THREE.OctahedronGeometry(0.42, 0);
    geo.scale(0.75, 1.2, 0.75);
    this.mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 2.2, 2.8) });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.halo = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.62, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.6, 0.8), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true }), this.max);
    this.halo.frustumCulled = false; this.halo.count = 0;
    scene.add(this.halo);
    this.list = [];
    this.dummy = new THREE.Object3D();
  }
  add(world, s, ci) { this.list.push({ p: world.clone(), s, ci, alive: true, ph: Math.random() * 6.28, fly: 0 }); }
  removeChunk(ci) { this.list = this.list.filter((x) => x.ci !== ci); }
  clear() { this.list.length = 0; }
  update(dt, t, cam, car, magnet, onCollect) {
    let n = 0;
    const cp = car.pos;
    for (const sh of this.list) {
      if (!sh.alive) continue;
      if (Math.abs(sh.s - car.s) < 40) {
        const dx = cp.x - sh.p.x, dy = cp.y + 0.2 - sh.p.y, dz = cp.z - sh.p.z;
        const dist = Math.hypot(dx, dy, dz);
        const pull = magnet > 0 ? 20 : 3.2;
        if (dist < pull) {
          sh.fly += dt * (magnet > 0 ? 4 : 8);
          const k = Math.min(1, sh.fly * dt * 30 + dt * 6);
          sh.p.x += dx * k; sh.p.y += dy * k; sh.p.z += dz * k;
        }
        if (dist < 1.9) { sh.alive = false; onCollect(sh); continue; }
      }
      if (n >= this.max) continue;
      const bob = Math.sin(t * 3 + sh.ph) * 0.18;
      this.dummy.position.set(sh.p.x - cam.x, sh.p.y - cam.y + bob, sh.p.z - cam.z);
      this.dummy.rotation.set(0, t * 2.5 + sh.ph, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(n, this.dummy.matrix);
      this.dummy.rotation.set(t * 1.3, -t * 2 + sh.ph, 0.4);
      this.dummy.updateMatrix();
      this.halo.setMatrixAt(n, this.dummy.matrix);
      n++;
    }
    this.mesh.count = n; this.halo.count = n;
    this.mesh.position.copy(cam); this.halo.position.copy(cam);
    this.mesh.instanceMatrix.needsUpdate = true; this.halo.instanceMatrix.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ power-ups
const iconCache = {};
export class PowerUp extends Entity {
  constructor(mgr, s, d, type, h = 1.6) {
    super(mgr, s, d);
    this.kind = 'powerup';
    this.type = type;
    const def = POWERUPS[type];
    const col = new THREE.Color(def.color);
    this.core = new THREE.Group();
    const cube = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.4), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.2), wireframe: true }));
    const inner = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.25, 1.25), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.5), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.core.add(cube, inner);
    if (!iconCache[type]) iconCache[type] = iconTexture(type, def.css);
    const icon = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconCache[type], color: new THREE.Color(2, 2, 2), depthWrite: false }));
    icon.scale.setScalar(1.15);
    this.icon = icon;
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.45, 32), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2), transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = -1.35;
    this.ring = ring;
    this.obj.add(this.core, icon, ring);
    placeOnTrack(this.obj, this.track, s, d, h);
    this.addCollider(0, 0, 0, 1.3);
  }
  update(dt, t) {
    this.core.rotation.y += dt * 1.8; this.core.rotation.x = Math.sin(t * 1.3) * 0.4;
    this.core.position.y = Math.sin(t * 2.4) * 0.2;
    this.icon.position.y = this.core.position.y;
    this.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.08);
  }
}

// ------------------------------------------------------------------ hull cells
/** A small repair lying on the road: a green cross in a ring. Drive through it. */
export class HullCell extends Entity {
  constructor(mgr, s, d, h = 1.2) {
    super(mgr, s, d);
    this.kind = 'powerup';
    this.type = 'cell';
    const green = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 3.0, 1.2) });
    this.cross = new THREE.Group();
    this.cross.add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.32, 0.32), green), new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.0, 0.32), green));
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 6, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 2.4, 1.4) }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.0, 0.5), transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.obj.add(this.cross, this.ring, halo);
    placeOnTrack(this.obj, this.track, s, d, h);
    this.addCollider(0, 0, 0, 1.4);
  }
  update(dt, t) {
    this.cross.rotation.y += dt * 2.2; this.cross.position.y = Math.sin(t * 2.6 + this.s) * 0.18;
    this.ring.rotation.x = Math.sin(t * 1.7) * 0.6; this.ring.rotation.y -= dt * 1.3;
  }
}

// ------------------------------------------------------------------ the Keystone (end of the story)
/** The Engine's heart, adrift at the end of the last realm. It comes aboard by itself as the car passes. */
export class Keystone extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    this.kind = 'keystone';
    const tb = mgr.game.track.tube(s, {});
    this.h = tb ? tb.c : 2;
    const gold = new THREE.Color(3.4, 2.6, 1.1), blue = new THREE.Color(0.6, 2.2, 3.2);
    this.core = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), new THREE.MeshBasicMaterial({ color: gold }));
    this.core.scale.y = 1.6;
    this.rings = [0, 1, 2].map((i) => {
      const r = new THREE.Mesh(new THREE.TorusGeometry(2.7 + i * 0.5, 0.07, 6, 48), new THREE.MeshBasicMaterial({ color: i === 1 ? gold : blue }));
      r.rotation.set(i * 1.1, i * 0.7, 0);
      return r;
    });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(4.6, 16, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.9, 0.4), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    // a line of light through the corridor so it can be seen from a long way off
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 80, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.2, 0.5), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.obj.add(this.core, ...this.rings, halo, beam);
    placeOnTrack(this.obj, this.track, s, 0, this.h);
    this.threat = null;
  }
  update(dt, t, car) {
    this.core.rotation.y += dt * 1.4;
    this.rings.forEach((r, i) => { r.rotation.x += dt * (0.9 + i * 0.4); r.rotation.y += dt * (0.6 - i * 0.3); });
    if (car.s > this.s - 45) {
      const p = this.obj.position;
      p.lerp(car.pos, 1 - Math.exp(-dt * 5));
      if (p.distanceTo(car.pos) < 4 || car.s > this.s + 6) { this.mgr.game.onKeystone(this); this.kill(); }
    }
  }
}

// ------------------------------------------------------------------ boost ring (space / sea)
export class BoostRing extends Entity {
  constructor(mgr, s, d, h) {
    super(mgr, s, d);
    this.kind = 'ring';
    const accent = new THREE.Color((mgr.spawnRealm || mgr.game.realm).accentHex);
    this.torus = new THREE.Mesh(new THREE.TorusGeometry(3.0, 0.16, 8, 40), new THREE.MeshBasicMaterial({ color: accent.clone().multiplyScalar(3) }));
    this.inner = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.05, 6, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3) }));
    this.obj.add(this.torus, this.inner);
    placeOnTrack(this.obj, this.track, s, d, h);
    this.h = h;
  }
  update(dt, t, car) {
    this.inner.rotation.z += dt * 2; this.torus.scale.setScalar(1 + Math.sin(t * 5) * 0.04);
    if (!this.passed && car.s > this.s) {
      this.passed = true;
      const dd = Math.abs(car.d - this.d), hh = Math.abs(car.h - this.h);
      if (dd < 3.2 && hh < 3.2) this.mgr.game.onRing(this);
    }
  }
}

// ------------------------------------------------------------------ launch pads (bouncers)
export class Bouncer extends Entity {
  constructor(mgr, f) {
    super(mgr, f.s, f.d);
    this.kind = 'deco';
    this.feature = f;
    const realm = mgr.spawnRealm || mgr.game.realm;
    const id = realm.id;
    this.realmId = id;
    const g = new THREE.Group();
    if (id === 'forest') {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(2.4, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a2a6a, emissive: new THREE.Color(0.9, 0.2, 1.0), emissiveIntensity: 0.6, roughness: 0.4 }));
      cap.scale.y = 0.18;
      const spots = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 6, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 2.5, 1.5) }));
      spots.rotation.x = Math.PI / 2; spots.position.y = 0.33;
      g.add(cap, spots);
      this.cap = cap;
    } else {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.6, 0.25, 24), new THREE.MeshStandardMaterial({ color: 0x2a3036, metalness: 0.6, roughness: 0.4 }));
      const glowC = new THREE.Color(realm.accentHex).multiplyScalar(3);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.12, 6, 32), new THREE.MeshBasicMaterial({ color: glowC }));
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.16;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.0, 4), new THREE.MeshBasicMaterial({ color: glowC }));
      arrow.position.y = 0.9;
      g.add(base, ring, arrow);
      this.arrow = arrow;
    }
    this.obj.add(g);
    placeOnTrack(this.obj, this.track, f.s, f.d, 0.02);
    this.squash = 0;
  }
  update(dt, t, car) {
    if (this.cap) { this.squash = Math.max(0, this.squash - dt * 3); this.cap.scale.y = 0.18 * (1 - this.squash * 0.6 + Math.sin(this.squash * 20) * this.squash * 0.3); }
    if (this.arrow) { this.arrow.position.y = 0.9 + Math.sin(t * 4) * 0.25; this.arrow.rotation.y += dt * 2; }
    if (this.realmId === 'sea' && Math.random() < dt * 20) {
      const p = this.obj.position;
      this.game.fx.glow.spawn(p.x + (Math.random() - 0.5) * 3, p.y, p.z + (Math.random() - 0.5) * 3, 0, 6 + Math.random() * 4, 0, 1.6, 0.35, 0.2, 1.2, 1.8, 2.0, 0.6, 0.2, 0);
    }
  }
  boing() { this.squash = 1; }
}
