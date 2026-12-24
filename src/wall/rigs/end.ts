/**
 * The end of the page: the first sentence about the work, as the tokens the page's own language
 * model reads, comes in on a rail. The tile in front is the end token, and it stops at the buffer.
 *
 * What drives what:
 *  - a motor turns the long screw, and its brass nut carries the pusher that all the tiles lean on;
 *  - it stops where the first tile touches the buffer, and then presses once more, slowly. The rod
 *    of the buffer goes into its cylinder, and the spring around it is squeezed.
 *
 * A click lets the pusher back off: the spring gives back what it took and moves the whole sentence.
 */
import { person } from '../../content';
import { loadModel } from '../../lm/load';
import { cylinder, LYING, motor, pillow } from '../machine';
import { screwTurn } from '../mechanics';
import { glide, type Kit, lasting, type Region, type Rig, type RigModule, Spring } from '../rig';
import { HUE, M } from '../surf';

/** px per second: along the rail, and against the spring */
const RUN = 330;
const PRESS = 22;
/** how far the buffer gives way, and how far the pusher backs off after a click, in px */
const GIVE = 20;
const AWAY = 64;
/** one turn of the screw moves the pusher this far */
const LEAD = 38;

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
  s.cyl(6, 10, M.turned, { at: [stem - 9, screw.y, screw.z], rot: LYING, bevel: 0.8, segs: 18 });
  pillow(s, stem - 18, screw.y, 0, screw.r, screw.z, { deep: 8 });

  const plate = k.part((b) => {
    b.box(5, 28, 16, M.steel, { at: [2.5, rail.y, axis], bevel: 1.2 });
    b.rod([5, rail.y, axis], [long + 28, rail.y, axis], 3, M.rod, { segs: 14 });
  });
  const spring = k.part((b) => void b.helix(6.6, 1.5, long, 7, M.turned, { rot: [0, Math.PI / 2, 0], at: [0, rail.y, axis], radial: 7, step: 18 }));

  // the screw has two threads, so that it moves the nut fast without spinning
  const length = stem - from;
  const bar = k.part(
    (b) =>
      b.in({ rot: LYING }, (q) => {
        q.cyl(screw.r * 0.76, length, M.rod, { segs: 12, bevel: 0.4 });
        for (const i of [0, 1]) q.helix(screw.r * 0.76, screw.r * 0.36, length - 28, (length - 28) / LEAD, M.steel, { phase: i * Math.PI, radial: 4, step: 11 });
      }),
    { at: [from, screw.y, screw.z] },
  );
  const pusher = k.part((b) => {
    b.box(24, 15, 14, M.brass, { at: [-12, screw.y, screw.z], bevel: 1.2 });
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
  const push: Region = { x: 0, y: (rail.y + screw.y) / 2, z: rail.z + tile.t + 4, w: 24, h: 66, name: 'Pusher', plain: 'It stands behind the first word and moves the whole sentence along the rail.', exact: 'Carried by a brass nut on the screw' };
  k.tell({ x: (windowLeft + stem) / 2, y: screw.y, z: screw.z, w: stem - windowLeft, h: 14, name: 'Drive screw', plain: 'It turns in place, and the nut on it travels to the right.', exact: 'Two threads, so one turn moves the nut twice as far' });
  k.tell(tokens);
  k.tell(last);
  k.tell(push);
  k.tell({ x: (face + to) / 2, y: rail.y, z: axis + 8, w: to - face, h: 34, name: 'Buffer', plain: 'A spring with a damper. It stops the sentence without a knock.', exact: `The spring gives way by ${GIVE} px` });
  k.tell({ x: to - 28, y: screw.y, z: 22, w: 36, h: 24, name: 'Motor', plain: 'It turns the screw, and stops when the end token has reached the buffer.', exact: 'Coupled to the screw, one turn for one turn' });

  // ------------------------------------------------------------------ how it moves
  /** where the front of the sentence is when the pusher stands behind it: where it goes, stop by stop */
  let stops: readonly number[] = [face, face + GIVE];
  let next = 0;
  let start = windowLeft - 6;
  let way = start;
  let t = 0;
  let docked = false;
  let waiting = true;
  const hurry = new Spring(1);

  function show(): void {
    const front = docked ? Math.max(way, face) : way;
    const back = Math.max(0, front - face);
    plate.position.x = face + back;
    spring.position.x = face + back + 5;
    spring.scale.x = (long - back) / long;
    pusher.position.x = way + end;
    bar.rotation.x = screwTurn(way, LEAD);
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
  show();

  return {
    update(f) {
      if (f.calm) {
        way = start = face + GIVE;
        next = stops.length;
        docked = true;
        waiting = false;
        for (const v of lift) v.set(0);
        show();
        k.say('The end token has reached the buffer. The sentence is complete.');
        return false;
      }
      // the sentence comes in once the end of the page is in view
      if (waiting && f.seen < 0.06) return true;
      waiting = false;
      hurry.step(f.dt);
      let busy = next < stops.length;
      if (busy) {
        const goal = stops[next]!;
        const far = Math.abs(goal - start);
        const pressing = far <= GIVE;
        const [speed, soft] = pressing ? [PRESS, 0.7] : [RUN, 1];
        const time = lasting(far, speed, soft);
        t += f.dt * hurry.x;
        way = start + (goal - start) * glide(t, time, soft);
        if (t >= time) {
          docked = true;
          way = start = goal;
          t = 0;
          if (++next === stops.length) hurry.to = 1;
        }
      }
      const near = f.pointer.over && Math.abs(f.pointer.y - rail.y) < rail.h / 2;
      for (let i = 0; i < n; i++) {
        const v = lift[i]!;
        v.to = near && Math.abs(f.pointer.x - Math.max(way, docked ? face : way) - place[i]!) < width[i]! / 2 ? 5 : 0;
        v.step(f.dt);
        if (Math.abs(v.v) > 0.05 || Math.abs(v.to - v.x) > 0.02) busy = true;
      }
      show();
      if (!docked) k.say('The first sentence of this page comes in, cut into tokens.');
      else if (stops.length === 2 || next === stops.length) k.say('The end token has reached the buffer. The sentence is complete.');
      else k.say(next < 2 ? 'The pusher lets go, and the spring moves the sentence back.' : 'The pusher comes again and squeezes the spring.');
      return busy;
    },
    press() {
      if (next < stops.length) hurry.to = 1.4;
      else {
        stops = [face, face - AWAY, face, face + GIVE];
        next = 0;
      }
      k.wake();
    },
  };
}

export default { build } satisfies RigModule;
