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
import { SIZE, type Frame, type Kit, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Round } from '../shared';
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

/**
 * The round: from which second to which everything moves. Each thing sets off while the one before
 * it comes to rest.
 */
const PLAY = {
  /** the gate: to the first decision, on to the second, and home */
  gate: [[0.4, 2.3], [4.1, 6.8], [13.1, 16.3]],
  /** the trays, up and down in turn. The second one takes the purchase, and later brings it back */
  trays: [
    [[2.2, 3.1], [3.4, 4.3]],
    [[6.65, 7.55], [7.8, 8.8], [11.3, 12.3], [12.45, 13.35]],
  ],
  /** the purchase is on the tray */
  taken: [7.7, 12.4],
  /** a count comes in once its tray is up, and clears as the gate goes back past its decision */
  counts: [[3.2, 14.6], [7.9, 13.2]],
  end: 16.6,
} as const;
/** both decisions are made, and everything rests */
const RESULT = 10;
/** seconds a bar takes to roll over (see Flips) */
const ROLL = 0.6;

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
  const counts = new Flips(k, 2, { w: 62, h: 16, px: 12 });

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
  const time = new Flips(k, 1, { w: 38, h: 20, px: 14 });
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
  const round = new Round(PLAY.end);
  const near = new Spring(0);

  /** The time the gate stands at, `t` seconds into the round. */
  function present(t: number): number {
    let now = START;
    PLAY.gate.forEach(([from, to], i) => (now += ((DECISIONS[i] ?? START) - (DECISIONS[i - 1] ?? START)) * ramp(from, to, t)));
    return now;
  }
  /** And how far up a tray is. */
  function lifted(i: number, t: number): number {
    let up = 0;
    PLAY.trays[i]!.forEach(([from, to], n) => (up += (n % 2 ? -LIFT : LIFT) * ramp(from, to, t)));
    return up;
  }

  function draw(f: Frame, dt: number, all: boolean): void {
    const t = round.at;
    const x = xAt(present(t)) + AFTER;
    gate.position.x = x;
    fold(x + 9);
    // the sign sets off early, so that every number is right when it has rolled up
    time.at(0, x + 4.5, track.y, leafZ + 17);
    time.show(0, String(Math.round(present(t + ROLL))));
    time.step(dt, all);

    // the gate takes the bolt along as it goes by, and pushes it home on its way back
    const reach = seatX + BLOCK.w / 2 + 9;
    bolt.position.x = 11 * ramp(reach - 14, reach + 22, x);

    PLAY.counts.forEach(([from, to], i) => {
      const up = lifted(i, t);
      trays.at(i, trayX[i]!, Y.shelf + up, 0);
      titles.print(i, titlePrints[i]!, 11.5, trayX[i]!, Y.shelf + up - 13, 20.3);
      counts.at(i, trayX[i]!, Y.shelf + up - 31, 20);
      counts.show(i, t > from && t < to ? COUNTS[i]! : '');
    });
    counts.step(dt, all);
    const over = f.pointer.over && Math.abs(f.pointer.x - seatX) < BLOCK.w / 2 && Math.abs(f.pointer.y - block.position.y) < BLOCK.h / 2;
    near.to = over && !all ? 3 : 0;
    const taken = t > PLAY.taken[0] && t < PLAY.taken[1];
    block.position.set(seatX, taken ? Y.shelf + lifted(1, t) + BLOCK.h / 2 : Y.seat, BLOCK.z + (all ? near.set(0).x : near.step(dt)));
  }

  let fresh = true;
  return {
    update(f) {
      if (f.calm) {
        round.at = RESULT;
        draw(f, 0, true);
        return false;
      }
      draw(f, round.step(f.dt), fresh);
      fresh = false;
      return true;
    },
    press() {
      // the rest after the second decision is over at once, and what is under way goes on faster
      const [, down, back] = PLAY.trays[1];
      if (round.at > down[1] && round.at < back[0]) round.at = back[0];
      else round.press(PLAY.gate[0][0]);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
