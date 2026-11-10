// Burst particles (sparks, dust, splashes, explosions) and physical debris chunks.
// Positions are stored in JS doubles and uploaded camera-relative so they stay precise far from the origin.
import * as THREE from 'three';

const VS = /* glsl */`
attribute float aSize;
attribute vec4 aColor;
uniform float uScale;
varying vec4 vColor;
void main() {
  vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 0.0, 220.0);
  gl_Position = projectionMatrix * mv;
}`;
const FS_GLOW = /* glsl */`
varying vec4 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor.rgb * a * a * vColor.a, 1.0);
}`;
const FS_SOFT = /* glsl */`
varying vec4 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.1, d);
  gl_FragColor = vec4(vColor.rgb, a * vColor.a);
}`;

class Pool {
  constructor(scene, max, additive) {
    this.max = max;
    this.n = 0;
    const F = (k) => new Float64Array(max * k);
    this.p = F(3); this.v = F(3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max); this.size1 = new Float32Array(max);
    this.col = new Float32Array(max * 3); this.a0 = new Float32Array(max);
    this.drag = new Float32Array(max); this.grav = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.aColor = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.aPos);
    this.geo.setAttribute('aSize', this.aSize);
    this.geo.setAttribute('aColor', this.aColor);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: VS, fragmentShader: additive ? FS_GLOW : FS_SOFT,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 19;
    this.points.layers.set(1);
    scene.add(this.points);
  }
  spawn(px, py, pz, vx, vy, vz, life, s0, s1, r, g, b, a, drag = 0.5, grav = 0) {
    let i = this.n;
    if (i >= this.max) { i = Math.floor(Math.random() * this.max); } else this.n++;
    this.p[i * 3] = px; this.p[i * 3 + 1] = py; this.p[i * 3 + 2] = pz;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.life[i] = life; this.maxLife[i] = life;
    this.size0[i] = s0; this.size1[i] = s1;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; this.a0[i] = a;
    this.drag[i] = drag; this.grav[i] = grav;
  }
  update(dt, cam) {
    const P = this.aPos.array, S = this.aSize.array, C = this.aColor.array;
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.p[i * 3 + k] = this.p[j * 3 + k]; this.v[i * 3 + k] = this.v[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; }
          this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.size0[i] = this.size0[j]; this.size1[i] = this.size1[j];
          this.a0[i] = this.a0[j]; this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
        }
        continue;
      }
      const dr = Math.exp(-this.drag[i] * dt);
      this.v[i * 3] *= dr; this.v[i * 3 + 1] = this.v[i * 3 + 1] * dr - this.grav[i] * dt; this.v[i * 3 + 2] *= dr;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      const t = 1 - this.life[i] / this.maxLife[i];
      P[i * 3] = this.p[i * 3] - cam.x; P[i * 3 + 1] = this.p[i * 3 + 1] - cam.y; P[i * 3 + 2] = this.p[i * 3 + 2] - cam.z;
      S[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      const fade = t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9;
      C[i * 4] = this.col[i * 3]; C[i * 4 + 1] = this.col[i * 3 + 1]; C[i * 4 + 2] = this.col[i * 3 + 2]; C[i * 4 + 3] = this.a0[i] * fade;
      i++;
    }
    this.points.position.copy(cam);
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = true; this.aSize.needsUpdate = true; this.aColor.needsUpdate = true;
  }
  clear() { this.n = 0; }
}

const _c = new THREE.Color();
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

