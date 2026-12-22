// Emma herself, the look "remi" (showcase/roamies/remi.js): which picture a state shows, that every picture ships
// and the set stays small, that the blob still stands in on an LED grid, that nobody's saved look changes under
// them, and that her model file is never in the repository. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const R = { classic: { body: (k, ...a) => k.put('blob', ...a), cursor: (k, ...a) => k.put('blob-cursor', ...a) } };
new Function('window', read('roamies/remi.js'))({ Roamie: R });
const { pose, EXPRESSIONS, url } = R.remi;

// ---- the state the kit hands a look → the picture
const key = (st) => pose(st).key;
assert.equal(key({}), 'neutral-open', 'at rest');
assert.equal(key({ open: 0 }), 'neutral-closed', 'a blink');
assert.equal(key({ open: 0.8 }), 'neutral-open');
assert.equal(key({ happy: 1 }), 'happy-open');
assert.equal(key({ happy: 1, open: 0.1 }), 'happy-closed');
assert.equal(key({ sleepy: 1 }), 'relaxed-closed', 'asleep: eyes shut');
assert.equal(key({ dizzy: 1 }), 'surprised-open');
assert.equal(key({ mouth: 'frown' }), 'sad-open');
assert.equal(key({ brow: 'angry', mouth: 'frown' }), 'angry-open');
// The kit's little acts, and the feeling in her voice (which wins: it's what she is saying).
assert.equal(key({ act: 'wave' }), 'happy-open');
assert.equal(key({ act: 'upset' }), 'sad-open');
assert.equal(key({ act: 'remind' }), 'surprised-open');
assert.equal(key({ act: 'hype', feel: 'sad' }), 'sad-open');
for (const [feel, expr] of [['joy', 'happy'], ['laugh', 'happy'], ['warm', 'relaxed'], ['cry', 'sad'], ['shout', 'angry'], ['scared', 'surprised'], ['curious', 'neutral']]) assert.equal(pose({ feel }).expr, expr, feel);
// Her mouth: from her voice when there is one, else from the letters as they arrive.
assert.equal(key({ mode: 'talk', voice: 0.6 }), 'neutral-speaking');
assert.equal(key({ mode: 'talk', voice: 0.05 }), 'neutral-open', 'between words her mouth is shut');
assert.equal(key({ mode: 'talk', voice: 0.05, mouth: 'talk1' }), 'neutral-open', 'the voice decides while it plays');
assert.equal(key({ mode: 'talk', voice: null, mouth: 'talk2' }), 'neutral-speaking', 'no voice: the letters do');
assert.equal(key({ mode: 'talk', voice: 0.9, feel: 'joy' }), 'happy-speaking');
assert.equal(key({ mode: 'talk', voice: 0.9, feel: 'sad', open: 0 }), 'sad-speaking', 'speaking wins over a blink');
assert.equal(key({ mode: 'think' }), 'neutral-open');
assert.equal(key(undefined), 'neutral-open');
assert.deepEqual([...EXPRESSIONS], ['neutral', 'happy', 'sad', 'angry', 'relaxed', 'surprised']);

