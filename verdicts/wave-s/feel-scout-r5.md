# wave-s/feel-scout-r5 — STATIC audit of the user's post-`b72de30` hand edits

I am the round-5 FEEL SCOUT. **I ran no browser, no headless chromium, no playwright and no
`tools/*.mjs`.** A peer agent owns the machine for frame-time measurement. Everything below is
`git`, `grep` and `read` against HEAD (`a62b9c1`) and the diffs `f6e677b`, `f70ab83`, `5b170bb`.
**I made no edit to any file.** My only file is this verdict.

Scope of the diff I audited: `git diff b72de30..HEAD -- game/physics.js game/camera.js` =
`physics.js +239/-25`, `camera.js +6/-3`.

```progress-metrics
tap-kick free energy, algebraic: 0.0000 m/s created directly - the block never writes state.vLat or state.speed, only yawAccel (physics.js:1255-1256) CONSERVES
tap-kick indirect energy, discrete Euler: |v| grows by exactly sqrt(1+h^2 r^2)/substep = +1.20 %/s at yawRateMax 2.4 rad/s, h=1/240 - pre-existing, newly SATURATED by the chain UNMEASURED
sign invariant D-turns-right, traced main.js:1026 -> physics.js:902-903 -> :1415: PRESERVED; lean (physics.js:1428) untouched by the diff HOLDS
camera can still out-rotate the car only when sign(yawRate) != sign(-slip); user edit strictly INCREASED lag (yawLag 5.4 -> 3.02), steady lag at yawRateMax now 45.5 deg vs 25.5 before UNMEASURED
spinDamp is now PROVABLY INERT during any handbrake/linger: rAllow floor = handbrakeSlip*handbrakeAssist = 0.55*6.22 = 3.42 rad/s > yawRateMax 2.4 (physics.js:1390-1394) FINDING
rule-5 comment/constant drift found: 5 (physics.js:428, :401-403, :435-437, :446, :276-279) FINDING
the user's own validating tool tools/_hbtap-sharpness.mjs:38 measures UNSIGNED |yaw - yaw0| - the exact defect round 3 was written to kill FINDING
```

---

## 1. THE SIGN INVARIANT — **HOLDS.** Traced end to end at HEAD.

| step | file:line | value for `D` |
|---|---|---|
| input map | `game/main.js:1026` `steer: (A\|Left?1:0) - (D\|Right?1:0)` | `steer = -1` |
| input smoothing | `physics.js:829-830` `state.steer = damp(state.steer, clamp(steerIn,-1,1), TUNE.steerRate * (handbrake ? TUNE.handbrakeSteerGain : 1), h)` | `state.steer -> -1` |
| yaw-rate demand | `physics.js:902-903` `rTarget = state.steer * Math.min(rGrip, rGeo) * Math.sign(v \|\| 1) * (handbrake ? TUNE.handbrakeSteerGain : 1)` | `rTarget < 0` |
| servo | `physics.js:1383` `yawAccel += (yawRef - state.yawRate) * TUNE.stabilityAssist` | drives `yawRate < 0` |
| integration | `physics.js:1415` `state.yaw += state.yawRate * h` | `yaw` decreases |
| three.js convention | +Y yaw is CCW seen from above = LEFT | negative yaw = **RIGHT turn** ✅ |
| body lean | `physics.js:1428` `state.lean = damp(state.lean, clamp(-aLatBody / TUNE.leanRef, -1.2, 1.2), 7, h)` | right turn -> `aLatBody < 0` -> `lean > 0`, i.e. banks AWAY from the turn centre ✅ |

**The user's edits cannot have broken it, and I can say why structurally rather than by inspection
of the result.** The two new sign-carrying terms in the tap block both use the same
`Math.sign(state.steer || 1)` convention as the `want` expression that shipped at `b72de30`:

- `physics.js:1225` `const want = depth * clamp(steerAbs, 0.30, 1) * Math.sign(state.steer || 1);`
- `physics.js:1240-1242` `stackTurn = TUNE.handbrakeTapTurnRate * max(0, hbTapStack-1) * depthEnv
  * (1 - slipExcess) * clamp(steerAbs, 0.30, 1) * Math.sign(state.steer || 1)`

`handbrakeSteerGain` (`physics.js:298`, `1.94`) enters at `:830` and `:903` as a strictly positive
multiplier, so it is sign-neutral by construction. `minRadius` and `steerRate` are magnitudes.
`camera.js` changed only three positive scalars. **Nothing in the diff can flip a sign.**

One pre-existing asymmetry, **not** a regression, recorded so nobody re-derives it: `rTarget`
carries `Math.sign(v || 1)` for reverse; the handbrake `want`/`stackTurn` do not. In reverse the
e-brake command points the wrong way. That was already true at `b72de30`; the user's `stackTurn`
inherits the convention rather than introducing it.

---

## 2. FREE ENERGY IN THE TAP KICK — **IT CONSERVES. This is not `driftFlick` again.** Algebra below.

