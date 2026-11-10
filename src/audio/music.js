// Generative, adaptive soundtrack. Each realm has its own scale, groove and instruments;
// layers fade in with intensity (speed, danger, the Unraveling closing in).

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

const AEOLIAN = [0, 2, 3, 5, 7, 8, 10], LYDIAN = [0, 2, 4, 6, 7, 9, 11], DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10], HIJAZ = [0, 1, 4, 5, 7, 8, 10], MEGH = [0, 2, 5, 7, 10];

// drum grids: 16 steps per bar; values = velocity
const G = (s) => s.split('').map((c) => (c === '.' ? 0 : c === 'x' ? 1 : c === 'o' ? 0.6 : 0.35));

export const STYLES = {
  title: { bpm: 78, root: 50, scale: AEOLIAN, prog: [0, 5, 2, 6], kit: null, bass: 'sub', arp: 'bell', arpRate: 2, pad: 0.16, lead: null, base: 0.38 },
  ending: { bpm: 66, root: 53, scale: LYDIAN, prog: [0, 4, 5, 3, 0, 4, 1, 0], kit: null, bass: 'sub', arp: 'bell', arpRate: 2, pad: 0.2, lead: 'flute', base: 0.42 },
  forest: { bpm: 104, root: 53, scale: LYDIAN, prog: [0, 1, 4, 0, 5, 1, 3, 4], kit: 'soft', bass: 'round', arp: 'pluck', arpRate: 1, pad: 0.1, lead: 'flute', base: 0.3,
    kick: G('x.....o...x.....'), snare: G('....o.......o...'), hat: G('-.-.-.-.-.-.-.-.') },
  ghats: { bpm: 96, root: 50, scale: MEGH, prog: [0, 0, 2, 0, 3, 2, 0, 0], kit: 'tabla', bass: 'round', arp: null, pad: 0.07, lead: 'sitar', drone: true, base: 0.35 },
  desert: { bpm: 108, root: 52, scale: HIJAZ, prog: [0, 0, 1, 0, 6, 1, 0, 0], kit: 'darbuka', bass: 'pulse', arp: 'oud', arpRate: 2, pad: 0.08, lead: 'reed', base: 0.35 },
  snow: { bpm: 90, root: 49, scale: AEOLIAN, prog: [0, 5, 3, 4, 0, 5, 6, 4], kit: 'soft', bass: 'sub', arp: 'bell', arpRate: 2, pad: 0.14, lead: 'glass', base: 0.3,
    kick: G('x.......x.......'), snare: G('........o.......'), hat: G('..-...-...-...-.') },
  ash: { bpm: 128, root: 45, scale: PHRYGIAN, prog: [0, 0, 1, 0, 5, 5, 1, 6], kit: 'heavy', bass: 'grind', arp: 'saw', arpRate: 1, pad: 0.08, lead: 'scream', base: 0.45,
    kick: G('x...x...x...x..o'), snare: G('....x.......x...'), hat: G('..o...o...o...o.') },
  lab: { bpm: 124, root: 48, scale: AEOLIAN, prog: [0, 0, 5, 4, 0, 0, 3, 4], kit: 'techno', bass: 'acid', arp: 'blip', arpRate: 1, pad: 0.06, lead: null, base: 0.45,
    kick: G('x...x...x...x...'), snare: G('....x.......x...'), hat: G('--o---o---o---o-') },
  space: { bpm: 112, root: 51, scale: AEOLIAN, prog: [0, 5, 2, 6, 0, 5, 3, 4], kit: 'wave', bass: 'pulse8', arp: 'saw', arpRate: 1, pad: 0.16, lead: 'synth', base: 0.4,
    kick: G('x.......x.......'), snare: G('....x.......x...'), hat: G('-.-.-.-.-.-.-.-.') },
  sea: { bpm: 84, root: 46, scale: DORIAN, prog: [0, 3, 5, 4, 0, 3, 2, 4], kit: 'soft', bass: 'sub', arp: 'bubble', arpRate: 2, pad: 0.16, lead: 'whale', base: 0.3,
    kick: G('x.........x.....'), snare: G('........-.......'), hat: G('..-...-...-...-.') },
};

