// What a fast call runs on this PC: a program that hears (speech.cpp with Qwen3-ASR 0.6B, on the graphics card) and one
// that speaks (roamies-calls with Gradium's Phonon 31M and its voice Maeve, on the processor). Nothing they hear or say
// leaves the PC. Here: their files, fetched once and checked by SHA-256, and starting, using and stopping them.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { promisify } from 'node:util';
import { downloadModel, isReady, modelDir, totalBytes } from './voicemodel.mjs';

const run = promisify(execFile);
const PHONON = 'https://huggingface.co/gradium/phonon-31m-en/resolve/92741c5b07d085ff840e26fea8ce43110b87852f/';

// speech.cpp: MIT. Qwen3-ASR, Phonon 31M and its voices: Apache 2.0.
export const FILES = {
  program: { id: 'speech.cpp-0.20.0', base: 'https://github.com/nyosegawa/speech.cpp/releases/download/v0.20.0/', files: [
    { name: 'speech-0.20.0-windows-x64-vulkan.zip', size: 21198547, sha256: 'cf375bfb105aa46ec982c041cd03826d7ff8aff98e31d2cc5cb103bafa3f30c2' }] },
  ears: { id: 'qwen3-asr-0.6b-q8', base: 'https://huggingface.co/sakasegawa/Qwen3-ASR-0.6B-GGUF/resolve/e6744a19008a6296a361d58868077101e85d210b/', files: [
    { name: 'Qwen3-ASR-0.6B-Q8_0.gguf', size: 841502336, sha256: '416e10c15b4a3d9002bd337d18fc450233fdf68502b6e10d1379d2789838afd0' }] },
  voice: { id: 'phonon-31m-en-maeve', base: PHONON, files: [
    { name: 'config.json', size: 4634, sha256: 'b5d0f88353638370d94035b7d73d7d6577c0554d78f8d7ecfd40490aae39ae85' },
    { name: 'tokenizer.json', size: 277967, sha256: '691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936' },
    { name: 'model.q8.gguf', size: 64512352, sha256: 'a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae' },
    // The one voice beside the model, under the name it takes for its default.
    { name: 'default-voice.safetensors', url: 'https://huggingface.co/gradium/phonon-voices/resolve/48cc4f312168a83651a71485b58640f09ad4bc36/voices/6PWnV0Nq4wu7RVBT.safetensors', size: 256136, sha256: '56494ee67d533ad227ff0dfd0b1c13ff5aa91f1ad6e596e66c2986ba3005e844' }] },
};
export const downloadSize = () => Object.values(FILES).reduce((n, f) => n + totalBytes(f), 0);

const programDir = () => path.join(modelDir(FILES.program), 'program');
const program = () => path.join(programDir(), 'speech.exe');
export const partsReady = (parts) => parts.every((p) => isReady(modelDir(FILES[p]), FILES[p]));
export const partsSize = (parts) => parts.reduce((n, p) => n + totalBytes(FILES[p]), 0);
export const filesReady = () => Object.values(FILES).every((f) => isReady(modelDir(f), f)) && existsSync(program());

/** Fetches what's missing (an interrupted download carries on) and unpacks the program. */
export async function fetchFiles({ onProgress = () => {}, signal, parts = Object.keys(FILES) } = {}) {
  let before = 0;
  for (const f of parts.map((p) => FILES[p])) {
    if (!isReady(modelDir(f), f)) await downloadModel(modelDir(f), { model: f, signal, onProgress: ({ done }) => onProgress({ done: before + done, total: partsSize(parts) }) });
    before += totalBytes(f);
  }
  if (!parts.includes('program') || existsSync(program())) return;
  const half = `${programDir()}.part`;
  await fs.rm(half, { recursive: true, force: true });
  await fs.mkdir(half, { recursive: true });
  await run(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', path.join(modelDir(FILES.program), FILES.program.files[0].name), '-C', half], { windowsHide: true });
  // Some releases put everything in one folder.
  const inside = await fs.readdir(half), root = inside.includes('speech.exe') ? half : path.join(half, inside[0] ?? '');
  if (!existsSync(path.join(root, 'speech.exe'))) throw new Error('the hearing program is not in its download');
  await fs.rm(programDir(), { recursive: true, force: true });
  await fs.rename(root, programDir());
}

/** The graphics card to hear on: a real one, by the name the program gives it. "auto" can mean a laptop's slow built-in one. */
export function pickCard(list) {
  const cards = String(list).split('\n').map((l) => /^(\S+)\s+(gpu)\s+(.*)$/.exec(l.trim())).filter(Boolean);
  return cards.length ? { name: cards[0][1], about: cards[0][3] } : null;
}
async function card() {
  // This process's console output is UTF-8 on every Windows.
  const { stdout } = await run(program(), ['devices'], { windowsHide: true, timeout: 15_000 });
  const c = pickCard(stdout);
  if (!c) throw new Error('fast calls need a graphics card of their own');
  return c.name;
}

const freePort = () => new Promise((ok, no) => {
  const s = net.createServer().once('error', no);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
});

export function wav(pcm, rate = 16000) {
  const h = Buffer.alloc(44), data = Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

/** The voice's side of the helper: one JSON per line each way (calls-win/src/main.rs). */
export class Mouth {
  constructor(input, output, { stall = 5000, onLine = () => {} } = {}) {
    Object.assign(this, { input, stall, n: 0, open: new Map() });
    createInterface({ input: output }).on('line', (l) => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.id == null) return onLine(m);
      const o = this.open.get(m.id);
      if (o) { o.got.push(m); o.wake(); }
    }).on('close', () => { for (const o of this.open.values()) { o.got.push({ error: 'the voice stopped' }); o.wake(); } });
    input.on?.('error', () => {}); // it has ended; 'close' says so
  }
  write(m) { if (this.input.writable) this.input.write(`${JSON.stringify(m)}\n`); }

  /** 24 kHz sound in pieces { pcm: base64, samples }. Leaving early, or the signal, stops the making too. */
  async* speak(text, signal) {
    const id = ++this.n, o = { got: [], wake: () => {} };
    if (signal?.aborted) return;
    const aborted = () => o.wake();
    signal?.addEventListener('abort', aborted, { once: true });
    this.open.set(id, o);
    this.write({ say: id, text });
    let over = false;
    try {
      for (;;) {
        if (signal?.aborted) return;
        if (!o.got.length) {
          let t;
          const late = await new Promise((r) => { o.wake = () => r(false); t = setTimeout(r, this.stall, true); });
          clearTimeout(t);
          if (late && !o.got.length) throw new Error('the voice is stuck');
          continue;
        }
        const m = o.got.shift();
        if (m.error) { over = true; throw new Error(m.error); }
        if (m.end) { over = true; return; }
        yield { pcm: m.pcm, samples: Math.floor((m.pcm.length * 3) / 4 - (m.pcm.endsWith('==') ? 2 : m.pcm.endsWith('=') ? 1 : 0)) / 2 };
      }
    } finally {
      this.open.delete(id); signal?.removeEventListener('abort', aborted);
      if (!over) this.write({ stop: id });
    }
  }
}

