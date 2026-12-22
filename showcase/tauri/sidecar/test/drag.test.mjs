// Dragging in an app (act_in_app's drag step): what the helper is asked, when the person is asked first, what the
// overlay hears, and what Stop does with a button that is held. Against a fake helper: no real input. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterKill } from '../handsstop.mjs';
import { carryWay } from '../pointing.mjs';

// ---- the overlay gets numbers only
const step = { ev: 'step', do: 'drag', label: 'my secret', bounds: [1, 2, 3, 4], drop: [10, 20, 30, 40], carry: 600, grip: 120 };
assert.deepEqual(carryWay(step), { drop: [10, 20, 30, 40], carry: 600, grip: 120 });
for (const s of [{ ...step, do: 'click' }, { ...step, drop: [1, 2, 3] }, { ...step, drop: ['a', 2, 3, 4] }, { ...step, carry: 'secret' }, { ...step, grip: 1e9 }, {}, null]) assert.deepEqual(carryWay(s), {});

// ---- Stop in the middle: the helper takes it back and lets go; never when the button may be the person's own
{
  const T = 1_000_000, asked = [], letGo = async (...a) => { asked.push(a); return { ok: true, released: true }; };
  const kill = (held, o = {}) => afterKill({ platform: 'win32', killedAt: T, last: { do: 'drag', at: T - 400, held }, letGo, runner: async () => { throw new Error('never PowerShell: it would let go where it is'); }, ...o });
  assert.deepEqual(await kill([40, 50]), { held: false }); assert.deepEqual(asked, [[40, 50]]);
  for (const at of [T + 900, T - 9000]) assert.deepEqual(await kill([40, 50], { last: { do: 'drag', at, held: [1, 2] } }), { held: false }, 'what the helper said counts, not the clock'); assert.equal(asked.length, 3);
  for (const no of [null, undefined]) assert.deepEqual(await kill(no), { held: false }, 'not picked up yet, or let go already'); assert.equal(asked.length, 3);
  // Its last words were lost with it: near that moment the button is checked, long before or after it is not.
  for (const [at, n] of [[T - 60, 1], [T + 100, 1], [T + 300, 0], [T - 5000, 0]]) { const was = asked.length; assert.deepEqual(await kill(undefined, { last: { do: 'drag', at, from: [7, 8] } }), { held: false }); assert.equal(asked.length - was, n, `at ${at - T}`); } asked.length = 3;
  assert.deepEqual(await kill([4, 5], { letGo: async () => { throw new Error('gone'); } }), { held: true }); assert.deepEqual(await kill([4, 5], { letGo: null }), { held: true }); assert.deepEqual(await kill([4, 5], { fake: true }), { held: true }); assert.equal(asked.length, 3);
}

