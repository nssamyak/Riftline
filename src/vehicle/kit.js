// The Kestrel's systems for a road that fights back:
//   missiles   F (pad d-pad up): a homing missile at the next sealed gate or barricade (or whatever is in
//              your lane); ammo comes from missile pods on the road and one more at every portal
//   hack       hold X (pad d-pad right): a beam to the nearest lock or bridge control ahead; hold it until
//              the bar fills and the gate opens, or the bridge comes down
//   slow time  T (pad d-pad down): the world (hazards, fans, falling things) runs at a quarter speed and
//              the car does not; it drains a meter that refills on its own when you let it go
import * as THREE from 'three';
import { clamp } from '../core/rng.js';

export const SLOW = 0.25;
const ADD = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

let _missileTpl = null;
/** A missile, built pointing along +z (Object3D.lookAt points +z at its target). */
function missileMesh() {
  if (!_missileTpl) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.2, 10).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe6e8ec, metalness: 0.5, roughness: 0.35 }));
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.4, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.2, 0.3) }));
    nose.position.z = 0.8;
    g.add(body, nose);
    for (let k = 0; k < 4; k++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.34, 0.3), new THREE.MeshStandardMaterial({ color: 0x30343a })); fin.position.z = -0.45; fin.rotation.z = (k / 4) * Math.PI * 2; fin.translateY(0.2); g.add(fin); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 1.8, 0.6), ...ADD }));
    flame.position.z = -1.1; flame.name = 'flame';
    g.add(flame);
    _missileTpl = g;
  }
  return _missileTpl.clone();
}

