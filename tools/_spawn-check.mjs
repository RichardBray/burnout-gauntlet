// Checks the three changes a player hits on a plain load, with NO URL hash — which is the
// path `tools/probe.mjs` cannot exercise, because it always forces `#scene=`.
//
//   1. the default spawn is in the city, not on the highway ribbon at LAYOUT.highwayZ
//   2. the music playlist opens on a different track across loads
//   3. the car can put its nose onto the pavement before a building wall stops it
//   4. Escape silences BOTH the SFX bus and the soundtrack, and resume restores both
//
// Run: node tools/_spawn-check.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname, resolve } from 'node:path';
import { chromium } from 'playwright';
import assert from 'node:assert';

const root = resolve(dirname(new URL(import.meta.url).pathname), '../game');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
  '.glb': 'model/gltf-binary', '.ktx2': 'application/octet-stream',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  try {
    const p = decodeURIComponent(req.url.split('?')[0]);
    const body = await readFile(join(root, p === '/' ? '/index.html' : p));
    res.writeHead(200, { 'content-type': MIME[extname(join(root, p))] || 'application/octet-stream',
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

// The game only publishes `window.__ready` under `shot=1`, so the boot barrier needs it. It does
// NOT set the scene — the scene comes from `params.scene`, which is exactly what is under test.
async function boot() {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('[error]', String(e)));
  await page.goto(`http://127.0.0.1:${port}/index.html#shot=1`, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', null, { timeout: 60000 });
  return page;
}

const page = await boot();
const r = await page.evaluate(() => {
  const g = window.__game || window.__ctx || window;
  const st = g.physics.state;
  const L = g.world.LAYOUT;
  // Snapshot the SPAWN before the wall probe below teleports the car. `state` is live, so
  // reading pos.x/pos.z at the end of this function reports the probe's last position instead.
  const spawn = { x: st.pos.x, z: st.pos.z };
  const b = g.world.blocks[0];
  const kerb = b.cx + b.w / 2;          // the block boundary: kerb line, pavement starts here
  const buildingLine = b.cx + b.bw / 2; // the building footprint edge, walkW in from the kerb

  // Probe the wall directly rather than driving into it: park the car at a depth past the kerb,
  // step once, and see whether collide() ejects it. The shallowest depth that still gets ejected
  // IS the wall. Driving at it instead makes the answer depend on throttle, grip and tick rate,
  // none of which this change touched.
  const ejected = (depth) => {
    g.physics.reset(new g.THREE.Vector3(kerb - depth, 0, b.cz), -Math.PI / 2, 0);
    g.physics.setInput({ throttle: 0, brake: 0, steer: 0, boost: false, handbrake: false });
    g.physics.step(1 / 120);
    return Math.abs(g.physics.state.pos.x - (kerb - depth)) > 1e-3;
  };
  let lo = 0, hi = L.walkW;           // lo: known free, hi: assumed inside the wall
  if (!ejected(hi)) hi = NaN;         // wall is deeper than the pavement — caught by the assert
  for (let i = 0; i < 40 && hi === hi; i++) {
    const mid = (lo + hi) / 2;
    if (ejected(mid)) hi = mid; else lo = mid;
  }
  const wallDepth = hi;               // metres past the kerb the collision wall sits

  return {
    x: spawn.x, z: spawn.z,
    highwayZ: L.highwayZ, highwayW: L.highwayW, walkW: L.walkW,
    track: g.music.current().id,
    kerb, buildingLine, wallDepth,
  };
});
console.log(r);

// 1. spawn is off the highway ribbon. The ribbon runs the full width of the map at highwayZ.
const dz = Math.abs(r.z - r.highwayZ);
assert.ok(dz > r.highwayW, `spawned on the highway: |z - highwayZ| = ${dz.toFixed(1)} m`);

// 3. the collision wall is inset from the kerb, but not past the building line. `nearest` is the
// signed gap from the spawn to the closest block edge under the OLD box; under the new one the
// wall sits `wallInset` metres further in, so that gap grows by exactly that much.
// Driven in from outside, the car must come to rest INSIDE the kerb line (there is pavement to
// mount) but still OUTSIDE the building line (it does not end up inside the architecture).
console.log(`wall sits ${r.wallDepth.toFixed(2)} m past the kerb; pavement is ${r.walkW} m deep`);
assert.ok(r.wallDepth > 0.5, `nothing to drive on: wall is ${r.wallDepth.toFixed(2)} m past the kerb`);
assert.ok(r.wallDepth < r.walkW, 'wall is past the pavement, so the car reaches the building line');

// 2. the opening track varies. Nine tracks, so ten loads landing on one id is ~1e-9.
const ids = new Set([r.track]);
for (let i = 0; i < 9; i++) {
  const p = await boot();
  ids.add(await p.evaluate(() => (window.__game || window).music.current().id));
  await p.close();
}
console.log('opening tracks over 10 loads:', [...ids]);
assert.ok(ids.size > 1, 'music always opens on the same track');

// 4. pause silences music and SFX, resume brings them back. Driven through ctx.setPaused, which
// is the single thing menu.js's Escape handler calls (menu.js:755 / :773).
// `shot=1` returns from boot() BEFORE the playable half of main.js runs (main.js:909), so
// ctx.setPaused does not exist on that path at all. Pause has to be tested on the real one,
// which publishes no __ready flag — wait on the method itself instead.
const playPage = await browser.newPage({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 1 });
playPage.on('pageerror', (e) => console.log('[error]', String(e)));
await playPage.goto(`http://127.0.0.1:${port}/index.html#nomenu=1`, { waitUntil: 'load' });
await playPage.waitForFunction('!!(window.__game && window.__game.setPaused)', null, { timeout: 60000 });
const pauseRes = await playPage.evaluate(async () => {
  const g = window.__game;
  // The soundtrack cannot report `playing` until a user gesture has unlocked its context.
  g.audio.start(); g.music.unlock(); g.music.play();
  // audio.start() resumes the context asynchronously, and setEnabled() early-returns while
  // `running` is still false — so pausing too soon leaves the bus at full gain with nothing
  // muted, which is a race in this test and not in the game (an un-started bus is silent).
  for (let i = 0; i < 100 && !g.audio.running; i++) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 400));
  const before = { music: g.music.current().playing, sfx: !!g.audio.running };
  g.setPaused(true);
  await new Promise((r) => setTimeout(r, 600));  // longer than music.js FADE_S
  const during = { music: g.music.current().playing, sfxVol: g.audio.info().masterGain };
  g.setPaused(false);
  await new Promise((r) => setTimeout(r, 400));
  const after = { music: g.music.current().playing };
  return { before, during, after };
});
console.log('pause:', pauseRes);
await playPage.close();
assert.ok(pauseRes.before.music, 'music never started, so the pause test proves nothing');
assert.ok(!pauseRes.during.music, 'Escape did not pause the soundtrack');
assert.ok(pauseRes.during.sfxVol < 0.01, `Escape did not mute the SFX bus (gain ${pauseRes.during.sfxVol})`);
assert.ok(pauseRes.after.music, 'resume did not restart the soundtrack');

console.log('OK');
await browser.close();
server.close();
