// A room: its corners as seen from above, in metres, its height, what everything is made of, and who is where.
export const BANDS = [125, 250, 500, 1000, 2000, 4000] as const;
export interface Material { name: string; soaks: readonly number[]; scatters: number; colour: string }
// How much of a sound each takes in, for each of BANDS, from 0 to 1: the usual figures of building acoustics, rounded.
// `scatters` is how much of the rest goes off in all directions instead of like light from a mirror.
export const MATERIALS = {
  marble: { name: 'Marble', soaks: [0.01, 0.01, 0.01, 0.02, 0.02, 0.03], scatters: 0.08, colour: '#8d97b8' },
  brick: { name: 'Brick', soaks: [0.03, 0.03, 0.03, 0.04, 0.05, 0.07], scatters: 0.25, colour: '#b4553c' },
  plaster: { name: 'Plaster', soaks: [0.02, 0.02, 0.03, 0.04, 0.05, 0.05], scatters: 0.12, colour: '#a89f94' },
  glass: { name: 'Glass', soaks: [0.35, 0.25, 0.18, 0.12, 0.07, 0.04], scatters: 0.05, colour: '#3aa6c4' },
  wood: { name: 'Wood panels', soaks: [0.28, 0.22, 0.17, 0.09, 0.1, 0.11], scatters: 0.2, colour: '#a8713a' },
  books: { name: 'Bookshelves', soaks: [0.3, 0.4, 0.4, 0.35, 0.35, 0.3], scatters: 0.7, colour: '#6d4aa0' },
  curtain: { name: 'Heavy curtain', soaks: [0.14, 0.35, 0.55, 0.72, 0.7, 0.65], scatters: 0.45, colour: '#a3215a' },
  carpet: { name: 'Carpet', soaks: [0.08, 0.24, 0.57, 0.69, 0.71, 0.73], scatters: 0.3, colour: '#4c7a45' },
  people: { name: 'A seated crowd', soaks: [0.39, 0.57, 0.8, 0.94, 0.92, 0.87], scatters: 0.7, colour: '#c78a12' },
  water: { name: 'Water', soaks: [0.01, 0.01, 0.01, 0.02, 0.02, 0.03], scatters: 0.05, colour: '#2468c9' },
  grass: { name: 'Grass', soaks: [0.11, 0.26, 0.6, 0.69, 0.92, 0.99], scatters: 0.5, colour: '#6fa32c' },
  nothing: { name: 'Nothing, open air', soaks: [1, 1, 1, 1, 1, 1], scatters: 0, colour: '#cfc6dd' },
} satisfies Record<string, Material>;
export type MaterialId = keyof typeof MATERIALS;
export const materialOf = (id: string): Material => (MATERIALS as Record<string, Material>)[id] ?? MATERIALS.plaster;
export type Point = [number, number];
export interface Room { corners: Point[]; height: number; walls: MaterialId[]; floor: MaterialId; ceiling: MaterialId; source: Point; ears: Point; turn: number }

export const MOST_CORNERS = 14, MOST_ACROSS = 120, CLEAR = 0.15;
export const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const areaOf = (corners: Point[]) => corners.reduce((sum, [x, y], n) => { const [u, v] = corners[(n + 1) % corners.length]; return sum + x * v - u * y; }, 0) / 2;
export const aroundOf = (corners: Point[]) => corners.reduce((sum, [x, y], n) => { const [u, v] = corners[(n + 1) % corners.length]; return sum + Math.hypot(u - x, v - y); }, 0);
export function isInside([x, y]: Point, corners: Point[]): boolean {
  let inside = false;
  for (let n = 0, m = corners.length - 1; n < corners.length; m = n++) { const [ax, ay] = corners[n], [bx, by] = corners[m]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside; }
  return inside;
}
export function toWall([x, y]: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], along = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - along * dx, y - a[1] - along * dy);
}
const clearOf = (point: Point, corners: Point[]) => isInside(point, corners) && corners.every((corner, n) => toWall(point, corner, corners[(n + 1) % corners.length]) >= CLEAR);
const crosses = (a: Point, b: Point, c: Point, d: Point) => cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0 && (cross(a, b, c) !== 0 || cross(a, b, d) !== 0);
// Whether a room could be stood in: walls that do not cross, and both of them inside.
export function isRoom({ corners, source, ears }: Pick<Room, 'corners' | 'source' | 'ears'>): boolean {
  const many = corners.length;
  if (many < 3 || many > MOST_CORNERS || Math.abs(areaOf(corners)) < 0.5) return false;
  for (let n = 0; n < many; n++) {
    const a = corners[n], b = corners[(n + 1) % many];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.2) return false;
    for (let m = n + 2; m < many; m++) if ((m + 1) % many !== n && crosses(a, b, corners[m], corners[(m + 1) % many])) return false;
  }
  return clearOf(source, corners) && clearOf(ears, corners);
}

