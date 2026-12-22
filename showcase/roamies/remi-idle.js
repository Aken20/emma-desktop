// What Emma does with herself while she stands on the desktop: how she breathes, shifts her weight and looks about,
// the small things she does now and then, and when she sits down or nods off. Only numbers: remi-body.js puts them on
// the model and draws her.
//
// She is there all day, so she is quiet: standing still is never frozen, but a gesture comes only every 14 to 38
// seconds, never the same one twice running, and the big ones (a stretch, a yawn) are rare. Nobody has asked her for
// anything for three minutes: she sits for a while. The mouse hasn't moved for five: she nods off, and wakes when it does.
// API: Roamie.remiIdle.make(random) → { frame(dt, env) → pose, play(name), wake(), doing, posture }
//   env: { quiet: s since anyone used her, away: s since the mouse moved, mode: the capsule's, voice: 0..1 or null, held }
//   pose: { rot: { bone: [x, y, z] }, left, right: null or { from: bone, at: [x, y, z], w, twist, dir }, sit, shift, weight, lift,
//           toes, yaw, faces: { name: 0..1 }, mouth, lids, gaze: null or [x, y], wander }  (lengths are parts of her height)
(() => {
  const R = window.Roamie;
  if (!R) return;
  const { sin, PI, min, max } = Math, clamp = (v, a, b) => max(a, min(b, v)), smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  // In over `a` seconds, out over the last `b`: how much of a gesture shows at s of its d.
  const env = (s, d, a = 0.45, b = 0.55) => smooth(s / a) * smooth((d - s) / b);
  const add = (p, bone, x, y, z) => { const r = (p.rot[bone] ??= [0, 0, 0]); r[0] += x; r[1] += y; r[2] += z; };

  // Each: seconds, how often it is picked, and what it adds to the pose at s seconds, w of the way in.
  const CLIPS = {
    look: { d: 5.2, often: 5, f(p, s, w) { const side = s < 2.5 ? smooth(s / 0.7) * -1 : -1 + 2 * smooth((s - 2.5) / 0.9); p.gaze = [side * 0.9 * w, 0.1]; add(p, 'spine', 0, side * 0.07 * w, 0); } },
    sway: { d: 7.5, often: 4, f(p, s, w) { const q = sin(s * 2.1); p.shift += q * 0.012 * w; add(p, 'spine', 0, q * 0.1 * w, -q * 0.03 * w); add(p, 'head', 0, 0, q * 0.07 * w); hands(p, w, [0.035, 0.03, 0.1], [-0.035, 0.03, 0.1]); p.faces.happy = 0.25 * w; } },
    think: { d: 5, often: 3, f(p, s, w) { hand(p, 'right', 'head', [-0.035, -0.115, 0.075], w, 0, [0.25, 1, -0.1]); hand(p, 'left', 'chest', [-0.05, -0.1, 0.1], w * 0.9, 0); add(p, 'head', -0.04 * w, 0, -0.1 * w); p.gaze = [0.45 * w, 0.55 * w]; } },
    hair: { d: 3.8, often: 3, f(p, s, w) { hand(p, 'left', 'head', [0.09, -0.055 - 0.06 * smooth((s - 1.1) / 1.5), 0.045], w, 0, [-0.35, 1, 0.1]); add(p, 'head', 0.03 * w, 0.1 * w, 0.12 * w); p.gaze = [-0.35 * w, -0.2 * w]; p.faces.happy = 0.2 * w; } },
    toes: { d: 2.8, often: 2, f(p, s, w) { const up = smooth(s / 0.5) * smooth((2.8 - s) / 0.6); p.toes = up; add(p, 'chest', -0.05 * up, 0, 0); p.gaze = [0, 0.6 * w]; for (const [b, q] of [['left', -1], ['right', 1]]) add(p, b + 'UpperArm', 0, 0, -q * 0.22 * up); } },
    stretch: { d: 4.6, often: 1, f(p, s, w) { const t = sin(clamp((s - 1) / 2.4, 0, 1) * PI); hands(p, w, [0.035, 0.27, 0.0], [-0.035, 0.27, 0.0], 'head'); add(p, 'spine', -0.06 * w, 0, 0.09 * t); add(p, 'chest', -0.07 * w, 0, 0.05 * t); p.toes = 0.5 * t; p.lids = max(p.lids, w); p.faces.happy = 0.3 * w; } },
    yawn: { d: 3.6, often: 1, f(p, s, w) { const m = env(s, 3.6, 1.1, 1.2); hand(p, 'right', 'head', [-0.035, -0.1, 0.085], w, 0, [0.3, 1, -0.1]); add(p, 'head', -0.13 * m, 0, 0); p.mouth = max(p.mouth, 0.75 * m); p.lids = max(p.lids, m); } },
    // These two are answers, never picked by themselves.
    wave: { d: 2.6, often: 0, f(p, s, w) { hand(p, 'right', 'head', [-0.165 - 0.012 * sin(s * 11), -0.045, 0.05], w, 1, [0.25 - 0.25 * sin(s * 11), 1, 0]); add(p, 'head', 0, 0, 0.08 * w); p.faces.happy = 0.75 * w; p.gaze = [0, 0]; } },
    startle: { d: 1.1, often: 0, f(p, s, w) { p.faces.surprised = 0.7 * w; p.lift += 0.035 * sin(clamp(s / 0.32, 0, 1) * PI); p.gaze = [0, 0]; } },
  };
  // at: where her fingertips go; with dir, where her wrist goes and which way the hand points from it.
  function hand(p, side, from, at, w, twist = 0, dir = null) { if (w > 0.001) p[side] = { from, at, w, twist, dir }; }
  function hands(p, w, l, r, from = 'hips') { hand(p, 'left', from, l, w); hand(p, 'right', from, r, w); }

  const SIT_AFTER = 180, SIT_FOR = [100, 240], SLEEP_AFTER = 300;
  R.remiIdle = { CLIPS, SIT_AFTER, SLEEP_AFTER, make(random = Math.random) {
    const between = (a, b) => a + random() * (b - a);
    let t = random() * 50, clip = null, s = 0, next = between(5, 12), was = null, sit = 0, posture = 'stand', since = 0, sitFor = 0, nap = 0, blink = 2, talk = 0, listen = 0, think = 0, held = 0, wander = [0, 0], wanderAt = 0, turn = 0;
    const play = (name) => { if (!CLIPS[name]) return false; clip = name; s = 0; return true; };
    const pick = () => {
      // Sitting or half asleep she does only what can be done like that.
      const can = Object.keys(CLIPS).filter((n) => CLIPS[n].often && n !== was && (posture === 'stand' || !['toes', 'sway', 'stretch'].includes(n)));
      let r = random() * can.reduce((a, n) => a + CLIPS[n].often, 0);
      was = can.find((n) => (r -= CLIPS[n].often) < 0) ?? can[0]; play(was);
    };
    const stand = () => { if (posture !== 'stand') { posture = 'stand'; since = 0; } };
    return {
      play, get doing() { return clip; }, get posture() { return posture; },
      wake() { const slept = posture === 'sleep'; stand(); next = max(next, 6); if (slept) play('startle'); return slept; },
      frame(dt, e = {}) {
        t += dt; since += dt; blink -= dt; if (blink < 0) blink = between(2, 5.5);
        const busy = e.mode === 'listen' || e.mode === 'think' || e.mode === 'tool' || e.mode === 'ask' || e.voice != null, k = (rate) => min(1, dt * rate);
        // ---- standing, sitting, asleep
        if (busy || e.held) stand();
        else if (posture === 'stand') { if (e.away > SLEEP_AFTER) { posture = 'sleep'; since = 0; clip = null; } else if (e.quiet > SIT_AFTER && since > SIT_AFTER && !clip) { posture = 'sit'; since = 0; sitFor = between(...SIT_FOR); } }
        else if (posture === 'sit') { if (e.away > SLEEP_AFTER) { posture = 'sleep'; clip = null; } else if (since > sitFor || e.quiet < 1) stand(); }
        else if (e.away < 1) { stand(); play('startle'); }
        sit = clamp(sit + (posture === 'stand' ? -dt / 0.9 : dt / 1.3), 0, 1); nap += ((posture === 'sleep' ? 1 : 0) - nap) * k(1.4);
        talk += ((e.voice != null ? 1 : 0) - talk) * k(6); listen += ((e.mode === 'listen' ? 1 : 0) - listen) * k(5); think += ((e.voice == null && (e.mode === 'think' || e.mode === 'tool') ? 1 : 0) - think) * k(4); held += ((e.held ? 1 : 0) - held) * k(12);

        const p = { rot: {}, left: null, right: null, sit: smooth(sit), shift: 0, weight: 0, lift: 0, toes: 0, yaw: 0, wander: [0, 0], faces: {}, mouth: 0, lids: 0, gaze: null }, up = (1 - p.sit) * (1 - held);
        // ---- always: breath, weight from foot to foot, a head that is never quite still
        const breath = sin(t * (1.75 - 0.7 * nap)), w1 = sin(t * 0.31) + 0.35 * sin(t * 0.83 + 1), w2 = sin(t * 0.43 + 2);
        p.shift += clamp(w1, -1, 1) * 0.011 * up; p.weight = clamp(w1 * 1.3, -1, 1) * up; turn += ((posture === 'stand' ? w2 * 0.1 : 0.34) - turn) * k(2); p.yaw = turn * (1 - held);
        add(p, 'spine', 0.015 + 0.05 * p.sit, 0, -clamp(w1, -1, 1) * 0.022 * up); add(p, 'chest', breath * 0.016, 0, 0); add(p, 'head', 0.012 * sin(t * 0.7), 0.02 * sin(t * 0.52), 0.022 * sin(t * 0.37) + 0.02 * w2);
        for (const [side, q] of [['left', -1], ['right', 1]]) { add(p, side + 'Shoulder', 0, 0, q * -0.012 * breath); add(p, side + 'UpperArm', 0.05, 0, q * (1.22 + breath * 0.012 - 0.55 * held)); add(p, side + 'LowerArm', 0, q * (0.26 + 0.05 * sin(t * 0.6 + q)), 0); add(p, side + 'Hand', 0, 0, q * 0.06); }
        // Her eyes wander a little by themselves; remi-body.js has them follow the mouse when it is near.
        if ((wanderAt -= dt) < 0) { wanderAt = between(1.6, 5); wander = random() < 0.45 ? [0, 0] : [between(-0.4, 0.4), between(-0.15, 0.25)]; }
        p.wander = wander;
        // ---- sitting: hands in her lap; asleep: her head sinks
        if (p.sit > 0.01) hands(p, p.sit, [0.03, 0.03, 0.13], [-0.03, 0.03, 0.13]);
        add(p, 'head', 0.3 * nap + 0.03 * nap * breath, 0, 0.13 * nap); add(p, 'neck', 0.16 * nap, 0, 0);
        // ---- a small thing now and then
        const free = !busy && !e.held && posture !== 'sleep';
        if (clip) { const c = CLIPS[clip]; s += dt; if (s >= c.d || (c.often && !free)) { clip = null; next = between(14, 38); } else c.f(p, s, env(s, c.d)); }
        else if (free && (next -= dt) < 0) pick();
        // ---- with you: listening, thinking, talking
        if (listen > 0.01) { add(p, 'head', 0.03 * listen, 0, 0.13 * listen); add(p, 'spine', 0.05 * listen, 0, 0); hands(p, listen, [0.03, 0.08, 0.11], [-0.03, 0.08, 0.11]); p.faces.happy = max(p.faces.happy ?? 0, 0.2 * listen); }
        if (think > 0.01) CLIPS.think.f(p, 2, think);
        if (talk > 0.01) { const g = 0.5 + 0.5 * sin(t * 2.3) * sin(t * 0.9 + 1); hand(p, 'right', 'chest', [-0.12, -0.05 + 0.045 * g, 0.12], talk * (0.55 + 0.45 * g), 0); add(p, 'head', 0.03 * sin(t * 3.1) * talk, 0.05 * sin(t * 1.3) * talk, 0.04 * sin(t * 1.9) * talk); p.mouth = max(p.mouth, clamp((e.voice ?? 0) * 1.1, 0, 0.85)); p.faces.happy = max(p.faces.happy ?? 0, 0.15 * talk); }
        if (listen + talk > 0.3) p.gaze = [0, 0];
        if (held > 0.01) p.faces.surprised = max(p.faces.surprised ?? 0, 0.45 * held);
        p.lids = max(p.lids, nap, blink < 0.13 ? 1 - Math.abs(blink / 0.065 - 1) : 0); p.held = held;
        return p;
      },
    };
  } };
})();
