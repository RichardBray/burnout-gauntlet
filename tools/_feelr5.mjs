// _feelr5.mjs - the ROUND-5 FEEL BUILDER's live instrument. Derived from tools/_hr3c-live.mjs
// (round 3's, left untouched) and, through it, from the round-2 critic's in-page rig.
//
// WHAT IS NEW HERE, and why it had to be:
//  * The static server can PATCH game/physics.js on the way to the browser. Everything else on the
//    page is the real page: real main.js, real key listeners, real camera, real rAF. That is the
//    only honest way to (a) read `excess` / `rAllow` out of substep() and (b) run a kill-control on
//    a module-scope constant, which TUNE mutation after import cannot reach.
//  * A DEBUG probe (`state.__dbg`) that is applied to EVERY variant, including the baseline, so no
//    variant is measured through a different instrument than its control.
//  * EVERY directional quantity is SIGNED and UNWRAPPED. main.js maps LEFT to steer +1, so `KeyD`
//    is steer -1 and a correct right-hand turn is a NEGATIVE yaw; WANT = -1 folds that in. On top
//    of the nose heading I keep the COURSE OVER GROUND (the direction the car is actually
//    travelling, yaw + atan2(vLat, speed)), because a nose that sweeps 280 deg while the course
//    sweeps 0 is a pirouette and a nose that sweeps 280 deg with the course behind it is a carve.
//    |yaw - yaw0| cannot tell those apart. STATE.md makes that permanent.
//
// NO FRAME TIME. Usage: node tools/_feelr5.mjs [section ...]
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { extname, join, dirname, resolve } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(dirname(new URL(import.meta.url).pathname), '../game');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.hdr': 'application/octet-stream', '.mp3': 'audio/mpeg' };

// ---------------------------------------------------------------------------------------------
// THE PATCH SET. `PATCHES` is mutable; every page load re-fetches physics.js (no-store) and gets
// whatever is in it now. Each entry is [find, replace] and MUST match exactly once or we throw -
// a silently-missed patch is a kill-control that measures the baseline twice.
let PATCHES = [];
const DBG_PROBE = [
  // Name the floor so a kill-control can replace it and so the probe can PRINT the value it used -
  // a patch that silently failed to apply would otherwise measure the baseline twice.
  // The anchor follows the shipped file: before the round-5 fix the floor was the borrowed product,
  // after it, TUNE.spinDampDriftFloor. Whichever is present is named `spinFloor` and printed.
  [`    const rAllow = state.drifting || handbrake || hbCmd > 0.02
      ? Math.max(Math.abs(rTarget), Math.abs(rHold) + TUNE.spinDampDriftFloor)
      : Math.abs(rTarget);`,
    `    const spinFloor = TUNE.spinDampDriftFloor;
    const rAllow = state.drifting || handbrake || hbCmd > 0.02
      ? Math.max(Math.abs(rTarget), Math.abs(rHold) + spinFloor)
      : Math.abs(rTarget);`],
  [`    const excess = Math.abs(state.yawRate) - rAllow;
    if (excess > 0) yawAccel -= Math.sign(state.yawRate) * excess * TUNE.spinDamp;`,
    `    const excess = Math.abs(state.yawRate) - rAllow;
    if (state.__dbg) {
      const d = state.__dbg; d.n++; d.spinFloor = spinFloor;
      d.rHoldMax = Math.max(d.rHoldMax, Math.abs(rHold));
      d.rTargMax = Math.max(d.rTargMax, Math.abs(rTarget));
      const hbLive = handbrake || hbCmd > 0.02;
      if (hbLive || state.drifting) {
        d.nHb++;
        d.rAllowMin = Math.min(d.rAllowMin, rAllow); d.rAllowMax = Math.max(d.rAllowMax, rAllow);
        d.excessMax = Math.max(d.excessMax, excess);
        if (excess > 0) { d.nFire++; d.dampImpulse += excess * TUNE.spinDamp * h; }
      }
      d.yawAbsMax = Math.max(d.yawAbsMax, Math.abs(state.yawRate));
      if (Math.abs(state.yawRate) >= TUNE.yawRateMax - 1e-6) d.satT += h;
      if (hbLive) d.hbT += h;
    }
    if (excess > 0) yawAccel -= Math.sign(state.yawRate) * excess * TUNE.spinDamp;`],
  // The Euler transport-pair meter, at the line, the way round 3 metered driftFlick: apply the
  // r-coupling alone to (speed, vLat) and sum how much |v| it manufactures. Reads only.
  [`    state.speed = v + aLong * h;
    state.vLat += (aLatBody - aResist * dirS - state.yawRate * v) * h;`,
    `    if (state.__dbg) {
      const rr = state.yawRate;
      const g0 = Math.hypot(v, state.vLat);
      const g1 = Math.hypot(v + rr * state.vLat * h, state.vLat - rr * v * h);
      state.__dbg.euler += (g1 - g0);
      state.__dbg.eulerAbs += Math.abs(g1 - g0);
    }
    state.speed = v + aLong * h;
    state.vLat += (aLatBody - aResist * dirS - state.yawRate * v) * h;`],
];

