/**
 * ChronoFeature: what a decision may use is what had been seen by then.
 *
 * One purchase is clamped to two rails of time: at 10 on the upper one, when it happened, and at
 * 15 on the lower one, when it was seen. A pointer stands at the present, and a cover of nested
 * steel plates closes off everything to the right of it, and with it the purchase, which hangs in
 * a seat under the lower rail.
 *
 * What drives what: a motor keeps two screws along the upper edge turning, one each way. The pointer
 * rides on both, with a brass nut on each. A nut that is let go turns along with its screw; one that
 * is held takes the pointer with it. So the upper screw moves the pointer on and the lower one
 * brings it back, never faster than the threads run, and with it the cover opens and closes. Each
 * decision has a tray on a rack, and a pinion lifts it to what lies open at that time. At 12 the
 * purchase is still covered, and the tray goes down empty. At 20 the pointer has passed both clamps,
 * and the second tray takes the purchase.
 *
 * The times are those of the example in the README; the count is the project's own feature of
 * that name.
 */
import { type Builder, rrect } from '../build';
import { LYING, motor, rail } from '../machine';
import { gearOutline, rackOutline, rolling, screwTurn } from '../mechanics';
import { SIZE, type Frame, glide, type Kit, lasting, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Round } from '../shared';
import { M, type Surf } from '../surf';

const HAPPENED = 10;
const SEEN = 15;
const DECISIONS = [12, 20] as const;
/** The project's rule: a decision counts what had been seen by then, or at that very time. */
const COUNTS = DECISIONS.map((time) => (SEEN <= time ? '1 purchase' : '0 purchases'));
/** where the pointer waits before it starts: between the name of the rail and the first clamp */
const START = 7.6;

/** x of a time, on both rails */
const xAt = (time: number): number => -148 + (time - 5) * 14.6;
/** (so the pointer stands a little after the time it is set to) */
const AFTER = 7.6;

/** middles of the two rails, the seat of the purchase, and the shelves when they are down */
const Y = { happened: 71, seen: 4, seat: -22, shelf: -51 };
const RAIL = { h: 21, z: 9, t: 9 };
const railTop = RAIL.z + RAIL.t;
const BLOCK = { w: 58, h: 22, t: 21, z: 8 };
/** how far a tray comes up to meet the purchase */
const LIFT = Y.seat - BLOCK.h / 2 - Y.shelf;

/** how far the threads of the two screws run in a second, and how long the nuts take to grip and to let go */
const RUN = 56;
const GRIP = 0.6;
/** when the pointer is under way: to a time, from another one */
const trip = (at: number, from: number, to: number) => [at, at + lasting(Math.abs(xAt(to) - xAt(from)), RUN, GRIP)] as const;

/**
 * The round: from which second to which everything moves. Each thing sets off while the one before
 * it comes to rest.
 */
const PLAY = {
  /** the pointer: to the first decision, on to the second, and home */
  pointer: [trip(0, START, DECISIONS[0]), trip(3.5, ...DECISIONS), trip(9.4, DECISIONS[1], START)],
  /** the trays, up and down in turn. The second one takes the purchase, and later brings it back */
  trays: [
    [[1.45, 2.4], [3.2, 4.15]],
    [[5.9, 6.85], [6.95, 7.95], [9.4, 10.4], [10.45, 11.35]],
  ],
  /** the purchase is on the tray */
  taken: [6.9, 10.42],
  /** a count comes in once its tray is up, and clears as the pointer goes back past its decision */
  counts: [[2.2, 11.7], [6.9, 9.8]],
} as const;
const END = PLAY.pointer[2]![1];
/** both decisions are made */
const RESULT = 8.8;
/** seconds a bar takes to roll over (see Flips) */
const ROLL = 0.6;

const PRINT: Surf = { c: M.inks.dark, r: 0.7, m: 0 };
const COVER: Surf = { ...M.gray, c: 0x54575c };

