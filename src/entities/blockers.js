// Things that close the road until the Kestrel deals with them, and the pods that keep its launcher fed.
//   SealedGate  a security gate across the whole road: hack its lock (hold X) or blow it open (missile)
//   Barricade   a heavy blockade with no lock to hack: it takes a missile
//   Drawbridge  a bascule bridge over a gorge, standing open: hack its controls to lower it, then cross
//   Fan         a giant fan whose blades sweep the whole road (or the whole flight tunnel): too fast to
//               pass at normal speed; slow time (T) and drive through a gap between the blades
// The systems that act on them (missiles, the hack beam, slowed time) are in vehicle/kit.js.
import * as THREE from 'three';
import { Entity, placeOnTrack } from './base.js';

const lit = (hex, o = {}) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65, metalness: 0.35, flatShading: true, ...o });
const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const _v = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

let _stripes = null;
/** Yellow and black hazard stripes. */
function stripes() {
  if (_stripes) return _stripes;
  const c = document.createElement('canvas'); c.width = 128; c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#e8b814'; x.fillRect(0, 0, 128, 32);
  x.fillStyle = '#16161a';
  for (let i = -2; i < 10; i++) { x.beginPath(); x.moveTo(i * 16, 32); x.lineTo(i * 16 + 8, 32); x.lineTo(i * 16 + 16, 0); x.lineTo(i * 16 + 8, 0); x.closePath(); x.fill(); }
  _stripes = new THREE.CanvasTexture(c);
  _stripes.wrapS = THREE.RepeatWrapping; _stripes.colorSpace = THREE.SRGBColorSpace;
  return _stripes;
}
function stripeMat(repeat) { const t = stripes().clone(); t.needsUpdate = true; t.repeat.set(repeat, 1); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, metalness: 0.2 }); }

/** A short label that faces the camera. */
function sign(text, color, w = 9) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const x = c.getContext('2d');
  let px = 50; do { x.font = `bold ${px}px Orbitron, Rajdhani, sans-serif`; px -= 2; } while (x.measureText(text).width > 480 && px > 16);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; x.shadowColor = color; x.shadowBlur = 14;
  x.fillText(text, 256, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: new THREE.Color(1.6, 1.6, 1.6), transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(w, w * 96 / 512, 1);
  return sp;
}

// ------------------------------------------------------------------ base
/**
 * Something that shuts the road. While `cleared` is false it is a wall: drive into it and the car is
 * stopped dead and thrown back (the same response as a closed blast door). `aim()` is where the hack beam
 * and missiles go.
 */
class Blocker extends Entity {
  constructor(mgr, s, label) {
    super(mgr, s, 0);
    this.kind = 'obstacle'; this.weight = 'heavy';
    this.blocker = label; this.threat = label;
    this.w = this.track.widthAt(s);
    this.cleared = false;
    this.H = 7;            // how high it reaches: a car in the air above this clears it
    this.depth = 2.4;      // how far along the road it stops the car
    this.hackable = false; this.missileable = false; this.permanent = false;
  }
  aim(out) { return out.copy(this.obj.position).addScaledVector(_v.set(0, 1, 0).applyQuaternion(this.obj.quaternion), 3); }
  collide() {
    if (this.cleared) return null;
    const car = this.game.car;
    if (Math.abs(car.s - this.s) > this.depth || car.h > this.H) return null;
    return { point: this.obj.position.clone(), normal: new THREE.Vector3(), pen: 0, wall: true };
  }
  /** Blown apart (a missile, a shockwave, or rammed when there was no other way). */
  blast() {
    if (this.cleared) return;
    this.cleared = true; this.threat = null;
    const p = this.obj.position.clone().addScaledVector(_v.set(0, 1, 0).applyQuaternion(this.obj.quaternion), 2.5);
    const g = this.game;
    g.fx.explosion(p, 1.6);
    for (const col of this.debris || [0x6a6e76]) g.fx.chunks(p, col, 14, 14, 0.7, p.y - 2.5);
    g.fx.dust(p, 0x8a8278, 10, 4, 4);
    for (const m of this.breakaway || []) m.visible = false;
    g.onBlockerCleared(this, 'blast');
  }
}

