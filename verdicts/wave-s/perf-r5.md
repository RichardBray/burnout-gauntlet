# wave-s/perf-r5 — the sun's depth map

Round 5 performance builder. This file was opened **before any code edit and before any
measurement**, and appended as the work happened (process rule 1).

## 0. Machine state and tree state, stated up front

**I RAN ALONE. No peer agent measured this round; the brief says so and I checked it myself.**

At start, before touching anything:

```
uptime -> 13:39  up 18 days, 3:50, 2 users, load averages: 2.54 3.56 4.60
ps aux | grep -iE 'chromium|playwright'  ->  0 lines
```

Re-checks are recorded at the head of every measurement section.

Tree: HEAD `2c54b2a`. `git status --short` -> ` M driver.log` only. **No inherited edits in
`game/` at all.** Nothing to justify or revert.

(sections appended below as the work happened)

---

## 1. RESUMED, session 19. Machine state re-checked at the head of this section.

```
uptime -> 14:44  up 18 days, 4:55, 2 users, load averages: 6.74 7.93 8.22
ps aux | grep -iE 'chromium|playwright'  ->  0 lines
```

**No peer chromium, no peer playwright. I RAN ALONE.** The machine is not *quiet*, though, and that
is a different thing: `WindowServer` 18.1% and **Camtasia 15.6%** are resident (the user is screen
recording), which is the same weather the killed builder recorded in `tools/_pr5.mjs:96-105`. That
is handled by round-robin interleaving and best-of-rounds, not by pretending it is not there.

Tree at resume: HEAD `dc1a3e4`, with the killed builder's **uncommitted** `game/hud.js` (+66) and
`game/main.js` (+6) on disk. Section 0 above says "no inherited edits" — that was true when it was
written, before the same builder made them. They are inherited now and section 2 is their audit.

## 2. STEP 1 — THE INHERITED GLYPH-METRICS CACHE IS FATALLY BROKEN. IT DOES NOT SHIP.

**It never reached the byte-identical gate. It does not survive boot.**

### 2a. The defect: a duplicate `function advance` declaration shadows the whole mechanism

```
game/hud.js:137   function advance(e, s)     <- the cache helper the change added
game/hud.js:2823  function advance(dt, s)    <- the HUD's per-frame STATE advance, already there
```

