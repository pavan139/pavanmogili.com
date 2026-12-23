/**
 * eventflow: a scale that weighs a stretch of time.
 *
 * The graduated bar is time. Its left part, from 0 up to 10, is the pan of a scale: the window.
 * Events are weights as high as their value, and a crane sets each one down at the time it
 * happened, whenever it arrives. When the cursor (how far the stream has come) reaches 12, the
 * total of the window is posted: 7. Then the red event arrives. It happened at 4, so it goes back
 * to 4, the needle moves on to 12, the posted 7 is struck out and 12 is posted.
 *
 * Values, sums and times are the steps in the project's README: 3 and 4 make 7 once the stream
 * is at 12, and a 5 with event time 4 makes 12. The README does not say when the 3 and the 4
 * happened, only that it was inside the window, so those two do not stand on a mark.
 */
import type { V2 } from '../build';
import { circle, rrect } from '../build';
import { SIZE, clamp, mix, ramp, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Dial, Flips, Round } from '../shared';
import { HUE, M } from '../surf';

const UNIT = 14;
/** where a time stands on the bar */
const when = (t: number) => -150 + t * UNIT;
const WINDOW = 10;
/** How far the stream has come: at first (between two marks, as nothing is known about it), and when
 * the window is posted. */
const STREAM = { from: 8.9, to: 12 };
const LATE = 2;
const EVENTS = [
  { value: 3, x: -128 },
  { value: 4, x: -48 },
  { value: 5, x: when(4) },
] as const;
const SUM = EVENTS[0].value + EVENTS[1].value;
const TOTAL = SUM + EVENTS[LATE].value;

/** Seconds from the start of a round. The first event is there already; two more come by crane. */
const TRIP = [0.3, 6.2] as const;
/** seconds from when an event arrives until the crane has set it down in its place */
const DOWN = 3.8;
const MOVE = { from: 4.5, to: 5.7 };
const STRIKE = 10.5;
const POST = 11.2;
const CLEAR = 14.3;
const END = 16.4;
/** The state for a still picture: the late event is in its place and the total is corrected. */
const TELLING = 13;

/** A weight is a stack of rings, one for each unit of its value, with a flat for the digit. */
const RING = { r: 13.5, h: 8, flat: 11.4 };
const KNOB = 9;
const tall = (value: number) => value * RING.h + KNOB;

/** top of the bar, and of the ledge where events arrive */
const TOP = -8;
const FACE = 44;
const DOOR = 138;
const DEEP = 24;
/** z at which an event is out of sight behind the wall */
const AWAY = -34;
const RAIL = 111;
/** how high the crane carries: where the knob is */
const HIGH = 90;

