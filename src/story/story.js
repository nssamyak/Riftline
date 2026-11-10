// RIFTLINE — story script and the radio dialogue system.
//
// 2089. The Halcyon Institute's Meridian Engine was built to fold distance. It folded the world instead:
// every realm of Earth was torn loose and stitched into one fraying road, the Riftline. Behind it comes
// the Unraveling, a storm of collapse that erases whatever stops moving. The blast threw the Engine's
// heart, the Keystone, into orbit, to the lip of the hole the fold tore in the sky. Dr. Amara Vey, trapped
// in the drowned Institute, launched the Kestrel MK-IX to fetch it. You are the Courier; ECHO is the car's
// AI. The road runs ghats, forest, lava, desert, ice, sea, the Institute, then orbit, where the Keystone is
// taken aboard and carried into the dark to close the fold. After that the road is still there (Unbound laps).
//
// The part the Courier has to find: Vey's archive logs are still playing in the Institute's corridors, and
// they say that the first Kestrel was driven into the fold by Tomas Reyes, who did not come back, and that
// ECHO was taught to talk the way he talked. Kestrel One's flight recorders are still drifting in orbit,
// next to the wreck. Find all of both and the ending has one more transmission in it.

export const INTRO = [
  '2089. The Halcyon Institute switches on the Meridian Engine, a machine built to fold distance itself.',
  'For eleven seconds, it works. Then the world folds with it.',
  'Forests bleed into deserts. Oceans hang over mountains. Every realm of Earth is torn loose and stitched into a single fraying road: the Riftline.',
  'Behind it comes the Unraveling, a storm of collapse that erases anything that stops moving.',
  'The blast threw the Engine\'s heart, the Keystone, into orbit, to the edge of the hole the fold tore in the sky. Dr. Amara Vey, the Engine\'s architect, launched the Kestrel to fetch it: an adaptive car, and one driver.',
  'Reach the Keystone at the end of the Riftline and carry it into the dark. Nothing else can close the fold. You are the Courier.',
  'Don\'t stop.',
];

const E = (text, dur) => ({ who: 'ECHO', text, dur });
const V = (text, dur) => ({ who: 'VEY', text, dur });
const S = (text, dur) => ({ who: 'SYSTEM', text, dur });
const A = (text, tag) => ({ who: 'ARCHIVE', text, tag });
const T = (text, tag) => ({ who: 'TOMAS', text, tag });

// realm entry lines. index = realm (as in REALMS), [the story's pass, Unbound lap 2, Unbound lap 3+]
export const REALM_LINES = [
  [ // forest
    [E('Realm shift. Verdant Hollow. Old forest, and it has not forgotten what the world was.'),
     E('Deer cross here, and the trees are not as well rooted as they look.')],
    [E('Verdant Hollow again. Same trees, angrier roots. The fold remembers us.')],
    [E('Third lap. If the forest looks nervous, that\'s because it is.')],
  ],
  [ // ghats: where the run begins
    [E('Systems green. Good morning, Courier. I\'m ECHO, your co-pilot to the end of the world. Literally.'),
     E('The Unraveling is about four hundred meters behind us. I recommend we be somewhere else.'),
     E('Rift Shards feed our boost. SHIFT to burn them. SPACE to hop, and hold it through a turn to drift.'),
     E('Local traffic has not noticed the apocalypse. Trucks will not yield. Neither will the cows.')],
    [E('The monsoon got heavier. So did the trucks.')],
    [E('Ghats, lap three. I have named every pothole. None of them are friendly.')],
  ],
  [ // desert
    [E('Temperature up forty degrees. The road still grips. The sand on it does not, so mind the drifts and the shoulders.'),
     E('Seismic readings under the dunes. Something very large is swimming in the sand. I\'m told that is not a metaphor.')],
    [E('The sandworm is back. It brought friends. Well, more sand.')],
    [E('Ember Dunes. The sun has not set since 2089. It is not going to start now.')],
  ],
  [ // snow
    [E('Packed snow. Studs deployed, but she will slide. Brake early, and steer into it.'),
     E('Avalanche risk: yes.')],
    [E('Frostspine. The aurora is brighter this lap. The fold is bleeding light into the sky.')],
    [E('Night pass again. Stay off the shiny bits.')],
  ],
  [ // lava
    [E('Realm shift. The fold split the ground open here. That glow under the road is not sunrise.'),
     E('The road is broken, so she will buck. Bridges are down ahead: take the ramps fast, and mind the rock coming up through the road.')],
    [E('Cinder Fault again. More of the road has gone into the lava. I would like that on record.')],
    [E('Back over the fire. Whatever falls, keep moving.')],
  ],
  [ // lab
    [E('We\'re inside the Halcyon Institute. Where it all started. Security is still active, and very confused.'),
     E('Laser grids ahead. Hop the low ones. Time the sweepers. Do not argue with the blast doors. The furniture, you may drive through.')],
    [E('Back in the lab. The doors are faster now. Someone has been tuning them, and it wasn\'t us.')],
    [E('The Institute, one more time. The alarms sound tired.')],
  ],
  [ // space
    [E('Rockets online. There is no road up here, Courier, only a tunnel through the wreckage. The cabin is sealed, so breathing stays optional.'),
     E('We fly from here. Steer as usual. E climbs, Q dives. The asteroids are loose, so keep off the walls.')],
    [E('Orbit again. Earth is still down there. It looks smaller every lap.')],
    [E('Up here again. Something big is out there. It has been following us since the first time.')],
  ],
  [ // sea
    [E('Splashdown confirmed. Propellers deployed. There is a current running down the trench. Stay inside it. E rises, Q dives.'),
     E('Pressure rising. The Institute went under with the coast. This current runs straight to its doors.')],
    [E('The Abyss. The water is colder this time. I can feel it through the hull.')],
    [E('Another dive, Courier. Follow the light.')],
  ],
];

