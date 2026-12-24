/**
 * Drift Sentinel: incoming data is compared with a reference, one look after the other.
 *
 * A chart recorder. The strip runs to the left, and the pen stands as far from the middle as the
 * mean of the latest batch has moved from the reference. Every look leaves a dot, a red one if it is
 * outside the wide band. Three red ones in a row open an alert. It stays open until the mean is back
 * inside the narrow band, and then the monitor cools down before it counts again.
 *
 * What drives what. A motor turns the roller that pulls the strip, and the pins of the roller run in
 * the holes along the edges. Another motor turns the screw that carries the pen. Each look outside
 * the band lets air into the cylinder, whose pawl pushes the ratchet wheel on by one tooth; a second
 * pawl holds it there. The third tooth brings the cam on the wheel under the push rod, and the rod
 * raises the signal arm. A look inside lifts the second pawl, and a spring takes the wheel back to 0.
 *
 * Each batch is drawn by repeatable dice from a normal distribution whose mean moves away and comes
 * back. The place of the pen, the count and the state of the alert are worked out from it.
 */
import { rrect } from '../build';
import { carriage, cylinder, link, motor, pillow, pivot, rail, strokes } from '../machine';
import { angleTo, Cam, pawlDrop, ratchetOutline, screwTurn, TAU, type V2 } from '../mechanics';
import { clamp, dice, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/** readings in a batch, and their spread in px on the strip */
const BATCH = 1200;
const SPREAD = 23;
/** the bands around the reference: outside the wide one an alert may open, inside the narrow one it closes */
const WIDE = 29;
const NARROW = 14.5;
/** looks in a row that open an alert, and looks after it that are not counted */
const IN_A_ROW = 3;
const COOLDOWN = 2;
/** How far the mean of the data has moved at each look. (The pen stands clear of the words on the scale.) */
const DRIFT = [4, 18, 39, 59, 67, 40, 21, 4];

/** Seconds of a look: the pen sets off, it has arrived and leaves its dot, and what follows from that is done. */
const LOOK = 2.2;
const READ = 0.95;
const PUSH = 0.6;

// ------------------------------------------------------------------ the strip and the pen
const STRIP = { x0: -161, x1: 24, y: 19, half: 84, z: 24 };
const PACE = 10;
const PEN = 4;
/** the pen's line is made of straight pieces of this length */
const PIECE = 2.5;
const PIECES = 68;
/** as many dots as fit on the strip */
const MARKS = 12;
const HOLES = 12;
/** a hole comes up onto the table here */
const IN = STRIP.x1 - 1;
/** the roller that pulls the strip lies across its end; it has a pin for every hole, four of them round each rim */
const PINS = 4;
const ROLL = { x: STRIP.x0 + 2, r: (PINS * HOLES) / TAU, z: STRIP.z + (PINS * HOLES) / TAU + 0.8 };
const RAIL = 81;
const SCREW = 93;
const LEAD = 24;

// ------------------------------------------------------------------ the counter: a ratchet wheel with a cam
const WHEEL = { x: 138, y: -60, r: 39, deep: 5, teeth: 8, z: 11 };
const TOOTH = TAU / WHEEL.teeth;
/** the wheel is put up so that the foot of a tooth stands here (as an angle), and at every tooth from there */
const SEAT = 0.32;
/** the number that counts is read here, at the lower right, where the plate has room for a mark */
const READOUT = -TAU / 8;
/** both pawls are this long */
const PAWL = 30;
const PUSHER = { from: SEAT - 3 * TOOTH, y: WHEEL.y - 42 };
const HOLD = { at: SEAT + 3 * TOOTH, pivot: [WHEEL.x + (WHEEL.r - WHEEL.deep) * Math.cos(SEAT + 3 * TOOTH) - 4, WHEEL.y + (WHEEL.r - WHEEL.deep) * Math.sin(SEAT + 3 * TOOTH) + 29.7] as V2 };
/** The cam lifts the rod during the third tooth. */
const cam = new Cam((part) => {
  const q = (part + (IN_A_ROW * TOOTH) / TAU - 0.25) % 1;
  return 9 * (1 - ramp(0.004, 0.12, Math.min(q, 1 - q)));
}, 11, 4.5);
/** the signal: a crank of this length on the rod makes the arm swing through 60 degrees */
const CRANK = 9;
const POST = { x: WHEEL.x - CRANK * 0.93, y: 84 };

/** The mean of a batch, in px from the reference. */
function meanOf(seed: number, drift: number): number {
  const roll = dice(seed);
  let sum = 0;
  // (the Box-Muller transform makes a normal reading of two even ones)
  for (let n = 0; n < BATCH; n++) sum += drift + SPREAD * Math.sqrt(-2 * Math.log(1 - roll())) * Math.cos(TAU * roll());
  return sum / BATCH;
}

function build(k: Kit): Rig {
  const s = k.still;
  plate(s, 0, 0, k.w - 2, k.h - 2, { t: 6, screws: false });
  for (const y of [-111, 111]) s.screw(171, y, 6, 2.8, M.steel);

  // ------------------------------------------------------------------ the strip lies on its table
  const mid = (STRIP.x0 + STRIP.x1) / 2;
  const wide = STRIP.x1 - STRIP.x0;
  s.box(wide - 18, STRIP.half * 2 + 6, 13, M.black, { at: [mid, STRIP.y, 14], bevel: 1 });
  s.box(wide, STRIP.half * 2, 1, M.paper, { at: [mid, STRIP.y, STRIP.z - 0.5], bevel: 0.3 });
  const band = (half: number, c: number, z: number) => s.sheet(wide - 2, half * 2, { c, r: 0.55, m: 0.4 }, { at: [mid, STRIP.y, STRIP.z + z] });
  band(WIDE, 0xb4b7bb, 0.12);
  band(NARROW, 0x8f9297, 0.24);
  for (const y of [-WIDE, WIDE]) s.sheet(wide - 2, 1, { c: M.inks.dark, r: 0.6, m: 0 }, { at: [mid, STRIP.y + y, STRIP.z + 0.3] });
  for (const d of [-1, 1]) {
    s.box(18, 6, 20, M.black, { at: [STRIP.x1 - 7, STRIP.y + d * (STRIP.half + 4), 16], bevel: 1 });
    // the bearings of the roller
    s.box(19, 7, ROLL.z, M.black, { at: [ROLL.x, STRIP.y + d * (STRIP.half + 4.6), 6 + ROLL.z / 2], bevel: 1.4 });
  }
  motor(s, 21, 24, { at: [ROLL.x, STRIP.y - STRIP.half - 9, ROLL.z - 10.5], rot: [0, 0, Math.PI / 2] });
  s.box(18, 21, ROLL.z - 15.5, M.black, { at: [ROLL.x, STRIP.y - STRIP.half - 21, (ROLL.z - 5) / 2], bevel: 0.8 });

  // the scale beside it, which says what the place of the pen decides
  const scale = 51;
  s.slab(48, STRIP.half * 2, 3, M.white, { at: [scale, STRIP.y, 17], r: 1.5, bevel: 0.7 });
  s.box(34, STRIP.half * 2 - 8, 11, M.black, { at: [scale, STRIP.y, 11.5], bevel: 0.5 });
  strokes(s, -80, 80, 32, 7, { at: [scale - 24, STRIP.y, 20], rot: [0, 0, Math.PI / 2], long: 4 });
  for (const d of [-1, 1]) {
    s.sheet(47, 1, { c: M.inks.dark, r: 0.6, m: 0 }, { at: [scale, STRIP.y + d * WIDE, 20.2] });
    s.label('opens', 11, { at: [scale + 1.5, STRIP.y + d * (WIDE + 21) - 4, 20], align: 'center' });
  }
  s.sheet(40.6, NARROW * 2, { c: 0x8f9297, r: 0.55, m: 0.4 }, { at: [scale + 3.2, STRIP.y, 20.2] });
  s.label('closes', 11, { at: [scale + 1.5, STRIP.y - 10.5, 20.2], align: 'center' });

  // the rail and the screw of the pen
  rail(s, RAIL, STRIP.y - 70, RAIL, STRIP.y + 78, { z: 6, w: 9, h: 6, step: 50 });
  for (const y of [-56, 74]) pillow(s, SCREW, STRIP.y + y, 6, 3.4, 10, { along: 'y', deep: 6 });
  motor(s, 19, 15, { at: [SCREW, 98, 6.5], rot: [0, 0, -Math.PI / 2] });

  // ------------------------------------------------------------------ the counter and the signal
  s.cyl(4, 26, M.rod, { at: [WHEEL.x, WHEEL.y, 6], segs: 14 });
  cylinder(s, 8, 46, { at: [38, PUSHER.y, 6] });
  s.cyl(3, 14, M.rod, { at: [...HOLD.pivot, 6], segs: 10 });
  // a fixed mark for the number that counts
  s.in({ at: [WHEEL.x, WHEEL.y, 0], rot: [0, 0, READOUT] }, (b) => {
    b.prism([[-5, 0], [4, -4], [4, 4]], 4, M.steel, { at: [WHEEL.r + 1.5, 0, WHEEL.z + 8], bevel: 0.5 });
    b.box(5, 5, WHEEL.z + 3, M.black, { at: [WHEEL.r + 3.2, 0, 5 + (WHEEL.z + 3) / 2], bevel: 0.4 });
  });
  // the guides of the push rod, and the post of the arm
  for (const y of [-6, 52]) s.box(16, 9, 23, M.black, { at: [WHEEL.x, y, 17], bevel: 1 });
  s.cyl(8, 10, M.black, { at: [POST.x, POST.y, 6], segs: 20 });
  s.cyl(3, 26, M.rod, { at: [POST.x, POST.y, 6], segs: 12 });

  const status = -60;
  s.prism(rrect(168, 32, 3), 5, M.black, { at: [status, -93, 18], bevel: 1, holes: [rrect(96, 22, 2, 32, 0)] });
  for (const d of [-78, 78]) s.cyl(3, 13, M.rod, { at: [status + d, -93, 6], segs: 8 });
  s.label('Status', 13, { at: [status - 49, -97.6, 23], ink: 'light', align: 'center' });
  const sign = new Flips(k, 1, { w: 92, h: 19, px: 13 }).at(0, status + 32, -93, 12.6);

  // ------------------------------------------------------------------ what moves
  // all that is round: the pieces of the pen's line, the rod of the cylinder, the push rod, and the roller at its
  // foot; then a dot for each look, and the holes along both edges of the strip
  const per = Math.ceil(wide / HOLES);
  const bars = k.copies(PIECES + 3 + MARKS + 2 * per, (b) => void b.cyl(1, 1, M.rod, { bevel: 0, segs: 10 }));
  for (let i = 0; i < bars.max; i++) if (i < PIECES || i >= PIECES + 3) bars.tint(i, HUE.ink);
  bars.tint(PIECES + 2, 0xcfa24a, 0.8);
  const screw = k.part((b) => b.in({ rot: [-Math.PI / 2, 0, 0] }, (q) => {
    // (two threads side by side)
    for (const a of [0, Math.PI]) q.thread(3.4, LEAD, 132, M.steel, { rot: [0, 0, a], segs: 9 });
  }), { at: [SCREW, STRIP.y - 58, 16] });
  const roller = k.part((b) => b.in({ rot: [-Math.PI / 2, 0, 0] }, (q) => {
    const ribs = 13;
    const long = STRIP.half - 11;
    const flutes = Array.from({ length: ribs * 4 }, (_, i): V2 => {
      const a = ((Math.floor(i / 4) + [0.06, 0.18, 0.5, 0.62][i % 4]!) / ribs) * TAU;
      const r = i % 4 === 1 || i % 4 === 2 ? ROLL.r : ROLL.r - 2.2;
      return [r * Math.cos(a), r * Math.sin(a)];
    });
    q.prism(flutes, long * 2, M.steel, { at: [0, 0, -long], bevel: 0.6, back: true, crease: 20 });
    q.cyl(3, STRIP.half * 2 + 16, M.rod, { at: [0, 0, -STRIP.half - 8], segs: 12, back: true });
    for (const d of [-1, 1]) {
      q.cyl(ROLL.r, 8.6, M.brass, { at: [0, 0, d * (STRIP.half - 5.5) - 4.3], segs: 24, back: true });
      for (let i = 0; i < PINS; i++) {
        const [x, y] = [Math.cos((i / PINS) * TAU), Math.sin((i / PINS) * TAU)];
        q.rod([x * 5, y * 5, d * (STRIP.half - 5.5)], [x * (ROLL.r + 2.2), y * (ROLL.r + 2.2), d * (STRIP.half - 5.5)], 1.5, M.steel, { segs: 7 });
      }
    }
  }), { at: [ROLL.x, STRIP.y, ROLL.z] });
  const pen = k.part((b) => {
    carriage(b, 22, 21, 16, { rot: [0, 0, Math.PI / 2], at: [RAIL + 0.5, 0, 6], w: 9, screws: false });
    b.box(9, 16, 14, M.brass, { at: [SCREW, 0, 16], bevel: 0.8 });
    b.slab(38, 18, 6, M.black, { at: [90, 0, 22], r: 2, bevel: 1 });
    // the arm, and the pen at its end
    b.box(73, 5, 3, M.steel, { at: [35.5, 0, 32], bevel: 0.7 });
    b.box(5, 10, 10, M.steel, { at: [70.5, 0, 28.5], bevel: 0.7 });
    b.lathe([[0.6, 0], [2.6, 5], [2.6, 14], [0, 14]], M.turned, { at: [PEN, 0, STRIP.z + 1.8], segs: 12 });
  });
  const wheel = k.part((b) => {
    b.prism(ratchetOutline(WHEEL.teeth, WHEEL.r, WHEEL.deep), 7, M.gray, { rot: [0, 0, SEAT + TOOTH * 0.06], bevel: 0.9, crease: 25 });
    b.cyl(WHEEL.r - 8, 2, M.paper, { at: [0, 0, 7], bevel: 0.6 });
    b.prism(cam.outline(64), 5, M.steel, { at: [0, 0, 11], bevel: 0.8 });
    b.cyl(6, 8, M.turned, { at: [0, 0, 11], segs: 16 });
  }, { at: [WHEEL.x, WHEEL.y, WHEEL.z] });
  // what is printed on the wheel and on the pen, in one: the numbers, and the word
  const words = k.prints(IN_A_ROW + 2).tint(IN_A_ROW + 1, M.inks.light);
  /** (the middle of a print is this far over the middle of its small letters) */
  const over = Array.from({ length: IN_A_ROW + 2 }, (_, n) => words.print(n, k.print(n > IN_A_ROW ? 'mean' : String(n), 11.5), 11.5, 91, 0, 28.25).y[n * 4 + 3]!);
  // a pawl is a bar with a point: the first one hangs on the rod, the second one on the plate
  const pawls = k.copies(2, (b) => {
    link(b, PAWL * 0.5, 8, 4, M.steel, { solid: true, bore: 2 });
    b.prism([[PAWL * 0.42, -4], [PAWL, -1], [PAWL, 1.4], [PAWL * 0.42, 4]], 4, M.steel, { bevel: 0.7 });
    pivot(b, 0, 0, -3, 3, 10, M.brass);
  });
  const arm = k.part((b) => {
    // (only the flag takes the paint)
    const own = { p: 0 };
    link(b, CRANK, 8, 4, { ...M.steel, ...own }, { at: [0, 0, 24], solid: true, bore: 2 });
    b.cyl(2, 6, { ...M.brass, ...own }, { at: [CRANK, 0, 27], segs: 10 });
    b.in({ at: [0, 0, 34], rot: [0, 0, -Math.PI / 6] }, (q) => {
      q.prism(rrect(44, 15, 2, 17, 0), 4, M.white, { bevel: 1 });
      q.box(6, 15.2, 0.8, { ...M.white, ...own }, { at: [29.5, 0, 4.2], bevel: 0.2 });
    });
    b.cyl(6, 15, { ...M.turned, ...own }, { at: [0, 0, 25], segs: 18 });
  }, { at: [POST.x, POST.y, 0] });

  // ------------------------------------------------------------------ the monitor
  let look = 0;
  let clock = READ + 0.01;
  let mean = meanOf(100, DRIFT[0]!);
  const place = new Spring(mean, mean, 30);
  /** how far the strip has run, and the pen's line on it: where on the strip each point is, and how high */
  let way = 0;
  const heights = new Float32Array(PIECES + 1).fill(mean);
  let drawn = 0;
  /** the dots: where on the strip, how high, and whether it is outside the wide band */
  const marks = Array.from({ length: MARKS }, () => ({ way: -1e6, y: 0, off: false }));
  /** looks outside the band in a row, as the wheel shows them, and before the present look */
  let streak = 0;
  let before = 0;
  let open = false;
  let cooling = 0;
  /** a tap moves the data somewhere else for a few looks */
  let pushed = 0;
  let pushedTo = 0;
  let pace = 1;
  let settled = false;
  let first = true;

  /** The mean is known: leave a dot, count the look, and open or close the alert. */
  function judge(): void {
    const off = Math.abs(mean);
    marks[look % marks.length] = { way, y: mean, off: off > WIDE };
    before = streak;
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
  /** The monitor moves on by dt seconds. */
  function run(dt: number): void {
    const was = clock;
    clock += dt;
    const [from, high] = [way, place.x];
    way += PACE * dt;
    place.to = mean;
    place.step(dt);
    // (where the pen was when the strip got to that point, so that a new piece sets off in the right direction)
    for (; drawn < Math.floor(way / PIECE); drawn++) heights[(drawn + 1) % heights.length] = mix(high, place.x, ((drawn + 1) * PIECE - from) / (way - from));
    if (was < READ && clock >= READ) judge();
    if (clock < LOOK) return;
    clock -= LOOK;
    before = streak;
    look++;
    if (pushed > 0) pushed--;
    mean = meanOf(100 + look, pushed > 0 ? pushedTo : DRIFT[look % DRIFT.length]!);
  }
  // (so that the strip has a past, and the pen is on its way to the first dot of the next shift)
  while (look < 10 || clock < 0.1) run(1 / 30);

  /** A round mark on the strip. It is gone when it is under the roller. */
  function dot(i: number, x: number, y: number, r: number): void {
    const n = PIECES + 3 + i;
    if (x < ROLL.x) bars.at(n, 0, 0, -900, 0);
    else bars.aim(n, x, y, STRIP.z - 0.5, x, y, STRIP.z + (r > 3 ? 2.2 : 0.5), r);
  }

  function draw(f: Frame, now: boolean): void {
    const y = STRIP.y + place.x;
    pen.position.y = y;
    screw.rotation.y = screwTurn(place.x, LEAD);
    for (let i = 0; i < per; i++) {
      const x = IN - ((way + i * HOLES) % (per * HOLES));
      for (const d of [0, 1]) dot(MARKS + i + d * per, x, STRIP.y + (d * 2 - 1) * (STRIP.half - 5.5), 0.9 + 1.3 * clamp((IN - x) / 3));
    }
    // (its bottom goes along with the strip, and a pin points down where a hole is)
    roller.rotation.y = (way - (IN - ROLL.x)) / ROLL.r;
    // the line hangs on the pen, and its pieces go off with the strip
    let [x1, y1] = [PEN, y];
    for (let i = 0; i < PIECES; i++) {
      const x0 = PEN - (way - (drawn - i) * PIECE);
      const y0 = STRIP.y + heights[(drawn - i + heights.length * 9999) % heights.length]!;
      // (each piece stays the same one until it has left the strip)
      const n = (drawn - i + PIECES * 9999) % PIECES;
      if (x0 < ROLL.x) bars.at(n, 0, 0, -900, 0);
      else bars.aim(n, x1, y1, STRIP.z + 0.6, x0, y0, STRIP.z + 0.6);
      [x1, y1] = [x0, y0];
    }
    marks.forEach((m, i) => {
      dot(i, PEN - (way - m.way), STRIP.y + m.y, 3.6);
      bars.tint(PIECES + 3 + i, m.off ? HUE.red : HUE.ink);
    });

    // a stroke of the cylinder, and with it the wheel; or the wheel goes back to 0
    const up = streak > before;
    const on = up ? ramp(READ, READ + PUSH, clock) : 0;
    const stroke = up ? on - ramp(READ + PUSH + 0.02, LOOK - 0.02, clock) : 0;
    const back = streak < before ? ramp(READ + 0.12, READ + 1.12, clock) : 0;
    const count = up ? before + on : before * (1 - back);
    wheel.rotation.z = count * TOOTH;
    words.slide(IN_A_ROW + 1, 91, y + over[IN_A_ROW + 1]!);
    for (let n = 0; n <= IN_A_ROW; n++) {
      const turn = (count - n) * TOOTH;
      // (the cam points at the 0)
      const r = n ? 25.6 : 26.8;
      words.pose(n, WHEEL.x + r * Math.cos(READOUT + turn) - over[n]! * Math.sin(turn), WHEEL.y + r * Math.sin(READOUT + turn) + over[n]! * Math.cos(turn), WHEEL.z + 9.25, 0, 0, turn);
    }
    // (both pawls are lifted clear of the teeth while it does)
    const clear = streak < before ? ramp(READ, READ + 0.24, clock) - ramp(READ + 1, LOOK, clock) : 0;
    const reach = (toward: number) => WHEEL.r - WHEEL.deep + mix(pawlRise(toward), WHEEL.deep + 1.5, clear);
    const a = PUSHER.from + stroke * TOOTH;
    const r = reach(a);
    const tip: V2 = [WHEEL.x + r * Math.cos(a), WHEEL.y + r * Math.sin(a)];
    const pin: V2 = [tip[0] - Math.sqrt(PAWL ** 2 - (tip[1] - PUSHER.y) ** 2), PUSHER.y];
    bars.aim(PIECES, 60, PUSHER.y, 15, pin[0], PUSHER.y, 15, 2.6);
    pawls.pose(0, pin[0], pin[1], 13, 0, 0, angleTo(pin, tip));
    const h = reach(HOLD.at);
    pawls.pose(1, HOLD.pivot[0], HOLD.pivot[1], 13, 0, 0, angleTo(HOLD.pivot, [WHEEL.x + h * Math.cos(HOLD.at), WHEEL.y + h * Math.sin(HOLD.at)]));

    // the cam lifts the rod, and the rod turns the crank of the arm
    const lift = cam.out(wheel.rotation.z);
    const foot = WHEEL.y + lift;
    bars.aim(PIECES + 1, WHEEL.x, foot, 30, WHEEL.x, foot + POST.y - WHEEL.y - cam.out(0) - CRANK / 2, 30, 2.4);
    bars.aim(PIECES + 2, WHEEL.x, foot, 21, WHEEL.x, foot, 33, cam.roller);
    arm.rotation.z = Math.asin(clamp((lift - cam.out(0) - CRANK / 2) / CRANK, -1, 1));
    arm.paint(HUE.red, ramp(-0.4, 0.5, arm.rotation.z));
    sign.show(0, open ? 'alert open' : cooling > 0 ? 'cooling down' : 'no alert').step(f.dt, now);

    if (open) k.say('Three looks in a row: an alert opens, and stays until the data is back.');
    else if (cooling > 0) k.say('The data is back. The alert closes, and the monitor cools down.');
    else if (streak) k.say('The data has moved. Three looks in a row open an alert.');
    else k.say('New data is compared with the reference, one batch at a time.');
  }
  /** how high the point of a pawl lies over the foot of the teeth, when it stands in this direction */
  const pawlRise = (toward: number): number => WHEEL.deep - pawlDrop(wheel.rotation.z + SEAT + TOOTH * 0.06, WHEEL.teeth, WHEEL.deep, toward);

  // ------------------------------------------------------------------ what each part is
  k.tell({ x: mid - 1, y: STRIP.y, z: STRIP.z, w: wide - 22, h: STRIP.half * 2, name: 'The record', plain: 'Each dot is one look at new data. Red ones are too far from the reference.', exact: 'Two-sided test of the mean of a feature against its reference' });
  k.tell({ x: scale, y: STRIP.y, z: 20, w: 48, h: STRIP.half * 2, name: 'Two bands', plain: 'It takes more to open an alert than to keep it, so it does not go on and off.', exact: 'Hysteresis: the exit band is narrower than the entry band' });
  const penIs = k.tell({ x: 91, y: STRIP.y, z: 28, w: 40, h: 22, name: 'Mean', plain: 'How far the average of the latest data has moved from the reference.', exact: 'A change of variance with the same mean may be missed' });
  k.tell({ x: ROLL.x, y: STRIP.y, z: ROLL.z, w: 18, h: STRIP.half * 2, name: 'Roller', plain: 'It pulls the strip along at an even speed, so the record shows the time as well.', exact: 'Its pins run in the holes along both edges of the strip' });
  k.tell({ x: WHEEL.x, y: WHEEL.y, z: 20, w: 78, h: 78, name: 'Counter', plain: 'It counts looks outside the band, and only those in a row.', exact: 'Consecutive positive looks; one look inside sets it to 0' });
  k.tell({ x: 72, y: PUSHER.y, z: 20, w: 60, h: 20, name: 'Pusher', plain: 'One stroke for each look outside the band moves the counter on by one.', exact: 'Look j spends 6 / (pi^2 j^2) of the error budget' });
  k.tell({ x: WHEEL.x + 12, y: POST.y - 14, z: 36, w: 56, h: 52, name: 'Signal', plain: 'The arm goes up when an alert opens, and down when it closes.', exact: 'Saved run: 24 of 24 mean shifts found; no alert in 24 steady runs (95% interval up to 0.138)' });
  k.tell({ x: status, y: -93, z: 23, w: 168, h: 32, name: 'Status', plain: 'After an alert the monitor waits a little before it counts again.', exact: 'States: open, resolve, cooldown; the budget is never reset' });

  return {
    update(f) {
      penIs.y = pen.position.y;
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the shift has lasted for three looks, and the alert has just opened
        while (!open || clock < READ + 1.2) run(1 / 30);
        draw(f, true);
        return false;
      }
      settled = false;
      pace = ease(pace, pushed > IN_A_ROW + 2 ? 1.5 : 1, 1.8, f.dt);
      run(f.dt * pace);
      draw(f, first);
      first = false;
      return true;
    },
    press(_, y) {
      settled = false;
      // the data moves to the height of the tap, and stays there for a few looks
      pushedTo = clamp(y - STRIP.y, -42, 66);
      pushed = IN_A_ROW + 3;
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 0.1, build } satisfies RigModule;
