// Emma's quick mind in a fast call (call.mjs): the chat model with a short prompt, answering in a second or so. It has
// one tool, do_it, which only hands a request to the Emma who can act, with all her tools and safety rules (safety.mjs).
// It never acts itself: it starts on half-finished sentences.
import http from 'node:http';
import https from 'node:https';
import { DEFAULT_ONLY } from './openrouting.mjs';

const PATIENCE = 1000; // ms without a first word before the same question also goes out on a new line
const SILENCE = 6000; // ms an answer may pause halfway
const LINES = 3;
const URL_ = 'https://openrouter.ai/api/v1';

const DO_IT = { type: 'function', function: {
  name: 'do_it',
  description: "Do something on their computer or look something up: open or use apps, click, type, read the screen, files, the web, weather, news, reminders, lists, remembering things, or careful working out. It takes a while; you're told how it went.",
  parameters: { type: 'object', properties: { request: { type: 'string', description: 'The whole request in their words, with every detail they gave.' } }, required: ['request'] },
} };

/** What the talker is told: who she is, who they are, and how to talk. */
export function talkerPrompt({ name = 'Emma', user = '', facts = [], now = '', before = [] } = {}) {
  return `You are ${name}, ${user ? `${user}'s` : 'their'} companion who lives on their desktop. You're on a live voice call with them, and your words are spoken aloud.
Talk like a friendly person on the phone: one to three short sentences, plain words, no lists, no markdown, no emoji.
Small talk, opinions and everyday facts you are sure of: just answer.
You can use their computer and look things up, but only by calling do_it. For anything that needs the computer, the screen, files, live information, reminders, their notes, or careful working out: say a very short line such as "On it." or "Let me check." and call do_it in the same reply. Never say something is done before you've been told so, and never guess a result.
You can't approve anything for them. When a yes or no card is on the screen, they answer it there.
"…" at the end of something you said means they interrupted you there and heard no more.${now ? `\nNow: ${now}.` : ''}${facts.length ? `\nWhat you know about them:\n${facts.map((f) => `- ${f}`).join('\n')}` : ''}${before.length ? `\nHow your last conversation with them ended:\n${before.join('\n')}` : ''}`;
}

const sleep = (ms) => { let t; const p = new Promise((r) => { t = setTimeout(r, ms, 'late'); }); return { p, stop: () => clearTimeout(t) }; };
const cut = (s) => String(s ?? '').replace(/\s+/g, ' ').slice(0, 120);

/** creds() → the API key; model() → its id; only() → the one company that may answer ('' for any). */
export function createTalker({ creds, model, only = () => DEFAULT_ONLY, url = URL_, patience = PATIENCE, silence = SILENCE }) {
  const { request, Agent } = url.startsWith('https:') ? https : http;
  const agent = new Agent({ keepAlive: true, keepAliveMsecs: 20_000, maxFreeSockets: 4 });

  const open = async (path, { body, signal } = {}) => {
    const key = await creds();
    return new Promise((ok, no) => {
      const r = request(url + path, { agent, signal, method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) } }, ok);
      r.on('error', no); r.end(body);
    });
  };
  const textOf = async (res) => { let s = ''; res.setEncoding('utf8'); for await (const p of res) s += p; return s; };

  /** Keeps lines open, so that a first word doesn't wait for one: a dropped answer takes its line with it. */
  async function warm(lines = 2) {
    const one = async () => { try { const r = await open('/key'); await textOf(r); return r.statusCode; } catch (e) { return e.code ?? 'error'; } };
    return (await Promise.all(Array.from({ length: lines }, one))).at(-1);
  }

  // One line: put(delta) for every piece, then end(), or fail(the error).
  async function line(body, signal, { put, end, fail }) {
    try {
      const res = await open('/chat/completions', { body, signal });
      if (res.statusCode !== 200) throw new Error(`OpenRouter said ${res.statusCode}: ${cut(await textOf(res))}`);
      res.setEncoding('utf8');
      let rest = '';
      for await (const p of res) {
        const rows = (rest + p).split('\n'); rest = rows.pop();
        for (const row of rows) {
          if (!row.startsWith('data: {')) continue;
          const j = JSON.parse(row.slice(6));
          if (j.error) throw new Error(cut(j.error.message));
          const d = j.choices?.[0]?.delta;
          if (d?.content || d?.tool_calls) put(d);
        }
      }
      end();
    } catch (e) { fail(e); }
  }

  /** The pieces of whichever line speaks first. A dropped connection can hang for 20 seconds, so a quiet one gets company. */
  async function* pieces(body, signal) {
    const inbox = [], lines = [];
    let wake = () => {}, winner = null, failed = 0;
    const another = () => {
      const me = lines.length, ctl = new AbortController(), put = (x) => { inbox.push([me, x]); wake(); };
      lines.push(ctl);
      line(body, ctl.signal, { put: (d) => put({ d }), end: () => put({ end: true }), fail: (error) => put({ error }) });
    };
    const gone = () => { for (const l of lines) l.abort(); wake(); };
    signal?.addEventListener('abort', gone, { once: true });
    try {
      another();
      for (;;) {
        if (signal?.aborted) return;
        const more = winner == null && lines.length < LINES;
        if (!inbox.length) {
          const late = sleep(more ? patience : silence), news = new Promise((r) => { wake = r; });
          const what = await Promise.race([news, late.p]); late.stop();
          if (signal?.aborted) return;
          if (what === 'late' && !inbox.length) {
            if (more) { another(); continue; }
            throw new Error(winner == null ? 'the line went quiet' : 'the answer stopped halfway');
          }
          continue;
        }
        const [who, { d, end, error }] = inbox.shift();
        if (winner != null && winner !== who) continue;
        if (error) {
          failed++;
          if (winner == null && lines.length < LINES) { another(); continue; }
          if (winner == null && failed < lines.length) continue;
          throw error;
        }
        if (end) return;
        if (winner == null) { winner = who; lines.forEach((l, i) => { if (i !== who) l.abort(); }); }
        yield d;
      }
    } finally { signal?.removeEventListener('abort', gone); gone(); }
  }

  /** The answer as { say } pieces, then { request } if it's something to do. */
  async function* think(messages, { signal, tools = true } = {}) {
    const company = only();
    const body = JSON.stringify({ model: model(), messages, stream: true, max_tokens: 300, reasoning: { enabled: false },
      ...(company ? { provider: { only: [company], allow_fallbacks: false } } : {}), ...(tools ? { tools: [DO_IT] } : {}) });
    let said = false, called = false, args = '';
    for await (const d of pieces(body, signal)) {
      if (d.content) { said ||= !!d.content.trim(); yield { say: d.content }; }
      for (const c of d.tool_calls ?? []) {
        if (!called && !said) yield { say: 'On it. ' };
        called = true;
        if (!c.index) args += c.function?.arguments ?? '';
      }
    }
    if (!called || !tools || signal?.aborted) return;
    let request;
    try { ({ request } = JSON.parse(args)); } catch { /* cut off */ }
    if (typeof request !== 'string' || !request.trim()) request = messages.findLast((m) => m.role === 'user')?.content;
    if (request) yield { request };
  }

  return { think, warm, close: () => agent.destroy() };
}
