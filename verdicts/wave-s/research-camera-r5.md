# research-camera-r5 — the chase camera, sourced

Wave S, round 5. Text/web research only.
No ffmpeg, no video download, no rendering, no local CPU/GPU work: a peer agent was taking live
handling measurements on this machine and heavy local work would have corrupted it.
Every tool call in this pass was a network fetch (Firecrawl search/scrape, `curl` against the GitHub
and MediaWiki APIs) plus text grep on the fetched bytes.

I did not touch anything in `game/`.
I wrote this file and appended one clearly-headed section to `docs/BURNOUT-HANDLING.md`.

---

## THE HEADING-VS-VELOCITY VERDICT, STATED FIRST

**The literal question — "does the chase camera's yaw track the car's HEADING or its VELOCITY
VECTOR?" — is NOT FOUND.**
I found the camera class, its full parameter list, its private state, and real shipped values, but
not the line that computes the yaw target.
Nobody has published that line.
I am not going to guess it.

**But the defect's framing is REFUTED by sourced evidence, and the actual architecture is named.**
Burnout Paradise's chase camera is not "car yaw plus a slip term" and it is not a velocity-vector
follower with an implicit slip lag either.
It is a **sprung camera**: yaw converges on a target through a spring/lerp coefficient, and there is
a **second, separate spring coefficient used while drifting** (`DriftYawSpring`).
Both coefficients are per-car authored data, and I have real shipped values for one car.

That third possibility was not on the round-5 audit's menu, and it is the one the game actually
uses.

The strongest available evidence bearing on heading-vs-velocity is indirect and I label it as my own
inference below: a camera whose yaw target were the velocity vector would not need a drift-specific
spring, because the drift is already in the target. `DriftYawSpring` existing at all points at a
heading target with drift-specific smoothing. A critic can reject that reasoning; it is reasoning,
not a source.

---

## SOURCES, IN ORDER OF WEIGHT

1. **Burnout Wiki (burnout.wiki, the Miraheze technical wiki, not the Fandom one)**,
   `Burnout Paradise/Vehicles/Attributes`, revision `oldid=9804`, last edited 2024-07-29.
   https://burnout.wiki/wiki/Burnout_Paradise/Vehicles/Attributes
   Field-by-field layout of the vehicle attribute record including the `camerabumperbehaviour` and
   `cameraexternalbehaviour` blocks, with byte offsets and types.
2. **Burnout Wiki, `Hunter Cavalry/Attributes`.**
   https://burnout.wiki/wiki/Hunter_Cavalry/Attributes
   The only vehicle page on that wiki carrying **actual dumped values** for those camera blocks.
   (Confirmed by `Special:WhatLinksHere` on the two camera templates: exactly two pages embed them,
   both Hunter Cavalry.)
3. **BurnoutDecomp / `BP-Decomp_Workflow`**, the Burnout Paradise decompilation project's
   DWARF-symbol dump of the debug build.
   https://github.com/BurnoutDecomp/BP-Decomp_Workflow
   `references/DecFIGS/dwarfdump/GameSource/Director/Camera/Behaviours/BehaviourGameplayExternal.h`
   is the chase camera class. It gives the full `Parameters` struct, the private per-frame state,
   the private method names, and the file-scope tuning constants.
4. **matty-ross / `bpr-open-mods`**, the Burnout Paradise Remastered PC Free Camera mod source.
   https://github.com/matty-ross/bpr-open-mods (`mods/free-camera/src/Gui.cpp`,
   `mods/free-camera/src/SavedParameters.h`)
   Live-memory addresses and slider ranges for the runtime camera parameters, which independently
   corroborates the wiki's names and tells us the legal range of each.
5. **Criterion Games at GDC 2018**, Matthew Harris, *Vehicle Feel Masterclass: Balancing Arcade
   Accessibility with Simulation Depth*.
   https://media.gdcvault.com/gdc2018/presentations/Harris_Matthew_VehicleFeelMasterclass.pdf
   Criterion's own stated camera doctrine. Qualitative, and see the caveat under it.

Things I checked and got nothing from, recorded so nobody repeats them:
Digital Foundry's *Tech Retrospective: Burnout Paradise* (no camera or FOV content at all);
GDC Vault's 2018 index beyond the PDF above; the `B4Extern` PDB symbol dump in the decomp repo
(it is the Flash/Apt module, one `camera` hit, useless); PCGamingWiki's Burnout Paradise Remastered
page; Reddit and Steam threads on camera behaviour, which produced only complaints about camera
*height* and about right-stick drift, nothing measurable.

