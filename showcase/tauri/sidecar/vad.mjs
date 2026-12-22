// Is someone talking? Silero VAD v6.2 (MIT, vad/LICENSE.txt), run in plain JavaScript: one number from 0 to 1 for every
// 32 ms of microphone, in a millisecond or two, with nothing to install. Like the C++ version it's checked against
// (test/vad.test.mjs), it carries nothing over from the piece before but its memory: the calls were tuned that way.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FRAME = 512; // samples of 16 kHz sound
const CONTEXT = 64, HIDDEN = 128, BINS = 129;
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vad', 'silero-v6.2.0.bin');

const half = (h) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
};

/** The weights by name, from whisper.cpp's file layout: a header, then each tensor's shape, name and numbers. */
export function readWeights(file = FILE) {
  const b = fs.readFileSync(file);
  let at = 0;
  const int = () => { at += 4; return b.readInt32LE(at - 4); };
  if (int() !== 0x67676d6c) throw new Error('not a speech detector file');
  const skip = (n) => { at += n; };
  skip(int()); // the model's name
  skip(3 * 4); // its version
  skip(2 * 4); // window, context
  skip(int() * 3 * 4); // the encoder's layers
  skip(4 * 4); // the memory's and the last layer's sizes
  const out = {};
  while (at < b.length) {
    const dims = int(), chars = int(), type = int(), shape = Array.from({ length: dims }, int);
    const name = b.toString('utf8', at, at += chars), n = shape.reduce((x, y) => x * y, 1), f = new Float32Array(n);
    for (let i = 0; i < n; i++, at += type === 1 ? 2 : 4) f[i] = type === 1 ? half(b.readUInt16LE(at)) : b.readFloatLE(at);
    out[name.replace('_model.', '')] = f;
  }
  return out;
}

// One layer over time: channels are rows ([channel * steps + step]), a kernel of 3, one step of padding, then ReLU.
function layer(x, from, steps, { weight, bias, to, stride }) {
  const n = Math.floor((steps - 1) / stride) + 1, y = new Float32Array(to * n);
  for (let o = 0; o < to; o++) {
    for (let t = 0; t < n; t++) {
      let sum = bias[o];
      const mid = t * stride, w = o * from * 3;
      for (let i = 0; i < from; i++) {
        const r = i * steps + mid, k = w + i * 3;
        if (mid > 0) sum += weight[k] * x[r - 1];
        sum += weight[k + 1] * x[r];
        if (mid + 1 < steps) sum += weight[k + 2] * x[r + 1];
      }
      y[o * n + t] = sum > 0 ? sum : 0;
    }
  }
  return [y, n];
}
const sigmoid = (v) => 1 / (1 + Math.exp(-v));

let shared = null;
export class SpeechDetector {
  constructor(weights = (shared ??= readWeights())) {
    const w = weights, enc = (i, to, stride) => ({ weight: w[`encoder.${i}.reparam_conv.weight`], bias: w[`encoder.${i}.reparam_conv.bias`], to, stride });
    this.w = w;
    this.layers = [enc(0, 128, 1), enc(1, 64, 2), enc(2, 64, 2), enc(3, 128, 1)];
    this.x = new Float32Array(CONTEXT + FRAME + CONTEXT); // quiet, the piece, and its end mirrored
    this.reset();
  }

  /** Forget what came before: a new call. */
  reset() { this.h = new Float32Array(HIDDEN); this.c = new Float32Array(HIDDEN); }

  /** pcm: 512 samples (Int16Array) → how likely someone is talking, 0 to 1. */
  hear(pcm) {
    const { x, w } = this, end = CONTEXT + FRAME;
    for (let i = 0; i < FRAME; i++) x[CONTEXT + i] = pcm[i] / 32768;
    for (let i = 0; i < CONTEXT; i++) x[end + i] = x[end - 2 - i]; // mirrored at the end
    // The sound's spectrum, 4 steps of it.
    const basis = w['stft.forward_basis_buffer'], steps = 4;
    let y = new Float32Array(BINS * steps), n = steps, from = BINS;
    for (let t = 0; t < steps; t++) {
      for (let f = 0; f < BINS; f++) {
        let re = 0, im = 0;
        const a = f * 256, b = (f + BINS) * 256, s = t * 128;
        for (let i = 0; i < 256; i++) { const v = x[s + i]; re += v * basis[a + i]; im += v * basis[b + i]; }
        y[f * steps + t] = Math.sqrt(re * re + im * im);
      }
    }
    for (const l of this.layers) { [y, n] = layer(y, from, n, l); from = l.to; }
    // Its memory (an LSTM), then one number.
    const g = new Float32Array(4 * HIDDEN), wi = w['decoder.rnn.weight_ih'], wh = w['decoder.rnn.weight_hh'], bi = w['decoder.rnn.bias_ih'], bh = w['decoder.rnn.bias_hh'];
    for (let o = 0; o < 4 * HIDDEN; o++) {
      let sum = bi[o] + bh[o];
      for (let i = 0; i < HIDDEN; i++) sum += wi[o * HIDDEN + i] * y[i * n] + wh[o * HIDDEN + i] * this.h[i];
      g[o] = sum;
    }
    const last = w['decoder.decoder.2.weight'];
    let p = w['decoder.decoder.2.bias'][0];
    for (let i = 0; i < HIDDEN; i++) {
      this.c[i] = sigmoid(g[HIDDEN + i]) * this.c[i] + sigmoid(g[i]) * Math.tanh(g[2 * HIDDEN + i]);
      this.h[i] = sigmoid(g[3 * HIDDEN + i]) * Math.tanh(this.c[i]);
      if (this.h[i] > 0) p += last[i] * this.h[i];
    }
    return sigmoid(p);
  }
}
