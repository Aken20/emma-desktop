// Emma at work (showcase/roamies/remi-body.js): her finger is on the spot when the step's lead is up, she stands
// clear of what she touches and on the screen, waits between steps, goes home after, looks sorry when a run did not
// work, and leaves nothing running. Also the wait itself: who asks for it, and what Stop makes of it. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { afterKill } from '../handsstop.mjs';

const root = new URL('../../../', import.meta.url), read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
// Just enough of three.js for a pose: vectors do real sums, turns are ignored.
class Vec { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { Object.assign(this, { x, y, z }); return this; } clone() { return new Vec(this.x, this.y, this.z); } copy(o) { return this.set(o.x, o.y, o.z); }
  sub(o) { return this.set(this.x - o.x, this.y - o.y, this.z - o.z); } addScaledVector(o, k) { return this.set(this.x + o.x * k, this.y + o.y * k, this.z + o.z * k); } multiplyScalar(k) { return this.set(this.x * k, this.y * k, this.z * k); }
  dot(o) { return this.x * o.x + this.y * o.y + this.z * o.z; } length() { return Math.hypot(this.x, this.y, this.z); } normalize() { return this.multiplyScalar(1 / (this.length() || 1)); } distanceTo(o) { return this.clone().sub(o).length(); }
  applyQuaternion() { return this; } lerp(o, k) { return this.addScaledVector(o.clone().sub(this), k); } }
class Quat { clone() { return new Quat(); } copy() { return this; } slerp() { return this; } invert() { return this; } multiply() { return this; } setFromUnitVectors() { return this; } }
function world({ ready = true, reduced = false, theme = true } = {}) {
  const at = { head: [0, 1.4], chest: [0, 1.15], spine: [0, 1], neck: [0, 1.3] };
  for (const [s, k] of [['left', 1], ['right', -1]]) Object.assign(at, { [s + 'UpperArm']: [k * 0.1, 1.3], [s + 'LowerArm']: [k * 0.32, 1.3], [s + 'Hand']: [k * 0.53, 1.3], [s + 'IndexDistal']: [k * 0.65, 1.3] });
  const bones = {}, bone = (n) => (at[n] ? (bones[n] ??= { quaternion: new Quat(), rotation: new Vec(), parent: { updateWorldMatrix() {}, getWorldQuaternion: () => new Quat() }, updateWorldMatrix() {}, getWorldPosition: (v) => v.set(...at[n], 0) }) : null);
  const faces = {}, log = { rest: 0, renders: 0, fail: 0 }, dom = { width: 0, height: 0 };
  const b = { V: { Vector3: Vec, Quaternion: Quat, OrthographicCamera: class { constructor() { this.position = new Vec(); } updateProjectionMatrix() {} } }, scene: {}, gaze: { position: new Vec() },
    renderer: { domElement: dom, setPixelRatio() {}, setSize(w, h) { dom.width = w; dom.height = h; }, render() { log.renders++; } },
    vrm: { humanoid: { getNormalizedBoneNode: bone, resetNormalizedPose() {} }, scene: { rotation: {}, updateMatrixWorld() {}, getWorldQuaternion: () => new Quat() }, expressionManager: { getValue: (n) => faces[n] ?? 0, setValue: (n, v) => { faces[n] = v; } }, update() {} } };
  const ctx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } }), added = [];
  let queue = [], now = 0;
  const document = { hidden: false, body: { append: (e) => added.push(e) }, createElement: () => ({ style: {}, setAttribute() {}, getContext: () => ctx }) };
  const Roamie = { safe: { top: 0, right: 0, bottom: 40, left: 0 }, remiLive: { body: () => (ready ? b : null), rest: () => { log.rest++; }, fail: () => { log.fail++; ready = false; } } };
  const window = { Roamie, devicePixelRatio: 1, ...(theme ? { EmmaTheme: { color: {} } } : {}) };
  vm.runInNewContext(read('roamies/remi-body.js'), { window, document, innerWidth: 1600, innerHeight: 900, performance: { now: () => now }, matchMedia: () => ({ matches: reduced }), requestAnimationFrame: (f) => { queue.push(f); return queue.length; }, cancelAnimationFrame: () => { queue = []; }, Math, Promise, Object, Set });
  return { body: Roamie.remiBody, Roamie, log, faces, added, document, get idle() { return queue.length === 0; }, run(ms) { for (const end = now + ms; now < end;) { now += 16; const q = queue; queue = []; for (const f of q) f(now); } } };
}
const step = (o) => ({ x: 600, y: 300, w: 80, h: 30, do: 'click', lead: 330, ...o });

// ---- when she can come
assert.equal(world({ ready: false }).body.can(), false, 'no live model: the disc does it as before');
assert.equal(world({ reduced: true }).body.can(), false, 'less motion asked for: she stays put');
{ const w = world(); w.Roamie.game = true; assert.equal(w.body.can(), false, 'not over a game'); w.Roamie.game = false; w.document.hidden = true; assert.equal(w.body.can(), false); w.document.hidden = false; assert.equal(w.body.can(), true); }
// Asking measures her once, in the T pose: her disc's picture gets its own pose back straight away, not after her first trip.
{ const w = world(); w.body.can(); w.body.can(); assert.equal(w.log.rest, 1); }

