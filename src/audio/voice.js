// Recorded voices. Every spoken line (ECHO, Dr. Vey, the narrator) is pre-rendered with a neural voice by
// tools/voice and packed into one file: src/assets/voice.pack holds the clips back to back, voice.json maps
// each line id to [offset, length, seconds]. Lines without a recording fall back to the browser's speech
// synthesis (see story.js).
import packUrl from '../assets/voice.pack?url';
import index from '../assets/voice.json';
import { voiceId } from './voiceId.js';

async function loadBytes(url) {
  if (url.startsWith('data:')) {
    // single-file build: the pack is inlined as base64
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('voice pack missing');
  return res.arrayBuffer();
}

// how each speaker reaches the cabin: [highpass Hz, lowpass Hz, presence dB, level, reverb send]
const CHAIN = {
  ECHO: [95, 11000, 1.5, 1.0, 0],          // the car itself: close and clean
  VEY: [170, 9000, 3, 1.05, 0],            // a transmission from the Engine's core
  NARRATOR: [70, 12000, 0, 1.0, 0.14],     // outside the story: a little room around the voice
  ARCHIVE: [140, 7000, 2, 1.0, 0.2],       // an old recording, played back in an empty corridor
  TOMAS: [260, 3400, 4, 1.15, 0.06],       // a flight recorder's small speaker
};

export class VoiceClips {
  constructor(audio) {
    this.audio = audio;
    this.index = index.clips || {};
    this.bytes = null;
    this.loading = null;
    this.cache = new Map();
    this.cur = null;
    this.token = 0;
  }
  get count() { return Object.keys(this.index).length; }
  has(who, text) { return !!this.index[voiceId(who, text)]; }
  /** Length of the recorded line in seconds, or 0 when there is no recording for it. */
  duration(who, text) { const e = this.index[voiceId(who, text)]; return e ? e[2] : 0; }

  load() {
    if (!this.loading) this.loading = loadBytes(packUrl).then((b) => { this.bytes = b; }).catch(() => { this.index = {}; });
    return this.loading;
  }
  /** Decode a line ahead of time so it starts the moment it is needed. */
  prepare(who, text) {
    const id = voiceId(who, text), e = this.index[id], ctx = this.audio.ctx;
    if (!e || !ctx) return Promise.resolve(null);
    if (this.cache.has(id)) return this.cache.get(id);
    const p = this.load()
      .then(() => (this.bytes ? new Promise((res, rej) => ctx.decodeAudioData(this.bytes.slice(e[0], e[0] + e[1]), res, rej)) : null))
      .catch(() => null);
    this.cache.set(id, p);
    if (this.cache.size > 10) this.cache.delete(this.cache.keys().next().value);
    return p;
  }

  /**
   * Speak a recorded line. `glitch` (0..1) breaks the signal up: band-limited, static underneath, dropouts.
   * Returns false when there is no recording, so the caller can fall back to speech synthesis.
   */
  play(who, text, { glitch = 0, delay = 0 } = {}) {
    if (!this.audio.ctx || !this.has(who, text)) return false;
    this.stop();
    const token = ++this.token;
    const due = this.audio.ctx.currentTime + delay;
    this.prepare(who, text).then((buf) => {
      if (buf && token === this.token) this._start(buf, 0, { who, glitch }, Math.max(0, due - this.audio.ctx.currentTime));
    });
    return true;
  }

  _start(buf, offset, opts, delay = 0) {
    const audio = this.audio, ctx = audio.ctx, t = ctx.currentTime + delay;
    const [hpF, lpF, pres, level, wet] = CHAIN[opts.who] || CHAIN.ECHO;
    const g = opts.glitch || 0;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = hpF + g * 520; hp.Q.value = 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.max(3600, lpF - g * 8000); lp.Q.value = 0.6;
    const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 2800; pk.Q.value = 0.9; pk.gain.value = pres + g * 4;
    const gate = ctx.createGain();
    const out = ctx.createGain(); out.gain.value = level;
    src.connect(hp); hp.connect(lp); lp.connect(pk); pk.connect(gate); gate.connect(out); out.connect(audio.master);
    if (wet && audio.reverbSend) { const send = ctx.createGain(); send.gain.value = wet; out.connect(send); send.connect(audio.reverbSend); }
    let noise = null;
    const left = buf.duration - offset;
    if (g > 0.02) {
      // the signal breaks up: short dropouts, and static riding under the voice
      let x = 0.3 + Math.random() * 0.5;
      while (x < left - 0.2) {
        if (Math.random() < g * 0.6) {
          const len = 0.03 + Math.random() * 0.05;
          gate.gain.setValueAtTime(1, t + x); gate.gain.linearRampToValueAtTime(0.3, t + x + 0.008);
          gate.gain.setValueAtTime(0.3, t + x + len); gate.gain.linearRampToValueAtTime(1, t + x + len + 0.012);
        }
        x += 0.4 + Math.random() * 0.9;
      }
      if (audio.white) {
        noise = ctx.createBufferSource(); noise.buffer = audio.white; noise.loop = true;
        const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2400; nf.Q.value = 0.6;
        const ng = ctx.createGain(); ng.gain.value = g * 0.03;
        noise.connect(nf); nf.connect(ng); ng.connect(out);
        noise.start(t); noise.stop(t + left + 0.15);
      }
    }
    src.start(t, offset);
    const cur = { src, out, noise, buf, opts, t0: t, offset, paused: false };
    src.onended = () => { if (this.cur === cur && !cur.paused) this.cur = null; };
    this.cur = cur;
  }

  _silence(cur) {
    const ctx = this.audio.ctx, t = ctx.currentTime;
    try {
      cur.out.gain.cancelScheduledValues(t); cur.out.gain.setValueAtTime(cur.out.gain.value, t); cur.out.gain.linearRampToValueAtTime(0, t + 0.04);
      cur.src.stop(t + 0.05); if (cur.noise) cur.noise.stop(t + 0.05);
    } catch (e) { /* already stopped */ }
  }
  get speaking() { return !!this.cur; }
  stop() {
    this.token++;
    if (this.cur) { this._silence(this.cur); this.cur = null; }
  }
  pause() {
    const cur = this.cur;
    if (!cur || cur.paused) return;
    cur.offset += Math.max(0, this.audio.ctx.currentTime - cur.t0);
    cur.paused = true;
    this._silence(cur);
  }
  resume() {
    const cur = this.cur;
    if (!cur || !cur.paused) return;
    this.cur = null;
    if (cur.offset < cur.buf.duration - 0.05) this._start(cur.buf, cur.offset, cur.opts);
  }
}
