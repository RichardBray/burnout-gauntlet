// wave-s/perf-r5 — MY instrument. Derived from tools/_pc4.mjs (round 4's critic), which is left
// unmodified, as are tools/fps.mjs and tools/_pc3.mjs.
//
// What is carried over unchanged, because it is what makes the numbers trustworthy:
//   - the frame ring is MINE, installed in addInitScript before any page script runs, and
//     window.__frameStats is read too; both p50s print on every run.
//   - gl.drawingBufferWidth/Height, renderer.getPixelRatio(), devicePixelRatio, getResScale() and
//     isPaused() are read off the DRIVER at the END of every window and the run THROWS rather than
//     printing if the buffer is not exactly 1280x720 at ratio 1 with resScale exactly 1.
//   - metres driven per window are printed (a parked car is the cheapest fake).
//   - sub-3.5 ms rAF deltas merged into their predecessor before percentiles (perf-critic-r2 1d).
//
// WHAT I ADDED, for the shadow round:
//   - `--shadow <px>` puts `#shadow=<px>` on the URL, i.e. the SHIPPED runtime knob at
//     game/main.js:777-790, so a resolution cell is allocated correctly at boot rather than
//     re-allocated mid-run.
//   - shadow kill-controls that separate the depth pass four ways: frozen (the ceiling of any
//     caching scheme), all casters off, STATIC casters off (dynamic-only map) and DYNAMIC casters
//     off (static-only map). The static/dynamic pair is the measurement the two-tier cache lives
//     or dies on.
//   - the sun's live mapSize, renderer.info.render counters and the shadow-pass draw-call count
//     (counted by wrapping renderer.shadowMap.render and diffing renderer.info.render.calls
//     across it) are read off the driver at the end of every window.
//
// usage: node tools/_pr5.mjs --root <gameDir> --scenario cruise --repeat 3 [--kill NAME]
//                            [--shadow <px>] [--hash a=1] [--label ...]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const REPEAT = +arg('repeat', 3);
const SCEN = arg('scenario', 'cruise');
const KILL = arg('kill', '');
const WARM = +arg('warm', 3500);
const MEAS = +arg('meas', 8000);
const ROOT = resolve(arg('root', 'game'));
const DSF = +arg('dsf', 1);
const HASH = arg('hash', '');
const SHADOW = arg('shadow', '');
const LABEL = arg('label', '');

// scenario table copied verbatim from tools/fps.mjs:85-121 (via tools/_pc4.mjs)
const SCENARIOS = {
  cruise:      { hold: ['KeyW'], place: { path: 'highway', u: 0.30, kmh: 232, follow: 26 } },
  boost:       { hold: ['KeyW', 'ShiftLeft'], place: { path: 'highway', u: 0.22, kmh: 300, follow: 34 } },
  corner:      { hold: ['KeyW'], place: { path: 'highway', u: 0.30, kmh: 232, follow: false },
                 oscillate: { keys: ['KeyA', 'KeyD'], halfPeriodMs: 800 } },
  city:        { hold: ['KeyW'], place: { path: 'city', u: 0.34, kmh: 150, follow: 26 } },
  'night-wet': { hold: ['KeyW'], place: { path: 'city', u: 0.565, kmh: 150, follow: 26 },
                 tod: 'night', wet: 1 },
};

