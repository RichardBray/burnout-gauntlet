// _feelr5-kill.mjs - the round-5 FEEL BUILDER's DETERMINISTIC kill-control harness.
//
// Why this exists beside tools/_feelr5.mjs: the live page is the only honest place to prove that a
// mechanism fires through the real key listeners, but a 5-tap chain on the live page has a
// run-to-run spread of +/-60 deg of heading (measured: 220/305/295 on three identical runs), because
// the rAF sampler moves the tap phase relative to the substep grid. That spread is far larger than
// the effect I am trying to attribute. So attribution is done HERE, at a fixed 120 Hz tick where
// three runs of the same variant are bit-identical, and the live tool is where the mechanism is
// shown to reach the game at all.
//
// Technique is the house one, from tools/_hr3c.mjs: patch a COPY of physics.js on disk and import
// it, because TUNE mutation after import does not reach module-scope constants. Every anchor throws
// if missing, so a patch that silently failed cannot be read as a null result.
//
// EVERY heading is SIGNED and UNWRAPPED, and the course over ground is carried beside it.
// NO FRAME TIME. Usage: node tools/_feelr5-kill.mjs [section...]
import { writeFileSync, mkdtempSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Vector3 } from './_handling-critic.mjs?shim=1';

const HERE = dirname(fileURLToPath(import.meta.url));
const { registerHooks } = await import('node:module');
registerHooks({
  resolve(s, c, n) {
    return s === 'three'
      ? { url: new URL('./_handling-critic.mjs?shim=1', import.meta.url).href, shortCircuit: true }
      : n(s, c);
  },
});
const DEG = 180 / Math.PI, DT = 1 / 120;
const BRAKE_CAP = 0.6;                    // main.js's frozen brake-authority cap
const out = []; const say = (s) => { console.log(s); out.push(s); };
const SRC = readFileSync(join(HERE, '..', 'game', 'physics.js'), 'utf8');
let vn = 0;
async function load(edits = []) {
  const dir = mkdtempSync(join(tmpdir(), 'feelr5-'));
  cpSync(join(HERE, '..', 'game', 'util.js'), join(dir, 'util.js'));
  let src = SRC;
  for (const [f, t] of edits) {
    if (!src.includes(f)) throw new Error('ANCHOR MISSING, patch not applied: ' + f);
    src = src.replace(f, t);
  }
  const f = join(dir, `p${++vn}.js`); writeFileSync(f, src);
  return import(pathToFileURL(f).href);
}
const ang = (x) => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };
const WANT = 1;   // every script here steers +1 (LEFT); a correct left turn is a POSITIVE yaw

// The kill-controls. `spinFloorConst` only exists once the file carries its own constant; until the
// fix lands, the floor is the borrowed `TUNE.handbrakeSlip * TUNE.handbrakeAssist` expression, so
// both anchors are tried and exactly one must be present.
function floorPatch(v) {
  const A = `Math.abs(rHold) + TUNE.handbrakeSlip * TUNE.handbrakeAssist`;
  const B = `Math.abs(rHold) + TUNE.spinDampDriftFloor`;
  const has = SRC.includes(A) ? A : (SRC.includes(B) ? B : null);
  if (!has) throw new Error('neither rAllow floor anchor is present');
  return [[has, `Math.abs(rHold) + ${v}`]];
}
const SPINDAMP_OFF = [[`  spinDamp: 6.0,`, `  spinDamp: 0.0,`]];