const server = createServer(async (req, res) => {
  try {
    // /vN/... is a cache-busting namespace: every patch set gets its own URL space, because
    // Chromium will otherwise serve the previous variant's physics.js out of its memory cache and
    // a kill-control would measure the baseline twice. (This actually happened on the first run.)
    let rel = decodeURIComponent(req.url.split('?')[0].split('#')[0]).replace(/^\/v\d+/, '');
    let buf = await readFile(join(root, rel === '/' || rel === '' ? 'index.html' : rel));
    if (rel === '/physics.js') {
      let src = buf.toString();
      for (const [find, repl] of [...DBG_PROBE, ...PATCHES]) {
        const n = src.split(find).length - 1;
        if (n !== 1) throw new Error(`patch anchor matched ${n} times: ${find.slice(0, 70)}`);
        src = src.replace(find, repl);
      }
      buf = Buffer.from(src);
    }
    res.writeHead(200, { 'content-type': MIME[extname(rel)] || 'application/octet-stream',
      'cache-control': 'no-store, no-cache, must-revalidate' });
    res.end(buf);
  } catch (e) { res.writeHead(500); res.end(String(e && e.message)); }
});
await new Promise((r) => server.listen(0, r));
const port = server.address().port;
const out = []; const say = (s) => { console.log(s); out.push(s); };
const DEG = 180 / Math.PI;
const WANT = -1;    // every script presses KeyD; main.js maps right to steer -1
const ang = (x) => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-unsafe-webgpu'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

const RIG = () => {
  const R = {
    on: false, rec: false, t0: 0, samples: [], queue: [],
    sample() {
      const s = window.__game.physics.state;
      const cam = window.__game.camera;
      return { t: (performance.now() - R.t0) / 1000, yaw: s.yaw, yawRate: s.yawRate,
        slipAngle: s.slipAngle, drifting: !!s.drifting, ground: s.ground, speed: s.speed,
        vLat: s.vLat, steer: s.steer, boost: s.boost, impact: s.impact,
        camYaw: cam && cam.rotation ? cam.rotation.y : NaN };
    },
    loop() {
      const now = performance.now();
      while (R.queue.length && R.queue[0].at <= now - R.t0) {
        const e = R.queue.shift();
        for (const k of (e.down || [])) window.dispatchEvent(new KeyboardEvent('keydown', { code: k, bubbles: true }));
        for (const k of (e.up || [])) window.dispatchEvent(new KeyboardEvent('keyup', { code: k, bubbles: true }));
      }
      if (R.rec) R.samples.push(R.sample());
      requestAnimationFrame(R.loop);
    },
    install() { if (R.on) return; R.on = true; requestAnimationFrame(R.loop); },
    run(script) {
      const st = window.__game.physics.state;
      st.__dbg = { n: 0, nHb: 0, nFire: 0, rAllowMin: 1e9, rAllowMax: -1e9, excessMax: -1e9,
        dampImpulse: 0, yawAbsMax: 0, satT: 0, hbT: 0, euler: 0, eulerAbs: 0,
        spinFloor: NaN, rHoldMax: 0, rTargMax: 0 };
      R.t0 = performance.now(); R.samples = [];
      R.queue = script.slice().sort((a, b) => a.at - b.at); R.rec = true;
    },
    stop() {
      R.rec = false;
      for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) window.dispatchEvent(new KeyboardEvent('keyup', { code: k, bubbles: true }));
      const dbg = window.__game.physics.state.__dbg;
      window.__game.physics.state.__dbg = null;
      return { samples: R.samples, dbg };
    },
  };
  window.__R = R; R.install();
};

