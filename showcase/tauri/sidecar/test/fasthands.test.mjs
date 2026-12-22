// Fast hands (fast_act): the model gives small steps in words, Jev (TypeSafe) says which on-screen control each one
// means, and the hands helper does them. Against a fake hands helper and a fake fetch: no real input, no network.
// Also: Stop kills a running helper, for act_in_app too. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

if (!['darwin', 'win32'].includes(process.platform)) { console.log('fast hands tests: skipped (macOS and Windows only)'); process.exit(0); }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'emma-fasthands-test-'));
const at = (f) => path.join(dir, f);
const log = at('calls.jsonl'), fake = at('hands.mjs');
// The fake helper: `ui` lists the scene's controls (a later read can list others), `act` does what the real one
// does with a plan: refuses a risky click that wasn't confirmed, stops at a step that fails, and can hang (to be killed).
fs.writeFileSync(fake, `import fs from 'node:fs'; const a = process.argv.slice(2);
const at = (f) => ${JSON.stringify(dir)} + '/' + f;
fs.appendFileSync(at('calls.jsonl'), JSON.stringify(a) + '\\n');
const scene = JSON.parse(fs.readFileSync(at('scene.json'), 'utf8'));
// The window a command names: the scene's own, or the one that came forward after a key step (scene.next).
const named = (spec) => (scene.next && (String(spec) === 'window:' + scene.next.id || String(spec) === String(scene.next.id)) ? scene.next : scene.win);
const win = a[0] === 'act' ? named(JSON.parse(a[1]).window) : named(a.find((x) => /^window:/.test(x)));
const reads = fs.existsSync(at('reads')) ? Number(fs.readFileSync(at('reads'), 'utf8')) : 0;
const listAt = (n) => scene.lists[Math.max(0, Math.min(n, scene.lists.length - 1))];
let o = { ok: true, window: win };
if (a[0] === 'ui') {
  fs.writeFileSync(at('reads'), String(reads + 1));
  o = { ok: true, window: win, controls: listAt(reads).map((c, i) => ({ id: i + 1, role: c[0], label: c[1], value: c[2] ?? '', bounds: [110, 60 + i * 30, 100, 24] })) };
}
if (a[0] === 'capture') { fs.writeFileSync(a[1], 'PICTUREBYTES'); o = { ok: true, file: a[1], window: win, pixels: scene.pixels ?? [800, 600] }; }
if (a[0] === 'locate') o = { ok: true, window: scene.moved ? { ...win, bounds: [0, 0, 640, 480] } : win };
if (a[0] === 'act') {
  const p = JSON.parse(a[1]), list = listAt(reads - 1), done = [];
  o = null;
  if (scene.handsOff || (scene.handsOffId != null && p.window === scene.handsOffId)) o = { ok: false, error: 'Blocked for safety: I can point at things in KeePassXC, but I never type or click in it. Show the user where to click instead.' };
  else for (const [i, s] of p.steps.entries()) {
    console.error('@' + JSON.stringify({ ev: 'step', i, do: s.do }));
    if (scene.slowDo === s.do) { fs.writeFileSync(at('pid'), String(process.pid)); await new Promise((r) => setTimeout(r, 30000)); }
    if (scene.failDo === s.do) { o = { ok: false, error: 'Step ' + (i + 1) + ': that did not work here.', done }; break; }
    if (s.do === 'click') {
      const c = list[s.id - 1];
      if (!c) { o = { ok: false, error: 'Step ' + (i + 1) + ': no control with id ' + s.id + '.', done }; break; }
      if (/delete|pay|send/i.test(c[1]) && s.confirmed !== true) { o = { ok: false, error: 'Stopped before clicking "' + c[1] + '": it could delete, pay, send or sign out, and the user hasn\\'t said yes to that.', done }; break; }
      done.push('clicked ' + c[1]);
    } else done.push(s.do === 'type' ? 'typed text' : s.do === 'key' ? 'pressed ' + s.key : s.do === 'click_at' ? 'clicked at ' + s.x + ',' + s.y : s.do === 'scroll' ? 'scrolled ' + s.direction : 'waited');
  }
  // A key step can bring another window forward: the helper reports the one it ended in.
  o ??= { ok: true, done, window: scene.next && p.steps.some((s) => s.do === 'key') ? scene.next : win };
}
console.log(JSON.stringify(o));
`);
process.env.ROAMIES_HANDS = fake;
const { createTools } = await import('../tools.mjs');
const { ENDPOINT } = await import('../jev.mjs');
const { MAX_STEPS, checkPlan, checklist, fastReady, shortlist } = await import('../fasthands.mjs');

const KEY = 'apikey_test_0000';
const WIN = { id: 7, app: 'Notepad', title: 'notes', bounds: [100, 50, 800, 600] };
const BASIC = [['button', 'Back'], ['edit', 'Search'], ['button', 'Play'], ['button', 'Delete all'], ['button', 'Continue']];
const scene = (s = {}) => { fs.writeFileSync(at('scene.json'), JSON.stringify({ win: WIN, lists: [BASIC], ...s })); fs.rmSync(at('reads'), { force: true }); fs.rmSync(at('pid'), { force: true }); fs.writeFileSync(log, ''); };
const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
const acts = () => calls().filter((c) => c[0] === 'act').map((c) => JSON.parse(c[1]));
// Every act but the one "may I work in this app at all" check, which is a zero-second wait.
const real = () => acts().filter((p) => !(p.steps.length === 1 && p.steps[0].do === 'wait' && p.steps[0].seconds === 0));

