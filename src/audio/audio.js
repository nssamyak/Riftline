// Procedural audio: engine/tyres/wind synthesis, one-shot SFX, realm ambiences. No samples.
import { Music } from './music.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function makeNoise(ctx, type = 'white', seconds = 2) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w;
      else if (type === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
  }
  return buf;
}

function makeIR(ctx, seconds = 2.6, decay = 2.4) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.85, music: 0.55, sfx: 0.9 };
    this.realm = null;
    this.timers = {};
    this.muted = false;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.ctx = ctx;
    this.white = makeNoise(ctx, 'white'); this.pink = makeNoise(ctx, 'pink'); this.brown = makeNoise(ctx, 'brown');
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.005; comp.release.value = 0.2;
    this.master.connect(comp); comp.connect(ctx.destination);
    this.worldFilter = ctx.createBiquadFilter(); this.worldFilter.type = 'lowpass'; this.worldFilter.frequency.value = 20000; this.worldFilter.Q.value = 0.5;
    this.worldFilter.connect(this.master);
    this.sfxBus = ctx.createGain(); this.sfxBus.connect(this.worldFilter);
    this.engineBus = ctx.createGain(); this.engineBus.connect(this.worldFilter);
    this.ambBus = ctx.createGain(); this.ambBus.connect(this.worldFilter);
    this.uiBus = ctx.createGain(); this.uiBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicFilter = ctx.createBiquadFilter(); this.musicFilter.type = 'lowpass'; this.musicFilter.frequency.value = 20000;
    this.musicBus.connect(this.musicFilter); this.musicFilter.connect(this.master);
    this.reverb = ctx.createConvolver(); this.reverb.buffer = makeIR(ctx);
    this.reverbOut = ctx.createGain(); this.reverbOut.gain.value = 0.5;
    this.reverb.connect(this.reverbOut); this.reverbOut.connect(this.master);
    this.reverbSend = ctx.createGain(); this.reverbSend.gain.value = 1; this.reverbSend.connect(this.reverb);
    this.applyVolumes();
    this._buildEngine();
    this._buildLoops();
    this.music = new Music(ctx, this.musicBus, this.reverbSend);
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : this.vol.master, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx, t, 0.05);
    this.engineBus.gain.setTargetAtTime(this.vol.sfx * 0.9, t, 0.05);
    this.ambBus.gain.setTargetAtTime(this.vol.sfx * 0.8, t, 0.05);
    this.uiBus.gain.setTargetAtTime(this.vol.sfx * 0.8, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.vol.music, t, 0.05);
  }
  setVolumes(v) { Object.assign(this.vol, v); this.applyVolumes(); }

  _src(buf, loop = true) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; return s; }

  _buildEngine() {
    const ctx = this.ctx;
    const out = ctx.createGain(); out.gain.value = 0;
    this.engOut = out; out.connect(this.engineBus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; lp.Q.value = 2;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2); }
    shaper.curve = curve;
    shaper.connect(lp); lp.connect(out);
    this.engLP = lp;
    const mk = (type, gain) => { const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain(); g.gain.value = gain; o.connect(g); g.connect(shaper); o.start(); return { o, g }; };
    this.eA = mk('sawtooth', 0.35); this.eA2 = mk('sawtooth', 0.25); this.eSub = mk('square', 0.3);
    // combustion roughness
    const n = this._src(this.brown); const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.Q.value = 1.2; nbp.frequency.value = 200;
    const ng = ctx.createGain(); ng.gain.value = 0.4; n.connect(nbp); nbp.connect(ng); ng.connect(shaper); n.start();
    this.eNoise = { bp: nbp, g: ng };
    // futuristic turbine whine
    const wh = ctx.createOscillator(); wh.type = 'triangle'; const whg = ctx.createGain(); whg.gain.value = 0;
    wh.connect(whg); whg.connect(this.engineBus); wh.start();
    this.whine = { o: wh, g: whg };
    // tyres
    const tn = this._src(this.white); const tbp = ctx.createBiquadFilter(); tbp.type = 'bandpass'; tbp.frequency.value = 1700; tbp.Q.value = 7;
    const tg = ctx.createGain(); tg.gain.value = 0; tn.connect(tbp); tbp.connect(tg); tg.connect(this.sfxBus); tn.start();
    this.tyre = { bp: tbp, g: tg };
    // road rumble
    const rn = this._src(this.brown); const rlp = ctx.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 160;
    const rg = ctx.createGain(); rg.gain.value = 0; rn.connect(rlp); rlp.connect(rg); rg.connect(this.sfxBus); rn.start();
    this.road = { lp: rlp, g: rg };
    // wind
    const wn = this._src(this.pink); const wbp = ctx.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 500; wbp.Q.value = 0.7;
    const wg = ctx.createGain(); wg.gain.value = 0; wn.connect(wbp); wbp.connect(wg); wg.connect(this.sfxBus); wn.start();
    this.wind = { bp: wbp, g: wg };
    // boost / rocket roar
    const bn = this._src(this.white); const blp = ctx.createBiquadFilter(); blp.type = 'lowpass'; blp.frequency.value = 900; blp.Q.value = 1.5;
    const bg = ctx.createGain(); bg.gain.value = 0; bn.connect(blp); blp.connect(bg); bg.connect(this.sfxBus); bn.start();
    const bo = ctx.createOscillator(); bo.type = 'sawtooth'; bo.frequency.value = 55; const bog = ctx.createGain(); bog.gain.value = 0.25; bo.connect(bog); bog.connect(blp); bo.start();
    this.boost = { lp: blp, g: bg };
    // scrape
    const sn = this._src(this.white); const sbp = ctx.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 3200; sbp.Q.value = 3;
    const sg = ctx.createGain(); sg.gain.value = 0; sn.connect(sbp); sbp.connect(sg); sg.connect(this.sfxBus); sn.start();
    this.scrape = { g: sg, bp: sbp };
    // propeller hum
    const po = ctx.createOscillator(); po.type = 'sawtooth'; const plp = ctx.createBiquadFilter(); plp.type = 'lowpass'; plp.frequency.value = 300;
    const pg = ctx.createGain(); pg.gain.value = 0; po.connect(plp); plp.connect(pg); pg.connect(this.sfxBus); po.start();
    this.prop = { o: po, g: pg };
    // unraveling drone
    const uo = ctx.createOscillator(); uo.type = 'sawtooth'; uo.frequency.value = 36;
    const uo2 = ctx.createOscillator(); uo2.type = 'sawtooth'; uo2.frequency.value = 36.7;
    const ulp = ctx.createBiquadFilter(); ulp.type = 'lowpass'; ulp.frequency.value = 180; ulp.Q.value = 4;
    const ug = ctx.createGain(); ug.gain.value = 0;
    uo.connect(ulp); uo2.connect(ulp); ulp.connect(ug); ug.connect(this.master); uo.start(); uo2.start();
    this.unravel = { g: ug, lp: ulp };
  }

  _buildLoops() {
    const ctx = this.ctx;
    this.amb = {};
    const loop = (name, buf, type, freq, q, gain = 0) => {
      const s = this._src(buf); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = gain; s.connect(f); f.connect(g); g.connect(this.ambBus); s.start();
      this.amb[name] = { g, f, target: 0 };
    };
    loop('breeze', this.pink, 'bandpass', 600, 0.6);
    loop('rain', this.white, 'highpass', 1400, 0.4);
    loop('rainLow', this.pink, 'lowpass', 600, 0.5);
    loop('howl', this.pink, 'bandpass', 420, 4);
    loop('coldwind', this.pink, 'bandpass', 900, 3);
    loop('rumble', this.brown, 'lowpass', 120, 0.7);
    loop('fireBed', this.white, 'bandpass', 2500, 0.8);
    loop('vent', this.pink, 'bandpass', 300, 0.8);
    loop('deep', this.brown, 'lowpass', 220, 0.8);
    // lab mains hum & space drone
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 60;
    const hlp = ctx.createBiquadFilter(); hlp.type = 'lowpass'; hlp.frequency.value = 260;
    const hg = ctx.createGain(); hg.gain.value = 0; hum.connect(hlp); hlp.connect(hg); hg.connect(this.ambBus); hum.start();
    this.amb.hum = { g: hg, target: 0 };
    const pad = ctx.createGain(); pad.gain.value = 0; pad.connect(this.ambBus);
    for (const f of [55, 82.4, 110.2, 164.8]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.25; o.connect(g); g.connect(pad); o.start(); }
    this.amb.drone = { g: pad, target: 0 };
  }

  setRealm(realm) {
    this.realm = realm;
    if (!this.ctx) return;
    const T = { breeze: 0, rain: 0, rainLow: 0, howl: 0, coldwind: 0, rumble: 0, fireBed: 0, vent: 0, deep: 0, hum: 0, drone: 0 };
    switch (realm.id) {
      case 'forest': T.breeze = 0.12; break;
      case 'ghats': T.rain = 0.2; T.rainLow = 0.25; T.breeze = 0.05; break;
      case 'desert': T.howl = 0.14; T.breeze = 0.1; break;
      case 'snow': T.coldwind = 0.1; T.breeze = 0.08; break;
      case 'ash': T.rumble = 0.35; T.fireBed = 0.05; T.howl = 0.05; break;
      case 'lab': T.hum = 0.035; T.vent = 0.1; break;
      case 'space': T.drone = 0.07; break;
      case 'sea': T.deep = 0.45; break;
    }
    const t = this.ctx.currentTime;
    for (const k in T) this.amb[k].g.gain.setTargetAtTime(T[k], t, 1.2);
    this.worldFilter.frequency.setTargetAtTime(realm.id === 'sea' ? 900 : realm.id === 'space' ? 5000 : 20000, t, 0.4);
    this.musicFilter.frequency.setTargetAtTime(realm.id === 'sea' ? 2400 : 20000, t, 0.6);
    this.reverbOut.gain.setTargetAtTime(realm.id === 'lab' ? 0.9 : realm.id === 'sea' ? 0.8 : realm.id === 'space' ? 0.75 : 0.45, t, 0.5);
  }

  /** Continuous sounds, called each frame. */
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const T = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k);
    const on = s.playing ? 1 : 0;
    const f = (s.rpm / 60) * 3;
    T(this.eA.o.frequency, f, 0.02); T(this.eA2.o.frequency, f * 1.006, 0.02); T(this.eSub.o.frequency, f / 2, 0.02);
    T(this.eNoise.bp.frequency, f * 2.2, 0.03);
    T(this.engLP.frequency, 260 + s.throttle * 1900 + s.rpm * 0.22 + (s.boost ? 900 : 0), 0.04);
    T(this.engOut.gain, on * (0.13 + s.throttle * 0.14 + (s.boost ? 0.05 : 0)) * (s.swim ? 0.5 : 1), 0.05);
    T(this.whine.o.frequency, 180 + s.speed * 16, 0.05);
    T(this.whine.g.gain, on * (0.012 + Math.min(1, s.speed / 70) * 0.03), 0.1);
    const slip = clamp((s.slip - 1) / 6, 0, 1) * (s.grounded ? 1 : 0);
    T(this.tyre.g.gain, on * slip * (s.surface === 'sand' || s.surface === 'snow' ? 0.05 : 0.11), 0.04);
    T(this.tyre.bp.frequency, (s.surface === 'snow' ? 900 : s.surface === 'sand' ? 700 : 1500) + Math.sin(t * 13) * 120, 0.05);
    T(this.road.g.gain, on * (s.grounded ? Math.min(1, s.speed / 60) * 0.35 : 0), 0.08);
    T(this.road.lp.frequency, s.surface === 'metal' ? 260 : s.surface === 'sand' ? 120 : 160, 0.2);
    T(this.wind.g.gain, on * Math.min(1, (s.speed / 80) ** 2) * (s.space ? 0.02 : 0.16), 0.1);
    T(this.wind.bp.frequency, 300 + s.speed * 14, 0.1);
    T(this.boost.g.gain, on * (s.boost ? (s.space ? 0.32 : 0.2) : s.thrust ? 0.15 : 0), 0.06);
    T(this.boost.lp.frequency, s.boost ? 1400 + Math.sin(t * 30) * 200 : 600, 0.05);
    T(this.scrape.g.gain, on * s.scrape * 0.18, 0.03);
    T(this.prop.g.gain, on * (s.swim ? 0.05 + s.throttle * 0.06 : 0), 0.1);
    T(this.prop.o.frequency, 60 + s.speed * 3, 0.1);
    T(this.unravel.g.gain, on * s.unravel * 0.35, 0.2);
    T(this.unravel.lp.frequency, 120 + s.unravel * 300, 0.2);
    if (this.music) this.music.update(dt, s);
    this._ambientEvents(dt, s);
  }

  _ambientEvents(dt, s) {
    if (!this.realm || !s.playing) return;
    const id = this.realm.id;
    const every = (key, mean, fn) => { this.timers[key] = (this.timers[key] ?? Math.random() * mean) - dt; if (this.timers[key] <= 0) { this.timers[key] = mean * (0.5 + Math.random()); fn(); } };
    if (id === 'forest') every('bird', 1.6, () => this.play('bird', { pan: Math.random() * 2 - 1, vol: 0.35 + Math.random() * 0.3 }));
    if (id === 'ghats') every('drip', 0.3, () => this.play('drip', { pan: Math.random() * 2 - 1, vol: 0.2 }));
    if (id === 'ash') every('crackle', 0.25, () => this.play('crackle', { pan: Math.random() * 2 - 1, vol: 0.25 }));
    if (id === 'sea') every('bubble', 0.5, () => this.play('bubble', { pan: Math.random() * 2 - 1, vol: 0.3 }));
    if (id === 'snow') every('wolfFar', 28, () => this.play('howl', { pan: Math.random() * 2 - 1, vol: 0.25 }));
    if (id === 'lab') every('alarm', 7, () => this.play('alarm', { vol: 0.25 }));
    if (id === 'space') every('radio', 9, () => this.play('static', { vol: 0.15, pan: Math.random() * 2 - 1 }));
  }

  // ------------------------------------------------------------- one-shots
  _out(opts) {
    const g = this.ctx.createGain(); g.gain.value = opts.vol ?? 1;
    let node = g;
    if (opts.pan) { const p = this.ctx.createStereoPanner(); p.pan.value = clamp(opts.pan, -1, 1); g.connect(p); node = p; }
    node.connect(opts.ui ? this.uiBus : this.sfxBus);
    if (opts.verb) { const r = this.ctx.createGain(); r.gain.value = opts.verb; g.connect(r); r.connect(this.reverbSend); }
    return g;
  }
  _osc(type, f, t0, dur, out, env = {}) {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t0);
    if (env.to) o.frequency.exponentialRampToValueAtTime(Math.max(1, env.to), t0 + (env.sweep ?? dur));
    const g = this.ctx.createGain();
    const a = env.a ?? 0.005, peak = env.peak ?? 1;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let last = o;
    if (env.filter) { const f2 = this.ctx.createBiquadFilter(); f2.type = env.filter; f2.frequency.value = env.ff || 1000; f2.Q.value = env.q || 1; o.connect(f2); last = f2; }
    last.connect(g); g.connect(out);
    o.start(t0); o.stop(t0 + dur + 0.05);
    return o;
  }
  _noise(t0, dur, out, { type = 'lowpass', f = 1000, to = null, q = 1, peak = 1, a = 0.003, buf = null, sweep = null } = {}) {
    const s = this._src(buf || this.white, false);
    const fl = this.ctx.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t0); fl.Q.value = q;
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t0 + (sweep ?? dur));
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(fl); fl.connect(g); g.connect(out);
    s.start(t0, Math.random()); s.stop(t0 + dur + 0.05);
  }

  play(name, opts = {}) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.005;
    const out = this._out(opts);
    const r = Math.random;
    switch (name) {
      case 'hop':
        this._noise(t, 0.18, out, { type: 'highpass', f: 2500, peak: 0.25 });
        this._osc('sine', 260, t, 0.16, out, { to: 620, peak: 0.25 });
        break;
      case 'land': {
        const k = clamp(opts.k ?? 0.5, 0.1, 1);
        this._osc('sine', 90, t, 0.35, out, { to: 38, peak: 0.6 * k + 0.2 });
        this._noise(t, 0.25, out, { f: 900, to: 200, peak: 0.4 * k + 0.1 });
        break;
      }
      case 'hit': {
        const k = clamp(opts.k ?? 0.6, 0.2, 1);
        this._osc('sine', 110, t, 0.4, out, { to: 40, peak: 0.8 * k });
        this._noise(t, 0.35, out, { f: 2400, to: 300, peak: 0.6 * k });
        for (const f of [420, 980, 1730]) this._noise(t, 0.5, out, { type: 'bandpass', f: f * (0.9 + r() * 0.2), q: 18, peak: 0.35 * k });
        break;
      }
      case 'wall':
        this._noise(t, 0.3, out, { type: 'bandpass', f: 2600, q: 2, peak: 0.4 });
        this._osc('sine', 80, t, 0.2, out, { to: 40, peak: 0.4 });
        break;
      case 'smash':
        for (let i = 0; i < 4; i++) this._noise(t + i * 0.035, 0.12, out, { type: 'bandpass', f: 800 + r() * 2500, q: 3, peak: 0.35 });
        this._osc('sine', 120, t, 0.18, out, { to: 50, peak: 0.4 });
        break;
      case 'phase':
        this._osc('sine', 1400, t, 0.45, out, { to: 160, peak: 0.25 });
        this._osc('triangle', 2100, t, 0.3, out, { to: 900, peak: 0.12 });
        this._noise(t, 0.4, out, { type: 'bandpass', f: 4000, to: 800, q: 4, peak: 0.12 });
        break;
      case 'shard': {
        const scale = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
        const step = scale[(opts.combo ?? 0) % scale.length] + 12 * Math.floor((opts.combo ?? 0) / scale.length) * 0;
        const f = 880 * Math.pow(2, step / 12);
        const o2 = this._out({ ...opts, verb: 0.35 });
        this._osc('sine', f, t, 0.35, o2, { peak: 0.18 });
        this._osc('sine', f * 2, t, 0.18, o2, { peak: 0.06 });
        this._osc('triangle', f * 3, t, 0.08, o2, { peak: 0.03 });
        break;
      }
      case 'powerup': {
        const o2 = this._out({ ...opts, verb: 0.4 });
        [0, 4, 7, 12, 16].forEach((st, i) => this._osc('triangle', 523 * Math.pow(2, st / 12), t + i * 0.055, 0.3, o2, { peak: 0.2 }));
        this._noise(t, 0.6, o2, { type: 'highpass', f: 6000, peak: 0.08 });
        break;
      }
      case 'boostStart':
        this._noise(t, 0.6, out, { type: 'bandpass', f: 300, to: 3500, q: 2, peak: 0.35, sweep: 0.4 });
        this._osc('sawtooth', 80, t, 0.5, out, { to: 160, peak: 0.12, filter: 'lowpass', ff: 600 });
        break;
      case 'pad':
        this._noise(t, 0.7, out, { type: 'bandpass', f: 400, to: 5000, q: 1.5, peak: 0.35, sweep: 0.5 });
        this._osc('square', 220, t, 0.4, out, { to: 880, peak: 0.08, filter: 'lowpass', ff: 2000 });
        break;
      case 'driftBoost': {
        const lvl = opts.level || 1;
        this._noise(t, 0.5, out, { type: 'bandpass', f: 600 * lvl, to: 5000, q: 2, peak: 0.25 + lvl * 0.05 });
        this._osc('sawtooth', 200 * lvl, t, 0.3, out, { to: 900 * lvl, peak: 0.08, filter: 'lowpass', ff: 3000 });
        break;
      }
      case 'drift':
        this._osc('square', 600, t, 0.08, out, { peak: 0.05 });
        break;
      case 'portal': {
        const o2 = this._out({ ...opts, verb: 0.8 });
        this._noise(t, 2.2, o2, { type: 'bandpass', f: 200, to: 6000, q: 1.2, peak: 0.5, a: 0.4, sweep: 1.2 });
        this._osc('sine', 55, t + 0.9, 1.6, o2, { to: 30, peak: 0.7 });
        this._osc('sawtooth', 110, t, 1.4, o2, { to: 880, peak: 0.1, filter: 'lowpass', ff: 1500 });
        [0, 7, 12, 19].forEach((st, i) => this._osc('sine', 330 * Math.pow(2, st / 12), t + 0.9 + i * 0.07, 1.6, o2, { peak: 0.08 }));
        break;
      }
      case 'explosion': {
        const o2 = this._out({ ...opts, verb: 0.4 });
        this._noise(t, 1.6, o2, { f: 3500, to: 90, peak: 0.9, sweep: 1.4 });
        this._osc('sine', 70, t, 1.2, o2, { to: 25, peak: 0.9 });
        this._noise(t + 0.05, 0.9, o2, { buf: this.brown, f: 400, peak: 0.6 });
        break;
      }
      case 'horn': {
        for (const f of [349, 440]) this._osc('square', f, t, 0.9, out, { peak: 0.09, filter: 'lowpass', ff: 1800, a: 0.02 });
        for (const f of [349, 440]) this._osc('square', f * 0.98, t + 1.0, 0.5, out, { peak: 0.07, filter: 'lowpass', ff: 1600, a: 0.02 });
        break;
      }
      case 'moo': {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(130, t); o.frequency.linearRampToValueAtTime(150, t + 0.3); o.frequency.linearRampToValueAtTime(105, t + 1.1);
        const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.setValueAtTime(450, t); f1.frequency.linearRampToValueAtTime(750, t + 0.4); f1.frequency.linearRampToValueAtTime(380, t + 1.1); f1.Q.value = 5;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
        o.connect(f1); f1.connect(g); g.connect(out); o.start(t); o.stop(t + 1.3);
        break;
      }
      case 'monkey':
        for (let i = 0; i < 5; i++) this._osc('sine', 900 + r() * 700, t + i * 0.09, 0.08, out, { to: 1500 + r() * 600, peak: 0.12 });
        break;
      case 'howl': {
        const o = this.ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(380, t); o.frequency.linearRampToValueAtTime(720, t + 0.6); o.frequency.linearRampToValueAtTime(640, t + 1.4); o.frequency.linearRampToValueAtTime(420, t + 2.0);
        const lfo = this.ctx.createOscillator(); lfo.frequency.value = 6; const lg = this.ctx.createGain(); lg.gain.value = 12; lfo.connect(lg); lg.connect(o.frequency);
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
        const o2 = this._out({ ...opts, verb: 0.9 }); o.connect(g); g.connect(o2); o.start(t); lfo.start(t); o.stop(t + 2.2); lfo.stop(t + 2.2);
        break;
      }
      case 'grunt':
        this._osc('sawtooth', 95, t, 0.35, out, { to: 70, peak: 0.25, filter: 'lowpass', ff: 500 });
        break;
      case 'creak': {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(70, t);
        for (let i = 1; i < 12; i++) o.frequency.linearRampToValueAtTime(50 + r() * 90, t + i * 0.12);
        const f1 = this.ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 900; f1.Q.value = 6;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        o.connect(f1); f1.connect(g); g.connect(out); o.start(t); o.stop(t + 1.6);
        break;
      }
      case 'thud':
        this._osc('sine', 70, t, 0.7, out, { to: 30, peak: 0.8 });
        this._noise(t, 0.5, out, { buf: this.brown, f: 300, peak: 0.6 });
        break;
      case 'rumble':
        this._noise(t, 2.4, out, { buf: this.brown, f: 220, peak: 0.7, a: 0.3 });
        break;
      case 'worm': {
        const o2 = this._out({ ...opts, verb: 0.6 });
        const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(48, t); o.frequency.linearRampToValueAtTime(75, t + 0.8); o.frequency.linearRampToValueAtTime(40, t + 2.6);
        const fm = this.ctx.createOscillator(); fm.frequency.value = 23; const fg = this.ctx.createGain(); fg.gain.value = 25; fm.connect(fg); fg.connect(o.frequency);
        const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.7, t + 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8);
        o.connect(lp); lp.connect(g); g.connect(o2); o.start(t); fm.start(t); o.stop(t + 3); fm.stop(t + 3);
        this._noise(t, 2.5, o2, { buf: this.brown, f: 500, peak: 0.6, a: 0.2 });
        break;
      }
      case 'collapse':
        this._noise(t, 3.2, out, { buf: this.brown, f: 300, peak: 0.8, a: 0.4 });
        for (let i = 0; i < 8; i++) this._noise(t + 0.2 + r() * 2.2, 0.15, out, { type: 'bandpass', f: 1500 + r() * 2000, q: 4, peak: 0.25 });
        break;
      case 'whistle':
        this._osc('sine', 2600, t, 2.2, out, { to: 380, peak: 0.12, a: 0.3, sweep: 2.1 });
        this._noise(t, 2.2, out, { type: 'bandpass', f: 3000, to: 500, q: 3, peak: 0.08, a: 0.4 });
        break;
      case 'fire':
        this._noise(t, 0.9, out, { type: 'bandpass', f: 600, to: 2400, q: 0.8, peak: 0.4 });
        break;
      case 'zap':
        for (let i = 0; i < 6; i++) this._osc('square', 200 + r() * 1800, t + i * 0.03, 0.04, out, { peak: 0.08 });
        this._noise(t, 0.25, out, { type: 'highpass', f: 3000, peak: 0.2 });
        break;
      case 'door':
        this._osc('sine', 60, t, 0.6, out, { to: 35, peak: 0.6 });
        for (const f of [310, 620, 1240]) this._noise(t, 0.7, out, { type: 'bandpass', f, q: 25, peak: 0.25 });
        break;
      case 'whoosh':
        this._noise(t, 0.8, out, { type: 'bandpass', f: 400, to: 2500, q: 1.5, peak: 0.4, sweep: 0.4 });
        break;
      case 'whale': {
        const o2 = this._out({ ...opts, verb: 1.0 });
        const o = this.ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(420, t + 1.2); o.frequency.exponentialRampToValueAtTime(260, t + 2.6); o.frequency.exponentialRampToValueAtTime(180, t + 3.6);
        const lfo = this.ctx.createOscillator(); lfo.frequency.value = 4; const lg = this.ctx.createGain(); lg.gain.value = 6; lfo.connect(lg); lg.connect(o.frequency);
        const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
        o.connect(g); g.connect(o2); o.start(t); lfo.start(t); o.stop(t + 4); lfo.stop(t + 4);
        break;
      }
      case 'thunder':
        this._noise(t, 3.5, this._out({ ...opts, verb: 0.6 }), { buf: this.brown, f: 600, to: 80, peak: 0.9, a: 0.02, sweep: 2.5 });
        this._noise(t, 0.4, out, { type: 'highpass', f: 2000, peak: 0.25 });
        break;
      case 'radio':
        this._noise(t, 0.16, out, { type: 'bandpass', f: 2200, q: 2, peak: 0.12, ui: true });
        this._osc('sine', 1320, t + 0.12, 0.07, out, { peak: 0.08 });
        this._osc('sine', 1760, t + 0.2, 0.07, out, { peak: 0.08 });
        break;
      case 'static':
        this._noise(t, 0.6, out, { type: 'bandpass', f: 1800, q: 1.5, peak: 0.15 });
        break;
      case 'ui': this._osc('sine', 1200, t, 0.06, out, { peak: 0.12 }); break;
      case 'uiMove': this._osc('triangle', 880, t, 0.05, out, { peak: 0.08 }); break;
      case 'uiSelect': this._osc('triangle', 660, t, 0.12, out, { to: 1320, peak: 0.14 }); break;
      case 'warn':
        this._osc('square', 880, t, 0.12, out, { peak: 0.08, filter: 'lowpass', ff: 2500 });
        this._osc('square', 880, t + 0.18, 0.12, out, { peak: 0.08, filter: 'lowpass', ff: 2500 });
        break;
      case 'alarm':
        for (let i = 0; i < 3; i++) { this._osc('sawtooth', 620, t + i * 0.6, 0.28, out, { peak: 0.06, filter: 'lowpass', ff: 1400 }); this._osc('sawtooth', 465, t + i * 0.6 + 0.3, 0.28, out, { peak: 0.06, filter: 'lowpass', ff: 1400 }); }
        break;
      case 'splash':
        this._noise(t, 0.8, out, { type: 'highpass', f: 900, peak: 0.45 });
        this._noise(t, 0.5, out, { f: 600, peak: 0.3 });
        break;
      case 'shieldHit':
        this._osc('sine', 300, t, 0.5, out, { to: 900, peak: 0.25 });
        this._noise(t, 0.4, out, { type: 'bandpass', f: 3000, q: 3, peak: 0.15 });
        break;
      case 'repair': [0, 5, 9, 12].forEach((st, i) => this._osc('sine', 440 * Math.pow(2, st / 12), t + i * 0.08, 0.4, out, { peak: 0.15 })); break;
      case 'chrono':
        this._osc('sine', 600, t, 1.2, out, { to: 80, peak: 0.3, sweep: 1.0 });
        this._noise(t, 1.0, out, { type: 'bandpass', f: 3000, to: 300, q: 2, peak: 0.12 });
        break;
      case 'shock':
        this._osc('sine', 50, t, 1.0, out, { to: 30, peak: 0.9 });
        this._noise(t, 0.9, out, { type: 'bandpass', f: 200, to: 6000, q: 1, peak: 0.4, sweep: 0.6 });
        break;
      case 'sting': {
        // realm crossing: a bright chord stab over a sub drop, the chord set by the realm (opts.root)
        const o2 = this._out({ ...opts, verb: 0.7 });
        const root = opts.root || 220;
        this._osc('sine', 62, t, 0.9, o2, { to: 31, peak: 0.75 });
        [0, 7, 12, 16, 19].forEach((st, i) => this._osc('sawtooth', root * Math.pow(2, st / 12), t + i * 0.012, 1.1, o2, { peak: 0.06, filter: 'lowpass', ff: 3200 }));
        [12, 19, 24].forEach((st, i) => this._osc('sine', root * Math.pow(2, st / 12), t + 0.08 + i * 0.09, 0.9, o2, { peak: 0.07 }));
        this._noise(t, 0.5, o2, { type: 'highpass', f: 5000, peak: 0.1 });
        break;
      }
      case 'morph':
        for (let i = 0; i < 6; i++) this._noise(t + i * 0.07, 0.04, out, { type: 'bandpass', f: 2500 + r() * 1500, q: 8, peak: 0.25 });
        this._osc('sawtooth', 240, t + 0.1, 0.55, out, { to: 820, peak: 0.07, filter: 'lowpass', ff: 1800 });
        this._noise(t + 0.4, 0.4, out, { type: 'highpass', f: 4000, peak: 0.12 });
        this._osc('sine', 90, t + 0.62, 0.25, out, { to: 50, peak: 0.4 });
        break;
      case 'bird': {
        const f = 2400 + r() * 1800, n = 2 + Math.floor(r() * 4);
        for (let i = 0; i < n; i++) this._osc('sine', f * (0.9 + r() * 0.2), t + i * 0.1, 0.07, out, { to: f * (1.2 + r() * 0.3), peak: 0.06 });
        break;
      }
      case 'drip': this._osc('sine', 1800 + r() * 1500, t, 0.05, out, { to: 600, peak: 0.04 }); break;
      case 'crackle': for (let i = 0; i < 3; i++) this._noise(t + r() * 0.1, 0.02, out, { type: 'highpass', f: 2000, peak: 0.2 }); break;
      case 'bubble': this._osc('sine', 300 + r() * 500, t, 0.12, out, { to: 900 + r() * 600, peak: 0.08 }); break;
      case 'bounce':
        this._osc('sine', 180, t, 0.4, out, { to: 900, peak: 0.3 });
        this._osc('triangle', 360, t, 0.3, out, { to: 1400, peak: 0.1 });
        break;
      case 'ring':
        [0, 7, 12].forEach((st, i) => this._osc('sine', 660 * Math.pow(2, st / 12), t + i * 0.04, 0.5, this._out({ verb: 0.5 }), { peak: 0.12 }));
        this._noise(t, 0.5, out, { type: 'bandpass', f: 800, to: 4000, q: 2, peak: 0.25 });
        break;
      case 'nearMiss': this._noise(t, 0.35, out, { type: 'bandpass', f: 1200, to: 300, q: 1.5, peak: 0.3 }); break;
      case 'grunt2': break;
    }
  }

  duck(amount = 0.55, time = 0.3) { if (this.music) this.music.duck(amount, time); }
  toggleMusic() { if (this.music) this.music.enabled = !this.music.enabled; return this.music?.enabled; }
}
