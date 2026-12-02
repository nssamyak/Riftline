// Kestrel MK-IX vehicle physics: rigid body + 4 raycast suspension wheels against the procedural road.
import * as THREE from 'three';
import { clamp, lerp } from '../core/rng.js';
import { makeFrame } from '../world/track.js';
import { REALMS } from '../world/realms.js';

export const WHEELS = [
  { x: -0.86, z: -1.36, front: true },
  { x: 0.86, z: -1.36, front: true },
  { x: -0.9, z: 1.32, front: false },
  { x: 0.9, z: 1.32, front: false },
];
export const MOUNT_Y = -0.1, REST = 0.48, RADIUS = 0.37;
const K_SPRING = 36000, C_DAMP = 4300, BUMP_K = 240000;
const MASS = 1150;
const GEAR_TOP = [0, 16, 27, 39, 51, 63, 90];
// How far below the centre of mass the tyres push (m). On a real car that is about 0.5 m, which is what
// rolls it over in a hard turn; keeping it small gives a low-slung car that leans a little and stays upright.
const COG_LEVER = 0.12;

const BODY_PTS = [
  [-0.92, -0.36, -2.12], [0.92, -0.36, -2.12], [-0.92, -0.36, 2.08], [0.92, -0.36, 2.08],
  [-0.8, 0.72, -0.1], [0.8, 0.72, -0.1], [-0.8, 0.72, 0.9], [0.8, 0.72, 0.9], [0, 0.78, 0.4],
  [-0.97, 0.05, 0], [0.97, 0.05, 0],
];
const WALL_PTS = [
  [-0.97, -0.15, -2.15], [0.97, -0.15, -2.15], [-0.97, -0.15, 2.12], [0.97, -0.15, 2.12],
  [-0.95, 0.4, -1.4], [0.95, 0.4, -1.4], [-0.95, 0.4, 1.5], [0.95, 0.4, 1.5],
];

// tire lateral force curve, peak ~10 deg, ~70% when sliding
const tireCurve = (a) => Math.sin(1.5 * Math.atan(10 * a));

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _force = new THREE.Vector3(), _torque = new THREE.Vector3();
const _mount = new THREE.Vector3(), _cp = new THREE.Vector3(), _vp = new THREE.Vector3(), _r = new THREE.Vector3();
const _wf = new THREE.Vector3(), _ws = new THREE.Vector3(), _tmp = new THREE.Vector3(), _tmp2 = new THREE.Vector3();
const _qInv = new THREE.Quaternion(), _wq = new THREE.Quaternion();
const _proj = { s: 0, d: 0, h: 0, w: 0 };
const _tube = {}, _tubeOpen = { rd: 12, rh: 12, c: 0, k: 1 };
const _mat = new THREE.Matrix4();
const _surf = {};

export class Car {
  constructor(track) {
    this.track = track;
    this.mass = MASS; this.invMass = 1 / MASS;
    this.invI = new THREE.Vector3(1 / 2700, 1 / 3000, 1 / 1500);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion(); this.angVel = new THREE.Vector3();
    this.wheels = WHEELS.map((w) => ({ ...w, comp: 0, prevComp: 0, contact: false, spin: 0, steer: 0, load: 0, slip: 0, lastContact: false }));
    this.frame = makeFrame();
    this.wframe = makeFrame();
    this.env = REALMS[0].physics;
    this.realmId = 'forest';
    this.voidEdges = false;
    this.wallHeight = 1e9;
    this.mods = { grip: 1, infiniteBoost: false, powerMul: 1, driftAssist: true };
    this.reset(0, 0, 0);
  }

  setTrack(track) { this.track = track; }

  setRealm(realm) {
    this.env = realm.physics;
    this.realmId = realm.id;
    this.voidEdges = !!realm.road.voidEdges;
    this.wallHeight = realm.road.wallHeight || 1e9;
    this.flight = realm.flight || null;
  }

