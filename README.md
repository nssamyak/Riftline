# RIFTLINE

A first-person, realm-hopping driving game built with three.js. You drive the **Kestrel MK-IX** down
the **Riftline**, an endless procedurally generated road stitched through eight realms, while a collapse
front called **the Unraveling** chases you. Geometry, textures, sound effects and music are all generated
at runtime; the only shipped asset is the pack of recorded voice lines.

## Run it

```bash
npm install
npm run dev
```

Then open the URL Vite prints (http://localhost:5173 by default). Headphones recommended.

Builds:

```bash
npm run build          # dist/            (static site)
npm run build:single   # dist-single/index.html (one self-contained file, works offline)
```

The single-file build has its code, styles and fonts inlined, so it can be hosted anywhere as one file.
Serving it over http (for example `npx vite preview --outDir dist-single`) is the most reliable way to run it locally.

Phones and tablets get on-screen controls after the first touch (auto-throttle, steer pads, hop, boost, brake).

## The story

2089. The Halcyon Institute switches on the Meridian Engine, a machine built to fold distance. It folds
the world instead: every realm of Earth is torn loose and stitched into one fraying road. Behind it comes
the Unraveling, a storm of collapse. The blast threw the Engine's heart, the Keystone, into orbit, to the
edge of the hole the fold tore in the sky. Dr. Amara Vey, trapped in the drowned Institute, launched the
Kestrel to fetch it. You are the Courier. ECHO, the car's AI, rides along.

The run is one pass down the Riftline. At its end, in orbit, the Keystone comes aboard, the black hole
takes the steering away and pulls the car in, and the fold closes. After the ending you can keep driving
in Unbound mode: further laps of the same road, harder each time.

Story beats arrive as radio transmissions from ECHO and from Dr. Vey. Every line is voiced, and the intro
and ending are narrated (turn **Radio Voice** off in Settings for text only).

### The last act

The Institute and orbit are the story's last act, and they run longer than the other realms (about 4.1 km
and 3.6 km against 2.8 km).

- **Archive logs (the Institute, 5).** Vey's hologram still stands in the corridors, dictating. Drive
  through one and ECHO plays the log: how the Engine was built, who Tomas was, and where ECHO's voice came
  from. A chip beside the realm name counts them.
- **The Engine bore.** Late in the Institute the road runs straight down the middle of the Meridian Engine,
  hoop after hoop, still trying to fire. The **Keystone's cradle** waits at the far end and comes aboard by
  itself; the bore wakes when it does.
- **The launch rail.** The last stretch is an accelerator: every hoop throws the car forward, the last
  three count the launch down, and the fold is open at the end of it.
- **Windows (orbit).** Where the fold is worn thin, windows hang beside the tunnel onto each of the seven
  realms already crossed, in the order they were driven.
- **Flight recorders (orbit, 4).** Kestrel One's recorders are still pinging in the tunnel. Fly through
  one (they drift a little toward your line) and ECHO plays it. The last floats beside the wreck of the
  first Kestrel.
- **The Keystone** waits about half a kilometre before the hole and comes aboard by itself. From there
  the hole does the driving.

### The ending

The ending is shown, not written. When the car goes into the hole the game's world stops being drawn and a
short film plays in a scene of its own, with the narrator over it and his words as captions: the Kestrel
falling through the dark with the Keystone alight in its hold; the hole in the sky closing like an eye;
the patchwork Earth letting go of the Riftline and healing plate by plate; Dr. Vey walking out of the
Institute into the rain; the Unraveling stopping on the horizon and coming apart at sunrise; and a road on
the far side of the dark with the Kestrel on it. Find all five logs and all four recorders in one run and
there is one more scene after that. **Enter**, **Esc** or the SKIP button jumps to the end card (stats, how
many recordings you found, Keep Driving or Title).

## The Unraveling

