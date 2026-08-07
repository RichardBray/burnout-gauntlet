# wave-s/feel-r5 — the round-5 FEEL BUILDER

I own `game/physics.js` and `game/camera.js`. **I took no frame-time number of any kind, not even a
smoke test** — frame time this round belongs to another agent and I ran CONCURRENTLY with peers.
Everything below is a signed heading, a course over ground, a yaw rate, a slip angle, a ground speed
or a drift duration, none of which is contended. I edited **`game/physics.js` only**;
`game/camera.js` is byte-identical to HEAD (`git diff -- game/camera.js` is empty).

**THE USER'S TUNING IS NOT UNDER REVIEW AND I MOVED NONE OF IT.** The complete non-comment diff of
`game/physics.js` is four lines, quoted verbatim in §1. `minRadius 7.57`, `steerRate 24.29`,
`handbrakeSteerGain 1.94`, `handbrakeAssist 6.22`, `handbrakeRate 3.11`, `handbrakeGain 17.50`, the
whole `handbrakeTap*` block including `handbrakeTapDepthMax 1.80` and `handbrakeTapLingerStep 1.10`,
`boostEarnDanger 0.045` and all three `camera.js` values are at HEAD's literal in my tree.

```progress-metrics
spinDamp while the e-brake command is live, LIVE read-out of substep(): fired 0 of 976 substeps, max excess -1.062 rad/s (floor 3.421 > yawRateMax 2.4) INERT -> now fires 111-156 substeps a run, impulse 1.52-3.83 rad/s FIXED
cost of the fix to the user's tap chain, deterministic 120 Hz: 5 taps @130 km/h +210.2 -> +208.9 deg signed heading (-0.6%), peak slip 64.89 -> 64.90 deg, speed kept identical
what the fix buys, same harness + kill-control: held brake + full lock @130 km/h peak slip 37.16 -> 34.52 deg; with spinDamp ALSO set to 0 it reads 37.22, i.e. the catch is the damper
round 3's three drift orderings at HEAD, LIVE: 1.87 / 2.05 / 0.65 s (round 3: 2.22 / 2.68 / 0.78) - hands-off < tapped and held < hands-off BOTH HOLD, and removing `|| hbCmd > 0.02` moves them 0.00-0.01 s REFUTED
the user's "5-6 taps past 270 deg" re-scored SIGNED: +300.3 and +346.9 deg with the course over ground tracking the nose at 99% / 97% - a CARVE, not a pirouette. CLAIM SURVIVES at 100 km/h, does NOT generalise: 5 taps reads +208.9 at 130 km/h and +143.9 at 200
Euler transport-pair artefact, metered at the line over a full level-5 chain: 0.2344 m/s created @130 km/h, 0.3849 @200, against ordinary cornering's 0.1688 and driftFlick's 6.2173 - NEGLIGIBLE, closed with the number, integration NOT changed
rule-5 comment/constant drifts found by the scout: 5 of 5 verified against the code and corrected, plus 1 more the scout missed (physics.js:1205 "no additive rWant kick")
yaw-rate curve RE-MEASURED under minRadius 7.57: peak 76.8 deg/s at 36 km/h on a 7.5 m radius (was 62.6 at 45 on 11.4), 33.5 at the 40.2 m/s anchor UNMOVED, falloff 0.44 -> 0.36
```

---

## 0. MY FILES, AND HOW EACH NUMBER WAS TAKEN

| file | what it is |
|---|---|
| `tools/_feelr5.mjs` | **LIVE.** Derived from `tools/_hr3c-live.mjs` (left untouched). Real page, real `main.js` key listeners, in-page rAF sampler. Its server PATCHES `physics.js` on the way to the browser, which is the only honest way to read `excess`/`rAllow` out of `substep()` and to kill-control a module-scope constant. Log: `verdicts/wave-s/feel-r5-live*.txt` |
| `tools/_feelr5-kill.mjs` | **DETERMINISTIC.** House technique from `_hr3c.mjs`: patch a COPY of `physics.js` on disk and import it. 120 Hz, bit-identical across runs. Log: `verdicts/wave-s/feel-r5-kill*.txt` |
| `tools/_hbtap-signed.mjs` | the SIGNED replacement for the user's `_hbtap-sharpness.mjs` metric (§4). `_hbtap-sharpness.mjs` itself is untouched and still passes |

