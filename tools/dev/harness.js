// Dev-only test harness. In the dev server's page console: await import('/tools/dev/harness.js')
// It steps the game loop by hand (useful when the tab is hidden) and measures handling.
{
  const g = window.game;
  const V = g.car.pos.constructor;
  const mkf = () => ({ p: new V(), t: new V(), n: new V(), b: new V() });
  window.mkf = mkf;
  window.tick = (n, dt = 1 / 60) => { let t = g.last; for (let i = 0; i < n; i++) { t += dt * 1000; g.loop(t); } };
  g.audio.muted = true; g.settings.adaptive = false; g.pause = () => {};
  window.startRealm = async (realm, mode = 'free') => {
    g.beginPlay(mode, realm); await new Promise((r) => setTimeout(r, 700)); g.last = performance.now();
    g.handover.active = false; g.hud.handover(1, false);
    for (const e of g.entities.list) e.kill();
    tick(20);
  };
  // find a stretch that is straight, level and free of features
  window.findStraight = (len = 150, from = 200, to = 2600) => {
    g.track.generateUntil(to + len + 200);
    const feats = []; for (const [, arr] of g.track.features) for (const f of arr) feats.push(f);
    const clear = (a, b) => !feats.some((f) => (f.s1 ?? ((f.s0 ?? f.s) + (f.len || 30))) > a - 10 && (f.s0 ?? f.s) < b + 10);
    let best = 1e9, s0 = from;
    for (let s = from; s < to; s += 4) {
      if (!clear(s, s + len)) continue;
      let k = 0, sl = 0;
      for (let x = s; x < s + len; x += 6) { k = Math.max(k, Math.abs(g.track.kAt(x))); const a = g.track.frameAt(x, mkf()), b = g.track.frameAt(x + 6, mkf()); sl = Math.max(sl, Math.abs(b.t.y - a.t.y)); }
      const c = k * 300 + sl * 20; if (c < best) { best = c; s0 = s; }
    }
    return { s0, cost: +best.toFixed(2) };
  };
  window.teleport = (s, d = 0, speed = 0, keepEntities = false) => {
    for (const [ci, ch] of g.world.chunks) { g.entities.removeChunk(ci); ch.dispose(); }
    g.world.chunks.clear(); g.world.building = null; g.world.nextBuild = Math.floor((s - 200) / 64);
    g.track.generateUntil(s + 1800); g.unravelS = s - 500; g.run.lastS = s;
    g.car.reset(s, d, speed); g.world.update(s, 64);
    if (!keepEntities) for (const e of g.entities.list) e.kill();
    g.hull = 100; g.run.invuln = 0; g.input.down.clear();
    tick(2);
  };
  // drive with scripted input and record stability numbers
  window.drive = (script, frames) => {
    const car = g.car; const f = mkf();
    const out = { maxRoll: 0, maxSlip: 0, flipped: false, maxD: 0, minUp: 1, air: 0 };
    const inpKeys = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ShiftLeft', 'KeyE', 'KeyQ'];
    for (let i = 0; i < frames; i++) {
      const want = script(i, car) || [];
      for (const k of inpKeys) { if (want.includes(k)) g.input.down.add(k); else g.input.down.delete(k); }
      tick(1);
      g.track.frameAt(car.s, f);
      const up = new V(0, 1, 0).applyQuaternion(car.quat);
      const upDot = up.dot(f.n);
      out.minUp = Math.min(out.minUp, upDot);
      // roll = lean about the direction of travel
      const right = new V(1, 0, 0).applyQuaternion(car.quat);
      out.maxRoll = Math.max(out.maxRoll, Math.abs(Math.asin(Math.max(-1, Math.min(1, right.dot(f.n))))) * 57.3);
      out.maxSlip = Math.max(out.maxSlip, Math.abs(car.slipAngle || 0) * 57.3);
      out.maxD = Math.max(out.maxD, Math.abs(car.d));
      if (!car.grounded) out.air++;
      if (upDot < 0.2) out.flipped = true;
    }
    g.input.down.clear();
    out.maxRoll = +out.maxRoll.toFixed(1); out.maxSlip = +out.maxSlip.toFixed(1); out.minUp = +out.minUp.toFixed(2); out.maxD = +out.maxD.toFixed(1);
    out.endSpeed = +(car.speed * 3.6).toFixed(0); out.hull = +g.hull.toFixed(0);
    return out;
  };

  // render a frame and post it to the debug server's screenshot sink (see the session's vite.debug.config)
  window.shot = async (name, w = 960, h = 540) => {
    if (g.renderer.domElement.width < 64) {
      // a hidden tab reports a zero-sized window: give the renderer a size to draw into
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true });
      g.resize();
    }
    g.render(1 / 60);
    const o = document.createElement('canvas'); o.width = w; o.height = h;
    o.getContext('2d').drawImage(g.renderer.domElement, 0, 0, w, h);
    const res = await fetch('/__shot', { method: 'POST', body: JSON.stringify({ name, data: o.toDataURL('image/jpeg', 0.86) }) });
    return res.ok;
  };
  // the ending film: start it without driving there, then jump to shot i at fraction k (and photograph it)
  window.film = (complete = false) => {
    if (g.film) g.endFilm();
    g.run.logs = complete ? [0, 1, 2, 3, 4] : [0]; g.run.recs = complete ? [0, 1, 2, 3] : [];
    g.run.ended = false; g.beginEnding();
    return g.film.shots.map((s) => s.id);
  };
  window.filmAt = async (i, k, name) => {
    const f = g.film; if (f.index !== i) f._enter(i);
    const s = f.shots[i]; f.shotT = k * s.dur; for (const l of s.lines) l.done = true;
    g.post.u.uFlash.value = 0; tick(2); g.post.u.uFlash.value = 0; // (a flash left over from the shot before would veil a still)
    if (name) await shot(name);
    return { id: s.id, dur: +s.dur.toFixed(1), k };
  };
  const HAZARD = (e) => e.alive && !e.blocker && !['powerup', 'ambient', 'clutter', 'ring', 'deco', 'keystone'].includes(e.kind); // (blockers stay: they are tested on purpose)
  // let ECHO's autopilot drive (no hazards) and report how it went
  window.echoLap = async (realm, frames = 900, cruise = 34) => {
    await startRealm(realm);
    const orig = g.applyHandover;
    g.applyHandover = (dt, control) => ({ ...control, ...g.autopilot(0, cruise), hop: false, hopHeld: false, handbrake: false, boost: false });
    const s0 = g.car.s; let maxSlip = 0, minHull = 100, vSum = 0, stuck = 0, respawns = 0, err = null;
    const rs = g.respawn.bind(g); g.respawn = (...a) => { respawns++; return rs(...a); };
    try {
      for (let i = 0; i < frames; i++) {
        tick(1);
        for (const e of g.entities.list) if (HAZARD(e)) e.kill();
        if (i > 60) maxSlip = Math.max(maxSlip, Math.abs(g.car.slipAngle || 0) * 57.3);
        minHull = Math.min(minHull, g.hull); vSum += g.car.speed; if (g.car.speed < 3) stuck++;
      }
    } catch (e) { err = String((e && e.stack) || e).slice(0, 300); }
    g.applyHandover = orig; delete g.respawn;
    return { km_h: Math.round((vSum / frames) * 3.6), dist: Math.round(g.car.s - s0), maxSlip: Math.round(maxSlip), minHull: Math.round(minHull), stuckFrames: stuck, respawns, err };
  };
  // let the autopilot drive (hazards removed) until the car reaches s; lane(car) picks the line to hold,
  // shots = [[s, name], ...] are photographed on the way. Reports what the HUD popped up and the radio queued.
  window.autoDrive = async (untilS, { cruise = 40, lane = () => 0, shots = [], maxFrames = 2400, climb = () => 0 } = {}) => {
    const car = g.car, orig = g.applyHandover;
    g.applyHandover = (dt, control) => ({ ...control, ...g.autopilot(lane(car), cruise), climb: climb(car), hop: false, hopHeld: false, handbrake: false, boost: false });
    const pops = [], said = []; const pp = g.hud.popup.bind(g.hud), ss = g.story.say.bind(g.story), hh = g.hud.hint.bind(g.hud);
    g.hud.popup = (a, b, c) => { pops.push(a); return pp(a, b, c); };
    g.hud.hint = (a, b) => { pops.push('hint:' + a.replace(/<[^>]+>/g, '').slice(0, 28)); return hh(a, b); };
    g.story.say = (l, p) => { for (const x of [].concat(l)) said.push(x.who + ':' + x.text.slice(0, 26)); return ss(l, p); };
    let i = 0, minHull = 100, vmax = 0, err = null; const todo = shots.slice();
    try {
      for (; i < maxFrames && car.s < untilS && g.state === 'playing'; i++) {
        tick(1);
        for (const e of g.entities.list) if (HAZARD(e)) e.kill();
        minHull = Math.min(minHull, g.hull); vmax = Math.max(vmax, car.speed);
        if (todo.length && car.s >= todo[0][0]) { await shot(todo.shift()[1]); }
      }
    } catch (e) { err = String((e && e.stack) || e).slice(0, 400); }
    g.applyHandover = orig; g.hud.popup = pp; g.story.say = ss; g.hud.hint = hh;
    return { frames: i, s: Math.round(car.s), k: +(car.s / 64 - g.track.chunkInfo(Math.floor(car.s / 64)).start).toFixed(1), realm: g.realm.id, state: g.state, vmax: Math.round(vmax * 3.6), minHull: Math.round(minHull), pops, said, err };
  };
  // story mode: let the autopilot carry the car across the realm boundary at chunk `boundaryCi`
  window.cross = async (boundaryCi, shotName) => {
    const car = g.car, sB = boundaryCi * 64;
    teleport(sB - 230, 0, 30); tick(3);
    const orig = g.applyHandover;
    g.applyHandover = (dt, control) => ({ ...control, ...g.autopilot(0, 40), hop: false, hopHeld: false, handbrake: false, boost: false });
    const log = { start: Math.round(car.s - sB), before: g.realm.id, flyingBefore: !!car.flying };
    let minHull = 100, respawns = 0, maxH = -99, minH = 99, shotDone = false, i = 0;
    const rs = g.respawn.bind(g); g.respawn = (...a) => { respawns++; return rs(...a); };
    const pops = []; const pp = g.hud.popup.bind(g.hud); g.hud.popup = (a, b, c) => { pops.push(a); return pp(a, b, c); };
    for (; i < 900 && car.s < sB + 260; i++) {
      tick(1);
      for (const e of g.entities.list) if (HAZARD(e)) e.kill();
      minHull = Math.min(minHull, g.hull);
      if (car.s > sB - 60 && car.s < sB + 60) { maxH = Math.max(maxH, car.h); minH = Math.min(minH, car.h); }
      if (shotName && !shotDone && car.s > sB - 70) { shotDone = true; await shot(shotName); }
    }
    g.applyHandover = orig; delete g.respawn; g.hud.popup = pp;
    return Object.assign(log, { frames: i, end: Math.round(car.s - sB), after: g.realm.id, flyingAfter: !!car.flying, grounded: car.grounded, h: +car.h.toFixed(2), hAtGate: [+minH.toFixed(1), +maxH.toFixed(1)], minHull: Math.round(minHull), respawns, v: Math.round(car.speed * 3.6), cycle: g.cycle, state: g.state, pops: pops.join('|') });
  };
}