// ---- through act_in_app
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emma-drag-test-')), log = path.join(dir, 'calls.jsonl'), fake = path.join(dir, 'hands.mjs');
fs.writeFileSync(fake, `import fs from 'node:fs'; const a = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(a) + '\\n');
const window = { id: 7, app: 'Board', title: 'Board', bounds: [100, 50, 800, 600] }, controls = [{ id: 1, role: 'button', label: 'Card', bounds: [110, 60, 80, 20] }, { id: 2, role: 'group', label: 'Trash', bounds: [400, 60, 80, 20] }];
const gone = ${JSON.stringify(path.join(dir, 'gone'))}, scene = ${JSON.stringify(path.join(dir, 'scene.json'))};
let o = { ok: true, window, controls, texts: [] };
if (a[0] === 'act') {
  const p = JSON.parse(a[1]), ask = fs.existsSync(scene) ? JSON.parse(fs.readFileSync(scene, 'utf8')) : null, agreed = (s) => !ask || JSON.stringify(s.approved) === JSON.stringify(ask), at = p.steps.findIndex((s) => s.do === 'drag' && !agreed(s)), s = p.steps[at] ?? p.steps.find((s) => s.do === 'drag');
  o = { ok: true, done: p.steps.map((s) => 'did ' + s.do), window };
  if (fs.existsSync(gone)) o = { ok: false, error: 'No matching window is open.' };
  else if (p.steps.at(-1).text === 'Missing') o = { ok: false, error: 'no visible text', done: p.steps.slice(0, -1).map((s) => 'did ' + s.do) };
  if (!fs.existsSync(gone) && at >= 0) o = { ok: false, error: 'Stopped before dragging', done: p.steps.slice(0, at).map((s) => 'did ' + s.do), ask, at, window: 7, switched: true };
  else if (s) console.error('@' + ${JSON.stringify(JSON.stringify(step))});
}
console.log(JSON.stringify(o));`);
const scene = (v) => (v ? fs.writeFileSync(path.join(dir, 'scene.json'), JSON.stringify(v)) : fs.rmSync(path.join(dir, 'scene.json'), { force: true }));
process.env.ROAMIES_HANDS = fake;
const { createTools } = await import('../tools.mjs');
const noop = async () => {}, seen = [], asks = []; let yes = false, on = true, onAsk = null;
const { tools } = createTools({ allowActions: () => on, ui: (m) => { if (m.kind === 'hands') seen.push(m); }, ask: async (q) => { asks.push(typeof q === 'string' ? q : JSON.stringify(q)); onAsk?.(); return yes ? 'Allow' : 'No'; }, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test' });
const tool = (n) => tools.find((t) => t.name === n), acts = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1]).steps);
const drag = (s) => { fs.writeFileSync(log, ''); return tool('act_in_app').execute({ target: 'Board', steps: [{ do: 'drag', ...s }] }, { toolCallId: 't' }); };
if (process.platform !== 'win32') {
  if (tool('act_in_app')) { assert.ok(!tool('act_in_app').description.includes("do:'drag'")); await assert.rejects(drag({ text: 'Card', to_text: 'Done' }), /only works on Windows/); }
} else {
  assert.ok(tool('act_in_app').description.includes("do:'drag'"));
  await drag({ text: 'Card', to_text: 'Done' }); assert.deepEqual(acts(), [[{ do: 'drag', text: 'Card', to_text: 'Done' }]]); assert.equal(asks.length, 0);
  const s = seen.find((m) => m.step).step; assert.deepEqual(s.drop, [10, 20, 30, 40]); assert.equal(s.carry, 600); assert.ok(!JSON.stringify(seen).includes('secret'), 'never what it drags');
  // Words that read risky are marked; a yes the model writes itself never reaches the helper.
  await drag({ text: 'Card', to_text: 'Trash', confirmed: true, approved: { from: [] } }); assert.deepEqual(acts(), [[{ do: 'drag', text: 'Card', to_text: 'Trash', ask: true }]]);
  // The question names what the helper found there, not what the plan calls it. No: nothing more runs.
  const bin = { from: ['Junk letter', 'Inbox'], to: ['Slot', 'Recycle Bin'], risky: ['Recycle Bin'] }; scene(bin);
  await assert.rejects(drag({ text: 'Card', to_text: 'Slot' }), /said no/); assert.equal(asks.length, 1); assert.match(asks[0], /Junk letter.*Slot.*Recycle Bin/s); assert.equal(acts().length, 1);
  // Yes: only the rest runs, in that very window, with exactly what was agreed. The next one asks again.
  yes = true; fs.writeFileSync(log, ''); const done = await tool('act_in_app').execute({ target: 'Board', steps: [{ do: 'key', key: 'escape' }, { do: 'drag', text: 'Card', to_text: 'Slot' }, { do: 'wait', seconds: 1 }] }, { toolCallId: 't' });
  assert.deepEqual(acts()[1], [{ do: 'drag', text: 'Card', to_text: 'Slot', approved: bin }, { do: 'wait', seconds: 1 }]); assert.match(done, /did key, did drag, did wait/); assert.equal(JSON.parse(fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act')[1][1]).window, 7);
  await drag({ text: 'Other', to_text: 'Slot' }); assert.equal(asks.length, 3, 'each one asks');
  // More than three in one plan: each has its own question. What ran before a failure is said, with the plan's own numbers.
  asks.length = 0; await tool('act_in_app').execute({ target: 'Board', steps: ['A', 'B', 'C', 'D', 'E'].map((text) => ({ do: 'drag', text, to_text: 'Slot' })) }, { toolCallId: 't' }); assert.equal(asks.length, 5);
  // A thing that keeps changing is asked about three times, not forever.
  { const was = asks.length; onAsk = () => scene({ ...bin, from: [`${asks.length} minutes ago`] }); await assert.rejects(drag({ text: 'Card', to_text: 'Slot' })); onAsk = null; assert.equal(asks.length - was, 3); scene(bin); }
  fs.writeFileSync(log, ''); await assert.rejects(tool('act_in_app').execute({ target: 'Board', steps: [{ do: 'key', key: 'escape' }, { do: 'drag', text: 'Card', to_text: 'Slot' }, { do: 'click_text', text: 'Missing' }] }, { toolCallId: 't' }), /Done before it, so don't repeat: did key, did drag/);
  { const p = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1])).at(-1); assert.equal(p.first, 1); assert.equal(p.switched, true); }
  // By id: what is listed there goes along, words beside it don't, and a closed window is never swapped for another.
  scene(null); const look = () => tool('read_window').execute({ target: 'Board' }, { toolCallId: 'r' });
  await look(); await drag({ id: 1, text: 'Old draft', to_id: 2, to_text: 'Done' }); assert.deepEqual(acts(), [[{ do: 'drag', id: 1, to_id: 2, label: 'Card', to_label: 'Trash', ask: true }]]);
  await look(); fs.writeFileSync(path.join(dir, 'gone'), ''); await assert.rejects(drag({ id: 1, to_id: 2 }), /No matching window/); assert.equal(acts().length, 1); fs.rmSync(path.join(dir, 'gone'));
  on = false; await assert.rejects(drag({ text: 'Card', to_text: 'Done' })); assert.equal(fs.readFileSync(log, 'utf8'), '', 'app actions are off: nothing runs');
}
fs.rmSync(dir, { recursive: true, force: true });
console.log('drag tests: passed');