---

## MEASURED-BY-SOMEONE — real shipped values

All from the Hunter Cavalry attribute dump, https://burnout.wiki/wiki/Hunter_Cavalry/Attributes .
Hunter Cavalry is an entry-tier Paradise car (`MaxSpeed` 105 mph on the same page), so treat these
as one authored point, not as a roster distribution.
**Units are not stated by the source for the spring terms.** I flag that rather than assume.

### `cameraexternalbehaviour` — the chase camera

| attribute | value |
|---|---|
| `YawSpring` | **0.08** |
| `DriftYawSpring` | **0.07** |
| `PitchSpring` | 0.55 |
| `FieldOfView` | **80** |
| `BoostFieldOfView` | 0 |
| `BoostFieldOfViewZoom` | 0 |
| `PivotLength` | 7 |
| `PivotHeight` | 1 |
| `PivotZOffset` | 1.6 |
| `DownAngle` | 0 |
| `ZDistanceScale` | 0 |
| `ZAndTiltCutoffSpeedMPH` | **100** |
| `TiltCameraScale` | 1 |
| `TiltAroundCar` | 1 |
| `SlideXScale` / `SlideYScale` / `SlideZOffsetMax` | 0 / 0 / 0 |

### `camerabumperbehaviour` — the bumper camera, for contrast

| attribute | value |
|---|---|
| `YawSpring` | **0.7** |
| `PitchSpring` | 0.4 |
| `RollSpring` | 1 |
| `FieldOfView` | **80** |
| `BoostFieldOfView` | **105** |
| `ZOffset` / `YOffset` | 1.3 / 0.275 |
| `BodyRollScale` / `BodyPitchScale` | 1.5 / 1.5 |
| `AccelerationResponse` / `AccelerationDampening` | 3 / 0 |

The `YawSpring` contrast is the informative part: **0.7 for the bumper camera against 0.08 for the
chase camera**, a factor of ~8.75.
The bumper camera is bolted to the car and the chase camera is deliberately loose.
That 0.08 is the sourced fact the round-5 audit was missing.

---

## MEASURED-BY-SOMEONE — the parameter set and the runtime state

From the decomp's `BehaviourGameplayExternal.h` and, where marked, corroborated by the Free Camera
mod's live sliders.

**`Parameters` (authored, per-car):**
`mrPitchLimit`, `mrRollLimit`, `mrPitchCoeff`, `mrRollCoeff`, `mrPitchSpring`, `mrYawSpring`,
`mrAccelerationPitchAmount`, `mrAccelerationSensitivity`, `mrPivotY`, `mrPivotZ`, `mrPivotZOffset`,
`mrSlideXScale`, `mrSlideYScale`, `mrSlideZScale`, `mrSlideZInputForHalf`, `mrSlideZOutputMax`,
`mrFOV`, `mfInFrontFOVMax`, `mfFrontInAmount`, `mfBoostFOV`, `mfSpeedDisplacementHalf`,
`mfAccelZLerpAmount`, `mfZLerpAmount`, `mfZDistanceScale`, `mfDriftYawSpring`,
`mfBoostFOVZoomCompensation`, `mfDownAngle`, `mfVelocitySlideZFactor0To1`,
`mfZAndTiltCutoffSpeedMPH`, `mfSlideYScaleJump`, `mfTiltAroundCarScale`, `mfDropFactor`,
plus two nested `CameraShake::Parameters` blocks named `mAirShakeParams` and `mImpactShakeParams`.

**Per-frame state:**
`mfCenteringFactor`, `mfDriftScale`, `mfYawSpring`, `mfPitchSpring`, `mfYawVelocity`, `mfYawDrift`,
`mfZVelocity`, `mfZDrift`, `mfDutchVelocity`, `mfDutchDrift`, `mfDesiredZDisplacement`,
`mfSmoothedZDisplacement`, `mfFOVAdjustment`, `mfJumpFOV`, `mfDropAmount`, `mfWobbleScale`,
`mfImpactShakeFactor`, `mLastPlayerTransform`, `mLastCarPos`, `mLastDisplacement`,
`mbSnapToCar`, `mbEnableBoostEffects`, `mbJumping`.

