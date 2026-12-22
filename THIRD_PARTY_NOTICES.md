# Third-party notices

Emma is licensed under [AGPL-3.0](LICENSE). It builds on the components below, each under its own license.

| Component | How it's used | License |
| --------- | ------------- | ------- |
| [Tauri](https://tauri.app) 2 (`tauri`, `tauri-build`) and plugins `tauri-plugin-single-instance`, `tauri-plugin-updater` | desktop shell, see `showcase/tauri/src-tauri/Cargo.toml` | MIT OR Apache-2.0 |
| [Node.js](https://nodejs.org) v24.22.2 | bundled runtime for the sidecar (version in `showcase/tauri/sidecar/fetch-node.sh`) | MIT |
| [@kenkaiiii/gg-agent](https://github.com/KenKaiii/gg-framework), gg-ai, gg-core, gg-engine 8.3.0 | agent framework in the sidecar | AGPL-3.0-only |
| [zod](https://zod.dev) 4.6.7 | schema validation in the sidecar | MIT |
| [@anthropic-ai/claude-agent-sdk](https://www.npmjs.com/package/@anthropic-ai/claude-agent-sdk) 0.3.337 | Claude sign-in support in the sidecar | Proprietary: "© Anthropic PBC. All rights reserved. Use is subject to the Legal Agreements outlined here: https://code.claude.com/docs/en/legal-and-compliance." (not open source) |
| Claude Code | downloaded at sign-in with Claude, not bundled | Anthropic's terms |
| [Doto](https://github.com/oliverlalan/Doto), [Martian Mono](https://github.com/evilmartians/mono) and [Readex Pro](https://github.com/ThomasJockin/readexpro) (its Arabic letters, for replies in Arabic) fonts | text in the app | SIL Open Font License 1.1, texts in `showcase/onboarding/fonts/` |
| [three.js](https://threejs.org) 0.184.0 and [@pixiv/three-vrm](https://github.com/pixiv/three-vrm) 3.5.2 | draw Emma's character live on the desktop when her model file is on the computer; bundled as one file, `showcase/roamies/vendor/three-vrm.js`, loaded only then | MIT (both; full texts in `showcase/roamies/vendor/LICENSES.txt`) |
| [Natural Earth](https://www.naturalearthdata.com) 1:110m countries | country outlines for map cards (`showcase/roamies/world.js`) and their names (`showcase/tauri/sidecar/countries.mjs`) | Public domain |
| [NVIDIA Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), [ONNX export by istupakov](https://huggingface.co/istupakov/parakeet-tdt-0.6b-v3-onnx) | Windows speech model, downloaded at setup, not bundled | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Qwen3-ASR 0.6B](https://huggingface.co/Qwen/Qwen3-ASR-0.6B), [GGUF export by sakasegawa](https://huggingface.co/sakasegawa/Qwen3-ASR-0.6B-GGUF) | hears you in fast calls (Windows), downloaded when they're switched on, not bundled | Apache-2.0 |
| [speech.cpp](https://github.com/nyosegawa/speech.cpp) 0.20.0 | runs Qwen3-ASR in fast calls, downloaded with it, not bundled | MIT |
| [Phonon 31M](https://huggingface.co/gradium/phonon-31m-en) and its voice Maeve, by Gradium | her voice in fast calls, downloaded when they're switched on, not bundled | Apache-2.0 |
| [ptts](https://crates.io/crates/ptts) 0.10.0 and `xn` 0.2.16 | run Phonon in the Windows calls helper | MIT OR Apache-2.0 |
| [Silero VAD](https://github.com/snakers4/silero-vad) 6.2.0 | tells when someone talks in fast calls; bundled (`showcase/tauri/sidecar/vad`, with its license) | MIT |
| Microsoft Visual C++ runtime (`msvcp140.dll`, `msvcp140_1.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`) | installed beside the Windows helpers, which need it | Microsoft Visual Studio redistributable code terms |
| [parakeet-rs](https://github.com/altunenes/parakeet-rs) 0.4.4 | runs the speech model in the Windows voice helper | MIT OR Apache-2.0 |
| [ONNX Runtime](https://onnxruntime.ai) 1.31.0, Microsoft's build (`onnxruntime.dll`, `libonnxruntime.so`, from the `Microsoft.ML.OnnxRuntime` NuGet package; version in `showcase/tauri/fetch-onnxruntime.sh`) | bundled on Windows and Linux; the voice helper loads it to run the speech model | MIT, © Microsoft Corporation |

## Full dependency list

These are the main components. To see every dependency, including indirect ones:

```bash
cd showcase/tauri/sidecar && npm ls --all
cd showcase/tauri/src-tauri && cargo tree
cd showcase/tauri/src-tauri/voice-win && cargo tree
```