// The usual lengths of a sentence: the graphics card prepares for each length of sound the first time it meets it, which
// can take a second. It meets these before the call.
const LENGTHS = [1, 3, 6]; // seconds
export const THREADS = 4; // beside a program using the whole processor: 4 threads speak 4 times faster than real time without gaps

/** Starts both. helper: the path of roamies-calls; log: a file for the hearing program's own messages. */
export async function startParts({ helper, log, onGone = () => {} }) {
  const [port, device] = await Promise.all([freePort(), card()]);
  const child = spawn(helper, [modelDir(FILES.voice), String(THREADS), log, program(), 'serve', path.join(modelDir(FILES.ears), FILES.ears.files[0].name), '--device', device, '--port', String(port)],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] });
  let gone = null, lost, voiced;
  const died = new Promise((_, no) => { lost = (why) => { if (gone) return; gone = why; no(new Error(why)); child.stdin.end(); onGone(why); }; });
  died.catch(() => {});
  const speaks = new Promise((ok) => { voiced = ok; });
  child.on('error', (e) => lost(`the call helper didn't start: ${e.message}`)).on('exit', (code) => lost(`the call helper ended (${code})`));
  const mouth = new Mouth(child.stdin, child.stdout, { onLine: (m) => { if (m.ready) voiced(); else if (m.failed) lost(m.failed); else if (m.hearing === 'ended') lost('the hearing program ended'); } });

  const at = `http://127.0.0.1:${port}`;
  const hears = async () => {
    for (;;) {
      if (gone) return;
      try { if ((await fetch(`${at}/health`, { signal: AbortSignal.timeout(2000) })).ok) return; } catch { /* still loading */ }
      await new Promise((r) => setTimeout(r, 250));
    }
  };
  async function hear(pcm) {
    if (gone) throw new Error(gone);
    const f = new FormData();
    f.set('language', 'en'); f.set('response_format', 'json'); f.set('file', new Blob([wav(pcm)], { type: 'audio/wav' }), 'a.wav');
    const r = await fetch(`${at}/v1/audio/transcriptions`, { method: 'POST', body: f, signal: AbortSignal.timeout(15_000) });
    if (!r.ok) throw new Error(`hearing said ${r.status}`);
    return String((await r.json()).text ?? '');
  }
  const close = () => { gone ??= 'closed'; child.stdin.end(); };
  const late = setTimeout(() => lost('the call programs took too long to start'), 60_000);
  try {
    await Promise.race([died, Promise.all([speaks, hears()])]);
    const said = [];
    for await (const { pcm } of mouth.speak('Sure, let me see.')) said.push(Buffer.from(pcm, 'base64'));
    const b = Buffer.concat(said), from = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~1)));
    const line = Int16Array.from({ length: Math.floor((from.length * 2) / 3) }, (_, i) => from[Math.floor(i * 1.5)]);
    for (const secs of line.length ? LENGTHS : []) await hear(Int16Array.from({ length: secs * 16000 }, (_, i) => line[i % line.length]));
  } catch (e) { close(); throw e; } finally { clearTimeout(late); }
  return { hear, speak: (text, signal) => mouth.speak(text, signal), close, get gone() { return gone; } };
}
