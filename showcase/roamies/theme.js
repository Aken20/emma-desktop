// Emma's look, in one place: "Her room". Plum from her kimono as the dark base, gold from her sash as the accent,
// cream for bubbles and cards. Every page loads this file first, in <head>: it writes the values below as CSS
// variables on <html> before anything paints and declares the bundled fonts, and the canvas code (glass.js) reads the
// same object. Change a colour, size, corner, shadow or timing here and nowhere else.
(() => {
  const color = {
    // Dark surfaces (windows): the settings panel and the setup guide.
    bg: '#1E1829', surface: '#2A2238', raised: '#372D49', hover: '#43375A', line: '#4D4163',
    text: '#FFF3E6', muted: '#CDBFDA',
    accent: '#EDC66C', accentHi: '#F6D88F', accentLo: '#D9AE4E', onAccent: '#2A1E08',
    warn: '#FFB3A8', pink: '#F4A9BC', glow: '#5A4674',
    // Cream surfaces (bubbles, cards, the capsule): solid, so what's behind them never fights their text.
    cream: '#FFF3E6', creamDeep: '#F3E2CF', creamLine: '#E1D5CE', ink: '#2B1F3A', inkMuted: '#5B4A70', inkFaint: '#6B5A7E',
    gold: '#B8862B', goldDeep: '#8A5A12', plum: '#7A3B52', bad: '#A3293D', white: '#FFFFFF',
  };
  // Charts and drawings on cream, in the order the draw tool names them (accent, sky, amber, lilac, coral, lime):
  // each reads against cream and against its neighbours.
  const data = [color.goldDeep, '#2F6FA8', '#B4531A', '#6A4BB5', color.bad, '#2E7D5B'];
  // Windows has Candara and Segoe UI; elsewhere the nearest friendly system face. Arabic letters come from the
  // bundled Readex Pro, first in every stack (its unicode-range keeps it to Arabic).
  const ARABIC = '"Roamies Arabic"';
  const font = {
    head: `${ARABIC}, Candara, "Segoe UI Variable Display", "Segoe UI", ui-rounded, "SF Pro Rounded", "Hiragino Maru Gothic ProN", Cantarell, Ubuntu, system-ui, sans-serif`,
    body: `${ARABIC}, "Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Cantarell, Ubuntu, "Noto Sans", sans-serif`,
    mono: `"Martian Mono", ${ARABIC}, Consolas, "Cascadia Mono", ui-monospace, Menlo, monospace`,
    arabic: ARABIC, arabicRtl: '"Roamies Arabic RTL"',
  };
  // Sizes in px. Body text is never under 14 in a window, 13 on the desktop.
  const size = { body: 15, small: 14, tiny: 13, head: 21, title: 40, say: 16, lead: 16, line: 1.45 };
  const space = 8;
  const radius = { card: 22, large: 28, control: 999, small: 10, tail: 6 };
  const shadow = {
    // [x, y, blur, rgba]: the CSS string and the canvas shadow are built from the same numbers.
    float: [[0, 16, 40, 'rgba(20,10,35,0.5)'], [0, 2, 6, 'rgba(20,10,35,0.3)']],
    soft: [[0, 6, 18, 'rgba(20,10,35,0.35)']],
  };
  const motion = { fast: 120, base: 200, slow: 320, shut: 150, ease: 'cubic-bezier(.2, .8, .2, 1)' };

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const rgba = (h, a) => `rgba(${hex(h).join(',')},${a})`;
  const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const vars = {};
  for (const [k, v] of Object.entries(color)) vars[`--${kebab(k)}`] = v;
  Object.assign(vars, {
    '--ink-line': rgba(color.ink, 0.14), '--ink-edge': rgba(color.ink, 0.45), '--scrim': rgba(color.bg, 0.85),
    '--head': font.head, '--body': font.body, '--mono': font.mono, '--body-rtl': `${font.arabicRtl}, ${font.body}`,
    '--fs': `${size.body}px`, '--fs-small': `${size.small}px`, '--fs-tiny': `${size.tiny}px`, '--fs-head': `${size.head}px`,
    '--fs-title': `${size.title}px`, '--fs-say': `${size.say}px`, '--fs-lead': `${size.lead}px`, '--lh': String(size.line),
    '--sp': `${space}px`,
    '--r': `${radius.card}px`, '--r-card': `${radius.card}px`, '--r-lg': `${radius.large}px`, '--r-ctl': `${radius.control}px`, '--r-sm': `${radius.small}px`, '--r-tail': `${radius.tail}px`,
    '--shadow': shadow.float.map(([x, y, b, c]) => `${x}px ${y}px ${b}px ${c}`).join(', '),
    '--shadow-soft': shadow.soft.map(([x, y, b, c]) => `${x}px ${y}px ${b}px ${c}`).join(', '),
    '--t-fast': `${motion.fast}ms`, '--t': `${motion.base}ms`, '--t-slow': `${motion.slow}ms`, '--shut': `${motion.shut}ms`, '--ease': motion.ease,
  });

  // The bundled fonts (SIL OFL 1.1, licences in onboarding/fonts/), declared here once for every page. Readex Pro
  // draws Arabic; its second face also takes the space and common punctuation, and goes first in right-to-left text
  // so Arabic words sit a natural distance apart. Martian Mono draws keys, commands and code.
  const ARABIC_RANGE = 'U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F, U+2010-2011, U+204F';
  const fontCss = (base) => `
@font-face { font-family: "Roamies Arabic"; src: url("${base}readex-pro-arabic.woff2") format("woff2"); font-weight: 160 700; font-display: swap; unicode-range: ${ARABIC_RANGE}; }
@font-face { font-family: "Roamies Arabic RTL"; src: url("${base}readex-pro-arabic.woff2") format("woff2"); font-weight: 160 700; font-display: swap; unicode-range: U+0020-0021, U+0028-0029, U+002C-002E, U+003A-003B, U+003F, U+00A0, ${ARABIC_RANGE}; }
@font-face { font-family: "Martian Mono"; src: url("${base}martian-mono.woff2") format("woff2"); font-weight: 100 800; font-stretch: 75% 112.5%; font-display: swap; }`;

  const theme = { color, data, font, size, space, radius, shadow, motion, vars, rgba, fontCss };
  (typeof window !== 'undefined' ? window : globalThis).EmmaTheme = theme;
  if (typeof document === 'undefined' || !document.documentElement) return;
  for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
  const src = document.currentScript?.src;
  if (typeof src === 'string' && src && document.head) {
    const style = document.createElement('style');
    style.id = 'emma-fonts';
    style.textContent = fontCss(new URL('../onboarding/fonts/', src).href);
    document.head.append(style);
  }
})();
