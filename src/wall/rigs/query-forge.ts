/**
 * QueryForge: one join, run twice.
 *
 * On the left every row of one side meets every row of the other: a head runs over a field of
 * pins line by line, presses down the pairs that do not match, and leaves the few others
 * standing. The field stands for all the pairs of the recorded run, so each of its twelve lines
 * adds a twelfth of them to the counter.
 *
 * On the right the same rows go through a hash table. The 31 rows of the smaller side drop into
 * the bucket that their key belongs to. Then weights on lines go down for the rows of the other
 * side, each straight into one bucket; one in every 35 lookups is shown. The matching rows, the
 * same as on the left, stand out, and in the end the weights rest on the buckets they are in.
 *
 * Counts: the recorded plans in explain/demo.json (nested_pairs, hash_build_rows, hash_probes).
 * The keys are made up, six of them so that they match; the pairs that match and the bucket each
 * key goes to are worked out from them.
 */
import { SIZE, clamp, dice, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M, type Surf } from '../surf';

const PAIRS = 100_644;
const BUILD_ROWS = 31;
const PROBES = 805;

// ---------------------------------------------------------------------------------------
// The join
// ---------------------------------------------------------------------------------------

const BUCKETS = 8;
const bucketOf = (key: number): number => key % BUCKETS;

const roll = dice(19);
const keys = Array.from({ length: 90 }, (_, i) => ({ key: 10 + i, order: roll() }))
  .sort((a, b) => a.order - b.order)
  .map((q) => q.key);
/** the rows of the smaller side, and keys that none of them has */
const rows = keys.slice(0, BUILD_ROWS);
const others = keys.slice(BUILD_ROWS);

/** The pin field has a line for each of these rows, and a column for every second row above. */
const LINES = 12;
const COLUMNS = 15;
/** the lines that have a match, and in which column */
const MATCHED: Readonly<Record<number, number>> = { 1: 9, 3: 4, 4: 12, 7: 7, 9: 1, 10: 10 };
const lines = Array.from({ length: LINES }, (_, i) => (i in MATCHED ? rows[MATCHED[i]! * 2]! : others[i]!));
const matches = (line: number, column: number): boolean => lines[line] === rows[column * 2];

/** the lookups that are shown: those of the lines, and between them some that find nothing */
const SHOWN = 23;
const lookups = Array.from({ length: SHOWN }, (_, i) => (i % 2 ? others[LINES + i]! : lines[i / 2]!));

// ---------------------------------------------------------------------------------------
// Time, in seconds
// ---------------------------------------------------------------------------------------

const LINE = 0.32;
const SCAN = 0.5;
const SCANNED = SCAN + LINES * LINE;
const EVERY_ROW = 0.062;
const FALL = 0.42;
const FILL = SCANNED + 0.35;
const FILLED = FILL + BUILD_ROWS * EVERY_ROW + FALL;
const EVERY_LOOKUP = 0.105;
const PLUNGE = 0.62;
const LOOK = FILLED + 0.25;
const LOOKED = LOOK + SHOWN * EVERY_LOOKUP + PLUNGE;
const DONE = LOOKED + 0.5;
const RESET = DONE + 2.2;
const CYCLE = RESET + 0.9;

/** The pins and rows are matte, so that a red one is as red as any other, wherever the lamp is. */
const MATTE: Surf = { ...M.white, r: 0.92, k: 0 };

