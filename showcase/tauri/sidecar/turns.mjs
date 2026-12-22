// Whose turn is it? Turns "how likely someone is talking" (vad.mjs, every 32 ms) into what the person is doing in a
// fast call (call.mjs). frame() answers with one of these, or null:
//   voice   someone has begun to make sound (hold what's being said, but don't drop it yet)
//   blip    it was too short to be speech
//   pause   they went quiet: read what they said and start thinking, but say nothing yet
//   resume  they carried on: throw that away
//   end     their turn is over: answer
export const FRAME_MS = 32;
const START = 0.55, STAY = 0.35; // louder to begin than to go on, so that a trailing word isn't cut
const VOICE_MS = 64, SPEECH_MS = 200; // sound this long is voice; this much of it is speech
const PAUSE_MS = 224;
const END_MS = { unread: 700, finished: 480, unfinished: 1280 }; // the quiet that ends a turn, by how their words sound so far

export class TurnTaker {
  constructor() { this.clear(); }
  clear() { this.run = this.voiced = this.quiet = 0; this.state = 'quiet'; this.words = 'unread'; }

  /** What was said so far sounds finished or not; counts for this pause only. */
  hint(finished) { if (this.state === 'paused') this.words = finished ? 'finished' : 'unfinished'; }

  frame(p) {
    const loud = p >= (this.state === 'talking' ? STAY : START);
    this.run = loud ? this.run + FRAME_MS : 0;
    this.quiet = loud ? 0 : this.quiet + FRAME_MS;
    if (this.state === 'quiet') {
      if (this.run < VOICE_MS) return null;
      this.state = 'talking'; this.voiced = this.run;
      return 'voice';
    }
    if (this.state === 'talking') {
      if (loud) this.voiced += FRAME_MS;
      if (this.quiet < PAUSE_MS) return null;
      if (this.voiced < SPEECH_MS) { this.clear(); return 'blip'; }
      this.state = 'paused'; this.words = 'unread';
      return 'pause';
    }
    if (this.run >= VOICE_MS) { this.state = 'talking'; this.voiced += this.run; return 'resume'; }
    if (this.quiet >= END_MS[this.words]) { this.clear(); return 'end'; }
    return null;
  }
}

const set = (s) => new Set(s.split(' '));
const OPEN = set("and or but so because um uh er the a an to of with for in on at my your if that like about is are i i'm well");
const LEADS = set('if when since because although while after before once'); // "If I save money." wants its other half
const NODS = set('mm mhm mmhmm hmm hm uh huh uhhuh yeah yep yes ok okay right sure cool nice wow oh ah i see');
const words = (text) => String(text ?? '').toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)?/gu) ?? [];

/** Does it end like a whole sentence? A trailing "and", "um" or comma means more is coming. */
export function soundsFinished(text) {
  const w = words(text), end = String(text ?? '').trimEnd().at(-1);
  if (!w.length || !'.!?'.includes(end) || OPEN.has(w.at(-1))) return false;
  const lead = w.length > 1 && ['so', 'and', 'but', 'well'].includes(w[0]) ? w[1] : w[0];
  return !(LEADS.has(lead) && end === '.' && !text.includes(','));
}

/** Only a nod ("mm-hm", "yeah"): said over her, it means carry on. */
export const isNod = (text) => { const w = words(text); return w.length > 0 && w.length <= 4 && w.every((x) => NODS.has(x)); };

// "Stop", "wait, stop", "Emma, stop it please", "cancel that", "never mind": the whole of what they said, so that "stop the
// timer" and "don't stop" are still requests. Decided here, with no model asked: Stop must work at once.
const STOP = /^(?:(?:no|hey|ok|okay|please|wait|just|emma) )*(?:stop|cancel|abort|halt|never ?mind|forget it|leave it)(?: (?:it|that|this|now|please|everything|emma|talking|stop|right|there))*$/;
export const saysStop = (text) => STOP.test(words(text).join(' '));
