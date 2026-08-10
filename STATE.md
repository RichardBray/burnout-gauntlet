# STATE — Burnout Gauntlet

Last updated: 2026-08-07 (session 18, round 5 live)

## READ THIS FIRST. IT SUPERSEDES EVERY OTHER "EXACT NEXT ACTION" IN THIS FILE OR IN THE ARCHIVE.

### THE PROJECT PIVOTED IN SESSION 16. THE VISUAL WAVES ARE CLOSED.

Waves K through R chased `reference/` photographs with pixel metrics, for eight waves and nine
pieces.
**That is over, by the user's explicit instruction.**
The visual bar is MET.
`reference/` and every pixel metric are now a **REGRESSION GATE, not a target**: no scene may be
made to look worse, and not one agent may be spent making a scene look better.
Burnout Paradise is a console game and this is a web game; that comparison is closed.

**Do not open a new visual wave.
Do not write a new visual critic sweep.
Do not read the visual record looking for a task.**

The bar is now **how it plays**, and it has two halves:

1. **60 fps sustained at 1280x720 REAL pixels**, measured on this machine, never estimated.
2. **Handling that feels like Burnout Paradise**, matched to researched numbers.

Everything binding about the new bar is in **`tools/WAVE-S-PLAY-BRIEF.md`**.
Brief every agent with that file path.
It carries the 720p measurement contract, the measured baseline, the instrument, the runtime knobs
and every process rule that survived from the visual waves.

### FILE LAYOUT

- **`STATE.md`** (this file) - the live record, the EXACT NEXT ACTION, and the permanent rules.
  Short on purpose. Read all of it.
- **`tools/WAVE-S-PLAY-BRIEF.md`** - the binding brief for the playability era.
  Complete; amend it, never rewrite it.
- **`STATE-HISTORY.md`** - the whole visual-wave record, waves K through R, reverse-chronological.
  **Never read this file.**
  Nothing in it is actionable.
  It exists only so a claim can be audited by `grep`.
- **`tools/STANDING-CONSTRAINTS.md`** - the retired and corrected visual targets and anchors, each
  claim cited to its verdict file.
  Only relevant if a regression-gate question comes up.
- **`tools/WAVE-P-BRIEF.md`**, **`tools/WAVE-Q-CRITIC-BRIEF.md`**, **`tools/WAVE-R-ADDENDUM.md`** -
  the visual-era briefs.
  Superseded by the play brief.
  Their process rules were folded into it; their targets were not, and must not be re-issued.

**THE TRIM RULE. When STATE.md passes ~400 lines, PREPEND the oldest block to `STATE-HISTORY.md`
and leave a one-line pointer where it was.**
Before you move a block, confirm its substance is preserved in `tools/WAVE-S-PLAY-BRIEF.md`, in
`tools/STANDING-CONSTRAINTS.md`, or in the wave's own `verdicts/` files.
Anything live and preserved nowhere else gets added to the play brief rather than dropped.
Opening a new wave block is the moment to do this, not later.

### SESSION 17 — TASKS.md WAVES 0 AND 1. Commits `f095b88`, `80477c4`, `c5770d7`, `7330f1a`, `45e7e6c`.

`TASKS.md` is the user's seventeen-feature backlog and its own wave plan. Waves 0 and 1 are done;
wave 1's T16 is the only item still open at the time of writing.

- **T9, the dev tuning menu** (`f095b88`). `game/devtune.js`, 26 sliders over steering, drift and
  camera, writing straight into the live `TUNE` / `camRig.config` / `FRAME` objects. **TEMPORARY:
  it is deleted once the user reports final figures**, and that closing step is wave 2.
  A `git worktree` at `../burnout-tune` is pinned to this commit so the user can tune against a
  stable tree while agents rewrite the main one.
- **T1, struck parked cars** (`80477c4`). The promotion path was never broken; the impulse was
  too small to see. Now a real momentum exchange, with spin from the lever arm rather than a coin
  flip. Full numbers in `verdicts/wave-s/t1-t17-parked-cars.md`.
- **T17, the C crash key** (`80477c4`, `7330f1a`). Gone, prose updated rather than deleted.
- **T14, menu cleanup** (`c5770d7`) and **T12, drift metres** (`45e7e6c`). Built by glm-5.2 and
  gpt-5.6 in live sessions against `tools/BRIEF-T14.md` and `tools/BRIEF-T12.md`, both verified
  independently before landing; T12 needed two defects fixed on top.

**Three corrections to `TASKS.md` were found by reading the code, and are recorded in the
verdicts rather than left to be rediscovered:** `gripLow` and the `1/(1+(sn-gripLow)*1.35)` yaw
decay factor do not exist (the curve was rewritten to `min(rGrip, rGeo)` in wave-S round 2); the
orbit camera was never shared between the C key and the real crash path; and T16 needs
`traffic.js`, which the wave-1 plan assigns to a different agent, so it was resequenced behind T1
rather than run concurrently.

**FRAME TIME IN THIS SESSION IS SMOKE-TEST ONLY.** Peer agents were running throughout, which the
play brief forbids reporting a frame number under. Re-take alone before quoting any of it.

**THE TRIM RULE IS DUE.** This file is past ~400 lines. The next session to open a wave block
should prepend the oldest block to `STATE-HISTORY.md` first.

### THE DEFECTS THE USER REPORTED FROM PLAYING IT. This is the source of the wave-S work list.

- **Steering was INVERTED.** Right steered left.
  **FIXED**, at the INPUT mapping in `game/main.js`, where left now maps to `+1`.
  It had to be fixed there and not on `yawRate`: `physics.js` integrates `yaw += yawRate*dt` and a
  positive Y rotation in three.js is counter-clockwise seen from above, i.e. a LEFT turn, but
  `yawRate` also feeds `lat`, which drives `slip` and `lean`, so negating `yawRate` would have made
  the car bank the wrong way through corners.
  **Any future change to this chain must preserve that invariant: D turns right AND the body leans
  away from the turn centre.**
