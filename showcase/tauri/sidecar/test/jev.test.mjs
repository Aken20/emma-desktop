// Jev (TypeSafe's choose-only model) as jev.mjs asks it: what a request holds, how an answer is read, and where
// the key may go. Everything here uses a fake fetch: no network. Run: npm test
import assert from 'node:assert/strict';
import { ENDPOINT, KEY_CHECK, MAX_ROWS, ask, checkKey, fit, locateRequest, looksLikeKey, matchRequest, readEffect, readLocation, readMatch } from '../jev.mjs';

const KEY = 'apikey_test_0000';
const rows = [{ role: 'button', label: 'Search' }, { role: 'edit', label: 'Search box' }, { role: 'button', label: 'Delete all' }];
const even = (ids, pick, p = 0.9) => Object.fromEntries(ids.map((id) => [id, id === pick ? p : (1 - p) / (ids.length - 1)]));
const picked = (req, pick, p = 0.9, confidence = p) => ({ choice: pick, confidence, probabilities: even(Object.keys(req.questions.target.criteria), pick, p) });

// ---- the request for "which control is it"
{
  const req = matchRequest({ target: 'the search box', rows });
  assert.deepEqual(req.state.controls, [{ index: '1', role: 'button', label: 'Search' }, { index: '2', role: 'edit', label: 'Search box' }, { index: '3', role: 'button', label: 'Delete all' }]);
  assert.deepEqual(Object.keys(req.questions.target.criteria), ['1', '2', '3', 'NONE'], 'every row, and a way to say it is not there');
  assert.equal(req.questions.target.type, 'choice');
  assert.equal(req.questions.target.instructions.target, 'the search box');
  // One question and nothing else: whether a named control is risky is decided on this computer, by its label
  // (safety.mjs), exactly as for act_in_app.
  assert.deepEqual(Object.keys(req.questions), ['target']);
  assert.ok(!req.assets, 'no picture in a request about names');
  assert.match(req.model, /^jev-\d/, 'a pinned model, not a moving alias');
  // Only role and label go: a field's value, its place on screen and its id stay here.
  const full = matchRequest({ target: 'x', rows: [{ id: 7, role: 'edit', label: 'Email', value: 'me@example.com', bounds: [1, 2, 3, 4], focused: true }] });
  assert.ok(!JSON.stringify(full).includes('me@example.com'));
  assert.deepEqual(full.state.controls, [{ index: '1', role: 'edit', label: 'Email' }]);
  // Never more rows than Jev takes.
  const many = Array.from({ length: 200 }, (_, i) => ({ role: 'button', label: `B${i}` }));
  const big = matchRequest({ target: 'x', rows: many });
  assert.equal(big.state.controls.length, MAX_ROWS);
  assert.equal(MAX_ROWS, 128);
  assert.deepEqual(Object.keys(big.questions), ['target']);
  // A label is cut, so one huge label can't fill the request.
  assert.ok(matchRequest({ target: 'x', rows: [{ role: 'a', label: 'y'.repeat(5000) }] }).state.controls[0].label.length <= 120);
}

// ---- reading the answer: only a sure pick of an offered row is a row
{
  const req = matchRequest({ target: 'the search box', rows });
  assert.deepEqual(readMatch(req, { target: picked(req, '2') }), { kind: 'row', index: 2, confidence: 0.9 });
  assert.deepEqual(readMatch(req, { target: picked(req, 'NONE') }), { kind: 'none' });
  assert.deepEqual(readMatch(req, { target: picked(req, 'NONE', 0.4) }), { kind: 'none' }, 'a weak "not there" is still no row');
  assert.deepEqual(readMatch(req, { target: picked(req, '2', 0.5) }), { kind: 'unsure' });
  assert.deepEqual(readMatch(req, { target: picked(req, '2', 0.9, 0.3) }), { kind: 'unsure' }, 'as sure as the lower of the two numbers');
  // Anything odd is no answer at all.
  for (const bad of [null, {}, { target: null }, { target: { choice: '9', confidence: 1, probabilities: even(['1', '2', '3', 'NONE'], '1') } },
    { target: { choice: '2', confidence: 0.9 } }, { target: { choice: '2', confidence: 0.9, probabilities: { 1: 0.5, 2: 0.9 } } },
    { target: { choice: '1', confidence: 0.9, probabilities: even(['1', '2', '3', 'NONE'], '2') } },
    { target: { choice: '2', confidence: 'high', probabilities: even(['1', '2', '3', 'NONE'], '2') } }]) {
    assert.deepEqual(readMatch(req, bad), { kind: 'invalid' }, JSON.stringify(bad));
  }
  // A weak "harmless" is the only warning for a button whose name says nothing: it becomes the likeliest costly effect.
  const p = { none: 0.5, pay: 0.3, delete: 0.1, run: 0.05, send: 0.05, move: 0, agree: 0 };
  assert.equal(readEffect({ choice: 'none', confidence: 0.5, probabilities: p }), 'pay');
  assert.equal(readEffect({ choice: 'none', confidence: 0.9, probabilities: { ...p, none: 0.9, pay: 0, delete: 0, run: 0.05 } }), 'none');
  assert.equal(readEffect({ choice: 'none' }), null);
  assert.equal(readEffect(undefined), null);
}