// ------------------------------------------------------------------ sealed gate
/** A security gate with a lock in the middle. Hack the lock and the leaves slide away; or blow it apart. */
export class SealedGate extends Blocker {
  constructor(mgr, s) {
    super(mgr, s, 'SEALED GATE');
    this.hackable = true; this.missileable = true; this.hackTime = 1.0;
    this.damage = 30; this.debris = [0x8a929c, 0xe8b814, 0x3a3f46];
    const w = this.w, H = this.H;
    const accent = new THREE.Color((mgr.spawnRealm || this.game.realm).accentHex);
    const frameM = lit(0x30353c, { metalness: 0.6, roughness: 0.4 });
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, H + 1.4, 2.2), frameM); p.position.set(sd * (w / 2 + 0.8), (H + 1.4) / 2, 0); this.obj.add(p); }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(w + 3.2, 1.4, 2.2), frameM); lintel.position.y = H + 0.7; this.obj.add(lintel);
    this.strip = new THREE.Mesh(new THREE.BoxGeometry(w + 2.6, 0.22, 0.1), glow(3, 0.25, 0.2)); this.strip.position.set(0, H + 0.7, 1.12); this.obj.add(this.strip);
    const leafM = lit(0x9aa2ac, { metalness: 0.55, roughness: 0.45 });
    this.leaves = [];
    for (const sd of [-1, 1]) {
      const g = new THREE.Group();
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w / 2, H, 0.7), leafM); slab.position.set(sd * w / 4, H / 2, 0); slab.castShadow = true;
      const band = new THREE.Mesh(new THREE.BoxGeometry(w / 2, 0.7, 0.74), stripeMat(w / 8)); band.position.set(sd * w / 4, 1.1, 0);
      const band2 = band.clone(); band2.position.y = H - 1.0;
      // ribs, so it reads as heavy
      for (let k = 1; k < 4; k++) { const rib = new THREE.Mesh(new THREE.BoxGeometry(0.25, H - 2.6, 0.9), frameM); rib.position.set(sd * (w / 2) * (k / 4), H / 2, 0); g.add(rib); }
      g.add(slab, band, band2);
      this.obj.add(g); this.leaves.push({ g, sd });
    }
    // the lock: a ring of light around a core, on the seam
    this.lock = new THREE.Group();
    this.lockRing = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.16, 8, 36), glow(3, 0.3, 0.25));
    this.lockCore = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.5, 6).rotateX(Math.PI / 2), lit(0x1c2026, { metalness: 0.8 }));
    this.lockEye = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), glow(accent.r * 2, accent.g * 2, accent.b * 2));
    this.lockEye.position.z = 0.27;
    this.lock.add(this.lockRing, this.lockCore, this.lockEye);
    this.lock.position.set(0, 3.2, 0.5);
    this.obj.add(this.lock);
    this.label = sign('SEALED · HACK OR BLAST', '#ffb0a0', 8); this.label.position.set(0, H + 2.4, 0); this.obj.add(this.label);
    this.breakaway = [...this.leaves.map((l) => l.g), this.lock, this.label];
    placeOnTrack(this.obj, this.track, s, 0, 0);
    this.opening = 0;
  }
  aim(out) { return this.lock.getWorldPosition(out); }
  /** The lock gives: the leaves slide back into the frame. */
  hack() {
    this.opening = 0.0001; this.threat = null;
    this.lockRing.material.color.setRGB(0.3, 3, 1.2);
    this.label.visible = false;
    this.game.audio.play('door', { vol: 0.9 });
  }
  update(dt, t) {
    if (this.opening > 0 && this.opening < 1) {
      this.opening = Math.min(1, this.opening + dt / 0.85);
      const o = this.opening * this.opening * (3 - 2 * this.opening);
      for (const l of this.leaves) l.g.position.x = l.sd * o * (this.w / 2 + 0.3);
      this.lock.position.y = 3.2 + o * 4.5; this.lock.scale.setScalar(1 - o * 0.6);
      if (this.opening > 0.55 && !this.cleared) { this.cleared = true; this.game.onBlockerCleared(this, 'hack'); }
    }
    if (!this.cleared) {
      const blink = (t * 2.2) % 1 < 0.5 ? 1 : 0.35;
      this.lockRing.material.color.setRGB(3 * blink, 0.3 * blink, 0.25 * blink);
      this.lock.rotation.z = Math.sin(t * 1.3) * 0.08;
    }
    this.strip.material.color.setRGB(this.cleared ? 0.3 : 3, this.cleared ? 2.6 : 0.25, this.cleared ? 1 : 0.2);
  }
}

