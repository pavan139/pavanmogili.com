/**
 * Agent Regression: faults are planted on purpose, one type after another, and the check has to
 * catch every one of them before a release may go out.
 *
 * A disk has eight fields, one for each type of fault, and 128 pins. Under the bar on the left a
 * wedge pushes the pins out, red. They travel over the top to the roller on the right, which
 * presses each one in, and the counter counts it. With all 128 caught the gate goes up.
 *
 * What drives what. The motor's pinion turns the disk by the teeth on its rim (4 : 1). The disk
 * carries the pins past the wedge and the roller, and the roller turns with it. When the count is
 * full, the cylinder lifts the gate, and a rack and pinion moves the release on.
 *
 * The numbers are those of the project's README: 128 injected faults of 8 types, all caught. It does
 * not say how many there were of each type or what they are called, so the fields carry no names,
 * and that all of them have 16 pins is the layout of the disk.
 */
import { circle, rrect, sector } from '../build';
import { carriage, cylinder, rail } from '../machine';
import { meshed, rackOutline, rolling, TAU } from '../mechanics';
import { clamp, type Frame, glide, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { plate, Round } from '../shared';
import { HUE, M } from '../surf';

const FIELDS = 8;
/** pins from the middle outward, and across a field */
const RINGS = [51, 64, 77, 90] as const;
const ACROSS = 4;
const PINS = FIELDS * RINGS.length * ACROSS;

// ------------------------------------------------------------------ the disk, its drive and the two stations
const DISK = { x: -68, y: 0, r: 100, teeth: 64, z: 12, t: 6 };
const FACE = DISK.z + DISK.t;
const PINION = { r: 25, teeth: 16, toward: -Math.PI / 4 };
const FLUSH = FACE + 0.9;
/** how far a planted pin stands out, and how deep a caught one lies */
const HIGH = 4.6;
const DEEP = 0.3;
/** the roller lies across the pins, along x */
const ROLLER = 12;
const AXLE = FLUSH - DEEP + ROLLER;
/** the bar that pins are planted under lies on the cover in the middle, and clears them */
const PLANTER = FACE + 9;
/** the way a pin takes to come out under the bar, as an angle */
const RISE = 0.09;
/** The disk turns clockwise by this much in a round: every pin passes both stations, and a field stands where a field stood. */
const WAY = (13 / FIELDS) * TAU;

// ------------------------------------------------------------------ the column on the right
const COLUMN = 113;
const COUNTER = { y: 94, r: 28, wide: 17.5, z: 1.4 };
const LANE = -58;
const BLOCK = { w: 52, h: 32, from: COLUMN - 32, way: 61 };
const RACK = { r: 9, teeth: 12, y: LANE - BLOCK.h / 2 - 3 };
const GATE = { lift: 36, top: LANE + BLOCK.h / 2 + 4 };

// ------------------------------------------------------------------ one round, in seconds
const RUN = 27;
const OPEN = RUN + 0.2;
const OUT = OPEN + 0.9;
const BACK = OUT + 4.6;
const SHUT = BACK + 1.4;
const END = SHUT + 1.5;

/** The angle of each pin on the disk, counted from the left the way the disk brings them round. */
const angle = (i: number): number => {
  const c = Math.floor(i / RINGS.length);
  return ((Math.floor(c / ACROSS) + 0.5 + (((c % ACROSS) + 0.5) / ACROSS - 0.5) * 0.9) / FIELDS) * TAU;
};
const radius = (i: number): number => RINGS[i % RINGS.length]!;

function build(k: Kit): Rig {
  const s = k.still;
  plate(s, 0, 0, k.w - 2, k.h - 2, { t: 6, screws: false });
  for (const x of [-171, 171]) for (const y of [-111, 111]) s.screw(x, y, 6, 2.8, M.steel);

  // ------------------------------------------------------------------ what the disk turns on, and what it passes
  s.cyl(16, 8, M.black, { at: [DISK.x, DISK.y, 6], segs: 24 });
  // (the cover in the middle stands on the axle and does not turn)
  s.cyl(33, 4, M.white, { at: [DISK.x, DISK.y, FACE + 5], bevel: 1 });
  s.label('8 fault', 12, { at: [DISK.x, 2, FACE + 9], align: 'center' });
  s.label('types', 12, { at: [DISK.x, -12, FACE + 9], align: 'center' });
  const pinionAt = [DISK.x + (DISK.r + PINION.r) * Math.cos(PINION.toward), DISK.y + (DISK.r + PINION.r) * Math.sin(PINION.toward)] as const;
  s.cyl(4, 20, M.rod, { at: [...pinionAt, 6], segs: 14 });

  // two bars across the disk: the pins are pushed out under the first one, and the second one holds the roller
  const bar = (x0: number, x1: number, z: number, screws: number, name: string) => {
    s.prism(rrect(x1 - x0, 17, 2.5), 5, M.black, { at: [(x0 + x1) / 2, 0, z], bevel: 1.1 });
    for (const d of [-1, 1]) s.cyl(1.9, 1.6, M.steel, { at: [screws, d * 4.7, z + 5], segs: 10 });
    s.label(name, 12, { at: [(x0 + x1) / 2 - 4, -4.3, z + 5], ink: 'light', align: 'center' });
  };
  // (one is screwed to the cover in the middle, the other one stands on two posts beside the disk)
  bar(-169, -92, PLANTER, -96.5, 'planted');
  bar(-29, 47, AXLE + ROLLER + 2, 42, 'check');
  for (const d of [-1, 1]) s.cyl(3, AXLE + ROLLER - 4, M.rod, { at: [42, d * 5, 6], segs: 8, bevel: 0 });
  s.box(5, 14, ROLLER + 6, M.black, { at: [38, 0, AXLE + 5], bevel: 0.8 });
  s.box(4, 14, ROLLER + 6, M.black, { at: [-27, 0, AXLE + 5], bevel: 0.8 });

  // ------------------------------------------------------------------ the counter: three drums behind a window
  s.prism(rrect(114, 52, 4), 23, M.black, { at: [COLUMN, 86, 6], bevel: 1.2, holes: [rrect(COUNTER.wide * 3 + 3, 22, 1.5).map(([x, y]) => [x, y + COUNTER.y - 86])] });
  const drumX = (i: number) => COLUMN + (1 - i) * COUNTER.wide;
  // (only the front of each drum: the rest would show above the housing)
  const drum = sector(COUNTER.r - 6, COUNTER.r, Math.PI - 0.6, Math.PI + 0.6);
  for (let i = 0; i < 3; i++) s.prism(drum, COUNTER.wide - 1, M.white, { at: [drumX(i) - COUNTER.wide / 2 + 0.5, COUNTER.y, COUNTER.z], rot: [0, Math.PI / 2, 0], bevel: 0.6 });
  s.label('of 128 caught', 12, { at: [COLUMN, 67, 29], ink: 'light', align: 'center' });

  // ------------------------------------------------------------------ the gate and the way of the release
  rail(s, 53, LANE, 174, LANE, { z: 6, w: 11, h: 6, step: 60 });
  s.slab(26, 48, 6, M.graphite, { at: [COLUMN, 33, 6], r: 2 });
  cylinder(s, 9.5, 48, { at: [COLUMN, 57, 12], rot: [0, 0, -Math.PI / 2] });
  s.cyl(3, 16, M.rod, { at: [COLUMN, RACK.y - RACK.r, 6], segs: 12 });

  // ------------------------------------------------------------------ what moves
  const disk = k.part((b) => {
    b.gear({ teeth: DISK.teeth, r: DISK.r, t: DISK.t, hub: 22, bore: 5 }, M.gray, { hubSurf: M.black });
    // the four grooves the pins stand in, and a line between two fields
    for (const r of RINGS) b.lathe([[r + 5, DISK.t + 0.3], [r - 5, DISK.t + 0.3]], M.ink, { segs: 48 });
    for (let i = 0; i < FIELDS; i++) {
      const a = (i / FIELDS) * TAU;
      b.box(53, 1.6, 0.9, M.gray, { at: [70.5 * Math.cos(a), 70.5 * Math.sin(a), DISK.t + 0.3], rot: [0, 0, a], bevel: 0 });
    }
  }, { at: [DISK.x, DISK.y, DISK.z] });
  const pinion = k.part((b) => void b.gear({ teeth: PINION.teeth, r: PINION.r, t: 7, hub: 8, bore: 3.8 }, M.brass, { hubSurf: M.turned }), { at: [...pinionAt, DISK.z] });
  // (thin lacquer: a red pin has to stay red)
  const pins = k.copies(PINS, (b) => void b.prism(circle(3.5, 0, 0, 9), HIGH + 3, { ...M.white, k: 0.3 }, { at: [0, 0, -HIGH - 3], bevel: 0.8, crease: 50 }));
  const roller = k.part((b) => {
    b.cyl(ROLLER, 58, M.steel, { at: [-24, 0, 0], rot: [0, Math.PI / 2, 0], segs: 24, bevel: 1.2, back: true });
    b.rod([-29, 0, 0], [42, 0, 0], 3, M.rod);
  }, { at: [0, 0, AXLE] });

  const digits = k.prints(30);
  const digit = Array.from({ length: 10 }, (_, q) => k.print(String(q), 17));
  /** Turns a drum of the counter, so that it shows this digit or stands between two of them. */
  function turn(drum: number, at: number): void {
    for (let q = 0; q < 10; q++) {
      const a = (((at - q + 15) % 10) - 5) * (Math.PI / 5);
      if (Math.abs(a) > 0.6) digits.at(drum * 10 + q, 0, 0, -900, 0);
      else digits.printFace(drum * 10 + q, digit[q]!, 17, drumX(drum), COUNTER.y, COUNTER.z, a, COUNTER.r + 0.2);
    }
  }

  const gate = k.part((b) => {
    // (short enough to clear the release when it is up)
    b.prism([[-4.5, GATE.top - 38], [4.5, GATE.top - 38], [4.5, GATE.top], [-4.5, GATE.top]], 18, M.steelY, { at: [0, 0, 16], bevel: 1.4 });
    b.box(18, 8, 18, M.gray, { at: [0, GATE.top, 23], bevel: 1.2 });
    b.rod([0, GATE.top, 22.5], [0, GATE.top + 55, 22.5], 3, M.rod);
  }, { at: [COLUMN, 0, 0] });
  const block = k.part((b) => {
    carriage(b, 42, 24, 11, { w: 11, at: [0, LANE, 6], screws: false });
    b.prism(rackOutline(-35, 35, 1.5, 6), 6, M.steel, { at: [0, RACK.y, 10], rot: [0, 0, Math.PI], bevel: 0.4 });
    b.slab(BLOCK.w, BLOCK.h, 12, M.white, { at: [0, LANE, 17], r: 3, bevel: 1.2 });
    b.label('release', 13, { at: [0, LANE - 4.6, 29], align: 'center' });
  });
  const small = k.part((b) => void b.gear({ teeth: RACK.teeth, r: RACK.r, t: 7, hub: 4.4, bore: 2.6 }, M.brass, { hubSurf: M.turned }), { at: [COLUMN, RACK.y - RACK.r, 9.5] });

  // ------------------------------------------------------------------ the run
  const round = new Round(END);
  // the first field is red already when the first picture is drawn
  round.at = 5;
  /** how far each drum has turned, in digits: ones, tens and hundreds */
  const counted = [0, 1, 2].map(() => new Spring(0, 0, 60));
  const lifted = new Spring(0);
  let settled = false;
  /** fields whose pins have all been pressed in: each of them is heard as the next note of a scale */
  let fields = 0;

  /** Sets every pin for this turn of the disk, and says how many of them are caught. */
  function setPins(before: number, gone: number): number {
    let caught = 0;
    for (let i = 0; i < PINS; i++) {
      const r = radius(i);
      /** how far it had to go to the first station when the round began, and how far it has come from there */
      const first = (((angle(i) - before) % TAU) + TAU) % TAU;
      const past = gone - first;
      const d = r * Math.sin(clamp(past - Math.PI, -0.4, 0));
      const out = HIGH * ramp(-RISE, RISE, past);
      // the roller lies on it from the moment its rim is as low as the pin is high
      const under = AXLE - FLUSH - (Math.abs(d) < ROLLER ? Math.sqrt(ROLLER * ROLLER - d * d) : -99);
      if (past >= Math.PI) caught++;
      // at the end they come back up, one field after another
      const wave = BACK + 0.2 + first * 0.12;
      const high = Math.min(out, under) + DEEP * ramp(wave, wave + 0.6, round.at) * Number(past > Math.PI);
      const a = Math.PI - past;
      pins.at(i, DISK.x + r * Math.cos(a), DISK.y + r * Math.sin(a), FLUSH + high);
      const done = 1 - ramp(wave, wave + 0.6, round.at);
      if (past > -RISE && past < Math.PI - 0.02) pins.tint(i, HUE.red, clamp(out / 2));
      else pins.tint(i, HUE.gray, past > Math.PI - 0.1 ? 0.8 * done : 0);
    }
    return caught;
  }

  function draw(f: Frame, now: boolean): void {
    const { at } = round;
    const gone = WAY * glide(at, RUN, 2);
    const before = round.n * WAY;
    disk.rotation.z = -(before + gone);
    pinion.rotation.z = meshed(disk.rotation.z, DISK.teeth, PINION.teeth, PINION.toward);
    // (it rolls on the pins in the middle of the ring)
    roller.rotation.x = -((before + gone) * 70) / ROLLER;
    const caught = setPins(before, gone);
    const full = Math.floor(caught / (PINS / FIELDS));
    if (full > fields && !now) k.note?.(full + 1, 0, 0, 0.5);
    fields = full;

    const back = ramp(BACK, BACK + 1.2, at);
    counted.forEach((d, i) => {
      const to = Math.floor(caught / 10 ** i);
      d.to = to;
      if (now) d.set(to);
      // each drum turns back to 0 by itself: the way is shorter
      turn(i, back > 0 ? (to % 10) * (1 - back) : d.step(f.dt));
      if (back > 0) d.set(0);
    });

    gate.position.y = GATE.lift * (ramp(OPEN, OPEN + 1, at) - ramp(SHUT, SHUT + 1, at));
    const x = BLOCK.from + BLOCK.way * (ramp(OUT, OUT + 1.2, at) - ramp(BACK, BACK + 1.3, at));
    const over = f.pointer.over && !now && Math.abs(f.pointer.x - x) < BLOCK.w / 2 && Math.abs(f.pointer.y - LANE) < BLOCK.h / 2;
    lifted.to = over ? 1.2 : 0;
    block.position.set(x + lifted.step(f.dt), 0, 0);
    small.rotation.z = rolling(COLUMN - block.position.x, RACK.r, RACK.teeth, Math.PI / 2);
    releaseIs.x = x;

    if (at > BACK) k.say('Everything goes back, and the test starts again.');
    else if (at > OPEN) k.say('The gate opens, and the next version may go to the check.');
    else if (caught === PINS) k.say('All 128 are caught, so the check can be used on a new version.');
    else if (at > RUN * 0.72) k.say('The last planted faults are on their way to the check.');
    else if (at > RUN * 0.42) k.say('The check has to find every one. A single miss would count.');
    else k.say('Faults are planted on purpose, one type after another.');
  }

  // ------------------------------------------------------------------ what each part is
  k.tell({ x: DISK.x, y: 58, z: FACE, w: 150, h: 84, name: 'Planted faults', plain: 'Every red pin is a mistake put into the agent on purpose, to test the test.', exact: 'Mutation testing: 128 injected faults, 8 fault types' });
  k.tell({ x: DISK.x, y: -58, z: FACE, w: 150, h: 84, name: 'Caught faults', plain: 'Gray pins were found by the check. None is still red down here.', exact: '128/128 detected; a case that fails anyway is not counted' });
  k.tell({ x: -130, y: 0, z: PLANTER + 5, w: 78, h: 25, name: 'Planting', plain: 'A correct run of the agent is changed in one place, so the right verdict is known.', exact: 'Faults go into a deterministic agent that makes no model calls' });
  k.tell({ x: 8, y: 0, z: AXLE + 12, w: 77, h: 25, name: 'The check', plain: 'It looks at the answer and at every step on the way to it.', exact: 'Grades answer, tool, call ID and evidence in the trace' });
  k.tell({ x: COLUMN, y: 86, z: 29, w: 114, h: 52, name: 'Counter', plain: 'How many of the planted faults the check has found in this round.', exact: '128 of 128, and 21 of 21 unchanged baseline cases pass' });
  k.tell({ x: COLUMN, y: 8, z: 24, w: 40, h: 88, name: 'Gate', plain: 'It stays shut until the check has caught every planted fault.', exact: 'In CI, a version that breaks a case ends with exit status 1' });
  const releaseIs = k.tell({ x: BLOCK.from, y: LANE, z: 29, w: BLOCK.w, h: BLOCK.h, name: 'The release', plain: 'The next version of the agent. It waits for the check.', exact: 'Missing cases block it as well' });

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // three quarters through: planted ones on top, caught ones below
        round.at = RUN * 0.6;
        draw(f, true);
        return false;
      }
      settled = false;
      round.step(f.dt);
      draw(f, false);
      return true;
    },
    press() {
      // faster through the run, or on to the next one
      if (round.at > OUT + 1.2 && round.at < BACK) round.at = BACK;
      else round.press(0);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
