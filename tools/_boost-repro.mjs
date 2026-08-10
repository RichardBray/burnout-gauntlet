// Repro: "boost goes up on oncoming / near miss, then goes down".
//
// Boots the PLAYABLE path (not #shot=1, which returns from boot before the drive loop exists),
// drives on autopilot, and samples state.boost every frame alongside every earn event and the
// boosting flag. Prints each frame where boost FELL, with what the sim says was happening.
//
// Run: node tools/_boost-repro.mjs [--seconds 25]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const args = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean)
  .map((s) => s.trim()).map((s) => { const i = s.indexOf(' '); return i < 0 ? [s, true] : [s.slice(0, i), s.slice(i + 1)]; }));
const SECONDS = +(args.seconds || 25);

const root = resolve(dirname(new URL(import.meta.url).pathname), '../game');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
  '.glb': 'model/gltf-binary', '.ktx2': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const file = join(root, p === '/' ? '/index.html' : p);
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream',
      'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' });
    res.end(body);
  } catch { res.writeHead(404).end('nf'); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({
  args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist',
    '--enable-gpu-rasterization', '--disable-frame-rate-limit'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 560 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[error]', String(e)));
await page.goto(`http://127.0.0.1:${port}/index.html#nomenu=1`, { waitUntil: 'load' });
await page.waitForFunction('!!(window.__game && window.__game.setPaused)', null, { timeout: 60000 });

// Sample from inside the page's own rAF so no frame is missed. The recorder wraps physics.step,
// which is the ONLY writer of state.boost, and diffs the value across the call — so an earn and
// a drain landing in the same tick are still told apart.
await page.evaluate(() => {
  const g = window.__game;
  const p = g.physics;
  window.__samples = [];
  const realStep = p.step.bind(p);
  let lastEnd = null;
  p.step = (dt) => {
    const before = p.state.boost;
    // The gap between the END of the previous step and the START of this one. Nothing inside
    // physics runs there, so any change across it is an EXTERNAL writer — which is precisely
    // where the scene onTick pin lives (main.js runs it before step in the same tick). Diffing
    // only across step() misses it entirely and reports a clean run.
    const dExt = lastEnd === null ? 0 : before - lastEnd;
    const r = realStep(dt);
    const s = p.state;
    lastEnd = s.boost;
    window.__samples.push({
      t: +(window.__t = (window.__t || 0) + dt).toFixed(3),
      dExt: +dExt.toFixed(6),
      d: +(s.boost - before).toFixed(6),
      boost: +s.boost.toFixed(4),
      boosting: !!s.boosting,
      oncoming: !!(g.traffic && g.traffic.heroOncoming),
      feed: s.earnFeed.map((f) => `${f.type}x${f.mult}`).join(','),
    });
    return r;
  };
  // Start the tank part-full, or a bar already pinned at 1 hides the defect entirely: the earn
  // clamps to 1, the pin writes 1, and the diff is zero either way.
  p.state.boost = 0.30;
  // Drive it: full throttle down the city path, no boost button ever pressed.
  p.followPath(g.world.paths.city, 26);
  p.setInput({ throttle: 1, brake: 0, steer: 0, boost: false, handbrake: false });
});

await page.waitForFunction(`window.__samples.length > ${Math.round(SECONDS * 120)}`, null,
  { timeout: SECONDS * 4000 });
const samples = await page.evaluate(() => window.__samples);

// A fall is a fall whoever wrote it: inside step (the burn drain) or outside it (an overwrite).
const drops = samples.filter((s) => s.d + s.dExt < -1e-9);
const earns = samples.filter((s) => s.feed);
console.log(`${samples.length} ticks, ${earns.length} with an earn event, ${drops.length} where boost FELL`);
console.log(`boost ${samples[0].boost} -> ${samples[samples.length - 1].boost}`);
const boostingDrops = drops.filter((s) => s.boosting).length;
console.log(`  of the drops, ${boostingDrops} were while BOOSTING (expected: the bar is being spent)`);
console.log(`  and ${drops.length - boostingDrops} were NOT boosting (unexplained)`);
for (const s of drops.filter((x) => !x.boosting).slice(0, 12)) console.log('   unexplained drop:', s);
for (const s of earns.slice(0, 8)) console.log('   earn:', s);

// With the boost button never pressed, the bar must never fall. The only writer inside physics
// that can lower it (the burn drain) is gated on `boosting`, so a drop here is something outside
// physics overwriting the tank.
const bad = drops.filter((s) => !s.boosting);
if (bad.length) { console.log('FAIL: boost fell while not boosting'); process.exitCode = 1; }
else console.log('OK: boost never fell while not boosting');

await browser.close();
server.close();
