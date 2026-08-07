// wave-s/perf-r5 — THE BYTE-IDENTICAL GATE for the HUD glyph-metrics cache.
//
// The inherited change (game/hud.js `fontEntry`/`advance`) claims to be LOSSLESS BY
// CONSTRUCTION and sets its own gate as the HUD render being BYTE-IDENTICAL with the cache on
// and off. This runs that gate for real.
//
// WHY TWO HUDS IN ONE PAGE AND NOT TWO PAGES. A page-to-page comparison of a live game frame is
// not a clean test: the flame contour, the compass and the rolling digits are functions of `t`
// and of the car's pose, so any scheduling difference between two boots shows up as a pixel
// difference that has nothing to do with the cache. `game/hud.js` has NO randomness (`jit()` is a
// deterministic hash) and loads NO images, so a HUD constructed fresh and driven through a FIXED
// script of `update(dt, s)` calls is bit-deterministic. So this instantiates TWO HUDs inside ONE
// page from the same module — one with `textCache: true`, one with `textCache: false`, which is
// exactly what `#hudcache=0` sets — drives them through the IDENTICAL script, and compares their
// backing stores byte for byte with getImageData.
//
// THE STATE SPREAD is chosen to exercise every path the cache can touch, i.e. every string the
// HUD can draw: speeds of 1, 2, 3 and 4 digit counts (the tabular `advance` path), the boost bar
// below/at/above READY_AT and burning (the feed's BOOST READY / BURNING BOOST strings), live earn
// popups of several types and multipliers (the newest and most character-heavy strings, and the
// only ones with `glow`), a banner, a crash/damage state, and enough elapsed `t` that the flame
// contour is well away from its initial phase.
//
// usage: node tools/_pr5-hudgate.mjs [--root game]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const ROOT = resolve(arg('root', 'game'));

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
  args: ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`http://127.0.0.1:${port}/index.html#shot=1&scene=hud-overlay`, { waitUntil: 'load' });

