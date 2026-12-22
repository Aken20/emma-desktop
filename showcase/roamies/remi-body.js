// Emma at work: when she clicks or types in another app, she leaves her disc, comes over whole, and puts her finger
// on each thing at the moment it is really pressed. Drawn from her live model (remi-live.js) in a small canvas of its
// own that moves with her; the disc is hidden meanwhile and comes back when she does.
//
// The helper says where a step lands and waits `lead` ms before doing it (ROAMIES_LEAD), so the whole of her move
// fits in that time: near by she hops over, far away she vanishes in petals and appears there. She never shows a
// touch the helper didn't announce, and a run that didn't work ends with her looking sorry.
//
// The camera is flat, so a pixel on the screen is a point in her world and her fingertip lands where it is told.
// API: Roamie.remiBody.can() → she could come now (starts loading her if need be) · .start(x, y, height) from a spot
// (her disc) · .step({ x, y, w, h, do, lead, hover }) · .end(x, y, { missed }) → resolves once she is home ·
// .drop() gone at once · .active
(() => {
  const R = window.Roamie;
  if (!R || typeof document === 'undefined') return;
  const C = window.EmmaTheme?.color ?? {};
  const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, u) => a + (b - a) * u, ease = (u) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);
  const SHOULDER = 0.8, REACH = 0.335, OUT = 0.055; // of her height: where her shoulder is, how far a fingertip gets, how far out the shoulder is
  const FIELDS = new Set(['type', 'fill', 'set', 'focus']), TYPES = new Set(['type', 'fill', 'set']);
  const NEAR = 260, LAND = 0.03; // px she hops rather than vanishes; seconds left so the touch is on screen in time

  let kit = null, cv = null, g = null, raf = 0, last = 0, t = 0, home = null;
  let H = 236, w = 0, h = 0, ox = 0, oy = 0, dpr = 1;
  let me = null, co = null, petals = [], rings = [], resolveEnd = null, blinkAt = 2;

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
    const cam = new V.OrthographicCamera(-1, 1, 1, -1, 0.1, 50); cam.position.set(0, 0, 10);
    kit = { ...b, bone, arm, tall, cam };
    R.remiLive.rest?.(); // measured in the T pose: her disc's picture gets its own pose back
    return kit;
  }
  function aim(node, sign, dir) {
    const { V, vrm } = kit, sq = vrm.scene.getWorldQuaternion(new V.Quaternion());
    const q = new V.Quaternion().setFromUnitVectors(new V.Vector3(sign, 0, 0).applyQuaternion(sq), dir.clone().normalize()).multiply(sq);
    node.parent.updateWorldMatrix(true, false);
    node.quaternion.copy(node.parent.getWorldQuaternion(new V.Quaternion()).invert().multiply(q)); node.updateWorldMatrix(false, true);
  }
  function reach(side, to, amount, point = true) {
    const { V, bone, arm } = kit, { up, lo, sign, finger } = arm[side], nodes = ['UpperArm', 'LowerArm', 'Hand'].map((n) => bone(side + n)), [U, L, D] = nodes;
    U.updateWorldMatrix(true, true);
    const rest = nodes.map((n) => n.quaternion.clone()), S = U.getWorldPosition(new V.Vector3()), full = to.clone().sub(S), dir = full.clone().normalize();
    const d = clamp(full.length() - finger, 0.05, (up + lo) * 0.995), wrist = S.clone().addScaledVector(dir, d);
    const a = (up * up - lo * lo + d * d) / (2 * d), bend = Math.sqrt(Math.max(0, up * up - a * a));
    const pole = new V.Vector3(sign * 0.35, -1, -0.35); pole.sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
    const elbow = S.clone().addScaledVector(dir, a).addScaledVector(pole, bend);
    aim(U, sign, elbow.clone().sub(S)); aim(L, sign, wrist.clone().sub(elbow)); aim(D, sign, to.clone().sub(wrist));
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
    puff(me.x, me.y - H * 0.45); yield* over(0.16, (u) => { me.show = 1 - u; }); puff(x, y);
  }
  const run = (gen) => { spill = 0; co = gen; co.next(); };

  // ---- a frame
  function pose(dt) {
    const { V, vrm, renderer, scene, gaze, bone, cam, tall } = kit, u = H / tall, P = (x, y, z) => new V.Vector3((x - me.x) / u, (me.y - me.hop - y) / u, z);
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (kit.pw !== pw || kit.ph !== ph || renderer.domElement.width !== pw || renderer.domElement.height !== ph) { renderer.setPixelRatio(1); renderer.setSize(pw, ph, false); kit.pw = pw; kit.ph = ph; }
    Object.assign(cam, { left: -ox / u, right: (w - ox) / u, top: oy / u, bottom: (oy - h) / u }); cam.updateProjectionMatrix();
    vrm.humanoid.resetNormalizedPose(); vrm.scene.rotation.y = me.yaw;
    const breath = Math.sin(t * 1.7), set = (n, x, y, z) => bone(n)?.rotation.set(x, y, z);
    set('spine', 0.02, 0, (me.side === 'right' ? 1 : -1) * me.reach * 0.08); set('chest', breath * 0.014, 0, 0);
    for (const [s, q] of [['left', -1], ['right', 1]]) { set(s + 'UpperArm', 0, 0, q * (1.2 + breath * 0.01 - clamp(me.hop / 60, 0, 0.5))); set(s + 'LowerArm', 0, q * 0.3, 0); }
    vrm.scene.updateMatrixWorld(true);
    if (me.keys > 0.01) { const c = (bone('chest') ?? bone('spine')).getWorldPosition(new V.Vector3()); reach('left', new V.Vector3(c.x + 0.1 + me.yaw * 0.25, c.y - 0.1 - me.tap[0] * 0.035, 0.42), me.keys, false); reach('right', new V.Vector3(c.x - 0.1 + me.yaw * 0.25, c.y - 0.1 - me.tap[1] * 0.035, 0.42), me.keys, false); }
    if (me.to && me.reach > 0.01) reach(me.side, P(me.to[0], me.to[1], 0.06), me.reach);
    const want = me.look ? P(me.look[0], me.look[1], 1.6) : new V.Vector3(0, tall * 0.86, 6); gaze.position.lerp(want, Math.min(1, dt * 14));
    const hp = bone('head').getWorldPosition(new V.Vector3()), v = gaze.position.clone().sub(hp), yaw = clamp(Math.atan2(v.x, v.z) - me.yaw, -0.9, 0.9), pitch = clamp(-Math.atan2(v.y, Math.hypot(v.x, v.z)), -0.5, 0.5);
    set('neck', pitch * 0.35, yaw * 0.35, 0); set('head', pitch * 0.4, yaw * 0.4, 0);
    const em = vrm.expressionManager;
    if (em) { for (const [n, to] of [['happy', 0], ['angry', 0], ['surprised', 0], ['sad', me.expr === 'sad' ? 0.8 : 0], ['relaxed', me.expr === 'relaxed' ? 0.6 : 0]]) { const c = em.getValue(n) ?? 0; em.setValue(n, c + (to - c) * Math.min(1, dt * 9)); } em.setValue('blink', blinkAt < 0.13 ? 1 - Math.abs(blinkAt / 0.065 - 1) : 0); em.setValue('aa', 0); }
    vrm.update(dt); renderer.render(scene, cam);
    return renderer.domElement;
  }
  function paint(pic) {
    // Her canvas goes where she is; what trails behind (petals, rings) is drawn while it is within reach of it.
    const X = Math.round(me.x - ox), Y = Math.round(me.y - me.hop - oy);
    cv.style.transform = `translate(${X}px, ${Y}px)`;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const k = clamp(me.show, 0, 1);
    if (me.air && k > 0) { g.save(); g.globalAlpha = k; g.fillStyle = C.cream; g.strokeStyle = C.accent; g.lineWidth = 2; g.beginPath(); g.ellipse(ox, oy + me.hop + 2, H * 0.18, H * 0.036, 0, 0, 7); g.fill(); g.stroke(); g.restore(); }
    g.save(); if (me.hide != null) { g.beginPath(); g.rect(0, 0, w, me.hide - Y); g.clip(); }
    g.globalAlpha = k; g.translate(ox, oy); const z = 0.86 + 0.14 * k; g.scale(z, z); g.translate(-ox, -oy);
    g.shadowColor = C.cream; g.shadowBlur = 2 * dpr; g.drawImage(pic, 0, 0, w, h); g.restore();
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
    if (co?.next(dt).done) { co = null; if (resolveEnd) { gone(); return; } }
    try { if (!rig()) { gone(); return; } paint(pose(dt)); } catch (e) { R.remiLive?.fail?.(e); gone(); return; }
    raf = requestAnimationFrame(frame);
  }
  function gone() {
    if (raf) cancelAnimationFrame(raf); raf = 0; me = null; co = null; petals = []; rings = []; if (cv) cv.style.display = 'none';
    R.remiLive?.rest?.(); const f = resolveEnd; resolveEnd = null; f?.();
  }

  const api = {
    get active() { return !!me; },
    can: () => typeof requestAnimationFrame === 'function' && !R.game && !document.hidden && !still() && !!rig(),
    start(x, y, height = 236) {
      if (me) return true;
      if (!api.can()) return false;
      if (!cv) { cv = document.createElement('canvas'); cv.id = 'emma-body'; cv.setAttribute('aria-hidden', 'true'); Object.assign(cv.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '1' }); document.body.append(cv); g = cv.getContext('2d'); }
      H = clamp(height, 140, Math.max(150, innerHeight * 0.4)); dpr = Math.min(2, window.devicePixelRatio || 1); w = Math.ceil(H * 1.7); h = Math.ceil(H * 1.5); ox = Math.round(w / 2); oy = Math.round(h * 0.88);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`; cv.style.display = 'block';
      me = { x, y: y + H * 0.45, yaw: 0, hop: 0, reach: 0, side: 'right', to: null, look: null, keys: 0, tap: [0, 0], show: 0, air: false, hide: null, expr: 'neutral' };
      home = [x, y]; puff(x, y); t = 0; last = performance.now(); raf = requestAnimationFrame(frame);
      return true;
    },
    step(s) { if (!me) return; if (resolveEnd) { const f = resolveEnd; resolveEnd = null; f(false); } run(touch({ hover: false, do: 'click', lead: 330, ...s })); },
    end(x = home?.[0] ?? 0, y = home?.[1] ?? 0, { missed = false } = {}) { if (!me) return Promise.resolve(true); return new Promise((res) => { resolveEnd = (v = true) => res(v); run(leave(x, y, missed)); }); },
    drop() { if (me) gone(); },
    // Her face, for what the overlay hangs beside her (a tag, a bubble).
    get head() { return me && [me.x, me.y - me.hop - H * 0.86]; },
    // For tests and pictures: where she is and what she is reaching for.
    get at() { return me && { x: me.x, y: me.y, side: me.side, to: me.to, reach: me.reach, show: me.show, keys: me.keys, expr: me.expr, rings: rings.length }; },
    stand: (x, y, height = 236) => { const was = H; H = height; const r = stand(x, y); H = was; return r; }, spotOn,
  };
  R.remiBody = api;
})();