The storm is a wall of cloud that curves round behind the car, lit from inside by lightning and tearing
the ground up in front of it. As it closes in you hear its thunder, grit blows past the car and the picture
warps. If it catches you the car comes apart and the screen burns out to white. Stopping is what kills. The wall
always stands square behind the car, straight back along the road at the distance you have in hand, and
bowed away so no part of it is ever beside you. There is no storm inside the Institute: it cannot reach
indoors, and it is waiting 420 m back when the road leaves the lab.

## Realms and vehicle modes

The story visits the realms in this order; the car reconfigures itself in each.

| Realm | Mode | What it is like |
|---|---|---|
| I · Monsoon Ghats | MONSOON (wipers, wet grip) | Hairpins, oncoming painted trucks, cows, monkeys, waterfalls over the road. Over its second half the mountainside comes down, more and more often: boulders bound down the slope and crash across the road just behind a car that keeps its speed (brake hard and they land on you); about one slide in five drops a rock ahead instead |
| II · Verdant Hollow (forest) | TRAIL | Deer and boar, falling trees, logs, mushroom launch pads. Over its last 40% the realm breaks apart: the road heaves into tipped slabs with rift light in the cracks, and the slabs do not lie still, jumping and dropping as if something is going off under them |
| III · Cinder Fault (lava) | RAM PLATING (half debris damage) | The same restless broken road over a lava sea, rock spikes through the road, fallen bridges to jump, meteors, collapsing towers, and lava spouts: columns 17 to 25 m tall on the road (the vent flares before it goes) and up to 60 m out in the fields |
| IV · Ember Dunes (desert) | DUNE SKIMMER (the road grips; sand does not) | A dead country of half-buried ruins, toppled columns, wrecks and enormous skeletons. Sandstorms cut visibility to a few car lengths. Tornadoes wander across the road and drag the car toward them; drive into one and it throws you |
| V · Frostspine Pass (ice) | SPIKE (the car slides) | Packed snow, ice patches, avalanche snowballs, wolf packs, yaks, ice-bound wrecks. Twice the road runs out across a frozen lake, and the realm ends on one that breaks up behind the car as it goes: lose your speed and you go through |
| VI · The Abyss (underwater) | PROPELLER (free swimming, no road) | A tube of fast current over the seabed, sharks, jellyfish, moored mines, giant tentacles, whales |
| VII · Halcyon Institute (lab) | MAGLOCK | Laser grids, blast doors, robot arms, security drones, electrified floor, and clutter to plough through. Vey's archive holograms, the Engine bore and the Keystone's cradle, and a launch rail up into orbit |
| VIII · Orbital Belt (space) | ROCKET (free flight, no road) | A tunnel of loose asteroids, crossing meteors, propeller-like debris, boost rings. Windows onto the realms behind you, Kestrel One's flight recorders and its wreck, the Keystone, and the black hole |

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle / brake & reverse | W / S (or arrows) | RT / LT |
| Steer | A / D (or arrows) | Left stick |
| Hop · hold through a turn to drift | Space | A |
| Boost | Shift | X or RB |
| Handbrake (manual drift) | E or right mouse button | B |
| Climb / dive (space and underwater only) | E / Q (Space also climbs) | A / B |
| Slide across the corridor (space and underwater only) | Mouse left / right, or A / D | Left stick |
| Look back | B | LB |
| Camera (cockpit / hood / chase) | C | Y |
| Look around | Left mouse drag | Right stick |
| Recover if stuck | R | Back |
| Fire a missile | F | D-pad up |
| Hack (hold) | X | D-pad right |
| Slow time (press again to stop) | T | D-pad down |
| Music on/off, hide HUD | M, H | |
| Pause | Esc / P | Start |

Every run starts with ECHO at the wheel: it pulls away from the line, then hands control to you over a
few seconds (the bar under the realm banner shows the handover). Grab the controls to take over sooner.
The same short handover follows a rift-jump recovery.

Drifting comes in two flavours:

