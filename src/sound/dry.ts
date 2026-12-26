// Things to hear in a room, made here with no echo of their own.
export const DRY = [{ id: 'clap', name: 'Clap', once: true }, { id: 'drums', name: 'Drums', once: false }, { id: 'plucks', name: 'Plucked strings', once: false }, { id: 'choir', name: 'Voices', once: false }, { id: 'steps', name: 'Footsteps', once: false }] as const;
export type DryId = typeof DRY[number]['id'];

const noiseOf = (seed: number) => { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2147483648 - 1; }; };
type Put = (at: number, seconds: number, wave: (t: number, n: number) => number) => void;
function clap(put: Put, at: number, noise: () => number, level: number) { let low = 0, high = 0; put(at, 0.12, t => { const burst = [0, 0.009, 0.019].reduce((sum, start, n) => sum + (t >= start ? Math.exp(-(t - start) * (n === 2 ? 60 : 300)) : 0), 0), hiss = noise(); low += (hiss - low) * 0.35; high += (low - high) * 0.08; return (low - high) * burst * level; }); }
function kick(put: Put, at: number) { let turn = 0; put(at, 0.4, (t, n) => { void n; turn += (48 + 190 * Math.exp(-t * 38)) / 48000; return Math.sin(2 * Math.PI * turn) * Math.exp(-t * 11) * 0.95; }); }
function hat(put: Put, at: number, noise: () => number, level: number) { let was = 0; put(at, 0.08, t => { const hiss = noise(), out = hiss - was; was = hiss; return out * Math.exp(-t * 75) * level; }); }
function pluck(put: Put, at: number, hz: number, noise: () => number) { const size = Math.round(48000 / hz), line = Float32Array.from({ length: size }, noise); let low = 0; for (let n = 0; n < size; n++) line[n] = low += (line[n] - low) * 0.5; put(at, 1.8, (t, n) => { const here = n % size, out = line[here]; line[here] = (out + line[(here + 1) % size]) * 0.4985; return out * 0.8 * Math.min(1, (1.8 - t) * 20); }); }
// "Ah": a buzz through the three resonances of a throat.
function voice(put: Put, at: number, seconds: number, hz: number, vowel: number[]) {
  const states = vowel.map(() => [0, 0]); let turn = 0;
  put(at, seconds, t => {
    turn = (turn + hz * (1 + 0.006 * Math.sin(2 * Math.PI * 5.2 * t) * Math.min(1, t * 2)) / 48000) % 1; const buzz = turn < 0.6 ? Math.sin(Math.PI * turn / 0.6) ** 2 - 0.3 : -0.3; let sum = buzz * 0.12;
    vowel.forEach((centre, n) => { const r = Math.exp(-Math.PI * (70 + 30 * n) / 48000), s = states[n], out = buzz * (1 - r) * [2.4, 1.8, 0.9][n] + 2 * r * Math.cos(2 * Math.PI * centre / 48000) * s[0] - r * r * s[1]; s[1] = s[0]; s[0] = out; sum += out * 0.5; });
    return sum * Math.min(1, t / 0.08, (seconds - t) / 0.18) * 0.3;
  });
}
export function dryOf(id: DryId): Float32Array {
  const rate = 48000, seconds = { clap: 0.2, drums: 4, plucks: 6.4, choir: 9, steps: 3.2 }[id], out = new Float32Array(seconds * rate), noise = noiseOf(11);
  const put: Put = (at, long, wave) => { const start = Math.round(at * rate); for (let n = 0; n < long * rate; n++) out[(start + n) % out.length] += wave(n / rate, n); };
  if (id === 'clap') clap(put, 0, noise, 2.6);
  if (id === 'drums') { for (const step of [0, 6, 8, 14, 16, 19, 22, 24]) kick(put, step / 8); for (const step of [4, 12, 20, 28]) clap(put, step / 8, noise, 2); for (let step = 0; step < 32; step++) hat(put, step / 8, noise, step % 4 === 2 ? 0.22 : 0.1); }
  if (id === 'plucks') [57, 64, 69, 72, 76, 72, 69, 64, 53, 60, 65, 69, 72, 69, 65, 60].forEach((note, n) => pluck(put, n * 0.4, 440 * 2 ** ((note - 69) / 12), noise));
  if (id === 'choir') [[57, 60, 64], [55, 59, 62], [53, 57, 60]].forEach((chord, n) => chord.forEach((note, part) => voice(put, n * 3 + part * 0.03, 2.1, 440 * 2 ** ((note - 69) / 12), [[730, 1090, 2440], [570, 840, 2410], [730, 1090, 2440]][n])));
  if (id === 'steps') for (let n = 0; n < 6; n++) { let low = 0; put(n * 0.533 + 0.02, 0.09, t => { low += (noise() - low) * (n % 2 ? 0.12 : 0.16); return low * Math.exp(-t * 70) * 2.6 + Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t * 60) * 0.5; }); put(n * 0.533 + 0.11, 0.05, t => { low += (noise() - low) * 0.3; return low * Math.exp(-t * 110) * 0.9; }); }
  let top = 0; for (const value of out) top = Math.max(top, Math.abs(value));
  return out.map(value => value * 0.8 / top);
}
