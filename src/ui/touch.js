// On-screen controls for phones and tablets. They appear after the first touch and feed Input.touch.
export class TouchControls {
  constructor(input, isPlaying) {
    this.input = input;
    this.isPlaying = isPlaying;
    const root = document.createElement('div');
    root.id = 'touch';
    root.innerHTML = `
      <div class="t-steer">
        <button type="button" class="t-btn" data-k="left" aria-label="Steer left">◀</button>
        <button type="button" class="t-btn" data-k="right" aria-label="Steer right">▶</button>
      </div>
      <div class="t-act">
        <button type="button" class="t-btn small" data-k="handbrake" aria-label="Handbrake drift">DRIFT</button>
        <button type="button" class="t-btn small" data-k="boost" aria-label="Boost">BOOST</button>
        <button type="button" class="t-btn small" data-k="brake" aria-label="Brake">BRAKE</button>
        <button type="button" class="t-btn big" data-k="hop" aria-label="Hop">HOP</button>
      </div>
      <div class="t-kit">
        <button type="button" class="t-btn small" data-k="missile" aria-label="Fire a missile">MISSILE</button>
        <button type="button" class="t-btn small" data-k="hack" aria-label="Hold to hack">HACK</button>
        <button type="button" class="t-btn small" data-k="slow" aria-label="Slow time">SLOW</button>
      </div>
      <button type="button" class="t-btn t-pause" data-k="pause" aria-label="Pause">II</button>`;
    document.getElementById('ui').appendChild(root);
    this.root = root;
    this.held = { left: false, right: false };
    const T = input.touch;
    const set = (k, on) => {
      if (k === 'left' || k === 'right') { this.held[k] = on; T.steer = (this.held.right ? 1 : 0) - (this.held.left ? 1 : 0); }
      else T[k] = on;
    };
    for (const b of root.querySelectorAll('[data-k]')) {
      const k = b.dataset.k;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.classList.add('on'); set(k, true);
        try { b.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
      });
      const up = (e) => { e.preventDefault(); b.classList.remove('on'); set(k, false); };
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('lostpointercapture', up);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const enable = () => {
      if (T.active) return;
      T.active = true;
      document.body.classList.add('touch-ui');
    };
    window.addEventListener('touchstart', enable, { passive: true });
    if (window.matchMedia && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) enable();
  }
  update() {
    const show = this.input.touch.active && this.isPlaying();
    this.root.classList.toggle('show', show);
    // pause is edge-triggered by Input; release it after one frame
    if (this.input.touch.pause) this.input.touch.pause = false;
    if (!show) { const T = this.input.touch; T.hop = T.boost = T.brake = T.handbrake = T.missile = T.hack = T.slow = false; T.steer = 0; this.held.left = this.held.right = false; }
  }
}
