import { h } from './dom';
import { isRoom, materialOf, type Point, type Room } from './sound/room';

// The room as seen from above. Its corners, the sound and the ears are buttons laid over a drawing, to be dragged or
// moved with the arrow keys; a wall is chosen by pressing it.
export interface PlanPage { room: Room; chosen: number | null; changed(moving: boolean): void; choose(wall: number | null): void }
const SLOW = 260;
export class Plan {
  readonly element = h('div', { class: 'plan' }); private readonly canvas = h('canvas', { 'aria-hidden': true }); private readonly handles = h('div', { class: 'handles' });
  private scale = 20; private left = 0; private top = 0; private width = 0; private height = 0; private dragging = false;
  private paths: Float32Array[] = []; private started = -1; private frame = 0; private kept = '';
  constructor(private readonly page: PlanPage) { this.element.append(this.canvas, this.handles); new ResizeObserver(() => { this.fit(); this.build(); }).observe(this.element); }
  private at([x, y]: Point): Point { return [this.left + x * this.scale, this.top + y * this.scale]; }
  private fit(): void {
    const { clientWidth, clientHeight } = this.element, { corners } = this.page.room, xs = corners.map(corner => corner[0]), ys = corners.map(corner => corner[1]), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys), edge = 44;
    if (!clientWidth) return;
    this.width = clientWidth; this.height = clientHeight; const ratio = Math.min(2, devicePixelRatio || 1); this.canvas.width = clientWidth * ratio; this.canvas.height = clientHeight * ratio;
    this.scale = Math.min((clientWidth - edge * 2) / w, (clientHeight - edge * 2) / d); this.left = clientWidth / 2 - (Math.min(...xs) + w / 2) * this.scale; this.top = clientHeight / 2 - (Math.min(...ys) + d / 2) * this.scale;
  }
  // After anything about the room has changed from outside.
  show(): void { if (!this.dragging) this.fit(); const { corners } = this.page.room, now = `${corners.length} ${this.page.chosen}`; if (now !== this.kept || !this.handles.childElementCount) this.build(); else this.place(); this.draw(); }
  private readonly spots: Array<{ element: HTMLElement; at: () => Point }> = [];
  private place(): void { for (const { element, at } of this.spots) { const [x, y] = at(); element.style.transform = `translate(${x}px, ${y}px)`; } }
  private build(): void {
    const { page } = this, focused = (document.activeElement as HTMLElement | null)?.dataset.spot; this.kept = `${page.room.corners.length} ${page.chosen}`; this.spots.length = 0; this.handles.replaceChildren();
    const add = (name: string, label: string, at: () => Point, move: (by: Point, keys: boolean) => boolean, body?: Node, off = false) => {
      let from: { x: number; y: number } | null = null; let tidy = 0;
      const element = h('button', { type: 'button', class: name.replace(/\d+/, ''), 'data-spot': name, 'aria-label': label, title: label,
        onpointerdown: (event: PointerEvent) => { if (event.button) return; element.setPointerCapture(event.pointerId); from = { x: event.clientX, y: event.clientY }; this.dragging = true; },
        onpointermove: (event: PointerEvent) => { if (!from) return; const by: Point = off ? [event.clientX, event.clientY] : [(event.clientX - from.x) / this.scale, (event.clientY - from.y) / this.scale]; if (off || Math.hypot(...by) * this.scale > 0.5) { if (move(by, false)) from = { x: event.clientX, y: event.clientY }; page.changed(true); } },
        onpointerup: () => { if (!from) return; from = null; this.dragging = false; page.changed(false); }, onpointercancel: () => { from = null; this.dragging = false; page.changed(false); },
        onkeydown: (event: KeyboardEvent) => { const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Point>)[event.key]; if (!way) return; event.preventDefault(); const far = event.shiftKey ? 1 : 0.1; move([way[0] * far, way[1] * far], true); this.dragging = true; page.changed(true); this.dragging = false; clearTimeout(tidy); tidy = window.setTimeout(() => this.show(), 700); } }, body);
      this.spots.push({ element, at }); this.handles.append(element);
    };
    const attempt = (change: (room: Room) => void) => { const next = structuredClone(page.room); change(next); if (!isRoom(next)) return false; Object.assign(page.room, next); return true; };
    page.room.corners.forEach((_, n) => add(`corner${n}`, `Corner ${n + 1}`, () => this.at(page.room.corners[n]), by => attempt(room => { room.corners[n] = [room.corners[n][0] + by[0], room.corners[n][1] + by[1]]; })));
    page.room.corners.forEach((_, n) => { const wall = h('button', { type: 'button', class: 'wall', 'data-spot': `wall${n}`, 'aria-label': `Wall ${n + 1}, ${materialOf(page.room.walls[n]).name}`, 'aria-pressed': String(page.chosen === n), onclick: () => page.choose(page.chosen === n ? null : n) }); this.spots.push({ element: wall, at: () => { const a = page.room.corners[n], b = page.room.corners[(n + 1) % page.room.corners.length]; return this.at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); } }); this.handles.append(wall); });
    const step = (what: 'source' | 'ears') => (by: Point) => attempt(room => { room[what] = [room[what][0] + by[0], room[what][1] + by[1]]; });
    add('source', 'The sound', () => this.at(page.room.source), step('source')); add('ears', 'You', () => this.at(page.room.ears), step('ears'));
    const nose = (): Point => { const [x, y] = this.at(page.room.ears), turn = page.room.turn * Math.PI / 180; return [x + Math.cos(turn) * 34, y + Math.sin(turn) * 34]; };
    add('nose', 'The way you face', nose, (by, keys) => { if (keys) page.room.turn = (page.room.turn + (by[0] + by[1] > 0 ? 1 : -1) * (Math.abs(by[0] + by[1]) > 0.5 ? 30 : 5) + 360) % 360; else { const box = this.element.getBoundingClientRect(), [x, y] = this.at(page.room.ears); page.room.turn = (Math.atan2(by[1] - box.top - y, by[0] - box.left - x) * 180 / Math.PI + 360) % 360; } return true; }, undefined, true);
    this.place(); this.draw(); if (focused) this.handles.querySelector<HTMLElement>(`[data-spot="${focused}"]`)?.focus();
  }
  // A clap going out into the room, slowed down until it can be seen.
  clap(paths: Float32Array[]): void { this.paths = paths; this.started = matchMedia('(prefers-reduced-motion: reduce)').matches ? -2 : performance.now(); cancelAnimationFrame(this.frame); this.run(); }
  keep(paths: Float32Array[]): void { if (this.started === -1) this.paths = paths; }
  private run = () => { this.draw(); if (this.started >= 0 && performance.now() - this.started < 9000) this.frame = requestAnimationFrame(this.run); else if (this.started >= 0) { this.started = -1; this.draw(); } };
  private draw(): void {
    const c = this.canvas.getContext('2d')!, { room, chosen } = this.page, ratio = this.canvas.width / (this.width || 1), points = room.corners.map(corner => this.at(corner)), trace = () => { c.beginPath(); points.forEach(([x, y], n) => (n ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
    c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, this.width, this.height);
    trace(); c.fillStyle = '#fff'; c.fill(); c.globalAlpha = 0.16; c.fillStyle = materialOf(room.floor).colour; c.fill(); c.globalAlpha = 1;
    c.save(); trace(); c.clip(); this.wave(c); c.restore();
    c.lineCap = 'round'; points.forEach(([x, y], n) => {
      const [u, v] = points[(n + 1) % points.length], open = room.walls[n] === 'nothing'; c.setLineDash(open ? [2, 13] : []);
      if (chosen === n) { c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.lineWidth = 22; c.strokeStyle = '#ffc83d'; c.setLineDash([]); c.stroke(); c.setLineDash(open ? [2, 13] : []); }
      c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.lineWidth = open ? 5 : 11; c.strokeStyle = open ? '#8f7fa3' : materialOf(room.walls[n]).colour; c.stroke();
    }); c.setLineDash([]);
    // How far a metre, or ten, is.
    const long = this.scale > 45 ? 1 : this.scale > 9 ? 5 : 20, across = long * this.scale, y = this.height - 14; c.strokeStyle = c.fillStyle = '#391b4a'; c.lineWidth = 2; c.lineCap = 'butt'; c.beginPath(); c.moveTo(16, y - 6); c.lineTo(16, y); c.lineTo(16 + across, y); c.lineTo(16 + across, y - 6); c.stroke(); c.font = '500 14px "Gabarito Variable", sans-serif'; c.fillText(`${long} m`, 24 + across, y + 1);
  }
  private wave(c: CanvasRenderingContext2D): void {
    if (this.started === -1 || !this.paths.length) return;
    const { corners } = this.page.room, wide = Math.max(...corners.map(corner => corner[0])) - Math.min(...corners.map(corner => corner[0])), gone = this.started === -2 ? wide * 0.6 : (performance.now() - this.started) / 1000 * Math.max(1.2, Math.min(343 / SLOW * 8, wide * 0.3)), size = Math.max(2.4, Math.min(5, this.scale * 0.1));
    for (const path of this.paths) {
      let n = 0; while (n + 5 < path.length && path[n + 5] < gone) n += 3; if (n + 5 >= path.length) continue;
      const share = (gone - path[n + 2]) / (path[n + 5] - path[n + 2]), [x, y] = this.at([path[n] + (path[n + 3] - path[n]) * share, path[n + 1] + (path[n + 4] - path[n + 1]) * share]);
      c.globalAlpha = Math.max(0.12, 0.95 * Math.exp(-n / 3 * 0.16)) * (this.started === -2 ? 1 : Math.min(1, (9000 - performance.now() + this.started) / 1500)); c.fillStyle = n === 0 ? '#ff5a1f' : n < 6 ? '#ff8a3c' : '#c9569a'; c.beginPath(); c.arc(x, y, size, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
  }
}
