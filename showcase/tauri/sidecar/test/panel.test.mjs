import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { parseHTML } from 'linkedom';

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8');
const { window, document } = parseHTML(read('../../../panel/index.html'));
const panelCss = read('../../../panel/panel.css');
assert.doesNotMatch(panelCss, /\.pane p[^{}]*\{[^}]*white-space:\s*nowrap/, 'release notes and descriptions must wrap');
// Fit all pages above Quit rather than just hiding the scrollbar on a short panel.
assert.match(panelCss, /\.side \{[^}]*overflow: clip/);
assert.match(panelCss, /\.nav \{[^}]*align-items: stretch; gap: 0/);
assert.match(panelCss, /\.nav > li \{[^}]*flex: 1 1 [^;]+; min-height: 0; box-sizing: content-box/);
assert.match(panelCss, /\.navi \{[^}]*height: 100%; min-height: 0/);
const $ = selector => document.querySelector(selector);
const noop = () => {};
window.Element.prototype.scrollIntoView = noop;
window.Element.prototype.getClientRects = () => [];
window.HTMLElement.prototype.focus = function () { document.activeElement = this; };
window.HTMLInputElement.prototype.setSelectionRange = function (start, end) {
  this.selectionStart = start;
  this.selectionEnd = end;
};
const timers = [];
vm.runInNewContext(read('../../../panel/panel.js'), {
  window, document, CSS: { escape: id => id.replaceAll(':', '\\:') }, navigator: { platform: 'MacIntel' },
  URLSearchParams, location: { search: '?many' }, addEventListener: noop,
  requestAnimationFrame: noop, matchMedia: () => ({ matches: true }),
  fetch: async () => ({ json: async () => ({ updates: [] }) }),
  getComputedStyle: () => ({ fontSize: '14px' }), setInterval: noop, clearTimeout: noop,
  setTimeout: (fn, delay) => timers.push({ fn, delay }),
});
const runTimer = delay => {
  const index = timers.findIndex(t => t.delay === delay);
  assert.notEqual(index, -1, `expected a ${delay}ms timer`);
  timers.splice(index, 1)[0].fn();
};
let state;
const deliver = window.__panel;
window.__panel = msg => {
  if (msg.kind === 'state') state = msg.state;
  deliver(msg);
};
runTimer(0);
const refresh = changes => deliver({ kind: 'state', state: { ...state, ...changes } });
const type = text => {
  const input = $('#question');
  input.focus();
  input.value = text;
  input.dispatchEvent(new window.Event('input'));
};
const submit = () => $('.ask-box').dispatchEvent(new window.Event('submit', { cancelable: true }));
const requests = () => timers.filter(t => t.delay === 150).length;
type('   ');
submit();
assert.equal(requests(), 0);
type('my draft');
const composing = $('#question');
composing.setSelectionRange(2, 5);
$('#activity').scrollTop = 53;
refresh({ busy: true });
assert.equal(document.activeElement, $('#question'));
assert.equal($('#question'), composing, 'live refresh keeps the composing input mounted');
assert.equal($('.ask-box button').disabled, true, 'controls still reflect the live state');
assert.equal($('#question').selectionStart, 2);
assert.equal($('#activity').scrollTop, 53);
submit();
assert.equal(requests(), 0);
refresh({ status: { state: 'off', text: 'Not signed in' }, model: null });
submit();
assert.equal($('.navi[aria-current]').dataset.page, 'model');
assert.equal(requests(), 0);
refresh();
$('#nav-home').click();
assert.equal($('#question').value, 'my draft');
submit();
submit();
assert.equal(requests(), 1);
type('next question');
runTimer(150);
assert.equal(state.recent[0].text, 'my draft');
assert.equal($('#question').value, 'next question');
submit();
deliver({ kind: 'asked', id: 2, error: 'Not sent' });
assert.equal($('#question').value, 'next question');
assert.equal($('#note').textContent, 'Not sent');
runTimer(150); // A late acknowledgement must not clear the draft after a failure.
assert.equal($('#question').value, 'next question');
submit();
runTimer(150);
assert.equal($('#question').value, '');
$('#nav-memory').click();
$('#tab-commits').click();
$('#pane-memory .page-body').scrollTop = 74;
refresh();
assert.equal($('#pane-memory .page-body').scrollTop, 74);
assert.equal(document.activeElement, $('#tab-commits'));
$('#nav-home').click();
$('#nav-memory').click();
assert.equal($('#tab-commits').getAttribute('aria-selected'), 'true');
Object.defineProperties(window.HTMLElement.prototype, {
  clientHeight: { configurable: true, get() { return 205; } },
  offsetTop: { configurable: true, get() {
    const prev = this.previousElementSibling;
    return this.tagName === 'LI' && prev ? prev.offsetTop + prev.offsetHeight : 0;
  } },
  offsetHeight: { configurable: true, get() { return this.textContent.includes('Drinks oat') ? 120 : 50; } },
});
$('#tab-facts').click();
assert.equal(document.querySelectorAll('#facts-box li').length, 2);
assert.equal($('#pane-memory .pfoot').previousElementSibling.className, 'page-body');
$('#pane-memory [data-k="facts:next"]').click();
assert.match($('#facts-box').textContent, /Works late/);
$('#pane-memory [data-k="facts:prev"]').click();
assert.match($('#facts-box').textContent, /Prefers short/);
const search = $('#find-facts');
search.focus();
Object.defineProperty($('#pane-memory .page-body'), 'clientHeight', { value: 110 });
refresh();
assert.equal($('#find-facts'), search);
assert.equal(document.querySelectorAll('#facts-box li').length, 1);
$('#nav-shortcuts').click();
const talk = $('[data-k="talk:control+option"]');
assert.equal(talk.getAttribute('aria-label'), 'Control+Option');
assert.equal(talk.querySelector('.cap').textContent, '⌃⌥');
refresh({ tab: 'connections' });
assert.equal($('.navi[aria-current]').dataset.page, 'abilities');
assert.equal($('#tab-connections').getAttribute('aria-selected'), 'true');

