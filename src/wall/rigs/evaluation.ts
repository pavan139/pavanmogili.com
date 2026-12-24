/**
 * Evaluation: test cases with known answers, and the gate in front of the release.
 *
 * Every case on the chain asks for a sum. Its gray bar stands as high as the known answer, and its
 * white bar as high as the answer the model gave. A balance is set down on the two bars: level
 * means the same, and any tilt is a fault. Each case that passes moves the release up to the gate,
 * and four in a row let it through. One fault shuts the gate, the release goes back, and the next
 * version is tested from the first case on. A tap on a waiting case plants a fault in it.
 *
 * What drives what. The motor never stops. Its pinion turns the main shaft, once for each case, and
 * on the other side a flywheel, whose weight keeps both turning evenly. The pin on the main shaft
 * moves the Geneva wheel on by a sixth of a turn; two gears (3 : 2) make a quarter turn of the chain
 * wheel of it, which is the way from one case to the next. A cam on the same shaft raises the lever
 * that lifts the balance off while the chain moves. The needle slides on a contact as soon as the
 * balance tilts, and that lets the air out of the cylinder that holds the gate up. What is left of a
 * run is cleared away while the first case of the next one comes up.
 */
import { circle, rrect, sector, type V2 } from '../build';
import { carriage, Chain, cylinder, LYING, link, motor, pillow, pivot, rail, standoff, strokesRound } from '../machine';
import { Cam, Geneva, meshed, screwTurn, TAU } from '../mechanics';
import { clamp, dice, ease, type Frame, type Kit, ramp, type Region, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, lamps, plate } from '../shared';
import { Group } from '../solid';
import { HUE, M } from '../surf';

/** cases in a run, and where the first fault comes: two pass, one fails, and then four pass */
const RUN = 4;
const faulty = (n: number): boolean => n % (RUN + 3) === 2;
/** seconds for a turn of the main shaft */
const TURN = 5.4;
/**
 * How a run ends, in turns of the main shaft after its last verdict: the release goes back, and the
 * next version is put on it; the gate opens; all is ready for the verdict on the next case.
 */
const BACK = 0.46;
const OPENS = 0.8;
const READY = 0.95;

// ------------------------------------------------------------------ the chain and what rides on it
const PITCH = 16;
const TEETH = 24;
/** a quarter turn of the chain wheel: the way from one case to the next */
const STEP = (TEETH / 4) * PITCH;
const CASES = 12;
const LANE = -146;
const WHEEL = PITCH / (2 * Math.sin(Math.PI / TEETH));
/** how far the wheels are from the middle, so that the chain is as long as twelve steps */
const HALF = (CASES * STEP - TAU * WHEEL) / 4;
const TOP = LANE + WHEEL;
const TILE = { w: 58, body: 26, bar: 25, high: 44, at: 14.5 };
/** how high above the chain a bar ends that stands for this number */
const barTop = (v: number): number => 12 + 2.6 * v;

// ------------------------------------------------------------------ the drive
/** module 3: 60 teeth on the Geneva wheel's shaft, 40 on that of the chain wheel */
const SLOW = { r: 90, teeth: 60 };
const FAST = { r: 60, teeth: 40 };
const STAR = { x: -205, y: LANE + Math.sqrt((SLOW.r + FAST.r) ** 2 - (HALF - 205) ** 2) };
const geneva = new Geneva(6, 104, 5);
/** the direction from the main shaft to the Geneva wheel */
const DOWN = (-130 * Math.PI) / 180;
const MAIN = { x: STAR.x - geneva.apart * Math.cos(DOWN), y: STAR.y - geneva.apart * Math.sin(DOWN) };
/** the gear on the main shaft (module 3), the pinion of the motor over it, and the flywheel on the other side of that */
const BIG = { r: 60, teeth: 40 };
const PINION = { r: 15, teeth: 10, toward: (112 * Math.PI) / 180 };
const FLY = { r: 45, teeth: 30, toward: (155 * Math.PI) / 180 };
const MOTOR = { x: MAIN.x + (BIG.r + PINION.r) * Math.cos(PINION.toward), y: MAIN.y + (BIG.r + PINION.r) * Math.sin(PINION.toward) };
const FLYING = { x: MOTOR.x + (PINION.r + FLY.r) * Math.cos(FLY.toward), y: MOTOR.y + (PINION.r + FLY.r) * Math.sin(FLY.toward) };
/** The cam holds the balance up while the chain moves: `part` 0 is the middle of a move. */
const HOLD = { down: 0.21, on: 0.42, off: 0.63, up: 0.82 };
const cam = new Cam((q) => 11.8 * (1 - ramp(HOLD.down, HOLD.on, q) + ramp(HOLD.off, HOLD.up, q)), 22, 7);
/** the lever turns about this point, lies on the cam's roller, and lifts the balance with its far end */
const LEVER = { x: -238, y: MAIN.y + 33, long: 238 };

