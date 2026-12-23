// Record speech and make a WAV file with 16 kHz.
const RATE = 16000, LONGEST = 25;

export class Recorder {
  constructor({ onAudio, onLevel, onState }) {
    Object.assign(this, { onAudio, onLevel, onState }); this.state = "aus"; this.blocks = []; this.before = []; this.noise = .006; this.quiet = 0; this.loud = 0; this.auto = false; this.stopAfterSilence = false;
  }
  static get possible() { return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.AudioWorkletNode); }

  async open() {
    if (this.context) { await this.context.resume(); return; }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    this.context = new AudioContext(); await this.context.audioWorklet.addModule("/web/phone/worklet.js");
    const node = new AudioWorkletNode(this.context, "tap", { numberOfOutputs: 0 }); node.port.onmessage = (e) => this.take(e.data);
    this.context.createMediaStreamSource(this.stream).connect(node); this.stream.getAudioTracks()[0].onended = () => { this.context?.close(); this.context = null; this.cancel(); }; await this.context.resume();
  }

  start(stopAfterSilence = false) { this.stopAfterSilence = stopAfterSilence; this.blocks = [...this.before]; this.spoke = false; this.quiet = 0; this.set("hoert"); }
  stop() { if (this.state !== "hoert") return; const blocks = this.blocks; this.blocks = []; this.set("aus"); if (blocks.length) this.onAudio(this.wav(blocks), this.byItself); this.byItself = false; }
  cancel() { this.blocks = []; this.set("aus"); this.byItself = false; }
  /** In the automatic mode, the recorder starts when somebody speaks. */
  automatic(on) { this.auto = on; if (!on && this.byItself) this.cancel(); }
  set(state) { if (state !== this.state) { this.state = state; this.onState(state, this.byItself); } }

  take(block) {
    const seconds = block.length / this.context.sampleRate; let sum = 0; for (const s of block) sum += s * s; const level = Math.sqrt(sum / block.length), limit = Math.max(.012, this.noise * 3.2), speech = level > limit;
    this.onLevel(Math.min(1, level * 9));
    if (this.state !== "hoert") {
      if (!speech) this.noise += (level - this.noise) * .05;
      this.before.push(block); while (this.before.length * seconds > .4) this.before.shift();
      this.loud = speech ? this.loud + seconds : 0; if (this.auto && this.loud > .11) { this.byItself = true; this.start(true); }
      return;
    }
    this.blocks.push(block); if (speech) { this.spoke = true; this.quiet = 0; } else this.quiet += seconds;
    if (this.stopAfterSilence && this.spoke && this.quiet > 1.1) this.stop(); else if (this.stopAfterSilence && !this.spoke && this.quiet > 6) this.cancel(); else if (this.blocks.length * seconds > LONGEST) this.stop();
  }

  wav(blocks) {
    const from = this.context.sampleRate, all = new Float32Array(blocks.reduce((n, b) => n + b.length, 0)); let at = 0; for (const b of blocks) { all.set(b, at); at += b.length; }
    const count = Math.floor(all.length * RATE / from), step = from / RATE, view = new DataView(new ArrayBuffer(44 + count * 2)), word = (o, s) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
    word(0, "RIFF"); view.setUint32(4, 36 + count * 2, true); word(8, "WAVEfmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, "data"); view.setUint32(40, count * 2, true);
    // The mean value of some samples is a simple low-pass filter.
    for (let i = 0; i < count; i++) { const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step)); let s = 0; for (let k = a; k < b; k++) s += all[k] || 0; view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s / (b - a))) * 32767, true); }
    return new Blob([view], { type: "audio/wav" });
  }
}
