# Hollow

Draw a room, stand in it, and hear anything you like in there: https://iw978599.github.io/discobot-hollow/

- **The plan** is the room from above. Drag the sound, yourself, any corner, or the nose that says which way you face.
  Press a wall to choose what it is made of. There are ten rooms to start from, from a wardrobe to a cathedral.
- **What to hear:** a clap, drums, strings, voices, footsteps, a file of your own, or your microphone (wear headphones).
- **What you see** after a clap is the sound itself going round the room, slowed down.
- **Take it away** as the sound in the room, as the echo alone (an impulse response, for any convolution reverb), or as a
  link to the room.
- **In [Discobot](https://iw978599.github.io/discobot/)** it speaks the guest protocol: it takes one voice, plays it in the
  room and sends back what is heard, and the room is kept with each scene. Discobot only lets pages from its own address
  join when they are on its list (`FIRST_PARTY_GUESTS`), and Hollow is not on it: that is for Discobot's owner to decide.

## How it works

| Where | What |
|---|---|
| `src/sound/room.ts` | What a room is, the materials and how much each soaks up, and the rooms to start from |
| `src/sound/trace.ts` | The sound at the ears: the straight way and echoes off one wall or two exactly, the rest by thousands of rays |
| `src/sound/worker.ts`, `src/listener.ts` | That, away from the page's own thread: roughly while something is dragged, carefully once it rests |
| `src/engine.ts` | Playing in the room, and moving through it while the last place goes on ringing |
| `src/plan.ts` | The plan |
| `src/host/guest.ts` | Being a guest in Discobot |

The tests hold it to the physics: when a sound arrives, that it is half as strong twice as far away, where a wall's echo
falls, how loud the echoes are, and that rooms ring for as long as Eyring's formula says. What it leaves out: sound does
not bend round corners by itself, only by bouncing, and heads are all alike.

Node 22 or later. `npm ci`, `npm run dev`, `npm run typecheck`, `npm test`; `npm run test:browser` runs Playwright.
Pushing to `main` publishes once the checks pass. GPL-3.0. The typeface is Gabarito (SIL Open Font License).