// ---- finding by sight
{
  const image = { format: 'jpeg', base64: 'AAAA' };
  const req = locateRequest({ target: 'the play button', image });
  assert.deepEqual(Object.keys(req.questions).sort(), ['effect', 'present', 'where']);
  assert.equal(req.questions.present.type, 'noul');
  assert.equal(req.questions.where.type, 'box');
  const [name] = Object.keys(req.assets);
  assert.deepEqual(req.assets[name], { type: 'image', format: 'jpg', data_base64: 'AAAA' });
  assert.equal(req.state.screen, name);
  assert.throws(() => locateRequest({ target: 'x', image: { format: 'gif', base64: 'AAAA' } }), /PNG or JPEG/);

  const box = (left, top, right, bottom, confidence = 0.9) => ({ box: { left, top, right, bottom }, confidence });
  const there = { noul: 0.9 };
  assert.deepEqual(readLocation({ present: there, where: box(0.4, 0.4, 0.6, 0.5) }), { x: 0.5, y: 0.45, w: 0.2, h: 0.1, confidence: 0.9 });
  assert.equal(readLocation({ present: { noul: 0.3 }, where: box(0.4, 0.4, 0.6, 0.5) }), null, 'not sure it is there: no place');
  assert.equal(readLocation({ present: there, where: box(0.4, 0.4, 0.6, 0.5, 0.4) }), null, 'not sure of the box: no place');
  assert.equal(readLocation({ present: there, where: { box: { left: 0.4, top: 0.4, right: 0.6, bottom: 0.5 } } }), null, 'a box with no confidence is not sure enough to click');
  assert.equal(readLocation({ present: there, where: box(0.4, 0.4, 0.401, 0.5) }), null, 'a sliver');
  assert.equal(readLocation({ present: there, where: box(0, 0, 1, 1) }), null, 'the whole picture');
  assert.equal(readLocation({ present: there, where: box(0.6, 0.4, 0.4, 0.5) }), null, 'inside out');
  assert.equal(readLocation({ present: there, where: box(0.4, 0.4, 1.2, 0.5) }), null, 'off the picture');
  assert.equal(readLocation({}), null);
  assert.equal(readLocation(null), null);
  // A box as wide as the window is one control only when a text field is what was asked for.
  const wide = { present: there, where: box(0.03, 0.2, 0.97, 0.26) };
  assert.equal(readLocation(wide), null);
  assert.equal(readLocation(wide, { field: false }), null);
  assert.deepEqual(readLocation(wide, { field: true })?.x, 0.5);
  assert.equal(readLocation({ present: there, where: box(0.03, 0.2, 0.97, 0.5) }, { field: true }), null, 'a field is about a line high');

  // The picture sizes Jev takes: each side 280 to 1568 px. The helper has already shrunk it, so this only says yes or no.
  assert.equal(fit(1568, 900), true);
  assert.equal(fit(800, 600), true);
  assert.equal(fit(960, 232), false);
  assert.equal(fit(2000, 900), false);
  assert.equal(fit(NaN, 900), false);
}