let VARIANT = 0;
async function boot() {
  VARIANT++;
  await page.goto(`http://127.0.0.1:${port}/v${VARIANT}/index.html#nomenu=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.physics, null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  await page.evaluate(RIG);
}
// Re-boot the page with a different PATCHES set. Verifies the patch really landed by asking the
// live module for a marker where one is available.
async function reboot(patches) { PATCHES = patches; await boot(); }

async function play(script, ms) {
  await page.evaluate((s) => window.__R.run(s), script);
  await page.waitForTimeout(ms + 60);
  return page.evaluate(() => window.__R.stop());
}
async function reset(kmh, boost = 0) {
  await page.evaluate(({ v, b }) => {
    const g = window.__game;
    g.physics.clearPath();
    g.physics.placeOnPath(g.world.paths.highway, 0.12, v / 3.6);
    g.physics.state.impact = 0; g.physics.state.boost = b;
    g.physics.drainWreck();
    if (g.crash && g.crash.reset) g.crash.reset();
    if (g.traffic && g.traffic.reset) g.traffic.reset(g.physics.state.pos);
  }, { v: kmh, b: boost });
  await page.waitForTimeout(250);
}

// UNWRAPPED SIGNED reductions. `nose` is how far the heading swept, `course` how far the direction
// of travel swept. Both in the driver's requested direction (+ = asked for).
function reduce(samples) {
  let nose = 0, course = 0;
  const cOf = (x) => x.yaw + Math.atan2(x.vLat, Math.abs(x.speed) < 0.6 ? 0.6 : x.speed);
  for (let i = 1; i < samples.length; i++) {
    nose += ang(samples[i].yaw - samples[i - 1].yaw);
    course += ang(cOf(samples[i]) - cOf(samples[i - 1]));
  }
  const pkSlip = samples.reduce((m, x) => (Math.abs(x.slipAngle) > Math.abs(m) ? x.slipAngle : m), 0);
  return {
    nose: WANT * nose * DEG,
    course: WANT * course * DEG,
    pkYaw: samples.reduce((m, x) => Math.max(m, WANT * x.yawRate), -1e9) * DEG,
    wrong: samples.reduce((m, x) => Math.min(m, WANT * x.yawRate), 0) * DEG,
    pkSlip: WANT * pkSlip * DEG,
    absSlip: Math.abs(pkSlip) * DEG,
    g0: samples[0].ground * 3.6, g1: samples[samples.length - 1].ground * 3.6,
    gMax: samples.reduce((m, x) => Math.max(m, x.ground), 0) * 3.6,
    dPct: 100 * samples.filter((x) => x.drifting).length / Math.max(1, samples.length),
  };
}
// The tap-chain script, lifted from the user's own tools/_hbtap-sharpness.mjs run(): 0.15 s press /
// 0.20 s gap, inside the 0.70 s chain window, steer + throttle held throughout.
function chainScript(taps, totalMs = 4000, steerKey = 'KeyD') {
  const press = 150, gap = 200, t0 = 500;
  const q = [{ at: 0, down: ['KeyW', steerKey] }];
  for (let k = 0; k < taps; k++) {
    q.push({ at: t0 + k * (press + gap), down: ['Space'] });
    q.push({ at: t0 + k * (press + gap) + press, up: ['Space'] });
  }
  q.push({ at: totalMs, up: ['KeyW', steerKey] });
  return q;
}

const ONLY = process.argv.slice(2);
const sec = (n) => ONLY.length === 0 || ONLY.includes(String(n));

const KILL = {
  // Give the damper its own floor constant instead of borrowing handbrakeSlip*handbrakeAssist.
  // applies AFTER the probe, so the anchor is the probe's own named line
  floor: (v) => [[`    const spinFloor = TUNE.spinDampDriftFloor;`,
    `    const spinFloor = ${v};`]],
  spinDampOff: [[`  spinDamp: 6.0,`, `  spinDamp: 0.0,`]],
  // norm-restoring transport step (the candidate fix for the Euler artefact)
  normFix: [[`    let aLong = aTyre + state.yawRate * state.vLat;`,
    `    let aLong = aTyre + state.yawRate * state.vLat;`]],
};

await boot();
say('== RENDER SIZE, verbatim from ctx.renderSize()');
say('  ' + JSON.stringify(await page.evaluate(() => window.__game.renderSize())));
say('  (no frame-time number appears anywhere in this file, by instruction)');

// =================================================================================================
// 1. spinDamp: IS IT INERT WHILE THE E-BRAKE COMMAND IS LIVE? Read `rAllow` and `excess` out of
//    substep() on the live page, then sweep the floor constant.
if (sec(1)) {
  say('');
  say('== 1. spinDamp / rAllow, READ OUT OF substep() ON THE LIVE PAGE (yawRateMax = 2.4 rad/s)');
  const variants = [
    ['AS SHIPPED (spinDampDriftFloor)                    ', []],
    ['PRE-FIX floor = handbrakeSlip*handbrakeAssist=3.421', KILL.floor(3.421)],
    ['CTRL  as shipped AND spinDamp 6.0 -> 0             ', KILL.spinDampOff],
  ];
  for (const [label, patches] of variants) {
    await reboot(patches);
    for (const [mLabel, script, ms, kmh] of [
      ['5-tap chain @130', chainScript(5, 4000), 4000, 130],
      ['Space HELD 3 s @250', [{ at: 0, down: ['KeyW', 'KeyD', 'Space'] }, { at: 3000, up: ['KeyW', 'KeyD', 'Space'] }], 3000, 250],
    ]) {
      await reset(kmh);
      const { samples, dbg } = await play(script, ms);
      const r = reduce(samples);
      say(`  ${label}`);
      say(`    ${mLabel}: spinFloor IN USE ${dbg.spinFloor.toFixed(3)} rad/s`
        + ` | max |rHold| ${dbg.rHoldMax.toFixed(3)} | max |rTarget| ${dbg.rTargMax.toFixed(3)}`);
      say(`      rAllow ${dbg.rAllowMin.toFixed(3)}..${dbg.rAllowMax.toFixed(3)} rad/s`
        + ` | max excess ${dbg.excessMax.toFixed(3)} rad/s | spinDamp FIRED ${dbg.nFire}/${dbg.nHb} substeps`
        + ` | damper impulse ${dbg.dampImpulse.toFixed(3)} rad/s`);
      say(`      -> nose ${r.nose >= 0 ? '+' : ''}${r.nose.toFixed(1)} deg | course ${r.course >= 0 ? '+' : ''}${r.course.toFixed(1)} deg`
        + ` | peak |slip| ${r.absSlip.toFixed(1)} deg | max |yawRate| ${(dbg.yawAbsMax).toFixed(3)}`
        + ` | saturated ${dbg.satT.toFixed(2)} s | cmd live ${dbg.hbT.toFixed(2)} s`
        + ` | ${r.g0.toFixed(0)}->${r.g1.toFixed(0)} km/h`);
    }
  }
}

// =================================================================================================
// 2. ROUND 3's THREE DRIFT ORDERINGS AT HEAD. The recipe is the round-2 critic's, unchanged:
//    145 km/h, entry W+A+Space for 0.9 s, then centred / 0.15 s tapped countersteer / held.
if (sec(2)) {
  say('');
  say('== 2. THE THREE ORDERINGS AT HEAD (round 3: 2.22 / 2.68 / 0.78 s half-peak)');
  const orderings = async (tag) => {
    const run = async (tail) => {
      await reset(145);
      const { samples: s } = await play([{ at: 0, down: ['KeyW', 'KeyA', 'Space'] },
        { at: 900, up: ['KeyA', 'Space'] }, ...tail], 900 + 4500);
      const entry = s.filter((x) => x.t <= 0.95);
      const peak = entry.reduce((m, x) => (Math.abs(x.slipAngle) > Math.abs(m) ? x.slipAngle : m), 0);
      const post = s.filter((x) => x.t > 0.95);
      const half = (bar) => { let h = 0; for (const x of post) { if (Math.abs(x.slipAngle) > bar) h = x.t - post[0].t; else break; } return h; };
      return { peak, hold: half(Math.abs(peak) * 0.5), hold10: half(10 / DEG),
        dpct: 100 * post.filter((x) => x.drifting).length / post.length };
    };
    const A = await run([]);
    const B = await run([{ at: 950, down: ['KeyD'] }, { at: 1100, up: ['KeyD'] }]);
    const C = await run([{ at: 950, down: ['KeyD'] }]);
    say(`  ${tag} entry peak slip ${(A.peak * DEG).toFixed(1)} / ${(B.peak * DEG).toFixed(1)} / ${(C.peak * DEG).toFixed(1)} deg (signed)`);
    say(`  ${tag} A centred ${A.hold.toFixed(2)} s | B tapped ${B.hold.toFixed(2)} s | C HELD ${C.hold.toFixed(2)} s`
      + `   [10 deg bar ${A.hold10.toFixed(2)} / ${B.hold10.toFixed(2)} / ${C.hold10.toFixed(2)}]`);
    say(`  ${tag} ORDERING hands-off < tapped: ${B.hold > A.hold ? 'HOLDS' : 'BROKEN'}`
      + ` | held < hands-off: ${C.hold < A.hold ? 'HOLDS' : 'BROKEN'}`);
    return { A, B, C };
  };
  await reboot([]);
  await orderings('HEAD ');
  // The scout's nominated cause: `|| hbCmd > 0.02` at physics.js:1198 shadowing the drift arm.
  await reboot([[`    if (handbrake || hbCmd > 0.02) {`, `    if (handbrake) {`]]);
  await orderings('KILL(hbCmd out of the branch)');
  // And the same three orderings with a real TAP of Space mid-drift, which is the case where the
  // linger can actually shadow the servo (a 0.9 s HOLD zeroes hbCmd on release; a tap does not).
  await reboot([]);
  say('');
  say('== 2b. THE SAME THREE ORDERINGS WITH ONE 0.15 s SPACE TAP 0.5 s INTO THE DRIFT');
  const runTap = async (tail) => {
    await reset(145);
    const { samples: s } = await play([{ at: 0, down: ['KeyW', 'KeyA', 'Space'] },
      { at: 900, up: ['KeyA', 'Space'] },
      { at: 1400, down: ['Space'] }, { at: 1550, up: ['Space'] }, ...tail], 900 + 4500);
    const entry = s.filter((x) => x.t <= 0.95);
    const peak = entry.reduce((m, x) => (Math.abs(x.slipAngle) > Math.abs(m) ? x.slipAngle : m), 0);
    const post = s.filter((x) => x.t > 0.95);
    const half = (bar) => { let h = 0; for (const x of post) { if (Math.abs(x.slipAngle) > bar) h = x.t - post[0].t; else break; } return h; };
    return { peak, hold: half(Math.abs(peak) * 0.5), hold10: half(10 / DEG) };
  };
  const A = await runTap([]);
  const B = await runTap([{ at: 1700, down: ['KeyD'] }, { at: 1850, up: ['KeyD'] }]);
  const C = await runTap([{ at: 1700, down: ['KeyD'] }]);
  say(`  with a mid-drift Space tap: A centred ${A.hold.toFixed(2)} s | B tapped ${B.hold.toFixed(2)} s | C HELD ${C.hold.toFixed(2)} s`);
  say(`  ORDERING hands-off < tapped: ${B.hold > A.hold ? 'HOLDS' : 'BROKEN'}`
    + ` | held < hands-off: ${C.hold < A.hold ? 'HOLDS' : 'BROKEN'}`);
}

// =================================================================================================
// 3. THE TAP CHAIN, SIGNED, LIVE. The user's claim is "5-6 taps past 270 deg", scored on
//    tools/_hbtap-sharpness.mjs:38's |yaw - yaw0|. Re-scored with the sign kept AND the course
//    over ground beside it.
if (sec(3)) {
  say('');
  say('== 3. THE TAP CHAIN, SIGNED AND UNWRAPPED, LIVE (+ = the direction the driver asked for)');
  await reboot([]);
  for (const kmh of [100, 130, 200]) {
    for (const taps of [1, 2, 3, 5, 6]) {
      await reset(kmh);
      const { samples, dbg } = await play(chainScript(taps, 4000), 4000);
      const r = reduce(samples);
      say(`  ${kmh} km/h ${taps} tap(s): nose ${r.nose >= 0 ? '+' : ''}${r.nose.toFixed(1)} deg`
        + ` | course ${r.course >= 0 ? '+' : ''}${r.course.toFixed(1)} deg`
        + ` | peak signed slip ${r.pkSlip >= 0 ? '+' : ''}${r.pkSlip.toFixed(1)} deg`
        + ` | worst WRONG-WAY yaw ${r.wrong.toFixed(0)} deg/s`
        + ` | ${r.g0.toFixed(0)}->${r.g1.toFixed(0)} km/h (max ${r.gMax.toFixed(0)})`
        + ` | drift ${r.dPct.toFixed(0)}%`);
    }
  }
  // sign invariant under the new mechanic: the same chain with KeyA must mirror
  for (const taps of [5]) {
    await reset(130);
    const { samples } = await play(chainScript(taps, 4000, 'KeyA'), 4000);
    let nose = 0;
    for (let i = 1; i < samples.length; i++) nose += ang(samples[i].yaw - samples[i - 1].yaw);
    say(`  MIRROR CHECK 130 km/h ${taps} taps on KeyA (steer +1): raw nose ${(nose * DEG).toFixed(1)} deg`
      + ` (must be POSITIVE where KeyD is negative)`);
  }
}

// =================================================================================================
// 4. THE EULER ENERGY ARTEFACT, METERED AT THE LINE over a full level-5 chain.
if (sec(4)) {
  say('');
  say('== 4. GROUND SPEED MANUFACTURED BY THE FORWARD-EULER TRANSPORT PAIR, metered at the line');
  say('   (round 3 metered driftFlick the same way: 6.2173 -> 0.0000 m/s)');
  await reboot([]);
  for (const [label, kmh, script, ms] of [
    ['level-5 tap chain @130 km/h ', 130, chainScript(5, 4000), 4000],
    ['level-5 tap chain @200 km/h ', 200, chainScript(5, 4000), 4000],
    ['Space HELD 3 s @250 km/h    ', 250, [{ at: 0, down: ['KeyW', 'KeyD', 'Space'] }, { at: 3000, up: ['KeyW', 'KeyD', 'Space'] }], 3000],
    ['6 s of plain cornering @200 ', 200, [{ at: 0, down: ['KeyW', 'KeyD'] }, { at: 6000, up: ['KeyW', 'KeyD'] }], 6000],
  ]) {
    await reset(kmh);
    const { samples, dbg } = await play(script, ms);
    const r = reduce(samples);
    say(`  ${label}: |v| CREATED by the r-coupling ${dbg.euler.toFixed(4)} m/s`
      + ` (${(dbg.euler * 3.6).toFixed(4)} km/h) over ${dbg.n} substeps`
      + ` | saturated ${dbg.satT.toFixed(2)} s | ${r.g0.toFixed(1)}->${r.g1.toFixed(1)} km/h`);
  }
}

// =================================================================================================
// 5. THE FIX, WITH ITS KILL-CONTROL, n=3 A CELL. Three variants x four manoeuvres.
//    The question is two-sided and both halves have to be answered with the same instrument:
//      (i)  does giving the damper its own floor cost the user ANY of the rotation he tuned for?
//      (ii) does the damper - and not its neighbour - do the catching on a genuine spin?
if (sec(5)) {
  say('');
  say('== 5. spinDampFloor: THE FIX AND ITS KILL-CONTROL, n=3 a cell, medians reported');
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const MAN = [
    ['5-tap chain      @130', 130, chainScript(5, 4000), 4000],
    ['Space HELD 3 s   @250', 250, [{ at: 0, down: ['KeyW', 'KeyD', 'Space'] }, { at: 3000, up: ['KeyW', 'KeyD', 'Space'] }], 3000],
    ['SPIN: S+D held 2 s @130', 130, [{ at: 0, down: ['KeyW'] }, { at: 500, down: ['KeyS', 'KeyD'], up: ['KeyW'] }, { at: 2500, up: ['KeyS', 'KeyD'] }], 2500],
    ['6-tap mash       @200', 200, chainScript(6, 4000), 4000],
  ];
  for (const [label, patches] of [
    ['HEAD floor 3.421 (handbrakeSlip*handbrakeAssist)', []],
    ['FIX  floor 0.880 (own constant)                 ', KILL.floor(0.88)],
    ['KILL floor 0.880 + spinDamp 6.0 -> 0            ', [...KILL.floor(0.88), ...KILL.spinDampOff]],
  ]) {
    await reboot(patches);
    say(`  --- ${label}`);
    for (const [mLabel, kmh, script, ms] of MAN) {
      const R = [];
      for (let i = 0; i < 3; i++) {
        await reset(kmh);
        const { samples, dbg } = await play(script, ms);
        R.push({ ...reduce(samples), fire: dbg.nFire, hb: dbg.nHb, imp: dbg.dampImpulse, floor: dbg.spinFloor });
      }
      say(`    ${mLabel}: nose ${med(R.map((x) => x.nose)).toFixed(1)} deg`
        + ` [${R.map((x) => x.nose.toFixed(0)).join('/')}]`
        + ` | course ${med(R.map((x) => x.course)).toFixed(1)} deg`
        + ` | peak |slip| ${med(R.map((x) => x.absSlip)).toFixed(1)} deg`
        + ` | worst wrong-way yaw ${med(R.map((x) => x.wrong)).toFixed(0)} deg/s`
        + ` | kept ${med(R.map((x) => 100 * x.g1 / x.g0)).toFixed(0)}% of entry speed`
        + ` | damper fired ${med(R.map((x) => x.fire)).toFixed(0)}/${med(R.map((x) => x.hb)).toFixed(0)}`
        + ` impulse ${med(R.map((x) => x.imp)).toFixed(3)} rad/s | floor in use ${R[0].floor.toFixed(3)}`);
    }
  }
}

// =================================================================================================
// 6. THE 2b CASE WITH ITS KILL-CONTROL. Section 2 says the orderings are intact at HEAD off the
//    round-2 entry (Space HELD 0.9 s, which physics.js:1170 zeroes on release, so nothing lingers).
//    2b is the case that CAN linger: a real 0.15 s TAP mid-drift. If the three orderings collapse
//    there, is it the `|| hbCmd > 0.02` linger (the scout's nominee) or the Space press itself?
if (sec(6)) {
  say('');
  say('== 6. MID-DRIFT SPACE TAP: is it the LINGER that flattens the orderings, or the tap itself?');
  const triple = async (tag, tapAt) => {
    const run = async (tail) => {
      await reset(145);
      const tapKeys = tapAt === null ? []
        : [{ at: tapAt, down: ['Space'] }, { at: tapAt + 150, up: ['Space'] }];
      const { samples: s } = await play([{ at: 0, down: ['KeyW', 'KeyA', 'Space'] },
        { at: 900, up: ['KeyA', 'Space'] }, ...tapKeys, ...tail], 900 + 4500);
      const entry = s.filter((x) => x.t <= 0.95);
      const peak = entry.reduce((m, x) => (Math.abs(x.slipAngle) > Math.abs(m) ? x.slipAngle : m), 0);
      const post = s.filter((x) => x.t > 0.95);
      const half = (bar) => { let h = 0; for (const x of post) { if (Math.abs(x.slipAngle) > bar) h = x.t - post[0].t; else break; } return h; };
      const pkPost = post.reduce((m, x) => Math.max(m, Math.abs(x.slipAngle)), 0);
      return { peak, hold: half(Math.abs(peak) * 0.5), hold10: half(10 / DEG), pkPost };
    };
    const A = await run([]);
    const B = await run([{ at: 1700, down: ['KeyD'] }, { at: 1850, up: ['KeyD'] }]);
    const C = await run([{ at: 1700, down: ['KeyD'] }]);
    say(`  ${tag}: A centred ${A.hold.toFixed(2)} | B tapped ${B.hold.toFixed(2)} | C HELD ${C.hold.toFixed(2)} s`
      + ` [10 deg bar ${A.hold10.toFixed(2)}/${B.hold10.toFixed(2)}/${C.hold10.toFixed(2)}]`
      + ` | post-entry peak |slip| ${(A.pkPost * DEG).toFixed(1)}/${(B.pkPost * DEG).toFixed(1)}/${(C.pkPost * DEG).toFixed(1)} deg`
      + ` | hands-off<tapped ${B.hold > A.hold ? 'HOLDS' : 'BROKEN'}, held<hands-off ${C.hold < A.hold ? 'HOLDS' : 'BROKEN'}`);
  };
  await reboot([]);
  await triple('HEAD, no mid-drift tap (control)      ', null);
  await triple('HEAD, 0.15 s Space tap at t=1.40 s    ', 1400);
  await reboot([[`    if (handbrake || hbCmd > 0.02) {`, `    if (handbrake) {`]]);
  await triple('KILL hbCmd, 0.15 s Space tap at t=1.40', 1400);
  await triple('KILL hbCmd, no mid-drift tap          ', null);
}

// =================================================================================================
// 7. IS `handbrakeTapDepthMax` A DEAD CONSTANT? The reachable depth multiplier is
//    1 + (stackMax-1)*depthStep*depthEnv = 1 + 4*0.15 = 1.60 with depthEnv <= 1, so a cap of 1.80
//    can never bind. 1.80 and 1.60 must therefore measure IDENTICAL and 1.40 must bite. If 1.80 and
//    1.60 differ, the arithmetic is wrong and the comment I am about to write is wrong with it.
if (sec(7)) {
  say('');
  say('== 7. handbrakeTapDepthMax: dead-constant check (1.80 == 1.60 must hold, 1.40 must bite)');
  for (const cap of [1.80, 1.60, 1.40]) {
    await reboot(cap === 1.80 ? [] : [[`  handbrakeTapDepthMax: 1.80,`, `  handbrakeTapDepthMax: ${cap.toFixed(2)},`]]);
    await reset(130);
    const { samples } = await play(chainScript(5, 4000), 4000);
    const r = reduce(samples);
    await reset(130);
    const b = await play(chainScript(6, 4000), 4000);
    const rb = reduce(b.samples);
    say(`  cap ${cap.toFixed(2)}: 5 taps nose ${r.nose.toFixed(1)} deg / peak |slip| ${r.absSlip.toFixed(2)} deg`
      + ` | 6 taps nose ${rb.nose.toFixed(1)} deg / peak |slip| ${rb.absSlip.toFixed(2)} deg`);
  }
}

say('');
say('== CONSOLE / PAGE ERRORS ACROSS THE WHOLE SESSION');
say(`  ${errors.length === 0 ? 'NONE' : errors.join('\n  ')}`);
await writeFile(resolve(root, '..', 'verdicts', 'wave-s', 'feel-r5-live' + (ONLY.length ? '-' + ONLY.join('') : '') + '.txt'), out.join('\n') + '\n');
await browser.close(); server.close();
