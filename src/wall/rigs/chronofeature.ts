/**
 * ChronoFeature: what a decision may use is what had been seen by then.
 *
 * One purchase is clamped to two rails of time: at 10 on the upper one, when it happened, and at
 * 15 on the lower one, when it was seen. A folding gate stands at the present and closes off
 * everything to the right of it. The purchase itself hangs from the lower rail, behind a bolt
 * that only the passing gate draws back.
 *
 * At 12 the gate is past the upper clamp, yet the bolt is still shut: the tray of that decision
 * comes up and goes down empty. At 20 the gate has passed both, and the second tray takes the
 * purchase. The times are those of the example in the README; the count is the project's own
 * feature of that name.
 */
import { rrect, slot } from '../build';
import { SIZE, clamp, ease, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips } from '../shared';
import { HUE, M, type Surf } from '../surf';

const HAPPENED = 10;
const SEEN = 15;
const DECISIONS = [12, 20] as const;
/** The project's rule: a decision counts what had been seen by then, or at that very time. */
const COUNTS = DECISIONS.map((time) => `count ${SEEN <= time ? 1 : 0}`);
/** where the gate waits before it starts: between the name of the rail and the first clamp */
const START = 7.6;

/** x of a time, on both rails */
const xAt = (time: number): number => -148 + (time - 5) * 14.6;
/** (so the gate stands a little after the time it is set to) */
const AFTER = 7.6;

/** middles of the two rails, the seat of the purchase, and the shelves when they are down */
const Y = { happened: 71, seen: 4, seat: -22, shelf: -51 };
const RAIL = { h: 21, z: 9, t: 9 };
const railTop = RAIL.z + RAIL.t;
const BLOCK = { w: 54, h: 22, t: 21, z: 8 };
/** how far a tray comes up to meet the purchase */
const LIFT = Y.seat - BLOCK.h / 2 - Y.shelf;

/** the gate, in units of time per second, on its way out and back, and per second squared */
const PACE = { out: 5.2, home: 8, gain: 10 };

/** One step of the play: it is over when everything stands, and `stay` seconds have passed. */
interface Step {
  gate: number;
  /** the tray that comes up */
  up?: 0 | 1;
  /** the purchase is on the second tray, and no longer on the rail */
  taken?: boolean;
  /** how many of the counts are in */
  counts?: number;
  stay: number;
}
const PLAY: readonly Step[] = [
  { gate: START, stay: 0.6 },
  { gate: DECISIONS[0], stay: 0.25 },
  { gate: DECISIONS[0], up: 0, stay: 0.75 },
  { gate: DECISIONS[0], counts: 1, stay: 1.1 },
  { gate: DECISIONS[1], counts: 1, stay: 0.25 },
  { gate: DECISIONS[1], up: 1, counts: 1, stay: 0.75 },
  { gate: DECISIONS[1], taken: true, counts: 2, stay: 3.3 },
  { gate: DECISIONS[1], up: 1, taken: true, counts: 2, stay: 0.7 },
  { gate: DECISIONS[1], counts: 2, stay: 0.45 },
];
const RESULT = 6;

const PRINT: Surf = { c: M.inks.dark, r: 0.7, m: 0 };
/** the links are dull, so that the folding gate stays behind what it shuts off */
const LINK: Surf = { ...M.alu, c: HUE.gray, r: 0.6 };