**Sub-objects:** `CameraSphericalRotationController mRotationController`,
`CollisionPolicyAttachedToVehicle mCollisionPolicy`,
`CameraShake mAirShake`, `CameraShake mImpactShake`, **`CameraShakeICEController mBoostShake`**.

**Private methods:** `ModifyTargetAngles`, `CalcSpringCoeffs`, `UpdateLooking`,
`CalculateCameraTransform`, `ApplySlideyEffects`, `ApplyJumpEffects`, `UpdateJumping`,
`InterpolateLastPlayerTransform`.

**File-scope tuning constants** (names only; the decomp dump does not carry their values):
`kvfVelocityTransformSlerpSpeed`, `kvfMaxPitchLimit`, `kfShakeDropoffFactor`,
`kfSlideYScaleScaleUpFactor`, `kfJumpParamsBlendFactor`, `kfJumpParamsDutchBlendFactor`,
`kfJumpParamsDutchMax`, `kfJumpParamsDutchCooloffRate`, `kfJumpParamsDutchInitialVelocity`,
`kfJumpParamsAirWobbleSpeedFactor`, `kfJumpParamsImpactShakeMaxAmplitude`,
`kfJumpParamsImpactShakeMaxFreqMul`, `kfJumpParamsTimeDelta`, `kfJumpParamsTimeDeltaBlendInFactor`,
`kfJumpParamsTimeDeltaBlendOutFactor`, and inside `InterpolateLastPlayerTransform`:
`KVF_LAST_PLAYER_TRANSFORM_CAR_SPEED_FACTOR`, `KVF_LAST_PLAYER_TRANSFORM_SPEED_TO_INTERP_MPS`,
`KVF_LAST_PLAYER_TRANSFORM_MAX_INTERP`, `KVF_LAST_PLAYER_TRANSFORM_MIN_INTERP`,
`KVF_LAST_PLAYER_TRANSFORM_MIN_DIV_ANGLE`.

Related, from `BrnDirectorAllVehicleData.h` in the same dump: the director keeps
`mPlayerHeadingSpace` **and** `mPlayerLooseHeadingSpace` as separate matrices, each with its own
blend constant (`KVF_HEADING_SPACE_BLEND_AMOUNT`, `KVF_LOOSE_HEADING_SPACE_BLEND_AMOUNT`).
So a smoothed "loose" version of the car's frame is a first-class, shared quantity in this engine.

**Free Camera mod slider ranges** (matty-ross, live memory, therefore the ranges the game accepts):
`Pitch Spring` and `Yaw Spring` **0.0-1.0**, `Drift Yaw Spring` **0.0-1.0**, `FOV` and
`In Front FOV Max` 1-179 degrees, `Front In Amount` and `Boost FOV Zoom Compensation` -5 to +5,
`Down Angle` **0-90 degrees**, `Drop Factor` 0.0-1.0, `Pivot Y` 0.1-10, `Pivot Z` 0.1-50.
The mod also exposes a per-behaviour boolean it labels **"Disable Automatic Rotation"**.

---

## DESCRIBED-QUALITATIVELY — Criterion's own camera doctrine

From the GDC 2018 Criterion deck. **Read the caveat first:** the deck's worked example is
*Star Wars Battlefront* starfighters and it also discusses *Battlefield 1*; its Burnout content is
the running arcade-racing example (it names Burnout 3 on the arcade/sim axis, and its "Brake Tap to
Enter Drift" and "Maintain Speed Force" slides match Paradise mechanics this project already has
sourced). **These camera slides are not labelled Burnout Paradise.**
They are Criterion stating how Criterion builds vehicle cameras, by the studio that shipped Paradise.
Treat as doctrine, not as Paradise measurement.

- Slide **"Camera = Handling"**, and the deck's closing summary bullet, **"Camera is Handling."**
- **Camera-led vs Vehicle-led.** Camera-led = "Player controls Camera, Vehicle Follows"
  (shooter paradigm, responsive aiming, *loss of handling precision*, unexpected motion).
  Vehicle-led = "Player controls Vehicle, Camera Follows" (driving paradigm, *precise handling feel*,
  **"Lower camera response"**, look-behind camera).
  For starfighters they "Decided on Vehicle-led Sprung Camera".
