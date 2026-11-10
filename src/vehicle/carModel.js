// Visual model of the Kestrel MK-IX: exterior body, wheels, FPV cockpit, live dashboard, mirror,
// realm "morph" attachments, lights, shield and boost effects.
import * as THREE from 'three';
import { WHEELS, MOUNT_Y, REST, RADIUS } from './car.js';
import { clamp, damp } from '../core/rng.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const EYE = new THREE.Vector3(0, 0.6, 0.32);

const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });

function bodyGeometry() {
  // side profile (x = car z, y = car y), extruded across the width
  const pts = [
    [-2.18, -0.30], [-2.27, -0.06], [-2.08, 0.15], [-1.4, 0.23], [-0.8, 0.29], [-0.2, 0.75], [0.95, 0.75],
    [1.65, 0.45], [2.05, 0.30], [2.24, 0.24], [2.27, -0.16], [2.08, -0.36], [-1.98, -0.38],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const W = 1.78;
  const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 2, curveSegments: 4 });
  g.rotateY(-Math.PI / 2);
  g.translate(W / 2, 0, 0);
  g.computeVertexNormals();
  return g;
}

function quadGeo(a, b, c, d) {
  const g = new THREE.BufferGeometry();
  // wound so the face points out of the car: invisible from the cockpit, glossy from outside
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...c, ...b, ...a, ...d, ...c], 3));
  g.computeVertexNormals();
  return g;
}

export class CarModel {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.root = new THREE.Group();
    this.root.name = 'kestrel';
    scene.add(this.root);

