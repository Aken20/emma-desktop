<h1 align="center">Roamies</h1>

<p align="center">
  <strong>An AI buddy for macOS, Windows and Linux (beta).</strong><br>
  Ask about your screen, get a walkthrough or set a reminder without leaving the app you're in.
</p>

<p align="center">
  <img src="docs/art/reminders.png" width="760" alt="Roamie confirms a 3 PM reminder to send Alex the draft. The Reminders card groups tasks under Today and Later, with the recorded intro checked off.">
</p>

<p align="center">
  <a href="https://github.com/KenKaiii/Roamies/releases/latest"><img src="https://img.shields.io/github/v/release/KenKaiii/Roamies?style=for-the-badge&label=Download&color=78ffe2" alt="Roamies desktop release"></a>
  <a href="https://github.com/KenKaiii/Roamies/stargazers"><img src="https://img.shields.io/github/stars/KenKaiii/Roamies?style=for-the-badge&label=Stars&color=yellow" alt="Star Roamies on GitHub"></a>
  <a href="https://github.com/KenKaiii/Roamies/releases"><img src="https://img.shields.io/github/downloads/KenKaiii/Roamies/total?style=for-the-badge&label=App%20downloads&color=2ecc71" alt="Desktop app downloads"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-blue.svg?style=for-the-badge" alt="AGPL-3.0 License"></a>
  <a href="https://youtube.com/@kenkaidoesai"><img src="https://img.shields.io/badge/YouTube-FF0000?style=for-the-badge&logo=youtube&logoColor=white" alt="YouTube"></a>
  <a href="https://www.skool.com/kenkai"><img src="https://img.shields.io/badge/Skool-Raid%2B-78ffe2?style=for-the-badge" alt="Raid+ on Skool"></a>
  <a href="https://www.kenkais.com"><img src="https://img.shields.io/badge/Website-kenkais.com-78ffe2?style=for-the-badge" alt="kenkais.com"></a>
</p>

<p align="center">
  <a href="#get-started"><strong>Get started</strong></a> ·
  <a href="#platforms-and-shortcuts">Platforms and shortcuts</a> ·
  <a href="#local-models">Local models</a> ·
  <a href="#privacy">Privacy</a>
</p>

## Ask from anywhere