- **The traffic was a car park.** 2667 vehicles, all standing still.
  Density won a screenshot metric, and a still frame cannot tell a parked car from a moving one, so
  the loop optimised toward something wrong.
  This is the clearest example in the whole project of a metric coming loose from the thing it was
  supposed to measure, and it is worth remembering that the loop produced it while every visual
  number improved.
- **The car did not feel right.**
- **No scene picker and undiscoverable controls.** The user had to ASK what boost was bound to.

### SESSION 16 — THE PIVOT, AND THE PLUMBING THAT MADE IT MEASURABLE. Commit `caa3e17`.

**THE SEVENTEENTH BROKEN MEASUREMENT, AND IT WOULD HAVE INVALIDATED THE ENTIRE NEW BAR.**
`main.js` set `renderer.setPixelRatio(min(devicePixelRatio, 2))`.
This is a Retina machine where `devicePixelRatio` is 2, so a 1280x720 window rendered a **2560x1440**
buffer - four times the pixels - and every frame-rate number taken from it would have been wrong by
that factor.
The pixel ratio is now `resScale`, default **1.0** and hard-capped at 1.0, so the drawing buffer is
exactly `innerWidth x innerHeight` real pixels and the canvas CSS upscales it to fill the window.
**Quote the render size and the pixel ratio beside every frame-time number, every time.**

**THE MEASURED PRE-WAVE BASELINE.**
Headless chromium, ANGLE/Metal, `--disable-frame-rate-limit`, viewport 1280x720,
`deviceScaleFactor 1`, so `renderW 1280 / renderH 720 / pixelRatio 1`.
Scene `dusk-highway-chase` on the playable path (`#nomenu=1`), throttle held 6 s, 146 frames:
**p50 41.20 ms (24.3 fps), p90 77.80, p99 399.70, max 845.8, 82.9% of frames over 16.7 ms.**
60 fps means p50 <= 16.7 ms, so the wave needs a **2.5x p50 speedup**, and the p99 is a **separate
stall defect** that no p50 fix will touch.

**WHAT THE PLUMBING COMMIT ADDED**, all in `main.js` unless stated:
- `window.__frameStats` - a ring of **rAF-callback to rAF-callback wall-clock deltas** with
  full-sort percentiles.
  rAF-to-rAF is the honest quantity: it includes compositing and main-thread work outside our own
  render call.
  **A `performance.now()` bracket around `composer.render()` is NOT a substitute** - GPU work is
  pipelined, so that bracket reads ~4 ms on a build that is visibly dropping frames, which is
  permanent rule 3's failure mode for the fifth time.
- `ctx.applyTimeOfDay('dawn'|'midday'|'dusk'|'night')` - both knobs existed but each needed three or
  four collaborators poked in the right order, which is why nothing but the boot path had ever
  changed them.
  Order: `sky.apply`, `world.setNight`, `traffic.setNight`, `car.setLights`, `sky.applyBloom`,
  `world.applyKeyFill`.
- `ctx.applyWet(0..1)`, `ctx.setResScale(0.4..1)`, `ctx.renderSize()`, `ctx.setPaused()`.
- `#nomenu=1` (skip the start menu, which is what a harness must use so a measurement never depends
  on a click) and `#res=<n>`.
- Module seams for `game/traffic.js` and `game/menu.js`, wired into `tick()` and the boot path
  against a documented contract in each file's header, so the builders that fill them in never have
  to touch `main.js`.
  Traffic updates on the **scaled** dt so a crash's slow-mo dilates other cars too.
- `progress.html` gained a PLAYABILITY section with PASS / PARTIAL / FAIL verdicts and per-piece
  numbers, read out of a fenced `progress-metrics` block inside each verdict file so the numbers
  cannot drift away from the evidence that produced them.
  The visual pieces moved below it under a note saying they are closed.

### WAVE S — LIVE. The playability wave. Pieces, each judged alone by a separate critic.

| piece | owns | state after round 2 |
|---|---|---|
| `research` | `docs/BURNOUT-HANDLING.md` | **DONE.** Which numbers bind is settled; see below |
| `fps-harness` | `tools/fps.mjs` | **DONE.** Instrument independently audited and sound |
| `traffic` | `game/traffic.js` | **PASS** (round 2). Event stream is the wave's best result |
| `menu` | `game/menu.js`, `game/music.js`, `game/audio.js` | **PASS** (round 2). Soundtrack, two volumes, scene picker |
| `handling` | `game/physics.js`, `game/camera.js` | **PASS** (round 3, `b72de30`). Since re-edited BY HAND by the user — see `feel-audit` |
| `perf` | broadest, driven by the profile | **PARTIAL. THE 60 FPS BAR IS NOT MET.** Round 5 live (session 18) |
| `feel-audit` | `game/physics.js` | **BUILT, `2c54b2a`.** Spin damper repaired; a fresh critic still has to verify it |
| driver | `game/main.js` (frozen to everyone else) | **DONE.** `da65fcf`, `68c093b` — see the joins below |

**THE ONE NEW CONCURRENCY RULE, AND IT IS SPECIFIC TO THIS ERA.**
Every measurement in this project's history could tolerate concurrent agents because it was
deterministic pixels.
**Frame time cannot.**
A peer agent compiling shaders or rendering a screenshot steals GPU and CPU from the measurement
window and there is no way to detect it after the fact.
So: builders and critics that do not measure frame time may run concurrently and must label any
frame-time number they take as a smoke test; **every agent that reports a frame-time RESULT runs
ALONE and must say so in its verdict.**

### WAVE S RESULTS — rounds 1, 2 and the driver's joins. Session 17.

Round 1 shipped six pieces, each judged by a separate critic that PLAYED it.
Round 2 was three concurrent builders on a hard file partition plus three fresh critics plus a
repair-and-verify pass on the one piece that failed.
The full evidence is in `verdicts/wave-s/`; only what is still live is written here.

