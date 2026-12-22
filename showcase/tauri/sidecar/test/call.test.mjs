// Whole fast calls with a made-up ear, mind and voice. A loud frame is ones, a quiet one zeros. Run: npm test
import assert from 'node:assert/strict';
import { Call, sentences } from '../call.mjs';

const LOUD = new Int16Array(512).fill(1), QUIET = new Int16Array(512);
const T = (say) => [{ say }];
const breathe = async (n = 1) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

class Rig {
  constructor(said, replies, opts = {}) {
    Object.assign(this, { said: [...said], replies: [...replies], asked: [], tools: [], out: [], spoken: [], stops: 0, byes: 0, work: [] });
    this.call = new Call({
      hear: async () => this.said.shift(),
      think: (messages, { tools }) => this.think(messages, tools),
      speak: (text, signal) => this.speak(text, signal),
      send: (m) => this.out.push(m), vad: (f) => f[0], system: () => 'SYSTEM', onStop: () => this.stops++, onBye: () => this.byes++, ...opts,
    });
  }
  async* think(messages, tools) { this.asked.push(messages.slice(1)); this.tools.push(tools); for (const part of this.replies.shift()) { await null; yield part; } }
  async* speak(text, signal) { this.spoken.push(text); for (const _ of text.split(' ')) { await null; if (signal.aborted) return; yield { pcm: 'x', samples: 100 }; } } // a word is 100 samples
  async mic(frame, n) { for (let i = 0; i < n; i++) { this.call.onAudio(frame); await breathe(2); } }
  async says(quiet = 50) { await this.mic(LOUD, 30); await this.mic(QUIET, quiet); }
  hears(samples) { this.call.onPlayed(this.call.current.id, samples); }
  get kinds() { return this.out.map((m) => m.type); }
  get audio() { return this.out.filter((m) => m.type === 'audio').length; }
  get last() { return this.asked.at(-1).map((m) => [m.role, m.content]); }
}
const test = async (name, f) => { try { await f(); } catch (e) { e.message = `${name}: ${e.message}`; throw e; } };

await test('it answers after the turn and not before', async () => {
  const r = new Rig(['Hello there.'], [T('Hi. How are you?')]);
  await r.mic(LOUD, 30); await r.mic(QUIET, 10);
  assert.ok(r.spoken.length && !r.audio, 'ready in the pause, but silent');
  await r.mic(QUIET, 40);
  assert.equal(r.audio, 4); assert.deepEqual(r.spoken, ['Hi.', 'How are you?']);
});
await test('carrying on throws the early answer away', async () => {
  const r = new Rig(['I went.', 'I went. To the shop.'], [T('Where?'), T('Nice.')]);
  await r.mic(LOUD, 30); await r.mic(QUIET, 9); await r.mic(LOUD, 30); await r.mic(QUIET, 50);
  assert.deepEqual(r.last, [['user', 'I went. To the shop.']]); assert.equal(r.audio, 1);
});
await test('interrupting stops it, and it remembers only what was heard', async () => {
  const r = new Rig(['Tell me a story.', 'Wait, something else.'], [T('Once upon a time. There was a very long dragon.'), T('Sure.')]);
  await r.says(); r.hears(600); r.out.length = 0;
  await r.mic(LOUD, 3); assert.deepEqual(r.kinds, ['hold']);
  await r.mic(LOUD, 27); await r.mic(QUIET, 50);
  assert.ok(r.kinds.includes('drop'));
  assert.deepEqual(r.last, [['user', 'Tell me a story.'], ['assistant', 'Once upon a time. There was …'], ['user', 'Wait, something else.']]);
});
await test('a nod or a cough lets it carry on', async () => {
  const r = new Rig(['Tell me a story.', 'Mm-hmm.'], [T('Once upon a time.')]);
  await r.says(); r.out.length = 0;
  await r.mic(LOUD, 8); await r.mic(QUIET, 50); assert.deepEqual(r.kinds, ['hold', 'go']);
  r.out.length = 0; await r.mic(LOUD, 3); await r.mic(QUIET, 20); assert.deepEqual(r.kinds, ['hold', 'go']);
});
await test('talking again while the last words are still being read holds the reply', async () => {
  let ready; const slow = new Promise((ok) => { ready = ok; });
  const r = new Rig(['I like tea.', 'And coffee.'], [T('Me too.'), T('Both are nice.')], { hear: async () => { await slow; return r.said.shift(); } });
  await r.mic(LOUD, 30); await r.mic(QUIET, 24); await r.mic(LOUD, 5); ready(); await r.mic(LOUD, 25);
  assert.ok(r.kinds.includes('hold') && r.kinds.indexOf('hold') < r.kinds.indexOf('audio'));
  await r.mic(QUIET, 50);
  assert.deepEqual(r.last, [['user', 'I like tea.'], ['user', 'And coffee.']]); assert.ok(!r.kinds.includes('go'));
});
await test('nothing understood is not answered', async () => { const r = new Rig([''], []); await r.says(); assert.deepEqual([r.asked.length, r.audio], [0, 0]); });
await test('a reply heard to the end is remembered whole', async () => {
  const r = new Rig(['Hi.', 'Nice day.'], [T('Hello.'), T('Yes.')]);
  await r.says(); r.hears(100); await r.says();
  assert.deepEqual(r.last, [['user', 'Hi.'], ['assistant', 'Hello.'], ['user', 'Nice day.']]);
});

