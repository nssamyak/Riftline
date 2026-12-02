// RIFTLINE: game orchestration.
import '@fontsource/orbitron/latin-500.css';
import '@fontsource/orbitron/latin-700.css';
import '@fontsource/orbitron/latin-900.css';
import '@fontsource/rajdhani/latin-400.css';
import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import './styles.css';
import * as THREE from 'three';
import { Input } from './core/input.js';
import { clamp, damp, lerp, noise1, smoothstep } from './core/rng.js';
import { REALMS, CHUNK_LEN, REALM_CHUNKS, CYCLES_TO_END, POWERUPS, STORY_ORDER, STORY_CHUNKS, storyStage } from './world/realms.js';
import { Track, makeFrame } from './world/track.js';
import { World } from './world/chunks.js';
import { Atmosphere } from './world/sky.js';
import { Portal, Unraveling } from './world/riftfx.js';
import { U, Mats, setRealmUniforms } from './world/materials.js';
import { CrackLayer } from './world/textures.js';
import { Car } from './vehicle/car.js';
import { CarModel, EYE } from './vehicle/carModel.js';
import { FX } from './fx/particles.js';
import { Weather } from './fx/weather.js';
import { Post } from './fx/post.js';
import { EntityManager, KEYSTONE_CHUNKS } from './entities/manager.js';
import { Ending } from './fx/ending.js';
import { AudioEngine } from './audio/audio.js';
import { Story, INTRO, REALM_LINES, VEY_LINES, CYCLE_END, LINES, LOGS, RECORDERS } from './story/story.js';
import { VoiceClips } from './audio/voice.js';
import { HUD, Menus, roman } from './ui/hud.js';
import { TouchControls } from './ui/touch.js';
import { Haptics } from './core/haptics.js';
import { Ghost } from './fx/ghost.js';
import { Kit, SLOW } from './vehicle/kit.js';

