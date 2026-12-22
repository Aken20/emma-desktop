// Fast calls: what a live conversation (live.mjs) is made of when "Fast calls" is on. This file connects one call
// (call.mjs) to her window, which has the microphone and her voice (roamies/call-mic.js, voice-out.js), to the two
// programs on this PC (callparts.mjs), to the talker (talker.mjs), and to the Emma who does the work.
import { Call } from './call.mjs';
import { SpeechDetector } from './vad.mjs';
import { LIVE_IDLE } from './live.mjs';

const KEEP = 10 * 60_000; // the programs leave the graphics card this long after the last call
const WARM = 45_000; // how often the line to the model is kept open

/**
 * start({ onGone }) → callparts' { hear, speak, close }   talker: { think, warm }   ui(message to her window)
 * work(request, talk) → what came of it, or null          stopWork()                system() → the talker's instructions
 * ended(why, talk): the call is over; talk is what the worker hasn't been told yet
 */
export function createCallMode({ start, talker, ui, work, stopWork, system, ended = () => {}, log = () => {}, mic = () => '', silent = () => {}, detector = () => new SpeechDetector(), keep = KEEP, idle = LIVE_IDLE }) {
  let parts = null, call = null, leave = null, timers = [];

  /** The programs, started once and shared; a start that failed is tried again next time. */
  function prepare() {
    clearTimeout(leave);
    if (!parts) {
      const t = Date.now(), mine = start({ onGone: (why) => { log('call', { gone: why }); if (parts === mine) parts = null; end('programs'); } });
      parts = mine;
      mine.then(() => log('call', { ready: Date.now() - t }), (e) => { log('call', { failed: e.message }); if (parts === mine) parts = null; });
    }
    if (!call) (leave = setTimeout(release, keep)).unref();
    return parts;
  }
  function release() { const p = parts; parts = null; clearTimeout(leave); p?.then((x) => x.close(), () => {}); }

  /** Starts a call with the words that began it. False: it can't, so today's way answers them. */
  async function begin(text) {
    if (call) { call.say(text); return true; }
    let p;
    try { p = await prepare(); } catch { return false; }
    if (call) { call.say(text); return true; }
    clearTimeout(leave);
    const vad = detector();
    const c = call = new Call({
      hear: p.hear, speak: p.speak, think: talker.think, vad: (f) => vad.hear(f), work, system, send: (m) => show(m),
      onStop: stopWork, onBye: () => end('bye'), onTalking: (on) => ui({ kind: 'call', hearing: on }),
      timed: (t) => log('call_answer', Object.fromEntries(Object.entries(t).map(([k, v]) => [k.replace(' ', '_'), v]))),
    });
    talker.warm();
    timers = [setInterval(() => talker.warm(), WARM), setInterval(() => { if (c.idleFor > idle) end('idle'); }, 1000)];
    ui({ kind: 'call', on: true, mic: mic() });
    if (text) c.say(text);
    return true;
  }

  const said = new Map(); // reply → characters, so her window learns how fast she talks
  function show(m) {
    const id = `call-${m.reply}`;
    if (m.type === 'audio') ui({ kind: 'speech', id, pcm: m.pcm, rate: 24000 });
    else if (m.type === 'says') said.set(m.reply, (said.get(m.reply) ?? 0) + m.text.length + 1);
    else if (m.type === 'done') { ui({ kind: 'speech', id, end: true, chars: said.get(m.reply) ?? 0 }); said.delete(m.reply); }
    else if (m.type === 'drop') { ui({ kind: 'speech', id, stop: true }); ui({ kind: 'call', hold: false }); said.delete(m.reply); }
    else if (m.type === 'hold' || m.type === 'go') ui({ kind: 'call', hold: m.type === 'hold' });
    else if (m.type === 'you') { ui({ kind: 'call', hold: false }); ui({ kind: 'call', thinking: true }); }
    else if (m.type === 'problem') { log('call_problem', { text: m.text }); ui({ kind: 'say', text: `${m.text}.`, mood: 'concerned' }); }
  }

  function end(why) {
    const c = call;
    if (!c) return;
    call = null; timers.forEach(clearInterval); said.clear();
    c.close();
    if (why !== 'bye') ui({ kind: 'speech', stop: true });
    ui({ kind: 'call', on: false });
    (leave = setTimeout(release, keep)).unref();
    ended(why, c.talk());
  }

  return {
    prepare, begin, end, release,
    get on() { return !!call; },
    tell: (note) => call?.tell(note),
    /** From her window: 32 ms of microphone, how much of a reply was heard, or no microphone at all. */
    onWindow(m) {
      if (!call) return;
      if (m.type === 'call_mic' && typeof m.pcm === 'string') {
        const b = Buffer.from(m.pcm, 'base64');
        if (b.length === 1024) call.onAudio(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + 1024)));
      } else if (m.type === 'call_played') call.onPlayed(Number(String(m.id).slice(5)), Number(m.samples));
      else if (m.type === 'call_mic_on') log('call', { mic: m.picked ? 'picked' : m.missing ? 'default, the picked one is not there' : 'default' });
      else if (m.type === 'call_silent') { log('call', { mic: 'silent' }); silent(); }
      else if (m.type === 'call_no_mic') { log('call', { no_mic: String(m.why ?? '').slice(0, 120) }); end('no microphone'); }
    },
  };
}