// Model pricing belongs in the accessible tooltip, not a second inline description.
$('#nav-speaking').click();
$('#tab-voice').click();
for (const [tts, key] of [['fish', 'fishmodel'], ['gemini', 'geminimodel']]) {
  refresh({ tts, geminiKey: true });
  const model = $(`[data-anim="${tts}-model"]`);
  const selected = model.querySelector(`[data-k^="${key}:"][aria-checked="true"]`);
  assert.match(selected.dataset.tip, /per 100 replies/);
  assert.equal(document.getElementById(selected.getAttribute('aria-describedby')).textContent, selected.dataset.tip);
  const choices = selected.closest('[role="radiogroup"]');
  assert.equal(choices.querySelector('.choice-hint'), null);
  assert.ok(choices.nextElementSibling.matches('.why'));
  assert.doesNotMatch(choices.nextElementSibling.textContent, /per 100 replies/);
}

// Sign-in, progress, update and notification text must stay in their own slots.
const pages = $('#compact-pages');
assert.equal(pages.options.length, document.querySelectorAll('.navi').length);
$('#nav-model').click();
assert.equal(pages.value, 'model');
pages.querySelector('option[value="home"]').selected = true;
pages.dispatchEvent(new window.Event('change'));
assert.equal($('.navi[aria-current]').dataset.page, 'home');
const modelArrow = $('#head-model svg');
const browserPrompt = 'Finish signing in to Claude in your browser…';
refresh({ loggingIn: 'anthropic', status: { state: 'busy', text: browserPrompt }, update: { result: { ok: false } } });
assert.equal($('#now').textContent, 'Use browser');
assert.equal($('#now').dataset.tip, browserPrompt);
assert.equal($('#head-update').textContent, 'Check again');
refresh({ loggingIn: 'anthropic', status: { state: 'busy', text: 'Downloading Claude Code… 100% (140 of 140 MB)' }, update: { installing: true, available: '1.2.3' } });
assert.equal($('#now').textContent, '↓ 100%');
assert.equal($('#head-update').textContent, 'Updating…');
assert.equal($('#head-model svg'), modelArrow);
assert.equal($('#title').textContent, 'Emma');
// The model's name and the update button keep to one line in the head; the status wraps on her picture instead of being cut.
assert.match(panelCss, /#model-name, #head-update span \{[^}]*white-space: nowrap/);
assert.match(panelCss, /#status-text \{[^}]*overflow-wrap: anywhere/);
assert.equal($('#now').closest('.portrait') !== null, true, 'the status sits on the portrait');
assert.match(panelCss, /\.arm \{[^}]*align-items: center/);
assert.match(panelCss, /#note \{[^}]*position: absolute/);
// The note lies over the page's own column, so it can never cover Quit in the side column.
assert.ok($('#note').closest('.main') && !$('#head-quit').closest('.main'));
deliver({ kind: 'note', text: 'Sign-in failed.', copy: true });
assert.equal($('#note').hidden, false);
$('#note [aria-label="Dismiss message"]').click();
assert.equal($('#note').hidden, true);

// The header switches providers in place, including while the Accounts tab is open.
$('#nav-model').click();
$('#tab-accounts').click();
const picker = $('#model-picker');
assert.deepEqual(Array.from(picker.querySelectorAll('optgroup'), g => g.label), ['Anthropic', 'Gemini']);
const gemini = picker.querySelector('option[value="gemini:gemini-4-neon"]');
refresh({ status: { state: 'busy', text: 'Thinking' } });
assert.equal(picker.querySelector('option[value="gemini:gemini-4-neon"]'), gemini);
picker.querySelector('option[selected]').selected = false;
gemini.selected = true;
picker.dispatchEvent(new window.Event('change'));
assert.equal($('#model-name').textContent, 'Gemini 4 Neon');
assert.equal($('#tab-accounts').getAttribute('aria-selected'), 'true');
$('#tab-default').click();
assert.equal($('select[data-k="model"]').value, 'gemini:gemini-4-neon');
for (const busy of [true, false]) {
  refresh({ busy });
  assert.equal(picker.disabled, busy);
  assert.equal($('select[data-k="model"]').disabled, busy);
}
refresh({ providers: state.providers.map(p => ({ ...p, on: false })), model: null });
assert.equal($('#head-model').hidden, true);
assert.equal($('#head-accounts').hidden, false);
$('#head-accounts').click();
assert.equal($('#tab-accounts').getAttribute('aria-selected'), 'true');

// Exercise the real receiver without starting the desktop sidecar or opening an account.
const handler = read('../sidekick.mjs').match(/function panelAsk\([\s\S]*?\n}/)[0];
const replies = [], queued = [];
const shell = {
  busy: false, queued: 0, loggingIn: null, onboarding: false, barAsk: null,
  send: m => replies.push(m.msg), ensureModel: () => true, whereNow: noop,
  enqueue: text => queued.push(text), openPanel: noop, frontSoon: null,
};
const ask = vm.runInNewContext(`(${handler})`, shell);
for (const text of [null, ' ', 'a'.repeat(2001)]) ask({ id: 1, text });
shell.busy = true;
ask({ id: 2, text: 'busy' });
shell.busy = false;
assert.equal(replies.length, 4);
assert.ok(replies.every(r => r.error));
ask({ id: 3, text: '  hello  ' });
assert.deepEqual(queued, ['hello']);
assert.deepEqual({ ...replies.at(-1) }, { kind: 'asked', id: 3, error: null });
// #286: the native list is a transient GTK window, not a click outside the panel.
const mainRs = read('../../src-tauri/src/main.rs'), linux = read('../../src-tauri/src/linux.rs');
const blur = mainRs.match(/WindowEvent::Focused\(false\) = e \{([\s\S]*?)hide_panel\(&app2, "blur"\)/)[1];
assert.match(blur, /panel_dropdown_open\(&app2\) \{\s*return;\s*\}\s*\*PANEL_BLURRED/);
assert.match(linux, /popup\.is_mapped\(\) && popup\.type_hint\(\) == gtk::gdk::WindowTypeHint::Combo && popup\.transient_for\(\)\.as_ref\(\) == Some\(&panel\)/);
console.log('panel: typed submission, drafts, navigation and live updates passed');

{
  const server = { id: 'box', label: 'Box', custom: true, on: true, models: ['org/a', 'glm-4.5-flash'] };
  const showServers = () => refresh({ providers: [], localServers: [server, { ...server, id: 'other', on: false }, { ...server, id: 'ollama', custom: false }] });
  $('#nav-model').click(); $('#tab-accounts').click(); showServers();
  assert.equal(document.querySelectorAll('[data-k^="addkey:models-"]').length, 1);
  $('[data-k="addkey:models-box"]').click();
  assert.equal($('#key-models-box').value, 'org/a, glm-4.5-flash');
  $('#key-models-box').value = '';
  showServers();
  assert.equal($('#key-models-box').value, '');
  $('[data-k="save:models-box"]').click();
  assert.ok(!$('#key-models-box'));
}

// Fast hands on the General page: off by default, each switch says what goes to TypeSafe, and the picture switch
// only shows once Fast hands is on.
{
  $('#nav-general').click();
  const row = (k) => $(`#pane-general [data-k="${k}"]`);
  const hint = (k) => $(`#lbl-${k} small`)?.textContent ?? '';
  refresh({ fast: null });
  assert.equal(row('fasthands'), null, 'no hands helper: nothing to switch on');
  refresh({ fast: { on: false, sight: false, key: false } });
  assert.equal(row('fasthands'), null, 'Fast hands has its own tab');
  $('#tab-fast').click();
  assert.equal(row('fasthands').getAttribute('aria-checked'), 'false');
  // What leaves this computer is said first, in its own card above the switches.
  const leaves = () => $('#fast-leaves').textContent;
  assert.match(leaves(), /What leaves this computer.*Nothing while Fast hands is off.*names of on-screen controls.*list items.*tab titles.*step.*TypeSafe/);
  assert.ok($('#fast-leaves').compareDocumentPosition(row('fasthands')) & 4, 'the callout comes before the switch');
  assert.equal(row('fastsight'), null, 'the picture switch waits for Fast hands');
  assert.match($('#pane-general').textContent, /TypeSafe key.*Needed for Fast hands/);
  assert.equal(row('addkey:typesafe').textContent, 'Add');
  assert.equal(row('typesafekey-remove'), null);
  refresh({ fast: { on: true, sight: false, key: true } });
  assert.equal(row('fasthands').getAttribute('aria-checked'), 'true');
  assert.equal(row('fastsight').getAttribute('aria-checked'), 'false');
  assert.doesNotMatch(leaves(), /Nothing while|picture/);
  refresh({ fast: { on: true, sight: true, key: true } });
  assert.match(leaves(), /picture of the window/);
  refresh({ fast: { on: true, sight: false, key: true } });
  assert.match(hint('fastsight'), /can’t place a step from the names.*TypeSafe.*picture of that window’s area of the screen.*anything on top of it/);
  assert.equal(row('addkey:typesafe').textContent, 'Change');
  assert.ok(row('typesafekey-remove'));
  row('addkey:typesafe').click();
  const field = $('#key-typesafe');
  assert.equal(field.type, 'password', 'the key is typed masked');
  assert.equal(field.closest('.keyform').hidden, false);
  $('#nav-home').click();
}
{
  const update = read('../sidekick.mjs').match(/async function setServerModels\([\s\S]*?\n}/)[0];
  const running = Promise.withResolvers(), agent = {}, server = { id: 'box', custom: true, models: ['old'] };
  const scope = {
    busy: true, running: running.promise, agent, agentStale: false, storedKeys: new Set(['local:box']),
    config: { provider: 'local', model: 'local/box/old' }, auth: {}, local: { status: new Map() },
    servers: () => [server], setAddedModels: () => ({ models: [] }), connectLocal: async () => ({ ok: false }),
    serverFor: () => server, parseLocalModelId: () => ({ rawId: 'old' }), getModel: noop,
    menu: noop, ensureModel: noop, saveConfig: noop, panelNote: noop, downNote: noop,
  };
  const saving = vm.runInNewContext(`(${update})`, scope)('box', '');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(scope.agent, agent);
  assert.equal(scope.config.model, 'local/box/old');
  scope.busy = false; running.resolve(); await saving;
  assert.equal(scope.agent, agent);
  assert.ok(scope.agentStale);
  assert.equal(scope.config.model, null);
}
