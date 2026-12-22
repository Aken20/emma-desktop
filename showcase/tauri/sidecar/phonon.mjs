// Spoken replies in Maeve, the voice fast calls have too (callparts.mjs): Gradium's Phonon 31M on this computer's
// processor, run by the calls helper. No key, nothing leaves the computer, and it speaks English only.
// The helper starts with the first reply (about 3 s; talking or typing starts it early, speaker.mjs prewarm), is shared
// by every reply after it, and leaves when none has come for a while.
import { spawn } from 'node:child_process';
import { FILES, Mouth, THREADS, partsReady } from './callparts.mjs';
import { modelDir } from './voicemodel.mjs';
import { plain } from './voicestudio.mjs';

export const PHONON_RATE = 24000;
const KEEP = 10 * 60_000;
const STALL = 20_000; // the first piece may wait for the model to load on a busy computer

const NOT_HERE = 'Maeve needs a download first. Press Download on the Speaking page.';
const failed = (e, heard) => Object.assign(new Error(`Maeve's voice stopped: ${e.message}.`), { reason: 'error', heard });

/** Whether she can speak, in the shape VoiceStudio's check has. */
export async function phononStatus({ helper = process.env.ROAMIES_CALLS, ready = () => partsReady(['voice']) } = {}) {
  if (!helper) return { ok: false, reason: 'offline', message: "Maeve isn't available on this computer." };
  return ready() ? { ok: true, reason: null, message: null, engine: 'phonon', engineName: 'Phonon 31M', voices: [] } : { ok: false, reason: 'download', message: NOT_HERE };
}

/** The shared helper. start is replaced in tests. */
export function createMouth({ keep = KEEP, start = () => spawn(process.env.ROAMIES_CALLS, [modelDir(FILES.voice), String(THREADS)], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] }) } = {}) {
  let child = null, mouth = null, leave = null;
  const release = () => { clearTimeout(leave); const c = child; child = mouth = null; c?.stdin.end(); };
  return {
    release,
    get() {
      clearTimeout(leave);
      (leave = setTimeout(release, keep)).unref();
      if (mouth) return mouth;
      const c = child = start(), forget = () => { if (child === c) child = mouth = null; };
      c.on('error', forget).on('exit', forget);
      return (mouth = new Mouth(c.stdin, c.stdout, { stall: STALL }));
    },
  };
}
const shared = createMouth();
export const releaseMouth = shared.release;

/** One reply's voice, the same shape as StudioVoice. */
export class PhononVoice {
  constructor({ onAudio, onEnd, onError, mouth = shared }) {
    Object.assign(this, { onAudio, onEnd, onError, mouth, queue: [], heard: false, over: false, ending: false, busy: false, stop: new AbortController() });
  }
  open() { if (!this.over) { try { this.mouth.get(); } catch { /* say() tells */ } } return this; }
  say(text) {
    const t = plain(text);
    if (this.over || this.ending || !/[a-z0-9]/i.test(t)) return; // nothing it could say (another alphabet, an emoji)
    this.queue.push(t); this.pump();
  }
  end() { if (this.over || this.ending) return; this.ending = true; this.pump(); }
  abort() { this.over = true; this.stop.abort(); }
  async pump() {
    if (this.busy || this.over) return;
    this.busy = true;
    try {
      while (this.queue.length && !this.over) {
        for await (const { pcm } of this.mouth.get().speak(this.queue.shift(), this.stop.signal)) {
          if (this.over) return;
          this.heard = true;
          this.onAudio?.(Buffer.from(pcm, 'base64'), PHONON_RATE);
        }
      }
      if (this.ending && !this.over) { this.over = true; this.onEnd?.(); }
    } catch (e) {
      if (!this.over) { this.over = true; this.onError?.(failed(e, this.heard)); }
    } finally { this.busy = false; }
  }
}
