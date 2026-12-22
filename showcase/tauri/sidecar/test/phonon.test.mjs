// Maeve as the voice of every reply (phonon.mjs), with a made-up helper. Run: npm test
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { PhononVoice, createMouth, phononStatus } from '../phonon.mjs';
import { createSpeaker } from '../speaker.mjs';

const soon = (ms = 20) => new Promise((r) => setTimeout(r, ms));
// A helper that says each sentence in two pieces, and counts how often one was started.
function helper({ mute = false } = {}) {
  const h = { starts: 0, told: [], ended: 0 };
  h.start = () => {
    h.starts++;
    const c = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough() });
    h.child = c;
    c.stdin.on('data', (d) => { for (const l of String(d).trim().split('\n')) { const m = JSON.parse(l); h.told.push(m); if (m.say && !mute) for (const x of [{ pcm: 'AAAA' }, { pcm: 'AAAA' }, { end: true }]) c.stdout.write(`${JSON.stringify({ id: m.say, ...x })}\n`); } });
    c.stdin.on('finish', () => { h.ended++; c.stdout.end(); c.emit('exit', 0); });
    return c;
  };
  return h;
}
const talk = (mouth) => { const r = { audio: 0, end: 0, error: null }; r.v = new PhononVoice({ mouth, onAudio: (pcm, rate) => { assert.equal(rate, 24000); r.audio++; }, onEnd: () => r.end++, onError: (e) => { r.error = e; } }); return r; };
{
  const h = helper(), mouth = createMouth({ start: h.start, keep: 60 });
  const a = talk(mouth); a.v.open(); a.v.say('[warm] Hello  there.'); a.v.say('مرحبا'); a.v.say('How are you?'); a.v.end(); await soon();
  assert.deepEqual(h.told.map((m) => m.text), ['Hello there.', 'How are you?'], 'cues are not read out, and what it cannot say is left out');
  assert.deepEqual([a.audio, a.end, a.error], [4, 1, null]);
  const b = talk(mouth); b.v.say('Again.'); b.v.end(); await soon();
  assert.equal(h.starts, 1, 'one helper for every reply'); assert.equal(b.end, 1);
  await soon(80); assert.equal(h.ended, 1, 'it leaves when no reply comes');
  const c = talk(mouth); c.v.say('Back.'); c.v.end(); await soon(); assert.equal(h.starts, 2); assert.equal(c.end, 1); mouth.release();
}
{
  const h = helper({ mute: true }), mouth = createMouth({ start: h.start });
  const a = talk(mouth); a.v.say('A long story.'); await soon(); a.v.abort(); await soon();
  assert.deepEqual(h.told.at(-1), { stop: 1 }); assert.deepEqual([a.end, a.error], [0, null], 'stopped is not an error');
  const b = talk(mouth); b.v.say('Hm.'); await soon(); h.child.stdin.end(); await soon();
  assert.match(b.error.message, /Maeve's voice stopped/); assert.equal(b.error.reason, 'error');
  const c = talk(mouth); c.v.end(); await soon(); assert.equal(c.end, 1, 'a reply with nothing to say ends');
  mouth.release();
}
assert.equal((await phononStatus({ helper: '' })).ok, false);
assert.equal((await phononStatus({ helper: 'x', ready: () => false })).reason, 'download');
assert.equal((await phononStatus({ helper: 'x', ready: () => true })).ok, true);
{ // In the speaker: its own voice, no cap on how much is spoken, and VoiceStudio's back when that is picked.
  const seen = [], out = [], logged = [], problems = [];
  const V = (name) => class { constructor(o) { this.o = o; } open() { return this; } say(t) { if (t !== 'Hm.') seen.push(`${name}: ${t}`); if (t === 'bad') this.o.onError(Object.assign(new Error('no'), { reason: 'error' })); else this.o.onAudio(Buffer.alloc(4), 24000); } end() { this.o.onEnd(); } abort() {} };
  const ok = async () => ({ ok: true });
  const sp = createSpeaker({ emit: (m) => out.push(m), log: (k, d) => logged.push([k, d]), onProblem: (p) => problems.push(p), LocalVoiceImpl: V('studio'), localStatus: ok, PhononImpl: V('maeve'), phononCheck: ok, setTimer: () => ({}), clearTimer() {} });
  sp.setProvider('phonon'); await soon();
  assert.ok(sp.on); assert.equal(sp.provider, 'phonon'); assert.deepEqual(sp.localOpts(), { early: true, cap: 0 });
  const r = sp.start(); r.say('Hello.'); r.end();
  assert.deepEqual(seen, ['maeve: Hello.']); assert.ok(logged.some(([k, d]) => k === 'speech_start' && d.provider === 'phonon'));
  sp.start().say('bad'); assert.equal(problems[0].provider, 'phonon');
  sp.setProvider('voicestudio'); await soon();
  assert.equal(sp.provider, 'voicestudio'); assert.ok(sp.localOpts().cap > 0); sp.start().say('Hi.'); assert.equal(seen.at(-1), 'studio: Hi.');
  sp.setProvider('fish'); assert.equal(sp.on, false);
}
console.log('phonon: ok');
