// Requests through OpenRouter go to one company, DeepInfra unless the setting names another: the option that says
// so, and that it really ends up in the request the AI package sends.
import assert from 'node:assert/strict';
import { Agent } from '@kenkaiiii/gg-agent';
import { DEFAULT_ONLY, onlyFrom, routeOptions } from '../openrouting.mjs';

assert.equal(DEFAULT_ONLY, 'deepinfra');
assert.equal(onlyFrom(undefined), 'deepinfra', 'nothing saved keeps to DeepInfra');
assert.equal(onlyFrom('fireworks'), 'fireworks');
assert.equal(onlyFrom(''), '', 'empty lets OpenRouter choose');
for (const bad of ['Deep Infra', 'a/b', '../x', 7, null, {}, 'x'.repeat(41)]) assert.equal(onlyFrom(bad), 'deepinfra', `a malformed setting keeps to DeepInfra: ${String(bad)}`);

assert.deepEqual(routeOptions('openrouter', 'deepinfra'), { providerOptions: { provider: { only: ['deepinfra'], allow_fallbacks: false } } });
assert.deepEqual(routeOptions('openrouter', ''), {}, 'no company named, nothing added');
for (const other of ['anthropic', 'openai', 'gemini', 'deepseek', 'local', undefined]) assert.deepEqual(routeOptions(other, 'deepinfra'), {}, `only OpenRouter requests are routed: ${other}`);

// The environment carries the setting to background agents.
const before = process.env.EMMA_OPENROUTER_ONLY;
process.env.EMMA_OPENROUTER_ONLY = 'together';
assert.deepEqual(routeOptions('openrouter').providerOptions.provider.only, ['together']);
delete process.env.EMMA_OPENROUTER_ONLY;
assert.deepEqual(routeOptions('openrouter').providerOptions.provider.only, ['deepinfra']);
if (before !== undefined) process.env.EMMA_OPENROUTER_ONLY = before;

// End to end: the request the package builds for OpenRouter names the one company, and goes to OpenRouter.
// The stand-in refusal also surfaces once more after the loop ends; it is the expected end of this request.
process.on('unhandledRejection', () => {});
const seen = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { seen.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null }); return new Response('{"error":{"message":"stop here"}}', { status: 401, headers: { 'content-type': 'application/json' } }); };
try {
  const agent = new Agent({ model: 'deepseek/deepseek-v4.1-flash', system: 's', tools: [], maxTurns: 1, provider: 'openrouter', resolveCredentials: async () => ({ apiKey: 'sk-or-synthetic' }), ...routeOptions('openrouter', 'deepinfra') });
  try { for await (const _ of agent.prompt('hi')) { /* the fake answer ends it */ } } catch { /* a refused key is the expected end */ }
} finally { globalThis.fetch = realFetch; }
const sent = seen.find((r) => r.body?.model);
assert.ok(sent, 'a request was built');
assert.equal(new URL(sent.url).host, 'openrouter.ai');
assert.deepEqual(sent.body.provider, { only: ['deepinfra'], allow_fallbacks: false }, 'the request names DeepInfra and no fallback');
console.log('openrouter routing tests: passed');