Render size for every live figure, verbatim from `ctx.renderSize()`:
`{"w":1280,"h":720,"cssW":1280,"cssH":720,"internalW":1280,"internalH":720,"maxInternal":[1280,720],"cap":720,"pixelRatio":1,"devicePixelRatio":1}`.
Zero console and zero page errors across every live session. `bash tools/lint.sh` → `lint ok`.

**Why two harnesses.** A 5-tap chain on the live page has a run-to-run spread of **±60 deg** of
heading — three identical runs measured 220 / 305 / 295 deg — because the rAF sampler moves the tap
phase against the substep grid. That spread is far larger than the effect I am attributing, so
**attribution is done at 120 Hz where three runs are bit-identical, and the live page is where the
mechanism is shown to reach the real game at all.** Both are reported for every claim.

**A methodological note the next reader should not have to rediscover.** My first live run measured
the kill-control and the baseline as *identical*, and I nearly wrote up "the fix is inert". The patch
had applied correctly and **Chromium was serving the previous variant's `physics.js` out of its
memory cache** on `page.goto` of the same URL, `cache-control: no-store` notwithstanding. Each patch
set now gets its own URL namespace (`/v1/…`, `/v2/…`), **and the probe prints the floor value it
actually used on every line**, so a silently-unapplied patch can no longer be read as a null result.

---

## 1. THE ONLY CODE CHANGE. Rule 5: the complete non-comment diff, BEFORE and AFTER literals.

```
physics.js:516     (new)  spinDampDriftFloor: 0.88,
physics.js:1460    BEFORE ? Math.max(Math.abs(rTarget), Math.abs(rHold) + TUNE.handbrakeSlip * TUNE.handbrakeAssist)
physics.js:1460    AFTER  ? Math.max(Math.abs(rTarget), Math.abs(rHold) + TUNE.spinDampDriftFloor)
physics.js:463     handbrakeTapDepthMax: 1.80,    (literal UNCHANGED; comment rewritten, section 6.3)
physics.js:472     BEFORE handbrakeTapLingerStep: 1.10,  // +45% linger per stack level past the first
physics.js:472     AFTER  handbrakeTapLingerStep: 1.10,  // +110% linger per stack level past the first
```

Every other line of the diff is a comment. **No constant of the user's moved.** `spinDamp` is still
`6.0`, `yawRateMax` still `2.4`, `handbrakeSlip` still `0.55`.

`0.880` is not a number I invented: it is **the literal value this floor had when the handling piece
PASSED at `b72de30`** (`0.55 * 1.60`), before `handbrakeAssist` was retuned 1.60 → 6.22 for a
different job and dragged the floor along with it.

---

## 2. ITEM 1 — `spinDamp` IS INERT WHENEVER THE E-BRAKE COMMAND IS LIVE. **REPRODUCED, then FIXED.**

### 2.1 Reproduced, live, by reading the quantities out of `substep()` itself

Not inferred from the constants — `rAllow`, `excess` and the floor were logged from inside the
physics on the real page (`tools/_feelr5.mjs` §1), sampling only substeps where
`state.drifting || handbrake || hbCmd > 0.02`:

| manoeuvre, PRE-FIX floor 3.421 | floor in use | `rAllow` range | max `excess` | spinDamp fired |
|---|---|---|---|---|
| 5-tap chain @130 km/h | 3.421 rad/s | 3.446 … 5.166 | **-1.062 rad/s** | **0 of 976 substeps** |
| Space held 3 s @250 km/h | 3.421 rad/s | 3.429 … 4.476 | **-1.029 rad/s** | **0 of 833 substeps** |

