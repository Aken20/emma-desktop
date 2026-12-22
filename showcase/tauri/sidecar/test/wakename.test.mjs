// The wake word's name: what can be saved, and why not. Run: npm test
import assert from 'node:assert/strict';
import { cleanWakeName, wakeName } from '../wakename.mjs';

assert.deepEqual(cleanWakeName('Jarvis'), { ok: true, name: 'Jarvis' });
assert.deepEqual(cleanWakeName('  jarvis '), { ok: true, name: 'Jarvis' });
assert.deepEqual(cleanWakeName('Hey Jarvis'), { ok: true, name: 'Jarvis' }, 'the greeting is dropped');
assert.deepEqual(cleanWakeName('hi, NOVA'), { ok: true, name: 'Nova' });
assert.equal(cleanWakeName('Zoë').ok, false, 'under 4 letters');
assert.deepEqual(cleanWakeName('Chloë'), { ok: true, name: 'Chloë' }, 'letters beyond English');
assert.deepEqual(cleanWakeName(''), { ok: true, name: '' }, 'empty: back to Emma');
assert.deepEqual(cleanWakeName('Emma'), { ok: true, name: '' });
assert.deepEqual(cleanWakeName('hey emma'), { ok: true, name: '' }, 'the default name is the default, however it is typed');
assert.deepEqual(cleanWakeName('Roamies'), { ok: true, name: 'Roamies' }, 'the old default is now a name like any other');
for (const bad of ['Bob', 'Mr Jarvis', 'R2D2', 'Jar-vis', 'okay', 'Alexa', 'x'.repeat(21)]) {
  const r = cleanWakeName(bad);
  assert.equal(r.ok, false, `${bad} is refused`);
  assert.ok(r.why.length > 5, 'with a reason');
}
assert.equal(wakeName({}), 'Emma');
assert.equal(wakeName({ wakeName: '' }), 'Emma');
assert.equal(cleanWakeName(wakeName({})).ok, true, 'the default passes the rule the voice helper applies to a name it is sent');
assert.equal(wakeName({ wakeName: 'Jarvis' }), 'Jarvis');
console.log('wake name tests: passed');
