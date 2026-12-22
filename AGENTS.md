# AGENTS.md

Emma (a fork of Roamies by Ken Kai; code names such as `roamies-*`, `ROAMIES_*` and the `Roamie` page global keep the old name): a Tauri 2 desktop app (Rust shell in `showcase/tauri/src-tauri`), a Node sidecar that runs the
agent (`showcase/tauri/sidecar`), shared browser JS in `showcase/roamies`, macOS Swift helpers built by
`src-tauri/build.rs`, and two Windows helpers built by `build.sh` for Windows targets: voice
(`src-tauri/voice-win`, Rust + Parakeet; `--transcribe <wav>` and `--test-audio <wav>` test speech without a
Windows PC, see the top of its `main.rs`) and hands (`src-tauri/hands-win`, the twin of `hands/main.swift`: same
commands and JSON, over Win32, UI Automation and Windows OCR). Only hands-win's `logic.rs` builds off Windows, so
`cargo test` there runs its checks anywhere; `roamies-hands --smoke` drives Notepad on a real Windows desktop (CI).
From a Mac, `cargo xwin check --target x86_64-pc-windows-msvc` type-checks the Windows code with the real SDK.

Linux (beta) uses the same voice helper (`voice-win` builds for Linux too: ALSA mic, talk keys over X11, and a
`toggle` command for `roamies --talk` on Wayland). Its hands helper, `src-tauri/hands-linux/roamies-hands`, is a
Python script for Hyprland only (Hyprland, AT-SPI, ydotool; its README lists what it needs): the sidecar offers its
tools only when `HYPRLAND_INSTANCE_SIGNATURE` is set, and `roamies-hands selftest-safety` (run in CI) checks its
`HANDS_OFF` list. The shell code is `src-tauri/src/linux.rs`: every window is an X11 window (`GDK_BACKEND=x11` on
Wayland, through XWayland), the overlay lets clicks through by region (the page reports its click areas, `host.js` →
`set_hit_rects`) instead of following the cursor, and screenshots, copying, Open at Login and AppImage-only updates
live there. On a Wayland compositor with layer-shell (Hyprland, not GNOME) the overlay runs instead in
`roamies-overlay` (`src-tauri/src/bin/roamies-overlay.rs`), a GTK layer-shell host that loads the same
`dist/desktop.html` and talks to the app over stdin/stdout. The app falls back to the X11 overlay when the host or
`dist` is missing, the compositor has no layer-shell, or the host fails three times. The host covers one monitor,
and Esc-to-hide isn't wired there yet. Debug aids: `ROAMIES_TRACE=1` prints the overlay's click areas, and in debug
builds `ROAMIES_TEST_AUDIO=<wav>` stands in for the microphone.

## Commands

```sh
cd showcase/tauri/sidecar && npm ci     # install sidecar deps
npm test                                # sidecar tests (reply stream, storage, pointing, safety, voice model download)
npm run build                           # bundle the sidecar into dist/
cd .. && ./build.sh dev                 # web files + sidecar + debug `cargo build`
./build.sh                              # release bundle for this OS (signs on macOS if a Developer ID is in the keychain)
```

There is no linter configured yet.

Releases: push a `v*` tag (or run `.github/workflows/release.yml` by hand). It builds a signed, notarized
macOS DMG (Apple silicon and Intel), an unsigned Windows installer and the Linux beta (AppImage, .deb, .rpm, built on
Ubuntu 24.04 because ONNX Runtime needs glibc 2.38) into a draft GitHub release. The Linux leg may fail without
stopping the release; `latest.json` lists Linux only when its AppImage is there.

## Rules

- Every tool that touches files, commands, URLs or other apps goes through `showcase/tauri/sidecar/safety.mjs`
  (tested in `test/safety.test.mjs`); the hands helpers also refuse to type or click in the apps in `HANDS_OFF`
  (by bundle id in `hands/main.swift`, by program name in `hands-win/src/logic.rs`, by program or window class in
  `hands-linux/roamies-hands`).
  Add a test case with every rule change.
- In-app updates read `latest.json` from the newest published release, signed with the key in the
  `TAURI_SIGNING_PRIVATE_KEY` secret. Keep `plugins.updater.pubkey` in `tauri.conf.json` matching it.
  When GitHub's release links fail, the updater falls back to the copy on the `updates` branch, which
  `.github/workflows/update-feed.yml` writes whenever a release is published; downloads go through the API.

- The look has one source, `showcase/roamies/theme.js`: pages read it as CSS variables, canvas code through `glass.js`, shared
  controls are in `roamies/ui.css`. No other file names a colour, a font or a corner (`test/theme.test.mjs`).
- Emma's character model (`*.vrm`) is the owner's own file: never commit it, copy it into this folder or upload it. Only
  the still pictures in `showcase/roamies/emma/` ship. The shell hands the page that one file from `~/Emma/Character/`
  (`character_model` in `main.rs`), and nothing else may be read that way (`test/remi.test.mjs`, `test/remilive.test.mjs`).

- While Emma works in an app she comes over whole (`showcase/roamies/remi-body.js`) and touches each spot as it is really
  pressed: the hands helper announces a step, waits `ROAMIES_LEAD` ms (set only while the overlay says she can come), checks
  its target again, then acts. She never shows a touch the helper didn't announce, and a run that failed ends with her sorry.
  A drag (Windows only) stays inside one window, asks first when either end reads like a bin or a risky button, and
  goes back to where it was picked up when the person touches anything, something covers the place, or Stop ends it.
  A drawing that only marks things on the screen has her fingertip as its pen (`remiBody.pen`); cards draw themselves, and a step in an app goes first.
- Between jobs she stands on the taskbar all day (`stay` in the same file, the setting "Keep her on the screen"); what she does
  there is `showcase/roamies/remi-idle.js`. Keep it quiet and cheap: small gestures far apart, 20 frames a second (30 while she does something), one
  Emma on the screen at a time, and nothing over a full-screen film or game (`src-tauri/src/covered.rs`).

- CI lives in `.github/workflows/ci.yml` and must stay green.
- Never commit with `--no-verify`.
- Never commit experiments (prototypes, test pages, design tools). They stay local and are listed in `.git/info/exclude`; check `git status` before every commit.
- Never commit secrets (Apple ID passwords, certificates, `~/.gg/auth.json`); signing credentials go in GitHub Actions secrets.
