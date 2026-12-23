/**
 * The career path: a guide that runs along its steps and on past the last one, because that one is
 * the present job. At each step stands a stack of trays, one more than at the step before: one,
 * two, three, and then four, as many as the model on the first screen has layers.
 *
 * What drives what: the page scrolls, and the motor at the left turns the lead screw between the
 * two guide bars. A nut in the red carriage runs along it, one lead per turn. Two gears hand the
 * turn on to the line shaft above. As the carriage comes near a step, the clutch of that step
 * closes: miter gears turn an upright screw, its nut pulls up a pair of lazy tongs, and they open
 * the stack evenly, tray by tray. The keys in the trays come up then, and ripple as the carriage
 * moves on; when it stands still, they stand still. Going back, everything runs the other way.
 * A click calls the carriage to the nearest step until the page moves.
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
/** both kinds of screw are steep ones with several threads, so that they turn calmly */
const SCREW = { r: 4, lead: 56, starts: 4 };
/** the lead screw of a narrow page, which is drawn smaller and has farther to go */
const STEEP = { ...SCREW, lead: 110 };
/** the upright screws */
const LIFT = { r: 2.8, lead: 16, starts: 2 };
/** the line shaft runs this far above the lead screw, and the gears that connect them have this many teeth */
const SHAFT = { y: 24, r: 2.4, teeth: 16 };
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
/** the carriage's top speed, in px a second: on a narrow page it has to keep up with the reader */
const SPEED = { wide: 340, narrow: 480 };
const TEETH = 12;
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

/** A screw with several threads about z, from z = 0. */
function screwed(b: Builder, { r, lead, starts }: typeof SCREW, long: number, step: number): void {
  b.cyl(r * 0.74, long, M.rod, { segs: 10, bevel: 0 });
  for (let i = 0; i < starts; i++) b.helix(r * 0.74, r * 0.27, long, long / lead, M.rod, { phase: (i / starts) * TAU, step, radial: 4 });
}

/** A miter gear about z whose cone points at 0, 0, 0. */
function miter(b: Builder, r: number, face: number): void {
  b.lathe([[r * 0.55, -r * 1.25], [r, -r * 1.02], [r - face, face - r], [r * 0.3, face - r]], M.brass, { bevel: 0.3, segs: 18 });
  const mid = r - face / 2;
  for (let i = 0; i < TEETH; i++)
    b.in({ rot: [0, 0, (i / TEETH) * TAU] }, (q) =>
      void q.in({ at: [mid, 0, -mid], rot: [0, Math.PI / 4, 0] }, (p) => p.prism(rrect(face * 1.3, ((Math.PI * r) / TEETH) * 0.86), r * 0.2, M.brass, { bevel: r * 0.07, crease: 100 })),
    );
}

