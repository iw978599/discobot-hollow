import '@fontsource-variable/gabarito';
import './style.css';
import { h, download, fileName } from './dom';
import { Engine, RATE } from './engine';
import { join } from './host/guest';
import { Listener } from './listener';
import { Plan } from './plan';
import { DRY, dryOf, type DryId } from './sound/dry';
import { BANDS, MATERIALS, MOST_CORNERS, ROOMS, isRoom, readRoom, type MaterialId, type Point, type Room } from './sound/room';
import type { Heard } from './sound/trace';
import { wavOf } from './wav';

const KEPT = 'discobot_hollow_v1', framed = parent !== window;
const packed = (value: unknown) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), unpacked = (text: string) => { try { return JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; } };
const linked = /^#r=([\w-]{8,4000})$/.exec(location.hash)?.[1], kept = (() => { try { return JSON.parse(localStorage.getItem(KEPT) ?? 'null'); } catch { return null; } })();
const start = linked ? unpacked(linked) : framed ? null : kept?.room;
const room: Room = start ? readRoom(start) : structuredClone(ROOMS[5].room);
const engine = new Engine(); let heard: Heard | null = null, chosen: number | null = null, surface: 'walls' | 'floor' | 'ceiling' = 'walls', now: string | null = null, own: AudioBuffer | null = null, saving: ReturnType<typeof setTimeout> | undefined;
const made = new Map<DryId, AudioBuffer>();
engine.mix = typeof kept?.mix === 'number' && !framed ? Math.max(0, Math.min(1, kept.mix)) : 1;

const says = h('p', { class: 'says', role: 'status' }); let quiet: ReturnType<typeof setTimeout> | undefined;
const say = (text: string) => { says.textContent = text; clearTimeout(quiet); quiet = setTimeout(() => { says.textContent = ''; }, 7000); };
const rounded = (metres: number) => new Array<Point>().concat(room.corners.map(([x, y]) => [Math.round(x * metres) / metres, Math.round(y * metres) / metres]));
const listener = new Listener(RATE, (next, careful) => { heard = next; engine.enter(next); plan.keep(next.paths); if (careful) document.documentElement.dataset.heard = String(Number(document.documentElement.dataset.heard ?? 0) + 1); describe(); });
function changed(moving: boolean) { plan.show(); listener.ask(room, moving); height.value = String(room.height); heightSays.textContent = `${room.height.toFixed(1)} m`; if (!moving) keep(); }
function keep() { clearTimeout(saving); saving = setTimeout(() => { if (framed) guest?.changed(); else try { localStorage.setItem(KEPT, JSON.stringify({ room, mix: engine.mix })); } catch { /* it is only for next time */ } }, 250); }
const plan = new Plan({ room, get chosen() { return chosen; }, changed, choose(wall) { chosen = wall; surface = 'walls'; plan.show(); fabric(); } } as ConstructorParameters<typeof Plan>[0]);
function enter(next: Room) { Object.assign(room, structuredClone(next)); chosen = null; changed(false); fabric(); }

// What there is to hear.
const sounds = h('div', { class: 'sounds' }), file = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: async () => { const one = file.files?.[0]; file.value = ''; if (one) await read(one); } });
async function read(one: File) { try { const context = engine.ready(); own = await context.decodeAudioData(await one.arrayBuffer()); if (own.duration > 600) { own = null; say('That is over ten minutes long. Try something shorter.'); return; } ownName = one.name.replace(/\.[^.]*$/, ''); play('own'); } catch { say('This browser cannot read that file as sound.'); } }
let ownName = '';
const soundOf = (id: string): AudioBuffer => { if (id === 'own') return own!; const context = engine.ready(); let buffer = made.get(id as DryId); if (!buffer) { const data = dryOf(id as DryId); buffer = context.createBuffer(1, data.length, RATE); buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0); made.set(id as DryId, buffer); } return buffer; };
function play(id: string) {
  if (id === 'clap') { engine.play(soundOf('clap'), false, () => { if (now === 'clap') { now = null; listed(); } }); now = 'clap'; if (heard) plan.clap(heard.paths); listed(); return; }
  if (now === id) { engine.stop(); now = null; listed(); return; }
  engine.play(soundOf(id), true, () => undefined); now = id; if (heard) plan.clap(heard.paths); listed();
}
async function microphone() { if (now === 'microphone') { engine.stop(); now = null; } else try { await engine.listen(); now = 'microphone'; say('Wear headphones, or the room will hear itself and howl.'); } catch { say('The browser did not let Hollow use the microphone.'); } listed(); }
function listed() {
  const one = (id: string, name: string, press: () => void) => h('button', { type: 'button', 'aria-pressed': id === 'clap' ? undefined : String(now === id), class: id === 'clap' ? 'clap' : undefined, onclick: press }, name), focused = (document.activeElement as HTMLElement)?.textContent;
  sounds.replaceChildren(...DRY.map(({ id, name }) => one(id, name, () => play(id))), ...(own ? [one('own', ownName || 'Your sound', () => play('own'))] : []), one('microphone', 'Microphone', () => void microphone()), h('button', { type: 'button', class: 'plain', onclick: () => file.click() }, own ? 'Another File' : 'Your Own File'));
  if (focused) [...sounds.querySelectorAll('button')].find(button => button.textContent === focused)?.focus();
}
const mix = h('input', { type: 'range', id: 'mix', min: 0, max: 1, step: 0.01, value: engine.mix, oninput: () => { engine.blend(Number(mix.value)); mixSays.textContent = `${Math.round(engine.mix * 100)}%`; keep(); } }), mixSays = h('output', { for: 'mix' }, `${Math.round(engine.mix * 100)}%`);

