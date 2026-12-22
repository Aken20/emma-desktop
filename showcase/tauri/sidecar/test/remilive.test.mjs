// Emma live on the desktop (showcase/roamies/remi-live.js): she is drawn from the owner's model only when the shell
// hands it over, at 30 frames a second at most and only when asked, and every failure (no shell, no file, no WebGL,
// a lost context) ends in the still pictures. Also: the shell's hand-off is one file and nothing else. Run: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../', import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), 'utf8');
const src = read('roamies/remi-live.js');
const tick = () => new Promise((r) => setImmediate(r));

// A stand-in for three.js and three-vrm that records what is asked of it.
function fakeVRM({ noWebGL = false } = {}) {
  const log = { renders: 0, updates: [], sizes: [], disposed: 0, values: {}, bones: {}, parsed: 0 };
  const vec = () => ({ x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); }, copy(o) { Object.assign(this, { x: o.x, y: o.y, z: o.z }); return this; }, clone() { return { ...this }; } });
  const bone = (n) => (log.bones[n] ??= { rotation: { x: 0, y: 0, z: 0 } });
  const vrm = {
    humanoid: { resetNormalizedPose() {}, getNormalizedBoneNode: bone, getRawBoneNode: (n) => ({ getWorldPosition(v) { v.y = n === 'head' ? 1.4 : 1.3; } }) },
    scene: { rotation: {}, traverse() {}, updateMatrixWorld() {} }, springBoneManager: { reset() {} }, lookAt: {},
    expressionManager: { getValue: (n) => log.values[n] ?? 0, setValue: (n, v) => { log.values[n] = v; } },
    update: (dt) => log.updates.push(dt),
  };
  const V = {
    SRGBColorSpace: 'srgb',
    WebGLRenderer: class { constructor({ canvas }) { if (noWebGL) throw new Error('Error creating WebGL context.'); this.domElement = canvas; } setClearColor() {} setPixelRatio() {} setSize(w) { log.sizes.push(w); } render() { log.renders++; } async compileAsync() { log.compiled = (log.compiled ?? 0) + 1; } dispose() { log.disposed++; } },
    Scene: class { add() {} }, PerspectiveCamera: class { constructor(fov) { this.fov = fov; this.position = vec(); } lookAt() {} },
    AmbientLight: class {}, DirectionalLight: class { constructor() { this.position = vec(); } }, Vector3: class { constructor() { Object.assign(this, vec()); } }, Object3D: class { constructor() { this.position = vec(); } },
    GLTFLoader: class { register() {} parse(buf, base, ok) { log.parsed = buf.byteLength; ok({ userData: { vrm } }); } },
    VRMLoaderPlugin: class {}, VRMUtils: { combineSkeletons() {} },
  };
  return { V, log };
}
function page({ invoke, V = null, hidden = false, store = {}, now = Date.now } = {}) {
  const localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } };
  const calls = [], canvases = [];
  const document = { hidden, currentScript: { src: 'https://app.test/roamies/remi-live.js' }, head: { append() {} },
    createElement: (tag) => { const el = { tag, on: {}, addEventListener(t, f) { this.on[t] = f; } }; if (tag === 'canvas') canvases.push(el); return el; } };
  const window = { Roamie: { remi: { pose: (st) => ({ expr: st.feel === 'joy' ? 'happy' : 'neutral', speaking: st.mouth === 'talk1' }) } }, devicePixelRatio: 2, EmmaVRM: V };
  if (invoke) window.__TAURI__ = { core: { invoke: (...a) => { calls.push(a); return invoke(...a); } } };
  vm.runInNewContext(src, { window, document, location: { href: 'https://app.test/desktop.html' }, performance, URL, localStorage, JSON, Date: { now }, Promise, Uint8Array, ArrayBuffer, Array, Math, Error, String });
  return { live: window.Roamie.remiLive, calls, canvases, document };
}
const model = () => new ArrayBuffer(4096);

