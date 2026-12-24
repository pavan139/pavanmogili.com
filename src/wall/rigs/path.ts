/**
 * The career path: a guide that runs along its steps and on past the last one, because that one is
 * the present job. At each step stands a stack of trays, one more than at the step before: one,
 * two, three, and then four, as many as the model on the first screen has layers.
 *
 * What drives what: the motor at the left never stops. Two equal screws lie between the guide bars
 * and are geared to each other, so one always turns this way and the other one that way. A nut in
 * the red carriage closes on the first, and it goes along the steps; it lets go and closes on the
 * second, and it comes back. The gear case hands the turn on to the line shaft above as well. That
 * one turns the fluted rod at the left of each stack, and the rod the cams under the keys, so they
 * ripple all the time. As the carriage comes near a step, one of the two clutches of that step
 * closes: miter gears turn an upright screw, its nut pulls up a pair of lazy tongs, and they open
 * the stack evenly, tray by tray. The other clutch lets it down when the carriage has gone back.
 * A click calls the carriage to the nearest step for a moment.
 *
 * On a narrow page the guide is longer than the window. There one screw turns to and fro, so that
 * the carriage works where the reader looks. The line shaft has a worm at each step, which turns a
 * wheel under the stack. A crank on the wheel moves a bar up and down, and that one turns the cams,
 * so the keys make one wave with each turn of the wheel.
 *
 * The rig has no size of its own. page.css leaves room above each step on a wide page and to the
 * left of it on a narrow one (there the trays are fixed, for want of room), and the steps are
 * measured where they stand.
 */
import { path } from '../../content';
import { type Builder, rrect, sector, slot, type V2, type V3 } from '../build';
import { METRICS } from '../glyph';
import { linesOf } from '../keys';
import { LYING, motor, pillow, strokes } from '../machine';
import { screwTurn, TAU } from '../mechanics';
import { blend, clamp, eyeDistance, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips } from '../shared';
import { Group } from '../solid';
import { HUE, M, type Surf } from '../surf';

/** One step: the top left corner of its text, the width of its column, the year it began, and its nameplate. */
interface Step {
  x: number;
  y: number;
  w: number;
  year: string;
  /** the middle of the plate, its size, the size of the letters, and the name as it is broken into lines */
  plate: { x: number; y: number; w: number; h: number; px: number; lines: string[] };
}

interface Pin {
  /** where it comes out of its tray: x, and y and z from the middle of the tray */
  x: number;
  y: number;
  z: number;
  /** its place along the guide, the step it stands at, and the tray */
  s: number;
  step: number;
  tray: number;
  /** where it is in the ripple */
  phase: number;
  /** how far the pointer has drawn it out, 0 to 1 */
  up: Spring;
}

// Everything is drawn in units: 1 px each on a wide page, less on a narrow one.

/** all shafts lie at this height over the wall */
const AXIS = 17;
/** the two lead screws of a wide page, and how far from the middle of the guide they lie */
const SCREW = { r: 3.8, lead: 32, y: 4.1 };
/** the one of a narrow page, which is drawn smaller */
const SINGLE = { r: 4.8, lead: 46, y: 0 };
/** the upright screws: steep ones with several threads, so that they turn calmly */
const LIFT = { r: 3.2, lead: 48, starts: 3 };
/** the line shaft runs this far above the lead screw, and turns so far in a second */
const SHAFT = { y: 24, r: 2.4, turn: 8.8 };
/** (wide) the cams under the keys, and the fluted rods that turn them: so far in a second */
const CAMS = 6.4;
/** (narrow) the line shaft: how far it runs from the lead screw, and from the wall */
const SIDE = { y: 20, z: 12, r: 1.9 };
/** (narrow) The wheel under each stack: its middle from that of the foot, its teeth, how far out its
    crank pin sits, how long the rod is, and how far it turns in a second. The bar that it moves runs
    at `bar` from the middle. */
const WHEEL = { x: -3.9, y: -40, teeth: 16, r: 21, starts: 4, crank: 8.5, rod: 45, bar: 24.4, z: 15, turn: 4.6 };
/** the stacks stand this far above the lead screw */
const BASE = 38;
const CARRIAGE = { w: 56, h: 31, back: 10, front: 33 };
/** a tray: how far it leans back, its depth and thickness, the distance to the next with the stack open and shut */
const TRAY = { tilt: 0.87, d: 26, t: 8, open: 26, shut: 14, lift: 17 };
/** the bars of the lazy tongs: how long they are, and at what height the lowest joints slide */
const TONGS = { long: 30, foot: TRAY.lift - TRAY.open / 2 };
/** the pins in a tray: rows, the distance between two of them, and how far they come out */
const PIN = { rows: 4, pitch: 6, low: 2.2, high: 10.5 };
/** about how far apart the feet of the guide stand */
const SPAN = 130;
/** The top speed of the carriage, in px a second: along the steps, and to keep up with the reader on a
    narrow page. Where it passes a step it has this share of it. */
