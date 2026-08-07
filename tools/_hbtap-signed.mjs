// _hbtap-signed.mjs - the SIGNED replacement for tools/_hbtap-sharpness.mjs's metric.
//
// WHY THIS FILE EXISTS. `_hbtap-sharpness.mjs:38` returns `turned: Math.abs(p.state.yaw - yaw0)`
// and `:51` asserts "5-6 taps must carry the heading past 270 deg" off that absolute value. That is
// the exact instrument defect round 3 named as its biggest find and that STATE.md:389-394 makes a
// permanent rule: an unsigned heading scores a car spinning AWAY from the corner as a car turning
// INTO it. `|yaw - yaw0|` is also WRAPPED to (-pi, pi], so a genuine 280 deg turn reads as 80 deg
// unless the sign happens to save it - two separate defects in one expression.
//
// WHAT THIS MEASURES INSTEAD, keeping the user's manoeuvre generator exactly (0.15 s press /
// 0.20 s gap inside the 0.70 s chain window, throttle and full lock held, 120 Hz):
//   * NOSE   - cumulative UNWRAPPED SIGNED heading, summed per tick, + = the direction asked for.
//   * COURSE - cumulative UNWRAPPED SIGNED direction of travel (yaw + atan2(vLat, speed)).
//              This is what separates a carve from a pirouette: in a 280 deg CARVE the car's
//              velocity vector comes round with the nose, so COURSE tracks NOSE. In a 280 deg
//              PIROUETTE the nose sweeps and the car keeps going roughly where it was, so COURSE
//              stays near zero. |yaw - yaw0| cannot tell those two apart; this can.
//   * the two differ by the net change in slip angle, which is exactly the pirouette component.
// Leaves tools/_hbtap-sharpness.mjs untouched. Usage: node tools/_hbtap-signed.mjs
import { Vector3 } from './_handling-critic.mjs?shim=1';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const { registerHooks } = await import('node:module');
registerHooks({
  resolve(s, c, n) {
    return s === 'three'
      ? { url: new URL('./_handling-critic.mjs?shim=1', import.meta.url).href, shortCircuit: true }
      : n(s, c);
  },
});
const mod = await import(pathToFileURL(join(HERE, '..', 'game', 'physics.js')).href);
const DEG = 180 / Math.PI, DT = 1 / 120;
const ang = (x) => { while (x > Math.PI) x -= 2 * Math.PI; while (x < -Math.PI) x += 2 * Math.PI; return x; };

// steer = +1 is LEFT (main.js maps A/Left to +1), so WANT = +1 here: the user's own tool presses
// steer 1 and a correct left turn is a POSITIVE yaw.
const WANT = 1;
function run(taps, kmh = 100) {
  const p = mod.createPhysics({ blocks: [], bounds: 1e9 });
  p.reset(new Vector3(0, 0, 0), 0, kmh / 3.6);
  const course0 = (s) => s.yaw + Math.atan2(s.vLat, Math.max(Math.abs(s.speed), 0.6) * Math.sign(s.speed || 1));
  let nose = 0, course = 0, pk = 0, pkSigned = 0, worstWrong = 0, unsigned = 0;
  let prevYaw = p.state.yaw, prevCourse = course0(p.state);
  const yaw0 = p.state.yaw;
  const press = 0.15, gap = 0.20, t0 = 0.5, total = 4.0;
  for (let i = 0; i < Math.round(total / DT); i++) {
    const t = i * DT;
    let hb = false;
    for (let k = 0; k < taps; k++) {
      const s = t0 + k * (press + gap);
      if (t >= s && t < s + press) hb = true;
    }
    p.setInput({ throttle: 1, steer: 1, handbrake: hb });
    p.step(DT);
    const s = p.state;
    nose += ang(s.yaw - prevYaw); prevYaw = s.yaw;
    const c = course0(s); course += ang(c - prevCourse); prevCourse = c;
    if (Math.abs(s.slipAngle) > Math.abs(pkSigned)) pkSigned = s.slipAngle;
    pk = Math.max(pk, Math.abs(s.slipAngle));
    worstWrong = Math.min(worstWrong, WANT * s.yawRate);
  }
  unsigned = Math.abs(p.state.yaw - yaw0) * DEG;   // what the user's tool reports, for comparison
  return { pk: pk * DEG, pkSigned: pkSigned * DEG, nose: WANT * nose * DEG,
    course: WANT * course * DEG, worstWrong: worstWrong * DEG, unsigned,
    ground: p.state.ground, kmh0: kmh };
}

console.log('tick 120 Hz (SUBSTEP 1/240 inside physics.js), entry 100 km/h, throttle + full LEFT lock held,');
console.log('0.15 s press / 0.20 s gap. + = the direction the driver asked for.');
console.log('');
const r = [1, 2, 3, 5, 6].map((n) => ({ n, ...run(n) }));
for (const x of r) {
  console.log(`${x.n} tap(s): NOSE ${x.nose >= 0 ? '+' : ''}${x.nose.toFixed(1)} deg (signed, unwrapped)`
    + ` | COURSE ${x.course >= 0 ? '+' : ''}${x.course.toFixed(1)} deg`
    + ` | nose-course ${(x.nose - x.course).toFixed(1)} deg`
    + ` | peak signed slip ${x.pkSigned >= 0 ? '+' : ''}${x.pkSigned.toFixed(1)} deg`
    + ` | worst WRONG-WAY yaw ${x.worstWrong.toFixed(0)} deg/s`
    + ` | end ground ${(x.ground * 3.6).toFixed(0)} km/h`
    + `   [_hbtap-sharpness.mjs would print |yaw-yaw0| = ${x.unsigned.toFixed(1)}]`);
}
const mono = (f) => f(r[0]) < f(r[1]) && f(r[1]) < f(r[2]);
const over270 = r[3].nose > 270 && r[4].nose > 270;
const noWrongWay = r.every((x) => x.worstWrong > -1);
console.log('');
console.log(`monotone in tap count, peak slip : ${mono((x) => x.pk) ? 'HOLDS' : 'BROKEN'}`);
console.log(`monotone in tap count, SIGNED nose: ${mono((x) => x.nose) ? 'HOLDS' : 'BROKEN'}`);
console.log(`5 and 6 taps past +270 deg SIGNED : ${over270 ? 'HOLDS' : 'DOES NOT HOLD'}`
  + ` (5 taps ${r[3].nose.toFixed(1)}, 6 taps ${r[4].nose.toFixed(1)})`);
console.log(`no wrong-way yaw at any tap count : ${noWrongWay ? 'HOLDS' : 'BROKEN'}`);
console.log(`carve, not pirouette (course tracks nose): `
  + r.map((x) => `${x.n}:${(100 * x.course / (x.nose || 1)).toFixed(0)}%`).join(' '));