// What the room is made of.
const made_of = h('div', { class: 'fabric' });
function put(id: MaterialId) { if (surface === 'walls') { if (chosen === null) room.walls = room.walls.map(() => id); else room.walls[chosen] = id; } else room[surface] = id; changed(false); fabric(); plan.show(); }
function split() { if (chosen === null || room.corners.length >= MOST_CORNERS) return; const a = room.corners[chosen], b = room.corners[(chosen + 1) % room.corners.length]; room.corners.splice(chosen + 1, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); room.walls.splice(chosen + 1, 0, room.walls[chosen]); changed(false); fabric(); }
function straighten() { if (chosen === null || room.corners.length <= 3) return; const next = structuredClone(room), at = (chosen + 1) % room.corners.length; next.corners.splice(at, 1); next.walls.splice(at, 1); if (!isRoom(next)) { say('That would leave you or the sound outside.'); return; } Object.assign(room, next); chosen = null; changed(false); fabric(); }
function fabric() {
  const of = surface === 'walls' ? (chosen === null ? (new Set(room.walls).size === 1 ? room.walls[0] : null) : room.walls[chosen]) : room[surface], focused = (document.activeElement as HTMLElement | null)?.dataset.key;
  const tab = (id: typeof surface, name: string) => h('button', { type: 'button', 'data-key': id, 'aria-pressed': String(surface === id), onclick: () => { surface = id; if (id !== 'walls') chosen = null; plan.show(); fabric(); } }, name);
  made_of.replaceChildren(h('div', { class: 'tabs' }, tab('walls', chosen === null ? 'Every wall' : `Wall ${chosen + 1}`), tab('floor', 'Floor'), tab('ceiling', 'Ceiling')),
    h('div', { class: 'swatches' }, ...Object.entries(MATERIALS).map(([id, { name, colour }]) => h('button', { type: 'button', 'data-key': `m-${id}`, 'aria-pressed': String(of === id), style: `--colour:${colour}`, onclick: () => put(id as MaterialId) }, name))),
    surface !== 'walls' ? '' : chosen === null ? h('p', { class: 'hint' }, 'Press a wall in the plan to change that one alone.') : h('div', { class: 'row' }, h('button', { type: 'button', class: 'plain', 'data-key': 'split', disabled: room.corners.length >= MOST_CORNERS, onclick: split }, 'Add a Corner'), h('button', { type: 'button', class: 'plain', 'data-key': 'straighten', disabled: room.corners.length <= 3, onclick: straighten }, 'Take Its Corner Away'), h('button', { type: 'button', class: 'plain', 'data-key': 'every', onclick: () => { chosen = null; plan.show(); fabric(); } }, 'Every Wall')));
  if (focused) made_of.querySelector<HTMLElement>(`[data-key="${focused}"]`)?.focus();
}
const height = h('input', { type: 'range', id: 'height', min: 1.8, max: 40, step: 0.1, value: room.height, oninput: () => { room.height = Number(height.value); changed(true); }, onchange: () => changed(false) }), heightSays = h('output', { for: 'height' }, `${room.height.toFixed(1)} m`);

// How it rings.
const rings = h('div', { class: 'rings' });
function describe() {
  if (!heard) return; const { seconds } = heard, middle = (seconds[2] + seconds[3]) / 2, most = Math.max(1, ...seconds), low = (seconds[0] + seconds[1]) / 2, high = (seconds[4] + seconds[5]) / 2;
  const kind = middle < 0.25 ? 'Almost nothing comes back.' : low > high * 1.6 ? 'The low notes stay longest, so it sounds dark.' : high > low * 1.3 ? 'The high notes stay longest, so it sounds bright.' : 'High and low die away together.';
  rings.replaceChildren(h('p', { class: 'long' }, h('strong', {}, middle < 10 ? middle.toFixed(1) : String(Math.round(middle))), ' seconds to die away'), h('p', {}, kind),
    h('dl', {}, ...BANDS.map((hz, band) => h('div', { style: `--share:${Math.min(1, seconds[band] / most)}` }, h('dt', {}, hz < 1000 ? String(hz) : `${hz / 1000}k`), h('dd', {}, seconds[band].toFixed(1))))));
}