// ---- one request: where the key goes
{
  const sent = [];
  const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const fake = (answer) => async (url, init) => { sent.push({ url, init }); return typeof answer === 'function' ? answer(url, init) : answer; };
  const body = matchRequest({ target: 'the search box', rows });
  const out = await ask(body, { key: KEY, fetch: fake(reply({ answers: { target: {} }, model: 'jev-x', usage: { input_tokens: 5 } })) });
  assert.deepEqual(out.answers, { target: {} });
  assert.equal(typeof out.ms, 'number');
  assert.equal(sent.length, 1, 'one request, no retries');
  assert.equal(sent[0].url, 'https://api.typesafe.ai/v1/systemone');
  assert.equal(sent[0].url, ENDPOINT);
  assert.equal(sent[0].init.method, 'POST');
  assert.equal(sent[0].init.redirect, 'error', 'a redirect would send the key and the names somewhere nobody chose');
  assert.equal(sent[0].init.headers.authorization, `Bearer ${KEY}`);
  assert.ok(sent[0].init.signal instanceof AbortSignal, 'a time limit on every request');
  assert.ok(!('TypeSafe-Danger-Zone-Images' in sent[0].init.headers), 'the picture header only with a picture');
  assert.deepEqual(JSON.parse(sent[0].init.body), body);

  sent.length = 0;
  await ask(locateRequest({ target: 'x', image: { format: 'png', base64: 'AAAA' } }), { key: KEY, fetch: fake(reply({ answers: {} })) });
  assert.equal(sent[0].init.headers['TypeSafe-Danger-Zone-Images'], 'true');

  // No key: nothing is sent.
  sent.length = 0;
  await assert.rejects(ask(body, { key: '', fetch: fake(reply({})) }), /needs a TypeSafe key/);
  assert.equal(sent.length, 0);

  // Failures never repeat the key, the request or the service's own message (it could quote the request).
  const leak = (e) => !e.message.includes(KEY) && !String(e.cause ?? '').includes(KEY) && !/search box|Delete all/.test(e.message + String(e.cause ?? ''));
  await assert.rejects(ask(body, { key: KEY, fetch: fake(reply({ error: { type: 'invalid_request', message: 'bad row "Delete all"' } }, 400)) }),
    (e) => /Jev answered 400\. Nothing was done\./.test(e.message) && /HTTP 400, invalid_request/.test(e.cause) && leak(e));
  await assert.rejects(ask(body, { key: KEY, fetch: fake(() => { throw Object.assign(new Error(`connect failed with ${KEY}`), { name: 'TypeError' }); }) }),
    (e) => /The request to Jev failed\. Nothing was done\./.test(e.message) && leak(e));
  await assert.rejects(ask(body, { key: KEY, fetch: fake(() => { throw Object.assign(new Error('late'), { name: 'TimeoutError' }); }) }), /took too long/);
  await assert.rejects(ask(body, { key: KEY, fetch: fake({ ok: true, status: 200, json: async () => { throw new Error('x'); } }) }), /unreadable reply/);
  assert.deepEqual((await ask(body, { key: KEY, fetch: fake(reply({ answers: 'nope' })) })).answers, {}, 'odd answers read as none');
  // Stop reaches the request: the caller's signal is part of the one that is sent.
  const stop = new AbortController();
  let seen;
  const waiting = ask(body, { key: KEY, signal: stop.signal, fetch: (url, init) => new Promise((_, no) => { seen = init.signal; init.signal.addEventListener('abort', () => no(Object.assign(new Error('aborted'), { name: 'AbortError' }))); }) });
  stop.abort();
  await assert.rejects(waiting, /The request to Jev failed/);
  assert.equal(seen.aborted, true);

  // The free key check: the list of models, with nothing but the key.
  sent.length = 0;
  assert.equal(await checkKey(KEY, { fetch: fake(reply({ data: [] })) }), 'ok');
  assert.equal(sent[0].url, 'https://api.typesafe.ai/v1/models');
  assert.equal(sent[0].url, KEY_CHECK);
  assert.equal(sent[0].init.method ?? 'GET', 'GET');
  assert.equal(sent[0].init.redirect, 'error');
  assert.equal(sent[0].init.headers.authorization, `Bearer ${KEY}`);
  assert.equal(sent[0].init.body, undefined);
  assert.equal(await checkKey(KEY, { fetch: fake(reply({}, 401)) }), 'bad');
  assert.equal(await checkKey(KEY, { fetch: fake(reply({}, 403)) }), 'bad');
  assert.equal(await checkKey(KEY, { fetch: fake(reply({}, 500)) }), 'unreachable');
  assert.equal(await checkKey(KEY, { fetch: fake(() => { throw new Error('offline'); }) }), 'unreachable');
  // Something that isn't a TypeSafe key is never sent anywhere.
  sent.length = 0;
  assert.equal(await checkKey('sk-not-typesafe', { fetch: fake(reply({})) }), 'bad');
  assert.equal(await checkKey('', { fetch: fake(reply({})) }), 'bad');
  assert.equal(sent.length, 0);
  assert.equal(looksLikeKey(KEY), true);
  assert.equal(looksLikeKey('apikey_ with space'), false);
  assert.equal(looksLikeKey(`apikey_${'a'.repeat(600)}`), false);
}

console.log('jev tests: passed');