**`research`** — `docs/BURNOUT-HANDLING.md`.
Unusually honest: it logs four failed instruments and prints `NOT FOUND` seven times rather than
interpolating, and round 1's handling critic re-read it and published which of its numbers may be
scored HIT/MISS and which are directional only.
**CORRECTED IN ROUND 5: the "ceiling ratio ~1.00" below is WRONG and must not be scored against.**
It was derived across DIFFERENT cars. The same-car dump (Hunter Cavalry) gives `MaxSpeed` 105 /
`MaxBoostSpeed` 120 / `BlueMaxBoostSpeed` 175, i.e. **1.14 and 1.67**. See `docs/BURNOUT-HANDLING.md`
section C.
**Score against: boost bar exactly 8.0 s, full-bar-only gate, ~~ceiling ratio ~1.00~~, 0-100 mph
3.45-3.48 s, MaxSpeed 177-201 mph, straight-line yaw < 0.2 deg/s, brake-tap-or-e-brake entry with no
drift button.
Do NOT score against: yaw 28-38 deg/s (player-used, speed bracketed not measured — a sanity band
only), the yaw curve's values (shape only), drift scrub (`NOT FOUND`, any band is self-anchored).**

**`fps-harness`** — `tools/fps.mjs`, five drive scenarios, resolution sweep, interleaved A/B
subsystem attribution.
Round 1's perf critic audited the instrument the hard way and it passed: `window.__frameStats` and an
independently installed second rAF ring agree to every digit, which is the expected result and the
point.

**`menu` + `menu-music`** — **PASS.**
Start and Esc pause menus, time of day, wet, resolution scale with a live buffer readout, the full
control list, a scene picker with no reload, the soundtrack, and separate MUSIC and SFX sliders.
The critic patched `AudioNode.prototype.connect` before the page built a single node, enumerated
every node that reaches a destination (**exactly two, on two different AudioContexts, zero before
the gesture**) and hung its own analyser off each: music **-16.52 dBFS RMS**, SFX master **-19.08**,
cross-checked against an MP3 it decoded itself.
**The routing rule is settled by kill-control in both directions: muting SFX moves the music 0.14 dB
while collapsing itself 69 dB; muting music moves SFX 1.15 dB while collapsing itself 74 dB; and
`audio.stop()`, which CLOSES audio.js's context, leaves the music playing at -16.23 dBFS.**
D1-D7 all closed. One new defect the critic found and the driver fixed at `68c093b`: a swallowed
keyup latched `heldNow` forever and was re-synthesised on every later resume (steer +0.99999857 with
the keyboard idle).

**`traffic` + `traffic-r2`** — **PASS.**
`laneTraffic()`'s 1255 standing cars are gone; `POOL` is **30**, decided on measured
corridor-ahead and events-per-km evidence, with `setPool` so the next agent can re-derive it in one
boot.
All four round-1 defects closed at the mechanism: parked in a junction box the phase flips 7 times
in 22.8 s with **0** cars frozen (was 0 flips, 15 frozen); closest VISIBLE highway spawn 240.8 m
with 0 inside 240 m (was 62.9 m with 26 inside 120 m); visible line-end retires 0 in 141 s (was 3 in
40 s); a wrong-way hero is shied 3.000 m (was 0.000 and driven through).
Overlap **0.000 m over ~340k vehicle-frames**.
The builder also found an unreported bug: the oncoming shy had no `latSign`, so on three of four
(axis, dir) combinations it steered cars TOWARD the hero.
**`traffic.drainEvents()` is the strongest single result of the wave**: every emitted clearance
equals the clearance the critic computed itself from the published pose, 0 of 11 `oncoming` tags
wrong, 0 of 37 near misses mistagged, 6.85-7.20 events/km of highway, and **zero** on all three
attempts to make it a timer or an odometer.

**`handling` + `handling-r2` + repair** — **PARTIAL, and it is the piece still open.**
Round 1 passed on numbers and failed on feel; its critic's section 6 ranked the ten things that made
the car least fun and that list drove everything since.
Now measured live through the real key listeners: **the three drift orderings all hold** — 2.22 s
hands-off / 2.72 s after a tapped countersteer / 0.80 s under a held one, against round 1's
0.63 / 0.61 / 0.68 where holding opposite lock kept you sideways LONGER than doing nothing.
Swapping `rHold` back for `rTarget` on one line collapses the hold 2.35 -> 0.59 s, so the mechanism
is single-point and is the one claimed.
The e-brake rotates the car, is monotone in hold time at 80/130/200/250 km/h and never accelerates
you; the wall now tiers 77/53/20/1% of speed kept at 10/20/45/90 deg from the face; the passive boost
refill is verified gone (0.0000 over 20 s of held W); body roll 3.31 -> 6.9 deg; the sign invariant
holds in both directions from world matrices.
The chain drift went 6.2 deg / 0% drifting to **17.7 deg / 57%**, and forcing `rearBroke` false puts
every beat back to 6.2 deg / 0%.
**Still open at the end of round 2, and this is round 3's brief:** `driftFlick` supplies 7.5 of the
chain's 16.2 deg by ADDING to `state.vLat` (free energy — it changes ground speed, which is now the
speedometer), brake+lock sweeps 2.8 deg of heading in 400 ms against throttle+lock's 11.9, and there
is **still no power-on grip edge** (250 km/h held lock: dead-flat 28-29 deg/s, peak slip 4.9 deg,
0% drifting) — third round on that one, and `gripUse` is NOT the cause, refuted by kill-control and
reverted 0.95 -> 0.85.

