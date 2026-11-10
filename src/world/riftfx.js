// Realm portals, the Meridian Engine gate, and the Unraveling (the collapse front chasing the player).
import * as THREE from 'three';
import { REALMS } from './realms.js';
import { makeFrame } from './track.js';
import { U } from './materials.js';

const NOISE_GLSL = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
`;

const MEMBRANE = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.time, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uOpen: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: NOISE_GLSL + `
    uniform vec3 uA, uB; uniform float uTime, uOpen; varying vec2 vUv;
    void main(){
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p);
      float a = atan(p.y, p.x);
      float sw = fbm(vec2(a * 2.0 + r * 4.0 - uTime * 1.2, r * 3.0 - uTime * 0.6));
      float sw2 = fbm(vec2(a * 3.0 - r * 6.0 + uTime * 0.8, r * 5.0 + uTime));
      vec3 col = mix(uA, uB, smoothstep(0.3, 0.75, sw));
      float core = smoothstep(0.55, 0.0, r);
      col += vec3(1.0) * core * 0.6 * (0.6 + 0.4 * sin(uTime * 3.0));
      float rim = smoothstep(0.75, 1.0, r);
      col *= 1.2 + sw2 * 1.6 + rim * 2.0;
      float alpha = (0.55 + 0.35 * sw2) * smoothstep(1.0, 0.92, r) * uOpen;
      gl_FragColor = vec4(col, alpha);
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
});

