/**
 * The career path: a linear rail that runs along its steps and on past the last one, because
 * that one is the present job.
 *
 * At each step stands a stack of trays, one more than at the step before: one, two, three, and
 * then four, as many as the model on the first screen has layers. A red carriage travels along
 * the rail as the page scrolls, shows the year in which a step began, and rests at the last. The
 * white pins in the trays come up when it arrives and ripple as it moves on; when it stands
 * still, they stand still. A click calls the carriage to the nearest step until the page moves.
 *
 * The rig has no size of its own. page.css leaves room above each step on a wide page and to the
 * left of it on a narrow one, and the steps are measured where they stand.
 */
import { path } from '../../content';
import { type Builder, rrect, sector, type V3 } from '../build';
import { clamp, eyeDistance, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips } from '../shared';
import { M, type Surf } from '../surf';

/** One step: the top left corner of its text, the width of its column, and the year it began. */
interface Step {
  x: number;
  y: number;
  w: number;
  year: string;
}

interface Pin {
  /** where it comes out of its tray */
  x: number;
  y: number;
  z: number;
  /** its place along the rail, and the step it stands at */
  s: number;
  step: number;
  /** where it is in the ripple */
  phase: number;
  /** how far the pointer has drawn it out, 0 to 1 */
  up: Spring;
}

// Everything is drawn in units: 1 px each on a wide page, less on a narrow one.

/** two shafts, `gap` apart, at z */
const RAIL = { gap: 14, r: 2.8, z: 17 };
const CARRIAGE = { w: 56, h: 28, back: 11, front: 34 };
/** a tray: how far it leans back, its depth and thickness, the distance to the next, and how high the lowest hangs */
const TRAY = { tilt: 0.87, d: 26, t: 8, pitch: 26, lift: 17 };
/** the pins in a tray: rows, the distance between two of them, and how far they come out */
const PIN = { rows: 4, pitch: 6, low: 2.2, high: 10.5 };
/** about how far apart the feet of the rail stand */
const SPAN = 130;
/** the carriage's top speed, in px a second: on a narrow page it has to keep up with the reader */
const SPEED = { wide: 450, narrow: 600 };
/** the marks on the tape between the shafts, from which a carriage reads its place */
const MARK: Surf = { c: M.inks.dark, r: 0.7, m: 0 };

/** Where the steps are, from the middle of the slot. */
function measure(k: Kit): Step[] {
  if (k.slot) {
    const box = k.slot.getBoundingClientRect();
    return [...k.slot.querySelectorAll('[data-stop]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - box.left - k.w / 2, y: box.top + k.h / 2 - r.top, w: r.width, year: el.textContent?.match(/\d{4}/)?.[0] ?? '' };
    });
  }
  // the bench has no text: four columns, or four rows if it is narrow
  const n = path.length;
  const gap = 58;
  if (k.w < 900) return path.map((step, i) => ({ x: -k.w / 2, y: k.h * (0.5 - i / n), w: k.w, year: step.start }));
  const w = (k.w - gap * (n - 1)) / n;
  return path.map((step, i) => ({ x: i * (w + gap) - k.w / 2, y: k.h / 2, w, year: step.start }));
}

/** A foot on the wall that carries both shafts at `x`; `up` lets its plate reach up to an arm. */
function foot(b: Builder, x: number, up = 0): void {
  b.slab(16, 32 + up, 4, M.graphite, { at: [x, up / 2, 0], r: 3, bevel: 0.8 });
  for (const d of [-1, 1]) b.box(10, 4, RAIL.z - 3, M.graphite, { at: [x, (d * RAIL.gap) / 2, RAIL.z / 2 + 1.5], bevel: 0.5 });
}

/** An arm from the wall, its top at y = 0, that starts at `root` and holds a rod at x = 0 in its round end. */
function arm(b: Builder, root: number, z: number): void {
  const nose = sector(0, 6.5, 0, Math.PI, 0, z).slice(0, -1);
  b.prism([[root, 0], [root, 4], [-6.5, 9], ...nose.reverse(), [6.5, 9], [7.5, 0]], 7, M.graphite, { rot: [Math.PI / 2, 0, 0], bevel: 0.8, back: true });
}

