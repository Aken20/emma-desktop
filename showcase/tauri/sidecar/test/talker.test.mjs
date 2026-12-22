// The quick talker's line to the model, against a stand-in server on this computer. Run: npm test
import assert from 'node:assert/strict';
import http from 'node:http';
import { createTalker, talkerPrompt } from '../talker.mjs';

const ASK = [{ role: 'system', content: 's' }, { role: 'user', content: 'Tea or coffee?' }];
// plan, call by call: 'hang', 'fail', 'stall' (one word, then nothing), an answer, or a list of raw deltas.
async function rig(...plan) {
  const seen = [];
  const server = http.createServer((req, res) => {
    let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
      if (req.method === 'GET') return res.end('{}');
      const what = plan[Math.min(seen.length, plan.length - 1)];
      const me = { body: JSON.parse(b), key: req.headers.authorization, closed: false };
      seen.push(me); res.on('close', () => { me.closed = true; });
      if (what === 'hang') return;
      if (what === 'fail') { res.statusCode = 503; return res.end('{"error":{"message":"no"}}'); }
      const deltas = Array.isArray(what) ? what : (what === 'stall' ? ['Well '] : what.split(' ')).map((content) => ({ content }));
      for (const delta of deltas) res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
      if (what !== 'stall') res.end('data: [DONE]\n\n');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const talker = createTalker({ creds: async () => 'not-a-key', model: () => 'some/model', url: `http://127.0.0.1:${server.address().port}`, patience: 150, silence: 300 });
  return { seen, talker, async all(opts) { const out = []; for await (const x of talker.think(ASK, opts)) out.push(x); return out; }, async words() { return (await this.all()).map((x) => x.say ?? '').join(''); }, end() { talker.close(); server.closeAllConnections(); server.close(); } };
}

{ const r = await rig('Tea.'); assert.equal(await r.words(), 'Tea.'); assert.equal(r.seen.length, 1, 'a quick answer uses one line');
  const { body, key } = r.seen[0];
  assert.deepEqual([body.model, body.provider, body.reasoning, key], ['some/model', { only: ['deepinfra'], allow_fallbacks: false }, { enabled: false }, 'Bearer not-a-key']);
  assert.deepEqual(body.tools.map((t) => t.function.name), ['do_it'], 'its only tool hands work over'); r.end(); }
{ const r = await rig('hang', 'Tea.'), t = performance.now(); assert.equal(await r.words(), 'Tea.'); assert.equal(r.seen.length, 2, 'a line that says nothing is overtaken'); assert.ok(performance.now() - t < 1000); r.end(); }
{ const r = await rig('fail', 'Tea.'); assert.equal(await r.words(), 'Tea.', 'a refusal is tried again'); r.end(); }
{ const r = await rig('fail'); await assert.rejects(r.words(), /503/); assert.equal(r.seen.length, 3, 'but not for ever'); r.end(); }
{ const r = await rig('stall', 'Tea.'); await assert.rejects(r.words(), /stopped halfway/); assert.equal(r.seen.length, 1, 'an answer that dies halfway is not said twice'); r.end(); }
{ const r = await rig('hang'), ctl = new AbortController(), p = r.all({ signal: ctl.signal }); await new Promise((ok) => setTimeout(ok, 230)); ctl.abort(); assert.deepEqual(await p, []);
  const n = r.seen.length; await new Promise((ok) => setTimeout(ok, 300)); assert.equal(r.seen.length, n, 'dropping an answer drops every line'); assert.ok(r.seen.every((s) => s.closed)); r.end(); }

const call = (...parts) => parts.map((a, i) => ({ tool_calls: [{ index: 0, function: { ...(i ? {} : { name: 'do_it' }), arguments: a } }] }));
{ const r = await rig([{ content: 'On it.' }, ...call('{"request":"Open ', 'Calculator"}')]); assert.deepEqual(await r.all(), [{ say: 'On it.' }, { request: 'Open Calculator' }]); r.end(); }
{ const r = await rig(call('{"requ')); assert.deepEqual(await r.all(), [{ say: 'On it. ' }, { request: 'Tea or coffee?' }], 'a broken hand-over uses their own words, and is never silent'); r.end(); }
{ const r = await rig([{ content: 'Done.' }, ...call('{"request":"Delete it"}')]); assert.deepEqual(await r.all({ tools: false }), [{ say: 'Done.' }], 'telling a result can not start new work'); assert.equal(r.seen[0].body.tools, undefined); r.end(); }

const p = talkerPrompt({ name: 'Emma', user: 'Sam', facts: ['Likes jazz'], now: 'Tuesday 14:00', before: ['They: Bye.'] });
for (const s of ["You are Emma, Sam's companion", '- Likes jazz', 'Tuesday 14:00', 'They: Bye.', "can't approve anything"]) assert.ok(p.includes(s), s);
console.log('talker: ok');