### 2a. The direct question: does the block touch the velocity vector? **No.**

I grepped every write to `state.vLat` and `state.speed` in the diff. In the whole
`f6e677b`+`f70ab83` addition there are **exactly two**, and both are inside `reset()`
(`physics.js:1443`). The tap block's entire output is:

```
physics.js:1255   yawAccel -= TUNE.driftYawAuthority * tyreMoment;
physics.js:1256   yawAccel += (rWant - state.yawRate) * gain;
```

`stackTurn`, `depthMul`, `boost`, `assist`, `rate`, `gain` and the `rWant` floor at `:1248-1249`
all feed `rWant`, and `rWant` reaches the world only through `yawAccel`, which reaches the world
only through `physics.js:1398`:

```
state.yawRate = clamp(state.yawRate + yawAccel * h, -TUNE.yawRateMax, TUNE.yawRateMax);
```

**A yaw torque is not a velocity injection.** Round 3's `driftFlick` defect was
`state.vLat -= dSign * TUNE.driftFlick * dCounter * gv` — a direct write to the lateral velocity
with no compensating longitudinal term, so `hypot(speed, vLat)` rose by construction. The tap kick
has no analogue. **This is the correct shape of change and the user got it right**, and the comment
at `physics.js:1205-1206` states the reason explicitly ("No additive rWant kick and no direct
yawRate write").

### 2b. The indirect question: does the yaw rate leak into ground speed? **To first order, no. Exactly, `+O(h²r²)`.**

`yawRate` couples into the velocity through the rotating-frame transport pair:

```
physics.js:1030   let aLong = aTyre + state.yawRate * state.vLat;
physics.js:1396   state.speed = v + aLong * h;
physics.js:1397   state.vLat += (aLatBody - aResist * dirS - state.yawRate * v) * h;
```

Isolating only the `r`-terms (`r = state.yawRate`), the update is

```
(v, vLat)  ->  (v + r·vLat·h,  vLat - r·v·h)
```

which is `I + h·r·J` with `J = [[0,1],[-1,0]]` — the antisymmetric rotation generator. Therefore

```
|v'|² = (v + r vLat h)² + (vLat - r v h)²
      = v² + 2 r v vLat h + r² vLat² h² + vLat² - 2 r v vLat h + r² v² h²
      = (v² + vLat²)(1 + r² h²)
```

The cross terms cancel **exactly**. So:

- **Continuous time: `hypot(speed, vLat)` is conserved by the yaw coupling, algebraically.** ✅
- **Forward Euler: `|v|` is multiplied by `sqrt(1 + r²h²)` per substep.** With `SUBSTEP = 1/240`
  (`physics.js:627`) and `r` at `TUNE.yawRateMax = 2.4` (`physics.js:464`): `rh = 0.01`, so the
  per-substep factor is `1 + 5.0e-5` and one full second of saturated yaw multiplies ground speed by
  `1.0120` — **+1.20 %/s, i.e. +2.4 km/h per second at 200 km/h.**

**VERDICT ON ITEM 2: the tap kick creates no free energy of `driftFlick`'s kind, and it is
structurally incapable of doing so.** What it does do is drive a **pre-existing** integrator
artefact to its maximum for the first time. `handbrakeTapTurnRate 0.85` × 4 stack levels
(`physics.js:438`) is a demand of **3.40 rad/s**, and the floor at `physics.js:1248`
(`if (stackTurn > 0) rWant = Math.max(rWant, stackTurn)`) forbids the servo from asking for less.
`3.40 > yawRateMax 2.4`, so a level-5 chain **pins `yawRate` at the clamp** for as long as the
command is live (up to 1.94 s of linger — see §4). Nothing before this commit could hold the yaw
rate at its cap for seconds. The artefact is second-order and will almost certainly be swamped by
scrub and drag at 50 deg of slip, but it is now on the table and it is measurable in one line.
**Do not treat this as a defect until it is measured** (measurement plan §7, M2) — it is a disclosed
exposure, not a repeat of round 3.

---

## 3. THE CAMERA — **it can still out-rotate the car, under one condition, and the user's edit made that condition STRICTLY LESS likely.**

Current constants, quoted at HEAD:

| `file:line` | constant | BEFORE (`b72de30`) | AFTER (HEAD) | changed by |
|---|---|---|---|---|
| `camera.js:130` | `slipAim: 0.32` | 0.32 | **0.32** (unchanged) | — |
| `camera.js:147` | `roll: 0.55` | 0.55 | **0.55** (unchanged) | — |
| `camera.js:149` | `yawLag` | `5.4` | **`3.02`** | `f6e677b` |
| `camera.js:150` | `slipSwing: 2.1` | 2.1 | **2.1** (unchanged) | — |
| `camera.js:152` | `steerLead` | `0.26` | **`0.146`** | `f6e677b` |
| `camera.js:173` | `AXIS.lat` | `1.65` | **`0.924`** | `f6e677b` |

The relationship the original defect lived in is at `camera.js:343-347`:

```
if (first) camYaw = s.yaw - slip * FRAME.slipAim;
else {
  const wanted = s.yaw - slip * FRAME.slipAim;
  const lagK = cfg.yawLag * (1 + speedN * 0.55);
  camYaw += angDelta(camYaw, wanted) * (1 - Math.exp(-lagK * dt));
}
```

**The round-2 sign fix is intact.** The term is `- slip * slipAim`, so the rig target sits between
the nose and the direction of travel, on the travel side (`camera.js:324-342` documents this at
length and it matches the code). The aim point at `camera.js:486-487` adds
`steer * cfg.steerLead * (...) + slip * 0.18` — that is the *look* target, not the rig azimuth, and
`steerLead` fell 0.26 -> 0.146, so it leads less.

**When can the camera still out-turn the car?** `wanted = yaw - slip*0.32`. Whenever
`sign(yawRate)` and `sign(-slip)` disagree — i.e. the car is rotating one way while the slide
points the other — `wanted` sits **ahead of** `yaw` in the direction of rotation and the rig can
lead. That is a gather/countersteer/direction-reversal transient, not a steady corner. It is the
same structural window the round-3 critic measured empty (`rig leads the car in 0 of 228 samples`,
`verdicts/wave-s/handling-r3-critic.md` §5) — **but that was measured at `yawLag 5.4`, before the
alternating tap chain existed.** A slower rig is *less* likely to lead, so the user's edit moves
this in the safe direction. **I do not expect a lead defect; I expect the opposite defect.**

**The opposite defect, which is the real camera risk of these edits and has never been measured.**
For a target rotating at constant `r`, an exponential chaser settles at a steady lag of `r / lagK`.
With `lagK = yawLag * (1 + speedN*0.55)`:

| condition | `lagK` | steady lag at `r = yawRateMax = 2.4` |
|---|---|---|
| BEFORE, low speed (`speedN`=0) | 5.40 | 0.444 rad = **25.5 deg** |
| **AFTER**, low speed | **3.02** | 0.795 rad = **45.5 deg** |
| BEFORE, `vMax` (`speedN`=1) | 8.37 | 0.287 rad = **16.4 deg** |
| **AFTER**, `vMax` | **4.68** | 0.513 rad = **29.4 deg** |

Add `slipAim` (18.3 deg at full slip, per the comment at `camera.js:336`) and a level-5 tap chain
can put the car **60+ deg** off the rig's forward axis. That is a legitimate feel choice by the
person driving it and I am **not** recommending it be reverted. It is an unmeasured quantity that a
live critic must put a number on, because it is the difference between "the car rotates readably
inside the frame" and "the car leaves the frame during the mechanic the same commits added".

**What `docs/BURNOUT-HANDLING.md` actually establishes about the chase camera: NOTHING numeric.**
§5 "WHAT BOOST DOES TO THE CAMERA" is `NOT FOUND` in both directions — no published FOV/pull-back/
shake figure exists, and the document's own attempt to measure one (tail-light separation,
141.4 px vs 151.9 px) is **retracted by its own author** with three named confounds (speed not
controlled, a collision in the boosting frame, a contaminated red mask spanning 99 px vs 21 px).
§8.12 explicitly routes camera numbers out of the headless harness. §7's summary table lists
"Boost camera FOV / pull-back / shake" as `NOT FOUND`. **Therefore no camera constant in this file
can be scored HIT or MISS against the research.** `STATE.md:152-157` lists the scorable set and it
contains no camera entry. `camera.js:338-342` already says this correctly: what is asserted is the
**ordering** (rig lags toward travel, never leads), checked by a tool, not a matched number. That
comment is honest and I confirm it. The ordering is the only camera claim anyone may score.

