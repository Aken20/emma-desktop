// Windows: a film, a game or slides fill the whole screen. Emma, who stands on the desktop all day (remi-body.js), steps
// aside meanwhile. Each overlay is told about its own screen, so a film on one leaves her alone on another.
use std::{collections::HashMap, ffi::c_void, sync::atomic::Ordering, thread, time::Duration};

use tauri::{AppHandle, Manager};

#[repr(C)]
#[derive(Clone, Copy, Default, PartialEq, Debug)]
struct Rect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[link(name = "user32")]
extern "system" {
    fn EnumWindows(cb: extern "system" fn(isize, isize) -> i32, data: isize) -> i32;
    fn IsWindowVisible(hwnd: isize) -> i32;
    fn IsIconic(hwnd: isize) -> i32;
    fn GetWindowRect(hwnd: isize, rect: *mut Rect) -> i32;
    fn GetWindowLongW(hwnd: isize, index: i32) -> i32;
    fn GetClassNameW(hwnd: isize, name: *mut u16, len: i32) -> i32;
    fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
}
#[link(name = "dwmapi")]
extern "system" {
    fn DwmGetWindowAttribute(hwnd: isize, attr: u32, value: *mut c_void, size: u32) -> i32;
}

const WS_CAPTION: i32 = 0x00C0_0000;
// Click-through, tool and never-active windows: overlays such as this one, not something being watched.
const NOT_WATCHED: i32 = 0x20 | 0x80 | 0x0800_0000;

struct Win {
    rect: Rect,
    style: i32,
    ex: i32,
    class: String,
}

/// Whether the front-most real window over the middle of `screen` fills it like a film does: edge to edge, with no
/// title bar (a maximized window keeps its own, even where the taskbar hides itself).
fn fills(front_to_back: &[Win], screen: Rect) -> bool {
    let (x, y) = ((screen.left + screen.right) / 2, (screen.top + screen.bottom) / 2);
    let over = |r: Rect| r.left <= x && x < r.right && r.top <= y && y < r.bottom;
    front_to_back.iter().find(|w| w.ex & NOT_WATCHED == 0 && over(w.rect)).is_some_and(|w| {
        let r = w.rect;
        let whole = r.left <= screen.left && r.top <= screen.top && r.right >= screen.right && r.bottom >= screen.bottom;
        // A Store app's frame may keep the title-bar style in full screen, but then fits the screen exactly.
        let store = w.class == "ApplicationFrameWindow" && r == screen;
        whole && (store || w.style & WS_CAPTION != WS_CAPTION) && w.class != "Progman" && w.class != "WorkerW"
    })
}

extern "system" fn each(hwnd: isize, data: isize) -> i32 {
    let list = unsafe { &mut *(data as *mut Vec<Win>) };
    unsafe {
        if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return 1;
        }
        // Cloaked: another virtual desktop's, or a sleeping Store app's.
        let mut cloaked = 0u32;
        if DwmGetWindowAttribute(hwnd, 14, (&mut cloaked as *mut u32).cast(), 4) == 0 && cloaked != 0 {
            return 1;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, &mut pid);
        let mut rect = Rect::default();
        if pid == std::process::id() || GetWindowRect(hwnd, &mut rect) == 0 {
            return 1;
        }
        let mut name = [0u16; 32];
        let n = GetClassNameW(hwnd, name.as_mut_ptr(), name.len() as i32).max(0) as usize;
        list.push(Win { rect, style: GetWindowLongW(hwnd, -16), ex: GetWindowLongW(hwnd, -20), class: String::from_utf16_lossy(&name[..n]) });
    }
    1
}

pub(crate) fn watch(app: AppHandle) {
    thread::spawn(move || {
        let mut told: HashMap<String, bool> = HashMap::new();
        for n in 1u32.. {
            thread::sleep(Duration::from_millis(700));
            if crate::sidecar::QUITTING.load(Ordering::SeqCst) {
                return;
            }
            let mut list: Vec<Win> = Vec::new();
            unsafe { EnumWindows(each, &mut list as *mut Vec<Win> as isize) };
            for (label, w) in app.webview_windows() {
                if !crate::is_overlay(&label) {
                    continue;
                }
                let Ok(Some(mon)) = w.current_monitor() else { continue };
                let (p, z) = (mon.position(), mon.size());
                let on = fills(&list, Rect { left: p.x, top: p.y, right: p.x + z.width as i32, bottom: p.y + z.height as i32 });
                // Said again now and then: an overlay built meanwhile starts out not knowing.
                if told.insert(label.clone(), on) != Some(on) || n % 8 == 0 {
                    let _ = w.eval(format!("window.__roamieCovered&&__roamieCovered({on})"));
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    const SCREEN: Rect = Rect { left: 0, top: 0, right: 1920, bottom: 1080 };
    fn win(rect: (i32, i32, i32, i32), style: i32, ex: i32, class: &str) -> Win {
        Win { rect: Rect { left: rect.0, top: rect.1, right: rect.2, bottom: rect.3 }, style, ex, class: class.into() }
    }

    #[test]
    fn steps_aside_only_for_what_fills_the_screen() {
        let whole = (0, 0, 1920, 1080);
        let film = || win(whole, 0, 0, "Chrome_WidgetWin_1");
        let desktop = || win(whole, 0, 0, "Progman");
        assert!(fills(&[film(), desktop()], SCREEN));
        // Maximized with the taskbar hidden: past every edge, but it has a title bar.
        assert!(!fills(&[win((-8, -8, 1928, 1088), WS_CAPTION, 0, "Notepad"), desktop()], SCREEN));
        assert!(fills(&[win(whole, WS_CAPTION, 0, "ApplicationFrameWindow")], SCREEN));
        assert!(!fills(&[win((-8, -8, 1928, 1088), WS_CAPTION, 0, "ApplicationFrameWindow")], SCREEN));
        assert!(!fills(&[desktop()], SCREEN));
        assert!(!fills(&[win(whole, 0, 0, "WorkerW")], SCREEN));
        // Something smaller in front of the film's middle, another app's click-through overlay, another screen.
        assert!(!fills(&[win((400, 300, 1500, 900), WS_CAPTION, 0, "Notepad"), film()], SCREEN));
        assert!(!fills(&[win(whole, 0, 0x20, "Overlay"), desktop()], SCREEN));
        assert!(!fills(&[win((1920, 0, 3840, 1080), 0, 0, "Chrome_WidgetWin_1"), desktop()], SCREEN));
    }
}