/** `n` trays around x = 0 on rods that stand on y = 0, at `z` from the wall. */
function stack(b: Builder, n: number, w: number, rods: readonly number[], z: number): void {
  const at = (l: number) => TRAY.lift + l * TRAY.pitch;
  const top = at(n - 1) + 21;
  for (const x of rods) {
    b.rod([x, -3, z], [x, top - 2, z], 2.2, M.rod, { segs: 12 });
    b.rod([x, top - 4, z], [x, top, z], 3.4, M.ink, { segs: 14 });
    for (let l = 0; l < n; l++) b.box(8, 7, 9, M.ink, { at: [x, at(l) + 5, z], bevel: 0.8 });
  }
  for (let l = 0; l < n; l++) {
    b.in({ at: [0, at(l), z], rot: [-TRAY.tilt, 0, 0] }, () => {
      b.box(w, TRAY.d, TRAY.t, M.graphite, { at: [0, 0, -TRAY.t / 2], bevel: 1 });
      // a steel edge, so that a tray shows on a dark wall too
      b.box(w, 1.6, TRAY.t - 1.5, M.steel, { at: [0, -TRAY.d / 2 - 0.4, -TRAY.t / 2], bevel: 0.5 });
    });
  }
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
  /** the line the rail runs along, and a place on it `s` px from the middle of the slot */
  const line = wide ? k.h / 2 - 84 : edge + 16 * u - k.w / 2 - k.left;
  const on = (s: number): V3 => (wide ? [s, line, 0] : [line, -s, 0]);
  /** the rail's own frame: x along it, y toward the stacks */
  const along = { at: on(0), rot: [0, 0, wide ? 0 : -Math.PI / 2] as V3, scale: u };

  const trayW = wide ? clamp(steps[0]!.w * 0.62, 150, 220) : 41;
  /** farther from the wall where there is room for the shadow */
  const trayZ = wide ? 32 : 22;
  const cols = Math.floor((trayW - (wide ? 24 : 4)) / PIN.pitch);
  const rods = wide ? [5 - trayW / 2, trayW / 2 - 5] : [-trayW / 2 - 5];
  /** the middle of the foot of each stack, and its place along the rail */
  const stands = steps.map(({ x, y }, i) =>
    wide ? { x: x + lean(x, trayZ + 9) + trayW / 2, y: line + 25 } : { x: line + (27 + trayW / 2) * u, y: y - (i * TRAY.pitch + 40) * u },
  );
  const stops = stands.map((p) => (wide ? p.x : -p.y));
  const first = stops[0]!;
  const end = stops[last]!;

  // ------------------------------------------------------------------ what never moves
  const from = (wide ? first - trayW / 2 + 2 : -k.h / 2 - 2) / u;
  const to = (wide ? k.w / 2 + k.right + 60 : k.h / 2 + 60) / u;
  k.still.in(along, (b) => {
    for (const d of [-1, 1]) b.rod([from, (d * RAIL.gap) / 2, RAIL.z], [to, (d * RAIL.gap) / 2, RAIL.z], RAIL.r, M.rod, { segs: 14 });
    b.slab(9, 27, 26, M.graphite, { at: [from - 1, 0, 0], r: 2.5, bevel: 1.2 });
    b.box(to - from, 8, 1.4, M.steel, { at: [(from + to) / 2, 0, 9], bevel: 0.3 });
    for (let i = 0; from + 8 + i * 6 < to; i++) {
      const long = i % 5 === 0;
      b.prism(rrect(0.9, long ? 5 : 2.6, 0, from + 8 + i * 6, long ? -0.3 : -1.5), 0.3, MARK, { at: [0, 0, 9.6], bevel: 0 });
    }
    stops.forEach((s, i) => {
      const under = wide ? rods.map((x) => s + x) : [s / u + 3];
      for (const x of under) foot(b, x, wide ? 12 : 0);
      // and as many more as it takes to the next stack, or to the end
      const here = under.at(-1)!;
      const next = i < last ? stops[i + 1]! / u + (wide ? rods[0]! : 3) : to;
      const n = Math.round((next - here) / SPAN);
      for (let j = 1; j < n; j++) foot(b, mix(here, next, j / n));
    });
  });
  stands.forEach(({ x, y }, i) =>
    k.still.in({ at: [x, y, 0], scale: u }, (b) => {
      for (const rod of rods) b.in({ at: [rod, 0, 0] }, () => arm(b, wide ? -7.5 : -22, trayZ));
      stack(b, i + 1, trayW, rods, trayZ);
    }),
  );

  // ------------------------------------------------------------------ what moves
  const cos = Math.cos(TRAY.tilt);
  const sin = Math.sin(TRAY.tilt);
  const pins: Pin[] = [];
  stands.forEach((p, step) => {
    for (let l = 0; l <= step; l++)
      for (let r = 0; r < PIN.rows; r++)
        for (let c = 0; c < cols; c++) {
          const x = (c - (cols - 1) / 2) * PIN.pitch;
          const back = (r - (PIN.rows - 1) / 2) * PIN.pitch;
          const y = TRAY.lift + l * TRAY.pitch + back * cos;
          pins.push({ x: p.x + x * u, y: p.y + y * u, z: (trayZ - back * sin) * u, s: stops[step]! + (wide ? x : 0), step, phase: x / 11 + r * 0.5 + l * 1.1, up: new Spring(0, 0, 260) });
        }
  });
  const side = PIN.pitch * 0.82;
  const field = k.copies(pins.length, (b) => void b.in({ scale: u }, () => b.prism(rrect(side, side), PIN.high, M.white, { at: [0, 0, -PIN.high], bevel: 0.5 })));
  pins.forEach((p, i) => field.pose(i, p.x, p.y, p.z, -TRAY.tilt, 0, 0));

  const { w, h, back, front } = CARRIAGE;
  const carriage = k.part(
    (b) => {
      b.slab(w, h, front - back, M.red, { at: [0, 0, back], r: 4, bevel: 1.6, holes: wide ? [rrect(36, 13)] : [] });
      for (const d of [-1, 1]) b.box(3, h - 5, front - back - 6, M.ink, { at: [(d * (w + 2)) / 2, 0, (front + back) / 2 - 1], bevel: 0.6 });
      for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(x * (w / 2 - 5), y * (h / 2 - 5), front, 1.8, M.steel);
    },
    along,
  );
  const year = wide ? new Flips(k, 1, { w: 38, h: 14, px: 12 }, carriage).at(0, 0, 0, front - 11) : null;

  // ------------------------------------------------------------------ what happens
  const run = new Spring(first, first, 26, 1);
  let goal = first;
  /** the step it was called to, or -1, and where the page was then */
  let called = -1;
  let seen = 0;
  let placed = false;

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
      if (wide) carriage.position.x = s;
      else carriage.position.y = -s;

      if (year) {
        let i = 0;
        while (i < last && s > stops[i + 1]! - trayW / 2) i++;
        year.show(0, steps[i]!.year);
        if (year.step(f.dt, all) && !all) busy = true;
      }

      const near = f.pointer.over && !f.calm;
      for (let i = 0; i < pins.length; i++) {
        const p = pins[i]!;
        const d = near ? Math.hypot(p.x - f.pointer.x, p.y - f.pointer.y) / 34 : 1;
        p.up.to = d < 1 ? (1 - d * d) ** 2 : 0;
        if (all) p.up.set(0);
        else if (!p.up.still) {
          p.up.step(f.dt);
          busy = true;
        }
        const here = ramp(stops[p.step]! - 150, stops[p.step]! - 10, s);
        const wave = 0.5 + 0.5 * Math.sin(p.phase - s / 45);
        const crest = wave * mix(0.55, 1, Math.exp(-(((p.s - s) / 70) ** 2)));
        const out = mix(mix(PIN.low, PIN.high, here * crest), PIN.high, p.up.x) * u;
        field.slide(i, p.x, p.y + out * sin);
        field.lift(i, p.z + out * cos);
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
