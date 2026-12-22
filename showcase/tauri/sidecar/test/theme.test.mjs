// The look has one source: showcase/roamies/theme.js. The pages read it as CSS variables, the canvas code through
// glass.js, and nothing else names a colour, a font or a corner of its own. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');

// ---- the theme itself, as a page gets it
const set = {}, added = [];
const document = {
  documentElement: { style: { setProperty: (k, v) => { set[k] = v; } } },
  currentScript: { src: 'https://app.test/roamies/theme.js' },
  head: { append: (n) => added.push(n) }, createElement: () => ({}),
};
const page = { window: {}, document, URL };
vm.runInNewContext(read('roamies/theme.js'), page);
const T = page.window.EmmaTheme;
assert.ok(T, 'theme.js makes window.EmmaTheme');
assert.deepEqual(set, { ...T.vars }, 'every value is written on <html> as a CSS variable, before anything paints');
assert.equal(added.length, 1, 'and the bundled fonts are declared, once');
assert.match(added[0].textContent, /url\("https:\/\/app\.test\/onboarding\/fonts\/readex-pro-arabic\.woff2"\)/, 'from the fonts folder, wherever the page is');

// The direction the owner approved ("Her room"): plum, gold, cream; 15 px body; 22 px corners; 8 px steps.
assert.equal(T.vars['--bg'], '#1E1829');
assert.equal(T.vars['--accent'], '#EDC66C');
assert.equal(T.vars['--cream'], '#FFF3E6');
assert.equal(T.vars['--ink'], '#2B1F3A');
assert.equal(T.vars['--fs'], '15px');
assert.equal(T.vars['--r'], '22px');
assert.equal(T.vars['--sp'], '8px');
assert.match(T.font.head, /Candara/);
assert.match(T.font.body, /"Segoe UI"/);
// Off Windows there is no Candara or Segoe UI: each stack ends in system faces, and no font is fetched from the web.
assert.match(T.font.head, /ui-rounded.*system-ui, sans-serif$/);
assert.match(T.font.body, /system-ui.*sans-serif$/);
assert.ok(!/https?:/.test(T.fontCss('fonts/')), 'the fonts are the bundled files');

// Text reads on its ground (WCAG contrast): body text 7:1 and over, quieter text and marks 4.5:1 and over.
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const C = T.color;
for (const [fg, bg, min, what] of [
  [C.text, C.bg, 7, 'text on the window'], [C.text, C.surface, 7, 'text on a card'], [C.text, C.raised, 7, 'text on a raised control'],
  [C.muted, C.bg, 4.5, 'quiet text on the window'], [C.muted, C.raised, 4.5, 'quiet text on a raised control'],
  [C.onAccent, C.accent, 7, 'text on gold'], [C.warn, C.bg, 4.5, 'a warning on the window'], [C.accent, C.bg, 4.5, 'gold on the window'],
  [C.ink, C.cream, 7, 'ink on cream'], [C.inkMuted, C.cream, 4.5, 'quiet ink on cream'], [C.inkFaint, C.cream, 4.5, 'faint ink on cream'],
  [C.goldDeep, C.cream, 4.5, 'gold words on cream'], [C.bad, C.cream, 4.5, 'an error on cream'], [C.plum, C.cream, 4.5, 'plum on cream'],
  [C.cream, C.ink, 7, 'cream on an ink button'],
]) assert.ok(contrast(fg, bg) >= min, `${what}: ${contrast(fg, bg).toFixed(1)} to 1, wanted ${min}`);
for (const c of T.data) assert.ok(contrast(c, C.cream) >= 3, `a chart colour reads on cream (${c})`);
assert.ok(T.size.small >= 14 && T.size.body >= 14, 'text in a window is 14 px and over');
assert.ok(T.size.tiny >= 13, 'and nothing is under 13');

