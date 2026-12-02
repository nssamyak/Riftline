// DOM HUD + menus (keyboard/gamepad/mouse navigable).
import { REALMS, POWERUPS, STORY_ORDER } from '../world/realms.js';
import { drawIcon } from '../world/textures.js';

const $ = (id) => document.getElementById(id);
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export const roman = (n) => ROMAN[n - 1] || String(n);

export class HUD {
  constructor() {
    this.el = {};
    for (const id of ['hud', 'hudNumeral', 'hudRealm', 'hudMode', 'hudCycle', 'hudEngine', 'hudDist', 'hudSegs', 'hudCar', 'hudRift', 'hudRiftDist', 'hudScore', 'hudMult', 'hudBest',
      'hudSpeed', 'hudBoost', 'hudBoostVal', 'hudHull', 'hudHullGhost', 'hudHullVal', 'hudHullLabel', 'hullbar', 'hudDrift', 'hudPowers', 'threatL', 'threatR', 'threatA', 'popups', 'hint', 'radio', 'radioWho', 'radioText',
      'banner', 'bannerKicker', 'bannerTitle', 'bannerSub', 'bannerMode', 'fade', 'letterbox', 'toast', 'loadTip']) this.el[id] = $(id);
    this.cache = {};
    this.segs = [];
    for (const ri of STORY_ORDER) { // one segment per realm of the story, in the order it visits them
      const s = document.createElement('i');
      s.style.setProperty('--c', REALMS[ri].accent);
      s.appendChild(document.createElement('b'));
      this.el.hudSegs.appendChild(s); this.segs.push(s);
    }
    this.iconUrls = {};
    for (const k in POWERUPS) this.iconUrls[k] = drawIcon(k, 64, POWERUPS[k].css).toDataURL();
    this.radioTimer = null;
    this.hidden = false;
  }

  set(id, prop, v) {
    const key = id + prop;
    if (this.cache[key] === v) return;
    this.cache[key] = v;
    const el = this.el[id];
    if (prop === 'text') el.textContent = v;
    else if (prop === 'html') el.innerHTML = v;
    else if (prop === 'width') el.style.width = v;
    else if (prop === 'height') el.style.height = v;
    else if (prop === 'left') el.style.left = v;
    else if (prop === 'class') el.className = v;
    else if (prop === 'opacity') el.style.opacity = v;
  }

  setAccent(css) {
    const r = parseInt(css.slice(1, 3), 16), g = parseInt(css.slice(3, 5), 16), b = parseInt(css.slice(5, 7), 16);
    document.documentElement.style.setProperty('--accent', css);
    document.documentElement.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
  }

  showHud(on) { this.el.hud.classList.toggle('show', on); if (!on) this.radioHide(); }
  toggleHidden() { this.hidden = !this.hidden; this.el.hud.classList.toggle('hidden', this.hidden); }

  setRealm(ri, cycle, enginePct) {
    const r = REALMS[ri];
    this.set('hudNumeral', 'text', r.numeral);
    this.set('hudRealm', 'text', r.name);
    this.set('hudMode', 'text', r.mode.name + ' MODE');
    this.set('hudCycle', 'text', cycle ? (cycle > 1 ? 'UNBOUND · LAP ' + roman(Math.min(cycle, 10)) : 'THE RUN') : 'FREE DRIVE');
    if (!cycle) this.goal('NO UNRAVELING'); else if (cycle > 1) this.goal('UNBOUND');
    this.setAccent(r.accent);
  }

  /** The story-pickup chip beside the realm name ('' hides it). kind: 'log' | 'recorder'. */
  items(text, kind = 'log') {
    const el = this.el.hudItems || (this.el.hudItems = document.getElementById('hudItems'));
    if (el.textContent !== text) el.textContent = text;
    el.className = 'chip story' + (kind === 'recorder' ? ' rec' : '');
  }