const place = () => ROOMS.find(({ room: one }) => one.height === room.height && JSON.stringify(one.corners) === JSON.stringify(room.corners))?.name ?? 'My room';
async function saveInside() { if (!heard) return; const id = now && now !== 'microphone' ? now : own ? 'own' : 'clap'; say('Making the file.'); const [left, right] = await engine.inside(soundOf(id)); download(new Blob([wavOf([left, right], RATE)], { type: 'audio/wav' }), `${fileName(`${id === 'own' ? ownName : DRY.find(one => one.id === id)!.name} in ${place()}`)}.wav`); say('Saved.'); }
const saveEcho = () => { if (heard) download(new Blob([wavOf([heard.left.slice(), heard.right.slice()], RATE)], { type: 'audio/wav' }), `${fileName(place())} echo.wav`); };
async function link() { room.corners = rounded(100); const url = `${location.origin}${location.pathname}#r=${packed(room)}`; try { await navigator.clipboard.writeText(url); say('The link is copied. It opens this very room.'); } catch { history.replaceState(null, '', url); say('The link is in the address bar.'); } }

const guestBox = h('div', { class: 'guest' });
const guest = framed ? join(engine, { get: () => ({ room, mix: engine.mix }), set(state) { const given = (state && typeof state === 'object' ? state : {}) as { room?: unknown; mix?: unknown }; if (given.room) enter(readRoom(given.room)); if (typeof given.mix === 'number') { engine.blend(Math.max(0, Math.min(1, given.mix))); mix.value = String(engine.mix); mixSays.textContent = `${Math.round(engine.mix * 100)}%`; } }, hello() { document.body.classList.add('framed'); }, say, voices() { const { voices, held } = guest!; const pick = h('select', { id: 'voice', onchange: () => guest!.take(pick.value || null) }, h('option', { value: '' }, 'Nothing from Discobot'), ...voices.map(({ id, name }) => h('option', { value: id, selected: id === held }, name))); guestBox.replaceChildren(h('label', { for: 'voice' }, 'Put in this room'), pick); } }) : null;

document.getElementById('app')!.append(
  h('header', {}, h('h1', {}, 'Hollow'), h('p', {}, 'Draw a room and stand in it. Thousands of sound rays bounce round its walls to work out what you would hear.')),
  h('main', {}, h('section', { class: 'floor', 'aria-label': 'The plan' }, plan.element, h('div', { class: 'under' }, h('div', { class: 'range' }, h('label', { for: 'height' }, 'Ceiling height'), height, heightSays), h('p', { class: 'hint' }, 'Drag the sound, yourself, or any corner. Turn your head by its nose.'))),
    h('section', { class: 'side', 'aria-label': 'Sound and room' }, guestBox, sounds, file, h('div', { class: 'range' }, h('label', { for: 'mix' }, 'Room'), mix, mixSays), says, rings,
      h('label', { class: 'rooms' }, h('span', {}, 'Start from'), (() => { const pick = h('select', { 'aria-label': 'Rooms to start from', onchange: () => { const one = ROOMS[Number(pick.value)]; if (one) enter(one.room); pick.value = ''; } }, h('option', { value: '' }, 'Another room'), ...ROOMS.map(({ name }, n) => h('option', { value: n }, name))); return pick; })()),
      made_of, h('div', { class: 'row' }, h('button', { type: 'button', onclick: () => void saveInside() }, 'Save the Sound in Here'), h('button', { type: 'button', class: 'plain', onclick: saveEcho }, 'Save the Echo Alone'), h('button', { type: 'button', class: 'plain', onclick: () => void link() }, 'Copy a Link')))),
  h('footer', {}, h('p', {}, 'Nothing you play or record leaves this device. One of the things around ', h('a', { href: 'https://iw978599.github.io/discobot/' }, 'Discobot'), '. ', h('a', { href: 'https://github.com/iw978599/discobot-hollow' }, 'Source'))));
document.addEventListener('dragover', event => event.preventDefault()); document.addEventListener('drop', event => { event.preventDefault(); const one = event.dataTransfer?.files[0]; if (one) void read(one); });
listed(); fabric(); changed(false); Object.assign(window, { hollow: engine }); document.documentElement.dataset.ready = 'true';