- **Camera requirements**: "Give Simulation Feedback", "Respond to Player Needs", "Sell Physicality".
  Expanded later as: "Vehicle position on screen shows turning radius"; "Camera anticipates where
  vehicle is going"; "Landing camera conveys weight of vehicle".
- **The sprung camera diagram** has a CAR, a CAMERA TARGET behind it that the CAMERA is
  "PULLED TOWARDS", and separately a **LOOKAHEAD TARGET** placed at a **LOOKAHEAD DISTANCE** by
  **VELOCITY EXTRAPOLATION**.
- **Sprung camera parameters**, named: "Convergence - Move Camera to Target",
  "Momentum - Faster Camera Movement", "Damping - Camera Speed Limit".
- **Landing**: "Add Camera Shake on Landing", "Use Momentum with low Damping for exaggerated motion".
  Paradise's chase camera carries exactly that: `mAirShakeParams`, `mImpactShakeParams`,
  `ApplyJumpEffects`, `UpdateJumping`, `mfJumpFOV`.

The velocity extrapolation in that diagram governs the **lookahead / aim target**, not the yaw
spring. It is the closest thing to a published "camera uses velocity" statement from Criterion, and
it is about where the camera *looks*, not about how its yaw converges.

---

## MY OWN INFERENCE — labelled, and rejectable

None of this is sourced. It is derivation from the sourced material above.

1. **`YawSpring` is a per-tick convergence fraction, so 0.08 at 60 Hz is a ~0.21 s time constant.**
   Derivation: the range is 0.0-1.0 (mod slider, live memory), the bumper camera — which is rigidly
   attached — sits at 0.7, and the class calls it a spring with a `CalcSpringCoeffs` helper.
   A 0-1 convergence fraction `k` applied per tick gives `tau = dt / k`; at 60 Hz and k=0.08 that is
   0.208 s to 63% of the way to target, ~0.48 s to 90%.
   Confidence: **medium-low.** I have not seen the update line, the tick rate the camera runs at is
   assumed to be the game's 60 Hz, and it could equally be a stiffness in a critically-damped spring,
   which would give a different constant. **Do not score against 0.21 s.**
2. **Paradise's chase camera LAGS the car in a drift; it does not lead it.**
   Derivation: `DriftYawSpring` 0.07 < `YawSpring` 0.08 on the one car with published values, so the
   drift-time spring is *slacker* than the normal one, i.e. the camera converges more slowly exactly
   when the car is rotating fastest. Confidence: **medium.** Direction is well supported by the
   values; magnitude is not, and it is one car.
3. **The yaw target is the car's heading, not its velocity vector.**
   Derivation: a velocity-tracking yaw needs no drift-specific spring, because a drift is already
   expressed in the velocity vector. `DriftYawSpring` existing as authored per-car data is hard to
   motivate under a velocity-tracking model. The counter-reading — that `DriftYawSpring` tunes how
   fast the camera slews *to* the velocity vector during a drift — also survives the evidence, and
   `kvfVelocityTransformSlerpSpeed` is a point in its favour. Confidence: **low-medium.**
   This is why the top-line verdict is NOT FOUND rather than FOUND.
4. **"Car yaw + slip term" is wrong regardless of which of those two it is.**
   Both candidate models are convergent: the camera approaches a target it is behind.
   An additive slip term makes the camera *lead* the car's heading by design, which no parameter in
   the shipped set corresponds to. Confidence: **high**, and this is the finding that matters.
5. **`ZAndTiltCutoffSpeedMPH = 100` is a speed-dependence knee, not a camera distance.**
   Derivation: the name pairs the Z (pull-back) term and the tilt term against a speed in mph, and
   `ZDistanceScale` is the companion scale. So pull-back-with-speed exists as a mechanism and
   saturates at a car-authored speed, 100 mph for the Hunter Cavalry.
   Note the Cavalry authors `ZDistanceScale = 0`, i.e. **this entry car does not pull back with speed
   at all**, which is itself worth knowing: pull-back is per-car and is not universally on.
   Confidence: medium on the mechanism, high that the Cavalry's value is 0.

---

## WHAT REMAINS `NOT FOUND`

Stated explicitly, one line each, no interpolation.

- The yaw target expression: **heading or velocity vector**. `NOT FOUND`.
- The units and update law of `YawSpring` / `DriftYawSpring`: lerp fraction, spring stiffness, or
  rate. `NOT FOUND`.
