// Controller rumble (Gamepad API dual-rumble) and, on phones, the Vibration API.
// One-shot pulses for events (crashes, landings, near misses, portals) sit on top of a continuous layer
// (engine buzz, boost, drifting, rough road, the Unraveling close behind). A pulse only gives way to one
// of equal or higher priority, so a hard crash is never cut short by a shard pickup.
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export class Haptics {
  constructor(input) {
    this.input = input;
    this.enabled = true;
    this.until = 0; // end of the current one-shot pulse (ms, performance.now)
    this.prio = 0;
    this.contNext = 0;
    this.contOn = false;
  }

  /** The pad to rumble, or null: only while the player is actually driving with a gamepad. */
  pad() {
    if (!this.enabled || this.input.lastDevice !== 'gamepad') return null;
    const gp = this.input.gp;
    return gp && gp.connected && gp.vibrationActuator ? gp : null;
  }

  _play(gp, strong, weak, ms) {
    const act = gp.vibrationActuator;
    try {
      const p = act.playEffect(act.type || 'dual-rumble', { startDelay: 0, duration: Math.round(ms), strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak) });
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* not supported */ }
  }

  /**
   * One rumble. strong = the heavy low motor (thuds, crashes), weak = the fast high motor (buzz, zips).
   * prio: 0 trivial, 1 small, 2 medium, 3 crash, 4 set piece, 5 death.
   */
  pulse(strong, weak, ms, prio = 1) {
    if (!this.enabled) return;
    const now = performance.now();
    if (now < this.until && prio < this.prio) return;
    this.until = now + ms; this.prio = prio;
    const gp = this.pad();
    if (gp) this._play(gp, strong, weak, ms);
    // phones (Android; iOS has no web vibration): only the meaningful hits, a short buzz
    else if (this.input.touch.active && prio >= 2 && navigator.vibrate) { try { navigator.vibrate(Math.round(Math.min(ms, 400) * 0.6)); } catch (e) { /* ignore */ } }
  }

  /** Continuous layer, called every frame while driving; refreshed in short slices between pulses. */
  continuous(strong, weak) {
    const gp = this.pad();
    if (!gp) return;
    const now = performance.now();
    if (now < this.until || now < this.contNext) return;
    this.contNext = now + 90;
    if (strong + weak < 0.03) { if (this.contOn) { this.contOn = false; this.stop(); } return; }
    this.contOn = true;
    this._play(gp, strong, weak, 130);
  }

  stop() {
    this.until = 0; this.prio = 0; this.contOn = false;
    const gp = this.input.gp;
    try { gp?.vibrationActuator?.reset?.(); } catch (e) { /* ignore */ }
  }
}
