// The microphone in pieces of 32 ms: 512 samples of 16 bits at 16 kHz (call-mic.js).
registerProcessor('call-mic', class extends AudioWorkletProcessor {
  piece = new Int16Array(512); n = 0;
  process([[x]]) {
    for (const v of x ?? []) {
      this.piece[this.n++] = Math.max(-1, Math.min(1, v)) * 32767;
      if (this.n === 512) { this.port.postMessage(this.piece.slice().buffer); this.n = 0; }
    }
    return true;
  }
});
