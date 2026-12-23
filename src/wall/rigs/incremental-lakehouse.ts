/**
 * Incremental lakehouse: a batch of rows is checked, staged, and published in one move.
 *
 * A row is a bar whose cells stand out of it, in a shape for each type of column. The rows come
 * down one by one and pass through a gauge, whose gaps are cut to the schema. In one row the
 * middle cell is of the wrong type: it does not fit through, and the row is pushed aside. The
 * others gather on a carriage. When the batch is complete a ram moves the carriage over in a
 * single stroke, the lock closes on all of its rows at once, and the drum over the table turns
 * from the old version to the new one. Until then the table is as it was.
 *
 * It shows how publishing works in the README, not the data of a recorded run.
 */
import { circle, slot, type Builder } from '../build';
import { SIZE, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Round, plate } from '../shared';
import { M, type Surf } from '../surf';

/** The batch, in the order it arrives: does the row fit the schema? */
const BATCH = [true, true, false, true, true] as const;
const GOOD = BATCH.filter(Boolean).length;
/** rows that were there before: in the table, and set aside */
const PUBLISHED = 3;
const ASIDE = 2;

const ROW = { w: 100, h: 18, pitch: 21, z: 9, t: 10 };
const rowTop = ROW.z + ROW.t;
/** the cells of a row, from its middle: a text, a number, and one of a fixed set of words */
const CELL = { h: 12, t: 6, text: { x: -27, w: 36 }, number: { x: 8, w: 12 }, choice: { x: 34, w: 13 }, wrong: 27 };

/** middles of the three columns */
const X = { aside: -121, staged: -9, table: 116 };
const STROKE = X.table - X.staged;
/** y of a row: in the hood, on the gauge, and the lowest one on the carriage */
const Y = { hood: 110, gauge: 87, floor: -75 };
const TEETH = Y.gauge - CELL.h / 2;

/** Seconds from one row to the next. One that does not fit takes two of these beats. */
const BEAT = 1.3;
/** Seconds after a row set off: it was on the gauge and goes on, and it lies on the carriage. */
const FITS = 0.75;
const DOWN = FITS + 1.3;
/** or the pusher moves it aside, and is back */
const ASIDE_AT = [0.95, 1.95, 2.9] as const;
/** when each row starts, and when the batch is complete */
const starts: number[] = [];
let sum = 0.3;
for (const fits of BATCH) {
  starts.push(sum);
  sum += fits ? BEAT : 2 * BEAT;
}
const COMPLETE = sum - BEAT + DOWN;
const PUBLISH = COMPLETE + 0.05;
const LOCKED = PUBLISH + 1.6;
/** from here on all is at rest, until the carriage goes back and the rows make room for new ones */
const SETTLED = LOCKED + 1.1;
const RESET = SETTLED + 2.2;
const ROOM = RESET + 1.1;
const CYCLE = ROOM + 1.7;

/** The cells are matte, so that a dark one stays dark, and the red one red, wherever the lamp is. */
const matte = (surf: Surf): Surf => ({ ...surf, r: 0.92, k: 0 });
const DARK = matte(M.ink);
const RED = matte(M.red);

/** where a row lies on the carriage, counted from the bottom */
const layer = (n: number): number => Y.floor + n * ROW.pitch;
/** the topmost row in the table, and from where on up a row is behind the header */
const topmost = GOOD + PUBLISHED - 1;
const behind = layer(topmost + 1);

function cells(b: Builder, middle: 'number' | 'wrong'): void {
  const z = rowTop;
  const long = (x: number, w: number) => slot(x - (w - CELL.h) / 2, 0, x + (w - CELL.h) / 2, 0, CELL.h, 8);
  b.prism(long(CELL.text.x, CELL.text.w), CELL.t, DARK, { at: [0, 0, z], bevel: 0.8 });
  if (middle === 'number') b.prism(circle(CELL.number.w / 2, CELL.number.x, 0, 20), CELL.t, DARK, { at: [0, 0, z], bevel: 0.8 });
  else b.prism(long(CELL.number.x, CELL.wrong), CELL.t, RED, { at: [0, 0, z], bevel: 0.8 });
  b.slab(CELL.choice.w, CELL.h, CELL.t, DARK, { at: [CELL.choice.x, 0, z], r: 1, bevel: 0.8 });
}

