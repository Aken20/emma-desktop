// Emma as herself: the look "remi". It shows still pictures of her (roamies/emma/*.webp: six expressions, eyes open
// and closed, a speaking mouth), cross-fading with the state the kit hands every look each frame, in her own colours
// on a lit disc with a cream rim so she reads on any window. At the two small sizes a face-only crop fills the disc.
// On the desktop, when her model is on this computer, remi-live.js draws her live in place of the bust; whenever
// that isn't there or fails, these pictures are what shows.
// A look is { body(k, cx, cy, radius, st), cursor(k, cx, cy, hx, hy, st) } (people.js); k is { ctx } for drawing or
// { put, L, th } for an LED grid, where she has no picture and the blob stands in.
// Also here, for the pages that show her as a picture rather than through a kit (the settings panel, the setup
// guide): Roamie.remi.portrait(box) and Roamie.remi.pose(st).
(() => {
  const R = window.Roamie, T = window.EmmaTheme;
  if (!R) return;
  const EXPRESSIONS = ['neutral', 'happy', 'sad', 'angry', 'relaxed', 'surprised'];
  // The voice's feeling while she talks (agent.js FEEL), and the kit's little acts, as one of her six expressions.
  const FEEL = { joy: 'happy', laugh: 'happy', warm: 'relaxed', sad: 'sad', cry: 'sad', tired: 'sad', angry: 'angry', shout: 'angry',
    surprised: 'surprised', scared: 'surprised', smug: 'relaxed', curious: 'neutral', flat: 'neutral', determined: 'neutral' };
  const ACT = { wave: 'happy', hype: 'happy', motivate: 'happy', upset: 'sad', remind: 'surprised' };
  const TALKING = new Set(['talk1', 'talk2', 'shout']);

  // What to show for a state: { expr, eyes: 'open' | 'closed', speaking, key }. key names the picture.
  function pose(st = {}) {
    const expr = FEEL[st.feel] ?? ACT[st.act]
      ?? (st.brow === 'angry' ? 'angry' : st.brow === 'sad' || st.mouth === 'frown' ? 'sad'
        : st.dizzy > 0.5 || st.wide > 0.5 || st.mouth === 'o' ? 'surprised'
        : st.happy > 0.5 || st.mouth === 'grin' ? 'happy' : st.sleepy > 0.5 ? 'relaxed' : 'neutral');
    const closed = st.sleepy > 0.5 || (st.open ?? 1) < 0.5;
    // Her mouth follows her voice when there is one, else the letters as they arrive.
    const speaking = st.voice != null ? st.mode === 'talk' && st.voice > 0.22 : TALKING.has(st.mouth);
    return { expr, eyes: closed ? 'closed' : 'open', speaking, key: `${expr}-${speaking ? 'speaking' : closed ? 'closed' : 'open'}` };
  }

  // ---- the pictures: loaded once, the first time one is asked for
  const base = typeof document !== 'undefined' && typeof document.currentScript?.src === 'string' && document.currentScript.src
    ? new URL('emma/', document.currentScript.src).href : 'roamies/emma/';
  const url = (kind, key) => `${base}${kind}-${key}.webp`;
  const pics = new Map();
  const pic = (kind, key) => {
    if (typeof Image === 'undefined') return null;
    const id = `${kind}-${key}`;
    let p = pics.get(id);
    if (!p) { p = new Image(); p.decoding = 'async'; p.src = url(kind, key); pics.set(id, p); }
    return p.complete && p.naturalWidth ? p : null;
  };
  // Every picture of one kind, so the first change of expression has its picture ready.
  const warmed = new Set();
  const warm = (kind) => { if (warmed.has(kind)) return; warmed.add(kind); for (const e of EXPRESSIONS) for (const v of ['open', 'closed', 'speaking']) if (kind !== 'hero' || v !== 'speaking') pic(kind, `${e}-${v}`); };

  const C = T?.color ?? { glow: '#5A4674', surface: '#2A2238', cream: '#FFF3E6', bg: '#1E1829', ink: '#2B1F3A', white: '#FFFFFF' };
  const rgba = T?.rgba ?? ((h, a) => `rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')},${a})`);
  // One cross-fade per canvas: what's showing, what it's turning into, and how far along.
  const fades = new WeakMap();
  const FADE = 0.16, FLAP = 0.05;
  function fadeFor(ctx, key, st) {
    let f = fades.get(ctx);
    if (!f) { f = { now: key, was: null, u: 1 }; fades.set(ctx, f); }
    if (key !== f.now) {
      // A blink and a syllable are quick; a change of feeling takes a moment.
      const quick = key.split('-')[0] === f.now.split('-')[0];
      f.was = f.u >= 1 ? f.now : f.was; f.now = key; f.u = st.reduced ? 1 : 0; f.dur = quick ? FLAP : FADE;
    }
    if (f.u < 1) f.u = Math.min(1, f.u + (st.dt ?? 1 / 60) / (f.dur ?? FADE));
    return f;
  }

  // Her place: a lit plum disc, a cream ring and a dark one outside it (the rim that shows on any window).
  function disc(ctx, cx, cy, r) {
    const ring = Math.max(2, r * 0.07), edge = Math.max(1.5, r * 0.06);
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r + ring + edge, 0, Math.PI * 2); ctx.fillStyle = rgba(C.bg, 0.75); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r + ring, 0, Math.PI * 2); ctx.fillStyle = C.cream; ctx.fill();
    const g = ctx.createRadialGradient(cx, cy - r * 0.4, 0, cx, cy, r);
    g.addColorStop(0, C.glow); g.addColorStop(0.78, C.surface); g.addColorStop(1, C.surface);
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.restore();
  }
  // Until her pictures are in (or where there are none): two eyes and a smile, so the disc is never empty.
  function standIn(ctx, cx, cy, r) {
    ctx.save(); ctx.fillStyle = C.cream; ctx.strokeStyle = C.cream; ctx.lineWidth = Math.max(1.5, r * 0.07);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(cx + s * r * 0.3, cy - r * 0.1, Math.max(1.2, r * 0.07), 0, Math.PI * 2); ctx.fill(); }
    ctx.beginPath(); ctx.arc(cx, cy + r * 0.12, r * 0.3, 0.25 * Math.PI, 0.75 * Math.PI); ctx.stroke();
    ctx.restore();
  }
  function draw(ctx, cx, cy, r, st) {
    // still: a small copy of her elsewhere (the capsule), which is always the face picture, whatever the screen's scale.
    const small = r < 30 || !!st.still, kind = small ? 'face' : 'bust', p = pose(st), f = fadeFor(ctx, p.key, st);
    warm(kind);
    disc(ctx, cx, cy, r);
    // Live, when her model is on this computer (remi-live.js): the same frame, drawn fresh. Else the stills.
    const live = small ? null : R.remiLive?.frame?.(st, r);
    const now = live ?? pic(kind, f.now), was = live || f.u >= 1 ? null : pic(kind, f.was);
    if (!now && !was) { standIn(ctx, cx, cy, r); return; }
    ctx.save();
    ctx.beginPath();
    if (small) ctx.arc(cx, cy, r, 0, Math.PI * 2);
    else {
      // Her head rises out of the ring: open above the disc's middle, cut to the disc below it.
      const top = cy - r * 1.28;
      ctx.moveTo(cx - r, cy); ctx.lineTo(cx - r, top); ctx.lineTo(cx + r, top); ctx.lineTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI);
    }
    ctx.clip();
    // A slow breath, so a still picture isn't frozen.
    const breath = small || st.reduced ? 1 : 1 + 0.008 * Math.sin((st.t ?? 0) * 1.7);
    const side = small ? r * 2 : r * 2.24 * breath, x = cx - side / 2, y = small ? cy - r : cy + r * 0.96 - side;
    // A soft cream light round her, where her hair meets a dark window.
    if (!small) { ctx.shadowColor = rgba(C.cream, 0.5); ctx.shadowBlur = Math.max(2, r * 0.06); }
    const a = ctx.globalAlpha ?? 1;
    if (was) { ctx.globalAlpha = a; ctx.drawImage(was, x, y, side, side); ctx.shadowColor = 'transparent'; }
    if (now) { ctx.globalAlpha = a * (was ? f.u : 1); ctx.drawImage(now, x, y, side, side); }
    ctx.restore();
  }

  const blob = () => R.classic;
  R.people = R.people ?? {};
  R.people.remi = {
    body(k, cx, cy, radius, st) { if (k.ctx) draw(k.ctx, cx, cy, radius, st); else blob()?.body(k, cx, cy, radius, st); },
    cursor(k, cx, cy, hx, hy, st) { if (k.ctx) draw(k.ctx, cx, cy, 13, st); else blob()?.cursor(k, cx, cy, hx, hy, st); },
    // Her face shows what an act means, so the kit adds no LED icon over her head.
    icons: false,
    // Her hands, when an act brings them out: cream, in her ink.
    hands: { ACC: C.cream, HOT: C.white, INKDARK: C.ink },
  };

  // ---- her picture in a page: two stacked <img> that cross-fade, and a blink now and then
  // box: an element to fill. kind: 'hero' (large) or 'bust'. Returns { show(expr), speak(on), stop() }.
  function portrait(box, { kind = 'hero', blink = true } = {}) {
    const imgs = [0, 1].map(() => { const i = document.createElement('img'); i.alt = ''; i.decoding = 'async'; i.draggable = false; i.className = 'emma-pic'; box.append(i); return i; });
    const still = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let top = 0, expr = 'neutral', eyes = 'open', speaking = false, shown = null, timer = 0;
    warm(kind);
    const paint = () => {
      const key = `${expr}-${speaking && kind !== 'hero' ? 'speaking' : eyes}`;
      if (key === shown) return;
      // A blink swaps in place; a new expression fades in over the old one.
      const fade = shown != null && shown.split('-')[0] !== expr && !still();
      shown = key;
      if (fade) top = 1 - top;
      imgs[top].src = url(kind, key);
      imgs[top].classList.add('on'); imgs[1 - top].classList.toggle('on', false);
    };
    const blinkSoon = () => { timer = setTimeout(() => { eyes = 'closed'; paint(); timer = setTimeout(() => { eyes = 'open'; paint(); blinkSoon(); }, 130); }, 2600 + Math.random() * 3200); };
    paint();
    if (blink && !still()) blinkSoon();
    return {
      show(e) { expr = EXPRESSIONS.includes(e) ? e : 'neutral'; paint(); },
      speak(on) { speaking = !!on; paint(); },
      stop() { clearTimeout(timer); },
    };
  }

  R.remi = { EXPRESSIONS, pose, url, portrait };
})();
