// Stop and the hands helper (handsstop.mjs): where Stop kills a running helper, and what is done about a mouse button
// the kill may have left held. No real input here: the PowerShell step is a stand-in. Run: npm test
import assert from 'node:assert/strict';
import { RELEASE_LEFT, afterKill, killsOnStop } from '../handsstop.mjs';

// Only the Windows helper is killed. On macOS a kill between "button down" and "button up" would leave the button
// held with nothing here to let it go, and on Linux the helper's typing child would carry on after it: there Stop
// still ends the run between steps, as before, and a running helper finishes its call.
assert.equal(killsOnStop('win32'), true);
assert.equal(killsOnStop('darwin'), false);
assert.equal(killsOnStop('linux'), false);

const T = 1_000_000;
const ran = [];
const says = (out) => async (cmd, args) => { ran.push([cmd, args]); return out; };
const kill = (o) => afterKill({ platform: 'win32', killedAt: T, ...o });

// Nothing under way, or a step that never presses the button: nothing to do, nothing to say.
for (const last of [null, undefined, { do: 'type', at: T - 50 }, { do: 'key', at: T - 50 }, { do: 'wait', at: T - 50 }, { do: 'scroll', at: T - 50 }]) {
  assert.deepEqual(await kill({ last, runner: says('released') }), { held: false });
}
assert.deepEqual(ran, []);

// A click at a spot is "move, 40 ms, button down, 40 ms, button up", starting when the helper says the step began.
// Killed within that moment, the button may really be down: look, and let it go only if it is.
assert.deepEqual(await kill({ last: { do: 'click_at', at: T - 60 }, runner: says('released\r\n') }), { held: false });
assert.equal(ran.length, 1);
assert.equal(ran[0][0], 'powershell.exe');
assert.deepEqual(ran[0][1], ['-NoProfile', '-NonInteractive', '-Command', RELEASE_LEFT]);
assert.deepEqual(await kill({ last: { do: 'click_at', at: T - 60 }, runner: says('up') }), { held: false }, 'the button was not down');
// The look itself failed or said nothing: the person is told instead.
assert.deepEqual(await kill({ last: { do: 'click_at', at: T - 60 }, runner: async () => { throw new Error('no powershell'); } }), { held: true });
assert.deepEqual(await kill({ last: { do: 'click_at', at: T - 60 }, runner: says('') }), { held: true });
// Long after that click began, it is over: the button is the person's own, and is left alone.
ran.length = 0;
assert.deepEqual(await kill({ last: { do: 'click_at', at: T - 2000 }, runner: says('released') }), { held: false });
assert.deepEqual(ran, [], 'never let go of a button the person may be holding');
// Other clicks press the real button only sometimes, and nothing says when: the button is left alone, and the
// person is told it may be held.
for (const d of ['click', 'click_text', 'choose', 'press_button', 'fill']) assert.deepEqual(await kill({ last: { do: d, at: T - 60 }, runner: says('released') }), { held: true }, d);
assert.deepEqual(ran, []);
// A test's fake helper sends no input, so nothing is ever let go of; what would be said is the same.
assert.deepEqual(await kill({ fake: true, last: { do: 'click_at', at: T - 60 }, runner: says('released') }), { held: true });
assert.deepEqual(ran, []);
// Off Windows nothing is killed, so there is nothing to do.
assert.deepEqual(await afterKill({ platform: 'darwin', killedAt: T, last: { do: 'click_at', at: T - 60 }, runner: says('released') }), { held: false });
assert.deepEqual(ran, []);

// The script looks first, and only ever sends "left button up" (4): never a press (2), a move (1) or a key.
assert.match(RELEASE_LEFT, /GetAsyncKeyState\(1\) -band 0x8000\) \{ \$u::mouse_event\(4, 0, 0, 0, \[UIntPtr\]::Zero\); 'released' \} else \{ 'up' \}/);
assert.equal(RELEASE_LEFT.match(/mouse_event\(/g).length, 2, 'declared once, called once');
assert.doesNotMatch(RELEASE_LEFT, /keybd_event|SendInput|SetCursorPos/);
console.log('hands stop tests: passed');
