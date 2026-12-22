// Emma at work (showcase/roamies/remi-body.js): her finger is on the spot when the step's lead is up, she stands
// clear of what she touches and on the screen, waits between steps, goes home after, looks sorry when a run did not
// work, and leaves nothing running. Also the wait itself: who asks for it, and what Stop makes of it. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { afterKill } from '../handsstop.mjs';
import { scrollWay } from '../pointing.mjs';

const root = new URL('../../../', import.meta.url), read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
// Just enough of three.js for a pose: vectors do real sums, turns are ignored.
class Vec { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { Object.assign(this, { x, y, z }); return this; } clone() { return new Vec(this.x, this.y, this.z); } copy(o) { return this.set(o.x, o.y, o.z); }
  sub(o) { return this.set(this.x - o.x, this.y - o.y, this.z - o.z); } addScaledVector(o, k) { return this.set(this.x + o.x * k, this.y + o.y * k, this.z + o.z * k); } multiplyScalar(k) { return this.set(this.x * k, this.y * k, this.z * k); }
  dot(o) { return this.x * o.x + this.y * o.y + this.z * o.z; } length() { return Math.hypot(this.x, this.y, this.z); } normalize() { return this.multiplyScalar(1 / (this.length() || 1)); } distanceTo(o) { return this.clone().sub(o).length(); }
  applyQuaternion() { return this; } lerp(o, k) { return this.addScaledVector(o.clone().sub(this), k); } add(o) { return this.addScaledVector(o, 1); } crossVectors() { return this; } }
class Quat { clone() { return new Quat(); } copy() { return this; } slerp() { return this; } invert() { return this; } multiply() { return this; } setFromUnitVectors() { return this; } setFromAxisAngle() { return this; } }
function world({ ready = true, reduced = false, theme = true, stored = {} } = {}) {
  const at = { hips: [0, 0.8], head: [0, 1.4], chest: [0, 1.15], spine: [0, 1], neck: [0, 1.3] };
  for (const [s, k] of [['left', 1], ['right', -1]]) Object.assign(at, { [s + 'UpperLeg']: [k * 0.08, 0.75], [s + 'LowerLeg']: [k * 0.08, 0.4], [s + 'Foot']: [k * 0.08, 0.07], [s + 'UpperArm']: [k * 0.1, 1.3], [s + 'LowerArm']: [k * 0.32, 1.3], [s + 'Hand']: [k * 0.53, 1.3], [s + 'IndexDistal']: [k * 0.65, 1.3] });
  const bones = {}, bone = (n) => (at[n] ? (bones[n] ??= { quaternion: new Quat(), rotation: new Vec(), position: new Vec(...at[n]), getWorldQuaternion: () => new Quat(), parent: { updateWorldMatrix() {}, getWorldQuaternion: () => new Quat() }, updateWorldMatrix() {}, getWorldPosition: (v) => v.set(...at[n], 0) }) : null);
  const faces = {}, log = { rest: 0, renders: 0, fail: 0 }, dom = { width: 0, height: 0 };
  const b = { V: { Vector3: Vec, Quaternion: Quat, OrthographicCamera: class { constructor() { this.position = new Vec(); } updateProjectionMatrix() {} } }, scene: {}, gaze: { position: new Vec() },
    renderer: { domElement: dom, setPixelRatio() {}, setSize(w, h) { dom.width = w; dom.height = h; }, render() { log.renders++; } },
    vrm: { humanoid: { getNormalizedBoneNode: bone, resetNormalizedPose() {} }, scene: { rotation: {}, position: new Vec(), updateMatrixWorld() {}, getWorldQuaternion: () => new Quat() }, expressionManager: { getValue: (n) => faces[n] ?? 0, setValue: (n, v) => { faces[n] = v; } }, update() {} } };
  const ctx = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } }), added = [];
  let queue = [], timers = [], now = 0, ids = 0; const on = {};
  const document = { hidden: false, body: { append: (e) => added.push(e) }, createElement: () => ({ style: {}, setAttribute() {}, getContext: () => ctx }) };
  const Roamie = { safe: { top: 0, right: 0, bottom: 40, left: 0 }, remiLive: { body: () => (ready ? b : null), rest: () => { log.rest++; }, fail: (e) => { log.fail++; log.why = e; ready = false; } } };
  const window = { Roamie, devicePixelRatio: 1, ...(theme ? { EmmaTheme: { color: {} } } : {}) };
  const localStorage = { getItem: (k) => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } }; document.documentElement = {};
  vm.runInNewContext(`${read('roamies/remi-idle.js')};${read('roamies/remi-body.js')}`, { window, document, innerWidth: 1600, innerHeight: 900, performance: { now: () => now }, matchMedia: () => ({ matches: reduced }), requestAnimationFrame: (f) => { queue.push(f); return queue.length; }, cancelAnimationFrame: () => { queue = []; }, localStorage, addEventListener: (n, f) => { (on[n] ??= []).push(f); },
    setTimeout: (f, ms) => { timers.push({ id: ++ids, at: now + ms, f }); return ids; }, clearTimeout: (id) => { timers = timers.filter((x) => x.id !== id); }, Math, Promise, Object, Set });
  const fire = (n, x, y, buttons = 1) => { const e = { clientX: x, clientY: y, button: 0, buttons, target: document.body, preventDefault() {}, stopImmediatePropagation() { e.taken = true; } }; for (const f of on[n] ?? []) f(e); return !!e.taken; };
  return { body: Roamie.remiBody, Roamie, log, faces, added, document, fire, stored, get idle() { return queue.length === 0 && !timers.length; }, run(ms) { for (const end = now + ms; now < end;) { now += 16; const due = timers.filter((x) => x.at <= now); timers = timers.filter((x) => x.at > now); for (const x of due) x.f(); const q = queue; queue = []; for (const f of q) f(now); } } };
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

