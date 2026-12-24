/**
 * The end of the page: the first sentence about the work, as the tokens the page's own language
 * model reads, comes in on a rail. The tile in front is the end token, and it stops at the buffer.
 *
 * What drives what:
 *  - the motor turns the long screw and never stops: fast while the sentence comes in, slowly after that;
 *  - the pusher that all the tiles lean on has a brass nut in two halves. They close on the thread, and
 *    it goes along with it; they open, and it stays where it is while the screw turns on;
 *  - it takes the first tile up to the buffer and a little farther. The rod of the buffer goes into its
 *    cylinder, and the spring around it is squeezed. Then the nut lets go, and the spring moves the whole
 *    sentence back. The nut closes again, and so on. The first tile never leaves the buffer.
 *
 * A click makes the motor draw the pusher away: the spring gives back all that it took. Then it comes again.
 */
import { person } from '../../content';
import { loadModel } from '../../lm/load';
import { cylinder, LYING, motor, pillow } from '../machine';
import { screwTurn, TAU } from '../mechanics';
import { ease, glide, type Kit, lasting, mix, ramp, type Region, type Rig, type RigModule, Spring } from '../rig';
import { HUE, M } from '../surf';

/** px per second: the pusher along the rail, and the thread of the screw once the sentence is there (as fast as the pusher then goes along with it) */
const RUN = 330;
const IDLE = 20;
/** how far the buffer gives way, how much of that is left when the nut has let go, and how far the pusher backs off after a click, in px */
const GIVE = 20;
const LEAST = 8;
const AWAY = 64;
/** one turn of the screw moves the pusher this far */
const LEAD = 32;
/** at the buffer: the spring stays squeezed, moves the sentence back, all is at rest, and the pusher squeezes it again, in seconds */
const BEAT = { held: 0.4, back: 1.5, rest: 0.45, push: 1 };
const AGAIN = BEAT.held + BEAT.back + BEAT.rest;
const ROUND = AGAIN + BEAT.push;
/** the push begins so long before the sentence would have come to rest at the buffer: they meet softly, and it never stands still */
const LAP = 0.2;