function build(k: Kit): Rig {
  const s = k.still;
  const PLATE = 6;

  // ------------------------------------------------------------------ the two sides
  plate(s, -64, 0, 232, 240, { t: PLATE, screws: false });
  plate(s, 121, 0, 118, 240, { t: PLATE, screws: false });
  // the places of the batch: before the move, and after it
  for (const x of [X.staged, X.table]) for (let n = 0; n < GOOD; n++) s.slab(ROW.w, ROW.h, 1, DARK, { at: [x, layer(n), PLATE], r: 2, bevel: 0.4 });
  // the way across, for the carriage
  for (const y of [-26, -64]) s.box(236, 5, 2.4, M.steel, { at: [55, y, PLATE + 1.2], bevel: 0.6 });

  // the hood the rows come out of
  s.slab(114, 20, 30, M.black, { at: [X.staged, 110, 0], r: 3 });
  s.label('new rows', 11.5, { at: [X.staged, 106, 30], ink: 'light', align: 'center' });

  // the gauge: teeth that leave a gap for each cell, under a bridge
  const gaps = [CELL.text, CELL.number, CELL.choice].map((c) => [c.x - c.w / 2 - 2, c.x + c.w / 2 + 2] as const);
  const half = ROW.w / 2 + 5;
  const teeth = [-half, ...gaps.flat(), half];
  for (let i = 0; i < teeth.length; i += 2) {
    const [a, b] = [teeth[i]!, teeth[i + 1]!];
    s.slab(b - a, 30, 11, M.steelY, { at: [X.staged + (a + b) / 2, TEETH - 15, rowTop + 1], r: 1.2, bevel: 0.7 });
  }
  s.slab(2 * half + 8, 16, 9, M.white, { at: [X.staged, TEETH - 20, rowTop + 9], r: 2 });
  s.label('schema', 11.5, { at: [X.staged, TEETH - 24, rowTop + 18], align: 'center' });
  for (const d of [-1, 1]) s.slab(7, 26, rowTop + 9, M.black, { at: [X.staged + d * (half + 3.5), TEETH - 17, 0], r: 1.5 });
  // the slot the pusher runs in
  s.box(X.staged - X.aside, 4, 0.8, M.ink, { at: [(X.staged + X.aside) / 2 + ROW.w / 2, Y.gauge, PLATE + 0.4], bevel: 0 });

  // the rack for rows that were set aside
  const rackY = [Y.gauge, Y.gauge - ROW.pitch, Y.gauge - 2 * ROW.pitch, Y.gauge - 3 * ROW.pitch] as const;
  for (const d of [-1, 1]) s.slab(4, 56, 16, M.steelY, { at: [X.aside + d * (ROW.w / 2 + 3.4), rackY[1] - 18, PLATE], r: 1 });
  s.slab(4, 22, 16, M.steelY, { at: [X.aside - ROW.w / 2 - 3.4, Y.gauge, PLATE], r: 1 });
  s.slab(110, 21, 28, M.black, { at: [X.aside, rackY[3], 0], r: 3 });
  s.label('set aside', 11.5, { at: [X.aside, rackY[3] - 4, 28], ink: 'light', align: 'center' });

  // the ram
  const ram = { y: Y.floor + 1.5 * ROW.pitch, z: 21, x0: -172, x1: -81 };
  s.in({ at: [ram.x0, ram.y, ram.z], rot: [0, Math.PI / 2, 0] }, (b) => {
    b.lathe([[17, 6], [17, ram.x1 - ram.x0 - 6]], M.steel, { segs: 40, bevel: 0 });
    for (const z of [0, ram.x1 - ram.x0 - 9]) b.lathe([[13, z], [19, z], [19, z + 9], [13, z + 9]], M.black, { segs: 40, bevel: 1 });
    b.lathe([[14, ram.x1 - ram.x0], [9.5, ram.x1 - ram.x0], [9.5, ram.x1 - ram.x0 + 4], [8, ram.x1 - ram.x0 + 4]], M.turned, { segs: 32, bevel: 0.6 });
  });
  for (const x of [ram.x0 + 24, ram.x1 - 26]) {
    s.slab(9, 54, 12, M.black, { at: [x, ram.y, PLATE - 1], r: 2 });
    for (const d of [-1, 1]) s.screw(x, ram.y + d * 23, PLATE + 11, 2.4, M.steel);
  }

  // the table: a post the rows plug into, and a header they move up behind
  const post = X.table + ROW.w / 2 + 3;
  s.slab(12, 164, 24, M.black, { at: [post + 3, -20, PLATE], r: 2 });
  s.slab(3.4, 62, 16, M.steelY, { at: [X.table - ROW.w / 2 - 3.4, 29, PLATE], r: 1 });
  s.slab(118, 58, 27, M.black, { at: [121, 91, 0], r: 4 });
  s.label('readers see', 11.5, { at: [121, 104, 27], ink: 'light', align: 'center', weight: 500 });
  for (const d of [-1, 1]) s.slab(4, 24, 40, M.steelY, { at: [121 + d * 52, 81, 0], r: 1 });

  // the base both sides stand on
  s.slab(360, 19, 21, M.black, { at: [0, -110, 0], r: 3 });
  const names = [['publish', X.aside], ['staged', X.staged], ['published', X.table]] as const;
  for (const [name, x] of names) s.label(name, 11.5, { at: [x, -114, 21], ink: 'light', align: 'center' });

  // ------------------------------------------------------------------ the moving parts
  const body = (b: Builder) => {
    b.slab(ROW.w, ROW.h, ROW.t, M.white, { at: [0, 0, ROW.z], r: 2, bevel: 1 });
    // the tongue that plugs into the post
    b.box(8, 9, 3, M.steel, { at: [ROW.w / 2 + 1, 0, ROW.z + ROW.t / 2], bevel: 0.4 });
  };
  const rows = k.copies(GOOD + PUBLISHED, (b) => {
    body(b);
    cells(b, 'number');
  });
  const wrong = k.copies(1 + ASIDE, (b) => {
    body(b);
    cells(b, 'wrong');
  });
  const pusher = k.part((b) => {
    b.slab(5, 15, 15, M.steelY, { at: [0, 0, ROW.z], r: 1.2 });
    b.box(9, 3, 5, M.steel, { at: [2, 0, PLATE + 2], bevel: 0.4 });
  });

  const wall = -ROW.w / 2 - 4.5;
  const stack = GOOD * ROW.pitch;
  const carriage = k.part((b) => {
    b.slab(6, stack + 14, 19, M.steelY, { at: [X.staged + wall, Y.floor - 11 + stack / 2, ROW.z], r: 1.5 });
    b.slab(ROW.w + 7, 6, 15, M.steel, { at: [X.staged - 1, Y.floor - ROW.h / 2 - 4.4, ROW.z], r: 1.5 });
    b.slab(12, 24, 22, M.black, { at: [X.staged + wall - 5, ram.y, ROW.z], r: 2 });
    b.rod([X.staged + wall - 8, ram.y, ram.z], [X.staged + wall - 8 - STROKE / 2 - 14, ram.y, ram.z], 5, M.rod);
  });
  /** the middle stage of the ram goes half as far */
  const stage = k.part((b) => {
    b.in({ at: [ram.x1 + 6, ram.y, ram.z], rot: [0, -Math.PI / 2, 0] }, (q) => q.lathe([[5.4, 0], [8, 0], [8, STROKE / 2 + 12]], M.steel, { segs: 28, bevel: 0.6 }));
  });
  const lock = k.part((b) => {
    const x = X.table + ROW.w / 2 - 3;
    b.slab(8, stack + 1, 5, M.steelY, { at: [x, Y.floor + ((GOOD - 1) * ROW.pitch) / 2, rowTop + 1.5], r: 1.5 });
    for (let n = 0; n < GOOD; n++) b.screw(x, layer(n), rowTop + 6.5, 1.8, M.black);
  });
  const version = new Flips(k, 1, { w: 98, h: 22, px: 14 });
  version.at(0, 121, 81, 30);

  // ------------------------------------------------------------------ playing it
  const clock = new Round(CYCLE);
  /** which copies are the rows of the batch, from the bottom up, and those published before */
  const inTable = Array.from({ length: GOOD + PUBLISHED }, (_, i) => i);
  /** which copies are the row that breaks the schema, and those set aside before */
  const inRack = Array.from({ length: 1 + ASIDE }, (_, i) => i);
  /** how far each row stands out under the pointer: first those that fit, then the others */
  const out = Array.from({ length: inTable.length + inRack.length }, () => new Spring(0));

  /** Every row stays where it is, and those that went out of sight come in again as new ones. */
  function startOver(): void {
    for (let i = 0; i < PUBLISHED; i++) inTable.push(inTable.shift()!);
    inRack.unshift(inRack.pop()!);
  }

  /** A row that has come to rest, and is not locked, stands out a little under the pointer. */
  function touch(f: Frame, row: number, x: number, y: number, free: boolean): number {
    const over = free && f.pointer.over && Math.abs(f.pointer.x - x) < ROW.w / 2 && Math.abs(f.pointer.y - y) < ROW.h / 2;
    const lift = out[row]!;
    lift.to = over ? 5 : 0;
    return f.calm ? lift.set(lift.to).x : lift.step(f.dt);
  }

  /**
   * When the lock is open, everything makes room for the next batch: in the table the rows move up
   * behind the header, and in the rack down behind its front. This is how far (0 to 1) the row has
   * come that sets off after so many others.
   */
  const room = (after: number, t: number) => ramp(ROOM + after * 0.05, ROOM + after * 0.05 + 1.3, t);

  function draw(f: Frame, dt: number, all: boolean): void {
    const t = clock.at;
    const go = ramp(PUBLISH, LOCKED, t);
    const back = ramp(RESET, RESET + 1.4, t);

    // Rows that nobody can see, in the hood, behind the header or in the front of the rack, wait far
    // behind the wall: whatever is moved from there to here is not heard
    let n = 0;
    BATCH.forEach((fits, i) => {
      const since = t - starts[i]!;
      const checked = mix(Y.hood, Y.gauge, ramp(0, 0.7, since));
      if (fits) {
        const row = inTable[n]!;
        const x = X.staged + go * STROKE;
        const y = mix(checked, layer(n), ramp(FITS, DOWN, since)) + room(topmost - n, t) * stack;
        const z = touch(f, row, x, y, since > DOWN && t < PUBLISH);
        rows.at(row, x, y, since > 0 && (go < 1 || y < behind) ? z : -900);
        n++;
      } else {
        const row = inRack[0]!;
        const aside = ramp(ASIDE_AT[0], ASIDE_AT[1], since);
        const y = checked - room(ASIDE, t) * ROW.pitch;
        const z = touch(f, rows.max + row, X.aside, y, aside === 1 && t < RESET);
        wrong.at(row, mix(X.staged, X.aside, aside), y, since > 0 && y > rackY[3] ? z : -900);
        const home = ramp(ASIDE_AT[1] - 0.05, ASIDE_AT[2], since);
        pusher.position.set(mix(X.staged, X.aside, aside - home) + ROW.w / 2 + 8, Y.gauge, 0);
      }
    });
    for (let i = 0; i < PUBLISHED; i++) {
      const row = inTable[GOOD + i]!;
      const y = layer(GOOD + i) + room(topmost - GOOD - i, t) * stack;
      const z = touch(f, row, X.table, y, t < RESET);
      rows.at(row, X.table, y, y < behind ? z : -900);
    }
    for (let i = 1; i <= ASIDE; i++) {
      const row = inRack[i]!;
      const y = rackY[i]! - room(ASIDE - i, t) * ROW.pitch;
      const z = touch(f, rows.max + row, X.aside, y, t < RESET);
      wrong.at(row, X.aside, y, y > rackY[3] ? z : -900);
    }

    carriage.position.x = (go - back) * STROKE;
    stage.position.x = carriage.position.x / 2;
    lock.position.x = 10 - 10 * ramp(LOCKED - 0.05, LOCKED + 0.55, t) * ramp(ROOM + 0.1, ROOM - 0.5, t);
    // (readers see the new rows once they are locked, and not before)
    version.show(0, t > LOCKED + 0.45 && t < ROOM + 0.2 ? 'new version' : 'old version');
    version.step(dt, all);
  }

  let fresh = true;
  return {
    update(f) {
      if (f.calm) {
        clock.at = SETTLED;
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
      // (while all is at rest there is nothing to hurry, and so the next batch comes at once)
      if (clock.at > SETTLED && clock.at < RESET) clock.at = RESET;
      else clock.press(starts[0]!);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
