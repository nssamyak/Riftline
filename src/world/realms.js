// Every realm of the Riftline: look, physics, generation style, hazards, and audio identity.

export const CHUNK_SAMPLES = 32;     // samples per chunk
export const DS = 2;                 // meters between track samples
export const CHUNK_LEN = CHUNK_SAMPLES * DS; // 64 m
export const REALM_CHUNKS = 44;      // ~2.8 km per realm (a realm can set its own `chunks`)
// Obstacles that need the Kestrel's systems (see entities/blockers.js): `bridge` is the chance a new road
// segment is a drawbridge over a gorge; `blockers.rate` the chance per chunk of a gate, barricade or fan.
export const CYCLES_TO_END = 1;      // the story is one pass; later laps are the free-running "Unbound" mode
// The order the story visits the realms in (indices into REALMS).
export const STORY_ORDER = [1, 0, 4, 2, 3, 7, 5, 6]; // ghats, forest, lava, desert, ice, sea, lab, space

export const REALMS = [
  {
    id: 'forest', name: 'Verdant Hollow', numeral: 'II',
    bridge: 0.05, blockers: { rate: 0.06, types: { barricade: 1, gate: 0.45 } },
    subtitle: 'The first fracture. Ancient woods that still remember the world.',
    accent: '#8dffb0', accentHex: 0x8dffb0,
    mode: { name: 'TRAIL', desc: 'Balanced grip · SPACE hop · hold SPACE in a turn to drift' },
    sky: { top: 0x3f7cc4, horizon: 0xdbe9d2, bottom: 0x4d6a3a, sun: 0xfff0c4, sunDir: [0.35, 0.36, -0.86], sunSize: 0.0016,
      stars: 0, aurora: 0, nebula: 0, clouds: 0.45, cloudColor: 0xffffff, rift: 0.12, nebulaA: 0x000000, nebulaB: 0x000000 },
    fog: { color: 0xbdd5c2, near: 30, far: 540 },
    light: { sun: 0xffe4b5, sunI: 2.6, hemiSky: 0xd6ecff, hemiGround: 0x3c5a2a, hemiI: 1.0, shadows: true },
    exposure: 1.0, bloom: { strength: 0.42, radius: 0.55, threshold: 1.45 },
    grade: { sat: 1.12, contrast: 1.06, tint: [1.02, 1.0, 0.95] },
    physics: { gravity: 16, grip: 1.0, hop: 7.0, boost: 1.0, drag: 1.0 },
    road: { width: 20, tex: 'forest', barrier: 'wood', roughness: 0.82, metalness: 0.0 },
    terrain: { profile: 'hills', palette: [0x3d6a2c, 0x5e8f36, 0x6e5634, 0x4b7a33, 0x87a84a] },
    props: { types: { pine: 3, oak: 2.4, birch: 1.2, bush: 2.2, rock: 1, fern: 2.2, mushroom: 0.9, stump: 0.5 }, density: 1.0,
      landmarks: { treeArch: 1, floatIsland: 0.6 } },
    hazards: { deer: 1.1, boar: 0.7, fallingTree: 0.6, log: 0.7, rock: 0.4 },
    hazardRate: 1.0,
    features: { ramp: 0.16, pad: 0.12, bouncer: 0.07 },
    weather: { fireflies: 0.7, pollen: 1, leaves: 0.8 },
    shafts: 1, caustics: 0, headlights: 0,
    backdrop: 'forest',
    // toward its end (from this fraction of the way through) the realm breaks apart: road and land alike
    breakup: { from: 0.58 },
    style: { radius: [90, 240], turnDeg: [20, 70], straight: [40, 140], straightP: 0.35, pitch: 0.05, crestP: 0.16, yawLimit: 1.15, bankMul: 1 },
  },
  {
    id: 'ghats', name: 'Monsoon Ghats', numeral: 'I',
    bridge: 0.06, // drawbridges over the gorges (no gates or barricades yet: the run is still starting)
    subtitle: 'Western Ghats in monsoon. Hairpins, mist, and traffic that will not yield.',
    accent: '#7fe0ff', accentHex: 0x7fe0ff,
    mode: { name: 'MONSOON', desc: 'Wet-weather tyres · watch the hairpins · trucks on the right' },
    sky: { top: 0x55656f, horizon: 0xa7b5b8, bottom: 0x405044, sun: 0xdfe8e8, sunDir: [-0.2, 0.6, -0.7], sunSize: 0.0,
      stars: 0, aurora: 0, nebula: 0, clouds: 1.0, cloudColor: 0x7c888e, rift: 0.2, nebulaA: 0, nebulaB: 0 },
    fog: { color: 0x9aaaae, near: 12, far: 320 },
    light: { sun: 0xd8e2e6, sunI: 1.0, hemiSky: 0xc4d4dc, hemiGround: 0x2c4628, hemiI: 1.35, shadows: true },
    exposure: 1.0, bloom: { strength: 0.4, radius: 0.5, threshold: 1.2 },
    grade: { sat: 1.06, contrast: 1.08, tint: [0.96, 1.0, 1.02] },
    physics: { gravity: 16, grip: 0.94, hop: 7.0, boost: 1.0, drag: 1.0 },
    road: { width: 16, tex: 'ghats', barrier: 'parapet', roughness: 0.32, metalness: 0.05 },
    terrain: { profile: 'ghats', palette: [0x2c6428, 0x3d8532, 0x8a4a2a, 0x55574e, 0x4f9a3a] },
    props: { types: { rainTree: 2.4, bamboo: 2, palm: 1.4, bush: 2.4, rock: 1, fern: 1.5 }, density: 1.15,
      landmarks: { waterfallRoad: 1, floatIsland: 0.6, shrine: 0.6 } },
    hazards: { truck: 1.3, cow: 0.8, monkey: 0.8, landslide: 0.7 },
    hazardRate: 1.0,
    features: { ramp: 0.06, pad: 0.12, puddle: 0.3 },
    weather: { rain: 1, mist: 1 },
    shafts: 0, caustics: 0, headlights: 0.7,
    backdrop: 'ghats',
    // toward its end (from this fraction of the way through) the mountainside starts coming down
    slides: { from: 0.45 },
    style: { radius: [26, 75], turnDeg: [40, 150], straight: [15, 60], straightP: 0.2, pitch: 0.06, climb: 0.025, crestP: 0.0, yawLimit: 1.4, bankMul: 0.8, hairpinP: 0.35 },
  },
  {
    id: 'desert', name: 'Ember Dunes', numeral: 'IV',
    bridge: 0.04, blockers: { rate: 0.08, types: { gate: 1, barricade: 0.7 } },
    subtitle: 'An endless sunset. Something enormous swims beneath the sand.',
    accent: '#ffb46b', accentHex: 0xffb46b,
    mode: { name: 'DUNE SKIMMER', desc: 'The road grips · sand drifts and the shoulders do not · dune crests launch you' },
    sky: { top: 0x2c3c78, horizon: 0xff9a50, bottom: 0xb86a38, sun: 0xffbe6a, sunDir: [0.12, 0.09, -0.99], sunSize: 0.0045,
      stars: 0.15, aurora: 0, nebula: 0, clouds: 0.25, cloudColor: 0xffaa78, rift: 0.3, nebulaA: 0, nebulaB: 0 },
    fog: { color: 0xe6a06c, near: 50, far: 700 },
    light: { sun: 0xffad6a, sunI: 2.8, hemiSky: 0xffc8a0, hemiGround: 0x8a4a2a, hemiI: 0.8, shadows: true },
    exposure: 1.0, bloom: { strength: 0.45, radius: 0.6, threshold: 1.6 },
    grade: { sat: 1.15, contrast: 1.08, tint: [1.06, 0.98, 0.9] },
    physics: { gravity: 16, grip: 1.0, hop: 7.8, boost: 1.0, drag: 1.0 },
    road: { width: 22, tex: 'desert', barrier: 'berm', roughness: 0.9, metalness: 0, softEdge: { width: 2.6, grip: 0.5 } },
    terrain: { profile: 'dunes', palette: [0xd8985a, 0xe8b070, 0xb06e40, 0x8a5a3a, 0xf0c080] },
    // a dead country: half-buried ruins, toppled columns, wrecks and the bones of very large animals
    props: { types: { saguaro: 1.5, barrel: 0.7, deadTree: 0.8, desertRock: 1.3, pillar: 1.1, skull: 0.9, ruin: 0.85, ruinTall: 0.28, wreck: 0.6, bones: 1.3 }, density: 1.0, tint: [1.2, 0.98, 0.72], noGlow: true,
      landmarks: { ribcage: 1, rockArch: 0.8, obelisk: 0.5 } },
    hazards: { tumbleweed: 1.1, camel: 0.6, sandworm: 0.4, cactusRoad: 0.5, rock: 0.4, tornado: 0.55 },
    hazardRate: 1.0,
    features: { ramp: 0.2, pad: 0.12, sand: 0.5 },
    weather: { sand: 0.8, dust: 0.6 },
    shafts: 0, caustics: 0, headlights: 0,
    backdrop: 'desert',
    style: { radius: [160, 420], turnDeg: [15, 50], straight: [80, 260], straightP: 0.45, pitch: 0.09, crestP: 0.35, yawLimit: 1.0, bankMul: 1 },
  },
  {
    id: 'snow', name: 'Frostspine Pass', numeral: 'V',
    bridge: 0.05, blockers: { rate: 0.07, types: { gate: 1, barricade: 0.6 } },
    subtitle: 'A night pass under the aurora. Ice on the road, thunder in the snowpack.',
    accent: '#a8d8ff', accentHex: 0xa8d8ff,
    mode: { name: 'SPIKE', desc: 'Packed snow: the car slides more here than anywhere, so brake early · ice is slicker still' },
    sky: { top: 0x040919, horizon: 0x223458, bottom: 0x161e33, sun: 0xd8e6ff, sunDir: [-0.3, 0.42, -0.85], sunSize: 0.0014,
      stars: 1.0, aurora: 1.0, nebula: 0, clouds: 0.15, cloudColor: 0x34445e, rift: 0.4, nebulaA: 0, nebulaB: 0 },
    fog: { color: 0x1c2a46, near: 30, far: 520 },
    light: { sun: 0x9fb8ff, sunI: 0.95, hemiSky: 0x4a64a0, hemiGround: 0x161c2a, hemiI: 0.6, shadows: true },
    exposure: 0.95, bloom: { strength: 0.55, radius: 0.6, threshold: 1.2 },
    grade: { sat: 1.0, contrast: 1.1, tint: [0.93, 0.98, 1.08] },
    // sink: how far below the surface the car is lost (through broken lake ice)
    physics: { gravity: 16, grip: 0.64, hop: 7.0, boost: 1.0, drag: 1.0, sink: -1.1 },
    // stretches where the road runs out across a frozen lake; from `final` to the realm's end the ice breaks up
    lakes: { zones: [[0.22, 0.31], [0.5, 0.58]], final: 0.85 },
    road: { width: 18, tex: 'snow', barrier: 'snowbank', roughness: 0.5, metalness: 0.0 },
    terrain: { profile: 'mountains', palette: [0xc4d2ea, 0xa8b8d4, 0x3a4252, 0x7ab0d8, 0x5a6478] },
    props: { types: { snowPine: 3.2, frozenRock: 1.5, iceCrystal: 0.8, deadTree: 0.4, cabin: 0.12 }, density: 1.0,
      landmarks: { iceArch: 1, floatIsland: 0.3 } },
    hazards: { snowball: 1.1, wolf: 0.8, yak: 0.5, frozenWreck: 1.0, iceSpike: 0.7 },
    hazardRate: 1.0,
    features: { ramp: 0.14, pad: 0.1, ice: 0.32 },
    weather: { snow: 1 },
    shafts: 0, caustics: 0, headlights: 1.0,
    backdrop: 'snow',
    style: { radius: [60, 170], turnDeg: [25, 90], straight: [30, 110], straightP: 0.3, pitch: 0.07, crestP: 0.15, yawLimit: 1.2, bankMul: 1 },
  },
  {
    id: 'ash', name: 'Cinder Fault', numeral: 'III',
    bridge: 0.05, blockers: { rate: 0.07, types: { barricade: 1, gate: 0.5 } },
    subtitle: 'The fold split the earth open here. What is left of the road crosses the lava.',
    accent: '#ff7a4a', accentHex: 0xff7a4a,
    mode: { name: 'RAM PLATING', desc: 'Broken ground: the road bucks · jump the fallen bridges · rock spikes do not move' },
    sky: { top: 0x190909, horizon: 0xbf4a1e, bottom: 0x2a1410, sun: 0xff5a28, sunDir: [0.0, 0.22, -0.97], sunSize: 0.007,
      stars: 0, aurora: 0, nebula: 0, clouds: 0.85, cloudColor: 0x3a1a14, rift: 0.7, nebulaA: 0, nebulaB: 0 },
    fog: { color: 0x6a3320, near: 30, far: 470 },
    light: { sun: 0xffa070, sunI: 2.7, hemiSky: 0xffa878, hemiGround: 0xb04418, hemiI: 1.7, shadows: true },
    exposure: 1.0, bloom: { strength: 0.6, radius: 0.6, threshold: 1.2 },
    grade: { sat: 1.1, contrast: 1.15, tint: [1.08, 0.94, 0.88] },
    // rough: how broken the road surface is (0 smooth .. 1); lava: height below the road at which the car burns
    physics: { gravity: 16, grip: 1.0, hop: 7.0, boost: 1.0, drag: 1.0, armor: 0.5, rough: 1, lava: -5.5 },
    road: { width: 20, tex: 'ash', barrier: 'basalt', roughness: 0.85, metalness: 0 },
    terrain: { profile: 'lava', palette: [0x57463c, 0x6e584a, 0x8a705c, 0x33261f, 0xa8481c] },
    props: { types: { spire: 3, rubble: 2.4, ruin: 0.9, ruinTall: 0.4, wreck: 0.5 }, density: 1.0,
      landmarks: { brokenBridge: 1, floatIsland: 0.4 } },
    hazards: { jag: 1.4, meteor: 1.0, fireJet: 0.8, rubble: 0.5, fallingBuilding: 0.4, wreck: 0.3 },
    hazardRate: 1.05,
    // gaps here are fallen bridges over the lava: short enough to clear from the ramp at about 90 km/h
    features: { gap: 0.2, ramp: 0.1 }, gapLen: [13, 19],
    weather: { embers: 1, ash: 1 },
    shafts: 0, caustics: 0, headlights: 0.5,
    backdrop: 'ash',
    style: { radius: [90, 260], turnDeg: [15, 60], straight: [60, 200], straightP: 0.4, pitch: 0.05, crestP: 0.2, yawLimit: 1.1, bankMul: 1 },
  },
  {
    id: 'lab', name: 'Halcyon Institute', numeral: 'VII',
    blockers: { rate: 0.13, types: { gate: 1.3, fan: 1, barricade: 0.5 } },
    // the story's last act runs long. Set pieces are given in chunks from the start of the realm, and the
    // road through them is straight and bare: the Engine hall, then the launch rail up into orbit
    chunks: 64, setPieces: { hall: [43, 48], rail: [58, 64] }, veyAt: 0.8,
    subtitle: 'Where the fold began. Security is still active, and very confused.',
    accent: '#5ff6ff', accentHex: 0x5ff6ff,
    mode: { name: 'MAGLOCK', desc: 'Max grip on lab plating · hop the laser grids · beat the blast doors' },
    sky: { top: 0x04060a, horizon: 0x0c1218, bottom: 0x04060a, sun: 0xbfe8ff, sunDir: [0.2, 0.9, -0.3], sunSize: 0.0,
      stars: 0, aurora: 0, nebula: 0, clouds: 0, cloudColor: 0, rift: 0, nebulaA: 0, nebulaB: 0 },
    fog: { color: 0x0a1218, near: 25, far: 320 },
    light: { sun: 0xbfe8ff, sunI: 0.5, hemiSky: 0xa8dcff, hemiGround: 0x22222c, hemiI: 1.5, shadows: false },
    exposure: 1.05, bloom: { strength: 0.5, radius: 0.55, threshold: 1.3 },
    grade: { sat: 1.0, contrast: 1.1, tint: [0.95, 1.02, 1.06] },
    physics: { gravity: 16, grip: 1.08, hop: 7.0, boost: 1.0, drag: 1.0 },
    road: { width: 18, tex: 'lab', barrier: 'labwall', roughness: 0.4, metalness: 0.6, interior: true },
    terrain: { profile: 'lab', palette: [0xc8d0d8, 0x8a96a2, 0x3a424c, 0x1a1e24, 0xffcc22] },
    props: { types: {}, density: 0, landmarks: { gantry: 1 } },
    hazards: { laser: 1.3, blastDoor: 0.7, roboArm: 0.8, drone: 0.7, crate: 0.8, electric: 0.5 },
    clutter: 2.2,
    hazardRate: 1.05,
    features: { ramp: 0.1, pad: 0.16 },
    weather: { dust: 0.5 },
    shafts: 0, caustics: 0, headlights: 1.0,
    backdrop: 'none',
    style: { radius: [45, 85], turnDeg: [30, 80], straight: [40, 120], straightP: 0.45, pitch: 0.02, crestP: 0, yawLimit: 1.1, bankMul: 0.4 },
  },
  {
    id: 'space', name: 'Orbital Belt', numeral: 'VIII',
    blockers: { rate: 0.1, types: { fan: 1 } },
    chunks: 56, veyAt: 0.25,
    subtitle: 'The fold tore the sky open. No road up here, only a tunnel through the wreckage.',
    accent: '#c08bff', accentHex: 0xc08bff,
    mode: { name: 'ROCKET', desc: 'Free flight · move the mouse (or A/D) to slide across the tunnel · E climbs, Q dives' },
    sky: { top: 0x000000, horizon: 0x06040e, bottom: 0x000000, sun: 0xffffff, sunDir: [0.6, 0.3, -0.74], sunSize: 0.0008,
      stars: 1.6, aurora: 0, nebula: 1.0, clouds: 0, cloudColor: 0, rift: 1.0, nebulaA: 0x6a1a9a, nebulaB: 0x0a6a8a },
    fog: { color: 0x05040c, near: 320, far: 2400 },
    light: { sun: 0xffffff, sunI: 3.0, hemiSky: 0x7a6aff, hemiGround: 0x241c40, hemiI: 0.95, shadows: false },
    exposure: 1.0, bloom: { strength: 0.6, radius: 0.65, threshold: 1.25 },
    grade: { sat: 1.1, contrast: 1.1, tint: [1.0, 1.0, 1.05] },
    physics: { gravity: 6.5, grip: 1.0, hop: 8.5, boost: 1.15, drag: 0.8, thrusters: true },
    // no road: the car flies down a corridor (radius m) walled by drifting asteroids
    // strafe / climb: speed across the corridor at full stick (m/s); grip / vResp: how fast it gets there (1/s)
    flight: { radius: 12, wall: 'hard', accel: 22, brake: 26, boost: 30, drag: 0.0045, lin: 0.04, strafe: 18, grip: 6, climb: 16, vResp: 6, current: 0 },
    road: { width: 20, tex: 'space', barrier: 'none', roughness: 0.25, metalness: 0.3 },
    terrain: { profile: 'none', palette: [0x4a4a52, 0x6a6058, 0x2a2a30, 0x8a7a6a, 0x3a3a44] },
    props: { types: { asteroid: 3, crystalRock: 0.6, satellite: 0.5, debris: 1 }, density: 0.32,
      landmarks: { stationArch: 1 } },
    hazards: { asteroid: 1.3, meteorCross: 1.1, spinner: 0.7 },
    hazardRate: 1.1,
    features: { ring: 0.55 },
    weather: { spacedust: 1 },
    shafts: 0, caustics: 0, headlights: 0.6,
    backdrop: 'none',
    style: { radius: [130, 320], turnDeg: [20, 80], straight: [60, 180], straightP: 0.3, pitch: 0.13, crestP: 0, yawLimit: 1.1, bankMul: 1.6 },
  },
  {
    id: 'sea', name: 'The Abyss', numeral: 'VI',
    blockers: { rate: 0.11, types: { fan: 1 } },
    subtitle: 'A trench at the bottom of the world. The drowned Institute lies at the end of the current.',
    accent: '#4fffd8', accentHex: 0x4fffd8,
    mode: { name: 'PROPELLER', desc: 'Ride the current · move the mouse (or A/D) to slide across it · E rises, Q dives' },
    sky: { top: 0x3aa0c4, horizon: 0x0a3a56, bottom: 0x021018, sun: 0xa8f4ff, sunDir: [0.1, 0.95, -0.25], sunSize: 0.012,
      stars: 0, aurora: 0, nebula: 0, clouds: 0, cloudColor: 0, rift: 0, nebulaA: 0, nebulaB: 0 },
    fog: { color: 0x0a3a50, near: 6, far: 210 },
    light: { sun: 0x8ff0ff, sunI: 1.7, hemiSky: 0x4ab0d0, hemiGround: 0x0a2a30, hemiI: 1.05, shadows: true },
    exposure: 1.05, bloom: { strength: 0.6, radius: 0.7, threshold: 1.15 },
    grade: { sat: 1.1, contrast: 1.05, tint: [0.86, 1.02, 1.1] },
    physics: { gravity: 5.0, grip: 0.96, hop: 6.0, boost: 1.0, drag: 3.2, swim: true },
    // no road: the car swims down a tube of fast water (radius m); drop = how far below it the seabed lies
    flight: { radius: 10, wall: 'soft', accel: 15, brake: 18, boost: 18, drag: 0.016, lin: 0.5, strafe: 13, grip: 7, climb: 12, vResp: 6, current: 13, drop: 17 },
    road: { width: 18, tex: 'sea', barrier: 'none', roughness: 0.9, metalness: 0 },
    terrain: { profile: 'seabed', palette: [0xc4b48c, 0xa49470, 0x4a5a5a, 0x3a6a4a, 0x6a7a6a] },
    props: { types: { coral: 2.5, brainCoral: 1, kelp: 3, anemone: 1.1, seaRock: 1.5, clam: 0.4, sunkenPillar: 0.5 }, density: 1.1,
      landmarks: { shipwreck: 0.8, skeletonArch: 0.8, rockArch: 0.6 } },
    hazards: { shark: 1, jelly: 1.1, mine: 0.9, tentacle: 0.5 },
    hazardRate: 1.0,
    features: { ring: 0.45 },
    weather: { marine: 1, bubbles: 1 },
    shafts: 1, caustics: 1, headlights: 1.0,
    backdrop: 'sea',
    style: { radius: [100, 220], turnDeg: [20, 70], straight: [40, 140], straightP: 0.3, pitch: 0.09, descend: -0.01, crestP: 0, yawLimit: 1.15, bankMul: 1 },
  },
];