// ---- every picture a state can ask for ships, as WebP, and the whole set is small
const dir = fileURLToPath(new URL('roamies/emma/', root));
const files = fs.readdirSync(dir);
for (const e of EXPRESSIONS) for (const v of ['open', 'closed', 'speaking']) for (const kind of ['bust', 'face']) assert.ok(files.includes(`${kind}-${e}-${v}.webp`), `${kind}-${e}-${v}.webp ships`);
for (const e of EXPRESSIONS) for (const v of ['open', 'closed']) assert.ok(files.includes(`hero-${e}-${v}.webp`), `hero-${e}-${v}.webp ships (the large portrait)`);
assert.ok(files.every((f) => f.endsWith('.webp')), 'pictures only, all WebP');
const bytes = files.reduce((n, f) => n + fs.statSync(path.join(dir, f)).size, 0);
assert.ok(bytes < 700 * 1024, `the shipped pictures are ${Math.round(bytes / 1024)} KB, under 700`);
for (const f of files) { const b = fs.readFileSync(path.join(dir, f)); assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', `${f} is a WebP file`); }
assert.equal(url('face', 'neutral-open'), 'roamies/emma/face-neutral-open.webp');
// The pages that draw her load the look after the characters it stands beside, and build.sh ships the folder.
for (const page of ['desktop.html', 'panel/index.html', 'onboarding/index.html']) assert.match(read(page), /roamies\/people\.js"><\/script>\s*<script src="[^"]*roamies\/remi\.js">/, `${page} loads remi.js`);
assert.match(read('tauri/build.sh'), /cp -R \.\.\/roamies /, 'the roamies folder (her pictures in it) is copied into the app');

// ---- a look like the others: draws on a canvas, and on an LED grid the blob stands in
const look = R.people.remi;
assert.equal(typeof look.body, 'function'); assert.equal(typeof look.cursor, 'function');
{
  const led = []; look.body({ put: (...a) => led.push(a), L: 4, th: () => 0.5 }, 10, 10, 6, {}); look.cursor({ put: (...a) => led.push(a), L: 4, th: () => 0.5 }, 10, 10, 8, 8, {});
  assert.deepEqual(led.map((a) => a[0]), ['blob', 'blob-cursor'], 'no picture on an LED grid: the blob draws');
  // With no pictures yet (or none at all, as here) the disc is drawn with a small face, never left empty.
  const ops = [];
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : (...a) => { ops.push(k); }), set: (t, k, v) => { t[k] = v; return true; } });
  look.body({ ctx }, 50, 50, 44, { t: 1 });
  assert.ok(ops.filter((k) => k === 'fill').length >= 4 && ops.includes('stroke') && !ops.includes('drawImage'));
}
// Her hands are her own colours, and the kit shows no LED icon over her head (her face says it).
assert.equal(look.icons, false);
assert.match(read('roamies/10-dither.js'), /drawn\(look\)\?\.hands \?\? Roamie\.glass\.LED/);
assert.match(read('roamies/10-dither.js'), /drawn\(look\)\?\.icons !== false/);

// ---- nobody's character changes under them
const side = read('tauri/sidecar/sidekick.mjs');
assert.match(side, /size: 'default', look: 'remi',/, 'a new install starts with Emma herself');
const savedLook = new Function('DEFAULTS', `${side.match(/const savedLook = [^\n]*/)[0]}; return savedLook;`)({ look: 'remi' });
assert.equal(savedLook(null), 'remi', 'nothing saved: a new install');
assert.equal(savedLook({ look: 'classic' }), 'classic', 'a saved blob stays the blob');
assert.equal(savedLook({ onboarded: true }), 'classic', 'a config from before looks were saved had the blob');
assert.equal(savedLook({ look: '' }), 'classic');
assert.equal(savedLook({ look: 'sarah' }), 'sarah');
assert.match(side, /config = \{ \.\.\.DEFAULTS, \.\.\.saved, look: savedLook\(saved\) \};/);
// Whoever kept the blob is still talking to Emma; only its label in the pickers is Blob.
assert.match(side, /const LOOK_NAMES = \{ classic: 'Emma' \};/);
assert.match(read('roamies/host.js'), /const NAMES = \{ remi: 'Emma', classic: 'Emma',/);
// Her persona is this look's alone.
const style = new Function(`return ${side.match(/const LOOK_STYLE = (\{[^}]*\})/)[1]}`)();
assert.match(style.remi, /warm, curious, playful and emotionally attentive/);
assert.match(style.remi, /Never corporate/);
assert.doesNotMatch(style.remi, /village|Remi/, 'adapted to this app: no private details, and her name here is Emma');
assert.equal(style.classic, 'warm, funny, a little cheeky.', 'the other looks keep theirs');

// ---- her model is the owner's: it is never in the repository
const repo = fileURLToPath(new URL('../', root));
const tracked = spawnSync('git', ['ls-files', '-z', '--', '*.vrm', '*.VRM', '*.glb', '*.gltf'], { cwd: repo, encoding: 'utf8' });
if (tracked.status === 0) assert.equal(tracked.stdout, '', 'no model file is tracked by git');
const skip = new Set(['node_modules', 'target', '.git', '.design', '.lavish']);
const models = [];
(function walk(d, depth = 0) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!skip.has(e.name) && depth < 8) walk(path.join(d, e.name), depth + 1); }
    else if (/\.vrm$/i.test(e.name)) models.push(path.join(d, e.name));
  }
})(repo);
assert.deepEqual(models, [], 'no .vrm file anywhere in the project folder');
assert.match(fs.readFileSync(path.join(repo, '.gitignore'), 'utf8'), /^\*\.vrm$/m, 'and .gitignore refuses one');

console.log('remi tests: passed');
