// Fast hands: the fast_act tool. The model gives an app and a short list of small steps in words ("click the search
// box", type, press enter) without reading the window first. For each click, this reads the window's controls, asks
// Jev (TypeSafe's choose-only model, jev.mjs; about a third of a second) which one the words mean, and has the hands
// helper click that control. Typing, keys, scrolling and waiting need no Jev.
//
// The rules, each paid for in the owner's Opensky:
// - A click's place comes from this computer's own list of controls; Jev only names a row. With "Let Jev see the
//   screen" on, a step Jev can't place from the names may be found on a picture of the window's area instead.
// - "Not in the list", "unsure" or an answer that makes no sense is never a click. The step stops with a message
//   and the model carries on with read_window and act_in_app itself.
// - Nothing is tried twice: not a click, not typing, not a question to Jev.
// - The whole list is checked before the first action, and a plan stops at the first step that fails.
// - A risky click asks Allow first (the same question as act_in_app), and the helper refuses one that wasn't asked.
// - What is typed never goes to TypeSafe, and the run log holds kinds and numbers only.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { unjson } from './draw.mjs';
import { MAX_ROWS, ask as askJev, fit, locateRequest, matchRequest, readEffect, readLocation, readMatch } from './jev.mjs';
import { rematch, sameBounds, shotFits, shotMap, toScreen } from './pointing.mjs';
import { isRiskyClick } from './safety.mjs';

export const MAX_STEPS = 16;
const KINDS = ['click', 'type', 'key', 'scroll', 'wait'];
const DIRECTIONS = ['down', 'up', 'left', 'right'];

/** Whether fast_act is offered to the model: Fast hands switched on, a TypeSafe key saved, actions allowed, and a
 *  hands helper to do them. */
export const fastReady = (config, key, handsOk) => !!config?.fastHands && !!config?.allowActions && !!key && !!handsOk;

/** The steps as fast_act runs them, or an error that names the first bad step. Only a step's own fields are kept:
 *  anything else a model adds (an id, "confirmed") is dropped here and never reaches the helper. */
export function checkPlan(steps) {
  if (!Array.isArray(steps)) throw new Error('steps must be a list of steps.');
  if (!steps.length) throw new Error('Give at least one step.');
  if (steps.length > MAX_STEPS) throw new Error(`Give at most ${MAX_STEPS} steps at a time (there are ${steps.length}).`);
  const text = (v) => (typeof v === 'string' ? v : '');
  return steps.map((s, i) => {
    const bad = (why) => { throw new Error(`Step ${i + 1}: ${why}`); };
    if (!s || typeof s !== 'object' || Array.isArray(s)) bad('not a step.');
    if (!KINDS.includes(s.do)) bad(`"${String(s.do).slice(0, 30)}" isn't a step fast_act knows (${KINDS.join(', ')}).`);
    if (s.do === 'click') {
      const target = text(s.target).trim();
      if (!target) bad('click needs target: a few words for what to click.');
      if (target.length > 200) bad('target is too long (200 characters at most).');
      if (/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(target)) bad('target must be plain words on one line.');
      return { do: 'click', target };
    }
    if (s.do === 'type') {
      if (!text(s.text)) bad('type needs text.');
      if (s.text.length > 2000) bad('text is too long (2000 characters at most).');
      return { do: 'type', text: s.text };
    }
    if (s.do === 'key') {
      const key = text(s.key).trim();
      if (!key) bad('key needs key, like enter or ctrl+a.');
      if (!/^[\x21-\x7e]{1,40}$/.test(key)) bad('key must be one key name like enter or ctrl+a.');
      return { do: 'key', key };
    }
    if (s.do === 'scroll') {
      if (!DIRECTIONS.includes(s.direction)) bad(`scroll needs direction: ${DIRECTIONS.join(', ')}.`);
      const amount = s.amount ?? 5;
      if (!Number.isInteger(amount) || amount < 1 || amount > 30) bad('amount must be a whole number from 1 to 30.');
      return { do: 'scroll', direction: s.direction, amount };
    }
    if (typeof s.seconds !== 'number' || !Number.isFinite(s.seconds)) bad('wait needs seconds.');
    if (s.seconds < 0 || s.seconds > 5) bad('seconds must be from 0 to 5.');
    return { do: 'wait', seconds: s.seconds };
  });
}