const box = (w: number, d: number): Point[] => [[0, 0], [w, 0], [w, d], [0, d]];
const all = (many: number, id: MaterialId) => Array<MaterialId>(many).fill(id);
export const ROOMS: Array<{ name: string; room: Room }> = [
  { name: 'Bathroom', room: { corners: box(2.6, 2.1), height: 2.4, walls: all(4, 'marble'), floor: 'marble', ceiling: 'plaster', source: [0.7, 1.3], ears: [1.9, 0.8], turn: 200 } },
  { name: 'Living room', room: { corners: [[0, 0], [6.4, 0], [6.4, 3], [4.2, 3], [4.2, 4.6], [0, 4.6]], height: 2.5, walls: ['plaster', 'glass', 'plaster', 'books', 'plaster', 'curtain'], floor: 'carpet', ceiling: 'plaster', source: [5.4, 1.2], ears: [1.4, 2.8], turn: 20 } },
  { name: 'The room next door', room: { corners: [[0, 0], [5, 0], [5, 2], [5.3, 2], [5.3, 0], [10.3, 0], [10.3, 5], [5.3, 5], [5.3, 3], [5, 3], [5, 5], [0, 5]], height: 2.7, walls: all(12, 'plaster'), floor: 'wood', ceiling: 'plaster', source: [1.6, 3.8], ears: [8.4, 1.2], turn: 180 } },
  { name: 'Stairwell', room: { corners: box(5.2, 3.1), height: 17, walls: all(4, 'plaster'), floor: 'marble', ceiling: 'plaster', source: [1.2, 0.9], ears: [4, 2.2], turn: 215 } },
  { name: 'Concert hall', room: { corners: box(46, 23), height: 17, walls: ['plaster', 'wood', 'plaster', 'wood'], floor: 'people', ceiling: 'plaster', source: [5, 11.5], ears: [24, 10], turn: 180 } },
  { name: 'Cathedral', room: { corners: [[0, 14], [38, 14], [38, 0], [50, 0], [50, 14], [66, 14], [66, 27], [50, 27], [50, 41], [38, 41], [38, 27], [0, 27]], height: 24, walls: ['brick', 'glass', 'plaster', 'glass', 'brick', 'glass', 'brick', 'glass', 'plaster', 'glass', 'brick', 'glass'], floor: 'wood', ceiling: 'brick', source: [57, 20.5], ears: [24, 19], turn: 0 } },
  { name: 'Railway tunnel', room: { corners: box(110, 5), height: 5.2, walls: ['brick', 'nothing', 'brick', 'nothing'], floor: 'brick', ceiling: 'brick', source: [32, 3], ears: [58, 2], turn: 180 } },
  { name: 'Empty swimming pool', room: { corners: [[0, 0], [25, 0], [27, 3], [27, 9], [25, 12], [0, 12]], height: 9, walls: ['marble', 'marble', 'glass', 'marble', 'marble', 'marble'], floor: 'marble', ceiling: 'glass', source: [5, 4], ears: [17, 8], turn: 205 } },
  { name: 'Wardrobe', room: { corners: box(1.3, 0.8), height: 2, walls: ['wood', 'curtain', 'curtain', 'wood'], floor: 'wood', ceiling: 'wood', source: [0.3, 0.4], ears: [0.95, 0.4], turn: 180 } },
  { name: 'A field', room: { corners: box(40, 30), height: 30, walls: ['nothing', 'nothing', 'nothing', 'nothing'], floor: 'grass', ceiling: 'nothing', source: [16, 14], ears: [22, 16], turn: 200 } },
];

const number = (value: unknown, least: number, most: number, other: number) => (typeof value === 'number' && Number.isFinite(value) ? Math.max(least, Math.min(most, value)) : other);
const material = (value: unknown, other: MaterialId): MaterialId => (typeof value === 'string' && Object.hasOwn(MATERIALS, value) ? value as MaterialId : other);
// Makes a room out of anything at all, from a link or from what was kept.
export function readRoom(from: unknown): Room {
  const other = ROOMS[0].room, given = (from && typeof from === 'object' ? from : {}) as Partial<Room>;
  const point = (value: unknown): Point | null => (Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) ? [number(value[0], -200, 200, 0), number(value[1], -200, 200, 0)] : null);
  const corners = Array.isArray(given.corners) ? given.corners.slice(0, MOST_CORNERS).map(point) : [], source = point(given.source), ears = point(given.ears);
  if (!source || !ears || corners.some(corner => !corner) || !isRoom({ corners: corners as Point[], source, ears })) return structuredClone(other);
  const xs = corners.map(corner => corner![0]), ys = corners.map(corner => corner![1]);
  if (Math.max(...xs) - Math.min(...xs) > MOST_ACROSS || Math.max(...ys) - Math.min(...ys) > MOST_ACROSS) return structuredClone(other);
  return { corners: corners as Point[], height: number(given.height, 1.8, 40, 2.5), walls: corners.map((_, n) => material(given.walls?.[n], 'plaster')), floor: material(given.floor, 'wood'), ceiling: material(given.ceiling, 'plaster'), source, ears, turn: number(given.turn, -3600, 3600, 0) };
}