  reset(s, d = 0, speed = 0) {
    const f = this.track ? this.track.frameAt(s, this.frame) : null;
    this.s = s; this.d = d; this.h = 1.0;
    if (f) {
      this.pos.copy(f.p).addScaledVector(f.b, d).addScaledVector(f.n, 0.95);
      const m = new THREE.Matrix4().makeBasis(f.b, f.n, f.t.clone().negate());
      this.quat.setFromRotationMatrix(m);
      this.vel.copy(f.t).multiplyScalar(speed);
    }
    this.angVel.set(0, 0, 0);
    for (const w of this.wheels) { w.comp = 0.1; w.prevComp = 0.1; w.contact = false; w.lastContact = false; }
    this.speed = speed; this.fwdSpeed = speed;
    this.grounded = false; this.groundedCount = 0; this.airTime = 0; this.lastAirVn = 0;
    this.steerAngle = 0; this.steerInput = 0;
    this.boosting = false; this.thrusting = false; this.swimming = false;
    this.drifting = false; this.driftDir = 0; this.driftCharge = 0; this.driftTime = 0; this.hopForDrift = false;
    this.sliding = false; this.slideHB = false; this.slideTime = 0; // manual (handbrake / power-oversteer) slide
    this.hopCooldown = 0; this.padTimer = 0; this.turbo = 0; this.turboLevel = 0;
    this.lastPad = null; this.lastBouncer = null;
    this.rpm = 900; this.gear = 1; this.shiftTimer = 0;
    this.slipAmount = 0; this.wallScrape = 0;
    this.flipTimer = 0;
    this.events = [];
    this.accelLocal = new THREE.Vector3();
    this._prevVel = this.vel.clone();
    this.surfaceIce = false; this.surfacePuddle = false; this.surfaceSand = false;
    this.flying = false; this.heading = null; this.bank = 0; this.tubeR = 0;
    this.rolling = 0; this.rollT = 0; this.rollAcc = 0; // rollover assist: direction (+1 right, -1 left), time, angle turned
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  _Iinv(v, out) {
    _qInv.copy(this.quat).invert();
    out.copy(v).applyQuaternion(_qInv);
    out.x *= this.invI.x; out.y *= this.invI.y; out.z *= this.invI.z;
    return out.applyQuaternion(this.quat);
  }
  velAt(p, out) {
    _r.subVectors(p, this.pos);
    return out.crossVectors(this.angVel, _r).add(this.vel);
  }
  applyImpulse(J, p) {
    this.vel.addScaledVector(J, this.invMass);
    _r.subVectors(p, this.pos);
    _tmp2.crossVectors(_r, J);
    this.angVel.add(this._Iinv(_tmp2, _tmp2));
  }
  /**
   * Collide with another body at world point p. n: unit normal from that body toward the car;
   * vBody: the body's velocity at the contact (or null); invMassBody: 0 for immovable things.
   * The impulse comes from the real closing speed and both masses. Returns that closing speed (m/s),
   * or 0 if the two were already separating.
   */
  collideWith(p, n, vBody, invMassBody = 0, restitution = 0.25, friction = 0.25, lever = 0.4) {
    // pull the contact toward the centre of mass: hits still spin the car, but not wildly
    const cp = _cp.copy(p).lerp(this.pos, 1 - lever);
    // ...and up to the height of the centre of mass, so a hit turns the car instead of tipping it over
    const upv = _wf.set(0, 1, 0).applyQuaternion(this.quat);
    cp.addScaledVector(upv, _r.subVectors(this.pos, cp).dot(upv) * 0.85);
    const vp = this.velAt(cp, _vp);
    if (vBody) vp.sub(vBody);
    const vn = vp.dot(n);
    if (vn >= 0) return 0;
    _r.subVectors(cp, this.pos);
    _tmp.crossVectors(_r, n);
    this._Iinv(_tmp, _tmp);
    _tmp.cross(_r);
    const k = this.invMass + n.dot(_tmp) + invMassBody;
    const j = (-(1 + restitution) * vn) / k;
    this.applyImpulse(_tmp2.copy(n).multiplyScalar(j), cp);
    // scraping friction along the surface
    const vp2 = this.velAt(cp, _vp);
    if (vBody) vp2.sub(vBody);
    const vt = vp2.addScaledVector(n, -vp2.dot(n));
    const vtl = vt.length();
    if (vtl > 1e-3) {
      vt.multiplyScalar(1 / vtl);
      const jt = Math.min(vtl * this.mass * 0.5, friction * j);
      this.applyImpulse(_tmp2.copy(vt).multiplyScalar(-jt), cp);
    }
    return -vn;
  }

  _contactImpulse(p, n, restitution, friction) {
    const vp = this.velAt(p, _vp);
    const vn = vp.dot(n);
    if (vn >= 0) return 0;
    _r.subVectors(p, this.pos);
    _tmp.crossVectors(_r, n);
    this._Iinv(_tmp, _tmp);
    _tmp.cross(_r);
    const k = this.invMass + n.dot(_tmp);
    const j = (-(1 + restitution) * vn) / k;
    const J = _tmp2.copy(n).multiplyScalar(j);
    this.applyImpulse(J, p);
    // friction
    const vp2 = this.velAt(p, _vp);
    const vt = vp2.addScaledVector(n, -vp2.dot(n));
    const vtl = vt.length();
    if (vtl > 1e-4) {
      vt.multiplyScalar(1 / vtl);
      _r.subVectors(p, this.pos);
      _tmp.crossVectors(_r, vt);
      this._Iinv(_tmp, _tmp);
      _tmp.cross(_r);
      const kt = this.invMass + vt.dot(_tmp);
      const jt = Math.min(vtl / kt, friction * j);
      this.applyImpulse(_tmp2.copy(vt).multiplyScalar(-jt), p);
    }
    return -vn;
  }

  addForceAt(F, p) {
    _force.add(F);
    _r.subVectors(p, this.pos);
    _torque.add(_tmp.crossVectors(_r, F));
  }

  /** One fixed physics step. inp: {throttle, brake, steer, hop(pressed), hopHeld, boost, handbrake, climb} */
  step(h, inp, energyRef) {
    if (this.flight) return this.stepFlight(h, inp, energyRef);
    if (this.flying) { this.flying = false; this.airTime = 0; this.lastAirVn = 0; this.angVel.set(0, 0, 0); }
    const env = this.env, tr = this.track;
    const q = this.quat;
    const fwd = _fwd.set(0, 0, -1).applyQuaternion(q);
    const right = _right.set(1, 0, 0).applyQuaternion(q);
    const up = _up.set(0, 1, 0).applyQuaternion(q);
    _force.set(0, -env.gravity * this.mass, 0);
    _torque.set(0, 0, 0);

    tr.project(this.pos.x, this.pos.y, this.pos.z, this.s, _proj);
    this.s = _proj.s; this.d = _proj.d; this.h = _proj.h;
    const fr = tr.frameAt(this.s, this.frame);
    tr.surface(this.s, this.d, _surf);
    const centerSurf = { pad: _surf.pad, current: _surf.current, ice: _surf.ice, puddle: _surf.puddle, sand: _surf.sand, grip: _surf.grip, exists: _surf.exists };

    const vF = this.vel.dot(fwd);
    this.fwdSpeed = vF;
    this.speed = this.vel.length();
    this.hopCooldown = Math.max(0, this.hopCooldown - h);

    // ---- steering (speed-sensitive, with countersteer help while drifting)
    // full lock at a crawl, easing down with speed but always more than the front tyres can use: the car
    // turns as hard as its grip allows for as long as the key is held
    let maxSteer = lerp(0.55, 0.13, clamp(Math.abs(vF) / 62, 0, 1));
    // once the car is sideways the wheels may turn further, so there is lock left to catch the slide with
    maxSteer = Math.max(maxSteer, Math.min(0.4, Math.abs(this.slipAngle || 0) * 1.2));
    let steerT = inp.steer * maxSteer;
    if (this.drifting) steerT = clamp(steerT * 0.8 + this.driftDir * maxSteer * 0.45, -0.6, 0.6);
    else if (this.sliding) steerT = inp.steer * Math.max(maxSteer, 0.42);
    this.steerAngle += (steerT - this.steerAngle) * Math.min(1, h * 10);
    this.steerInput = inp.steer;

    // ---- engine / brake forces
    const throttle = inp.throttle, brake = inp.brake;
    const power = 330000 * this.mods.powerMul;
    let drive = 0, brakeF = 0;
    if (inp.hold) {
      // parked / wrecked: brakes only, never reverse
      brakeF = 17000 * inp.hold;
    } else {
      if (brake > 0.05 && vF < 1.5) { if (vF > -15) drive = -brake * 6000; }
      else if (throttle > 0.02) drive = throttle * Math.min(11800, power / Math.max(Math.abs(vF), 1));
      if (brake > 0.05 && vF >= 1.5) brakeF = brake * 17000;
      if (throttle < 0.02 && brake < 0.05) brakeF = 450;
    }

    // ---- wheels
    let gc = 0, slipTotal = 0;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.lastContact = w.contact;
      w.contact = false;
      _mount.set(w.x, MOUNT_Y, w.z).applyQuaternion(q).add(this.pos);
      const wp = tr.project(_mount.x, _mount.y, _mount.z, this.s, _proj);
      tr.surface(wp.s, wp.d, _surf);
      w.steer = w.front ? this.steerAngle : 0;
      if (!_surf.exists) { w.comp = 0; w.prevComp = 0; w.load = 0; continue; }
      const wf = tr.frameAt(wp.s, this.wframe);
      const n = wf.n;
      const denom = -up.dot(n);
      if (denom > -0.25) { w.comp = 0; w.prevComp = 0; w.load = 0; continue; }
      const t = (_tmp.subVectors(wf.p, _mount).dot(n) + _surf.ramp) / denom;
      const dist = t - RADIUS;
      if (dist > REST || t < -0.6) { w.comp = 0; w.prevComp = 0; w.load = 0; continue; }
      let comp = Math.min(REST - dist, REST + 0.3);
      _cp.copy(_mount).addScaledVector(up, -t);
      const vp = this.velAt(_cp, _vp);
      // (capped, so a wheel meeting the edge of a heaved slab is a jolt, not a launch)
      const compVel = w.lastContact ? clamp((comp - w.prevComp) / h, -9, 9) : clamp(-vp.dot(n), -30, 30);
      let Fs = K_SPRING * comp + C_DAMP * compVel;
      if (comp > REST * 0.82) Fs += BUMP_K * (comp - REST * 0.82);
      Fs = Math.max(0, Fs);
      w.prevComp = comp; w.comp = comp; w.contact = true; w.load = Fs;
      gc++;
      this.addForceAt(_tmp.copy(n).multiplyScalar(Fs), _mount);

      // tire frame
      const st = w.steer;
      _wf.copy(fwd).multiplyScalar(Math.cos(st)).addScaledVector(right, Math.sin(st));
      _wf.addScaledVector(n, -_wf.dot(n)).normalize();
      _ws.crossVectors(_wf, n);
      const vLong = vp.dot(_wf), vLat = vp.dot(_ws);
      let grip = env.grip * _surf.grip * this.mods.grip;
      if (this.drifting) grip *= w.front ? 0.75 : 0.42;
      else if (this.sliding) grip *= w.front ? 1.0 : this.slideHB ? 0.25 : 0.64;
      // on grippy road the back holds a touch better than the front, so the nose washes out before the tail.
      // On snow, ice and sand it is the other way round: the tail steps out and the car skids
      const loose = clamp((0.95 - env.grip * _surf.grip) / 0.45, 0, 1);
      const mu = 1.42 * grip * (w.front ? 1 : lerp(1.07, 0.95, loose));
      const Fz = Math.min(Fs, 15000);
      const alpha = Math.atan2(vLat, Math.max(Math.abs(vLong), 3.5));
      let Fy = -tireCurve(alpha) * mu * Fz;
      if (this.speed < 2.5 && throttle < 0.05) Fy = clamp(-vLat * this.mass * 0.25 / h * 0.35, -mu * Fz, mu * Fz);
      let Fx = drive * (w.front ? 0.2 : 0.3);
      if (brakeF > 0) {
        const fb = Math.min(brakeF * 0.25, Math.abs(vLong) * this.mass * 0.25 / h * 0.5);
        Fx -= Math.sign(vLong) * fb;
      }
      if (!w.front) Fx += this.turbo > 0 ? 3500 : 0;
      // handbrake: rear wheels locked, dragging instead of driving
      if (!w.front && this.slideHB) Fx = -Math.sign(vLong) * Math.min(2200, Math.abs(vLong) * 400);
      if (_surf.sand) Fx -= Math.sign(vLong) * Math.min(650, Math.abs(vLong) * 130); // loose sand drags at the wheels
      const Fmax = mu * Fz * 1.05;
      if (Math.abs(Fy) > Fmax) Fy = Math.sign(Fy) * Fmax;
      const remain = Math.sqrt(Math.max(0, Fmax * Fmax - Fy * Fy));
      if (Math.abs(Fx) > remain) Fx = Math.sign(Fx) * remain;
      // the tyres push just below the centre of mass: the car leans in a hard turn but cannot roll over
      _tmp.copy(_cp).addScaledVector(up, Math.max(0.32, _tmp2.subVectors(this.pos, _cp).dot(up) - COG_LEVER));
      this.addForceAt(_tmp2.copy(_wf).multiplyScalar(Fx).addScaledVector(_ws, Fy), _tmp);
      w.slip = Math.max(0, Math.abs(vLat) - 1.5);
      slipTotal += w.slip;
      w.spinVel = vLong / RADIUS;
    }
    for (const w of this.wheels) {
      if (!w.contact) w.spinVel = lerp(w.spinVel || 0, throttle * 60, h * 2);
      w.spin += (w.spinVel || 0) * h;
    }
    this.slipAmount = slipTotal / 4 + (this.drifting || this.sliding ? 3 : 0);
    const wasGrounded = this.grounded;
    this.groundedCount = gc;
    this.grounded = gc >= 2;

    // ---- aero, rolling, downforce
    const dragK = 0.78 * env.drag;
    _force.addScaledVector(this.vel, -dragK * this.speed);
    if (this.grounded) {
      _force.addScaledVector(this.vel, -28);
      _force.addScaledVector(up, -2.5 * vF * vF * (env.gravity < 10 ? 0.5 : 1));
    }
    if (env.drag > 1.5) this.angVel.multiplyScalar(1 - h * 1.5);

    // ---- boost
    const canBoost = energyRef.value > 0 || this.mods.infiniteBoost;
    this.boosting = false;
    if (inp.boost && canBoost && (this.grounded || env.thrusters || env.swim)) {
      const bf = (this.grounded ? 7600 : env.thrusters ? 9500 : 6500) * env.boost;
      _force.addScaledVector(fwd, bf);
      if (!this.mods.infiniteBoost) energyRef.value = Math.max(0, energyRef.value - 20 * h);
      this.boosting = true;
    }
    // boost pads & mini-turbo
    if (centerSurf.pad && centerSurf.pad !== this.lastPad && this.h < 2) {
      this.lastPad = centerSurf.pad; this.padTimer = 1.1; this.emit('pad');
    }
    if (this.padTimer > 0) { this.padTimer -= h; _force.addScaledVector(fwd, 15000 * clamp(this.padTimer, 0, 1)); }
    if (this.turbo > 0) { this.turbo -= h; _force.addScaledVector(fwd, 5200 + 2600 * this.turboLevel); }
    // underwater currents
    if (centerSurf.current) _force.addScaledVector(fr.b, centerSurf.current * this.mass * 0.55);
    this.surfaceIce = centerSurf.ice; this.surfacePuddle = centerSurf.puddle; this.surfaceSand = !!centerSurf.sand && this.grounded;

    // bouncers
    if (this.h < 2.2) {
      const list = tr.featuresNear(this.s);
      for (const f of list) {
        if (f.type !== 'bouncer' || f === this.lastBouncer) continue;
        if (Math.abs(f.s - this.s) < f.r && Math.abs(f.d - this.d) < f.r) {
          this.lastBouncer = f;
          const vn = this.vel.dot(fr.n);
          this.vel.addScaledVector(fr.n, Math.max(0, (env.swim ? 13 : 16) - vn));
          this.emit('bounce', { feature: f });
        }
      }
    }

    // ---- hop & drift
    if (inp.hop && this.grounded && this.hopCooldown <= 0) {
      this.vel.addScaledVector(up, env.hop);
      this.hopCooldown = 0.4;
      // any hop at speed can turn into a drift if SPACE stays held and the player steers
      this.hopForDrift = vF > 12;
      this.hopAirborne = true;
      this.emit('hop');
    }
    // the drift begins when the hop lands with SPACE still held and the wheel turned
    const assist = this.mods.driftAssist !== false;
    if (assist && !this.drifting && !this.sliding && this.grounded && !this.hopAirborne && inp.hopHeld && this.hopForDrift && Math.abs(inp.steer) > 0.25 && vF > 12) {
      this.drifting = true; this.driftDir = Math.sign(inp.steer); this.driftCharge = 0; this.driftTime = 0;
      this.emit('driftStart');
    }
    // body slip angle: + when the car travels to the right of where it points
    const slip = this.speed > 4 ? Math.atan2(this.vel.dot(right), Math.max(0.1, this.vel.dot(fwd))) : 0;
    this.slipAngle = slip;
    if (this.drifting) {
      this.driftTime += h;
      const into = clamp(inp.steer * this.driftDir, -1, 1); // +1 tighten, -1 widen
      if (this.grounded) {
        this.driftCharge += h * (0.75 + 0.55 * Math.max(0, into));
        // arcade drift: carve the velocity along an arc whose radius the player controls
        const turnRate = -this.driftDir * (0.38 + 0.32 * into) * clamp(this.speed / 30, 0.5, 1.25);
        const spd = this.vel.length();
        _wq.setFromAxisAngle(up, turnRate * h);
        this.vel.applyQuaternion(_wq).setLength(spd * (1 - 0.06 * h));
        // hold a stylish slip angle with a PD controller on yaw
        const slipT = -this.driftDir * (0.36 + 0.12 * into);
        const dSlip = (slip - (this._prevSlip ?? slip)) / h;
        _torque.addScaledVector(up, (slipT - slip) * 30000 - dSlip * 9000);
      }
      if (!inp.hopHeld || vF < 9 || (!this.grounded && this.airTime > 1.2) || Math.abs(slip) > 1.2) {
        this.drifting = false; this.hopForDrift = false;
        const lvl = this.driftCharge > 3.4 ? 3 : this.driftCharge > 2.0 ? 2 : this.driftCharge > 0.9 ? 1 : 0;
        if (lvl > 0) { this.turbo = 0.35 + lvl * 0.3; this.turboLevel = lvl; this.emit('driftBoost', { level: lvl }); }
        else this.emit('driftEnd');
      }
    }
    // ---- manual slide: handbrake (or SPACE after a hop with Drift Assist off); you hold the angle yourself
    const hb = !!inp.handbrake || (!assist && inp.hopHeld && this.hopForDrift && !this.hopAirborne);
    this.slideHB = hb && this.grounded;
    if (!this.sliding && !this.drifting && this.grounded && hb && vF > 9) {
      this.sliding = true; this.slideTime = 0; this.driftCharge = 0;
      this.emit('driftStart');
    }
    if (this.sliding) {
      this.slideTime += h;
      if (this.slideHB) this.hbReleased = 0; else this.hbReleased = (this.hbReleased || 0) + h;
      const a = Math.abs(slip);
      if (this.grounded && a > 0.17) this.driftCharge += h * (0.5 + Math.min(a, 0.9) * 1.1);
      if (this.grounded) {
        // the player steers the drift ANGLE: steering into the slide opens it, counter-steer closes it,
        // a centred wheel holds it. Where the car goes is still down to the tyres and the throttle.
        const dSlip = (slip - (this._prevSlip ?? slip)) / h;
        const cmd = -inp.steer * (this.slideHB ? 1.6 : 1.1);
        let tq = (cmd - dSlip) * 14000;
        if (a > 1.0) tq -= Math.sign(slip) * (a - 1.0) * 30000; // soft stop past ~57 degrees
        _torque.addScaledVector(up, clamp(tq, -26000, 26000));
      }
      const holding = hb || this.hbReleased < 0.4 || (a > 0.1 && throttle > 0.2);
      if (!holding || vF < 6 || a > 1.7 || (!this.grounded && this.airTime > 0.8)) {
        this.sliding = false; this.slideHB = false; this.hopForDrift = false;
        const lvl = this.driftCharge > 3.4 ? 3 : this.driftCharge > 2.0 ? 2 : this.driftCharge > 0.9 ? 1 : 0;
        if (lvl > 0 && a < 1.2) { this.turbo = 0.35 + lvl * 0.3; this.turboLevel = lvl; this.emit('driftBoost', { level: lvl }); }
        else this.emit('driftEnd');
      }
    }
    if (!inp.hopHeld && this.grounded && this.hopCooldown <= 0.2) this.hopForDrift = false;

    this._prevSlip = slip;

    // ---- rollover assist: a car that has started to go over is carried all the way round onto its wheels,
    // instead of ending up on its side or its roof
    const rollRate = this.angVel.dot(fwd);
    const phi = Math.atan2(-right.dot(fr.n), up.dot(fr.n)); // roll away from upright, + to the right
    if (!this.rolling) {
      const a = Math.abs(phi);
      // past about 55 degrees and still going, or simply lying on a side or the roof
      if ((a > 0.95 && rollRate * Math.sign(phi) > 0.5) || a > 1.45) {
        this.rolling = a > Math.PI - 0.25 && Math.abs(rollRate) > 0.5 ? Math.sign(rollRate) : Math.sign(phi) || 1;
        this.rollT = 0; this.rollAcc = a;
        // far enough off the ground for the roof to come round
        const vn = this.vel.dot(fr.n);
        if (this.h < 1.8 && vn < 5.5) this.vel.addScaledVector(fr.n, 5.5 - vn);
        this.drifting = false; this.sliding = false; this.slideHB = false; this.hopForDrift = false;
        this.emit('rollStart');
      }
    } else {
      this.rollT += h; this.rollAcc += rollRate * this.rolling * h;
      const round = up.dot(fr.n) > 0.86 && this.rollAcc > 3.6; // most of the way round and nearly upright again
      if (round || this.rollT > 2.4) {
        this.rolling = 0;
        this.angVel.addScaledVector(fwd, -rollRate * 0.8); // stop turning; the springs and the levelling do the rest
        this.emit('rolled', { clean: round });
      } else {
        // hold a steady roll, and keep the body clear of the ground while the roof is underneath
        this.angVel.addScaledVector(fwd, (this.rolling * 7 - rollRate) * Math.min(1, h * 12));
        if (this.h < 1.25) this.vel.addScaledVector(fr.n, (1.25 - this.h) * 60 * h);
      }
      this.flipTimer = 0;
    }

    // ---- air control / thrusters / swimming
    this.thrusting = false; this.swimming = false;
    if (!this.grounded) {
      this.airTime += h;
      const vn = this.vel.dot(fr.n);
      this.lastAirVn = Math.min(this.lastAirVn, vn);
      const ac = env.thrusters ? 1.6 : env.swim ? 1.3 : 1.0;
      _torque.addScaledVector(right, -(throttle - brake) * 1500 * ac);
      _torque.addScaledVector(up, -inp.steer * 1200 * ac);
      // auto-level toward the road normal so landings stay fun; harder when lying on a side or the roof
      _tmp.crossVectors(up, fr.n);
      _tmp2.copy(this.angVel);
      if (this.rolling) {
        // the rollover assist owns the roll: level and damp only pitch and yaw
        _tmp.addScaledVector(fwd, -_tmp.dot(fwd)); _tmp2.addScaledVector(fwd, -_tmp2.dot(fwd));
        _torque.addScaledVector(_tmp, 9500);
      } else {
        const tipped = up.dot(fr.n) < 0.6 && this.speed < 14 ? 3.2 : 1;
        _torque.addScaledVector(_tmp, 9500 * tipped);
        // a ramp taken with one side of the car starts a roll: kill it while it is still small
        _torque.addScaledVector(fwd, -rollRate * 2600);
      }
      _torque.addScaledVector(_tmp2, -1500);
      if (env.thrusters && inp.hopHeld && this.airTime > 0.15 && (energyRef.value > 0 || this.mods.infiniteBoost)) {
        _force.addScaledVector(fr.n, this.mass * env.gravity * 1.5);
        if (!this.mods.infiniteBoost) energyRef.value = Math.max(0, energyRef.value - 12 * h);
        this.thrusting = true;
      }
      if (env.swim) {
        this.swimming = true;
        _force.addScaledVector(fwd, drive * 0.75);
        if (inp.hopHeld) { _force.y += this.mass * 11; this.thrusting = true; }
        if (this.h > 15) _force.addScaledVector(fr.n, -(this.h - 15) * this.mass * 2.5);
      }
    } else {
      if (!wasGrounded && this.airTime > 0.3) this.emit('land', { impact: -this.lastAirVn, air: this.airTime });
      if (this.hopCooldown < 0.3) this.hopAirborne = false;
      this.airTime = 0; this.lastAirVn = 0;
      // keep the body square to the road: a self-righting moment and roll/pitch damping
      if (!this.rolling) {
        _tmp.crossVectors(up, fr.n);
        _torque.addScaledVector(_tmp, 7500);
        _tmp2.copy(this.angVel).addScaledVector(up, -this.angVel.dot(up));
        _torque.addScaledVector(_tmp2, -1300);
      }
      if (!this.drifting && !this.sliding) {
        const yawRate = this.angVel.dot(up);
        _torque.addScaledVector(up, -yawRate * 500 * (1 - Math.abs(inp.steer) * 0.6));
        // anti-spin: swing the nose back toward the direction of travel. On grippy road it steps in early;
        // on snow, ice and sand it lets the car hang out sideways much further before it catches it
        const g = clamp(env.grip * (centerSurf.grip ?? 1), 0.15, 1);
        const ex = Math.abs(slip) - (0.24 + (1 - g) * 0.55);
        if (ex > 0 && vF > 6) _torque.addScaledVector(up, -Math.sign(slip) * Math.min(ex, 0.8) * 20000 * (0.35 + 0.65 * g));
      }
    }

    // ---- integrate
    this.vel.addScaledVector(_force, this.invMass * h);
    this.angVel.add(this._Iinv(_torque, _tmp).multiplyScalar(h));
    this.angVel.multiplyScalar(1 - h * 0.25);
    this.pos.addScaledVector(this.vel, h);
    const w = this.angVel;
    _wq.set(w.x * h * 0.5, w.y * h * 0.5, w.z * h * 0.5, 0).multiply(this.quat);
    this.quat.x += _wq.x; this.quat.y += _wq.y; this.quat.z += _wq.z; this.quat.w += _wq.w;
    this.quat.normalize();

    // ---- body vs road surface + barrier walls (impulses)
    tr.project(this.pos.x, this.pos.y, this.pos.z, this.s, _proj);
    this.s = _proj.s; this.d = _proj.d; this.h = _proj.h;
    const wInfo = tr.frameAt(this.s, this.frame);
    const hw = wInfo.w / 2;
    let wallHit = 0;
    const rotPt = (lp, out) => out.set(lp[0], lp[1], lp[2]).applyQuaternion(this.quat).add(this.pos);
    for (let i = 0; i < BODY_PTS.length; i++) {
      rotPt(BODY_PTS[i], _cp);
      const pp = tr.project(_cp.x, _cp.y, _cp.z, this.s, _proj);
      tr.surface(pp.s, pp.d, _surf);
      if (!_surf.exists) continue;
      const pen = pp.h - _surf.ramp;
      if (pen < 0 && pen > -2.5) {
        const f2 = tr.frameAt(pp.s, this.wframe);
        this._contactImpulse(_cp, f2.n, 0.12, 0.3);
        this.pos.addScaledVector(f2.n, -pen * 0.7);
      }
    }
    const gapHere = tr.isGap(this.s);
    if (!gapHere) {
      const hasWall = !this.voidEdges || this.h < this.wallHeight;
      if (hasWall) {
        for (let i = 0; i < WALL_PTS.length; i++) {
          rotPt(WALL_PTS[i], _cp);
          const pp = tr.project(_cp.x, _cp.y, _cp.z, this.s, _proj);
          const lim = pp.w / 2;
          if (Math.abs(pp.d) > lim) {
            const f2 = tr.frameAt(pp.s, this.wframe);
            const nIn = _tmp2.copy(f2.b).multiplyScalar(-Math.sign(pp.d)).clone();
            // push at the height of the centre of mass: a barrier turns the car, it does not trip it
            _cp.addScaledVector(up, _tmp.subVectors(this.pos, _cp).dot(up));
            const imp = this._contactImpulse(_cp, nIn, 0.22, 0.12);
            wallHit = Math.max(wallHit, imp);
            this.pos.addScaledVector(nIn, (Math.abs(pp.d) - lim) * 0.9);
          }
        }
      }
    }
    this.wallScrape = wallHit > 0.2 ? Math.min(1, this.speed / 40) : this.wallScrape * 0.9;
    if (wallHit > 3.5) { this.emit('wall', { intensity: wallHit }); if (wallHit > 7 && (this.drifting || this.sliding)) { this.drifting = false; this.sliding = false; this.slideHB = false; this.hopForDrift = false; this.emit('driftEnd'); } }
    void hw;

    // ---- failure states
    // (into a gorge the car falls a long way before it counts; through lake ice it counts at once)
    const inGap = env.lava == null && tr.isGap(this.s);
    if (this.h < (inGap ? -24 : env.lava ?? env.sink ?? -28)) this.emit('fell', { lava: env.lava != null, ice: !inGap && env.sink != null, gap: inGap });
    const upDot = up.dot(wInfo.n);
    if (upDot < 0.1 && this.speed < 7) { this.flipTimer += h; if (this.flipTimer > 1.4) { this.flipTimer = 0; this.emit('flipped'); } }
    else this.flipTimer = 0;

    // ---- acceleration (for camera g-forces) and drivetrain sim (audio)
    _tmp.subVectors(this.vel, this._prevVel).divideScalar(h);
    _qInv.copy(this.quat).invert();
    _tmp.applyQuaternion(_qInv);
    this.accelLocal.lerp(_tmp, Math.min(1, h * 8));
    this._prevVel.copy(this.vel);

    const sp = Math.abs(vF);
    if (this.gear < 6 && sp > GEAR_TOP[this.gear] * 0.96 && throttle > 0.1) { this.gear++; this.shiftTimer = 0.18; this.emit('shift', { up: true }); }
    else if (this.gear > 1 && sp < GEAR_TOP[this.gear - 1] * 0.72) { this.gear--; this.emit('shift', { up: false }); }
    const lo = this.gear > 1 ? GEAR_TOP[this.gear - 1] * 0.55 : 0;
    let rpmT = 1000 + clamp((sp - lo) / (GEAR_TOP[this.gear] - lo), 0, 1.05) * 6800;
    if (!this.grounded || this.drifting || this.sliding) rpmT = lerp(rpmT, 1200 + throttle * 6800, 0.5);
    if (this.shiftTimer > 0) { this.shiftTimer -= h; rpmT *= 0.82; }
    this.rpm += (rpmT - this.rpm) * Math.min(1, h * 9);
    this.throttle = throttle;
  }

