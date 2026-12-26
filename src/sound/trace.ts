import { BANDS, areaOf, aroundOf, materialOf, type Point, type Room } from './room';

// Works out what a clap at the source sounds like at the ears. The way straight there, and by one wall or two, is found
// exactly. Everything after that is found by sending rays out in all directions and following each round the room, losing
// a little at every wall, until there is nothing left of it; those that pass the ears are what is heard.

export const SPEED = 343;
const MANY = BANDS.length, EDGES = [177, 354, 707, 1414, 2828], LONGEST = 9;
// What the air takes, for each band, in every metre.
const AIR = [0.0001, 0.0003, 0.0006, 0.001, 0.0019, 0.0058];
// How far a head is in the way, for each band.
const SHADOW = [0.02, 0.07, 0.18, 0.32, 0.48, 0.62];
export interface Heard { rate: number; left: Float32Array; right: Float32Array; seconds: number[]; paths: Float32Array[]; reach: number }
export interface Options { rays?: number; rate?: number; seed?: number; paths?: number }

class Chance { private state: number; constructor(seed: number) { this.state = seed >>> 0 || 1; } next(): number { let x = this.state; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; this.state = x; return x / 4294967296; } }
interface Side { a: Point; b: Point; nx: number; ny: number; keeps: number[]; scatters: number }
const keepsOf = (id: string) => materialOf(id).soaks.map(soak => 1 - soak);

// How long a sound would ring, in seconds, by Eyring's formula: a guide to how long to go on for, and what the tests compare with.
export function eyring(room: Room): number[] {
  const area = Math.abs(areaOf(room.corners)), around = aroundOf(room.corners), space = area * room.height, whole = 2 * area + around * room.height;
  return BANDS.map((_, band) => {
    let soaked = area * (materialOf(room.floor).soaks[band] + materialOf(room.ceiling).soaks[band]);
    room.corners.forEach((corner, n) => { const next = room.corners[(n + 1) % room.corners.length]; soaked += Math.hypot(next[0] - corner[0], next[1] - corner[1]) * room.height * materialOf(room.walls[n]).soaks[band]; });
    return 0.161 * space / (-whole * Math.log(1 - Math.min(0.9999, soaked / whole)) + 4 * AIR[band] * space);
  });
}