async function build(k: Kit): Promise<Rig> {
  const lm = await loadModel();
  const type = 16.5;
  const windowLeft = -k.w / 2 - k.left;
  const from = windowLeft - 80;
  const to = k.w / 2;

  // ------------------------------------------------------------------ the rail, the buffer, the motor
  const s = k.still;
  const rail = { y: 10, h: 42, z: 8 };
  const tile = { h: 32, t: 12 };
  const screw = { y: -25, z: 11, r: 4 };
  s.slab(to - from, rail.h, rail.z, M.graphite, { at: [(from + to) / 2, rail.y, 0], bevel: 1.2 });
  for (const d of [-1, 1]) s.rod([from, rail.y + d * 20.5, rail.z + 4], [to - 4, rail.y + d * 20.5, rail.z + 4], 2.8, M.rod, { segs: 12 });
  s.slab(8, 54, 32, M.black, { at: [to - 4, rail.y, 0], r: 2, bevel: 1.4 });
  for (const d of [-1, 1]) s.screw(to - 4, rail.y + d * 21, 32, 2.6, M.steel);
  /** the axis of the buffer, the mouth of its cylinder, and its plate at rest */
  const axis = rail.z + 9;
  const mouth = to - 50;
  const long = 42;
  const face = mouth - long - 5;
  cylinder(s, 8, 42, { at: [to - 8, rail.y, rail.z], rot: [0, 0, Math.PI] });
  const stem = to - 46;
  motor(s, 22, 34, { at: [to - 45, screw.y, 0], rot: [0, 0, Math.PI] });
  pillow(s, stem - 18, screw.y, 0, screw.r, screw.z, { deep: 8 });

  const plate = k.part((b) => {
    b.box(5, 28, 16, M.steel, { at: [2.5, rail.y, axis], bevel: 1.2 });
    b.rod([5, rail.y, axis], [long + 28, rail.y, axis], 3, M.rod, { segs: 14 });
  });
  const spring = k.part((b) => void b.helix(6.6, 1.5, long, 7, M.turned, { rot: [0, Math.PI / 2, 0], at: [0, rail.y, axis], radial: 7, step: 18 }));

  // the screw: a bright thread on a black core, so that it is seen to turn, and the clamp that holds it on the shaft of the motor
  const length = stem - from;
  const bar = k.part(
    (b) =>
      b.in({ rot: LYING }, (q) => {
        const end = length - 26;
        q.cyl(screw.r * 0.76, end, M.ink, { segs: 10, bevel: 0 });
        q.thread(screw.r, LEAD, end, M.steel, { segs: 10, deep: screw.r * 0.4 });
        q.cyl(screw.r * 0.9, 26, M.rod, { at: [0, 0, end], segs: 12, bevel: 0.4 });
        q.cyl(6, 10, M.turned, { at: [0, 0, length - 9], bevel: 0.8, segs: 18 });
        q.cyl(2, 1.4, M.black, { at: [5.2, 0, length - 4], rot: [0, Math.PI / 2, 0], bevel: 0.3, segs: 10 });
      }),
    { at: [from, screw.y, screw.z] },
  );
  /** the two halves of the nut */
  const jaws = k.copies(2, (b) => void b.box(24, 7.3, 14, M.brass, { bevel: 1.1 }));
  const pusher = k.part((b) => {
    b.box(24, tile.h, tile.t, M.gray, { at: [-12, rail.y, rail.z + 0.6 + tile.t / 2], bevel: 1.4 });
    // the arm between them passes over the rod
    const [low, high] = [screw.y - 7, rail.y + tile.h / 2 - 3];
    b.slab(16, high - low, 4, M.black, { at: [-12, (low + high) / 2, rail.z + 0.6 + tile.t], r: 3, bevel: 1 });
    for (const y of [screw.y, rail.y, rail.y + 9]) b.screw(-12, y, rail.z + 4.6 + tile.t, 2.6, M.steel);
  });

  // ------------------------------------------------------------------ the sentence, last token first
  const ids = [...lm.encode(person.summary), lm.config.end].reverse();
  const n = ids.length;
  const words = (id: number) => (id === lm.config.end ? 'end' : (lm.pieces[id] ?? '').trim() || ' ');
  const prints = ids.map((id) => k.print(words(id), type, 600));
  const width = prints.map((p) => Math.max(18, p.w * type + 15));
  /** the middle of every tile, from the front of the first one: they touch each other, and a lip keeps two words apart */
  const place = new Float32Array(n);
  const lip = ids.map((id) => (id === lm.config.end || (lm.pieces[id] ?? '').startsWith(' ') ? 6 : 1));
  let end = 0;
  for (let i = 0; i < n; i++) {
    place[i] = end - width[i]! / 2;
    end -= width[i]! + (i < n - 1 ? lip[i]! : 0);
  }
  const caps = k.copies(n, (b) => void b.box(20, tile.h, tile.t, M.white, { bevel: 1.8 }));
  // the lip of a tile is a stud at its back, and the next tile leans on it
  const studs = k.copies(n, (b) => void b.box(7, 10, 5, M.steel, { bevel: 0.6 }));
  const dark = k.prints(n, 'dark');
  const light = k.prints(1, 'light');
  for (let i = 0; i < n; i++) caps.stretch(i, width[i]! - 20);
  caps.tint(0, HUE.red);
  const lift = ids.map(() => new Spring(0, 0, 90));

  // ------------------------------------------------------------------ what its parts say
  const tokens: Region = { x: 0, y: rail.y, z: rail.z + tile.t, w: -end, h: tile.h, name: 'Sentence', plain: 'The first sentence of this page, cut into the pieces its language model reads.', exact: `${n - 1} tokens from a vocabulary of ${lm.config.vocab}` };
  const last: Region = { x: 0, y: rail.y, z: rail.z + tile.t + 1, w: width[0]!, h: tile.h, name: 'End token', plain: 'A model writes this token when its text is complete, and then it stops.', exact: `Token ${lm.config.end} of the page's own model` };
  const push: Region = { x: 0, y: (rail.y + screw.y) / 2, z: rail.z + tile.t + 4, w: 24, h: 66, name: 'Pusher', plain: 'It stands behind the first word and moves the whole sentence along the rail.', exact: 'Its brass nut closes on the screw to go, and opens to let go' };
  k.tell({ x: (windowLeft + stem) / 2, y: screw.y, z: screw.z, w: stem - windowLeft, h: 14, name: 'Drive screw', plain: 'It turns in place all the time. A nut that closes on it travels to the right.', exact: `One turn moves the nut by ${LEAD} px` });
  k.tell(tokens);
  k.tell(last);
  k.tell(push);
  k.tell({ x: (face + to) / 2, y: rail.y, z: axis + 8, w: to - face, h: 34, name: 'Buffer', plain: 'A spring with a damper. It stops the sentence without a knock.', exact: `The spring gives way by ${GIVE} px` });
  k.tell({ x: to - 28, y: screw.y, z: 22, w: 36, h: 24, name: 'Motor', plain: 'It turns the screw, fast while the sentence comes in, and slowly after that.', exact: 'Coupled to the screw, one turn for one turn' });

  // ------------------------------------------------------------------ how it moves
  /** where the front of the sentence is, and where it is when the pusher stands behind it. (Some of it is on the rail from the start.) */
  let front = windowLeft + Math.min(0.3 * (face - windowLeft), 330);
  let way = front;
  /** what the pusher does: it comes, it goes away after a click, or it squeezes the spring again and again */
  let doing: 'come' | 'away' | 'squeeze' = 'come';
  /** for how long it has been doing it, and from where */
  let t = 0;
  let start = way;
  let docked = false;
  let waiting = true;
  const hurry = new Spring(1);
  /** how far the thread of the screw has gone on, how much of IDLE the motor gives it, and how far the nut is open */
  let thread = 0;
  let idle = 1;
  const open = new Spring(0, 0, 260);

  function show(): void {
    const back = Math.max(0, front - face);
    plate.position.x = face + back;
    spring.position.x = face + back + 5;
    spring.scale.x = (long - back) / long;
    pusher.position.x = way + end;
    for (let i = 0; i < 2; i++) jaws.at(i, way + end - 12, screw.y + (i ? 1 : -1) * (3.8 + 2.2 * open.x), screw.z);
    bar.rotation.x = screwTurn(thread, LEAD) % TAU;
    for (let i = 0; i < n; i++) {
      const x = front + place[i]!;
      const z = x < windowLeft - width[i]! ? -900 : rail.z + 0.6 + tile.t / 2 + lift[i]!.x;
      caps.at(i, x, rail.y, z);
      studs.at(i, x - width[i]! / 2, rail.y, i < n - 1 && lip[i]! > 1 ? z : -900);
      (i ? dark : light).print(i, prints[i]!, type, x, rail.y, z + tile.t / 2 + 0.3);
    }
    tokens.x = front + end / 2;
    last.x = front + place[0]!;
    push.x = way + end - 12;
  }

  /** Moves the pusher and the sentence on by one step in time. */
  function move(dt: number): void {
    t += dt * hurry.x;
    if (doing === 'squeeze') {
      if (t > ROUND) t -= ROUND;
      way = front = face + mix(LEAST, GIVE, 1 - ramp(BEAT.held, BEAT.held + BEAT.back, t) + ramp(AGAIN, ROUND, t));
      open.to = t > BEAT.held * 0.4 && t < AGAIN - 0.2 ? 1 : 0;
      return;
    }
    open.to = 0;
    if (doing === 'away') {
      const goal = face - AWAY;
      const time = lasting(start - goal, RUN, 1);
      way = mix(start, goal, glide(t, time, 1));
      // (the spring and its damper are slower than the pusher)
      front = mix(start, face, ramp(0, time * 0.85, t));
      if (t < time) return;
      [doing, start, t] = ['come', goal, 0];
      return;
    }
    const time = lasting(face - start, RUN, 1);
    way = mix(start, face, glide(t, time, 1)) + GIVE * ramp(time - LAP, time - LAP + BEAT.push, t);
    docked ||= way >= face;
    front = docked ? Math.max(way, face) : way;
    if (t < time - LAP + BEAT.push) return;
    doing = 'squeeze';
    t = 0;
    hurry.to = 1;
  }

  return {
    update(f) {
      if (f.calm) {
        way = front = face + GIVE;
        doing = 'squeeze';
        docked = true;
        waiting = false;
        t = 0;
        open.set(0);
        for (const v of lift) v.set(0);
        show();
        k.say('The end token has reached the buffer. The sentence is complete.');
        return false;
      }
      // the sentence comes in once the end of the page is in view
      if (f.seen >= 0.06) waiting = false;
      const was = way;
      hurry.step(f.dt);
      if (!waiting) move(f.dt);
      open.step(f.dt);
      // the thread goes along with a closed nut, and on by itself where that one is slower. After a click it runs backward.
      idle = ease(idle, doing === 'away' ? 0 : 1, 6, f.dt);
      const by = IDLE * idle * f.dt;
      thread += doing === 'away' ? way - was + by : Math.max(way - was, by);

      const near = f.pointer.over && Math.abs(f.pointer.y - rail.y) < rail.h / 2;
      for (let i = 0; i < n; i++) {
        const v = lift[i]!;
        v.to = near && Math.abs(f.pointer.x - front - place[i]!) < width[i]! / 2 ? 5 : 0;
        v.step(f.dt);
      }
      show();
      if (doing === 'squeeze') k.say('The end token has reached the buffer. The sentence is complete.');
      else if (doing === 'away') k.say('The pusher lets go, and the spring moves the sentence back.');
      else k.say(start === face - AWAY ? 'The pusher comes again and squeezes the spring.' : 'The first sentence of this page comes in, cut into tokens.');
      return true;
    },
    press() {
      if (doing === 'squeeze') {
        [doing, start, t] = ['away', way, 0];
      } else hurry.to = 1.4;
      k.wake();
    },
  };
}

export default { pace: 1.6, begin: 0.5, build } satisfies RigModule;
