import type { Room } from './sound/room';
import type { Heard } from './sound/trace';
import type { Answer, Ask } from './sound/worker';

// Has rooms worked out off the page's own thread: roughly while something is being dragged, then carefully once it rests.
// Only the newest room is ever waiting.
export class Listener {
  private readonly worker = new Worker(new URL('./sound/worker.ts', import.meta.url), { type: 'module' });
  private next: Ask | null = null; private busy = false; private id = 0; private resting: ReturnType<typeof setTimeout> | undefined; private careful = false;
  constructor(private readonly rate: number, private readonly done: (heard: Heard, careful: boolean) => void) {
    this.worker.onmessage = ({ data }: MessageEvent<Answer>) => { this.busy = false; this.done(data.heard, this.careful); this.go(); };
  }
  ask(room: Room, moving: boolean): void {
    clearTimeout(this.resting);
    const copy = structuredClone(room), paths = 420;
    if (moving) { this.next = { id: ++this.id, room: copy, options: { rays: 900, rate: this.rate, paths } }; this.resting = setTimeout(() => this.ask(copy, false), 350); } else this.next = { id: ++this.id, room: copy, options: { rate: this.rate, paths } };
    this.go();
  }
  private go(): void { if (this.busy || !this.next) return; this.busy = true; this.careful = this.next.options.rays === undefined; this.worker.postMessage(this.next); this.next = null; }
}