function build(k: Kit): Rig {
  const s = k.still;
  const ink = { c: M.inks.dark, r: 0.7, m: 0 };

  // ------------------------------------------------------------------ the scale
  s.prism([[-154, -119], [-6, -119], [-24, -40], [-136, -40]], 16, M.graphite, { bevel: 1.4 });
  for (const x of [-141, -19]) s.screw(x, -110, 16, 3, M.steel);
  const dial = new Dial(k, {
    at: [-80, -76, 16],
    r: 42,
    ticks: 15,
    long: 5,
    marks: [[0, '0'], [1 / 3, '5'], [2 / 3, '10'], [1, '15']],
    text: 'sum',
    px: 11,
  });
  for (const x of [-136, -24]) s.cyl(7, 14, M.ink, { at: [x, -44, 26], rot: [Math.PI / 2, 0, 0], segs: 20 });

  // the bar: time from 0, two units to a numeral. The pan carries it up to 10
  const bar = (b: typeof s, from: number, to: number, first: number, last: number) => {
    b.box(to - from, 21, 38, M.white, { at: [(from + to) / 2, TOP - 10.5, FACE - 19], bevel: 1.2 });
    for (let t = first; t <= last; t++) {
      const long = t % 2 === 0;
      b.box(long ? 1.3 : 0.9, long ? 7 : 4.5, 0.4, ink, { at: [when(t), TOP - (long ? 5 : 3.75), FACE], bevel: 0 });
      if (long) b.label(String(t), 10.5, { at: [when(t), TOP - 18.4, FACE], align: 'center' });
    }
  };
  bar(s, 0, 62, WINDOW + 1, 14);
  const pan = k.part((b) => {
    bar(b, -159, -1, 0, WINDOW);
    for (const x of [-136, -24]) b.rod([x, TOP - 40, 26], [x, TOP - 20, 26], 3.6, M.rod, { segs: 14 });
    // the frame of the window: open at the top and at the back, for the events to come and go
    const wide = WINDOW * UNIT;
    b.prism(rrect(wide + 2.8, 45, 2.5, when(WINDOW / 2), TOP + 21.5), 3, M.steel, { at: [0, 0, 39.5], bevel: 0.8, holes: [rrect(wide - 2.8, 39.4, 1.2, when(WINDOW / 2), TOP + 21.5)] });
    for (const x of [when(0), when(WINDOW)]) b.box(2.8, 43, 32, M.steelY, { at: [x, TOP + 21.5, DEEP], bevel: 0.7 });
  });
  s.box(46, 13, 30, M.ink, { at: [38, TOP - 27, 15], bevel: 1 });

  // ------------------------------------------------------------------ the cursor: how far the stream is
  const SLIDE = TOP - 31;
  s.rod([-42, SLIDE, FACE + 5], [64, SLIDE, FACE + 5], 1.8, M.rod, { segs: 10 });
  for (const x of [-42, 64]) s.box(5, 7, 49, M.ink, { at: [x, SLIDE, 27], bevel: 0.8 });
  const cursor = k.part((b) => {
    // a frame round the numeral it has reached, and a flag
    b.prism(rrect(19.6, 34, 2.4, 0, TOP - 16), 3, M.steel, { at: [0, 0, FACE + 4], bevel: 0.7, holes: [rrect(15.4, 28, 1.2, 0, TOP - 14)] });
    b.box(17, 7, 8, M.steel, { at: [0, SLIDE, FACE + 5], bevel: 1.2 });
    b.box(2.2, 46, 2.2, M.rod, { at: [0, TOP + 23, FACE + 5.5], bevel: 0.5 });
    b.box(32, 15, 6, M.white, { at: [0, TOP + 53, FACE + 5.5], bevel: 1.1 });
    b.label('now', 10.5, { at: [0, TOP + 49.6, FACE + 8.5], align: 'center' });
  });

  // ------------------------------------------------------------------ where events arrive
  const arch: V2[] = [[-20, 0], [20, 0]];
  for (let i = 0; i <= 12; i++) arch.push([20 * Math.cos((Math.PI * i) / 12), 36 + 20 * Math.sin((Math.PI * i) / 12)]);
  s.prism(rrect(76, 90, 5, DOOR, TOP + 33), 12, M.graphite, { bevel: 1.2, holes: [arch.map(([x, y]): V2 => [x + DOOR, y + TOP])] });
  s.box(42, 60, 1, M.ink, { at: [DOOR, TOP + 28, 0.5], bevel: 0 });
  s.label('events', 11, { at: [DOOR, TOP + 63, 12], ink: 'light', align: 'center' });
  s.box(76, 5, 42, M.steel, { at: [DOOR, TOP - 2.5, 21], bevel: 1.1 });

  // ------------------------------------------------------------------ the crane
  for (const z of [DEEP - 9, DEEP + 9]) s.rod([-176, RAIL, z], [176, RAIL, z], 2.2, M.rod, { segs: 10 });
  for (const x of [-175, 175]) s.box(9, 18, 42, M.ink, { at: [x, RAIL - 1, 21], bevel: 1.2 });
  const trolley = k.part((b) => {
    b.box(34, 9, 26, M.ink, { at: [0, RAIL - 8, DEEP], bevel: 1.2 });
    for (const x of [-10, 10]) b.lathe([[5, 0], [5, 4], [2.4, 4], [2.4, 6], [0, 6]], M.turned, { at: [x, RAIL - 1, DEEP + 10], segs: 20, bevel: 0.6 });
  });
  // a tube and a rod that slides out of it
  const mast = k.copies(2, (b) => void b.cyl(1, 1, M.rod, { bevel: 0, segs: 16 }));
  const fingers = k.copies(2, (b) => void b.prism([[0, 9], [0, 5], [6, 1], [6, -6], [3.4, -9], [8.6, -9], [9.4, -3], [9.4, 3], [4, 9]], 8, M.steelY, { at: [0, 0, -4], bevel: 0.8, back: true }));

  // ------------------------------------------------------------------ the events
  const edge = Math.acos(RING.flat / RING.r);
  const round = Array.from({ length: 27 }, (_, i): V2 => {
    const a = -Math.PI / 2 + mix(edge, Math.PI * 2 - edge, i / 26);
    return [RING.r * Math.cos(a), RING.r * Math.sin(a)];
  });
  const rings = k.copies(TOTAL, (b) => void b.prism(round, RING.h - 0.3, M.white, { rot: [-Math.PI / 2, 0, 0], bevel: 1.2, crease: 20 }));
  const knobs = k.copies(EVENTS.length, (b) => void b.lathe([[3, -0.4], [3, 3], [5, 4], [5, 7.4], [3.6, KNOB], [0, KNOB]], M.rod, { rot: [-Math.PI / 2, 0, 0], segs: 18, bevel: 0.5 }));
  const dark = k.prints(LATE, 'dark');
  const light = k.prints(1, 'light');
  const digits = EVENTS.map((e) => k.print(String(e.value), 17));
  const starts = EVENTS.map((_, i) => EVENTS.slice(0, i).reduce((n, e) => n + e.value, 0));
  for (let q = 0; q < EVENTS[LATE].value; q++) rings.tint(starts[LATE]! + q, HUE.red);
  const stand = (i: number, x: number, y: number, to: number) => {
    const { value } = EVENTS[i]!;
    // (what is all the way behind the wall waits much farther back, or it would be heard to jump to the door)
    const z = to > AWAY ? to : -900;
    for (let q = 0; q < value; q++) rings.at(starts[i]! + q, x, y + q * RING.h, z);
    knobs.at(i, x, y + value * RING.h, z);
    (i === LATE ? light : dark).print(i === LATE ? 0 : i, digits[i]!, 17, x, y + (value * RING.h) / 2, z + RING.flat + 0.3);
  };

  // ------------------------------------------------------------------ what is posted
  const BOX = { x: 98, y: -79.5, w: 160, h: 79 };
  s.prism(rrect(BOX.w, BOX.h, 5, BOX.x, BOX.y), 12, M.graphite, { bevel: 1.3 });
  s.label('posted', 11, { at: [BOX.x, BOX.y + 25, 12], ink: 'light', align: 'center', weight: 500 });
  const TILE = { w: 62, h: 40, y: BOX.y - 10 };
  const tiles = new Flips(k, 2, { w: TILE.w, h: TILE.h, px: 29 });
  [-37, 37].forEach((d, i) => {
    tiles.at(i, BOX.x + d, TILE.y, 11);
    s.prism(rrect(TILE.w + 8, TILE.h + 8, 4, BOX.x + d, TILE.y), 19, M.steel, { holes: [rrect(TILE.w + 2, TILE.h + 2, 2.4, BOX.x + d, TILE.y)], bevel: 1 });
  });
  const PIN: V2 = [BOX.x - 37 - TILE.w / 2 - 1, TILE.y - TILE.h / 2 - 1];
  const SLANT = Math.atan2(TILE.h + 2, TILE.w + 2);
  s.cyl(4.4, 36, M.rod, { at: [PIN[0], PIN[1], 0], segs: 18 });
  const bolt = k.part((b) => void b.prism(rrect(72, 5.4, 2.6, 34, 0), 3.4, M.ink, { bevel: 0.8, holes: [circle(2, 0, 0, 12)] }), { at: [PIN[0], PIN[1], 33.2] });

  // ------------------------------------------------------------------ every part at second c
  const nod = new Spring(0);
  function pose(c: number): void {
    const trip = c < TRIP[1] ? 0 : 1;
    const i = trip + 1;
    const { value, x: goal } = EVENTS[i]!;
    const t = c - TRIP[trip];
    const h = tall(value);

    // the scale: what stands in the window
    let sum = 0;
    if (c < CLEAR + 0.4) sum = EVENTS[0].value + (c > TRIP[0] + DOWN ? EVENTS[1].value : 0) + (c > TRIP[1] + DOWN ? EVENTS[LATE].value : 0);
    else if (c > END - 0.3) sum = EVENTS[0].value;
    dial.show(sum / 15);
    const sink = -Math.max(0, dial.value.x) * 5;
    pan.position.y = sink;

    // the crane goes to the door, takes the event and sets it down where it belongs
    const x = mix(mix(DOOR, goal, ramp(1.85, 3.25, t)), DOOR, ramp(4.5, 5.9, t));
    const take = ramp(0.55, 1.25, t) * ramp(2.2, 1.45, t);
    const put = ramp(3.05, DOWN, t) * ramp(4.75, 4.05, t);
    const hook = HIGH - (HIGH - TOP - h) * take - (HIGH - TOP - h - sink) * put - nod.x * (1 - Math.max(take, put));
    const grip = ramp(1.2, 1.5, t) * ramp(DOWN + 0.3, DOWN, t);
    trolley.position.x = x;
    const top = RAIL - 14;
    // (the tube and the rod come out together, each by half of the way)
    const joint = mix(top, hook + 5, 0.5);
    mast.aim(0, x, top, DEEP, x, joint, DEEP, 4.2);
    mast.aim(1, x, joint + 1, DEEP, x, hook + 5, DEEP, 2.7);
    fingers.pose(0, x + 1.6 * (1 - grip), hook, DEEP, 0, 0, 0);
    fingers.pose(1, x - 1.6 * (1 - grip), hook, DEEP, 0, Math.PI, 0);

    for (let q = 0; q < EVENTS.length; q++) {
      const e = EVENTS[q]!;
      const own = q ? c - TRIP[q - 1]! : 99;
      // they leave one after the other, from left to right, and the first one comes back
      const leaves = CLEAR + (e.x - EVENTS[0].x) * 0.0025;
      const away = ramp(leaves, leaves + 1, c) * (q ? 1 : ramp(END, END - 0.9, c));
      if (own < 1.35) stand(q, DOOR, TOP, mix(AWAY, DEEP, ramp(0, 1, own)));
      else if (own < DOWN) stand(q, x, hook - h, DEEP);
      else stand(q, e.x, TOP + sink, mix(DEEP, AWAY, away));
    }

    cursor.position.x = when(mix(STREAM.from, STREAM.to, ramp(MOVE.from, MOVE.to, c) * ramp(CLEAR + 1, CLEAR, c)));
    // (the bar is out of the way before the tile under it turns)
    bolt.rotation.z = SLANT * ramp(STRIKE, STRIKE + 0.8, c) * ramp(CLEAR + 0.8, CLEAR, c);
    tiles.show(0, c > MOVE.to - 0.1 && c < CLEAR + 0.7 ? String(SUM) : '');
    tiles.show(1, c > POST && c < CLEAR + 0.8 ? String(TOTAL) : '');
  }
  pose(0);
  dial.step(0, true);

  const clock = new Round(END);
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        clock.at = TELLING;
        pose(clock.at);
        dial.step(0, true);
        tiles.step(0, true);
        pose(clock.at);
        return false;
      }
      settled = false;
      const dt = clock.step(f.dt);
      nod.to = f.pointer.over && clamp(f.pointer.y, 40, 130) === f.pointer.y ? 5 : 0;
      nod.step(f.dt);
      pose(clock.at);
      dial.step(f.dt);
      tiles.step(dt);
      return true;
    },
    press() {
      clock.press(TRIP[0]);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
