// wave-s/perf-r5 — WHAT does the sun's depth pass actually draw?
//
// The frame-time decomposition (tools/_pr5.mjs) says the shadow raster is 2.8-4.8 ms and that its
// STATIC half is ~2.0 of that. Before nominating a mechanism I want the draw list itself, because
// permanent rule 3 says a metric satisfiable by the wrong object is not a metric and "the shadow
// map is slow" is not an object.
//
// Method: wrap renderer.shadowMap.render, and inside it wrap renderer.renderBufferDirect, so every
// draw submitted BY THE SHADOW PASS AND ONLY BY IT is attributed to its object. Reports per-object
// triangle counts, instance counts and draw calls, bucketed by name/geometry/material, for one
// frame in the middle of a real drive. No frame-time number is taken here.
//
// usage: node tools/_pr5-shadowcensus.mjs --scenario city [--tod night] [--wet 1]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
const SCEN = arg('scenario', 'city');
const ROOT = resolve(arg('root', 'game'));

const SCENARIOS = {
  cruise:      { hold: ['KeyW'], place: { path: 'highway', u: 0.30, kmh: 232, follow: 26 } },
  city:        { hold: ['KeyW'], place: { path: 'city', u: 0.34, kmh: 150, follow: 26 } },
  'night-wet': { hold: ['KeyW'], place: { path: 'city', u: 0.565, kmh: 150, follow: 26 },
                 tod: 'night', wet: 1 },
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
const browser = await chromium.launch({ args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sc = SCENARIOS[SCEN];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${port}/index.html#nomenu=1&res=1.0`, { waitUntil: 'load' });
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
for (const k of sc.hold) await page.keyboard.down(k);
await sleep(3000);
// ATTRIBUTION BY ABLATION, not by wrapping the draw call. I tried wrapping
// `renderer.renderBufferDirect` inside the shadow pass first and it counted 0 draws on three
// 0.180 while the info-diff probe in tools/_pr5.mjs counted 378 in the same frame — i.e. the
// wrapper was reading the wrong object, which is permanent rule 3's failure mode and is exactly
// why the two counters are cross-checked. So: turn ONE named caster group off, render a frame,
// read how many shadow draw calls and triangles disappeared, turn it back on. The counter is the
// SAME `renderer.info`-diff-across-`shadowMap.render` probe that agrees with the frame-time tool.
const out = await page.evaluate(() => new Promise((done) => {
  const g = window.__game, r = g.renderer, sm = r.shadowMap;
  const probe = { calls: 0, tris: 0 };
  const origShadow = sm.render.bind(sm);
  sm.render = function (l, s, c) {
    const c0 = r.info.render.calls, t0 = r.info.render.triangles;
    origShadow(l, s, c);
    const d = r.info.render.calls - c0;
    if (d > 0) { probe.calls = d; probe.tris = r.info.render.triangles - t0; }
  };
  // The candidate groups: every distinct top-level caster the scene owns. Chunking made the
  // per-pool chunk meshes CHILDREN of the source mesh, so toggling castShadow on the named source
  // and its subtree is what a shipped change would do.
  const groups = [];
  const seen = new Set();
  const add = (name, root, dyn) => { if (root && !seen.has(root)) { seen.add(root); groups.push({ name, root, dyn }); } };
  add('carRoot (hero)', g.carRoot, true);
  add('traffic.group', g.traffic.group, true);
  add('crash.group', g.crash && g.crash.group, true);
  add('boost.group', g.boost && g.boost.group, true);
  // world's own top-level children, by constructor name where they have one
  const describe = (c) => {
    let inst = 0, meshes = 0, tri = 0; const mats = new Set(); const geos = new Set();
    c.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh) || !o.castShadow) return;
      meshes++; const n = o.isInstancedMesh ? o.count : 1; inst += n;
      const gg = o.geometry, idx = gg.index, pos = gg.attributes.position;
      tri += ((idx ? idx.count : (pos ? pos.count : 0)) / 3) * n;
      if (o.material) mats.add(o.material.type + (o.material.name ? ':' + o.material.name : ''));
      geos.add(gg.type);
    });
    return `${inst} inst / ${tri.toFixed(0)} tri total / ${[...geos].join('+')} / ${[...mats].join('+')}`;
  };
  if (g.world.group) {
    g.world.group.children.forEach((c, i) => add(`world[${i}] ${c.name || c.type} ${describe(c)}`, c, false));
  }
  const casters = (root) => { const a = []; root.traverse((o) => { if ((o.isMesh || o.isInstancedMesh) && o.castShadow) a.push(o); }); return a; };
  const frames = (n) => new Promise((ok) => { const f = () => (--n <= 0 ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  (async () => {
    // FREEZE THE SCENE FIRST. My first run of this tool ablated while the car was still driving,
    // so the "baseline" was taken 30 s and 400 m before the comparisons and every group scored a
    // 35-40% saving. Paused still renders (main.js:1012) and still arms the shadow map, so the
    // frustum, the traffic and the chunk cull are all identical between cells.
    g.setPaused(true);
    await frames(6);
    const base = { calls: probe.calls, tris: probe.tris };
    const rows = [];
    for (const grp of groups) {
      const list = casters(grp.root);
      if (!list.length) continue;
      for (const o of list) o.castShadow = false;
      await frames(3);
      rows.push({ name: grp.name, dyn: grp.dyn, meshes: list.length,
        calls: base.calls - probe.calls, tris: base.tris - probe.tris });
      for (const o of list) o.castShadow = true;
      await frames(2);
    }
    await frames(4);
    const recheck = { calls: probe.calls, tris: probe.tris };
    const sh = g.sky.sun.shadow;
    done({ recheck,
      mapSize: `${sh.mapSize.x}x${sh.mapSize.y}`,
      ortho: [sh.camera.left, sh.camera.right, sh.camera.bottom, sh.camera.top],
      kmh: Math.abs(g.physics.state.speed) * 3.6,
      base,
      rows: rows.sort((a, b) => b.tris - a.tris),
    });
  })();
}));
console.log(`# shadow census: scenario=${SCEN} map ${out.mapSize} ortho ${JSON.stringify(out.ortho)} at ${out.kmh.toFixed(0)} km/h`);
console.log(`# BASELINE shadow raster: ${out.base.calls} draw calls, ${out.base.tris} triangles (re-check after all ablations, everything restored: ${out.recheck.calls} calls, ${out.recheck.tris} tris)`);
console.log('  tris-'.padStart(10) + '  %'.padStart(7) + 'calls-'.padStart(8) + 'meshes'.padStart(8) + '  dyn  group turned off');
for (const r of out.rows) {
  console.log(String(r.tris).padStart(10) + (100 * r.tris / out.base.tris).toFixed(1).padStart(7)
    + String(r.calls).padStart(8) + String(r.meshes).padStart(8) + (r.dyn ? '  DYN  ' : '  sta  ') + r.name);
}
await browser.close(); server.close(); process.exit(0);
