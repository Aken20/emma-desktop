// Emma live on the desktop: when her character model is on this computer, her head and shoulders are drawn from it
// in a small off-screen WebGL canvas, and remi.js puts that in place of the still bust. She breathes, blinks with
// the kit's eyelids (st.open), turns her head and eyes with its gaze (st.look), wears the feeling she's given
// (the same six expressions as the stills) and moves her mouth with her voice (st.voice).
//
// The model is the owner's own file and never ships: the shell hands the page the one file the settings name
// (`characterModel`, default ~/Emma/Character/remi.vrm) through the `character_model` command, and nothing else.
// three.js and three-vrm come as one vendored file (vendor/three-vrm.js), loaded only once a model has arrived.
//
// It asks for nothing until the look is first drawn at full size, draws only when the kit asks for a frame (so a
// hidden or idle overlay costs nothing), at 30 frames a second at most. No model, no WebGL, a lost context or any
// error: frame() answers null from then on and the stills show, as they do everywhere else. A model whose loading
// didn't finish three times running (it froze the page) isn't tried again for a day, or until the file changes.
// While she works on something, remi-body.js borrows the same model, whole, through body(); rest() puts her back.
// API: Roamie.remiLive.frame(st, radius) → a canvas to draw (square, the bust's frame), or null. .state: 'idle' |
// 'loading' | 'ready' | 'off'.
(() => {
  const R = window.Roamie;
  if (!R || typeof document === 'undefined') return;
  const here = typeof document.currentScript?.src === 'string' ? document.currentScript.src : '';
  const invoke = () => window.__TAURI__?.core?.invoke;
  const FPS = 30, MAX_PX = 512;
  // The stills' framing and strengths (.design's renderer made them with these), so live and still line up.
  const POSE = { yaw: 0.32, headYaw: -0.12, headPitch: 0.02, zoom: 1.18, lift: 0.04 };
  const PRESETS = { neutral: {}, happy: { happy: 0.55 }, angry: { angry: 0.9 }, sad: { sad: 0.8 }, relaxed: { relaxed: 0.7 }, surprised: { surprised: 0.9 } };
  const FEELINGS = ['happy', 'angry', 'sad', 'relaxed', 'surprised'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // Loads that began and never ended, for a model of this size: [size, times, when last]. Local to this computer.
  const TRIED = 'emma-model-tries';
  const tries = (set) => { try { if (set === undefined) return JSON.parse(localStorage.getItem(TRIED) ?? 'null'); if (set) localStorage.setItem(TRIED, JSON.stringify(set)); else localStorage.removeItem(TRIED); } catch {} return null; };
  const live = { state: 'idle', why: null };
  let V = null, renderer = null, scene = null, camera = null, vrm = null, gaze = null, bones = null;
  let lastT = null, lastDraw = -1, px = 0, head = { yaw: POSE.headYaw, pitch: POSE.headPitch }, mouth = 0, losses = 0;

  const off = (why) => {
    live.state = 'off'; live.why = String(why?.message ?? why ?? '');
    try { renderer?.dispose(); renderer?.forceContextLoss?.(); } catch {}
    renderer = scene = camera = vrm = gaze = bones = null;
  };
  const script = (src) => new Promise((ok, bad) => {
    if (window.EmmaVRM) return ok();
    const s = document.createElement('script'); s.src = src; s.onload = () => (window.EmmaVRM ? ok() : bad(new Error('vendor file did not load'))); s.onerror = () => bad(new Error('vendor file missing'));
    document.head.append(s);
  });

  async function start() {
    live.state = 'loading'; let began = false;
    try {
      const call = invoke();
      if (!call) throw new Error('no shell');
      // The shell answers with the file's bytes, or refuses (no file there, not a .vrm, not the overlay).
      const bytes = await call('character_model');
      const buffer = bytes instanceof ArrayBuffer ? bytes : bytes?.buffer instanceof ArrayBuffer ? bytes.buffer : Array.isArray(bytes) ? new Uint8Array(bytes).buffer : null;
      if (!buffer || buffer.byteLength < 1024) throw new Error('no model');
      const before = tries(), n = before?.[0] === buffer.byteLength && Date.now() - before[2] < 864e5 ? before[1] : 0;
      if (n >= 3) throw new Error('this model did not finish loading before');
      tries([buffer.byteLength, n + 1, Date.now()]); began = true;
      await script(new URL('vendor/three-vrm.js', here || location.href).href);
      V = window.EmmaVRM;
      const loader = new V.GLTFLoader();
      // Everything she needs is inside the one file: an address in it is never followed.
      loader.manager?.setURLModifier?.((u) => (/^(?:blob|data):/i.test(u) ? u : 'data:,'));
      loader.register((p) => new V.VRMLoaderPlugin(p));
      const gltf = await new Promise((ok, bad) => loader.parse(buffer, '', ok, bad));
      vrm = gltf.userData.vrm;
      if (!vrm?.humanoid) throw new Error('not a VRM character');
      build();
      // Her first picture takes the graphics card a second or more to get ready for: done now, in the background where
      // it can be, so she is never late for the first thing she touches.
      await renderer.compileAsync?.(scene, camera);
      renderer.render(scene, camera);
      if (live.state !== 'loading') return; // the context went meanwhile
      live.state = 'ready';
      tries(null);
    } catch (e) { if (began) tries(null); off(e); }
  }

  function build() {
    const canvas = document.createElement('canvas');
    // The graphics card was reset (a driver update, a long sleep): she is loaded again soon after, a few times at most.
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (live.state === 'off') return; off('context lost'); if (losses++ < 5 && typeof setTimeout === 'function') setTimeout(() => { if (live.state === 'off') live.state = 'idle'; }, 4000); });
    // preserveDrawingBuffer: the picture must still be there on the frames between two renders (the 30 fps cap).
    renderer = new V.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = V.SRGBColorSpace;
    scene = new V.Scene();
    camera = new V.PerspectiveCamera(22, 1, 0.1, 50);
    // A soft key from the front left, a gentle fill: the light the stills were made in.
    scene.add(new V.AmbientLight('#ffffff', 0.9));
    const key = new V.DirectionalLight('#fff6ee', 2.2); key.position.set(1.2, 1.6, 3); scene.add(key);
    const fill = new V.DirectionalLight('#dfe8ff', 0.5); fill.position.set(-2, 0.6, 2); scene.add(fill);
    V.VRMUtils.combineSkeletons?.(vrm.scene);
    vrm.scene.traverse((o) => { o.frustumCulled = false; });
    scene.add(vrm.scene);
    const h = vrm.humanoid, bone = (n) => h.getNormalizedBoneNode(n);
    bones = { neck: bone('neck'), head: bone('head'), chest: bone('upperChest') ?? bone('chest') ?? bone('spine') };
    stand(90);
    // Head and shoulders, framed as the stills are.
    const hp = new V.Vector3(), np = new V.Vector3();
    h.getRawBoneNode('head').getWorldPosition(hp); (h.getRawBoneNode('neck') ?? h.getRawBoneNode('head')).getWorldPosition(np);
    const unit = Math.max(0.05, hp.y - np.y) * 3.1, cy = hp.y + unit * (0.02 + POSE.lift), half = (unit * 1.22) / POSE.zoom;
    const d = half / Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(0, cy + 0.03, d); camera.lookAt(0, cy, 0);
    // Her eyes rest on the viewer and wander with the gaze she's given.
    gaze = new V.Object3D(); gaze.position.copy(camera.position); scene.add(gaze);
    gaze.home = camera.position.clone();
    if (vrm.lookAt) vrm.lookAt.target = gaze;
  }
  // Her standing pose for the bust: arms down from the T pose, relaxed, and her hair and sleeves given a moment to
  // settle into it.
  function stand(settle) {
    const h = vrm.humanoid, bone = (n) => h.getNormalizedBoneNode(n);
    h.resetNormalizedPose();
    const L = bone('leftUpperArm'), Rt = bone('rightUpperArm'), LL = bone('leftLowerArm'), RL = bone('rightLowerArm');
    if (L) L.rotation.z = -1.22; if (Rt) Rt.rotation.z = 1.22; if (LL) LL.rotation.y = -0.15; if (RL) RL.rotation.y = 0.15;
    vrm.scene.rotation.y = POSE.yaw;
    turn(POSE.headYaw, POSE.headPitch);
    vrm.update(0); vrm.scene.updateMatrixWorld(true); vrm.springBoneManager?.reset();
    for (let i = 0; i < settle; i++) vrm.update(1 / 60);
    vrm.scene.updateMatrixWorld(true);
  }
  function turn(yaw, pitch) {
    const { neck, head: hd } = bones;
    if (neck) { neck.rotation.y = yaw * 0.5; neck.rotation.x = pitch * 0.5; }
    if (hd) { hd.rotation.y = yaw * 0.5; hd.rotation.x = pitch * 0.5; }
  }

  // One step of her, for the state the kit hands a look (10-dither.js), then a picture of it.
  function render(st, dt, size) {
    if (size !== px) { px = size; renderer.setPixelRatio(1); renderer.setSize(px, px, false); }
    const em = vrm.expressionManager, still = !!st.reduced, t = st.t ?? 0, k = (rate) => (still ? 1 : Math.min(1, dt * rate));
    const p = R.remi?.pose?.(st) ?? { expr: 'neutral', speaking: false };
    // Her head follows the gaze a little, her eyes more.
    const look = Array.isArray(st.look) ? st.look : [0, 0], lx = clamp(look[0] ?? 0, -1, 1), ly = clamp(look[1] ?? 0, -1, 1);
    head.yaw += (POSE.headYaw + lx * 0.2 - head.yaw) * k(5); head.pitch += (POSE.headPitch + ly * 0.1 - head.pitch) * k(5);
    turn(head.yaw, head.pitch);
    gaze.position.set(gaze.home.x + lx * 0.5, gaze.home.y - ly * 0.3, gaze.home.z);
    if (bones.chest) bones.chest.rotation.x = still ? 0 : Math.sin(t * 1.7) * 0.012;
    if (em) {
      const want = PRESETS[p.expr] ?? {};
      for (const n of FEELINGS) { const cur = em.getValue(n) ?? 0; em.setValue(n, cur + ((want[n] ?? 0) - cur) * k(6)); }
      em.setValue('blink', st.sleepy > 0.5 ? 1 : 1 - clamp(st.open ?? 1, 0, 1));
      // Her mouth: as open as her voice is loud; with no voice, open on the letters as they arrive.
      const say = st.voice != null ? (st.mode === 'talk' ? clamp(st.voice * 1.1, 0, 0.85) : 0) : p.speaking ? 0.6 : 0;
      mouth += (say - mouth) * k(22);
      em.setValue('aa', mouth);
    }
    vrm.update(still ? 0 : dt);
    renderer.render(scene, camera);
  }

  live.frame = (st = {}, radius = 44) => {
    if (live.state === 'idle') { start(); return null; }
    if (live.state !== 'ready' || document.hidden || R.remiBody?.active) return null; // one model: whole on the desktop, she isn't in her disc too
    try {
      const t = st.t ?? performance.now() / 1000;
      const since = lastT == null ? 1 / FPS : t - lastT;
      // The kit may draw 60 times a second: she moves at 30, and the frames between show the last picture.
      if (lastDraw < 0 || since < 0 || since >= 1 / FPS - 0.002) {
        const size = clamp(Math.ceil((radius * 2.24 * (window.devicePixelRatio || 1)) / 64) * 64, 192, MAX_PX);
        render(st, clamp(since, 0, 0.1), size);
        lastT = t; lastDraw = t;
      }
      return renderer.domElement;
    } catch (e) { off(e); return null; }
  };
  // For remi-body.js: starts the load if nothing has yet, and hands over the model once it is there (null until then,
  // or for good without one). rest() is owed afterwards: it puts her back in the bust's pose.
  live.body = () => {
    if (live.state === 'idle') start();
    return live.state === 'ready' ? { V, vrm, renderer, scene, gaze } : null;
  };
  live.rest = () => { if (live.state !== 'ready') return; try { stand(20); gaze.position.copy(gaze.home); px = 0; lastT = null; lastDraw = -1; } catch (e) { off(e); } };
  live.fail = off;
  R.remiLive = live;
})();