---

## 4. CONSTANT INVENTORY — every constant the user's commits introduced or changed

`docs/BURNOUT-HANDLING.md` sourcing column: `SOURCED` = the doc gives a number for it;
`HAND-TUNED` = no number in the doc, the user set it by driving. **Hand-tuned by the user is
legitimate — the user overrules the documents and I recommend reverting nothing.**

### `game/physics.js` — changed constants

| `file:line` | constant | BEFORE (`b72de30`) | AFTER (HEAD) | source | commit |
|---|---|---|---|---|---|
| `:287` | `minRadius` | `11.5` | **`7.57`** | HAND-TUNED (see note) | `f6e677b`+ |
| `:295` | `steerRate` | `10` | **`24.29`** | HAND-TUNED — input smoothing, no doc figure | `f6e677b`+ |
| `:411` | `handbrakeAssist` | `1.60` | **`6.22`** | HAND-TUNED | `f6e677b`+ |
| `:412` | `handbrakeRate` | `0.75` | **`3.11`** | HAND-TUNED | `f6e677b`+ |
| `:413` | `handbrakeGain` | `9.0` | **`17.50`** | HAND-TUNED | `f6e677b`+ |
| `:157` | `boostEarnDanger` | `0` | **`0.045`** | **CONTRADICTS the doc** (see note) | `5b170bb` |
| `:409` | `handbrakeSlip` | `0.55` | `0.55` **(unchanged literal, but see :432)** | SOURCED (`32-35 deg measured in play`) | — |

