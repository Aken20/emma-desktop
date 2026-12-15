// MCP connections with a fake client: the saved list, secrets kept out of the file, connecting, sign-in, tools,
// switching off, removing, and importing from GG Coder or Claude Desktop. Runs against a throwaway HOME. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'roamies-mcp-test-'));
process.env.HOME = TMP; process.env.USERPROFILE = TMP; delete process.env.ROAMIES_DATA_DIR;
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
const { SECRET_MARK, createMcp, importPaths, toConfig, whereOf } = await import('../mcp.mjs');
const { DIR, flushWrites } = await import('../store.mjs');

// A fake gg client: "notes" has two tools, "linear" needs sign-in until login, "broken" never connects.
const calls = [];
let signedIn = false;
const tool = (server, name, annotations) => ({ name: `mcp__${server}__${name}`, description: `${name} things`, rawInputSchema: { type: 'object' }, annotations, execute: async (args) => `ran ${name} ${JSON.stringify(args)}` });
const fake = {
  async connectAllDetailed(cfgs) {
    return cfgs.map((c) => {
      calls.push(['connect', c.name, c.env ?? null, c.headers ?? null]);
      if (c.name.startsWith('linear') && !signedIn) return { name: c.name, ok: false, toolCount: 0, tools: [], error: 'Requires login.', requiresAuth: true };
      if (c.name === 'broken') return { name: c.name, ok: false, toolCount: 0, tools: [], error: 'spawn ENOENT' };
      const tools = c.name === 'notes' ? [tool('notes', 'search_notes', { readOnlyHint: true }), tool('notes', 'delete_note', { destructiveHint: true })] : [tool(c.name, 'ping')];
      return { name: c.name, ok: true, toolCount: tools.length, tools };
    });
  },
  async probe(c) { calls.push(['probe', c.name]); return c.name === 'broken' ? { ok: false, toolCount: 0, error: 'spawn ENOENT' } : { ok: true, toolCount: 2 }; },
  async login(c, onUrl) { onUrl('https://linear.app/oauth?x=1'); signedIn = true; return { ok: true, toolCount: 1 }; },
  async disconnect(name) { calls.push(['disconnect', name]); },
};
const kept = new Map();
const secrets = { get: async (k) => kept.get(k) ?? null, set: async (k, v) => { kept.set(k, v); }, delete: async (k) => { kept.delete(k); } };
const ggFile = path.join(TMP, '.gg', 'mcp.json'), claudeFile = path.join(TMP, 'claude.json');
const mcp = createMcp({ secrets, manager: fake, paths: { gg: ggFile, 'claude-desktop': claudeFile } });

assert.deepEqual(mcp.status(), [], 'nothing saved yet');
assert.equal(mcp.liveText(), '');

// Adding: the key goes to the secret store, the file only says where it is.
await mcp.add({ name: 'notes', command: 'npx', args: ['-y', '@acme/notes-mcp'], secretEnv: { NOTES_TOKEN: 'tok-123456' } });
await flushWrites();
const saved = JSON.parse(fs.readFileSync(path.join(DIR, 'mcp.json'), 'utf8'));
assert.deepEqual(saved.mcpServers.notes, { command: 'npx', args: ['-y', '@acme/notes-mcp'], enabled: true, env: { NOTES_TOKEN: SECRET_MARK } });
assert.ok(!fs.readFileSync(path.join(DIR, 'mcp.json'), 'utf8').includes('tok-123456'), 'no secret in the file');
assert.deepEqual(calls.find((c) => c[0] === 'connect' && c[1] === 'notes')[2], { NOTES_TOKEN: 'tok-123456' }, 'the client gets the real key');
assert.deepEqual(mcp.status()[0], { name: 'notes', remote: false, where: 'npx -y @acme/notes-mcp', enabled: true, state: 'connected', toolCount: 2, error: null });
assert.equal(mcp.liveText(), '- notes: connected, 2 tools');

