/**
 * Incremental lakehouse: a staged batch of rows is checked, and published in one move.
 *
 * A row is a bar whose cells stand out of it, in a shape for each type of column. The staged rows
 * slide down one by one and pass through a gauge, whose gaps are cut to the schema. In one row the
 * middle cell is of the wrong type: it does not fit through, and the row is set aside. The others
 * gather on a lift. When the batch is complete it is moved in under the table and lifted once: the
 * new rows go in together, the old ones go out behind the header, and two catches close under them.
 * Until then the table is as it was.
 *
 * What drives what: a motor keeps a ribbed belt running along the lower edge. The lift slides on two
 * rods beside it, and takes hold of the belt in front to go over to the table, and of the belt behind
 * to come back, so it is never faster than the belt. The platform climbs a rack on the mast of the
 * lift, by one row for each that arrives, with a pinion in its brass housing. The rod of an air
 * cylinder pushes the faulty row aside. The rows stand on each other, so whatever raises the lowest
 * one raises them all.
 *
 * It shows how publishing works in the README, not the data of a recorded run.
 */
import { circle, rrect, slot, type Builder } from '../build';
import { cylinder, LYING, motor } from '../machine';
import { Loop, rackOutline } from '../mechanics';
import { SIZE, type Frame, glide, type Kit, lasting, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Round, plate } from '../shared';
import { M, type Surf } from '../surf';

/** The batch, in the order it arrives: does the row fit the schema? */
const BATCH = [true, true, false, true, true] as const;
const GOOD = BATCH.filter(Boolean).length;
/** rows that were set aside before */
const ASIDE = 2;

const ROW = { w: 96, h: 16, pitch: 19, z: 14, t: 9 };
const rowTop = ROW.z + ROW.t;
/** the cells of a row, from its middle: a text, a number, and one of a fixed set of words */
const CELL = { h: 11, t: 5, text: { x: -26, w: 34 }, number: { x: 7.5, w: 11 }, choice: { x: 32.5, w: 12 }, wrong: 26 };

/** middles of the three columns, and of the mast of the lift */
const X = { aside: -121, staged: -9, table: 116, mast: -69 };
const STROKE = X.table - X.staged;
/** y of a row: in the hood, on the gauge, and the lowest one when the batch is complete */
const Y = { hood: 109, gauge: 87, floor: -66 };
const TEETH = Y.gauge - CELL.h / 2;
/** where a row lies, counted from there; a new one always lands at the same height, and the table begins there */
const layer = (n: number): number => Y.floor + n * ROW.pitch;
const LANDING = layer(GOOD);
/** from here on up a row is behind the header */
const behind = layer(2 * GOOD) - 2;
/** and the middle of the belt */
const LOW = -93;

/** the belt: the axes of its two rollers, how far they stand out of the page, and their radius; how high and how thick it is; from one rib to the next; and how fast it runs */
const BELT = { from: -160, to: 163, z: 16, r: 6.6, high: 10, thick: 1.6, step: 12.3, speed: 70 };
/** how long the lift takes to get hold of it and to let go, and for the way from one side to the other */
const GRIP = 0.6;
const TRIP = lasting(STROKE, BELT.speed, GRIP);

/** Seconds from one row to the next. One that does not fit takes two of these beats. */
const BEAT = 1.4;
/** Seconds after a row set off: it was on the gauge and goes on, it lands, and the lift has gone down by one row. */
const FITS = 0.75;
const LANDS = FITS + 1;
const SUNK = LANDS + 0.55;
/** or the pusher moves it aside, and is back */
const ASIDE_AT = [0.95, 2.1, 3.1] as const;
/** when each row starts, and when the batch is complete. The round begins as the empty lift sets off for its next batch: the first row lands just as it arrives. */
const starts: number[] = [];
let sum = TRIP - LANDS + 0.1;
for (const fits of BATCH) {
  starts.push(sum);
  sum += fits ? BEAT : 2 * BEAT;
}
const COMPLETE = sum - BEAT + SUNK;
/** the lift goes over with the new rows, and up. Meanwhile the rows that were set aside make room for another one */
const OVER = [COMPLETE - 0.1, COMPLETE - 0.1 + TRIP] as const;
const RACKED = [OVER[0] + 0.1, OVER[0] + 1.2] as const;
const UP = [OVER[1] - 0.1, OVER[1] + 1.3] as const;
/** the catches have closed under the new rows, and the lift is free to go */
const CYCLE = UP[1] + 0.3;