const SPEED = { wide: 340, narrow: 215, most: 520 };
const EASY = 0.5;
/** (wide) it goes on past the last step by this much, and takes about so many seconds to turn round */
const PAST = 96;
const ROUND = 0.36;
/** (wide) a stack opens from so many seconds before the carriage passes it to so many, and shuts so long after it came back past it */
const OPEN = { from: 1.25, to: 0.08 };
const SHUT = { from: 0.3, to: 1.5 };
/** called by a click it hurries this much, and stays for so many seconds */
const HURRY = 2;
const STAY = 2;
/** (narrow) the carriage keeps this far from the upper and the lower edge of the window */
const HEAD = 112;
const FOOT = 70;
const TEETH = 8;
/** how thick a nameplate is */
const PLATE = 5;
/** the keys lean back toward the dark, so they are a little less of a mirror than other steel */
const KEYS: Surf = { ...M.white, m: 0.5, r: 0.5 };

/** Where the steps are, from the middle of the slot. */
function measure(k: Kit): Step[] {
  if (k.slot) {
    const box = k.slot.getBoundingClientRect();
    return [...k.slot.querySelectorAll('[data-stop]')].map((el) => {
      const r = el.getBoundingClientRect();
      const org = el.querySelector<HTMLElement>('.org')!;
      const p = org.getBoundingClientRect();
      const css = getComputedStyle(org);
      return {
        x: r.left - box.left - k.w / 2,
        y: box.top + k.h / 2 - r.top,
        w: r.width,
        year: el.textContent?.match(/\d{4}/)?.[0] ?? '',
        plate: { x: p.left + p.width / 2 - box.left - k.w / 2, y: box.top + k.h / 2 - p.top - p.height / 2, w: p.width, h: p.height, px: parseFloat(css.fontSize), lines: linesOf(org, css) },
      };
    });
  }
  // the bench has no text: four columns, or four rows if it is narrow
  const n = path.length;
  const gap = 58;
  const plate = (x: number, y: number, w: number, name: string) => ({ x, y, w, h: 54, px: 22, lines: [name] });
  if (k.w < 900)
    return path.map((step, i) => {
      const y = k.h * (0.5 - i / n);
      return { x: -k.w / 2, y, w: k.w, year: step.start, plate: plate(22, y - 27, k.w - 44, step.org) };
    });
  const w = (k.w - gap * (n - 1)) / n;
  return path.map((step, i) => {
    const x = i * (w + gap) - k.w / 2;
    return { x, y: k.h / 2, w, year: step.start, plate: plate(x + w / 2, k.h / 2 - 149, w, step.org) };
  });
}

/** One round of the carriage on a wide page, in moments TICK seconds apart. */
interface Course {
  /** where it is at each of them */
  at: Float32Array;
  /** how long a round takes, in seconds, and when it passes each step on its way there and on its way back */
  long: number;
  there: number[];
  back: number[];
}
const TICK = 1 / 120;

/** Along the steps, a little slower where it passes one, to `far` and back to the first. */
function course(stops: readonly number[], far: number): Course {
  const first = stops[0]!;
  let way: number[] = [];
  for (let x = first; x < far; ) {
    way.push(x);
    x += SPEED.wide * mix(EASY, 1, ramp(0, 90, Math.min(...stops.map((s) => Math.abs(s - x))))) * TICK;
  }
  for (let x = far; x > first; x -= SPEED.wide * TICK) way.push(x);
  // it turns round softly: each place becomes the mean of those before and after it, twice
  const n = way.length;
  const half = Math.round(ROUND / TICK / 2);
  for (let k = 0; k < 2; k++) {
    const was = way;
    let sum = 0;
    for (let i = -half; i <= half; i++) sum += was[(i + n) % n]!;
    way = was.map((_, i) => {
      const mean = sum / (half * 2 + 1);
      sum += was[(i + half + 1) % n]! - was[(i - half + n) % n]!;
      return mean;
    });
  }
  const low = Math.min(...way);
  const high = Math.max(...way);
  const start = way.indexOf(low);
  const at = Float32Array.from(way, (_, i) => first + ((way[(i + start) % n]! - low) / (high - low)) * (far - first));
  /** the moment it passes a place, before or after it is at the far end */
  const when = (s: number, d: -1 | 1): number => {
    let i = at.indexOf(Math.max(...at));
    while (i > 0 && i < n - 1 && at[i]! > s) i += d;
    return i * TICK;
  };
  return { at, long: n * TICK, there: stops.map((s) => when(s, -1)), back: stops.map((s) => when(s, 1)) };
}

/** Where the carriage is at a moment of its round. */
function placeAt({ at }: Course, t: number): number {
  const i = t / TICK;
  const j = Math.floor(i) % at.length;
  return mix(at[j]!, at[(j + 1) % at.length]!, i - Math.floor(i));
}

/** The outline of a shaft with six flutes: what slides on it turns with it. */
const fluted = (r: number): V2[] =>
  Array.from({ length: 24 }, (_, i) => {
    const a = ((i + 0.5) / 24) * TAU;
    const q = i % 4 < 2 ? r : r * 0.7;
    return [q * Math.cos(a), q * Math.sin(a)];
  });

/** A screw with several threads about z, from z = 0. */
function screwed(b: Builder, { r, lead, starts }: typeof LIFT, long: number, step: number): void {
  b.cyl(r * 0.74, long, M.rod, { segs: 10, bevel: 0 });
  for (let i = 0; i < starts; i++) b.helix(r * 0.74, r * 0.27, long, long / lead, M.rod, { phase: (i / starts) * TAU, step, radial: 4 });
}

