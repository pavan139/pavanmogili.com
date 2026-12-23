/**
 * Drift Sentinel: incoming data is compared with a reference, one look after the other.
 *
 * The gray plate is the reference, and the white pistons in front of it are the latest batch of
 * data. The slide shows the mean of the batch. When it stands outside the wide band for three
 * looks in a row, the signal goes up: an alert is open. It stays open until the mean is back
 * inside the narrow band, and then the monitor cools down before it counts again.
 *
 * Each batch is drawn by repeatable dice from a normal distribution whose mean moves away and
 * comes back. The heights of the pistons, the place of the slide, the count of looks and the
 * state of the alert are all worked out from those readings.
 */
import { rrect, type V2 } from '../build';
import { SIZE, Spring, clamp, dice, ease, mix, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, lamps } from '../shared';
import { HUE, M } from '../surf';

/** the pistons, from left to right, and where they come out of the console */
const COLUMNS = 25;
const PITCH = 10;
const FIRST = -166;
const GROUND = -62;

/** The reference: its middle and spread in px along the console, and its height there. */
const MIDDLE = -94;
const SPREAD = 27;
const PEAK = 116;
/** readings in a batch */
const BATCH = 1200;
/** the bands around the reference: outside the wide one an alert may open, inside the narrow one it closes */
const WIDE = 34;
const NARROW = 17;
/** looks in a row that open an alert, and looks after it that are not counted */
const IN_A_ROW = 3;
const COOLDOWN = 2;

/** How far the mean of the data has moved at each look. */
const DRIFT = [0, 23, 48, 67, 80, 54, 25, 2];
/**
 * Seconds of a look: the new batch passes through the pistons as a wave, from each to the next one,
 * the slide sets off after it, and once it has arrived the result is known.
 */
const LOOK = 1.6;
const EACH = 0.025;
const FOLLOW = 0.35;
const READ = 1.25;
/** how much longer the look lasts that opens the alert */
const STAY = 3;

const pistonX = (i: number): number => FIRST + i * PITCH;
const bell = (x: number): number => PEAK * Math.exp(-((x - MIDDLE) ** 2) / (2 * SPREAD ** 2));

interface Batch {
  /**
   * height of every piston (one that has nothing to show stands just clear of the console), and the
   * mean of the readings in px from the middle of the reference
   */
  heights: Float32Array;
  mean: number;
}

function batchOf(seed: number, drift: number): Batch {
  const roll = dice(seed);
  const heights = new Float32Array(COLUMNS);
  // so that a batch without drift is as high as the reference
  const each = (PEAK * SPREAD * Math.sqrt(2 * Math.PI)) / (BATCH * PITCH);
  let sum = 0;
  for (let n = 0; n < BATCH; n++) {
    // (the Box-Muller transform makes a normal reading of two even ones)
    const reading = drift + SPREAD * Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(2 * Math.PI * roll());
    sum += reading;
    const i = Math.round((MIDDLE + reading - FIRST) / PITCH);
    if (i >= 0 && i < COLUMNS) heights[i]! += each;
  }
  return { heights: heights.map((h) => Math.max(2, h)), mean: sum / BATCH };
}