    this.paint = new THREE.MeshPhysicalMaterial({ color: 0x0f5a70, metalness: 0.35, roughness: 0.38, clearcoat: 0.8, clearcoatRoughness: 0.1 });
    this.carbon = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5, metalness: 0.35 });
    this.glass = new THREE.MeshPhysicalMaterial({ color: 0x04070a, metalness: 0.2, roughness: 0.03, clearcoat: 1 });
    this.interior = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.8, metalness: 0.1 });
    this.trim = new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.45, metalness: 0.7 });
    this.accentMat = glow(0.25, 2.1, 2.5);
    this.cabinGlow = glow(0.08, 0.55, 0.7); // dim accents inside the cabin (kept under the bloom threshold)
    this.headMat = glow(4, 4, 3.6);
    this.tailMat = glow(3.5, 0.15, 0.2);

    // ---------------- exterior
    const ext = new THREE.Group();
    this.exterior = ext;
    const body = new THREE.Mesh(bodyGeometry(), this.paint);
    body.castShadow = true;
    ext.add(body);
    // glass overlays (only visible from outside)
    const gl = [
      quadGeo([-0.84, 0.31, -0.82], [0.84, 0.31, -0.82], [0.78, 0.765, -0.2], [-0.78, 0.765, -0.2]),
      quadGeo([0.78, 0.765, 0.97], [0.84, 0.475, 1.66], [-0.84, 0.475, 1.66], [-0.78, 0.765, 0.97]),
      quadGeo([-0.76, 0.768, -0.2], [0.76, 0.768, -0.2], [0.76, 0.768, 0.97], [-0.76, 0.768, 0.97]),
    ];
    for (const sd of [-1, 1]) {
      const x = sd * 0.965;
      const a = [x, 0.34, -0.72], b = [x, 0.34, 1.55], c = [x * 0.93, 0.7, 0.95], d = [x * 0.93, 0.7, -0.15];
      gl.push(sd > 0 ? quadGeo(a, b, c, d) : quadGeo(b, a, d, c));
    }
    for (const g of gl) ext.add(new THREE.Mesh(g, this.glass));
    // hood details visible from the cockpit
    this.hoodGlow = glow(0.1, 0.85, 1.05);
    const hoodStrip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.012, 1.25), this.hoodGlow);
    hoodStrip.position.set(0, 0.3, -1.45); hoodStrip.rotation.x = -0.09;
    ext.add(hoodStrip);
    for (const sd of [-1, 1]) {
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 1.15), this.paint);
      fender.position.set(sd * 0.7, 0.24, -1.55); fender.rotation.x = -0.08; fender.castShadow = true;
      ext.add(fender);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.02, 0.5), this.carbon);
      vent.position.set(sd * 0.32, 0.305, -1.3); vent.rotation.x = -0.08;
      ext.add(vent);
      const fStrip = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.012, 1.0), this.hoodGlow);
      fStrip.position.set(sd * 0.92, 0.3, -1.55); fStrip.rotation.x = -0.08;
      ext.add(fStrip);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.04), this.headMat);
      head.position.set(sd * 0.62, -0.17, -2.37);
      ext.add(head);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.04), this.tailMat);
      tail.position.set(sd * 0.55, 0.1, 2.36);
      ext.add(tail);
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.11, 0.12), this.carbon);
      mirror.position.set(sd * 1.03, 0.36, -0.62);
      ext.add(mirror);
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 3.2), this.accentMat);
      side.position.set(sd * 0.99, -0.12, 0.05);
      ext.add(side);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.36), this.carbon);
    wing.position.set(0, 0.56, 2.05); wing.rotation.x = 0.12; wing.castShadow = true;
    ext.add(wing);
    this.wing = wing;
    for (const sd of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.28, 0.18), this.carbon); st.position.set(sd * 0.55, 0.42, 2.0); ext.add(st); }
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.3), this.carbon);
    splitter.position.set(0, -0.3, -2.2); ext.add(splitter);
    // the Anchor: glowing core behind the cabin
    this.anchor = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), glow(1.4, 2.6, 3));
    this.anchor.position.set(0, 0.64, 1.55);
    ext.add(this.anchor);
    const anchorCage = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 6, 24), this.trim);
    anchorCage.position.copy(this.anchor.position); anchorCage.rotation.x = Math.PI / 2;
    ext.add(anchorCage);
    this.anchorCage = anchorCage;
    // underglow
    const ugTex = (() => {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();
    this.underglow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.6), new THREE.MeshBasicMaterial({ map: ugTex, color: new THREE.Color(0.3, 1.4, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.underglow.rotation.x = -Math.PI / 2; this.underglow.position.y = -0.82;
    ext.add(this.underglow);
    this.root.add(ext);

    // ---------------- wheels
    this.wheelGroups = [];
    const tireGeo = new THREE.CylinderGeometry(RADIUS, RADIUS, 0.3, 20); tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(RADIUS * 0.68, RADIUS * 0.68, 0.31, 12); rimGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.TorusGeometry(RADIUS * 0.52, 0.015, 4, 20); hubGeo.rotateY(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x101010, roughness: 0.92 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x8a949e, metalness: 0.9, roughness: 0.25 });
    this.studMat = new THREE.MeshStandardMaterial({ color: 0xd0e0f0, metalness: 0.8, roughness: 0.3 });
    const spokeGeoCache = {};
    const spokeGeo = (sx) => spokeGeoCache[sx] || (spokeGeoCache[sx] = mergeGeometries(Array.from({ length: 5 }, (_, k) => new THREE.BoxGeometry(0.32, 0.05, 0.04).rotateX((k / 5) * Math.PI).translate(sx * 0.16, 0, 0))));
    const studGeo = mergeGeometries(Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2; return new THREE.ConeGeometry(0.03, 0.09, 4).rotateX(a).translate(0, Math.cos(a) * (RADIUS + 0.02), Math.sin(a) * (RADIUS + 0.02)); }));
    for (const w of WHEELS) {
      const steerG = new THREE.Group();
      const spinG = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat); tire.castShadow = true;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      spinG.add(tire, rim);
      spinG.add(new THREE.Mesh(spokeGeo(Math.sign(w.x)), this.carbon));
      const hub = new THREE.Mesh(hubGeo, this.accentMat); hub.position.x = Math.sign(w.x) * 0.16; spinG.add(hub);
      // snow studs (morph): one merged mesh per wheel
      const studs = new THREE.Mesh(studGeo, this.studMat);
      studs.scale.setScalar(0.001); studs.visible = false;
      spinG.add(studs);
      steerG.add(spinG);
      steerG.position.set(w.x, MOUNT_Y - REST + 0.1, w.z);
      this.root.add(steerG);
      this.wheelGroups.push({ steerG, spinG, studs });
    }

    // ---------------- cockpit (only meaningful in first person)
    const cp = new THREE.Group();
    this.cockpit = cp;
    // low-profile dash whose top runs up to the windshield base, so the hood stays in view
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.32, 0.42), this.interior);
    dash.position.set(0, 0.04, -0.66);
    cp.add(dash);
    const dashTop = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.03, 0.42), this.interior);
    dashTop.position.set(0, 0.245, -0.645); dashTop.rotation.x = 0.226;
    cp.add(dashTop);
    const hoodLip = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.012, 0.03), this.cabinGlow);
    hoodLip.position.set(0, 0.292, -0.84); cp.add(hoodLip);
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.62, 0.04), this.interior);
    bulkhead.position.set(0, -0.18, -0.86); cp.add(bulkhead);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.84, 0.04, 2.0), this.interior);
    floor.position.set(0, -0.3, 0.1); cp.add(floor);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.9), this.trim);
    consoleBox.position.set(0, -0.12, -0.12); cp.add(consoleBox);
    const consoleGlow = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.8), this.cabinGlow);
    consoleGlow.position.set(0, 0.035, -0.12); cp.add(consoleGlow);
    // instrument binnacle
    this.dashCanvas = document.createElement('canvas'); this.dashCanvas.width = 1024; this.dashCanvas.height = 256;
    this.dashCtx = this.dashCanvas.getContext('2d');
    this.dashTex = new THREE.CanvasTexture(this.dashCanvas); this.dashTex.colorSpace = THREE.SRGBColorSpace;
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.125), new THREE.MeshBasicMaterial({ map: this.dashTex, color: new THREE.Color(1.3, 1.3, 1.3), toneMapped: true }));
    disp.position.set(0, 0.262, -0.5); disp.rotation.x = -0.36;
    cp.add(disp);
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.15, 0.03), this.trim);
    // sits just behind the screen along its normal (0, sin .36, cos .36)
    bezel.position.set(0, 0.262 - 0.352 * 0.025, -0.5 - 0.936 * 0.025); bezel.rotation.x = -0.36; cp.add(bezel);
    // A-pillars and the glass canopy frame
    const pillar = (a, b, r = 0.035, mat = this.interior) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.25, A.distanceTo(B), 6), mat);
      m.position.copy(A).add(B).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      cp.add(m); return m;
    };
    pillar([-0.86, 0.29, -0.84], [-0.76, 0.765, -0.2], 0.04);
    pillar([0.86, 0.29, -0.84], [0.76, 0.765, -0.2], 0.04);
    pillar([-0.76, 0.775, -0.2], [0.76, 0.775, -0.2], 0.018, this.trim);
    for (const sd of [-1, 1]) {
      pillar([sd * 0.55, 0.77, -0.2], [sd * 0.55, 0.77, 0.95], 0.014, this.trim);
      pillar([sd * 0.79, 0.745, -0.2], [sd * 0.8, 0.74, 0.95], 0.03);
      pillar([sd * 0.94, 0.3, -0.8], [sd * 0.94, 0.3, 0.8], 0.045);
    }
    // rear-view mirror
    this.mirrorRT = new THREE.WebGLRenderTarget(384, 112, { type: THREE.HalfFloatType });
    this.mirrorRT.texture.colorSpace = THREE.LinearSRGBColorSpace;
    const mm = new THREE.MeshBasicMaterial({ map: this.mirrorRT.texture, toneMapped: true });
    this.mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.054), mm);
    this.mirror.position.set(0, 0.8, -0.12); this.mirror.rotation.x = 0.35;
    this.mirror.scale.x = -1;
    const mFrame = new THREE.Mesh(new THREE.BoxGeometry(0.205, 0.068, 0.012), this.carbon);
    // behind the glass along the mirror normal (0, -sin .35, cos .35)
    mFrame.position.set(0, 0.8 + 0.343 * 0.012, -0.12 - 0.94 * 0.012); mFrame.rotation.x = 0.35;
    const mStem = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.03, 0.015), this.carbon); mStem.position.set(0, 0.84, -0.12);
    cp.add(this.mirror, mFrame, mStem);
    this.mirrorCam = new THREE.PerspectiveCamera(32, 384 / 112, 0.5, 420);
    // yoke steering wheel
    this.yoke = new THREE.Group();
    const yMat = new THREE.MeshStandardMaterial({ color: 0x202228, roughness: 0.6, metalness: 0.2 });
    for (const sd of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.17, 8), yMat);
      grip.position.set(sd * 0.165, -0.01, 0); grip.rotation.z = sd * 0.12; this.yoke.add(grip);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.03), yMat);
      arm.position.set(sd * 0.1, -0.075, 0); arm.rotation.z = sd * -0.25; this.yoke.add(arm);
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.01), sd > 0 ? glow(1.2, 0.3, 0.05) : glow(0.1, 0.8, 1.2)); btn.position.set(sd * 0.13, 0.03, 0.02); this.yoke.add(btn);
    }
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.025, 0.03), yMat); bottom.position.set(0, -0.1, 0); this.yoke.add(bottom);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.04, 12), yMat); hub.rotation.x = Math.PI / 2; hub.position.set(0, -0.05, -0.005); this.yoke.add(hub);
    const logo = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.026, 16), glow(0.15, 1.1, 1.3)); logo.position.set(0, -0.05, 0.017); this.yoke.add(logo);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 8), this.interior); col.rotation.x = Math.PI / 2 - 0.4; col.position.set(0, -0.09, -0.15); this.yoke.add(col);
    this.yoke.position.set(0, 0.27, -0.3); this.yoke.rotation.x = -0.42; this.yoke.scale.setScalar(0.95);
    cp.add(this.yoke);
    // wipers (monsoon)
    this.wipers = [];
    for (const sd of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(sd * 0.42 - 0.12, 0.33, -0.79);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.012, 0.012), this.carbon); arm.position.x = 0.31;
      piv.add(arm); piv.rotation.z = 0.05; piv.rotation.x = -0.55; piv.visible = false;
      cp.add(piv); this.wipers.push(piv);
    }
    // side window sills + doors glow
    for (const sd of [-1, 1]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.35, 1.5), this.interior); door.position.set(sd * 0.92, 0.13, 0.05); cp.add(door);
      const ds = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.008, 1.2), this.cabinGlow); ds.position.set(sd * 0.885, 0.25, 0.05); cp.add(ds);
    }
    for (const m of [dash, dashTop, floor, bulkhead]) m.receiveShadow = false;
    this.root.add(cp);

    // ---------------- morph attachments
    this.mods = {};
    const mk = (name, build) => { const g = new THREE.Group(); build(g); g.scale.setScalar(0.001); g.visible = false; this.root.add(g); this.mods[name] = { g, k: 0 }; };
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a96a2, metalness: 0.85, roughness: 0.3 });
    this.props = [];
    mk('PROPELLER', (g) => {
      for (const [x, z, y] of [[-0.82, -1.7, 0.3], [0.82, -1.7, 0.3], [-1.05, 1.3, 0.05], [1.05, 1.3, 0.05]]) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.7, 10), this.paint); pod.rotation.x = Math.PI / 2; pod.position.set(x, y, z);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 16), this.accentMat); ring.position.set(x, y, z - 0.38);
        const prop = new THREE.Group(); prop.position.set(x, y, z - 0.4);
        for (let k = 0; k < 3; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.17, 0.02), metal); b.position.y = 0.085; const h = new THREE.Group(); h.rotation.z = (k / 3) * Math.PI * 2; h.add(b); prop.add(h); }
        g.add(pod, ring, prop); this.props.push(prop);
      }
    });
    this.rocketFlames = [];
    const flameMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(1.0, 0.55, 0.2) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
        void main(){ float f = 1.0 - vUv.y; float fl = 0.75 + 0.25 * sin(uTime * 60.0 + f * 20.0);
          vec3 c = mix(uColor * 3.0, vec3(3.0, 3.0, 3.4), smoothstep(0.55, 1.0, f));
          gl_FragColor = vec4(c * fl * smoothstep(0.0, 0.7, f), 1.0); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    this.flameMat = flameMat;
    mk('ROCKET', (g) => {
      for (const sd of [-1, 1]) {
        const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 1.3, 10), this.carbon); nac.rotation.x = Math.PI / 2; nac.position.set(sd * 1.1, 0.12, 1.3);
        const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.2, 10, 1, true), metal); noz.rotation.x = Math.PI / 2; noz.position.set(sd * 1.1, 0.12, 2.02);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.8, 12, 1, true), flameMat); fl.rotation.x = Math.PI / 2; fl.position.set(sd * 1.1, 0.12, 3.0); fl.scale.setScalar(0.001);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.4, 10), this.paint); tip.rotation.x = -Math.PI / 2; tip.position.set(sd * 1.1, 0.12, 0.45);
        // front manoeuvring thrusters (visible from the cockpit)
        const ft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.22, 8), metal); ft.position.set(sd * 0.85, 0.24, -1.85);
        const ff = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.6, 10, 1, true), flameMat); ff.position.set(sd * 0.85, -0.1, -1.85); ff.rotation.x = Math.PI; ff.scale.setScalar(0.001);
        g.add(nac, noz, fl, tip, ft, ff);
        this.rocketFlames.push({ m: fl, main: true }, { m: ff, main: false });
      }
    });
    mk('RAM PLATING', (g) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.42, 0.12), new THREE.MeshStandardMaterial({ color: 0x5a524a, metalness: 0.75, roughness: 0.55 }));
      plate.position.set(0, 0.06, -2.42); plate.rotation.x = 0.35; g.add(plate);
      for (let k = -3; k <= 3; k++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 4), metal); sp.rotation.x = -Math.PI / 2; sp.position.set(k * 0.28, 0.1, -2.6); g.add(sp); }
      for (const sd of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.5), metal); st.position.set(sd * 0.6, 0.0, -2.25); g.add(st); }
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.02), glow(3, 0.9, 0.2)); stripe.position.set(0, 0.24, -2.5); stripe.rotation.x = 0.35; g.add(stripe);
    });
    mk('DUNE SKIMMER', (g) => {
      for (const sd of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.7), this.paint); fin.position.set(sd * 0.93, 0.3, -1.65); fin.rotation.x = -0.2; g.add(fin);
        const fg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.02, 0.6), glow(1.6, 0.8, 0.3)); fg.position.set(sd * 0.93, 0.37, -1.62); fg.rotation.x = -0.2; g.add(fg);
        const ski = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 1.6), metal); ski.position.set(sd * 1.05, -0.38, 0); g.add(ski);
      }
    });
    mk('SPIKE', (g) => {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 0.1), new THREE.MeshStandardMaterial({ color: 0xc8d8e8, metalness: 0.7, roughness: 0.3 }));
      blade.position.set(0, -0.12, -2.38); blade.rotation.x = 0.5; g.add(blade);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.02, 0.02), glow(1.2, 2.2, 3.2)); bl.position.set(0, 0.03, -2.45); g.add(bl);
    });
    mk('MAGLOCK', (g) => {
      for (const w of WHEELS) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.025, 6, 24), glow(0.4, 2.4, 3.2)); ring.rotation.y = Math.PI / 2; ring.position.set(w.x + Math.sign(w.x) * 0.05, MOUNT_Y - REST + 0.1, w.z); g.add(ring); }
      for (const sd of [-1, 1]) { const em = new THREE.Mesh(new THREE.OctahedronGeometry(0.07), glow(0.4, 2.6, 3)); em.position.set(sd * 0.7, 0.42, -1.9); g.add(em); }
    });
    mk('TRAIL', (g) => {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.08), this.carbon); bar.position.set(0, 0.86, 0.1); g.add(bar);
      for (let k = -2; k <= 2; k++) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.02), glow(3, 2.8, 2.2)); l.position.set(k * 0.24, 0.86, 0.06); g.add(l); }
      const bull = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 6, 12, Math.PI), metal); bull.position.set(0, -0.2, -2.35); g.add(bull);
    });
    mk('MONSOON', (g) => {
      // rain deflector lip on the nose (wipers are part of the cockpit)
      const lip = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.03, 0.12), this.carbon); lip.position.set(0, 0.2, -2.12); lip.rotation.x = 0.5; g.add(lip);
    });
    this.activeMode = null;

    // ---------------- lights & effects
    this.headlight = new THREE.SpotLight(0xfff4e0, 0, 140, 0.55, 0.45, 1.2);
    this.headlight.position.set(0, 0.2, -2.1);
    this.headlight.target.position.set(0, -1.2, -30);
    this.root.add(this.headlight, this.headlight.target);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: { uI: { value: 0 }, uColor: { value: new THREE.Color(1, 0.96, 0.85) } },
      vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = uv.y; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uI; uniform vec3 uColor; varying float vY; varying vec3 vN; varying vec3 vV;
        void main(){ float f = pow(abs(dot(vN, vV)), 1.5); gl_FragColor = vec4(uColor * f * vY * vY * uI * 0.25, 1.0); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this.beamMat = beamMat;
    for (const sd of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(4.5, 28, 16, 1, true), beamMat);
      beam.rotation.x = Math.PI / 2 - 0.06; beam.position.set(sd * 0.62, -0.25, -16.2);
      beam.frustumCulled = false; beam.renderOrder = 6;
      ext.add(beam);
    }
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(2.9, 32, 16), new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uA: { value: 0 } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime, uA; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main(){ float fr = pow(1.0 - abs(dot(vN, vV)), 2.5);
          float hex = abs(sin(vP.x * 6.0 + uTime) * sin(vP.y * 6.0) * sin(vP.z * 6.0 - uTime));
          float lines = smoothstep(0.92, 1.0, hex);
          vec3 c = vec3(0.3, 0.7, 1.6) * (fr * 1.6 + lines * 0.5 + 0.03);
          gl_FragColor = vec4(c * uA, 1.0); }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.shield.scale.set(1, 0.62, 1.15);
    this.shield.visible = false;
    this.root.add(this.shield);
    // exhaust flames for boost (chase view)
    this.exhaust = [];
    for (const sd of [-1, 1]) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.11, 1.1, 10, 1, true), flameMat);
      fl.rotation.x = Math.PI / 2; fl.position.set(sd * 0.35, -0.18, 2.85); fl.scale.setScalar(0.001);
      ext.add(fl); this.exhaust.push(fl);
    }

    this.firstPerson = true;
    this.dashTimer = 0;
    this.wipeT = 0;
    this.wipeAngle = 0;
  }

  setMode(name, instant = false) {
    this.activeMode = name;
    for (const key in this.mods) {
      const m = this.mods[key];
      if (instant) { m.k = key === name ? 1 : 0; m.g.scale.setScalar(Math.max(0.001, m.k)); m.g.visible = m.k > 0.01; }
    }
    for (const w of this.wipers) w.visible = name === 'MONSOON';
  }

  setFirstPerson(fp) {
    this.firstPerson = fp;
    this.cockpit.visible = fp;
  }

  setAccent(hex) {
    const c = new THREE.Color(hex);
    this.underglow.material.color.copy(c).multiplyScalar(1.5);
  }

  update(dt, t, car, state) {
    this.root.position.copy(car.pos);
    this.root.quaternion.copy(car.quat);
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i], g = this.wheelGroups[i];
      const target = MOUNT_Y - (REST - (w.contact ? w.comp : 0)) ;
      g.steerG.position.y = damp(g.steerG.position.y, target, 30, dt);
      g.steerG.rotation.y = -w.steer;
      g.spinG.rotation.x = -w.spin;
      g.studs.visible = this.mods.SPIKE.k > 0.01;
      if (g.studs.visible) g.studs.scale.setScalar(Math.max(0.001, this.mods.SPIKE.k));
    }
    // morph animation
    for (const key in this.mods) {
      const m = this.mods[key];
      const want = key === this.activeMode ? 1 : 0;
      m.k = damp(m.k, want, want ? 5 : 8, dt);
      const over = want ? 1 + Math.sin(Math.min(1, m.k) * Math.PI) * 0.12 : 1;
      m.g.scale.setScalar(Math.max(0.001, m.k * over));
      m.g.visible = m.k > 0.01;
    }
    for (const p of this.props) p.rotation.z += dt * (car.swimming || car.throttle > 0.1 ? 22 + car.speed * 0.6 : 3);
    this.flameMat.uniforms.uTime.value = t;
    for (const f of this.rocketFlames) {
      // in free flight the main engines burn all the time and roar on boost; the nose jets fire to climb or dive
      const on = car.flying
        ? (f.main ? (car.boosting ? 1.9 : car.throttle > 0.1 ? 1.05 : 0.4) : (Math.abs(car.climbInput || 0) > 0.1 ? 1.2 : 0))
        : (f.main ? (car.boosting ? 1 : 0.15) : (car.thrusting ? 1 : 0));
      const s = damp(f.m.scale.x, Math.max(0.001, on * (0.85 + Math.random() * 0.3)), 18, dt);
      f.m.scale.setScalar(s);
    }
    for (const e of this.exhaust) e.scale.setScalar(damp(e.scale.x, car.boosting || car.turbo > 0 ? 0.8 + Math.random() * 0.4 : 0.001, 20, dt));
    this.yoke.rotation.z = damp(this.yoke.rotation.z, -car.steerInput * 1.6, 14, dt);
    this.anchor.rotation.y += dt * 1.6; this.anchor.rotation.x += dt * 0.7;
    const pulse = 1 + Math.sin(t * 4) * 0.12;
    this.anchor.scale.setScalar(pulse);
    // headlights
    const hl = state.headlights;
    this.headlight.intensity = damp(this.headlight.intensity, hl * 240, 3, dt);
    this.beamMat.uniforms.uI.value = damp(this.beamMat.uniforms.uI.value, hl * state.beamFog, 3, dt);
    // shield
    this.shield.visible = state.shield > 0;
    this.shield.material.uniforms.uTime.value = t;
    this.shield.material.uniforms.uA.value = Math.min(1, state.shield * 2) * (state.shield < 2 ? 0.5 + 0.5 * Math.sin(t * 20) : 1);
    // wipers
    if (this.activeMode === 'MONSOON') {
      this.wipeT += dt * 1.6;
      const ph = this.wipeT % 3.0;
      const a = ph < 1.2 ? Math.sin((ph / 1.2) * Math.PI) * 1.65 : 0;
      this.wipeAngle = a;
      for (const w of this.wipers) w.rotation.z = 0.05 + a;
    } else this.wipeAngle = 0;
    // blink when invulnerable
    this.root.visible = !state.gone && (state.blink && !this.firstPerson ? Math.sin(t * 30) > 0 : true);
    // looking back from the seat: keep the rear deck (Anchor, wing) out of the way
    const clearRear = !(this.firstPerson && state.lookBack > 0.3);
    this.anchor.visible = clearRear; this.anchorCage.visible = clearRear; this.wing.visible = clearRear;
    // dashboard
    this.dashTimer -= dt;
    if (this.dashTimer <= 0 && this.firstPerson) { this.dashTimer = 1 / 20; this.drawDash(car, state, t); }
  }

  drawDash(car, st, t) {
    const x = this.dashCtx, W = 1024, H = 256;
    x.clearRect(0, 0, W, H);
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#071016'); g.addColorStop(1, '#02060a');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(80,200,255,0.06)'; x.lineWidth = 1;
    for (let i = 0; i < W; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); }
    const accent = st.accent || '#5ff6ff';
    // RPM arc
    const rpmF = Math.min(1, car.rpm / 7800);
    const cx = 170, cy = 170, R = 120;
    for (let i = 0; i < 40; i++) {
      const f = i / 40;
      const a0 = Math.PI * 0.8 + f * Math.PI * 1.4;
      x.strokeStyle = f < rpmF ? (f > 0.85 ? '#ff3a3a' : f > 0.7 ? '#ffc23a' : accent) : 'rgba(120,160,180,0.18)';
      x.lineWidth = 14;
      x.beginPath(); x.arc(cx, cy, R, a0, a0 + Math.PI * 1.4 / 40 - 0.02); x.stroke();
    }
    x.fillStyle = '#cfefff'; x.font = '700 64px Orbitron, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(car.fwdSpeed < -0.5 ? 'R' : String(car.gear), cx, cy - 6);
    x.font = '600 20px Rajdhani, sans-serif'; x.fillStyle = 'rgba(200,230,255,0.6)'; x.fillText('RPM x1000  ' + (car.rpm / 1000).toFixed(1), cx, cy + 52);
    // speed
    const kmh = Math.round(Math.abs(car.fwdSpeed) * 3.6);
    x.fillStyle = '#ffffff'; x.font = '900 118px Orbitron, sans-serif'; x.textAlign = 'center';
    x.shadowColor = accent; x.shadowBlur = 18;
    x.fillText(String(kmh), 512, 112);
    x.shadowBlur = 0;
    x.font = '600 24px Rajdhani, sans-serif'; x.fillStyle = 'rgba(200,230,255,0.7)'; x.fillText('KM/H', 512, 186);
    x.fillStyle = accent; x.font = '700 22px Orbitron, sans-serif';
    x.fillText(st.modeName ? st.modeName + ' MODE' : '', 512, 226);
    // energy & hull
    const bar = (yy, label, v, colA) => {
      x.fillStyle = 'rgba(200,230,255,0.7)'; x.font = '600 22px Rajdhani, sans-serif'; x.textAlign = 'left';
      x.fillText(label, 700, yy - 22);
      x.fillStyle = 'rgba(120,160,180,0.15)'; x.fillRect(700, yy, 280, 20);
      x.fillStyle = colA; x.fillRect(700, yy, 280 * Math.max(0, Math.min(1, v)), 20);
      x.textAlign = 'right'; x.fillStyle = '#e8f6ff'; x.fillText(Math.round(v * 100) + '%', 980, yy - 22);
    };
    bar(70, 'BOOST', st.energy / 100, st.infinite ? '#ffb13a' : accent);
    bar(140, st.repairing ? 'HULL · REPAIR' : 'HULL', st.hull / 100, st.hull < 30 ? '#ff4040' : st.hull < 60 ? '#ffc24a' : '#6aff9a');
    if (st.warning && Math.sin(t * 10) > 0) {
      x.fillStyle = '#ff4060'; x.font = '700 24px Orbitron, sans-serif'; x.textAlign = 'center'; x.fillText(st.warning, 840, 210);
    } else {
      x.fillStyle = 'rgba(200,230,255,0.55)'; x.font = '600 20px Rajdhani, sans-serif'; x.textAlign = 'center'; x.fillText(st.realmName || '', 840, 210);
    }
    this.dashTex.needsUpdate = true;
  }

  renderMirror(renderer, scene, car, enabled) {
    if (!enabled || !this.firstPerson) return;
    const cam = this.mirrorCam;
    cam.position.copy(EYE).setY(EYE.y + 0.08).applyQuaternion(car.quat).add(car.pos);
    const q = car.quat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.04));
    cam.quaternion.copy(q);
    cam.updateMatrixWorld();
    const vis = this.cockpit.visible, ex = this.exterior.visible;
    this.cockpit.visible = false; this.exterior.visible = false;
    for (const g of this.wheelGroups) g.steerG.visible = false;
    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.mirrorRT);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prevTarget);
    this.cockpit.visible = vis; this.exterior.visible = ex;
    for (const g of this.wheelGroups) g.steerG.visible = true;
  }
}
