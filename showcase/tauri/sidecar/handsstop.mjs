// Stop and the hands helper: where Stop (the request's abort signal) kills a running helper, and what the sidecar
// does about what a kill leaves behind. tools.mjs calls both.
//
// Only the Windows helper is killed, for now. What its code (hands-win/src/act.rs) leaves when killed mid-run:
// - Key presses and typed characters each go to Windows as one call (down and up together), so no key or modifier
//   stays held.
// - A real click is "left button down", 40 ms, "left button up" in two calls. Killed between them, the left button
//   stays down for the whole desktop until the next click. See afterKill below.
// - The pointer stays where the helper moved it, and the app it brought forward stays in front: the helper puts both
//   back only when it ends by itself. Not undone here.
// The other helpers are not killed: the macOS one (hands/main.swift) would leave the button held the same way with
// nothing here to let it go, and on Linux the helper's `ydotool type` child would go on typing after the Python
// helper died. There Stop still ends a run between helper calls, as it always did, and a call that is running
// finishes.
import { execFile } from 'node:child_process';

/** Whether Stop kills a running helper on this system. */
export const killsOnStop = (platform = process.platform) => platform === 'win32';

// Looks at the left button and, only if it is down, sends the one "left button up". Says which it did.
export const RELEASE_LEFT = "$d = '[DllImport(\"user32.dll\")] public static extern short GetAsyncKeyState(int k); [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint x, uint y, uint d, System.UIntPtr e);'; $u = Add-Type -MemberDefinition $d -Name U -Namespace EmmaStop -PassThru; if ($u::GetAsyncKeyState(1) -band 0x8000) { $u::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); 'released' } else { 'up' }";

const runQuiet = (cmd, args) => new Promise((res, rej) => { execFile(cmd, args, { timeout: 8000, windowsHide: true, shell: false }, (err, stdout) => (err ? rej(err) : res(String(stdout)))); });

// A click at a spot starts when the helper says so (its "@step" line) and is over 120 ms later.
const MID_CLICK_MS = 300, LATE_MS = 150;
// A drag says itself when it takes the button ("held") and when it has let go ("free"). Let go where it is, what it
// carries would drop there: the helper takes it back to where it was picked up first (its `letgo` command, which only
// acts while the button is down).
// Steps that press the real button only when the app can't be pressed another way, after a wait nothing reports.
const MAY_CLICK = new Set(['click', 'click_text', 'choose', 'press_button', 'fill']);

/** Call after the helper was killed during an `act`. last: the step the helper last said it began ({ do, at: ms })
 *  or null (at: after the wait the helper leaves for the character, when there is one); killedAt: when Stop came (ms). fake: the helper is a test's script, which sends no input.
 *  → { held }: true when a mouse button may be held and nothing here could settle it, so the person should be told
 *  that clicking once clears it. Never throws.
 *
 *  The button is let go only when the kill came within a click at a spot (the one step whose timing is known) and
 *  the button is down. At any other time a button that is down may be the person's own (a drag they started a
 *  second later), so it is never touched; for the other clicking steps the person is told instead. */
export async function afterKill({ platform = process.platform, fake = false, last = null, killedAt = Date.now(), runner = runQuiet, letGo = null } = {}) {
  if (!killsOnStop(platform) || !last) return { held: false };
  if (last.do === 'drag') {
    // Its "held" can be lost with the helper: then the moment counts, from just before the button goes down.
    const at = last.held ?? (last.held === undefined && killedAt >= last.at - LATE_MS && killedAt <= last.at + 1000 ? last.from : null);
    if (!at) return { held: false };
    if (fake || !letGo) return { held: true };
    try { return { held: (await letGo(...at))?.ok !== true }; } catch { return { held: true }; }
  }
  // Stopped while the character was still on her way (last.at is when the step really acts): nothing was pressed yet.
  // Close to that moment it may have been (its line can be read a little late here), so the button is checked.
  if (killedAt < last.at - LATE_MS) return { held: false };
  if (MAY_CLICK.has(last.do)) return { held: true };
  if (last.do !== 'click_at' || killedAt - last.at > MID_CLICK_MS) return { held: false };
  if (fake) return { held: true };
  try { return { held: !/^(released|up)\s*$/.test(String(await runner('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', RELEASE_LEFT]))) }; } catch { return { held: true }; }
}