- **Assisted (hop) drift**: hop, keep SPACE held and steer. The car carves an arc; steer into the drift
  to tighten it, counter-steer to widen it.
- **Manual drift**: pull the handbrake (E, right mouse button, or B on a gamepad) to kick the tail out,
  then drive the slide yourself: steering rotates the car, and staying on the throttle holds the angle.
  Turn **Drift Assist** off in Settings and the SPACE hop-drift becomes manual as well.

Either way, release after a long drift for a blue, orange or purple mini-turbo.

The boost meter is the vertical gauge on the right edge of the screen; it turns gold during Overdrive
and flashes when nearly empty. Its twin on the left edge is the hull: green, amber below 60, red and
flashing below 30. A red sliver shows what the last hit took, and rising stripes mean it is repairing.

## Gates, bridges and fans

From the forest on, the road starts closing itself, and the Kestrel has three systems for it. They sit
at the bottom centre of the HUD, and a prompt above them names the next obstacle, how far it is, and the
key that deals with it. The first of each kind also gets a one-time hint.

| Obstacle | Where | What it takes |
|---|---|---|
| **Sealed gate**: a security gate across the whole road, with a lock on the seam | forest, lava, desert, ice, the Institute | Hold **X** to hack the lock (about a second) and the leaves slide open, or fire a missile at it |
| **Barricade**: concrete and steel, nothing to hack | forest, lava, desert, ice, the Institute | A missile. A missile pod always lies about 150 m before one. With no missiles left you can ram it: it gives, and so does the hull |
| **Drawbridge**: a bascule bridge over a gorge, standing open | Ghats, forest, lava, desert, ice | Hold **X** to hack its controls, then wait the 2.4 s it takes to come down. Arrive while it is up and the raised leaf stops you dead; there is no road over the gorge until it is fully down |
| **Giant fan**: three blades sweeping the whole road (in the Institute) or the whole flight tunnel (the Abyss, orbit) | the Institute, the Abyss, orbit | At normal speed the gaps go by too fast for any car. Press **T** to slow time, watch the blades, and drive through a gap |

The systems:

- **Missiles (F)**: a homing missile. It goes for the next sealed gate or barricade within about
  330 m; with none, for whatever is in your lane; with nothing at all, it follows the road and goes off
  on the first solid thing. You start with 3 (up to 6). Missile pods (orange, two missiles each) lie on
  the road in the realms with blockers, more often when you are low, and every portal adds one.
- **Hack (hold X)**: a beam from the nose to the nearest lock or bridge control within 240 m. Hold it
  until the bar fills; let go and the progress drains away.
- **Slow time (T)**: the world (hazards, fans, falling things, traffic) runs at a quarter speed; the car
  does not. It drains the meter in about four seconds and refills it on its own a second after you let
  go. A Chrono power-up fills it at once. Press T again to stop early.

A gate or barricade you drive into is a wall: the car is thrown back and the hull takes a speed-scaled
hit. Gates and barricades can also be cleared by a Shockwave power-up; bridges and fans cannot.

## Handling and grip

The Kestrel sits low: the tyres push just below its centre of mass, so it leans in a hard turn and
rights itself after a knock instead of rolling over. Steering lock eases off with speed but always stays
above what the front tyres can use, so the car turns as hard as its grip allows for as long as the key is
held, and it opens up further when the car is sideways so there is lock left to catch a slide.

If the car does go over (past about 55 degrees and still rolling, or left on its side or roof), a rollover
assist takes it the rest of the way: it is lifted clear, rolled right round at a steady rate and set down
on its wheels, about a second later and still carrying its speed.

Grip depends on what is under the wheels:

- **Forest, lava, ghats, lab**: full grip (the lab plating a little more, wet ghats a little less).
- **Desert**: the asphalt grips fully. The sandy shoulders (the outer 2.5 m on each side) and the sand
  drifts lying across the road have half the grip and drag at the wheels.
