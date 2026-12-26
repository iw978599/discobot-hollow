import test from 'node:test';
import assert from 'node:assert/strict';
import { ROOMS, isRoom, readRoom, type MaterialId, type Room } from '../src/sound/room';
import { DRY, dryOf } from '../src/sound/dry';
import { SPEED, eyring, hear } from '../src/sound/trace';

const box = (w: number, d: number, height: number, of: MaterialId, more: Partial<Room> = {}): Room => ({ corners: [[0, 0], [w, 0], [w, d], [0, d]], height, walls: Array(4).fill(of), floor: of, ceiling: of, source: [w * 0.3, d * 0.35], ears: [w * 0.7, d * 0.6], turn: 180, ...more });
const energy = (a: Float32Array, from = 0, to = a.length) => { let sum = 0; for (let n = Math.max(0, Math.round(from)); n < Math.min(a.length, to); n++) sum += a[n] * a[n]; return sum; };
const first = (a: Float32Array) => { let top = 0; for (const v of a) top = Math.max(top, Math.abs(v)); return a.findIndex(v => Math.abs(v) > top * 0.2); };

test('every room it comes with can be stood in, and is read back as it was', () => { for (const { name, room } of ROOMS) { assert.ok(isRoom(room), name); assert.equal(room.walls.length, room.corners.length, name); assert.deepEqual(readRoom(JSON.parse(JSON.stringify(room))), room, name); } });
test('anything at all is made into a room', () => {
  for (const from of [null, 5, 'x', {}, { corners: 5 }, { corners: [[0, 0], [1, 1]], source: [0, 0], ears: [0, 0] }, { ...ROOMS[0].room, ears: [99, 99] }, { ...ROOMS[0].room, corners: [[0, 0], [3, 3], [3, 0], [0, 3]] }, { ...ROOMS[0].room, corners: [[NaN, 0], [3, 0], [3, 3]] }]) assert.ok(isRoom(readRoom(from)));
  const odd = readRoom({ ...ROOMS[0].room, height: 1e9, walls: ['constructor'], floor: 7 }); assert.equal(odd.height, 40); assert.deepEqual(odd.walls, Array(4).fill('plaster'));
});
test('in the open it comes straight there, when it should, and fainter by half at twice as far', () => {
  const at = (far: number) => hear(box(60, 60, 30, 'nothing', { source: [10, 30], ears: [10 + far, 30] }), { rays: 500 });
  const near = at(5), away = at(10);
  assert.ok(Math.abs(first(near.left) / near.rate - 5 / SPEED - 0.0004) < 0.0003, `${first(near.left) / near.rate}`);
  assert.ok(Math.abs(Math.sqrt(energy(near.left) / energy(away.left)) - 2) < 0.1, `${Math.sqrt(energy(near.left) / energy(away.left))}`);
});
test('a wall sends back one echo, from where its mirror would be', () => {
  const { left, rate } = hear(box(60, 60, 30, 'nothing', { walls: ['nothing', 'marble', 'nothing', 'nothing'], source: [40, 30], ears: [30, 30] }), { rays: 500 });
  const direct = 10 / SPEED, echo = 50 / SPEED; let at = 0, top = 0;
  for (let n = Math.round((direct + 0.01) * rate); n < left.length; n++) if (Math.abs(left[n]) > top) { top = Math.abs(left[n]); at = n / rate; }
  assert.ok(Math.abs(at - echo - 0.0004) < 0.0006, `${at} for ${echo}`);
});
test('rooms ring for as long as the formula says', () => {
  for (const [name, room] of [['plaster', box(9, 7, 4, 'plaster')], ['brick', box(12, 8, 6, 'brick')], ['wood', box(8, 6.5, 5, 'wood')], ['books', box(7, 6, 4, 'books')]] as const) {
    const want = eyring(room), { seconds } = hear(room);
    seconds.forEach((got, band) => assert.ok(got / want[band] > 0.8 && got / want[band] < 1.35, `${name}, band ${band}: ${got.toFixed(2)} s for ${want[band].toFixed(2)}`));
  }
});
test('the echoes are as loud as the formula says, beside what comes straight there', () => {
  const room = box(12, 9, 5, 'brick'), { left, right, rate } = hear(room), far = Math.hypot(12 * 0.4, 9 * 0.25), split = (far / SPEED + 0.0025) * rate;
  const whole = 2 * 12 * 9 + 2 * 21 * 5, soaked = -Math.log(1 - 0.07) * whole + 4 * 0.0058 * 12 * 9 * 5, want = 16 * Math.PI / soaked * far * far, got = (energy(left, split) + energy(right, split)) / (energy(left, 0, split) + energy(right, 0, split));
  assert.ok(Math.abs(10 * Math.log10(got / want)) < 3, `${(10 * Math.log10(got)).toFixed(1)} dB for ${(10 * Math.log10(want)).toFixed(1)}`);
});
test('a sound on the left is louder and sooner on the left, whichever way the head is turned', () => {
  const heard = (turn: number) => hear(box(30, 30, 20, 'nothing', { source: [15, 5], ears: [15, 15], turn }), { rays: 300 });
  // The plan has y going down, so facing along x has less y on the left.
  const { left, right } = heard(0); assert.ok(energy(left) > energy(right) * 1.3 && first(left) < first(right)); const other = heard(180); assert.ok(energy(other.right) > energy(other.left) * 1.3);
});
test('round a corner nothing comes straight there, but it can still be heard', () => {
  const { room } = ROOMS.find(one => one.name === 'The room next door')!, { left, rate } = hear(room), straight = Math.hypot(room.ears[0] - room.source[0], room.ears[1] - room.source[1]) / SPEED;
  assert.equal(energy(left, 0, straight * rate), 0); assert.ok(energy(left) > 1e-4);
});
test('the same room is always the same, and a rough look agrees with a careful one', () => {
  const room = ROOMS[1].room, a = hear(room, { rays: 1000 }); assert.deepEqual(a.left, hear(room, { rays: 1000 }).left);
  assert.ok(Math.abs(10 * Math.log10(energy(a.left) / energy(hear(room).left))) < 1);
});
test('what is drawn of a clap sets off evenly, stays in the room, and changes nothing that is heard', () => {
  const { room } = ROOMS[5], { paths, left } = hear(room, { rays: 900, paths: 100 }); assert.equal(paths.length, 100);
  for (const path of paths) for (let n = 0; n + 2 < path.length; n += 3) { assert.ok(path[n] > -0.01 && path[n] < 66.01 && path[n + 1] > -0.01 && path[n + 1] < 41.01); if (n) assert.ok(path[n + 2] >= path[n - 1]); }
  assert.ok(Math.abs(10 * Math.log10(energy(left) / energy(hear(room, { rays: 900 }).left))) < 1);
});
test('every room is worked out soon enough, stays finite, and leaves no hole in its tail', () => {
  for (const { name, room } of ROOMS) {
    const start = performance.now(), { left, right, seconds, rate } = hear(room, { paths: 200 }), took = performance.now() - start, long = Math.max(...seconds);
    assert.ok([...left, ...right].every(Number.isFinite), name); console.log(`${name}: ${took.toFixed(0)} ms, rings ${seconds.map(s => s.toFixed(1)).join(' ')}, a rough look ${(() => { const s = performance.now(); hear(room, { rays: 1000 }); return (performance.now() - s).toFixed(0); })()} ms`);
    if (long > 1) for (let t = 0.1; t < Math.min(7, long * 0.5); t += 0.02) assert.ok(energy(left, t * rate, (t + 0.02) * rate) > 0, `${name} at ${t}`);
  }
});
test('the things to hear are dry, in range, and loop without a jump', () => {
  for (const { id, once } of DRY) { const sound = dryOf(id); let top = 0; for (const value of sound) top = Math.max(top, Math.abs(value)); assert.ok(Math.abs(top - 0.8) < 1e-6 && energy(sound) > 1, id); assert.ok(Math.abs(sound[sound.length - 1]) < (once ? 0.01 : 0.2), `${id} ends at ${sound[sound.length - 1]}`); }
});