const KILLS = {
  none: () => {},

  // ---- THE HUD, THREE WAYS. Carried over verbatim from tools/_pc4.mjs:53-75 (round 4's critic)
  // so round 5's floor is taken with the SAME control that produced the 13.50 ms number, on a
  // tree that has since had the user's Aug-5 commits (POOL 30->24, NPC_DENSITY 0.40->0.32, the
  // earn popups) land under it. If the floor has moved, every HUD saving is measured against the
  // re-taken one, not against round 4's.
  //
  // hud-off        the layer stops drawing AND stops compositing — the ceiling of all HUD work.
  // hud-draw-off   layer present, pixels frozen after frame 1.
  // hud-cheapdraw  layer present AND DIRTIED EVERY FRAME with the expensive drawing gone. This is
  //                the honest floor: it separates "the drawing costs" from "a full-screen layer
  //                costs" and from "Chrome skips a layer whose pixels never change".
  'hud-off': () => { const h = window.__game.hud; if (h.setVisible) h.setVisible(false); },
  'hud-draw-off': () => {
    const h = window.__game.hud;
    const ou = h.update.bind(h);
    let done = false;
    h.update = function (dt, s) { if (!done) { done = true; return ou(dt, s); } };
  },
  'hud-cheapdraw': () => {
    const h = window.__game.hud;
    const c = h.canvas.getContext('2d');
    let n = 0;
    window.__cheap = 0;
    h.update = function () {
      const w = h.canvas.width, ht = h.canvas.height;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, ht);
      c.fillStyle = 'rgba(255,40,40,0.5)';
      c.fillRect(0, (n++ % 2) ? ht - 60 : ht - 61, w, 40);
      window.__cheap++;
    };
  },

  // ---- the sun's depth pass, five ways ------------------------------------------------------
  // The CEILING of any shadow-caching scheme: raster the map once, then never again. Not
  // shippable (the hero's own shadow freezes and the frustum keeps moving under it), but it
  // bounds what any cache could possibly buy. Same mechanism as tools/_perfr3.mjs's cell.
  'shadow-frozen': () => {
    const g = window.__game;
    g.sky.sun.shadow.autoUpdate = false;
    g.sky.sun.shadow.needsUpdate = true;
  },
  // Every caster off: the map is still allocated and still cleared, only nothing is drawn into it.
  'shadow-casters-off': () => {
    window.__game.scene.traverse((o) => { if (o.isMesh || o.isInstancedMesh) o.castShadow = false; });
  },
  // STATIC casters off -> a map containing ONLY the hero, the traffic and the debris.
  // This is the per-frame cost a two-tier cache would still have to pay.
  'shadow-static-off': () => {
    const g = window.__game;
    const dyn = new Set();
    for (const r of [g.carRoot, g.traffic.group].filter(Boolean)) r.traverse((o) => dyn.add(o));
    g.scene.traverse((o) => {
      if ((o.isMesh || o.isInstancedMesh) && !dyn.has(o)) o.castShadow = false;
    });
  },
  // ---- is the depth pass VERTEX-bound or FILL-bound? --------------------------------------
  // tools/_pr5-shadowcensus.mjs says ONE merged caster pool — 75 808 instances of a 12-triangle
  // box, the facade cornice / parapet / ledge-band kitbash — is 540 672 of the 1 225 168 triangles
  // the city's shadow raster submits, i.e. 44.1% of them, in 14 of its 409 draw calls. If
  // triangles are what the pass costs, dropping that one pool is worth roughly 44% of the raster;
  // if it is worth 0.00 ms then the 4096x4096 map is fill-bound and no caster-side mechanism can
  // help. `--cells none,shadow-trim1-off,shadow-trim3-off` decides it.
  // The pools are picked by INSTANCE COUNT at runtime rather than by index, so this control does
  // not silently point at a different object if world.js's child order changes.
  'shadow-trim1-off': () => window.__killTrim(1),
  'shadow-trim3-off': () => window.__killTrim(3),

  // DYNAMIC casters off -> a map containing ONLY the static city.
  // shadow-static-off + shadow-dyn-off should bracket shadow-casters-off.
  'shadow-dyn-off': () => {
    const g = window.__game;
    for (const r of [g.carRoot, g.traffic.group].filter(Boolean)) {
      r.traverse((o) => { if (o.isMesh || o.isInstancedMesh) o.castShadow = false; });
    }
  },
};

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
  '.glb': 'model/gltf-binary', '.ktx2': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const file = join(ROOT, p === '/' ? '/index.html' : p);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404).end('not found'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization',
    '--disable-frame-rate-limit'],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startOscillator(page, osc) {
  if (!osc) return async () => {};
  let stop = false;
  const loop = (async () => {
    let i = 0;
    while (!stop) {
      const k = osc.keys[i % osc.keys.length];
      const other = osc.keys[(i + 1) % osc.keys.length];
      try { await page.keyboard.up(other); await page.keyboard.down(k); } catch { return; }
      const t0 = Date.now();
      while (!stop && Date.now() - t0 < osc.halfPeriodMs) await sleep(40);
      i++;
    }
    try { for (const k of osc.keys) await page.keyboard.up(k); } catch { /* gone */ }
  })();
  return async () => { stop = true; await loop; };
}