export class Kit {
  constructor(game) {
    this.game = game;
    this.root = new THREE.Group(); this.root.name = 'kit';
    game.scene.add(this.root);
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.6, 3.2), opacity: 0.9, ...ADD }));
    this.beamGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.6, 0.8), opacity: 0.3, ...ADD }));
    this.packet = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 3.5, 4) }));
    for (const m of [this.beam, this.beamGlow, this.packet]) { m.visible = false; m.frustumCulled = false; this.root.add(m); }
    this.proj = {};
    this.missiles = [];
    this.reset();
  }

  reset() {
    this.ammo = 3; this.maxAmmo = 6;
    this.time = 100; this.slowing = false; this.idle = 0;
    this.cool = 0; this.noAmmoT = 0; this.tickT = 0;
    for (const m of this.missiles) m.obj.removeFromParent();
    this.missiles.length = 0;
    this.hackT = null; this.hackP = 0;
    this.prompt = ''; this.focus = null;
    this.beam.visible = this.beamGlow.visible = this.packet.visible = false;
  }
  /** Everything off at once (game over, the ending). */
  stop() { this.setSlow(false, false, true); this.beam.visible = this.beamGlow.visible = this.packet.visible = false; this.hackP = 0; }

  update(dt, inp, playing) {
    const g = this.game;
    this.cool -= dt; this.noAmmoT -= dt;
    if (playing) {
      if (inp.pressed('missile')) this.fire();
      if (inp.pressed('slow')) {
        if (this.slowing) this.setSlow(false);
        else if (this.time >= 10) this.setSlow(true);
        else if (this.noAmmoT <= 0) { this.noAmmoT = 1; g.hud.popup('TIME DRIVE RECHARGING', '', '#9ad8ff'); g.audio.play('warn', { vol: 0.4 }); }
      }
    } else if (this.slowing) this.setSlow(false, false, true);
    // the meter: drains while time is slowed, refills a second after it is let go
    if (this.slowing) { this.time -= 26 * dt; if (this.time <= 0) { this.time = 0; this.setSlow(false, true); } }
    else { this.idle += dt; if (this.idle > 1) this.time = Math.min(100, this.time + 9 * dt); }
    this.updateHack(dt, inp, playing);
    this.updateMissiles(dt);
    this.updatePrompt(playing);
  }

  // ---------------------------------------------------------------- slowed time
  setSlow(on, ranOut = false, quiet = false) {
    if (this.slowing === on) return;
    this.slowing = on; this.idle = 0;
    const g = this.game;
    if (quiet) return;
    if (on) { g.audio.play('chrono'); g.haptics.pulse(0.2, 0.3, 160, 1); g.fovKick = Math.max(g.fovKick, 5); }
    else { g.audio.play('whoosh', { vol: 0.45 }); if (ranOut) g.hud.popup('TIME DRIVE EMPTY', '', '#9ad8ff'); }
  }

  // ---------------------------------------------------------------- missiles
  /** What a missile fired now goes for: the next blocker ahead, or failing that whatever is in your lane. */
  pickTarget() {
    const g = this.game, car = g.car;
    let best = null, score = 1e9;
    for (const e of g.entities.list) {
      if (!e.alive || e.removed || e.permanent || e.cleared) continue;
      const ds = e.s - car.s;
      if (ds < 4 || ds > 340) continue;
      // a gate or barricade in range always comes first; otherwise the nearest thing in your lane
      let sc;
      if (e.missileable) sc = ds;
      else if (e.kind === 'obstacle' && ds < 200 && Math.abs((e.d || 0) - car.d) < 6.5) sc = ds + 1000;
      else continue;
      if (sc < score) { score = sc; best = e; }
    }
    return best;
  }
  fire() {
    const g = this.game, car = g.car;
    if (this.cool > 0) return;
    if (this.ammo <= 0) {
      if (this.noAmmoT <= 0) { this.noAmmoT = 1.2; g.hud.popup('NO MISSILES', 'pick up a pod', '#ffcf6a'); g.audio.play('warn', { vol: 0.5 }); }
      return;
    }
    this.ammo--; this.cool = 0.55;
    const fwd = _a.set(0, 0, -1).applyQuaternion(car.quat), up = _b.set(0, 1, 0).applyQuaternion(car.quat);
    const obj = missileMesh();
    const pos = car.pos.clone().addScaledVector(up, 1.05).addScaledVector(fwd, 1.6);
    const vel = car.vel.clone().addScaledVector(fwd, 28).addScaledVector(up, 2.5);
    obj.position.copy(pos);
    this.root.add(obj);
    const target = this.pickTarget();
    this.missiles.push({ obj, pos, vel, speed: vel.length(), s: car.s, d0: car.d, age: 0, target, flame: obj.getObjectByName('flame') });
    g.audio.play('boostStart', { vol: 0.55 }); g.audio.play('whoosh', { vol: 0.6 });
    g.haptics.pulse(0.35, 0.6, 140, 2);
    g.shake(0.08);
  }
  updateMissiles(dt) {
    const g = this.game, tr = g.track, fx = g.fx;
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      const t = m.target, live = t && t.alive && !t.removed && !t.cleared;
      if (live) { if (t.aim) t.aim(_a); else _a.copy(t.obj.position).addScaledVector(_up, 1); }
      else tr.pointAt(m.s + 45, m.d0 * 0.4, 1.6, _a);   // nothing to chase: follow the road
      _b.subVectors(_a, m.pos); const dist = _b.length(); _b.normalize();
      m.speed = Math.min(150, m.speed + 130 * dt);
      _c.copy(m.vel).normalize().lerp(_b, 1 - Math.exp(-dt * (live ? 8 : 5))).normalize();
      m.vel.copy(_c).multiplyScalar(m.speed);
      m.pos.addScaledVector(m.vel, dt);
      m.obj.position.copy(m.pos);
      m.obj.lookAt(_c.copy(m.pos).add(m.vel));
      if (m.flame) m.flame.scale.set(1, 1, 0.8 + Math.random() * 0.5);
      const pr = tr.project(m.pos.x, m.pos.y, m.pos.z, m.s, this.proj); m.s = pr.s;
      // a hot core and a smoke trail
      _c.copy(m.vel).normalize();
      fx.glow.spawn(m.pos.x - _c.x * 1.2, m.pos.y - _c.y * 1.2, m.pos.z - _c.z * 1.2, -_c.x * 6 + (Math.random() - 0.5) * 2, -_c.y * 6 + Math.random(), -_c.z * 6 + (Math.random() - 0.5) * 2, 0.3, 0.7, 0.1, 3.4, 1.7, 0.5, 1, 1.5, 0);
      if (Math.random() < 0.6) fx.dust(_a.copy(m.pos).addScaledVector(_c, -1.6), 0x9a9aa0, 1, 1.4, 0.3);
      let boom = null;
      if (live && dist < 3.4) boom = t;
      else if (m.age > 3.4 || (!g.car.flight && pr.h < -0.3 && Math.abs(pr.d) < pr.w / 2 + 2)) boom = 'air';
      else if (!live) {
        // with nothing to chase, it goes off on anything solid it runs into (with a target, it flies on past)
        for (const e of g.entities.list) {
          if (!e.alive || e.removed || e.kind !== 'obstacle' || e.permanent || e.cleared || Math.abs(e.s - m.s) > 3) continue;
          if (e.obj.position.distanceTo(m.pos) < 3) { boom = e; break; }
        }
      }
      if (boom) { this.explode(m, boom === 'air' ? null : boom); this.missiles.splice(i, 1); }
    }
  }
  explode(m, target) {
    const g = this.game, p = m.pos;
    m.obj.removeFromParent();
    g.fx.explosion(p, 1.3);
    const dist = p.distanceTo(g.car.pos);
    g.audio.play('explosion', { vol: clamp(1.3 - dist / 220, 0.3, 1.2) });
    if (dist < 120) { g.shake(clamp(0.5 - dist / 260, 0.05, 0.5)); g.haptics.pulse(clamp(0.8 - dist / 150, 0.1, 0.8), 0.4, 260, 2); }
    let n = 0;
    for (const e of g.entities.list) {
      if (!e.alive || e.removed || e.permanent || e.cleared) continue;
      if (e.kind !== 'obstacle' && e !== target) continue;
      if (e !== target && e.obj.position.distanceTo(p) > 7.5) continue;
      if (e.blast) e.blast();
      else { g.fx.chunks(e.obj.position, 0x7a7068, 10, 9, 0.5, e.obj.position.y); e.kill(); }
      n++;
    }
    if (n) { g.addScore(250 * n); if (!target || !target.blocker) g.hud.popup('DIRECT HIT', `+${Math.round(250 * n * g.run.mult)}`, '#ffcf6a'); }
  }

  // ---------------------------------------------------------------- hacking
  updateHack(dt, inp, playing) {
    const g = this.game, car = g.car;
    let target = null, best = 1e9;
    for (const e of g.entities.list) {
      if (!e.alive || e.removed || !e.hackable || e.cleared || e.hackDone) continue;
      const ds = e.s - car.s;
      if (ds > -3 && ds < 240 && ds < best) { best = ds; target = e; }
    }
    if (target !== this.hackT) { this.hackT = target; this.hackP = 0; }
    const holding = playing && inp.held('hack') && !!target;
    if (holding) {
      this.hackP += dt / target.hackTime;
      this.tickT -= dt;
      if (this.tickT <= 0) { this.tickT = 0.09; g.audio.play('uiMove', { ui: true }); }
      if (this.hackP >= 1) {
        this.hackP = 0; target.hackDone = true;
        target.hack();
        g.onHacked(target);
      }
    } else this.hackP = Math.max(0, this.hackP - dt * 1.5);
    // the beam: from the roof to the lock, a packet of light running along it
    const show = holding && !!target;
    this.beam.visible = this.beamGlow.visible = this.packet.visible = show;
    if (show) {
      // (from the nose, not the roof: the cockpit camera sits up there)
      const from = _a.copy(car.pos).addScaledVector(_b.set(0, 1, 0).applyQuaternion(car.quat), 0.55).addScaledVector(_c.set(0, 0, -1).applyQuaternion(car.quat), 2.6);
      const to = target.aim(_b);
      _c.subVectors(to, from); const len = _c.length(); _c.normalize();
      _q.setFromUnitVectors(_up, _c);
      for (const m of [this.beam, this.beamGlow]) { m.position.copy(from).addScaledVector(_c, len / 2); m.quaternion.copy(_q); m.scale.set(1, len, 1); }
      this.beam.material.opacity = 0.6 + Math.random() * 0.4;
      this.packet.position.copy(from).addScaledVector(_c, len * ((g.time * 2.4) % 1));
    }
  }

  // ---------------------------------------------------------------- what to do next
  /** The HUD's prompt: the next thing in the road and the key that deals with it; first meetings get a hint. */
  updatePrompt(playing) {
    const g = this.game, car = g.car;
    let next = null, best = 1e9;
    for (const e of g.entities.list) {
      if (!e.alive || e.removed || !e.blocker || e.cleared) continue;
      const ds = e.s - car.s;
      if (ds > -2 && ds < 320 && ds < best) { best = ds; next = e; }
    }
    this.focus = next;
    if (!next || !playing) { this.prompt = ''; return; }
    const pad = g.input.lastDevice === 'gamepad', touch = g.input.touch.active;
    const K = touch ? { f: 'MISSILE', x: 'HACK', t: 'SLOW' } : pad ? { f: 'D-PAD ▲', x: 'D-PAD ▶', t: 'D-PAD ▼' } : { f: 'F', x: 'X', t: 'T' };
    const d = `${Math.max(0, Math.round(best))} M`;
    let p = '';
    switch (next.blocker) {
      case 'SEALED GATE': p = `SEALED GATE · ${d} · HOLD <b>${K.x}</b> HACK · <b>${K.f}</b> MISSILE`; break;
      case 'BARRICADE': p = this.ammo > 0 ? `BARRICADE · ${d} · <b>${K.f}</b> FIRE A MISSILE` : `BARRICADE · ${d} · NO MISSILES: RAM IT`; break;
      case 'BRIDGE UP': p = next.lowering ? 'BRIDGE COMING DOWN' : `BRIDGE UP · ${d} · HOLD <b>${K.x}</b> TO LOWER IT`; break;
      case 'FAN': p = this.slowing ? 'FAN · AIM FOR A GAP' : `FAN · ${d} · <b>${K.t}</b> SLOW TIME`; break;
    }
    this.prompt = p;
    // the first of each kind gets a proper explanation (once per save)
    const tut = g.save.tut || (g.save.tut = {});
    if (!tut[next.blocker] && best < 300 && g.mode !== 'attract') {
      tut[next.blocker] = true; g.writeSave();
      const hint = {
        'SEALED GATE': `A <b>SEALED GATE</b> shuts the road · hold <b>${K.x}</b> to hack its lock, or <b>${K.f}</b> to blow it open`,
        'BARRICADE': `A <b>BARRICADE</b> has no lock · <b>${K.f}</b> fires a missile at it · pods on the road refill the launcher`,
        'BRIDGE UP': `The <b>BRIDGE</b> is raised · hold <b>${K.x}</b> to hack its controls and bring it down before you get there`,
        'FAN': `A <b>FAN</b> too fast to pass · <b>${K.t}</b> slows time (not you) · then drive through a gap between the blades`,
      }[next.blocker];
      if (hint) g.hud.hint(hint, 6.5);
    }
  }

  /** What the HUD shows. */
  state() {
    return { ammo: this.ammo, max: this.maxAmmo, time: this.time, slowing: this.slowing, hackP: this.hackP, hackReady: !!this.hackT, prompt: this.prompt,
      wantMissile: !!(this.focus && this.focus.missileable && !this.focus.hackable), wantSlow: !!(this.focus && this.focus.blocker === 'FAN') };
  }
}
