// One fast call. The microphone comes in, turns.mjs says what the person is doing, and a reply is got ready in their
// first pause and let out when their turn ends. If they talk over it, it holds; if they meant it, it stops, and what's
// remembered is only what they heard. callmode.mjs connects it to the rest of Emma.
import { FRAME_MS, TurnTaker, isNod, saysStop, soundsFinished } from './turns.mjs';
import { saysGoodbye } from './live.mjs';

const FRAME = 512; // samples: 32 ms of 16 kHz
const BEFORE = 10, LONGEST = Math.floor(60_000 / FRAME_MS); // pieces kept from before the voice began; a turn's most
const REMEMBER = 40; // lines of the talk the talker sees
const TELL_AFTER = 400; // ms of quiet before she starts on something of her own

export const clean = (t) => t.replace(/[*_`#>\u2190-\u2bff\u{1f000}-\u{1faff}\ufe0f]/gu, '').replace(/\s+/g, ' ').trim();

const FIRST = /^\s*(?:[^\s.!?…,;:]+\s+){3,}[^\s.!?…,;:]+[,;:]\s/, WHOLE = /[.!?…]+["')]*\s/;
/** Whole sentences as they come; the very first may stop at a comma after four words, so that speaking starts sooner. */
export async function* sentences(parts) {
  let rest = '', first = true;
  for await (const p of parts) {
    rest += p;
    for (let m; (m = (first && FIRST.exec(rest)) || WHOLE.exec(rest));) {
      const s = clean(rest.slice(0, m.index + m[0].length));
      rest = rest.slice(m.index + m[0].length);
      if (s) { first = false; yield s; }
    }
  }
  const s = clean(rest);
  if (s) yield s;
}

const gate = () => { let open; const opened = new Promise((r) => { open = r; }); return { open, opened }; };

/** An answer being thought up and spoken. Nothing leaves before letOut(). */
class Reply {
  static ids = 0;
  constructor(call, words) {
    this.id = ++Reply.ids; this.call = call;
    this.said = []; this.sent = 0; this.played = 0; this.finished = false; // said: { text, from, to } in samples
    this.request = null; this.marks = {}; this.out = gate(); this.begun = gate(); this.ctl = new AbortController();
    this.done = this.run(words).finally(() => this.begun.open());
  }
  mark(name) { this.marks[name] ??= this.call.clock(); }
  letOut() { this.out.open(); }
  stop() { this.ctl.abort(); this.out.open(); }
  get stopped() { return this.ctl.signal.aborted; }
  get over() { return this.finished && this.played >= this.sent; }

  heard() {
    const out = [];
    for (const { text, from, to } of this.said) {
      if (this.played >= to && (this.finished || to > from)) out.push(text);
      else if (this.played > from) {
        const w = text.split(' '), n = Math.round(w.length * (this.played - from) / Math.max(1, to - from));
        if (n) out.push(`${w.slice(0, n).join(' ')} …`);
      }
    }
    return out.join(' ');
  }

  async* text(words) {
    for await (const { say, request } of words) {
      if (request) this.request = request;
      if (say) { this.mark('first word'); yield say; }
    }
  }

  async run(words) {
    const { call, ctl: { signal } } = this;
    // Sentences are made while earlier ones are spoken.
    const line = []; let more = gate();
    const put = (x) => { line.push(x); more.open(); };
    (async () => { for await (const s of sentences(this.text(words(signal)))) put({ s }); put({ end: true }); })().catch((error) => put({ error }));
    try {
      for (;;) {
        while (!line.length) { await more.opened; more = gate(); }
        const { s, end, error } = line.shift();
        if (this.stopped) return;
        if (error) throw error;
        if (end) break;
        const entry = { text: s, from: this.sent, to: this.sent };
        for await (const { pcm, samples } of call.speak(s, signal)) {
          this.mark('first sound');
          await this.out.opened;
          if (this.stopped) return;
          if (!this.said.includes(entry)) { this.said.push(entry); call.send({ type: 'says', reply: this.id, text: s }); }
          this.mark('sent'); this.begun.open();
          this.sent += samples; entry.to = this.sent;
          call.send({ type: 'audio', reply: this.id, pcm });
        }
      }
      await this.out.opened;
      if (this.stopped) return;
      if (this.request) call.handOver(this.request);
    } catch (e) {
      await this.out.opened;
      if (this.stopped) return;
      call.problem("I couldn't answer", e);
    }
    this.finished = true;
    call.send({ type: 'done', reply: this.id, samples: this.sent });
  }
}

/** What was said so far, and an answer to it, got ready in a pause that may turn out to be only a breath. */
class Early {
  constructor(call, pcm) {
    this.call = call; this.marks = {}; this.made = null; this.gone = false;
    this.text = this.read(pcm); this.reply = this.think();
  }
  async read(pcm) {
    const { call } = this;
    let text;
    try { text = (await call.hear(pcm)).trim(); } catch (e) { if (!this.gone) call.problem("I couldn't hear that", e); return ''; }
    if (this.gone) return '';
    this.marks.read = call.clock();
    // Stop works at once: in the pause, before the turn is even over, and with no model asked.
    if (saysStop(text)) { this.halted = true; call.stopNow(); }
    call.turns.hint(saysStop(text) || soundsFinished(text));
    return text;
  }
  async think() {
    const text = await this.text, { call } = this;
    if (this.gone || !text || saysStop(text) || (call.held && isNod(text))) return null;
    return (this.made = call.reply(call.messages({ role: 'user', content: text, ...(saysGoodbye(text) ? { bye: true } : {}) })));
  }
  stop() { this.gone = true; this.made?.stop(); }
}

/**
 * hear(Int16Array of 16 kHz sound) → text            think(messages, { signal, tools }) → { say } or { request } …
 * speak(text, signal) → { pcm, samples } … at 24 kHz  send(message to her window)     vad(512 samples) → 0 to 1
 * work(request, talk) → what came of it, or null       system() → the talker's instructions
 * onStop() ends the running job                        onBye() after her goodbye has been heard
 * onTalking(true or false) as they start and finish
 */
export class Call {
  constructor({ hear, think, speak, send, vad, work = null, system = () => '', onStop = () => {}, onBye = () => {}, onTalking = () => {}, clock = () => performance.now(), timed = () => {} }) {
    Object.assign(this, { hear, think, speak, send, vad, work, system, onStop, onBye, onTalking, clock, timed });
    this.turns = new TurnTaker(); this.history = []; this.current = null; this.early = null;
    this.before = []; this.audio = null; this.held = false; this.ended = false;
    this.notes = []; this.working = []; this.answering = 0; this.saying = false; this.stops = 0; this.shared = 0;
    this.lastVoice = this.active = clock();
  }

  // ---------- what comes in ----------

  /** 512 samples of the microphone. */
  onAudio(frame) {
    if (this.ended || frame.length !== FRAME) return;
    const event = this.turns.frame(this.vad(frame));
    if (this.audio) { this.audio.push(frame); if (this.audio.length > LONGEST) this.audio.shift(); }
    else { this.before.push(frame); if (this.before.length > BEFORE) this.before.shift(); }
    if (this.turns.run) this.lastVoice = this.clock();
    if (this.turns.state !== 'quiet' || this.answering || (this.current && !this.current.over)) this.active = this.clock();
    if (event) this[event]();
    this.tellNext();
  }

  /** How much of a reply they've heard. */
  onPlayed(reply, samples) {
    const r = this.current;
    if (!r || r.id !== reply || !Number.isFinite(samples)) return;
    r.played = Math.min(r.sent, Math.max(r.played, samples));
    if (r.bye && r.over) this.onBye();
  }

  /** Words that came another way: said with the wake word, before the call was up. */
  say(text) { this.answer({ text: Promise.resolve(text), reply: null, marks: {}, stop() {} }, this.clock()); }

  get idleFor() { return this.working.length ? 0 : this.clock() - this.active; }

  // ---------- what the person is doing (turns.mjs) ----------

  voice() {
    this.audio = this.before; this.before = [];
    this.onTalking(true);
    if (this.current && !this.current.over) this.hold();
  }
  blip() { this.audio = null; this.onTalking(false); this.go(); }
  pause() {
    const pcm = new Int16Array(this.audio.length * FRAME);
    this.audio.forEach((f, i) => pcm.set(f, i * FRAME));
    this.early = new Early(this, pcm);
  }
  resume() { this.early?.stop(); this.early = null; }
  end() {
    const early = this.early;
    this.early = this.audio = null;
    this.onTalking(false);
    this.answer(early, this.lastVoice);
  }

  async answer(early, ended) {
    this.answering++;
    try {
      const text = await early.text;
      if (this.ended) return early.stop();
      if (!text || (this.held && isNod(text))) { early.stop(); return this.go(); }
      let reply = await early.reply;
      if (this.ended) return early.stop();
      const bye = saysGoodbye(text), user = { role: 'user', content: text, ...(bye ? { bye } : {}) };
      if (saysStop(text)) { if (!early.halted) this.stopNow(); reply = this.reply('Okay.'); } else reply ??= this.reply(this.messages(user));
      this.settle(); this.held = false;
      this.history.push(user);
      this.current = reply; reply.bye = bye;
      this.send({ type: 'you', text });
      if (this.turns.state !== 'quiet') this.hold(); // talking again already
      reply.letOut();
      await reply.begun.opened;
      if (reply.marks.sent) this.timed(Object.fromEntries(Object.entries({ ...early.marks, ...reply.marks }).map(([k, t]) => [k, Math.round(t - ended)])));
      if (bye) { await reply.done; if (!reply.sent && !this.ended) this.onBye(); }
    } finally { this.answering--; }
  }

  hold() { this.held = true; this.send({ type: 'hold' }); }
  go() { if (this.held) { this.held = false; this.send({ type: 'go' }); } }

  /** The last reply is over, by itself or cut off: remember what was heard of it. */
  settle() {
    const r = this.current;
    this.current = null;
    if (!r) return;
    if (!r.over) { r.stop(); this.send({ type: 'drop', reply: r.id }); }
    const h = r.heard();
    if (h) this.history.push({ role: 'assistant', content: h });
  }

  /** Her voice and whatever she is working on, at once. */
  stopNow() {
    this.settle(); this.held = false;
    this.stops++; this.notes = [];
    this.onStop();
  }

  // ---------- the talker ----------

  reply(what, { tools = true } = {}) {
    const words = typeof what === 'string' ? async function* () { yield { say: what }; } : (signal) => this.think(what, { signal, tools });
    return new Reply(this, words);
  }

  messages(...more) {
    const now = this.current?.heard(), bye = more.some((m) => m.bye);
    return [
      { role: 'system', content: this.system() },
      ...this.history.slice(-REMEMBER),
      ...(now ? [{ role: 'assistant', content: now }] : []),
      ...(this.working.length ? [{ role: 'system', content: `You are still working on: ${this.working.join('; ')}. Don't hand that over again and don't guess how it went. Just answer what they say now.` }] : []),
      ...(bye ? [{ role: 'system', content: 'They are saying goodbye: answer with one short, warm goodbye and nothing else.' }] : []),
      ...more,
    ].map(({ role, content }) => ({ role, content }));
  }

  // ---------- the work, and other things she has to say ----------

  /** What was said since the last time this was asked, for the Emma who does the work. */
  talk() {
    const lines = this.history.slice(this.shared).filter((m) => m.role !== 'system').map((m) => `${m.role === 'user' ? 'They' : 'You'}: ${m.content}`);
    this.shared = this.history.length;
    return lines;
  }

  async handOver(request) {
    if (!this.work || this.ended) return;
    this.settleIfOver();
    const stops = this.stops;
    this.working.push(request);
    let came;
    try { came = await this.work(request, this.talk()); } catch (e) { came = `It failed: ${String(e?.message ?? e).slice(0, 200)}`; }
    this.working.splice(this.working.indexOf(request), 1);
    this.active = this.clock();
    if (came == null || stops !== this.stops) return; // stopped: nothing to tell
    this.tell(`The work is finished.\nRequest: ${request}\nWhat came of it: ${came}\nTell them now, in one to three short spoken sentences. Say plainly if it didn't work.`);
  }
  settleIfOver() { if (this.current?.over) this.settle(); }

  /** Something for her to say on her own, once nobody is talking. */
  tell(note) { if (!this.ended) this.notes.push(note); }

  tellNext() {
    if (!this.notes.length || this.turns.state !== 'quiet' || this.turns.quiet <= TELL_AFTER || this.early || this.answering || (this.current && !this.current.over)) return;
    const note = { role: 'system', content: this.notes.shift() };
    this.settle();
    this.current = this.reply(this.messages(note), { tools: false });
    this.history.push(note);
    this.current.letOut();
  }

  problem(what, e) { this.send({ type: 'problem', text: `${what}: ${String(e?.message ?? e).slice(0, 160)}` }); }

  close() {
    if (this.ended) return;
    this.early?.stop(); this.settle(); this.ended = true;
  }
}
