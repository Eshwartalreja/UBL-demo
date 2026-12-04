// Captures the microphone, downsamples to 16 kHz mono and posts Int16 PCM
// chunks of 40 ms (640 samples) — what the transcriber expects. Each output
// sample averages the input samples it covers (a light anti-alias filter),
// which keeps consonants crisper for speech recognition than picking one.
class MicCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / 16000;
    this.pos = 0;            // where the next output sample starts, in input samples
    this.sum = 0;
    this.count = 0;
    this.buf = new Int16Array(640);
    this.n = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.sum += ch[i];
      this.count++;
      if (++this.pos < this.step) continue;
      this.pos -= this.step;
      const s = Math.max(-1, Math.min(1, this.sum / this.count));
      this.sum = 0;
      this.count = 0;
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.buf.length) {
        this.port.postMessage({ pcm: this.buf.buffer }, [this.buf.buffer]);
        this.buf = new Int16Array(640);
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('mic-capture', MicCapture);