Both are `function` declarations **in the same function scope** (`createHud`'s body). JavaScript
hoists both and **the later declaration wins**, unconditionally, for every call site in the file.
So the three call sites the change added —

- `hud.js:386` `const widths = chars.map((c) => advance(fe, c));`
- `hud.js:441` `const w = advance(fe, str) + track * (str.length - 1);`
- `hud.js:1182` `const adv = advance(advFe, '0') * opts.condense * 0.995;`

— do **not** call the cache. They call `advance(dt, s)` with `dt` = a font-cache **object** and
`s` = a single **character string**. That function returns `undefined`, so every measured width is
`undefined` and every derived number is `NaN`. Worse, it is not a pure read: it *mutates the HUD's
animation state*. `Math.min(fontCacheObject || 0, 0.1)` is `NaN`, so `shownSpeed`, `shownBoost`,
`burnMix`, `chainMix`, `crashMix`, `damageMix` and `t` are all damped to `NaN`, ~90-200 times per
frame, by the code that was supposed to be measuring text.

The cache helper at `hud.js:137` is unreachable dead code. **`fontCache` is never read.**

### 2b. Proved by boot, not by reading. Rule 4: `lint ok` does not mean runnable.

`bash tools/lint.sh` passes on this tree. The page does not:

```
node /tmp/boot.mjs '#nomenu=1' '#nomenu=1&hudcache=0'
  #nomenu=1             ready  errors=1
      SyntaxError: Failed to execute 'addColorStop' on 'CanvasGradient':
      The value provided ('rgba(120,10,6,NaN)') could not be parsed as a color.
  #nomenu=1&hudcache=0  ready  errors=1
      SyntaxError: ... ('rgba(120,10,6,NaN)') ...
```

Isolated further with a fresh `createHud` driven by a scripted state (`tools/_pr5-hudgate.mjs`),
the HUD throws outright on its **first** `update()`:

```
TypeError: Cannot read properties of undefined (reading '0')   at drawSpeedo (hud.js:1215)
DBG font="740 74.67px Helvetica Neue, ..."  ctx.measureText('0').width = 41.5165  (fine)
    advance(advFe,'0') -> undefined   advFe.w.get('0') -> undefined   adv = NaN
```

`adv` is `NaN` -> `pL`/`pW` are `NaN` -> `platePath()` returns an **empty** array (`n =
Math.max(2, Math.round(NaN))` is `NaN`, so its inner loop never runs) -> `pPts[0]` is `undefined`.
The instrument printed the raw `measureText` beside the cached value on the same line, which is what
separates "the font string is wrong" from "the wrong function was called": the font is fine, the
call is not.

### 2c. THE KILL-CONTROL DOES NOT KILL IT. This is the part that matters most.

`#hudcache=0` sets `textCache: false`, which only changes the **first line of the dead helper**.
The call sites still resolve to `hud.js:2823`. **Both cells above fail identically.** So the
control that the whole measurement plan depended on could not have produced a null result, could
not have produced a paired A/B, and — had a frame-time number been taken through it — would have
compared a broken HUD against a broken HUD and read as `0.00 ms, no effect`.

That is `STATE.md` permanent rule 3 exactly: a metric satisfied without the thing it claims to
measure. **This is the fifth time in this project and it is the reason the byte-identical gate is
run before any frame-time number, not after.**

### 2d. Verdict on the inherited state

**REVERTED. Not because the mechanism is wrong — P5 is still a legitimate target — but because what
is on disk is a fatal defect with an inoperative kill-control, and the brief's own rule is that an
unmeasured edit nobody can justify gets reverted, never inherited silently.**

BEFORE (on disk, killed builder, uncommitted):
- `game/hud.js:97` `export function createHud(container, { layout, maxPixelRatio = 1, attached = true, textCache = true } = {})`
- `game/hud.js:137` `function advance(e, s) {` **(duplicate declaration)**
- `game/hud.js:386` `const widths = chars.map((c) => advance(fe, c));`
- `game/main.js:207` `const hudCache = params.hudcache !== '0';`

AFTER (reverted to HEAD `dc1a3e4`):
- `game/hud.js:97` `export function createHud(container, { layout, maxPixelRatio = 1, attached = true } = {})`
- `game/hud.js:335` `const widths = chars.map((c) => ctx.measureText(c).width);`
- `game/main.js` — no `hudcache` parse

The correct fix is a one-token rename (`advance` -> `glyphAdv`); it is re-landed cleanly in
section 3 below and held to the same gate, so the mechanism gets its honest measurement rather
than being thrown away with the bug.

## 3. THE CACHE, RE-LANDED CORRECTLY, AND IT PASSES ITS OWN GATE

One-token fix, plus a comment recording the trap so nobody re-lands it:

| | BEFORE (killed builder, on disk) | AFTER (`game/hud.js`) |
|---|---|---|
| declaration | `hud.js:137` `function advance(e, s) {` | `hud.js:150` `function glyphAdv(e, s) {` |
| `drawType` | `hud.js:386` `chars.map((c) => advance(fe, c))` | `hud.js:399` `chars.map((c) => glyphAdv(fe, c))` |
| `typeWidth` | `hud.js:441` `advance(fe, str)` | `hud.js:454` `glyphAdv(fe, str)` |
| speedo tabular advance | `hud.js:1182` `advance(advFe, '0')` | `hud.js:1195` `glyphAdv(advFe, '0')` |

`hud.js:2836` `function advance(dt, s)` — the HUD's state step — is **untouched**. Everything else
the killed builder wrote (`fontEntry`, the `#hudcache=0` parse at `main.js:207`, the resize and
`document.fonts.ready` invalidations) is kept as written.

Boots clean at both settings, which the broken version did not:

```
node /tmp/boot.mjs '#nomenu=1' '#nomenu=1&hudcache=0'
  #nomenu=1              ready  errors=0
  #nomenu=1&hudcache=0   ready  errors=0
```

### 3a. THE BYTE-IDENTICAL GATE — `tools/_pr5-hudgate.mjs`. PASS, 13/13.

Two HUDs are built from the **same module in the same page**, one `textCache: true` and one
`textCache: false` (exactly what `#hudcache=0` sets), and driven through an **identical** scripted
sequence of `update(dt, s)` calls. This is deliberately not a two-page comparison: the flame
contour, the compass and the rolling digits are functions of `t` and of the pose, so two boots
would differ for reasons that have nothing to do with the cache. `hud.js` has no randomness
(`jit()` is a deterministic hash) and loads no images, so a fresh HUD on a fixed script is
bit-deterministic. Backing stores compared with `getImageData` over all 921 600 pixels x 4
channels.

```
# draw generations A/B: 198 / 198
# measureText calls in ONE steady-state frame: cache ON 1 | cache OFF 130 -> 129 removed per frame
  IDENTICAL  warm-t (flame off phase 0)                   diffPx 0  maxChannelDelta 0
  IDENTICAL  speed 1 digit                                diffPx 0  maxChannelDelta 0
  IDENTICAL  speed 2 digits                               diffPx 0  maxChannelDelta 0
  IDENTICAL  speed 3 digits                               diffPx 0  maxChannelDelta 0
  IDENTICAL  speed 4 digits                               diffPx 0  maxChannelDelta 0
  IDENTICAL  boost just under READY_AT                    diffPx 0  maxChannelDelta 0
  IDENTICAL  boost at/over READY_AT (ready sheen + feed)  diffPx 0  maxChannelDelta 0
  IDENTICAL  burning boost (flame contour live)           diffPx 0  maxChannelDelta 0
  IDENTICAL  earn popups x4, mixed types/mults            diffPx 0  maxChannelDelta 0
  IDENTICAL  chain + popups still live                    diffPx 0  maxChannelDelta 0
  IDENTICAL  crash + damage                               diffPx 0  maxChannelDelta 0
  IDENTICAL  recover, damage decaying                     diffPx 0  maxChannelDelta 0
  IDENTICAL  moved: different street/district/yaw         diffPx 0  maxChannelDelta 0

GATE PASS: 13/13 HUD states BYTE-IDENTICAL with the cache on vs off.
```

**`diffPx 0` means ZERO differing pixels out of 921 600, not "below a threshold".** The visual
regression gate is met by construction and by measurement. The spread covers every string the HUD
can draw — 1/2/3/4-digit speeds through the tabular advance, the feed's boost strings, all five
earn-popup types with multipliers (the `glow` path), a banner, a crash/damage screen, and a move
that changes street, district and heading.

**The mechanism is proved LIVE, not merely harmless**, by the `measureText` counter on the last
line: a cache that is never consulted would also pass a byte-identical gate. **129 of 130
`measureText` calls per frame are gone**, which sits exactly where the scout's static count
(90-200/frame, `perf-r5-scout.md` section 1a) said it would.

## 4. STEP 2 — THE PAIRED A/B. **UNRESOLVED, AND THE TWO ESTIMATORS DISAGREE IN SIGN.**

`tools/_pr5.mjs`, cruise, 1280x720 REAL pixels, `pixelRatio 1`, `devicePixelRatio 1`,
`resScale 1`, buffer asserted on the driver at the END of every window (the run THROWS rather than
printing if `gl.drawingBufferWidth/Height` is not exactly 1280x720). Cells run **round-robin**, one
fresh cold page each, six rounds, so both cells see the same machine weather. 8 s windows,
~590-600 m driven per window in every single cell (a parked car is the cheapest fake).

**The patch-applied probe, printed on every window** (round 5's methodology note — Chromium caches
modules despite `no-store`, so an unapplied patch must not be readable as a null result):

```
[none]             measureText 0.1 calls/frame   hudcache flag on URL: ON (default)
[none#hudcache=0]  measureText 88.6 calls/frame  hudcache flag on URL: OFF (#hudcache=0)
```

Both cells did what they claimed. Now the frame time:

| cell | p50 per round (ms) | med | **best** | delivered fps (med) | % over 16.7 (med) | p99 (med) |
|---|---|---|---|---|---|---|
| `none` (cache ON, ships) | 10.20 / 11.70 / 20.30 / 9.70 / 11.50 / 10.40 | 11.50 | **9.70** | 62.8 | 35.2% | 55.1 |
| `none#hudcache=0` (cache OFF) | 24.30 / 10.00 / 11.10 / 10.70 / 9.80 / 9.90 | 10.70 | **9.80** | 82.3 | 15.9% | 61.4 |

All at **1280x720, pixelRatio 1, devicePixelRatio 1, resScale 1.**

**SIGNED delta (off minus on; positive = the cache helps):**
- best-of-rounds: **+0.10 ms**
- median-of-rounds: **-0.80 ms** (the cache reads SLOWER)

**The two estimators disagree in SIGN, so by `tools/_pr5.mjs`'s own stated rule this cell is
UNRESOLVED and is not claimed in either direction.** The round-to-round spread inside a single
unchanged cell is **9.70 to 20.30 ms** — larger than the entire quantity being measured by an order
of magnitude. Reporting `+0.10 ms` off that would be a number with no measurement under it.

## 5. SIZING IT WITH CPU ATTRIBUTION — `tools/_pr5-hudcpu.mjs`. STILL 0.00 ON THE BEST ROUNDS.

**This is ATTRIBUTION, not a result, and it is not the headline.** A `performance.now()` bracket is
forbidden as a frame-time claim (brief; `STATE.md` permanent rule 3) because GPU work is pipelined.
It is used here for the one thing it is valid for: the glyph cache is a **pure-CPU** mechanism —
it deletes `measureText` calls and string builds and changes not one drawing call — so its whole
possible effect lives inside the scout's **0.95 ms** main-thread half. Same interleaved round-robin,
same buffer assertion, cruise, 4 rounds, bracket installed only AFTER the warm window.

| cell | `hud.update` CPU p50 per round (ms) | med | **best** | mean (med) | measureText/frame |
|---|---|---|---|---|---|
| cache ON (ships) | 0.800 / 0.800 / 0.800 / 1.100 | 0.800 | **0.800** | 0.891 | 0 |
| cache OFF (`#hudcache=0`) | 0.800 / 0.900 / 1.400 / 1.100 | 1.100 | **0.800** | 1.331 | 88 / 84 / 86 / 86 |

**SIGNED delta (off minus on):** p50-of-medians `+0.300 ms`, mean-of-medians `+0.440 ms`,
**best-of-rounds `0.000 ms`.**

Best-of-rounds is the estimator to lean on and `tools/_pr5.mjs:288-294` already says why: **every
source of interference on this machine is ADDITIVE to frame time**, so the minimum across rounds is
the closest any round got to the machine's real throughput, while a median is a median of
interference. On the two quietest rounds the two cells read **the same 0.800 ms**, and Chromium
clamps `performance.now()` here to 0.1 ms, so the honest statement is:

**Removing 129 of 130 `measureText` calls per frame changes the HUD's main-thread CPU by less than
one clock tick — 0.000 ms best-of-rounds, and at most ~0.1 ms.**

## 6. VERDICT ON P5: **REVERTED. `measureText` WAS NOT THE COST.**

The brief's rule is explicit — *if a mechanism measures at ~0.00, SAY SO and revert it* — and this
one measures at 0.00 on the estimator that removes interference, while its frame-time A/B cannot
resolve it in either direction. It is reverted.

```
git checkout -- game/hud.js game/main.js     # back to HEAD dc1a3e4, boots clean, 0 errors
git status --short  ->  no modified file in game/
```

BEFORE (in my working tree, after the section-3 repair) / AFTER (shipped, = HEAD `dc1a3e4`):

| file:line | BEFORE | AFTER |
|---|---|---|
| `game/hud.js:97` | `createHud(container, { layout, maxPixelRatio = 1, attached = true, textCache = true } = {})` | `createHud(container, { layout, maxPixelRatio = 1, attached = true } = {})` |
| `game/hud.js` | `fontCache` / `fontEntry()` / `glyphAdv()` present (+79 lines) | absent |
| `game/hud.js:335` | `chars.map((c) => glyphAdv(fe, c))` | `chars.map((c) => ctx.measureText(c).width)` |
| `game/hud.js:388` | `glyphAdv(fe, str)` | `ctx.measureText(String(text)).width` |
| `game/hud.js:1126` | `glyphAdv(advFe, '0')` | `ctx.measureText('0').width` |
| `game/main.js:207` | `const hudCache = params.hudcache !== '0';` | absent |
| `game/main.js:208` | `... attached: !hudGl, textCache: hudCache,` | `... attached: !hudGl,` |

**This is the result the scout's kill-control was designed to produce, and it is worth more than a
win.** `perf-r5-scout.md` section 5 wrote the redirect in advance: *"if the saving is near zero the
cost was rasterising the type, not measuring it — which redirects the next round at `drawType`'s
6-pass glyph loop (`hud.js:359-378`) rather than at its metrics."* That is now measured, not
predicted. **P5 is closed and must not be re-nominated.** The type in this HUD is expensive to
RASTERISE (up to 6 stroke/fill passes per glyph, ~90 glyph raster ops for an 18-character string),
and it is free to MEASURE.

## 7. STEP 3 — THE FLOOR, RE-TAKEN AT HEAD. **IT MOVED, A LOT, AND SO DID THE PRIZE.**

Round 4's `hud-cheapdraw` control carried over **verbatim** from `tools/_pc4.mjs:53-75` into
`tools/_pr5.mjs` (layer present in the DOM **and dirtied every frame**, with the expensive drawing
gone: one `clearRect` plus one 40 px `fillRect` that moves one pixel per frame). All four cells
round-robin in **one** interleaved run, three rounds, so the floor and the live HUD saw identical
weather. cruise, 1280x720, ratio 1, dpr 1, resScale 1.

| cell | p50 per round (ms) | **best** | delivered fps @ best | % over 16.7 @ best |
|---|---|---|---|---|
| `none` — HUD live | 10.70 / 12.10 / 21.10 | **10.70** | 83.6 | 6.9% |
| `none#hudcache=0` | 10.90 / 20.30 / 14.80 | **10.90** | 84.2 | 5.3% |
| `hud-cheapdraw` — layer present + dirtied, drawing gone | 8.80 / 11.10 / 11.20 | **8.80** | 100.4 | 2.0% |
| `hud-off` — no draw, no composite | 13.00 / 9.10 / 11.40 | **9.10** | 88.7 | 12.4% |

Three things come out of this and all three are numbers, not arguments:

1. **The floor is 8.80 ms at HEAD, not round 4's 13.50 ms.** The user's Aug-5 commits
   (`POOL` 30 -> 24, `NPC_DENSITY` 0.40 -> 0.32) moved the whole machine under the HUD. **Round 4's
   13.50 must not be quoted again and nothing may be measured against it.** The scout was right to
   demand this re-take.
2. **The whole HUD redraw is now worth 10.70 - 8.80 = 1.90 ms on cruise**, down from round 4's
   2.40. That is the total remaining prize for P1/P2/P3/P4/P6 combined, and it is the number every
   later saving is a fraction of.
3. **Compositing the layer is still free, re-confirmed at HEAD.** `hud-off` (9.10) is *above*
   `hud-cheapdraw` (8.80) — a 0.30 ms difference of the WRONG SIGN, i.e. noise. Removing the layer
   entirely buys nothing over keeping it and dirtying it every frame. **`clearRect` of the whole
   1280x720 canvas remains free and must not be nominated**, exactly as round 4 found and the scout
   restated.

## 8. THE BAR TABLE AT HEAD, AFTER THE REVERT. Four of five cells now hold 60 fps; one does not.

This is the **shipped** tree (`dc1a3e4`, nothing of mine in `game/`), measured after the revert so
it is the tree a critic will find. `tools/_pr5.mjs`, three rounds a scenario, one fresh cold page
per round, buffer asserted on the driver at the end of every window. This was a quiet window —
the per-round spread is 0.1-1.6 ms, against the 10 ms spread section 4 had to fight — and every
cell drove 385-669 m, so nothing here is a parked car.

**All figures at 1280x720 REAL pixels, `pixelRatio 1`, `devicePixelRatio 1`, `resScale 1`,
`renderSize {"w":1280,"h":720,"cssW":1280,"cssH":720,"internalW":1280,"internalH":720,"cap":720,
"pixelRatio":1,"devicePixelRatio":1}`.**

| scenario | p50 per round (ms) | p50 med | p50 best | **delivered fps** (med) | **% frames over 16.7 ms** (med) | p99 med |
|---|---|---|---|---|---|---|
| corner | 10.60 / 10.90 / 9.00 | **10.60** | 9.00 | 84.5 | **8.2%** | 34.6 |
| cruise | 10.00 / 9.80 / 9.70 | **9.80** | 9.70 | 96.8 | **3.3%** | 30.0 |
| city | 12.80 / 12.90 / 12.90 | **12.90** | 12.80 | 74.5 | **3.6%** | 32.8 |
| boost | 13.90 / 14.20 / 14.20 | **14.20** | 13.90 | 69.0 | **8.1%** | 34.4 |
| night-wet | 18.90 / 17.20 / 17.90 | **17.90** | 17.20 | 47.8 | **61.9%** | 47.5 |

**Read the three columns together, because `p50 <= 16.7 ms` is NOT `60 fps sustained` and this
table is the demonstration of why.** `corner` and `boost` both hold p50 under 16.7 while dropping
8% of their frames past it; `night-wet` holds a p50 of 17.90 and drops **62%** of its frames, which
is a different kind of failure and not a marginal one.

- **corner, cruise, city, boost: the bar is MET on p50 and delivered fps.** Against the wave's
  opening baseline (p50 41.20 ms, 82.9% over 16.7) these are 3-4x faster.
- **night-wet: the bar is MISSED, and it is now the ONLY cell that misses it.** 17.90 ms p50, 47.8
  fps delivered, 61.9% of frames over 16.7. **That is where round 6 should go, and it is not the
  HUD** — the HUD costs the same 1.90 ms in every cell (its canvas is sized from CSS pixels at
  `main.js:473`, so its cost does not fall with anything), and 1.90 off 17.90 does not reach 16.7
  with any margin at all. `night-wet` is 5.0 ms above `city` on the same downtown path with only
  the time of day and `wet 1.0` changed; that 5.0 ms is a shading-path cost with its own owner.

### What is left in the HUD, sized against the RE-TAKEN floor

The whole remaining prize is **1.90 ms on cruise** (section 7), of which the scout's split says
~0.95 is main-thread CPU. **P5 is now measured and closed at 0.00** (section 6), which also
retires the "~90-200 `measureText` per frame" line item from the scout's inventory. What is left
unmeasured, in the scout's ranking, is P1 (the three `ctx.filter` blurs), P2 (baking the static
chrome), P3 (the four moving `shadowBlur` fills), P4 (the 1024x1024 tile blit) and P6a/b. **They
are still ESTIMATES and none of them may be quoted as a saving until it is measured against
8.80 ms, not against round 4's 13.50.** I ran out of budget before P1; nothing about them is
claimed here.

```progress-metrics
ran alone: yes, 0 peer chromium/playwright at every measurement section
cruise p50: 9.80 ms med / 9.70 best @ 1280x720 ratio 1 dpr 1 resScale 1 (96.8 fps, 3.3% over 16.7)
corner p50: 10.60 ms med @ 1280x720 ratio 1 (84.5 fps delivered, 8.2% over 16.7)
city p50: 12.90 ms med @ 1280x720 ratio 1 (74.5 fps delivered, 3.6% over 16.7)
boost p50: 14.20 ms med @ 1280x720 ratio 1 (69.0 fps delivered, 8.1% over 16.7)
night-wet p50: 17.90 ms med @ 1280x720 ratio 1 (47.8 fps, 61.9% over 16.7) - THE ONLY CELL THAT MISSES
HUD floor re-taken at HEAD: 8.80 ms hud-cheapdraw (was 13.50 in round 4) - whole HUD redraw now 1.90 ms
P5 glyph-metrics cache: REVERTED, 0.000 ms best-of-rounds; 129 of 130 measureText/frame removed for nothing
inherited edit: FATAL (duplicate `function advance`), NaN'd the HUD, `#hudcache=0` could not kill it
```
