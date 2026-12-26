import type { Heard } from './sound/trace';

interface Place { input: GainNode; output: GainNode; convolver: ConvolverNode; ends: number }
export interface Block { wall: number; sampleRate: number; left: Float32Array; right: Float32Array }
export const RATE = 48000;
// How much a room's sound is turned up, so that a far corner can be heard while still being fainter than a near one.
export function makeup({ left, right }: Heard): number { let sum = 0; for (let n = 0; n < left.length; n++) sum += left[n] * left[n] + right[n] * right[n]; return sum > 0 ? 0.9 * (sum / 2) ** -0.36 : 0; }

export class Engine {
  context: AudioContext | null = null; mix = 1; private into: GainNode | null = null; private wet: GainNode | null = null; private dry: GainNode | null = null; private out: DynamicsCompressorNode | null = null; private speakers: GainNode | null = null;
  private places: Place[] = []; private heard: Heard | null = null; private playing: AudioBufferSourceNode | null = null; private microphone: { stream: MediaStream; node: MediaStreamAudioSourceNode } | null = null; private tap: AudioWorkletNode | null = null; private until = 0;
  // Sound can only be switched on by someone touching the page.
  ready(): AudioContext {
    if (!this.context) {
      const context = this.context = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
      this.into = context.createGain(); this.wet = context.createGain(); this.dry = context.createGain(); this.out = context.createDynamicsCompressor(); this.speakers = context.createGain();
      Object.assign(this.out.threshold, { value: -4 }); this.out.knee.value = 3; this.out.ratio.value = 20; this.out.attack.value = 0.002; this.out.release.value = 0.12;
      this.into.connect(this.dry).connect(this.out); this.wet.connect(this.out).connect(this.speakers).connect(context.destination);
      this.blend(this.mix); if (this.heard) this.enter(this.heard);
    }
    if (this.context.state !== 'running') void this.context.resume().catch(() => undefined);
    return this.context;
  }
  blend(mix: number) { this.mix = mix; if (!this.context) return; const now = this.context.currentTime; this.wet!.gain.setTargetAtTime(Math.sin(mix * Math.PI / 2), now, 0.02); this.dry!.gain.setTargetAtTime(Math.cos(mix * Math.PI / 2) * 0.7, now, 0.02); }
  // Moves into another room, or another part of one. What is still ringing in the last one is left to ring.
  enter(heard: Heard): void {
    this.heard = heard; const { context } = this; if (!context) return;
    const buffer = context.createBuffer(2, heard.left.length, heard.rate), level = makeup(heard); buffer.copyToChannel(heard.left as Float32Array<ArrayBuffer>, 0); buffer.copyToChannel(heard.right as Float32Array<ArrayBuffer>, 1);
    const convolver = new ConvolverNode(context, { disableNormalization: true, buffer }), input = context.createGain(), output = context.createGain(), now = context.currentTime, before = this.places.at(-1);
    output.gain.value = level; input.gain.setValueAtTime(before ? 0 : 1, now); if (before) { input.gain.linearRampToValueAtTime(1, now + 0.06); before.input.gain.cancelScheduledValues(now); before.input.gain.setValueAtTime(before.input.gain.value, now); before.input.gain.linearRampToValueAtTime(0, now + 0.06); before.ends = now + 0.1 + before.convolver.buffer!.duration; }
    this.into!.connect(input).connect(convolver).connect(output).connect(this.wet!); this.places.push({ input, output, convolver, ends: Infinity });
    // Each takes work, so only a few may go on ringing at once.
    this.places = this.places.filter((place, at) => {
      if (at < this.places.length - 3 || place.ends < now) { place.output.gain.setTargetAtTime(0, now, 0.03); setTimeout(() => { place.input.disconnect(); place.convolver.disconnect(); place.output.disconnect(); }, 250); return false; }
      return true;
    });
  }
  play(sound: AudioBuffer, loop: boolean, onEnd: () => void): void {
    const context = this.ready(); this.stop();
    const node = new AudioBufferSourceNode(context, { buffer: sound, loop }); node.connect(this.into!); node.onended = () => { node.disconnect(); if (this.playing === node) { this.playing = null; onEnd(); } }; node.start(); this.playing = node;
  }
  stop(): void { const node = this.playing; this.playing = null; if (node) node.stop(); if (this.microphone) { this.microphone.node.disconnect(); this.microphone.stream.getTracks().forEach(track => track.stop()); this.microphone = null; } }
  async listen(): Promise<void> {
    const context = this.ready(), stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.stop(); const node = context.createMediaStreamSource(stream); node.connect(this.into!); this.microphone = { stream, node };
  }
  // A sound as it is in the room, for a file.
  async inside(sound: AudioBuffer): Promise<[Float32Array, Float32Array]> {
    const heard = this.heard!, long = sound.length + heard.left.length, offline = new OfflineAudioContext(2, long, RATE), room = offline.createBuffer(2, heard.left.length, heard.rate), mix = this.mix;
    room.copyToChannel(heard.left as Float32Array<ArrayBuffer>, 0); room.copyToChannel(heard.right as Float32Array<ArrayBuffer>, 1);
    const node = new AudioBufferSourceNode(offline, { buffer: sound }), wet = new GainNode(offline, { gain: makeup(heard) * Math.sin(mix * Math.PI / 2) }), dry = new GainNode(offline, { gain: Math.cos(mix * Math.PI / 2) * 0.7 });
    node.connect(new ConvolverNode(offline, { disableNormalization: true, buffer: room })).connect(wet).connect(offline.destination); node.connect(dry).connect(offline.destination); node.start();
    const done = await offline.startRendering(); return [done.getChannelData(0), done.getChannelData(1)];
  }
  get level(): number { return this.out ? -this.out.reduction : 0; }