- The tick rate the camera behaviour updates at. `NOT FOUND`.
- Any camera lag figure **in degrees** through a corner, by anyone, for any Burnout title.
  `NOT FOUND`. There is no published number to score the round-5 audit's 45.5 deg against.
- Recentring: **the mechanism is FOUND** — the class holds an `mfCenteringFactor` and an
  `mbSnapToCar` flag, and the Remastered mod exposes a per-behaviour "Disable Automatic Rotation"
  toggle, so the camera does recentre and the recentre is a distinct, disableable term.
  **The recentre RATE, its delay after the stick is released, and its curve are all `NOT FOUND`.**
- FOV-versus-speed: a continuous speed-to-FOV curve. `NOT FOUND`.
  What exists is the pair `FieldOfView` / `BoostFieldOfView` plus `mfFOVAdjustment`, `mfJumpFOV`,
  `InFrontFOVMax` and `FrontInAmount`; no source publishes a curve.
- Chase-camera boost FOV **for a car that uses it**. The one dumped car has
  `BoostFieldOfView = 0` and `BoostFieldOfViewZoom = 0` on the external camera.
  The only real boost-FOV number I have is the **bumper** camera's **80 -> 105 degrees**, and I will
  not transplant that onto the chase camera. `NOT FOUND` for the chase camera.
- Boost camera pull-back distance in metres. `NOT FOUND`.
- Boost camera shake amplitude or frequency. **The mechanism is FOUND**: the chase camera owns a
  dedicated `CameraShakeICEController mBoostShake` and a `mbEnableBoostEffects` flag, so boost shake
  is a real, separate system. **Values `NOT FOUND`.**
- Chromatic aberration or speed-blur numbers under boost. `NOT FOUND`.
  `MotionBlurData` exists in `BrnCameraEffects.h` with `mfCarsBlurAmount` / `mfWorldBlurAmount` and
  `KF_DEFAULT_CAR_BLEND_AMOUNT` / `KF_DEFAULT_WORLD_BLEND_AMOUNT`, but no values are published, and
  a 2008 GameFAQs poster claims Paradise *dropped* Revenge's motion blur in favour of camera shake,
  which I record as an unverified community claim and nothing more.
- Burnout 3 Takedown / Revenge camera parameters or behaviour, specifically. `NOT FOUND`.
  Nothing I found documents their cameras at parameter level; the decomp and the attribute wiki are
  Paradise-era only.
- Per-car spread of any camera value. `NOT FOUND` — exactly one car is published.
- Any Digital Foundry, press or academic **measurement** of any Burnout camera quantity.
  `NOT FOUND`.

---

## BONUS FINDING, OUTSIDE MY REMIT, FLAGGED BECAUSE IT TOUCHES A SCORED NUMBER

`STATE.md` lists **"ceiling ratio ~1.00"** among the numbers builders may be scored HIT/MISS against.
That figure came from comparing the roster's single highest `MaxSpeed` (201 mph) against the roster's
highest `MaxBoostSpeed` (200 mph) — a comparison across *different cars*.

The Hunter Cavalry dump gives the **same car's** values for the first time
(https://burnout.wiki/wiki/Hunter_Cavalry/Attributes):

| attribute | value |
|---|---|
| `MaxSpeed` | 105 |
| `MaxBoostSpeed` | 120 |
| `BlueMaxBoostSpeed` | 175 |
| `BoostRule` | 1 (int32) |
| `BoostAcceleration` | 12.5 |
| `BoostKickAcceleration` | 15 |
| `BoostKickTime` | 0.1 |
| `BoostKickMinTime` / `BoostKickMaxTime` | 0.5 / 1 |
| `BoostKickMaxStartSpeed` | 100 |
| `BoostBase` | 0.2 |
| `BlueBoostKickTime` / `BlueBoostKick` / `BlueBoostBase` | 0.1 / 5 / 1 |

Within one car the ceiling ratio is **120 / 105 = 1.14**, and with blue (burnout-chain) boost
**175 / 105 = 1.67** — not 1.00.
The doc's structural conclusion still holds (`BoostKickAcceleration` 15 vs `BoostAcceleration` 12.5,
with an explicit `BoostKickTime` of 0.1 s, is exactly the front-loaded kick it described), but
**the "~1.00" ceiling ratio is a cross-car artefact and should not be scored as-is.**
Routing this to whoever owns the research doc rather than editing their numbers myself.