// ---- the touch is on time, near or far, and never before
for (const [name, from] of [['near', [720, 420]], ['far', [1500, 860]]]) {
  const w = world(); assert.equal(w.body.start(...from), true); w.run(100);
  w.body.step(step()); w.run(256);
  assert.equal(w.body.at.rings, 0, `${name}: nothing is touched before the step acts`);
  w.run(330 - 256 + 16);
  const a = w.body.at; assert.equal(a.rings, 1, `${name}: touched as the wait is up`);
  assert.ok(a.reach > 0.99 && a.show === 1 && Math.hypot(a.to[0] - 640, a.to[1] - 315) < 8, `${name}: her finger is on the button's middle (${a.to})`);
  assert.ok(Math.abs(a.x - 640) > 30, 'and she stands beside it, not on it');
}
// The next step straight away: she goes on from where she is; a hover touches nothing.
{ const w = world(); w.body.start(700, 400); w.body.step(step()); w.run(400); w.body.step(step({ y: 340, hover: true })); w.run(700); assert.equal(w.body.at.rings, 0); assert.ok(Math.abs(w.body.at.to[1] - 355) < 1); }
// Typing: a wide field is touched near its end, then her hands go to the keys; what is typed is never sent to the page.
{ const w = world(); w.body.start(700, 400); w.body.step(step({ x: 200, w: 500, do: 'fill' })); w.run(350); assert.ok(w.body.at.to[0] > 660 && w.body.at.to[0] < 700); w.run(400); assert.ok(w.body.at.keys > 0.9); w.run(1200); assert.equal(w.body.at.keys, 0); }

// ---- on the side with room, her face on the screen, and every point within an arm's reach
for (const [x, y] of [[5, 5], [1595, 5], [5, 895], [1595, 895], [800, 450], [1400, 450]]) {
  const s = world().body.stand(x, y); assert.ok(s.y - 236 >= 0 && s.y - 236 * 0.8 < 900 && s.x > 0 && s.x < 1600, `stands on the screen for ${x},${y}: ${s.x},${s.y}`);
  if (y > 100) assert.ok(Math.hypot(Math.abs(s.x - x) - 236 * 0.055, y - (s.y - 236 * 0.8)) < 236 * 0.34, `reaches ${x},${y}`);
}
// Low down she stands behind the taskbar's edge; for something on the taskbar itself nothing is cut off.
assert.equal(world().body.stand(300, 812).hide, 860); assert.equal(world().body.stand(300, 880).hide, null); assert.equal(world().body.stand(300, 300).hide, null);
assert.equal(world().body.stand(1500, 400).side, 'left'); assert.equal(world().body.stand(300, 400).side, 'right');

// ---- the end: home, the model back in the disc's pose, nothing left running; another step cancels it
{
  const w = world(); w.body.start(700, 400); w.body.step(step()); w.run(400);
  let home = null; w.body.end(100, 100).then((v) => { home = v; }); w.run(600); w.body.step(step()); await null; await null;
  assert.equal(home, false, 'another step soon after: she stays'); assert.equal(w.body.active, true); w.run(400);
  w.body.end(100, 100).then((v) => { home = v; }); w.run(2000); await null; await null;
  assert.equal(home, true); assert.equal(w.body.active, false); assert.equal(w.log.rest, 2); assert.equal(w.idle, true, 'no frames while she is home'); assert.equal(w.added[0].style.display, 'none');
}
{ const w = world(); w.body.start(700, 400); w.body.step(step()); w.run(400); w.body.end(100, 100, { missed: true }); w.run(900); assert.equal(w.body.at.expr, 'sad'); assert.ok(w.faces.sad > 0.7 && w.faces.happy === 0, 'it did not work, and she does not look as if it had'); }
{ const w = world(); w.body.start(700, 400); w.run(50); w.body.drop(); assert.equal(w.body.active, false); assert.equal(w.idle, true); assert.equal(w.log.rest, 2, 'Esc: gone at once'); }

// ---- the wait: asked for only while acting and only as long as she needs; never what is typed
const tools = read('tauri/sidecar/tools.mjs'), side = read('tauri/sidecar/sidekick.mjs');
assert.match(tools, /const wait = acting \? handsLead\(\) : 0;/); assert.match(side, /config\.comeOver !== false && bodyReady \? HANDS_LEAD : 0/);
assert.ok(!/ui\(\{ kind: 'hands'[^\n]*ev\.(?:text|label)/.test(tools), 'the page is told where, never what');
// Stopped while she was on her way: nothing was pressed, so nothing is let go of and nobody is told to click.
const T = 1e6;
for (const what of ['click_at', 'click', 'fill']) assert.deepEqual(await afterKill({ platform: 'win32', killedAt: T, last: { do: what, at: T + 200 }, runner: () => { throw new Error('must not run'); } }), { held: false });
// Just before that moment the press may already have happened (the helper's line can be read a little late): checked.
{ let ran = 0; assert.deepEqual(await afterKill({ platform: 'win32', killedAt: T, last: { do: 'click_at', at: T + 60 }, runner: () => { ran++; return 'released'; } }), { held: false }); assert.equal(ran, 1); }
console.log('emma at work tests: passed');
