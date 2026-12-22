// Arabic replies: the font that draws them is bundled and declared once, by theme.js, which every page that shows
// text loads first (the overlay, the panel and the setup guide), with its licence and credit. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const WOFF = 'onboarding/fonts/readex-pro-arabic.woff2';
assert.ok(fs.statSync(new URL(WOFF, root)).size > 10_000, 'the Arabic font file is bundled');
assert.ok(fs.statSync(new URL('onboarding/fonts/OFL-ReadexPro.txt', root)).size > 1000, 'with its licence text');
assert.match(fs.readFileSync(new URL('../THIRD_PARTY_NOTICES.md', root), 'utf8'), /Readex Pro/, 'and its credit');

// One declaration for every page: theme.js makes the @font-face rules, and no page or stylesheet repeats them.
const themeSrc = read('roamies/theme.js');
const page = { window: {} };
vm.runInNewContext(themeSrc, page);
const theme = page.window.EmmaTheme;
{
  const css = theme.fontCss('fonts/');
  const face = (name) => new RegExp(`@font-face\\s*\\{[^}]*font-family:\\s*"${name}";[^}]*\\}`).exec(css)?.[0] ?? '';
  const letters = face('Roamies Arabic'), rtl = face('Roamies Arabic RTL');
  assert.ok(letters && rtl, 'theme.js declares both Arabic faces');
  assert.ok(letters.includes('fonts/readex-pro-arabic.woff2') && rtl.includes('fonts/readex-pro-arabic.woff2'), 'both load the bundled file');
  assert.ok(!/U\+0020/.test(letters), 'the letters face leaves the space to the Latin font');
  assert.ok(/U\+0020/.test(rtl) && /U\+0600-06FF/.test(rtl), 'the right-to-left face also takes the space');
  assert.match(themeSrc, /new URL\('\.\.\/onboarding\/fonts\/', src\)/, 'the files are found beside the setup guide, wherever the page is');
}
for (const file of ['desktop.html', 'panel/index.html', 'onboarding/index.html']) {
  const html = read(file);
  assert.match(html, /<head>[^]*<script src="[^"]*roamies\/theme\.js"><\/script>[^]*<\/head>/, `${file} loads the theme in its head`);
  assert.ok(html.indexOf('theme.js') < html.search(/<link rel="stylesheet"|<style>|<body>/), `${file}: before any style or script that uses it`);
  assert.ok(!/@font-face/.test(html), `${file} declares no font of its own`);
}
for (const file of ['onboarding/onboarding.css', 'panel/panel.css', 'roamies/ui.css']) assert.ok(!/@font-face/.test(read(file)), `${file} declares no font of its own`);
// Arabic letters come first in every stack (the face is limited to Arabic, so Latin falls through to the next font).
for (const k of ['head', 'body']) assert.match(theme.font[k], /^"Roamies Arabic", /, `the ${k} stack starts with the Arabic letters`);
assert.match(theme.font.mono, /^"Martian Mono", "Roamies Arabic"/, 'keys and code: the mono face, then the Arabic letters');
assert.equal(theme.vars['--head'], theme.font.head);

// Where the overlay draws or lays out text, Arabic gets the font: canvas stacks and the card / capsule / ask bar rules.
const js = (f) => read(`roamies/${f}`);
// The shared stacks reach the canvas callers from the same theme.
const win = { Roamie: {}, EmmaTheme: theme };
new Function('window', 'document', js('glass.js'))(win, { createElement: () => ({ getContext: () => ({}) }) });
assert.equal(win.Roamie.glass.FONT, theme.font.head);
assert.equal(win.Roamie.glass.BODY, theme.font.body);
assert.match(js('ink.js'), /const \{[^}]*\bFONT\b[^}]*\} = R\.glass;/);
assert.match(js('ink.js'), /BODY = `[^`]*\$\{FONT\}/);
assert.match(js('agent.js'), /const G = R\.glass/);
assert.match(js('agent.js'), /px \$\{G\.FONT\}`/);
for (const f of ['agent-panel.js', 'agent-home.js', 'ask-bar.js']) {
  assert.match(js(f), /font: [^;]*var\(--(?:body|head)\)/, `${f}: uses a shared stack, which has the Arabic letters`);
}
assert.match(js('notch.js'), /font: 500 15px\/22px var\(--head\)/);
// Right-to-left text puts the face that also draws the space first.
const core = { Roamie: {} };
vm.runInNewContext(js('core.js').match(/const RTL = [^\n]*\n\s*R\.rtl = [^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*R\.rtlFont = [^\n]*/)[0], { R: core.Roamie });
assert.equal(core.Roamie.rtlFont('مرحبا', `500 16px ${theme.font.head}`).startsWith('500 16px "Roamies Arabic RTL", "Roamies Arabic", Candara'), true, 'right-to-left canvas text puts the Arabic face with the space first');
assert.equal(core.Roamie.rtlFont('hello', `500 16px ${theme.font.head}`), `500 16px ${theme.font.head}`, 'other text keeps its font');
assert.match(js('agent.js'), /const rf = R\.rtlFont\(line\.s, fontFor\(0\)\)/, 'the bubble draws Arabic lines with it');
assert.match(js('agent-panel.js'), /\.rp-body :dir\(rtl\) \{ font-family: "Roamies Arabic RTL"/, 'the card too, per paragraph');
assert.match(js('notch.js'), /\.nc-line:dir\(rtl\) \{ font-family: "Roamies Arabic RTL"/, 'and the capsule, per line');
assert.match(js('ask-bar.js'), /ta\.dir = 'auto'/, 'typing Arabic runs right to left');

console.log('arabic tests: passed');
