// Which moment of the audio clock is being heard, and when that is on the computer's. In Firefox on Linux, asking how long
// sound takes to reach the speakers (getOutputTimestamp does, and outputLatency) while the sound is still starting can stop
// the whole page for good. So there it is left alone at first, then asked now and then, and the rest is worked out here.
interface Stamp { contextTime: number; performanceTime: number }
const careful = /firefox/i.test(navigator.userAgent), SETTLED = 1, EVERY = 2, known = new WeakMap<AudioContext, { latency: number; at: number }>();
export function stampOf(context: AudioContext): Stamp | null {
  if (!careful) { const stamp = context.getOutputTimestamp?.(); return stamp?.performanceTime && stamp.contextTime ? { contextTime: stamp.contextTime, performanceTime: stamp.performanceTime } : null; }
  const now = context.currentTime; let last = known.get(context);
  if (now > SETTLED && context.state === 'running' && (!last || now - last.at > EVERY)) known.set(context, last = { latency: context.outputLatency || 0, at: now });
  const contextTime = now - (last?.latency ?? 0);
  return contextTime > 0 ? { contextTime, performanceTime: performance.now() } : null;
}