  /** The Kestrel's systems: missiles left, the slowed-time meter, hacking, and what to use on what is ahead. */
  kit(st) {
    const el = this.el.kit || (this.el.kit = document.getElementById('kit'));
    if (!el) return;
    const pips = '<i class="on"></i>'.repeat(st.ammo) + '<i></i>'.repeat(Math.max(0, st.max - st.ammo));
    if (this.cache.kitPips !== pips) { this.cache.kitPips = pips; document.getElementById('kMisPips').innerHTML = pips; }
    const t = Math.round(st.time);
    if (this.cache.kitT !== t) { this.cache.kitT = t; document.getElementById('kTimeBar').style.width = t + '%'; }
    const hp = Math.round(st.hackP * 100);
    if (this.cache.kitH !== hp) { this.cache.kitH = hp; document.getElementById('kHack').style.setProperty('--p', st.hackP.toFixed(3)); }
    const cls = (id, c) => { const e = document.getElementById(id); if (e.className !== c) e.className = c; };
    cls('kMis', 'k-slot' + (st.ammo ? '' : ' empty') + (st.wantMissile && st.ammo ? ' ready' : ''));
    cls('kHack', 'k-slot' + (st.hackReady ? ' ready' : '') + (st.hackP > 0 ? ' active' : ''));
    cls('kTime', 'k-slot' + (st.slowing ? ' active' : st.wantSlow && st.time >= 10 ? ' ready' : '') + (st.time < 10 && !st.slowing ? ' empty' : ''));
    const pr = document.getElementById('kitPrompt');
    if (this.cache.kitPr !== st.prompt) { this.cache.kitPr = st.prompt; pr.innerHTML = st.prompt; pr.classList.toggle('on', !!st.prompt); }
  }

  /** The line above the progress bar: what the run is heading for. */
  goal(text) { this.set('hudEngine', 'text', text); }

  update(st) {
    const N = this.segs.length;
    this.set('hudSpeed', 'text', String(Math.round(Math.abs(st.speed) * 3.6)));
    this.animateScore(st);
    this.set('hudBest', 'text', st.best ? 'BEST ' + Math.floor(st.best).toLocaleString('en-US') : '');
    const boost = Math.max(0, Math.min(100, st.energy));
    this.set('hudBoost', 'height', boost.toFixed(1) + '%');
    this.set('hudBoostVal', 'text', st.infinite ? '∞' : String(Math.round(boost)));
    const bb = this.el.boostbar || (this.el.boostbar = document.getElementById('boostbar'));
    bb.classList.toggle('infinite', !!st.infinite);
    bb.classList.toggle('low', !st.infinite && boost < 15);
    bb.classList.toggle('active', !!st.boosting);
    // hull gauge: the fill follows at once, the red ghost behind it lags to show what the last hit took
    const hull = Math.max(0, Math.min(100, st.hull));
    this.set('hudHull', 'height', hull.toFixed(1) + '%');
    this.set('hudHullGhost', 'height', hull.toFixed(1) + '%');
    this.set('hudHullVal', 'text', st.noDamage ? '∞' : String(Math.max(hull > 0 ? 1 : 0, Math.round(hull))));
    this.set('hudHullLabel', 'text', st.noDamage ? 'NO DMG' : st.repairing ? 'REPAIR' : 'HULL');
    const hb = this.el.hullbar;
    hb.classList.toggle('safe', !!st.noDamage);
    hb.classList.toggle('low', hull < 30);
    hb.classList.toggle('mid', hull >= 30 && hull < 60);
    hb.classList.toggle('repair', !!st.repairing);
    if (this.lastHull != null && hull < this.lastHull - 0.5) { hb.classList.remove('hit'); void hb.offsetWidth; hb.classList.add('hit'); }
    this.lastHull = hull;
    this.set('hudDist', 'text', (st.dist / 1000).toFixed(2) + ' km');
    // drift meter
    const lvl = st.driftLevel;
    this.set('hudDrift', 'class', 'drift' + (st.drifting ? ' on' : ''));
    const bars = this.el.hudDrift.children;
    for (let i = 0; i < 3; i++) { const c = i < lvl ? 'l' + lvl : ''; if (bars[i].className !== c) bars[i].className = c; }
    // progress through the cycle
    if (st.free) {
      for (let i = 0; i < N; i++) { const c = i === st.realm ? 'cur' : ''; if (this.segs[i].className !== c) this.segs[i].className = c; this.segs[i].firstChild.style.width = i === st.realm ? '100%' : '0'; }
      this.set('hudCar', 'left', ((Math.max(0, st.realm) + 0.5) / N * 100).toFixed(2) + '%');
      this.set('hudRift', 'opacity', '0');
    } else {
      for (let i = 0; i < N; i++) {
        const c = i < st.realm ? 'done' : i === st.realm ? 'cur' : '';
        if (this.segs[i].className !== c) this.segs[i].className = c;
        const w = i === st.realm ? (st.realmProgress * 100).toFixed(1) + '%' : '0';
        if (this.segs[i].firstChild.style.width !== w) this.segs[i].firstChild.style.width = w;
      }
      const carX = (st.realm + st.realmProgress) / N;
      this.set('hudCar', 'left', (carX * 100).toFixed(2) + '%');
      const riftX = Math.max(0, carX - st.gap / st.cycleLen);
      this.set('hudRift', 'left', (riftX * 100).toFixed(2) + '%');
      this.set('hudRift', 'opacity', st.gap > 5000 ? '0' : '1');
    }
    const gapTxt = st.free ? '' : st.gap < 260 ? `THE UNRAVELING · ${Math.max(0, Math.round(st.gap))} M` : '';
    this.set('hudRiftDist', 'text', gapTxt);
    this.set('hudRiftDist', 'class', 'rift-dist' + (st.gap < 130 ? ' warn' : st.gap < 260 ? ' on' : ''));
  }