function build(k: Kit): Rig {
  const s = k.still;

  // ------------------------------------------------------------------ the frame and its rails
  const side = 168;
  for (const x of [-1, 1]) {
    s.slab(13, 236, 44, M.black, { at: [x * side, 0, 0], r: 3 });
    for (const y of [-1, 1]) s.screw(x * side, y * 109, 44, 3, M.steel);
    for (const y of [Y.happened, Y.seen]) s.screw(x * side, y, 44, 2.4, M.steel);
  }
  const track = { y: 105, z: 37 };
  s.rod([-side, track.y, track.z], [side, track.y, track.z], 4, M.rod);
  const base = { y: -109, h: 20, z: 26 };
  s.slab(323, base.h, base.z, M.black, { at: [0, base.y, 0], r: 2 });
  s.box(323, 5, 3, M.steel, { at: [0, base.y, base.z + 1.5], bevel: 0.6 });

  const names = [[Y.happened, 'happened'], [Y.seen, 'seen']] as const;
  for (const [y, name] of names) {
    s.slab(323, RAIL.h, RAIL.t, M.white, { at: [0, y, RAIL.z], bevel: 0.9 });
    for (let time = 5; time <= 25; time++) {
      const long = time % 5 ? 4 : 5.5;
      s.sheet(time % 5 ? 0.9 : 1.6, long, PRINT, { at: [xAt(time), y - RAIL.h / 2 + 0.9 + long / 2, railTop + 0.3] });
      if (time % 5 === 0 && time > 5) s.label(String(time), 11.2, { at: [xAt(time), y - 2.2, railTop], align: 'center' });
    }
    s.label(name, 11.5, { at: [xAt(5) - 10, y - 2.4, railTop], weight: 500 });
  }

  // ------------------------------------------------------------------ the purchase on both rails
  const clampAt = { up: [xAt(HAPPENED), Y.happened], down: [xAt(SEEN), Y.seen] } as const;
  const clampH = RAIL.h + 6;
  for (const [x, y] of [clampAt.up, clampAt.down]) {
    s.prism(rrect(31, clampH, 3), 14, M.red, { at: [x, y, RAIL.z - 2], holes: [rrect(23, RAIL.h - 2.5, 2)], bevel: 0.9 });
    s.slab(12, 7, 16, M.red, { at: [x, y + (y > 40 ? -1 : 1) * (clampH / 2 + 2), RAIL.z - 2], r: 2 });
  }
  s.rod([clampAt.up[0], clampAt.up[1] - clampH / 2 - 2, 20], [clampAt.down[0], clampAt.down[1] + clampH / 2 + 2, 20], 3, M.rod);

  // the seat it hangs in: a cheek on either side, open at the bottom
  const seatX = xAt(SEEN);
  for (const d of [-1, 1]) s.slab(5, BLOCK.h, 24, M.steelY, { at: [seatX + d * (BLOCK.w / 2 + 3.4), Y.seat + 4, 4], r: 1 });
  s.slab(BLOCK.w + 12, 3, 24, M.steel, { at: [seatX, Y.seat + BLOCK.h / 2 + 2, 4], r: 1 });
  const block = k.part((b) => {
    b.slab(BLOCK.w, BLOCK.h, BLOCK.t, M.red, { r: 2.5, bevel: 1.4 });
    b.label('purchase', 11.2, { at: [0, -3.8, BLOCK.t], align: 'center', ink: 'light' });
  });
  const bolt = k.part((b) => {
    const z = 20;
    b.rod([seatX + BLOCK.w / 2 - 5, Y.seat, z], [seatX + BLOCK.w / 2 + 16, Y.seat, z], 2.4, M.rod);
    b.lathe([[3.8, 0], [3.8, 12], [2.6, 13], [0, 13]], M.turned, { at: [seatX + BLOCK.w / 2 + 13, Y.seat, z - 2], segs: 20 });
  });
  s.slab(15, 9, 14, M.black, { at: [seatX + BLOCK.w / 2 + 12, Y.seat - 0.5, 4], r: 1.5 });

  // ------------------------------------------------------------------ the trays
  const trayW = 107;
  const trayX = DECISIONS.map((time) => xAt(time) + 3 - trayW / 2);
  const trayH = Y.shelf - base.y - base.h / 2 - 3;
  const trays = k.copies(2, (b) => {
    b.slab(trayW, trayH - 3, 15, M.graphite, { at: [0, -trayH / 2 - 1.5, 5], r: 3 });
    b.slab(trayW, 4, 26, M.steel, { at: [0, -2, 5], r: 1 });
    for (const d of [-1, 1]) b.slab(3, 5, 26, M.steelY, { at: [d * (trayW / 2 - 1.5), 0.5, 5], r: 0.8 });
    // the column it stands on goes down into the base
    b.cyl(6, LIFT + 5, M.rod, { at: [0, -trayH, 13], rot: [Math.PI / 2, 0, 0], segs: 18, bevel: 0 });
  });
  const titles = k.prints(2, 'light');
  const titlePrints = DECISIONS.map((time) => k.print(`Decision at ${time}`, 11.5, 600));
  const counts = new Flips(k, 2, { w: 62, h: 16, px: 12, time: 0.34 });

  // ------------------------------------------------------------------ the gate
  const leafZ = track.z;
  const gate = k.part((b) => {
    // its left edge is the present, and a thin blade under it runs close over the rails
    b.slab(9, 200, 14, M.white, { at: [4.5, -4, leafZ - 7], bevel: 1.2 });
    b.slab(1.4, 180, leafZ - 6 - railTop - 1, M.ink, { at: [0.7, -4, railTop + 1], bevel: 0 });
    b.slab(40, 22, 20, M.black, { at: [4.5, track.y, leafZ - 11], r: 3 });
    b.slab(26, 15, 20, M.black, { at: [4.5, base.y, base.z + 2], r: 2.5 });
    for (const d of [-1, 1]) b.screw(4.5 + d * 8.5, base.y, base.z + 22, 2, M.steel);
  });
  const time = new Flips(k, 1, { w: 38, h: 20, px: 14, time: 0.15 });
  // the leaf of the gate: bars that hang from the top rail, joined by links that fold as it opens
  const cells = 9;
  const link = 36;
  const rows = [38, -44, -72];
  const bars = k.copies(cells + 1, (b) => {
    b.rod([0, base.y, leafZ], [0, track.y - 4, leafZ], 1.9, M.rod, { segs: 10 });
    b.cyl(6, 5, M.black, { at: [-2.5, track.y, leafZ], rot: [0, Math.PI / 2, 0], segs: 16 });
    b.box(5, 7, leafZ - base.z, M.black, { at: [0, base.y, (leafZ + base.z) / 2 + 2], bevel: 0.6 });
  });
  const links = k.copies(cells * rows.length * 2, (b) => {
    b.prism(slot(-link / 2, 0, link / 2, 0, 3.4, 3), 1.2, LINK, { bevel: 0 });
    b.cyl(1.2, 1, M.black, { at: [0, 0, 1.2], segs: 8, bevel: 0 });
  });
  const leafEnd = side - 10;

  function fold(from: number): void {
    const pitch = (leafEnd - from) / cells;
    const lean = Math.acos(pitch / link);
    for (let i = 0; i <= cells; i++) bars.at(i, from + i * pitch, 0, 0);
    rows.forEach((y, r) => {
      for (let i = 0; i < cells; i++) {
        const x = from + (i + 0.5) * pitch;
        const n = (r * cells + i) * 2;
        links.pose(n, x, y, leafZ - 3.3, 0, 0, lean);
        links.pose(n + 1, x, y, leafZ + 2.1, 0, 0, -lean);
      }
    });
  }

  // ------------------------------------------------------------------ playing it
  let at = 0;
  let clock = 0;
  let now = START;
  let speed = 0;
  const lifts = DECISIONS.map(() => new Spring(0, 0, 60, 1));
  let near = 0;

  /** The gate gathers speed, holds it, and slows down to stop on its time. */
  function drive(to: number, dt: number): boolean {
    const gap = to - now;
    if (Math.abs(gap) < 0.004) {
      now = to;
      speed = 0;
      return false;
    }
    speed = Math.min(speed + PACE.gain * dt, gap > 0 ? PACE.out : PACE.home, Math.sqrt(2 * PACE.gain * Math.abs(gap)));
    now += Math.sign(gap) * Math.min(Math.abs(gap), speed * dt);
    return true;
  }

  function draw(f: Frame, all: boolean): void {
    const step = PLAY[at]!;
    const x = xAt(now) + AFTER;
    gate.position.x = x;
    fold(x + 9);
    time.at(0, x + 4.5, track.y, leafZ + 17);
    time.show(0, String(Math.round(now)));
    time.step(f.dt, all);

    // the gate takes the bolt along as it goes by, and pushes it home on its way back
    const reach = seatX + BLOCK.w / 2 + 9;
    bolt.position.x = clamp(x - reach, 0, 11);

    lifts.forEach((lift, i) => {
      lift.to = step.up === i ? LIFT : 0;
      const up = all ? lift.set(lift.to).x : lift.step(f.dt);
      trays.at(i, trayX[i]!, Y.shelf + up, 0);
      titles.print(i, titlePrints[i]!, 11.5, trayX[i]!, Y.shelf + up - 13, 20.3);
      counts.at(i, trayX[i]!, Y.shelf + up - 31, 20);
      counts.show(i, (step.counts ?? 0) > i ? COUNTS[i]! : '');
    });
    counts.step(f.dt, all);
    const over = f.pointer.over && Math.abs(f.pointer.x - seatX) < BLOCK.w / 2 && Math.abs(f.pointer.y - block.position.y) < BLOCK.h / 2;
    near = ease(near, over ? 3 : 0, 12, f.dt);
    block.position.set(seatX, step.taken ? Y.shelf + lifts[1]!.x + BLOCK.h / 2 : Y.seat, BLOCK.z + near);
  }

  let fresh = true;
  return {
    update(f) {
      if (f.calm) {
        at = RESULT;
        now = PLAY[at]!.gate;
        draw(f, true);
        return false;
      }
      clock += f.dt;
      const moving = drive(PLAY[at]!.gate, f.dt);
      const settled = !moving && lifts.every((lift) => Math.abs(lift.to - lift.x) < 0.3);
      if (settled && clock > PLAY[at]!.stay) {
        at = (at + 1) % PLAY.length;
        clock = 0;
      }
      draw(f, fresh);
      fresh = false;
      return true;
    },
    press() {
      clock = PLAY[at]!.stay;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
