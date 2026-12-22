// One fast call as Emma sees it: her window, the two programs, the talker and the worker, all made up. Run: npm test
import assert from 'node:assert/strict';
import { createCallMode } from '../callmode.mjs';

const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const frame = (v) => Buffer.from(new Int16Array(512).fill(v).buffer).toString('base64');
function rig(opts = {}) {
  const r = { ui: [], ended: [], log: [], work: [], stops: 0, starts: 0, closed: 0, heard: ['Open Calculator.'], answers: [[{ say: 'On it.' }, { request: 'Open Calculator' }], [{ say: "It's open." }]] };
  r.mode = createCallMode({
    start: async ({ onGone }) => { r.starts++; r.gone = onGone; await wait(5); return { hear: async () => r.heard.shift(), speak: async function* (text) { yield { pcm: btoa(text), samples: 100 }; }, close: () => r.closed++ }; },
    talker: { warm() {}, think: async function* () { yield* r.answers.shift(); } },
    ui: (m) => r.ui.push(m), log: (...x) => r.log.push(x), system: () => 'S', stopWork: () => r.stops++,
    work: async (request, talk) => { r.work.push([request, talk]); return 'Calculator is open.'; },
    ended: (why, talk) => r.ended.push([why, talk]), detector: () => ({ hear: (f) => f[0] }), ...opts,
  });
  r.mic = async (v, n) => { for (let i = 0; i < n; i++) { r.mode.onWindow({ type: 'call_mic', pcm: frame(v) }); if (i % 4 === 0) await wait(0); } await wait(); };
  r.said = () => r.ui.filter((m) => m.kind === 'speech' && m.pcm).map((m) => atob(m.pcm));
  return r;
}
{
  const r = rig();
  assert.equal(await r.mode.begin(''), true); assert.ok(r.mode.on); assert.deepEqual(r.ui[0], { kind: 'call', on: true, mic: '' });
  await r.mic(1, 30); await r.mic(0, 50);
  assert.deepEqual(r.said(), ['On it.']); assert.deepEqual(r.work, [['Open Calculator', ['They: Open Calculator.']]]);
  const { id } = r.ui.find((m) => m.pcm); assert.match(id, /^call-\d+$/);
  r.mode.onWindow({ type: 'call_played', id, samples: 100 }); await r.mic(0, 30);
  assert.deepEqual(r.said(), ['On it.', "It's open."], 'the result is told once she has been heard');
  assert.ok(r.ui.some((m) => m.hearing === true) && r.ui.some((m) => m.thinking));
  assert.deepEqual(r.log.find(([k]) => k === 'call_answer')[1].sent >= 0, true);
  assert.ok(!JSON.stringify(r.log).includes('Calculator'), 'what was said is never logged');
  r.mode.end('esc'); r.mode.end('esc');
  assert.equal(r.ended.length, 1); assert.equal(r.ended[0][0], 'esc'); assert.ok(r.ended[0][1].some((l) => l.includes('On it.')), "what the worker hasn't heard yet goes along");
  assert.deepEqual(r.ui.at(-1), { kind: 'call', on: false }); assert.equal(r.closed, 0, 'the programs stay for the next call'); r.mode.release(); await wait(); assert.equal(r.closed, 1);
}
{ const r = rig({ keep: 30 }); await r.mode.prepare(); await wait(60); assert.equal(r.closed, 1, 'and leave when no call comes'); assert.equal(await r.mode.begin(''), true); assert.equal(r.starts, 2); await wait(60); assert.equal(r.closed, 1, 'but never during a call'); r.mode.end('x'); r.mode.release(); }
{ const r = rig({ start: async () => { throw new Error('no graphics card'); } }); assert.equal(await r.mode.begin('Hi.'), false, "programs that can't start leave it to today's way"); assert.ok(!r.mode.on); assert.equal(r.ended.length, 0); }
{ const r = rig(); await r.mode.begin(''); r.gone('crashed'); assert.deepEqual(r.ended.map(([w]) => w), ['programs'], 'a program that dies ends the call'); }
{ const r = rig(); await r.mode.begin(''); r.mode.onWindow({ type: 'call_no_mic', why: 'NotAllowedError' }); assert.equal(r.ended[0][0], 'no microphone'); r.mode.release(); }
{ let quiet = 0; const r = rig({ mic: () => 'Headset', silent: () => quiet++ }); await r.mode.begin(''); assert.equal(r.ui[0].mic, 'Headset'); r.mode.onWindow({ type: 'call_mic_on', picked: true }); r.mode.onWindow({ type: 'call_silent' }); assert.equal(quiet, 1); assert.ok(r.mode.on, 'the call goes on'); assert.ok(!JSON.stringify(r.log).includes('Headset')); r.mode.end('x'); r.mode.release(); }
{ const r = rig({ idle: 100 }); await r.mode.begin(''); await wait(2300); assert.equal(r.ended[0]?.[0], 'idle', 'a quiet call ends by itself'); r.mode.release(); }
{
  const r = rig(); r.heard = ['Stop.']; await r.mode.begin(''); await r.mic(1, 12); await r.mic(0, 40);
  assert.equal(r.stops, 1); assert.deepEqual(r.said(), ['Okay.']); assert.ok(r.mode.on, 'the call goes on'); r.mode.end('x'); r.mode.release();
}
for (const bad of [{ type: 'call_mic', pcm: 'xx' }, { type: 'call_mic' }, { type: 'call_played', id: null, samples: 'x' }]) { const r = rig(); await r.mode.begin(''); r.mode.onWindow(bad); r.mode.end('x'); r.mode.release(); }
console.log('callmode: ok');