  /**
   * Score that counts up instead of jumping, a floating "+N" for every burst of points, and a multiplier
   * that punches up (or drops, shaking) when it changes, coloured by tier, with a bar for how long it holds.
   */
  animateScore(st) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - (this.lastT || now)) / 1000); this.lastT = now;
    const target = Math.floor(st.score);
    if (this.shown == null || target < this.shown - 1) { this.shown = target; this.lastTarget = target; }
    const jump = target - (this.lastTarget ?? target);
    this.lastTarget = target;
    const gain = this.el.hudGain || (this.el.hudGain = document.getElementById('hudGain'));
    if (jump > 40) {
      this.gainAmt = (this.gainT > 0 ? this.gainAmt : 0) + jump;
      this.gainT = 1.1;
      gain.textContent = '+' + this.gainAmt.toLocaleString('en-US');
      gain.classList.remove('on'); void gain.offsetWidth; gain.classList.add('on');
    }
    this.gainT = (this.gainT || 0) - dt;
    if (this.gainT <= 0 && gain.classList.contains('on')) gain.classList.remove('on');
    const diff = target - this.shown;
    this.shown = diff > 0 ? Math.min(target, this.shown + Math.max(1, Math.ceil(diff * Math.min(1, dt * 7)))) : target;
    this.set('hudScore', 'text', this.shown.toLocaleString('en-US'));
    this.set('hudScore', 'class', 'score' + (diff > 25 ? ' tick' : ''));

    const m = st.mult, el = this.el.hudMult;
    this.set('hudMult', 'text', 'x' + m.toFixed(m % 1 ? 1 : 0));
    if (this.lastMult != null && Math.abs(m - this.lastMult) > 0.01) {
      el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add(m > this.lastMult ? 'up' : 'down');
    }
    this.lastMult = m;
    const tier = m >= 6 ? 4 : m >= 4 ? 3 : m >= 2 ? 2 : m > 1 ? 1 : 0;
    if (tier !== this.multTier) { for (let i = 1; i <= 4; i++) el.classList.toggle('t' + i, i === tier); this.multTier = tier; }
    const bar = this.el.hudMultBar || (this.el.hudMultBar = document.getElementById('hudMultBar'));
    const w = m > 1 ? Math.max(0, Math.min(1, (st.multTimer ?? 0) / 6)) : 0;
    const ws = (w * 100).toFixed(0) + '%';
    if (bar.firstChild.style.width !== ws) bar.firstChild.style.width = ws;
    bar.classList.toggle('on', m > 1);
  }

  /** Lead over the best-run ghost, in metres (null hides it). */
  ghost(lead) {
    const el = this.el.hudGhost || (this.el.hudGhost = document.getElementById('hudGhost'));
    const txt = lead == null ? '' : `GHOST ${lead >= 0 ? '+' : '−'}${Math.abs(Math.round(lead))} M`;
    if (el.textContent !== txt) el.textContent = txt;
    const c = 'ghost-delta' + (lead == null ? '' : lead >= 0 ? ' ahead' : ' behind');
    if (el.className !== c) el.className = c;
  }

  /** Realm crossing: the warp burst over the whole screen. */
  warp() {
    const w = this.el.warp || (this.el.warp = document.getElementById('warp'));
    w.classList.remove('on'); void w.offsetWidth; w.classList.add('on');
    clearTimeout(this.warpT);
    this.warpT = setTimeout(() => w.classList.remove('on'), 1400);
  }

  /** The title showcase label: which of the Kestrel's eight forms is on show. */
  showcase(i, r, n) {
    const dots = this.el.scDots || (this.el.scDots = document.getElementById('scDots'));
    if (dots.children.length !== n) { dots.innerHTML = ''; for (let k = 0; k < n; k++) dots.appendChild(document.createElement('i')); }
    const mode = document.getElementById('scMode'), desc = document.getElementById('scDesc');
    mode.textContent = r.mode.name; desc.textContent = `REALM ${r.numeral} · ${r.name}`;
    mode.classList.remove('in'); void mode.offsetWidth; mode.classList.add('in');
    for (let k = 0; k < n; k++) dots.children[k].className = k === i ? 'on' : '';
  }

  setPowerups(list) {
    const html = list.map((p) => `<div class="pw" style="--c:${POWERUPS[p.type].css};--p:${p.frac.toFixed(3)}"><span>${POWERUPS[p.type].name}</span><div class="ic"><img src="${this.iconUrls[p.type]}"></div></div>`).join('');
    this.set('hudPowers', 'html', html);
  }

  threats(list, carD) {
    let L = '', R = '', A = '';
    for (const t of list) {
      const e = t.e;
      const label = e.threat;
      const dd = e.d - carD;
      if (Math.abs(dd) > 6 && t.ds < 110) { if (dd < 0) L = L || label; else R = R || label; }
      else if (t.ds < 120) A = A || label;
    }
    this.set('threatL', 'text', L); this.set('threatL', 'class', 'threat left' + (L ? ' on' : ''));
    this.set('threatR', 'text', R); this.set('threatR', 'class', 'threat right' + (R ? ' on' : ''));
    this.set('threatA', 'text', A); this.set('threatA', 'class', 'threat ahead' + (A ? ' on' : ''));
  }

  popup(text, sub = '', color = '#fff') {
    const d = document.createElement('div');
    d.className = 'pop';
    d.style.color = (this.colorMap && this.colorMap[color.toLowerCase()]) || color;
    d.innerHTML = text + (sub ? `<small>${sub}</small>` : '');
    this.el.popups.appendChild(d);
    while (this.el.popups.children.length > 4) this.el.popups.firstChild.remove();
    setTimeout(() => d.remove(), 1450);
  }

  hint(html, dur = 4) {
    this.el.hint.innerHTML = html;
    this.el.hint.classList.add('on');
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => this.el.hint.classList.remove('on'), dur * 1000);
  }

  toast(text, dur = 1.6) {
    this.el.toast.textContent = text;
    this.el.toast.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => this.el.toast.classList.remove('on'), dur * 1000);
  }

  radio(who, text, glitch = 0, dur = 4, tag = '') {
    const r = this.el.radio;
    r.className = 'on' + (who === 'VEY' || who === 'ARCHIVE' ? ' vey' : who === 'SYSTEM' ? ' sys' : who === 'TOMAS' ? ' rec' : '');
    this.el.radioWho.textContent = who === 'VEY' ? 'DR. AMARA VEY · ENGINE CORE' : who === 'SYSTEM' ? 'KESTREL SYSTEMS'
      : who === 'ARCHIVE' ? `INSTITUTE ARCHIVE · DR. VEY · ${tag}` : who === 'TOMAS' ? `KESTREL ONE · FLIGHT RECORDER · ${tag}` : 'ECHO · KESTREL AI';
    clearInterval(this.radioTimer);
    let i = 0;
    const chars = '#%&@$*/\\<>=+';
    const speed = Math.max(14, Math.min(40, text.length / (dur * 0.45)));
    this.radioTimer = setInterval(() => {
      i = Math.min(text.length, i + Math.ceil(speed / 30));
      let out = text.slice(0, i);
      if (glitch > 0) out = out.split('').map((c) => (c !== ' ' && Math.random() < glitch * 0.12 ? chars[Math.floor(Math.random() * chars.length)] : c)).join('');
      this.el.radioText.textContent = out;
      if (i >= text.length && glitch <= 0) clearInterval(this.radioTimer);
    }, 33);
  }
  radioHide() { clearInterval(this.radioTimer); this.el.radio.className = ''; }

  banner(kicker, title, sub, mode, dur = 4.2, numeral = '') {
    const num = this.el.bannerNum || (this.el.bannerNum = document.getElementById('bannerNum'));
    num.textContent = numeral;
    this.el.bannerKicker.textContent = kicker;
    this.el.bannerTitle.textContent = title;
    this.el.bannerSub.textContent = sub || '';
    this.el.bannerMode.textContent = mode || '';
    const b = this.el.banner;
    b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
    this.el.letterbox.classList.add('on');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => { b.classList.remove('on'); this.el.letterbox.classList.remove('on'); }, dur * 1000);
  }

  /** Autopilot handover indicator: k = share of control the player has. */
  handover(k, on) {
    const el = this.el.handover || (this.el.handover = document.getElementById('handover'));
    if (!el) return;
    el.classList.toggle('on', on);
    const label = k <= 0.001 ? 'ECHO DRIVING' : k < 1 ? 'HANDING OVER' : 'YOU HAVE CONTROL';
    if (el.firstChild.textContent !== label) el.firstChild.textContent = label;
    el.lastChild.firstChild.style.width = (k * 100).toFixed(1) + '%';
  }

  fade(v, dur = 0.6) { this.el.fade.style.transitionDuration = dur + 's'; this.el.fade.style.opacity = v; }

  loading(p, tip) {
    const bar = document.querySelector('.loadbar i');
    if (bar) bar.style.width = (p * 100).toFixed(0) + '%';
    if (tip) this.el.loadTip.textContent = tip;
  }
}