// mid-realm transmissions from Dr. Vey during the story's pass, triggered about 55% through the realm
export const VEY_LINES = [
  [V('...the realms are layering, Courier. Every one you cross, the fold pulls harder. It will get worse. I\'m sorry...')],
  [V('...Kestrel, do you copy? ...the Keystone is in orbit, at the edge of the tear. The fold won\'t hold forever...'), E('That was Dr. Vey. She\'s alive. That is... encouraging.')],
  [V('...the Unraveling feeds on stillness. As long as you keep moving, it can\'t catch you...')],
  [V('...I can see you through the Engine\'s lens. A little blue light, crossing the realms. Keep coming...')],
  [V('...this is what every realm becomes if the fold stays open. Courier, please hurry...')],
  [V('...the fold opens above the lab, straight into orbit. The Keystone is up there, at the lip of the hole. I can\'t go with you...'), E('She wants us to drive off the roof into space. I\'ve run the numbers. They are... numbers.')],
  [V('...I can see the whole Earth from here, through the fold. It\'s so quiet. You\'re almost at the Keystone...')],
  [V('...the Institute is under the sea now, and I\'m still inside it. Come through the lab, Courier. I\'ll open what doors I can...')],
];

// Story pickups. In the Institute, Vey's archive logs: a hologram of her stands in the road at each one,
// still dictating. In orbit, the flight recorders of Kestrel One. `after` is what ECHO makes of it.
export const LOGS = [
  { tag: 'DAY 1', line: A('Archive, day one. The Engine held a fold for a tenth of a second. Tomas says we should stop there. Tomas always says that.', 'DAY 1') },
  { tag: 'DAY 206', line: A('Day two hundred and six. The Keystone arrived. It is the size of a fist, and it hums. Tomas wants to be the one who drives it through.', 'DAY 206') },
  { tag: 'DAY 340', line: A('Day three hundred and forty. We folded a mile of test track, and Tomas drove out the far side laughing. The board wants a full run by spring.', 'DAY 340') },
  { tag: 'DAY 400', line: A('Day four hundred. I signed the order for the full run. If you are hearing this, the fold never closed, and my signature is why.', 'DAY 400') },
  { tag: 'LAST ENTRY', line: A('Last entry. Tomas did not come back. I built another car, and taught it to talk the way he talked, so it would not be empty. I called it ECHO.', 'LAST ENTRY'),
    after: [E('Courier. I have just learned whose voice this is. Give me a moment. Try not to hit anything.')] },
];
export const RECORDERS = [
  { tag: 'LOG 1', line: T('Kestrel One, flight log. The Engine threw me into orbit, and the Keystone came with me. Amara, you should see the road from up here.', 'LOG 1'),
    after: [E('That is my voice. I have never said those words.')] },
  { tag: 'LOG 2', line: T('Log two. The Keystone is what holds the hole open. While it sits on this side, the fold cannot close.', 'LOG 2') },
  { tag: 'LOG 3', line: T('Log three. My drive is gone. Somebody has to carry it into the dark, and not out again.', 'LOG 3') },
  { tag: 'LAST LOG', line: T('Last log. If you can hear this, you are the somebody. Do not brake. And tell Amara it was never the signature. I would have gone anyway.', 'LAST LOG'),
    after: [E('He sounded like me. No. I sound like him. Courier, let us finish what he started.')] },
];
// the last transmission, heard at the very end only if every log and recorder was found
export const EPILOGUE = [V('...Kestrel? ...is anyone still in there?'), E('Systems green. Good morning, Amara.')];

// said when an Unbound lap begins (after the story has ended)
export const CYCLE_END = [
  [E('We came out the far side. The Riftline is still here, and it has noticed us.'), S('UNBOUND · LAP II')],
  [E('Around again. The realms fight harder every lap.'), S('UNBOUND')],
];