**`perf` + `perf-r2`** — **PARTIAL. THE 60 FPS BAR IS NOT MET.**
Round 1 took the highway 46.5 -> 17.2 ms mean.
Round 2 found the biggest thing nobody had looked for: **`road.js`'s planar reflection is a full
mirrored re-render, and on a wet frame it ran FOUR times** — once for the frame, once inside SSAO's
prepass, once inside boost's hero-mask depth pass and once per cube-probe face — 22.5 ms of a 48 ms
frame, 18.3 ms of it into buffers nothing sampled.
Night-wet p50 **46.70 -> 32.70 ms**, p99 86.90 -> 52.90, boost p99 44.50 -> 32.80, all independently
reproduced by a critic that ran alone on three clean worktrees and read `gl.drawingBufferWidth` off
the driver at the end of all 41 windows.
**The honest state of the bar, 1280x720 pixelRatio 1 dpr 1 resScale 1, as p50 / delivered fps /
share of frames over 16.7 ms: corner 13.00 / 79.5 / 3.5% PASSES; cruise 16.10 / 55.2 / 33.5%;
city 21.80 / 45; boost 22.10 / 45; night-wet 32.70 / 30.**
**`p50 <= 16.7 ms` IS NOT `60 fps sustained` and must not be reported as it** — cruise passes on p50
with a third of its frames long. Report p50 AND delivered fps AND share-over-16.7, always.
Two of round 2's mechanisms were overturned by runtime kill-control and **must not be re-claimed**:
the frustum-first point-light fill is worth **0.00 ms** (an unused slot is still visible and still in
`NUM_POINT_LIGHTS`; `POOL` is the entire win, at 2.2 ms per light), and reflection gate 2 is worth
**0.00 ms** on p50/p99 (it cuts max only, 72-86 -> 54).
And round 2 introduced a live regression: **a deterministic 174-300 ms hitch on the third frame after
`__ready` in 4 of 4 cold boots**, reproduced by `tools/_perfcritic-r2-first.mjs`.

**THE DRIVER'S JOINS — `68c093b`, and `da65fcf` before it.**
`main.js` was frozen for all three round-2 builders and taken by the session driver, because it is
the one file all of them would otherwise have touched.
What landed there, each routed by a builder that was forbidden to make it:
- `physics.setEventSource(() => traffic.drainEvents())` — **this IS the boost economy.**
  Without it, drift was the only earn path in the shipped game.
  Measured live: 6.95 events/km, and 6 near misses take an empty bar to 0.2525, so a full bar costs
  about 24 events.
- `const w = physics.drainWreck(); if (w) crash.trigger(w)` — `state.crashed` was set by nothing at
  all, so `crash.js`'s whole state machine was unreachable from driving.
- `carRoot.rotation.y = s.yaw`, dropping `- s.slip * 0.22`.
  That term predates physics having a real lateral velocity and was subtracting the slide from the
  thing that shows the slide: it spent 12.6 of the 18.3 deg the camera-sign fix bought and had the
  WRONG SIGN at peak slip.
  Regression gate: `slip` is at most 0.00407 in all seven shot presets, so it is worth under 0.05 deg
  there and `carRoot.rotation.y` is identical to five decimals in every one.
- The HUD and engine audio read `s.ground` (|v|), not `s.speed`: they read **52% low** at 61 deg of
  slip, i.e. exactly when the player is doing something interesting.
- `frameStats.push` no longer saturates `over16_7pct` past 4096 frames.

### ROUND 3 — `handling` PASSES. The feel half of the bar is MET.

**`handling` — PASS**, `b72de30`.
Three things were open and all three are settled, each at the mechanism, every headline number
re-derived by a fresh critic driving the live page through the real key listeners.

- **The flick no longer manufactures energy.** `driftFlick` added to `state.vLat`; it now ROTATES
  the body-frame velocity vector, so `hypot(speed, vLat)` is unchanged **algebraically** rather than
  by tuning.
  Metered at the line over the published six-beat chain: **6.2173 m/s of ground speed created ->
  0.0000**.
  That mattered beyond tidiness because `da65fcf` pointed the speedometer and the engine note at
  `state.ground`, so the manufactured speed was being displayed and heard.
  Cost: 16.2 -> 16.1 deg of chain depth.
- **BRAKE + LOCK WAS ROTATING THE CAR THE WRONG WAY, and two previous instruments could not see it
  because both measured heading as `|yaw - yaw0|`** — which scores a car spinning away from the
  corner as a car turning into it.
  Signed and live from dead straight: **-8.1 deg at 200 km/h and -14.9 at 250**, at up to 96 deg/s
  the wrong way, with a peak correct-way yaw rate of 1 deg/s.
  Now +16.3 / +11.0 / +6.1 / +4.9 deg at 100/130/200/250 and **worst wrong-way yaw 0 at every
  speed**; brake+lock reaches parity with throttle+lock at 130 km/h.
  Two causes, each load-bearing under its own kill-control and neither redundant: the drift reference
  was built on `rHold` (the rate that holds the angle the car has NOW, which is zero at entry) so it
  asked for 8 deg/s while `rTarget` asked for 17-58; and `entering` left the tyre moment uncancelled
  on a comment's claim that it is pro-rotation, when it measures **-908 deg/s^2 at 250 km/h**, flatly
  anti-rotation.
  All six chain beats now clear the critic's fixed 10 deg bar for the first time.
- **THE POWER-ON GRIP EDGE IS CLOSED AS A DISCLOSED STRUCTURAL LIMIT, and that is the correct
  outcome, not a miss.**
  Third round on it, eleven kill-controls, every one inert — including the real yaw-rate servo
  (`stabilityAssist` + `spinDamp`'s ceiling, a different object from the `steerServo` round 2
  correctly refuted).
  The measured reason: **throttle makes the rear axle MORE capable, not less.**
  Drive spends 29-34% of the rear friction circle while the load transfer it causes adds 13-16% of
  vertical load, so rear demand/capacity is a flat **0.78 on throttle against 0.86 coasting**.
  A second ceiling sits behind it: `delta` is an inverse-model output solving for the angle that
  achieves `rTarget`, so the player cannot ask the front tyre for more slip than the grip-limited
  rate needs.
  **The builder refused to ship an unsourced power-yaw term, on the grounds that it would have been
  `driftFlick` again in a new place. That is the judgement this loop is trying to produce.**
  Reopening this as a constant hunt is explicitly the wrong move: it and the flick are ONE piece of
  model work (track width, lateral load transfer, a driven-axle tractive split).