// ------------------------------------------------------------------ barricade
/** A blockade of concrete and steel with no lock to pick: it takes a missile (or, with none left, the hull). */
export class Barricade extends Blocker {
  constructor(mgr, s) {
    super(mgr, s, 'BARRICADE');
    this.missileable = true; this.H = 3.6; this.depth = 2.8;
    this.damage = 34; this.debris = [0x9a958c, 0x6a665e, 0xe8b814];
    const w = this.w;
    const conc = lit(0xa49d92, { roughness: 0.9, metalness: 0.05 });
    const steel = lit(0x3c3a38, { metalness: 0.7, roughness: 0.4 });
    const parts = [];
    // a row of heavy blocks, a second course offset on top, and steel plates bolted across
    const n = Math.ceil(w / 2.4);
    for (let i = 0; i < n; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.6, 1.8), conc);
      b.position.set(-w / 2 + 1.2 + i * (w - 2.4) / Math.max(1, n - 1), 0.8, (i % 2) * 0.3); b.rotation.y = (i % 3 - 1) * 0.05; b.castShadow = true; parts.push(b);
    }
    for (let i = 0; i < n - 1; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.5, 1.6), conc);
      b.position.set(-w / 2 + 2.4 + i * (w - 4.8) / Math.max(1, n - 2), 2.35, 0.1); b.rotation.z = (i % 2 ? 1 : -1) * 0.04; parts.push(b);
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.9, 0.2), stripeMat(w / 5)); plate.position.set(0, 1.3, 1.05); parts.push(plate);
    for (let i = 0; i < 4; i++) { const pl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.22, 2.6, 0.25), steel); pl.position.set(-w * 0.36 + i * w * 0.24, 1.6, -1.0); parts.push(pl); }
    // demolition charges: where a missile would do the job
    this.lights = [];
    for (const x of [-w * 0.3, 0, w * 0.3]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), glow(4, 0.4, 0.2)); l.position.set(x, 2.2, 1.0); parts.push(l); this.lights.push(l); }
    for (const p of parts) this.obj.add(p);
    this.label = sign('BARRICADE · MISSILE', '#ffd08a', 7); this.label.position.set(0, 4.8, 0); this.obj.add(this.label);
    this.breakaway = [...parts, this.label];
    placeOnTrack(this.obj, this.track, s, 0, 0);
  }
  aim(out) { return out.copy(this.obj.position).addScaledVector(_v.set(0, 1, 0).applyQuaternion(this.obj.quaternion), 1.8); }
  update(dt, t) { const k = (t * 3) % 1 < 0.5 ? 1 : 0.15; for (const l of this.lights) l.material.color.setRGB(4 * k, 0.4 * k, 0.2 * k); }
  onHit() {
    // with nothing left in the launcher, ramming it is the only way through: it gives, and so does the hull
    if (!this.cleared && this.game.kit.ammo === 0) { this.blast(); this.game.hud.popup('RAMMED THROUGH', 'no missiles left', '#ffcf6a'); }
  }
}

// ------------------------------------------------------------------ drawbridge
/**
 * A bascule bridge over a gorge in the road. Both leaves stand open; its controls are on the near tower.
 * Hack them and the leaves come down (the road only exists across the gap once they are down: see
 * Track.surface). Until then the raised near leaf is a wall.
 */
