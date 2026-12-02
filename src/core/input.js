// Keyboard + gamepad input, merged into one analog-ish control state.

const BINDS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  hop: ['Space'],
  boost: ['ShiftLeft', 'ShiftRight'],
  handbrake: ['KeyE'],
  lookBack: ['KeyB'],
  camera: ['KeyC'],
  pause: ['Escape', 'KeyP'],
  respawn: ['KeyR'],
  music: ['KeyM'],
  hud: ['KeyH'],
  missile: ['KeyF'],
  hack: ['KeyX'],
  slow: ['KeyT'],
  confirm: ['Enter', 'NumpadEnter'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  menuLeft: ['ArrowLeft', 'KeyA'],
  menuRight: ['ArrowRight', 'KeyD'],
  back: ['Escape', 'Backspace'],
};

const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

export class Input {
  constructor() {
    this.down = new Set();
    this.prev = {};
    this.cur = {};
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;
    this.climb = 0; // flying realms: +1 up (E, Space, pad A), -1 down (Q, pad B)
    this.lookX = 0; this.lookY = 0;
    this.mouseDrag = false;
    this.lastDevice = 'keyboard';
    this.gpIndex = -1;
    this.anyKeyHandlers = [];
    // on-screen touch controls feed this state (see ui/touch.js)
    this.touch = { active: false, steer: 0, brake: false, hop: false, boost: false, handbrake: false, pause: false, missile: false, hack: false, slow: false };

    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.down.add(e.code);
      this.lastDevice = 'keyboard';
      for (const h of this.anyKeyHandlers) h(e);
    }, { passive: false });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => this.down.clear());

    window.addEventListener('gamepadconnected', (e) => { this.gpIndex = e.gamepad.index; });
    window.addEventListener('gamepaddisconnected', () => { this.gpIndex = -1; });

    // Mouse free-look (drag) for the cockpit camera
    // left-drag looks around; the right button is the handbrake
    this.rmb = false;
    window.addEventListener('mousedown', (e) => {
      if (e.target.tagName !== 'CANVAS') return;
      if (e.button === 0) this.mouseDrag = true;
      if (e.button === 2) this.rmb = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDrag = false; if (e.button === 2) this.rmb = false; });
    window.addEventListener('blur', () => { this.rmb = false; this.mouseDrag = false; });
    this.mouseX = 0; this.mouseSeen = false; // pointer position across the window, -1 (left) .. 1 (right)
    window.addEventListener('mousemove', (e) => {
      this.mouseX = Math.max(-1, Math.min(1, (e.clientX / Math.max(1, innerWidth)) * 2 - 1)); this.mouseSeen = true;
      if (!this.mouseDrag) return;
      this.lookX = Math.max(-1.6, Math.min(1.6, this.lookX - e.movementX * 0.004));
      this.lookY = Math.max(-0.5, Math.min(0.6, this.lookY - e.movementY * 0.004));
    });
    window.addEventListener('contextmenu', (e) => { if (e.target.tagName === 'CANVAS') e.preventDefault(); });
  }

  key(action) {
    const list = BINDS[action];
    for (let i = 0; i < list.length; i++) if (this.down.has(list[i])) return true;
    return false;
  }

  pollGamepad() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() || [] : []; } catch (e) { return null; } // blocked in some sandboxed frames
    let gp = null;
    if (this.gpIndex >= 0) gp = pads[this.gpIndex];
    if (!gp) for (const p of pads) if (p && p.connected) { gp = p; this.gpIndex = p.index; break; }
    return gp;
  }

  update(dt) {
    const gp = this.pollGamepad();
    this.gp = gp; // (the haptics read the live pad for its vibration actuator)
    const b = (i) => (gp && gp.buttons[i] ? gp.buttons[i].value : 0);
    const pressed = (i) => (gp && gp.buttons[i] ? gp.buttons[i].pressed : false);

    let gpSteer = 0, gpThrottle = 0, gpBrake = 0;
    if (gp) {
      const ax = gp.axes[0] || 0;
      const dz = 0.12;
      if (Math.abs(ax) > dz) gpSteer = Math.sign(ax) * Math.pow((Math.abs(ax) - dz) / (1 - dz), 1.35);
      gpThrottle = Math.max(b(7), (gp.axes[1] || 0) < -0.5 ? 1 : 0);
      gpBrake = Math.max(b(6), (gp.axes[1] || 0) > 0.6 ? 1 : 0);
      if (Math.abs(gpSteer) > 0.05 || gpThrottle > 0.05 || gpBrake > 0.05 || gp.buttons.some((x) => x.pressed)) this.lastDevice = 'gamepad';
      // right stick free look
      const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
      if (Math.abs(rx) > 0.2 || Math.abs(ry) > 0.2) {
        this.lookX = -rx * 1.4; this.lookY = -ry * 0.5; this.gpLook = true;
      } else if (this.gpLook) { this.gpLook = false; this.lookX = 0; this.lookY = 0; }
    }

    // keyboard steering is smoothed so digital keys still feel analog
    let kbTarget = (this.key('right') ? 1 : 0) - (this.key('left') ? 1 : 0);
    if (this.touch.active && kbTarget === 0) kbTarget = this.touch.steer;
    if (gp && Math.abs(gpSteer) > 0.02) {
      this.steer = gpSteer;
    } else {
      const returning = kbTarget === 0 || Math.sign(kbTarget) !== Math.sign(this.steer);
      const rate = returning ? 7.5 : 3.6;
      const diff = kbTarget - this.steer;
      this.steer += Math.sign(diff) * Math.min(Math.abs(diff), rate * dt);
    }
    this.throttle = Math.max(this.key('throttle') ? 1 : 0, gpThrottle);
    this.brake = Math.max(this.key('brake') ? 1 : 0, gpBrake);
    if (this.touch.active) {
      // touch: auto-throttle, brake button overrides
      this.throttle = this.touch.brake ? 0 : Math.max(this.throttle, 1);
      this.brake = this.touch.brake ? 1 : this.brake;
    }

    const rise = this.down.has('KeyE') || this.down.has('Space') || pressed(0) || this.touch.hop;
    const dive = this.down.has('KeyQ') || pressed(1) || this.touch.handbrake;
    this.climb = (rise ? 1 : 0) - (dive ? 1 : 0);

    if (!this.mouseDrag && !this.gpLook) {
      this.lookX *= Math.exp(-dt * 4); this.lookY *= Math.exp(-dt * 4);
    }

    this.prev = this.cur;
    const ax1 = gp ? gp.axes[1] || 0 : 0;
    const ax0 = gp ? gp.axes[0] || 0 : 0;
    this.cur = {
      hop: this.key('hop') || pressed(0) || this.touch.hop,
      boost: this.key('boost') || pressed(2) || pressed(5) || this.touch.boost,
      handbrake: this.key('handbrake') || this.rmb || pressed(1) || this.touch.handbrake,
      lookBack: this.key('lookBack') || pressed(4),
      camera: this.key('camera') || pressed(3),
      pause: this.key('pause') || pressed(9) || this.touch.pause,
      respawn: this.key('respawn') || pressed(8),
      music: this.key('music'),
      hud: this.key('hud'),
      // the Kestrel's systems: the d-pad on a pad (it only steers menus otherwise)
      missile: this.key('missile') || pressed(12) || this.touch.missile,
      hack: this.key('hack') || pressed(15) || pressed(14) || this.touch.hack,
      slow: this.key('slow') || pressed(13) || pressed(10) || this.touch.slow,
      confirm: this.key('confirm') || this.down.has('Space') || pressed(0),
      up: this.key('up') || pressed(12) || ax1 < -0.6,
      down: this.key('down') || pressed(13) || ax1 > 0.6,
      menuLeft: this.key('menuLeft') || pressed(14) || ax0 < -0.6,
      menuRight: this.key('menuRight') || pressed(15) || ax0 > 0.6,
      back: this.key('back') || pressed(1),
    };
  }

  held(a) { return !!this.cur[a]; }
  pressed(a) { return !!this.cur[a] && !this.prev[a]; }
  released(a) { return !this.cur[a] && !!this.prev[a]; }
  onAnyKey(fn) { this.anyKeyHandlers.push(fn); }
}