**`perf` — PARTIAL**, `197d70a` / `c2b32bc`.
Round 2's cold-boot regression is **closed, 0 of 11 boots** against round 2's own unmodified
instrument (it hitched 9 of 9 before).
The critic overturned one of the two nominated causes: it was `audio.start()` building the whole
graph on the first keydown, with a 162-308 ms main-thread longtask sitting exactly on it, and
stubbing `audio.start` alone kills it 4 of 4.
Every headline reproduced on the critic's own harness to 0.6 ms on 5 of 5, all three shipped
mechanisms survived runtime kill-control, and no scene got worse.
**The HUD was rendering a 2560x1440 backing store over a 1280x720 frame, and that Retina tax was the
entire 4 ms dpr-2 penalty** — at dpr 2, `corner` passes the bar for the first time.
Night's 4096 shadow map is 1024 and night-wet went **33.30 -> 27.00 ms**.

**THE BAR, at 1280x720 ratio 1 dpr 1 resScale 1, three runs, as p50 / delivered fps / % over
16.7 ms:**

| scenario | after round 3 | verdict |
|---|---|---|
| corner | 12.90 / 81.2 / 3.1% | **PASSES** |
| cruise | 15.90 / 60.0 / 23.3% | inside on p50, NOT sustained |
| city | 21.20 / 44.9 / 93.3% | miss |
| boost | 23.20 / 43.0 / 96.8% | miss |
| night-wet | 27.00 / 36.6 / 99.7% | miss |

**A NEW PERMANENT LESSON, and it belongs beside permanent rule 3.**
Round 2's handling builder retracted two of its own constants after its critic's kill-controls
refuted them, and round 2's traffic builder rejected its own first fix on measurement (bounding the
junction latch at 3.2 s broke a hard-won 0.000 m overlap invariant, caught with the critic's own
instrument BEFORE shipping).
Both are the behaviour this loop is for.
**A builder that reverts its own unmeasured change is producing the most valuable output available
here.**
Round 3 extended it: its handling builder **refused to ship an unsourced term** to hit a target it
could not reach honestly, and closed the item as a disclosed structural limit with eleven
kill-controls behind the disclosure.
And round 3's own critic caught the shipped comment quoting a kill-control from a variant that was
never shipped — **rule 5 cuts both ways: a comment quoting the wrong measurement is the same defect
as a comment claiming a change the code does not make.**

### ROUND 4 — the HUD. A REFUTATION, and it names the real target.

**`perf-r4` (`598f8db`) + `perf-critic-r4`: the in-frame HUD is SLOWER and does not ship on by
default.** Round 3's critic had measured a 2.40 ms prize on `cruise` by killing the HUD, and round 4
tried to collect it by drawing the HUD inside the WebGL frame. Both builder and critic measured the
same answer at 1280x720 ratio 1 dpr 1 resScale 1, 3 runs a cell, the run THROWING rather than
printing if the buffer is not exactly that:

| cell (cruise) | p50 | delivered fps | % > 16.7 ms |
|---|---|---|---|
| BEFORE `aaa8062` | 15.90 | 59.6 | 24.9% |
| AFTER, default (what ships) | 15.90 | 61.1 | 20.7% |
| AFTER `#hudgl=1`, the built change | 16.10 | **56.6** | **41.5%** |
| DOM layer present, NOT redrawn | 13.40 | 76.0 | 2.3% |
| DOM layer present AND DIRTIED every frame | 13.50 | 74.3 | 3.0% |
| no HUD at all | 13.50 | 74.3 | 3.7% |

**THE FINDING, and it is the one round 5 must act on: the HUD's ~2.4 ms is its REDRAW, not its
layer.** The critic's own missing control — keep the DOM canvas AND dirty it every frame with the
expensive drawing gone — lands at **13.50 ms, the same as no HUD at all**. So compositing a second
full-screen layer is free on this machine and the cost is entirely the 2-D drawing work inside
`hud.js`. `#hudgl=1` ships OFF, lossless, with its price printed in `main.js`.
Round 4's critic file stops after section 1; the round was cut short there. Sections 0-1 are sound
and the table above is its own independent measurement, not the builder's.

### THE USER HAND-EDITED THE GAME AFTER ROUND 4. NONE OF IT IS MEASURED.

Commits `f6e677b`, `5b170bb` and PR `ce1c6e2` (Aug 5) are the user's own, not this loop's, and they
touch the two files the handling piece PASSED on plus four more:
- `f6e677b` — softer chase-cam turn (`camera.js`), sharper steer, higher base and handbrake turn
  authority, a mid-corner Space tap kick with stack escalation (`physics.js`, +130 lines).
- `ce1c6e2` — handbrake tap chain turns past 270 deg; boost denial gets feedback.
- `5b170bb` — earn popups and `physics.state.earnFeed`, oncoming-lane-only speed earn, boost bar
  states, NPC horn, tyre smoke in `boost.js`'s trail buffer, and **another -20% on traffic**.

**THE NPC COUNT IS NOW `POOL = 24` (`traffic.js:89`) and `NPC_DENSITY = 0.32` (`world.js:2466`).**
These are LOWER than the `22`/`0.40` quoted in the session prompt and are the user's own most recent
cut. **Do not raise either number.** If a critic reports the street reads empty, report it and leave
the number alone.
Two consequences for round 5: the round-3 handling numbers no longer describe HEAD, and the new
per-frame HUD work (`earnFeed`, bar states) lands on exactly the redraw round 4 proved is the cost.

### ROUND 5 — LIVE, session 18. Two scouts landed; a feel builder is running.

Round 5 opened with two STATIC scouts (no browser, so they could run concurrently under the
frame-time concurrency rule). Both are on disk in full.

