/**
 * QueryForge: a query with two joins, run by two plans side by side. One of the joins is drawn, and
 * the counters add up both.
 *
 * On the left every row of one side meets every row of the other: a head swings over a field of
 * pins line by line, sinks the pairs that do not match, and leaves the few others standing. The
 * field stands for all the pairs of the recorded run, so each of its twelve lines adds a twelfth
 * of them, and the counter turns after every second one.
 *
 * On the right the same rows go through a hash table. The 31 rows of the smaller side glide down
 * into the bucket that their key belongs to. Then the rows of the other side are let down on lines,
 * each straight into one bucket; one in every 35 lookups is shown. The matching rows, the same as on
 * the left, stand out, and in the end the lookups rest on the buckets they are in.
 *
 * What drives what: the screw on the left carries the beam, half a turn to a line of pins, and a belt
 * on the beam pulls the head along it. On the right every lookup hangs from a winch drum of its own
 * on one shaft, and the drum turns by as much line as it lets out.
 *
 * Counts: the recorded plans in explain/demo.json (nested_pairs, hash_build_rows, hash_probes).
 * The keys are made up, six of them so that they match; the pairs that match and the bucket each
 * key goes to are worked out from them.
 */
import { circle, rrect, type V2 } from '../build';
import { bearing, LYING, pillow } from '../machine';
import { screwTurn } from '../mechanics';
import { SIZE, clamp, dice, type Frame, glide, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate, Round } from '../shared';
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

/**
 * The lookups that are shown: those of the lines, and between them some that find nothing. The
 * keys that find nothing come in an order that leaves each bucket alone for as long as it can be.
 */
const SHOWN = 23;
const lookups = Array.from({ length: SHOWN }, (_, i) => (i % 2 || !(i / 2 in MATCHED) ? -1 : rows[MATCHED[i / 2]! * 2]!));
lookups.forEach((asked, i) => {
  if (asked >= 0) return;
  const alone = (key: number) => Math.min(...lookups.map((q, n) => (q >= 0 && bucketOf(q) === bucketOf(key) ? Math.abs(n - i) : SHOWN)));
  const next = others.reduce((best, key) => (alone(key) > alone(best) ? key : best));
  lookups[i] = others.splice(others.indexOf(next), 1)[0]!;
});
const lines = lookups.filter((_, i) => i % 2 === 0);
const matches = (line: number, column: number): boolean => lines[line] === rows[column * 2];

// ---------------------------------------------------------------------------------------
// Time, in seconds
// ---------------------------------------------------------------------------------------

/** both sides begin by clearing away what the last round has left: a pin sinks and comes up again, a row goes down */
const CLEAR = 1.05;
const GONE = 0.85;
/** the head: when it sets off, its time for a line, and how long it takes to get up to speed */
const SCAN = 0.95;
const LINE = 0.8;
const GATHER = 0.5;
const SCANNED = SCAN + LINES * LINE + GATHER;
/** then the beam goes up again, and by the time it is there the next round begins */
const CYCLE = SCANNED + 2.35;
/** how long a pin takes to sink */
const SINK = 0.4;
/** the rows of the hash table: from one to the next, and down a lane */
const EVERY_ROW = 0.055;
const GLIDE = 1.15;
const FILL = 1.2;
const FILLED = FILL + (BUILD_ROWS - 1) * EVERY_ROW + GLIDE;
/** the lookups: from one to the next, and a weight's way down, which is as long as its way up */
const EVERY_LOOKUP = 0.28;
const PLUNGE = 1.55;
const LOOK = FILLED - 0.25;
/** how long the counters keep the results */
const KEPT = 0.45;