function derive(deltas) {
  const m = [];
  for (const d of deltas) { if (d < 3.5 && m.length) m[m.length - 1] += d; else m.push(d); }
  const s = [...m].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  const total = m.reduce((a, b) => a + b, 0);
  return { n: m.length, raw: deltas.length, p50: q(0.5), p90: q(0.9), p99: q(0.99),
    max: s[s.length - 1], fps: (m.length / total) * 1000,
    over: (m.filter((d) => d > 16.7).length / m.length) * 100 };
}

const sc = SCENARIOS[SCEN];
if (!sc) throw new Error('unknown scenario ' + SCEN);

// ---- CELLS AND INTERLEAVING ------------------------------------------------------------------
// THIS MACHINE IS NOT QUIET. Arc's renderer sat at 79% CPU and Camtasia was resident throughout
// this round; `uptime`'s 1-minute load moved 2.53 -> 6.06 -> 5.54 inside forty minutes with no
// peer AGENT running at all. Block-sequential A-then-B measurement is worthless against a drift
// that large: round 4's own instrument re-run on an unchanged tree gave cruise p50 9.60 in one
// forty-minute window and 11.10 in the next.
//
// So a run takes a LIST of cells and runs them ROUND-ROBIN — cell A, cell B, cell C, then A again
// — with one fresh cold page per cell per round. Every cell therefore sees the same machine
// weather, which is STATE.md permanent rule 2's reconstruct-and-interleave discipline applied to
// frame time instead of to pixels. Per-cell medians are taken across rounds.
//
// `--cells` entries are `kill[@shadowPx][#hash]`, e.g. `none`, `none@2048`, `shadow-frozen`.
const CELLS = (arg('cells', '') || (KILL || 'none') + (SHADOW !== '' ? '@' + SHADOW : '')).split(',');
function parseCell(spec) {
  const m = /^([a-z0-9-]*)(?:@(\d+))?(?:#(.*))?$/i.exec(spec.trim());
  if (!m) throw new Error('bad cell ' + spec);
  const kill = m[1] || 'none';
  if (!KILLS[kill]) throw new Error('unknown kill ' + kill);
  let hash = HASH ? '&' + String(HASH).replace(/^[#&]/, '') : '';
  if (m[3]) hash += '&' + m[3];
  if (m[2] !== undefined) hash += '&shadow=' + m[2];
  return { spec: spec.trim(), kill, hash };
}
const cells = CELLS.map(parseCell);
console.log(`# _pr5 root=${ROOT} scenario=${SCEN} cells=[${cells.map((c) => c.spec).join(', ')}] warm=${WARM} meas=${MEAS} rounds=${REPEAT} ${LABEL}`);
const byCell = new Map(cells.map((c) => [c.spec, []]));
for (let round = 0; round < REPEAT; round++) {
for (const cell of cells) {
  const KILL = cell.kill, extra = cell.hash;
  const i = round;
  const rows = byCell.get(cell.spec);
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: DSF });
  const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.addInitScript(() => {
    window.__killTrim = (n) => {
      const g = window.__game;
      const score = g.world.group.children.map((c) => {
        let inst = 0;
        c.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o.castShadow) inst += o.isInstancedMesh ? o.count : 1; });
        return { c, inst };
      }).sort((a, b) => b.inst - a.inst).slice(0, n);
      window.__killedTrim = score.map((s) => s.inst);
      for (const s of score) s.c.traverse((o) => { if (o.isMesh || o.isInstancedMesh) o.castShadow = false; });
    };
    // ---- THE PATCH-APPLIED PROBE. Chromium caches modules despite `no-store`, so a cell that
    // silently ran the OTHER build reads as a clean null result. This counts every
    // `measureText` the page makes and reports it PER FRAME beside the frame time, so
    // `#hudcache=0` cannot be confused with an unapplied patch: the cache-on cell must show ~1
    // call/frame and the cache-off cell ~130 (measured by tools/_pr5-hudgate.mjs).
    {
      const proto = CanvasRenderingContext2D.prototype;
      const orig = proto.measureText;
      window.__mt = 0;
      proto.measureText = function (...a) { window.__mt++; return orig.apply(this, a); };
    }
    window.__mine = { d: [], last: performance.now(), mark: null };
    const f = (now) => { const c = window.__mine; c.d.push(now - c.last); c.last = now; requestAnimationFrame(f); };
    requestAnimationFrame(f);
    window.__mineMark = () => { window.__mine.mark = window.__mine.d.length; };
  });
  const stopOsc = startOscillator(page, sc.oscillate);
  await page.goto(`http://127.0.0.1:${port}/index.html#nomenu=1&res=1.0${extra}`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 180000 });
  if (sc.tod) await page.evaluate((t) => window.__game.applyTimeOfDay(t), sc.tod);
  if (sc.wet !== undefined) await page.evaluate((w) => window.__game.applyWet(w), sc.wet);
  await page.evaluate((pl) => {
    const g = window.__game;
    const path = g.world.paths[pl.path];
    g.physics.placeOnPath(path, pl.u, pl.kmh / 3.6);
    if (pl.follow) g.physics.followPath(path, pl.follow); else g.physics.clearPath();
    g.traffic.reset(g.physics.state.pos);
    g.camRig.snap();
  }, sc.place);
  if (KILL && KILL !== 'none') await page.evaluate(`(${KILLS[KILL].toString()})()`);
  // count the shadow pass's own draw calls, live, by diffing renderer.info across shadowMap.render
  await page.evaluate(() => {
    const g = window.__game;
    if (window.__shadowProbe) return;
    window.__shadowProbe = { calls: 0, tris: 0, rasters: 0 };
    const sm = g.renderer.shadowMap;
    const orig = sm.render.bind(sm);
    sm.render = function (lights, scene, camera) {
      const before = g.renderer.info.render.calls, bt = g.renderer.info.render.triangles;
      orig(lights, scene, camera);
      const dc = g.renderer.info.render.calls - before;
      if (dc > 0) {
        const p = window.__shadowProbe;
        p.rasters++; p.calls = dc; p.tris = g.renderer.info.render.triangles - bt;
      }
    };
  });
  for (const k of sc.hold) await page.keyboard.down(k);
  await sleep(WARM);
  const p0 = await page.evaluate(() => ({ ...window.__game.physics.state.pos }));
  await page.evaluate(() => {
    window.__mineMark(); window.__game.frameStats.reset(); window.__mt0 = window.__mt;
    window.__shadowProbe.rasters = 0; window.__shadowProbe.t0 = performance.now();
  });
  await sleep(MEAS);
  const r = await page.evaluate(() => {
    const g = window.__game;
    const gl = g.renderer.getContext();
    const sh = g.sky.sun.shadow;
    const p = window.__shadowProbe;
    return {
      mine: window.__mine.d.slice(window.__mine.mark),
      fsRaw: g.frameStats.samples ? g.frameStats.samples() : null,
      rs: g.renderSize(), glW: gl.drawingBufferWidth, glH: gl.drawingBufferHeight,
      pr: g.renderer.getPixelRatio(), dpr: window.devicePixelRatio,
      paused: g.isPaused(), pos: { ...g.physics.state.pos },
      kmh: Math.abs(g.physics.state.speed) * 3.6,
      resScale: g.getResScale ? g.getResScale() : null,
      shadowEnabled: g.renderer.shadowMap.enabled,
      mapSize: `${sh.mapSize.x}x${sh.mapSize.y}`,
      mapAlloc: sh.map ? `${sh.map.width}x${sh.map.height}` : 'none',
      ortho: [sh.camera.left, sh.camera.right, sh.camera.bottom, sh.camera.top],
      shadowCalls: p.calls, shadowTris: p.tris,
      shadowRastersPerFrame: p.rasters / ((performance.now() - p.t0) / 1000),
      frameCalls: g.renderer.info.render.calls, frameTris: g.renderer.info.render.triangles,
      progs: g.renderer.info.programs.length,
      mt: window.__mt - window.__mt0,
      hudCacheOn: !/(^|[#&])hudcache=0/.test(location.hash),
    };
  });
  if (r.glW !== 1280 || r.glH !== 720 || r.pr !== 1 || r.dpr !== DSF || r.paused || r.resScale !== 1) {
    throw new Error('BUFFER/STATE WRONG: ' + JSON.stringify({ glW: r.glW, glH: r.glH, pr: r.pr, dpr: r.dpr, paused: r.paused, resScale: r.resScale }));
  }
  const mine = derive(r.mine);
  const fs = r.fsRaw ? derive(r.fsRaw) : null;
  const dist = Math.hypot(r.pos.x - p0.x, r.pos.z - p0.z);
  rows.push({ mine, fs, dist });
  console.log(`[${cell.spec}] round ${i + 1}: MINE p50 ${mine.p50.toFixed(2)} p90 ${mine.p90.toFixed(1)} p99 ${mine.p99.toFixed(1)} max ${mine.max.toFixed(1)} | ${mine.fps.toFixed(1)} fps delivered | ${mine.over.toFixed(1)}% over 16.7 | n ${mine.n}/${mine.raw}`);
  console.log(`        __frameStats p50 ${fs ? fs.p50.toFixed(2) : 'n/a'} fps ${fs ? fs.fps.toFixed(1) : ''} over ${fs ? fs.over.toFixed(1) : ''}% | drove ${dist.toFixed(0)} m at ${r.kmh.toFixed(0)} km/h | gl ${r.glW}x${r.glH} pr ${r.pr} dpr ${r.dpr} resScale ${r.resScale} | progs ${r.progs}`);
  console.log(`        HUD probe: measureText ${(r.mt / mine.n).toFixed(1)} calls/frame (${r.mt} in ${mine.n} frames) | hudcache flag on URL: ${r.hudCacheOn ? 'ON (default)' : 'OFF (#hudcache=0)'} | hash "${extra}"`);
  console.log(`        shadow enabled ${r.shadowEnabled} mapSize ${r.mapSize} alloc ${r.mapAlloc} ortho ${JSON.stringify(r.ortho)} | shadowPass ${r.shadowCalls} calls ${r.shadowTris} tris, ${r.shadowRastersPerFrame.toFixed(1)} rasters/s | frame ${r.frameCalls} calls ${r.frameTris} tris | renderSize ${JSON.stringify(r.rs)}`);
  if (errs.length) console.log('  ERRORS: ' + errs.slice(0, 4).join(' | '));
  await stopOsc();
  await page.close();
}
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
console.log('');
// BEST-OF-ROUNDS is reported beside the median and it is the estimator I lean on, for a stated
// reason: every source of interference on this machine is ADDITIVE to frame time. A round in
// which macOS's XprotectService took 46% of a core can only make a cell look slower, never
// faster, so the minimum across rounds is the closest any of them got to the machine's real
// throughput. The median is printed too; where the two orderings disagree the cell is reported as
// UNRESOLVED rather than claimed.
for (const cell of cells) {
  const rows = byCell.get(cell.spec);
  const g = (k) => rows.map((r) => r.mine[k]);
  const bi = g('p50').indexOf(Math.min(...g('p50')));
  console.log(`BEST ${SCEN} ${LABEL} cell=${cell.spec}: p50 ${rows[bi].mine.p50.toFixed(2)} ms | ${rows[bi].mine.fps.toFixed(1)} fps delivered | ${rows[bi].mine.over.toFixed(1)}% over 16.7 | p99 ${rows[bi].mine.p99.toFixed(1)} | 1280x720 ratio 1 dpr ${DSF} resScale 1`);
  console.log(`SUMMARY ${SCEN} ${LABEL} cell=${cell.spec}: p50 ${g('p50').map((v) => v.toFixed(2)).join(' / ')} -> med ${med(g('p50')).toFixed(2)} ms | fps ${g('fps').map((v) => v.toFixed(1)).join(' / ')} -> ${med(g('fps')).toFixed(1)} | over16.7 ${g('over').map((v) => v.toFixed(1)).join(' / ')} -> ${med(g('over')).toFixed(1)}% | p99 ${g('p99').map((v) => v.toFixed(1)).join(' / ')} -> ${med(g('p99')).toFixed(1)} | drove ${rows.map((r) => r.dist.toFixed(0)).join('/')} m | 1280x720 ratio 1 dpr ${DSF} resScale 1`);
}
await browser.close(); server.close(); process.exit(0);