Note on `minRadius`: it only binds where `rGeo < rGrip`, i.e. at low speed. Ratio
`sqrt(11.5/7.57) = 1.233`, so the peak yaw rate rises **~23%** (the comment's measured `62.6 deg/s
at 45 km/h` becomes roughly **77 deg/s at ~36 km/h**) and the crossover speed falls ~19%. **At
40.2 m/s and at `vMax` the grip branch still binds, so the doc's one calibrated anchor and the
`vMax` figure are untouched by this change.** Straight-line yaw (`< 0.2 deg/s`, the scorable
target) is untouched — no term here fires at `steer = 0`.

Note on `boostEarnDanger`: `docs/BURNOUT-HANDLING.md` §9.4 is unambiguous — *"Burnout has no
passive time-based refill at all"* — and round 2 zeroed both passive terms for that reason, with
round 3 re-establishing the kill (`0.0000 over a kilometre of held W with the road emptied`). The
user has partially reinstated one, **gated on `input.oncoming`** (`physics.js:1620-1622`, wired at
`main.js:1030` from `traffic.heroOncoming`). Oncoming-lane driving IS a Paradise earn
(`docs/BURNOUT-HANDLING.md` §5, "earned by driving dangerously ... `NEAR MISS` / `TRAFFIC CHECK`"),
so this is defensible in kind. **It is unmeasured in rate.** At `boostEarnDanger 0.045` and
`danger = 1`, sustained oncoming driving fills a bar in **22.2 s**. Round 2's rejected timer filled
one in 28.6 s. A live critic must establish that the gate really is exclusive, because if
`heroOncoming` latches, round 2's defect is back in a new place.

### `game/physics.js` — constants INTRODUCED (all `HAND-TUNED`; none has a source in the doc)

| `file:line` | constant | value | note |
|---|---|---|---|
| `:154` | `earnChainWindow` | `3.0` | HUD/economy, not handling |
| `:155` | `earnChainMax` | `4` | x4 cap; doc has no multiplier concept |
| `:156` | `earnChunk` | `0.02` | popup granularity only |
| `:298` | `handbrakeSteerGain` | `1.94` | multiplies `steerRate` (`:830`) **and `rTarget` (`:903`)** |
| `:420` | `handbrakeTapMinSteer` | `0.28` | arm threshold |
| `:421` | `handbrakeTapMinSpeed` | `6` | m/s arm threshold |
| `:422` | `handbrakeTapDecay` | `0.34` | s |
| `:423` | `handbrakeTapRise` | `0.08` | s |
| `:424` | `handbrakeTapBoost` | `1.40` | assist/rate multiplier at full kick |
| `:425` | `handbrakeTapWindow` | `0.25` | s, tap-vs-hold discriminator |
| `:426` | `handbrakeTapLinger` | `0.36` | s base |
| `:429` | `handbrakeTapChainWindow` | `0.70` | s |
| `:430` | `handbrakeTapStackStep` | `0.55` | +55%/level |
| `:431` | `handbrakeTapStackMax` | `5` | |
| `:432` | `handbrakeTapDepthStep` | `0.15` | **deepens `handbrakeSlip`, the one SOURCED handling constant here** |
| `:435` | `handbrakeTapDepthMax` | `1.80` | **DEAD — unreachable, see §5.3** |
| `:438` | `handbrakeTapTurnRate` | `0.85` | rad/s per level; 4 levels = 3.40 rad/s vs `yawRateMax 2.4` |
| `:446` | `handbrakeTapLingerStep` | `1.10` | +110%/level; max linger **1.944 s** |

`state` fields added: `boostDenied` (`:683`), `earnFeed` (`:684`), `earnMult` (`:685`). Module
locals added: `boostPrev`, `earnChainT`, `driftEarnAcc`, `dangerEarnAcc` (`:691-694`), `hbPrev`,
`hbPressT`, `hbCmd`, `hbTapKick`, `hbTapKickT`, `hbTapStack`, `hbTapChainT` (`:702-708`). All are
reset in `reset()` (`:1439-1448`) — I checked; nothing leaks across a reset.

### `game/camera.js` — see the table in §3. All three changed constants are `HAND-TUNED` and **there is no camera number in `docs/BURNOUT-HANDLING.md` to score any of them against.**

---

## 5. RULE 5 — COMMENT / CONSTANT DRIFT. **Five hits. This is the audit's largest finding by count.**

### 5.1 `physics.js:427-428` — the comment forbids the mechanism the code now has

> `// Chain: re-taps escalate stack while kick/linger/window are open. Authority is assist/rate`
> `// only — no additive rKick and no yawRate impulse (both read as camera shake).`

`physics.js:1240-1243` adds `stackTurn` — an **additive** yaw-rate demand — directly into `rWant`,
and `physics.js:1248-1249` **floors** `rWant` at it. "Authority is assist/rate only" is false at
HEAD. Provenance: the comment landed in `f6e677b`, `stackTurn` in `f70ab83`, and the second commit
did not update the first commit's comment. The later comment at `:1230-1234` describes `stackTurn`
correctly, so the file contradicts itself. **This is the exact shape of the defect that cost round 3
a round.**

### 5.2 `physics.js:401-403` — "the DEPTH is not touched" is false

> `// SHARPNESS ... The DEPTH is not the problem and is not touched: 0.55 rad = 31.5 deg matches`
> `// the 32-35 deg measured in real play, and deepening it is what produced the 78 deg flat spin`
> `// documented above.`

`handbrakeTapDepthStep` (`:432`) multiplies exactly that depth: `physics.js:1222-1224`,
`depth = TUNE.handbrakeSlip * (handbrake ? 1 : hbCmd) * depthMul`. At stack 5 with the command
held, `depthMul = 1 + 4*0.15 = 1.60`, so the commanded angle is `0.55 * 1.60 = 0.88 rad = 50.4 deg`
— **not 31.5 deg, and outside the 32-35 deg the doc measures**. `handbrakeSlip` is the only
handling constant in this block with a real source, and the depth stack takes it out of its own
sourced band. The user is entitled to that choice; the comment must stop claiming otherwise.

### 5.3 `physics.js:435-437` — the arithmetic uses a number the code does not have, and annotates a dead cap

> `handbrakeTapDepthMax: 1.80,    // cap on the stack depth multiplier: 0.55 * 1.45 = 0.80 rad`
> `                               // (~46 deg) commanded at full lock, still under the rate bound`
> `                               // and yawRateMax guards below`

Three errors in three lines. (a) The multiplier in the arithmetic is `1.45`; the constant is
`1.80`. (b) The real reachable maximum is `min(1.80, 1 + 4*0.15) = 1.60`, so **the cap at 1.80 can
never bind — it is a dead constant** and any future critic kill-controlling it will measure it
inert and lose time to that, exactly as the round-3 critic lost ten minutes to `driftRefFloor`
(`verdicts/wave-s/handling-r3-critic.md` §7 finding 6). (c) The stated result, `0.80 rad (~46 deg)`,
is wrong on both readings: the cap value gives `0.99 rad = 56.7 deg` and the reachable value gives
`0.88 rad = 50.4 deg`.

### 5.4 `physics.js:446` — the percentage contradicts the literal on the same line

> `handbrakeTapLingerStep: 1.10,  // +45% linger per stack level past the first`

`1.10` is **+110%**, not +45%. `physics.js:1171-1172` computes
`linger = 0.36 * (1 + max(0, stack-1) * 1.10)`, so a level-5 chain lingers **1.944 s**, not the
`0.36 * (1 + 4*0.45) = 1.008 s` the comment implies. The comment understates the mechanic by 2x,
and 1.944 s is long enough to matter to §6 below.

### 5.5 `physics.js:276-279` — a `MEASURED` block that no longer describes the code

> `// ... MEASURED (tools/handling-measure.mjs test 3 ...) the curve peaks at 62.6 deg/s at 45 km/h`
> `// on an 11.4 m radius, falls monotonically above that, and reads 33.5 deg/s at the research's`
> `// one calibrated 40.2 m/s anchor and 27.8 deg/s at vMax`

Measured at `minRadius = 11.5`. At `7.57` the peak moves to roughly **77 deg/s at ~36 km/h**. The
40.2 m/s and `vMax` figures survive (grip-limited there — see §4), which is what makes this
insidious: two thirds of the sentence is still true. `:287`'s own trailing comment ("was 11.5
before the sharpness passes") is honest; the block above it is stale.

### Not a hit, recorded for completeness

- `physics.js:1207` `// stackMul: 1 / 1.55 / 2.1 / 2.65 / 3.2 at taps 1..5` — **correct**
  (`1 + n*0.55`). ✅
- `physics.js:296-297` `handbrakeSteerGain` "user stack: 1.20 -> 1.62 -> 1.94" — **arithmetically
  consistent** (`1.62 * 1.2 = 1.944`). ✅
- `physics.js:389-408` still narrates `handbrakeAssist 1.60 -> 3.20` and `handbrakeRate 0.75 ->
  1.60` in prose, but `:410` immediately gives the real stack ending at `6.22/3.11/17.50`. A reader
  reaching `:410` is not misled. Borderline; I am not scoring it.
- `physics.js:1118-1131` — the round-3 `driftFlick` comment corrected at `1d53042` still reads
  `6.4 of 14.9 deg`. **Those figures were measured at `b72de30` and the user's commits changed the
  drift path, so they are now of unknown accuracy.** Not a rule-5 hit (nobody made them false on
  purpose) but a live critic should re-run the kill-control before quoting them again.
- `main.js:1019-1020` says physics "integrates `yaw += steer * turnRate * dt`" at "physics.js:141".
  That has not been true for several rounds (`physics.js:1415` integrates `yaw += yawRate * h`). Not
  my file and not the user's edit; routed, low priority. The **conclusion** the comment draws is
  still correct and is the invariant §1 verifies.

---

## 6. THE TAP CHAIN vs THE THREE MECHANISMS ROUND 3 PASSED ON

### 6.1 The drift servo's `rTarget`-not-`rHold` reference — **BYPASSED, for up to 1.94 s per tap.**

The branch structure at HEAD:

```
physics.js:1198   if (handbrake || hbCmd > 0.02) {          <- tap/hold/linger branch
physics.js:1257   } else if (state.drifting) {              <- the round-3 drift servo
physics.js:1382   } else {
```

At `b72de30` the first arm read `if (handbrake) {`. The user added `|| hbCmd > 0.02`, and `hbCmd`
decays at `h / linger` with `linger` up to `0.36 * (1 + 4*1.10) = 1.944 s` (`physics.js:1171-1173`).
**So a single deep-chain tap now suppresses the `else if (state.drifting)` arm — which contains
`driftRefFloor`, `floorFade`, `refSustain` and `gather`, the entire mechanism round 3 passed on —
for nearly two seconds after Space comes up.** It is a bypass, not a double-count: the two arms are
mutually exclusive and only one runs.

This does **not** touch round 3's headline result. That result was **brake + lock**
(`verdicts/wave-s/handling-r3-critic.md` §3), and the brake path never enters this branch. What is
at risk is round 3's §5 re-check of round 2's **three drift orderings** (2.22 s centred / 2.68 s
tapped / 0.78 s held) — those were measured off a brake-tap entry with Space untouched, so they are
probably intact, but any manoeuvre that mixes Space with a drift now runs a different servo than
the one that was scored. **Measure it (M4). Do not assume either way.**

### 6.2 `entering` / `proRotation` cancelling the tyre moment — **NOT touched, and it never applied here.**

`physics.js:1255` `yawAccel -= TUNE.driftYawAuthority * tyreMoment;` in the handbrake arm is
**unconditional**, and it was unconditional at `b72de30` too (`git show b72de30:game/physics.js`
confirms; the diff does not touch this line). The `proRotation` gate and the
`(1 - gather) * (entering ? 0 : 1)` factor live only in the drift arm at `physics.js:1380`. So the
user's edit neither bypasses nor double-counts round 3's item-2 mechanism — it is in a branch the
tap block does not enter.

### 6.3 The norm-preserving flick — **not double-counted on a same-direction chain; co-fires on an alternating one.**

`physics.js:1132-1138` is gated on `state.drifting && |slipNow| > satRear*0.5` and paid on
`dCounter = max(0, cPos - counterPrev)` where `counter = clamp(-dSign * state.steer, -1, 1)`
(`physics.js:1070, 1082-1083`). During a **same-direction** tap chain the player holds lock into the
slide, so `counter < 0`, `cPos = 0`, `dCounter = 0` and **the flick does not fire**. On an
**alternating** chain (the Paradise "tap left, tap right" the doc describes) both fire, but they are
different quantities — the flick rotates the velocity vector once per lock application, `stackTurn`
adds a sustained yaw demand — so it is a co-fire to measure, not an obvious double-count. Note the
flick block runs *before* the tap block in the substep (`:1132` vs `:1198`), so within a substep the
flick sees last substep's `stackTurn` result.

### 6.4 THE FINDING NOBODY ASKED FOR: **`spinDamp` is now provably inert whenever the e-brake command is live.**

`physics.js:1390-1394`:

```
const rAllow = state.drifting || handbrake || hbCmd > 0.02
  ? Math.max(Math.abs(rTarget), Math.abs(rHold) + TUNE.handbrakeSlip * TUNE.handbrakeAssist)
  : Math.abs(rTarget);
const excess = Math.abs(state.yawRate) - rAllow;
if (excess > 0) yawAccel -= Math.sign(state.yawRate) * excess * TUNE.spinDamp;
```

`handbrakeAssist` is **reused here as a rate**, and the user raised it `1.60 -> 6.22`. So the floor
term went `0.55 * 1.60 = 0.880 rad/s` -> **`0.55 * 6.22 = 3.421 rad/s`**. `state.yawRate` is clamped
at `TUNE.yawRateMax = 2.4` (`physics.js:464, 1398`). **`3.421 > 2.4`, therefore `excess` can never
be positive while `state.drifting || handbrake || hbCmd > 0.02`, therefore the over-rotation damper
is dead code in every one of those states.** Before the user's edit the floor was `|rHold| + 0.88`
and `spinDamp` could still bite.

This is a **side effect the user cannot have intended**, because it comes from a constant reused for
a second purpose in a distant expression. It is also precisely permanent rule 4 ("check every gain
against the dynamic range of whatever consumes it"): `handbrakeAssist` is consumed here as a rate
that is compared against a 2.4 rad/s clamp. And it partly falsifies `physics.js:436-437`'s claim
that the depth cap is "still under the rate bound and **yawRateMax guards** below" — `yawRateMax`
itself still clamps, but the `spinDamp` guard beside it does not. **I recommend no revert** (the
user owns these numbers). I recommend a live critic **measure** whether the anti-pirouette behaviour
that round 2 and round 3 both verified still exists (M5).

---

## 7. THE MEASUREMENT PLAN a live critic must run to score HEAD's feel

**Binding preamble for whoever runs this.** Every directional quantity below is **SIGNED**.
`main.js:1026` maps LEFT to `+1`, so `KeyD` is `steer = -1` and a correct right-hand turn is a
**negative** `yaw` delta; fold a `WANT = -1` into the reduction the way `tools/_hr3c-live.mjs` does
(its header, lines 9-12, states the convention). **Report the signed heading AND the worst
wrong-way yaw rate as two separate numbers, always.**

**Derive from `tools/_hr3c-live.mjs`.** It is the right base: it serves `game/` over a local http
server, drives the real page through `main.js`'s own `KeyboardEvent` listeners, samples in an in-page
rAF loop (so a 0.15 s tap really is 0.15 s), prints `ctx.renderSize()` verbatim, collects console and
page errors, and its heading is already signed. Its §1 (turn-in) is the manoeuvre skeleton; its
`play(script, ms)` / `reset(kmh, boost)` helpers (`tools/_hr3c-live.mjs:81, 86`) are the API to
reuse. **Take no frame-time number of any kind** — that belongs to the perf critic and this wave's
concurrency rule forbids it.

**DO NOT reuse `tools/_hbtap-sharpness.mjs` as a scoring instrument.** Read it, then discard its
metric. `tools/_hbtap-sharpness.mjs:38` returns `turned: Math.abs(p.state.yaw - yaw0) * DEG`, and
line 49 asserts `over270` off that absolute value. **This is `|yaw - yaw0|` — the exact instrument
defect round 3 named as its biggest find and that `STATE.md:389-394` makes a permanent rule.** A car
that pirouettes 280 deg *away* from the corner scores identically to one that carves 280 deg into
it, and the tool's own `PASS` line cannot tell them apart. Its manoeuvre generator (`run(taps, kmh)`,
0.15 s press / 0.20 s gap inside the 0.70 s chain window) is sound and worth lifting; its metric is
not. It is also headless, so it never exercises `camera.js` at all.

| # | manoeuvre | signed quantities to log | why |
|---|---|---|---|
| **M1** | 1, 2, 3, 5 taps of Space at 0.15 s press / 0.20 s gap, `steer = -1` (`KeyD`) held throughout, `throttle = 1`, entered at 80 / 130 / 200 km/h | **signed** `yaw - yaw0` at 1 s / 2 s / 4 s; **worst wrong-way yaw rate** in each window; peak **signed** `slipAngle`; `|state.steer|` at each tap edge | the headline claim ("5-6 taps past 270 deg") re-derived with the sign kept, on the live page, at three speeds instead of one |
| **M2** | M1's 5-tap case, plus a control with `handbrakeTapTurnRate = 0` | `state.ground` (`= hypot(speed, vLat)`, `physics.js:1652`) sampled every frame; **max single-frame `d(ground)`**; total `ground` gained while `|yawRate| > 2.3`; seconds spent with `|yawRate| >= 2.399` | **the §2b exposure.** Predicts +1.20 %/s of ground speed while the clamp is saturated. `state.ground` is the speedometer AND the engine note (`da65fcf`), so a positive result is visible and audible, exactly as round 3's was |
| **M3** | M1 repeated with `KeyA` (`steer = +1`) | everything in M1, sign flipped | the sign invariant under the NEW mechanic. Round 3 verified it from world matrices on ordinary cornering only |
| **M4** | brake-tap drift entry with **Space never pressed** vs the same entry with one 0.15 s Space tap 0.5 s in; hands-off, tapped-countersteer and held-countersteer orderings on each | drift duration to half-peak AND to the 10 deg bar, for all six cells | **§6.1.** Round 3's three orderings (2.22 / 2.68 / 0.78 s) are the win most at risk, because `hbCmd`'s 1.94 s linger now suppresses the servo that produces them |
| **M5** | Space **held** (not tapped) at full lock for 3 s at 80 / 130 / 200 / 250 km/h; then a 5-tap mash at each | peak **signed** `slipAngle`; **signed** `yawRate` trace; `speed` kept as a fraction of entry speed at 1 / 2 / 3 s | **§6.4.** `spinDamp` is algebraically inert in these states now. Round 2 and round 3 both verified "monotone in hold time and never accelerates you"; re-derive both, and check the mash cannot pirouette |
| **M6** | M1's 5-tap chain, reading the **camera**, not physics | per frame: `angDelta(camYaw, s.yaw)` **signed**; `angDelta(camYaw, s.yaw - slip*0.32)` **signed**; max of each; **count of samples where the rig LEADS** (round 3 got 0 of 228); the car's screen-space bounding box, and whether it leaves the viewport | **§3.** `yawLag 5.4 -> 3.02` predicts steady lag 25.5 -> 45.5 deg at the yaw clamp, plus up to 18.3 deg of `slipAim`. Only a live run can say whether that reads as drama or as losing the car |
| **M7** | 1 km of held `W` with `traffic.setPool(0)`, then with the shipped `POOL = 24`, then `setPool(0)` again — the round-3 A/B/A, unmodified in shape | bar delta per km; event count by type; **separately**, a run held in the oncoming lane and one held in-lane, same distance | **`boostEarnDanger 0 -> 0.045`.** Round 3 established `0.0000` per km with the road emptied. If the empty-road oncoming run now earns, or if `traffic.heroOncoming` latches, round 2's rejected timer is back through a new door. Predicted full bar in 22.2 s of sustained oncoming |
| **M8** | straight line, `steer = 0`: 1 s of `W`; 1 s of `S`; 1 s of Space; 1 s of Space+`S` | **signed** yaw swept; peak **signed** yaw rate | the one scorable research target that these edits could plausibly break (`< 0.2 deg/s`, `docs/BURNOUT-HANDLING.md` §3 / §7, and `STATE.md:152-157` permits scoring it). `handbrakeSteerGain` multiplies `rTarget` at `physics.js:903` and `rTarget ∝ state.steer`, so it should be exactly 0 — verify rather than assume |
| **M9** | full lock, speed held, at 10 / 20 / 30 / 40.2 / 50 / 60 / 70 / 78 m/s, `steer = -1` | **signed** yaw rate, deg/s, and turn radius `v / yawRate_rad`, at each | `minRadius 11.5 -> 7.57` moved the low-speed peak. Print the new peak and the speed it sits at, and confirm the 40.2 m/s and `vMax` figures are unmoved as §4 predicts. This also replaces the stale comment at `physics.js:276-279` with a real number |

**Kill-controls the critic must run before attributing anything** (permanent rule 6). Patch a
**copy** of `physics.js` on disk and import that — `TUNE` mutation after import does not reach the
module-scope constants, per `verdicts/wave-s/handling-r3-critic.md`'s own note:

1. `handbrakeTapTurnRate -> 0` (kills `stackTurn` and its floor). Attributes M1's heading.
2. Delete the `rWant` floor at `physics.js:1248-1249` **only**, keeping `stackTurn`. Separates the
   floor from the demand — the comment claims the floor is worth "half the heading the taps had
   earned"; that is an unverified builder claim in a user commit.
3. `handbrakeTapDepthStep -> 0`. Attributes M1's peak slip.
4. Revert `hbCmd > 0.02` out of `physics.js:1198` (leaving `if (handbrake)`). Attributes M4.
5. Restore the `rAllow` floor to `0.55 * 1.60` at `physics.js:1391`. Attributes M5 / re-arms
   `spinDamp`.
6. `handbrakeTapDepthMax 1.80 -> 1.60 -> 1.40`. **1.80 and 1.60 must measure identical** (§5.3
   predicts the cap is dead); 1.40 must bite. If 1.80 and 1.60 differ, my §5.3 arithmetic is wrong
   and I want to be told.
7. `camera.js` `yawLag 3.02 -> 5.4` and `AXIS.lat 0.924 -> 1.65`, separately, for M6.

**Reporting contract.** Quote `ctx.renderSize()` verbatim beside every live figure even though none
of these is a frame-time number. State the tick rate (`SUBSTEP = 1/240`, `physics.js:627`) beside
every headless figure. State plainly that you ran alone or concurrently. And per this project's own
history: if a number says the chain works but the car reads wrong on screen, **the number is the
broken thing**.

---

## 8. WHAT I DID NOT DO

- No browser, no chromium, no playwright, no `tools/*.mjs` execution of any kind. Every number in
  this file is either quoted from a source file, quoted from `verdicts/wave-s/handling-r3-critic.md`,
  or derived by hand from constants I read. **Not one is a measurement of mine.**
- No edit to any file. `git status` for `game/` is clean of me.
- I did not score any camera constant against `docs/BURNOUT-HANDLING.md`, because that document
  marks every chase-camera figure `NOT FOUND` and retracts its own attempt at one.
- I did not recommend reverting a single user constant. The user drives the game and overrules the
  documents. Everything above is either an inventory entry, a comment correction, or a manoeuvre for
  someone with a GPU.