export const ENDING = [
  'The Kestrel crosses the edge of the dark with the Keystone burning in its hold. For eleven seconds, nothing happens.',
  'Then the hole in the sky closes like an eye.',
  'Across the Riftline the stitches let go. Forests drift back to their hills, deserts to their horizons, and the sea settles where it belongs.',
  'Dr. Amara Vey walks out of the Institute into ordinary rain. ECHO\'s last transmission is a recording of your best run. She plays it twice.',
  'The Unraveling stops. The world remembers its shape.',
  'But somewhere on the far side of the dark there is still a road through every realm. And the Kestrel still wants to drive it.',
];

export const BARKS = {
  firstShard: [E('Shard secured. That is boost in the tank.')],
  firstBoost: [E('Boost engaged. Shards refill it, so keep collecting.')],
  lowHull: [E('Hull integrity critical. Find a repair kit, or stop hitting things. Either works.'), E('We are held together by optimism and two bolts.')],
  collapseNear: [E('The Unraveling is right behind us. Speed. Now.'), E('I can hear it chewing the road. Go faster.'), E('Proximity alarm. It\'s close enough to touch, and I don\'t want to.')],
  collapseFar: [E('Good. We\'ve opened up a lead on the collapse.')],
  nearMiss: [E('That was close enough to count paint.'), E('I\'ll pretend I didn\'t see that.'), E('Stylish. Terrifying, but stylish.')],
  bigAir: [E('Airborne. Please return to the road at your earliest convenience.'), E('That\'s not driving, that\'s aviation.')],
  shield: [E('Aegis shield up. Hit whatever you like. Responsibly.')],
  overdrive: [E('Overdrive! Infinite boost for a few seconds. Go.')],
  magnet: [E('Shard magnet active. They come to us now.')],
  selfRepair: [E('Repair swarm deployed. Keep us out of trouble and the hull grows back.')],
  repair: [E('Hull patched. You\'re welcome.')],
  chrono: [E('Chrono drift. The world slows down. We don\'t.')],
  shockwave: [E('Shockwave! Road cleared.')],
  respawn: [E('Rift-jump recovery. Lost some ground. The Unraveling did not wait.')],
  animal: [E('It\'s fine. The rift moved it somewhere safe. Probably.'), E('No creatures were harmed. They were relocated across spacetime.')],
  driftBoost: [E('Nice drift.')],
  morph: [E('Reconfiguring for the new realm.')],
  drone: [E('Security drone down. They had it coming.')],
  clutter: [E('Institute property. I will not tell if you will not.'), E('That was somebody\'s thesis.')],
};

// one-off lines triggered by the game itself
export const LINES = {
  handover: E("I'll take us off the line, Courier. The wheel is yours in a few seconds."),
  consumed: E("It has us. Courier, I'm sorry. Signal lost."),
  destroyed: E('Hull breach. Kestrel is down. Signal lost.'),
  sandstorm: E('Sandstorm. Visibility dropping. Trust the road.'),
  breakup: E('The forest is coming apart, and the road is going with it. Hold on.'),
  landslides: E('The mountain is coming down. Keep your speed and it lands behind us.'),
  tornado: E('Tornado on the road. It will pull at us, so give it room.'),
  lake: E('This is lake ice, and it is breaking up behind us. Do not slow down.'),
  engineHall: E('The Engine hall. The fold began in this room.'),
  cradle: E('That is the Keystone\'s cradle. Nothing else can hold it. It is in our hold now, and it is a very expensive empty box.'),
  keystoneAhead: E('Keystone on the scope, dead ahead. It is coming aboard whether we slow down or not.'),
  keystone: [E('Keystone aboard. It is humming. I do not like that it is humming.'), V('...you have it. Courier, the hole will pull now. Don\'t fight it. Carry it in...')],
  // the last thing said before the dark (it opens the ending)
  farewell: E('We are past the point of steering. It has been an honour, Courier.'),
};

/** Every line that is spoken aloud, for the voice pack builder (tools/voice). */
export function spokenLines() {
  const out = [], seen = new Set();
  const add = (l) => { const k = `${l.who}|${l.text}`; if (l.who !== 'SYSTEM' && !seen.has(k)) { seen.add(k); out.push({ who: l.who, text: l.text }); } };
  for (const t of INTRO) add({ who: 'NARRATOR', text: t });
  for (const realm of REALM_LINES) for (const cyc of realm) cyc.forEach(add);
  for (const set of VEY_LINES) set.forEach(add);
  for (const set of CYCLE_END) set.forEach(add);
  for (const k in BARKS) BARKS[k].forEach(add);
  for (const k in LINES) [].concat(LINES[k]).forEach(add);
  for (const set of [LOGS, RECORDERS]) for (const it of set) { add(it.line); (it.after || []).forEach(add); }
  EPILOGUE.forEach(add);
  for (const t of ENDING) add({ who: 'NARRATOR', text: t });
  return out;
}

