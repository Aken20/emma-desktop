// Every error in the settings panel says what to do next (showcase/panel/panel.js): a connection that won't start,
// a What's new list that won't load, and a failed save whose message must not cover Quit. Run: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const { window, document } = parseHTML(read('../../../panel/index.html'));
const $ = (q) => document.querySelector(q);
const noop = () => {};
window.Element.prototype.scrollIntoView = noop;
window.Element.prototype.getClientRects = () => [];
window.HTMLElement.prototype.focus = function () { document.activeElement = this; };
const timers = [], sent = [];
// The list of changes fails to load the first time and loads the second.
let fetches = 0;
const fetch = async () => { if (++fetches === 1) throw new Error('offline'); return { json: async () => ({ updates: [{ version: '0.9.0', date: '2026-11-01', items: [{ kind: 'new', title: 'A new thing', text: 'It does a thing.' }] }] }) }; };
window.__TAURI__ = { core: { invoke: async (cmd, args) => { if (cmd === 'sidecar_send') sent.push(args.msg); return null; } } };
vm.runInNewContext(read('../../../panel/panel.js'), {
  window, document, CSS: { escape: (id) => id.replaceAll(':', '\\:') }, navigator: { platform: 'Win32' }, devicePixelRatio: 1,
  URLSearchParams, location: { search: '' }, addEventListener: noop, requestAnimationFrame: noop, matchMedia: () => ({ matches: true }),
  fetch, getComputedStyle: () => ({ fontSize: '15px' }), setInterval: noop, clearTimeout: noop, setTimeout: (fn, delay) => timers.push({ fn, delay }),
});
const settle = () => new Promise((r) => setImmediate(r));
const state = {
  version: '0.9.0', os: 'win', name: 'Emma', status: { state: 'ready', text: 'Ready' }, busy: false, canNew: true, model: null, providers: [], recent: [],
  facts: [], commitments: [], skills: [], jobs: [], look: 'classic', looks: [['classic', 'Emma']], size: 'default', sizes: [['default', 'Default']],
  update: { available: null, installing: false, checking: false, result: null }, replies: 'text', tts: 'fish',
  connections: [
    { name: 'everything', remote: false, where: 'npx -y @modelcontextprotocol/server-everything', enabled: true, state: 'error', toolCount: 0, error: 'spawn npx ENOENT' },
    { name: 'pytool', remote: false, where: 'uvx some-tool', enabled: true, state: 'error', toolCount: 0, error: 'spawn uvx ENOENT' },
    { name: 'faraway', remote: true, where: 'https://mcp.example.com/mcp', enabled: true, state: 'error', toolCount: 0, error: 'fetch failed' },
    { name: 'odd', remote: true, where: 'https://mcp.example.org/mcp', enabled: true, state: 'error', toolCount: 0, error: 'HTTP 500.' },
  ],
};
window.__panel({ kind: 'state', state });

// A connection that won't start: what it needs and what to do, in plain words; the raw error stays in the tooltip.
$('#nav-abilities').click();
$('#tab-connections').click();
const line = (name) => $(`#lbl-mcp-${name} small`);
assert.match(line('everything').textContent, /^Not working: it needs Node\.js, which I can't find on this computer\. Install Node\.js, then switch this off and on\.$/);
assert.doesNotMatch(line('everything').textContent, /ENOENT|spawn/, 'no raw system error as the message');
assert.match(line('everything').getAttribute('title'), /spawn npx ENOENT/, 'the raw error is kept for a report');
assert.match(line('pytool').textContent, /it needs uv,.*Install uv/);
assert.match(line('faraway').textContent, /couldn't reach it\. Check your internet, then switch this off and on\./);
assert.equal(line('odd').textContent, 'Not working: HTTP 500. Switch this off and on to try again.');
for (const name of ['everything', 'pytool', 'faraway', 'odd']) assert.ok($(`[data-k="mcp:sw:${name}"]`), `${name}: the switch the message points to is on its row`);

// What's new couldn't load: the page says so, and offers to try again and a place to read the changes meanwhile.
await settle();
$('#nav-whatsnew').click();
const pane = $('#pane-whatsnew');
assert.match(pane.textContent, /I couldn't load the list of changes\./);
assert.equal(pane.querySelector('[role="alert"]') !== null, true, 'said to screen readers too');
pane.querySelector('[data-k="news-web"]').click();
assert.deepEqual({ ...sent.at(-1) }, { type: 'open_link', url: 'https://github.com/Aken20/emma-desktop/releases' });
pane.querySelector('[data-k="news-retry"]').click();
assert.match(pane.textContent, /Loading the list of changes/);
await settle(); await settle();
assert.match(pane.textContent, /A new thing/, 'Try again loads the list');
assert.doesNotMatch(pane.textContent, /couldn't load/);

// A failed save: its message lies inside the page's column, so Quit (in the side column) stays reachable.
window.__panel({ kind: 'note', text: "That key didn't save. Try again.", bad: true, copy: true });
const note = $('#note');
assert.equal(note.hidden, false);
assert.ok(note.classList.contains('bad'));
assert.ok(note.closest('.main'), 'the note is in the page column');
assert.equal($('#head-quit').closest('.main'), null, 'Quit is not');
assert.ok(note.querySelector('[data-k="note-copy"]'), 'with Copy details as the way forward');
assert.match(read('../../../panel/panel.css'), /#note \{[^}]*position: absolute; inset: auto 12px 12px/, 'placed against its own column');

console.log('panel error tests: passed');