// Tools: names without the mcp__server__ prefix, with schema and hints; a query narrows them; calls reach the server.
const list = await mcp.tools('notes');
assert.deepEqual(list.map((t) => t.name), ['search_notes', 'delete_note']);
assert.deepEqual(list[0].annotations, { readOnlyHint: true });
assert.deepEqual((await mcp.tools('notes', 'search')).map((t) => t.name), ['search_notes']);
assert.equal(await (await mcp.tool('notes', 'search_notes')).execute({ q: 'x' }), 'ran search_notes {"q":"x"}');
await assert.rejects(mcp.tool('notes', 'nope'), /no tool called nope[^]*connection_tools/);
await assert.rejects(mcp.tools('ghost'), /No connection called ghost/);

// A remote one that needs sign-in: shown as such until login, which opens the browser and connects it.
await mcp.add({ name: 'linear', url: 'https://mcp.linear.app/mcp' });
assert.equal(mcp.status().find((s) => s.name === 'linear').state, 'needs-login');
assert.match(mcp.liveText(), /linear: needs sign-in/);
let opened = '';
await mcp.login('linear', (u) => { opened = u; });
assert.equal(opened, 'https://linear.app/oauth?x=1');
assert.equal(mcp.status().find((s) => s.name === 'linear').state, 'connected');
await assert.rejects(mcp.login('notes', () => {}), /runs on this computer/);

// Probing reports a failure without saving anything; unsafe servers are refused before anything runs.
assert.deepEqual(await mcp.probe({ name: 'broken', command: 'broken-mcp' }), { ok: false, toolCount: 0, error: 'spawn ENOENT', requiresAuth: false });
assert.equal(mcp.has('broken'), false);
await assert.rejects(mcp.probe({ name: 'evil', command: 'bash', args: ['-c', 'echo hi'] }), /can run anything/);
await assert.rejects(mcp.add({ name: 'bad name!', command: 'npx' }), /The name must be/);
assert.ok(!calls.some((c) => c[1] === 'evil'), 'never started');

// A key that's gone from the store: the server says what it needs instead of starting without it.
kept.clear();
const again = createMcp({ secrets, manager: fake, paths: { gg: ggFile, 'claude-desktop': claudeFile } });
await again.ready();
assert.equal(again.status().find((s) => s.name === 'notes').state, 'needs-key');
assert.match(again.liveText(), /notes: needs a key \(needs NOTES_TOKEN\)/);

// Off and on again; removing deletes its secrets and its entry.
await mcp.setEnabled('notes', false);
assert.equal(mcp.status().find((s) => s.name === 'notes').state, 'off');
assert.ok(calls.some((c) => c[0] === 'disconnect' && c[1] === 'notes'));
await mcp.add({ name: 'gh', url: 'https://api.example.com/mcp', secretHeaders: { Authorization: 'Bearer abc' } });
assert.equal(kept.size, 1);
assert.ok(await mcp.remove('gh'));
assert.equal(kept.size, 0, 'its secrets went too');
assert.equal(mcp.has('gh'), false);
assert.equal(await mcp.remove('gh'), false);

// Importing: what's in GG Coder's and Claude Desktop's lists (only files that exist).
assert.deepEqual(mcp.importable(), {});
fs.mkdirSync(path.dirname(ggFile), { recursive: true });
fs.writeFileSync(ggFile, JSON.stringify({ mcpServers: { github: { type: 'http', url: 'https://api.githubcopilot.com/mcp/', headers: { Authorization: 'Bearer x' } } } }));
fs.writeFileSync(claudeFile, JSON.stringify({ mcpServers: { files: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '~/Desktop'] }, 'bad name': { command: 'x' } } }));
const imp = mcp.importable();
assert.deepEqual(imp.gg.map((s) => [s.name, s.where, s.headers]), [['github', 'https://api.githubcopilot.com/mcp/', ['Authorization']]]);
assert.deepEqual(imp['claude-desktop'].map((s) => s.name), ['files'], 'names that would break tool names are left out');

