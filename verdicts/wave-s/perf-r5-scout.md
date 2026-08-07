# wave-s/perf-r5-scout — static cost inventory of `game/hud.js` and a ranked plan to make the redraw cheap

**I MEASURED NOTHING.** I ran no browser, no headless chromium, no playwright and no `tools/*.mjs`.
Another agent may be taking frame-time measurements on this machine and my GPU/CPU use would have
corrupted it. This file is a **static** read of `game/hud.js` (2870 lines, read end to end) and of
`game/main.js`'s `tick()`. **Every millisecond figure below that is not quoted from a prior verdict
is labelled ESTIMATE and is reasoning, not measurement.** I made no edits to any file in `game/`.

The two numbers I reason against, both quoted from work that did measure:

- **2.40 ms** — the whole HUD redraw on `cruise` at 1280x720 ratio 1 (`STATE.md` round 4 table;
  `verdicts/wave-s/perf-critic-r4.md` section 1: HUD live 15.90, HUD dirtied-but-cheap 13.50, no
  HUD at all 13.50). Compositing the layer is free; the drawing is the whole cost.
- **The split of that 2.40**, quoted verbatim from `game/main.js:320-321`
  (`tools/_hudprof.mjs`): *"Only 0.95 ms of that 2.20 is main-thread CPU inside draw() (per widget:
  boost 0.38, street plate 0.25, speedo 0.15, minimap 0.12); the remaining ~1.3 ms is canvas
  rasterisation and transport, off the CPU bracket."*

**That split is the single most important fact for round 5 and it should drive the ranking.**
Roughly **60% of the prize is raster-thread work, not JS.** So a plan that only deletes JS is
capped at ~0.95 ms. The raster half is dominated by three things, all nameable: `ctx.filter`
blurs (3/frame), `shadowBlur`-enabled fills (**7/frame**), and one high-quality rotated 1024x1024
downscale blit (1/frame).

Geometry assumed throughout, derived from the code at 1280x720: `S = min(1280/1920, 720/1080) =
0.6667` (`hud.js:201`); boost bar `h = round(88*S) = 59`, `w = round(clamp(1280*0.315, 360S, 660S))
= 403` (`hud.js:502-503`), so `ih = 55`, `iw = 399`; flame scratch buffer `bw x bh = 559 x 193`
(`hud.js:599-600`).

---

## 3. THE CANVAS SIZE — ANSWERED FIRST, BECAUSE IT IS THE ONE THING ROUND 3 ALREADY FIXED

**It matches. Round 3's 2560x1440-over-1280x720 defect is gone and has not regressed.**

- `hud.js:195` — `dpr = clamp(globalThis.devicePixelRatio || 1, 1, Math.max(1, maxPixelRatio))`.
- `game/main.js:200` — `const hudRes = Math.max(1, Math.min(3, parseFloat(params.hudres) || 1))`,
  passed as `maxPixelRatio` at `main.js:206-207`. **Default 1.**
- `hud.js:196-197` — `canvas.width = round(W * dpr)`, `canvas.height = round(H * dpr)`.

So on the default path at a 1280x720 window the HUD backing store is exactly **1280x720**, one HUD
pixel per CSS pixel, equal to the GL drawing buffer. `#hudres=2` restores the old 2560x1440 store
with its price printed at `main.js:197-199`.

