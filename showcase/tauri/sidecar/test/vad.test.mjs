// The speech detector against the original's own answers (pysilero-vad 3.4.1 on the same sound: silence, noise, then a
// made-up voice). Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FRAME, SpeechDetector } from '../vad.mjs';

const raw = fs.readFileSync(new URL('./fixtures/vad-speech.pcm', import.meta.url)), want = JSON.parse(fs.readFileSync(new URL('./fixtures/vad-speech.json', import.meta.url), 'utf8'));
const pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const run = (d) => want.map((_, i) => d.hear(pcm.subarray(i * FRAME, (i + 1) * FRAME)));
const d = new SpeechDetector(), t0 = performance.now(), got = run(d), ms = (performance.now() - t0) / want.length;
const off = Math.max(...got.map((p, i) => Math.abs(p - want[i])));
assert.ok(off < 0.06, `close to the original's answers, which rounds more (furthest off: ${off.toFixed(4)})`);
for (const line of [0.35, 0.55]) assert.deepEqual(got.map((p) => p >= line), want.map((p) => p >= line), `the same call on who's talking at ${line}`);
assert.ok(want.some((p) => p > 0.9) && want.some((p) => p < 0.05), 'the sound has both speech and quiet in it');
assert.notDeepEqual(run(d), got, 'it remembers what came before');
d.reset();
assert.deepEqual(run(d), got, 'until it starts afresh');
assert.ok(ms < 16, `fast enough to keep up: ${ms.toFixed(2)} ms for each 32 ms`);
console.log(`vad: ok (${ms.toFixed(2)} ms a piece, at most ${off.toFixed(4)} off)`);