/** A miter gear about z whose cone points at 0, 0, 0. */
function miter(b: Builder, r: number, face: number): void {
  b.lathe([[r * 0.55, -r * 1.25], [r, -r * 1.02], [r - face, face - r], [r * 0.3, face - r]], M.brass, { bevel: 0.3, segs: 18 });
  const mid = r - face / 2;
  for (let i = 0; i < TEETH; i++)
    b.in({ rot: [0, 0, (i / TEETH) * TAU] }, (q) =>
      void q.in({ at: [mid, 0, -mid], rot: [0, Math.PI / 4, 0] }, (p) => p.prism(rrect(face * 1.3, ((Math.PI * r) / TEETH) * 0.84), r * 0.2, M.brass, { bevel: 0 })),
    );
}

/** A tray around 0, `w` wide, its middle at height z. */
function tray(b: Builder, w: number, z: number): void {
  b.in({ at: [0, 0, z], rot: [-TRAY.tilt, 0, 0] }, () => {
    b.box(w, TRAY.d, TRAY.t, M.graphite, { at: [0, 0, -TRAY.t / 2], bevel: 1 });
    // a steel edge, so that a tray shows on a dark wall too
    b.box(w, 1.6, TRAY.t - 1.5, M.steel, { at: [0, -TRAY.d / 2 - 0.4, -TRAY.t / 2], bevel: 0.5 });
  });
}