function mk(mod, kmh) {
  const p = mod.createPhysics({ blocks: [], bounds: 1e9 });
  p.reset(new Vector3(0, 0, 0), 0, kmh / 3.6); return p;
}
// Sampled reduction: signed unwrapped nose, signed unwrapped course over ground, peak signed slip,
// worst WRONG-WAY yaw rate, ground speed kept.
function drive(p, sec, input) {
  const cOf = (s) => s.yaw + Math.atan2(s.vLat, Math.max(Math.abs(s.speed), 0.6) * Math.sign(s.speed || 1));
  let nose = 0, course = 0, pkSigned = 0, worst = 0, prevYaw = p.state.yaw, prevC = cOf(p.state);
  const g0 = p.state.ground;
  for (let i = 0; i < Math.round(sec / DT); i++) {
    p.setInput(typeof input === 'function' ? input(i * DT, p.state) : input);
    p.step(DT);
    const s = p.state;
    nose += ang(s.yaw - prevYaw); prevYaw = s.yaw;
    const c = cOf(s); course += ang(c - prevC); prevC = c;
    if (Math.abs(s.slipAngle) > Math.abs(pkSigned)) pkSigned = s.slipAngle;
    worst = Math.min(worst, WANT * s.yawRate);
  }
  return { nose: WANT * nose * DEG, course: WANT * course * DEG, pkSlip: pkSigned * DEG,
    worst: worst * DEG, kept: 100 * p.state.ground / Math.max(g0, 0.01), end: p.state.ground * 3.6 };
}
// The user's own manoeuvre generator, lifted from tools/_hbtap-sharpness.mjs run().
const tapInput = (taps) => (t) => {
  let hb = false;
  for (let k = 0; k < taps; k++) { const s = 0.5 + k * 0.35; if (t >= s && t < s + 0.15) hb = true; }
  return { throttle: 1, steer: 1, handbrake: hb };
};
const fmt = (r) => `nose ${r.nose >= 0 ? '+' : ''}${r.nose.toFixed(1)} | course ${r.course >= 0 ? '+' : ''}${r.course.toFixed(1)}`
  + ` | peak signed slip ${r.pkSlip >= 0 ? '+' : ''}${r.pkSlip.toFixed(2)} | worst wrong-way yaw ${r.worst.toFixed(0)} deg/s`
  + ` | kept ${r.kept.toFixed(0)}% (${r.end.toFixed(0)} km/h)`;

const want = process.argv.slice(2);
const on = (n) => want.length === 0 || want.includes(String(n));

// V0 is whatever the working tree holds. Before the round-5 fix that was the borrowed
// `handbrakeSlip * handbrakeAssist` = 3.421 rad/s floor; after it, `spinDampDriftFloor` = 0.880.
// V1 pins the floor to 0.880 and V4 restores the pre-fix 3.421, so the same table reads correctly
// from either side of the change and the AFTER run can be checked against the BEFORE run.
const VARIANTS = [
  ['V0 AS SHIPPED (whatever game/physics.js holds)  ', []],
  ['V1 floor 0.880 (own constant),    spinDamp 6.0  ', floorPatch(0.88)],
  ['V2 floor 0.880 (own constant),    spinDamp 0.0  ', [...floorPatch(0.88), ...SPINDAMP_OFF]],
  ['V3 as shipped,                    spinDamp 0.0  ', SPINDAMP_OFF],
  ['V4 floor 3.421 (the pre-fix borrowed product)   ', floorPatch(3.421)],
  ['V5 floor 3.421 + spinDamp 0.0 (inertness proof) ', [...floorPatch(3.421), ...SPINDAMP_OFF]],
];

// =================================================================================================
// 1. THE USER'S MECHANIC. V1 must not cost it anything the player can feel, and V0 must equal V3
//    EXACTLY - that is the inertness proof: at HEAD's floor, deleting the damper changes nothing.
if (on(1)) {
  say('');
  say('== 1. THE TAP CHAIN under each variant, 120 Hz, deterministic (+ = the direction asked for)');
  for (const [label, edits] of VARIANTS) {
    const mod = await load(edits);
    say(`  --- ${label}`);
    for (const kmh of [100, 130, 200]) {
      for (const taps of [3, 5, 6]) {
        const r = drive(mk(mod, kmh), 4.0, tapInput(taps));
        say(`    ${kmh} km/h ${taps} taps: ${fmt(r)}`);
      }
    }
  }
}