function build(k: Kit): Rig {
  const s = k.still;

  // ------------------------------------------------------------------ the frame, the screw and the two rails
  const side = 168;
  s.box(330, 232, 5, M.graphite, { at: [0, 0, 2.5], bevel: 0.6 });
  for (const x of [-1, 1]) {
    s.slab(13, 236, 44, M.black, { at: [x * side, 0, 0], r: 3 });
    for (const y of [-1, 1]) s.screw(x * side, y * 109, 44, 3, M.steel);
  }
  /** the axes of the two screws lie so far above and below `y`; how far a nut goes with one turn, and what the pointer slides on */
  const axis = { y: 101, off: 5.6, z: 36, lead: 18 };
  const [left, drive] = [-158, 128];
  rail(s, -161, axis.y, 161, axis.y, { z: 5, w: 11, h: 8, step: 46, surf: M.black });
  // the gears of the motor turn the lower screw against the upper one
  motor(s, 22, 25, { at: [drive + 8, axis.y, axis.z - 11], rot: [0, 0, Math.PI] });
  s.slab(8, 25, 42, M.black, { at: [drive + 4, axis.y, 5], r: 1.6 });
  s.slab(6, 25, 42, M.black, { at: [left - 1, axis.y, 5], r: 1.6 });
  for (const d of [-1, 1]) for (const x of [left + 2, drive - 2]) s.cyl(5.2, 2.6, M.brass, { at: [x - 1.3, axis.y + d * axis.off, axis.z], rot: LYING, segs: 18, bevel: 0.5, back: true });
  const screws = k.copies(2, (b) => {
    b.cyl(3.3, drive - left, M.ink, { at: [left, 0, 0], rot: LYING, segs: 12, bevel: 0 });
    b.thread(4.6, axis.lead, drive - left, M.steel, { at: [left, 0, 0], rot: LYING, segs: 11, deep: 1.7 });
  });
  const base = { y: -108, h: 22, z: 26 };
  s.slab(323, base.h, base.z, M.black, { at: [0, base.y, 0], r: 2 });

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
  });
  // ------------------------------------------------------------------ the trays
  const trayW = 107;
  const trayX = DECISIONS.map((time) => xAt(time) - trayW / 2);
  const trayH = Y.shelf - base.y - base.h / 2 - 3;
  /** the pinion that lifts it: it stands to the right of the rack */
  const COG = { teeth: 12, module: 1.25 };
  const RACK = 46;
  const cogR = (COG.teeth * COG.module) / 2;
  const cogY = base.y + base.h / 2 - 5;
  const cogs = k.copies(2, (b) => {
    b.prism(gearOutline(COG.teeth, cogR), 4, M.brass, { bevel: 0.3 });
    b.lathe([[3, 4], [3, 6.5], [0, 6]], M.turned, { segs: 14, bevel: 0.4 });
  });
  const trays = k.copies(2, (b) => {
    b.slab(trayW, trayH - 3, 15, M.graphite, { at: [0, -trayH / 2 - 1.5, 5], r: 3 });
    b.slab(trayW, 4, 26, M.steel, { at: [0, -2, 5], r: 1 });
    for (const d of [-1, 1]) b.slab(3, 5, 26, M.steelY, { at: [d * (trayW / 2 - 1.5), 0.5, 5], r: 0.8 });
    // the column it stands on goes down into the base, and the rack hangs in front of it
    b.cyl(6, LIFT + 5, M.rod, { at: [0, -trayH, 13], rot: [Math.PI / 2, 0, 0], segs: 14, bevel: 0 });
    b.prism(rackOutline(0, 24, COG.module, 4), 4, M.steel, { at: [RACK, 4 - trayH, base.z + 2], rot: [0, 0, -Math.PI / 2], bevel: 0.3, crease: 20 });
    b.box(7, 8, base.z - 17, M.steel, { at: [RACK - 1.5, 5 - trayH, (base.z + 21) / 2], bevel: 0.5 });
  });
  /** the light print of all that moves: on the trays, the purchase and the cover */
  const titles = k.prints(4, 'light');
  const [onPurchase, onCover, ...onTrays] = ['purchase', 'future', ...DECISIONS.map((time) => `Decision at ${time}`)].map((text) => k.print(text, 12, 600));
  /** what changes: the time the pointer stands at, and on each tray what it counts, on bars that are wider by so much */
  const WIDER = 50;
  const signs = new Flips(k, 3, { w: 34, h: 18, px: 13, pad: -37 });
  for (const i of [1, 2]) signs.bars.stretch(i, WIDER);

  // ------------------------------------------------------------------ the pointer and the cover
  /** the plates of the cover: how wide, how high, and the height of the front one */
  const plates = { n: 4, w: 66, top: 88, low: -37, z: 40 };
  const plateH = plates.top - plates.low;
  const plateY = (plates.top + plates.low) / 2;
  const coverPlate = (b: Builder, x: number, z: number) => {
    b.slab(plates.w, plateH, 1.8, COVER, { at: [x + plates.w / 2, plateY, z], bevel: 0.5 });
    // its leading edge is a scraper that keeps the plate below it clean
    b.box(2.4, plateH, 2.8, M.steelY, { at: [x + 1.2, plateY, z + 1.2], bevel: 0.5 });
  };
  const right = side - 7;
  const pointer = k.part((b) => {
    // its left edge is the present
    b.slab(9, axis.y - plates.low, 12, M.white, { at: [4.5, (axis.y + plates.low) / 2, plates.z - 7], bevel: 1.2 });
    b.slab(38, 23, 30, M.black, { at: [4.5, axis.y, 13.6], r: 3 });
    // (a nut is round: whether it turns with its screw or is held cannot be seen)
    for (const d of [-1, 1]) for (const e of [-1, 1]) b.cyl(5.3, 4.4, M.brass, { at: [4.5 + d * 20.6 - 2.2, axis.y + e * axis.off, axis.z], rot: LYING, segs: 18, bevel: 0.6, back: true });
    coverPlate(b, 9, plates.z);
    for (const y of [plates.top - 14, plates.low + 8]) for (const x of [18, plates.w + 2]) b.screw(x, y, plates.z + 1.8, 2, M.black);
  });
  // the plates between the first one, which the pointer carries, and the last one, which is screwed on
  const cover = k.copies(plates.n - 2, (b) => coverPlate(b, 0, 0));
  coverPlate(s, right - plates.w, plates.z - 3 * 2.6);
  // the channel they hang in
  s.box(322, 6, 4, M.black, { at: [0, plates.top, 24], bevel: 0.6 });

  // ------------------------------------------------------------------ playing it
  const round = new Round(END);
  /** how far the threads have run */
  let run = 0;
  const near = new Spring(0);

  /** The time the pointer stands at, `t` seconds into the round. */
  function present(t: number): number {
    let now = START;
    PLAY.pointer.forEach(([from, to], i) => (now += ((DECISIONS[i] ?? START) - (DECISIONS[i - 1] ?? START)) * glide(t - from, to - from, GRIP)));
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
    pointer.position.x = x;
    // (the threads run on, whether a nut goes with them or not)
    run = (run + dt * RUN) % axis.lead;
    for (const d of [0, 1]) screws.pose(d, 0, axis.y + (d ? -axis.off : axis.off), axis.z, (d ? -1 : 1) * screwTurn(run, axis.lead), 0, 0);
    // the plates share the way of the pointer between them
    for (let i = 1; i < plates.n - 1; i++) cover.at(i - 1, mix(x + 9, right - plates.w, i / (plates.n - 1)), 0, plates.z - i * 2.6);
    // the sign sets off early, so that every number is right when it has rolled up
    signs.at(0, x + 4.5, axis.y, 13.6 + 30 + 2);
    signs.show(0, String(Math.round(present(t + ROLL))));

    PLAY.counts.forEach(([from, to], i) => {
      const up = lifted(i, t);
      trays.at(i, trayX[i]!, Y.shelf + up, 0);
      cogs.pose(i, trayX[i]! + RACK + cogR, cogY, base.z + 2, 0, 0, rolling(cogY - (Y.shelf + up + 4 - trayH), cogR, COG.teeth, Math.PI));
      titles.print(i, onTrays[i]!, 11.5, trayX[i]!, Y.shelf + up - 13, 20.3);
      signs.at(i + 1, trayX[i]!, Y.shelf + up - 30, 20);
      signs.show(i + 1, t > from && t < to ? COUNTS[i]! : '');
      told[i]!.y = Y.shelf + up - trayH / 2;
    });
    signs.step(dt, all);
    k.say(
      t < PLAY.trays[0][0][0] || t > PLAY.pointer[2]![0]
        ? 'Point-in-time query: it only sees what was known at that time.'
        : t < PLAY.trays[1][0][0]
          ? 'The purchase was made at 10 but observed at 15, so a decision at 12 cannot use it.'
          : 'A decision at 20 counts it, because it was observed at 15.',
    );
    titles.print(3, onCover!, 12, x + 10 + plates.w / 2, Y.seen + 36, plates.z + 2.1);
    future.x = (x + 9 + right) / 2;
    future.w = right - x - 9;
    const over = f.pointer.over && Math.abs(f.pointer.x - seatX) < BLOCK.w / 2 && Math.abs(f.pointer.y - block.position.y) < BLOCK.h / 2;
    near.to = over && !all ? 3 : 0;
    const taken = t > PLAY.taken[0] && t < PLAY.taken[1];
    block.position.set(seatX, taken ? Y.shelf + lifted(1, t) + BLOCK.h / 2 : Y.seat, BLOCK.z + (all ? near.set(0).x : near.step(dt)));
    const { y, z } = block.position;
    titles.print(2, onPurchase!, 11.2, seatX, y, z + BLOCK.t + 0.25);
    purchase.y = y;
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: 0, y: Y.happened, z: railTop, w: 323, h: RAIL.h, name: 'Happened', plain: 'The purchase was made at 10.', exact: 'event_time = 10' });
  k.tell({ x: 0, y: Y.seen, z: railTop, w: 323, h: RAIL.h, name: 'Seen', plain: 'The system first saw it at 15.', exact: 'observed_at = 15' });
  const purchase = k.tell({ x: seatX, y: Y.seat, z: BLOCK.z + BLOCK.t, w: BLOCK.w, h: BLOCK.h, name: 'Purchase', plain: 'Usable only after the pointer passes the time it was observed.', exact: 'Event time and observation time must both be visible' });
  const told = DECISIONS.map((at, i) =>
    k.tell({ x: trayX[i]!, y: 0, z: 20, w: trayW, h: trayH, name: `Decision at ${at}`, plain: i ? 'Made after the purchase was observed, so the count is 1.' : 'Made before the purchase was observed, so the count is 0.', exact: `Query(label_time=${at}) counts ${i ? 1 : 0}` }),
  );
  const future = k.tell({ x: 0, y: plateY, z: plates.z, w: 0, h: plateH, name: 'Future', plain: 'Hides everything later than the pointer, so no query can use it.', exact: 'Point-in-time query: no leak from later observations' });
  k.tell({ x: 0, y: axis.y, z: axis.z + 4, w: 322, h: 22, name: 'Time drive', plain: 'Two screws that run continuously. One moves the pointer forward, the other brings it back.', exact: 'An indexed ASOF query finds what was visible at that time' });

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
      else round.press(0);
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 0.4, build } satisfies RigModule;