// ---- nothing is asked for until she is first drawn, and every failure ends in the stills (frame() → null)
{
  const p = page({ invoke: async () => model(), V: fakeVRM().V });
  assert.equal(p.live.state, 'idle'); assert.equal(p.calls.length, 0, 'loading the page asks the shell for nothing');
}
{
  const p = page({}); // a plain browser, or the Linux layer-shell host: no shell to ask
  assert.equal(p.live.frame({ t: 0 }, 44), null); await tick();
  assert.equal(p.live.state, 'off'); assert.equal(p.live.frame({ t: 1 }, 44), null);
}
{
  const p = page({ invoke: async () => { throw new Error('no character model on this computer'); }, V: fakeVRM().V });
  assert.equal(p.live.frame({ t: 0 }, 44), null); await tick(); await tick();
  assert.equal(p.live.state, 'off', 'no model file: the stills'); assert.match(p.live.why, /no character model/);
  assert.equal(p.live.frame({ t: 1 }, 44), null); assert.equal(p.calls.length, 1, 'and it does not keep asking');
}
{
  const p = page({ invoke: async () => new ArrayBuffer(10), V: fakeVRM().V });
  p.live.frame({ t: 0 }, 44); await tick(); await tick();
  assert.equal(p.live.state, 'off', 'an empty answer is not a model');
}
{
  const p = page({ invoke: async () => model(), V: fakeVRM({ noWebGL: true }).V });
  p.live.frame({ t: 0 }, 44); await tick(); await tick(); await tick();
  assert.equal(p.live.state, 'off', 'WebGL cannot start: the stills'); assert.match(p.live.why, /WebGL/);
  assert.equal(p.live.frame({ t: 1 }, 44), null);
}

// ---- a model that froze the page three times running is left alone for a day; one that loads or fails cleanly is forgotten
{
  const store = {}, KEY = 'emma-model-tries', stuck = () => { const f = fakeVRM(); f.V.GLTFLoader = class { register() {} parse() {} }; return f.V; };
  let now = 1e12; const go = async (V, buf = model) => { const p = page({ invoke: async () => buf(), V, store, now: () => now }); p.live.frame({ t: 0 }, 44); await tick(); await tick(); await tick(); return p; };
  for (let i = 1; i <= 3; i++) { assert.equal((await go(stuck())).live.state, 'loading'); assert.equal(JSON.parse(store[KEY])[1], i); }
  for (let i = 0; i < 2; i++) { const p = await go(fakeVRM().V); assert.equal(p.live.state, 'off'); assert.match(p.live.why, /did not finish loading/); assert.equal(JSON.parse(store[KEY])[1], 3, 'refusing it does not forget it'); }
  assert.equal((await go(fakeVRM().V, () => new ArrayBuffer(5000))).live.state, 'ready', 'another file is tried'); assert.equal(store[KEY], undefined);
  for (let i = 0; i < 3; i++) await go(stuck());
  now += 25 * 36e5; assert.equal((await go(fakeVRM().V)).live.state, 'ready', 'and the same one again a day later'); assert.equal(store[KEY], undefined);
}
// An address inside the file is never followed.
{
  let rule = null; const f = fakeVRM(); f.V.GLTFLoader = class extends f.V.GLTFLoader { manager = { setURLModifier: (m) => { rule = m; } }; };
  const p = page({ invoke: async () => model(), V: f.V }); p.live.frame({ t: 0 }, 44); await tick(); await tick(); await tick();
  assert.equal(p.live.state, 'ready'); assert.equal(rule('blob:x/1'), 'blob:x/1'); assert.equal(rule('data:image/png;base64,AA'), 'data:image/png;base64,AA');
  for (const u of ['https://example.com/a.png', 'http://127.0.0.1/x', 'a.png', 'file:///C:/x', '//host/x']) assert.equal(rule(u), 'data:,');
  // At work (remi-body.js): the same model, never a second one, and back in the bust's pose after.
  const b = p.live.body(); assert.ok(b.vrm && b.renderer && b.scene && b.gaze); assert.equal(p.calls.length, 1); b.gaze.position.x = 9; p.live.rest(); assert.equal(p.live.state, 'ready'); assert.notEqual(b.gaze.position.x, 9);
}