export class Drawbridge extends Blocker {
  constructor(mgr, f) {
    super(mgr, f.s0, 'BRIDGE UP');
    this.f = f; this.hackable = true; this.permanent = true; this.hackTime = 0.8;
    this.damage = 26; this.H = 12; this.depth = 2.0;
    if (this.game.mode === 'attract') f.down = 1;
    const tr = this.track, w = tr.widthAt(f.s0), len = f.s1 - f.s0, L = len / 2 + 0.4;
    this.w = w;
    const deckM = lit(0x3e434b, { metalness: 0.55, roughness: 0.55 }), steel = lit(0x22262c, { metalness: 0.7, roughness: 0.4 });
    const mk = (sd) => {
      const g = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, L), deckM); deck.position.set(0, -0.26, -sd * L / 2); deck.castShadow = true;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.52, 1.0), stripeMat(w / 4)); tip.position.set(0, -0.25, -sd * (L - 0.5));
      g.add(deck, tip);
      for (const side of [-1, 1]) {
        const girder = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, L), steel); girder.position.set(side * (w / 2 + 0.2), 0.3, -sd * L / 2); g.add(girder);
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, L), glow(0.3, 1.6, 2)); rail.position.set(side * (w / 2 + 0.2), 0.95, -sd * L / 2); g.add(rail);
      }
      for (let k = 1; k < 5; k++) { const lane = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, 1.4), glow(1.6, 1.6, 1.4)); lane.position.set(0, 0.0, -sd * (L * k / 5)); g.add(lane); }
      return g;
    };
    this.near = mk(1); this.far = mk(-1);
    placeOnTrack(this.near, tr, f.s0, 0, 0); placeOnTrack(this.far, tr, f.s1, 0, 0);
    this.nearQ = this.near.quaternion.clone(); this.farQ = this.far.quaternion.clone();
    this.obj.add(this.near, this.far);
    // towers at the four corners; the controls on the near right one
    this.lamps = [];
    for (const [s, side] of [[f.s0 - 1, -1], [f.s0 - 1, 1], [f.s1 + 1, -1], [f.s1 + 1, 1]]) {
      const tw = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9, 1.4), steel); post.position.y = 4.5;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 1.8), lit(0xe8b814)); cap.position.y = 9.3;
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), glow(4, 0.3, 0.2)); lamp.position.y = 9.9;
      tw.add(post, cap, lamp); this.lamps.push(lamp);
      placeOnTrack(tw, tr, s, side * (w / 2 + 1.6), 0);
      this.obj.add(tw);
    }
    this.console = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.6, 0.8), steel); box.position.y = 1.4;
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.7), glow(3, 0.6, 0.2)); this.screen.position.set(0, 1.7, 0.41);
    this.console.add(box, this.screen);
    placeOnTrack(this.console, tr, f.s0 - 9, w / 2 + 1.8, 0, Math.PI);
    this.obj.add(this.console);
    this.label = sign('BRIDGE UP · HACK TO LOWER', '#ffc890', 10);
    placeOnTrack(this.label, tr, f.s0 - 2, 0, 13);
    this.obj.add(this.label);
    this.lowering = f.down >= 1 ? 1 : 0;
    this.cleared = f.down >= 1;
    this.passed = false;
    this.pose();
  }
  aim(out) { return this.screen.getWorldPosition(out); }
  hack() { this.lowering = 0.0001; this.label.visible = false; this.game.audio.play('creak', { vol: 0.9 }); }
  pose() {
    const a = (1 - this.f.down) * 1.32;   // fully open: about 75 degrees
    this.near.quaternion.copy(this.nearQ); this.far.quaternion.copy(this.farQ);
    this.near.rotateX(a); this.far.rotateX(-a);
  }
  update(dt, t) {
    if (this.lowering > 0 && this.f.down < 1) {
      this.f.down = Math.min(1, this.f.down + dt / 2.4);
      this.pose();
      if (this.f.down >= 1 && !this.cleared) { this.cleared = true; this.threat = null; this.game.onBlockerCleared(this, 'bridge'); this.game.audio.play('thud', { vol: 0.8 }); this.game.shake(0.15); }
    }
    const down = this.f.down >= 1, blink = (t * 2) % 1 < 0.5 ? 1 : 0.2;
    for (const l of this.lamps) l.material.color.setRGB(down ? 0.3 : 4 * blink, down ? 3 : 0.3 * blink, down ? 0.8 : 0.2 * blink);
    this.screen.material.color.setRGB(down ? 0.3 : this.lowering ? 3 : 3 * blink, down || this.lowering ? 2.6 : 0.6, down ? 1 : 0.2);
    if (!this.passed && this.game.car.s > this.f.s1 + 2) { this.passed = true; if (down) this.game.addScore(150); }
  }
  collide() {
    if (this.f.down >= 1) return null;
    const car = this.game.car;
    if (car.s < this.f.s0 - 1.6 || car.s > this.f.s0 + 2.2 || car.h > 1 + (1 - this.f.down) * 10) return null;
    return { point: this.near.position.clone(), normal: new THREE.Vector3(), pen: 0, wall: true };
  }
  blast() { /* a bridge is not something a missile fixes */ }
}

