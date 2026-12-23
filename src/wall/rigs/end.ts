/**
 * The end of the page: the first sentence about the work, as the tokens the page's own language
 * model reads, rolls in on the rail of the first screen. The last tile is the end token, and it
 * runs against the buffer.
 *
 * The tiles are moved by a small simulation: the rail slopes a little toward the buffer, tiles
 * push each other but do not hold on to each other, and the buffer is a spring with a damper.
 * A click on a tile shoves it back, together with the ones behind it.
 */
import { person } from '../../content';
import { loadModel } from '../../lm/load';
import type { V3 } from '../build';
import { clamp, dice, ease, type Kit, type Rig, type RigModule } from '../rig';
import { HUE, M } from '../surf';

/** the slope, in px per second squared, and what holds a rolling tile back, per second */
const SLOPE = 420;
const DRAG = 0.8;
/** how hard two tiles are and how hard the buffer is, and how fast both stop swinging */
const HARD = { k: 20000, c: 130 };
const BUFFER = { k: 2600, c: 34, travel: 30 };
/** the simulation's step, in seconds */
const STEP = 1 / 960;
/** how fast the train comes in, and how fast a click sends it back, in px per second */
const ARRIVE = 560;
const SHOVE = 430;

async function build(k: Kit): Promise<Rig> {
  const lm = await loadModel();
  const type = 16.5;
  const tile = { h: 33, t: 12 };
  const rail = { h: 46, z: 8 };
  const W = k.w;
  const windowLeft = -W / 2 - k.left;

  // ------------------------------------------------------------------ the rail and the buffer
  const s = k.still;
  const from = windowLeft - 80;
  const to = W / 2;
  s.slab(to - from, rail.h, rail.z, M.graphite, { at: [(from + to) / 2, 0, 0], bevel: 1.2 });
  for (const d of [-1, 1]) s.rod([from, d * (tile.h / 2 + 4.4), rail.z + 4], [to - 8, d * (tile.h / 2 + 4.4), rail.z + 4], 2.8, M.rod, { segs: 12 });
  /** the axis of the buffer, its plate at rest, and the block that holds it */
  const axis = rail.z + 15;
  const block = to - 13;
  const face = block - 62;
  s.slab(26, 72, 48, M.ink, { at: [block, 0, 0], r: 3, bevel: 2 });
  s.slab(5, 52, 38, M.steelY, { at: [block - 15, 0, 0], r: 1, bevel: 0.8 });
  for (const d of [-1, 1]) s.screw(block, d * 26, 48, 4, M.steel);
  s.cyl(8, 12, M.turned, { at: [block - 17, 0, axis], rot: [0, -Math.PI / 2, 0], bevel: 1, segs: 24 });

  // the rod runs into the block as the plate is pushed back
  const plate = k.part((b) => {
    b.cyl(15, 5, M.turned, { at: [5, 0, axis], rot: [0, -Math.PI / 2, 0], bevel: 1.2, segs: 36 });
    b.rod([4, 0, axis], [42, 0, axis], 4, M.rod, { segs: 16 });
  });
  const long = block - 29 - (face + 5);
  const spring = k.part((b) => void b.helix(8.4, 1.7, long, 7, M.black, { rot: [0, Math.PI / 2, 0], at: [0, 0, axis], radial: 7, step: 18 }));

  // ------------------------------------------------------------------ the sentence, last token first
  const ids = [...lm.encode(person.summary), lm.config.end].reverse();
  const n = ids.length;
  const prints = ids.map((id) => k.print(id === lm.config.end ? 'end' : (lm.pieces[id] ?? '').trim() || ' ', type, 600));
  const width = prints.map((p) => Math.max(18, p.w * type + 15));
  /** the room between the middles of this tile and of the next one behind it */
  const room = ids.map((id, i) => {
    if (i === n - 1) return 0;
    const apart = id === lm.config.end || (lm.pieces[id] ?? '').startsWith(' ');
    return (width[i]! + width[i + 1]!) / 2 + (apart ? 7 : 1.6);
  });
  const caps = k.copies(n, (b) => void b.box(20, tile.h, tile.t, M.white, { bevel: 1.8 }));
  const ink = [k.prints(n, 'dark'), k.prints(n, 'light')] as const;
  ids.forEach((id, i) => {
    caps.stretch(i, width[i]! - 20);
    if (id === lm.config.end) caps.tint(i, HUE.gray);
  });

  const x = new Float64Array(n);
  const v = new Float64Array(n);
  const up = new Float64Array(n);
  let back = 0;
  let speed = 0;
  /** the buffer gives way a little under the weight of all the tiles on the slope */
  const lean = (n * SLOPE) / BUFFER.k;

  const front = (): number => face + back - width[0]! / 2;
  function settle(): void {
    back = lean;
    speed = 0;
    v.fill(0);
    up.fill(0);
    x[0] = front();
    for (let i = 1; i < n; i++) x[i] = x[i - 1]! - room[i - 1]!;
  }
  function arrive(): void {
    const chance = dice(7);
    x[0] = windowLeft - width[0]! / 2;
    for (let i = 1; i < n; i++) x[i] = x[i - 1]! - room[i - 1]! - 3 - 16 * chance();
    v.fill(ARRIVE);
    back = speed = 0;
  }

  function step(): void {
    for (let i = 0; i < n; i++) v[i]! += (SLOPE - DRAG * v[i]!) * STEP;
    // each tile against the one behind it
    for (let i = 0; i < n - 1; i++) {
      const press = room[i]! - (x[i]! - x[i + 1]!);
      if (press <= 0) continue;
      const f = Math.max(0, HARD.k * press + HARD.c * (v[i + 1]! - v[i]!)) * STEP;
      v[i]! += f;
      v[i + 1]! -= f;
    }
    // the first tile and the plate move as one while they touch
    const press = x[0]! - front();
    if (press > 0) {
      const f = Math.max(0, HARD.k * press + HARD.c * (v[0]! - speed)) * STEP;
      v[0]! -= f;
      speed += f;
    }
    // (the last few px are much harder than the first)
    const over = Math.max(0, back - BUFFER.travel * 0.7);
    speed += (-BUFFER.k * (back + over * 6) - BUFFER.c * speed) * STEP;
    back += speed * STEP;
    for (let i = 0; i < n; i++) x[i]! += v[i]! * STEP;
  }

  function show(): void {
    plate.position.x = face + back;
    spring.position.x = face + back + 5;
    spring.scale.x = (long - back) / long;
    for (let i = 0; i < n; i++) {
      const out = x[i]! < windowLeft - width[i]!;
      const at: V3 = out ? [0, 0, -900] : [x[i]!, 0, rail.z + tile.t / 2 + up[i]!];
      caps.at(i, ...at);
      const light = i === 0 ? 1 : 0;
      ink[light ? 0 : 1].at(i, 0, 0, -900, 0);
      ink[light].print(i, prints[i]!, type, at[0], at[1], at[2] + tile.t / 2 + 0.3);
    }
  }

  let left = 0;
  let waiting = true;
  arrive();
  show();

  return {
    update(f) {
      if (f.calm) {
        settle();
        show();
        waiting = false;
        return false;
      }
      // the train comes in once the end of the page is in view
      if (waiting && f.seen < 0.06) return true;
      waiting = false;
      let busy = false;
      for (left += Math.min(f.dt, 0.1); left >= STEP; left -= STEP) step();
      for (let i = 0; i < n; i++) if (Math.abs(v[i]!) > 0.6) busy = true;
      if (Math.abs(speed) > 0.6) busy = true;
      const near = f.pointer.over && Math.abs(f.pointer.y) < rail.h / 2 + 8;
      for (let i = 0; i < n; i++) {
        const lift = near && Math.abs(f.pointer.x - x[i]!) < width[i]! / 2 ? 6 : 0;
        if (Math.abs(lift - up[i]!) > 0.02) {
          up[i] = ease(up[i]!, lift, 14, f.dt);
          busy = true;
        }
      }
      show();
      return busy;
    },
    press(px) {
      // the tile under the pointer, or the first one behind it
      let i = 0;
      while (i < n - 1 && x[i]! - width[i]! / 2 > px) i++;
      for (let j = i; j < n; j++) v[j] = -SHOVE * clamp(1 + (j - i) * 0.015, 1, 1.2);
      k.wake();
    },
  };
}

export default { build } satisfies RigModule;