/** How many lines the head has done. It gets going slowly, and comes to rest as slowly. */
function swung(t: number): number {
  const since = clamp(t - SCAN, 0, SCANNED - SCAN);
  const early = Math.max(0, GATHER - since);
  const late = Math.max(0, GATHER - (SCANNED - SCAN - since));
  return (since - GATHER / 2 + (early * early - late * late) / (2 * GATHER)) / LINE;
}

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
  const digits = new Flips(k, 11, { w: digit.w, h: digit.h, px: 15.5, bevel: 1.2 });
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
  for (let c = 0; c < COLUMNS; c++) s.prism(rrect(7.6, 9), 9, M.white, { at: [pinX(c), 95, PLATE], bevel: 0.8 });
  for (let l = 0; l < LINES; l++) s.prism(rrect(8, 8), 9, M.steelY, { at: [-168.5, pinY(l), PLATE], bevel: 0.8 });
  const pins = k.copies(LINES * COLUMNS, (b) => void b.prism(circle(4, 0, 0, 6), PIN.up, MATTE, { bevel: 0.7 }));

  const rails = [-177, -7] as const;
  const railZ = 31;
  s.rod([rails[1], -86, railZ], [rails[1], 104, railZ], 2.4, M.rod);
  for (const x of rails) s.slab(9, 7, railZ + 4, M.black, { at: [x, -81, 0], r: 1.5 });
  // the screw moves the beam on by two lines with each turn
  const screw = k.part(
    (b) => void b.in({ rot: [Math.PI / 2, 0, 0] }, (q) => {
      q.cyl(2.7, 184, M.ink, { segs: 10, bevel: 0 });
      q.thread(3.9, 2 * LEAD, 184, M.steel, { segs: 12, deep: 1.5 });
    }),
    { at: [rails[0], 104, railZ] },
  );
  const beam = k.part((b) => {
    for (const y of [-4.4, 4.4]) b.rod([rails[0], y, railZ], [rails[1], y, railZ], 1.7, M.rod);
    b.box(13, 15, 13, M.brass, { at: [rails[0], 0, railZ], bevel: 1.2 });
    b.box(12, 17, 12, M.black, { at: [rails[1], 0, railZ], bevel: 1.2 });
    // the belt that pulls the head, over a wheel at each end
    for (const d of [-1, 1]) b.box(rails[1] - rails[0] - 18, 0.9, 4, M.rubber, { at: [(rails[0] + rails[1]) / 2, d * 2.6, railZ + 8.5], bevel: 0 });
    for (const x of [rails[0] + 9, rails[1] - 9]) {
      b.cyl(3, 9, M.black, { at: [x, 0, railZ + 2], segs: 12, bevel: 0 });
      bearing(b, 4.6, 1.8, 2.4, { at: [x, 0, railZ + 10.6], balls: 0 });
    }
  });
  const head = k.part((b) => {
    b.slab(17, 16, 13, M.white, { at: [0, 0, railZ - 5], r: 3, bevel: 1.4 });
    // the roller that presses the pins, and the lens over it
    b.cyl(3.4, 9, M.black, { at: [-4.5, 0, railZ - 7.6], rot: [0, Math.PI / 2, 0], segs: 10, bevel: 0.6 });
    b.lathe([[6, 0], [6, 4], [4, 4], [3.4, 2], [0, 2]], M.turned, { at: [0, 0, railZ + 8], segs: 18, bevel: 0.6 });
    b.cyl(3.2, 0.6, M.ink, { at: [0, 0, railZ + 10], segs: 20, bevel: 0 });
  });
  const parked = 80.5;
  /** from one end of its swing to the other, as far past the first pin as past the last one */
  const swing = [pinX(0) - 5, pinX(COLUMNS - 1) + 5] as const;
  /** when the head stands over each pin; every other line is swung over from the right */
  const met = new Float32Array(LINES * COLUMNS);
  for (let n = 0, t = SCAN; n < met.length; n++) {
    const [l, c] = [Math.floor(n / COLUMNS), n % COLUMNS];
    const share = (pinX(c) - swing[0]) / (swing[1] - swing[0]);
    while (swung(t) < l + Math.acos(1 - 2 * share) / Math.PI) t += 0.002;
    met[l * COLUMNS + (l % 2 ? COLUMNS - 1 - c : c)] = t;
    pins.at(n, pinX(c), pinY(l), PLATE);
  }

  // ------------------------------------------------------------------ the hash table
  const laneX = (bucket: number) => half.right + (bucket - (BUCKETS - 1) / 2) * 20.6;
  const mouth = 68;
  s.slab(half.w, 17, 30, M.black, { at: [half.right, 111.5, 0], r: 3 });
  s.label('hash table', 12, { at: [half.right, 107.3, 30], ink: 'light', align: 'center' });
  s.slab(half.w, 15, 6, M.black, { at: [half.right, mouth + 7.5, 27], r: 2 });
  for (const d of [-1, 1]) s.box(5, 15, 24, M.black, { at: [half.right + d * (half.w / 2 - 2.5), mouth + 7.5, 16], bevel: 0.6 });
  // the shaft of the winches
  const SHAFT = { y: 92, z: 23, r: 9 };
  s.rod([half.right - 84, SHAFT.y, SHAFT.z], [half.right + 84, SHAFT.y, SHAFT.z], 2.4, M.rod, { segs: 12 });
  for (const d of [-1, 1]) pillow(s, half.right + d * 84, SHAFT.y, PLATE, 2.4, SHAFT.z - PLATE, { deep: 6 });
  /** each drum is coupled to it by a clutch with three claws */
  const claws = Array.from({ length: 24 }, (_, i): V2 => {
    const [a, far] = [(i / 24) * Math.PI * 2, i % 8 < 5 ? SHAFT.r + 0.6 : SHAFT.r - 2.6];
    return [far * Math.cos(a), far * Math.sin(a)];
  });
  const winches = k.copies(BUCKETS, (b) => {
    b.cyl(SHAFT.r - 1.4, 11, M.steel, { at: [-5, 0, 0], rot: LYING, segs: 14, bevel: 0 });
    b.prism(claws, 2.4, M.brass, { at: [5, 0, 0], rot: LYING, bevel: 0 });
    b.cyl(SHAFT.r + 0.4, 2, M.gray, { at: [-6.6, 0, 0], rot: LYING, segs: 14, bevel: 0 });
  });
  const floor = -84;
  const wall = 48;
  for (let i = 0; i <= BUCKETS; i++) {
    const x = laneX(i) - 10.3;
    s.slab(2.6, wall, 19, M.steelY, { at: [x, floor + wall / 2, PLATE], r: 0, bevel: 0.5 });
    s.rod([x, floor + wall - 2, 15], [x, mouth + 6, 15], 1.1, M.rod, { segs: 8 });
  }
  for (let i = 0; i < BUCKETS; i++) {
    s.label(String(i), 11, { at: [laneX(i), mouth + 3.8, 33], ink: 'light', align: 'center', weight: 500 });
  }

  const PIECE = { h: 8.4, z: 9, t: 13 };
  /** where each row ends up: its bucket, and how many are in there already */
  const height = Array.from({ length: BUCKETS }, () => 0);
  const seats = rows.map((key) => {
    const bucket = bucketOf(key);
    return { bucket, y: floor + (height[bucket]!++ + 0.5) * (PIECE.h + 0.5) + 0.5, found: lookups.indexOf(key) };
  });
  /** the rows of the table, and after them the lookup of each lane */
  const pieces = k.copies(BUILD_ROWS + BUCKETS, (b) => void b.prism(rrect(14.6, PIECE.h), PIECE.t, MATTE, { at: [0, 0, PIECE.z], bevel: 1 }));
  for (let i = 0; i < BUCKETS; i++) pieces.tint(BUILD_ROWS + i, HUE.gray, 0.9);

  const inside = mouth + 7;
  const wires = k.copies(BUCKETS, (b) => void b.cyl(0.8, 1, M.rod, { bevel: 0, segs: 6 }));
  /** when a lookup sets off, and when it reaches its bucket */
  const asks = (lookup: number) => LOOK + lookup * EVERY_LOOKUP;
  const finds = (lookup: number) => asks(lookup) + PLUNGE;
  /** the lookups of each bucket, and whether the last weight stays there, because a row was found */
  const lanes = height.map((_, bucket) => ({
    asked: lookups.flatMap((key, i) => (bucketOf(key) === bucket ? [i] : [])),
    holds: seats.some((seat) => seat.bucket === bucket && seat.found >= 0),
  }));

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: -86, y: -2, z: 20, w: 160, h: 150, name: 'Every pair', plain: 'Each pin is a pair of rows. The head tries them all, and the red ones match.', exact: `nested loops: ${PAIRS.toLocaleString('en-US')} pairs over both joins of the query` });
  k.tell({ x: half.right, y: SHAFT.y, z: 30, w: half.w, h: 20, name: 'Winches', plain: 'One for each bucket. It lets a lookup down and pulls it up again.', exact: 'bucket = key mod 8, a stand-in for the hash' });
  k.tell({ x: half.right, y: -8, z: 22, w: half.w, h: 152, name: 'Buckets', plain: 'A row can only be in the bucket of its key, so the other seven are left alone.', exact: 'hash join: build the smaller side, probe with the other' });
  k.tell({ x: half.left, y: -102, z: 34, w: half.w, h: 35, name: 'Pairs compared', plain: 'How many pairs of rows the first plan looked at.', exact: 'saved run, reference executor, both joins: nested_pairs' });
  k.tell({ x: half.right, y: -102, z: 34, w: half.w, h: 35, name: 'Rows and probes', plain: 'Rows that were sorted, and lookups that were made.', exact: 'saved run, both joins: hash_build_rows, hash_probes; work, not time' });

  // ------------------------------------------------------------------ playing it
  const round = new Round(CYCLE);
  /** how far each pin gives way to the pointer */
  const dents = Array.from(met, () => new Spring(0, 0, 90));

  /** Shows a number on `n` drums, the first of which is `first`. They turn one after the other. */
  function count(first: number, n: number, value: number): void {
    for (let i = n - 1; i >= 0; i--) {
      digits.show(first + i, String(value % 10), (n - 1 - i) * 0.04);
      value = Math.floor(value / 10);
    }
  }

  function draw(f: Frame, all: boolean): void {
    const t = round.at;

    // ---- every pair
    const lines = swung(t);
    const x = mix(...swing, (1 - Math.cos(lines * Math.PI)) / 2);
    // it steps down while it turns back, a little before and after the end of a line
    const turn = clamp(Math.round(lines), 1, LINES - 1);
    const line = turn - 1 + ramp(turn - 0.27, turn + 0.27, lines);
    const y = mix(parked, pinY(line), ramp(SCAN - 0.45, SCAN + 0.2, t) - glide(t - SCANNED + 0.1, CYCLE - SCANNED + 0.1, 0.5));
    beam.position.y = y;
    screw.rotation.y = -screwTurn(104 - y, 2 * LEAD);
    head.position.set(x, y, 0);
    for (let l = 0; l < LINES; l++) {
      for (let c = 0; c < COLUMNS; c++) {
        const i = l * COLUMNS + c;
        // first the pins go down into the plate as they were left, in a wave, and come back up white
        const wave = (l + c) * 0.02;
        const sunk = ramp(wave, wave + 0.5, t) - ramp(wave + 0.55, wave + CLEAR, t);
        const on = t < wave + 0.52 ? 1 : ramp(met[i]! - 0.05, met[i]! - 0.05 + SINK, t);
        const match = matches(l, c);
        const dent = dents[i]!;
        dent.to = f.pointer.over ? 4 * clamp(1 - Math.hypot(f.pointer.x - pinX(c), f.pointer.y - pinY(l)) / 22) : 0;
        const pressed = match ? 0 : on * (PIN.up - PIN.pressed);
        pins.lift(i, PLATE - mix(pressed + dent.step(f.dt) * (1 - on), PIN.up + 1, sunk));
        pins.tint(i, match ? HUE.red : HUE.gray, match ? on : on * 0.7);
      }
    }

    // ---- through the hash table
    let landed = 0;
    seats.forEach((seat, i) => {
      const from = FILL + i * EVERY_ROW;
      if (t >= from + GLIDE) landed++;
      // first the floor opens, and the rows of the last round go down behind the counter
      const old = t < from;
      const gone = 0.1 + seat.bucket * 0.045;
      const y = old ? seat.y - (wall + 5) * ramp(gone, gone + GONE, t) : mix(inside, seat.y, ramp(from, from + GLIDE, t));
      const found = seat.found < 0 ? CYCLE : finds(seat.found);
      const out = old ? (seat.found < 0 ? 0 : 1 - ramp(0, 0.35, t)) : ramp(found - 0.05, found + 0.45, t);
      pieces.at(i, laneX(seat.bucket), y, out * 5, y < floor - PIECE.h ? 0 : 1);
      if (seat.found >= 0) pieces.tint(i, HUE.red, old ? 1 : ramp(found - 0.05, found + 0.35, t));
    });
    lanes.forEach(({ asked, holds }, b) => {
      const bottom = floor + height[b]! * (PIECE.h + 0.5) + 1;
      // (a product, so that a weight that is asked for again on its way up turns back softly)
      let up = holds ? ramp(0, PLUNGE, t) : 1;
      for (let i = 0; i < asked.length; i++) {
        const back = holds && i === asked.length - 1 ? CYCLE : finds(asked[i]!) + 0.06;
        up *= 1 - ramp(asks(asked[i]!), finds(asked[i]!), t) + ramp(back, back + PLUNGE, t);
      }
      const y = mix(bottom + PIECE.h / 2, inside, up);
      pieces.at(BUILD_ROWS + b, laneX(b), y, 0);
      wires.aim(b, laneX(b), y + PIECE.h / 2 - 1, SHAFT.z - SHAFT.r + 1.4, laneX(b), SHAFT.y, SHAFT.z - SHAFT.r + 1.4);
      winches.pose(b, laneX(b), SHAFT.y, SHAFT.z, y / (SHAFT.r - 1.4), 0, 0);
    });

    // ---- what the counters say
    // (they move on in steps that leave the drums the time to turn, and end with the whole number)
    const linesDone = t < KEPT ? LINES : 2 * Math.floor((lines + 0.12) / 2);
    const inTable = t < KEPT || landed === BUILD_ROWS ? BUILD_ROWS : landed - (landed % 10);
    const asked = t < KEPT ? SHOWN : clamp(Math.floor((t - finds(0)) / EVERY_LOOKUP) + 1, 0, SHOWN);
    const seen = Math.max(0, 5 * Math.floor((asked + 2) / 5) - 2);
    count(0, 6, (PAIRS / LINES) * linesDone);
    count(6, 2, inTable);
    count(8, 3, (PROBES / SHOWN) * seen);
    digits.step(f.dt, all);
    k.say(
      t < KEPT || t > SCANNED - 0.5
        ? 'Both plans find the same rows. The right one looks in fewer places.'
        : t < LOOK + 0.8
          ? 'On the left, every row is held against every row of the other side.'
          : 'On the right, each lookup goes straight to the one bucket it can be in.',
    );
  }

  let fresh = true;
  return {
    update(f) {
      if (f.calm) {
        round.at = CYCLE - 0.001;
        draw(f, true);
        return false;
      }
      round.step(f.dt);
      draw(f, fresh);
      fresh = false;
      return true;
    },
    // a click hurries the run that is under way
    press() {
      round.press(0);
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 5.4, build } satisfies RigModule;