// ------------------------------------------------------------------ the balance
/** from its axis down to its feet, and up to the slot that the lever lifts it by */
const LEG = 22;
const LUG = 150;
const FAN = { r0: 24, r1: 112, half: (41 * Math.PI) / 180 };
/** the turn of the balance for a difference of 1, and from which turn on the needle is on a contact */
const ONE = 2.6 / (TILE.at * 2);
const CONTACT = ONE * 1.6;

// ------------------------------------------------------------------ the release and its gate
const SLED = { from: 130, step: 7, out: 246 };
/** the way of the release in one turn of its screw, which has two threads side by side */
const LEAD = 36;
const GATE = { x: 196, shut: 62, lift: 66 };
const ROW = 188;

interface Case {
  a: number;
  b: number;
  /** what the model answered */
  got: number;
}
const known = (c: Case): number => c.a + c.b;
/** a wrong answer that is 3 or 4 away from the known one */
const wrong = (c: Case): number => (known(c) > 5 ? known(c) - 3 - (known(c) % 2) : known(c) + 3 + (known(c) % 2));
function caseOf(n: number): Case {
  const roll = dice(811 + n * 7919);
  const c: Case = { a: 1 + Math.floor(roll() * 5), b: 1 + Math.floor(roll() * 4), got: 0 };
  c.got = faulty(n) ? wrong(c) : known(c);
  return c;
}
/** the larger of two lengths, passing over from one to the other within `w` px */
const settle = (a: number, b: number, w: number): number => (a > b + w ? a : a < b - w ? b : b + (a - b + w) ** 2 / (4 * w));