export class FX {
  constructor(scene) {
    this.glow = new Pool(scene, 5000, true);
    this.soft = new Pool(scene, 3000, false);
    // debris chunks
    this.maxDebris = 220;
    this.debris = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), this.maxDebris);
    this.debris.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this.debrisData = [];
    for (let i = 0; i < this.maxDebris; i++) { this.debris.setColorAt(i, _c.set(0xffffff)); this.debrisData.push({ life: 0 }); }
    this.debris.count = this.maxDebris;
    scene.add(this.debris);
    this.dummy = new THREE.Object3D();
    this.di = 0;
  }
  setScale(renderer, camera) {
    const h = renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    const s = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.glow.mat.uniforms.uScale.value = s; this.soft.mat.uniforms.uScale.value = s;
  }

  sparks(p, dir, n = 20, color = 0xffb050, speed = 14, life = 0.5) {
    _c.set(color);
    for (let i = 0; i < n; i++) {
      this.glow.spawn(p.x, p.y, p.z, dir.x * speed + rnd(speed * 0.5), dir.y * speed + Math.random() * speed * 0.6, dir.z * speed + rnd(speed * 0.5),
        life * (0.5 + Math.random()), 0.12, 0.02, _c.r * 3, _c.g * 3, _c.b * 3, 1, 1.5, 18);
    }
  }
  burst(p, n, color, speed, life, size, opts = {}) {
    _c.set(color);
    const pool = opts.soft ? this.soft : this.glow;
    const k = opts.soft ? 1 : 2.5;
    for (let i = 0; i < n; i++) {
      const vx = rnd(1), vy = opts.up ? Math.random() : rnd(1), vz = rnd(1);
      const l = Math.hypot(vx, vy, vz) || 1;
      const sp = speed * (0.3 + Math.random() * 0.7);
      pool.spawn(p.x + rnd(opts.spread || 0), p.y + rnd(opts.spread || 0) * 0.5, p.z + rnd(opts.spread || 0),
        (vx / l) * sp, (vy / l) * sp, (vz / l) * sp, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.6), size * (opts.grow || 0.3),
        _c.r * k, _c.g * k, _c.b * k, opts.alpha ?? 1, opts.drag ?? 1.5, opts.grav ?? 0);
    }
  }
  dust(p, color = 0xb0a090, n = 12, size = 2.5, spread = 1.5) {
    this.burst(p, n, color, 3, 1.6, size, { soft: true, spread, grow: 2.2, alpha: 0.35, drag: 1.2, grav: -0.3, up: true });
  }
  explosion(p, scale = 1) {
    this.burst(p, 50 * scale, 0xffa040, 22 * scale, 0.8, 1.6 * scale, { grow: 0.1, spread: 1 });
    this.burst(p, 30 * scale, 0xffe0a0, 10 * scale, 0.35, 3 * scale, { grow: 0.2 });
    this.burst(p, 26 * scale, 0x2a2420, 6 * scale, 2.2, 4 * scale, { soft: true, grow: 2.5, alpha: 0.6, spread: 2, up: true, grav: -1.5 });
    this.sparks(p, new THREE.Vector3(0, 1, 0), 40 * scale, 0xffc070, 20 * scale, 0.9);
  }
  splash(p, color = 0xd0f0ff, n = 30) {
    this.burst(p, n, color, 9, 0.9, 0.4, { soft: true, grav: 14, up: true, alpha: 0.7, drag: 0.4, grow: 1.5 });
  }
  rift(p) {
    this.burst(p, 40, 0xc060ff, 6, 1.0, 0.6, { grow: 0.0, spread: 1.2 });
    this.burst(p, 30, 0x50e8ff, 3, 1.4, 0.3, { spread: 1.5, up: true, grav: -2 });
  }
  shardPickup(p) {
    this.burst(p, 14, 0x80f4ff, 7, 0.45, 0.35, { grow: 0 });
  }
  pickupRing(p, color) {
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      _c.set(color);
      this.glow.spawn(p.x, p.y, p.z, Math.cos(a) * 12, rnd(1), Math.sin(a) * 12, 0.6, 0.5, 0.1, _c.r * 3, _c.g * 3, _c.b * 3, 1, 2.5, 0);
    }
  }
  chunks(p, color, n = 10, speed = 8, size = 0.5, groundY = null) {
    _c.set(color);
    for (let k = 0; k < n; k++) {
      const i = this.di; this.di = (this.di + 1) % this.maxDebris;
      const d = this.debrisData[i];
      d.p = new THREE.Vector3(p.x + rnd(0.6), p.y + rnd(0.4), p.z + rnd(0.6));
      d.v = new THREE.Vector3(rnd(speed), Math.random() * speed * 0.9 + 2, rnd(speed));
      d.r = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      d.w = new THREE.Vector3(rnd(10), rnd(10), rnd(10));
      d.s = size * (0.4 + Math.random() * 0.8);
      d.life = 2.5 + Math.random();
      d.ground = groundY ?? p.y - 0.8;
      this.debris.setColorAt(i, _c);
    }
    this.debris.instanceColor.needsUpdate = true;
  }
  update(dt, cam, gravity = 16) {
    this.glow.update(dt, cam);
    this.soft.update(dt, cam);
    let any = false;
    for (let i = 0; i < this.maxDebris; i++) {
      const d = this.debrisData[i];
      if (d.life <= 0) { this.dummy.scale.setScalar(0); this.dummy.position.set(0, -1e4, 0); this.dummy.updateMatrix(); this.debris.setMatrixAt(i, this.dummy.matrix); continue; }
      any = true;
      d.life -= dt;
      d.v.y -= gravity * dt;
      d.p.addScaledVector(d.v, dt);
      if (d.p.y < d.ground) { d.p.y = d.ground; d.v.y *= -0.35; d.v.x *= 0.7; d.v.z *= 0.7; d.w.multiplyScalar(0.7); }
      d.r.addScaledVector(d.w, dt);
      this.dummy.position.copy(d.p);
      this.dummy.rotation.set(d.r.x, d.r.y, d.r.z);
      this.dummy.scale.setScalar(d.s * Math.min(1, d.life * 2));
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }
    if (any || this._wasAny) this.debris.instanceMatrix.needsUpdate = true;
    this._wasAny = any;
  }
  clear() {
    this.glow.clear(); this.soft.clear();
    for (const d of this.debrisData) d.life = 0;
  }
}