// ------------------------------------------------------------------ fan
let _bladeGeo = new Map();
/** A broad paddle blade, pointing along +x from the hub, `half` radians wide at its tip. */
function bladeGeometry(r0, r1, half, depth) {
  const key = `${r0.toFixed(1)}|${r1.toFixed(1)}`;
  if (_bladeGeo.has(key)) return _bladeGeo.get(key);
  const sh = new THREE.Shape();
  const w0 = 0.55, w1 = Math.tan(half) * r1;
  sh.moveTo(r0, -w0); sh.lineTo(r1, -w1); sh.quadraticCurveTo(r1 + 0.6, 0, r1, w1); sh.lineTo(r0, w0); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  g.translate(0, 0, -depth / 2);
  g.computeVertexNormals();
  _bladeGeo.set(key, g);
  return g;
}
const BLADES = 3, HALF = 0.22; // three blades, each about 25 degrees wide at the tip: 95-degree gaps

/**
 * A giant fan across the road (or the whole flight tunnel). At normal speed the gaps between its blades
 * go by too fast for any car; slow time and there is room to drive through one.
 */
export class Fan extends Entity {
  constructor(mgr, s) {
    super(mgr, s, 0);
    this.kind = 'obstacle'; this.weight = 'heavy'; this.permanent = true;
    this.threat = 'FAN'; this.blocker = 'FAN'; this.damage = 28;
    const realm = mgr.spawnRealm || this.game.realm, tr = this.track;
    this.flying = !!realm.flight;
    if (this.flying) {
      const tb = tr.tube(s, {}) || { rd: 12, rh: 12, c: 2 };
      this.hubY = tb.c; this.R = Math.max(tb.rd, tb.rh) + 0.8;
    } else {
      const w = tr.widthAt(s);
      this.hubY = 4.6; this.R = Math.hypot(w / 2 + 0.7, this.hubY) + 0.3;
    }
    this.r0 = 1.5;
    // about two turns a second: a gap goes by in a few hundredths of a second. Slowed, it is a fifth of a second
    this.spin = 1.8 * (1 + this.game.difficulty * 0.15) * Math.PI * 2 * (Math.random() < 0.5 ? 1 : -1); // rad/s
    this.rot = Math.random() * 6.283;
    const steel = lit(0x40464e, { metalness: 0.7, roughness: 0.35 }), bladeM = lit(0xc8ccd2, { metalness: 0.5, roughness: 0.4 });
    const hub = new THREE.Group(); hub.position.y = this.hubY;
    this.rotor = new THREE.Group();
    for (let i = 0; i < BLADES; i++) {
      const b = new THREE.Mesh(bladeGeometry(this.r0, this.R - 0.4, HALF, 0.5), bladeM);
      b.rotation.z = (i / BLADES) * Math.PI * 2;
      const edge = new THREE.Mesh(new THREE.BoxGeometry(this.R - this.r0 - 1, 0.12, 0.54), glow(3.2, 0.5, 0.25));
      edge.position.set((this.r0 + this.R) / 2, Math.tan(HALF) * (this.R * 0.62), 0); b.add(edge);
      this.rotor.add(b);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(this.r0, this.r0 * 1.2, 1.6, 16).rotateX(Math.PI / 2), steel);
    const capLight = new THREE.Mesh(new THREE.CircleGeometry(this.r0 * 0.6, 20), glow(3, 0.4, 0.2)); capLight.position.z = 0.82;
    this.rotor.add(cap, capLight);
    hub.add(this.rotor);
    // the housing: a ring round the disc, and (on the ground) legs into the road's edges
    const ring = new THREE.Mesh(new THREE.TorusGeometry(this.R + 0.35, 0.45, 8, 72), steel);
    const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(this.R + 0.35, 0.08, 6, 72), glow(3, 0.35, 0.2)); ringGlow.position.z = 0.48;
    hub.add(ring, ringGlow);
    this.ringGlow = ringGlow;
    if (!this.flying) for (const sd of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.0, this.hubY + 1, 1.0), steel); leg.position.set(sd * (this.R * 0.95), -(this.hubY - 1) / 2 + 0.5, 0); hub.add(leg);
    }
    // a motion blur disc: shows the blades as a smear at full speed, fades as time slows
    this.blur = new THREE.Mesh(new THREE.RingGeometry(this.r0, this.R - 0.4, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.52, 0.56), opacity: 0.22, side: THREE.DoubleSide, ...ADD }));
    hub.add(this.blur);
    this.obj.add(hub);
    this.label = sign('FAN · SLOW TIME', '#ffb070', 8); this.label.position.set(0, this.hubY + this.R + 1.8, 0);
    if (!this.flying && realm.road.interior) this.label.position.y = 9.6;
    this.obj.add(this.label);
    placeOnTrack(this.obj, tr, s, 0, 0);
    this.passed = false;
  }
  aim(out) { return out.copy(this.obj.position).addScaledVector(_v.set(0, 1, 0).applyQuaternion(this.obj.quaternion), this.hubY); }
  update(dt, t, car) {
    // (dt here is world time: slowed time slows the fan, not the car)
    this.rot += this.spin * dt;
    this.rotor.rotation.z = this.rot;
    const slow = this.game.worldSlow ? 1 : 0;
    this.blur.material.opacity = 0.22 * (1 - slow) + 0.02;
    const k = (t * 4) % 1 < 0.5 ? 1 : 0.25;
    this.ringGlow.material.color.setRGB(slow ? 0.4 : 3 * k, slow ? 2.2 : 0.35 * k, slow ? 2.6 : 0.2 * k);
    if (!this.passed && car.s > this.s + 3) { this.passed = true; if (!this.wasHit) this.game.onFanThreaded(this); }
  }
  /** Is a blade (or the hub) where the car is, as the car crosses the disc? */
  collide() {
    const car = this.game.car;
    if (Math.abs(car.s - this.s) > 2.7) return null;
    const x = car.d, y = car.h + 0.3 - this.hubY;
    const rho = Math.hypot(x, y);
    if (rho > this.R + 0.6) return null;
    let hit = rho < this.r0 + 1.0;
    if (!hit) {
      // the blade's half-width at this radius, as an angle, plus half the car's width
      const R1 = this.R - 0.4, u = Math.max(0, Math.min(1, (rho - this.r0) / (R1 - this.r0)));
      const phi = Math.atan2(y, x), half = Math.atan((0.55 + (Math.tan(HALF) * R1 - 0.55) * u) / rho) + Math.atan(1.05 / rho);
      for (let i = 0; i < BLADES && !hit; i++) if (Math.abs(wrap(phi - (this.rot + (i / BLADES) * Math.PI * 2))) < half) hit = true;
    }
    if (!hit) return null;
    this.game.fx.sparks(car.pos.clone().add(_v.set(0, 0.6, 0)), _v.set(0, 1, 0), 30, 0xffd080, 14, 0.5);
    return { point: car.pos.clone(), normal: new THREE.Vector3(), pen: 0, wall: true };
  }
}

