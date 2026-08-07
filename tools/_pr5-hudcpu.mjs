// wave-s/perf-r5 — MAIN-THREAD CPU ATTRIBUTION for the HUD glyph-metrics cache.
//
// **THIS IS NOT A FRAME-TIME RESULT AND MUST NEVER BE QUOTED AS ONE.** The wave brief and
// STATE.md permanent rule 3 both forbid a `performance.now()` bracket as the headline number,
// for a good reason: GPU work is pipelined, so a CPU bracket reads ~4 ms on a build that is
// visibly dropping frames. The headline stays `tools/_pr5.mjs`'s rAF-to-rAF ring.
//
// What this is FOR. The scout's governing split (`main.js:320-321`, `tools/_hudprof.mjs`) is that
// only **0.95 ms** of the HUD's cost is main-thread CPU inside `draw()`; the rest is raster and
// transport. The glyph cache is a **pure-CPU** mechanism — it deletes `measureText` calls and
// string builds and changes not one drawing call — so its entire possible effect lives inside
// that 0.95 ms. This measures that CPU directly, in the same interleaved round-robin discipline,
// so the mechanism can be sized even when the machine's weather is too loud for the frame-time
// A/B to resolve two tenths of a millisecond. It is ATTRIBUTION, reported beside the frame time,
// never instead of it.
//
// Both cells are driven identically and the `measureText` counter is printed for each, so an
// unapplied patch cannot masquerade as a null result.
//
// usage: node tools/_pr5-hudcpu.mjs [--scenario cruise] [--repeat 4]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const SCEN = arg('scenario', 'cruise');
const REPEAT = +arg('repeat', 4);
const WARM = +arg('warm', 3500);
const MEAS = +arg('meas', 8000);
const ROOT = resolve(arg('root', 'game'));

const SCENARIOS = {
  cruise:      { hold: ['KeyW'], place: { path: 'highway', u: 0.30, kmh: 232, follow: 26 } },
  boost:       { hold: ['KeyW', 'ShiftLeft'], place: { path: 'highway', u: 0.22, kmh: 300, follow: 34 } },
  city:        { hold: ['KeyW'], place: { path: 'city', u: 0.34, kmh: 150, follow: 26 } },
  'night-wet': { hold: ['KeyW'], place: { path: 'city', u: 0.565, kmh: 150, follow: 26 }, tod: 'night', wet: 1 },
};
const sc = SCENARIOS[SCEN];
if (!sc) throw new Error('unknown scenario ' + SCEN);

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

const CELLS = [
  { spec: 'cache-on (ships)', hash: '' },
  { spec: 'cache-off (#hudcache=0)', hash: '&hudcache=0' },
];
const byCell = new Map(CELLS.map((c) => [c.spec, []]));

for (let round = 0; round < REPEAT; round++) {
  for (const cell of CELLS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    const errs = [];
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.addInitScript(() => {
      const proto = CanvasRenderingContext2D.prototype;
      const orig = proto.measureText;
      window.__mt = 0;
      proto.measureText = function (...a) { window.__mt++; return orig.apply(this, a); };
    });
    await page.goto(`http://127.0.0.1:${port}/index.html#nomenu=1&res=1.0${cell.hash}`, { waitUntil: 'load' });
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
    // wrap hud.update AFTER the warm frames so first-frame allocation is not in the sample
    for (const k of sc.hold) await page.keyboard.down(k);
    await sleep(WARM);
    await page.evaluate(() => {
      const h = window.__game.hud;
      const ou = h.update.bind(h);
      window.__hcpu = [];
      h.update = function (dt, s) {
        const t0 = performance.now();
        ou(dt, s);
        window.__hcpu.push(performance.now() - t0);
      };
      window.__mt0 = window.__mt;
    });
    await sleep(MEAS);
    const r = await page.evaluate(() => {
      const g = window.__game;
      const gl = g.renderer.getContext();
      return {
        cpu: window.__hcpu.slice(), mt: window.__mt - window.__mt0,
        glW: gl.drawingBufferWidth, glH: gl.drawingBufferHeight,
        pr: g.renderer.getPixelRatio(), dpr: window.devicePixelRatio,
        resScale: g.getResScale(), paused: g.isPaused(),
        hudW: g.hud.canvas.width, hudH: g.hud.canvas.height,
      };
    });
    if (r.glW !== 1280 || r.glH !== 720 || r.pr !== 1 || r.dpr !== 1 || r.paused || r.resScale !== 1) {
      throw new Error('BUFFER/STATE WRONG: ' + JSON.stringify(r));
    }
    const s = [...r.cpu].sort((a, b) => a - b);
    const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
    const mean = r.cpu.reduce((a, b) => a + b, 0) / r.cpu.length;
    const row = { p50: q(0.5), p90: q(0.9), mean, n: r.cpu.length, mtPerFrame: r.mt / r.cpu.length };
    byCell.get(cell.spec).push(row);
    console.log(`[${cell.spec}] round ${round + 1}: hud.update CPU p50 ${row.p50.toFixed(3)} ms  mean ${mean.toFixed(3)}  p90 ${row.p90.toFixed(3)}  | measureText ${row.mtPerFrame.toFixed(1)}/frame | n ${row.n} | hud canvas ${r.hudW}x${r.hudH} | gl 1280x720 ratio 1 dpr 1 resScale 1`);
    if (errs.length) console.log('  ERRORS: ' + errs.slice(0, 3).join(' | '));
    await page.close();
  }
}
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
console.log('');
const out = {};
for (const cell of CELLS) {
  const rows = byCell.get(cell.spec);
  const p50s = rows.map((r) => r.p50), means = rows.map((r) => r.mean);
  out[cell.spec] = { p50: med(p50s), mean: med(means), best: Math.min(...p50s) };
  console.log(`SUMMARY ${SCEN} ${cell.spec}: hud.update CPU p50 ${p50s.map((v) => v.toFixed(3)).join(' / ')} -> med ${med(p50s).toFixed(3)} ms (best ${Math.min(...p50s).toFixed(3)}) | mean -> med ${med(means).toFixed(3)} ms | measureText ${rows.map((r) => r.mtPerFrame.toFixed(0)).join('/')} per frame`);
}
const a = out['cache-on (ships)'], b = out['cache-off (#hudcache=0)'];
console.log(`\nSIGNED DELTA (cache-off MINUS cache-on, positive = the cache saves CPU):`);
console.log(`  p50-of-medians  ${(b.p50 - a.p50).toFixed(3)} ms/frame`);
console.log(`  mean-of-medians ${(b.mean - a.mean).toFixed(3)} ms/frame`);
console.log(`  best-of-rounds  ${(b.best - a.best).toFixed(3)} ms/frame`);
await browser.close(); server.close(); process.exit(0);