// ---- the pages use it and nothing else
const CSS = ['roamies/ui.css', 'panel/panel.css', 'onboarding/onboarding.css'];
const OVERLAY = ['notch.js', 'ask-bar.js', 'agent-panel.js', 'agent-home.js', 'sidebar.js', 'ink.js'];
const declared = (src) => new Set([...src.matchAll(/(--[a-z][\w-]*)\s*:/g), ...src.matchAll(/@property\s+(--[\w-]+)/g), ...src.matchAll(/setProperty\(\s*[`'"](--[\w-]+)/g)].map((m) => m[1]));
// Besides the theme's, a file may use variables it sets itself, or that its page's script sets on an element (a slider's fill, a row's place).
const scripted = declared(read('panel/panel.js') + read('onboarding/onboarding.js'));
for (const file of [...CSS, 'desktop.html', ...OVERLAY.map((f) => `roamies/${f}`)]) {
  const src = read(file), own = new Set([...declared(src), ...(CSS.includes(file) ? scripted : [])]);
  for (const [, name] of src.matchAll(/var\((--[a-z][\w-]*)/g)) {
    assert.ok(name in T.vars || own.has(name), `${file}: ${name} is not a theme variable and is not set in this file`);
  }
  assert.ok(!/var\(--roam-/.test(src), `${file}: the old --roam-* variables are gone`);
}
for (const file of CSS) {
  const src = read(file).replace(/url\("data:[^"]*"\)/g, '').replace(/\/\*[^]*?\*\//g, '');
  // Colours come from the theme. (#000 is the opaque part of a mask, not a colour anyone sees.)
  const hexes = [...src.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0]).filter((h) => h !== '#000');
  assert.deepEqual(hexes, [], `${file} names no colour of its own`);
  for (const [, px] of src.matchAll(/font(?:-size)?:[^;{}]*?\b(\d+(?:\.\d+)?)px/g)) assert.ok(Number(px) >= 13, `${file}: ${px}px text is under 13`);
  assert.ok(!/font-family:\s*"|font:[^;]*"Martian|font:[^;]*Candara/.test(src), `${file} names no font of its own`);
}
// The settings panel and the setup guide share one set of controls.
for (const file of ['panel/index.html', 'onboarding/index.html']) {
  const html = read(file);
  assert.ok(html.indexOf('roamies/theme.js') < html.indexOf('roamies/ui.css') && html.indexOf('roamies/ui.css') < html.search(/href="(panel|onboarding)\.css"/), `${file}: theme, then the shared controls, then its own layout`);
}
const ui = read('roamies/ui.css');
for (const control of ['.btn', '.switch', '.field', 'select', '.chord, .tab']) assert.ok(ui.includes(`\n${control} {`), `ui.css styles ${control}`);
for (const file of ['panel/panel.css', 'onboarding/onboarding.css']) {
  assert.ok(!/^\.(btn|switch|field|link)(\.[\w-]+)* \{/m.test(read(file)), `${file} does not restyle the shared controls from scratch`);
}

// ---- the canvas code draws with the same values
const win = { Roamie: {}, EmmaTheme: T, matchMedia: () => ({ matches: false }) };
new Function('window', 'document', read('roamies/glass.js'))(win, { createElement: () => ({ getContext: () => ({}) }) });
const G = win.Roamie.glass;
assert.equal(G.GLASS, C.cream, 'a drawn surface is the same cream as a DOM one');
assert.equal(G.TEXT, C.ink);
assert.equal(G.DIM, C.inkMuted);
assert.equal(G.ACC, C.gold);
assert.equal(G.LIT, C.accent, 'lines drawn straight on the desktop use the bright gold');
assert.equal(G.RADIUS, T.radius.card);
assert.deepEqual([...G.DATA], [...T.data]);
// The old characters keep their own light, apart from the surfaces' palette.
assert.equal(G.LED.ACC, '#78ffe2');
assert.match(read('roamies/10-dither.js'), /g = drawn\(look\)\?\.hands \?\? Roamie\.glass\.LED;/);
const glassSrc = read('roamies/glass.js').replace(/const LED = \{[^}]*\};/, '');
assert.deepEqual(glassSrc.match(/#[0-9a-fA-F]{6}\b/g) ?? [], [], 'glass.js names no colour of its own');

console.log('theme tests: passed');