`state.yawRate` is clamped at `yawRateMax = 2.4` and the floor alone is 3.421, so `excess` is
negative by construction and **the damper was dead code in exactly the states it exists for.** The
scout's arithmetic is confirmed and so is its cause: `handbrakeAssist` is the e-brake's *angle-approach
rate in 1/s*, reused in a distant expression as a *yaw rate in rad/s* and compared against a 2.4 rad/s
clamp. Permanent rule 4, textbook.

**The inertness proof, deterministically (`tools/_feelr5-kill.mjs` §1, V4 vs V5):** with the borrowed
floor in place, **deleting `spinDamp` entirely** moves the chain by 0.1–0.2 deg of heading out of
210–348 (130 km/h 6 taps: +274.3 with the damper, +274.5 without). A term whose deletion is worth
0.1 deg is not a guard.

### 2.2 The fix, its cost, and its kill-control

`spinDampDriftFloor: 0.88` — its own constant, in the units its consumer reads, sized under
`yawRateMax`. Deterministic, 120 Hz, `tools/_feelr5-kill.mjs`:

**Cost to the user's mechanic (§1) — under 1.4% of heading, nothing of depth:**

| cell | BEFORE (floor 3.421) | AFTER (floor 0.880) |
|---|---|---|
| 100 km/h, 5 taps | +303.5 deg / slip 64.13 | +300.3 deg / slip 64.15 |
| 100 km/h, 6 taps | +347.6 / 64.13 | +346.9 / 64.15 |
| 130 km/h, 5 taps | +210.2 / 64.89 | +208.9 / 64.90 |
| 130 km/h, 6 taps | +274.3 / 64.89 | +270.5 / 64.90 |
| 200 km/h, 5 taps | +144.5 / 65.52 | +143.9 / 65.28 |
| 8-tap MASH @200 | +292.3 / 65.52 | +291.1 / 65.40 |

Speed kept is identical to the percentage point in every cell. The user's own
`tools/_hbtap-sharpness.mjs` still prints **PASS** after the change.

**What it buys, with the kill-control that attributes it (§2):**

| held brake + full lock 2 s @130 km/h | peak signed slip | worst wrong-way yaw |
|---|---|---|
| pre-fix floor 3.421, spinDamp 6.0 | +37.16 deg | -27 deg/s |
| **shipped: floor 0.880, spinDamp 6.0** | **+34.52 deg** | **-24 deg/s** |
| KILL: floor 0.880, **spinDamp 0.0** | +37.22 deg | -27 deg/s |
| CTRL: floor 3.421, spinDamp 0.0 | +37.22 deg | -27 deg/s |

**The kill-control is the point: with the new floor AND the damper deleted, the case reads 37.22 —
the pre-fix value to two decimals.** So the 2.6 deg that comes off the spin is the damper doing its
job, not the floor value moving a neighbour. Same shape at 200 km/h (37.29 → 36.47, kill 37.33).

**Live confirmation on the real page after the change** (`tools/_feelr5.mjs` §1): floor in use
0.880, the damper **fires 111 of 904 substeps in the chain (impulse 1.52 rad/s)** and **135–156 of
~800 on a held e-brake (impulse 3.83 rad/s)**, where before it fired 0. Live chain heading
+224.5 deg against the pre-fix variant's +218.3 in the same session — inside the ±60 deg live spread,
which is exactly why the cost is quoted off the deterministic harness and not off this one.

**HONEST SIZE OF THE WIN.** This is a restored guard, not a new feel. It takes 2.6 deg off a
73-deg-class over-rotation that round 3 disclosed and did not fix; it does not close that defect. What
it does close is that a term the file's own comment describes as "exactly zero while the yaw rate is
at or under the rate the car is ENTITLED to" was **exactly zero always**, in every drift and every
e-brake state, and nobody could have known that from reading it.

---

## 3. ITEM 2 — DOES THE TAP SHADOW ROUND 3's DRIFT SERVO? **The shadowing is REAL. The damage is REFUTED.**