// ---- with the model: one narrow request, then her, at 30 frames a second at most
{
  const { V, log } = fakeVRM();
  const p = page({ invoke: async () => model(), V });
  assert.equal(p.live.frame({ t: 0 }, 44), null, 'the first frame starts the load; the still shows meanwhile');
  assert.equal(p.live.state, 'loading');
  await tick(); await tick(); await tick();
  assert.equal(p.live.state, 'ready');
  assert.deepEqual(p.calls.map((c) => [...c]), [['character_model']], 'the page names no file: the shell decides which');
  assert.equal(log.parsed, 4096);
  const settle = log.updates.length;
  assert.equal(log.compiled, 1); assert.equal(log.renders, 1, 'drawn once before she says she is ready, so the first real picture is not late'); log.renders = 0;
  // The kit draws 60 times a second: she is rendered on every second call, and the same canvas is handed back.
  const canvas = p.live.frame({ t: 10, open: 1, look: [0, 0] }, 44);
  assert.equal(canvas, p.canvases[0]); assert.equal(log.renders, 1);
  for (let i = 1; i <= 60; i++) assert.equal(p.live.frame({ t: 10 + i / 60, open: 1, look: [0, 0] }, 44), canvas);
  assert.ok(log.renders >= 29 && log.renders <= 32, `about 30 renders in a second of 60 calls (${log.renders})`);
  assert.ok(log.updates.slice(settle).every((dt) => dt >= 0 && dt <= 0.1), 'time steps are bounded');
  // Sized for the screen: the bust's frame at this pixel ratio, in steps, never over 512.
  assert.deepEqual(log.sizes, [256]);
  p.live.frame({ t: 20 }, 200); assert.equal(log.sizes.at(-1), 512);
  // Hidden: nothing is drawn.
  const before = log.renders; p.document.hidden = true;
  assert.equal(p.live.frame({ t: 30 }, 44), null); assert.equal(log.renders, before, 'a hidden page renders nothing');
  p.document.hidden = false;
  // The state the kit gives a look, on her face: eyelids, the voice in her mouth, the feeling in her voice.
  for (let i = 0; i < 40; i++) p.live.frame({ t: 40 + i / 20, open: 0, mode: 'talk', voice: 0.6, feel: 'joy', look: [1, -1] }, 44);
  assert.equal(log.values.blink, 1, 'eyes shut with the kit\'s eyelids');
  assert.ok(log.values.aa > 0.5, 'her mouth opens with her voice');
  assert.ok(log.values.happy > 0.5 && log.values.happy <= 0.56, 'the feeling eases in, to the same strength as the stills');
  assert.ok(log.bones.head.rotation.y > 0 && log.bones.head.rotation.x < 0.02, 'her head turns with the gaze');
  for (let i = 0; i < 40; i++) p.live.frame({ t: 50 + i / 20, open: 1, mode: null, voice: null, look: [0, 0] }, 44);
  assert.ok(log.values.aa < 0.05 && log.values.blink === 0 && log.values.happy < 0.05, 'and back to rest');
  // Reduced motion: no breathing and no easing; she still changes expression.
  p.live.frame({ t: 60, reduced: true, feel: 'joy' }, 44);
  assert.equal(log.bones.upperChest.rotation.x, 0); assert.equal(log.values.happy, 0.55); assert.equal(log.updates.at(-1), 0);
  // The GPU takes the context away: back to the stills, for good.
  p.canvases[0].on.webglcontextlost({ preventDefault() {} });
  assert.equal(p.live.state, 'off'); assert.equal(p.live.frame({ t: 70 }, 44), null); assert.equal(log.disposed, 1);
}