const TABLA = ['dha', 'dhin', 'dhin', 'dha', 'dha', 'dhin', 'dhin', 'dha', 'dha', 'tin', 'tin', 'ta', 'ta', 'dhin', 'dhin', 'dha'];
const DARBUKA = ['dum', null, 'tek', 'tek', null, 'dum', null, 'tek', 'dum', null, 'tek', 'tek', null, 'dum', 'ka', 'tek'];

export class Music {
  constructor(ctx, out, reverbSend) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.gain.value = 0.9; this.out.connect(out);
    // safety soft-clip so no single voice can ever swamp the mix
    this.clip = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) { const x = (i / (curve.length - 1)) * 2 - 1; curve[i] = Math.tanh(x); }
    this.clip.curve = curve;
    this.clip.connect(this.out);
    this.duckGain = ctx.createGain(); this.duckGain.gain.value = 1; this.duckGain.connect(this.clip);
    this.verb = ctx.createGain(); this.verb.gain.value = 0.35; this.verb.connect(reverbSend);
    // ping-pong-ish delay for arps
    this.delay = ctx.createDelay(1.5); this.delayFb = ctx.createGain(); this.delayFb.gain.value = 0.32;
    this.delayLP = ctx.createBiquadFilter(); this.delayLP.type = 'lowpass'; this.delayLP.frequency.value = 2600;
    this.delayWet = ctx.createGain(); this.delayWet.gain.value = 0.28;
    this.delay.connect(this.delayLP); this.delayLP.connect(this.delayFb); this.delayFb.connect(this.delay);
    this.delayLP.connect(this.delayWet); this.delayWet.connect(this.duckGain);
    this.bus = ctx.createGain(); this.bus.connect(this.duckGain); this.bus.connect(this.verb);
    this.noise = (() => { const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();
    this.style = null; this.pending = null;
    this.step = 0; this.bar = 0; this.next = 0;
    this.intensity = 0.3; this.tension = 0;
    this.enabled = true;
    this.phrase = [];
  }

  setStyle(name) {
    const st = STYLES[name];
    if (!st || st === this.style) return;
    if (!this.style) { this.style = st; this._reset(); }
    else this.pending = st;
  }
  _reset() {
    this.step = 0; this.bar = 0;
    this.next = this.ctx.currentTime + 0.1;
    this.delay.delayTime.value = (60 / this.style.bpm) * 0.75;
    this._newPhrase();
  }
  duck(amount, time) {
    const t = this.ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(t);
    this.duckGain.gain.setTargetAtTime(amount, t, 0.08);
    this.duckGain.gain.setTargetAtTime(1, t + time, 0.5);
  }

  update(dt, s) {
    if (!this.style) return;
    const target = s.playing ? Math.min(1, this.style.base + s.intensity) : this.style.base;
    this.intensity += (target - this.intensity) * Math.min(1, dt * 0.8);
    this.tension = s.unravel || 0;
    this.out.gain.setTargetAtTime(this.enabled ? 0.9 : 0, this.ctx.currentTime, 0.3);
    const ahead = this.ctx.currentTime + 0.15;
    let guard = 0;
    while (this.next < ahead && guard++ < 32) {
      this._schedule(this.next);
      const st = this.style;
      this.next += 60 / st.bpm / 4;
      this.step++;
      if (this.step >= 16) {
        this.step = 0; this.bar++;
        if (this.pending) { this.style = this.pending; this.pending = null; this.bar = 0; this.delay.delayTime.value = (60 / this.style.bpm) * 0.75; this._newPhrase(); }
        if (this.bar % 4 === 0) this._newPhrase();
      }
    }
    if (this.next < this.ctx.currentTime - 0.5) this.next = this.ctx.currentTime + 0.05;
  }

  _chord() {
    const st = this.style, sc = st.scale;
    const deg = st.prog[this.bar % st.prog.length];
    const tones = [];
    for (let k = 0; k < 4; k++) {
      const idx = deg + k * 2;
      tones.push(st.root + sc[idx % sc.length] + 12 * Math.floor(idx / sc.length));
    }
    return tones;
  }
  _newPhrase() {
    const st = this.style; const sc = st.scale;
    this.phrase = [];
    let deg = Math.floor(Math.random() * sc.length);
    for (let i = 0; i < 16; i++) {
      const play = [0, 3, 6, 8, 10, 12, 14].includes(i) ? Math.random() < 0.75 : Math.random() < 0.15;
      if (play) { deg += Math.floor(Math.random() * 5) - 2; deg = Math.max(0, Math.min(sc.length * 2 - 1, deg)); }
      this.phrase.push(play ? deg : null);
    }
  }
  _note(deg, oct = 0) {
    const st = this.style, sc = st.scale;
    return st.root + 12 * oct + sc[((deg % sc.length) + sc.length) % sc.length] + 12 * Math.floor(deg / sc.length);
  }

  _schedule(t) {
    const st = this.style, I = this.intensity, step = this.step;
    const chord = this._chord();
    const beat = 60 / st.bpm;
    // pad on chord change
    if (step === 0 && st.pad) for (const n of chord.slice(0, 3)) this.pad(t, n, beat * 4 * 0.98, st.pad * (0.6 + I * 0.4));
    // drone
    if (st.drone && step % 4 === 0) { const seq = [7, 12, 12, 0]; this.pluck(t, st.root - 12 + seq[(step / 4) % 4], 0.06, 2.2, 3200); }
    // arp
    if (st.arp && I > 0.18 && step % (st.arpRate || 1) === 0) {
      const tones = [...chord, chord[0] + 12, chord[1] + 12, chord[2] + 12];
      const i = (step / (st.arpRate || 1)) % 8;
      const order = [0, 1, 2, 3, 4, 3, 2, 1];
      const n = tones[order[i]] + (st.arp === 'bell' || st.arp === 'blip' ? 12 : 0);
      const v = 0.06 * Math.min(1, (I - 0.1) * 2);
      this.arpVoice(t, n, st.arp, v, beat * 0.5);
    }
    // bass
    if (st.bass && I > 0.3) {
      const r = chord[0] - 12;
      const v = 0.2 * Math.min(1, (I - 0.25) * 2.5);
      switch (st.bass) {
        case 'sub': if (step === 0 || step === 8) this.bass(t, r, beat * 1.8, v, 'sine', 400); break;
        case 'round': if ([0, 6, 10].includes(step)) this.bass(t, step === 10 ? r + 7 : r, beat * 0.9, v, 'triangle', 700); break;
        case 'pulse': if (step % 2 === 0) this.bass(t, step % 8 === 6 ? r + 12 : r, beat * 0.4, v * 0.8, 'sawtooth', 600); break;
        case 'pulse8': if (step % 2 === 0) this.bass(t, (step / 2) % 2 ? r + 12 : r, beat * 0.45, v * 0.75, 'sawtooth', 520 + I * 600); break;
        case 'grind': this.bass(t, step % 4 === 2 ? r + 12 : r, beat * 0.22, v * 0.7, 'sawtooth', 450 + I * 900, true); break;
        case 'acid': if ([0, 2, 3, 6, 8, 10, 11, 14].includes(step)) this.acid(t, r + ([3, 11].includes(step) ? 12 : 0), beat * 0.22, v * 0.8); break;
      }
    }
    // drums
    if (st.kit && I > 0.42) {
      const v = Math.min(1, (I - 0.35) * 2);
      if (st.kit === 'tabla') {
        if (step % 2 === 0) { const bol = TABLA[(this.bar % 2) * 8 + step / 2]; this.tabla(t, bol, 0.5 * v); }
        else if (I > 0.7 && Math.random() < 0.3) this.tabla(t, 'na', 0.2 * v);
      } else if (st.kit === 'darbuka') {
        const bol = DARBUKA[step]; if (bol) this.darbuka(t, bol, 0.5 * v);
        if (I > 0.65 && step % 4 === 2) this.hat(t, 0.05 * v, false);
      } else {
        if (st.kick[step]) this.kick(t, 0.8 * st.kick[step] * v, st.kit === 'heavy' || st.kit === 'techno');
        if (I > 0.55 && st.snare[step]) st.kit === 'techno' ? this.clap(t, 0.32 * v) : this.snare(t, 0.32 * st.snare[step] * v, st.kit === 'wave');
        if (st.hat[step]) this.hat(t, 0.07 * st.hat[step] * v, st.hat[step] === 0.6 && st.kit !== 'soft');
        if (st.kit === 'techno' && I > 0.6 && step % 2 === 1) this.hat(t, 0.025, false);
      }
    }
    // lead
    if (st.lead && I > 0.68) {
      const deg = this.phrase[step];
      if (deg !== null && deg !== undefined) this.lead(t, this._note(deg, 1), beat * (Math.random() < 0.3 ? 1.5 : 0.75), 0.06 * Math.min(1, (I - 0.6) * 3), st.lead);
    }
    // tension heartbeat when the Unraveling is close
    if (this.tension > 0.35 && (step === 0 || step === 3)) this.kick(t, 0.45 * this.tension, false, 45);
  }

  // -------------------------------------------------------- instruments
  _env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _osc(type, f, t, stop, dest) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(stop); return o; }
  _noiseSrc(t, dur, dest) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.connect(dest); s.start(t, Math.random() * 0.5); s.stop(t + dur); return s; }

  kick(t, v, hard = false, base = 42) {
    const g = this.ctx.createGain(); g.connect(this.bus);
    const o = this._osc('sine', hard ? 190 : 150, t, t + 0.5, g);
    o.frequency.exponentialRampToValueAtTime(base, t + 0.1);
    this._env(g, t, 0.003, v, hard ? 0.3 : 0.38);
    if (hard) { const c = this.ctx.createGain(); c.connect(this.bus); const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000; f.connect(c); this._noiseSrc(t, 0.02, f); this._env(c, t, 0.001, v * 0.3, 0.02); }
  }
  snare(t, v, big = false) {
    const g = this.ctx.createGain(); g.connect(this.bus); if (big) { const r = this.ctx.createGain(); r.gain.value = 1.5; g.connect(r); r.connect(this.verb); }
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1900; f.Q.value = 0.7; f.connect(g);
    this._noiseSrc(t, 0.25, f); this._env(g, t, 0.002, v, 0.18);
    const g2 = this.ctx.createGain(); g2.connect(this.bus); this._osc('triangle', 190, t, t + 0.15, g2); this._env(g2, t, 0.002, v * 0.6, 0.1);
  }
  clap(t, v) {
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.2;
    const g = this.ctx.createGain(); f.connect(g); g.connect(this.bus); const r = this.ctx.createGain(); r.gain.value = 0.8; g.connect(r); r.connect(this.verb);
    for (let i = 0; i < 3; i++) this._noiseSrc(t + i * 0.012, 0.03, f);
    this._env(g, t, 0.001, v, 0.16);
  }
  hat(t, v, open) {
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
    const g = this.ctx.createGain(); f.connect(g); g.connect(this.bus);
    this._noiseSrc(t, open ? 0.25 : 0.06, f); this._env(g, t, 0.001, v, open ? 0.2 : 0.04);
  }
  tabla(t, bol, v) {
    const bass = bol === 'dha' || bol === 'dhin' || bol === 'ge';
    const treble = bol !== 'ge';
    if (bass) {
      const g = this.ctx.createGain(); g.connect(this.bus);
      const o = this._osc('sine', 85, t, t + 0.6, g); o.frequency.linearRampToValueAtTime(bol === 'dhin' ? 120 : 100, t + 0.25);
      this._env(g, t, 0.004, v * 0.9, bol === 'dhin' ? 0.45 : 0.3);
    }
    if (treble) {
      const f0 = bol === 'tin' ? 740 : 560;
      const g = this.ctx.createGain(); g.connect(this.bus);
      this._osc('sine', f0, t, t + 0.3, g); this._osc('sine', f0 * 2.02, t, t + 0.15, g);
      this._env(g, t, 0.002, v * (bol === 'ta' || bol === 'na' ? 0.5 : 0.35), bol === 'tin' ? 0.22 : 0.12);
      const nf = this.ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 3500; nf.Q.value = 2;
      const ng = this.ctx.createGain(); nf.connect(ng); ng.connect(this.bus); this._noiseSrc(t, 0.03, nf); this._env(ng, t, 0.001, v * 0.25, 0.02);
    }
  }
  darbuka(t, bol, v) {
    if (bol === 'dum') { const g = this.ctx.createGain(); g.connect(this.bus); const o = this._osc('sine', 120, t, t + 0.5, g); o.frequency.exponentialRampToValueAtTime(68, t + 0.2); this._env(g, t, 0.003, v, 0.32); }
    else {
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = bol === 'ka' ? 2400 : 3200; f.Q.value = 3;
      const g = this.ctx.createGain(); f.connect(g); g.connect(this.bus); this._noiseSrc(t, 0.05, f); this._env(g, t, 0.001, v * 0.6, 0.05);
      const g2 = this.ctx.createGain(); g2.connect(this.bus); this._osc('sine', 880, t, t + 0.08, g2); this._env(g2, t, 0.001, v * 0.2, 0.05);
    }
  }
  bass(t, m, dur, v, type, cutoff, dist = false) {
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff * 2, t); f.frequency.exponentialRampToValueAtTime(cutoff * 0.6, t + dur); f.Q.value = dist ? 4 : 1;
    const g = this.ctx.createGain(); f.connect(g); g.connect(this.duckGain);
    this._osc(type, mtof(m), t, t + dur + 0.1, f);
    if (type !== 'sine') this._osc(type, mtof(m) * 1.005, t, t + dur + 0.1, f);
    this._env(g, t, 0.005, v, dur);
  }
  acid(t, m, dur, v) {
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 14;
    const peak = 400 + Math.random() * 2400 * this.intensity;
    f.frequency.setValueAtTime(peak, t); f.frequency.exponentialRampToValueAtTime(180, t + dur * 1.5);
    const g = this.ctx.createGain(); f.connect(g); g.connect(this.duckGain);
    this._osc('sawtooth', mtof(m), t, t + dur + 0.1, f);
    this._env(g, t, 0.003, v, dur);
  }
  pad(t, m, dur, v) {
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900 + this.intensity * 1600; f.Q.value = 0.6;
    const g = this.ctx.createGain(); f.connect(g); g.connect(this.bus);
    for (const d of [-7, 0, 7]) { const o = this._osc('sawtooth', mtof(m), t, t + dur + 1.2, f); o.detune.value = d; }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * 0.33, t + dur * 0.3);
    g.gain.setValueAtTime(v * 0.33, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 1.1);
  }
  pluck(t, m, v, dur = 1.2, bright = 4000) {
    // subtractive pluck: bright attack that darkens and decays (no feedback loop, always in tune)
    const ctx = this.ctx;
    const f = mtof(m);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0;
    lp.frequency.setValueAtTime(Math.min(bright, f * 10), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(f * 1.2, 200), t + Math.min(0.35, dur * 0.5));
    const g = ctx.createGain();
    this._env(g, t, 0.003, v * 0.55, dur);
    lp.connect(g); g.connect(this.bus);
    this._osc('sawtooth', f, t, t + dur + 0.05, lp);
    const g2 = ctx.createGain(); g2.gain.value = 0.35; g2.connect(lp);
    this._osc('triangle', f * 2.003, t, t + dur * 0.5, g2);
  }
  arpVoice(t, m, kind, v, dur) {
    switch (kind) {
      case 'pluck': this.pluck(t, m, v * 2.2, 0.9, 3500); break;
      case 'oud': this.pluck(t, m, v * 2.4, 0.8, 2200); break;
      case 'bell': {
        const g = this.ctx.createGain(); g.connect(this.bus); g.connect(this.delay);
        this._osc('sine', mtof(m), t, t + 1.6, g); const g2 = this.ctx.createGain(); g2.gain.value = 0.25; g2.connect(g); this._osc('sine', mtof(m) * 2.76, t, t + 0.6, g2);
        this._env(g, t, 0.003, v * 1.1, 1.4); break;
      }
      case 'bubble': { const g = this.ctx.createGain(); g.connect(this.bus); g.connect(this.delay); const o = this._osc('triangle', mtof(m), t, t + 0.4, g); o.frequency.exponentialRampToValueAtTime(mtof(m) * 1.06, t + 0.2); this._env(g, t, 0.004, v, 0.3); break; }
      case 'blip': { const g = this.ctx.createGain(); g.connect(this.bus); g.connect(this.delay); this._osc('square', mtof(m), t, t + 0.12, g); this._env(g, t, 0.001, v * 0.6, 0.07); break; }
      case 'saw': default: {
        const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000 * (0.5 + this.intensity), t); f.frequency.exponentialRampToValueAtTime(400, t + dur);
        const g = this.ctx.createGain(); f.connect(g); g.connect(this.bus); g.connect(this.delay);
        this._osc('sawtooth', mtof(m), t, t + dur + 0.1, f); this._env(g, t, 0.003, v * 0.8, dur);
      }
    }
  }
  lead(t, m, dur, v, kind) {
    const ctx = this.ctx;
    if (kind === 'sitar') {
      this.pluck(t, m, v * 3, dur + 0.6, 5000);
      const g = ctx.createGain(); g.connect(this.bus);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = mtof(m) * 3; f.Q.value = 8; f.connect(g);
      const o = this._osc('sawtooth', mtof(m + 1), t, t + dur + 0.2, f); o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.12);
      this._env(g, t, 0.004, v * 0.6, dur);
      return;
    }
    const type = { flute: 'sine', reed: 'square', glass: 'sine', scream: 'sawtooth', synth: 'sawtooth', whale: 'sine' }[kind] || 'sine';
    const f = ctx.createBiquadFilter(); f.type = kind === 'reed' ? 'bandpass' : 'lowpass';
    f.frequency.value = kind === 'reed' ? 1300 : kind === 'scream' ? 2600 : 3200; f.Q.value = kind === 'reed' ? 2 : 0.8;
    const g = ctx.createGain(); f.connect(g); g.connect(this.bus); g.connect(this.delay);
    const o = this._osc(type, mtof(m) * (kind === 'whale' ? 0.5 : 1), t, t + dur + 0.4, f);
    if (kind === 'whale') { o.frequency.setValueAtTime(mtof(m) * 0.45, t); o.frequency.exponentialRampToValueAtTime(mtof(m) * 0.5, t + dur * 0.6); }
    else { o.frequency.setValueAtTime(mtof(m) * 0.985, t); o.frequency.exponentialRampToValueAtTime(mtof(m), t + 0.06); }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.5; const lg = ctx.createGain(); lg.gain.value = mtof(m) * 0.012; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t + 0.15); lfo.stop(t + dur + 0.4);
    if (kind === 'scream' || kind === 'synth') { const o2 = this._osc('sawtooth', mtof(m), t, t + dur + 0.4, f); o2.detune.value = 12; }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (kind === 'whale' ? 0.3 : 0.03));
    g.gain.setValueAtTime(v, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.3);
  }
}