- **Ice realm**: about two thirds of the grip, with the back a little looser than the front, so the car
  slides more here than anywhere else but stays driveable (about 1.7 g in a corner against 2.4 g in the
  forest). Ice patches are slicker again. Brake early and steer into the slide.

Some roads are broken as well as slippery or not. On the lava realm's road, and on the forest's as it
breaks up, the surface is heaved slabs with steps between them: the same shapes are drawn and driven on,
so the car bucks and hops over what you see. Several times a second a slab near the car is
kicked from below and jumps by up to 1.3 m, sometimes the one you are on, and now and then a whole line of
them across the road goes at once and it buckles into a ridge. Beside the road the ground itself is thrown
up: slabs the size of houses, 10 to 24 m high, driven out of the earth and tipped on end, the near ones
leaning out over the road. The floes of the breaking lake are the same
mechanism run the other way: they sink.

## Flying realms

In orbit and under the sea there is no road. The car flies down a corridor about 20 to 24 m across,
which carries it round the bends by itself. The mouse is the stick: move it left or right and the car slides across the corridor to where the
pointer is (A/D and a gamepad stick work too, and override the mouse while held). Steering moves the car sideways across the corridor,
**E** (or Space) climbs and **Q** dives, all directly: the car answers within a fraction of a second and
stops drifting when you let go. Shards, rings, power-ups and hazards use the whole cross-section.

- **Orbital Belt**: the corridor is a tunnel through loose asteroids, marked by beacons. Leaning on the
  wall bounces you off and scrubs speed; being thrown into it hard costs hull as well. The rocket boost
  is strong.
- **The Abyss**: the corridor is a current that carries the car along even off the throttle. You can
  stray out of it without damage, but you lose the current and are pushed back in.

The corridor narrows to a low gate at each end of the realm, where it meets the road again.

## Crashes

Damage depends on how fast you and the obstacle are closing, not on the touch itself. A nudge at walking
pace is just a bump. The same rock costs about 1 hull at 30 km/h, 7 at 90 km/h and 27 at 215 km/h, and above
roughly 110 km/h it shatters and you plough through instead of bouncing off. Mass matters too: a snowman or
a crate barely slows the car, a cow takes about 40% of your speed, and an oncoming truck adds its own speed
to yours (a head-on with both of you at pace costs half the hull and throws you backwards). Scraping a barrier,
landing hard and flying into the asteroid tunnel follow the same rule. Falling trees and collapsing buildings
are solid all the way down and once they lie across the road (a fallen tree gives way above about 100 km/h).
Lab clutter is the exception: it scatters, scores a little and costs nothing.

The Kestrel repairs itself. After five seconds without taking damage the hull starts to mend at 2 points
a second and keeps going until it is whole, at which point the cracked windscreen heals too. Any new damage
stops the repair and restarts the five-second wait, so a string of hits can still finish you. Getting
air starts the repair at once, without the wait: after a third of a second off the ground the hull mends
at 6 points a second until the wheels are down, then carries on at the usual rate. Green hull cells lie
on the road about every 200 m (more often when the car is hurt) and put back 15 points each. Hull Patch
power-ups (+40) still top it up at once, and crossing a portal into the next realm restores it completely. Burns, stings and explosions hurt by exposure rather than speed. The
HUD shows the impact speed of every serious hit.

## Scoring and difficulty

Distance, shards, near misses, airtime, drifts, rings and pads score points, and style chains raise the
multiplier (up to x8). Taking a hit resets it. Hazard density, speeds, road width, curvature and the
Unraveling's speed all rise from realm to realm, and again on every Unbound lap. Power-ups: Aegis Shield, Overdrive
(infinite boost), Shard Magnet, Hull Patch, Chrono Drift (slows the world) and Shockwave (clears the road
ahead).

**Free Drive** lets you pick any realm and drive it with no Unraveling and no game over.

## Settings