// Helpers.
assert.deepEqual(toConfig('x', { type: 'sse', url: 'https://a.test/sse', enabled: false }), { name: 'x', url: 'https://a.test/sse', transport: 'sse', enabled: false });
assert.equal(whereOf({ command: 'uvx', args: ['mcp-server-time'] }), 'uvx mcp-server-time');
assert.match(importPaths({ home: '/Users/ken', platform: 'darwin' })['claude-desktop'].replaceAll('\\', '/'), /Library\/Application Support\/Claude\/claude_desktop_config\.json$/);
assert.equal(importPaths({ home: 'C:\\Users\\ken', platform: 'win32', env: { APPDATA: 'C:\\Users\\ken\\AppData\\Roaming' } })['claude-desktop'], path.join('C:\\Users\\ken\\AppData\\Roaming', 'Claude', 'claude_desktop_config.json'));
console.log('mcp ok');

// The chat's tools: adding always asks (even with Allow prompts skipped) and takes keys in masked asks; calls run
// read-only tools straight away and ask for the rest, destructive ones even with Allow prompts skipped.
{
  const { createMcpTools } = await import('../mcp.mjs');
  const { checkMcpCall, isYes } = await import('../safety.mjs');
  const asked = [];
  let answers = [];
  const ask = async (o) => { asked.push(o); return answers.shift() ?? null; };
  let skip = true;
  const m = createMcp({ secrets, manager: fake, paths: { gg: ggFile, 'claude-desktop': claudeFile } });
  const opened = [];
  const T = Object.fromEntries(createMcpTools({ mcp: m, ask, isYes, skipAllow: () => skip, openUrl: (u) => opened.push(u), userName: 'Ken', checkCall: checkMcpCall }).map((t) => [t.name, t]));
  assert.deepEqual(Object.keys(T), ['add_connection', 'remove_connection', 'connection_tools', 'use_connection']);

  // Said no: nothing is asked for, nothing saved.
  answers = [null];
  await assert.rejects(T.add_connection.execute({ name: 'notes2', command: 'npx', args: ['-y', '@acme/notes-mcp'], env_keys: ['NOTES_TOKEN'] }), /Ken said no/);
  assert.equal(asked.length, 1, 'asked even with Allow prompts skipped');
  assert.match(asked[0].placeholder, /^Connect notes2\? Run npx -y @acme\/notes-mcp$/);
  assert.equal(m.has('notes2'), false);

  // Yes, then the key in a masked ask: saved to the store, never in the reply.
  asked.length = 0; answers = ['yes', 'tok-999'];
  const out = await T.add_connection.execute({ name: 'notes', command: 'npx', args: ['-y', '@acme/notes-mcp'], env_keys: ['NOTES_TOKEN'] }).catch((e) => e.message);
  assert.match(out, /already a connection called notes/, 'names are unique');
  answers = ['yes', 'tok-999'];
  const added = await T.add_connection.execute({ name: 'notes3', command: 'npx', args: ['-y', '@acme/notes-mcp'], env_keys: ['NOTES_TOKEN'] });
  assert.match(added, /^Connected notes3: 1 tool\./);
  assert.equal(asked.at(-1).mask, true, 'the key is asked for masked');
  assert.match(asked.at(-1).prompt, /Paste the NOTES_TOKEN for notes3/);
  assert.ok(!added.includes('tok-999') && [...kept.values()].includes('tok-999'), 'kept in the store, not in the reply');

  // No key given: not added.
  answers = ['yes', ''];
  await assert.rejects(T.add_connection.execute({ name: 'notes4', command: 'npx', args: ['x'], env_keys: ['K'] }), /didn't give the K/);
  assert.equal(m.has('notes4'), false);

  // A server run on this computer is a command: not with commands switched off (a remote one is fine).
  const off = Object.fromEntries(createMcpTools({ mcp: m, ask, isYes, allowActions: () => false, userName: 'Ken', checkCall: checkMcpCall }).map((t) => [t.name, t]));
  await assert.rejects(off.add_connection.execute({ name: 'local1', command: 'npx', args: ['x'] }), /commands are switched off/);

  // Blocked ones never ask.
  asked.length = 0;
  await assert.rejects(T.add_connection.execute({ name: 'sh', command: 'sh', args: ['-c', 'echo'] }), /Blocked for safety/);
  assert.equal(asked.length, 0);

  // A server that needs sign-in: the browser opens straight after it's added.
  signedIn = false; answers = ['yes'];
  assert.match(await T.add_connection.execute({ name: 'linear2', url: 'https://mcp.linear.app/mcp' }), /^Connected linear2/);
  assert.deepEqual(opened, ['https://linear.app/oauth?x=1'], 'sign-in opened in the browser');

  // Import: lists first, then copies one, its header kept as a secret.
  const listed = await T.add_connection.execute({ import_from: 'gg' });
  assert.match(listed, /- github: https:\/\/api\.githubcopilot\.com\/mcp\/ \(keys: Authorization\)/);
  answers = ['yes'];
  assert.match(await T.add_connection.execute({ import_from: 'gg', name: 'github' }), /Connected github/);
  assert.ok(!fs.readFileSync(path.join(DIR, 'mcp.json'), 'utf8').includes('Bearer x'), 'the imported header is a secret');

  // Tools and calls.
  await m.add({ name: 'notes', command: 'npx', args: ['-y', '@acme/notes-mcp'] });
  assert.match(await T.connection_tools.execute({ server: 'notes' }), /- search_notes \[read-only\]: search_notes things\n {2}args: \{"type":"object"\}/);
  asked.length = 0;
  assert.equal(await T.use_connection.execute({ server: 'notes', tool: 'search_notes', args: '{"q":"a"}' }), 'ran search_notes {"q":"a"}');
  assert.equal(asked.length, 0, 'read-only: no ask');
  answers = [null];
  await assert.rejects(T.use_connection.execute({ server: 'notes', tool: 'delete_note', args: '{}' }), /Ken said no/);
  assert.equal(asked.length, 1, 'destructive: asked even with Allow prompts skipped');
  await assert.rejects(T.use_connection.execute({ server: 'notes', tool: 'search_notes', args: '[1]' }), /JSON object/);
  await assert.rejects(T.use_connection.execute({ server: 'notes', tool: 'search_notes', args: 'nope' }), /JSON object/);

  // Always allow for one connection: its ordinary tools run without the bubble, and another connection still asks.
  {
    asked.length = 0;
    const trusted = Object.fromEntries(createMcpTools({ mcp: m, ask, isYes, skipAllow: () => false, trusted: (s) => s === 'linear', userName: 'Ken', checkCall: checkMcpCall }).map((t) => [t.name, t]));
    assert.equal(await trusted.use_connection.execute({ server: 'linear', tool: 'ping', args: '{}' }), 'ran ping {}');
    assert.equal(asked.length, 0, 'trusted connection: no ask');
    answers = [null];
    await assert.rejects(trusted.use_connection.execute({ server: 'notes', tool: 'delete_note', args: '{}' }), /Ken said no/);
    assert.equal(asked.length, 1, 'the other connection still asks');
  }
  // Always allow never covers a tool that deletes, sends or pays: that one still asks.
  {
    asked.length = 0;
    const all = Object.fromEntries(createMcpTools({ mcp: m, ask, isYes, skipAllow: () => false, trusted: () => true, userName: 'Ken', checkCall: checkMcpCall }).map((t) => [t.name, t]));
    answers = [null];
    await assert.rejects(all.use_connection.execute({ server: 'notes', tool: 'delete_note', args: '{}' }), /Ken said no/);
    assert.equal(asked.length, 1, 'a destructive tool asks even on an always-allowed connection');
  }

  // Removing asks (skippable), then deletes.
  skip = false; answers = ['yes'];
  assert.equal(await T.remove_connection.execute({ name: 'notes3' }), 'Removed notes3.');
  assert.equal(m.has('notes3'), false);
  console.log('mcp tools ok');
}

// Gmail uses a private desktop client, never tool arguments or the credentials of a same-named remote server.
{
  const { createMcpTools } = await import('../mcp.mjs');
  const { checkMcpCall, isYes } = await import('../safety.mjs');
  const url = 'https://gmailmcp.googleapis.com/mcp/v1', scope = 'https://www.googleapis.com/auth/gmail.readonly';
  const clientId = 'test-id.apps.googleusercontent.com', clientSecret = 'private-test-value';
  const file = path.join(TMP, 'gmail.json'), values = new Map(), events = [], prompts = [], links = [], configs = [];
  let answers, fail, destination = 'https://accounts.google.com/o/oauth2/v2/auth?scope=other';
  const ask = async o => { prompts.push(o); return answers.shift(); };
  const openUrl = link => links.push(link);
  const abort = new AbortController();
  let duringLogin, duringConnect;
  const manager = {
    ...fake,
    async probe(c) {
      configs.push(c);
      if (c.url !== url) return { ok: true };
      return { ok: false, requiresAuth: fail !== 'probe', error: `${clientId} ${clientSecret}` };
    },
    async login(c, open) {
      configs.push(c); open(destination);
      await duringLogin?.();
      if (fail === 'abort') abort.abort();
      if (fail === 'login') throw new Error(`${clientSecret} ${clientId}`);
      return { ok: true };
    },
    async connectAllDetailed([c]) {
      configs.push(c);
      await duringConnect?.();
      if (fail === 'connect') return [{ ok: false, error: `${clientId} ${clientSecret}` }];
      return [{ ok: true, tools: [tool(c.name, 'search', { readOnlyHint: true })] }];
    },
  };
  const start = () => createMcp({ file, manager, log: (...args) => events.push(args), secrets: {
    get: async k => values.get(k), delete: async k => values.delete(k),
    set: async (k, v) => { values.set(k, v); if (fail === 'store') throw new Error(v); },
  } });
  const m = start();
  const add = createMcpTools({ mcp: m, ask, isYes, openUrl, checkCall: checkMcpCall, skipAllow: () => true })[0];
  const request = { name: 'mail', url };
  const clean = data => {
    const text = JSON.stringify(data);
    assert.ok(!text.includes(clientId) && !text.includes(clientSecret), 'no credentials outside the store and manager');
  };
  assert.deepEqual(Object.keys(add.parameters.shape).filter(k => /oauth|client/i.test(k)), []);
  for (const reply of [['no'], ['yes', null], ['yes', clientId, ''], ['yes', 'bad', clientSecret]]) {
    answers = reply;
    await assert.rejects(add.execute(request), /cancelled|Check the Google/);
    assert.equal(m.has('mail'), false);
    assert.equal(values.size, 0);
  }
  assert.equal(configs.length, 0);
  assert.ok(prompts[0].always && prompts[0].placeholder.includes('read-only'));
  assert.equal(links.length, 3, 'no setup page before consent');
  assert.ok(links.every(l => new URL(l).searchParams.get('clientType') === 'desktop'));
  assert.ok(prompts.every(o => o.always || o.mask));
  for (fail of ['probe', 'login', 'connect', 'store', 'redirect']) {
    if (fail === 'redirect') destination = 'https://accounts.google.com.example.test/auth';
    answers = ['yes', clientId, clientSecret];
    await assert.rejects(add.execute(request), e => { clean(e.message); return /Gmail/.test(e.message); });
    assert.ok(!m.has('mail'));
    assert.equal(values.size, 0);
  }
  assert.ok(!links.includes(destination));
  destination = 'https://accounts.google.com/o/oauth2/v2/auth?scope=other';
  fail = 'abort'; answers = ['yes', clientId, clientSecret];
  await assert.rejects(add.execute(request, { signal: abort.signal }), /cancelled/);
  assert.equal(m.has('mail'), false);
  assert.equal(values.size, 0);
  fail = ''; answers = ['yes', clientId, clientSecret];
  const result = await add.execute({ ...request, oauth: { clientSecret: 'ignored' }, header_keys: ['Authorization'] });
  assert.match(result, /Connected mail/);
  assert.equal(new URL(links.at(-1)).searchParams.get('scope'), scope);
  assert.equal(values.size, 1);
  for (const c of configs) {
    assert.equal(c.url, url);
    assert.deepEqual(c.oauth, { clientId, clientSecret, scope });
    assert.equal(c.headers, undefined);
  }
  const settings = () => fs.readFileSync(file, 'utf8');
  clean([settings(), events, result, prompts, m.liveText(), m.status()]);
  assert.equal(JSON.parse(settings()).mcpServers.mail.oauth.clientSecret, SECRET_MARK);
  const restored = start(); await restored.ready();
  assert.equal(restored.status()[0].state, 'connected');
  assert.equal((await restored.tools('mail'))[0].name, 'search');
  await restored.login('mail', openUrl);
  assert.equal(configs.at(-1).oauth.clientId, clientId);
  for (const phase of ['login', 'connect']) {
    const disable = () => restored.setEnabled('mail', false);
    if (phase === 'login') duringLogin = disable; else duringConnect = disable;
    await assert.rejects(restored.login('mail', openUrl), /sign-in failed/);
    assert.equal(restored.status()[0].state, 'off');
    await assert.rejects(restored.tool('mail', 'search'), /isn't connected/);
    await assert.rejects(restored.tools('mail'), /isn't connected/);
    duringLogin = duringConnect = undefined;
    await restored.setEnabled('mail', true);
  }
  fail = 'connect';
  const failed = start(); await failed.ready();
  assert.equal(failed.status()[0].state, 'needs-login');
  clean([events, failed.status(), failed.liveText()]);
  fail = ''; values.clear();
  const lost = start(), count = configs.length; await lost.ready();
  assert.equal(lost.status()[0].state, 'needs-login');
  assert.equal(configs.length, count, 'missing secrets never reach the manager');
  answers = ['yes', clientId, clientSecret];
  assert.ok((await lost.login('mail', openUrl, ask)).ok);
  const { getAppPaths } = await import('@kenkaiiii/gg-core');
  const { McpOAuthStore } = await import('@kenkaiiii/gg-engine');
  const authFile = getAppPaths().mcpAuthFile;
  assert.equal(path.resolve(authFile), path.resolve(TMP, '.gg', 'mcp-auth.json'));
  const session = `gmail.${JSON.parse(settings()).mcpServers.mail.oauth.session}`;
  fs.writeFileSync(authFile, JSON.stringify({ version: 1, servers: { [session]: { state: 'test' }, other: { state: 'keep' } } }));
  const clear = McpOAuthStore.prototype.clear;
  try {
    McpOAuthStore.prototype.clear = async () => {};
    await assert.rejects(lost.remove('mail'), /Could not remove Gmail credentials/);
    assert.ok(lost.has('mail'));
    assert.equal(values.size, 1);
  } finally { McpOAuthStore.prototype.clear = clear; }
  assert.ok(await lost.remove('mail'));
  assert.deepEqual(JSON.parse(fs.readFileSync(authFile, 'utf8')).servers, { other: { state: 'keep' } });
  assert.equal(values.size, 0);
  assert.equal(lost.has('mail'), false);
  clean([settings(), fs.readFileSync(file + '.bak', 'utf8')]);

  // A Gmail entry from a previous version can be repaired from the panel, with no change on cancellation.
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { mail: { url, enabled: true } } }));
  const old = start(), before = settings(); await old.ready();
  assert.equal(old.status()[0].state, 'needs-login');
  answers = ['no'];
  await assert.rejects(old.login('mail', openUrl, ask), /cancelled/);
  assert.equal(settings(), before);
  answers = ['yes', clientId, clientSecret];
  assert.ok((await old.login('mail', openUrl, ask)).ok);
  await old.remove('mail');
  for (const other of [url + '?other', url + '/extra', 'https://gmailmcp.googleapis.com.example.com/mcp/v1']) {
    const n = prompts.length; answers = ['yes'];
    await add.execute({ ...request, url: other });
    assert.equal(prompts.length, n + 1);
    assert.ok(!configs.at(-1).oauth && configs.at(-1).name === 'mail');
    await m.remove('mail');
  }
  assert.equal(values.size, 0);
  console.log('Gmail setup tests passed');
}