export class Story {
  constructor(hud, audio) {
    this.hud = hud;
    this.audio = audio;
    this.queue = [];
    this.current = null;
    this.timer = 0;
    this.gap = 0;
    this.cooldowns = {};
    this.voice = true;
    this.clips = null; // recorded voice pack (audio/voice.js), set by the game
    this.synthVoices = [];
    this.cycle = 1;
    if ('speechSynthesis' in window) {
      const load = () => { this.synthVoices = speechSynthesis.getVoices(); };
      load(); speechSynthesis.onvoiceschanged = load;
    }
  }
  reset() { this.queue.length = 0; this.current = null; this.timer = 0; this.gap = 0; this.cooldowns = {}; this.hud.radioHide(); this._stopVoice(); }
  say(lines, priority = false) {
    const arr = Array.isArray(lines) ? lines : [lines];
    if (priority) this.queue.unshift(...arr); else this.queue.push(...arr);
    if (this.voice && this.clips) for (const l of arr) this.clips.prepare(l.who, l.text);
  }
  bark(key, cooldown = 25) {
    const now = performance.now() / 1000;
    if ((this.cooldowns[key] || 0) > now) return;
    if (this.queue.length > 1) return;
    this.cooldowns[key] = now + cooldown;
    const opts = BARKS[key];
    if (opts) this.say(opts[Math.floor(Math.random() * opts.length)]);
  }
  // Fallback for lines with no recording: the most natural voice the browser offers.
  _pickVoice(who) {
    const v = this.synthVoices.filter((x) => /^en/i.test(x.lang));
    if (!v.length) return null;
    const role = who === 'VEY' ? /female|aria|jenny|sonia|libby|emma|ava|samantha|zira|michelle|natasha/i : /guy|ryan|andrew|brian|christopher|eric|davis|daniel|alex|\bmale\b|david|mark/i;
    const score = (x) => (/natural|neural/i.test(x.name) ? 8 : 0) + (/online|google|premium|enhanced|siri/i.test(x.name) ? 4 : 0) + (role.test(x.name) ? 2 : 0) + (/^en-(us|gb)/i.test(x.lang) ? 1 : 0);
    return v.slice().sort((a, b) => score(b) - score(a))[0];
  }
  _speak(line, glitch = 0) {
    if (!this.voice || line.who === 'SYSTEM') return;
    // the radio blip plays first, then the voice
    if (this.clips && this.clips.play(line.who, line.text, { glitch, delay: 0.16 })) return;
    if (!('speechSynthesis' in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(line.text.replace(/\.\.\./g, ', '));
      const v = this._pickVoice(line.who); if (v) u.voice = v;
      u.rate = line.who === 'VEY' ? 0.97 : 1.02; u.pitch = 1; u.volume = 0.9;
      speechSynthesis.speak(u);
    } catch (e) { /* speech is optional */ }
  }
  _stopVoice() {
    if (this.clips) this.clips.stop();
    try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
  }
  pauseVoice() { if (this.clips) this.clips.pause(); try { speechSynthesis.pause(); } catch (e) { /* ignore */ } }
  resumeVoice() { if (this.clips) this.clips.resume(); try { speechSynthesis.resume(); } catch (e) { /* ignore */ } }
  update(dt) {
    if (this.current) {
      this.timer -= dt;
      if (this.timer <= 0) { this.current = null; this.hud.radioHide(); this.gap = 0.6; }
      return;
    }
    if (this.gap > 0) { this.gap -= dt; return; }
    if (!this.queue.length) return;
    const line = this.queue.shift();
    this.current = line;
    const words = line.text.split(/\s+/).length;
    // a recorded line stays up for as long as it takes to say
    const spoken = this.voice && this.clips && line.who !== 'SYSTEM' ? this.clips.duration(line.who, line.text) : 0;
    this.timer = spoken ? Math.max(2.4, spoken + 0.75) : line.dur || Math.max(3.2, words * 0.36 + 1.4);
    // Vey's signal is corrupted by the Engine; it clears up as the Engine drains each cycle
    // ...and Kestrel One's recorder has been out in the cold for a long time
    const glitch = line.who === 'VEY' ? Math.max(0, 0.6 - (this.cycle - 1) * 0.25) : line.who === 'TOMAS' ? 0.22 : 0;
    this.hud.radio(line.who, line.text, glitch, this.timer, line.tag);
    this.audio.play('radio', { ui: true });
    if (line.who !== 'SYSTEM') this.audio.duck(0.6, this.timer);
    this._speak(line, glitch);
  }
}