// ---- the look uses her live picture only at full size, and the stills whenever there is none
const remi = read('roamies/remi.js');
assert.match(remi, /const live = small \? null : R\.remiLive\?\.frame\?\.\(st, r\);/);
assert.match(remi, /const now = live \?\? pic\(kind, f\.now\)/);
assert.match(remi, /const small = r < 30 \|\| !!st\.still/); assert.match(read('roamies/notch.js'), /jst\.still = true/, 'the capsule is always her still face, at any screen scale');
// Only the desktop overlay loads it (the panel, the guide and the capsule show stills), after the look itself.
assert.match(read('desktop.html'), /roamies\/remi\.js"><\/script>\s*<script src="roamies\/remi-live\.js">/);
for (const pageName of ['panel/index.html', 'onboarding/index.html']) assert.ok(!read(pageName).includes('remi-live'), `${pageName} shows stills only`);
// The vendored file is one file with both licences beside it and in the notices, and is fetched from nowhere.
const vendor = read('roamies/vendor/three-vrm.js');
assert.match(vendor.slice(0, 400), /three\.js 0\.184\.0 .*MIT[^]*@pixiv\/three-vrm 3\.5\.2/);
assert.match(vendor, /^\/\*[^]*?\*\/\s*var EmmaVRM=/, 'one global, EmmaVRM');
assert.ok(!/https?:\/\/(?!www\.w3\.org|github\.com|threejs\.org|registry\.khronos\.org)[\w.-]+\//.test(src), 'remi-live.js fetches nothing from the web');
const licences = read('roamies/vendor/LICENSES.txt');
assert.match(licences, /three\.js authors/); assert.match(licences, /pixiv Inc\./); assert.ok((licences.match(/Permission is hereby granted/g) ?? []).length >= 2);
assert.match(fs.readFileSync(new URL('../THIRD_PARTY_NOTICES.md', root), 'utf8'), /three\.js\]\(https:\/\/threejs\.org\) 0\.184\.0 and \[@pixiv\/three-vrm\][^\n]*3\.5\.2[^\n]*MIT/);

// ---- the shell's hand-off: one command, no path from the page, a .vrm only, the overlay only
const rs = read('tauri/src-tauri/src/main.rs');
const cmd = rs.slice(rs.indexOf('async fn character_model('), rs.indexOf('\n}\n', rs.indexOf('async fn character_model(')));
assert.match(cmd, /^async fn character_model\(window: WebviewWindow\) -> Result<tauri::ipc::Response, String>/, 'it takes no path, name or any other argument from the page');
assert.match(cmd, /if !is_overlay\(window\.label\(\)\) \{\s*return Err/, 'only an overlay window may ask');
assert.match(cmd, /character_model_path\(&home, settings\.as_deref\(\)\)/);
assert.match(cmd, /!meta\.is_file\(\) \|\| meta\.len\(\) == 0 \|\| meta\.len\(\) > CHARACTER_MODEL_MAX/);
assert.match(cmd, /std::fs::symlink_metadata\(&path\)/, 'the file itself, not what a link points at');
assert.equal((cmd.match(/File::open\(/g) ?? []).length, 1, 'it opens that one file'); assert.match(cmd, /take\(f, CHARACTER_MODEL_MAX\)/); assert.ok(!/std::fs::read\(/.test(cmd));
const where = rs.slice(rs.indexOf('fn character_model_path('), rs.indexOf('\n}\n', rs.indexOf('fn character_model_path(')));
assert.match(where, /v\.get\("characterModel"\)/); assert.match(where, /home\.join\("Emma"\)\.join\("Character"\)\.join\("remi\.vrm"\)/);
assert.match(where, /\(path\.is_absolute\(\) && is_vrm && !shown\.starts_with\([^)]*\)\)\.then_some\(path\)/, 'a full path to a .vrm file on this computer, or nothing');
assert.match(rs, /generate_handler!\[[^\]]*\bcharacter_model\b/);
assert.match(rs, /fn the_character_model_is_the_one_vrm_file_the_settings_name\(\)/, 'with its own Rust test');
assert.match(read('tauri/sidecar/sidekick.mjs'), /characterModel: '',/, 'the setting has a default (empty: ~\/Emma\/Character\/remi.vrm)');

console.log('remi live tests: passed');