export function hear(room: Room, options: Options = {}): Heard {
  const rate = options.rate ?? 48000, chance = new Chance(options.seed ?? 7), { corners, height } = room, many = corners.length;
  const turned = areaOf(corners) > 0 ? 1 : -1, area = Math.abs(areaOf(corners)), space = area * height, seconds = Math.max(0.25, Math.min(LONGEST, Math.max(...eyring(room)) * 1.25));
  const sides: Side[] = corners.map((a, n) => { const b = corners[(n + 1) % many], long = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, b, nx: -(b[1] - a[1]) / long * turned, ny: (b[0] - a[0]) / long * turned, keeps: keepsOf(room.walls[n]), scatters: materialOf(room.walls[n]).scatters }; });
  const flats = [{ z: 0, keeps: keepsOf(room.floor), scatters: materialOf(room.floor).scatters }, { z: height, keeps: keepsOf(room.ceiling), scatters: materialOf(room.ceiling).scatters }];
  const from = [room.source[0], room.source[1], Math.min(1.5, height * 0.7)], to = [room.ears[0], room.ears[1], Math.min(1.6, height * 0.75)];
  const size = Math.ceil((seconds + 0.05) * rate), bins = [0, 1].map(() => BANDS.map(() => new Float32Array(size)));
  const facing = room.turn * Math.PI / 180, fx = Math.cos(facing), fy = Math.sin(facing);
  const gains = new Float64Array(MANY);
  // One arrival, from the direction (x, y, z) towards where it came from: at each ear a little apart, and duller at the far one.
  const arrive = (when: number, x: number, y: number, flip: number) => {
    const level = Math.hypot(x, y) || 1, right = (-x * fy + y * fx) / level * Math.min(1, level), ahead = x * fx + y * fy;
    for (let ear = 0; ear < 2; ear++) {
      const towards = ear ? right : -right, at = Math.round((when - towards * 0.00026 + 0.0004) * rate);
      if (at < 0 || at >= size) continue;
      for (let band = 0; band < MANY; band++) bins[ear][band][at] += flip * gains[band] * (1 - SHADOW[band] * (towards < 0 ? -towards : 0)) * (1 - 0.35 * SHADOW[band] * (ahead < 0 ? -ahead : 0));
    }
  };

  // Whether a straight line gets there with no wall in between, leaving out the walls it starts or ends on.
  const free = (ax: number, ay: number, bx: number, by: number, skip: number, other: number) => {
    for (let n = 0; n < many; n++) {
      if (n === skip || n === other) continue;
      const { a, b } = sides[n], dx = bx - ax, dy = by - ay, ex = b[0] - a[0], ey = b[1] - a[1], under = dx * ey - dy * ex;
      if (Math.abs(under) < 1e-12) continue;
      const t = ((a[0] - ax) * ey - (a[1] - ay) * ex) / under, u = ((a[0] - ax) * dy - (a[1] - ay) * dx) / under;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) return false;
    }
    return true;
  };
  // Mirrors: a surface is a wall by its number, or the floor or ceiling after them.
  const surfaces = many + 2, keepsBy = [...sides, ...flats].map(({ keeps, scatters }) => keeps.map(keep => Math.sqrt(keep * (1 - scatters))));
  const mirrored = (point: number[], surface: number): number[] => {
    if (surface >= many) return [point[0], point[1], 2 * flats[surface - many].z - point[2]];
    const { a, nx, ny } = sides[surface], off = (point[0] - a[0]) * nx + (point[1] - a[1]) * ny; return [point[0] - 2 * off * nx, point[1] - 2 * off * ny, point[2]];
  };
  // Where the line from `p` to `q` meets a surface, if it does.
  const meets = (p: number[], q: number[], surface: number): number[] | null => {
    if (surface >= many) { const { z } = flats[surface - many], t = (z - p[2]) / (q[2] - p[2]); return t > 0 && t < 1 ? [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, z] : null; }
    const { a, b } = sides[surface], dx = q[0] - p[0], dy = q[1] - p[1], ex = b[0] - a[0], ey = b[1] - a[1], under = dx * ey - dy * ex;
    if (Math.abs(under) < 1e-12) return null;
    const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / under, u = ((a[0] - p[0]) * dy - (a[1] - p[1]) * dx) / under;
    return t > 0 && t < 1 && u >= 0 && u <= 1 ? [p[0] + dx * t, p[1] + dy * t, p[2] + (q[2] - p[2]) * t] : null;
  };
  const image = (way: number[]) => {
    let at = from; const images = [from]; for (const surface of way) images.push(at = mirrored(at, surface));
    let point = to; let next = -1;
    for (let n = way.length; n > 0; n--) { const hit = meets(point, images[n], way[n - 1]); if (!hit || !free(point[0], point[1], hit[0], hit[1], next, way[n - 1] < many ? way[n - 1] : -1)) return; point = hit; next = way[n - 1] < many ? way[n - 1] : -1; }
    if (!free(point[0], point[1], from[0], from[1], next, -1)) return;
    const x = at[0] - to[0], y = at[1] - to[1], z = at[2] - to[2], far = Math.max(0.25, Math.hypot(x, y, z));
    for (let band = 0; band < MANY; band++) { let gain = Math.exp(-AIR[band] * far / 2) / far; for (const surface of way) gain *= keepsBy[surface][band]; gains[band] = gain; }
    arrive(far / SPEED, x / far, y / far, 1);
  };
  image([]);
  for (let one = 0; one < surfaces; one++) { image([one]); for (let two = 0; two < surfaces; two++) if (two !== one) image([one, two]); }

  // The ears are a ball that rays pass through. What is heard is how far each goes inside it, over the size of the ball.
  const wide = Math.max(0.2, Math.min(1.6, 0.09 * Math.cbrt(space) + 0.05)), ball = 4 / 3 * Math.PI * wide ** 3;
  // With few rays coming by, each is spread into several, or the end of the sound would crackle.
  // In a small room so many come by that fewer rays will do.
  const asked = options.rays ?? 7000, rays = Math.round(Math.min(asked, Math.max(700, asked * 22000 / (asked * SPEED * Math.PI * wide * wide / space)))), each = 4 * Math.PI / rays;
  const often = rays * SPEED * Math.PI * wide * wide / space, split = Math.max(1, Math.min(24, Math.ceil(14000 / often))), energy = new Float64Array(MANY), reach = seconds * SPEED;
  const paths: Float32Array[] = [], shown = options.paths ?? 0, wait = Math.PI * (3 - Math.sqrt(5)), falls = BANDS.map(() => new Float64Array(Math.ceil(seconds * 100) + 1));
  // Those before 0 are only to be drawn: they set off level, evenly all the way round, and are not heard.
  const other = new Chance(3);
  for (let ray = -shown; ray < rays; ray++) {
    const up = ray < 0 ? 0 : 1 - 2 * (ray + 0.5) / rays, flat = Math.sqrt(1 - up * up), spin = ray < 0 ? 2 * Math.PI * ray / shown : ray * wait + chance.next() * 0.01, dice = ray < 0 ? other : chance;
    let x = from[0], y = from[1], z = from[2], dx = flat * Math.cos(spin), dy = flat * Math.sin(spin), dz = up, gone = 0, turns = 0, mirror = true, last = -1;
    energy.fill(each);
    const path = ray < 0 ? [x, y, 0] : null;
    while (gone < reach) {
      let near = Infinity, hit = -1;
      for (let n = 0; n < many; n++) {
        if (n === last) continue;
        const { a, b, nx, ny } = sides[n], into = dx * nx + dy * ny; if (into >= 0) continue;
        const t = ((a[0] - x) * nx + (a[1] - y) * ny) / into; if (t < 0 || t >= near) continue;
        const px = x + dx * t - a[0], py = y + dy * t - a[1], ex = b[0] - a[0], ey = b[1] - a[1], along = px * ex + py * ey;
        if (along >= -1e-9 && along <= ex * ex + ey * ey + 1e-9) { near = t; hit = n; }
      }
      if (dz < 0) { const t = -z / dz; if (t < near && last !== many) { near = t; hit = many; } } else if (dz > 0) { const t = (height - z) / dz; if (t < near && last !== many + 1) { near = t; hit = many + 1; } }
      if (hit < 0) break;
      if (ray >= 0 && (!mirror || turns > 2)) {
        const ox = to[0] - x, oy = to[1] - y, oz = to[2] - z, along = ox * dx + oy * dy + oz * dz, off = wide * wide - (ox * ox + oy * oy + oz * oz - along * along);
        if (off > 0) {
          const half = Math.sqrt(off), start = Math.max(0, along - half), end = Math.min(near, along + half), inside = end - start;
          if (inside > 0) {
            const when = (gone + (start + end) / 2) / SPEED, blur = Math.min(0.012, 0.0004 + when * 0.03), slot = Math.floor(when * 100);
            for (let band = 0; band < MANY; band++) { const heard = energy[band] * Math.exp(-AIR[band] * when * SPEED) * inside / ball; if (slot < falls[band].length) falls[band][slot] += heard; gains[band] = Math.sqrt(heard / split); }
            for (let part = 0; part < split; part++) arrive(when + (chance.next() - 0.5) * blur, -dx, -dy, chance.next() < 0.5 ? -1 : 1);
          }
        }
      }
      x += dx * near; y += dy * near; z += dz * near; gone += near; turns++; last = hit;
      if (path) { path.push(x, y, gone); if (path.length > 90) break; }
      const wall = hit < many ? sides[hit] : null, { keeps, scatters } = wall ?? flats[hit - many]; let most = 0;
      for (let band = 0; band < MANY; band++) { energy[band] *= keeps[band]; if (energy[band] > most) most = energy[band]; }
      if (most < each * 3e-7) break;
      const nx = wall ? wall.nx : 0, ny = wall ? wall.ny : 0, nz = wall ? 0 : hit === many ? 1 : -1;
      if (dice.next() < scatters) {
        // Off in any direction, more often straight out than along the wall.
        mirror = false; let lx = 0, ly = 0, lz = 0, long = 0;
        do { const h = 2 * dice.next() - 1, w = 2 * Math.PI * dice.next(), r = Math.sqrt(1 - h * h); lx = nx + r * Math.cos(w); ly = ny + r * Math.sin(w); lz = nz + h; long = Math.hypot(lx, ly, lz); } while (long < 1e-3);
        dx = lx / long; dy = ly / long; dz = lz / long;
      } else { const into = 2 * (dx * nx + dy * ny + dz * nz); dx -= into * nx; dy -= into * ny; dz -= into * nz; }
    }
    if (path) paths.push(Float32Array.from(path));
  }
  const [left, right] = bins.map(bands => joined(bands, rate));
  // Where it had to stop before it was done, it is let down gently.
  const fade = Math.round(size * 0.12); for (let n = 0; n < fade; n++) { left[size - 1 - n] *= n / fade; right[size - 1 - n] *= n / fade; }
  return { rate, left, right, seconds: falls.map(ringing), paths, reach };
}