function build(k: Kit): Rig {
  const s = k.still;
  const plate = 6;
  const left = -k.w / 2;

  // ------------------------------------------------------------------ the console and the reference
  s.prism(rrect(k.w, k.h, 6), plate, M.graphite, { bevel: 1.2 });
  const curve: V2[] = [[left + 6, GROUND - 6]];
  for (let x = left + 6; x <= MIDDLE + 86; x += 4) curve.push([x, GROUND + bell(x)]);
  curve.push([MIDDLE + 86, GROUND - 6]);
  s.prism(curve.reverse(), 6, M.gray, { at: [0, 0, plate], bevel: 1 });
  // (beside it, on the plate: the pistons would stand in front of anything printed on it)
  s.label('reference', 11.5, { at: [left + 12, 64, plate], ink: 'light' });

  const face = 30;
  const consoleR = 90;
  s.prism(rrect(consoleR - left - 4, 50, 4), face, M.black, { at: [(consoleR + left + 4) / 2, GROUND - 25, 0], bevel: 1.4 });
  // the scale: what the place of the mean decides
  const scale = { x0: left + 9, x1: 28, y: -96, h: 25 };
  s.prism(rrect(scale.x1 - scale.x0, scale.h, 2), 2, M.white, { at: [(scale.x0 + scale.x1) / 2, scale.y, face], bevel: 0.6 });
  const mark = (from: number, to: number, c: number) => s.box(to - from, 7, 0.6, { c, r: 0.7, m: 0 }, { at: [(from + to) / 2, scale.y + 6.5, face + 2.2], bevel: 0 });
  mark(MIDDLE - WIDE, MIDDLE - NARROW, HUE.gray);
  mark(MIDDLE + NARROW, MIDDLE + WIDE, HUE.gray);
  mark(MIDDLE - NARROW, MIDDLE + NARROW, HUE.ink);
  for (let x = scale.x0 + 6; x < scale.x1 - 3; x += 5) if (Math.abs(x - MIDDLE) > WIDE + 2) mark(x - 0.45, x + 0.45, HUE.ink);
  s.label('closes', 10, { at: [MIDDLE, scale.y - 8.5, face + 2], align: 'center' });
  s.label('opens', 10, { at: [MIDDLE - WIDE, scale.y - 8.5, face + 2], align: 'right' });
  s.label('opens', 10, { at: [MIDDLE + WIDE, scale.y - 8.5, face + 2] });
  s.label('looks', 10, { at: [60, scale.y - 10.5, face], ink: 'light', align: 'center' });

  // the rails of the slide
  const rails = [104, GROUND - 9] as const;
  for (const y of rails) {
    s.rod([left + 8, y, face + 5], [consoleR - 4, y, face + 5], 2, M.rod);
    for (const x of [left + 8, consoleR - 4]) s.cyl(3.2, y > 0 ? face + 8 - plate : 9, M.black, { at: [x, y, y > 0 ? plate : face], segs: 12 });
  }

  // ------------------------------------------------------------------ the signal
  const post = 105;
  const armY = 82;
  const leverY = -34;
  s.cyl(4.5, 172, M.rod, { at: [post, -76, plate + 8], rot: [-Math.PI / 2, 0, 0], segs: 20 });
  s.box(26, 8, 20, M.black, { at: [post, -76, plate + 10], bevel: 1.2 });
  s.ball(6, M.turned, { at: [post, 102, plate + 8], segs: 20 });
  for (const y of [armY, leverY]) {
    s.box(15, 15, 18, M.black, { at: [post, y, plate + 9], bevel: 1.4 });
    s.cyl(2.6, 12, M.turned, { at: [post, y, plate + 18], segs: 12 });
  }
  const CRANK = 13;
  const arm = k.part((b) => {
    b.prism(rrect(CRANK + 16, 12, 5, 1 - CRANK / 2), 5, M.black, { bevel: 1 });
    b.prism(rrect(57, 17, 1.6, 33.5), 4, M.red, { at: [0, 0, 1], bevel: 1 });
    b.box(9, 17.2, 0.8, M.white, { at: [46, 0, 5.2], bevel: 0.2 });
    b.cyl(2, 3, M.turned, { at: [-CRANK, 0, 5], segs: 10 });
    b.screw(0, 0, 5, 3.4, M.steel);
  }, { at: [post, armY, plate + 20] });
  const lever = k.part((b) => {
    b.prism(rrect(CRANK + 46, 6, 2.8, 16), 5, M.steel, { bevel: 0.9 });
    b.cyl(10, 9, M.turned, { at: [38, 0, -2], segs: 32, bevel: 1.2 });
    b.cyl(2, 3, M.turned, { at: [-CRANK, 0, 5], segs: 10 });
    b.screw(0, 0, 5, 3, M.steel);
  }, { at: [post, leverY, plate + 20] });
  const link = k.copies(1, (b) => void b.cyl(1.4, 1, M.rod, { bevel: 0, segs: 8 }));

  const sign = new Flips(k, 1, { w: 68, h: 19, px: 11.5 });
  const signAt = [133, -98] as const;
  sign.at(0, signAt[0], signAt[1], plate + 14);
  for (const d of [-1, 1]) s.box(3, 13, 18, M.steel, { at: [signAt[0] + d * 36, signAt[1], plate + 9], bevel: 0.8 });

  // ------------------------------------------------------------------ what the looks move
  const pistonZ = plate + 14;
  const pistons = k.copies(COLUMNS, (b) => {
    b.lathe([[4.4, -10], [4.4, 7], [3.6, 9], [2, 10], [0, 10.2]], M.white, { rot: [-Math.PI / 2, 0, 0], segs: 18, bevel: 0.3 });
  });
  const slide = k.part((b) => {
    const z = face + 5;
    b.box(4.4, rails[0] - rails[1], 2, M.steelY, { at: [0, (rails[0] + rails[1]) / 2, z + 3], bevel: 0.5 });
    b.box(1.4, rails[0] - rails[1], 0.6, M.ink, { at: [0, (rails[0] + rails[1]) / 2, z + 4.2], bevel: 0 });
    b.box(36, 15, 13, M.white, { at: [0, rails[0], z + 1], bevel: 1.4 });
    b.label('mean', 10.5, { at: [0, rails[0] - 3.6, z + 7.5], align: 'center' });
    b.prism([[-7, 6], [-7, -4], [0, -12], [7, -4], [7, 6]], 8, M.white, { at: [0, rails[1], z - 2], bevel: 1 });
  });
  const looks = lamps(k, IN_A_ROW, 5.2);
  for (let i = 0; i < IN_A_ROW; i++) looks.at(i, 60 + (i - 1) * 17, scale.y + 6.5, face);

  // ------------------------------------------------------------------ the monitor
  let look = 0;
  let clock = READ;
  let batch = batchOf(100, DRIFT[0]!);
  /** the wave runs the way the data moved */
  let rightward = true;
  let streak = 0;
  let open = false;
  let cooling = 0;
  /** a click moves the data somewhere else for a few looks */
  let pushed = 0;
  let pushedTo = 0;
  let settled = false;
  let first = true;
  const high = Array.from(batch.heights, (h) => new Spring(h, h, 70));
  const mean = new Spring(batch.mean);
  const lifted = new Spring(0);
  const lit = new Float32Array(IN_A_ROW);
  const signal = new Spring(0, 0, 40);

  /** The mean is known: count the look, and open or close the alert. */
  function judge(): void {
    const off = Math.abs(batch.mean);
    if (open) {
      if (off < NARROW) {
        open = false;
        streak = 0;
        cooling = COOLDOWN;
      }
    } else if (cooling > 0) cooling--;
    else {
      streak = off > WIDE ? streak + 1 : 0;
      open = streak >= IN_A_ROW;
    }
  }
  function next(): void {
    look++;
    if (pushed > 0) pushed--;
    const was = batch.mean;
    batch = batchOf(100 + look, pushed > 0 ? pushedTo : DRIFT[look % DRIFT.length]!);
    rightward = batch.mean > was;
  }
  /** The monitor moves on by dt seconds. */
  function run(dt: number): void {
    const before = clock;
    clock += dt;
    if (before < READ && clock >= READ) judge();
    const last = LOOK + (open && streak === IN_A_ROW ? STAY : 0);
    if (clock < last) return;
    if (open) streak = IN_A_ROW + 1;
    clock -= last;
    next();
  }

  function draw(f: Frame, all: boolean): void {
    for (let i = 0; i < COLUMNS; i++) {
      const h = high[i]!;
      if (all || clock > (rightward ? i : COLUMNS - 1 - i) * EACH) h.to = batch.heights[i]!;
      const tall = 14 + (all ? h.set(h.to).x : h.step(f.dt));
      pistons.at(i, pistonX(i), GROUND - 14 + tall / 2, pistonZ);
      pistons.stretch(i, 0, tall - 20.2);
    }
    if (all || clock > FOLLOW) mean.to = batch.mean;
    const slideX = MIDDLE + (all ? mean.set(mean.to).x : mean.step(f.dt));
    lifted.to = f.pointer.over && Math.abs(f.pointer.x - slideX) < 18 && Math.abs(f.pointer.y - rails[0]) < 12 ? 5 : 0;
    slide.position.set(slideX, 0, all ? lifted.set(lifted.to).x : lifted.step(f.dt));
    for (let i = 0; i < IN_A_ROW; i++) {
      const to = streak > i ? 1 : 0;
      looks.glow(i, (lit[i] = all ? to : ease(lit[i]!, to, 7, f.dt)));
    }

    signal.to = open ? 1 : 0;
    const up = all || signal.still ? signal.set(signal.to).x : signal.step(f.dt);
    const arm1 = (arm.rotation.z = mix(-1.1, 0, up));
    const lever1 = (lever.rotation.z = mix(-0.46, 0.46, up));
    const z = plate + 26;
    link.aim(0, post - CRANK * Math.cos(lever1), leverY - CRANK * Math.sin(lever1), z, post - CRANK * Math.cos(arm1), armY - CRANK * Math.sin(arm1), z);
    sign.show(0, open ? 'alert open' : cooling > 0 ? 'cooldown' : 'no alert').step(f.dt, all);
  }

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the shift has lasted for three looks, and the alert has just opened
        while (!open || clock < READ + 1) run(0.05);
        draw(f, true);
        return false;
      }
      settled = false;
      run(f.dt);
      draw(f, first);
      first = false;
      return true;
    },
    press(x, y) {
      settled = false;
      // the data moves to where the click was, and the next look starts
      if (y > GROUND && x < consoleR) {
        pushedTo = clamp(x - MIDDLE, -40, 110);
        pushed = IN_A_ROW + 3;
      }
      clock = Math.max(clock, LOOK + (open && streak === IN_A_ROW ? STAY : 0) - 0.05);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
