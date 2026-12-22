// Fast calls, her window's part (sidecar callmode.mjs has the rest): the microphone while a call is on, how much of her
// words has been heard, and what she looks like meanwhile (R.call.mode, for remi-body.js). The microphone is opened here
// and not in the voice helper because her voice plays here: that's what lets the browser take it out of what it hears.
// The sound goes to the sidecar on this PC only, and only while a call is on.
(() => {
  const R = window.Roamie;
  let send = () => {}, take = 0, open = null, tick = null, hearing = false, thinking = false;

  const base64 = (buffer) => { let s = ''; for (const b of new Uint8Array(buffer)) s += String.fromCharCode(b); return btoa(s); };
  const shut = (m) => { m?.stream.getTracks().forEach((t) => t.stop()); m?.ctx?.close().catch(() => {}); };

  const listen = (deviceId) => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } });
  const QUIET = 250; // pieces: 8 s

  // The device behind each picked name, from the last call: opening another microphone first can make a Bluetooth headset
  // change to its phone sound and back.
  const KNOWN = 'call-mic';
  const known = () => { try { return JSON.parse(localStorage.getItem(KNOWN)) ?? {}; } catch { return {}; } };
  const remember = (name, id) => { try { localStorage.setItem(KNOWN, JSON.stringify({ [name]: id })); } catch { /* found again next time */ } };

  // name: the microphone picked in the settings, as Windows calls it ('' is automatic, Windows' default). The browser
  // may add to the name ("… (Bluetooth)"), and tells the names only once a microphone is open.
  async function start(name = '') {
    const mine = ++take;
    let m = null;
    try {
      const is = (label) => label === name || label.startsWith(`${name} (`), id = name && known()[name];
      const before = id ? await listen(id).catch(() => null) : null;
      m = { stream: before ?? await listen(), ctx: null };
      if (mine !== take) return shut(m);
      let picked = !!name && is(m.stream.getAudioTracks()[0].label);
      if (name && !picked) {
        const d = (await navigator.mediaDevices.enumerateDevices()).find((x) => x.kind === 'audioinput' && x.deviceId !== 'default' && x.deviceId !== 'communications' && is(x.label));
        if (mine !== take) return shut(m);
        const other = d && await listen(d.deviceId).catch(() => null);
        if (other) { shut(m); m = { stream: other, ctx: null }; picked = true; remember(name, d.deviceId); }
        if (mine !== take) return shut(m);
      }
      const { stream } = m;
      send({ type: 'call_mic_on', picked, missing: !!name && !picked });
      m.ctx = new AudioContext({ sampleRate: 16000 });
      await m.ctx.audioWorklet.addModule('roamies/call-worklet.js');
      if (mine !== take) return shut(m);
      const node = new AudioWorkletNode(m.ctx, 'call-mic');
      let pieces = 0, sound = false; // a muted microphone sends nothing but zeros
      node.port.onmessage = ({ data }) => {
        if (mine !== take) return;
        send({ type: 'call_mic', pcm: base64(data) });
        if (!sound && ++pieces <= QUIET) { sound = new Int16Array(data).some((v) => v); if (!sound && pieces === QUIET) send({ type: 'call_silent' }); }
      };
      m.ctx.createMediaStreamSource(stream).connect(node);
      stream.getAudioTracks()[0].onended = () => { if (mine === take) send({ type: 'call_no_mic', why: 'it was unplugged' }); };
      open = m;
    } catch (e) {
      shut(m);
      if (mine === take) send({ type: 'call_no_mic', why: `${e.name}: ${e.message}` });
    }
  }

  function end() {
    take++; shut(open); open = null;
    clearInterval(tick); tick = null; hearing = thinking = false;
    R.voiceOut?.hold(false);
  }

  R.call = {
    get on() { return tick != null; },
    /** What she's doing in the call: 'listen', 'think', or null while she speaks or with no call on. */
    get mode() { return tick == null || R.voiceOut?.playing() ? null : hearing ? 'listen' : thinking ? 'think' : 'listen'; },
    handle(m, sender) {
      if (sender) send = sender;
      if (m.on === true) {
        end(); start(typeof m.mic === 'string' ? m.mic : '');
        R.liveSpoken = true; // heard, not read: her window keeps the bubbles away even when replies are usually text
        R.voiceOut?.warm();
        tick = setInterval(() => {
          const v = R.voiceOut, id = v?.id();
          if (typeof id === 'string' && id.startsWith('call-')) { if (v.playing()) thinking = false; send({ type: 'call_played', id, samples: Math.round((v.played() ?? 0) * 24000) }); }
        }, 100);
      } else if (m.on === false) end();
      if ('hold' in m) R.voiceOut?.hold(!!m.hold);
      if ('hearing' in m) { hearing = !!m.hearing; if (hearing) thinking = false; }
      if (m.thinking) thinking = true;
    },
  };
})();
