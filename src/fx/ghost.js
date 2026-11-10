// The ghost of your best story run: a hologram of the Kestrel that drives your best pace.
// Every run is a fresh road, so the ghost is not stored in world coordinates: it is stored along the road,
// as (distance s, lateral d, height h) every DT seconds of run time, and replayed on whatever road this run
// has. It shows where you were at this moment of your best run: ahead of it or behind it, and by how much.
import * as THREE from 'three';

const KEY = 'riftline.ghost.v1';
const DT = 0.2;
const _p = new THREE.Vector3(), _p2 = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion();

const vert = /* glsl */`
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal); vV = -mv.xyz; vY = position.y + position.z * 0.15;
    gl_Position = projectionMatrix * mv;
  }`;
const frag = /* glsl */`
  uniform vec3 uCol; uniform float uA, uTime;
  varying vec3 vN; varying vec3 vV; varying float vY;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    float scan = 0.6 + 0.4 * sin(vY * 46.0 - uTime * 7.0);
    float flick = 0.92 + 0.08 * sin(uTime * 31.0);
    gl_FragColor = vec4(uCol * (0.22 + f * 1.5) * scan * flick, (0.12 + f * 0.7) * uA);
  }`;

export class Ghost {
  /** source: the car's exterior group, cloned into a hologram. skip: meshes to leave out (the underglow). */
  constructor(scene, source, skip = []) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(0.55, 1.5, 2.1) }, uA: { value: 0 }, uTime: { value: 0 } },
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const skipGeo = new Set(skip.map((m) => m.geometry));
    this.obj = source.clone(true);
    const drop = [];
    this.obj.traverse((o) => {
      if (!o.isMesh) return;
      if (skipGeo.has(o.geometry)) { drop.push(o); return; }
      o.material = this.mat; o.castShadow = false; o.receiveShadow = false;
    });
    for (const o of drop) o.removeFromParent();
    this.obj.visible = false;
    this.obj.matrixAutoUpdate = true;
    scene.add(this.obj);
    this.best = this.load();
    this.rec = null;
    this.a = 0;
  }

  load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (!raw || !raw.s) return null;
      // s is stored as deltas (decimetres), d and h in centimetres
      const n = raw.s.length, s = new Float32Array(n), d = new Float32Array(n), h = new Float32Array(n);
      let acc = 0;
      for (let i = 0; i < n; i++) { acc += raw.s[i]; s[i] = acc / 10; d[i] = raw.d[i] / 100; h[i] = raw.h[i] / 100; }
      return { ...raw, s, d, h, n };
    } catch (e) { return null; }
  }

  get hasBest() { return !!this.best; }

  /** Start recording a new run (and reset playback). */
  start() { this.rec = { s: [], d: [], h: [], lastS: 0 }; this.next = 0; this.a = 0; }
  stopRecording() { this.rec = null; }

  record(t, car) {
    const r = this.rec;
    if (!r) return;
    while (t >= this.next) {
      const s = Math.round(car.s * 10);
      r.s.push(s - r.lastS); r.lastS = s;
      r.d.push(Math.round(car.d * 100)); r.h.push(Math.round(car.h * 100));
      this.next += DT;
    }
  }

  /** The run is over: keep it if it beat the best. A finished story beats any unfinished one; faster beats slower. */
  finish(run, completed) {
    const r = this.rec;
    this.rec = null;
    if (!r || r.s.length < 25) return false;
    const val = completed ? 1e7 - run.time : run.dist;
    if (this.best && this.best.val >= val) return false;
    const data = { val, dist: run.dist, time: run.time, completed, s: r.s, d: r.d, h: r.h };
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { return false; }
    this.best = this.load();
    return true;
  }

  sample(t, out) {
    const b = this.best;
    const x = t / DT, i = Math.floor(x);
    if (!b || i < 0 || i + 1 >= b.n) return null;
    const f = x - i;
    out.s = b.s[i] + (b.s[i + 1] - b.s[i]) * f;
    out.d = b.d[i] + (b.d[i + 1] - b.d[i]) * f;
    out.h = b.h[i] + (b.h[i + 1] - b.h[i]) * f;
    return out;
  }

  /**
   * Place the ghost for run time t. Returns the lead in metres (car ahead of the ghost > 0), or null when
   * there is no ghost for this moment (none saved, or the best run ended earlier than this).
   */
  update(dt, time, t, track, car, on) {
    this.mat.uniforms.uTime.value = time;
    const g = on ? this.sample(t, this._g || (this._g = {})) : null;
    if (!g) { this.obj.visible = false; this.a = 0; return null; }
    const lead = car.s - g.s;
    // only drawn where the road exists (it is generated ahead and trimmed behind the car)
    if (g.s < track.sMin() + 5 || g.s < car.s - 300 || g.s > car.s + 900) { this.obj.visible = false; return lead; }
    const g2 = this.sample(t + 0.25, this._g2 || (this._g2 = {})) || g;
    const frame = this._fr || (this._fr = { p: new THREE.Vector3(), t: new THREE.Vector3(), n: new THREE.Vector3(), b: new THREE.Vector3() });
    track.pointAt(g.s, g.d, g.h, _p);
    track.pointAt(Math.max(g2.s, g.s + 0.01), g2.d, g2.h, _p2);
    track.frameAt(g.s, frame);
    _f.subVectors(_p2, _p);
    if (_f.lengthSq() < 0.01) _f.copy(frame.t); else _f.normalize();
    _r.crossVectors(_f, frame.n).normalize();
    _u.crossVectors(_r, _f);
    _m.makeBasis(_r, _u, _f.negate());
    _q.setFromRotationMatrix(_m);
    if (!this.obj.visible) this.obj.quaternion.copy(_q); else this.obj.quaternion.slerp(_q, 1 - Math.exp(-dt * 10));
    this.obj.position.copy(_p);
    this.obj.visible = true;
    // fade in, and fade out where it overlaps the player's own car
    const dist = _p.distanceTo(car.pos);
    this.a = Math.min(1, this.a + dt * 1.5);
    this.mat.uniforms.uA.value = this.a * Math.min(1, Math.max(0, (dist - 3) / 8)) * 0.9;
    return lead;
  }

  hide() { this.obj.visible = false; }
}