// ---- at home: on the taskbar all day, few frames, and one of her at a time
{
  const w = world(); assert.equal(w.body.stay(true), true); w.run(400);
  let a = w.body.at; assert.equal(a.mode, 'home'); assert.equal(a.y, 860, 'on the taskbar'); assert.ok(a.x > 1400 && a.show === 1);
  w.run(1500); const n = w.log.renders; w.run(3000); assert.ok(w.log.renders - n <= 64, `about 20 frames a second: ${(w.log.renders - n) / 3}`); assert.ok(w.log.renders - n > 40);
  // Only she takes clicks, and only at home. Tapped, she waves.
  assert.equal(w.body.hit(a.x, 760), true); assert.equal(w.body.hit(a.x - 60, 760), false); assert.equal(w.fire('pointerdown', a.x - 60, 760), false, 'a click beside her is not hers');
  assert.equal(w.fire('pointerdown', a.x, 760), true); w.fire('pointerup', a.x, 760); w.run(100); assert.equal(w.log.why, undefined); assert.equal(w.body.at.doing, 'wave');
  // Picked up and put down: she falls to the taskbar, stays there, and is there again next time.
  w.fire('pointerdown', a.x, 760); w.fire('pointermove', 500, 400); assert.equal(w.body.at.hop, 360); assert.equal(w.body.hit(5, 5), true, 'held: every move is hers'); w.fire('pointerup', 500, 400); w.run(900);
  assert.equal(w.body.at.hop, 0); assert.equal(w.body.at.x, 500); { const z = world({ stored: w.stored }); z.body.stay(true); z.run(300); assert.equal(Math.round(z.body.at.x), 500); }
  // Let go where the page could not see it.
  w.fire('pointerdown', 500, 760); w.fire('pointermove', 520, 700); w.fire('pointermove', 540, 700, 0); assert.equal(w.body.hit(5, 5), false);
  w.run(600);
  // To work from there, on time, and back to her place without going away.
  const x = w.body.at.x; assert.equal(w.body.start(9, 9), true); assert.equal(w.body.hit(x, 760), false, 'at work every click goes through'); w.body.step(step()); w.run(256); assert.equal(w.body.at.rings, 0); w.run(90); a = w.body.at; assert.equal(a.rings, 1); assert.equal(a.calm, 0); assert.ok(Math.hypot(a.to[0] - 640, a.to[1] - 315) < 8);
  let home = null; w.body.end(9, 9).then((v) => { home = v; }); w.run(2200); await null; await null; assert.equal(home, true); assert.equal(w.body.at.mode, 'home'); assert.equal(w.body.at.x, x);
  // Not wanted any more (a film, her disc is out, switched off): gone and nothing runs. Asked while she works, she finishes first.
  w.body.start(9, 9); w.body.step(step()); w.run(100); w.body.stay(false); w.run(300); assert.equal(w.body.at.mode, 'work'); w.body.stay(true); w.body.end(9, 9); w.run(2200); assert.equal(w.body.at.mode, 'home');
  w.body.stay(false); w.run(400); assert.equal(w.body.active, false); assert.equal(w.idle, true); assert.equal(w.added[0].style.display, 'none');
}
// The end of a job: she is never gone in between, also when the overlay lets go of the pen as it resolves.
{ const w = world(); w.body.stay(true); w.run(400); w.body.start(9, 9); w.body.step(step()); w.run(500); w.body.end(9, 9).then(() => w.body.drop('work')); for (let i = 0; i < 40; i++) { w.run(50); await null; await null; assert.equal(w.body.active, true, `there at ${i * 50} ms`); } assert.equal(w.body.at.show, 1); }
// A step at any moment of the way home is work again: her finger on it, clicks through her, not back on the taskbar.
for (const ms of [1300, 1440, 1500, 1600, 1660, 1800]) { const w = world(); w.body.stay(true); w.run(400); w.body.start(9, 9); w.body.step(step()); w.run(500); w.body.end(9, 9); w.run(ms); w.body.step(step()); w.run(352); const a = w.body.at; assert.equal(a.mode, 'work', `${ms}`); assert.equal(a.show, 1); assert.ok(a.rings && a.y < 600, `${ms}: ${a.y}`); assert.equal(w.body.hit(a.x, a.y - 100), false); }
// Work while she is carried or falling: from there, not floating above what she touches.
for (const wait of [0, 130]) { const w = world(); w.body.stay(true); w.run(400); const x = w.body.at.x; w.fire('pointerdown', x, 760); w.fire('pointermove', 1200, 400); if (wait) { w.fire('pointerup', 1200, 400); w.run(wait); } assert.ok(w.body.at.hop > 0); w.body.start(9, 9); w.body.step(step()); w.run(346); assert.equal(w.body.at.hop, 0); assert.equal(w.body.at.rings, 1); w.fire('pointermove', 100, 100); assert.ok(Math.abs(w.body.at.x - 640) < 200, 'the mouse has let go of her'); }
// A card over her keeps its clicks.
{ const w = world(); w.body.stay(true); w.run(400); w.Roamie.inkHit = () => true; assert.equal(w.fire('pointerdown', w.body.at.x, 760), false); assert.equal(w.fire('contextmenu', w.body.at.x, 760), false); }
// ---- pointing things out: her finger is the pen, on the line all the way, and a step in an app goes first
{
  const w = world(), line = [[300, 300], [900, 340], [500, 600]]; w.body.stay(true); w.run(400);
  assert.equal(await w.body.pen.take(800, 34), true); assert.equal(w.body.at.mode, 'draw');
  let done = false, seen = 0; w.body.pen.trace(line, 1, (u) => { seen = u; }).then(() => { done = true; });
  for (let i = 0; i < 140 && !done; i++) {
    w.run(16); await null; await null; await null; const a = w.body.at;
    if (seen > 0) assert.ok(Math.hypot(Math.abs(a.x - a.to[0]) - 236 * 0.055, a.to[1] - (a.y - 236 * 0.8)) < 236 * 0.35, `her finger reaches the line at ${seen}`);
  }
  assert.equal(done, true); assert.equal(seen, 1); assert.deepEqual([...w.body.pen.tip].map(Math.round), [500, 600]); assert.equal(w.body.hit(w.body.at.x, w.body.at.y - 100), false, 'clicks go through her');
  w.body.pen.park('tap', 500, 600); w.run(3000); assert.equal(w.body.at.show, 1, 'she waits there');
  w.body.pen.release(); w.run(2200); await null; assert.equal(w.body.at.mode, 'home'); assert.equal(w.body.at.y, 860); assert.equal(w.body.pen.held, false);
}
// Called away in the middle of a line: the line's promise still ends, and she touches in time.
{
  const w = world(); w.body.stay(true); w.run(400); await w.body.pen.take(800, 34); let done = false; w.body.pen.trace([[300, 300], [900, 340]], 1).then(() => { done = true; }); w.run(200); await null; await null; w.run(300);
  w.body.start(9, 9); w.body.step(step()); assert.equal(w.body.pen.held, false); await new Promise((r) => setImmediate(r)); assert.equal(done, true); w.run(346); assert.equal(w.body.at.rings, 1); assert.equal(w.body.at.mode, 'work');
  assert.equal(await w.body.pen.take(1, 1), false, 'not in the middle of a job'); let over = null; w.body.end(9, 9).then((v) => { over = v; }); w.run(200);
  assert.equal(await w.body.pen.take(1, 1), true, 'but right after one'); await null; assert.equal(over, true); w.body.drop('work'); assert.equal(w.body.active, true);
}
// Not on the desktop between jobs: she comes for the drawing and goes after it.
{ const w = world(); assert.equal(await w.body.pen.take(800, 34), true); const p = w.body.pen.move(300, 300); w.run(400); await p; assert.equal(w.body.at.show, 1); w.body.pen.release(); w.run(2200); assert.equal(w.body.active, false); assert.equal(w.idle, true); }
// Scrolling: a push up the page to go down, the other way to go up; to the very end she goes on till the next step.
for (const [dir, sign] of [['down', -1], ['up', 1], ['down to the end', -1]]) { const w = world(); w.body.start(700, 400); w.body.step(step({ do: 'scroll', dir })); w.run(350); const y = w.body.at.to[1]; w.run(170); assert.equal(Math.sign(w.body.at.to[1] - y), sign, dir); w.run(4000); const a = w.body.at.to[1]; w.run(64); assert.equal(w.body.at.to[1] !== a, dir.includes('end'), dir); }
assert.deepEqual(scrollWay({ do: 'scroll', label: 'down to the end' }), { dir: 'down to the end' }); for (const x of [{ do: 'scroll', label: 'my password' }, { do: 'scroll', label: 'down my password' }, { do: 'fill', label: 'up' }, {}, null]) assert.deepEqual(scrollWay(x), {}, 'only a direction is passed on, never words from an app');
// Dragging: she touches it on time, holds it, and her finger is where the mouse is all the way to the drop, within reach.
for (const [fx, fy, tx, ty] of [[300, 300, 900, 500], [1200, 300, 200, 700], [400, 400, 460, 400]]) {
  const w = world(), carry = Math.min(1400, Math.max(400, 300 + 0.9 * Math.hypot(tx - fx, ty - fy))); w.body.start(9, 9); w.body.step({ x: fx - 20, y: fy - 10, w: 40, h: 20, do: 'drag', lead: 330, drop: [tx - 30, ty - 30, 60, 60], carry, grip: 120 });
  w.run(352); assert.equal(w.body.at.rings, 1); let off = 0;
  for (let ms = 352; ms < 330 + 120 + carry; ms += 16) {
    const u = Math.min(1, Math.max(0, (ms - 450) / carry)), k = u * u * (3 - 2 * u), a = w.body.at; off = Math.max(off, Math.hypot(a.to[0] - (fx + (tx - fx) * k), a.to[1] - (fy + (ty - fy) * k)));
    assert.ok(Math.hypot(Math.abs(a.x - a.to[0]) - 236 * 0.055, a.to[1] - (a.y - 236 * 0.8)) < 236 * 0.36, `her hand stays on it at ${ms}`); w.run(16);
  }
  assert.ok(off < 40, `never far from the mouse: ${off}`); w.run(250); assert.deepEqual([...w.body.at.to].map(Math.round), [tx, ty]); assert.equal(w.body.at.show, 1);
}
// Less motion asked for: she stands there, still. No model, or a game in front: she isn't there.
{ const w = world({ reduced: true }); w.body.stay(true); w.run(600); assert.equal(w.body.at.show, 1); const n = w.log.renders; w.run(3000); assert.ok(w.log.renders - n < 10); assert.equal(w.body.can(), false); }
{ const w = world({ ready: false }); assert.equal(w.body.stay(true), false); assert.equal(w.body.active, false); } { const w = world(); w.Roamie.game = true; assert.equal(w.body.stay(true), false); }