export const REALM_INDEX = Object.fromEntries(REALMS.map((r, i) => [r.id, i]));

// The story as a strip of chunks: how long each stage is, where it starts, and the length of one whole pass.
export const STAGE_CHUNKS = STORY_ORDER.map((ri) => REALMS[ri].chunks || REALM_CHUNKS);
export const STAGE_START = STAGE_CHUNKS.map((_, i) => STAGE_CHUNKS.slice(0, i).reduce((a, b) => a + b, 0));
export const STORY_CHUNKS = STAGE_CHUNKS.reduce((a, b) => a + b, 0);
/** Which stage of the story chunk `ci` is in: {realm, cycle, stage, start, len} (start/len in chunks). */
export function storyStage(ci) {
  const c = Math.max(0, ci), lap = Math.floor(c / STORY_CHUNKS), local = c - lap * STORY_CHUNKS;
  let st = STAGE_START.length - 1;
  while (st > 0 && local < STAGE_START[st]) st--;
  return { realm: STORY_ORDER[st], cycle: lap + 1, stage: st, start: lap * STORY_CHUNKS + STAGE_START[st], len: STAGE_CHUNKS[st] };
}

export const POWERUPS = {
  shield: { name: 'AEGIS SHIELD', color: 0x58b4ff, css: '#58b4ff', dur: 10, desc: 'Absorbs impacts' },
  overdrive: { name: 'OVERDRIVE', color: 0xff9a2a, css: '#ff9a2a', dur: 5, desc: 'Unlimited boost' },
  magnet: { name: 'SHARD MAGNET', color: 0xff5ad8, css: '#ff5ad8', dur: 12, desc: 'Pulls in shards' },
  repair: { name: 'HULL PATCH', color: 0x5aff8a, css: '#5aff8a', dur: 0, desc: '+40 hull' },
  chrono: { name: 'CHRONO DRIFT', color: 0xd6c2ff, css: '#d6c2ff', dur: 6, desc: 'The world slows' },
  shockwave: { name: 'SHOCKWAVE', color: 0xffe14a, css: '#ffe14a', dur: 0, desc: 'Clears the road ahead' },
};
