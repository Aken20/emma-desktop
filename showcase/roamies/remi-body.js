// Emma whole, on the desktop. Two parts share her one live model (remi-live.js) and one small canvas that moves with her:
//
// At home (stay): she stands on the taskbar all day, doing the small things remi-idle.js thinks of, looking at the
// mouse when it comes near, listening, thinking and talking along with the capsule. A tap and she waves; pick her up
// and put her down elsewhere along the bottom, and she stays there from then on. 20 frames a second,
// 30 while she does something, 10 asleep. (Linux: seen, but clicks go through her: host.js samples only the main canvas.)
//
// At work: when she clicks or types in another app, she comes over (from her place, or whole out of her disc) and puts
// her finger on each thing at the moment it is really pressed. Her disc is hidden meanwhile and comes back when she does.
//
// The helper says where a step lands and waits `lead` ms before doing it (ROAMIES_LEAD), so the whole of her move
// fits in that time: near by she hops over, far away she vanishes in petals and appears there. She never shows a
// touch the helper didn't announce, and a run that didn't work ends with her looking sorry.
//
// The camera is flat, so a pixel on the screen is a point in her world and her fingertip lands where it is told.
// API: Roamie.remiBody.can() → she could come now (starts loading her if need be) · .start(x, y, height) from a spot
// (her disc) · .step({ x, y, w, h, do, lead, hover }) · .end(x, y, { missed }) → resolves once she is home ·
// .drop() gone at once · .active
// .stay(on, height): here for good, or gone · .hit(x, y) → on her, for clicks · .ptr(x, y): where the mouse is ·
// .play(name): a gesture (remi-idle.js)
(() => {
  const R = window.Roamie;
  if (!R || typeof document === 'undefined') return;
  const C = window.EmmaTheme?.color ?? {};
  const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, u) => a + (b - a) * u, ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
  const PI = Math.PI, SHOULDER = 0.8, REACH = 0.335, OUT = 0.055; // of her height: where her shoulder is, how far a fingertip gets, how far out the shoulder is
  const FIELDS = new Set(['type', 'fill', 'set', 'focus']), TYPES = new Set(['type', 'fill', 'set']);
  const NEAR = 260, LAND = 0.03; // px she hops rather than vanishes; seconds left so the touch is on screen in time

  let kit = null, cv = null, g = null, raf = 0, last = 0, t = 0, home = null;
  let H = 236, w = 0, h = 0, ox = 0, oy = 0, dpr = 1;
  const CALM = 20, LIVELY = 30, ASLEEP = 10, SPOT = 'emma-spot'; // frames a second at home; where along the bottom she stands (0..1)
  let stays = false, brain = null, timer = 0, drag = null, mouse = { x: -1, y: -1, at: 0 }, usedAt = 0;
  let me = null, co = null, petals = [], rings = [], resolveEnd = null, blinkAt = 2, mouth = 0;

  // ---- the model: bone lengths once, then a two-bone reach that puts a fingertip on a point
  function rig() {
    const b = R.remiLive?.body?.();
    if (!b) return null;
    if (kit?.vrm === b.vrm) return kit;
    const { V, vrm } = b, bone = (n) => vrm.humanoid.getNormalizedBoneNode(n);
    if (!V.Quaternion || !V.OrthographicCamera || ['Shoulder', 'UpperArm', 'LowerArm', 'Hand'].slice(1).some((n) => !bone('left' + n) || !bone('right' + n))) return null;
    vrm.humanoid.resetNormalizedPose(); const keep = vrm.scene.rotation.y; vrm.scene.rotation.y = 0; vrm.scene.updateMatrixWorld(true);
    const at = (n) => bone(n).getWorldPosition(new V.Vector3()), arm = {};
    for (const s of ['left', 'right']) { const a = at(s + 'UpperArm'), e = at(s + 'LowerArm'), d = at(s + 'Hand'); arm[s] = { up: a.distanceTo(e), lo: e.distanceTo(d), sign: Math.sign(d.x - a.x) || 1, finger: bone(s + 'IndexDistal') ? d.distanceTo(at(s + 'IndexDistal')) + 0.02 : 0.15 }; }
    const head = at('head'), tall = head.y * 1.17; // the top of her hair, near enough, from where her head bone is
    vrm.scene.rotation.y = keep;
    const far = (a, b) => (bone(a) && bone(b) ? at(a).distanceTo(at(b)) : 0), leg = { up: far('leftUpperLeg', 'leftLowerLeg'), lo: far('leftLowerLeg', 'leftFoot'), ankle: bone('leftFoot') ? at('leftFoot').y : 0, hips: bone('hips')?.position?.clone() };
    const cam = new V.OrthographicCamera(-1, 1, 1, -1, 0.1, 50); cam.position.set(0, 0, 10);
    kit = { ...b, bone, arm, leg: leg.up && leg.lo && leg.hips ? leg : null, tall, cam };
    R.remiLive.rest?.(); // measured in the T pose: her disc's picture gets its own pose back
    return kit;
  }
  function aim(node, sign, dir) {
    const { V, vrm } = kit, sq = vrm.scene.getWorldQuaternion(new V.Quaternion());
    const q = new V.Quaternion().setFromUnitVectors(new V.Vector3(sign, 0, 0).applyQuaternion(sq), dir.clone().normalize()).multiply(sq);
    node.parent.updateWorldMatrix(true, false);
    node.quaternion.copy(node.parent.getWorldQuaternion(new V.Quaternion()).invert().multiply(q)); node.updateWorldMatrix(false, true);
  }
  // A raised forearm turns so that her wide sleeve hangs down from it: turned the short way it would stand up.
  // Not further than her sleeve can follow without tearing.
  function drape(node, dir, sign) {
    const { V } = kit, k = clamp(dir.y / 0.35, 0, 1), down = new V.Vector3(0, -1, 0); down.sub(dir.clone().multiplyScalar(down.dot(dir)));
    if (!k || down.length() < 0.08) return;
    down.normalize(); const now = new V.Vector3(0, -1, 0).applyQuaternion(node.getWorldQuaternion(new V.Quaternion())), side = new V.Vector3().crossVectors(dir, now);
    node.quaternion.multiply(new V.Quaternion().setFromAxisAngle(new V.Vector3(sign, 0, 0), clamp(Math.atan2(down.dot(side), down.dot(now)), -1.2, 1.2) * k * k * (3 - 2 * k))); node.updateWorldMatrix(false, true);
  }
  function reach(side, to, amount, point = true, hang = false, dirHand = null) {
    const { V, bone, arm } = kit, { up, lo, sign, finger } = arm[side], nodes = ['UpperArm', 'LowerArm', 'Hand'].map((n) => bone(side + n)), [U, L, D] = nodes;
    U.updateWorldMatrix(true, true);
    const rest = nodes.map((n) => n.quaternion.clone()), S = U.getWorldPosition(new V.Vector3()), full = to.clone().sub(S), dir = full.clone().normalize();
    const d = clamp(full.length() - (dirHand ? 0 : finger), 0.05, (up + lo) * 0.995), wrist = S.clone().addScaledVector(dir, d);
    const a = (up * up - lo * lo + d * d) / (2 * d), bend = Math.sqrt(Math.max(0, up * up - a * a));
    const pole = new V.Vector3(sign * 0.35, -1, -0.35); pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const elbow = S.clone().addScaledVector(dir, a).addScaledVector(pole, bend);
    aim(U, sign, elbow.clone().sub(S)); aim(L, sign, wrist.clone().sub(elbow)); if (hang) drape(L, wrist.clone().sub(elbow).normalize(), sign); aim(D, sign, dirHand ?? to.clone().sub(wrist));
    const got = nodes.map((n) => n.quaternion.clone());
    nodes.forEach((n, i) => n.quaternion.copy(rest[i]).slerp(got[i], amount));
    for (const f of ['Middle', 'Ring', 'Little']) for (const [j, c] of [['Proximal', 1.3], ['Intermediate', 1.5], ['Distal', 1]]) { const n = bone(side + f + j); if (n) n.rotation.z = -sign * c * (point ? amount : 0.2); }
  }

  // ---- where she goes
  const area = () => { const s = R.safe ?? {}; return { l: s.left || 0, t: s.top || 0, r: innerWidth - (s.right || 0), b: innerHeight - (s.bottom || 0) }; };
  // The point she touches: a button's middle; a text field near its far end, so what is typed stays in sight.
  function spotOn(s) { return FIELDS.has(s.do) && s.w > 160 ? [s.x + s.w - 22, s.y + Math.min(s.h / 2, 18)] : [s.x + s.w / 2, s.y + s.h / 2]; }
  // Where to stand for a point: an arm's length to its right (to its left near the right edge), so that it is at chest
  // height. Low on the screen she stands behind its bottom edge (hide: where she is cut off), so she still reaches it.
  function stand(x, y) {
    const a = area(), feet = Math.max(y + H * 0.7, a.t + H * 1.02), dy = y - (feet - H * SHOULDER), far = Math.sqrt(Math.max((H * REACH) ** 2 - dy * dy, (H * 0.1) ** 2)) + H * OUT;
    const right = x + far + H * 0.24 < a.r;
    return { x: x + (right ? far : -far), y: feet, side: right ? 'right' : 'left', air: feet < a.b - 4, hide: feet > a.b && y < a.b - 12 ? a.b : null };
  }

  // ---- her moves: generators that get the time since the last frame
  // What a frame runs past the end of one move starts the next, so a chain of them keeps its time.
  let spill = 0;
  function* over(sec, f = () => {}) { let u = spill; spill = 0; while (u < sec) { u += yield; f(clamp(u / Math.max(sec, 1e-6), 0, 1)); } spill = Math.min(u - sec, 0.05); f(1); }
  const puff = (x, y) => { for (let i = 0; i < 8; i++) petals.push({ x, y, vx: (Math.random() - 0.5) * 170, vy: -50 - Math.random() * 110, r: Math.random() * 6, t: 0, c: i % 2 ? C.cream : C.accent }); };
  function* touch(s) {
    const [x, y] = spotOn(s), to = stand(x, y), d = Math.hypot(to.x - me.x, to.y - me.y), T = Math.max(0.1, s.lead / 1000 - LAND), stay = d < 16 && to.side === me.side;
    me.look = [x, y]; me.keys = 0; me.expr = 'neutral';
    const x0 = me.x, y0 = me.y, away = to.side === 'right' ? 1 : -1, turn = -away * 0.42, yaw0 = me.yaw, go = stay ? 0 : T * 0.55;
    if (!stay) {
      const pull = me.reach;
      if (d <= NEAR) {
        yield* over(go, (u) => { const e = ease(u); me.x = lerp(x0, to.x, e); me.y = lerp(y0, to.y, e); me.hop = Math.sin(Math.PI * u) * Math.min(34, d * 0.2); me.reach = pull * (1 - u); me.yaw = lerp(yaw0, turn, e); });
        me.hop = 0;
      } else {
        puff(x0, y0 - H * 0.45);
        yield* over(go * 0.4, (u) => { me.show = 1 - u; me.reach = pull * (1 - u); });
        Object.assign(me, { x: to.x, y: to.y, yaw: turn, hide: to.hide }); puff(to.x, to.y - H * 0.45);
        yield* over(go * 0.6, (u) => { me.show = u; });
      }
    }
    me.side = to.side; me.air = to.air; me.hide = to.hide; me.show = 1;
    const r0 = me.reach;
    yield* over(T - go, (u) => { me.reach = lerp(r0, 1, ease(u)); me.yaw = lerp(stay ? yaw0 : turn, turn, u); me.to = [x + away * 14 * (1 - u * u), y]; });
    // Now: the helper acts at this moment. A hover only rests there.
    if (!s.hover) { rings.push({ x, y, t: 0 }); R.sfx?.play?.('pip'); }
    if (s.do === 'scroll') { yield* over(0.4, (u) => { me.to = [x, y - Math.sin(u * Math.PI) * 26]; }); }
    else yield* over(0.14, (u) => { me.to = [x + away * 6 * u, y]; });
    if (TYPES.has(s.do)) {
      yield* over(0.16, (u) => { me.reach = 1 - u; me.keys = u; });
      yield* over(0.75, (u) => { const k = Math.sin(u * Math.PI * 12); me.tap = [Math.max(0, k), Math.max(0, -k)]; });
      yield* over(0.16, (u) => { me.keys = 1 - u; });
    }
    yield* over(6); // rests there till the next step, or till the work is over
  }
  function* leave(x, y, missed) {
    const pull = me.reach; me.look = null; me.expr = missed ? 'sad' : 'relaxed';
    yield* over(0.18, (u) => { me.reach = pull * (1 - u); me.keys *= 1 - u; me.yaw *= 1 - u * 0.5; });
    // Another step soon after is the same piece of work: she waits for it a moment before going home.
    yield* over(missed ? 1.6 : 1.1);
    puff(me.x, me.y - H * 0.45); yield* over(0.16, (u) => { me.show = 1 - u; });
    if (!stays) { puff(x, y); return; }
    yield* arrive();
    const f = resolveEnd; resolveEnd = null; f?.();
  }
  // ---- at home
  const floor = () => area().b;
  const spot = () => { const a = area(); let at = null; try { at = parseFloat(localStorage.getItem(SPOT)); } catch {} return clamp(Number.isFinite(at) ? a.l + at * (a.r - a.l) : a.r - H * 0.5, a.l + H * 0.25, Math.max(a.l + H * 0.25, a.r - H * 0.25)); };
  function* arrive() {
    Object.assign(me, { x: spot(), y: floor(), mode: 'home', calm: 1, reach: 0, keys: 0, yaw: 0, hop: 0, fall: 0, hide: null, air: false, look: null, to: null, expr: 'neutral' }); usedAt = performance.now();
    if (still()) { me.show = 1; return; }
    puff(me.x, me.y - H * 0.45); yield* over(0.22, (u) => { me.show = u; });
  }
  function* out() { me.mode = 'out'; puff(me.x, me.y - H * 0.45); yield* over(0.16, (u) => { me.show = 1 - u; }); }
  // Picked up she hangs from the mouse and swings a little; let go she drops to the taskbar and gives at the knees.
  function gravity(dt) {
    me.x = drag ? me.x : clamp(me.x, area().l + H * 0.25, area().r - H * 0.25); me.y = floor();
    if (drag) me.fall = 0;
    else if (me.hop > 0) { me.fall += 2600 * dt; me.hop -= me.fall * dt; if (me.hop <= 0) { me.give = clamp(me.fall / 1500, 0.15, 1); me.hop = 0; me.fall = 0; } }
    me.give = Math.max(0, me.give - dt * 3.2);
    me.swing += (clamp(-(me.pull ?? 0) / 1400, -0.32, 0.32) - me.swing) * Math.min(1, dt * 8); me.pull = (me.pull ?? 0) * Math.max(0, 1 - dt * 10);
  }
  // Her legs: weight shifted with both feet where they are, a bend of the knees, up on her toes, or sitting on her heels.
  function legs(p, k) {
    const { bone, leg, tall } = kit, hips = bone('hips'); if (!leg) return;
    const s = p.sit * k, len = leg.up + leg.lo, tilt = (-p.shift * k * tall) / len, crouch = 0.75 * me.give + Math.sin(PI * s) * 0.25;
    // Kneeling: thighs forward and a little down, shins folded back under them along the floor.
    const thigh = lerp(crouch, 1.3, s), knee = lerp(2 * crouch, 1.3 + PI / 2, s);
    // Her hips are as high as whatever stands on the floor holds them: her feet, or her knees once she is down.
    const foot = leg.up * Math.cos(thigh) + leg.lo * Math.cos(knee - thigh), down = leg.up * Math.cos(thigh) + 0.012 * tall - leg.ankle;
    // It is the picture that goes down, not her: her hair would fly up behind a real drop that quick.
    me.sink = len - Math.max(foot, down); hips.position.copy(leg.hips); hips.position.x += p.shift * k * tall;
    for (const [side, q] of [['left', 1], ['right', -1]]) {
      const loose = Math.max(0, -q * p.weight) * k * (1 - s) * 0.13, set = (n, x, y, z) => bone(side + n)?.rotation.set(x, y, z);
      set('UpperLeg', -thigh - loose, 0, tilt * (1 - s) + q * 0.05 * s); set('LowerLeg', knee + 2 * loose, 0, 0);
      set('Foot', lerp(thigh - knee - loose + 0.5 * p.toes * k, 1.25, s), 0, 0); set('Toes', -0.5 * p.toes * k * (1 - s), 0, 0);
    }
  }
  const wave = () => { usedAt = performance.now(); if (!brain?.wake()) brain?.play('wave'); };
  const run = (gen) => { spill = 0; co = gen; co.next(); };

  // ---- a frame
  function pose(dt) {
    const { V, vrm, renderer, scene, gaze, bone, cam, tall } = kit, u = H / tall, P = (x, y, z) => new V.Vector3((x - me.x) / u, (me.y - me.hop - y) / u + me.sink, z);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (kit.pw !== pw || kit.ph !== ph || renderer.domElement.width !== pw || renderer.domElement.height !== ph) { renderer.setPixelRatio(1); renderer.setSize(pw, ph, false); kit.pw = pw; kit.ph = ph; }
    const camera = () => { Object.assign(cam, { left: -ox / u, right: (w - ox) / u, top: oy / u, bottom: (oy - h) / u }); cam.top += me.sink; cam.bottom += me.sink; cam.updateProjectionMatrix(); };
    // At work me.calm is 0 and none of what she does at home shows; between the two it blends.
    const c = me.calm, now = performance.now(), quiet = still(), talking = R.voiceOut?.playing?.(), mode = R.notch?.mode ?? null;
    if (talking || mode) usedAt = now;
    const p = c > 0 ? (brain ??= R.remiIdle?.make()).frame(quiet ? 0 : dt, { quiet: (now - usedAt) / 1000, away: (now - mouse.at) / 1000, mode, voice: talking ? R.voiceOut.level?.() ?? 0.4 : null, held: !!drag }) : null;
    vrm.humanoid.resetNormalizedPose(); vrm.scene.rotation.y = lerp(me.yaw, p?.yaw ?? 0, c);
    const breath = Math.sin(t * 1.7), set = (n, x, y, z) => { const i = p?.rot[n] ?? [0, 0, 0]; bone(n)?.rotation.set(lerp(x, i[0], c), lerp(y, i[1], c), lerp(z, i[2], c)); };
    set('spine', 0.02, 0, (me.side === 'right' ? 1 : -1) * me.reach * 0.08); set('chest', breath * 0.014, 0, 0);
    for (const [s, q] of [['left', -1], ['right', 1]]) { set(s + 'UpperArm', 0, 0, q * (1.2 + breath * 0.01 - clamp(me.hop / 60, 0, 0.5))); set(s + 'LowerArm', 0, q * 0.3, 0); if (p) { set(s + 'Shoulder', 0, 0, 0); set(s + 'Hand', 0, 0, 0); } }
    me.sink = 0;
    if (p) {
      legs(p, c);
      // Hung from where she is held (about her shoulders), or up on her toes, or startled off the floor.
      const up = H * 0.8 / u, sw = me.swing * c; vrm.scene.rotation.z = sw; vrm.scene.position.set(Math.sin(sw) * up, up * (1 - Math.cos(sw)) + (p.lift * (1 - p.sit) * tall + p.toes * 0.034 * tall) * c, 0);
    } else if (vrm.scene.rotation.z) { vrm.scene.rotation.z = 0; vrm.scene.position.set(0, 0, 0); }
    vrm.scene.updateMatrixWorld(true);
    if (p) for (const side of ['left', 'right']) {
      const h = p[side]; if (!h) continue;
      const o = bone(h.from).getWorldPosition(new V.Vector3()), y = vrm.scene.rotation.y, out = ([x, up, z], k) => new V.Vector3((x * Math.cos(y) + z * Math.sin(y)) * k, up * k, (z * Math.cos(y) - x * Math.sin(y)) * k);
      reach(side, o.add(out(h.at, tall)), h.w * c, false, true, h.dir && out(h.dir, 1));
      if (h.twist) bone(side + 'Hand').quaternion.multiply(new V.Quaternion().setFromAxisAngle(new V.Vector3(1, 0, 0), (side === 'left' ? -1 : 1) * h.twist * h.w * c * PI / 2));
    }
    // Hands at rest are never flat: the fingers curl a little, more towards the little one.
    if (p) for (const [side, q] of [['left', -1], ['right', 1]]) ['Index', 'Middle', 'Ring', 'Little'].forEach((f, i) => { const open = p[side]?.twist ? 0.35 : 1; for (const [j, a] of [['Proximal', 0.2 + i * 0.05], ['Intermediate', 0.34], ['Distal', 0.2]]) { const n = bone(side + f + j); if (n) n.rotation.z = q * a * open * c; } });
    if (me.keys > 0.01) { const c = (bone('chest') ?? bone('spine')).getWorldPosition(new V.Vector3()); reach('left', new V.Vector3(c.x + 0.1 + me.yaw * 0.25, c.y - 0.1 - me.tap[0] * 0.035, 0.42), me.keys, false); reach('right', new V.Vector3(c.x - 0.1 + me.yaw * 0.25, c.y - 0.1 - me.tap[1] * 0.035, 0.42), me.keys, false); }
    if (me.to && me.reach > 0.01) reach(me.side, P(me.to[0], me.to[1], 0.06), me.reach);
    const hp = bone('head').getWorldPosition(new V.Vector3()), near = p && !p.gaze && p.lids < 0.9 && now - mouse.at < 2500 && Math.hypot(mouse.x - me.x, mouse.y - (me.y - me.hop - H * 0.85)) < 560;
    const g2 = p?.gaze ?? p?.wander, want = me.look ? P(me.look[0], me.look[1], 1.6) : near ? P(mouse.x, mouse.y, 1.6) : g2 ? new V.Vector3(hp.x + g2[0] * 3, hp.y + g2[1] * 1.6, 5) : new V.Vector3(0, tall * 0.86, 6);
    gaze.position.lerp(want, quiet ? 1 : Math.min(1, dt * (p ? 5 : 14)));
    const v = gaze.position.clone().sub(hp), body = vrm.scene.rotation.y, yaw = clamp(Math.atan2(v.x, v.z) - body, -0.9, 0.9), pitch = clamp(-Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.5, 0.5), nk = p?.rot.neck ?? [0, 0, 0], hd = p?.rot.head ?? [0, 0, 0];
    bone('neck')?.rotation.set(pitch * 0.35 + nk[0] * c, yaw * 0.35 + nk[1] * c, nk[2] * c); bone('head').rotation.set(pitch * 0.4 + hd[0] * c, yaw * 0.4 + hd[1] * c, hd[2] * c);
    const em = vrm.expressionManager;
    if (em) {
      const face = p && c > 0.5 ? p.faces : { sad: me.expr === 'sad' ? 0.8 : 0, relaxed: me.expr === 'relaxed' ? 0.6 : 0 };
      for (const n of ['happy', 'angry', 'surprised', 'sad', 'relaxed']) { const was = em.getValue(n) ?? 0; em.setValue(n, was + ((face[n] ?? 0) - was) * Math.min(1, dt * 9)); }
      em.setValue('blink', p ? p.lids * c : blinkAt < 0.13 ? 1 - Math.abs(blinkAt / 0.065 - 1) : 0); mouth += ((p?.mouth ?? 0) * c - mouth) * Math.min(1, dt * 22); em.setValue('aa', mouth);
    }
    camera(); vrm.update(dt); renderer.render(scene, cam);
    return renderer.domElement;
  }
  function paint(pic) {
    // Her canvas goes where she is; what trails behind (petals, rings) is drawn while it is within reach of it.
    const X = Math.round(me.x - ox), Y = Math.round(me.y - me.hop - oy);
    cv.style.transform = `translate(${X}px, ${Y}px)`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const k = clamp(me.show, 0, 1);
    if (me.air && k > 0) { g.save(); g.globalAlpha = k; g.fillStyle = C.cream; g.strokeStyle = C.accent; g.lineWidth = 2; g.beginPath(); g.ellipse(ox, oy + me.hop + 2, H * 0.18, H * 0.036, 0, 0, 7); g.fill(); g.stroke(); g.restore(); }
    // At home her feet are on the taskbar: a soft shadow there, fainter the higher she is.
    if (me.mode === 'home') { g.save(); g.globalAlpha = 0.2 * k * clamp(1 - me.hop / 160, 0, 1); g.fillStyle = C.ink; g.beginPath(); g.ellipse(ox, oy + me.hop, H * 0.15, H * 0.02, 0, 0, 7); g.fill(); g.restore(); }
    g.save(); if (me.hide != null) { g.beginPath(); g.rect(0, 0, w, me.hide - Y); g.clip(); }
    g.globalAlpha = k; g.translate(ox, oy); const z = 0.86 + 0.14 * k; g.scale(z, z); g.translate(-ox, -oy);
    if (me.mode !== 'home') { g.shadowColor = C.cream; g.shadowBlur = 2 * dpr; } // a soft edge: too dear for all day
    g.drawImage(pic, 0, 0, w, h); g.restore();
    if (me.keys > 0.03) keys(ox + me.yaw * 10, oy - H * 0.61, me.keys);
    for (const p of petals) { g.save(); g.globalAlpha = 1 - p.t / 0.7; g.translate(p.x - X, p.y - Y); g.rotate(p.r); g.fillStyle = p.c; g.beginPath(); g.ellipse(0, 0, 5, 2.8, 0, 0, 7); g.fill(); g.restore(); }
    for (const r of rings) { const u = r.t / 0.45; g.save(); g.globalAlpha = 1 - u; g.strokeStyle = C.accent; g.lineWidth = 3 * (1 - u) + 1; g.beginPath(); g.arc(r.x - X, r.y - Y, 6 + u * 22, 0, 7); g.stroke(); g.restore(); }
  }
  function keys(x, y, a) {
    g.save(); g.globalAlpha = a; g.translate(x, y); g.fillStyle = C.cream; g.beginPath(); g.roundRect(-34, 0, 68, 21, 7); g.fill();
    for (let i = 0; i < 16; i++) { const on = (me.tap[0] > 0.3 && i % 8 === 5) || (me.tap[1] > 0.3 && i % 8 === 2); g.fillStyle = on ? C.accent : C.ink; g.globalAlpha = a * (on ? 1 : 0.22); g.beginPath(); g.roundRect(-30 + (i % 8) * 7.6, 4 + Math.floor(i / 8) * 7.6, 5.6, 5.6, 2); g.fill(); }
    g.restore();
  }
  function frame(now) {
    raf = 0; if (!me) return;
    const dt = clamp((now - last) / 1000, 0, 0.1); last = now; t += dt; blinkAt -= dt; if (blinkAt < 0) blinkAt = 2 + Math.random() * 3;
    for (const p of petals) { p.t += dt; p.vy += 230 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += dt * 4; } petals = petals.filter((p) => p.t < 0.7);
    for (const r of rings) r.t += dt; rings = rings.filter((r) => r.t < 0.45);
    if (me.mode === 'home') { gravity(dt); me.calm = 1; } else me.calm = Math.max(0, me.calm - dt / 0.12);
    if (co?.next(dt).done) { co = null; if (resolveEnd || me.mode === 'out') { gone(); return; } }
    try { if (!rig()) { gone(); return; } paint(pose(dt)); } catch (e) { R.remiLive?.fail?.(e); gone(); return; }
    // At work every frame counts. At home there are far fewer: she is on the screen all day.
    const fps = me.mode !== 'home' || drag || co || me.hop > 0 ? 0 : still() ? 2 : brain?.posture === 'sleep' ? ASLEEP : brain?.doing || usedAt > now - 1500 ? LIVELY : CALM;
    if (fps && typeof setTimeout === 'function') timer = setTimeout(() => { timer = 0; raf = requestAnimationFrame(frame); }, Math.max(0, now + 1000 / fps - performance.now() - 3)); else raf = requestAnimationFrame(frame);
  }
  // Out of a wait between two frames at home: work starts now.
  const awake = () => { if (timer) { clearTimeout(timer); timer = 0; last = performance.now(); raf = requestAnimationFrame(frame); } };
  function gone() {
    if (raf) cancelAnimationFrame(raf); if (timer) clearTimeout(timer); timer = raf = 0; drag = null; me = null;
    if (kit?.leg) { kit.vrm.scene.position.set(0, 0, 0); kit.vrm.scene.rotation.z = 0; }
    co = null; petals = []; rings = []; if (cv) cv.style.display = 'none';
    R.remiLive?.rest?.(); const f = resolveEnd; resolveEnd = null; f?.();
  }

  // From home, from the air if she was being carried, or on her way out: to work from wherever she is seen now.
  function toWork() {
    if (me.mode === 'work') return;
    if (me.mode === 'out' || co) { co = null; me.show = 1; }
    Object.assign(me, { mode: 'work', y: me.y - me.hop, hop: 0, fall: 0, give: 0 }); drag = null; awake();
  }
  function put() {
    const d = drag; drag = null; if (!d || !me) return; usedAt = performance.now();
    if (!d.far) { wave(); return; }
    const a = area(); try { localStorage.setItem(SPOT, String(clamp((me.x - a.l) / Math.max(1, a.r - a.l), 0, 1))); } catch {}
  }
  const fit = (height) => clamp(height, 140, Math.max(150, innerHeight * 0.4));
  function begin(x, y, height) {
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'emma-body'; cv.setAttribute('aria-hidden', 'true'); Object.assign(cv.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '1' }); document.body.append(cv); g = cv.getContext('2d'); }
    H = fit(height); dpr = Math.min(2, window.devicePixelRatio || 1); w = Math.ceil(H * 1.7); h = Math.ceil(H * 1.5); ox = Math.round(w / 2); oy = Math.round(h * 0.88);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`; cv.style.display = 'block';
    me = { mode: 'work', calm: 0, x, y, yaw: 0, hop: 0, fall: 0, give: 0, swing: 0, sink: 0, reach: 0, side: 'right', to: null, look: null, keys: 0, tap: [0, 0], show: 0, air: false, hide: null, expr: 'neutral' };
    t = 0; last = performance.now(); raf = requestAnimationFrame(frame);
  }

  const api = {
    get active() { return !!me; },
    can: () => typeof requestAnimationFrame === 'function' && !R.game && !document.hidden && !still() && !!rig(),
    start(x, y, height = 236) {
      if (me) { home = [x, y]; toWork(); return true; }
      if (!api.can()) return false;
      begin(x, y + H * 0.45, height); me.y = y + H * 0.45; home = [x, y]; puff(x, y);
      return true;
    },
    // Here for good (or not any more). Asked again and again by the overlay: cheap when nothing changes. Work goes on.
    stay(on, height = 236) {
      stays = !!on && !document.hidden && !R.game && !!R.remiIdle && !!rig();
      if (me && me.mode === 'home' && (!stays || H !== fit(height) || dpr !== Math.min(2, window.devicePixelRatio || 1))) { awake(); run(out()); } else if (!me && stays) { begin(0, 0, height); run(arrive()); }
      return stays;
    },
    get staying() { return stays; },
    ptr(x, y) { if (x === mouse.x && y === mouse.y) return; mouse = { x, y, at: performance.now() }; },
    hit(x, y) { if (!me || me.mode !== 'home') return false; if (drag) return true; const b = me.y - me.hop, low = brain && brain.posture !== 'stand'; return Math.abs(x - me.x) < H * 0.12 && y <= b && y > b - H * (low ? 0.7 : 1); },
    play: (name) => !!me && me.mode === 'home' && !!brain?.play(name),
    step(s) { if (!me) return; toWork(); if (resolveEnd) { const f = resolveEnd; resolveEnd = null; f(false); } run(touch({ hover: false, do: 'click', lead: 330, ...s })); },
    end(x = home?.[0] ?? 0, y = home?.[1] ?? 0, { missed = false } = {}) { if (!me) return Promise.resolve(true); return new Promise((res) => { resolveEnd = (v = true) => res(v); run(leave(x, y, missed)); }); },
    drop(only) { if (me && (!only || only === me.mode)) gone(); },
    // Let go of, whatever the mouse is doing: something else needs every click.
    putDown: () => put(),
    // Her face, for what the overlay hangs beside her (a tag, a bubble).
    get head() { return me && [me.x, me.y - me.hop - H * 0.86]; },
    // For tests and pictures: where she is and what she is reaching for.
    get at() { return me && { x: me.x, y: me.y, side: me.side, to: me.to, reach: me.reach, show: me.show, keys: me.keys, expr: me.expr, rings: rings.length, mode: me.mode, hop: me.hop, calm: me.calm, doing: brain?.doing ?? null, posture: brain?.posture ?? null }; },
    stand: (x, y, height = 236) => { const was = H; H = height; const r = stand(x, y); H = was; return r; }, spotOn,
  };
  R.remiBody = api;

  // ---- picked up, put down, tapped (only at home; at work the overlay lets every click through)
  if (typeof addEventListener === 'function') {
    // What the overlay shows over her (a drawing's card, the capsule, a menu) keeps its clicks.
    const over = (x, y) => ['panelHit', 'askBarHit', 'homeHit', 'inkHit', 'notchHit'].some((n) => R[n]?.(x, y));
    const mine = (e) => (e.target === document.body || e.target === document.documentElement || e.target?.tagName === 'CANVAS') && api.hit(e.clientX, e.clientY) && !over(e.clientX, e.clientY);
    addEventListener('pointerdown', (e) => {
      if (e.button || !mine(e)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      drag = { dx: e.clientX - me.x, dy: e.clientY - (me.y - me.hop), x: e.clientX, y: e.clientY, far: false }; awake();
    }, true);
    addEventListener('contextmenu', (e) => { if (mine(e)) e.preventDefault(); }, true); // not the web page's own menu
    addEventListener('pointermove', (e) => {
      if (!drag || !me) return;
      if (!(e.buttons & 1)) { put(); return; } // let go where the page couldn't see it
      if (!drag.far && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      drag.far = true; const x = clamp(e.clientX - drag.dx, 0, innerWidth); me.pull = clamp((me.pull ?? 0) + (x - me.x) * 24, -900, 900); me.x = x; me.hop = Math.max(0, me.y - (e.clientY - drag.dy));
    }, true);
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { if (drag) put(); }, true);
    // Another screen, or its scale changed: she comes in again at the right size.
    addEventListener('resize', () => { if (me?.mode === 'home') gone(); });
  }
})();