The branch structure is exactly as the scout describes: `if (handbrake || hbCmd > 0.02)` runs instead
of `else if (state.drifting)`, and `hbCmd` lingers up to 1.944 s. **So I measured round 3's three
orderings at HEAD before touching anything**, live, on the round-2 critic's own unmodified recipe
(145 km/h, entry `W+A+Space` 0.9 s, then centred / 0.15 s tapped countersteer / held):

| | half-peak hold | 10 deg bar |
|---|---|---|
| round 3's published result | 2.22 / 2.68 / 0.78 s | 2.85 / 3.23 / 0.82 |
| **HEAD, mine, run 1** | **1.85 / 2.03 / 0.63 s** | 3.22 / 3.32 / 0.72 |
| **HEAD, mine, run 2** | **1.87 / 2.17 / 1.32 s** | 3.23 / 3.40 / 1.42 |
| **HEAD, mine, run 3 (after my change)** | **1.87 / 2.05 / 0.65 s** | 3.23 / 3.30 / 0.73 |
| KILL, `|| hbCmd > 0.02` removed from the branch | 1.87 / 2.05 / 0.66 s | 3.23 / 3.31 / 0.74 |

**Both orderings that matter HOLD at HEAD — hands-off < tapped and held < hands-off — on every run
and on both bars.** The absolute durations are shorter than round 3's, which is expected: the user
retuned the entry. And the kill-control settles the mechanism: **taking `hbCmd` back out of the
branch moves the orderings by 0.00–0.01 s.** Per my brief, the orderings hold, so **I changed
nothing here.**

**Why the shadowing is real but harmless on this measurement, and it is worth writing down because
it is not obvious:** `physics.js:1170` zeroes `hbCmd` outright when a press outlived
`handbrakeTapWindow` (0.25 s). The orderings' entry holds Space for 0.9 s, so **a HOLD does not
linger at all** and the drift arm is reached the substep Space comes up. Only a genuine short TAP
lingers.

**The case that DOES linger, and its kill-control (`tools/_feelr5.mjs` §6).** I added a 0.15 s Space
tap 0.5 s into the drift and re-ran all three orderings:

| | A centred | B tapped | C held |
|---|---|---|---|
| HEAD, no mid-drift tap (control) | 1.87 | 2.17 | 1.32 s |
| HEAD, 0.15 s Space tap at t=1.40 s | **0.62** | **0.62** | **0.62 s** |
| **KILL `hbCmd` out of the branch, same tap** | **0.62** | **0.62** | **0.62 s** |

A mid-drift Space tap does flatten the three orderings into one number — and it does so **identically
with the linger removed**, so **the linger is not the cause; the Space press itself is.** That is
pre-existing behaviour of the e-brake branch, not something the user's commits introduced, and it is
not mine to retune. Recorded as a finding for the critic, with the kill-control that rules out the
scout's nominee.

---

## 4. ITEM 4 — THE USER'S TEST TOOL MEASURES AN ABSOLUTE VALUE. New signed instrument; the claim SURVIVES.

`tools/_hbtap-sharpness.mjs:38` returns `Math.abs(p.state.yaw - yaw0)` and `:51` asserts "past
270 deg" off it. **I left that file exactly as it is** and wrote `tools/_hbtap-signed.mjs`, which
keeps the user's manoeuvre generator verbatim and replaces only the metric with

* **NOSE** — cumulative **unwrapped signed** heading, `+` = the direction the driver asked for;
* **COURSE** — cumulative **unwrapped signed** direction of travel (`yaw + atan2(vLat, speed)`),
  which is what separates a carve from a pirouette. In a 280 deg carve the velocity vector comes
  round with the nose; in a 280 deg pirouette the nose sweeps and the course does not. `|yaw - yaw0|`
  cannot tell those apart. It is also *wrapped*, a second defect in the same expression.

**Re-scored, headless, at the tool's own 100 km/h entry (post-fix values):**

