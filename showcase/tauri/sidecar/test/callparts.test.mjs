// What a fast call runs on this PC: the card it hears on, the sound it sends, and the line to the voice. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PassThrough } from 'node:stream';
import { FILES, Mouth, downloadSize, pickCard, wav } from '../callparts.mjs';

const LIST = 'Vulkan0    igpu  Intel(R) UHD Graphics, 17.0 GB, 16.2 GB free\r\nVulkan1    gpu   NVIDIA GeForce RTX 4060 Laptop GPU, 8.3 GB, 4.4 GB free\r\nCPU        cpu   13th Gen, 34.0 GB, 3.3 GB free\r\n';
assert.equal(pickCard(LIST).name, 'Vulkan1', "the real graphics card, not the laptop's built-in one");
assert.equal(pickCard(LIST.split('\n').filter((l) => !/gpu {3}/.test(l)).join('\n')), null, 'none: no fast calls');

for (const f of Object.values(FILES)) for (const x of f.files) assert.ok(/^[0-9a-f]{64}$/.test(x.sha256) && x.size > 0 && /^https:\/\/(huggingface\.co|github\.com)\//.test(x.url ?? f.base), `${x.name} is pinned`);
assert.ok(downloadSize() > 9e8 && downloadSize() < 1e9);

const w = wav(Int16Array.from([1, -2, 3]));
assert.deepEqual([w.length, w.toString('latin1', 0, 4), w.readUInt32LE(24), w.readInt16LE(46)], [50, 'RIFF', 16000, -2]);

// A made-up helper: answers what it's asked by hand.
const rig = (opts) => { const input = new PassThrough(), output = new PassThrough(), told = []; input.on('data', (d) => told.push(...String(d).trim().split('\n').map((l) => JSON.parse(l)))); return { mouth: new Mouth(input, output, opts), told, output, says: (m) => output.write(`${JSON.stringify(m)}\n`) }; };
const all = async (g) => { const out = []; for await (const x of g) out.push(x); return out; };
const soon = () => new Promise((r) => setTimeout(r, 20));
{
  const r = rig(), p = all(r.mouth.speak('Hello.')); await soon();
  assert.deepEqual(r.told, [{ say: 1, text: 'Hello.' }]);
  const pcm = Buffer.alloc(3840).toString('base64');
  r.says({ id: 9, pcm }); r.says({ id: 1, pcm }); r.says({ id: 1, pcm: Buffer.alloc(200).toString('base64') }); r.says({ id: 1, end: true });
  assert.deepEqual((await p).map((x) => x.samples), [1920, 100], "only its own pieces, and how long they are"); await soon();
  assert.equal(r.told.length, 1, 'a finished sentence needs no stop');
}
{
  const r = rig(), ctl = new AbortController(), p = all(r.mouth.speak('A long story.', ctl.signal)); await soon();
  ctl.abort(); assert.deepEqual(await p, []); await soon();
  assert.deepEqual(r.told.at(-1), { stop: 1 }, 'talking over her stops the making too');
}
{ const r = rig({ stall: 50 }); await assert.rejects(all(r.mouth.speak('Hm.')), /stuck/); }
{ const r = rig(), p = all(r.mouth.speak('Hm.')); await soon(); r.says({ id: 1, error: 'bad' }); await assert.rejects(p, /bad/); }
{ const r = rig(), p = all(r.mouth.speak('Hm.')); await soon(); r.output.end(); await assert.rejects(p, /stopped/, 'a helper that dies does not leave her waiting'); }
{ const seen = [], r = rig({ onLine: (m) => seen.push(m) }); r.says({ ready: true }); await soon(); assert.deepEqual(seen, [{ ready: true }]); }

// How it's connected.
const rd = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const side = rd('../sidekick.mjs'), rust = rd('../../src-tauri/src/main.rs'), helper = rd('../../src-tauri/calls-win/src/main.rs'), page = rd('../../../roamies/call-mic.js');
assert.match(side, /config\.fastCalls && config\.provider === 'openrouter' && liveOK\(\)/, 'only when switched on, in a live conversation');
assert.match(side, /turnWords = words \?\?/, "the talker's version of a request never counts as their words");
assert.match(helper, /JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE/, 'the hearing program ends with the helper');
assert.match(rust, /PermissionKind::Microphone => tauri::webview::PermissionResponse::Allow,\s*_ => tauri::webview::PermissionResponse::Default/, 'her window may use the microphone and nothing else');
assert.equal(rust.match(/PermissionResponse::Allow/g).length, 1, 'and no other window may');
assert.match(page, /echoCancellation: true/);
console.log('callparts: ok');