// =================================================================================================
// 2. THE CASES A SPIN DAMPER EXISTS FOR. If V1 and V2 are identical here too, the fix buys nothing
//    and I should not ship it.
if (on(2)) {
  say('');
  say('== 2. THE OVER-ROTATION CASES (the damper only ever acts on excess, so this is where it must show)');
  const CASES = [
    ['held brake + full lock 2 s @130', 130, 2.5, (t) => (t < 0.5 ? { throttle: 1, steer: 1 } : { brake: BRAKE_CAP, steer: 1 })],
    ['held brake + full lock 2 s @200', 200, 2.5, (t) => (t < 0.5 ? { throttle: 1, steer: 1 } : { brake: BRAKE_CAP, steer: 1 })],
    ['Space HELD 3 s + lock  @250    ', 250, 3.0, () => ({ throttle: 1, steer: 1, handbrake: true })],
    ['Space HELD 3 s + lock  @130    ', 130, 3.0, () => ({ throttle: 1, steer: 1, handbrake: true })],
    ['8-tap MASH @200 (past stackMax)', 200, 4.5, tapInput(8)],
    ['5 taps then CENTRE the wheel   ', 130, 4.0, (t) => {
      let hb = false;
      for (let k = 0; k < 5; k++) { const s = 0.5 + k * 0.35; if (t >= s && t < s + 0.15) hb = true; }
      return { throttle: 1, steer: t > 2.3 ? 0 : 1, handbrake: hb };
    }],
  ];
  for (const [cl, kmh, sec, input] of CASES) {
    say(`  ${cl}`);
    for (const [label, edits] of VARIANTS) {
      const mod = await load(edits);
      const r = drive(mk(mod, kmh), sec, input);
      say(`    ${label}: ${fmt(r)}`);
    }
  }
}

// =================================================================================================
// 3. IS handbrakeTapDepthMax A DEAD CONSTANT? Reachable depth multiplier is 1 + 4*0.15 = 1.60 with
//    depthEnv <= 1, so 1.80 can never bind: 1.80 and 1.60 must be IDENTICAL and 1.40 must bite.
if (on(3)) {
  say('');
  say('== 3. handbrakeTapDepthMax dead-constant check');
  for (const cap of ['1.80', '1.60', '1.40', '1.20']) {
    const mod = await load(cap === '1.80' ? [] : [[`  handbrakeTapDepthMax: 1.80,`, `  handbrakeTapDepthMax: ${cap},`]]);
    const a = drive(mk(mod, 130), 4.0, tapInput(5));
    const b = drive(mk(mod, 130), 4.0, tapInput(6));
    say(`  cap ${cap}: 5 taps ${fmt(a)}`);
    say(`  cap ${cap}: 6 taps ${fmt(b)}`);
  }
}

// =================================================================================================
// 4. THE COMMENTS' OWN ARITHMETIC, checked against the code by running it rather than by reading it.
if (on(4)) {
  say('');
  say('== 4. WHAT THE CHAIN ACTUALLY COMMANDS (for the rule-5 comment corrections)');
  const mod = await load([[`      if (stackTurn > 0) rWant = Math.max(rWant, stackTurn);`,
    `      if (state.__cmd) { const c = state.__cmd; c.depthMulMax = Math.max(c.depthMulMax, depthMul);
        c.depthMax = Math.max(c.depthMax, Math.abs(depth)); c.stackMax = Math.max(c.stackMax, hbTapStack);
        c.stackTurnMax = Math.max(c.stackTurnMax, Math.abs(stackTurn));
        c.rWantMax = Math.max(c.rWantMax, Math.abs(rWant)); }
      if (stackTurn > 0) rWant = Math.max(rWant, stackTurn);`]]);
  for (const taps of [1, 3, 5, 6]) {
    const p = mk(mod, 130);
    p.state.__cmd = { depthMulMax: 0, depthMax: 0, stackMax: 0, stackTurnMax: 0, rWantMax: 0 };
    const r = drive(p, 4.0, tapInput(taps));
    const c = p.state.__cmd;
    say(`  ${taps} taps @130: max stack ${c.stackMax} | max depthMul ${c.depthMulMax.toFixed(3)}`
      + ` | max commanded slip ${c.depthMax.toFixed(4)} rad = ${(c.depthMax * DEG).toFixed(1)} deg`
      + ` | max |stackTurn| ${c.stackTurnMax.toFixed(3)} rad/s | reached peak slip ${Math.abs(r.pkSlip).toFixed(1)} deg`);
  }
}

writeFileSync(join(HERE, '..', 'verdicts', 'wave-s', 'feel-r5-kill' + (want.length ? '-' + want.join('') : '') + '.txt'), out.join('\n') + '\n');