// Jev's side: answers by the label it is told to pick (null: "not in the list"), or a box for a picture.
const spread = (ids, pick, p) => Object.fromEntries(ids.map((id) => [id, id === pick ? p : (1 - p) / (ids.length - 1)]));
const choose = (label, p = 0.95) => (body) => {
  const crit = body.questions.target.criteria, ids = Object.keys(crit);
  const id = label === null ? 'NONE' : ids.find((k) => crit[k].endsWith(`· ${label}`));
  assert.ok(id, `"${label}" was offered`);
  return { target: { choice: id, confidence: p, probabilities: spread(ids, id, p) } };
};
const EFFECTS = ['none', 'pay', 'delete', 'run', 'send', 'move', 'agree'];
const boxed = ({ present = 0.9, box = [0.4, 0.4, 0.6, 0.5], sure = 0.9, effect = 'none' } = {}) => () => ({
  present: { noul: present }, where: { box: { left: box[0], top: box[1], right: box[2], bottom: box[3] }, confidence: sure },
  // effect null: an answer that can't be read.
  effect: effect === null ? { choice: 'none' } : { choice: effect, confidence: 0.95, probabilities: spread(EFFECTS, effect, 0.95) },
});

// One set of tools with everything that leaves or shows recorded.
function setup(S = {}) {
  const st = { on: true, sight: false, key: KEY, allow: true, skip: false, answer: "Don't allow", jev: [], ...S };
  const sent = [], logs = [], asks = [], trail = [];
  const fetch = async (url, init) => {
    sent.push({ url, init, body: JSON.parse(init.body) });
    const next = st.jev.shift();
    if (!next) throw new Error('offline');
    if (next.status) return { ok: false, status: next.status, json: async () => ({ error: { type: 'server_error', message: `echo ${init.body}` } }) };
    return { ok: true, status: 200, json: async () => ({ answers: next(JSON.parse(init.body)) }) };
  };
  const plan = { start: (labels) => trail.push(['start', ...labels]), now: (n) => trail.push(['now', n]), ok: (n) => trail.push(['ok', n]), bad: (n, why) => trail.push(['bad', n, why]) };
  const noop = async () => {};
  const made = createTools({
    allowActions: () => st.allow, skipAllow: () => st.skip, ui: () => {}, ask: async (o) => { asks.push(o.placeholder); return st.answer; },
    openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test',
    fast: { on: () => st.on, sight: () => st.sight, key: () => st.key, fetch, log: (l) => logs.push(l), plan },
  });
  const tool = (n) => made.tools.find((t) => t.name === n);
  return { st, sent, logs, asks, trail, tool, run: (steps, ctx = { toolCallId: 'f1' }, target = 'Notepad') => tool('fast_act').execute({ target, steps }, ctx) };
}
const kept = [];
const keep = (t) => { kept.push(t); return t; };