| taps | NOSE (signed) | COURSE | course/nose | peak signed slip | worst wrong-way yaw |
|---|---|---|---|---|---|
| 1 | +137.3 | +133.2 | 97% | +25.8 | -51 deg/s |
| 2 | +160.3 | +156.8 | 98% | +38.8 | -17 |
| 3 | +166.5 | +163.6 | 98% | +49.1 | -17 |
| **5** | **+300.3** | +298.2 | **99%** | +64.1 | -17 |
| **6** | **+346.9** | +335.7 | **97%** | +64.1 | -17 |

**THE USER'S CLAIM SURVIVES A SIGNED INSTRUMENT.** 5 and 6 taps carry the heading past **+270 deg**
in the direction he asked for, and the course over ground tracks the nose at 97–99% — **this is a
carve, not a pirouette.** That is a real result for his mechanic and I want it on the record as such.

**Two honest qualifications, both new information:**

1. **It does not generalise upward in speed.** Live and deterministic agree: 5 taps reads
   **+300 deg at 100 km/h, +208.9 at 130 km/h and +143.9 at 200 km/h**. "5–6 taps past 270" is a
   statement about a 100 km/h entry, which is the only speed the tool tests.
2. **There is a wrong-way yaw component the unsigned metric could never have shown**, and it grows
   with speed: worst wrong-way yaw rate is -17 deg/s at 100 km/h (-51 on the single-tap case) but **-73 deg/s at 200 km/h
   and -138 deg/s on a 6-tap chain entered at 200** (live). I have not diagnosed it and I am not
   claiming it is a defect; I am reporting it as the number the old metric was structurally incapable
   of producing, for whoever takes the next round.

The two instruments happen to agree on the headline at HEAD, because `state.yaw` accumulates without
wrapping and the sign happens to be right. **That is luck, not soundness** — it is precisely the
agreement round 3's two broken instruments also enjoyed while hiding a 92 deg/s inverted response.

---

## 5. ITEM 5 — THE EULER ENERGY ARTEFACT. **MEASURED AT THE LINE, NEGLIGIBLE, AND I DID NOT "FIX" IT.**

The scout's algebra is right: `aLong += yawRate*vLat` and `vLat -= yawRate*v` are `I + h·r·J` with J
antisymmetric, so the pair is norm-preserving in continuous time and forward Euler multiplies `|v|`
by `sqrt(1 + r²h²)` per substep — +1.20 %/s at `yawRateMax` with `SUBSTEP = 1/240`. And a level-5
chain really does pin the yaw rate at the clamp where nothing before could.

I metered it **at the line**, live, the way round 3 metered `driftFlick`: at every substep, apply the
r-coupling alone to `(speed, vLat)` and sum how much `hypot` it manufactures.

| manoeuvre | `|v|` CREATED by the r-coupling | for scale |
|---|---|---|
| level-5 tap chain @130 km/h | **0.2344 m/s** (0.84 km/h) | over a run that BLEEDS 78 km/h |
| level-5 tap chain @200 km/h | **0.3849 m/s** (1.39 km/h) | bleeds 141 km/h |
| e-brake held 3 s @250 km/h | 0.3547 m/s | bleeds 217 km/h |
| 6 s of ORDINARY cornering @200, no e-brake | **0.1688 m/s** | the pre-existing baseline |
| round 3's `driftFlick`, for comparison | **6.2173 m/s** | 16–27x larger |

**So the whole tap mechanic adds about 0.07–0.22 m/s over what the file already did before it
existed, and the total is under one km/h on a speedometer that displays whole km/h.**

**I did not change the integration.** An exact rotation of the transport pair would close this
algebraically and I know how to write it — but shipping a change to the core integrator of a car that
has just PASSED, to collect 0.8 km/h that the same manoeuvre destroys 90x over, is tuning against a
measurement that does not support it. The number and the disclosure are in the code at the line
(`physics.js`, above `state.speed = v + aLong * h`), so the next reader gets the measurement rather
than the temptation. **Closed with the number, per my brief's own instruction.**