/** An arm from the wall, its top at y = 0, that starts at `root` and holds a rod at x = 0 in its round end. */
function arm(b: Builder, root: number, z: number): void {
  const nose = sector(0, 6.5, 0, Math.PI, 0, z).slice(0, -1);
  b.prism([[root, 0], [root, 4], [-6.5, 9], ...nose.reverse(), [6.5, 9], [7.5, 0]], 7, M.graphite, { rot: [Math.PI / 2, 0, 0], bevel: 0.8, back: true });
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
  const far = eyeDistance(window.innerHeight);
  /** how far aside a thing at height z has to stand to be seen in front of x */
  const lean = (x: number, z: number) => (-(x + (k.left - k.right) / 2) * z) / far;
  /** (narrow) the gap at the edge of the window, 5 px where the carriage appears */
  const edge = 5 + lean(-k.w / 2 - k.left, 24);
  const u = wide ? 1 : clamp((k.left + 36 - edge) / 84, 0.5, 0.8);
  const lead = wide ? SCREW : STEEP;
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
  k.still.in(along, (b) => {
    for (const d of [-1, 1]) b.rod([begin, d * bar, AXIS], [to, d * bar, AXIS], 2.7, M.rod, { segs: 14 });
    for (const x of [begin + 2, to - 2]) {
      b.slab(6, wide ? 34 : 25, 27, M.graphite, { at: [x, 0, 0], r: 2.5, bevel: 1.2 });
      b.cyl(6.4, 7.6, M.brass, { at: [x - 3.8, 0, AXIS], rot: LYING, bore: SCREW.r, segs: 18, bevel: 0.5, back: true });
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
    b.rod([from + 33, SHAFT.y, AXIS], [to, SHAFT.y, AXIS], SHAFT.r, M.rod, { segs: 12 });
    pillow(b, to - 8, SHAFT.y, 0, SHAFT.r, AXIS, { deep: 8 });
    const all = Math.round((to - begin) / SPAN);
    for (let i = 0; i < all; i++) {
      const x = begin + 24 + i * SPAN;
      foot(x);
      // (every other foot has a bearing for the line shaft, which keeps clear of the gears)
      if (i % 2) continue;
      const near = stops.reduce((best, s) => (Math.abs(s + tongsX - x) < Math.abs(best + tongsX - x) ? s : best), first) + tongsX;
      pillow(b, Math.abs(near - x) < 24 ? near + (x < near ? -24 : 24) : x, SHAFT.y, 0, SHAFT.r, AXIS, { deep: 8 });
    }
    // the scale along which the carriage goes
    b.slab(to - begin - 8, 8, 4, M.steel, { at: [(begin + 8 + to) / 2, -22, 0], r: 1, bevel: 0.7 });
    const n = Math.floor((to - begin - 24) / 6);
    strokes(b, begin + 14, begin + 14 + n * 6, n, 5, { at: [0, -18.6, 4] });
  });
  stands.forEach(({ x, y }, i) =>
    k.still.in({ at: [x, y, 0], scale: u }, (b) => {
      const top = hang(i, 1) + 15;
      b.in({ at: [guideX, 0, 0] }, () => arm(b, wide ? -7.5 : -22, guideZ));
      b.rod([guideX, -3, guideZ], [guideX, top, guideZ], 2.2, M.rod, { segs: 12 });
      b.rod([guideX, top - 2, guideZ], [guideX, top + 2, guideZ], 3.4, M.ink, { segs: 14 });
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
  /** the lead screw and the gears that hand its turn on to the line shaft */
  const screw = k.part(
    (b) => {
      b.in({ rot: LYING }, () => screwed(b, lead, to - begin, 8));
      if (wide) b.gear({ teeth: SHAFT.teeth, r: SHAFT.y / 2, t: 6 }, M.steel, { at: [-10, 0, 0], rot: LYING, hubSurf: M.turned });
    },
    { at: [begin, 0, AXIS] },
    guide,
  );
  const second = wide ? k.part((b) => void b.gear({ teeth: SHAFT.teeth, r: SHAFT.y / 2, t: 6 }, M.brass, { rot: LYING, hubSurf: M.turned }), { at: [begin - 10, line + SHAFT.y, AXIS] }) : null;

  const count = (steps.length * (steps.length + 1)) / 2;
  /** the first tray of a stack, in a list of all trays */
  const firstOf = (step: number) => (step * (step + 1)) / 2;
  const miterR = 6.6;
  /** of each step: the gear on the line shaft that its clutch takes along, and the upright screw */
  const clutches = wide
    ? k.copies(steps.length, (b) => {
        b.in({ rot: [0, -Math.PI / 2, 0] }, (q) => miter(q, miterR, 3.2));
        b.cyl(5, 8, M.turned, { at: [miterR * 1.2, 0, 0], rot: LYING, segs: 16, bevel: 0.6 });
        for (let i = 0; i < 6; i++) b.box(3, 1.4, 10.8, M.black, { at: [miterR * 1.2 + 5.6, 0, 0], rot: [(i / 6) * Math.PI, 0, 0], bevel: 0 });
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
          pins.push({ x: p.x + x * u, y: p.y + back * cos * u, z: (trayZ - back * sin) * u, s: stops[step]! + (wide ? x : 0), step, tray: l, phase: x / 11 + r * 0.5 + l * 1.1, up: new Spring(0, 0, 260) });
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
        b.cyl(6, 5.5, M.brass, { at: [d > 0 ? w / 2 - 2.6 : -w / 2 - 2.9, 0, AXIS], rot: LYING, segs: 16, bevel: 0.6, back: true });
      }
      b.slab(w - 2, h, 6, M.red, { at: [0, 0, front - 6], r: 4, bevel: 1.4, holes: wide ? [rrect(38, 15)] : [] });
      for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(x * (w / 2 - 5.4), y * (h / 2 - 4.6), front, 1.8, M.steel);
    },
    undefined,
    guide,
  );
  const year = wide ? new Flips(k, 1, { w: 36, h: 13, px: 12 }, carriage).at(0, 0, 0, front - 8) : null;

  // ------------------------------------------------------------------ what happens
  const run = new Spring(first, first, wide ? 26 : 20, 1);
  let goal = first;
  /** the step it was called to, or -1, and where the page was then */
  let called = -1;
  let seen = 0;
  let placed = false;

  /** How far the stack of a step is open when the carriage is at `s`: its clutch closes and lets go softly. */
  const openAt = (step: number, s: number) => (wide ? ramp(stops[step]! - 230, stops[step]! - 8, s) : 1);
  const open = stops.map((_, i) => openAt(i, first));
  /** Everything the carriage at `s` stands for: the turn of the screws, the tongs and the trays. */
  function drive(s: number): void {
    const turn = screwTurn((s - first) / u, lead.lead) % TAU;
    screw.rotation.x = turn;
    if (!wide) return;
    second!.rotation.x = -turn + Math.PI / SHAFT.teeth;
    stands.forEach(({ x, y }, step) => {
      open[step] = openAt(step, s);
      const axis = x + tongsX;
      const p = mix(TRAY.shut, TRAY.open, open[step]!);
      const spread = Math.sqrt(TONGS.long ** 2 - p * p);
      const top = y + hang(step, open[step]!);
      const up = screwTurn(top - y - hang(step, 0), LIFT.lead);
      uprights[step]!.rotation.y = up;
      clutches!.pose(step, axis, line + SHAFT.y, AXIS, -up + Math.PI / TEETH, 0, 0);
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

  /** Where the scrolling page wants the carriage. */
  const follow = (f: Frame): number => {
    const view = window.innerHeight;
    /** the top of the slot, in px from the top of the window */
    const top = view - f.seen * (view + k.h);
    if (wide) return mix(first, end, clamp((view * 0.85 - top) / (view * 0.45)));
    // on a narrow page it stays where the reader looks, and the rail runs through it
    return clamp(view * 0.55 - top - k.h / 2, first, end);
  };

  return {
    update(f) {
      if (called >= 0 && Math.abs(f.seen - seen) > 0.01) called = -1;
      if (called < 0) seen = f.seen;
      const all = f.calm || !placed;
      placed = true;
      const wish = f.calm ? end : called >= 0 ? stops[called]! : follow(f);
      const stride = (wide ? SPEED.wide : SPEED.narrow) * f.dt;
      goal = all ? wish : goal + clamp(wish - goal, -stride, stride);
      run.to = goal;
      run.step(f.dt);
      // (a spring takes a second over the last twentieth of a px, which nobody can see)
      const there = all || (goal === wish && Math.abs(run.x - goal) < 0.05 && Math.abs(run.v) < 0.5);
      if (there) run.set(goal);
      let busy = !there;
      const s = run.x;
      carriage.position.x = s / u;

      drive(s);

      if (year) {
        let i = 0;
        while (i < last && s > stops[i + 1]! - stackW / 2) i++;
        year.show(0, steps[i]!.year);
        if (year.step(f.dt, all) && !all) busy = true;
      }

      const near = f.pointer.over && !f.calm;
      for (let i = 0; i < pins.length; i++) {
        const p = pins[i]!;
        const y = p.y + hang(p.tray, open[p.step]!) * u;
        const d = near ? Math.hypot(p.x - f.pointer.x, y - f.pointer.y) / 34 : 1;
        p.up.to = d < 1 ? (1 - d * d) ** 2 : 0;
        if (all) p.up.set(0);
        else if (!p.up.still) {
          p.up.step(f.dt);
          busy = true;
        }
        // (while a stack is shut there is no room for its pins)
        const here = ramp(stops[p.step]! - 120, stops[p.step]! - 4, s);
        const wave = 0.5 + 0.5 * Math.sin(p.phase - s / 45);
        const crest = wave * mix(0.55, 1, Math.exp(-(((p.s - s) / 70) ** 2)));
        const high = mix(PIN.low, PIN.high, open[p.step]!);
        const share = mix(here * crest, 1, p.up.x);
        const out = mix(PIN.low, high, share) * u;
        field.slide(i, p.x, y + out * sin);
        field.lift(i, p.z + out * cos);
        field.tint(i, blend(0x8b8e93, HUE.white, share));
      }
      return busy;
    },
    press(x, y) {
      const s = wide ? x : -y;
      called = stops.reduce((best, stop, i) => (Math.abs(stop - s) < Math.abs(stops[best]! - s) ? i : best), 0);
    },
  };
}

export default { build } satisfies RigModule;