  /**
   * Free flight for the realms with no road (space, sea). The car flies inside the corridor that
   * track.tube() describes, and it is flown like a hovercraft down a pipe: steering moves it sideways across
   * the corridor and climb moves it up or down, both directly and at once, while the corridor carries it
   * round the bends. Let go and it stops drifting. A 'hard' corridor bounces the car off its edge
   * (asteroids); a 'soft' one pushes it back in, and its current only carries the car while it stays inside.
   */
  stepFlight(h, inp, energyRef) {
    const fl = this.flight, tr = this.track, env = this.env;
    tr.project(this.pos.x, this.pos.y, this.pos.z, this.s, _proj);
    this.s = _proj.s; this.d = _proj.d; this.h = _proj.h;
    const fr = tr.frameAt(this.s, this.frame);
    const n = fr.n, t = fr.t;
    const hd = this.heading || (this.heading = new THREE.Vector3());
    if (!this.flying) {
      this.flying = true;
      this.angVel.set(0, 0, 0);
      this.drifting = false; this.sliding = false; this.slideHB = false; this.hopForDrift = false; this.turbo = 0;
      this.bank = 0; this.wallScrape = 0;
      for (const w of this.wheels) { w.contact = false; w.lastContact = false; w.comp = 0; w.prevComp = 0; w.load = 0; w.slip = 0; }
    }
    const speed = this.vel.length();

    // where in the corridor: r < 1 inside, 1 on the edge
    const tb = tr.tube(this.s, _tube) || _tubeOpen;
    let dd = this.d / tb.rd, hh = (this.h - tb.c) / tb.rh;
    let r = Math.hypot(dd, hh);

    // speed along the corridor, across it and up it
    let vT = this.vel.dot(t), vB = this.vel.dot(fr.b), vN = this.vel.dot(n);
    // thrust, boost and the drag of whatever the car is flying through
    const throttle = inp.throttle, brake = inp.brake;
    let aF = inp.hold ? -clamp(vT * 0.5, -1, 1) * fl.brake * inp.hold : throttle * fl.accel - brake * fl.brake * (vT > 3 ? 1 : 0.3);
    this.boosting = false;
    if (inp.boost && !inp.hold && (energyRef.value > 0 || this.mods.infiniteBoost)) {
      aF += fl.boost * env.boost;
      if (!this.mods.infiniteBoost) energyRef.value = Math.max(0, energyRef.value - 20 * h);
      this.boosting = true;
    }
    if (this.padTimer > 0) { this.padTimer -= h; aF += 16 * clamp(this.padTimer, 0, 1); }
    // something ahead is pulling (mods.pull 0..1): the car is dragged forward and toward the middle, and
    // the controls count for less and less
    const pull = clamp(this.mods.pull || 0, 0, 1), free = 1 - pull * pull;
    aF += pull * pull * 70;
    // a current carries the car along, but only inside the stream
    const rel = vT - fl.current * clamp(2.2 - r * 1.2, 0, 1);
    aF -= fl.drag * rel * Math.abs(rel) + fl.lin * rel;
    vT += aF * h;
    // Steering and climb each ask for a speed across the corridor, and get it within a fraction of a second.
    // Close to the edge, a push that is heading for it is eased off, so holding a key a moment too long is a
    // brush against the wall rather than a crash.
    const floor = fl.wall === 'hard' ? 0.45 : 0.12;
    const ease = (want, where) => (r > 0.75 && want * where > 0 ? want * clamp((1.02 - r) / 0.27, floor, 1) : want);
    const climb = inp.hold ? 0 : clamp(inp.climb || 0, -1, 1);
    vB += (ease(inp.hold ? 0 : inp.steer * fl.strafe, dd) * free - this.d * pull * 1.6 - vB) * Math.min(1, fl.grip * h);
    vN += (ease(climb * fl.climb, hh) * free - (this.h - tb.c) * pull * 1.6 - vN) * Math.min(1, fl.vResp * h);
    this.vel.copy(t).multiplyScalar(vT).addScaledVector(fr.b, vB).addScaledVector(n, vN);
    this.pos.addScaledVector(this.vel, h);
    // the nose points where the car is going
    hd.copy(t).multiplyScalar(Math.max(Math.abs(vT), 14)).addScaledVector(fr.b, vB).normalize();
    const side = _right.crossVectors(hd, n).normalize();
    const off = Math.atan2(vB, Math.max(Math.abs(vT), 14));
    const vF = vT, vS = 0;

    // ---- the corridor's edge
    tr.project(this.pos.x, this.pos.y, this.pos.z, this.s, _proj);
    this.s = _proj.s; this.d = _proj.d; this.h = _proj.h;
    const f2 = tr.frameAt(this.s, this.wframe);
    dd = this.d / tb.rd; hh = (this.h - tb.c) / tb.rh;
    r = Math.hypot(dd, hh);
    this.tubeR = r;
    let scrape = 0;
    if (r > 1) {
      const gx = dd / tb.rd, gy = hh / tb.rh, gl = Math.hypot(gx, gy) || 1;
      const out = _tmp.copy(f2.b).multiplyScalar(gx / gl).addScaledVector(f2.n, gy / gl);
      const past = ((r - 1) * r) / gl; // metres beyond the edge
      const vOut = this.vel.dot(out);
      if (fl.wall === 'hard') {
        this.pos.addScaledVector(out, -past);
        if (vOut > 0) {
          this.vel.addScaledVector(out, -vOut * 1.3);
          this.vel.multiplyScalar(1 - Math.min(0.12, vOut * 0.012));
          if (vOut > 2.5) this.emit('tube', { intensity: vOut, x: this.pos.x + out.x * 1.4, y: this.pos.y + out.y * 1.4, z: this.pos.z + out.z * 1.4 });
        }
        scrape = Math.min(1, speed / 40);
      } else {
        // a soft edge: the further out, the harder the push back
        this.vel.addScaledVector(out, -(34 * past + 5 * Math.max(0, vOut)) * h);
        if (r > 1.4) this.pos.addScaledVector(out, -((r - 1.4) * r) / gl);
      }
    }
    this.wallScrape = scrape > 0 ? scrape : this.wallScrape * 0.9;

    // ---- attitude: bank into turns, nose up in a climb
    this.bank += (clamp(inp.steer * 0.42 + off * 0.5, -0.7, 0.7) - this.bank) * Math.min(1, h * 6);
    const pitch = Math.atan2(vN, Math.max(Math.abs(vF), 12)) * 0.85;
    const fw = _fwd.copy(hd).multiplyScalar(Math.cos(pitch)).addScaledVector(n, Math.sin(pitch));
    const upT = _up.copy(n).multiplyScalar(Math.cos(this.bank)).addScaledVector(side, Math.sin(this.bank));
    const rt = _ws.crossVectors(fw, upT).normalize();
    upT.crossVectors(rt, fw);
    _mat.makeBasis(rt, upT, _tmp2.copy(fw).negate());
    _wq.setFromRotationMatrix(_mat);
    this.quat.slerp(_wq, Math.min(1, h * 14));
    this.angVel.set(0, 0, 0);

    // ---- bookkeeping shared with the rest of the game
    this.speed = this.vel.length(); this.fwdSpeed = vF;
    this.grounded = false; this.groundedCount = 0; this.airTime = 0; this.lastAirVn = 0;
    this.steerInput = inp.steer; this.steerAngle += (inp.steer * 0.3 - this.steerAngle) * Math.min(1, h * 10);
    this.slipAngle = this.speed > 4 ? Math.atan2(vS, Math.max(0.1, vF)) : 0; this._prevSlip = this.slipAngle;
    this.slipAmount = 0;
    this.thrusting = this.boosting || Math.abs(climb) > 0.1 || throttle > 0.1;
    this.swimming = !!env.swim;
    this.climbInput = climb;
    this.surfaceIce = false; this.surfacePuddle = false; this.surfaceSand = false;
    for (const w of this.wheels) { w.spinVel = lerp(w.spinVel || 0, 0, h * 2); w.spin += w.spinVel * h; w.steer = w.front ? this.steerAngle : 0; }
    _tmp.subVectors(this.vel, this._prevVel).divideScalar(h);
    _qInv.copy(this.quat).invert();
    _tmp.applyQuaternion(_qInv);
    this.accelLocal.lerp(_tmp, Math.min(1, h * 8));
    this._prevVel.copy(this.vel);
    const rpmT = 1400 + throttle * 2600 + clamp(Math.abs(vF) / 80, 0, 1) * 3400 + (this.boosting ? 900 : 0);
    this.rpm += (rpmT - this.rpm) * Math.min(1, h * 5);
    this.gear = clamp(1 + Math.floor(Math.abs(vF) / 16), 1, 6);
    this.throttle = throttle;
  }

  /** Any kind of drift: assisted (hop) or manual (handbrake / power slide). */
  get anyDrift() { return this.drifting || this.sliding; }

  /** External knock (entities). dir: world direction, dv: velocity change, spin: yaw kick. */
  knock(dir, dv, speedKeep = 0.7, spin = 0) {
    const vF = this.vel.dot(_fwd.set(0, 0, -1).applyQuaternion(this.quat));
    const fwd = _fwd;
    this.vel.addScaledVector(fwd, -vF * (1 - speedKeep));
    this.vel.addScaledVector(dir, dv);
    this.angVel.addScaledVector(_up.set(0, 1, 0).applyQuaternion(this.quat), spin);
  }
}