// ---- what she does there (remi-idle.js): quiet, varied, and never while she is with you
{
  const { remiIdle } = world().Roamie; let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, b = remiIdle.make(rnd), did = []; let last = null, ended = 0, gap = Infinity;
  const finite = (p) => { for (const v of [...Object.values(p.rot).flat(), p.shift, p.lift, p.yaw, p.mouth, p.lids, ...['left', 'right'].flatMap((s) => (p[s] ? [...p[s].at, p[s].w] : []))]) if (!Number.isFinite(v)) return false; return p.lids <= 1 && p.mouth <= 1; };
  for (let i = 0, t = 0; t < 3600; i++, t += 1 / 30) { assert.ok(finite(b.frame(1 / 30, { quiet: 1, away: 0 }))); if (b.doing !== last) { if (b.doing) { if (did.length) gap = Math.min(gap, t - ended); did.push(b.doing); } else ended = t; last = b.doing; } }
  assert.ok(did.length > 80 && did.length < 220, `${did.length} in an hour`); assert.ok(gap >= 13.9, `never closer than ${gap}`); assert.ok(did.every((n, i) => n !== did[i - 1]), 'never the same twice running'); assert.ok(!did.includes('wave') && !did.includes('startle')); assert.ok(did.filter((n) => n === 'stretch' || n === 'yawn').length < did.length / 4);
  const c = remiIdle.make(rnd), run = (s, e) => { let p; for (let t = 0; t < s; t += 1 / 30) p = c.frame(1 / 30, e); return p; };
  run(170, { quiet: 170, away: 0 }); assert.equal(c.posture, 'stand'); run(20, { quiet: 200, away: 0 }); assert.equal(c.posture, 'sit', 'nobody has needed her for a while'); run(2, { quiet: 200, away: 0, mode: 'listen' }); assert.equal(c.posture, 'stand', 'up when you talk to her');
  assert.ok(run(3, { quiet: 400, away: 301 }).lids > 0.95); assert.equal(c.posture, 'sleep'); run(0.1, { quiet: 400, away: 0 }); assert.equal(c.posture, 'stand', 'the mouse wakes her'); assert.equal(c.doing, 'startle');
  assert.ok(run(1, { voice: 0.6 }).mouth > 0.5, 'she talks along'); for (let i = 0; i < 60; i++) { run(1, { mode: 'think' }); assert.equal(c.doing, null, 'no fidgeting while she thinks'); }
}

// The setting: on unless switched off, told to the page when it changes, and only for her.
{ const side = read('tauri/sidecar/sidekick.mjs'); assert.match(side, /\n  stay: true,/); assert.match(side, /const stayUi = \(\) => ui\(\{ kind: 'stay', on: config\.stay !== false && \(config\.look \?\? 'classic'\) === 'remi', over: config\.comeOver !== false \}\)/); assert.equal(side.match(/\bstayUi\(\);/g).length, 4); }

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