// ---------- the work ----------
await test('work goes on in the background, knows the talk, and its result waits for a gap', async () => {
  let finish; const got = [], work = (q, talk) => { got.push([q, talk]); return new Promise((ok) => { finish = ok; }); };
  const r = new Rig(['I like jazz.', 'Open some of it.', 'And how are you?'], [T('Me too.'), [{ say: 'On it.' }, { request: 'Open some jazz' }], T('Fine.'), T("It's playing.")], { work });
  await r.says(); r.hears(200); await r.says(); r.hears(200);
  assert.deepEqual(got, [['Open some jazz', ['They: I like jazz.', 'You: Me too.', 'They: Open some of it.', ]]]);
  await r.mic(LOUD, 30); finish('Playing.'); await r.mic(LOUD, 5);
  assert.equal(r.asked.length, 2, "it doesn't talk over them");
  await r.mic(QUIET, 50); assert.equal(r.spoken.at(-1), 'Fine.');
  r.hears(100); await r.mic(QUIET, 40);
  assert.equal(r.spoken.at(-1), "It's playing."); assert.match(r.last.at(-1)[1], /Playing\./);
  assert.deepEqual(r.tools, [true, true, true, false], 'telling a result can never start new work');
});
await test('it knows it is still busy, so it does not start the same work twice', async () => {
  const r = new Rig(['Open some jazz.', 'Tea or coffee?'], [[{ say: 'On it.' }, { request: 'Open some jazz' }], T('Tea.')], { work: () => new Promise(() => {}) });
  await r.says(); r.hears(200); await r.says();
  const [role, note] = r.last.at(-2);
  assert.equal(role, 'system'); assert.match(note, /still working on: Open some jazz/);
  assert.equal(r.call.idleFor, 0, 'and a long job is not a quiet call');
});
await test('a request in an answer that was never let out starts no work', async () => {
  const got = [], r = new Rig(['Delete.', 'Delete nothing, I was joking.'], [[{ request: 'Delete' }], T('Ha.')], { work: async (q) => { got.push(q); } });
  await r.mic(LOUD, 30); await r.mic(QUIET, 9); await r.mic(LOUD, 30); await r.mic(QUIET, 50);
  assert.deepEqual(got, []);
});
await test('a request in an answer they talked over starts no work', async () => {
  const got = [], r = new Rig(['Delete it.', 'No, wait, keep it.'], [[{ say: 'Sure, one two three four five.' }, { request: 'Delete it' }], T('Okay, kept.')], { work: async (q) => { got.push(q); }, speak: async function* (t, signal) { for (let i = 0; i < 60 && !signal.aborted; i++) { await breathe(4); yield { pcm: 'x', samples: 100 }; } } });
  await r.says(30); await r.mic(LOUD, 30); await r.mic(QUIET, 50);
  assert.deepEqual(got, []);
});
await test('work that fails is told as a failure', async () => {
  const r = new Rig(['Open it.'], [[{ say: 'On it.' }, { request: 'Open it' }], T("That didn't work.")], { work: async () => { throw new Error('no such app'); } });
  await r.says(); r.hears(200); await r.mic(QUIET, 40);
  assert.match(r.last.at(-1)[1], /It failed: no such app/);
});