function build(k: Kit): Rig {
  /** the small version is the same machine at three fifths of its size, with larger print */
  const u = k.small ? 0.58 : 1;
  const [px, big] = k.small ? [19, 21] : [13, 16];
  const all = new Group();
  all.scale.setScalar(u);
  k.root.add(all);

  k.still.in({ scale: u }, (s) => {
    const print = (text: string, x: number, y: number, z: number, size = px, max?: number) => s.label(text, size, { at: [x, y - size * 0.36, z], ink: 'light', align: 'center', max });
    plate(s, 0, 0, 612, k.h / u - 8, { t: 6 });

    // the shafts of the train, each in its bearing
    for (const [x, y, z] of [[-HALF, LANE, 30], [HALF, LANE, 30], [STAR.x, STAR.y, 29], [MAIN.x, MAIN.y, 38]] as const) {
      s.cyl(13, 7, M.black, { at: [x, y, 0], segs: 20 });
      s.cyl(5, z, M.rod, { at: [x, y, 0], segs: 12 });
    }
    // the motor stands on its back, its shaft toward the viewer, and beside it the axle of the flywheel
    s.in({ at: [MOTOR.x, MOTOR.y, 6] }, (q) => {
      q.slab(46, 46, 4.6, M.gray, { r: 4, bevel: 1.2 });
      for (const i of [-1, 1]) for (const j of [-1, 1]) q.screw(i * 17.5, j * 17.5, 4.6, 2.8, M.black);
      q.cyl(3, 16, M.rod, { segs: 12 });
    });
    s.cyl(13, 4.6, M.black, { at: [FLYING.x, FLYING.y, 6], segs: 24 });
    s.cyl(4.6, 18, M.rod, { at: [FLYING.x, FLYING.y, 6], segs: 12 });
    standoff(s, LEVER.x, LEVER.y, 6, 37, 6, M.black);

    // three covers in a row at the top: what the balance says, how many passed, the gate
    for (const [x, w, name] of [[0, 150, k.small ? 'Answers' : 'The two answers are'], [134, 86, 'Passed'], [255, 86, 'Gate']] as const) {
      s.prism(rrect(w, 78, 4), 6, M.black, { at: [x, ROW, 34], bevel: 1.2, holes: [rrect(80, 31, 2, 0, -14)] });
      // (the lower screws have to fit in below the windows)
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        const at = [x + i * (w / 2 - 5), ROW + j * 34.4] as const;
        s.cyl(3, 28, M.rod, { bevel: 0, at: [...at, 6], segs: 8 });
        s.cyl(2.3, 2, M.steel, { at: [...at, 40], segs: 10 });
      }
      // (beside the name of the gate is its lamp)
      print(name, x === 255 ? x - 8 : x, ROW + 19, 40, px, w - 26);
    }

    // the balance rides on this rail
    rail(s, 0, -40, 0, 146, { z: 6, w: 13, h: 9, step: 90 });

    // the release: a screw between two rails, and its motor, which lies low enough for the sled to pass over it
    for (const y of [-17, 17]) rail(s, 98, y, 286, y, { z: 6, w: 8, h: 6, step: 94 });
    motor(s, 17, 28, { at: [114, 0, 6], shaft: 8 });
    pillow(s, 290, 0, 6, 4, 8.5, { deep: 7 });
    s.box(34, 7, 24, M.gray, { at: [GATE.x, -38, 18], bevel: 1 });

    // the gate: a rail, and over it the cylinder that holds it up
    rail(s, GATE.x, 44, GATE.x, 146, { z: 6, w: 11, h: 7, step: 50 });
    s.slab(30, 86, 11, M.graphite, { at: [GATE.x, ROW, 6], r: 2 });
    cylinder(s, 12, 86, { at: [GATE.x, ROW + 43, 17], rot: [0, 0, -Math.PI / 2] });
    // the wire from the contacts to the valve
    s.tube([[70, 222, 12], [84, 222, 12], [150, 222, 12], [176, 222, 20], [184, 222, 30]], 1.6, M.rubber, { radial: 6 });

    // the cover over the way back, where the next cases are loaded
    s.prism(rrect(296, 78, 4), 6, M.black, { at: [0, -197, 64], bevel: 1.2 });
    for (const i of [-1, 1]) for (const j of [-1, 1]) {
      s.cyl(3.4, 58, M.rod, { at: [i * 141, -197 + j * 32, 6], segs: 8 });
      s.screw(i * 141, -197 + j * 32, 70, 2.8, M.steel);
    }
    print('Test cases', 0, -180, 70, big + 2);
    for (const [x, name, surf] of [[-136, 'known answer', M.gray], [6, 'model’s answer', M.white]] as const) {
      s.slab(9, 17, 3, surf, { at: [x + 5, -214, 70], bevel: 0.8 });
      s.label(name, px, { at: [x + 15, -214 - px * 0.36, 70], ink: 'light', max: 112 });
    }
  });

  // ------------------------------------------------------------------ the drive
  const pinion = k.part((b) => void b.gear({ teeth: PINION.teeth, r: PINION.r, t: 5.4, hub: 6, bore: 3 }, M.brass, { hubSurf: M.turned }), { at: [MOTOR.x, MOTOR.y, 14.4] }, all);
  const fly = k.part((b) => void b.gear({ teeth: FLY.teeth, r: FLY.r, t: 6.4, spokes: 6, spokeWidth: 2.4, hub: 10, bore: 4.6, rim: 6.5 }, M.turned, { hubSurf: M.brass }), { at: [FLYING.x, FLYING.y, 13.9] }, all);
  const main = k.part((b) => {
    b.gear({ teeth: BIG.teeth, r: BIG.r, t: 4, spokes: 3, hub: 11, bore: 4.6 }, M.gray, { at: [0, 0, 15], hubSurf: M.turned });
    // the arm with the pin, and the disk that holds the Geneva wheel between two moves
    b.prism(sector(0.5, geneva.lock, 1.2, TAU - 1.2), 5, M.black, { at: [0, 0, 22], bevel: 0.8 });
    link(b, geneva.pinAt, 15, 4, M.black, { at: [0, 0, 17.8], solid: true, bore: 1 });
    b.cyl(geneva.pin, 8, M.brass, { at: [geneva.pinAt, 0, 21], segs: 16 });
    b.prism(cam.outline(), 6, M.steel, { at: [0, 0, 30], rot: [0, 0, Math.PI / 2 - DOWN], bevel: 0.9, holes: [circle(4.6)] });
    b.lathe([[9, 27], [9, 38], [5, 38], [0, 38]], M.turned, { bevel: 0.7, segs: 20 });
  }, { at: [MAIN.x, MAIN.y, 0] }, all);
  const star = k.part((b) => {
    b.gear({ teeth: SLOW.teeth, r: SLOW.r, t: 4.5, spokes: 4, hub: 14, bore: 4.6, rim: 14 }, M.brass, { at: [0, 0, 8] });
    b.prism(geneva.outline(), 5, M.alu, { at: [0, 0, 22], bevel: 0.8, crease: 40, holes: [circle(4.6)] });
    b.lathe([[12, 14], [12, 30], [0, 30]], M.turned, { bevel: 0.8 });
    for (let i = 0; i < 6; i++) b.cyl(2.6, 2, M.black, { at: [20 * Math.cos((i / 6) * TAU), 20 * Math.sin((i / 6) * TAU), 27], segs: 10 });
  }, { at: [STAR.x, STAR.y, 0] }, all);
  const fast = k.part((b) => void b.gear({ teeth: FAST.teeth, r: FAST.r, t: 4.5, hub: 11, bore: 4.6 }, M.gray, { bevel: 0 }), { at: [-HALF, LANE, 8] }, all);
  const chain = new Chain(k, [{ x: -HALF, y: LANE, teeth: TEETH }, { x: HALF, y: LANE, teeth: TEETH }], PITCH, 37, { parent: all, wheel: M.gray });
  // (the far plate of a link is never seen, and each pin is there twice: it belongs to two links)
  k.later(() => {
    const { position } = chain.links.geometry.attributes;
    const at = (c: number, axis: number) => position!.array[c * 3 + axis]!;
    chain.links.geometry.keep((...corners) => corners.some((c) => at(c, 2) > 0.5) && !corners.every((c) => at(c, 2) > PITCH * 0.44 && at(c, 0) > 0));
  });
  const lever = k.part((b) => {
    link(b, LEVER.long, 12, 4, M.steel, { at: [0, 0, 38], bore: 4 });
    pivot(b, 0, 0, 37, 4, 9);
    // the roller that lies on the cam, and the pin in the slot of the balance
    b.cyl(cam.roller, 6.4, M.brass, { at: [MAIN.x - LEVER.x, 0, 30], segs: 20 });
    pivot(b, MAIN.x - LEVER.x, 0, 36, 3, 9);
    pivot(b, LEVER.long, 0, 27, 4, 19);
  }, { at: [LEVER.x, LEVER.y, 0] }, all);

  // ------------------------------------------------------------------ the balance
  const slide = k.part((b) => {
    for (const y of [4, 118]) carriage(b, 44, 34, 19, { at: [0, y, 6], rot: [0, 0, Math.PI / 2], w: 13, screws: false });
    b.prism(rrect(34, LUG + 40, 5, 0, LUG / 2 + 2), 6, M.graphite, { at: [0, 0, 25], bevel: 1, holes: [rrect(8.6, 34, 4.2, 0, LUG - 12.6)] });
    const fan = (grow: number): V2[] => sector(FAN.r0 - grow, FAN.r1 + grow, Math.PI / 2 - FAN.half - grow / 90, Math.PI / 2 + FAN.half + grow / 90);
    b.prism(fan(5), 5, M.black, { at: [0, 0, 31], bevel: 1.2 });
    b.prism(fan(0), 2, M.white, { at: [0, 0, 36], bevel: 0.6 });
    // a stroke for every whole number of difference, and beyond the middle the two contacts
    strokesRound(b, FAN.r1 - 5, 14, 12, { at: [0, 0, 38], from: Math.PI / 2 - 7 * ONE, to: Math.PI / 2 + 7 * ONE, long: 7 });
    for (const d of [-1, 1]) b.prism(sector(FAN.r1 - 25, FAN.r1 - 20, Math.PI / 2 + Math.min(d * CONTACT, d * 7 * ONE), Math.PI / 2 + Math.max(d * CONTACT, d * 7 * ONE)), 0.8, M.brass, { at: [0, 0, 38], bevel: 0.2 });
    for (const v of [-6, -3, 3, 6]) {
      const a = Math.PI / 2 - v * ONE;
      b.label(String(Math.abs(v)), px, { at: [(FAN.r1 - 37) * Math.cos(a), (FAN.r1 - 37) * Math.sin(a) - px * 0.36, 38], align: 'center' });
    }
  }, undefined, all);
  const balance = k.part((b) => {
    b.prism([[-1.7, 0], [1.7, 0], [0.7, FAN.r1 - 12], [-0.7, FAN.r1 - 12]], 2, M.ink, { at: [0, 0, 41], bevel: 0.4 });
    b.prism([[-20, -5], [20, -5], [20, 4], [6, 9], [-6, 9], [-20, 4]], 7, M.steel, { at: [0, 0, 47], bevel: 1.2 });
    for (const d of [-1, 1]) {
      b.box(6, LEG - 7, 6, M.steelY, { at: [d * TILE.at, -LEG / 2 - 1, 51], bevel: 0.8 });
      b.ball(4, M.brass, { at: [d * TILE.at, -LEG + 4, 51], segs: 14 });
    }
    b.cyl(5, 20, M.turned, { at: [0, 0, 36], segs: 18 });
    b.screw(0, 0, 55.4, 3.4, M.black);
  }, undefined, all);

  // ------------------------------------------------------------------ the cases
  const bodies = k.copies(CASES, (b) => {
    b.slab(TILE.w, TILE.body + 12, 3, M.black, { at: [0, -28 + (TILE.body + 12) / 2, 45], r: 3, bevel: 0.8 });
    b.slab(TILE.w, TILE.body, 5, M.black, { at: [0, -28 + TILE.body / 2, 54.5], r: 3, bevel: 1.1 });
    b.cyl(4, 9, M.turned, { at: [0, 0, 37], segs: 12 });
  }, all);
  // (first the bars of the known answers, then those of the model)
  const bars = k.copies(CASES * 2, (b) => void b.slab(TILE.bar, TILE.high, 5.4, M.white, { at: [0, -TILE.high / 2, 48.6], r: 2, bevel: 1.1 }), all);
  for (let j = 0; j < CASES; j++) bars.tint(j, HUE.gray);
  const dark = k.prints(CASES, 'dark', all);
  const light = k.prints(CASES * 3, 'light', all);
  const digits = Array.from({ length: 10 }, (_, i) => k.print(String(i), k.small ? 19 : 15));

  // ------------------------------------------------------------------ the release and its gate
  const screw = k.part((b) => b.in({ rot: LYING }, (q) => {
    for (const a of [0, Math.PI]) q.thread(4, LEAD, 168, M.steel, { rot: [0, 0, a], segs: 10 });
  }), { at: [120, 0, 14.5] }, all);
  const sled = k.part((b) => {
    const wide = k.small ? 68 : 60;
    for (const y of [-17, 17]) carriage(b, 52, 16, 18, { at: [0, y, 6], w: 8, screws: false });
    b.box(20, 10, 17, M.brass, { at: [0, 0, 16], bevel: 0.8 });
    b.slab(wide, 50, 18, M.black, { at: [0, 0, 24], r: 3, bevel: 1, holes: [rrect(49, 20, 1, 0, -9)] });
    b.label('Release', px + 1, { at: [0, 12 - px * 0.36, 42], ink: 'light', align: 'center', max: wide - 6 });
  }, undefined, all);
  const version = new Flips(k, 1, { w: 46, h: 17, px, pad: 3 }, all);
  const gate = k.part((b) => {
    carriage(b, 36, 26, 16, { rot: [0, 0, Math.PI / 2], at: [0, 0, 6], w: 11 });
    b.slab(26, 26, 22, M.gray, { at: [0, 0, 22], r: 2, bevel: 1.2 });
    b.prism([[-9, -94], [9, -94], [9, -8], [-9, -8]], 16, M.steelY, { at: [0, 0, 27], bevel: 1.6 });
    for (const y of [-26, -80]) b.screw(0, y, 43, 3.2, M.black);
    b.rod([0, 10, 30], [0, 90, 30], 4, M.rod);
  }, undefined, all);
  const lamp = lamps(k, 1, 4.6, HUE.red, all).at(0, 255 + (k.small ? 28 : 23), ROW + 19, 40);
  const signs = new Flips(k, 3, { w: 72, h: 26, px: k.small ? 19 : 14, pad: 8 }, all);
  [0, 134, 255].forEach((x, i) => signs.at(i, x, ROW - 14, 25));

  // ------------------------------------------------------------------ the state of it
  /** turns of the main shaft; the case under the balance is the one with this whole number */
  let turns = CASES + 3.75;
  /** cases passed in this run, and the version that is tested */
  let passed = 1;
  let made = 1;
  /** the last case that was judged, how that ended a run (if it did), how many turns ago that was, and whether the release is on its way back */
  let judged = Math.floor(turns);
  let end: 'fault' | 'out' | null = null;
  let since = 0;
  let back = false;
  /** what is said about it */
  let line = '';
  let hurry = false;
  let pace = 1;
  let glow = 0;
  let settled = false;
  let first = true;
  const at = { sled: new Spring(SLED.from + SLED.step, SLED.from + SLED.step, 9), gate: new Spring(1, 1, 7) };
  /** the case in each place of the chain, and its bar on the way to another height */
  const load = Array.from({ length: CASES }, (_, i) => caseOf(Math.floor(turns) - 5 + ((i - Math.floor(turns) + 5 + CASES * 9) % CASES)));
  const asks = load.map((c) => k.print(`${c.a} + ${c.b}`, k.small ? 19 : 14));
  const stands = load.map((c) => [new Spring(known(c)), new Spring(c.got, c.got, 40)] as const);
  const lifted = load.map(() => new Spring(0, 0, 90));
  let loaded = Math.floor(turns) + 6;
  const spot = { x: 0, y: 0, a: 0 };
  /** the place on the chain that is under the balance */
  let zero = 0;
  for (let s = 0, best = 1e9; s < chain.loop.long; s += 0.25) {
    chain.loop.at(s, spot);
    const d = Math.hypot(spot.x, spot.y - TOP);
    if (d < best) [best, zero] = [d, s];
  }
  /** how many places the chain has moved on */
  const moved = (): number => (geneva.turn(-turns * TAU) - Math.PI) / (Math.PI / 3) - 0.5;
  const place = (j: number): { x: number; y: number; a: number } => chain.loop.at(zero + (j - moved()) * STEP, spot);

  /** the cases pass by on the top of the chain; what a finger or the pointer is on */
  function under(x: number, y: number): number {
    if (y < LANE + 20 || y > TOP + 44 || x > -34) return -1;
    for (let j = 0; j < CASES; j++) {
      place(j);
      if (spot.y > LANE + 20 && Math.abs(spot.x - x) < TILE.w / 2) return j;
    }
    return -1;
  }

  /** The machine goes on by `dt` seconds. */
  function run(dt: number): void {
    turns += dt / TURN;
    since += dt / TURN;
    if (end) {
      // the release goes back, the gate opens, and the next version is tested
      if (since > BACK && !back) {
        back = true;
        line = end === 'fault' ? `The release goes back, and version ${++made} is tested.` : `Version ${++made} is next, and it starts at the first case.`;
        at.sled.to = SLED.from;
        passed = 0;
      }
      if (since > OPENS) at.gate.to = 1;
      if (since > READY) [end, hurry] = [null, false];
    }
    const n = Math.floor(turns);
    if (n > judged && turns - n > HOLD.on) {
      judged = n;
      since = 0;
      judge(load[n % CASES]!);
    }
    // (six places on, a case is behind the cover)
    if (n + 6 > loaded) {
      loaded = n + 6;
      const j = loaded % CASES;
      const c = (load[j] = caseOf(loaded));
      asks[j] = k.print(`${c.a} + ${c.b}`, k.small ? 19 : 14);
    }
  }

  /** The balance stands on the bars of this case: it passes, or the run is over. */
  function judge(c: Case): void {
    const same = c.got === known(c);
    if (same) passed++;
    end = !same ? 'fault' : passed === RUN ? 'out' : null;
    back = false;
    if (end === 'fault') at.gate.to = 0;
    else at.sled.to = end ? SLED.out : SLED.from + SLED.step * passed;
    line =
      end === 'fault' ? `The model answered ${c.got}, not ${known(c)}. The gate shuts.`
      : end ? `All ${RUN} cases passed, so version ${made} goes through the gate.`
      : pass(c);
  }
  const pass = (c: Case): string => `Case ${passed} of ${RUN} passes: the model answered ${c.got}, as expected.`;
  line = pass(load[judged % CASES]!);

  function draw(f: Frame, now: boolean): void {
    const dt = f.dt;
    const a = -turns * TAU;
    main.rotation.z = a + DOWN;
    pinion.rotation.z = meshed(a + DOWN, BIG.teeth, PINION.teeth, PINION.toward);
    fly.rotation.z = meshed(pinion.rotation.z, PINION.teeth, FLY.teeth, FLY.toward);
    const t = geneva.turn(a) + DOWN;
    star.rotation.z = t;
    fast.rotation.z = meshed(t, SLOW.teeth, FAST.teeth, Math.atan2(LANE - STAR.y, -HALF - STAR.x));
    chain.run(zero - moved() * STEP);

    // the lever lies on the cam, and the balance hangs on it until its feet are on the bars
    const part = turns - Math.floor(turns);
    const tilt = Math.asin((MAIN.y + cam.out(Math.PI / 2 - part * TAU) - LEVER.y) / (MAIN.x - LEVER.x));
    lever.rotation.z = tilt;
    const n = Math.floor(turns);
    const c = load[n % CASES]!;
    const [l, r] = [TOP + barTop(known(c)), TOP + barTop(stands[n % CASES]![1].x)];
    const lean = Math.asin((r - l) / (2 * TILE.at));
    const y = settle(LEVER.y + LEVER.long * Math.sin(tilt) - LUG, (l + r) / 2 + LEG * Math.cos(lean), 2.5);
    // (one foot is down first, and the balance turns until the other one is down as well)
    const touch = clamp((Math.max(l, r) + LEG - y) / Math.max(0.01, Math.abs(r - l) / 2));
    const turn = lean * touch * touch * (3 - 2 * touch);
    slide.position.y = balance.position.y = y;
    balance.rotation.z = turn;

    const over = f.pointer.over && !now ? under(f.pointer.x / u, f.pointer.y / u) : -1;
    for (let j = 0; j < CASES; j++) {
      const q = load[j]!;
      const up = lifted[j]!;
      up.to = j === over ? 5 : 0;
      const z = now ? up.set(up.to).x : up.step(dt);
      const [left, right] = stands[j]!;
      left.to = known(q);
      right.to = q.got;
      const w = now ? left.set(left.to).x : left.step(dt);
      const v = now ? right.set(right.to).x : right.step(dt);
      place(j);
      const { x, y } = spot;
      bodies.at(j, x, y, z);
      light.print(CASES * 2 + j, digits[known(q)]!, k.small ? 19 : 15, x - TILE.at, y + barTop(w) - (k.small ? 10 : 9), z + 54.3);
      light.print(j, asks[j]!, k.small ? 19 : 14, x, y - 15, z + 59.8);
      bars.at(j, x - TILE.at, y + barTop(w), z);
      bars.at(CASES + j, x + TILE.at, y + barTop(v), z);
      const off = q.got !== known(q);
      bars.tint(CASES + j, HUE.red, off ? 1 : 0);
      // (print on a red bar is light)
      (off ? light : dark).print(off ? CASES + j : j, digits[q.got]!, k.small ? 19 : 15, x + TILE.at, y + barTop(v) - (k.small ? 10 : 9), z + 54.3);
      if (off) dark.at(j, 0, 0, -900, 0);
      else light.at(CASES + j, 0, 0, -900, 0);
    }

    if (now) for (const q of [at.sled, at.gate]) q.set(q.to);
    const x = at.sled.step(dt);
    sled.position.x = x;
    screw.rotation.x = screwTurn(x - SLED.from, LEAD);
    version.at(0, x, -9, 31.5).show(0, k.small ? `v ${made}` : `version ${made}`).step(dt, now);
    gate.position.set(GATE.x, GATE.shut + GATE.lift * at.gate.step(dt), 0);

    const shut = at.gate.x < 0.5;
    glow = now ? Number(shut) : ease(glow, Number(shut), 5, dt);
    lamp.glow(0, glow);
    // (once it is up, the sign says nothing until the next case has been read)
    const read = Math.abs(turn) > CONTACT ? (k.small ? 'differ' : 'different') : Math.abs(lean) < CONTACT && part > HOLD.on - 0.02 && part < HOLD.up - 0.05 ? (k.small ? 'same' : 'the same') : '';
    if (read || part > HOLD.up || part < HOLD.down) signs.show(0, read);
    signs.show(1, `${passed} of ${RUN}`).show(2, shut ? 'shut' : 'open').step(dt, now);
    k.say(line);
  }

  // ------------------------------------------------------------------ what each part is
  const tell = (x: number, y: number, z: number, w: number, h: number, name: string, plain: Region['plain'], exact: Region['exact']) => k.tell({ x: x * u, y: y * u, z: z * u, w: w * u, h: h * u, name, plain, exact });
  tell(STAR.x, STAR.y + 14, 25, 184, 150, 'Step wheel', 'It moves the line on by one case and holds it still while the answers are compared.', 'Geneva wheel, 6 slots: moves for 1/3 of a turn, rests for 2/3');
  tell(FLYING.x, FLYING.y, 20, 96, 96, 'Flywheel', 'Its weight keeps the shaft turning evenly while the line starts and stops.', 'Geared 1 : 3 to the motor; four turns for every three cases');
  tell(MAIN.x + 4, MAIN.y + 22, 30, 116, 116, 'Main shaft', 'One turn is one test case. Everything else takes its time from it.', 'One shaft carries the drive pin and the cam of the balance');
  tell(-144, TOP + 4, 58, 210, 66, 'Waiting cases', 'Each one has a question and its known answer. A tap on one plants a wrong answer.', 'A labeled case: input, expected output, output of the model');
  tell(0, 16, 44, 116, 128, 'Balance', 'It rests on both bars. Level means the answers are the same; a tilt is a fault.', () => `Scored by exact match: expected ${known(load[judged % CASES]!)}, got ${load[judged % CASES]!.got}`);
  tell(0, -197, 70, 296, 78, 'Next cases', 'The set of questions stays the same for every version, so results can be compared.', 'A fixed, versioned suite, kept apart from the training data');
  tell(134, ROW, 40, 86, 78, 'Passed cases', 'How many cases in a row this version has passed.', `Release rule: ${RUN} of ${RUN}, a single failure ends the run`);
  tell(255, ROW, 40, 86, 78, 'State of the gate', 'It says whether the release may go out.', 'In CI this is the exit code: 0 passes, 1 blocks');
  const gateIs = tell(GATE.x, 14, 43, 20, 94, 'Gate', 'One wrong answer shuts it. It opens again for the next version.', 'A blocking check: no failed case is averaged away');
  const sledIs = tell(SLED.from, 0, 42, 60, 50, 'The release', 'The new version of the system. Every passed case moves it closer to the gate.', 'It ships only when the whole suite passes');

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the next fault has just been found
        while (end !== 'fault' || since < 0.09) run(0.04);
      } else {
        settled = false;
        pace = ease(pace, hurry ? 1.3 : 1, 1.8, f.dt);
        run(f.dt * pace);
      }
      draw(f, f.calm || first);
      first = false;
      gateIs.y = (gate.position.y - 47) * u;
      sledIs.x = sled.position.x * u;
      return !f.calm;
    },
    press(x, y) {
      settled = false;
      const j = under(x / u, y / u);
      if (j < 0) hurry = true;
      else load[j]!.got = load[j]!.got === known(load[j]!) ? wrong(load[j]!) : known(load[j]!);
    },
  };
}

export default { ...SIZE.m, pace: 2, begin: 0.9, build } satisfies RigModule;