Hold **⌃⌥** on macOS or **Ctrl+Alt** on Windows and Linux (X11) to talk. Release to send.
To type beside your cursor, tap **⌥⌘** or **Ctrl+Shift** instead. On [Wayland](#linux-beta), bind your own keys.

You can also click the menu bar or tray icon to open the panel (on Linux, choose **Open Panel**).
Type a question on **Home** and press Enter. Your draft stays there if you switch pages.

<p align="center">
  <img src="docs/art/panel-home.png" width="400" alt="Home with the Ask Roamie field, model picker, quick actions, recent activity and token usage">
  <img src="docs/art/panel-appearance.png" width="400" alt="Appearance with Roamie selected alongside JARVIS, GlayOS, Ultren, Anime Girl, Sarah, Adrian and Rita X">
</p>

- **Home:** choose **Show list** to tick off reminders, or **New chat** to start fresh. Expand **Tokens** to see your usage.
- **Model → Accounts:** sign in with Claude or ChatGPT, add an API key or connect a [local model](#local-models).
  Click the model name at the top of any page to switch between connected models.
- **Appearance → Look:** pick one of eight animated companions. Under **Size**, choose **Default**, **Small** or
  **Cursor** to turn your Roamie into a little pointer. Cursor isn't available on Wayland.

<sub>Some looks are fan tributes to characters from films and games. Roamies is a free project, not affiliated with or endorsed by Marvel, Disney or Valve, and all trademarks belong to their owners. If you hold the rights to one and want it removed, email [ken@kenkais.com](mailto:ken@kenkais.com).</sub>

## Get help on your screen

**“How do I export this as an MP4?”** Choose **Ask about an area** on Home and select the part of the app
that's confusing. On macOS and Windows you can also circle it with your cursor while talking. Your Roamie
marks the next control and waits for your click before moving on. On Wayland the steps play in sequence.

**“Chart my reading log. Which day did I read the most?”** Your Roamie can draw the answer beside your work.
Ask for a change, pin the card to keep it around or expand it for a closer look.

<p align="center">
  <img src="docs/art/reading-chart.png" width="745" alt="JARVIS shows a bar chart of reading time from Monday to Friday. Wednesday leads at 57 minutes, with 3 hours and 9 minutes read in total.">
</p>

Try a timeline, a flowchart, a 3D model or a quiz. You can answer a quiz right on the card and retry just the
questions you missed.

## Choose where and how it replies

In **General → Where I appear**, choose **Beside the cursor** (the default) or **Capsule** for replies at the
top of your screen. On a Mac with a camera notch, **Notch** expands to either side of it.

<p align="center">
  <img src="docs/art/capsule.png" width="480" alt="JARVIS in Capsule mode confirms a repeating Friday reminder and asks whether it got the request right.">
</p>

- **Speaking:** keep **Text only** or choose **Voice and text**. Use your own [Fish Audio](https://fish.audio) or
  [Gemini](https://aistudio.google.com/apikey) key, or run [VoiceStudio](https://voicestudio.sh) locally without a key.
  Turn on **Keep replies up** if you prefer to dismiss replies yourself.
- **Listening → Talking:** pick your microphone. For a back-and-forth chat, turn on **Live conversation** under
  **Hands-free**, then say “let’s talk”. Say “bye” or press **Esc** to stop.

## Memory and abilities

- **Memory:** review what your Roamie remembers, forget individual facts or manage reminders under **Commitments**.
  Try “Remind me to send Alex the draft at 3 PM” or “Remind me every Friday at 9 to publish the video”.
- **Abilities → Routines:** schedule work, not just reminders. Ask “Every weekday at 8, sum up the tech news”
  and a background agent will do it then. Check the last run, pause the job or run it now.
- **Abilities → Skills:** say “Remember how to do this” to save a workflow, or ask to install a skill by name,
  GitHub link or skills.sh page. Turn off automatic learning in **General → Learn skills**.
- **Abilities → Connections:** ask “Connect my Linear” to add an app through its MCP server.
  Review the connection and its permissions here.

Roamies can also open apps, sites and files, and click or type in other apps. File edits, commands and app
control are off by default. To enable them, open **General → Permissions → Allow file edits and commands**.
On Linux, controlling apps requires the [Hyprland helper](#linux-beta).

> [!TIP]
> **Want to build your own apps with AI?**
> - **Raid+:** land your first paying client in 90 days or your money back, plus private tools you won't find anywhere else: [skool.com/kenkai](https://www.skool.com/kenkai)
> - **Want it built for you?** [work.kenkais.com](https://work.kenkais.com/)

> ⭐ **If Roamies keeps you on track, give it a star.** It's the main way other people find it.

## Platforms and shortcuts

Change the default keys in **Shortcuts**. Press **Esc** to stop a reply.

|                        | macOS                      | Windows                     | Linux (beta)                       |
| ---------------------- | -------------------------- | --------------------------- | ---------------------------------- |
| Talk to it             | Yes, best on macOS 26+     | Yes, speech runs on your PC | Yes, speech runs on your PC        |
| Circle while talking   | Yes                        | Yes                         | No                                 |
| Spoken replies         | Yes                        | Yes                         | Yes                                |
| Memory and reminders   | Yes                        | Yes                         | Yes                                |
| Read windows and point | Yes                        | Yes                         | Yes, with the helper (Hyprland)    |
| Cards and diagrams     | Yes                        | Yes                         | Yes                                |
| Click and type in apps | Yes                        | Yes                         | Yes, with the helper (Hyprland)    |
| Ask about an area      | Yes (⌃⌥A)                  | Yes (Ctrl+Shift+A)          | Yes (Ctrl+Alt+A), Hyprland only    |
| Show list              | ⌃⌥L                        | Ctrl+Shift+L                | Ctrl+Alt+L, or a key you bind\*     |
| Show or hide           | ⌃⌥S                        | Ctrl+Shift+S                | Ctrl+Alt+S, or a key you bind\*    |
| Talk shortcut          | Hold ⌃⌥                    | Hold Ctrl+Alt               | Hold Ctrl+Alt, or a key you bind\* |
| Type shortcut          | Tap ⌥⌘                     | Tap Ctrl+Shift              | Tap Ctrl+Shift, or a key you bind\* |
| Updates itself         | Yes                        | Yes                         | AppImage only                      |

<sub>\* On Wayland (the default on Ubuntu, Fedora and KDE), apps can't grab keys, so you bind Roamies' commands to keys
in your desktop's keyboard settings. [Linux (beta)](#linux-beta) shows how.</sub>

<sub>Before macOS 26, talking uses Apple's older speech recognizer, which needs Siri or Dictation turned on.</sub>

<sub>On Windows, Roamies reads other apps through UI Automation and finds words on screen with Windows' own text
recognition (it needs a Windows language with text recognition, which most have). It can't type or click in apps
running as administrator, and it borrows your cursor for real clicks, keys and scrolling, giving it back when it's done.
Windows also leaves Roamies out of every screen capture, so it won't show in your screenshots or screen shares.</sub>

<sub>Fish Audio and Gemini bill spoken replies to your own account. VoiceStudio runs locally.
Speech recognition on Windows and Linux uses [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3)
([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), in the ONNX export by
[istupakov](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx), run with
[parakeet-rs](https://github.com/altunenes/parakeet-rs). The model (about 670 MB) downloads once at setup and isn't bundled.</sub>

## Get started

1. Install Roamies from the **Assets** list on the release page. The *Source code* downloads there are the code,
   not the app, and won't run on their own.

   **macOS (Apple silicon or Intel):** [Download the latest release](https://github.com/KenKaiii/Roamies/releases/latest) and open the `.dmg` for your Mac (`aarch64` for Apple silicon, `x64` for Intel). Requires macOS 13.5 or later.

   **Windows:** [Download the latest release](https://github.com/KenKaiii/Roamies/releases/latest) and run `Roamies_<version>_x64-setup.exe` (the only file you need; the `.sig`, `.AppImage`, `.deb` and `.rpm` files
   aren't for Windows). Requires Windows 10 or later. It isn't code-signed yet, so Windows shows a SmartScreen warning the first time: click **More info**, then **Run anyway**.

   **Linux (beta, x86_64):** [Download the latest release](https://github.com/KenKaiii/Roamies/releases/latest) and pick one:
   the `.deb` (Ubuntu, Debian, Mint, Pop!_OS: `sudo apt install ./Roamies_*_amd64.deb`), the `.rpm` (Fedora,
   openSUSE: `sudo dnf install ./Roamies-*.x86_64.rpm`), or the `.AppImage` (any distro: `chmod +x` it and run it; only
   the AppImage updates itself). Needs glibc 2.38 or later: Ubuntu 24.04, Fedora 39, Debian 13 or newer. See
   [Linux (beta)](#linux-beta) for what works and how to set up shortcuts.

   **Development:** With Rust, Node.js 24+, the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) and, on macOS, the Xcode Command Line Tools installed:

   ```bash
   git clone https://github.com/KenKaiii/Roamies.git
   cd Roamies/showcase/tauri
   (cd sidecar && npm ci && npm test)
   ./build.sh dev        # debug build
   ./build.sh            # release bundle for this OS
   ```

   On Windows, run these in **Git Bash** (it comes with [Git for Windows](https://git-scm.com/download/win)), not PowerShell or
   Command Prompt: `build.sh` is a Bash script, and Windows PowerShell 5 doesn't accept `&&`.

2. Open the app and follow the setup guide to pick a look, connect a model and set up your shortcuts.
3. Open **Home** and type “Remind me to stretch in 10 minutes”. Press Enter, then choose **Show list** to see it.

Roamies checks the signature of each in-app update before installing it and restarting. On Linux, only the
AppImage updates itself.

<sub>The first time you sign in with Claude, Roamies downloads Claude Code (about 140 MB). On Windows and Linux, the voice model (about 670 MB) downloads once at setup.</sub>

## Local models

Roamies can run on a model on your own computer or server instead of a cloud provider: Ollama, LM Studio, or any
OpenAI-compatible server (llama.cpp, vLLM, oMLX and others). Connect them under **Model → Accounts**.
Use the arrows at the bottom of the accounts list to find your server.

For small models, **Model → Default → Lite mode** keeps chat, reminders, memory and web search, but turns off
screen reading, drawings, app control, file access and commands.

**What a model needs for the full experience:**

- **It sees images.** Roamies looks at your screen through screenshots.
- **It calls tools.** Everything Roamies does, from clicking to drawing on screen, is a tool call.
- **It points precisely.** To show you a button or click it, the model has to say where it is on a screenshot,
  to within a few pixels. This is called GUI grounding, and it's where small models fall down: they read the screen
  fine but point next to the thing, or at the wrong one.
- **It has 32k tokens of context or more.** The instructions and tools alone take about 13k.

**Models worth trying.** The Qwen3-VL family is the best at pointing that also chats and calls tools well. Third-party
ScreenSpot-Pro results (a grounding test on real app screenshots) put them at about:

| Model | ScreenSpot-Pro | Memory at 4-bit | Notes |
| --- | --- | --- | --- |
| Qwen3-VL 30B-A3B | ~60 | ~20 GB | Best pick if it fits: as fast as a 3B model |
| Qwen3-VL 32B | ~58 | ~20 GB | Slower than 30B-A3B for about the same pointing |
| Qwen3-VL 8B | ~55 | ~6 GB | The smallest worth using; expect it to miss small icons |

Smaller models (4B and under) can chat about your screen but often point at the wrong place. Qwen3.5 and Qwen3.6
models also work. Models made only for grounding (Holo2, MolmoPoint and the like) point better, but they
can't hold a conversation or call tools, so they don't suit Roamies.

<sub>Qwen3-VL and Qwen3.5 give positions on a 0 to 1000 grid instead of in pixels. Roamies knows this from the model's
name and converts. A fine-tune with a different name may point in the wrong place.</sub>

**Ollama:** install it from [ollama.com](https://ollama.com), run `ollama pull qwen3-vl:8b` (or `qwen3-vl:30b`), and
press **Connect** next to Ollama. Give it enough context: in Ollama's settings set **Context length** to 32k or more,
or start it with `OLLAMA_CONTEXT_LENGTH=32768`. Roamies warns you if it's too small.

**LM Studio:** install it from [lmstudio.ai](https://lmstudio.ai), download a vision model (Qwen3-VL 8B or larger),
turn on its server (**Developer → Start Server**, or `lms server start`), load the model with **Context Length** set to
32k or more, and press **Connect** next to LM Studio.

**Any other server:** press **Add server** next to *Another server*, then give it a name, its address (for example
`http://127.0.0.1:8080/v1`; Roamies adds `/v1` if you leave it off), and its API key if it needs one. Most servers
don't say whether a model can see images, so turn on **Its models can see images** when yours can (llama.cpp
says so itself). The server has to answer before it's saved. Start it with tool calling, vision and enough context on:

- **llama.cpp:** `llama-server -m model.gguf --mmproj mmproj.gguf --jinja -c 32768`
- **vLLM:** `vllm serve Qwen/Qwen3-VL-8B-Instruct --enable-auto-tool-choice --tool-call-parser hermes --max-model-len 32768`

<sub>With a model on your computer, your messages and screenshots stay on it. A server on another machine gets them
over your network, so use `https://` or a network you trust. A server's key is saved with your other sign-ins in
`~/.gg/auth.json` (shared with GG Coder), not in Roamies' settings file.</sub>

## Linux (beta)

Roamies on Linux is a beta: it runs on GNOME, KDE Plasma and other desktops, on Wayland or X11, but it's been tested
far less than on macOS and Windows. Bug reports with your distro, desktop and session (`echo $XDG_SESSION_TYPE`) help.

**What works:** the Roamie on screen, the panel, typed and spoken questions (speech runs on your computer), spoken
replies, memory and reminders, whole-screen screenshots and pointing at things on them, cards and diagrams, files and
commands, Open at Login, and in-app updates for the AppImage (a `.deb` or `.rpm` copy opens the download page instead).
With the bundled hands helper on Hyprland, it also reads windows, clicks and types in other apps, and asks about an area.
The helper needs Hyprland, AT-SPI, `ydotool`, `wtype`, `wl-clipboard`, ImageMagick, `grim` and `slurp`;
[`src-tauri/hands-linux/README.md`](showcase/tauri/src-tauri/hands-linux/README.md) lists them.

**Not yet:** circling while talking, and the Cursor size on Wayland.

**Wayland** (the default on Ubuntu, Fedora and KDE) doesn't let apps grab keys or see the pointer over other apps, so:

- Shortcuts are commands you bind to keys yourself. The panel's **Shortcuts** page lists them with a **Copy** button
  (for an AppImage they start with its path instead of `roamies`):

  | Command            | What it does                                        |
  | ------------------ | --------------------------------------------------- |
  | `roamies --talk`   | Start listening; press again (or pause) to send     |
  | `roamies --summon` | Show or hide the Roamie                             |
  | `roamies --ask`    | Ask by typing                                       |
  | `roamies --list`   | Show your list                                      |
  | `roamies --panel`  | Open the panel                                      |

  - **GNOME:** Settings › Keyboard › View and Customize Shortcuts › Custom Shortcuts › **+**, then the command and your keys.
  - **KDE Plasma:** System Settings › Keyboard › Shortcuts › **Add New** › **Command or Script**.
  - **Sway:** `bindsym Ctrl+Alt+space exec roamies --talk` in `~/.config/sway/config`.
  - **Hyprland:** `bind = CTRL ALT, SPACE, exec, roamies --talk` in `~/.config/hypr/hyprland.conf`.
- Walkthroughs play their steps one after another instead of waiting for your clicks.
- Screenshots go through your desktop's screenshot portal, which may ask you to allow them.

On X11 sessions the shortcuts work as on Windows (hold Ctrl+Alt to talk, Ctrl+Alt+S to show or hide).

**Troubleshooting:**

- **No tray icon on GNOME:** GNOME hides tray icons unless the
  [AppIndicator extension](https://extensions.gnome.org/extension/615/appindicator-support/) is on (Ubuntu has it on
  already). Without it, open Roamies again from your apps (or run `roamies --panel`) to get the panel.
- **The overlay draws black or not at all (often NVIDIA):** start Roamies with `WEBKIT_DISABLE_DMABUF_RENDERER=1`.
- **"Couldn't save the key" for Fish Audio:** Roamies keeps it in your keyring with `secret-tool`. Install it
  (`libsecret-tools` on Debian and Ubuntu, `libsecret` on Fedora and Arch) and make sure a keyring (GNOME Keyring,
  KWallet or KeePassXC) is running.
- **It can't hear you:** check **Listening → Talking → Microphone** and your system sound settings.
- **With fractional scaling** the Roamie may look a little soft, and pointing a little off.

## Privacy

AI sign-ins are stored in `~/.gg/auth.json`, shared with GG Coder. Separate Fish Audio and Gemini voice keys, and a
TypeSafe key if you add one, use the macOS Keychain, Windows DPAPI or your Linux desktop's keyring.

**Fast hands** (General page, off by default) makes simple steps in apps quicker by asking TypeSafe's Jev model which
on-screen control a step means. With it on, the names of the controls in the app being used (list items and tab titles too,
so email subjects or file names can be among them) and the step being done go to `api.typesafe.ai`, under your own TypeSafe
key. **Let Jev see the screen** (also off by default) lets it send a picture of that window's area of the screen, which can
include anything on top of it, when a step can't be placed from the names.

Roamies has no analytics, and nothing is collected by the developer. Your messages, and screenshots when you ask
about the screen, go to the AI provider you pick. [PRIVACY.md](PRIVACY.md) lists what's sent where.

## Uninstall

**macOS:**

1. Turn off **General → Open at login**, then click **Quit** in the panel sidebar.
2. Drag Roamies from Applications to the Trash.
3. Delete the `~/Roamies` folder (your settings, memory, chats, skills and what agents made), and `~/.gg/sidekick`
   and `~/.gg/sidekick.json` if they're there from an older version. Keep `~/.gg/auth.json` if you use GG Coder.
4. Open Keychain Access, search for "Roamies" and delete the Fish Audio and Gemini voice keys.

**Windows:**

1. Turn off **General → Open at login**, then uninstall Roamies from Settings > Apps.
2. Delete the `%USERPROFILE%\Roamies` folder, and `%USERPROFILE%\.gg\sidekick` and `%USERPROFILE%\.gg\sidekick.json` if
   they're there from an older version. Keep `auth.json` if you use GG Coder.
3. Delete the voice model folder, `%LOCALAPPDATA%\Roamies\models`.

**Linux:**

1. Turn off **General → Open at login**, then click **Quit** in the panel sidebar.
2. Remove the package (`sudo apt remove roamies` or `sudo dnf remove roamies`), or delete the AppImage.
3. Delete the `~/Roamies` folder (the voice model is in `~/Roamies/Data/models`), and `~/.gg/sidekick` and
   `~/.gg/sidekick.json` if they're there from an older version. Keep `~/.gg/auth.json` if you use GG Coder.
4. Delete the Fish Audio key: `secret-tool clear service com.kenkai.roamies account fish-audio`.

## Build with the framework

Every Roamie's brain is a [gg-framework](https://github.com/KenKaiii/gg-framework) agent running in a Node
sidecar. Want to build your own? Install just what you need.

- [**@kenkaiiii/gg-ai**](https://github.com/KenKaiii/gg-framework/blob/main/packages/gg-ai/README.md): Connect to AI providers and stream responses.
- [**@kenkaiiii/gg-agent**](https://github.com/KenKaiii/gg-framework/blob/main/packages/gg-agent/README.md): Build agents that use your tools and work through tasks.
- [**@kenkaiiii/gg-core**](https://github.com/KenKaiii/gg-framework/blob/main/packages/gg-core/README.md): Model selection, authentication, and local model discovery.
- [**@kenkaiiii/gg-engine**](https://github.com/KenKaiii/gg-framework/tree/main/packages/gg-engine): Web search, page reading and MCP connections.

For your own agent, start here:

```bash
npm install @kenkaiiii/gg-ai @kenkaiiii/gg-agent
```

The package links above cover setup and usage. Roamies is licensed under [AGPL-3.0](LICENSE): you can build
on it, and if you distribute your changes or run them as a network service, you share their source under
the same license.

## Contributing

Bug reports, ideas and pull requests are welcome. [Open an issue](https://github.com/KenKaiii/Roamies/issues)
to get started, read [CONTRIBUTING.md](CONTRIBUTING.md) before a pull request, and report security problems as described in [SECURITY.md](SECURITY.md).

## Learn with me

Want to make money with AI? **[Raid+](https://www.skool.com/kenkai)**: land your first paying client in 90 days or your money back, plus private tools you won't find anywhere else.

Want it built for you? **[work.kenkais.com](https://work.kenkais.com/)**

## Star history

<a href="https://star-history.com/#KenKaiii/Roamies&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=KenKaiii/Roamies&amp;type=Date&amp;theme=dark">
    <img alt="Roamies star history chart" src="https://api.star-history.com/svg?repos=KenKaiii/Roamies&amp;type=Date">
  </picture>
</a>

<p align="center">If Roamies is useful to you, ⭐ star the repo so more people find it.</p>