---

## 6. ITEM 3 — RULE 5. **All five scout claims verified against the code. One more found. All six corrected.**

I checked each against the code before touching it, as instructed. All five stand.

| # | `file:line` (HEAD) | the claim | verdict | what I did |
|---|---|---|---|---|
| 6.1 | `:427-428` "Authority is assist/rate only — no additive rKick" | `stackTurn` at `:1240` **is** an additive rate demand and `:1248` floors `rWant` at it | **TRUE, comment false** | rewrote. Measured max `|stackTurn|` **1.700 rad/s at 3 taps, 2.518 at 5** (130 km/h) and put it in the comment. Kept and sharpened the half that IS true: nothing writes `state.yawRate` directly |
| 6.2 | `:401-403` "the DEPTH is not touched: 0.55 rad = 31.5 deg" | `handbrakeTapDepthStep` multiplies exactly that constant | **TRUE, comment false** | rewrote with a measurement: commanded slip is **0.5500 rad (31.5 deg) at 1 tap, 0.7150 (41.0) at 3, 0.8800 (50.4) at 5+**, peak slip actually reached 26.9 / 50.0 / 64.9 deg |
| 6.3 | `:435-437` quotes 1.45 where the constant is 1.80, says 46 deg, and the cap is unreachable | reachable multiplier is `1 + 4*0.15 = 1.60 < 1.80` | **TRUE on all three** | see 6.3 below |
| 6.4 | `:446` "+45%" for a `1.10` | `1.10` is +110%; a level-5 chain lingers **1.944 s**, not 1.008 s | **TRUE** | corrected to +110% with the 1.944 s figure, and noted that a long HOLD does not linger at all (`:1170` zeroes `hbCmd`) |
| 6.5 | `:276-279` a stale `MEASURED` block | measured at `minRadius 11.5` | **TRUE** | **re-measured**, see 6.5 below |
| 6.6 | `:1205-1206` "No additive rWant kick" — **the scout missed this one** | same defect as 6.1, 35 lines above the `rWant` line that contradicts it | **TRUE, comment false** | rewrote to "no IMPULSE and no direct yawRate write", which is what the file actually holds to |

**6.3, the dead cap — verified by measurement, not by arithmetic** (`tools/_feelr5-kill.mjs` §3,
130 km/h). The scout asked to be told if it was wrong; it is not:

| `handbrakeTapDepthMax` | 5 taps | 6 taps |
|---|---|---|
| **1.80 (shipped)** | +210.2 deg, peak slip 64.89 | +274.3, 64.89 |
| **1.60** | **+210.2 deg, peak slip 64.89** | **+274.3, 64.89** — identical to the decimal |
| 1.40 | +203.2, 59.07 | +246.4, 59.07 — it bites |
| 1.20 | +187.1, 52.70 | +213.8, 52.70 |

**I did not delete the constant and I did not change its value.** It is a real `Math.min` in a live
expression; it simply does not bind at the current `handbrakeTapDepthStep` / `handbrakeTapStackMax`,
and it stops binding-free the moment either rises. Deleting it would remove a guard to tidy a
comment. What I did instead is make it impossible to lose a round to: the comment now states, with
the numbers above, that **a kill-control of this constant will measure inert, and why**. That is the
same disclosure the round-3 critic wished `driftRefFloor` had carried.

**6.5, the stale `MEASURED` block — RE-MEASURED, not estimated**, on the instrument the block itself
cites (`node tools/handling-measure.mjs`, test 3, tick 120 Hz, full lock, speed held):