// ---- the whole list is checked before anything happens
{
  const ok = [{ do: 'click', target: 'the search box' }, { do: 'type', text: '10 lofi beats' }, { do: 'key', key: 'enter' }, { do: 'scroll', direction: 'down' }, { do: 'wait', seconds: 1 }];
  assert.deepEqual(checkPlan(ok), [{ do: 'click', target: 'the search box' }, { do: 'type', text: '10 lofi beats' }, { do: 'key', key: 'enter' }, { do: 'scroll', direction: 'down', amount: 5 }, { do: 'wait', seconds: 1 }]);
  assert.equal(MAX_STEPS, 16);
  for (const [bad, why] of [
    [[], /at least one step/], ['click the box', /list of steps/], [Array(17).fill({ do: 'wait', seconds: 0.1 }), /at most 16/],
    [[{ do: 'click_text', text: 'x' }], /Step 1: "click_text" isn't a step/], [[{ do: 'click' }], /Step 1: click needs target/],
    [[{ do: 'click', target: '   ' }], /Step 1: click needs target/], [[{ do: 'click', target: 'x'.repeat(201) }], /Step 1: .*200/],
    [[{ do: 'click', target: 'a\nb' }], /Step 1: .*one line/], [[{ do: 'type' }], /Step 1: type needs text/], [[{ do: 'type', text: '' }], /Step 1: type needs text/],
    [[{ do: 'type', text: 'x'.repeat(2001) }], /Step 1: .*2000/], [[{ do: 'key' }], /Step 1: key needs key/], [[{ do: 'key', key: 'x'.repeat(41) }], /Step 1: /],
    [[{ do: 'scroll', direction: 'sideways' }], /Step 1: scroll needs direction/], [[{ do: 'scroll', direction: 'down', amount: 99 }], /Step 1: .*1 to 30/],
    [[{ do: 'wait', seconds: 60 }], /Step 1: .*0 to 5/], [[{ do: 'wait' }], /Step 1: wait needs seconds/], [[null], /Step 1: /],
    [[...ok, { do: 'drag' }], /Step 6: "drag" isn't a step/],
  ]) assert.throws(() => checkPlan(bad), why, JSON.stringify(bad).slice(0, 60));
  // Only the fields a step has are kept: nothing a model adds (an id, "confirmed") reaches the helper.
  assert.deepEqual(checkPlan([{ do: 'click', target: 'Delete all', confirmed: true, id: 4, x: 1, y: 2 }]), [{ do: 'click', target: 'Delete all' }]);

  scene();
  const t = keep(setup({ jev: [choose('Search')] }));
  await assert.rejects(t.run([{ do: 'click', target: 'the search box' }, { do: 'type', text: '10 lofi beats' }, { do: 'press', key: 'enter' }]), /Step 3: "press" isn't a step.*Nothing was done/s);
  assert.deepEqual(calls(), [], 'the helper never ran');
  assert.equal(t.sent.length, 0, 'nothing went to TypeSafe');
}

// ---- offered and usable only with Fast hands on, a key saved and actions allowed
{
  assert.equal(fastReady({ fastHands: true, allowActions: true }, KEY, true), true);
  assert.equal(fastReady({ fastHands: false, allowActions: true }, KEY, true), false);
  assert.equal(fastReady({ fastHands: true, allowActions: false }, KEY, true), false);
  assert.equal(fastReady({ fastHands: true, allowActions: true }, '', true), false);
  assert.equal(fastReady({ fastHands: true, allowActions: true }, null, true), false);
  assert.equal(fastReady({ fastHands: true, allowActions: true }, KEY, false), false, 'no hands helper, no tool');
  assert.equal(fastReady({}, KEY, true), false, 'off unless switched on');
  const noop = async () => {};
  const plain = createTools({ allowActions: () => true, ui: () => {}, ask: noop, openUrl: noop, onCommitments: noop, showList: noop, fmtWhen: String, commitmentsText: () => '', userName: 'Test' });
  assert.ok(!plain.tools.some((x) => x.name === 'fast_act'), 'an app that passes no fast-hands settings has no such tool');

  const steps = [{ do: 'click', target: 'the search box' }];
  for (const [S, why] of [[{ on: false }, /Fast hands is off/], [{ key: '' }, /TypeSafe key/], [{ key: null }, /TypeSafe key/], [{ allow: false }, /switched off/]]) {
    scene();
    const t = keep(setup({ ...S, jev: [choose('Search')] }));
    await assert.rejects(t.run(steps), why);
    assert.equal(t.sent.length, 0, `nothing to TypeSafe: ${JSON.stringify(S)}`);
    assert.deepEqual(calls(), [], 'and the helper never ran');
  }
}

// ---- a whole small task: one Jev question for the click, the keys ride along with it
{
  scene();
  const t = keep(setup({ jev: [choose('Search')] }));
  const out = await t.run([{ do: 'click', target: 'the search box' }, { do: 'type', text: '10 lofi beats' }, { do: 'key', key: 'enter' }]);
  assert.match(out, /^In Notepad: clicked Search, typed text, pressed enter\. All 3 steps are done\./);
  assert.equal(t.sent.length, 1, 'typing and keys need no Jev');
  // The key goes to TypeSafe's own address only, and a redirect is refused.
  assert.equal(t.sent[0].url, ENDPOINT);
  assert.equal(new URL(t.sent[0].url).host, 'api.typesafe.ai');
  assert.equal(t.sent[0].init.redirect, 'error');
  assert.equal(t.sent[0].init.headers.authorization, `Bearer ${KEY}`);
  // What goes: the step's words and the controls' roles and names. Not what is typed, not a picture.
  assert.equal(t.sent[0].body.questions.target.instructions.target, 'the search box');
  assert.deepEqual(t.sent[0].body.state.controls.map((r) => r.label), BASIC.map((c) => c[1]));
  assert.ok(!t.sent[0].init.body.includes('lofi'), 'typed text never goes to TypeSafe');
  assert.ok(!t.sent[0].body.assets, 'no picture');
  assert.ok(!calls().some((c) => c[0] === 'capture'), 'and none was taken');
  // One helper call for the click and what follows it, in the window that was read, by the control's id.
  assert.deepEqual(real(), [{ steps: [{ do: 'click', id: 2 }, { do: 'type', text: '10 lofi beats' }, { do: 'key', key: 'enter' }], window: 7 }]);
  assert.ok(!acts().some((p) => p.steps.some((s) => 'confirmed' in s)), 'nothing is marked confirmed that nobody was asked about');
  assert.deepEqual(t.asks, []);
  // The controls are read again after Jev answers, before the click.
  const order = calls().map((c) => c[0]);
  assert.deepEqual(order.filter((x) => x === 'ui').length, 2);
  assert.ok(order.lastIndexOf('ui') < order.lastIndexOf('act'));
  // The checklist on screen: what each step is, never what is typed.
  assert.deepEqual(t.trail, [['start', 'Click the search box', 'Type the text', 'Press enter'], ['now', 1], ['ok', 1], ['ok', 2], ['ok', 3]]);
  // The run log: kinds and numbers.
  assert.match(t.logs.join('\n'), /fast_act: started, 3 steps\n(fast_act: gate, \d+ ms, ok\n)?fast_act: step 1 of 3, click, names, \d+ ms, ok\nfast_act: step 2 of 3, type, none, with step 1, ok\nfast_act: step 3 of 3, key, none, with step 1, ok\nfast_act: total \d+ ms, done/);
}

// ---- steps that need no control: no Jev, no reading
{
  scene();
  const t = keep(setup());
  assert.match(await t.run([{ do: 'scroll', direction: 'down' }, { do: 'wait', seconds: 0.5 }, { do: 'key', key: 'escape' }]), /All 3 steps are done/);
  assert.equal(t.sent.length, 0);
  assert.deepEqual(acts(), [{ steps: [{ do: 'scroll', direction: 'down', amount: 5 }, { do: 'wait', seconds: 0.5 }, { do: 'key', key: 'escape' }], app: 'Notepad' }]);
  scene();
  await keep(setup()).run([{ do: 'key', key: 'escape' }], { toolCallId: 'f' }, 'front');
  assert.deepEqual(acts(), [{ steps: [{ do: 'key', key: 'escape' }] }], 'the front window, as act_in_app sends it');
}

// ---- "not in the list" or unsure: no click, and no picture unless the picture switch is on
for (const [name, answer] of [['not in the list', choose(null)], ['unsure', choose('Play', 0.4)], ['an answer that makes no sense', () => ({ target: { choice: '99', confidence: 1, probabilities: {} } })]]) {
  scene();
  const t = keep(setup({ jev: [answer, boxed()] }));
  await assert.rejects(t.run([{ do: 'key', key: 'escape' }, { do: 'click', target: 'the volume slider' }, { do: 'click', target: 'Play' }]),
    (e) => /Step 2 of 3 \(click "the volume slider"\) didn't work/.test(e.message) && /Done before it: step 1 \(pressed escape\)/.test(e.message)
      && /Not done: steps 2 to 3/.test(e.message) && /Nothing more was done/.test(e.message) && /read_window/.test(e.message), name);
  assert.equal(t.sent.length, 1, `${name}: one question, no picture sent`);
  assert.ok(!calls().some((c) => c[0] === 'capture'), `${name}: no picture taken`);
  assert.ok(!acts().some((p) => p.steps.some((s) => /click/.test(s.do))), `${name}: no click`);
  assert.deepEqual(t.trail.at(-1).slice(0, 2), ['bad', 2]);
  assert.match(t.logs.join('\n'), /step 2 of 3, click, names, \d+ ms, miss\nfast_act: total \d+ ms, miss/);
}

// ---- the picture switch: Jev draws a box on a picture of the window, and the click lands in its middle
{
  scene();
  const t = keep(setup({ sight: true, jev: [choose(null), boxed()] }));
  assert.match(await t.run([{ do: 'click', target: 'the play button' }]), /^In Notepad: clicked at 500,320\. The step is done\.$/);
  assert.equal(t.sent.length, 2);
  assert.ok(t.sent.every((s) => s.url === ENDPOINT && s.init.redirect === 'error'));
  assert.equal(t.sent[1].init.headers['TypeSafe-Danger-Zone-Images'], 'true');
  assert.equal(Object.values(t.sent[1].body.assets)[0].data_base64, Buffer.from('PICTUREBYTES').toString('base64'));
  assert.equal(Object.values(t.sent[1].body.assets)[0].format, 'jpg');
  assert.match(t.sent[1].body.questions.where.instructions, /the play button/);
  assert.deepEqual(calls().find((c) => c[0] === 'capture').slice(2), ['window:7', '1568'], 'the window that was read, not the whole screen');
  // 800×600 picture of a window at 100,50: the box's middle (0.5, 0.45) is 400,270 in the picture, 500,320 on screen.
  assert.deepEqual(real(), [{ steps: [{ do: 'click_at', x: 500, y: 320, global: true }], window: 7 }]);
  assert.ok(!fs.readdirSync(os.tmpdir()).some((f) => f.startsWith('emma-fast-')), 'the picture file is removed');
  assert.match(t.logs.join('\n'), /step 1 of 1, click, sight, \d+ ms, ok/);

  // Not there, not sure of the box, or the wrong shape: nothing is clicked.
  for (const [name, answer] of [['absent', boxed({ present: 0.05 })], ['unsure box', boxed({ sure: 0.3 })], ['whole window', boxed({ box: [0.02, 0.05, 0.98, 0.9] })], ['toolbar-wide', boxed({ box: [0.03, 0.2, 0.97, 0.26] })]]) {
    scene();
    const u = keep(setup({ sight: true, jev: [choose(null), answer] }));
    await assert.rejects(u.run([{ do: 'click', target: 'the play button' }]), /Step 1 of 1 \(click "the play button"\) didn't work.*couldn't find.*Nothing was done/s, name);
    assert.deepEqual(real(), [], `${name}: no click`);
    assert.match(u.logs.join('\n'), /click, sight, \d+ ms, miss/);
  }
  // A box as wide as the window is taken only for a text field: when the very next step types into it.
  scene();
  const f = keep(setup({ sight: true, jev: [choose(null), boxed({ box: [0.03, 0.2, 0.97, 0.26] })] }));
  await f.run([{ do: 'click', target: 'the message field' }, { do: 'type', text: '10 lofi beats' }]);
  assert.deepEqual(real()[0].steps, [{ do: 'click_at', x: 500, y: 188, global: true }, { do: 'type', text: '10 lofi beats' }]);
  assert.ok(!f.sent.some((s) => s.init.body.includes('lofi')));
  // A picture Jev can't take (a short strip of a window) is never sent.
  scene({ pixels: [960, 232] });
  const s = keep(setup({ sight: true, jev: [choose(null), boxed()] }));
  await assert.rejects(s.run([{ do: 'click', target: 'the play button' }]), /didn't work/);
  assert.equal(s.sent.length, 1);
  // The window moved between the picture and the click: the point would be somewhere else.
  scene({ moved: true });
  const m = keep(setup({ sight: true, jev: [choose(null), boxed()] }));
  await assert.rejects(m.run([{ do: 'click', target: 'the play button' }]), /moved/);
  assert.deepEqual(real(), []);
  // What the spot does can't be told from a name, so Jev is asked: anything but a sure "harmless" asks the person first.
  scene();
  const p = keep(setup({ sight: true, answer: "Don't allow", jev: [choose(null), boxed({ effect: 'pay' })] }));
  await assert.rejects(p.run([{ do: 'click', target: 'the buy button' }]), /Test said no/);
  assert.equal(p.asks.length, 1);
  assert.match(p.asks[0], /the buy button/);
  assert.deepEqual(real(), []);
  scene();
  // Allowed: the question took a while, so the spot is looked for once more on a new picture, and the click goes to
  // where it is now, only if that agrees with where it was. One Allow, for this one click.
  scene();
  const y = keep(setup({ sight: true, answer: 'Allow', jev: [choose(null), boxed({ effect: 'pay' }), boxed({ effect: 'pay', box: [0.41, 0.4, 0.61, 0.5] })] }));
  await y.run([{ do: 'click', target: 'the buy button' }]);
  assert.equal(y.asks.length, 1, 'no second question when the two looks agree');
  assert.match(y.asks[0], /Allow covers this one click/);
  assert.equal(calls().filter((c) => c[0] === 'capture').length, 2, 'a fresh picture after the answer');
  assert.equal(y.sent.length, 3);
  assert.deepEqual(real(), [{ steps: [{ do: 'click_at', x: 508, y: 320, global: true }], window: 7 }], 'the new spot, not the old one');
  assert.ok(!('confirmed' in real()[0].steps[0]));
  for (const [name, second] of [['it moved', boxed({ effect: 'pay', box: [0.1, 0.1, 0.3, 0.2] })], ['it is gone', boxed({ present: 0.02 })], ['Jev is down', { status: 500 }]]) {
    scene();
    const z = keep(setup({ sight: true, answer: 'Allow', jev: [choose(null), boxed({ effect: 'pay' }), second] }));
    await assert.rejects(z.run([{ do: 'click', target: 'the buy button' }]), name === 'Jev is down' ? /Jev answered 500/ : /changed while the question was up.*Nothing was done/s, name);
    assert.deepEqual(real(), [], `${name}: the old spot is never clicked`);
  }
  // The step's own words are a reason to ask too, whatever Jev says the click does: Jev can add a reason, never take one away.
  scene();
  const r = keep(setup({ sight: true, answer: "Don't allow", jev: [choose(null), boxed({ effect: 'none' })] }));
  await assert.rejects(r.run([{ do: 'click', target: 'the delete account button' }]), /Test said no/);
  assert.match(r.asks[0], /the delete account button.*could delete, pay, send or sign out/);
  assert.deepEqual(real(), []);
  // An effect that can't be read is a reason to ask, never "harmless".
  scene();
  const q = keep(setup({ sight: true, answer: "Don't allow", jev: [choose(null), boxed({ effect: null })] }));
  await assert.rejects(q.run([{ do: 'click', target: 'the play button' }]), /Test said no/);
  assert.match(q.asks[0], /couldn't tell what it does/);
  assert.deepEqual(real(), []);
  // Unsure from the names (not only "not in the list") goes on to the picture, when pictures are allowed.
  scene();
  const un = keep(setup({ sight: true, jev: [choose('Play', 0.4), boxed()] }));
  await un.run([{ do: 'click', target: 'the play button' }]);
  assert.equal(un.sent.length, 2);
  assert.ok(un.sent[1].body.assets);
  assert.deepEqual(real()[0].steps, [{ do: 'click_at', x: 500, y: 320, global: true }]);
}

// ---- a risky click asks first; no Allow, no click
{
  scene();
  const no = keep(setup({ answer: "Don't allow", jev: [choose('Delete all')] }));
  await assert.rejects(no.run([{ do: 'click', target: 'the delete all button' }, { do: 'key', key: 'enter' }]), /Test said no, so I didn't click "Delete all"/);
  assert.equal(no.asks.length, 1);
  assert.match(no.asks[0], /Click "Delete all" in Notepad\? It could delete, pay, send or sign out\./);
  assert.deepEqual(real(), [], 'nothing was sent to the helper');
  assert.match(no.logs.join('\n'), /step 1 of 2, click, names, \d+ ms, refused/);
  // Stop while the question is up counts as no.
  scene();
  const gone = keep(setup({ answer: null, jev: [choose('Delete all')] }));
  await assert.rejects(gone.run([{ do: 'click', target: 'the delete all button' }]), /said no/);
  assert.deepEqual(real(), []);
  // Allowed: the click goes, marked as confirmed by the person.
  scene();
  const yes = keep(setup({ answer: 'Allow', jev: [choose('Delete all')] }));
  await yes.run([{ do: 'click', target: 'the delete all button' }]);
  assert.deepEqual(real(), [{ steps: [{ do: 'click', id: 4, confirmed: true }], window: 7 }]);
  // The model can't confirm for the person: a "confirmed" it adds to a step is dropped, and the question still comes.
  scene();
  const sly = keep(setup({ answer: "Don't allow", jev: [choose('Delete all')] }));
  await assert.rejects(sly.run([{ do: 'click', target: 'the delete all button', confirmed: true }]), /said no/);
  assert.deepEqual(real(), []);
  // Skip Allow prompts skips the question, as for act_in_app (the helper's own blocks stay).
  scene();
  const skip = keep(setup({ skip: true, jev: [choose('Delete all')] }));
  await skip.run([{ do: 'click', target: 'the delete all button' }]);
  assert.deepEqual(skip.asks, []);
  assert.equal(real()[0].steps[0].confirmed, true);
}

// ---- risky words in the step itself ask too, even when the control Jev matched has a harmless name
{
  scene();
  const no = keep(setup({ answer: "Don't allow", jev: [choose('Continue')] }));
  await assert.rejects(no.run([{ do: 'click', target: 'the delete my account button' }]), /Test said no, so I didn't click "Continue"/);
  assert.match(no.asks[0], /Click "Continue" in Notepad\? The step was "the delete my account button", which could delete, pay, send or sign out\. Allow covers this one click\./);
  assert.deepEqual(real(), []);
  scene();
  const yes = keep(setup({ answer: 'Allow', jev: [choose('Continue')] }));
  await yes.run([{ do: 'click', target: 'the delete my account button' }]);
  assert.deepEqual(real()[0].steps, [{ do: 'click', id: 5 }], 'clicked after Allow; "confirmed" is only for a label the helper would refuse');
  // Each risky click asks: one Allow never covers a later click.
  scene();
  const two = keep(setup({ answer: 'Allow', jev: [choose('Delete all'), choose('Delete all')] }));
  await two.run([{ do: 'click', target: 'the delete all button' }, { do: 'click', target: 'the delete all button' }]);
  assert.equal(two.asks.length, 2);
  assert.match(two.asks[0], /Allow covers this one click/);
}

// ---- another window came forward (a key step): it passes the helper's deny list before anything about it is sent
{
  const NEXT = { id: 9, app: 'KeePassXC', title: 'Passwords', bounds: [100, 50, 800, 600] };
  scene({ next: NEXT, handsOffId: 9 });
  const t = keep(setup({ jev: [choose('Search')] }));
  await assert.rejects(t.run([{ do: 'key', key: 'alt+tab' }, { do: 'click', target: 'the search box' }], { toolCallId: 'g1' }, 'front'),
    (e) => /Blocked for safety/.test(e.message) && /Done before it: step 1/.test(e.message));
  assert.equal(t.sent.length, 0, 'not one request about the password manager reached TypeSafe');
  assert.ok(!calls().some((c) => c[0] === 'capture'));
  // The same after another window already passed: each window is asked about by its own id.
  scene({ next: NEXT, handsOffId: 9 });
  const later = keep(setup({ jev: [choose('Search'), choose('Play')] }));
  await assert.rejects(later.run([{ do: 'click', target: 'the search box' }, { do: 'key', key: 'alt+tab' }, { do: 'click', target: 'Play' }], { toolCallId: 'g3' }, 'Notepad'), /Blocked for safety/);
  assert.equal(later.sent.length, 1, 'only the first window was ever described to TypeSafe');
  // A window that is allowed: asked about first, then its names may go.
  scene({ next: { ...NEXT, app: 'Notes' } });
  const fine = keep(setup({ jev: [choose('Search')] }));
  await fine.run([{ do: 'key', key: 'alt+tab' }, { do: 'click', target: 'the search box' }], { toolCallId: 'g2' }, 'front');
  assert.equal(fine.sent.length, 1);
  assert.ok(acts().some((p) => p.window === 9 && p.steps.length === 1 && p.steps[0].do === 'wait' && p.steps[0].seconds === 0), 'the new window was put to the helper first');
  assert.deepEqual(real().at(-1), { steps: [{ do: 'click', id: 2 }], window: 9 });
}

// ---- switched off in the middle of a run: Fast hands, the key or "allow actions" going away stops it
{
  const steps = [{ do: 'click', target: 'the search box' }, { do: 'click', target: 'Play' }];
  for (const [name, flip, why] of [['Fast hands off', (st) => { st.on = false; }, /Fast hands was switched off/], ['key removed', (st) => { st.key = null; }, /TypeSafe key was removed/], ['actions off', (st) => { st.allow = false; }, /switched off/]]) {
    // While Jev is answering: its answer is not acted on.
    scene();
    const a = keep(setup());
    a.st.jev = [(body) => { flip(a.st); return choose('Search')(body); }, choose('Play')];
    await assert.rejects(a.run(steps), why, name);
    assert.deepEqual(real(), [], `${name}: no click after the switch`);
    assert.equal(a.sent.length, 1, `${name}: no further request`);
    // Between steps: the next step asks nothing and does nothing.
    scene();
    const b = keep(setup());
    b.st.jev = [choose('Search'), (body) => { throw new Error('asked after the switch'); }];
    const going = b.run(steps);
    for (let i = 0; i < 400 && real().length < 1; i++) await new Promise((r) => setTimeout(r, 10));
    flip(b.st);
    await assert.rejects(going, (e) => why.test(e.message) && /Done before it: step 1/.test(e.message), name);
    assert.equal(real().length, 1);
    assert.equal(b.sent.length, 1, `${name}: nothing more to TypeSafe`);
  }
}

// ---- the list moved while Jev was answering: the click goes to where that control is now, or nowhere
{
  scene({ lists: [BASIC, [['button', 'New'], ...BASIC]] });
  const t = keep(setup({ jev: [choose('Play')] }));
  await t.run([{ do: 'click', target: 'the play button' }]);
  assert.deepEqual(real()[0].steps, [{ do: 'click', id: 4 }], 'Play was third when Jev chose it and is fourth now');
  // It moved onto a risky control's old place: the label that decides is the live one.
  scene({ lists: [BASIC, [['button', 'Back'], ['edit', 'Search'], ['button', 'Delete all'], ['button', 'Continue']]] });
  const g = keep(setup({ answer: 'Allow', jev: [choose('Play')] }));
  await assert.rejects(g.run([{ do: 'click', target: 'the play button' }, { do: 'key', key: 'enter' }]), /changed.*Nothing was done/s);
  assert.deepEqual(real(), [], 'Play is gone: nothing is clicked, least of all what took its place');
  assert.deepEqual(g.asks, []);
}

// ---- a plan stops at the first step that fails, and says what was and wasn't done
{
  scene({ failDo: 'key' });
  const t = keep(setup({ jev: [choose('Search'), choose('Play')] }));
  await assert.rejects(t.run([{ do: 'click', target: 'the search box' }, { do: 'type', text: '10 lofi beats' }, { do: 'key', key: 'enter' }, { do: 'click', target: 'Play' }, { do: 'wait', seconds: 1 }]),
    (e) => /^Step 3 of 5 \(key enter\) didn't work: that did not work here\./.test(e.message) && /Done before it: steps 1 to 2 \(clicked Search, typed text\)/.test(e.message)
      && /Not done: steps 3 to 5/.test(e.message) && /Nothing more was done/.test(e.message) && /Don't repeat the finished steps/.test(e.message));
  assert.equal(real().length, 1, 'no later helper call');
  assert.equal(t.sent.length, 1, 'and no later question to Jev');
  assert.deepEqual(t.trail.slice(1), [['now', 1], ['ok', 1], ['ok', 2], ['bad', 3, 'that did not work here.']]);
  assert.match(t.logs.join('\n'), /step 1 of 5, click, names, \d+ ms, ok\nfast_act: step 2 of 5, type, none, with step 1, ok\nfast_act: step 3 of 5, key, none, with step 1, failed\nfast_act: total \d+ ms, failed/);
  // Never tried again: one failed helper call is one helper call.
  assert.equal(acts().filter((p) => p.steps.some((s) => s.do === 'key')).length, 1);
  // Jev itself failing is a failed step too, with nothing done for it, and its message stays out of the result.
  scene();
  const down = keep(setup({ jev: [{ status: 500 }] }));
  await assert.rejects(down.run([{ do: 'click', target: 'the search box' }]), (e) => /Jev answered 500/.test(e.message) && /Nothing was done/.test(e.message) && !/echo/.test(e.message));
  assert.deepEqual(real(), []);
  assert.equal(down.sent.length, 1, 'no second try');
}

// ---- an app the helper never works in: its controls' names never leave
{
  scene({ handsOff: true });
  const t = keep(setup({ jev: [choose('Search')] }));
  await assert.rejects(t.run([{ do: 'click', target: 'the search box' }]), /Blocked for safety/);
  assert.equal(t.sent.length, 0, 'nothing about that app went to TypeSafe');
}

// ---- more controls than Jev takes: a shortlist made here, by the words of the step
{
  const many = Array.from({ length: 300 }, (_, i) => ['button', `Item ${i + 1}`]);
  many[249] = ['edit', 'Search videos'];
  const picked = shortlist(many.map((c, i) => ({ id: i + 1, role: c[0], label: c[1] })), 'the search box');
  assert.equal(picked.cut, true);
  assert.equal(picked.rows.length, 128);
  assert.ok(picked.rows.some((r) => r.id === 250));
  assert.deepEqual(picked.rows.map((r) => r.id), [...picked.rows.map((r) => r.id)].sort((a, b) => a - b), 'still in screen order');
  const few = shortlist([{ id: 1, role: 'button', label: 'A' }], 'x');
  assert.deepEqual([few.cut, few.rows.length], [false, 1]);
  // Controls on screen come before ones scrolled out of view when the words don't tell them apart.
  const mixed = Array.from({ length: 200 }, (_, i) => ({ id: i + 1, role: 'button', label: `Item ${i + 1}`, offscreen: i < 100 }));
  assert.equal(shortlist(mixed, 'something else').rows.filter((r) => !r.offscreen).length, 100, 'all hundred that are on screen are kept');

  scene({ lists: [many] });
  const t = keep(setup({ jev: [choose('Search videos')] }));
  await t.run([{ do: 'click', target: 'the search box' }]);
  assert.equal(t.sent[0].body.state.controls.length, 128);
  assert.deepEqual(real()[0].steps, [{ do: 'click', id: 250 }], 'the row Jev named is mapped back to the real control');
  assert.match(t.logs.join('\n'), /fast_act: step 1 shortlist, 128 of 300 controls\n.*step 1 of 1, click, shortlist, \d+ ms, ok/);
}

// ---- Stop: the running helper is killed, and nothing after it happens
const dead = async (pid) => { for (let i = 0; i < 40; i++) { try { process.kill(pid, 0); } catch { return true; } await new Promise((r) => setTimeout(r, 50)); } return false; };
const started = async () => { for (let i = 0; i < 200 && !fs.existsSync(at('pid')); i++) await new Promise((r) => setTimeout(r, 25)); return Number(fs.readFileSync(at('pid'), 'utf8')); };
{
  scene({ slowDo: 'type' });
  const t = keep(setup({ jev: [choose('Search'), choose('Play')] }));
  const stop = new AbortController();
  const t0 = Date.now();
  const going = t.run([{ do: 'click', target: 'the search box' }, { do: 'type', text: '10 lofi beats' }, { do: 'key', key: 'enter' }, { do: 'click', target: 'Play' }], { toolCallId: 'f2', signal: stop.signal });
  const pid = await started();
  const before = calls().length;
  stop.abort();
  const out = await going;
  assert.ok(Date.now() - t0 < 15000, 'it does not wait for the helper to finish');
  assert.match(out, /^Stopped\./);
  assert.match(out, /steps 1 to 3 were under way/i);
  assert.match(out, /Not done: step 4/);
  assert.equal(await dead(pid), true, 'the helper process is gone');
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(calls().length, before, 'no later helper call');
  assert.equal(t.sent.length, 1, 'no later question to Jev');
  assert.match(t.logs.join('\n'), /total \d+ ms, stopped/);
  // Stopped before it began: nothing at all.
  scene();
  const early = keep(setup({ jev: [choose('Search')] }));
  const off = new AbortController(); off.abort();
  assert.match(await early.run([{ do: 'click', target: 'the search box' }], { toolCallId: 'f3', signal: off.signal }), /^Stopped\. Nothing was done/);
  assert.deepEqual(calls(), []);
  assert.equal(early.sent.length, 0);
  // Stopped while Jev was being asked: no click afterwards.
  scene();
  const mid = new AbortController();
  const w = keep(setup({ jev: [(body) => { mid.abort(); return choose('Search')(body); }] }));
  assert.match(await w.run([{ do: 'click', target: 'the search box' }], { toolCallId: 'f4', signal: mid.signal }), /^Stopped\./);
  assert.deepEqual(real(), []);

  // Killed while a click at a spot was under way (the fake helper sends no input, so nothing is let go of here): the
  // person is told a button may be held. Not said when the step under way was typing, as above.
  assert.doesNotMatch(out, /held/);
  scene({ slowDo: 'click_at' });
  const c = keep(setup({ sight: true, jev: [choose(null), boxed()] }));
  const cut = new AbortController();
  const clicking = c.run([{ do: 'click', target: 'the play button' }], { toolCallId: 'f5', signal: cut.signal });
  const cpid = await started();
  cut.abort();
  assert.match(await clicking, /^Stopped\..*mouse button may be held.*clicking once/s);
  assert.equal(await dead(cpid), true);

  // act_in_app too: Stop used to leave its helper running to the end of the plan.
  scene({ slowDo: 'key' });
  const a = setup();
  const halt = new AbortController();
  const acting = a.tool('act_in_app').execute({ target: 'Notepad', steps: [{ do: 'key', key: 'return' }, { do: 'type', text: 'hi' }] }, { toolCallId: 'a1', signal: halt.signal });
  const apid = await started();
  halt.abort();
  await assert.rejects(acting, /^Error: Stopped\.$|Stopped\./);
  assert.equal(await dead(apid), true, "act_in_app's helper is gone too");
}

// ---- the run log holds kinds and numbers only: no step words, typed text, control or app names, and no key
{
  const allLogs = kept.flatMap((t) => t.logs);
  assert.ok(allLogs.length > 80, 'every run above wrote its lines');
  for (const line of allLogs) assert.match(line, /^fast_act: [a-z0-9 ,+]+$/, line);
  const text = allLogs.join('\n');
  for (const secret of ['lofi', 'search', 'Search', 'Delete', 'Play', 'Notepad', 'volume', KEY, 'apikey']) assert.ok(!text.includes(secret), secret);
}

// ---- the checklist: fast_act shows its steps on the step trail unless the model already put its own plan there
{
  const fakeTrail = () => ({
    steps: [], open: new Set(), sent: 0,
    send() { this.sent++; },
    plan({ steps, now, skipped } = {}) {
      if (steps?.length) { this.steps = steps.slice(0, 8).map((t) => ({ text: String(t).slice(0, 48), state: '' })); this.open.clear(); }
      for (const n of now ?? []) { const s = this.steps[n - 1]; if (s) { s.state = 'now'; this.open.add(n - 1); } }
      for (const { step, why } of skipped ?? []) { const s = this.steps[step - 1]; if (s) { s.state = 'bad'; s.why = why; this.open.delete(step - 1); } }
      this.send();
    },
  });
  const tr = fakeTrail(), list = checklist(() => tr);
  list.start(['Click the search box', 'Type the text', 'Press enter']);
  list.now(1); list.ok(1); list.ok(2); list.bad(3, 'that did not work here.');
  assert.deepEqual(tr.steps.map((s) => s.state), ['ok', 'ok', 'bad']);
  assert.equal(tr.steps[2].why, 'that did not work here.');
  assert.equal(tr.open.size, 0);
  // A second fast_act in the same request replaces its own earlier list.
  list.start(['Click Play', 'Wait']);
  assert.deepEqual(tr.steps.map((s) => s.text), ['Click Play', 'Wait']);
  // The model's own plan (plan_steps) is left alone.
  const own = fakeTrail(); own.plan({ steps: ['Find the song', 'Play it'] });
  const quiet = checklist(() => own); const n = own.sent;
  quiet.start(['Click Play', 'Wait']); quiet.now(1); quiet.ok(1); quiet.bad(2, 'x');
  assert.deepEqual(own.steps.map((s) => [s.text, s.state]), [['Find the song', ''], ['Play it', '']]);
  assert.equal(own.sent, n);
  // One step is not a list worth showing. More than eight fold into the last row.
  const one = fakeTrail(); checklist(() => one).start(['Click Play']);
  assert.deepEqual(one.steps, []);
  const long = fakeTrail(), l = checklist(() => long);
  l.start(Array.from({ length: 12 }, (_, i) => `Step ${i + 1}`));
  assert.deepEqual(long.steps.map((s) => s.text), ['Step 1', 'Step 2', 'Step 3', 'Step 4', 'Step 5', 'Step 6', 'Step 7', 'And 5 more']);
  for (let i = 1; i <= 11; i++) l.ok(i);
  assert.equal(long.steps[7].state, 'now', 'the folded row ticks only when the last step is done');
  l.ok(12);
  assert.equal(long.steps[7].state, 'ok');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log('fast hands tests: passed');
