// The microphone of a fast call (roamies/call-mic.js): the one picked in the settings, and a word when it's silent.
// Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../../../roamies/call-mic.js', import.meta.url), 'utf8');
const wait = () => new Promise((r) => setTimeout(r, 5));
const DEVICES = [['default', 'Default - Microphone Array (Realtek)'], ['a', 'Microphone Array (Realtek)'], ['b', 'Headset (Acme) (Bluetooth)'], ['c', 'Headset (Acme) 2']];
async function call(mic, { broken = null, store = {} } = {}) {
  const r = { sent: [], opened: [], stopped: [], node: null };
  const stream = (id) => { const t = { label: DEVICES.find(([d]) => d === id)[1], stop: () => r.stopped.push(id) }; return { getTracks: () => [t], getAudioTracks: () => [t] }; };
  class AudioContext { audioWorklet = { addModule: async () => {} }; createMediaStreamSource() { return { connect() {} }; } async close() {} }
  class AudioWorkletNode { port = {}; constructor() { r.node = this; } }
  const window = { Roamie: {} };
  vm.runInNewContext(src, { window, localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, AudioContext, AudioWorkletNode, Int16Array, Uint8Array, btoa, setInterval: () => 1, clearInterval() {}, navigator: { mediaDevices: {
    getUserMedia: async ({ audio }) => { assert.ok(audio.echoCancellation); const id = audio.deviceId?.exact ?? 'default'; if (id === broken) throw new Error('busy'); r.opened.push(id); return stream(id); },
    enumerateDevices: async () => DEVICES.map(([deviceId, label]) => ({ kind: 'audioinput', deviceId, label })) } } });
  window.Roamie.call.handle({ on: true, mic }, (m) => r.sent.push(m));
  await wait();
  r.hears = (v, n) => { for (let i = 0; i < n; i++) r.node.port.onmessage({ data: new Int16Array(512).fill(v).buffer }); };
  r.kinds = () => r.sent.map((m) => m.type).filter((t) => t !== 'call_mic');
  return r;
}
{ const r = await call('Headset (Acme)'); assert.deepEqual(r.opened, ['default', 'b'], 'the picked one, not one whose name only begins the same'); assert.deepEqual(r.stopped, ['default']); assert.equal(r.sent[0].picked, true); }
{ // The next call opens it straight away: no other microphone first. One that has gone, or is another now, is found again.
  const store = {}; await call('Headset (Acme)', { store });
  const r = await call('Headset (Acme)', { store }); assert.deepEqual(r.opened, ['b']); assert.equal(r.sent[0].picked, true);
  const gone = await call('Headset (Acme)', { store, broken: 'b' }); assert.deepEqual(gone.opened, ['default']);
  const moved = await call('Headset (Acme)', { store: { 'call-mic': '{"Headset (Acme)":"c"}' } }); assert.deepEqual(moved.opened, ['c', 'b']); assert.equal(moved.sent[0].picked, true);
}
{ const r = await call(''); assert.deepEqual(r.opened, ['default']); assert.deepEqual({ ...r.sent[0] }, { type: 'call_mic_on', picked: false, missing: false }); }
{ const r = await call('Unplugged one'); assert.deepEqual(r.opened, ['default']); assert.equal(r.sent[0].missing, true); assert.deepEqual(r.stopped, []); }
{ const r = await call('Headset (Acme)', { broken: 'b' }); assert.deepEqual(r.stopped, [], 'the default one stays when the picked one will not open'); assert.equal(r.sent[0].missing, true); }
{ const r = await call(''); r.hears(0, 249); assert.deepEqual(r.kinds(), ['call_mic_on']); r.hears(0, 300); assert.deepEqual(r.kinds(), ['call_mic_on', 'call_silent'], 'said once'); }
{ const r = await call(''); r.hears(0, 10); r.hears(3, 1); r.hears(0, 600); assert.deepEqual(r.kinds(), ['call_mic_on'], 'a quiet room is not a muted microphone'); }
console.log('callmic: ok');