**`verdicts/wave-s/perf-r5-scout.md` — the HUD redraw, read line by line, measuring nothing.**
The number that governs the round: **only 0.95 ms of the HUD's 2.40 is main-thread CPU inside
`draw()`; ~1.45 ms is raster/transport**, so a plan that only deletes JS is capped at 0.95. Per
frame the HUD does **7 shadowBlur-enabled fills** (five on shapes that never change), **3
`ctx.filter` blurs** (the third still blurs a full 559x193 buffer at 720p), ~26 gradients, 90-200
`measureText` (`hud.js:335` measures per CHARACTER per frame), a **1024x1024 tile blitted to ~638 px
at `imageSmoothingQuality='high'` under a rotation, every frame**, and ~8000 `Math.sin` for the
flame contour. `clearRect` of the whole canvas is FREE — round 4's control proves it; do not
nominate it. The user's `5b170bb` earn popups landed inside the most expensive widget already
(`hud.js:1085-1096`, ~68 glyph raster ops each, up to 4 live). HUD backing store is confirmed
1280x720, but `main.js:473` sizes it from CSS pixels, so **the HUD's cost does NOT fall with the
res slider**. Ranked plan P1-P6 with a per-mechanism kill-control is in the file. It also names a
control round 5 must re-take: **round 4's 13.50 ms `hud-cheapdraw` floor predates the user's Aug-5
commits**, and every saving is measured against it.
`main.js`'s `tick()` was audited for the same defect class and the scout reported **nothing of that
order rather than inventing a target** — the right answer.

**`verdicts/wave-s/feel-scout-r5.md` — the user's hand-edits audited against the passed round.**
- **The tap kick is NOT `driftFlick` again.** Its whole output is two lines into `yawAccel`
  (`physics.js:1255-1256`); it never writes `state.vLat` or `state.speed`. The transport pair is
  `I + h*r*J` with `J` antisymmetric, so `hypot(speed, vLat)` is conserved in continuous time, shown
  algebraically. Forward Euler still multiplies |v| by `sqrt(1+r^2h^2)` per substep (**+1.20 %/s
  while saturated**) and a level-5 chain can now pin `yawRate` at the cap for **1.94 s**, which
  nothing before could do — disclosed exposure, being metered now.
- **The sign invariant HOLDS structurally**, traced `main.js:1026` -> `:830` -> `:903` -> `:1415` ->
  `:1428`; both new sign-carrying terms reuse the shipped `Math.sign(state.steer || 1)`.
- **The camera cannot out-turn the car more than before** — `camera.js:343-347` still reads
  `s.yaw - slip*slipAim` and `yawLag 5.4 -> 3.02` makes leading strictly LESS likely. The
  unmeasured risk inverted: steady LAG at the yaw clamp goes 25.5 -> 45.5 deg (low speed) and
  16.4 -> 29.4 (vMax), plus up to 18.3 of `slipAim`. `docs/BURNOUT-HANDLING.md` marks every
  chase-camera figure `NOT FOUND` and retracts its own tail-light measurement, so **no camera
  constant is scoreable; only the ordering is.**
- **25 constants changed or introduced, all hand-tuned, none sourced.** Inventory with BEFORE/AFTER
  in the verdict. **That is legitimate and nothing is to be reverted: the user is the person
  driving it and overrules the documents and this loop.**
- **Five rule-5 comment drifts, and two real defects underneath the tuning:** `spinDamp` is provably
  INERT whenever the e-brake command is live (`handbrakeAssist` was retuned 1.60 -> 6.22 and is
  reused as a RATE at `physics.js:1391`, putting its floor at 3.421 rad/s above the 2.4 clamp — rule
  4 exactly), and a single deep tap suppresses round 3's whole drift servo for up to 1.94 s because
  `:1198` became `if (handbrake || hbCmd > 0.02)`.
- **The user's own test tool scores an ABSOLUTE heading.** `tools/_hbtap-sharpness.mjs:38` returns
  `Math.abs(p.state.yaw - yaw0)` and asserts "past 270 deg" off it — it cannot tell a 280 deg carve
  from a 280 deg pirouette. Being re-scored signed.

### ROUND 5 — `feel-r5` BUILT, `2c54b2a`. A critic has NOT verified it yet.

**The spin damper was firing 0 of 976 substeps.** Reproduced live out of `substep()` with max
`excess` **-1.062 rad/s**: `handbrakeAssist` was retuned 1.60 -> 6.22 by the user for a different
job and is reused as a RATE at `physics.js:1391`, putting the damper's floor at
`0.55*6.22 = 3.421 rad/s`, above the `yawRateMax` clamp of 2.4. It now has its own constant,
**`spinDampDriftFloor: 0.88`** — the literal in force when the handling piece PASSED at `b72de30`.
**The user's tuning is untouched and his chain is intact**: 5 taps at 130 km/h go +210.2 -> +208.9
deg, peak slip 64.89 -> 64.90, speed identical, and his own `_hbtap-sharpness.mjs` still passes.
What it buys: held brake + full lock at 130 km/h goes 37.16 -> 34.52 deg of peak slip, and the
kill-control (same floor, `spinDamp` 0) reads **37.22**, so the catch is the damper and not its
neighbour. Post-fix it fires 111-156 substeps a run.