const out = await page.evaluate(async () => {
  const hudMod = await import('./hud.js');
  const worldMod = await import('./world.js');

  // Two HUDs, same module, same container-less construction, differing in ONE option.
  // `attached: false` keeps them out of the document so neither becomes a compositing layer and
  // neither can perturb the other.
  const mk = (textCache) => hudMod.createHud(document.body, {
    layout: worldMod.LAYOUT, maxPixelRatio: 1, attached: false, textCache,
  });
  const A = mk(true);    // cache ON  — what ships
  const B = mk(false);   // cache OFF — what `#hudcache=0` restores
  A.resize(1280, 720); B.resize(1280, 720);
  A.setVisible(true); B.setVisible(true);

  // ---- the state script -------------------------------------------------------------------
  // Each entry is [label, framesToRun, stateFactory]. `stateFactory(i)` is called with the frame
  // index so a state can evolve; both HUDs get the SAME object.
  const base = (o) => Object.assign({
    speed: 0, boost: 0, boosting: false, crashed: false, damage: 0, gear: 3, boostDenied: 0,
    pos: { x: 120, y: 0, z: -340 }, yaw: 0.7, earnFeed: null,
  }, o);
  const pop = (type, mult, earn) => ({ type, mult, earn });

  const script = [
    ['warm-t (flame off phase 0)', 40, () => base({ speed: 38, boost: 0.4, yaw: 0.7 })],
    ['speed 1 digit', 8, () => base({ speed: 2.2 / 3.6, boost: 0.10 })],
    ['speed 2 digits', 8, () => base({ speed: 47 / 3.6, boost: 0.33 })],
    ['speed 3 digits', 8, () => base({ speed: 188 / 3.6, boost: 0.62 })],
    ['speed 4 digits', 8, () => base({ speed: 1204 / 3.6, boost: 0.80 })],
    ['boost just under READY_AT', 8, () => base({ speed: 132 / 3.6, boost: 0.95 })],
    ['boost at/over READY_AT (ready sheen + feed)', 12, () => base({ speed: 132 / 3.6, boost: 1.0 })],
    ['burning boost (flame contour live)', 20, () => base({ speed: 244 / 3.6, boost: 0.7, boosting: true })],
    ['earn popups x4, mixed types/mults', 24, (i) => base({
      speed: 197 / 3.6, boost: 0.88, boosting: true,
      earnFeed: i === 0 ? [pop('nearMiss', 2, 0.12), pop('oncoming', 3, 0.21)]
        : i === 2 ? [pop('check', 1, 0.07), pop('drift', 5, 0.045)]
        : i === 4 ? [pop('speeding', 12, 0.3333)] : null,
    })],
    ['chain + popups still live', 16, () => base({ speed: 210 / 3.6, boost: 0.99, boosting: true, chain: 4 })],
    ['crash + damage', 16, () => base({ speed: 18 / 3.6, boost: 0.2, crashed: true, damage: 0.75 })],
    ['recover, damage decaying', 12, () => base({ speed: 90 / 3.6, boost: 0.5, damage: 0.4 })],
    ['moved: different street/district/yaw', 14, (i) => base({
      speed: 111 / 3.6, boost: 0.55, yaw: -2.1 + i * 0.11,
      pos: { x: -880 + i * 30, y: 0, z: 640 },
    })],
  ];
  A.banner('PARADISE CITY', 3); B.banner('PARADISE CITY', 3);

  const DT = 1 / 60;
  const results = [];
  const ga = A.canvas.getContext('2d'), gb = B.canvas.getContext('2d');
  for (const [label, frames, mkState] of script) {
    let worst = null;
    for (let i = 0; i < frames; i++) {
      const s = mkState(i);
      A.update(DT, s);
      B.update(DT, s);
    }
    // compare on the LAST frame of each block (both HUDs have identical internal state by then)
    const da = ga.getImageData(0, 0, 1280, 720).data;
    const db = gb.getImageData(0, 0, 1280, 720).data;
    let diffPx = 0, maxCh = 0, firstAt = -1, inkA = 0;
    for (let p = 0; p < da.length; p += 4) {
      if (da[p + 3] !== 0) inkA++;
      let d = 0;
      for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(da[p + c] - db[p + c]));
      if (d !== 0) { diffPx++; if (d > maxCh) maxCh = d; if (firstAt < 0) firstAt = p / 4; }
    }
    worst = { label, diffPx, maxCh, firstAt, inkA };
    results.push(worst);
  }
  // ---- PROVE THE MECHANISM IS LIVE, not just harmless -------------------------------------
  // A cache that is never consulted also passes a byte-identical gate. So count the actual
  // `measureText` calls one steady-state frame makes on each HUD, by patching the prototype and
  // diffing the counter across a single `update()`. If A is not far below B the patch is not
  // applied and any frame-time null result would be a lie about an unapplied patch.
  const proto = CanvasRenderingContext2D.prototype;
  const origMT = proto.measureText;
  let mt = 0;
  proto.measureText = function (...a) { mt++; return origMT.apply(this, a); };
  const steady = base({ speed: 197 / 3.6, boost: 0.88, boosting: true });
  const count = (h) => { const b = mt; h.update(DT, steady); return mt - b; };
  count(A); count(B);                       // one settling frame each, caches warm
  const mtA = count(A), mtB = count(B);
  proto.measureText = origMT;

  return { results, gen: [A.generation, B.generation], mtA, mtB };
});

console.log('# _pr5-hudgate — HUD glyph-metrics cache, BYTE-IDENTICAL gate. 1280x720, dpr 1.');
console.log(`# two HUDs in one page: A textCache:true (ships) vs B textCache:false (#hudcache=0)`);
console.log(`# draw generations A/B: ${out.gen.join(' / ')}`);
console.log(`# measureText calls in ONE steady-state frame: cache ON ${out.mtA}  |  cache OFF (#hudcache=0) ${out.mtB}  -> ${out.mtB - out.mtA} removed per frame`);
let bad = 0;
for (const r of out.results) {
  const ok = r.diffPx === 0;
  if (!ok) bad++;
  console.log(`  ${ok ? 'IDENTICAL' : 'DIFFERS  '}  ${r.label.padEnd(44)} diffPx ${String(r.diffPx).padStart(8)}  maxChannelDelta ${String(r.maxCh).padStart(3)}  firstDiffPixelIndex ${r.firstAt}  (non-transparent px in A: ${r.inkA})`);
}
console.log('');
console.log(bad === 0
  ? `GATE PASS: ${out.results.length}/${out.results.length} HUD states BYTE-IDENTICAL with the cache on vs off.`
  : `GATE FAIL: ${bad}/${out.results.length} HUD states DIFFER. The losslessness claim is wrong.`);
if (errs.length) console.log('PAGE ERRORS: ' + errs.slice(0, 6).join(' | '));
await browser.close(); server.close();
process.exit(bad === 0 ? 0 : 1);