// The hole the fold tore in the sky: a black disc ringed with light, the wreckage of orbit spiralling into it.
const BLACKHOLE = () => new THREE.ShaderMaterial({
  uniforms: { uTime: U.time },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: NOISE_GLSL + `
    uniform float uTime; varying vec2 vUv;
    void main(){
      vec2 p = vUv * 2.0 - 1.0;
      float r = length(p), a = atan(p.y, p.x);
      // a wide black heart, a thin ring of light round it, and dim streaks of wreckage spiralling in.
      // Opaque all the way across, so nothing beyond it shows.
      float hole = smoothstep(0.5, 0.47, r);
      float ring = exp(-pow((r - 0.525) / 0.011, 2.0));
      float sw = fbm(vec2(a * 3.0 + 4.5 / (r + 0.12) - uTime * 1.7, r * 9.0 - uTime * 0.7));
      float disc = smoothstep(0.53, 0.6, r) * smoothstep(1.0, 0.66, r);
      vec3 hot = mix(vec3(2.0, 0.8, 0.18), vec3(0.5, 0.8, 1.9), smoothstep(0.55, 0.98, r));
      vec3 col = (hot * disc * (0.05 + 0.85 * sw * sw * sw) + vec3(2.4, 2.0, 1.6) * ring) * (1.0 - hole);
      gl_FragColor = vec4(col, smoothstep(1.0, 0.97, r));
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
});

export class Portal {
  constructor(scene, track, feat) {
    this.feat = feat;
    this.s = feat.s;
    this.group = new THREE.Group();
    const f = track.frameAt(feat.s, makeFrame());
    const w = f.w;
    const engine = !!feat.engine;
    const R = engine ? 90 : w * 0.72 + 4; // the gate at the end of a lap is the black hole
    this.R = R;
    const A = new THREE.Color(REALMS[feat.from].accentHex), B = new THREE.Color(REALMS[feat.to].accentHex);
    // orientation: local X = road right, Y = road up, Z = backward
    const m = new THREE.Matrix4().makeBasis(f.b, f.n, f.t.clone().negate());
    this.group.quaternion.setFromRotationMatrix(m);
    this.group.position.copy(f.p).addScaledVector(f.n, engine ? 2.5 : R * 0.62);
    this.ringMats = [];
    const ringCount = engine ? 0 : 2;
    this.rings = [];
    for (let i = 0; i < ringCount; i++) {
      const rr = R * (1 + i * 0.13);
      const col = (i % 2 ? B : A).clone().multiplyScalar(engine ? 3.2 : 2.6);
      const mat = new THREE.MeshBasicMaterial({ color: col, fog: false });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, engine ? 0.7 : 0.45, 8, 96), mat);
      // segmented "runes" around the ring
      const segGeo = new THREE.BoxGeometry(1.6, 0.6, 1.0);
      const segs = new THREE.InstancedMesh(segGeo, new THREE.MeshStandardMaterial({ color: 0x1a1a24, metalness: 0.8, roughness: 0.3, emissive: col, emissiveIntensity: 0.25 }), 24);
      const dummy = new THREE.Object3D();
      for (let k = 0; k < 24; k++) {
        const an = (k / 24) * Math.PI * 2;
        dummy.position.set(Math.cos(an) * (rr + 1.0), Math.sin(an) * (rr + 1.0), 0);
        dummy.rotation.set(0, 0, an + Math.PI / 2);
        dummy.updateMatrix(); segs.setMatrixAt(k, dummy.matrix);
      }
      const holder = new THREE.Group(); holder.add(ring, segs);
      this.group.add(holder);
      this.rings.push(holder);
      this.ringMats.push(mat);
    }
    this.membrane = new THREE.Mesh(new THREE.CircleGeometry(R * 0.99, 64), engine ? BLACKHOLE() : MEMBRANE());
    if (!engine) {
      this.membrane.material.uniforms.uA.value.copy(A).multiplyScalar(1.2);
      this.membrane.material.uniforms.uB.value.copy(B).multiplyScalar(1.2);
    }
    this.membrane.renderOrder = 10;
    this.group.add(this.membrane);
    // orbiting shards
    this.shards = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshBasicMaterial({ color: engine ? new THREE.Color(3, 1.8, 0.8) : B.clone().multiplyScalar(3), fog: false }), 40);
    this.shardData = Array.from({ length: 40 }, (_, i) => ({ a: Math.random() * 6.28, r: R * (engine ? 0.4 + Math.random() * 0.6 : 1.1 + Math.random() * 0.5), z: (Math.random() - 0.5) * 8, sp: (0.2 + Math.random() * 0.5) * (engine ? 3 : 1), s: 0.5 + Math.random() }));
    this.group.add(this.shards);
    this.color = engine ? new THREE.Color(0.9, 0.55, 0.3) : B.clone();
    this.lightPos = this.group.position.clone();
    this.dummy = new THREE.Object3D();
    scene.add(this.group);
    this.scene = scene;
  }
  update(dt, t, carS) {
    for (let i = 0; i < this.rings.length; i++) this.rings[i].rotation.z += dt * (i % 2 ? -0.25 : 0.18) * (1 + i * 0.3);
    for (let i = 0; i < this.shardData.length; i++) {
      const d = this.shardData[i];
      d.a += dt * d.sp;
      this.dummy.position.set(Math.cos(d.a) * d.r, Math.sin(d.a) * d.r, d.z + Math.sin(t + i) * 2);
      this.dummy.rotation.set(t * d.sp * 2, t * d.sp, 0);
      this.dummy.scale.setScalar(d.s);
      this.dummy.updateMatrix(); this.shards.setMatrixAt(i, this.dummy.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material !== U) o.material.dispose?.(); });
    this.group.removeFromParent();
  }
}

const _dir = new THREE.Vector3(), _x = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4();

// ------------------------------------------------------------------ the Unraveling
// A storm front of collapse: a towering wall of cloud that curves round behind the car, shot through with
// veins of rift light and lit from inside by lightning, tearing the ground up in front of it.
export class Unraveling {
  constructor(scene) {
    this.group = new THREE.Group();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uNear: { value: 0 }, uBolt: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: NOISE_GLSL + `
        uniform float uTime, uNear, uBolt; varying vec2 vUv;
        void main(){
          // u runs round the front, v from the ground (0) to the top (1)
          vec2 p = vec2(vUv.x * 9.0, vUv.y * 3.2);
          float big = fbm(p * 0.8 + vec2(uTime * 0.05, -uTime * 0.12));
          float boil = fbm(p * 2.6 + vec2(-uTime * 0.22, -uTime * 0.5) + big * 2.2);
          float dens = smoothstep(0.25, 0.8, big * 0.6 + boil * 0.55);
          vec3 cloud = mix(vec3(0.012, 0.0, 0.03), vec3(0.13, 0.06, 0.2), dens);
          // the rift showing through where the cloud tears
          float cr = abs(fbm(p * 1.7 + big * 1.8 + vec2(0.0, -uTime * 0.2)) - 0.5);
          float vein = smoothstep(0.03, 0.0, cr) * (0.5 + 0.7 * uNear);
          vec3 glow = mix(vec3(1.0, 0.25, 1.0), vec3(0.25, 0.9, 1.0), big) * 1.9;
          // lightning inside: whole cells of cloud light up for an instant
          vec2 cell = floor(vec2(vUv.x * 7.0, vUv.y * 2.0));
          float strike = step(0.993 - 0.012 * uNear, h21(cell + floor(uTime * 9.0)));
          vec3 col = cloud + glow * vein + vec3(1.3, 1.0, 2.0) * (strike + uBolt * 0.45) * (0.3 + boil) * dens;
          col += glow * 0.22 * smoothstep(0.2, 0.0, vUv.y) * (0.5 + boil); // a boiling skirt where it eats the ground
          float top = smoothstep(1.0, 0.55, vUv.y);
          float alpha = smoothstep(0.18, 0.5, big * 0.5 + boil * 0.5 + top * 0.55 - 0.25 + (1.0 - vUv.y) * 0.25) * top;
          alpha = max(alpha, smoothstep(0.3, 0.0, vUv.y));
          gl_FragColor = vec4(col, alpha * 0.98);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    // 700 m wide and bowed gently away from the car (its ends are 100 m further back than its middle), so no
    // part of it is ever beside the car, let alone ahead of it
    this.wall = new THREE.Mesh(new THREE.CylinderGeometry(620, 620, 430, 56, 1, true, Math.PI - 0.6, 1.2), this.mat);
    this.wall.position.set(0, 200, 620);
    this.wall.renderOrder = 8;
    this.wall.frustumCulled = false;
    this.group.add(this.wall);
    // ground and wreckage torn loose in front of the wall and dragged up into it
    this.count = 260;
    this.debris = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ color: 0x15101c, emissive: new THREE.Color(0.6, 0.15, 0.9), emissiveIntensity: 1.2, roughness: 0.5, flatShading: true }), this.count);
    this.debris.frustumCulled = false;
    this.dd = Array.from({ length: this.count }, () => this._spawnDebris({}));
    this.group.add(this.debris);
    // forked lightning in front of the cloud
    this.bolts = [];
    const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 6), side: THREE.DoubleSide, fog: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(13 * 2 * 3), 3));
      const idx = []; for (let k = 0; k < 12; k++) { const q = k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, boltMat); m.frustumCulled = false; m.visible = false; m.renderOrder = 9;
      this.group.add(m); this.bolts.push({ m, life: 0 });
    }
    this.boltT = 2; this.flash = 0; this.struck = 0;
    this.back = new THREE.Vector3(0, 0, 1); this.baseY = 0; this.placed = false;
    this.light = new THREE.PointLight(0xb040ff, 0, 300, 1.4);
    this.light.position.set(0, 30, -30);
    this.group.add(this.light);
    this.dummy = new THREE.Object3D();
    this.f = makeFrame();
    scene.add(this.group);
    this.group.visible = false;
  }
  _spawnDebris(d) {
    d.x = (Math.random() - 0.5) * 300; d.y = Math.random() * 6; d.z = -Math.random() * 46 - 2;
    d.vy = 4 + Math.random() * 16; d.vz = 4 + Math.random() * 10; d.r = Math.random() * 6; d.life = 0;
    d.s = Math.random() < 0.12 ? 2.5 + Math.random() * 4 : 0.3 + Math.random() * 2.2; d.sw = (Math.random() - 0.5) * 10;
    return d;
  }
  _strike(near) {
    const b = this.bolts.find((x) => x.life <= 0) || this.bolts[0];
    const pos = b.m.geometry.attributes.position;
    let x = (Math.random() - 0.5) * 260, z = -12 - Math.random() * 40;
    const y0 = 140 + Math.random() * 150, w = 0.7 + near * 1.3;
    for (let k = 0; k <= 12; k++) {
      const y = y0 * (1 - k / 12);
      pos.setXYZ(k * 2, x - w, y, z); pos.setXYZ(k * 2 + 1, x + w, y, z);
      x += (Math.random() - 0.5) * 30; z += (Math.random() - 0.6) * 8;
    }
    pos.needsUpdate = true;
    b.life = 0.14 + Math.random() * 0.1;
    this.flash = 1; this.struck = 1;
  }
  update(dt, t, track, s, gap, car) {
    // only draw it where the road still exists (it is born behind the start line)
    this.group.visible = gap < 750 && s > track.sMin() + 4;
    if (!this.group.visible) { this.placed = false; return; }
    // The wall stands square behind the car, as far back as the car has to spare: straight back along the
    // road at the point where the car is, with no lag, so it stays behind through every bend. (Standing it
    // where the front really is on the road put it on the leg below on switchbacks, and following the road
    // with a lag let it come round to the side.)
    track.frameAt(car.s, this.f);
    this.back.copy(this.f.t).negate(); this.back.y = 0;
    if (this.back.lengthSq() < 1e-4) this.back.set(0, 0, 1);
    this.back.normalize();
    if (!this.placed) { this.baseY = car.pos.y; this.placed = true; }
    this.baseY += (car.pos.y - this.baseY) * (1 - Math.exp(-dt * 2));
    _x.crossVectors(_up, this.back).normalize();
    this.group.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _up, this.back));
    this.group.position.copy(car.pos).addScaledVector(this.back, Math.max(gap, 0));
    this.group.position.y = this.baseY - 1.5;
    const near = THREE.MathUtils.clamp(1 - gap / 280, 0, 1);
    this.mat.uniforms.uNear.value = near;
    // lightning comes faster the closer the front is
    this.boltT -= dt;
    if (this.boltT <= 0) { this.boltT = (2.4 - near * 1.9) * (0.5 + Math.random()); this._strike(near); }
    for (const b of this.bolts) { b.life -= dt; b.m.visible = b.life > 0 && Math.random() > 0.25; }
    this.flash = Math.max(0, this.flash - dt * 5);
    this.mat.uniforms.uBolt.value = this.flash;
    this.light.intensity = 300 + near * 2200 + this.flash * 4000;
    for (let i = 0; i < this.count; i++) {
      const d = this.dd[i];
      d.life += dt;
      d.y += d.vy * dt; d.z += d.vz * dt * 0.4; d.x += Math.sin(d.life * 0.9 + i) * d.sw * dt; d.r += dt * 2;
      if (d.y > 130 || d.z > 6) this._spawnDebris(d);
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.rotation.set(d.r, d.r * 0.7, 0);
      this.dummy.scale.set(d.s, d.s * 0.6, d.s * 1.3);
      this.dummy.updateMatrix();
      this.debris.setMatrixAt(i, this.dummy.matrix);
    }
    this.debris.instanceMatrix.needsUpdate = true;
  }
}