function build(k: Kit): Rig {
  const steps = measure(k);
  const last = steps.length - 1;
  const wide = last > 0 && steps[1]!.x > steps[0]!.x + 1;

  // ------------------------------------------------------------------ where things go
  const eye = eyeDistance(window.innerHeight);
  /** how far aside a thing at height z has to stand to be seen in front of x */
  const lean = (x: number, z: number) => (-(x + (k.left - k.right) / 2) * z) / eye;
  /** (narrow) the gap at the edge of the window, 5 px where the carriage appears */
  const edge = 5 + lean(-k.w / 2 - k.left, 24);
  const u = wide ? 1 : clamp((k.left + 36 - edge) / 84, 0.5, 0.8);
  const lead = wide ? SCREW : SINGLE;
  /** the line the lead screw runs along, and a place on it `s` px from the middle of the slot */
  const line = wide ? k.h / 2 - 84 : edge + 16 * u - k.w / 2 - k.left;
  const on = (s: number): V3 => (wide ? [s, line, 0] : [line, -s, 0]);
  /** the guide's own frame: x along it, y toward the stacks */
  const along = { at: on(0), rot: [0, 0, wide ? 0 : -Math.PI / 2] as V3, scale: u };

  /** a stack from its left guide bar to the end of its lazy tongs, and its trays between the two */
  const stackW = wide ? clamp(steps[0]!.w * 0.66, 160, 230) : 41;
  /** farther from the wall where there is room for the shadow */
  const trayZ = wide ? 38 : 22;
  const guideX = wide ? 6 - stackW / 2 : -stackW / 2 - 5;
  const guideZ = wide ? 30 : trayZ;
  const tongsX = stackW / 2 - 14;
  const trayW = wide ? tongsX - 19 - (guideX + 9) : stackW;
  const trayX = wide ? guideX + 9 + trayW / 2 : 0;
  const cols = Math.min(17, Math.floor((trayW - (wide ? 10 : 4)) / PIN.pitch));
  /** from one key to the next along the tray: the keys grow a little wider with it */
  const pitch = Math.max(PIN.pitch, (trayW - (wide ? 10 : 4)) / cols);
  /** the middle of the foot of each stack, and its place along the guide */
  const stands = steps.map(({ x, y }, i) =>
    wide ? { x: x + lean(x, trayZ + 9) + stackW / 2, y: line + BASE } : { x: line + (27 + stackW / 2) * u, y: y - (i * TRAY.open + 40) * u },
  );
  const stops = stands.map((p) => (wide ? p.x : -p.y));
  const first = stops[0]!;
  const end = stops[last]!;
  /** how high tray `l` of a stack hangs when the stack is open this far (0 to 1) */
  const hang = (l: number, open: number) => (wide ? TONGS.foot + (l + 0.5) * mix(TRAY.shut, TRAY.open, open) : TRAY.lift + l * TRAY.open);

  // ------------------------------------------------------------------ what never moves
  const from = (wide ? first - stackW / 2 + 2 : -k.h / 2 - 2) / u;
  // (on a wide page it is seen to end where the text does: the lift runs down the margin)
  const to = (wide ? k.w / 2 + lean(k.w / 2, 27) - 1 : k.h / 2 + 8) / u;
  /** half the distance between the guide bars, and where they and the screw begin */
  const bar = wide ? 11 : 8;
  const begin = from + (wide ? 46 : 0);
  /** (wide) the axes of the upright screws and of the fluted rods, and the round of the carriage */
  const axes = stands.map((p) => p.x + tongsX);
  const posts = stands.map((p) => p.x + guideX * u);
  const far = wide ? Math.min(end + PAST, to - 40) : end;
  const trip = wide ? course(stops, far) : null;
  k.still.in(along, (b) => {
    for (const d of [-1, 1]) b.rod([begin, d * bar, AXIS], [to, d * bar, AXIS], 2.7, M.rod, { segs: 14 });
    for (const x of [begin + 2, to - 2]) {
      b.slab(6, wide ? 34 : 38, 27, M.graphite, { at: [x, wide ? 0 : 6.5, 0], r: 2.5, bevel: 1.2 });
      if (wide) b.box(7.6, 17, 9.4, M.brass, { at: [x, 0, AXIS], bevel: 0.8 });
      else b.cyl(6.4, 7.6, M.brass, { at: [x - 3.8, 0, AXIS], rot: LYING, bore: lead.r, segs: 18, bevel: 0.5, back: true });
    }
    const foot = (x: number) => {
      b.slab(14, bar * 2 + 9, 3, M.graphite, { at: [x, 0, 0], r: 2.5, bevel: 0.8 });
      for (const d of [-1, 1]) b.box(9, 4, AXIS - 2, M.graphite, { at: [x, d * bar, (AXIS - 2) / 2 + 1], bevel: 0.5 });
    };
    if (!wide) {
      // under each stack, and as many more as it takes to the next one
      stops.forEach((s, i) => {
        const here = s / u + 3;
        foot(here);
        const next = i < last ? stops[i + 1]! / u + 3 : to;
        const n = Math.round((next - here) / SPAN);
        for (let j = 1; j < n; j++) foot(mix(here, next, j / n));
      });
      return;
    }
    motor(b, 26, 29, { at: [from + 30, 0, AXIS - 13], shaft: 4 });
    for (const d of [-1, 1]) b.box(5, 5, AXIS - 13, M.graphite, { at: [from + (d > 0 ? 25 : 6), 0, (AXIS - 13) / 2], bevel: 0 });
    // the case with the gears that connect the motor, the screw, and the line shaft
    const deck = begin - 8.5;
    b.slab(12, 52, 30, M.black, { at: [deck, 10, 0], r: 2.5, bevel: 1.2 });
    for (const y of [-12, 32]) b.screw(deck, y, 30, 2, M.steel);
    b.cyl(4.2, 16, M.brass, { at: [deck - 8, SHAFT.y, AXIS], rot: LYING, segs: 16, bevel: 0.5, back: true });
    b.rod([posts[0]! - 12, SHAFT.y, AXIS], [to, SHAFT.y, AXIS], SHAFT.r, M.rod, { segs: 12 });
    pillow(b, to - 8, SHAFT.y, 0, SHAFT.r, AXIS, { deep: 8 });
    const all = Math.round((to - begin) / SPAN);
    for (let i = 0; i < all; i++) {
      const x = begin + 24 + i * SPAN;
      foot(x);
      // (every other foot has a bearing for the line shaft, which keeps clear of what sits on it)
      if (i % 2) continue;
      const near = [...axes, ...posts].reduce((best, s) => (Math.abs(s - x) < Math.abs(best - x) ? s : best));
      const clear = axes.includes(near) ? 32 : 17;
      pillow(b, Math.abs(near - x) < clear ? near + (x < near ? -clear : clear) : x, SHAFT.y, 0, SHAFT.r, AXIS, { deep: 8 });
    }
    // the scale along which the carriage goes
    b.slab(to - begin - 8, 8, 4, M.steel, { at: [(begin + 8 + to) / 2, -22, 0], r: 1, bevel: 0.7 });
    const n = Math.floor((to - begin - 24) / 6);
    strokes(b, begin + 14, begin + 14 + n * 6, n, 5, { at: [0, -18.6, 4] });
  });
  stands.forEach(({ x, y }, i) =>
    k.still.in({ at: [x, y, 0], scale: u }, (b) => {
      const top = hang(i, 1) + 15;
      if (wide) {
        // the miter gears between the line shaft and the fluted rod run in a case of their own
        b.slab(16, 19, 37, M.black, { at: [guideX, SHAFT.y - BASE + 2.5, 0], r: 2.5, bevel: 1.1 });
        for (const y of [-6, 6]) b.screw(guideX, SHAFT.y - BASE + 2.5 + y, 37, 1.6, M.steel);
        b.cyl(4, 19, M.brass, { at: [guideX - 9.5, SHAFT.y - BASE, AXIS], rot: LYING, segs: 16, bevel: 0.5, back: true });
        b.cyl(4.8, 3, M.brass, { at: [guideX, -2.4, guideZ], rot: [-Math.PI / 2, 0, 0], segs: 16, bevel: 0.6 });
      } else {
        // the bearing of the line shaft, on which the rod of the stack stands, and that of the wheel
        b.slab(12, 12, 28, M.black, { at: [guideX + 0.8, -7, 0], r: 2, bevel: 1 });
        b.cyl(4.4, 3, M.brass, { at: [guideX, -1.4, guideZ], rot: [-Math.PI / 2, 0, 0], segs: 14, bevel: 0.5 });
        b.cyl(6, 8, M.black, { at: [WHEEL.x, WHEEL.y, 0], segs: 14, bevel: 0 });
      }
      b.rod([guideX, top - 2, guideZ], [guideX, top + 2, guideZ], 3.6, M.ink, { segs: 14 });
      if (wide) {
        // the bridge that carries the upright screw, and in which the lowest joints of the tongs slide
        const { foot } = TONGS;
        for (const d of [-1, 1]) b.cyl(2.8, 11, M.rod, { at: [tongsX + d * 14, foot, 0], segs: 12 });
        b.box(38, 9, 14, M.graphite, { at: [tongsX, foot, 17], bevel: 1.1 });
        b.box(31, 2.6, 0.6, M.ink, { at: [tongsX, foot, 24], bevel: 0 });
        for (const d of [-1, 1]) b.cyl(4.6, 11.4, M.brass, { at: [tongsX, foot + 5.7, AXIS], rot: [Math.PI / 2, 0, 0], segs: 14, bevel: 0.4, back: d > 0 });
      } else
        for (let l = 0; l <= i; l++) {
          b.in({ at: [0, hang(l, 1), 0] }, () => tray(b, trayW, trayZ));
          b.box(8, 7, 9, M.ink, { at: [guideX, hang(l, 1) + 5, guideZ], bevel: 0.8 });
          // the guide of the bar
          b.box(7, 6, 10, M.ink, { at: [WHEEL.bar - 0.6, hang(l, 1) + 3, WHEEL.z], bevel: 0.8 });
        }
    }),
  );

  // the nameplates: the letters stand on blackened steel, as on the plate of a maker
  for (const { plate: p } of steps)
    k.still.in({ at: [p.x, p.y, 0] }, (b) => {
      b.slab(p.w, p.h, PLATE, M.black, { r: 4, bevel: 1.1 });
      for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(x * (p.w / 2 - 8), y * (p.h / 2 - 8), PLATE, 2.5, M.steel);
      const line = p.px * 1.25;
      p.lines.forEach((text, i) =>
        b.letters(text, p.px, 3.2, M.sign, { at: [0, ((p.lines.length - 1) / 2 - i) * line - p.px * METRICS.cap * 0.5, PLATE], align: 'center', track: -0.012, bevel: 0.55, side: M.signSide }),
      );
    });

  // ------------------------------------------------------------------ what moves
  const guide = new Group();
  guide.position.set(...on(0));
  guide.rotation.z = along.rot[2];
  guide.scale.setScalar(u);
  k.root.add(guide);
  /** the lead screws: two that turn against each other, or one that turns to and fro */
  const screws = k.copies(
    wide ? 2 : 1,
    (b) => {
      b.cyl(lead.r * 0.76, to - begin, M.ink, { rot: LYING, segs: 10, bevel: 0 });
      b.thread(lead.r, lead.lead, to - begin, M.steel, { rot: LYING, segs: 10, deep: lead.r * 0.4 });
    },
    guide,
  );
  /** the fluted rods, a unit long, and (narrow) after them the bars that the cranks move */
  const rods = k.copies(steps.length * (wide ? 1 : 2), (b) => void b.prism(fluted(wide ? 3 : 2.6), 1, M.rod, { bevel: 0, crease: 20 }));
  stands.forEach(({ x, y }, i) => {
    for (const o of wide ? [i * 4] : [i * 4, (steps.length + i) * 4]) {
      const isBar = o >= steps.length * 4;
      rods.x[o] = u;
      rods.z[o + 1] = -u;
      rods.x[o + 1] = rods.x[o + 2] = rods.y[o + 1] = rods.z[o] = rods.z[o + 2] = 0;
      rods.y[o + 2] = (hang(i, 1) + (isBar ? 24 : 18)) * u;
      rods.x[o + 3] = x + (isBar ? WHEEL.bar : guideX) * u;
      rods.y[o + 3] = y - 3 * u;
      rods.z[o + 3] = (isBar ? WHEEL.z : guideZ) * u;
    }
  });
  /** (narrow) from tooth to tooth of the wheels, and how far a turn of the line shaft takes them */
  const tooth = (TAU * WHEEL.r) / WHEEL.teeth;
  const worm = { r: 3.3, lead: tooth * WHEEL.starts, starts: WHEEL.starts };
  const runner = wide
    ? null
    : k.part(
        (b) => {
          b.cyl(SIDE.r, to - begin, M.rod, { rot: LYING, segs: 8, bevel: 0 });
          // (the tooth of a wheel is in the middle of its worm, between two threads)
          for (const { y } of stands) b.in({ at: [-y / u - WHEEL.y - tooth * 1.5 - begin, 0, 0], rot: LYING }, () => screwed(b, worm, tooth * 3, 9));
        },
        { at: [begin, SIDE.y, SIDE.z] },
        guide,
      );
  const wheels = wide
    ? null
    : k.copies(steps.length, (b) => {
        b.gear({ teeth: WHEEL.teeth, r: WHEEL.r, t: 5, spokes: 5, hub: 5, rim: 3.2, spokeWidth: 2.6 }, M.brass, { at: [0, 0, -2.5], hubSurf: M.turned, bevel: 0.5 });
        b.prism(slot(0, 0, WHEEL.crank, 0, 7, 6), 2, M.black, { at: [0, 0, 2.6], bevel: 0.4 });
        b.cyl(2.8, 6, M.turned, { at: [WHEEL.crank, 0, 2.6], segs: 12, bevel: 0.5 });
      });
  const links = wide
    ? null
    : k.copies(steps.length, (b) => {
        b.prism(slot(0, 0, WHEEL.rod, 0, 6.4, 6), 2.4, M.steel, { bevel: 0.6, back: true });
        b.cyl(2.4, 7, M.turned, { at: [WHEEL.rod, 0, -3.4], segs: 12, bevel: 0.5 });
      });

  const count = (steps.length * (steps.length + 1)) / 2;
  /** the first tray of a stack, in a list of all trays */
  const firstOf = (step: number) => (step * (step + 1)) / 2;
  const miterR = 6.6;
  /** of each step: two gears that sit loose on the line shaft, one at each side of the upright screw, the sleeves
      that turn with the shaft and can take one of them along, and the upright screw */
  const clutches = wide
    ? k.copies(steps.length * 2, (b) => {
        b.in({ rot: [0, -Math.PI / 2, 0] }, (q) => miter(q, miterR, 3.2));
        b.cyl(4.8, 6, M.turned, { at: [miterR * 1.2, 0, 0], rot: LYING, segs: 16, bevel: 0.6 });
      })
    : null;
  const sleeves = wide
    ? k.copies(steps.length * 2, (b) => {
        b.cyl(4.6, 7, M.black, { at: [-3.5, 0, 0], rot: LYING, segs: 12, bevel: 0.4, back: true });
        for (let i = 0; i < 8; i++) b.in({ rot: [(i / 8) * TAU, 0, 0] }, (q) => void q.prism(rrect(6, 1.7), 1.6, M.steel, { at: [0, 0, 4.2], bevel: 0 }));
      })
    : null;
  const uprights = wide
    ? stands.map(({ x, y }, i) =>
        k.part(
          (b) => {
            const low = BASE - SHAFT.y + TONGS.foot;
            const high = BASE - SHAFT.y + hang(i, 1) + 12;
            b.in({ rot: [Math.PI / 2, 0, 0] }, (q) => miter(q, miterR, 3.2));
            b.rod([0, miterR, 0], [0, low + 6, 0], 2.2, M.rod, { segs: 10 });
            b.in({ at: [0, low + 6, 0], rot: [-Math.PI / 2, 0, 0] }, () => screwed(b, LIFT, high - low - 6, 9));
            b.cyl(3.6, 3, M.black, { at: [0, high, 0], rot: [-Math.PI / 2, 0, 0], segs: 14, bevel: 0.6 });
          },
          { at: [x + tongsX, y - BASE + SHAFT.y, AXIS] },
        ),
      )
    : [];
  /** the nut that pulls the top joint of the tongs */
  const nuts = wide
    ? k.copies(steps.length, (b) => {
        b.box(11, 9, 11, M.brass, { bevel: 1 });
        b.cyl(1.8, 19, M.turned, { at: [0, 0, 5], segs: 10, bevel: 0.4 });
      })
    : null;
  const tongs = wide
    ? k.copies(count * 2, (b) => {
        const half = TONGS.long / 2;
        const outline: V2[] = slot(-half, 0, half, 0, 5, 4);
        b.prism(outline, 2, M.steel, { bevel: 0.5, back: true });
        for (const x of [-half, half]) b.cyl(1.4, 3.4, M.turned, { at: [x, 0, 0], segs: 8, bevel: 0 });
      })
    : null;
  const trays = wide
    ? k.copies(count, (b) => {
        b.in({ at: [trayX, 0, 0] }, () => tray(b, trayW, trayZ));
        // the bush on the guide bar, and the lug that hangs on the middle joint of the tongs
        b.cyl(4.2, 9, M.brass, { at: [guideX, 4.5, guideZ], rot: [Math.PI / 2, 0, 0], segs: 14, bevel: 0.5, back: true });
        b.box(8, 5, 5, M.graphite, { at: [guideX + 7, 0, guideZ + 1], bevel: 0.6 });
        const right = trayX + trayW / 2 - 3;
        b.box(tongsX + 4.5 - right, 8, 3, M.graphite, { at: [(tongsX + 4.5 + right) / 2, 0, 33.5], bevel: 0.7 });
        b.cyl(2.4, 1.6, M.turned, { at: [tongsX, 0, 35], segs: 12, bevel: 0.4 });
      })
    : null;

  const cos = Math.cos(TRAY.tilt);
  const sin = Math.sin(TRAY.tilt);
  const pins: Pin[] = [];
  stands.forEach((p, step) => {
    for (let l = 0; l <= step; l++)
      for (let r = 0; r < PIN.rows; r++)
        for (let c = 0; c < cols; c++) {
          const x = trayX + (c - (cols - 1) / 2) * pitch;
          const back = (r - (PIN.rows - 1) / 2) * PIN.pitch;
          pins.push({ x: p.x + x * u, y: p.y + back * cos * u, z: (trayZ - back * sin) * u, s: stops[step]! + (wide ? x : 0), step, tray: l, phase: x / 11 + r * 0.5 + l * 1.1 - (wide ? 0 : (step * TAU) / 4), up: new Spring(0, 0, 260) });
        }
  });
  const side = PIN.pitch * 0.82;
  const field = k.copies(pins.length, (b) => void b.in({ scale: u }, () => b.prism(rrect(pitch - PIN.pitch + side, side), PIN.high, KEYS, { at: [0, 0, -PIN.high], bevel: 0.5, crease: 100 })));
  pins.forEach((p, i) => field.pose(i, p.x, p.y, p.z, -TRAY.tilt, 0, 0));

  const { w, h, back, front } = CARRIAGE;
  const carriage = k.part(
    (b) => {
      // a saddle that runs on the two bars, with the nut of the screw in its ends
      b.slab(w - 4, h, front - back - 6, M.graphite, { at: [0, 0, back], r: 3, bevel: 1.2, back: true });
      for (const d of [-1, 1]) {
        for (const e of [-1, 1]) b.cyl(4.6, 4, M.brass, { at: [d > 0 ? w / 2 - 2.6 : -w / 2 - 1.4, e * bar, AXIS], rot: LYING, segs: 14, bevel: 0.5, back: true });
        if (wide) b.box(5.5, 12.4, 10, M.brass, { at: [d * (w / 2 + 0.1), 0, AXIS], bevel: 0.8 });
        else b.cyl(6, 5.5, M.brass, { at: [d > 0 ? w / 2 - 2.6 : -w / 2 - 2.9, 0, AXIS], rot: LYING, segs: 16, bevel: 0.6, back: true });
      }
      b.slab(w - 2, h, 6, M.red, { at: [0, 0, front - 6], r: 4, bevel: 1.4, holes: wide ? [rrect(38, 15)] : [] });
      for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(x * (w / 2 - 5.4), y * (h / 2 - 4.6), front, 1.8, M.steel);
    },
    undefined,
    guide,
  );
  const year = wide ? new Flips(k, 1, { w: 36, h: 13, px: 12 }, carriage).at(0, 0, 0, front - 8) : null;

  // ------------------------------------------------------------------ what happens
  /** the step it was called to, or -1, where the page was then, and for how long it has been there */
  let called = -1;
  let seen = 0;
  let stay = 0;
  let placed = false;
  /** how far the lead screw has gone on, in units, and how far the cams and the line shaft are turned */
  let thread = 0;
  let cams = 0;
  let shaft = 0;
  // (wide) the round: how far it is, how fast it goes on, and where it was called to
  let clock = 0;
  let speed = 1;
  let aim = 0;
  // (narrow) the way between the edges of the window: how far along it is, 0 to 1, and in which direction it goes
  const run = new Spring(first, first, 20, 1);
  let goal = first;
  let share = 0;
  let way = 1;
  const open = stops.map(() => 1);

  /** (wide) How far a stack is open then. The first one never shuts: the carriage is always past it. */
  const openAt = (step: number, t: number): number => {
    if (!step) return 1;
    const { there, back, long } = trip!;
    const gone = back[step]!;
    const up = ramp(there[step]! - OPEN.from, there[step]! - OPEN.to, t) * (1 - ramp(gone + SHUT.from, gone + SHUT.to, t));
    // (what is left of the round before)
    return 1 - (1 - up) * ramp(gone + SHUT.from - long, gone + SHUT.to - long, t);
  };

  /** Everything that turns, and the tongs and the trays. The thread of the lead screw has gone on by `way`. */
  function drive(way: number): void {
    const turn = screwTurn(way, lead.lead) % TAU;
    for (let i = 0; i < screws.max; i++) screws.pose(i, begin, i ? -lead.y : lead.y, AXIS, i ? -turn : turn, 0, 0);
    if (wide) {
      const [c, d] = [Math.cos(cams) * u, Math.sin(cams) * u];
      for (let i = 0; i < stops.length; i++) {
        const o = i * 4;
        rods.x[o] = c;
        rods.x[o + 1] = rods.z[o] = -d;
        rods.z[o + 1] = -c;
      }
    } else {
      runner!.rotation.x = screwTurn(cams * WHEEL.r, worm.lead) % TAU;
      stands.forEach(({ x, y }, i) => {
        // (each is a quarter turn on from the one above it, which is a whole number of teeth)
        const a = cams + (i * TAU) / 4;
        const pinX = WHEEL.x + WHEEL.crank * Math.cos(a);
        const pinY = WHEEL.y + WHEEL.crank * Math.sin(a);
        const up = Math.sqrt(WHEEL.rod ** 2 - (WHEEL.bar - pinX) ** 2);
        wheels!.pose(i, x + WHEEL.x * u, y + WHEEL.y * u, SIDE.z * u, 0, 0, a, u);
        links!.pose(i, x + pinX * u, y + pinY * u, (SIDE.z + 5.2) * u, 0, 0, Math.atan2(up, WHEEL.bar - pinX), u);
        rods.y[(stops.length + i) * 4 + 3] = y + (pinY + up - 3) * u;
      });
    }
    rods.moved();
    if (!wide) return;
    stands.forEach(({ x, y }, step) => {
      const axis = axes[step]!;
      const p = mix(TRAY.shut, TRAY.open, open[step]!);
      const spread = Math.sqrt(TONGS.long ** 2 - p * p);
      const top = y + hang(step, open[step]!);
      const up = screwTurn(top - y - hang(step, 0), LIFT.lead);
      uprights[step]!.rotation.y = up;
      const high = line + SHAFT.y;
      clutches!.pose(step * 2, axis, high, AXIS, -up + Math.PI / TEETH, 0, 0);
      clutches!.pose(step * 2 + 1, axis, high, AXIS, -up + Math.PI / TEETH, Math.PI, 0);
      sleeves!.pose(step * 2, axis + 18.4, high, AXIS, shaft, 0, 0);
      sleeves!.pose(step * 2 + 1, axis - 18.4, high, AXIS, shaft, 0, 0);
      nuts!.at(step, axis, top, AXIS);
      for (let l = 0; l <= step; l++) {
        const i = firstOf(step) + l;
        const at = y + hang(l, open[step]!);
        trays!.at(i, x, at, 0);
        const a = Math.atan2(p, spread);
        tongs!.pose(i * 2, axis, at, 25.2, 0, 0, a);
        tongs!.pose(i * 2 + 1, axis, at, 28.4, 0, 0, -a);
      }
    });
  }

  /** (narrow) To and fro in the part of the guide that can be seen. */
  function roam(f: Frame): void {
    const view = window.innerHeight;
    /** the upper edge of the window, along the guide */
    const edge = f.seen * (view + k.h) - view - k.h / 2;
    const low = clamp(edge + HEAD, first, end);
    const high = clamp(edge + view - FOOT, first, end);
    if (called < 0) {
      let near = Infinity;
      for (const s of stops) near = Math.min(near, Math.abs(s - goal));
      share += (way * SPEED.narrow * mix(EASY, 1, ramp(0, 50, near)) * f.dt) / Math.max(high - low, 150);
      if (share > 1 || share < 0) way = share > 1 ? -1 : 1;
      share = clamp(share);
    }
    const wish = called >= 0 ? stops[called]! : mix(low, high, share);
    // (where nobody sees it, it does not have to travel: it comes in from the edge of the window)
    const near = clamp(run.x, low - HEAD - 24, high + FOOT + 24);
    if (near !== run.x) run.set((goal = near));
    goal += clamp(wish - goal, -SPEED.most * f.dt, SPEED.most * f.dt);
    run.to = goal;
    run.step(f.dt);
    if (called >= 0 && Math.abs(run.x - wish) < 2 && (stay += f.dt) > STAY) {
      called = -1;
      share = clamp((goal - low) / Math.max(high - low, 1));
    }
  }

  return {
    update(f) {
      if (called >= 0 && Math.abs(f.seen - seen) > 0.01) called = -1;
      if (called < 0) seen = f.seen;
      const all = f.calm || !placed;
      placed = true;
      let s = end;
      if (f.calm) {
        run.set((goal = end));
        cams = end / 45;
        open.fill(1);
        thread = (end - first) / u;
      } else if (trip) {
        const off = aim - clock;
        if (called >= 0 && Math.abs(off) < 0.03 && (stay += f.dt) > STAY) called = -1;
        speed += ((called < 0 ? 1 : clamp(off * 3, -HURRY, HURRY)) - speed) * (1 - Math.exp(-9 * f.dt));
        clock += speed * f.dt;
        const t = ((clock % trip.long) + trip.long) % trip.long;
        s = placeAt(trip, t);
        for (let i = 0; i < open.length; i++) open[i] = openAt(i, t);
      } else {
        roam(f);
        s = run.x;
        thread = (s - first) / u;
      }
      // the motor goes on when the carriage stands at a step, and hurries with it
      const pull = f.calm ? 0 : Math.max(1, Math.abs(speed)) * f.dt;
      if (trip) thread += SPEED.wide * pull;
      cams += (wide ? CAMS : WHEEL.turn) * pull;
      shaft = (shaft - SHAFT.turn * pull) % TAU;
      carriage.position.x = s / u;
      drive(thread);

      if (year) {
        let i = 0;
        while (i < last && s > stops[i + 1]! - stackW / 2) i++;
        year.show(0, steps[i]!.year);
        year.step(f.dt, all);
      }

      const near = f.pointer.over && !f.calm;
      for (let i = 0; i < pins.length; i++) {
        const p = pins[i]!;
        const apart = open[p.step]!;
        const y = p.y + hang(p.tray, apart) * u;
        const d = near ? Math.hypot(p.x - f.pointer.x, y - f.pointer.y) / 34 : 1;
        p.up.to = d < 1 ? (1 - d * d) ** 2 : 0;
        if (all) p.up.set(0);
        else if (!p.up.still) p.up.step(f.dt);
        const wave = 0.5 + 0.5 * Math.sin(p.phase - cams);
        const crest = wave * mix(0.55, 1, Math.exp(-(((p.s - s) / 70) ** 2)));
        // (while a stack is shut there is no room for its pins)
        const share = mix(ramp(0.35, 1, apart) * crest, 1, p.up.x);
        const out = mix(PIN.low, mix(PIN.low, PIN.high, apart), share) * u;
        field.slide(i, p.x, y + out * sin);
        field.lift(i, p.z + out * cos);
        field.tint(i, blend(0x8b8e93, HUE.white, share));
      }
      return !f.calm;
    },
    press(x, y) {
      const s = wide ? x : -y;
      called = stops.reduce((best, stop, i) => (Math.abs(stop - s) < Math.abs(stops[best]! - s) ? i : best), 0);
      stay = 0;
      if (!trip) return;
      // the nearest moment at which it is there, before or after now
      const t = ((clock % trip.long) + trip.long) % trip.long;
      aim = Infinity;
      for (const at of [trip.there[called]!, trip.back[called]!])
        for (const round of [-1, 0, 1]) {
          const off = at + round * trip.long - t;
          if (Math.abs(off) < Math.abs(aim)) aim = off;
        }
      aim += clock;
    },
  };
}

export default { pace: 1.6, begin: 0.6, build } satisfies RigModule;