// ------------------------------------------------------------------ missile pod
/** Two missiles for the launcher, floating over the road. Drive through it. */
export class MissilePod extends Entity {
  constructor(mgr, s, d, h = 1.4) {
    super(mgr, s, d);
    this.kind = 'powerup'; this.type = 'missile';
    const orange = new THREE.Color(3.2, 1.3, 0.3);
    this.core = new THREE.Group();
    for (const sd of [-1, 1]) {
      const m = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.3, 10), lit(0xe8e8ea, { metalness: 0.5 }));
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 10), new THREE.MeshBasicMaterial({ color: orange }));
      nose.position.y = 0.85;
      for (let k = 0; k < 4; k++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.22), lit(0x30343a)); fin.position.y = -0.55; fin.rotation.y = (k / 4) * Math.PI * 2; fin.translateZ(0.17); m.add(fin); }
      m.add(body, nose); m.position.x = sd * 0.3; m.rotation.z = sd * 0.15;
      this.core.add(m);
    }
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 6, 32), new THREE.MeshBasicMaterial({ color: orange }));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.45, 0.1), opacity: 0.16, ...ADD }));
    this.obj.add(this.core, this.ring, halo);
    placeOnTrack(this.obj, this.track, s, d, h);
    this.addCollider(0, 0, 0, 1.5);
  }
  update(dt, t) {
    this.core.rotation.y += dt * 2.2; this.core.position.y = Math.sin(t * 2.4 + this.s) * 0.18;
    this.ring.rotation.x = Math.sin(t * 1.6) * 0.5; this.ring.rotation.y -= dt * 1.4;
  }
}