/** stands along y, pointing down, what was built along z */
const LAID: [number, number, number] = [Math.PI / 2, 0, 0];

/** The cells are matte, so that a dark one stays dark, and the red one red, wherever the lamp is. */
const matte = (surf: Surf): Surf => ({ ...surf, r: 0.92, k: 0 });
const DARK = matte(M.ink);
const RED = matte(M.red);

function cells(b: Builder, middle: 'number' | 'wrong'): void {
  const z = rowTop;
  const long = (x: number, w: number) => slot(x - (w - CELL.h) / 2, 0, x + (w - CELL.h) / 2, 0, CELL.h, 6);
  b.prism(long(CELL.text.x, CELL.text.w), CELL.t, DARK, { at: [0, 0, z], bevel: 0.8 });
  if (middle === 'number') b.prism(circle(CELL.number.w / 2, CELL.number.x, 0, 18), CELL.t, DARK, { at: [0, 0, z], bevel: 0.8 });
  else b.prism(long(CELL.number.x, CELL.wrong), CELL.t, RED, { at: [0, 0, z], bevel: 0.8 });
  b.slab(CELL.choice.w, CELL.h, CELL.t, DARK, { at: [CELL.choice.x, 0, z], r: 1, bevel: 0.8 });
}

function build(k: Kit): Rig {
  const s = k.still;
  const PLATE = 6;

  // ------------------------------------------------------------------ what stands still
  plate(s, 0, 0, 356, 238, { t: PLATE, screws: false });

  // the hood the rows come out of
  s.slab(112, 20, 32, M.black, { at: [X.staged, 109, 0], r: 3 });
  s.label('staged rows', 11.5, { at: [X.staged, 105, 32], ink: 'light', align: 'center' });

  // the gauge: teeth that leave a gap for each cell, under a bridge
  const gaps = [CELL.text, CELL.number, CELL.choice].map((c) => [c.x - c.w / 2 - 2, c.x + c.w / 2 + 2] as const);
  const half = ROW.w / 2 + 4;
  const teeth = [-half, ...gaps.flat(), half];
  for (let i = 0; i < teeth.length; i += 2) {
    const [a, b] = [teeth[i]!, teeth[i + 1]!];
    s.slab(b - a, 30, 9, M.steelY, { at: [X.staged + (a + b) / 2, TEETH - 15, rowTop + 1], r: 1.2, bevel: 0.7 });
  }
  s.slab(2 * half + 12, 17, 8, M.white, { at: [X.staged, TEETH - 21, rowTop + 8], r: 2 });
  s.label('schema', 11.5, { at: [X.staged, TEETH - 25, rowTop + 16], align: 'center' });
  for (const d of [-1, 1]) {
    s.slab(7, 26, rowTop + 8, M.black, { at: [X.staged + d * (half + 3.5), TEETH - 17, 0], r: 1.5 });
    s.screw(X.staged + d * half, TEETH - 21, rowTop + 16, 2.2, M.steel);
    // the guides in which the rows slide down to the lift
    s.slab(3.6, TEETH - 32 - LANDING, rowTop - 1 - PLATE, M.steelY, { at: [X.staged + d * (ROW.w / 2 + 3), (TEETH - 32 + LANDING) / 2, PLATE], r: 0.8, bevel: 0.6 });
  }

  // the cylinder that moves the pusher: most of it lies behind the header of the table
  const air = { from: 47, to: 174, r: 5 };
  cylinder(s, air.r, air.to - air.from, { at: [air.to, Y.gauge, PLATE], rot: [0, 0, Math.PI] });

  // the rack for rows that were set aside
  const rackY = [Y.gauge, Y.gauge - ROW.pitch, Y.gauge - 2 * ROW.pitch, Y.gauge - 3 * ROW.pitch] as const;
  s.slab(4, 60, rowTop - PLATE, M.steelY, { at: [X.aside - ROW.w / 2 - 3.6, rackY[1] - 1, PLATE], r: 1 });
  s.slab(4, 40, rowTop - PLATE, M.steelY, { at: [X.aside + ROW.w / 2 + 3.6, rackY[1] - 11, PLATE], r: 1 });
  s.slab(108, 19, 32, M.black, { at: [X.aside, rackY[3], 0], r: 3 });
  s.label('set aside', 11.5, { at: [X.aside, rackY[3] - 4, 32], ink: 'light', align: 'center' });

  // the table: two guides with a catch in each, and a header the old rows go out behind
  const catchY = LANDING - ROW.pitch / 2 - 1.5;
  const guideX = ROW.w / 2 + 3;
  for (const d of [-1, 1]) {
    s.slab(3.6, 76 - catchY, rowTop - PLATE, M.steelY, { at: [X.table + d * guideX, (76 + catchY) / 2, PLATE], r: 0.8, bevel: 0.6 });
  }
  s.slab(118, 43, 32, M.black, { at: [X.table + 1, 97, 0], r: 4 });
  s.label('readers see', 11.5, { at: [X.table + 1, 105.5, 32], ink: 'light', align: 'center', weight: 500 });

  // the belt round its two rollers, each of them between two plates, the rods beside it, and its motor
  const around = (r: number) => rrect(BELT.to - BELT.from + 2 * r, 2 * r, r, (BELT.from + BELT.to) / 2, 0, 7);
  s.prism(around(BELT.r + BELT.thick), BELT.high, M.rubber, { at: [0, LOW + BELT.high / 2, BELT.z], rot: [Math.PI / 2, 0, 0], holes: [around(BELT.r)], bevel: 0.4, crease: 40, back: true });
  const ROD = { off: BELT.high / 2 + 2.1, z: 10.5, r: 1.6 };
  for (const x of [BELT.from, BELT.to])
    for (const d of [-1, 1]) {
      s.slab(17, 4, 24, M.black, { at: [x, LOW + d * (BELT.high / 2 + 3.6), PLATE - 0.5], r: 1.2, bevel: 0.8 });
      s.cyl(BELT.r + 2.6, 1.2, M.turned, { at: [x, LOW + d * (BELT.high / 2 + 0.9) + 0.6, BELT.z], rot: LAID, segs: 24, bevel: 0.4, back: true });
    }
  for (const d of [-1, 1]) s.rod([BELT.from + 6, LOW + d * ROD.off, ROD.z], [BELT.to - 6, LOW + d * ROD.off, ROD.z], ROD.r, M.rod, { segs: 10 });
  motor(s, 20, 32, { at: [BELT.from, LOW + BELT.high / 2 + 5.6, BELT.z - 10], rot: [0, 0, -Math.PI / 2] });
  // the base in front of the belt, with the names of the two sides
  s.slab(356, 15, 30, M.black, { at: [0, -111.5, 0], r: 3 });
  for (const [name, x] of [['checked', X.staged], ['published', X.table]] as const) s.label(name, 11.5, { at: [x, -115.5, 30], ink: 'light', align: 'center' });

  // ------------------------------------------------------------------ the moving parts
  const body = (b: Builder) => {
    b.slab(ROW.w, ROW.h, ROW.t, M.white, { at: [0, 0, ROW.z], r: 2, bevel: 1 });
    // the feet with which it stands on the one below
    for (const d of [-1, 1]) b.box(9, ROW.pitch - ROW.h + 0.6, 5, M.steel, { at: [d * 34, -ROW.pitch / 2, ROW.z + 4.5], bevel: 0.3 });
  };
  const rows = k.copies(2 * GOOD, (b) => {
    body(b);
    cells(b, 'number');
  });
  const wrong = k.copies(1 + ASIDE, (b) => {
    body(b);
    cells(b, 'wrong');
  });

  const pusher = k.part((b) => {
    b.slab(5, 13, rowTop + 2 - PLATE, M.steelY, { at: [0, 0, PLATE + 0.6], r: 1.2 });
    b.cyl(1.8, air.to - air.from, M.chrome, { at: [2, 0, PLATE + air.r + 1], rot: LYING, segs: 12, bevel: 0.3 });
  });

  const loop = new Loop([BELT.from, BELT.to].map((x) => ({ x, y: BELT.z, r: BELT.r + BELT.thick })));
  const ribs = k.copies(Math.round(loop.long / BELT.step), (b) => void b.box(3.6, BELT.high - 0.6, 2.4, M.steelY, { bevel: 0.6 }));
  const mast = { low: LOW + 8, high: LANDING - 3 };
  const lift = k.part((b) => {
    // the carriage goes round the belt: a plate in front of it, and a cheek with brass bushes on either rod
    b.slab(31, 19.6, 7, M.black, { at: [0, LOW, 28], r: 2.4, bevel: 1 });
    for (const d of [-1, 1]) {
      b.box(27, 3.4, 22, M.black, { at: [0, LOW + d * (BELT.high / 2 + 2.7), 18.5], bevel: 0.6 });
      for (const e of [-1, 1]) b.cyl(3.3, 3, M.brass, { at: [e * 14.6 - 1.5, LOW + d * ROD.off, ROD.z], rot: LYING, segs: 14, bevel: 0.5, back: true });
      b.screw(d * 11, LOW, 35, 2, M.steel);
    }
    b.lathe([[5.6, 0], [5.6, 2], [2.6, 2], [0, 1.6]], M.turned, { at: [0, LOW, 35], segs: 20, bevel: 0.5 });
    // the mast: a back, the rack that the platform climbs, and a stop at its top
    b.box(12, mast.high - mast.low, 5, M.gray, { at: [0, (mast.high + mast.low) / 2, PLATE + 8], bevel: 0.6 });
    b.prism(rackOutline(0, mast.high - mast.low - 3, 1.5, 6), 5, M.steel, { at: [-1.5, mast.low, PLATE + 10.4], rot: [0, 0, Math.PI / 2], bevel: 0.3, crease: 20 });
    b.slab(12, 5, 14, M.black, { at: [0, mast.high, PLATE + 5.5], r: 1.2 });
  });
  /** its place is where the lowest row stands on it */
  const under = -ROW.pitch / 2 - 1.5;
  const DECK = 43;
  const platform = k.part(
    (b) => {
      b.box(14, 13, 15, M.brass, { at: [-1, under + 0.5, 23], bevel: 1.2 });
      b.lathe([[4.4, 0], [4.4, 1.6], [2, 1.6], [0, 1.2]], M.turned, { at: [-1, under + 0.5, 30.5], segs: 18, bevel: 0.4 });
      // the bar runs below the catches, and the deck on it goes up between them
      const [a, z] = [X.staged - X.mast - DECK, X.staged - X.mast + DECK];
      const outline: [number, number][] = [[5, under - 6.5], [z, under - 6.5], [z, under], [a, under], [a, under - 3.5], [5, under - 3.5]];
      b.prism(outline, 12, M.steel, { at: [0, 0, ROW.z - 1], bevel: 0.6 });
    },
    undefined,
    lift,
  );
  const catches = k.copies(2, (b) => void b.box(5, 2.4, 7, M.brass, { at: [0, 0, ROW.z + 5], bevel: 0.6 }));
  const version = new Flips(k, 1, { w: 98, h: 20, px: 13.5 });
  version.at(0, X.table + 1, 88.5, 34);

  // ------------------------------------------------------------------ playing it
  const clock = new Round(CYCLE);
  /** how far the belt has run */
  let run = 0;
  const spot = { x: 0, y: 0, a: 0 };
  /** which copies are the rows of the batch, from the bottom up, and those published before */
  const inTable = Array.from({ length: 2 * GOOD }, (_, i) => i);
  /** which copies are the row that breaks the schema, and those set aside before */
  const inRack = Array.from({ length: 1 + ASIDE }, (_, i) => i);
  /** how far each row stands out under the pointer: first those that fit, then the others */
  const out = Array.from({ length: inTable.length + inRack.length }, () => new Spring(0));

  /** Every row stays where it is, and those that went out of sight come in again as new ones. */
  function startOver(): void {
    for (let i = 0; i < GOOD; i++) inTable.push(inTable.shift()!);
    inRack.unshift(inRack.pop()!);
  }

  /** A row that has come to rest stands out a little under the pointer. */
  function touch(f: Frame, row: number, x: number, y: number, free: boolean): number {
    const over = free && f.pointer.over && Math.abs(f.pointer.x - x) < ROW.w / 2 && Math.abs(f.pointer.y - y) < ROW.h / 2;
    const lift = out[row]!;
    lift.to = over ? 5 : 0;
    return f.calm ? lift.set(lift.to).x : lift.step(f.dt);
  }

  function draw(f: Frame, dt: number, all: boolean): void {
    const t = clock.at;
    const over = 1 - glide(t, TRIP, GRIP) + glide(t - OVER[0], TRIP, GRIP);
    const raised = ramp(UP[0], UP[1], t);
    const make = ramp(RACKED[0], RACKED[1], t) * ROW.pitch;
    /** by how many rows the platform has gone down since the first one landed */
    let sunk = 0;
    BATCH.forEach((fits, i) => (sunk += fits ? ramp(starts[i]! + LANDS, starts[i]! + SUNK, t) : 0));

    // Rows that nobody can see, in the hood, behind the header or in the front of the rack, wait far
    // behind the wall: whatever is moved from there to here is not heard
    let n = 0;
    let aside = 0;
    BATCH.forEach((fits, i) => {
      const since = t - starts[i]!;
      const checked = mix(Y.hood, Y.gauge, ramp(0, 0.7, since));
      if (fits) {
        const row = inTable[n]!;
        // (once the rows are in the table they stay there, whatever the lift does)
        const x = X.staged + (t < UP[1] ? over : 1) * STROKE;
        const y = since < LANDS ? mix(checked, LANDING, ramp(FITS, LANDS, since)) : LANDING + (n - sunk + raised * GOOD) * ROW.pitch;
        rows.at(row, x, y, since > 0 ? touch(f, row, x, y, since > SUNK && t < OVER[0]) : -900);
        n++;
      } else {
        const row = inRack[0]!;
        aside = ramp(ASIDE_AT[0], ASIDE_AT[1], since) - ramp(ASIDE_AT[1] + 0.05, ASIDE_AT[2], since);
        const x = mix(X.staged, X.aside, ramp(ASIDE_AT[0], ASIDE_AT[1], since));
        const y = checked - make;
        wrong.at(row, x, y, since > 0 ? touch(f, rows.max + row, x, y, since > ASIDE_AT[2] && t < RACKED[0]) : -900);
      }
    });
    for (let i = 0; i < GOOD; i++) {
      const row = inTable[GOOD + i]!;
      const y = layer(GOOD + i + raised * GOOD);
      rows.at(row, X.table, y, y < behind ? touch(f, row, X.table, y, t < UP[0]) : -900);
    }
    for (let i = 1; i <= ASIDE; i++) {
      const row = inRack[i]!;
      const y = rackY[i]! - make;
      wrong.at(row, X.aside, y, y > rackY[3] + 0.5 ? touch(f, rows.max + row, X.aside, y, t < RACKED[0]) : -900);
    }

    pusher.position.set(X.staged + ROW.w / 2 + 3.2 - aside * (X.staged - X.aside), Y.gauge, 0);
    lift.position.x = X.mast + over * STROKE;
    run = (run + dt * BELT.speed) % loop.long;
    for (let i = 0; i < ribs.max; i++) {
      // (in front it runs to the right, over to the table)
      const p = loop.at((i / ribs.max) * loop.long - run, spot);
      ribs.pose(i, p.x, LOW, p.y, 0, Math.PI - p.a, 0);
    }
    platform.position.y = LANDING - (sunk - raised * GOOD) * ROW.pitch;
    // the rows push the catches aside as they go up, and the last one lets them spring back under it
    const open = 3.5 * (ramp(UP[0] + 0.15, UP[0] + 0.6, t) - ramp(UP[1] - 0.2, CYCLE, t));
    for (const d of [-1, 1]) catches.at((d + 1) / 2, X.table + d * (guideX - 3.5 + open), LANDING - ROW.h / 2 - 1.3, 0);

    // (readers see the new rows once all of them are in, and not before. They are the old ones as soon as the next ones gather)
    version.show(0, t > UP[1] - 0.3 || t < starts[0]! + LANDS ? 'new version' : 'old version');
    version.step(dt, all);
    k.say(
      t < starts[0]! || t > OVER[0]
        ? 'The whole batch goes in with one move. Readers never see half of it.'
        : t < starts[BATCH.indexOf(false)]! + 0.6
          ? 'New rows are staged, then checked against the schema one by one.'
          : 'This row breaks the schema, so it is set aside.',
    );
    batch.x = X.staged + over * STROKE;
    batch.y = platform.position.y + under;
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: X.staged, y: TEETH - 17, z: rowTop + 16, w: 2 * half + 12, h: 30, name: 'Schema gauge', plain: 'Lets a row through only if every cell has the right shape.', exact: 'Schema contracts: added fields must be nullable or have a default' });
  k.tell({ x: X.aside, y: rackY[1] - 10, z: rowTop, w: 108, h: 78, name: 'Set aside', plain: 'Rows that broke the schema are kept here, not lost.', exact: 'Quarantine: such a row still consumes its offset' });
  k.tell({ x: X.table, y: 41, z: rowTop, w: 104, h: 4 * ROW.pitch, name: 'Published table', plain: 'What everybody reads. It changes only when a whole batch goes in.', exact: 'Readers keep the previous committed snapshot' });
  k.tell({ x: X.table + 1, y: 97, z: 32, w: 118, h: 43, name: 'Version', plain: 'Changes once, when all new rows are in.', exact: 'Offsets, rows, views, and checkpoint move in one transaction' });
  k.tell({ x: (BELT.from + BELT.to) / 2, y: LOW, z: BELT.z + BELT.r, w: BELT.to - BELT.from + 17, h: 20, name: 'Belt', plain: 'It never stops. The lift takes hold of it to carry the checked rows over to the table.', exact: 'publish(batch_id): the whole batch, or none of it' });
  k.tell({ x: X.staged, y: 109, z: 32, w: 112, h: 20, name: 'Staged rows', plain: 'New rows are stored here first, where readers cannot see them.', exact: 'stage(batch_id, changes): durable, not yet visible' });
  const batch = k.tell({ x: X.staged, y: 0, z: rowTop, w: 124, h: 14, name: 'Lift', plain: 'Holds the checked rows until the batch is complete.', exact: 'A failed publish leaves the staged input for a retry' });

  let fresh = true;
  return {
    update(f) {
      if (f.calm) {
        clock.at = CYCLE - 0.01;
        draw(f, 0, true);
        return false;
      }
      const round = clock.n;
      const dt = clock.step(f.dt);
      if (clock.n > round) startOver();
      draw(f, dt, fresh);
      fresh = false;
      return true;
    },
    press() {
      clock.press(0);
    },
  };
}

export default { ...SIZE.s, pace: 2.2, begin: 2.8, build } satisfies RigModule;