// The bands put back into one sound: each through filters that together let everything through.
function joined(bands: Float32Array[], rate: number): Float32Array {
  let out = bands[MANY - 1];
  for (let band = MANY - 2; band >= 0; band--) {
    const g = Math.tan(Math.PI * EDGES[band] / rate), a1 = 1 / (1 + g * (g + 2)), a2 = g * a1, a3 = g * a2, low = bands[band]; let p = 0, q = 0, r = 0, s = 0;
    for (let n = 0; n < out.length; n++) {
      const v0 = low[n], v3 = v0 - q, v1 = a1 * p + a2 * v3, v2 = q + a2 * p + a3 * v3; p = 2 * v1 - p; q = 2 * v2 - q;
      const w0 = out[n], w3 = w0 - s, w1 = a1 * r + a2 * w3, w2 = s + a2 * r + a3 * w3; r = 2 * w1 - r; s = 2 * w2 - s;
      out[n] = v2 - (w0 - 2 * w1 - w2);
    }
  }
  return out;
}

// How long it takes to fall by 60 dB, from how it falls between 5 and 25 below where the echoes begin.
function ringing(fall: Float64Array): number {
  const left = new Float64Array(fall.length); let sum = 0;
  for (let n = fall.length - 1; n >= 0; n--) left[n] = sum += fall[n];
  if (!(sum > 0)) return 0;
  const at = (down: number) => { const level = sum * 10 ** (-down / 10); let n = 0; while (n < left.length && left[n] > level) n++; const before = left[n - 1] ?? sum, after = left[n] ?? 0; return n - 1 + (before > after && after > 0 ? Math.log(before / level) / Math.log(before / after) : 0); };
  return Math.max(0, (at(25) - at(5)) * 3 / 100);
}
