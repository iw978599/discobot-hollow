import type { Engine } from '../engine';

// Hollow in Discobot's rack (Discobot's docs/GUEST_PROTOCOL.md): it takes one voice of its, plays it in the room, and
// sends back what is heard there.
interface Voice { id: string; name: string }
interface Page { get(): unknown; set(state: unknown): void; hello(): void; voices(): void; say(text: string): void }
export interface Hosted { voices: Voice[]; held: string | null; take(id: string | null): void; changed(): void }
export function join(engine: Engine, page: Page): Hosted {
  let host: Window | null = null, origin = '', latency = 120, wanted: string | null = null, late = 0, told = 0;
  const send = (message: Record<string, unknown>, transfer: Transferable[] = []) => host?.postMessage({ discobotGuest: 1, ...message }, { targetOrigin: origin, transfer }), ask = () => send({ type: 'selectInput', source: wanted });
  const hosted: Hosted = { voices: [], held: null, take(id) { wanted = id; ask(); send({ type: 'stateChanged' }); }, changed: () => send({ type: 'stateChanged' }) };
  addEventListener('message', event => {
    const { data } = event;
    if (event.source !== parent || !data || data.discobotGuest !== 1 || (host && event.origin !== origin)) return;
    if (data.type === 'hello') { const first = !host; host = parent; origin = event.origin; if (Number.isFinite(data.latencyMs)) latency = Math.max(0, Math.min(1000, data.latencyMs)); if (first) page.hello(); return; }
    if (!host) return;
    if (data.type === 'audio') void engine.stream(data.on === true, block => send({ type: 'audio', ...block }, [block.left.buffer, block.right.buffer])).catch(() => page.say('The sound could not be started in this browser.'));
    else if (data.type === 'getState') send({ type: 'state', id: data.id, state: { ...(page.get() as object), voice: wanted } });
    else if (data.type === 'setState') { page.set(data.state); const voice = data.state?.voice; wanted = typeof voice === 'string' ? voice.slice(0, 60) : null; ask(); }
    else if (data.type === 'sources') { hosted.voices = (Array.isArray(data.sources) ? data.sources : []).slice(0, 60).filter((one: any) => typeof one?.id === 'string').map((one: any) => ({ id: one.id, name: String(one.name ?? one.id).slice(0, 60) })); page.voices(); if (wanted && !hosted.held) ask(); }
    else if (data.type === 'inputSelected') { hosted.held = typeof data.source === 'string' ? data.source : null; page.voices(); }
    else if (data.type === 'input' && engine.context && data.source === hosted.held && data.left instanceof Float32Array && data.right instanceof Float32Array && data.left.length > 0 && data.left.length <= 16384 && data.right.length === data.left.length && data.sampleRate >= 8000 && data.sampleRate <= 192000 && Number.isFinite(data.wall)) {
      const when = engine.timeAt(data.wall - latency), behind = engine.context.currentTime - when;
      if (behind > 0) { if (++late >= 4 && performance.now() - told > 1500) { told = performance.now(); late = 0; send({ type: 'inputLate', ms: Math.ceil(behind * 1000) }); } } else late = 0;
      engine.take(data, when);
    }
  });
  for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => { if (engine.context && engine.context.state !== 'running') void engine.context.resume().catch(() => undefined); }, true);
  // The first word goes to whoever framed this page; nothing private is in it.
  parent.postMessage({ discobotGuest: 1, type: 'ready', name: 'Hollow', features: ['state', 'audio', 'input'] }, '*');
  return hosted;
}