**The tap's 1.94 s linger shadows round 3's drift-servo branch, but the damage is REFUTED and the
builder correctly changed nothing.** All three drift orderings hold at HEAD (1.87 / 2.05 / 0.65 s
against round 3's 2.22 / 2.68 / 0.78), both ordering properties intact, and removing the linger
moves them **0.00-0.01 s** — because a 0.9 s hold zeroes `hbCmd` on release and only a genuine tap
lingers. Its own extension, routed not diagnosed: a mid-drift Space tap flattens all three to
0.62 s, identically with the linger removed, so it is the PRESS and not the linger.

**Six rule-5 comment drifts corrected, one more than the audit found.** The dead
`handbrakeTapDepthMax` cap is proved dead BY MEASUREMENT (1.80 and 1.60 identical to the decimal,
1.40 bites); the constant and the user's value are kept and the inertness is documented at the line
so nobody spends a round kill-controlling it. The stale `MEASURED` block is re-measured rather than
estimated: peak **76.8 deg/s at 36 km/h on 7.5 m** (was 62.6 / 45 / 11.4).
`handling-measure.mjs` reads 39 HIT / 2 MISS before and after.

**The user's "past 270 deg" claim SURVIVES a signed instrument** (`tools/_hbtap-signed.mjs`):
5 of 6 taps carry **+300.3 / +346.9 deg** with course-over-ground tracking the nose at 99% / 97% —
a carve, not a pirouette. Two qualifications: it does not generalise (+143.9 deg at 200 km/h), and
there is a **wrong-way yaw component reaching -138 deg/s on a six-tap chain at 200 km/h** that the
absolute metric could never have shown. Open, routed.

**The forward-Euler energy artefact is metered and closed: 0.2344 m/s** created over a level-5
chain at 130 km/h (0.3849 at 200) against ordinary cornering's 0.1688 and `driftFlick`'s 6.2173, on
manoeuvres that bleed 78-141 km/h. **The builder refused to change the integration for 0.8 km/h**
and wrote the number and the refusal at the line.

**A METHODOLOGY NOTE WORTH CARRYING FORWARD.** Its first live kill-control read as inert because
**Chromium served the previous variant's `physics.js` out of memory cache despite `no-store`.**
Every patch set now gets its own URL namespace and the probe prints the constant it actually used,
so an unapplied patch can no longer be read as a null result. Any future agent that patches a module
en route to the browser must do the same.

### ROUND 5 RESEARCH — THE CHASE CAMERA IS A SPRING, AND WE NOW HAVE REAL DUMPED VALUES.

`verdicts/wave-s/research-camera-r5.md`, appended as section C of `docs/BURNOUT-HANDLING.md`.
The wave's oldest `NOT FOUND` is partly closed, and it closes it with a THIRD architecture that
neither the defect report nor round 5's audit considered.

**Paradise's chase camera is a sprung camera with a SEPARATE SPRING COEFFICIENT FOR DRIFTING.**
Not "yaw plus slip", not velocity-tracking. Corroborated by three independent sources: the
burnout.wiki attribute dump, the Burnout Paradise decompilation's DWARF dump of
`BrnDirector::Camera::BehaviourGameplayExternal`, and the BPR Free Camera mod's live-memory sliders.
Real dumped values for the Hunter Cavalry:

| | chase | bumper |
|---|---|---|
| `YawSpring` | **0.08** | **0.7** |
| `DriftYawSpring` | **0.07** | - |
| `PitchSpring` | 0.55 | 0.4 |
| `FieldOfView` | **80** | 80 |
| `BoostFieldOfView` | **0** (this car authors none) | 105 |
| `ZAndTiltCutoffSpeedMPH` | 100 | - |
| `PivotLength`/`Height`/`ZOffset` | 7 / 1 / 1.6 | - |

**Two facts carry it.** The chase camera's yaw spring is authored **8.75x looser** than the rigidly
bolted bumper camera's. And **`DriftYawSpring` 0.07 is LOWER than `YawSpring` 0.08 — the real game's
camera converges MORE SLOWLY in a drift, i.e. it lags MORE, exactly where round 5 found our code
lagging.** Both surviving readings are CONVERGENT: the camera approaches a target it is behind. **An
additive slip term, which makes the camera LEAD, corresponds to no parameter in the shipped set.**
So the direction of the user's camera edit is right and the original defect's model is refuted.
**What is scoreable is the ORDERING — drift convergence slower than non-drift — and NOT any degree
figure**: no camera-lag figure in degrees exists for any Burnout title, from anyone, so our 45.5 deg
still has nothing to be scored against.
`BoostKickAcceleration` 15 against sustained `BoostAcceleration` 12.5 with `BoostKickTime` **0.1 s**
is the front-loaded boost kick, now with a duration.
Still `NOT FOUND`: the yaw-target expression, spring units/update law/tick rate, recentre RATE
(mechanism found — `mfCenteringFactor`, `mbSnapToCar`), the FOV-vs-speed curve, **chase**-camera
boost FOV (the 80 -> 105 is BUMPER-only and must not be transplanted), boost pull-back in metres,
shake values (system found: `CameraShakeICEController mBoostShake`), and any Burnout 3/Revenge
camera figure.

### A MEASUREMENT RULE THIS WAVE ADDED, AND IT IS NOT OPTIONAL

**`p50 <= 16.7 ms` IS NOT `60 fps sustained`. Report p50 AND delivered fps AND the share of frames
over 16.7 ms, every time.**
`cruise` sat at p50 15.90 ms — inside the bar — while dropping **23.3%** of its frames and
delivering 60.0 fps.
A p50 that passes with a quarter of the frames long does not feel like 60 fps, and reporting p50
alone would have declared the bar met on a scenario a player would call uneven.

**AND: MEASURE SIGNED, NOT ABSOLUTE.**
Round 3's biggest find was invisible to two previous instruments because both measured heading change
as `|yaw - yaw0|`.
An absolute value scores a car rotating the WRONG WAY as a car rotating well; the car was spinning
away from the corner at 96 deg/s and both instruments read it as a success.
**Any instrument measuring a directional quantity must keep the sign.**

## THE PERMANENT RULES. Everything above this line is the live record; everything below was paid for in rounds.

### NEW CONCURRENCY RULE — nine concurrent builders is PAST THE LIMIT

Wave N ran nine at once and the paired-A/B discipline nearly broke down. Recorded damage:
car.js went transiently NON-PARSING inside another builder's measurement window; road.js spent
part of the round rendering a blown-out false-colour debug ramp that zeroed every fill
statistic; scene exposure moved 73 -> 213 -> 72 mid-round; `intactFlank` swung 99.5 -> 194.7
across renders with identical damage.js. Three separate builders had to reconstruct their
pre-edit file byte-exactly (md5-verified) and interleave A,B,A,B to get a usable pair.

**From Wave P on: run builders in two batches of 4-5, and put coupled pieces in DIFFERENT
batches.** Known couplings: crash x boost (smear kernel), car x damage (`syncFromPaint` env
probe is `partUnder`'s only light), sky x everything (exposure/grade), and **NEW IN WAVE R:
boost x road** — boost's T1 denominator is the `road.js`-owned nofx frame, and a peer road edit
moved it 0.99 -> 1.08 (T1 0.394 -> 0.361) while boost's own fx frame stayed bit-stable. Builders must still
reconstruct-and-interleave; that technique worked and should be in the brief, not rediscovered.

### THE FOUR RULES THAT WERE PAID FOR IN ROUNDS. DO NOT REDISCOVER THEM.

1. **Critic sweeps and builder waves strictly alternate; never overlap.** Wave J proved
   concurrent builders perturb each other's headline metrics badly enough to invalidate
   unpaired before/after measurements (road watched its ratio move 0.86 -> 1.11 with zero
   road.js changes, because sky.js landed an aerial-perspective change mid-round).
2. **Per-piece run-to-run render noise is 0.00. Paired atomic A/Bs are still not optional.**
   The old "+/-0.04" figure in this rule is SUPERSEDED and must not be quoted again. Post
   determinism fix, measured frozen-tree noise is **0.00 on every metric across all four
   presets**, n=3 each, every replicate printing an identical `_facademeas` line including the
   integer band-pixel count (`verdicts/wave-p/post-determinism.md`); the honest pixel-level
   caveat is `<=0.005%` of pixels at `<=9/255`. Paired A/B therefore costs 2 renders, not 8.
   **Keep paired A/B anyway.** Its real job was never the noise floor: every large mid-round
   swing previously written off as noise was CROSS-PIECE COUPLING, and that hazard is untouched
   by the seed fix. `boost-blur` was not one of the four presets measured, so render it twice
   until someone measures it.
3. **A metric that can be satisfied by aliasing, by inaudible signal, or by the wrong object
   is not a metric.** This failure has now happened four times: car glass matched p99 while
   reading as corduroy; boost's spectral sweep scored perfectly at an inaudible -50 dB; boost's
   plume was stretched to 6.5:1 to match a HUD graphic instead of the car; road exceeded the
   12.48 grain anchor at 13.38 using per-pixel aliasing. The model fix is a SCALE-PERSISTENCE
   ratio — measure at 1920 and at 960 and require the ratio to hold, which aliasing cannot fake.
   **If a number says we match but the image reads wrong, the number is the broken thing.**

   **WAVE O AMENDMENT — SCALE-PERSISTENCE IS NOT A COMPLETE GUARD. This is the project's own
   safeguard and it has now been beaten.** P only rejects PER-PIXEL aliasing. A **20 px coherent
   comb scores 1.35** and sails through. Boost moved P 0.57 -> 1.36 by trading 1 px noise for a
   low-frequency herringbone (NP=16 stations x 12 wedges/radian), and `_heromask` fx-vs-nofx
   shows hpRms **1.70 -> 14.74** — an 8.7x HF *increase* from a pass that is supposed to be a
   BLUR (ref 5.26). **Always pair P with an fx/nofx ratio (a blur must REDUCE HF) and with a
   crop.** A pass that manufactures structure is not filtering.
4. **Check every gain/amplitude term against the dynamic range of whatever consumes it.**
   Four Wave K gaps were the same bug class: a quantity pushed past the range its own
   downstream falloff can represent. Crash sparks at 2.8x additive clipped the first 63% of the
   authored `pow(v,2.2)` taper; car glass slope exceeded the pane's blur kernel; road's chip lens
   warped mirror UVs +/-6 texels per pixel with no matching mip; boost's box-mean accumulation
   averaged away the contrast it was supposed to smear. r8's glass-albedo>1.0 bug was the first.

   **Wave M confirms this is the dominant bug class in the project.** Five of the eight Wave M
   gaps are the same shape: audio's IGN_DEC (93 dB in 0.17 s), car's ungated metalness (1.0
   zeroes diffuse), damage's envMapIntensity 2.0 (drowns aoMap), road's fixed LOD bias (no
   distance term), boost's max-over-jitter (amplifies estimator variance). **Before writing any
   gain, ask what consumes it and what range that consumer can represent.**

Wave O damage-shot tool defect and the wave-O crash x boost cross-piece table: see STATE-HISTORY.md; all live constraints are folded into tools/STANDING-CONSTRAINTS.md.

### RULE 5 — NEW IN WAVE M. DO NOT TRUST A DOCSTRING. VERIFY THE CONSTANT.

The Wave M crash-cam critic found that the Wave L crash.js builder **rewrote the comments and
changed zero constants.** `crash.js:2118-2127` says "gains are now scaled so peak r sits just
above 1.0"; `:2131` still reads `r = 2.8`. `:2098` claims the streak scaler and the 2.6 m ceiling
came down; `:485/:988/:2104` are unchanged. `:196-209` describes a `VC` nose split in
`streakTexture` that **does not exist**. `:1259` says the panel fold scaler "now uses 1.5";
`:1269` still reads `6.4`. And `shots/crash-l1-sparks.png` (04:04) measures fill 4.32% against
the current 14.46% — **the builder had the fix working and reverted it before saving.**

Consequences, binding on every future wave:
- **Critics: never read a comment as evidence.** Grep the constant. The crash-cam critic caught
  this only because it probed the live scene and diffed against an intermediate screenshot.
- **Builders: your report is checked against `git diff`-equivalent constant values, not prose.**
  A comment claiming a change that the code does not make is the worst outcome available here —
  it costs the next full critic round to detect and it poisons the brief chain.
- This is why every builder must write `verdicts/wave-<letter>/<piece>.md` for its own wave with
  the BEFORE and AFTER literal values of every constant it touched, quoted with `file:line`.

### ONE STANDING CROSS-FILE ROUTE — honour it

The environment fix needs the real fog density, but `world.js:2749` historically read
`scene.fog.density`, a dead `0.001` placeholder hardcoded at `sky.js:1404` — a file the SKY
builder owns. The arranged route: sky exposes the true preset `d0` on `sky.fogParams[0]`;
world.js reads it READ-ONLY and never edits sky.js. Check `verdicts/wave-m/sky-lighting.md`
and `verdicts/wave-m/environment.md` for the symbol that actually exists now.