  // As Discobot's guest: a voice of its is played in here, and what comes of it is sent back instead of to the speakers.
  take(block: Block, when: number): void {
    const context = this.context!, at = Math.abs(when - this.until) < 0.004 ? this.until : when, buffer = context.createBuffer(2, block.left.length, block.sampleRate);
    if (at < context.currentTime) return;
    buffer.copyToChannel(block.left as Float32Array<ArrayBuffer>, 0); buffer.copyToChannel(block.right as Float32Array<ArrayBuffer>, 1);
    const node = new AudioBufferSourceNode(context, { buffer }); node.connect(this.into!); node.onended = () => node.disconnect(); node.start(at); this.until = at + block.left.length / block.sampleRate;
  }
  async stream(on: boolean, onBlock: (block: Block) => void): Promise<void> {
    const context = this.ready(); this.speakers!.gain.value = on ? 0 : 1;
    if (!on) { if (this.tap) { this.out!.disconnect(this.tap); this.tap.disconnect(); this.tap = null; } return; }
    if (this.tap) return;
    await context.audioWorklet.addModule(new URL('./tap.js', document.baseURI).href); if (this.tap) return;
    const tap = this.tap = new AudioWorkletNode(context, 'hollow-tap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    tap.port.onmessage = ({ data }) => onBlock({ wall: this.wallAt(data.time), sampleRate: context.sampleRate, left: data.left, right: data.right });
    this.out!.connect(tap).connect(context.destination);
  }
  // The audio clock and the computer's, which this page and Discobot share.
  timeAt(wall: number) { const context = this.context!, s = context.getOutputTimestamp(); return s.performanceTime && s.contextTime ? s.contextTime + (wall - performance.timeOrigin - s.performanceTime) / 1000 : context.currentTime + (wall - performance.timeOrigin - performance.now()) / 1000; }
  wallAt(time: number) { const context = this.context!, s = context.getOutputTimestamp(); return s.performanceTime && s.contextTime ? performance.timeOrigin + s.performanceTime + (time - s.contextTime) * 1000 : performance.timeOrigin + performance.now() + (time - context.currentTime) * 1000; }
}