| | BEFORE (block's text, at `minRadius 11.5`) | AFTER (measured at `minRadius 7.57`) |
|---|---|---|
| peak yaw rate | 62.6 deg/s at 45 km/h | **76.8 deg/s at 36 km/h** |
| radius at the peak | 11.4 m | **7.5 m** |
| at the 40.2 m/s anchor | 33.5 deg/s | **33.5 deg/s — UNMOVED** |
| at `vMax` | 27.8 deg/s | **27.8 deg/s — UNMOVED** |
| falloff peak → `vMax` | 0.44 | **0.36** |

The scout's prediction (~77 deg/s at ~36 km/h) is confirmed, and so is its reasoning: the grip branch
binds at 40.2 m/s and above, so only the geometric end moved. All four rows still score HIT.
`handling-measure.mjs` reports **39 HIT / 2 MISS / 7 measured-only** before and after my change —
unchanged, and neither MISS is mine (`bar earned by driving fast`, `steady lateral error on a 140 m
radius`).

---

## 7. THE REGRESSION GATE

**Nothing I changed can move a rendered pixel in any shot preset.** The one behavioural line is
inside `if (excess > 0)`, and `excess` is computed against a floor that is only selected by the
ternary's `state.drifting || handbrake || hbCmd > 0.02` branch. The seven deterministic shot presets
never enter the drift state and never press Space — the same argument the round-3 critic accepted for
round 3's three changes, and for the same structural reason. `node tools/shot.mjs --scene
dusk-highway-chase --w 1280 --h 720` renders clean after the change
(`shots/s/feel-r5-after.png`; `full rgb 91.9,84.5,70.1`, `nearRoad rgb 47.8,41.9,49.7`). `lint ok`,
zero console errors on the live page.

---

## 8. WHAT I REFUSED TO DO, AND WHY

1. **I did not fix the Euler integration.** It is real, I metered it at the line, and it is
   **0.2344 m/s** on the manoeuvre that provoked the question against `driftFlick`'s 6.2173. Changing
   the core integrator of a car that just passed, for a number the manoeuvre itself destroys 90 times
   over, would be exactly the unsourced change round 3's builder refused. The measurement and the
   refusal are both written at the line.
2. **I did not touch the drift branch.** The scout's item 2 nominates `|| hbCmd > 0.02` as
   suppressing round 3's servo. The suppression is real; the damage is not — the orderings hold at
   HEAD, and removing the term moves them by 0.01 s. I measured before assuming, and then changed
   nothing, which is what the brief asked for.
3. **I did not delete `handbrakeTapDepthMax` and I did not lower it to 1.60.** It is the user's
   constant in a live guard. I documented its inertness with the measurement that proves it.
4. **I did not revert, soften or "restore" one value of the user's**, including the ones I now know
   take the commanded slip angle (50.4 deg) outside the 32–35 deg the research measures. He drives it;
   the comment was the thing that was wrong, not the number.
5. **I reported no frame-time number**, not even a smoke test. I will say in words only that I
   noticed no change in responsiveness across ~40 page boots, and that is an impression, not data.

---

## 9. ROUTED, for the critic and the next round

1. **The wrong-way yaw inside the tap chain grows sharply with entry speed** — -17 deg/s at
   100 km/h, **-73 at 200, -138 on a 6-tap chain at 200** (live, signed). Never visible before because
   the only instrument on this mechanic took an absolute value. Not diagnosed; not claimed as a
   defect.
2. **A mid-drift Space tap collapses the three drift orderings to a single 0.62 s number**, and the
   kill-control shows it is the press, not the linger. Pre-existing e-brake-branch behaviour.
3. **The held-brake spin is still open** — round 3's finding 4. My damper repair takes peak slip
   37.16 → 34.52 deg at 130 km/h; it does not close it.
4. **`physics.js`'s `driftFlick` comment block quotes depth figures measured at `b72de30`**, before
   the user's commits changed the drift path around it. The conservation result is algebraic and
   cannot go stale; the `6.4 of 14.9 deg` kill-control has NOT been re-run at HEAD. I annotated the
   block to say exactly that rather than re-run it, since it is not this round's item.
5. `tools/_hbtap-sharpness.mjs` still asserts on `Math.abs`. It PASSES at HEAD and its verdict
   happens to be correct — but it is one sign flip away from scoring a pirouette as a win.
   `tools/_hbtap-signed.mjs` is the drop-in that cannot.