// ------------------------------------------------------------------ menus
export class Menus {
  constructor(input, audio, actions) {
    this.input = input; this.audio = audio; this.actions = actions;
    this.screen = null;
    this.stack = [];
    this.focus = 0;
    this.repeat = 0;
    document.querySelectorAll('.menu').forEach((m) => this.bindMouse(m));
  }
  bindMouse(menu) {
    menu.addEventListener('mousemove', (e) => {
      const b = e.target.closest('button, .opt');
      if (!b || !this.screen) return;
      const items = this.items();
      const i = items.indexOf(b);
      if (i >= 0 && i !== this.focus) { this.focus = i; this.render(); this.audio.play('uiMove', { ui: true }); }
    });
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('button, .opt');
      if (!b) return;
      const items = this.items();
      const i = items.indexOf(b);
      if (i >= 0) { this.focus = i; this.activate(b, e); }
    });
  }
  items() {
    if (!this.screen) return [];
    return Array.from(document.querySelectorAll(`#${this.screen} .menu button, #${this.screen} .menu .opt`));
  }
  show(id, push = true) {
    if (this.screen && push) this.stack.push(this.screen);
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('show', s.id === id));
    this.screen = id;
    this.focus = 0;
    this.render();
  }
  hideAll() { document.querySelectorAll('.screen').forEach((s) => s.classList.remove('show')); this.screen = null; this.stack.length = 0; }
  back() {
    const prev = this.stack.pop();
    if (prev) { this.show(prev, false); this.audio.play('uiMove', { ui: true }); return true; }
    return false;
  }
  render() {
    const items = this.items();
    items.forEach((b, i) => b.classList.toggle('focus', i === this.focus));
    // long menus (Settings) scroll: keep the focused row in view for keyboard and gamepad
    items[this.focus]?.scrollIntoView?.({ block: 'nearest' });
  }
  activate(b, ev) {
    this.audio.play('uiSelect', { ui: true });
    if (b.classList.contains('opt')) { b._change?.(ev && ev.shiftKey ? -1 : 1); return; }
    const a = b.dataset.action;
    if (a === 'back') { this.back(); return; }
    this.actions(a, b);
  }
  update(dt) {
    if (!this.screen) return;
    const inp = this.input;
    const items = this.items();
    if (!items.length) {
      if (inp.pressed('back') || inp.pressed('confirm')) this.actions('back-key');
      return;
    }
    const grid = document.querySelector(`#${this.screen} .menu.grid`);
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').length : 1;
    const gridCount = grid ? grid.querySelectorAll('button').length : 0;
    let move = 0;
    if (inp.pressed('down')) move = grid && this.focus < gridCount ? cols : 1;
    if (inp.pressed('up')) move = grid && this.focus < gridCount + 1 && this.focus >= cols ? -cols : -1;
    const cur = items[this.focus];
    if (inp.pressed('menuLeft')) { if (cur?.classList.contains('opt')) { cur._change?.(-1); this.audio.play('uiMove', { ui: true }); } else move = -1; }
    if (inp.pressed('menuRight')) { if (cur?.classList.contains('opt')) { cur._change?.(1); this.audio.play('uiMove', { ui: true }); } else move = 1; }
    if (move) {
      this.focus = Math.max(0, Math.min(items.length - 1, this.focus + move));
      this.render();
      this.audio.play('uiMove', { ui: true });
    }
    if (inp.pressed('confirm') && cur) this.activate(cur);
    if (inp.pressed('back')) {
      const menu = document.querySelector(`#${this.screen} .menu`);
      const target = menu?.dataset.back;
      if (target === '@back') this.back();
      else if (target) this.actions(target === 'title' ? 'quit' : target);
    }
  }
}