Volumes, radio voice, graphics quality (low/medium/high), dynamic resolution, drift assist, rear-view
mirror, camera shake, field of view, and **Hull Damage**. Switch Hull Damage off and nothing costs hull any
more: crashes still knock the car about, cost speed and reset the multiplier, lava and broken ice still
send you back, and the Unraveling still ends the run if it catches you, but the car cannot be destroyed.
The hull gauge turns blue and reads NO DMG. Settings and records are stored in `localStorage`. Dynamic resolution lowers
the render scale automatically on slower GPUs to keep the frame rate smooth.

## Code map

```
src/main.js              game loop, state machine, camera rig, scoring, story triggers
src/core/                seeded RNG + noise, keyboard/gamepad input
src/world/realms.js      every realm's look, physics, generation style, hazards
src/world/track.js       procedural 3D road (frames, banking, ramps, gaps, portals), projection queries
src/world/chunks.js      64 m chunk builder: road, terrain profiles, barriers, lab tunnel, props, landmarks
src/world/props.js       low-poly prop templates merged into a few draw calls per chunk
src/world/sky.js         sky shader (clouds, stars, aurora, nebula, rift tear), backdrops, planets, lights, fog
src/world/riftfx.js      realm portals, the Meridian Engine gate, the Unraveling
src/vehicle/car.js       raycast-suspension rigid-body car, tyre model, drift, air control, thrusters, swimming
src/vehicle/carModel.js  car body, FPV cockpit, live dashboard, rear-view mirror, morph attachments
src/entities/            shards, power-ups, and every hazard and creature
src/entities/storyitems.js  the last act: archive holograms, Engine bore, cradle, launch rail, realm windows, recorders, wreck
src/entities/blockers.js    sealed gates, barricades, drawbridges, giant fans, missile pods
src/vehicle/kit.js          the Kestrel's systems: missiles, the hack beam, slowed time, the HUD prompt
src/fx/                  particles, camera-wrapped weather, post-processing lens effects
src/fx/ending.js         the ending film: its own scene and camera, shot by shot, through the same post chain
src/audio/               synthesized engine/SFX/ambience, the generative adaptive soundtrack, voice playback
src/assets/              voice.pack (recorded lines) and voice.json (its index)
src/story/story.js       script and radio dialogue system
tools/voice/             rebuilds the voice pack from the script
tools/dev/harness.js     dev-only test harness (steps the game by hand, measures handling, crossings, jumps about in the ending film)
src/ui/hud.js            HUD and menus
```

## Voices

ECHO, Dr. Vey and the narrator are pre-rendered with [Kokoro](https://github.com/thewh1teagle/kokoro-onnx),
an open neural text-to-speech model (Apache-2.0), using the voices `am_michael`, `bf_emma` and `bm_george`.
Vey's archive logs use her voice at a slightly different pace, and Tomas (Kestrel One's flight recorder)
uses ECHO's voice, slower: ECHO was taught to sound like him.
The clips are stored back to back in `src/assets/voice.pack` (MP3, about 3.5 MB for 115 lines) and played
through WebAudio, where Dr. Vey's transmissions get their radio colouring, the archive its empty corridor
and the recorder its small, band-limited speaker. A line is found by a hash of
its speaker and text, so a line you edit or add simply falls back to the browser's speech synthesis until
the pack is rebuilt:

```bash
pip install kokoro-onnx          # needs ffmpeg on the PATH as well
node tools/voice/lines.mjs > lines.json
python tools/voice/render.py --model kokoro-v1.0.onnx --voices voices-v1.0.bin --lines lines.json --work voice-work --pack src/assets/voice.pack --index src/assets/voice.json
```

The two model files come from the `model-files-v1.0` release of kokoro-onnx. Only changed lines are
rendered again. The cast and speaking speeds are at the top of `tools/voice/render.py`; spellings that
read better aloud (for example "Ghats") are at the top of `tools/voice/lines.mjs`.