// Words that tell a kind of control, for the shortlist: "the search box" should keep the edit fields.
const ROLE_WORDS = { box: /edit|text|field|search|combo/, field: /edit|text|field|search|combo/, input: /edit|text|field|search|combo/, button: /button/, link: /link/, tab: /tab/, checkbox: /check/, menu: /menu/, switch: /switch|toggle|check/ };
const tokens = (s) => String(s ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
const FILLER = new Set(['the', 'an', 'to', 'of', 'in', 'on', 'for', 'and', 'at', 'that', 'this', 'with']);

/** At most `cap` of the controls for one request to Jev: all of them when they fit, else the ones whose label or
 *  role shares the most words with the step's target (then the ones on screen, then the earliest), still in screen
 *  order. Made on this computer; the rest of the list is not sent. → { rows, cut } */
export function shortlist(controls, target, cap = MAX_ROWS) {
  if (controls.length <= cap) return { rows: controls, cut: false };
  const want = tokens(target).filter((w) => !FILLER.has(w));
  const score = (c) => {
    const label = tokens(c.label), role = String(c.role ?? '').toLowerCase();
    let n = 0;
    for (const w of want) {
      if (label.includes(w)) n += 3;
      else if (w.length >= 3 && label.some((l) => l.startsWith(w) || w.startsWith(l))) n += 2;
      if (role.includes(w) || ROLE_WORDS[w]?.test(role)) n += 1;
    }
    return n;
  };
  const ranked = controls.map((c, i) => ({ c, i, s: score(c) })).sort((a, b) => b.s - a.s || (a.c.offscreen ? 1 : 0) - (b.c.offscreen ? 1 : 0) || a.i - b.i);
  return { rows: ranked.slice(0, cap).sort((a, b) => a.i - b.i).map((x) => x.c), cut: true };
}

/** fast_act's steps on the step trail (the checklist plan_steps draws), ticking as each is done. trail: () => the
 *  sidecar's trail. Left alone when the model already put its own plan there, and for a single step. At most eight
 *  rows show, so a longer list folds its tail into the last row. */
export function checklist(trail) {
  let ours = null, total = 0;
  const mine = () => !!ours && trail().steps === ours;
  const row = (n) => (total > 8 ? Math.min(n, 8) : n);
  return {
    start(labels) {
      const t = trail();
      if ((t.steps.length && t.steps !== ours) || labels.length < 2) { ours = null; return; }
      total = labels.length;
      t.plan({ steps: total > 8 ? [...labels.slice(0, 7), `And ${total - 7} more`] : labels });
      ours = t.steps;
    },
    now(n) { if (mine()) trail().plan({ now: [row(n)] }); },
    ok(n) {
      if (!mine()) return;
      const t = trail(), r = row(n), s = t.steps[r - 1];
      if (!s) return;
      // The folded last row stands for several steps: it is being done until the very last one is.
      if (total > 8 && r === 8 && n < total) { s.state = 'now'; t.open.add(r - 1); } else { s.state = 'ok'; s.why = ''; t.open.delete(r - 1); }
      t.send(false);
    },
    bad(n, why) { if (mine()) trail().plan({ skipped: [{ step: row(n), why: String(why ?? '') }] }); },
  };
}

// A step in a few words: for the checklist (never what is typed), and for messages to the model (its own words back).
const rowLabel = (s) => (s.do === 'click' ? `Click ${s.target}` : s.do === 'type' ? 'Type the text' : s.do === 'key' ? `Press ${s.key}` : s.do === 'scroll' ? `Scroll ${s.direction}` : 'Wait');
const inWords = (s) => (s.do === 'click' ? `click "${s.target}"` : s.do === 'key' ? `key ${s.key}` : s.do === 'scroll' ? `scroll ${s.direction}` : s.do);
const range = (a, b) => (a === b ? `step ${a}` : `steps ${a} to ${b}`);
const winRef = (id) => (/^\d+$/.test(String(id)) ? Number(id) : id);
// Every risky click asks, and an Allow is for that click alone (act_in_app's Allow covers a kind of click for a whole
// request; here the control is chosen by Jev each time, so nothing is carried over).
const ONE_CLICK = 'Allow covers this one click.';
// How far (as a share of the picture) a spot may have moved between two looks and still be the same control.
const SAME_SPOT = 0.03;
const HELD = ' A click was under way, so a mouse button may be held: clicking once clears it.';
const EFFECT_WORDS = { pay: 'buy or pay for something', delete: 'delete something', run: 'run a command', send: 'send or post something', move: 'move or rename files', agree: 'accept terms, install or grant access' };

// Why a step ended a plan. outcome: 'miss' (Jev couldn't place it; nothing was sent for it), 'refused' (the person
// said no), 'failed' or 'stopped'.
class Halt extends Error {
  constructor(outcome, reason) { super(reason); this.outcome = outcome; }
}

/** The fast_act tool. hands, confirm, launch and changesScreen are createTools' own (tools.mjs); fast holds the
 *  settings: { on(), sight(), key(), fetch?, log?, plan? (a checklist) }. */
export function createFastAct({ fast, hands, confirm, allowActions, actionsOff, launch = async () => false, changesScreen = () => {}, userName = 'The user' }) {
  const log = (line) => (fast.log ?? console.error)(`fast_act: ${line}`);
  const noPlan = { start() {}, now() {}, ok() {}, bad() {} };
  return {
    name: 'fast_act',
    description: "Fast way to do simple steps in an app: no read_window first. target: app name, 'front' or 'browser'. steps (max 16), in words: {do:'click', target:'the search box'} (a few words for one visible control), {do:'type', text} (into the field just clicked), {do:'key', key:'enter'}, {do:'scroll', direction, amount}, {do:'wait', seconds}. Stops at the first step that fails and says which steps were done: never repeat those, do the rest with read_window and act_in_app. For fill, choose, tabs, ids or anything it can't find, use act_in_app. Risky clicks ask for approval themselves.",
    parameters: z.object({
      target: z.string().optional(),
      steps: z.preprocess((v) => { const x = unjson(v); return x && typeof x === 'object' && !Array.isArray(x) ? [x] : x; }, z.array(z.object({
        do: z.enum(KINDS), target: z.string().optional(), text: z.string().optional(), key: z.string().optional(),
        direction: z.enum(DIRECTIONS).optional(), amount: z.number().int().optional(), seconds: z.number().optional(),
      })).min(1).max(MAX_STEPS)),
    }),
    executionMode: 'sequential',
    execute: async ({ target = 'front', steps: given }, ctx) => {
      // Nothing is read, sent or done unless all three hold. The model isn't offered the tool otherwise either.
      if (!allowActions()) throw new Error(actionsOff);
      if (!fast.on()) throw new Error('Fast hands is off, so fast_act did nothing. Use read_window and act_in_app.');
      const key = await fast.key();
      if (!key) throw new Error('Fast hands has no TypeSafe key saved, so fast_act did nothing. Use read_window and act_in_app.');
      let steps;
      try { steps = checkPlan(given); } catch (e) { throw new Error(`${e.message} Nothing was done.`); }

      const asked = String(target || 'front'), n = steps.length, signal = ctx?.signal;
      const spec0 = asked === 'front' || asked.startsWith('window:') ? asked : `app:${asked}`;
      const plan = fast.plan ?? noPlan, began = Date.now();
      const h = (...a) => hands(...a, ...(signal ? [signal] : []));
      // Checked before every step and after every wait: once Stop is pressed, nothing more is read, asked or sent.
      const check = () => { if (signal?.aborted) throw new Halt('stopped', 'Stopped.'); };
      let win = null, done = 0;
      const words = [];
      // Re-read before every step, every request to TypeSafe and every helper call: switching Fast hands off,
      // removing the key or switching actions off stops a run where it is. → the key as it is now.
      const stillOn = async () => {
        if (!allowActions()) throw new Halt('failed', actionsOff);
        if (!fast.on()) throw new Halt('failed', 'Fast hands was switched off, so I stopped.');
        const now = await fast.key();
        if (!now) throw new Halt('failed', 'The TypeSafe key was removed, so I stopped.');
        return now;
      };
      const appName = () => win?.app ?? asked;
      const end = (outcome) => log(`total ${Date.now() - began} ms, ${outcome}`);

      log(`started, ${n} steps`);
      plan.start(steps.map(rowLabel));

      // The controls of the window being worked in, as the helper lists them now.
      const read = async () => {
        const spec = win ? `window:${win.id}` : spec0;
        let r;
        try { r = await h('ui', spec, 'controls'); } catch (e) {
          // The app isn't open yet: open it (the open tool's own check) and read once more. Reading sends no input.
          if (win || asked === 'front' || signal?.aborted || !/No matching window/.test(String(e?.message ?? e)) || !(await launch(asked))) throw e;
          r = await h('ui', spec, 'controls');
        }
        return { window: r.window, controls: Array.isArray(r.controls) ? r.controls : [] };
      };
      const sendPlan = (sent) => {
        const where = win ? { window: winRef(win.id) } : asked === 'front' ? {} : asked.startsWith('window:') ? { window: winRef(asked.slice(7)) } : { app: asked };
        return h('act', JSON.stringify({ steps: sent, ...where }));
      };
      // The helper never types or clicks in some apps (terminals, password managers). Every window is put to it
      // once, by id, before anything about that window may leave the computer: a wait of no time runs the helper's
      // own checks and nothing else. A window the plan moves to later (alt+tab, a click that opens one) is new.
      const gated = new Set();
      const gate = async () => {
        if (gated.has(String(win.id))) return;
        const t = Date.now();
        await sendPlan([{ do: 'wait', seconds: 0 }]);
        gated.add(String(win.id));
        log(`gate, ${Date.now() - t} ms, ok`);
        check();
      };
      const gatedOrThrow = () => { if (win?.id == null || !gated.has(String(win.id))) throw new Halt('failed', "That window hasn't been checked, so nothing about it was sent."); };
      // The one way anything goes to TypeSafe: only about a window that passed the gate, only while still switched on.
      const toJev = async (req) => {
        gatedOrThrow();
        const now = await stillOn();
        check();
        const { answers } = await askJev(req, { key: now, fetch: fast.fetch, signal });
        check();
        await stillOn();
        return answers;
      };
      async function ok(question) {
        const yes = await confirm(question, ctx);
        check();
        return yes;
      }

      // Which control a click means, as one step for the helper. g.way says how it was found, for the run log.
      async function resolve(g, k) {
        const { target: want } = g.click;
        const first = await read();
        check();
        if (first.window?.id == null) throw new Halt('failed', "I couldn't tell which window that is.");
        win = first.window;
        await gate();
        let found = null;
        g.way = 'names';
        if (first.controls.length) {
          const { rows, cut } = shortlist(first.controls, want);
          if (cut) { g.way = 'shortlist'; log(`step ${k} shortlist, ${rows.length} of ${first.controls.length} controls`); }
          const req = matchRequest({ target: want, rows });
          const m = readMatch(req, await toJev(req));
          if (m.kind === 'row') found = rows[m.index - 1] ?? null;
        }
        if (found) {
          // Jev took a moment, and the page may have changed under it. Read again and find that same control where
          // it is now (as act_in_app does for read_window's ids); if it is gone, click nothing.
          const again = await read();
          check();
          const gone = () => new Halt('failed', 'The window changed while I was choosing, so that control is not where it was.');
          let live = String(again.window?.id) === String(win.id) ? rematch(found, again.controls, found.id) : null;
          if (!live) throw gone();
          const step = { do: 'click', id: live.id };
          // Risky by the control's own name (the rule act_in_app uses), or by the words of the step: Jev may have
          // matched "the button that deletes my account" to a control whose name says nothing.
          const byLabel = isRiskyClick(live.label);
          if (byLabel || isRiskyClick(want)) {
            const why = byLabel ? 'It could delete, pay, send or sign out.' : `The step was "${want}", which could delete, pay, send or sign out.`;
            if (!(await ok(`Click "${live.label}" in ${appName()}? ${why} ${ONE_CLICK}`))) throw new Halt('refused', `${userName} said no, so I didn't click "${live.label}".`);
            // The question may have been up for a while: find the control once more where it is now.
            const after = await read();
            check();
            live = String(after.window?.id) === String(win.id) ? rematch(live, after.controls, live.id) : null;
            if (!live) throw gone();
            step.id = live.id;
            // Only ever set here, after the person's Allow (or their own "Skip Allow prompts"), for a label the
            // helper would otherwise refuse.
            if (byLabel) step.confirmed = true;
          }
          return step;
        }
        const none = first.controls.length ? "I couldn't find that among the names of the controls this window lists." : 'This window lists no controls to choose from.';
        if (!fast.sight()) throw new Halt('miss', none);
        g.way = 'sight';
        return bySight(g, want);
      }

      // Jev couldn't place the step from the names and the person allowed pictures: Jev draws a box on a picture of
      // the window. On Windows the helper's picture is the window's own drawing, or, for a window that draws nothing
      // that way (some GPU apps), that area of the screen with whatever is on top of it; its answer doesn't say
      // which, so the settings and PRIVACY.md say "the window's area of the screen".
      async function picture() {
        gatedOrThrow();
        const file = path.join(os.tmpdir(), `emma-fast-${process.pid}-${Date.now()}.jpg`);
        let size, bounds, area, base64;
        try {
          const cap = await h('capture', file, `window:${win.id}`, '1568');
          size = Array.isArray(cap.pixels) && cap.pixels.length === 2 ? cap.pixels : null;
          bounds = cap.window?.bounds ?? cap.bounds;
          area = cap.area ?? bounds;
          // A picture that isn't the shape of the window would point in the wrong place, and one outside Jev's sizes
          // (a short strip of a window) would be refused: neither is sent.
          if (size && bounds && shotFits(area, ...size) && fit(...size)) base64 = (await fs.readFile(file)).toString('base64');
        } finally { await fs.rm(file, { force: true }).catch(() => {}); }
        check();
        return { size, bounds, area, base64 };
      }
      async function bySight(g, want) {
        const miss = (why) => new Halt('miss', why);
        // A box as wide as the window is one control only when it is a text field: the next step types into it.
        const field = g.rest[0]?.do === 'type';
        let shot = await picture();
        if (!shot.base64) throw miss("I couldn't find that among the names of this window's controls, and couldn't take a picture of the window that Jev can use.");
        const answers = await toJev(locateRequest({ target: want, image: { format: 'jpeg', base64: shot.base64 } }));
        let at = readLocation(answers, { field });
        if (!at) throw miss("I couldn't find that among the names of this window's controls or in a picture of it.");
        // A spot has no name to judge by. Two reasons to ask first: the step's own words are risky (the same rule as
        // for a label), or Jev doesn't say a sure "harmless" about a click there. Jev can add a reason to ask, never
        // take one away: the picture and the words it answers from could be written to steer it.
        const effect = readEffect(answers.effect), risky = isRiskyClick(want);
        if (risky || effect !== 'none') {
          const why = risky ? 'It could delete, pay, send or sign out.' : effect ? `It looks like it could ${EFFECT_WORDS[effect]}.` : "I couldn't tell what it does.";
          if (!(await ok(`Click the spot found for "${want}" in ${appName()}? ${why} ${ONE_CLICK}`))) throw new Halt('refused', `${userName} said no, so I didn't click the spot found for "${want}".`);
          // The question may have been up for a while, and the old spot may be something else by now. Look once
          // more on a new picture (deciding again before any input, not sending anything again) and click only if
          // the control is still where it was. Then the new spot is the one clicked.
          const changed = () => new Halt('failed', "The screen changed while the question was up, so I didn't click.");
          shot = await picture();
          if (!shot.base64) throw changed();
          const fresh = readLocation(await toJev(locateRequest({ target: want, image: { format: 'jpeg', base64: shot.base64 } })), { field });
          if (!fresh || Math.abs(fresh.x - at.x) > SAME_SPOT || Math.abs(fresh.y - at.y) > SAME_SPOT) throw changed();
          at = fresh;
        }
        const now = await h('locate', `window:${win.id}`).catch(() => null);
        check();
        if (!sameBounds(now?.window?.bounds, shot.bounds)) throw new Halt('failed', 'That window moved or closed after its picture was taken, so the spot is no longer right.');
        const [x, y] = toScreen(shotMap(shot.area, ...shot.size, 'pixels'), at.x * shot.size[0], at.y * shot.size[1]);
        return { do: 'click_at', x, y, global: true };
      }

      // One helper call per click: the click, then the typing, keys, scrolling and waits that follow it. (The helper
      // only lets typing follow a click at a spot inside the same call.) Steps before any click go as one call too.
      const groups = [];
      for (const [i, s] of steps.entries()) {
        if (s.do === 'click' || !groups.length) groups.push({ start: i, click: s.do === 'click' ? s : null, rest: s.do === 'click' ? [] : [s] });
        else groups.at(-1).rest.push(s);
      }

      const doneText = () => (done ? `Done before it: ${range(1, done)} (${words.join(', ')}).` : '');
      for (const g of groups) {
        const size = (g.click ? 1 : 0) + g.rest.length, k = g.start + 1, t0 = Date.now();
        let sending = false;
        const line = (i, outcome) => log(`step ${i} of ${n}, ${steps[i - 1].do}, ${i === k ? `${g.way ?? 'none'}, ${Date.now() - t0} ms` : `none, with step ${k}`}, ${outcome}`);
        try {
          check();
          await stillOn();
          plan.now(k);
          const sent = [...g.rest];
          if (g.click) {
            sent.unshift(await resolve(g, k));
          }
          check();
          await stillOn();
          if (sent.some((s) => s.do !== 'wait' && s.do !== 'type' && s.do !== 'scroll')) changesScreen();
          sending = true;
          let res;
          try { res = await sendPlan(sent); } catch (e) {
            // The app isn't open yet, so the helper did nothing: open it and send the plan, once.
            if (win || asked === 'front' || signal?.aborted || !/No matching window/.test(String(e?.message ?? e)) || !(await launch(asked))) throw e;
            res = await sendPlan(sent);
          }
          // The window the helper ended in is the one the next step works in. It is not thereby cleared: a window
          // goes through the gate by its own id before anything about it is sent.
          if (res.window?.id != null) win = res.window;
          words.push(...(Array.isArray(res.done) && res.done.length ? res.done : sent.map((s) => s.do)));
          for (let i = k; i < k + size; i++) { done = i; plan.ok(i); line(i, 'ok'); }
        } catch (e) {
          // Which step it was: the helper says how many of this call's steps it finished before the one that failed.
          const stopped = !!signal?.aborted || e?.outcome === 'stopped';
          const within = sending && Array.isArray(e?.done) ? Math.min(e.done.length, size - 1) : 0;
          if (within) { words.push(...e.done.slice(0, within)); for (let i = k; i < k + within; i++) { done = i; plan.ok(i); line(i, 'ok'); } }
          const at = k + within;
          const outcome = stopped ? 'stopped' : e instanceof Halt ? e.outcome : 'failed';
          line(at, outcome);
          end(outcome);
          if (stopped) {
            const under = sending ? ` ${range(at, k + size - 1).replace(/^s/, 'S')} ${at === k + size - 1 ? 'was under way when it stopped, so it may have happened' : 'were under way when it stopped, so some of them may have happened'}.` : '';
            const after = sending ? k + size : at;
            if (!done && !sending) return 'Stopped. Nothing was done.';
            return `Stopped.${e?.held ? HELD : ''}${done ? ` Done before that: ${range(1, done)} (${words.join(', ')}).` : ''}${under}${after <= n ? ` Not done: ${range(after, n)}.` : ''}`;
          }
          const reason = String(e?.message || 'That did not work.').replace(/^Step \d+: /, '').replace(/\s*Nothing (more )?was done\.$/, '').trim();
          plan.bad(at, reason);
          const tail = `${doneText()} Not done: ${range(at, n)}. ${done ? "Nothing more was done. Don't repeat the finished steps; for the rest use read_window and act_in_app." : 'Nothing was done. Use read_window and act_in_app for this instead.'}`.trim();
          if (outcome === 'refused') throw new Error(`${reason} ${tail}`);
          throw new Error(`Step ${at} of ${n} (${inWords(steps[at - 1])}) didn't work: ${reason}${/[.!?]$/.test(reason) ? '' : '.'} ${tail}`);
        }
      }
      end('done');
      return `In ${appName()}: ${words.join(', ')}. ${n === 1 ? 'The step is done.' : `All ${n} steps are done.`}`;
    },
  };
}
