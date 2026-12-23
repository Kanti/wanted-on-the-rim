// Send the samples of the microphone to the page in blocks.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(2048); this.used = 0; }
  process(inputs) {
    const samples = inputs[0][0];
    if (samples) for (const s of samples) { this.block[this.used++] = s; if (this.used === this.block.length) { this.port.postMessage(this.block.slice()); this.used = 0; } }
    return true;
  }
}
registerProcessor("tap", Tap);
