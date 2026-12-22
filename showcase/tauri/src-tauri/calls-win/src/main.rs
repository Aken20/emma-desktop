// The helper behind Emma's fast calls (sidecar/callparts.mjs starts it, one per call session).
//
// It speaks: Gradium's Phonon 31M on the processor. And it runs the program that hears (speech.cpp, on the graphics
// card) as its child, so that the graphics memory is freed however Emma ends: this helper stops when its input closes,
// and Windows then ends the child with it (a job object).
//
//   roamies-calls VOICE_FOLDER THREADS [HEARING_LOG HEARING_PROGRAM ARG...]
//
// In, one JSON per line:  {"say":7,"text":"Hello."}   {"stop":7}
// Out, one JSON per line: {"ready":true}   {"id":7,"pcm":"<base64, 16-bit mono 24 kHz>"}   {"id":7,"end":true}
//                         {"id":7,"error":"..."}   {"hearing":"ended"}   {"failed":"..."} (then it stops)
use ptts::checkpoint::{Checkpoint, ResolveOptions};
use ptts::preprocess::Lang;
use ptts::synth::{DeviceKind, Quant, Synth};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{BufRead, Write};
use std::sync::{mpsc, Arc, Mutex};

fn out(v: Value) {
    let mut o = std::io::stdout().lock();
    let _ = writeln!(o, "{v}").and_then(|_| o.flush());
}

pub fn base64(bytes: &[u8]) -> String {
    const A: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut s = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for c in bytes.chunks(3) {
        let n = (c[0] as u32) << 16 | (*c.get(1).unwrap_or(&0) as u32) << 8 | *c.get(2).unwrap_or(&0) as u32;
        for i in 0..4 {
            s.push(if i <= c.len() { A[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    s
}

/// 16-bit sound; what is too loud is cut, not wrapped around.
pub fn pcm16(samples: &[f32]) -> Vec<u8> {
    samples.iter().flat_map(|v| ((v.clamp(-1.0, 1.0) * 32767.0) as i16).to_le_bytes()).collect()
}

fn load(folder: &str) -> ptts::Result<Synth> {
    let c = Checkpoint::resolve(folder, ResolveOptions { quant: Quant::Q80, weights: None })?;
    let mut tts = c.builder(Lang::En).device(DeviceKind::Cpu).build()?;
    c.register_voices(&mut tts);
    // The first sentence is the slowest: say one to nobody.
    for piece in tts.stream("Hello there.")? {
        piece?;
    }
    Ok(tts)
}

fn say(tts: &Synth, id: u64, text: &str, stopped: &Mutex<HashSet<u64>>) -> ptts::Result<()> {
    let gone = || stopped.lock().unwrap().contains(&id);
    if gone() {
        return Ok(());
    }
    for piece in tts.stream(text)? {
        let piece = piece?;
        if gone() {
            return Ok(()); // dropping the stream ends the making of it
        }
        out(json!({ "id": id, "pcm": base64(&pcm16(&piece)) }));
    }
    Ok(())
}

#[cfg(windows)]
mod windows {
    use std::os::windows::{io::AsRawHandle, process::CommandExt};
    use std::process::{Child, Command, Stdio};
    use windows_sys::Win32::System::{JobObjects::*, Threading::*};

    /// A busy processor made the calls choppy at normal priority.
    pub fn hurry() {
        unsafe { SetPriorityClass(GetCurrentProcess(), HIGH_PRIORITY_CLASS) };
    }

    /// Starts the hearing program so that Windows ends it when this helper is gone, whatever ended the helper.
    pub fn hearing(log: &str, program: &str, args: &[String]) -> std::io::Result<Child> {
        let log = std::fs::File::create(log)?;
        let child = Command::new(program)
            .args(args)
            // Without this, part of the model lands outside the graphics card's own memory, several times slower.
            .env("GGML_VK_DISABLE_HOST_VISIBLE_VIDMEM", "1")
            .stdin(Stdio::null())
            .stdout(log.try_clone()?)
            .stderr(log)
            .creation_flags(CREATE_NO_WINDOW | HIGH_PRIORITY_CLASS)
            .spawn()?;
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let size = std::mem::size_of_val(&info) as u32;
            // The job's handle is kept open on purpose: Windows closes it when this process ends.
            if job.is_null()
                || SetInformationJobObject(job, JobObjectExtendedLimitInformation, &info as *const _ as *const _, size) == 0
                || AssignProcessToJobObject(job, child.as_raw_handle() as _) == 0
            {
                let e = std::io::Error::last_os_error();
                let mut child = child;
                let _ = child.kill();
                return Err(e);
            }
        }
        Ok(child)
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (Some(folder), Some(threads)) = (args.first().cloned(), args.get(1).and_then(|n| n.parse().ok())) else {
        eprintln!("roamies-calls VOICE_FOLDER THREADS [HEARING_LOG HEARING_PROGRAM ARG...]");
        std::process::exit(2);
    };
    xn::set_num_threads(threads);
    #[cfg(windows)]
    {
        windows::hurry();
        if let [log, program, rest @ ..] = &args[2..] {
            match windows::hearing(log, program, rest) {
                Ok(mut child) => {
                    std::thread::spawn(move || {
                        let _ = child.wait();
                        out(json!({ "hearing": "ended" }));
                    });
                }
                Err(e) => {
                    out(json!({ "failed": format!("the hearing program didn't start: {e}") }));
                    std::process::exit(1);
                }
            }
        }
    }

    let stopped = Arc::new(Mutex::new(HashSet::new()));
    let (work, jobs) = mpsc::channel::<(u64, String)>();
    let gone = stopped.clone();
    std::thread::spawn(move || {
        let tts = match load(&folder) {
            Ok(t) => t,
            Err(e) => {
                out(json!({ "failed": format!("the voice didn't load: {e}") }));
                std::process::exit(1);
            }
        };
        out(json!({ "ready": true }));
        for (id, text) in jobs {
            match say(&tts, id, &text, &gone) {
                Ok(()) => out(json!({ "id": id, "end": true })),
                Err(e) => out(json!({ "id": id, "error": e.to_string() })),
            }
            gone.lock().unwrap().remove(&id);
        }
    });

    for line in std::io::stdin().lock().lines().map_while(Result::ok) {
        let Ok(m) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(id) = m["stop"].as_u64() {
            stopped.lock().unwrap().insert(id);
        } else if let (Some(id), Some(text)) = (m["say"].as_u64(), m["text"].as_str()) {
            let _ = work.send((id, text.to_string()));
        }
    }
    std::process::exit(0); // Emma closed the line
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_matches_the_standard() {
        for (plain, coded) in [("", ""), ("f", "Zg=="), ("fo", "Zm8="), ("foo", "Zm9v"), ("foob", "Zm9vYg=="), ("fooba", "Zm9vYmE="), ("foobar", "Zm9vYmFy")] {
            assert_eq!(base64(plain.as_bytes()), coded);
        }
        assert_eq!(base64(&[0xff, 0xfe, 0xfd]), "//79");
    }

    #[test]
    fn too_loud_is_cut_not_wrapped_around() {
        assert_eq!(pcm16(&[0.0, 1.5, -1.5]), [0, 0, 255, 127, 1, 128]);
    }
}