const SAVE_KEY = 'riftline.save.v1';
const QUALITY = {
  low: { pr: 0.75, shadow: 1024, fxaa: false, mirrorEvery: 4 },
  medium: { pr: 1.0, shadow: 1024, fxaa: true, mirrorEvery: 3 },
  high: { pr: 1.5, shadow: 2048, fxaa: true, mirrorEvery: 2 },
};
const CAMERA_MODES = ['cockpit', 'hood', 'chase'];
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const _hitV = new THREE.Vector3();
// self-repair: seconds without taking damage before it starts, then hull points regained per second
const REPAIR_DELAY = 5, REPAIR_RATE = 2;
// ...but getting air starts it at once (after this many seconds off the ground), and faster while airborne
const AIR_REPAIR = 0.35, AIR_RATE = 6;
const CELL_HULL = 15; // what one hull cell picked up off the road puts back
const KEY_DIST = (KEYSTONE_CHUNKS - 0.5) * CHUNK_LEN; // how far before the end of the story the Keystone waits (m)

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.save = this.loadSave();
    this.settings = Object.assign({ master: 0.85, music: 0.55, sfx: 0.9, voice: true, quality: 'medium', mirror: true, shake: true, fov: 72, adaptive: true, driftAssist: true, damage: true,
      vibration: true, slowmo: true, ghost: true, colorblind: 'off', subs: 'medium', contrast: false,
      reduceMotion: !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) }, this.save.settings || {});
    this.resScale = 1;
    this.frameEma = 1 / 60;
    this.adaptT = 0;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.0;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    Mats.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, innerWidth / innerHeight, 0.08, 5200);
    this.camera.layers.enable(1); // layer 1: weather & particles (skipped by the mirror)
    this.scene.add(this.camera);

    this.input = new Input();
    this.haptics = new Haptics(this.input);
    this.audio = new AudioEngine();
    this.hud = new HUD();
    this.story = new Story(this.hud, this.audio);
    this.story.voice = this.settings.voice;
    this.story.clips = new VoiceClips(this.audio);
    setTimeout(() => this.story.clips.load(), 1500); // unpack the recorded voices once the title is up

    this.atmo = new Atmosphere(this.scene, r);
    // Reduced Motion: lightning and portal flashes of the sky are kept, but much gentler
    const skyFlash = this.atmo.flash.bind(this.atmo);
    this.atmo.flash = (v = 1) => skyFlash(this.settings.reduceMotion ? v * 0.3 : v);
    this.fx = new FX(this.scene);
    this.weather = new Weather(this.scene);
    this.post = new Post(r, this.scene, this.camera);
    this.crack = new CrackLayer();
    this.post.u.tCrack.value = this.crack.tex;
    this.carModel = new CarModel(this.scene, r);
    this.ghost = new Ghost(this.scene, this.carModel.exterior, [this.carModel.underglow]);
    this.car = new Car(null);
    this.world = new World(this);
    this.entities = new EntityManager(this);
    this.kit = new Kit(this); // missiles, hacking, slowed time
    this.unravel = new Unraveling(this.scene);
    this.portalLight = new THREE.PointLight(0xffffff, 0, 320, 1.4);
    this.scene.add(this.portalLight);
    this.portalVisuals = [];
    this.lineToken = 0;

    this.state = 'loading';
    this.time = 0;
    this.camMode = 0;
    this.camQuat = new THREE.Quaternion();
    this.camPos = new THREE.Vector3();
    this.trauma = 0;
    this.lookBack = 0;
    this.fovCur = this.settings.fov;
    // short punches on top of the usual camera / lens response (slow-mo moments, realm crossings)
    this.fovKick = 0; this.aberrKick = 0; this.radialKick = 0; this.aberrBase = 0; this.radialBase = 0;
    this.slow = null; this.slowCool = 0;
    this.showcase = { i: -1, t: 0 };
    this.headOff = new THREE.Vector3();
    this.acc = 0;
    this.frameN = 0;
    this.energyRef = { value: 60 };
    this.powerups = { shield: 0, overdrive: 0, magnet: 0, chrono: 0 };
    this.run = { safeUntil: 0 };
    this.difficulty = 0;
    this.realm = REALMS[0];
    this.realmIndex = 0;
    this.cycle = 1;

    this.menus = new Menus(this.input, this.audio, (a, el) => this.onMenu(a, el));
    this.touch = new TouchControls(this.input, () => this.state === 'playing' || this.state === 'countdown');
    this.buildRealmGrid();
    this.buildSettings();
    this.applySettings();
    addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'playing') this.pause(); });
    this.input.onAnyKey(() => this.ensureAudio());
    addEventListener('pointerdown', () => this.ensureAudio());
    this.resize();
    this.boot();
  }

  // The hull. With Hull Damage switched off in Settings it can go up but never down: crashes still knock the
  // car about and cost speed and multiplier, they just cost no hull, so the car cannot be destroyed. (The
  // Unraveling still ends the run if it catches the car.)
  get hull() { return this._hull; }
  set hull(v) { if (this.settings && this.settings.damage === false && v < this._hull) return; this._hull = v; }
  /** Is the world running slow (the Kestrel's time drive, or a Chrono power-up)? The car never is. */
  get worldSlow() { return !!(this.kit && this.kit.slowing) || this.powerups.chrono > 0; }
  /** The second line of a crash popup: what the hit cost. */
  lost(d) { return this.settings.damage === false ? 'NO DAMAGE' : `−${Math.round(d)} hull`; }

  ensureAudio() {
    const fresh = !this.audio.ctx;
    this.audio.init();
    if (fresh && this.audio.ctx) {
      this.audio.setRealm(this.realm);
      const inRun = this.state === 'playing' || this.state === 'countdown' || this.state === 'paused';
      this.audio.music.setStyle(inRun ? this.realm.id : 'title');
    }
  }

  // ---------------------------------------------------------------- persistence
  loadSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch (e) { return {}; } }
  writeSave() { try { this.save.settings = this.settings; localStorage.setItem(SAVE_KEY, JSON.stringify(this.save)); } catch (e) { /* private mode */ } }

  // ---------------------------------------------------------------- setup
  async boot() {
    // canvas-painted text (dash, signage) should use the real fonts
    try { await Promise.race([Promise.all(['900 20px Orbitron', '700 20px Orbitron', '600 20px Rajdhani', '700 20px Rajdhani'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { /* fonts are optional */ }
    const steps = [
      ['Weaving the Riftline…', () => this.startRun('attract', Math.floor(Math.random() * 8))],
      ['Painting eight realms…', () => this.warmMaterials()],
      ['Waking the wildlife…', () => this.warmEntities()],
      ['Compiling light…', () => { this.renderer.compile(this.scene, this.camera); }],
    ];
    for (let i = 0; i < steps.length; i++) {
      this.hud.loading(i / steps.length, steps[i][0]);
      await new Promise((res) => setTimeout(res, 30));
      try { steps[i][1](); } catch (e) { console.warn('boot step failed', e); }
    }
    this.hud.loading(1, 'Ready');
    this.last = performance.now();
    requestAnimationFrame((t) => this.loop(t));
    await new Promise((res) => setTimeout(res, 350));
    this.showTitle();
  }

  warmMaterials() {
    const g = new THREE.PlaneGeometry(1, 1);
    const tmp = new THREE.Group();
    for (let i = 0; i < REALMS.length; i++) {
      for (const m of [Mats.road(i), Mats.terrain(i), Mats.props(i)]) { const mesh = new THREE.Mesh(g, m); mesh.position.set(0, -9999, 0); tmp.add(mesh); }
      this.atmo.envFor(i);
    }
    for (const m of [Mats.glow(), Mats.lit(), Mats.ice(), Mats.puddle(), Mats.pad(), Mats.waterfall(), Mats.shaft()]) { const mesh = new THREE.Mesh(g, m); mesh.position.set(0, -9999, 0); tmp.add(mesh); }
    this.atmo.space.visible = true;
    this.scene.add(tmp);
    this.renderer.compile(this.scene, this.camera);
    this.scene.remove(tmp);
    this.atmo.space.visible = this.realm.id === 'space';
  }

  warmEntities() {
    const types = ['deer', 'boar', 'cow', 'monkey', 'camel', 'yak', 'wolf', 'fallingTree', 'log', 'rock', 'wreck', 'rubble', 'cactusRoad', 'snowman', 'iceSpike', 'crate', 'asteroid',
      'truck', 'landslide', 'tumbleweed', 'snowball', 'sandworm', 'fallingBuilding', 'meteor', 'fireJet', 'laser', 'blastDoor', 'roboArm', 'tentacle', 'spinner', 'drone', 'electric',
      'meteorCross', 'shark', 'jelly', 'mine'];
    const made = [];
    const rng = { range: (a, b) => (a + b) / 2, chance: () => true };
    for (const t of types) {
      try {
        let e = this.entities.makeHazard(t, this.car.s + 120, 18, rng);
        for (const x of [].concat(e || [])) { this.scene.add(x.obj); x.obj.visible = true; x.obj.traverse((o) => { o.visible = true; }); made.push(x); }
      } catch (err) { console.warn('warm', t, err); }
    }
    this.renderer.compile(this.scene, this.camera);
    for (const x of made) x.obj.removeFromParent();
  }

  buildRealmGrid() {
    const grid = document.getElementById('realmGrid');
    REALMS.forEach((r, i) => {
      const b = document.createElement('button');
      b.dataset.action = 'freeRealm'; b.dataset.realm = i;
      b.style.setProperty('--c', r.accent);
      b.innerHTML = `<span class="n">REALM ${r.numeral}</span><span class="t">${r.name}</span><span class="d">${r.subtitle}</span>`;
      grid.appendChild(b);
    });
  }

  buildSettings() {
    const menu = document.getElementById('settingsMenu');
    menu.innerHTML = '';
    const S = this.settings;
    const opts = [
      { header: 'Audio' },
      { label: 'Master Volume', key: 'master', type: 'slider' },
      { label: 'Music', key: 'music', type: 'slider' },
      { label: 'Effects', key: 'sfx', type: 'slider' },
      { label: 'Radio Voice', key: 'voice', type: 'bool' },
      { header: 'Graphics' },
      { label: 'Graphics', key: 'quality', type: 'enum', values: ['low', 'medium', 'high'] },
      { label: 'Dynamic Resolution', key: 'adaptive', type: 'bool' },
      { header: 'Gameplay' },
      { label: 'Drift Assist', key: 'driftAssist', type: 'bool' },
      { label: 'Hull Damage', key: 'damage', type: 'bool' },
      { label: 'Rear-view Mirror', key: 'mirror', type: 'bool' },
      { label: 'Camera Shake', key: 'shake', type: 'bool' },
      { label: 'Field of View', key: 'fov', type: 'range', min: 60, max: 95, step: 5 },
      { label: 'Controller Vibration', key: 'vibration', type: 'bool' },
      { label: 'Slow-Mo Moments', key: 'slowmo', type: 'bool' },
      { label: 'Ghost of Best Run', key: 'ghost', type: 'bool' },
      { header: 'Accessibility' },
      { label: 'Reduced Motion', key: 'reduceMotion', type: 'bool' },
      { label: 'Colorblind HUD', key: 'colorblind', type: 'enum', values: ['off', 'red-green', 'blue-yellow'] },
      { label: 'Subtitle Size', key: 'subs', type: 'enum', values: ['small', 'medium', 'large', 'x-large'] },
      { label: 'High-Contrast HUD', key: 'contrast', type: 'bool' },
    ];
    for (const o of opts) {
      if (o.header) { const h = document.createElement('div'); h.className = 'opt-h'; h.textContent = o.header; menu.appendChild(h); continue; }
      const el = document.createElement('div');
      el.className = 'opt';
      const render = () => {
        let v = '';
        if (o.type === 'slider') v = `<span class="slider"><i style="width:${Math.round(S[o.key] * 100)}%"></i></span>${Math.round(S[o.key] * 100)}`;
        else if (o.type === 'bool') v = S[o.key] ? 'ON' : 'OFF';
        else if (o.type === 'enum') v = S[o.key].toUpperCase();
        else v = S[o.key] + '°';
        el.innerHTML = `<span>${o.label}</span><span class="val">${v}</span>`;
      };
      el._change = (dir) => {
        if (o.type === 'slider') S[o.key] = clamp(Math.round((S[o.key] + dir * 0.1) * 10) / 10, 0, 1);
        else if (o.type === 'bool') S[o.key] = !S[o.key];
        else if (o.type === 'enum') { const i = o.values.indexOf(S[o.key]); S[o.key] = o.values[(i + dir + o.values.length) % o.values.length]; }
        else S[o.key] = clamp(S[o.key] + dir * o.step, o.min, o.max);
        render(); this.applySettings(); this.writeSave();
      };
      render();
      menu.appendChild(el);
    }
    const back = document.createElement('button'); back.dataset.action = 'back'; back.textContent = 'Back';
    menu.appendChild(back);
  }

  applySettings() {
    const S = this.settings;
    this.audio.setVolumes({ master: S.master, music: S.music, sfx: S.sfx });
    this.story.voice = S.voice;
    this.car.mods.driftAssist = S.driftAssist !== false;
    this.haptics.enabled = S.vibration !== false;
    if (!this.haptics.enabled) this.haptics.stop();
    const cl = document.body.classList;
    cl.toggle('reduce-motion', !!S.reduceMotion);
    cl.toggle('hc', !!S.contrast);
    cl.toggle('cb-rg', S.colorblind === 'red-green');
    cl.toggle('cb-by', S.colorblind === 'blue-yellow');
    for (const k of ['small', 'medium', 'large', 'x-large']) cl.toggle('subs-' + k, S.subs === k);
    // popups pass their colour in: heal-green and damage-red are swapped for colours the setting can tell apart
    this.hud.colorMap = S.colorblind === 'red-green' ? { '#7affa8': '#7cc8ff', '#ff6a7a': '#ff9a3c', '#9ad8ff': '#b8e4ff' }
      : S.colorblind === 'blue-yellow' ? { '#ffcf6a': '#ff8ac8', '#9ad8ff': '#7affe0', '#ffd88a': '#ffb0d8' } : null;
    if (S.ghost === false) this.ghost.hide();
    // Hull Damage off: the car is made whole on the spot (and from then on the hull cannot go down)
    if (S.damage === false && this._hull < 100) { this._hull = 100; if (this.crack) this.crack.clear(); if (this.run) this.run.repairing = false; }
    const q = QUALITY[S.quality];
    this.quality = q;
    if (!S.adaptive) this.resScale = 1;
    this.atmo.sun.shadow.mapSize.set(q.shadow, q.shadow);
    if (this.atmo.sun.shadow.map) { this.atmo.sun.shadow.map.dispose(); this.atmo.sun.shadow.map = null; }
    this.resize();
  }

  resize() {
    // a minimised or hidden window can report a size of zero, which would poison the camera with NaNs
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    const pr = Math.max(0.5, Math.min(devicePixelRatio || 1, this.quality ? this.quality.pr : 1) * (this.resScale || 1));
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, pr);
    // (MSAA on the half-float composer targets is unreliable with the far-plane sky; FXAA instead)
    if (this.quality) this.post.fxaa.enabled = this.quality.fxaa;
    this.fx.setScale(this.renderer, this.camera);
    const hpx = h * pr;
    this.weather.setScale(hpx / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)));
  }

  // ---------------------------------------------------------------- runs
  sequenceFor(mode, startRealm) {
    // story: the realms in STORY_ORDER, one block of chunks each, then round again (Unbound laps).
    // stage = position in that order; start/len = the block's chunks (the track uses them to know how far
    // through a realm it is)
    if (mode === 'story') return storyStage;
    return () => ({ realm: startRealm, cycle: 1, stage: 0, start: 0, len: Infinity });
  }
  difficultyAt(ci) {
    if (this.mode === 'story') {
      const st = storyStage(ci);
      const cyc = st.cycle - 1, inC = st.stage, prog = (Math.max(0, ci) - st.start) / st.len;
      // the story is a single pass, so it climbs further within it than a lap used to
      return clamp(0.08 + inC * 0.105 + cyc * 0.4 + prog * 0.06, 0, 1.5);
    }
    return this.mode === 'free' ? 0.35 : 0.15;
  }

  startRun(mode, startRealm = 0) {
    this.endFilm(); // (a new run never starts under the ending)
    this.mode = mode;
    const seed = (Math.random() * 1e9) | 0;
    this.track = new Track(seed, this.sequenceFor(mode, startRealm), (ci) => this.difficultyAt(ci));
    this.car.setTrack(this.track);
    for (const p of this.portalVisuals) p.dispose?.();
    this.portalVisuals.length = 0;
    this.entities.reset();
    this.world.reset(this.track, 0);
    this.fx.clear();
    this.crack.clear();
    this.story.reset();
    this.track.generateUntil(1800);
    const startS = 24;
    this.run = {
      safeUntil: mode === 'attract' ? 1e12 : mode === 'story' ? 420 : 320,
      score: 0, mult: 1, multTimer: 0, combo: 0, comboTimer: 0, dist: 0, shards: 0, nearMisses: 0, bestAir: 0, topSpeed: 0, realms: 0, time: 0,
      startS, lastS: startS, veyDone: {}, hintStage: 0, countdown: 0, invuln: 0, firstBoost: false, firstShard: false,
      sandstorm: 0, nextStorm: 30 + Math.random() * 30, nextLightning: 6 + Math.random() * 10, ended: false, unbound: false,
    };
    this.hull = 100;
    this.hud.items('');
    this.energyRef.value = 60;
    for (const k in this.powerups) this.powerups[k] = 0;
    this.unravelS = startS - 380;
    this.gap = 1e9;
    // ECHO drives off the line, then hands the wheel over gradually
    this.startHandover(mode === 'attract' ? 0 : 2.4, 3.6);
    this.pendingHop = false;
    this.world.update(startS, 64);
    const info = this.track.chunkInfo(0);
    this.realmIndex = info.realm; this.cycle = info.cycle; this.stage = info.stage || 0;
    this.overReason = null; this.pull = 0; this.car.mods.pull = 0; this.post.u.uWhite.value = 0;
    this.realm = REALMS[info.realm];
    this.difficulty = this.difficultyAt(0);
    this.car.reset(startS, mode === 'attract' ? 0 : -this.track.widthAt(startS) * 0.18, mode === 'attract' ? 26 : 0);
    this.car.setRealm(this.realm);
    this.applyRealm(info.realm, true);
    this.camQuat.copy(this.car.quat);
    this.acc = 0;
    this.trauma = 0;
    this.lookBack = 0;
    this.story.cycle = 1;
    this.lineToken = (this.lineToken || 0) + 1;
    this.slow = null; this.fovKick = 0; this.aberrKick = 0; this.radialKick = 0;
    this.kit.reset();
    // the ghost records story runs; playback starts at run time zero
    if (mode === 'story') this.ghost.start(); else this.ghost.stopRecording();
    this.ghost.hide();
    this.hud.ghost(null);
  }

  applyRealm(ri, instant = false) {
    const r = REALMS[ri];
    this.realm = r; this.realmIndex = ri;
    const riftBoost = this.mode === 'story' ? Math.min(0.6, (this.cycle - 1) * 0.25) : 0;
    this.atmo.blendRate = instant ? 50 : 1.6;
    this.atmo.setRealm(ri, instant, riftBoost);
    this.weather.setRealm(r, instant);
    setRealmUniforms(r);
    this.car.setRealm(r);
    this.carModel.setMode(r.mode.name, instant);
    this.carModel.setAccent(r.accentHex);
    this.audio.setRealm(r);
    if (this.audio.music) this.audio.music.setStyle(this.state === 'title' || this.mode === 'attract' ? 'title' : r.id);
    this.hud.setRealm(ri, this.mode === 'story' ? this.cycle : 0, this.mode === 'story' ? this.engineOutput() : null);
    const pp = this.post.u;
    this.post.bloom.strength = r.bloom.strength; this.post.bloom.radius = r.bloom.radius; this.post.bloom.threshold = r.bloom.threshold;
    pp.uSat.value = r.grade.sat; pp.uContrast.value = r.grade.contrast; pp.uTint.value.set(...r.grade.tint);
    this.renderer.toneMappingExposure = r.exposure;
  }
  engineOutput() { return [100, 64, 27, 0][Math.min(3, this.cycle - 1)] ?? 0; }

  makePortal(feat) {
    const p = new Portal(this.scene, this.track, feat);
    this.portalVisuals.push(p);
    const dispose = p.dispose.bind(p);
    p.dispose = () => { dispose(); const i = this.portalVisuals.indexOf(p); if (i >= 0) this.portalVisuals.splice(i, 1); };
    return p;
  }

  // ---------------------------------------------------------------- menus & flow
  showTitle() {
    this.state = 'title';
    if (this.mode !== 'attract') this.startRun('attract', Math.floor(Math.random() * 8));
    this.hud.showHud(false);
    this.hud.fade(0, 0.8);
    this.menus.stack.length = 0;
    this.menus.show('title', false);
    const s = this.save;
    const rec = [];
    if (s.best) rec.push(`Best score ${Math.floor(s.best).toLocaleString('en-US')}`);
    if (s.bestDist) rec.push(`Longest run ${(s.bestDist / 1000).toFixed(1)} km`);
    if (s.furthest != null) rec.push(`Furthest: ${REALMS[s.furthest % 8].name}${s.furthestCycle > 1 ? ' · Lap ' + roman(s.furthestCycle) : ''}`);
    if (s.completed) rec.push('★ The Engine is silent');
    document.getElementById('records').innerHTML = rec.join('<br>');
    this.attractTimer = 0;
    if (this.audio.music) this.audio.music.setStyle('title');
    this.showcase.t = 0; this.showcase.cam = false;
    this.ghost.hide(); this.haptics.stop();
  }

  onMenu(a, el) {
    this.ensureAudio();
    switch (a) {
      case 'story': this.playIntro(); break;
      case 'free': this.menus.show('free'); break;
      case 'freeRealm': this.beginPlay('free', +el.dataset.realm); break;
      case 'settings': this.menus.show('settings'); break;
      case 'controls': this.menus.show('controls'); break;
      case 'resume': this.resume(); break;
      case 'restart': this.endFilm(); this.beginPlay(this.mode === 'free' ? 'free' : 'story', this.mode === 'free' ? this.freeRealm : 0); break;
      case 'quit': this.stopCrawl(); this.menus.hideAll(); this.hud.fade(1, 0.4); setTimeout(() => { this.endFilm(); this.showTitle(); }, 420); break;
      case 'unbound':
        // out of the film and back onto the road: the far side of the dark, lap two
        this.stopCrawl(); this.menus.hideAll(); this.hud.fade(1, 0.35);
        setTimeout(() => {
          this.endFilm(); this.run.unbound = true; this.state = 'playing'; this.hud.showHud(true); this.hud.fade(0, 0.9);
          this.syncRealmFromTrack(false);
          // the car went into the hole at three hundred kilometres an hour: it comes out on the road, at a
          // speed the road can take, with ECHO holding the wheel for a moment
          const car = this.car;
          car.reset(car.s + 12, 0, 30); this.camQuat.copy(car.quat); this.run.invuln = 3; this.run.lastS = car.s;
          this.unravelS = Math.min(this.unravelS, car.s - 380);
          this.startHandover(1.2, 1.6);
        }, 380);
        break;
      case 'back-key': if (this.state === 'intro') this.finishIntro(); break;
    }
  }

  playIntro() {
    this.menus.show('intro');
    this.state = 'intro';
    const crawl = document.getElementById('crawl');
    crawl.innerHTML = INTRO.map((t, i) => `<p class="${i === INTRO.length - 1 ? 'final' : ''}">${t}</p>`).join('');
    this.introTimers = this.crawl(crawl.querySelectorAll('p'), INTRO, {
      first: 500, pace: (text) => 900 + text.length * 38,
      onLast: () => this.audio.play('portal', { vol: 0.5 }),
      onDone: () => this.finishIntro(), tail: 1800,
    });
    this.audio.music?.setStyle('title');
  }
  finishIntro() {
    if (this.state !== 'intro') return;
    this.stopCrawl();
    this.beginPlay('story', 0);
  }
  stopCrawl() {
    for (const id of this.introTimers || []) clearTimeout(id);
    for (const id of this.endingTimers || []) clearTimeout(id);
    this.introTimers = this.endingTimers = null;
    if (this.story.clips.speaking) { this.story.clips.stop(); this.audio.duck(1, 0.01); }
  }
  /**
   * Reveal story paragraphs one at a time. With the radio voice on, each one is read aloud and the next waits
   * for the narrator to finish; otherwise `pace(text)` sets the rhythm. Returns the timers so a skip can cancel.
   */
  crawl(ps, texts, { first = 400, pace, onLast, onDone, tail = 0 } = {}) {
    const clips = this.story.clips, timers = [];
    let t = first, narrated = 0;
    ps.forEach((p, i) => {
      const spoken = this.story.voice && this.audio.ctx ? clips.duration('NARRATOR', texts[i]) : 0;
      if (spoken) clips.prepare('NARRATOR', texts[i]);
      timers.push(setTimeout(() => {
        p.classList.add('on');
        if (spoken) clips.play('NARRATOR', texts[i]);
        if (i === ps.length - 1 && onLast) onLast();
      }, t));
      narrated += spoken;
      t += spoken ? spoken * 1000 + 480 : pace(texts[i]);
    });
    if (narrated) this.audio.duck(0.5, t / 1000);
    if (onDone) timers.push(setTimeout(onDone, t + tail));
    return timers;
  }

  beginPlay(mode, realm = 0) {
    this.menus.hideAll();
    this.hud.fade(1, 0.35);
    this.state = 'loadingRun';
    if (mode === 'free') this.freeRealm = realm;
    setTimeout(() => {
      this.startRun(mode, realm);
      this.state = 'playing';
      this.hud.showHud(true);
      this.hud.fade(0, 0.9);
      this.audio.music?.setStyle(this.realm.id);
      const r = this.realm;
      this.hud.banner(mode === 'story' ? `REALM ${r.numeral} · CYCLE ${roman(this.cycle)}` : `FREE DRIVE · REALM ${r.numeral}`, r.name, r.subtitle, r.mode.name + ' MODE · ' + r.mode.desc, 4.5, r.numeral);
      if (mode === 'story' && this.ghost.hasBest && this.settings.ghost !== false) setTimeout(() => this.hud.hint('Your <b>GHOST</b> is driving your best run · beat it', 4), 7000);
      if (mode === 'story') {
        this.story.say(LINES.handover);
        const token = ++this.lineToken;
        setTimeout(() => { if (token === this.lineToken && this.mode === 'story') this.story.say(REALM_LINES[STORY_ORDER[0]][0]); }, 6500);
      }
      this.hud.hint('ECHO is driving · take over with <b>W A S D</b> or the stick', 5.5);
      this.renderer.compile(this.scene, this.camera);
    }, 380);
  }

  pause() {
    if (this.state !== 'playing' && this.state !== 'countdown') return;
    this.prevState = this.state;
    this.state = 'paused';
    this.menus.stack.length = 0;
    this.menus.show('pause', false);
    document.getElementById('pauseInfo').textContent = `${this.realm.name} · ${(this.run.dist / 1000).toFixed(2)} km · ${Math.floor(this.run.score).toLocaleString('en-US')} pts`;
    this.audio.duck(0.35, 1000);
    this.story.pauseVoice();
    this.haptics.stop();
  }
  resume() {
    this.menus.hideAll();
    this.state = this.prevState || 'playing';
    this.audio.duck(1, 0.01);
    this.story.resumeVoice();
  }

  gameOver(reason) {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this.dyingT = 0;
    this.overReason = reason;
    if (reason === 'consumed') {
      // the storm has the car: it comes apart, and everything burns out to white
      this.atmo.flash(2); this.audio.play('portal', { vol: 0.9 }); this.audio.play('explosion', { vol: 0.9 });
      this.crack.impact(1.6); this.trauma = 1;
      const p = this.car.pos, cols = [0x10161c, 0x2a3440, 0x8a96a2, this.realm.accentHex];
      for (let k = 0; k < 4; k++) this.fx.chunks(p.clone().add(_v.set((Math.random() - 0.5) * 2, 0.3 + Math.random(), (Math.random() - 0.5) * 3)), cols[k], 12, 13, 0.45);
      this.fx.burst(p, 70, 0xd0a0ff, 14, 1.2, 0.5);
      this.post.u.uFlash.value = 0.45; this.post.u.uFlashCol.value.set(1, 1, 1);
    }
    else { this.fx.explosion(this.car.pos, 1.6); this.audio.play('explosion', { vol: 1.3 }); this.trauma = 1; }
    this.story.reset();
    this.kit.stop();
    this.story.say(reason === 'consumed' ? LINES.consumed : LINES.destroyed);
    this.haptics.pulse(1, 1, 900, 5);
    this.slow = null;
    this.newGhost = this.mode === 'story' && !this.run.unbound && this.ghost.finish(this.run, false);
    // records
    const s = this.save, r = this.run;
    this.newBest = r.score > (s.best || 0);
    s.best = Math.max(s.best || 0, r.score);
    s.bestDist = Math.max(s.bestDist || 0, r.dist);
    const reach = (this.cycle - 1) * STORY_ORDER.length + (this.stage || 0);
    if (s.furthestIdx == null || reach > s.furthestIdx) { s.furthestIdx = reach; s.furthest = this.realmIndex; s.furthestCycle = this.cycle; }
    this.writeSave();
  }
  showGameOver() {
    this.state = 'over';
    this.hud.showHud(false);
    const r = this.run;
    document.getElementById('overTitle').textContent = this.overReason === 'consumed' ? 'Consumed by the Unraveling' : 'Kestrel Destroyed';
    document.getElementById('overEcho').textContent = this.overReason === 'consumed'
      ? '"The Unraveling feeds on stillness." Keep your speed up and your line clean.'
      : '"We are held together by optimism and two bolts." Grab hull patches and use the shield.';
    document.getElementById('overStats').innerHTML = this.statsHtml();
    document.getElementById('newBest').classList.toggle('on', !!this.newBest);
    document.getElementById('newBest').textContent = this.newBest ? (this.newGhost ? 'NEW BEST · NEW GHOST SAVED' : 'NEW BEST') : '';
    if (this.newGhost && !this.newBest) { document.getElementById('newBest').classList.add('on'); document.getElementById('newBest').textContent = 'NEW GHOST SAVED'; }
    this.haptics.stop();
    this.menus.stack.length = 0;
    this.menus.show('gameover', false);
  }
  statsHtml(brief = false) {
    const r = this.run;
    if (brief) {
      return [['Score', Math.floor(r.score).toLocaleString('en-US')], ['Distance', (r.dist / 1000).toFixed(1) + ' km'], ['Time', `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`],
        ['Top Speed', Math.round(r.topSpeed * 3.6) + ' km/h'], ['Rift Shards', r.shards]].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
    }
    const items = [
      ['Score', Math.floor(r.score).toLocaleString('en-US')], ['Distance', (r.dist / 1000).toFixed(2) + ' km'], ['Reached', `${this.realm.name}`],
      ['Rift Shards', r.shards], ['Near Misses', r.nearMisses], ['Best Air', r.bestAir.toFixed(1) + ' s'],
      ['Top Speed', Math.round(r.topSpeed * 3.6) + ' km/h'], ['Realms Crossed', r.realms], ['Time', `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`],
    ];
    return items.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  }

  /**
   * The car has gone into the hole with the Keystone aboard: the game's world stops being drawn, and the
   * ending is shown (fx/ending.js). Whatever the radio was saying finishes over the first of it.
   */
  beginEnding() {
    const run = this.run;
    run.ended = true;
    this.state = 'ending';
    this.hud.showHud(false);
    this.kit.stop();
    this.story.queue.length = 0; this.story.current = null; this.story.timer = 0;
    this.save.completed = true;
    if (!run.unbound) this.ghost.finish(run, true);
    this.ghost.hide(); this.hud.ghost(null);
    this.haptics.stop();
    this.save.best = Math.max(this.save.best || 0, run.score);
    this.writeSave();
    this.audio.play('portal', { vol: 1 });
    this.pull = 0; this.car.mods.pull = 0;
    this.hud.el.letterbox.classList.add('cine');
    const complete = (run.logs || []).length === LOGS.length && (run.recs || []).length === RECORDERS.length;
    this.film = new Ending(this, { complete, onCard: () => this.showEndCard() });
    this.film.start();
  }
  /** The film has run (or been skipped): stats and the way on, under the title. */
  showEndCard() {
    const run = this.run, nl = (run.logs || []).length, nr = (run.recs || []).length;
    document.getElementById('endStats').innerHTML = this.statsHtml(true);
    const all = nl === LOGS.length && nr === RECORDERS.length;
    document.getElementById('endFound').innerHTML = `<b>ARCHIVE LOGS ${nl} / ${LOGS.length}</b> &nbsp;·&nbsp; <i>FLIGHT RECORDERS ${nr} / ${RECORDERS.length}</i>`
      + (all ? ' &nbsp;·&nbsp; <em>EVERY RECORDING FOUND</em>' : ' &nbsp;·&nbsp; find them all to hear the last transmission');
    this.hud.el.letterbox.classList.remove('cine');
    this.menus.stack.length = 0;
    this.menus.show('ending', false);
  }
  /** Take the film down and give the screen back to the game's own scene. */
  endFilm() {
    if (!this.film) return;
    this.film.dispose();
    this.film = null;
    this.hud.el.letterbox.classList.remove('cine');
    if (this.story.clips.speaking) this.story.clips.stop();
    this.audio.duck(1, 0.01);
    this.audio.setRealm(this.realm);
    this.applyRealm(this.realmIndex, true);
  }

  // ---------------------------------------------------------------- gameplay events
  get shakeOn() { return this.settings.shake && !this.settings.reduceMotion; }
  shake(v) { if (this.shakeOn) this.trauma = Math.min(1, this.trauma + v); }

  /**
   * A slow-motion moment: time drops to `scale` for a beat, then eases back. A flash and a lens punch mark it.
   * There is a cooldown, so a string of near misses gives one slow-down, not a slide show.
   */
  slowmo(scale, dur, { force = false } = {}) {
    if (this.state !== 'playing' || this.mode === 'attract' || this.settings.slowmo === false) return;
    if (!force && this.time < this.slowCool) return;
    this.slow = { t: 0, dur, scale };
    this.slowCool = this.time + dur + 2.5;
    this.fovKick = Math.max(this.fovKick, 7);
    if (!this.settings.reduceMotion) {
      this.aberrKick = Math.max(this.aberrKick, 0.9);
      this.post.u.uFlash.value = Math.max(this.post.u.uFlash.value, 0.16); this.post.u.uFlashCol.value.set(1, 1, 1);
    }
    this.audio.play('whoosh', { vol: 0.55 });
  }
  /** Time scale for this frame: held at the slow value for the first 40%, then eased back to full speed. */
  slowScale(dt) {
    const s = this.slow;
    if (!s) return 1;
    s.t += dt;
    const x = s.t / s.dur;
    if (x >= 1) { this.slow = null; return 1; }
    return lerp(s.scale, 1, smoothstep(0.4, 1, x));
  }

  addScore(pts) { this.run.score += pts * this.run.mult; }
  bumpMult(by) {
    const r = this.run;
    r.mult = Math.min(8, r.mult + by);
    r.multTimer = 6;
  }

  onShard(sh) {
    const r = this.run;
    if (this.mode === 'attract') { this.fx.shardPickup(sh.p); return; }
    r.shards++;
    r.combo = r.comboTimer > 0 ? r.combo + 1 : 0;
    r.comboTimer = 1.6;
    this.energyRef.value = Math.min(100, this.energyRef.value + 5);
    this.addScore(25);
    if (r.combo > 0 && r.combo % 8 === 0) { this.bumpMult(0.5); this.hud.popup(`SHARD CHAIN x${r.combo}`, '', '#7ff4ff'); }
    this.fx.shardPickup(sh.p);
    this.audio.play('shard', { combo: r.combo, vol: 0.9 });
    this.haptics.pulse(0, 0.14, 30, 0);
    if (!r.firstShard && this.mode === 'story') { r.firstShard = true; this.story.bark('firstShard', 999); }
  }

  onPowerup(e) {
    if (e.type === 'missile') {
      // a missile pod: two more for the launcher
      const before = this.kit.ammo;
      this.kit.ammo = Math.min(this.kit.maxAmmo, this.kit.ammo + 2);
      this.audio.play('powerup', { vol: 0.7 }); this.haptics.pulse(0.1, 0.45, 110, 1);
      this.fx.pickupRing(e.obj.position, 0xffb45a);
      this.hud.popup(this.kit.ammo > before ? `+${this.kit.ammo - before} MISSILE${this.kit.ammo - before > 1 ? 'S' : ''}` : 'LAUNCHER FULL', '', '#ffb45a');
      this.addScore(80);
      return;
    }
    if (e.type === 'cell') {
      // a hull cell: a small repair lying on the road
      this.hull = Math.min(100, this.hull + CELL_HULL);
      this.audio.play('repair', { vol: 0.6 });
      this.fx.pickupRing(e.obj.position, 0x5aff8a);
      this.hud.popup(`+${CELL_HULL} HULL`, '', '#7affa8');
      this.addScore(50);
      return;
    }
    const t = e.type, def = POWERUPS[t];
    this.audio.play('powerup');
    this.haptics.pulse(0.1, 0.45, 110, 1);
    this.fx.pickupRing(e.obj.position, def.color);
    this.hud.popup(def.name, def.desc, def.css);
    this.addScore(200);
    switch (t) {
      case 'shield': this.powerups.shield = def.dur; break;
      case 'overdrive': this.powerups.overdrive = def.dur; this.energyRef.value = 100; this.audio.play('boostStart'); break;
      case 'magnet': this.powerups.magnet = def.dur; break;
      case 'repair': this.hull = Math.min(100, this.hull + 40); this.crack.clear(); this.audio.play('repair'); break;
      case 'chrono': this.powerups.chrono = def.dur; this.kit.time = 100; this.audio.play('chrono'); break;
      case 'shockwave': {
        const n = this.entities.shockwave(190);
        this.audio.play('shock'); this.shake(0.5); this.atmo.flash(0.6);
        this.haptics.pulse(1, 0.8, 420, 3);
        this.fx.pickupRing(this.car.pos, 0xffe14a);
        if (n) this.addScore(n * 100);
        break;
      }
    }
    if (this.mode === 'story') this.story.bark(t, 40);
  }

  onRing(ring) {
    this.car.padTimer = 1.0;
    this.energyRef.value = Math.min(100, this.energyRef.value + 15);
    this.addScore(150); this.bumpMult(0.25);
    this.audio.play('ring');
    this.haptics.pulse(0.25, 0.7, 180, 2);
    this.fx.pickupRing(ring.obj.position, this.realm.accentHex);
    this.hud.popup('BOOST RING', '+150', this.realm.accent);
  }

  /** A slab of the broken road is kicked from below: it jumps, and light and grit burst from its cracks. */
  kickSlab(s, d, amp) {
    if (!this.world.shiftSlab(s, d, 'jolt', amp)) return;
    const p = this.track.pointAt(s, d, 0.4, new THREE.Vector3());
    const molten = this.realm.physics.lava != null;
    this.fx.sparks(p, _v2.set(0, 1, 0), 14, molten ? 0xff8a2a : 0xe060ff, 9, 0.5);
    this.fx.dust(p, molten ? 0x4a2a1c : 0x6a6058, 6, 2.6, 2);
    if (molten) for (let k = 0; k < 5; k++) this.fx.glow.spawn(p.x + (Math.random() - 0.5) * 2, p.y, p.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 6, 5 + Math.random() * 6, (Math.random() - 0.5) * 6, 0.9, 0.9, 0.2, 3.4, 1.1, 0.15, 1, 0.3, 1);
    const dist = p.distanceTo(this.car.pos);
    this.audio.play('thud', { vol: clamp(1.1 - dist / 55, 0.15, 1), pan: clamp((d - this.car.d) / 10, -1, 1) });
    if (dist < 30) { this.shake(clamp(0.3 - dist / 110, 0.04, 0.3)); this.haptics.pulse(clamp(0.6 - dist / 50, 0.1, 0.6), 0.2, 110, 1); }
  }

  /** The Keystone is aboard: from here the hole in the sky does the driving. */
  onKeystone(e) {
    const run = this.run;
    run.keystone = true;
    this.addScore(5000); this.energyRef.value = 100; this.hull = Math.min(100, this.hull + 40);
    this.audio.play('portal', { vol: 0.9 }); this.audio.play('repair');
    this.atmo.flash(1.4); this.post.u.uFlash.value = 1; this.post.u.uFlashCol.value.set(1, 0.9, 0.6);
    this.fx.pickupRing(e.obj.position, 0xffd88a);
    this.hud.popup('KEYSTONE ABOARD', '+5000', '#ffd88a');
    this.haptics.pulse(0.8, 1, 900, 4);
    this.slowmo(0.25, 1.1, { force: true });
    this.hud.goal('KEYSTONE ABOARD');
    this.hud.hint('The hole is pulling · there is no steering out of it', 4.5);
    this.story.say(LINES.keystone, true);
  }

  /** A story pickup: one of Vey's archive logs (the Institute) or Kestrel One's flight recorders (orbit). */
  onStoryItem(e) {
    const run = this.run, log = e.item === 'log';
    const set = log ? LOGS : RECORDERS, got = log ? (run.logs || (run.logs = [])) : (run.recs || (run.recs = []));
    if (got.includes(e.index)) return;
    got.push(e.index);
    const it = set[e.index], col = log ? 0xff9ad8 : 0xffb45a, css = log ? '#ff9ad8' : '#ffb45a';
    this.addScore(1000); this.energyRef.value = Math.min(100, this.energyRef.value + 20);
    this.audio.play('static'); this.audio.play('powerup', { vol: 0.7 });
    this.fx.pickupRing(e.obj.position.clone().add(_v.set(0, log ? 2 : 0, 0)), col);
    this.fx.burst(e.obj.position.clone().add(_v.set(0, log ? 2.4 : 0, 0)), 26, col, 9, 0.7, 0.35);
    this.post.u.uFlash.value = Math.max(this.post.u.uFlash.value, 0.25); this.post.u.uFlashCol.value.set(col);
    this.hud.popup(log ? `ARCHIVE · ${it.tag}` : `FLIGHT RECORDER · ${it.tag}`, `${got.length} of ${set.length}`, css);
    this.story.say([it.line, ...(it.after || [])]);
    if (got.length === set.length) {
      this.addScore(4000);
      setTimeout(() => this.hud.popup(log ? 'ARCHIVE COMPLETE' : 'EVERY RECORDER FOUND', `+${Math.round(4000 * run.mult)}`, css), 900);
    }
    this.itemsChip();
  }
  /** The chip beside the realm name: how many of this realm's recordings are aboard. */
  itemsChip() {
    const run = this.run, id = this.realm.id, on = this.mode === 'story' && this.cycle === 1 && (this.state === 'playing' || this.state === 'countdown');
    if (on && id === 'lab') this.hud.items(`ARCHIVE ${(run.logs || []).length}/${LOGS.length}`, 'log');
    else if (on && id === 'space') this.hud.items(`RECORDERS ${(run.recs || []).length}/${RECORDERS.length}`, 'recorder');
    else this.hud.items('');
  }

  /** The Keystone's cradle, from the end of the Engine bore: it rides in the hold from here. */
  onCradle(e) {
    const run = this.run;
    run.cradle = true;
    this.addScore(2000); this.energyRef.value = 100;
    this.audio.play('powerup'); this.audio.play('repair', { vol: 0.6 });
    this.atmo.flash(0.8); this.post.u.uFlash.value = 0.6; this.post.u.uFlashCol.value.set(1, 0.85, 0.5);
    this.fx.pickupRing(e.obj.position, 0xffd88a);
    this.hud.popup('CRADLE ABOARD', '+2000', '#ffd88a');
    this.haptics.pulse(0.6, 0.8, 500, 4);
    this.shake(0.25);
    this.story.say(LINES.cradle);
  }

  /** One hoop of the launch rail: it throws the car forward. The last three count the launch down. */
  onLaunchHoop(n, total) {
    const car = this.car;
    car.padTimer = Math.max(car.padTimer, 0.85);
    this.energyRef.value = Math.min(100, this.energyRef.value + 12);
    this.audio.play('pad', { vol: 0.8 });
    this.shake(0.12);
    this.haptics.pulse(0.35, 0.8, 200, 2);
    this.post.u.uFlash.value = Math.max(this.post.u.uFlash.value, 0.18); this.post.u.uFlashCol.value.set(0.4, 0.95, 1);
    const left = total - 1 - n;
    if (left <= 3 && this.mode === 'story') this.hud.popup(left ? `LAUNCH · ${left}` : 'LAUNCH', '', '#7ff4ff');
    if (left === 0) { this.audio.play('boostStart'); this.atmo.flash(1); this.haptics.pulse(1, 1, 700, 4); }
  }

  /** The last act's beats: what is pointed out, and when, on the way through the Institute and orbit. */
  storyBeats(k) {
    const run = this.run, id = this.realm.id, sp = this.realm.setPieces;
    const once = (key) => (run[key] ? false : (run[key] = true));
    if (id === 'lab') {
      if (k >= 4 && once('hintLog')) this.hud.hint('An <b>ARCHIVE LOG</b> is still playing ahead · drive through the hologram to hear it', 6);
      if (k >= sp.hall[0] + 1 && once('hallLine')) { this.story.say(LINES.engineHall); this.hud.popup('MERIDIAN ENGINE', 'PRIMARY BORE', '#ffd88a'); }
      if (k >= sp.rail[0] && once('hintRail')) { this.hud.hint('<b>LAUNCH RAIL</b> · keep the throttle down · the fold is open at the end of it', 6); this.audio.play('alarm'); }
    } else if (id === 'space') {
      if (k >= 4 && once('hintWin')) this.hud.hint('The fold is worn thin here · those are the realms you crossed', 6);
      if (k >= 19 && once('hintRec')) this.hud.hint('A <b>FLIGHT RECORDER</b> is pinging ahead · fly through it to hear it', 6);
      if (k >= 35 && once('hintWreck')) this.hud.popup('WRECK AHEAD', 'KESTREL MK-I', '#ffb45a');
    }
  }

  /** A gate, barricade or bridge is out of the way (hacked open, blown apart, or lowered). */
  onBlockerCleared(e, how) {
    if (this.mode === 'attract') return;
    this.addScore(300); this.bumpMult(0.25);
    const label = how === 'bridge' ? 'BRIDGE DOWN' : how === 'hack' ? 'GATE OPEN' : e.blocker === 'BARRICADE' ? 'BARRICADE DOWN' : 'GATE BLOWN';
    this.hud.popup(label, `+${Math.round(300 * this.run.mult)}`, how === 'blast' ? '#ffcf6a' : '#7ff4ff');
    this.haptics.pulse(how === 'blast' ? 0.8 : 0.3, 0.6, how === 'blast' ? 380 : 200, 2);
  }
  /** The hack beam got through: the lock gives, or the bridge starts to come down. */
  onHacked(e) {
    this.audio.play('uiSelect', { ui: true }); this.audio.play('powerup', { vol: 0.45 });
    this.fx.pickupRing(e.aim(_v.clone()), 0x5ff6ff);
    this.hud.popup('ACCESS GRANTED', e.blocker === 'BRIDGE UP' ? 'bridge lowering' : '', '#7ff4ff');
    this.addScore(150);
  }
  /** Through a fan without touching a blade. */
  onFanThreaded() {
    if (this.mode === 'attract') return;
    this.addScore(400); this.bumpMult(0.5);
    this.hud.popup('THREADED THE FAN', `+${Math.round(400 * this.run.mult)}`, '#9ad8ff');
    this.audio.play('whoosh', { vol: 0.7 }); this.haptics.pulse(0.15, 0.7, 160, 2);
  }

  /** Ploughed through something harmless (lab clutter). */
  onClutter() {
    if (this.mode === 'attract') return;
    const run = this.run;
    run.smashed = (run.smashed || 0) + 1;
    this.addScore(20);
    this.shake(0.05);
    if (run.smashed % 5 === 0) this.hud.popup(`SMASH x${run.smashed}`, `+${Math.round(100 * run.mult)}`, this.realm.accent);
    if (run.smashed === 3 && this.mode === 'story') this.story.bark('clutter', 60);
  }

  onNearMiss(e) {
    this.run.nearMisses++;
    // a zip on the fast motor, and the moment held in slow motion
    this.haptics.pulse(0.05, 0.6, 80, 1);
    this.slowmo(0.3, 0.55);
    this.addScore(150); this.bumpMult(0.5);
    this.hud.popup('NEAR MISS', `+${Math.round(150 * this.run.mult)}`, '#ffcf6a');
    this.audio.play('nearMiss', { pan: e.pan() });
    if (Math.random() < 0.3) this.story.bark('nearMiss', 30);
  }

  /**
   * Speed-aware collision. The car and the obstacle exchange momentum from their real closing speed and
   * masses, and damage scales with that closing speed (the listed damage is what a 144 km/h hit costs).
   * Returns 'hit' for a real crash, 'bump' for a touch too slow to hurt, 'ignored' while invulnerable.
   */
  onEntityHit(e, hit) {
    const car = this.car, run = this.run;
    if (run.invuln > 0 && !hit.wall) return 'ignored';
    const shield = this.powerups.shield > 0;
    const armor = this.realm.physics.armor && (e.kind === 'obstacle' || e.weight === 'heavy') ? this.realm.physics.armor : 1;
    const f = this.track.frameAt(car.s, this.hitFrame || (this.hitFrame = makeFrame()));
    const n = hit.normal ? hit.normal.clone() : new THREE.Vector3();
    // side-on contacts shove the car along the road plane; coming down on top of something keeps the true
    // normal, so what counts there is how hard the car lands on it
    const onTop = n.dot(f.n);
    if (onTop < 0.6 || hit.wall || hit.blast != null) n.addScaledVector(f.n, -onTop);
    if (n.lengthSq() < 0.01) n.copy(f.t).negate();
    n.normalize();
    const speedFactor = (v) => clamp(Math.pow(v / 40, 1.5), 0, 2);
    let closing = 0, dmg = 0;
    if (hit.burn) {
      // lasers, fire, live floor: energy, not momentum
      dmg = e.damage; closing = 0;
      car.vel.multiplyScalar(0.86);
    } else if (hit.blast != null) {
      // explosion: how close you were is what counts
      dmg = e.damage * (0.3 + 0.7 * hit.blast);
      closing = 45 * hit.blast;
      car.vel.addScaledVector(n, 9 * hit.blast).addScaledVector(f.n, 3 * hit.blast);
    } else if (hit.wall) {
      // drove into a closed blast door: it does not move
      const vF = car.vel.dot(f.t);
      closing = Math.abs(vF);
      car.vel.addScaledVector(f.t, -vF * 1.25);
      car.pos.addScaledVector(f.t, -Math.sign(vF || 1) * 1.2);
      dmg = e.damage * speedFactor(closing);
    } else {
      // anything that breaks apart on this hit soaks up the blow instead of throwing the car back
      const approach = -(hit.vel ? _hitV.subVectors(car.vel, hit.vel) : _hitV.copy(car.vel)).dot(n);
      const breaks = e.breakable || (e.shatterSpeed > 0 && approach > e.shatterSpeed);
      let m = shield ? 40 : e.massKg;
      if (breaks && !isFinite(m)) m = 800;
      closing = car.collideWith(hit.contact || hit.point, n, hit.vel || null, isFinite(m) ? 1 / m : 0, shield ? 0.1 : breaks ? 0.05 : 0.25);
      if (breaks) closing = Math.max(closing, approach);
      if (hit.pen > 0) car.pos.addScaledVector(n, Math.min(hit.pen, 1.5));
      dmg = e.damage * armor * (e.touchy ? Math.max(1, speedFactor(closing)) : speedFactor(closing));
    }
    if (shield) dmg = 0;
    const soft = !hit.burn && !e.touchy && hit.blast == null;
    // a touch at walking pace is a bump, not a crash
    if (soft && closing < 4) {
      if (closing > 1) this.audio.play('wall', { vol: 0.2 + closing * 0.06, pan: e.pan ? e.pan() : 0 });
      return 'bump';
    }
    const info = { ...hit, closing, damage: dmg };
    if (shield) {
      this.audio.play('shieldHit');
      this.haptics.pulse(0.2, 0.55, 130, 2);
      this.fx.burst(car.pos, 40, 0x58b4ff, 8, 0.5, 0.4);
      this.shake(0.15 + Math.min(0.3, closing / 120));
    } else if (soft && dmg < 1) {
      // clipped something flimsy: it may break, the hull does not care
      this.audio.play('wall', { vol: Math.min(1, 0.3 + closing * 0.03), pan: e.pan ? e.pan() : 0 });
      this.shake(Math.min(0.2, closing / 150));
      this.haptics.pulse(0.1, 0.3, 60, 1);
    } else {
      this.hull -= dmg;
      run.mult = 1; run.combo = 0;
      run.invuln = 0.9;
      const force = clamp(closing / 55, 0, 1);
      // a crash: the heavy motor scaled by how hard, held longer the harder it was
      if (hit.burn) this.haptics.pulse(0.15, 0.9, 160, 3);
      else this.haptics.pulse(0.35 + force * 0.65, 0.5 + force * 0.5, 160 + force * 260 + Math.min(200, dmg * 6), 3);
      this.post.u.uDamage.value = Math.min(1, 0.25 + dmg / 30);
      this.shake(Math.min(1, 0.12 + force * 0.5 + dmg / 45));
      if (dmg >= 12 && this.settings.damage !== false) this.crack.impact(Math.min(1.2, dmg / 25));
      this.audio.play(hit.burn ? 'zap' : 'hit', { k: Math.max(0.25, hit.burn ? dmg / 30 : force), pan: e.pan ? e.pan() : 0 });
      this.fx.sparks(car.pos.clone().addScaledVector(n, -1.6), n, Math.round(8 + force * 40), 0xffc070, 6 + force * 14);
      if (dmg >= 6 && !hit.burn) this.hud.popup(hit.blast != null ? 'BLAST' : `IMPACT ${Math.round(closing * 3.6)} KM/H`, this.lost(dmg), '#ff6a7a');
      if (e.kind === 'animal' || e.kindName) this.story.bark('animal', 40);
      if (this.hull < 30) this.story.bark('lowHull', 30);
    }
    e.onHit(car, info);
    if (this.hull <= 0) {
      if (this.mode === 'story') this.gameOver('destroyed');
      else { this.hull = 100; this.respawn(true); this.hud.toast('KESTREL REBUILT'); }
    }
    return 'hit';
  }

  respawn(silent = false) {
    const car = this.car;
    let s = car.s;
    for (const ci of [Math.floor(s / CHUNK_LEN) - 1, Math.floor(s / CHUNK_LEN), Math.floor(s / CHUNK_LEN) + 1]) {
      for (const f of this.track.features.get(ci) || []) if ((f.type === 'gap' || f.type === 'bridge') && s > f.s0 - 30 && s < f.s1 + 10) s = Math.min(s, f.s0 - 52);
    }
    s = Math.max(this.track.sMin() + 10, s - 6);
    // on the breaking lake there is nothing left behind to stand on: come back ahead, on ice that still holds
    if (this.realm.lakes && this.track.lakeFinal(s)) { s = car.s + 30; this.run.iceFront = s - 26; }
    car.reset(s, 0, 24);
    this.camQuat.copy(car.quat);
    this.run.invuln = 2.2;
    this.startHandover(0.5, 1.2);
    this.atmo.flash(0.5);
    this.fx.rift(car.pos);
    this.audio.play('phase');
    this.haptics.pulse(0.2, 0.5, 220, 2);
    if (!silent && this.mode === 'story') { this.hull -= 8; this.story.bark('respawn', 20); if (this.hull <= 0) this.gameOver('destroyed'); }
  }

  handleCarEvents() {
    const car = this.car;
    for (const ev of car.events) {
      switch (ev.type) {
        case 'hop': this.audio.play('hop'); this.haptics.pulse(0.05, 0.25, 45, 1); break;
        case 'land': {
          const k = clamp(ev.impact / 14, 0, 1);
          this.audio.play('land', { k });
          this.shake(k * 0.45);
          if (k > 0.12) this.haptics.pulse(k * 0.85, k * 0.45, 80 + k * 170, 2);
          this.headBob = -k * 0.12;
          // a really hard landing bends things
          if (ev.impact > 17 && this.state === 'playing' && this.run.invuln <= 0 && this.powerups.shield <= 0) {
            const d = (ev.impact - 17) * 0.9;
            this.hull -= d;
            if (d >= 4) this.hud.popup('HARD LANDING', this.lost(d), '#ff6a7a');
          }
          if (k > 0.3) this.fx.dust(car.pos.clone().addScaledVector(_v.set(0, -0.8, 0).applyQuaternion(car.quat), 1), this.realm.id === 'snow' ? 0xffffff : this.realm.id === 'desert' ? 0xd8a070 : 0x9a9080, 10, 2.5, 1.5);
          if (ev.air > 1.0 && this.state === 'playing') {
            const pts = Math.round(ev.air * 120);
            this.addScore(pts); this.bumpMult(ev.air > 2 ? 0.5 : 0.25);
            this.hud.popup(`AIR ${ev.air.toFixed(1)}s`, `+${Math.round(pts * this.run.mult)}`, '#9ad8ff');
            this.run.bestAir = Math.max(this.run.bestAir, ev.air);
            if (ev.air > 2.6) this.story.bark('bigAir', 40);
          }
          break;
        }
        case 'wall': {
          const k = clamp(ev.intensity / 12, 0, 1);
          this.audio.play('wall', { vol: 0.4 + k * 0.6 });
          this.shake(k * 0.3);
          this.haptics.pulse(k * 0.6, 0.3 + k * 0.6, 90 + k * 140, 2);
          // barrier damage grows with how hard you hit it: a glance costs nothing, a 100 km/h slam costs a lot
          if (this.state === 'playing' && this.run.invuln <= 0 && this.powerups.shield <= 0 && ev.intensity > 7) {
            const d = Math.pow(ev.intensity - 7, 1.25) * 0.5;
            this.hull -= d; this.run.mult = Math.max(1, this.run.mult - 0.5);
            if (d >= 6) { this.hud.popup(`IMPACT ${Math.round(ev.intensity * 3.6)} KM/H`, this.lost(d), '#ff6a7a'); this.post.u.uDamage.value = Math.min(1, 0.25 + d / 30); }
            if (this.hull <= 0) { if (this.mode === 'story') this.gameOver('destroyed'); else { this.hull = 100; this.respawn(true); this.hud.toast('KESTREL REBUILT'); } }
          }
          break;
        }
        case 'tube': {
          // flew into the wall of the asteroid tunnel: like any crash, it costs what the speed says
          const k = clamp(ev.intensity / 14, 0, 1);
          const at = _v.set(ev.x, ev.y, ev.z).clone();
          this.audio.play('wall', { vol: 0.5 + k * 0.6 });
          this.shake(0.12 + k * 0.4);
          this.haptics.pulse(0.2 + k * 0.6, 0.4 + k * 0.5, 100 + k * 160, 2);
          this.fx.sparks(at, car.pos.clone().sub(at).normalize(), Math.round(10 + k * 30), 0xffc070, 8 + k * 10);
          this.fx.chunks(at, 0x6a6058, Math.round(3 + k * 6), 6 + k * 8, 0.35);
          if (this.state === 'playing' && this.run.invuln <= 0 && this.powerups.shield <= 0 && ev.intensity > 6 && this.time > (this.run.tubeHitT || 0)) {
            const d = Math.pow(ev.intensity - 6, 1.25) * 0.5;
            this.run.tubeHitT = this.time + 0.7; // one bounce, one bill
            this.hull -= d; this.run.mult = Math.max(1, this.run.mult - 0.5);
            if (d >= 5) { this.hud.popup(`IMPACT ${Math.round(ev.intensity * 3.6)} KM/H`, this.lost(d), '#ff6a7a'); this.post.u.uDamage.value = Math.min(1, 0.25 + d / 30); }
            if (this.hull <= 0) { if (this.mode === 'story') this.gameOver('destroyed'); else { this.hull = 100; this.respawn(true); this.hud.toast('KESTREL REBUILT'); } }
          }
          break;
        }
        case 'pad': this.audio.play('pad'); this.haptics.pulse(0.3, 0.8, 220, 2); this.hud.popup('BOOST', '', this.realm.accent); this.addScore(50); break;
        case 'bounce': this.audio.play('bounce'); this.haptics.pulse(0.5, 0.3, 160, 2); this.addScore(60); for (const e of this.entities.list) if (e.feature === ev.feature) e.boing?.(); break;
        case 'driftStart': this.audio.play('drift'); break;
        // rollover assist: the car is going over, and is carried all the way round onto its wheels
        case 'rollStart': this.audio.play('whoosh', { vol: 0.7 }); this.shake(0.25); this.haptics.pulse(0.3, 0.4, 300, 2); break;
        case 'rolled':
          if (ev.clean && this.state === 'playing') { this.addScore(250); this.hud.popup('ROLLED IT', `+${Math.round(250 * this.run.mult)}`, this.realm.accent); }
          break;
        case 'driftBoost': {
          const lvl = ev.level;
          this.audio.play('driftBoost', { level: lvl });
          this.haptics.pulse(0.12 * lvl, 0.3 + 0.2 * lvl, 110 + 70 * lvl, 2);
          if (lvl >= 3) this.slowmo(0.35, 0.5);
          const col = ['', '#4ab8ff', '#ff9a2a', '#c060ff'][lvl];
          this.hud.popup(['', 'DRIFT', 'SUPER DRIFT', 'ULTRA DRIFT'][lvl], `+${Math.round(lvl * 100 * this.run.mult)}`, col);
          this.addScore(lvl * 100); this.bumpMult(0.25 * lvl);
          break;
        }
        case 'fell':
          if (this.state === 'playing') {
            this.haptics.pulse(0.7, 0.6, 400, 3);
            if (ev.ice && !ev.lava) { this.fx.splash(car.pos.clone(), 0xd0f0ff, 40); this.audio.play('splash'); this.hud.popup('THROUGH THE ICE', '', '#a8d8ff'); }
            if (ev.gap && !ev.lava) this.hud.popup('INTO THE GORGE', 'lower the bridge first', '#ffcf6a');
            if (ev.lava) {
              this.fx.explosion(car.pos, 1.2); this.audio.play('explosion', { vol: 0.9 });
              this.hud.popup('INTO THE LAVA', '', '#ff7a4a');
              this.post.u.uFlash.value = 0.8; this.post.u.uFlashCol.value.set(1, 0.45, 0.1);
            }
            this.respawn();
          }
          break;
        case 'flipped': if (this.state === 'playing') this.respawn(true); break;
      }
    }
    car.events.length = 0;
  }

  onRealmEnter(info, prevCycle) {
    // through the hole in the sky with the story still running: that is the end of it
    if (this.mode === 'story' && info.cycle !== prevCycle && info.cycle > CYCLES_TO_END && !this.run.ended) { this.beginEnding(); return; }
    const ri = info.realm;
    const cycleChanged = info.cycle !== prevCycle;
    this.cycle = info.cycle; this.stage = info.stage || 0;
    this.story.cycle = info.cycle;
    this.applyRealm(ri, false);
    this.run.realms++;
    this.atmo.flash(1.0);
    this.post.u.uFlash.value = 1;
    this.post.u.uFlashCol.value.set(this.realm.accentHex).multiplyScalar(0.8);
    this.audio.play('portal');
    setTimeout(() => this.audio.play('morph'), 650);
    this.shake(0.35);
    // the crossing itself: a chord stab, a warp burst over the screen, a long swell on the pad, a held beat
    this.audio.play('sting', { root: 196 * Math.pow(2, (STORY_ORDER.indexOf(ri) % 5) / 12) });
    if (!this.settings.reduceMotion) { this.hud.warp(); this.radialKick = 1.1; this.aberrKick = Math.max(this.aberrKick, 1.3); }
    this.fovKick = Math.max(this.fovKick, 16);
    this.haptics.pulse(0.6, 1, 750, 4);
    this.slowmo(0.4, 0.7, { force: true });
    // through a portal, the hull is whole again, and there is one more missile in the launcher
    if (this.hull < 100) { this.hull = 100; this.crack.clear(); this.run.repairing = false; this.hud.popup('HULL RESTORED', '', '#7affa8'); }
    if (this.kit.ammo < this.kit.maxAmmo) { this.kit.ammo++; setTimeout(() => this.hud.popup('MISSILE REARMED', '', '#ffb45a'), 700); }
    const r = this.realm;
    this.itemsChip();
    if (cycleChanged && this.mode === 'story') {
      const lines = CYCLE_END[Math.min(CYCLE_END.length - 1, this.cycle - 2)];
      if (lines) this.story.say(lines, true);
      this.hud.banner(`UNBOUND · LAP ${roman(this.cycle)}`, r.name, 'The far side of the dark. The realms fight harder.', r.mode.name + ' MODE', 5, r.numeral);
      this.unravelS = Math.min(this.unravelS, this.car.s - 300);
    } else {
      this.hud.banner(`REALM ${r.numeral}${this.mode === 'story' && this.cycle > 1 ? ' · LAP ' + roman(this.cycle) : ''}`, r.name, r.subtitle, r.mode.name + ' MODE · ' + r.mode.desc, 4.5, r.numeral);
    }
    // delayed lines are dropped if another realm (or a new run) has started in the meantime
    const token = ++this.lineToken;
    if (this.mode === 'story') {
      const set = REALM_LINES[ri][Math.min(2, this.cycle - 1)];
      setTimeout(() => { if (token === this.lineToken && this.state === 'playing') this.story.say(set); }, cycleChanged ? 200 : 2600);
    }
    setTimeout(() => { if (token === this.lineToken) this.hud.hint(`<b>${r.mode.name}</b> &nbsp; ${r.mode.desc}`, 5); }, 4800);
  }

  // ---------------------------------------------------------------- per-frame
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    let dt = (now - this.last) / 1000;
    this.last = now;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 1 / 20);
    this.time += dt;
    U.time.value = this.time;
    this.input.update(dt);
    this.touch.update();
    this.frameN++;
    this.adaptResolution(dt);

    if (this.input.pressed('music')) { const on = this.audio.toggleMusic(); this.hud.toast(on ? 'MUSIC ON' : 'MUSIC OFF'); }
    switch (this.state) {
      case 'playing': case 'countdown': case 'dying': this.updatePlay(this.state === 'playing' ? dt * this.slowScale(dt) : dt); break;
      case 'title': case 'intro': case 'loadingRun': this.updateAttract(dt); this.menus.update(dt); break;
      case 'paused': case 'over': this.menus.update(dt); this.updateWorldOnly(dt * (this.state === 'paused' ? 0 : 0.25)); break;
      case 'ending': this.menus.update(dt); if (this.film) { this.film.update(dt); this.audio.update(dt, { playing: false, rpm: 0, throttle: 0, speed: 0, slip: 0, grounded: true, boost: false, thrust: false, swim: false, scrape: 0, surface: 'road', space: false, unravel: 0, intensity: 0.2 }); } break;
      default: break;
    }
    this.render(dt);
  }

  /** Dynamic resolution: keep the frame rate smooth on integrated GPUs. */
  adaptResolution(dt) {
    if (!this.settings.adaptive || document.hidden) return;
    this.frameEma += (dt - this.frameEma) * 0.05;
    this.adaptT += dt;
    if (this.adaptT < 1.5 || (this.state !== 'playing' && this.state !== 'title')) return;
    this.adaptT = 0;
    let s = this.resScale;
    if (this.frameEma > 1 / 42) s = Math.max(0.55, s - 0.1);
    else if (this.frameEma < 1 / 57 && s < 1) s = Math.min(1, s + 0.05);
    if (s !== this.resScale) { this.resScale = s; this.resize(); }
  }

  stepPhysics(dt, inp) {
    const h = 1 / 120;
    this.acc += dt;
    let steps = 0;
    // a hop press is latched until a physics step actually consumes it (high refresh rates)
    this.pendingHop = this.pendingHop || inp.hop;
    while (this.acc >= h && steps < 10) {
      const hop = this.pendingHop;
      this.pendingHop = false;
      this.car.step(h, hop === inp.hop ? inp : { ...inp, hop }, this.energyRef);
      this.acc -= h; steps++;
    }
    if (steps >= 10) this.acc = 0;
  }

  updateAttract(dt) {
    const car = this.car;
    // autopilot: follow the road, avoid nothing (attract track has no hazards)
    const ap = this.autopilot(Math.sin(this.time * 0.15) * this.track.widthAt(car.s) * 0.2, 30);
    this.stepPhysics(dt, { ...ap, hop: false, hopHeld: false, boost: false });
    this.car.events.length = 0;
    this.track.generateUntil(car.s + 1700);
    this.world.update(car.s, 2, 4);
    this.track.trimBefore(car.s - 400);
    this.entities.update(dt, this.time, 1);
    this.syncRealmFromTrack(true);
    this.updateCameraAttract(dt);
    this.updateCommon(dt, 1);
    this.attractTimer = (this.attractTimer || 0) + dt;
    if (this.state === 'title' && this.attractTimer > 28) {
      this.attractTimer = -1e9;
      this.hud.fade(1, 0.8);
      setTimeout(() => { if (this.state === 'title') { this.startRun('attract', (this.realmIndex + 1 + Math.floor(Math.random() * 7)) % 8); this.attractTimer = 0; this.hud.fade(0, 1); } }, 850);
    }
    if (this.car.h < -20 || this.car.flipTimer > 1) this.car.reset(this.car.s, 0, 24);
  }

  updateCameraAttract(dt) {
    if (this.state === 'title') { this.updateShowcase(dt); return; }
    const car = this.car;
    const t = this.time * 0.18;
    const f = this.track.frameAt(car.s, this.camFrame || (this.camFrame = makeFrame()));
    const side = Math.sin(t) * 7;
    const want = _v.copy(car.pos).addScaledVector(f.t, -9 + Math.cos(t * 0.7) * 3).addScaledVector(f.b, side).addScaledVector(f.n, 2.6 + Math.sin(t * 1.3) * 0.8);
    this.camera.position.lerp(want, 1 - Math.exp(-dt * 3));
    const look = _v2.copy(car.pos).addScaledVector(f.t, 10).addScaledVector(f.n, 1.0);
    const m = new THREE.Matrix4().lookAt(this.camera.position, look, f.n);
    _q.setFromRotationMatrix(m);
    this.camera.quaternion.slerp(_q, 1 - Math.exp(-dt * 4));
    this.carModel.setFirstPerson(false);
    this.camera.fov = damp(this.camera.fov, 62, 2, dt);
    this.camera.updateProjectionMatrix();
  }

  /**
   * The title screen's showcase: the camera circles the Kestrel as it drives, the car sitting in the right
   * of the frame beside the menu, and every few seconds it reconfigures into the next realm's form.
   */
  updateShowcase(dt) {
    const car = this.car, sc = this.showcase;
    sc.t -= dt;
    if (sc.t <= 0) {
      sc.t = 3.4;
      sc.i = (sc.i + 1) % STORY_ORDER.length;
      const r = REALMS[STORY_ORDER[sc.i]];
      this.carModel.setMode(r.mode.name);
      this.carModel.setAccent(r.accentHex);
      this.hud.setAccent(r.accent);
      this.hud.showcase(sc.i, r, STORY_ORDER.length);
      if (sc.i > 0 || sc.played) this.audio.play('morph', { vol: 0.25 });
      sc.played = true;
    }
    const f = this.track.frameAt(car.s, this.camFrame || (this.camFrame = makeFrame()));
    const wide = this.camera.aspect > 1.15;
    const a = this.time * 0.22 + 2.2;
    const R = wide ? 6.4 : 8.2;
    const want = _v.copy(car.pos).addScaledVector(f.t, Math.cos(a) * R).addScaledVector(f.b, Math.sin(a) * R).addScaledVector(f.n, 1.25 + Math.sin(this.time * 0.37) * 0.45);
    // the orbit rides with the car (a lagging follow would let it drive away from the camera)
    this.camera.position.copy(want);
    const look = _v2.copy(car.pos).addScaledVector(f.n, 0.35);
    const m = new THREE.Matrix4().lookAt(this.camera.position, look, f.n);
    _q.setFromRotationMatrix(m);
    // turn the camera left a touch so the car sits to the right of the menu
    if (wide) _q.multiply(_q2.setFromAxisAngle(_v.set(0, 1, 0), 0.3));
    if (!sc.cam) { this.camera.quaternion.copy(_q); sc.cam = true; } else this.camera.quaternion.slerp(_q, 1 - Math.exp(-dt * 6));
    this.carModel.setFirstPerson(false);
    this.camera.fov = damp(this.camera.fov, wide ? 46 : 58, 2, dt);
    this.camera.updateProjectionMatrix();
  }

  syncRealmFromTrack(quiet = false) {
    const info = this.track.chunkInfo(Math.floor(this.car.s / CHUNK_LEN));
    if (info.realm !== this.realmIndex || info.cycle !== this.cycle) {
      const prev = this.cycle;
      if (quiet) { this.cycle = info.cycle; this.stage = info.stage || 0; this.applyRealm(info.realm, false); }
      else this.onRealmEnter(info, prev);
    }
  }

  /** Road-following driver used by ECHO (run start, recoveries) and the title screen. */
  autopilot(lane = 0, cruise = 34) {
    const c = this.car, tr = this.track;
    const f = tr.frameAt(c.s + 10 + c.speed * 0.45, this.apFrame || (this.apFrame = makeFrame()));
    const target = _v.copy(f.p).addScaledVector(f.b, lane).sub(c.pos);
    const right = _v2.set(1, 0, 0).applyQuaternion(c.quat);
    const steer = clamp((target.dot(right) / Math.max(5, target.length())) * 3.5, -1, 1);
    // ease off for the bends ahead
    let k = 0;
    for (let x = 10; x <= 90; x += 10) k = Math.max(k, Math.abs(tr.kAt(c.s + x)));
    // corner speed from the grip actually available here (snow and ice need a much gentler pace)
    const vT = clamp(Math.sqrt((11 * clamp(this.realm.physics.grip, 0.4, 1)) / Math.max(k, 1e-4)), 14, cruise);
    const v = c.fwdSpeed;
    // flying: hold the middle of the corridor
    let climb = 0;
    if (c.flight) { const tb = tr.tube(c.s, this.apTube || (this.apTube = {})); if (tb) climb = clamp((tb.c - c.h) * 0.3 - c.vel.dot(f.n) * 0.06, -1, 1); }
    return { steer, throttle: v < vT ? 1 : v < vT + 3 ? 0.25 : 0, brake: v > vT + 7 ? 0.5 : 0, climb };
  }

  startHandover(hold, blend) {
    this.handover = { t: 0, k: 0, hold, blend, active: true };
    this.hud.handover(0, this.mode !== 'attract');
  }

  /** Blend ECHO's driving into the player's: full autopilot for `hold` s, then hand over across `blend` s. */
  applyHandover(dt, control) {
    const h = this.handover;
    if (!h || !h.active) return control;
    h.t += dt;
    const inp = this.input;
    const touching = Math.abs(inp.steer) > 0.2 || inp.throttle > 0.1 || inp.brake > 0.1 || inp.held('hop') || inp.held('boost') || inp.held('handbrake') || (this.car.flight && inp.climb !== 0);
    // grabbing the controls speeds the handover up
    const rate = (h.t > h.hold ? 1 / h.blend : 0) + (touching ? 0.9 : 0);
    h.k = Math.min(1, h.k + rate * dt);
    const ap = this.autopilot(0, this.mode === 'story' ? 36 : 30);
    const k = h.k;
    const out = {
      ...control,
      steer: ap.steer * (1 - k) + control.steer * k,
      throttle: Math.max(control.throttle, ap.throttle * (1 - k)),
      brake: Math.max(control.brake * k, ap.brake * (1 - k)),
      hop: k > 0.3 && control.hop,
      hopHeld: k > 0.3 && control.hopHeld,
      handbrake: k > 0.3 && control.handbrake,
      climb: (ap.climb || 0) * (1 - k) + (control.climb || 0) * k,
    };
    this.hud.handover(k, true);
    if (k >= 1) {
      h.active = false;
      this.hud.handover(1, false);
      this.hud.popup('YOU HAVE CONTROL', '', this.realm.accent);
      this.audio.play('uiSelect');
      if (control.throttle < 0.1) this.hud.hint('Hold <b>W</b> / <b>RT</b> to keep moving', 3.5);
    }
    return out;
  }

  updatePlay(dt) {
    const car = this.car, run = this.run, inp = this.input;
    const playing = this.state === 'playing';
    if ((inp.pressed('pause')) && this.state !== 'dying') { this.pause(); return; }
    if (inp.pressed('camera')) { this.camMode = (this.camMode + 1) % 3; this.hud.toast(CAMERA_MODES[this.camMode].toUpperCase() + ' CAMERA'); }
    if (inp.pressed('hud')) this.hud.toggleHidden();
    if (inp.pressed('respawn') && playing) this.respawn();

    // in the flying realms there is nothing to hop off or slide on: those keys climb and dive instead
    const flying = !!car.flight;
    let control = {
      throttle: inp.throttle, brake: inp.brake, steer: inp.steer, boost: inp.held('boost'),
      hop: !flying && inp.pressed('hop'), hopHeld: !flying && inp.held('hop'), handbrake: !flying && inp.held('handbrake'),
      climb: flying ? inp.climb : 0,
    };
    if (flying && inp.mouseSeen && !inp.mouseDrag && !inp.touch.active && inp.lastDevice !== 'gamepad' && Math.abs(control.steer) < 0.05) {
      // flying, the mouse is the stick: the car slides across the corridor to where the pointer is
      // (A/D still work, and override it while held)
      const tb = this.track.tube(car.s, this.mouseTube || (this.mouseTube = {}));
      if (tb) control.steer = clamp((inp.mouseX * tb.rd * 0.92 - car.d) / 3, -1, 1);
    }
    if (playing) control = this.applyHandover(dt, control);
    if (this.state === 'dying') {
      control = { throttle: 0, brake: 0, hold: 0.3, steer: 0, hop: false, hopHeld: false, boost: false, climb: 0 };
      this.dyingT += dt;
      if (this.dyingT > 2.2) { this.showGameOver(); return; }
    }
    if (control.boost && !run.firstBoost && this.energyRef.value > 0 && this.mode === 'story' && playing) { run.firstBoost = true; this.story.bark('firstBoost', 999); }
    const wasBoost = car.boosting;
    this.car.mods.infiniteBoost = this.powerups.overdrive > 0;
    this.stepPhysics(dt, control);
    if (car.boosting && !wasBoost) this.audio.play('boostStart', { vol: 0.6 });
    this.handleCarEvents();
    this.kit.update(dt, inp, playing);

    // timers (slowed time runs the world slow, never the car)
    const timeScale = this.kit.slowing ? SLOW : this.powerups.chrono > 0 ? 0.35 : 1;
    for (const k in this.powerups) this.powerups[k] = Math.max(0, this.powerups[k] - dt);
    run.invuln = Math.max(0, run.invuln - dt);
    run.comboTimer -= dt;
    run.multTimer -= dt;
    if (run.multTimer < 0 && run.mult > 1) { run.mult = Math.max(1, run.mult - 0.25); run.multTimer = 2; }

    // world streaming
    this.track.generateUntil(car.s + 1700);
    this.world.update(car.s, 2, 4);
    const trimTo = Math.min(car.s - 650, (this.mode === 'story' ? this.unravelS : car.s) - 60);
    this.track.trimBefore(trimTo);

    // realm & difficulty
    if (playing) this.syncRealmFromTrack(false);
    const ci = Math.floor(car.s / CHUNK_LEN);
    this.difficulty = this.difficultyAt(ci);
    const stg = this.track.chunkInfo(ci), inChunk = (car.s % CHUNK_LEN) / CHUNK_LEN;
    const realmProg = stg.len < 1e6 ? clamp((ci - stg.start + inChunk) / stg.len, 0, 1) : (ci % REALM_CHUNKS + inChunk) / REALM_CHUNKS;
    if (this.mode === 'story' && playing && this.cycle === 1 && stg.len < 1e6) this.storyBeats(ci - stg.start);
    if (this.mode === 'story' && playing && this.cycle === 1 && realmProg > (this.realm.veyAt ?? 0.55) && !run.veyDone[this.realmIndex]) {
      run.veyDone[this.realmIndex] = true;
      this.story.say(VEY_LINES[this.realmIndex]);
    }

    // a realm coming apart toward its end: the sky tears wider and the ground shudders
    const brk = playing ? this.track.breakAt(car.s) : 0;
    if (brk > 0.01) {
      this.atmo.target.rift = Math.max(this.atmo.target.rift, this.realm.sky.rift + brk * 1.1);
      if (brk > 0.1 && !run.breakLine && this.mode === 'story') { run.breakLine = true; this.story.say(LINES.breakup); }
      if (Math.random() < dt * brk * 1.5) { this.shake(0.14 * brk); this.audio.play('thud', { vol: 0.25 + brk * 0.3, pan: Math.random() * 2 - 1 }); }
    }
    // broken ground is not at rest: every so often a slab near the car is kicked from below
    const rough = playing && !car.flight ? this.track.roughAt(car.s) : 0;
    if (rough > 0.15) {
      const molten = this.realm.physics.lava != null;
      // slabs of the road are kicked from below, often and hard; now and then a whole line of them across
      // the road goes at once and it buckles into a ridge
      run.kickT = (run.kickT ?? 1) - dt;
      if (run.kickT <= 0) {
        run.kickT = lerp(1.2, 0.22, rough) * (0.5 + Math.random());
        const under = Math.random() < 0.12; // now and then the one the car is on
        const s = car.s + (under ? Math.random() * 5 : 10 + Math.random() * 40 + car.speed * 0.3);
        const hw = this.track.widthAt(s) / 2 - 1.2;
        if (!under && Math.random() < 0.3) {
          const amp = 0.6 + Math.random() * 0.7;
          for (let d = -hw; d <= hw; d += 3.4) this.world.shiftSlab(s + (Math.random() - 0.5) * 2, d, 'jolt', amp * (0.6 + Math.random() * 0.6));
          this.kickSlab(s, (Math.random() * 2 - 1) * hw, amp);
          this.shake(0.15);
        } else this.kickSlab(s, (Math.random() * 2 - 1) * hw, under ? 0.2 + Math.random() * 0.12 : 0.5 + Math.random() * 0.8);
      }
      // and beside the road the ground itself is thrown up in slabs the size of houses
      run.thrustT = (run.thrustT ?? 0.6) - dt;
      if (run.thrustT <= 0) {
        run.thrustT = lerp(1.7, 0.38, rough) * (0.6 + Math.random() * 0.8);
        this.entities.spawnUpthrust(car.s + 38 + Math.random() * 85 + car.speed * 0.6, molten);
      }
    }
    // the last lake of the ice realm gives way behind the car; lose speed and it gives way under it
    if (playing && this.realm.lakes && this.track.lakeFinal(car.s)) {
      const front = car.s - lerp(2.5, 13, clamp(car.speed / 26, 0, 1));
      if (run.iceFront == null || front - run.iceFront > 70) run.iceFront = front - 24;
      const w = this.track.widthAt(car.s);
      for (let n = 0; run.iceFront < front && n < 12; n++) {
        for (let d = -w / 2 + 1; d < w / 2; d += 2.1) {
          if (Math.random() < 0.88 && this.world.shiftSlab(run.iceFront, d, 'sink') && Math.random() < 0.3) this.fx.splash(this.track.pointAt(run.iceFront, d, 0.2, new THREE.Vector3()), 0xd0f0ff, 8);
        }
        if (Math.random() < 0.45) this.audio.play('smash', { vol: 0.3, pan: Math.random() * 2 - 1 });
        run.iceFront += 2.6;
      }
      run.floeT = (run.floeT ?? 0.5) - dt;
      if (run.floeT <= 0) { run.floeT = 0.2 + Math.random() * 0.45; this.world.shiftSlab(car.s + 6 + Math.random() * 40, (Math.random() * 2 - 1) * (w / 2 - 1), 'jolt', 0.08 + Math.random() * 0.12); }
      if (!run.lakeLine && this.mode === 'story') { run.lakeLine = true; this.story.say(LINES.lake); }
    } else run.iceFront = null;

    // the end of the story: the Keystone, and then the hole in the sky pulls the car in
    let pull = 0;
    const pullNow = this.pull || 0;
    if (this.mode === 'story' && playing && !run.ended && !run.unbound && this.cycle === 1) {
      const toEnd = STORY_CHUNKS * CHUNK_LEN - car.s;
      if (!run.keystone && this.frameN % 20 === 0) this.hud.goal(`KEYSTONE ${(Math.max(0, toEnd - KEY_DIST) / 1000).toFixed(1)} KM`);
      // (said only if the radio is free: the recorders have the floor up here)
      if (toEnd < KEY_DIST + 380 && !run.keyLine) { run.keyLine = true; if (!this.story.current && !this.story.queue.length) this.story.say(LINES.keystoneAhead); }
      // the hole draws everything loose in the tunnel past the car and in
      if (pullNow > 0.05 && Math.random() < pullNow * 0.8) {
        const f = this.track.frameAt(car.s + 30 + Math.random() * 60, this.camFrame || (this.camFrame = makeFrame()));
        const a = Math.random() * 6.283, r = 4 + Math.random() * 9, sp = car.speed + 40 + Math.random() * 60;
        this.fx.glow.spawn(f.p.x + f.b.x * Math.cos(a) * r + f.n.x * Math.sin(a) * r, f.p.y + f.b.y * Math.cos(a) * r + f.n.y * Math.sin(a) * r + 2, f.p.z + f.b.z * Math.cos(a) * r + f.n.z * Math.sin(a) * r,
          f.t.x * sp, f.t.y * sp, f.t.z * sp, 0.8, 0.5, 0.1, 1.6, 1.2, 2.4, 1, 0, 0);
      }
      if (run.keystone) pull = clamp((310 - toEnd) / 250, 0, 1);
    }
    car.mods.pull = pull; this.pull = pull;

    // scoring
    if (playing) {
      const ds = Math.max(0, car.s - run.lastS);
      run.dist += ds; run.lastS = Math.max(run.lastS, car.s);
      run.score += ds * run.mult;
      run.time += dt;
      run.topSpeed = Math.max(run.topSpeed, car.speed);
    } else run.lastS = Math.max(run.lastS, car.s);

    // the Unraveling
    let gap = 1e9;
    const storm = this.mode === 'story' && this.realm.id !== 'lab'; // indoors, in the Institute, it cannot reach
    if (storm) {
      const inC = this.stage || 0;
      const speed = Math.min(56, 26 + inC * 2.6 + (Math.min(this.cycle, 4) - 1) * 7);
      if (playing) this.unravelS += speed * dt;
      gap = car.s - this.unravelS;
      if (gap > 650) { this.unravelS = car.s - 650; gap = 650; }
      if (gap < 0 && playing) this.gameOver('consumed');
      if (gap < 150 && playing) this.story.bark('collapseNear', 22);
      this.unravel.update(dt, this.time, this.track, this.unravelS, gap, car);
      // its lightning is heard, and close up it lights the whole sky; its wind carries grit past the car
      if (this.unravel.struck) {
        this.unravel.struck = 0;
        if (gap < 450) { this.audio.play('thunder', { vol: 0.3 + 0.7 * clamp(1 - gap / 450, 0, 1), pan: Math.random() * 2 - 1 }); if (gap < 220) { this.atmo.flash(0.4); this.haptics.pulse(0.4, 0.15, 260, 1); } }
      }
      this.weather.setExtra('dust', clamp(1 - gap / 240, 0, 1) * 2.4);
    } else {
      // (it waits outside: when the road leaves the lab it is back, a fair way behind)
      if (this.mode === 'story') this.unravelS = car.s - 420;
      this.unravel.group.visible = false; this.unravel.placed = false; this.weather.setExtra('dust', 0);
    }
    this.gap = gap;

    // the ghost of the best run: recorded along the road, replayed at the same run time
    if (this.mode === 'story') {
      const ghostOn = this.settings.ghost !== false && !run.unbound && this.cycle === 1 && !run.ended;
      if (playing && !run.unbound) this.ghost.record(run.time, car);
      const lead = this.ghost.update(dt, this.time, run.time, this.track, car, ghostOn);
      if (this.frameN % 6 === 0) this.hud.ghost(ghostOn ? lead : null);
    }

    // entities & hazards
    const threats = this.entities.update(dt, this.time, timeScale);
    this.hud.threats(threats, car.d);

    // self-repair: every source of damage has had its say by now, so compare with last frame's hull.
    // Any loss restarts the wait; once it has run out the hull mends steadily until it is whole.
    if (playing) {
      // time in the air starts the repair straight away, and it runs three times as fast until the wheels
      // are down again; after that it carries on at the usual rate. (The flying realms do not count: there
      // the car never touches the ground.)
      const air = !car.flight && car.airTime > AIR_REPAIR;
      if (this.hull < (run.hullPrev ?? this.hull) - 0.01) { run.repairWait = REPAIR_DELAY; run.repairing = false; }
      else if (this.hull < 100) {
        run.repairWait = air ? 0 : (run.repairWait ?? REPAIR_DELAY) - dt;
        if (run.repairWait <= 0) {
          if (!run.repairing) {
            run.repairing = true;
            this.audio.play('repair', { vol: 0.4 });
            if (this.mode === 'story') this.story.bark('selfRepair', 240);
          }
          this.hull = Math.min(100, this.hull + (air ? AIR_RATE : REPAIR_RATE) * dt);
          if (this.hull >= 100) { run.repairing = false; this.crack.clear(); this.hud.popup('HULL RESTORED', '', '#7affa8'); }
        }
      } else run.repairing = false;
      run.hullPrev = this.hull;
    }
    if (threats.length && playing && this.frameN % 90 === 0) this.audio.play('warn', { vol: 0.5 });

    // continuous rumble: the low motor for rough ground, the storm and big boosts; the high one for speed,
    // drifting and scraping. (One-shot pulses for events take over while they last.)
    if (playing) {
      const near = gap < 160 ? 1 - gap / 160 : 0;
      const dLvl = car.anyDrift && car.grounded ? 0.18 + clamp(car.driftCharge / 3.4, 0, 1) * 0.22 : 0;
      this.haptics.continuous(
        clamp((car.grounded ? rough * 0.3 + brk * 0.2 : 0) + near * 0.45 + (car.boosting ? 0.1 : 0) + car.wallScrape * 0.3 + (this.pull || 0) * 0.5, 0, 1),
        clamp((car.grounded ? clamp(car.speed / 110, 0, 1) * 0.06 : 0) + dLvl + (car.boosting || car.thrusting ? 0.22 : 0) + car.wallScrape * 0.45 + near * 0.2, 0, 1),
      );
    } else if (this.state === 'dying') this.haptics.continuous(0, 0);

    // ambient realm events
    if (playing) this.realmEvents(dt, realmProg);
    if (playing && this.mode === 'story' && !run.tornadoLine && threats.some((x) => x.e.threat === 'TORNADO')) { run.tornadoLine = true; this.story.say(LINES.tornado); }

    // waterfalls hitting the windshield
    for (const wf of this.world.waterfalls) {
      if (car.s > wf.s0 && car.s < wf.s1 && car.d > wf.d0 && car.d < wf.d1 && !wf.hit) {
        wf.hit = true; this.splash = 1; this.audio.play('splash'); this.fx.splash(car.pos.clone().add(_v.set(0, 1.5, 0)));
      }
    }
    if (car.surfacePuddle && car.speed > 15 && Math.random() < dt * 20) { this.fx.splash(car.pos.clone().addScaledVector(_v.set(0, -0.6, 0), 1), 0xc0d8e8, 4); if (Math.random() < dt * 4) this.splash = Math.max(this.splash || 0, 0.4); }

    // effects on car
    if (car.anyDrift && car.grounded && Math.random() < dt * 40) {
      const lvl = car.driftCharge > 3.4 ? 3 : car.driftCharge > 2.0 ? 2 : car.driftCharge > 0.9 ? 1 : 0;
      if (lvl) for (const sd of [-1, 1]) this.fx.sparks(_v.set(sd * 0.9, -0.75, 1.35).applyQuaternion(car.quat).add(car.pos).clone(), _v2.set(0, 0.3, 0.6).applyQuaternion(car.quat).clone(), 2, [0, 0x4ab8ff, 0xff9a2a, 0xc060ff][lvl], 5, 0.3);
    }
    if (car.surfaceSand && car.speed > 9 && Math.random() < dt * 34) this.fx.dust(_v.set((Math.random() - 0.5) * 1.6, -0.6, 1.5).applyQuaternion(car.quat).add(car.pos).clone(), 0xe0a662, 2, 1.8, 0.9);
    if (car.flight && car.flight.wall === 'soft' && playing) { // (the realm may have changed earlier this frame)
      // strayed out of the current: say so once in a while
      run.strayT = car.tubeR > 1.05 ? (run.strayT || 0) + dt : 0;
      if (run.strayT > 0.9 && (run.strayHint || 0) < this.time) { run.strayHint = this.time + 9; this.hud.hint('Out of the current · steer back into the stream', 2.6); }
    }
    if (car.wallScrape > 0.3 && !flying && Math.random() < dt * 30) this.fx.sparks(_v.set(Math.sign(car.d) * 1.0, -0.2, -1.4).applyQuaternion(car.quat).add(car.pos).clone(), _v2.set(-Math.sign(car.d), 0.5, 0.8).applyQuaternion(car.quat).clone(), 4, 0xffc070, 8);
    if (this.hull < 30 && Math.random() < dt * 14) this.fx.burst(_v.set(0, 0.4, -1.9).applyQuaternion(car.quat).add(car.pos).clone(), 1, 0x2a2420, 1.5, 1.4, 0.6, { soft: true, grow: 4, alpha: 0.5, grav: -2, up: true });
    if ((car.boosting || car.thrusting) && this.realm.id === 'sea' && Math.random() < dt * 40) this.fx.burst(_v.set((Math.random() - 0.5) * 2, -0.2, 2.2).applyQuaternion(car.quat).add(car.pos).clone(), 2, 0xd0f8ff, 1.5, 1.2, 0.15, { soft: true, grav: -4, alpha: 0.7 });
    if (car.swimming && Math.random() < dt * 10) this.fx.burst(_v.set((Math.random() - 0.5) * 1.6, 0.3, -1.8).applyQuaternion(car.quat).add(car.pos).clone(), 1, 0xd0f8ff, 1, 1.5, 0.12, { soft: true, grav: -5, alpha: 0.6 });

    this.updateCamera(dt);
    this.updateCommon(dt, timeScale);

    // HUD
    const pw = [];
    for (const k of ['shield', 'overdrive', 'magnet', 'chrono']) if (this.powerups[k] > 0) pw.push({ type: k, frac: this.powerups[k] / POWERUPS[k].dur });
    if (this.frameN % 6 === 0) this.hud.setPowerups(pw);
    this.hud.kit(this.kit.state());
    this.hud.update({
      speed: car.fwdSpeed, score: run.score, mult: run.mult, multTimer: run.multTimer, best: this.save.best || 0, energy: this.energyRef.value, hull: this.hull,
      infinite: this.powerups.overdrive > 0, boosting: car.boosting || car.thrusting, dist: run.dist, drifting: car.anyDrift, repairing: playing && !!run.repairing, noDamage: this.settings.damage === false,
      driftLevel: car.driftCharge > 3.4 ? 3 : car.driftCharge > 2.0 ? 2 : car.driftCharge > 0.9 ? 1 : 0,
      free: this.mode !== 'story', realm: this.mode === 'story' ? this.stage || 0 : STORY_ORDER.indexOf(this.realmIndex), realmProgress: realmProg, gap, cycleLen: STORY_CHUNKS * CHUNK_LEN,
    });
    if (this.mode === 'story' && playing) this.tutorialHints(run);
  }

  tutorialHints(run) {
    if (this.cycle !== 1 || (this.stage || 0) !== 0) return;
    const t = run.time;
    if (run.hintStage === 0 && t > 9) { run.hintStage = 1; this.hud.hint('<b>SHIFT / X</b> &nbsp;Boost: burns shard energy', 5); }
    else if (run.hintStage === 1 && t > 19) { run.hintStage = 2; this.hud.hint('<b>SPACE / A</b> &nbsp;Hop over trouble · hold it through a turn to drift', 6); }
    else if (run.hintStage === 2 && t > 31) { run.hintStage = 3; this.hud.hint('<b>E / RIGHT-CLICK</b> &nbsp;Handbrake: kick the tail out and drift it yourself', 6); }
    else if (run.hintStage === 3 && t > 38) { run.hintStage = 3.5; this.hud.hint('Release a long drift for a <b>MINI-TURBO</b> · chain near misses for a multiplier', 6); }
    else if (run.hintStage === 3.5 && t > 46) { run.hintStage = 4; this.hud.hint('<b>B</b> look back · <b>C</b> change camera · <b>M</b> music', 5); }
  }

  realmEvents(dt, prog = 0) {
    const id = this.realm.id, run = this.run;
    if (this.realm.slides) {
      // the ghats: toward the end of the realm the mountainside comes down, more and more often. Almost all
      // of it is aimed to land just behind a car that keeps moving (see Slide)
      const k = this.mode === 'story' ? smoothstep(this.realm.slides.from, 0.96, prog) : 0.12;
      if (k > 0.01) {
        run.slideT = (run.slideT ?? 2) - dt;
        if (run.slideT <= 0) {
          run.slideT = lerp(3.4, 0.42, k) * (0.6 + Math.random() * 0.8);
          this.entities.spawnSlide(k);
          if (k > 0.15 && !run.slideLine && this.mode === 'story') { run.slideLine = true; this.story.say(LINES.landslides); }
        }
        if (Math.random() < dt * k) this.shake(0.05 + 0.08 * k);
      }
    }
    if (id === 'ghats' || id === 'ash') {
      run.nextLightning -= dt;
      if (run.nextLightning <= 0) {
        run.nextLightning = 9 + Math.random() * 14;
        this.atmo.flash(id === 'ghats' ? 1.1 : 0.7);
        setTimeout(() => this.audio.play('thunder', { pan: Math.random() * 2 - 1 }), 300 + Math.random() * 1200);
      }
    }
    if (id === 'desert') {
      run.nextStorm -= dt;
      if (run.nextStorm <= 0 && run.sandstorm <= 0) {
        run.sandstorm = 13; run.nextStorm = 38 + Math.random() * 26;
        this.story.say(LINES.sandstorm);
      }
    }
    if (run.sandstorm > 0) {
      run.sandstorm -= dt;
      // it closes in fast, sits thick for most of its length, then lifts: at its worst you see a few car lengths
      const x = 1 - run.sandstorm / 13;
      const k = smoothstep(0, 0.16, x) * (1 - smoothstep(0.8, 1, x));
      this.weather.setExtra('sand', k * 6);
      this.atmo.target.fogFar = lerp(700, 36, k); this.atmo.target.fogNear = lerp(50, 1.5, k);
      this.atmo.target.fogColor.setHex(0xe6a06c).lerp(new THREE.Color(0xc8884c), k);
      if (run.sandstorm <= 0) { this.weather.setExtra('sand', 0); this.atmo.setRealm(this.realmIndex, false); }
    }
  }

  updateWorldOnly(dt) {
    this.updateCommon(dt, 1, true);
  }

  updateCamera(dt) {
    const car = this.car;
    const mode = CAMERA_MODES[this.camMode];
    this.carModel.setFirstPerson(mode === 'cockpit');
    const wantBack = this.input.held('lookBack') ? 1 : 0;
    this.lookBack = damp(this.lookBack, wantBack, 12, dt);
    // trauma shake
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    const speedBuzz = Math.min(1, car.speed / 90) * (car.grounded ? 0.04 : 0.01) + (car.boosting ? 0.03 : 0) + (this.gap < 150 ? (1 - this.gap / 150) * 0.12 : 0) + (this.pull || 0) * 0.14;
    const sh = (this.shakeOn ? this.trauma * this.trauma + speedBuzz * speedBuzz : 0);
    const nt = this.time * 23;
    const shx = noise1(nt, 1) * sh * 0.09, shy = noise1(nt, 2) * sh * 0.09, shr = noise1(nt, 3) * sh * 0.05;

    const fwd = _v.set(0, 0, -1).applyQuaternion(car.quat);
    const right = _v2.set(1, 0, 0).applyQuaternion(car.quat);
    const slip = car.speed > 6 ? Math.atan2(car.vel.dot(right), car.vel.dot(fwd)) : 0;

    if (mode === 'chase') {
      const f = this.track.frameAt(car.s, this.camFrame || (this.camFrame = makeFrame()));
      // follow the heading, leaning toward the travel direction only when actually moving forward
      const back = fwd.clone();
      if (car.vel.dot(fwd) > 3) back.lerp(car.vel.clone().normalize(), 0.5).normalize();
      if (this.lookBack > 0.5) back.negate();
      const want = car.pos.clone().addScaledVector(back, -7.2).addScaledVector(f.n, 2.3);
      this.camera.position.lerp(want, 1 - Math.exp(-dt * 8));
      const look = car.pos.clone().addScaledVector(back, 3).addScaledVector(f.n, 0.9);
      const m = new THREE.Matrix4().lookAt(this.camera.position, look, f.n);
      _q.setFromRotationMatrix(m);
      this.camera.quaternion.slerp(_q, 1 - Math.exp(-dt * 10));
      this.camera.position.x += shx * 3; this.camera.position.y += shy * 3;
    } else {
      // head physics: g-forces push the head around inside the cabin
      const a = car.accelLocal;
      const target = new THREE.Vector3(clamp(-a.x * 0.0028, -0.07, 0.07), clamp(-a.y * 0.0015, -0.05, 0.05), clamp(-a.z * 0.0024, -0.06, 0.06));
      this.headOff.lerp(target, 1 - Math.exp(-dt * 7));
      this.headBob = damp(this.headBob || 0, 0, 6, dt);
      const eye = mode === 'cockpit' ? EYE.clone() : new THREE.Vector3(0, 0.72, -1.25);
      eye.add(this.headOff); eye.y += this.headBob || 0;
      this.camPos.copy(eye).applyQuaternion(car.quat).add(car.pos);
      // orientation: lag behind the body a little, look into slides/steering, free-look, look-back
      this.camQuat.slerp(car.quat, 1 - Math.exp(-dt * 16));
      const yaw = clamp(slip * 0.45, -0.4, 0.4) - car.steerInput * 0.05 + this.input.lookX + this.lookBack * Math.PI;
      const pitch = this.input.lookY - 0.035 + (mode === 'hood' ? -0.02 : 0);
      const roll = clamp(-a.x * 0.0012, -0.05, 0.05);
      _e.set(pitch + shy, yaw + shx, roll + shr, 'YXZ');
      _q2.setFromEuler(_e);
      this.camera.quaternion.copy(this.camQuat).multiply(_q2);
      this.camera.position.copy(this.camPos);
      if (mode === 'cockpit' && this.lookBack > 0.5) this.camera.position.addScaledVector(_v.set(0, 0.1, 0.45).applyQuaternion(car.quat), 1);
    }
    // FOV breathes with speed and boost
    // portrait screens get a taller vertical FOV so the road stays in view
    const portrait = clamp(1 - this.camera.aspect, 0, 0.6);
    const fovT = this.settings.fov * (1 + portrait * 0.55) + clamp(car.speed / 85, 0, 1.3) * 9 + (car.boosting ? 6 : 0) + (car.padTimer > 0 || car.turbo > 0 ? 4 : 0) + (this.pull || 0) * 18;
    this.fovCur = damp(this.fovCur > 0 ? this.fovCur : fovT, fovT, 3, dt);
    this.fovKick = damp(this.fovKick, 0, 4, dt);
    this.camera.fov = this.fovCur + this.fovKick;
    this.camera.updateProjectionMatrix();
  }

  updateCommon(dt, timeScale, frozen = false) {
    const car = this.car;
    const playingLike = this.state === 'playing' || this.state === 'countdown' || this.state === 'dying';
    this.atmo.update(dt, this.time, this.camera, car.pos);
    this.weather.update(dt, this.time, this.camera.position, car.vel);
    this.fx.update(dt * timeScale, this.camera.position, this.realm.physics.gravity);
    this.world.animate(dt * timeScale);
    for (const p of this.portalVisuals) p.update(dt, this.time, car.s);
    // single shared portal light at the nearest upcoming portal
    let best = null;
    for (const p of this.portalVisuals) if (p.s > car.s - 40 && (!best || p.s < best.s)) best = p;
    if (best && best.s - car.s < 450) {
      this.portalLight.position.copy(best.lightPos);
      this.portalLight.color.copy(best.color);
      this.portalLight.intensity = (best.feat.engine ? 500 : 900) * clamp(1 - (best.s - car.s) / 450, 0, 1);
    } else this.portalLight.intensity = 0;

    const r = this.realm;
    const headlights = r.headlights;
    const beamFog = r.id === 'sea' ? 1.4 : r.id === 'snow' ? 0.8 : r.id === 'lab' ? 0.7 : r.id === 'ghats' ? 0.6 : 0.3;
    this.carModel.update(dt, this.time, car, {
      headlights, beamFog, shield: this.powerups.shield, blink: this.run.invuln > 0, lookBack: this.lookBack,
      accent: r.accent, modeName: r.mode.name, energy: this.energyRef.value, hull: this.hull, infinite: this.powerups.overdrive > 0, repairing: playingLike && !!(this.run && this.run.repairing),
      gone: this.overReason === 'consumed' && (this.state === 'over' || (this.state === 'dying' && this.dyingT > 0.2)),
      warning: this.hull < 30 ? 'HULL CRITICAL' : this.gap < 160 ? 'UNRAVELING ' + Math.max(0, Math.round(this.gap)) + 'm' : null, realmName: r.name.toUpperCase(),
    });

    // lens / post uniforms
    const u = this.post.u;
    u.uTime.value = this.time;
    const pull = playingLike ? this.pull || 0 : 0;
    const near = Math.max(pull, this.mode === 'story' && playingLike ? clamp(1 - this.gap / 220, 0, 1) : 0);
    const fp = CAMERA_MODES[this.camMode] !== 'chase' && playingLike;
    const inLab = r.id === 'lab';
    u.uRain.value = damp(u.uRain.value, fp && r.id === 'ghats' ? 1 : 0, 1.5, dt);
    u.uSnowGlass.value = damp(u.uSnowGlass.value, fp && r.id === 'snow' ? 0.35 : 0, 1, dt);
    this.splash = Math.max(0, (this.splash || 0) - dt * 0.45);
    u.uSplash.value = fp ? this.splash : 0;
    u.uFrost.value = damp(u.uFrost.value, fp && r.id === 'snow' ? 0.3 : 0, 1, dt);
    u.uHeat.value = damp(u.uHeat.value, r.id === 'desert' ? 1 : r.id === 'ash' ? 0.5 : 0, 1, dt);
    u.uWater.value = damp(u.uWater.value, r.id === 'sea' ? 1 : 0, 1, dt);
    u.uRift.value = damp(u.uRift.value, near, 3, dt);
    u.uDesat.value = damp(u.uDesat.value, this.worldSlow && playingLike ? 1 : 0, 4, dt);
    u.uDamage.value = Math.max(this.hull < 25 && playingLike ? 0.25 + 0.2 * Math.sin(this.time * 6) : 0, u.uDamage.value - dt * 1.8);
    u.uCrackAmt.value = fp ? this.crack.amount : 0;
    const boostFx = car.boosting || car.padTimer > 0 || car.turbo > 0 ? 1 : 0;
    this.radialBase = damp(this.radialBase, playingLike ? boostFx * 0.5 + clamp((car.speed - 60) / 50, 0, 0.3) + pull * 0.7 : 0, 4, dt);
    this.aberrBase = damp(this.aberrBase, boostFx * 0.3 + near * 0.8 + (this.worldSlow && playingLike ? 0.4 : 0), 4, dt);
    this.radialKick = damp(this.radialKick, 0, 3.2, dt); this.aberrKick = damp(this.aberrKick, 0, 3.5, dt);
    u.uRadial.value = this.radialBase + this.radialKick;
    u.uAberr.value = this.aberrBase + this.aberrKick;
    u.uFlash.value = Math.max(0, u.uFlash.value - dt * 1.6);
    if (this.settings.reduceMotion) {
      // Reduced Motion: no full-screen flashes, fringing or zoom blur (the storm's warp stays, softened: it is a warning)
      u.uFlash.value = Math.min(u.uFlash.value, 0.12);
      u.uAberr.value = Math.min(u.uAberr.value, 0.12);
      u.uRadial.value = Math.min(u.uRadial.value, 0.12);
      u.uRift.value = Math.min(u.uRift.value, 0.45);
    }
    u.uVignette.value = 0.32 + near * 0.3;
    u.uDriveSpeed.value = car.speed;
    if (this.state === 'dying' && this.overReason === 'consumed') {
      // within a quarter of a second the car is gone, and the screen burns out to white
      u.uRift.value = 1; u.uFade.value = 0;
      u.uWhite.value = clamp((this.dyingT - 0.12) / 0.8, 0, 1);
    } else if (this.state === 'dying') u.uFade.value = clamp(this.dyingT / 2.2, 0, 0.85);
    else {
      u.uFade.value = damp(u.uFade.value, 0, 3, dt);
      u.uWhite.value = damp(u.uWhite.value, this.state === 'over' && this.overReason === 'consumed' ? 0.35 : 0, 1.2, dt);
    }
    // wipers clear the rain
    const ph = this.carModel.wipeT % 3.0;
    if (ph < 0.6) { u.uWipeClean.value = this.carModel.wipeAngle; u.uWipeRegrow.value = 0; }
    else if (ph < 1.2) { u.uWipeClean.value = 1.7; u.uWipeRegrow.value = 0; }
    else { u.uWipeClean.value = 1.7; u.uWipeRegrow.value = (ph - 1.2) / 1.8; }
    if (this.carModel.activeMode !== 'MONSOON') { u.uWipeClean.value = -1; u.uWipeRegrow.value = 1; }
    this.atmo.alarm = inLab ? 1 : 0;

    // audio
    const surface = r.id === 'desert' ? (car.surfaceSand ? 'sand' : 'road') : r.id === 'snow' ? 'snow' : r.id === 'lab' || r.id === 'space' ? 'metal' : 'road';
    const threatI = this.entities ? 0 : 0;
    this.audio.update(dt, {
      playing: playingLike && !frozen, rpm: car.rpm, throttle: car.throttle || 0,
      speed: car.speed, slip: car.slipAmount, grounded: car.grounded, boost: car.boosting || car.turbo > 0, thrust: car.thrusting, swim: car.swimming,
      scrape: car.wallScrape, surface, space: r.id === 'space', unravel: near,
      intensity: (this.state === 'title' ? 0 : clamp(car.speed / 75, 0, 1) * 0.35 + near * 0.35 + (car.boosting ? 0.12 : 0) + this.difficulty * 0.1 + threatI),
    });
    this.story.update(dt);
  }

  render(dt) {
    if (this.state === 'loading' && !this.track) return;
    // shadows follow the car; update the map every frame on high, every other otherwise
    const sm = this.renderer.shadowMap;
    sm.needsUpdate = this.settings.quality === 'high' || this.frameN % 2 === 0;
    if (this.settings.mirror && this.frameN % this.quality.mirrorEvery === 0 && CAMERA_MODES[this.camMode] === 'cockpit' && this.state !== 'title' && this.state !== 'intro' && this.state !== 'ending') {
      const prev = sm.needsUpdate; sm.needsUpdate = false;
      this.carModel.renderMirror(this.renderer, this.scene, this.car, true);
      sm.needsUpdate = prev;
    }
    this.carModel.mirror.visible = this.settings.mirror;
    this.post.render(dt);
  }
}

window.game = new Game();