// ---------- stop, goodbye, problems ----------
await test('stop ends the voice and the work in the pause, with no model asked', async () => {
  let finish; const r = new Rig(['Open it and tell me a story.', 'Stop.'], [[{ say: 'Once upon a time there was a dragon.' }, { request: 'Open it' }]], { work: () => new Promise((ok) => { finish = ok; }) });
  await r.says(); r.hears(100); r.out.length = 0;
  await r.mic(LOUD, 12); await r.mic(QUIET, 8);
  assert.equal(r.stops, 1, 'before the turn is even over'); assert.ok(r.kinds.includes('drop'));
  await r.mic(QUIET, 40);
  assert.equal(r.spoken.at(-1), 'Okay.'); assert.equal(r.asked.length, 1);
  r.hears(100); finish('Opened.'); await r.mic(QUIET, 40);
  assert.equal(r.asked.length, 1, 'and the stopped work is not told afterwards');
});
await test('"stop the timer" is a request, not a stop', async () => { const r = new Rig(['Stop the timer.'], [T('Okay.')]); await r.says(); assert.equal(r.stops, 0); assert.equal(r.asked.length, 1); });
await test('a goodbye is answered, heard, and then the call ends', async () => {
  const r = new Rig(['Okay, bye.'], [T('Bye now.')]);
  await r.says(); assert.equal(r.byes, 0); assert.match(r.last.at(-2)[1], /goodbye/);
  r.hears(200); assert.equal(r.byes, 1);
});
await test('a failing mind says so and the call goes on', async () => {
  const r = new Rig(['Hi.', 'Hi again.'], [T('Hello.')]), good = r.call.think;
  r.call.think = async function* () { throw new Error('no network'); };
  await r.says(); assert.match(r.out.find((m) => m.type === 'problem').text, /no network/);
  r.call.think = good; await r.says(); assert.deepEqual(r.spoken, ['Hello.']);
});
await test('words said with the wake word are answered like any others', async () => {
  const r = new Rig([], [T('Nine.')]); r.call.say('What time is it?'); await breathe(20);
  assert.deepEqual(r.spoken, ['Nine.']); assert.equal(r.audio, 1);
});
await test('after the end nothing more comes', async () => {
  const r = new Rig(['Hi.'], [T('Hello.')]); await r.mic(LOUD, 30); await r.mic(QUIET, 9); r.call.close(); r.out.length = 0;
  await r.mic(QUIET, 50); r.call.tell('x'); assert.deepEqual(r.out, []);
});

// ---------- sentences ----------
const all = async (...parts) => { const out = []; for await (const s of sentences((async function* () { yield* parts; })())) out.push(s); return out; };
assert.deepEqual(await all("Sure! It's ab", 'out 3.5 km. ', '**Go** left', ' 🙂'), ['Sure!', "It's about 3.5 km.", 'Go left']);
assert.deepEqual(await all('Honestly I like tea, though coffee, black, is fine. Well, you?'), ['Honestly I like tea,', 'though coffee, black, is fine.', 'Well, you?']);
assert.deepEqual(await all('Oh, nice, that is 3,500 euros. Good.'), ['Oh, nice, that is 3,500 euros.', 'Good.']);
console.log('call: ok');
