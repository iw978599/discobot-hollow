// Which moment of the audio clock is being heard, and when that is on the computer's. Firefox has getOutputTimestamp, but
// calling it can stop the whole page for good (seen on Linux with version 146, every time in some runs). What it gives there
// is only the two clocks now, less the time to the speakers, so that is worked out here instead.
interface Stamp { contextTime: number; performanceTime: number }
const stops = /firefox/i.test(navigator.userAgent);
export function stampOf(context: AudioContext): Stamp | null {
  if (stops) { const contextTime = context.currentTime - (context.outputLatency || 0); return contextTime > 0 ? { contextTime, performanceTime: performance.now() } : null; }
  const stamp = context.getOutputTimestamp?.();
  return stamp?.performanceTime && stamp.contextTime ? { contextTime: stamp.contextTime, performanceTime: stamp.performanceTime } : null;
}
