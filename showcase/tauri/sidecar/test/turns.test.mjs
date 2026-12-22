// When does the person start, pause, carry on and finish? One frame is 32 ms of microphone. Run: npm test
import assert from 'node:assert/strict';
import { FRAME_MS, TurnTaker, isNod, saysStop, soundsFinished } from '../turns.mjs';

// Feeds [loud, ms] stretches; returns [[ms, event]].
function play(t, ...parts) {
  const out = [];
  t.now ??= 0;
  for (const [loud, ms] of parts) {
    for (let i = 0; i < Math.round(ms / FRAME_MS); i++) { t.now += FRAME_MS; const e = t.frame(loud ? 0.95 : 0.02); if (e) out.push([t.now, e]); }
  }
  return out;
}
const names = (...parts) => play(new TurnTaker(), ...parts).map(([, e]) => e);
const endOf = (got) => got.find(([, e]) => e === 'end')[0];

assert.deepEqual(names([0, 500], [1, 1500], [0, 1500]), ['voice', 'pause', 'end'], 'one sentence');
assert.deepEqual(names([0, 5000]), [], 'silence');
assert.deepEqual(names([0, 300], [1, 130], [0, 2000]), ['voice', 'blip'], 'a cough is not a turn');
assert.deepEqual(names([0, 300], [1, 32], [0, 2000]), [], 'one loud piece is not even voice');
assert.deepEqual(names([1, 1000], [0, 350], [1, 1000], [0, 1500]), ['voice', 'pause', 'resume', 'pause', 'end'], 'a breath in the middle is one turn');
assert.deepEqual(names([1, 800], [0, 1500], [1, 800], [0, 1500]), ['voice', 'pause', 'end', 'voice', 'pause', 'end'], 'two turns');

const ended = (finished) => { const t = new TurnTaker(); assert.equal(play(t, [1, 1000], [0, 256]).at(-1)[1], 'pause'); t.hint(finished); return endOf(play(t, [0, 3000])) - 1000; };
assert.ok(ended(true) <= 520, 'a finished sentence ends soon');
assert.ok(ended(false) >= 1000 && ended(false) <= 1500, 'an unfinished one gets longer');
{ const t = new TurnTaker(); play(t, [1, 1000], [0, 256]); t.hint(true); play(t, [1, 500]); assert.ok(endOf(play(t, [0, 3000])) - 1756 > 520, "an old hint doesn't touch the next pause"); }

for (const s of ['What should I try first?', 'I like it.', 'If it rains, stay home.', 'When is it?', 'While we wait, tell me a joke.']) assert.ok(soundsFinished(s), `finished: ${s}`);
for (const s of ['I was thinking and', 'So, um.', 'I want to,', 'Can you tell me about the.', 'Because.', '', 'If I save three hundred a month at four percent a year.', 'When I get home from work.', 'So if it rains tomorrow.']) assert.ok(!soundsFinished(s), `not finished: ${s}`);

for (const s of ['Mm-hmm.', 'Yeah.', 'Okay, yeah.', 'Right.', 'uh huh']) assert.ok(isNod(s), `a nod: ${s}`);
for (const s of ['No.', 'Stop.', 'Wait.', 'Yeah but what about eggs?', 'Okay, stop.', '']) assert.ok(!isNod(s), `not a nod: ${s}`);

for (const s of ['Stop.', 'Stop!', 'Wait, stop.', 'No, stop it.', 'Emma, stop please.', 'Okay stop now', 'Cancel that.', 'Never mind.', 'Nevermind', 'Stop, stop, stop!', 'Forget it.', 'Stop talking.']) assert.ok(saysStop(s), `stops: ${s}`);
for (const s of ["Don't stop.", 'Stop the timer.', 'Where is the bus stop?', 'Wait.', 'Cancel my two o’clock meeting.', 'Can you stop the music?', 'No.', '', 'Stop, what is a good name for a cat?']) assert.ok(!saysStop(s), `is not a stop: ${s}`);
console.log('turns: ok');