function build(k: Kit): Rig {
  const s = k.still;
  const PLATE = 7;
  const half = { w: 176, left: -92, right: 92 };

  // ------------------------------------------------------------------ the two counters
  for (const x of [half.left, half.right]) {
    plate(s, x, 18, half.w, 204, { t: PLATE, screws: false });
    s.slab(half.w, 35, 26, M.black, { at: [x, -102.5, 0], r: 3 });
  }
  // (the drums stand out as little as they can: seen from the side they lean toward the print)
  const digit = { w: 14, h: 21, pitch: 15, y: -102, z: 23.5, front: 34 };
  const digits = new Flips(k, 11, { w: digit.w, h: digit.h, px: 15.5, bevel: 1.2, time: 0.2 });
  let drums = 0;
  /** a number's digits from x on; returns where its unit goes */
  function counter(x: number, n: number, comma: number): number {
    for (let i = 0; i < n; i++) {
      if (i === comma) {
        s.box(4, digit.h, 11, M.black, { at: [x + 2, digit.y, digit.front - 5.5], bevel: 0.6 });
        s.label(',', 17, { at: [x + 2, digit.y - 5.5, digit.front], ink: 'light', align: 'center' });
        x += 5;
      }
      digits.at(drums++, x + digit.pitch / 2, digit.y, digit.z);
      x += digit.pitch;
    }
    return x + 7.5;
  }
  const unit = (x: number, text: string) => s.label(text, 12, { at: [x, digit.y - 4.2, 26], ink: 'light', weight: 600 });
  unit(counter(-161, 6, 3), 'pairs');
  unit(counter(9, 2, -1), 'rows');
  unit(counter(82.5, 3, -1), 'probes');

  // ------------------------------------------------------------------ the pin field
  s.slab(half.w, 17, 30, M.black, { at: [half.left, 111.5, 0], r: 3 });
  s.label('every pair', 12, { at: [half.left, 107.3, 30], ink: 'light', align: 'center' });
  const pinX = (column: number) => -86 + (column - (COLUMNS - 1) / 2) * 10.2;
  const LEAD = 12.5;
  const pinY = (line: number) => 67 - line * LEAD;
  const PIN = { up: 13, pressed: 2 };
  // the two sides of the join, along the top and down the left
  for (let c = 0; c < COLUMNS; c++) s.box(7.6, 9, 9, M.white, { at: [pinX(c), 95, PLATE + 4.5], bevel: 0.8 });
  for (let l = 0; l < LINES; l++) s.box(8, 8, 9, M.steelY, { at: [-168.5, pinY(l), PLATE + 4.5], bevel: 0.8 });
  const pins = k.copies(LINES * COLUMNS, (b) => void b.lathe([[3.7, 0], [3.7, PIN.up], [0, PIN.up]], MATTE, { segs: 11, bevel: 0.7 }));

  const rails = [-177, -7] as const;
  const railZ = 31;
  for (const x of rails) {
    s.rod([x, -86, railZ], [x, 104, railZ], 2, M.rod);
    s.slab(7, 7, railZ + 3, M.black, { at: [x, -82, 0], r: 1.5 });
  }
  const beam = k.part((b) => {
    for (const y of [-3.6, 3.6]) b.rod([rails[0], y, railZ], [rails[1], y, railZ], 1.7, M.rod);
    for (const x of rails) b.slab(8, 17, 12, M.black, { at: [x, 0, railZ - 6], r: 2 });
  });
  const head = k.part((b) => {
    b.slab(17, 16, 13, M.white, { at: [0, 0, railZ - 5], r: 3, bevel: 1.4 });
    // the roller that presses the pins, and the lens over it
    b.cyl(3.4, 9, M.black, { at: [-4.5, 0, railZ - 7.6], rot: [0, Math.PI / 2, 0], segs: 18, bevel: 0.6 });
    b.lathe([[6, 0], [6, 4], [4, 4], [3.4, 2], [0, 2]], M.turned, { at: [0, 0, railZ + 8], segs: 24, bevel: 0.6 });
    b.cyl(3.2, 0.6, M.ink, { at: [0, 0, railZ + 10], segs: 20, bevel: 0 });
  });
  const parked = 80.5;

  // ------------------------------------------------------------------ the hash table
  const laneX = (bucket: number) => half.right + (bucket - (BUCKETS - 1) / 2) * 20.6;
  const mouth = 91;
  s.slab(half.w, 29, 34, M.black, { at: [half.right, mouth + 14.5, 0], r: 3 });
  s.label('hash table', 12, { at: [half.right, 107.3, 34], ink: 'light', align: 'center' });
  const floor = -84;
  const wall = 48;
  for (let i = 0; i <= BUCKETS; i++) {
    const x = laneX(i) - 10.3;
    s.slab(2.6, wall, 19, M.steelY, { at: [x, floor + wall / 2, PLATE], r: 0.8, bevel: 0.5 });
    s.rod([x, floor + wall - 2, 15], [x, mouth + 2, 15], 1.1, M.rod, { segs: 8 });
  }
  for (let i = 0; i < BUCKETS; i++) {
    s.label(String(i), 11, { at: [laneX(i), 94.4, 34], ink: 'light', align: 'center', weight: 500 });
    s.slab(16, 3, 21, M.steel, { at: [laneX(i), mouth - 0.5, 3], r: 1 });
  }

  const PIECE = { h: 8.4, z: 9, t: 13 };
  /** where each row ends up: its bucket, and how many are in there already */
  const height = Array.from({ length: BUCKETS }, () => 0);
  const seats = rows.map((key) => {
    const bucket = bucketOf(key);
    return { key, bucket, y: floor + (height[bucket]!++ + 0.5) * (PIECE.h + 0.5) + 0.5, found: lookups.indexOf(key), lit: 0, out: 0 };
  });
  const pieces = k.copies(BUILD_ROWS, (b) => void b.box(14.6, PIECE.h, PIECE.t, MATTE, { at: [0, 0, PIECE.z + PIECE.t / 2], bevel: 1 }));

  const inside = 106;
  const weights = k.copies(BUCKETS, (b) => {
    // (built with its tip at 0, pointing down)
    b.in({ rot: [Math.PI / 2, 0, 0] }, (q) => void q.lathe([[0, 0], [4.6, -7], [4.6, -13], [2.4, -14], [2.4, -17], [0, -17]], M.steel, { segs: 20, bevel: 0.5 }));
  });
  const wires = k.copies(BUCKETS, (b) => void b.cyl(0.8, 1, M.rod, { bevel: 0, segs: 6 }));
  const plunges = lookups.map((key, i) => ({ bucket: bucketOf(key), start: LOOK + i * EVERY_LOOKUP }));
  const holds = height.map((_, bucket) => seats.some((seat) => seat.bucket === bucket && seat.found >= 0));

  // ------------------------------------------------------------------ playing it
  let clock = 0;
  let rush = false;
  let touch = 0;

  /** Shows a number on `n` drums, the first of which is `first`. */
  function count(first: number, n: number, value: number): void {
    for (let i = n - 1; i >= 0; i--) {
      digits.show(first + i, String(value % 10));
      value = Math.floor(value / 10);
    }
  }

  function draw(f: Frame, all: boolean): void {
    const t = clock;
    const home = ramp(RESET, CYCLE - 0.1, t);

    // ---- every pair
    // most of a line's time goes into the way across, the rest into the step to the next one
    const at = clamp((t - SCAN) / LINE, 0, LINES - 1e-6);
    const line = Math.floor(at);
    const along = clamp((at - line) / 0.88);
    const share = mix(along, along * along * (3 - 2 * along), 0.4);
    const step = line < LINES - 1 ? clamp((at - line - 0.88) / 0.12) : 0;
    const done = (line + share) * COLUMNS;
    const down = ramp(SCAN - 0.25, SCAN, t) - ramp(SCANNED + 0.05, SCANNED + 0.75, t);
    const y = mix(parked, pinY(line) - step * LEAD, down);
    // every other line runs back
    const x = mix(pinX(0) - 5, pinX(COLUMNS - 1) + 5, line % 2 ? 1 - share : share);
    beam.position.y = y;
    head.position.set(x, y, 0);
    // at the end all the pins sink into the plate as they are, and come back up white
    const sunk = ramp(RESET, RESET + 0.4, t) - ramp(RESET + 0.5, CYCLE - 0.1, t);
    const wiped = t > RESET + 0.45;
    touch = ease(touch, f.pointer.over ? 1 : 0, 9, f.dt);
    for (let l = 0; l < LINES; l++) {
      for (let c = 0; c < COLUMNS; c++) {
        const i = l * COLUMNS + c;
        const order = l * COLUMNS + (l % 2 ? COLUMNS - 1 - c : c);
        // (a pin goes down while the head comes over it)
        const on = t < SCAN || wiped ? 0 : clamp((done - order + 0.6) / 1.6);
        const match = matches(l, c);
        const near = touch * clamp(1 - Math.hypot(f.pointer.x - pinX(c), f.pointer.y - pinY(l)) / 22);
        const pressed = match ? 0 : on * (PIN.up - PIN.pressed);
        pins.at(i, pinX(c), pinY(l), PLATE - mix(pressed + near * (1 - on) * 4, PIN.up + 1, sunk));
        pins.tint(i, match ? HUE.red : HUE.gray, match ? on : on * 0.7);
      }
    }
    const linesDone = home > 0 ? 0 : t < SCANNED ? line : LINES;

    // ---- through the hash table
    let landed = 0;
    seats.forEach((seat, i) => {
      const since = t - FILL - i * EVERY_ROW;
      const share = clamp(since / FALL);
      const after = Math.max(0, since - FALL);
      if (since > FALL) landed++;
      const at = mix(inside, seat.y, share * share) + 1.8 * Math.exp(-14 * after) * Math.abs(Math.sin(26 * after));
      const found = seat.found >= 0 && t > plunges[seat.found]!.start + PLUNGE * 0.45;
      const standsOut = found && home === 0;
      seat.lit = all ? Number(found) : ease(seat.lit, Number(found), 40, f.dt);
      seat.out = all ? Number(standsOut) : ease(seat.out, Number(standsOut), 11, f.dt);
      // the floor opens, and the rows go down behind the counter
      const y = at - home * (wall + 5);
      pieces.at(i, laneX(seat.bucket), y, seat.out * 5, y < floor - PIECE.h ? 0 : 1);
      if (seat.found >= 0) pieces.tint(i, HUE.red, seat.lit);
    });
    for (let b = 0; b < BUCKETS; b++) {
      const bottom = floor + height[b]! * (PIECE.h + 0.5) + 1;
      let up = holds[b] ? 1 - ramp(LOOKED, DONE, t) + ramp(RESET, RESET + 0.5, t) : 1;
      for (const p of plunges) {
        const u = (t - p.start) / PLUNGE;
        // (a product, so that a weight that is asked for again on its way up turns back softly)
        if (p.bucket === b && u > 0 && u < 1) up *= Math.cos(u * Math.PI) ** 2;
      }
      const tip = mix(bottom, inside - 8, up);
      weights.at(b, laneX(b), tip, 15);
      wires.aim(b, laneX(b), tip + 16, 15, laneX(b), mouth + 27, 15);
    }

    // ---- what the counters say
    const layers = home > 0 ? 0 : Math.floor(landed / BUCKETS);
    const inTable = home === 0 && landed === BUILD_ROWS ? BUILD_ROWS : layers * BUCKETS;
    // (every third lookup, up to the last one, so that all the drums have time to turn)
    const asked = home > 0 ? 0 : clamp(Math.floor((t - LOOK) / EVERY_LOOKUP), 0, SHOWN);
    const seen = Math.max(0, 3 * Math.floor((asked + 1) / 3) - 1);
    count(0, 6, (PAIRS / LINES) * linesDone);
    count(6, 2, inTable);
    count(8, 3, (PROBES / SHOWN) * seen);
    digits.step(f.dt, all);
  }

  let fresh = true;
  return {
    update(f) {
      if (f.calm) {
        clock = DONE + 0.5;
        draw(f, true);
        return false;
      }
      clock += f.dt * (rush && clock < DONE ? 3 : 1);
      if (clock > DONE) rush = false;
      if (clock >= CYCLE) clock -= CYCLE;
      draw(f, fresh);
      fresh = false;
      return true;
    },
    // a click hurries a run that is under way, or starts the next one
    press() {
      if (clock > DONE) clock = Math.max(clock, RESET);
      else rush = true;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