**One caveat a measuring agent must not trip over.** `main.js:473` calls `hud.resize(cssW, cssH)`
with the **CSS** size, deliberately (`main.js:471-472`: "HUD stays at full CSS window size so
resScale / the 720p cap never soften it"). So at `resScale < 1` the HUD canvas is **larger** than
the drawing buffer, and `syncHudPath()` (`main.js:399-406`) falls back to DOM compositing. Any
round-5 cell run at `resScale != 1` is measuring a HUD that is bigger than the frame. That is a
recorded decision, not a bug, but it means the redraw cost does **not** fall with the res slider.

---

## 1. COST INVENTORY OF THE PER-FRAME DRAW PATH

Entry point `draw(s)` at **`hud.js:2755-2765`**. Seven callees plus one full-canvas clear.

### 1a. Headline counts, per frame, on the `cruise` path (no crash, no banner)

| quantity | count/frame | where |
|---|---|---|
| `ctx.filter = 'blur(...)'` passes | **3** (one at full 559x193, two downscaled) | `hud.js:1017-1034` |
| **`shadowBlur`-enabled fills** | **7** | `1307, 2188, 2215, 2326, 2345, 2392, 2468` (+`2740` with a banner) |
| gradient objects created | **~26** | see 1b |
| `measureText` calls | **~90-200** | `hud.js:335` (per CHARACTER when `track != 0`), `hud.js:388` |
| `ctx.font = ...` string builds (with a `toFixed(2)`) | **~25-30** | `hud.js:326`, `hud.js:387` |
| `drawImage` calls | **~32-35** | see 1b |
| offscreen `scratch()` allocations + full clears | **6** | `hud.js:260-277`, keys `flame/mask/halo/bloom0/bloom1/plate` |
| `ctx.save()/restore()` pairs | **~60** (~35 explicit + ~25 inside `drawType`) | throughout |
| `Math.sin` via `jit`/`vnoise`/`fbm` | **~8000** | `hud.js:672-704` (250 cols x 6 fbm) + `hud.js:905-917` (250 x 2 fbm) |
| `lineTo` calls building the flame paths | **~1500** | `hud.js:705-714, 774-778, 918-922` |
| full-canvas `clearRect(0,0,W,H)` | 1 | `hud.js:2756` |
| `arc()` | 1 | `hud.js:2328` |

**`clearRect` of the whole 1280x720 canvas is NOT a cost.** perf-critic-r4's `hud-cheapdraw`
control was exactly "one `clearRect` plus one moving 40 px `fillRect`" and it measured 13.50 ms,
i.e. identical to no HUD at all. So `hud.js:2756` and layer compositing are both already free and
**must not be nominated as a target.** Only painted content costs.

### 1b. Per-callee, classified (a) cheap-per-frame / (b) changes only when a value changes / (c) STATIC forever / (d) known-expensive canvas2d

**`drawCrashState()` — `hud.js:2660-2693`.** (a). Early-returns at `:2669` when
`max(crashMix*0.9, damageMix*0.42) < 0.01` and the hit-flash branch is gated at `:2661`. **On
`cruise` this is free.** One radial gradient (`:2670`) + one full-screen `fillRect` (`:2675`) only
during damage; 14 stroked crack ticks (`:2683-2690`) only above `crashMix 0.3`.

**`drawStreetPlate(s)` — `hud.js:2419-2625`. 0.25 ms CPU, the second-largest widget.**
- (c) STATIC: the objective badge, a 9-vertex path + clip + 4-5 `fillRect` checks + stroke,
  `:2493-2518` — fixed shape at `W/2`, never moves.
- (c) effectively STATIC: the objective subtitle `:2486-2489` — `objectiveName(C)` (`:2628-2631`)
  is a pure function of the single fixed goal. It is redrawn every frame with `hard: 1.6*S`,
  `shadow: 0.9` and `outlineW: 0.10`, i.e. **5 glyph passes x ~18 characters = ~90 glyph raster
  ops for a string that never changes.**
- (b) changes only on a street change: the ink splat `:2447-2460` (2 `drawImage` of a 512x232
  texture, one mirrored), the plate body `:2462-2474` (**`shadowBlur = 12*S` fill at `:2468`** +
  gradient `:2464` + stroke), and the name/suffix type `:2477-2482` with its two `typeWidth`
  measures at `:2425-2426`. `streetOf()` (`:2104-2117`) walks the whole grid array every frame.
- (b) genuinely continuous, driven by yaw: the compass ribbon `:2520-2592`. 30 iterations, each
  doing two `destination-out` `fillRect`s with a per-tooth `globalAlpha` and 3 `jit()` calls
  (`:2551-2569`), plus up to 4 cardinal `drawType` calls and up to 4 diagonal pips. The clip rect
  at `:2534-2536` plus `destination-out` forces a save-layer.
- (a) the heading pointer `:2597-2610` — 3 `lineTo`, 2 fills. Cheap; also (c) STATIC.
- (b) the distance readout `:2612-2624` — `routeLine` + a hypot loop, then a `drawType` with
  `hard`, `shadow: 0.8`, `outlineW: 0.10`. Changes at ~0.1 km granularity, i.e. **it visibly changes
  a few times per second and is redrawn 60 times per second.**

**`drawMinimap(s)` — `hud.js:2151-2376`. 0.12 ms CPU but a large raster share.**
- (c) STATIC: the grunge splat `:2166-2170`; `'Paradise City'` `:2173-2177`; the whole plate
  back layer `:2212-2219` (**`shadowBlur = 20*S`** over a large `platePath` polygon — the widest
  blur radius in the HUD); the glass stack `:2264-2293` (linear sheen `:2270`, **radial vignette
  `:2277`**, bevel gradient `:2287`, two large `fillRect`s over `w+20S x h+20S`); the frame's two
  strokes `:2296-2310`. `platePath()` (`:2126-2149`) is re-walked every frame with per-edge
  `jit()` wobble — a few hundred points for a shape that is a constant.
- (b) changes only on district change: the district name plate `:2178-2197` — `typeWidth`,
  `roundRect`, a gradient (`:2183`), **`shadowBlur = 10*S` fill (`:2188`)**, a stroke, and a
  `drawType` with `track: 2.4*S` (per-character `measureText`, ~13 chars).
- (d) **the map tile blit `:2226-2237`.** `neededPx = MAP_SPAN * k * dpr = 1960 * 0.3254 * 1 = 638`,
  which is `> 560`, so `mapTileFor()` (`:1961-1972`) returns the **1024x1024** level and it is
  drawn under a rotate+scale `ctx.transform` **down to ~638 px with
  `imageSmoothingQuality = 'high'` (`:2230`), every frame.** A high-quality rotated 1.6:1
  downscale of a 1 Mpx source is, by inspection, the largest single non-blur raster op in the HUD.
  The half level (512) exists but is *below* what the card needs, so it is never selected.
- (b) continuous: the route polyline `:2241-2261` (3 strokes over the same path), the waypoint pin
  `:2322-2336` (**`shadowBlur = 7*S`** + `arc` + stroke), the flag pin `:2379-2413`
  (**`shadowBlur = 8*S`** + clip + 8 `fillRect` + stroke), the player chevron `:2342-2359`
  (**`shadowBlur = 8*S`**), the north pip `:2361-2373`.

**`drawFeed(s)` — `hud.js:2636-2655`.** (b). Returns at `:2642` when empty. On `cruise` it draws
`BOOST READY` or `BURNING BOOST` almost continuously: per line one `typeWidth` (`:2648`), one
`scrim()` (`:2649` -> `torn()` + **a gradient created at `:399`** + fill), and one `drawType` with
`track: 1.8*S`, i.e. ~13 per-character `measureText` calls. The content changes state a handful of
times a minute.

**`drawBoost(s)` — `hud.js:547-1097`. 0.38 ms CPU, the largest widget, and it owns all three
`ctx.filter` blurs.**
- (c) STATIC: the exhaust nozzle cap `:556-575` — `torn()` rebuilt every frame, a fill, a stroke
  and two ribs, at a fixed position.
- (a)/(d) genuinely per-frame, driven by `t`: everything from `:589` to `:1049`. Specifically:
  - `:608` `cols = max(20, round(fw/(2.4*S)))` = **249 columns** at 720p, i.e. a contour sample
    every **1.6 px**. `:672-704` runs 6 `fbm` per column (`:676, 677, 680, 689, 692, 693`) and each
    `fbm` is 2 `vnoise` = 4 `Math.sin` -> **~6000 `Math.sin`/frame** for the rails alone, plus
    `:905-917`'s filament loop at 250 x 2 fbm -> **~2000 more**.
  - `:705-714` and `:774-778` each walk 500 `lineTo`; `:918-922` another 500.
  - **12 `drawImage` of `frayTex`** into the mask (`:748-753` 3 iterations x 2, `:757-762` 3 x 2).
  - **7 `drawImage` of `flameTex`** into the flame (`:891-893` 4, `:896-898` 3).
  - **9 radial gradients** created and filled at `:821-832` — the burn-front dissolve blobs. Their
    positions come from `jit(i,...)` with **constant** seeds and are pure functions of `bx+fw` and
    `ih`; only the whole group's x-offset moves.
  - 4 more linear gradients: `:804` (soft foot), `:833` (front ramp), `:851` (body colour ramp),
    `:955` (front cool), plus `:938` when the ready sheen is up.
  - `:964` and `:978`, two full-buffer `drawImage(M.c)` (559x193 each).
  - **(d) `:1017-1034`, THE THREE ADDITIVE BLURS.** The file's own comment at `:996-1004` says
    *"THIS IS THE HUD'S WHOLE FRAME COST... 3.55 ms of a 19.15 ms frame on their own"* before the
    downscale landed. At 720p `ih = 55`, so the radii are `9.9 / 4.13 / 1.65 px` and
    `D = floor(r/MIN_SMALL_R)` with `MIN_SMALL_R = 2.0` (`:1015`) gives **D = 4, 2, and 1**. The
    third pass therefore still sets `ctx.filter = 'blur(1.65px)'` **on the main 1280x720 canvas**
    and blurs the full **559x193 = 108k px** source (`:1021-1024`), on the raster thread, every
    frame. The other two run at 140x49 and 280x97.
- (b) `:1066-1080` the `WRECKED` / `BURNOUT CHAIN` label and the `x{chain}` badge — gated, and off
  on `cruise`.
- (b) `:1085-1096` **the earn popups — see section 2.**

**`drawSpeedo(s)` — `hud.js:1104-1315`. 0.15 ms CPU.**
- (c) **STATIC, and this is the single biggest bake-once block in the file: `:1129-1211`, the
  instrument plate.** 82 lines that depend on nothing but `S`, `W`, `H` and `adv`. It contains: a
  mirrored `grungeTex` blit (`:1147`), a `scratch('plate')` allocation and clear (`:1155`), a
  `platePath` walk (`:1157`), **6 gradients** (`:1162`, `:1175`, `:1195` x4), a `grainTex` blit
  (`:1182`), a clip + fill, **4 edge-fade `fillRect`s over the whole padded buffer** (`:1194-1200`),
  **2 more `frayTex` blits** including a rotated one (`:1202`, `:1206`), and a final composite
  `drawImage` (`:1210`). **All of it is redrawn 60 times a second to produce identical pixels.**
- (c) STATIC: `'KM/H'` `:1245-1248`, the `GEAR` label `:1264-1266`, `'RPM'` `:1311-1314`, the gear
  plate's `torn()` box `:1253-1260`, and the six rev tick marks `:1288-1298`.
- (b) the gear digit `:1261-1263` (changes on gear change); the 24-cell rev strip `:1272-1286`
  (24 quads, only the on/off boundary moves); the needle `:1299-1308`, which carries
  **`shadowBlur = 5*S` (`:1307`)**.
- (b), effectively continuous: the three rolling digits `:1217-1240`. Each digit costs a clip
  (`:1229-1231`) plus 1-2 `drawType`, and `drawType` with these options (`hard: size*0.030`,
  `shadow: 0.4`, `outline`) is **5 passes per glyph**. `:1126` also does a `measureText('0')` with
  a `save`/`font`/`restore` around it, every frame, for a constant.

**`drawBanner()` — `hud.js:2698-2750`.** (b), gated at `:2699`. When live it is expensive: a
44-vertex jittered polygon with **`shadowBlur = 26*S` (`:2740`)**, a `typeWidth`, and a `drawType`
with a glow. Off on `cruise` except for the boot banner.

### 1c. `drawType` itself — `hud.js:313-381`. The type engine is the hidden multiplier

Every call: a `save`/`restore` (`:324`, `:379`), a **template-literal font string with a
`toFixed(2)`** assigned to `ctx.font` (`:326`), five state assignments (`:327-331`), and then
`:335` **`chars.map((c) => ctx.measureText(c).width)`** — which, whenever `track != 0`, measures
**every character individually, every frame**. Then it draws up to **6 passes per character**:
2 for `hard` (stroke + fill, `:352-356`), up to 3 stroke passes for shadow/glow/outline
(`:359-372`), and the fill (`:374-378`). A single `hard` + `shadow` + `outline` string of 18
characters is **~90 glyph raster operations.** Glyph advance widths are a pure function of
`(weight, size, family)` and are re-derived from scratch on every frame for every string.

---

## 2. WHAT THE USER'S Aug-5 COMMIT `5b170bb` ADDED TO THE PER-FRAME PATH

`git show 5b170bb -- game/hud.js` is +46/-2 lines in three places. **Yes, it made the redraw more
expensive, and it made it more expensive in the one widget that was already the most expensive.**

1. **The earn popups, drawn at `hud.js:1085-1096`, inside `drawBoost`.** Up to 4 live at once
   (`:2806` caps the queue). Each costs a `ctx.save`/`restore` (`:1089`, `:1095`) plus a `drawType`
   with `track: 1.8*S` **and** `glow: 'rgba(255,150,30,0.5)'` (`:1091-1094`). `track != 0` means
   per-character `measureText`; `glow` adds a fourth stroke pass. A popup string is
   `"NEAR MISS x2 +12%"`-shaped, ~17 characters, and with shadow + glow + outline + fill that is
   **~68 glyph raster ops per popup, up to ~270 with four live.** ESTIMATE: this roughly doubles
   the character count `drawType` handles per frame whenever a chain is running.
2. **How often they are live on the measured scenarios.** `traffic.drainEvents()` runs at
   **6.85-7.20 events/km** (`STATE.md`, wave-S traffic result) and perf-critic-r4 measured
   **598-602 m per `cruise` window**, so ~4 events per 6 s window against a 1.5 s popup life
   (`hud.js:2804`) — **roughly one popup is on screen for most of a `cruise` window, and the city
   and boost cells will run 2-4.** This is not a corner case; it lands squarely inside the cells
   the bar is judged on.
3. **The feed bookkeeping at `hud.js:2789-2812`** is `advance()`, not `draw()`, and is negligible
   (an allocation per event, a reverse splice loop over <=4 entries).
4. **The boost-bar state change is a small NET SAVING, not a cost.** `READY_AT` went 0.34 -> 0.97
   (`hud.js:79`) and `C_READY`/`C_BURN` were re-authored to amber (`hud.js:55-56`). `boostColours()`
   (`:515-526`) costs the same either way, but `pulse` at `hud.js:553` now only becomes non-zero at
   `shownBoost >= 0.97` instead of `>= 0.34`, so the charged-sheen block at `:934-944` — an extra
   gradient plus a `fillRect` — now runs on a small fraction of the frames it used to.
5. Everything else in the commit (`physics.js` earn chaining, `traffic.js` `heroOncoming`,
   `audio.js` horn, `boost.js` tyre smoke, `POOL 30 -> 24`, `NPC_DENSITY 0.40 -> 0.32`) is outside
   `hud.js` and outside this scout's remit; note only that the two density cuts move the baseline
   the HUD's cost is measured *against*, so **round 5 must re-take its own BEFORE at HEAD** and must
   not compare against round 4's table.

---

## 4. THE RANKED PLAN

Ranked by expected saving. **The ranking follows the 0.95 ms CPU / ~1.45 ms raster split from
`main.js:320-321`**: proposals 1, 3 and 4 attack the raster half, 2 attacks both, 5 and 6 attack
the CPU half. Every millisecond figure is an **ESTIMATE by reasoning** and must be re-derived by
measurement before it is claimed.

### P1 — Attack the boost bar's three `ctx.filter` blurs. `hud.js:1017-1034`

**Mechanism.** Three sub-changes, each separable and each with its own kill-control, in the order
they should be tried:

- **P1a. Test whether the D=1 pass is visible at all.** At 720p the third `BOOST_BLOOM` entry
  (`hud.js:73`, `[0.030, 0.14]`) has `r = 1.65 px`, so `D = 1` (`:1019`) and it runs
  `ctx.filter = 'blur(1.65px)'` over the full 559x193 buffer straight onto the main canvas
  (`:1021-1024`). But **r7 flipped the composite order so the opaque crisp body is drawn LAST**
  (`:1048`, and the rationale at `:980-992`). Inside the silhouette this pass is therefore fully
  occluded; its only visible contribution is a 1.65 px fringe outside the mask. The comment at
  `:1013-1014` claims *"the tightest pass is what tips the core to white"* — **that sentence
  predates the r7 order flip and rule 5 says do not trust it.** Delete the pass, render
  `hud-overlay`, diff. If the diff is confined to a <=2 px fringe, either delete it or fold its
  weight into the D=2 pass.
- **P1b. If P1a's fringe is real, take `MIN_SMALL_R` (`hud.js:1015`) from 2.0 to 1.2.** That makes
  `D = 1` for the third pass become `D = 1` still at 1.65/1.2 = 1.37 -> `floor` 1. So instead:
  **special-case the small-radius pass to run at D=2 with radius `r/2 = 0.83`,** which is one
  quarter of the pixels. The file's own note at `:1012-1014` warns that below ~2 texels a
  downscaled blur becomes a resample; a sub-1-texel blur of an already-soft source is close to a
  bilinear expand, which is exactly the visual risk to gate on.
- **P1c. Reduce the blurred source area.** All three passes blur the whole 559x193 buffer even
  though `padX/padY` (`hud.js:599`) reserve 80/69 px of transparent margin sized for the *widest*
  pass. The D=2 and D=1 passes only need `ceil(3r)` of margin, i.e. 13 px and 5 px. Blit a cropped
  sub-rectangle. Pure arithmetic, no pixel change.

**Expected saving (ESTIMATE): 0.4-0.9 ms.** Reasoning: the file records these three passes at
3.55 ms before the downscale landed, and the downscale left one of them at full resolution. A
1.65 px separable blur over 108k px, plus a Skia save-layer allocation, plus two more save-layers
for the small passes, is by inspection the largest identifiable item in the ~1.45 ms raster half.
P1a alone removes one full-resolution blur and one save-layer per frame.

**Risk of visual regression: P1a LOW (either it is occluded, in which case the diff proves it, or
it is not, in which case you learn that in one render); P1b MEDIUM (a stated resample hazard);
P1c NONE (identical pixels).**

**KILL-CONTROL.** `#hudbloom=<mask>` selecting which of the three `BOOST_BLOOM` entries run, plus
`#hudminr=<n>` overriding `MIN_SMALL_R` at `hud.js:1015`. Run the four cells `111` (ship),
`110` (P1a), `100`, `000`. `000` bounds the whole mechanism; the `111`->`110` delta is P1a and
nothing else. The regression gate is `node tools/shot.mjs --scene hud-overlay` at each mask,
compared pixel-for-pixel against `111`.

### P2 — Bake the three STATIC chrome groups into offscreen sprites, invalidated on resize only

**Mechanism.** Re-run the *identical* drawing code into a per-group offscreen canvas allocated at
`dpr` scale, once, and replace the per-frame block with one `drawImage`. Invalidate in `resize()`
(`hud.js:166-209`, which already bumps `gen` for exactly this class of reason) and on the one
value each group depends on.

| group | lines to lift | invalidated by |
|---|---|---|
| speedo instrument plate + fixed labels + rev ticks | `hud.js:1129-1211`, `:1245-1248`, `:1253-1260`, `:1264-1266`, `:1288-1298`, `:1311-1314` | resize only |
| minimap chrome, BACK layer | `hud.js:2166-2177`, `:2199-2219` | resize only |
| minimap chrome, FRONT layer (glass + frame) | `hud.js:2264-2310` | resize only |
| minimap district plate | `hud.js:2178-2197` | `districtOf()` changing |
| street-plate group | `hud.js:2447-2482` (splat, plate, name), `:2486-2489` (subtitle), `:2493-2518` (badge) | `streetOf()` / goal changing |

**What this deletes from every frame:** **5 of the 7 `shadowBlur` fills** (`:1307` stays,
`:2188` becomes per-district, and `:2215`, `:2468` go entirely along with `:2326/:2345/:2392`
being left for P3); **~11 of the ~26 gradients**; **~9 `drawImage`**; one `scratch()` allocation
and clear; two `platePath()` walks; the `~90 glyph raster ops` of the constant objective subtitle;
and the per-frame `measureText` for every fixed string.

**Expected saving (ESTIMATE): 0.4-0.8 ms.** Reasoning: it removes **at most** the 0.25 (street
plate) + 0.15 (speedo) + 0.12 (minimap) = **0.52 ms** of measured CPU, of which realistically
60-80% is static, so ~0.3-0.4 ms of CPU; plus the raster share of two wide-radius `shadowBlur`
fills (20*S and 12*S) and two full-card gradient `fillRect`s, which I cannot bound but which is
the same order.

**Risk of visual regression: LOW-MEDIUM, with three specific hazards to design against.**
(i) The offscreen must be allocated at `dpr` scale with the same `setTransform` as `hud.js:200`,
or the chrome softens by one resample. (ii) The minimap chrome is drawn *inside* a `CARD_ROT`
rotation (`hud.js:2160-2163`) and the front layer is drawn *inside* the plate clip
(`hud.js:2221-2223`): bake both in unrotated card space, apply the rotation to the `drawImage`,
and keep the clip for the dynamic content between them. (iii) The street splat is a two-pass
mirrored composite at `globalAlpha 0.9` (`hud.js:2457-2459`) — bake the composite, not the source.
The gate is `hud-overlay` being **byte-identical**; anything less than byte-identical means one of
the three hazards was hit.

### P3 — Replace the 4 remaining moving `shadowBlur` fills with pre-rendered glow sprites

**Mechanism.** `hud.js:1307` (rev needle), `:2326` (waypoint pin), `:2345` (player chevron),
`:2392` (flag pin). In every case the shape, the blur radius, the shadow colour and the offset are
**constant**; only the position moves. Bake shape-plus-its-own-shadow into a small sprite once
(sized `bounds + 3*blur`), then blit at the moving position with the shadow offset folded into the
sprite's anchor. `shadowBlur` is the most expensive single canvas2d feature — Skia re-runs a blur
over the shape's bounding box on every fill — and this reduces four of them to four small
`drawImage`s.

**Expected saving (ESTIMATE): 0.15-0.4 ms.** Reasoning: four blurred fills per frame at radii
5-8*S over small shapes. Smaller than P1 or P2 because the areas are small, but it is pure raster
and it is the last `shadowBlur` in the frame once P2 lands.

**Risk: LOW.** Two things to hold: the flag pin's `globalAlpha = off ? 0.9 : 1` (`hud.js:2382`)
must be applied to the blit, not baked in; and blitting at fractional positions resamples, so
either bake at 2x and blit at the same fractional coordinate (which is what the shadow already
did) or accept and diff. **This one must be pixel-diffed, because a pre-blurred sprite blitted at
a fractional offset is NOT identical to a live shadow, it is close.** If the diff is not zero,
this is the proposal to drop.

### P4 — Stop the minimap tile blit from doing a 1.6:1 high-quality rotated downscale every frame

**Mechanism.** `hud.js:2226-2237` selects the 1024 level because `neededPx = 638 > 560`
(`hud.js:1971`) and then draws it down to ~638 px with `imageSmoothingQuality = 'high'`
(`hud.js:2230`) under a rotation. **Bake a third level, once, at exactly the size the card needs**
— produced by the same `high`-quality downsample the per-frame code is doing, just done once into
a `mapLevels[2]` in `mapTileFor()` (`hud.js:1961-1972`), keyed on `round(neededPx)`. The per-frame
blit then becomes a ~1:1 rotation, where `high` costs almost nothing.

**Expected saving (ESTIMATE): 0.1-0.3 ms.** Reasoning: a 1 Mpx mitchell-filtered rotated downscale
per frame is a large raster item; a 1:1 rotated blit of a 638² source is a fraction of it.

**Risk: LOW, and it is the cleanest of the six**, *provided the extra level is produced by the
identical downsample*. Then the per-frame source pixels are bit-identical to what the current path
computes, and only the resample-then-rotate ordering changes. Diff `hud-overlay`; expect a
sub-1/255 difference from the ordering, not a structural one.

### P5 — Give `drawType` a glyph-metrics cache. `hud.js:313-381` and `hud.js:383-391`

**Mechanism.** `hud.js:335` calls `ctx.measureText` **per character, per call, per frame** whenever
`track != 0`, and `hud.js:388` measures again in `typeWidth`. `hud.js:326` and `:387` build a new
font string with a `toFixed(2)` every call. Glyph advances are a pure function of
`(weight, size, family)`. Add a `Map` keyed on `${weight}|${size.toFixed(2)}|${family}` holding a
per-character width map plus the pre-built font string. After the first frame this removes
**~90-200 `measureText` calls and ~30 string allocations per frame** and leaves the drawing
untouched.

**Expected saving (ESTIMATE): 0.1-0.25 ms**, all of it in the CPU half. Part of it is subsumed by
P2 (the static strings go away entirely); what remains live is the rolling digits, the compass,
the feed and — the largest — the earn popups, which are the newest and most character-heavy strings
in the HUD (section 2).

**Risk: NONE to the pixels** — the cache returns the same numbers the API would. The only hazard is
a late-loading webfont invalidating the metrics; the family list (`hud.js:317`) is system faces
only, but build the cache lazily on first use rather than at construction so it cannot be primed
before layout.

### P6 — Two small, zero-visual-risk cuts in `drawBoost`, and one that is NOT zero-risk

**P6a (ship it).** `hud.js:821-832` creates **9 radial gradients** and fills 9 rects every frame for
the burn-front dissolve blobs. Their offsets come from `jit()` with constant seeds and are pure
functions of `ih`; the whole group simply translates with `bx + fw`. Bake the 9-blob eraser into
one small sprite once per `ih`, and blit it with `globalCompositeOperation = 'destination-out'` at
`bx + fw`. A `destination-out` blit of a black-on-transparent sprite is arithmetically identical to
the 9 `destination-out` gradient fills. **ESTIMATE 0.05-0.15 ms; visual risk NONE.**

**P6b (ship it).** `hud.js:851-875` rebuilds the body-colour ramp every frame with 8 `addColorStop`
calls. Its coordinates are functions of `ih` only and its stops are functions of `col`, which comes
from `boostColours()` (`hud.js:515-526`) and is constant for long runs. Cache keyed on
`col.core|col.edge|col.tip`. **ESTIMATE <0.05 ms; visual risk NONE.** Same for `hud.js:1126`'s
`measureText('0')`, which measures a constant every frame.

**P6c — DO NOT SHIP WITHOUT A DIFF, and I am listing it last deliberately.** `hud.js:608`
`cols = max(20, round(fw / (2.4 * S)))` gives **249 columns at 720p, a contour sample every
1.6 px**, driving ~8000 `Math.sin` and ~1500 `lineTo` per frame. Halving it would halve the largest
pure-JS item in the file. **But `hud.js:636-637` states explicitly that the rails are authored to
fray at 6-12 px and that this pitch is a measured, reference-derived property**, and waves K-R paid
for it. This is the one proposal in this file that can move the visual bar, and the visual bar is a
regression gate. **My recommendation is to leave it alone unless P1-P5 come up short**, and if it
is tried, to try it as `#hudcols=<n>` with a full `hud-overlay` diff at every value, not as a
shipped constant change.

### Summary of the plan

| # | mechanism | file:line | ESTIMATE | visual risk |
|---|---|---|---|---|
| P1 | boost bar's 3 `ctx.filter` blurs; test whether the D=1 pass is even visible | `hud.js:1015-1034`, `:73` | 0.4-0.9 ms | a LOW / b MED / c NONE |
| P2 | bake the 3 static chrome groups | `hud.js:1129-1211`, `:2166-2219`, `:2264-2310`, `:2447-2518` | 0.4-0.8 ms | LOW-MED |
| P3 | 4 moving `shadowBlur` fills -> glow sprites | `hud.js:1307, 2326, 2345, 2392` | 0.15-0.4 ms | LOW |
| P4 | bake the map tile at the size the card needs | `hud.js:1961-1972`, `:2226-2237` | 0.1-0.3 ms | LOW |
| P5 | glyph-metrics + font-string cache in `drawType` | `hud.js:326, 335, 387, 388` | 0.1-0.25 ms | NONE |
| P6a/b | bake the 9 burn-front blobs; cache the body ramp | `hud.js:821-832`, `:851-875`, `:1126` | 0.05-0.2 ms | NONE |
| P6c | coarsen the flame contour pitch | `hud.js:608` | 0.1-0.15 ms | **HIGH — do not ship blind** |

**These do not simply add up to 2.40 ms and must not be claimed to.** They overlap (P2 removes
static strings that P5 would otherwise have cached; P2 removes 3 of the `shadowBlur` fills P3
addresses), and the honest target is the difference between HUD-live 15.90 and
HUD-dirtied-but-cheap 13.50 on `cruise`, measured at 1280x720 ratio 1 dpr 1 resScale 1 with the
drawing buffer asserted, three runs a cell, reporting **p50 AND delivered fps AND share over
16.7 ms**.

---

## 5. KILL-CONTROLS, one per proposal

Each is one runtime toggle that isolates **that** mechanism from its neighbours. All should be
`#hash` params read the same way `#hudres` and `#hudgl` are (`main.js:200`, `:205`) and routed into
`createHud`'s options object (`main.js:206-207`), so no measurement depends on an edit.

| proposal | kill-control | what it proves, and what it rules out |
|---|---|---|
| P1 | `#hudbloom=<3-bit mask>` over `BOOST_BLOOM` (`hud.js:73`), plus `#hudminr=<n>` for `MIN_SMALL_R` (`hud.js:1015`) | `000` bounds the entire blur stack. `111`->`110` is the D=1 pass **alone** — it cannot be confused with the mask, the fray, the fbm loops or the filament, all of which still run. `#hudminr` separates "fewer pixels blurred" from "fewer passes". |
| P2 | `#hudbake=speedo,map,plate` (comma list; absent = live path) | Each group toggles alone, so the speedo plate's saving cannot be credited to the map's. Ruling out the confound that matters: **run `#hudbake=all` with `#hudbloom=000` too** — if the two savings are not additive, one of them is really measuring the same raster-thread queue. |
| P3 | `#hudshadow=0` disables the 4 sprite paths and restores live `shadowBlur` | Isolates `shadowBlur` from the baking in P2: P2 with `#hudshadow=1` still pays the 4 moving shadows, so the delta between `#hudbake=all,#hudshadow=1` and `#hudbake=all,#hudshadow=0` is `shadowBlur` and nothing else. |
| P4 | `#hudmaplvl=0` forces `mapTileFor()`'s current 1024-and-downscale path | The map's chrome (P2) and its tile blit (P4) are the two halves of the minimap's cost and this separates them. If `#hudmaplvl=0` is worth 0.00 ms then the 1024 blit was never the item and the minimap's cost is its chrome. |
| P5 | `#hudtextcache=0` | Isolates `measureText` from glyph RASTERISATION. The cache removes measurement but draws exactly the same glyph passes, so if the saving is near zero the cost was rasterising the type, not measuring it — which redirects the next round at `drawType`'s 6-pass loop (`hud.js:359-378`) rather than at its metrics. |
| P6a/b | `#hudgradcache=0` | Restores the 9 per-frame radial gradients and the per-frame body ramp. Small by design; the value of the control is showing it is small, so nobody re-nominates gradient allocation later. |
| P6c | `#hudcols=<n>` | Overrides `hud.js:608`. **Pair every value with a `hud-overlay` render**, because this is the only knob here that is allowed to move a pixel and the visual bar is a regression gate. |

**One control this round must also run, and it is the honest bound on everything above:**
re-take perf-critic-r4's `hud-cheapdraw` cell at HEAD. Round 4's 13.50 ms floor was measured before
the user's Aug-5 commits changed `POOL`, `NPC_DENSITY`, `boost.js`'s trail buffer and the HUD's earn
popups. **The floor may have moved, and every saving in this file is measured against it.**

---

## 6. `game/main.js`'s `tick()` — other per-frame MAIN-THREAD work

I looked for cheap-to-remove main-thread (not GPU) work in `tick()` (`main.js:632-718`) and the rAF
loop (`main.js:1004-1013`). **There is nothing here of the same order as the HUD, and I am reporting
that as the finding rather than inventing a target.** Three things are worth writing down:

1. **`reassertKeyDir(s.pos)` — `main.js:683`, body at `:597-610`. Genuinely-static work in a
   per-frame path.** `_keyDir.setFromSphericalCoords(...)` with two `degToRad` calls recomputes a
   **constant** direction vector every frame: `el` and `az` come from `sky.preset`, which changes
   only on `applyTimeOfDay()`. Only `focus` and `dist` move. The unit vector could be cached at
   preset-change time, leaving a `set()` and `updateMatrixWorld()`. **ESTIMATE: microseconds. Not
   worth a round, but it is the same class of defect as the HUD's static redraw and if anyone
   touches this function they should fix it while they are there.**
2. **~6 short-lived object literals per frame**, at `main.js:658-661` (`car.update`), `:669-673`
   (`boostFx.update`), `:691-695` (`hud.update`), `:704-717` (`audio.update`, which also allocates
   a nested `listener` object at `:711-716`). At 60 fps that is ~360 objects/s of nursery churn.
   **This will not move p50.** It is a plausible contributor to the long-frame share and the p99,
   which `STATE.md` names as a **separate defect that no p50 fix will touch** — so if round 5 opens
   the p99, hoisting these to module-scope scratch objects is the cheapest first thing to try, and
   it is measurable with a GC-count observer rather than by guessing. **Unmeasured.**
3. **`crash.update(0)` at `main.js:662`** runs a second crash update per frame, but only while
   `crash.active`, and its comment records why (re-assert the wreck pose after `car.update`). It
   cannot affect `cruise`, `corner` or `city`. Leave it.

Everything else in `tick()` — `physics.step`, `world.update`, `traffic.update`, `sky.update`,
`camRig.update` — is subsystem work with its own owner and its own prior attribution in
`verdicts/wave-s/perf-r2.md`; none of it is "cheap to remove" in the sense this scout was asked for.

```progress-metrics
scope: STATIC analysis only, ZERO measurements taken (a peer agent owns the machine)
HUD redraw to attack: 2.40 ms on cruise @ 1280x720 ratio 1 (quoted, perf-critic-r4)
split of that: 0.95 ms main-thread CPU / ~1.45 ms raster+transport (quoted, main.js:320)
shadowBlur-enabled fills per frame: 7 (hud.js:1307,2188,2215,2326,2345,2392,2468)
ctx.filter blur passes per frame: 3, one still full-res 559x193 (hud.js:1017-1034)
gradients created per frame: ~26; measureText calls per frame: ~90-200
HUD canvas at 1280x720: 1280x720, dpr cap 1 - matches the frame (hud.js:195, main.js:200)
```
