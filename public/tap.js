// Hands the page what is heard, in blocks of 1024. It is silent itself; being connected keeps it running.
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.left = new Float32Array(1024); this.right = new Float32Array(1024); this.count = 0; this.start = 0; }
  process([input]) {
    if (!this.count) this.start = currentTime;
    if (input[0]) { this.left.set(input[0], this.count); this.right.set(input[1] || input[0], this.count); } else { this.left.fill(0, this.count, this.count + 128); this.right.fill(0, this.count, this.count + 128); }
    this.count += 128;
    if (this.count >= 1024) { this.port.postMessage({ time: this.start, left: this.left, right: this.right }, [this.left.buffer, this.right.buffer]); this.left = new Float32Array(1024); this.right = new Float32Array(1024); this.count = 0; }
    return true;
  }
}
registerProcessor('hollow-tap', Tap);
