/**
 * Temporal RAG: who owned Atlas, looked up at two dates.
 *
 * The stepped plates are the first three records about the owner of Atlas in the project's test
 * data. A plate begins at the day its record applied from (across) and the day it was recorded
 * on (up), and a correction lies on top of the record it corrects, which stays as it was.
 *
 * Two dials set the date it applied and the date it was known. Each turns a lead screw that
 * carries one rod of a cross slide. Where the rods cross, a red ring comes down; the record it
 * lands on holds at both dates, so its name stands out and is shown as the answer.
 *
 * It alternates between the two lookups in the README. A click on the plates looks up that
 * point, and a click on a dial turns it. Every answer is worked out by the project's own rule.
 */
import { circle } from '../build';
import { SIZE, ease, type Frame, type Kit, mix, type Rig, type RigModule, Spring } from '../rig';
import { Dial, Flips, plate } from '../shared';
import { Grain, HUE, M, type Surf } from '../surf';

const MONTHS = [
  { name: 'Jan', first: 0 },
  { name: 'Feb', first: 31 },
  { name: 'Mar', first: 59 },
] as const;
/** Dates are counted in days from January 1, 2025. */
const day = (month: number, date: number): number => MONTHS[month - 1]!.first + date - 1;

function dateText(d: number): string {
  const month = MONTHS.filter((m) => m.first <= d).pop()!;
  return `${month.name} ${d - month.first + 1}`;
}

/** The records about the owner of Atlas, as in src/temporal_rag/data.py. */
const RECORDS = [
  { id: 'a1', owner: 'Ada', applied: day(1, 1), recorded: day(1, 1), corrects: null },
  { id: 'a2', owner: 'Ben', applied: day(2, 1), recorded: day(2, 1), corrects: null },
  { id: 'a3', owner: 'Cora', applied: day(2, 1), recorded: day(3, 10), corrects: 'a2' },
] as const;

/** The lookups in the README: the same day, as known then and as known a month later. */
const LOOKUPS = [
  { applied: day(2, 15), known: day(2, 15) },
  { applied: day(2, 15), known: day(3, 15) },
] as const;

/**
 * The project's rule: of the records known by then, leave out those that a known record
 * corrects, and take the one that applied last.
 */
function lookUp(applied: number, known: number): number {
  const seen = RECORDS.filter((r) => r.recorded <= known && r.applied <= applied);
  const current = seen.filter((r) => !seen.some((c) => c.corrects === r.id));
  const last = current.reduce((a, b) => (b.applied > a.applied ? b : a));
  return RECORDS.indexOf(last);
}

/**
 * The dates the plates cover. Dina's record applies from April 1, and Cora's was corrected on
 * March 25, so within them these three records are all there is.
 */
const SPAN = { applied: [day(1, 8), day(3, 31)], known: [day(1, 27), day(3, 24)] } as const;
/** where on the wall those dates lie */
const FIELD = { left: -152, right: 44, bottom: -70, top: 112 };
const acrossAt = (d: number): number => mix(FIELD.left, FIELD.right, (d - SPAN.applied[0]) / (SPAN.applied[1] - SPAN.applied[0]));
const upAt = (d: number): number => mix(FIELD.bottom, FIELD.top, (d - SPAN.known[0]) / (SPAN.known[1] - SPAN.known[0]));

/** heights: the bed, the first plate, and each plate above it */
const BED = 6;
const STEP = 9;
const topOf = (record: number): number => BED + STEP * (record + 1);

/** the slides, in days per second, and days per second squared */
const PACE = { top: 19, gain: 42 };
/** seconds the ring takes to lift or land, and an answer stands */
const LAND = 0.4;
const HOLD = 3.1;

const LINE: Surf = { c: 0xa7a9ad, r: 0.9, m: 0 };
const PRINT: Surf = { c: M.inks.dark, r: 0.7, m: 0 };
const KNURL: Surf = { ...M.steel, g: Grain.knurl };
/** (enamel mirrors the lamp once it is painted red, and red has to stay red) */
const MATTE: Surf = { ...M.white, k: 0, r: 0.92 };

/** One slide of the cross slide, by date. */
interface Slide {
  at: number;
  to: number;
  speed: number;
}

/** A slide on a screw gathers speed, holds it, and slows down to stop on its date. */
function drive(s: Slide, dt: number): boolean {
  const gap = s.to - s.at;
  if (Math.abs(gap) < 0.02) {
    s.at = s.to;
    s.speed = 0;
    return false;
  }
  s.speed = Math.min(s.speed + PACE.gain * dt, PACE.top, Math.sqrt(2 * PACE.gain * Math.abs(gap)));
  s.at += Math.sign(gap) * Math.min(Math.abs(gap), s.speed * dt);
  return true;
}

function build(k: Kit): Rig {
  const s = k.still;
  const { left, right, bottom, top } = FIELD;

  // ------------------------------------------------------------------ the bed and its scales
  plate(s, -56, 0, 248, 240, { t: BED, screws: false });
  plate(s, 127, 0, 106, 240, { t: BED });
  const weeks = (from: number, to: number) => Array.from({ length: 13 }, (_, i) => day(2, 1) + (i - 4) * 7).filter((d) => d > from && d < to);
  const acrossWeeks = weeks(...SPAN.applied);
  const upWeeks = weeks(...SPAN.known);
  const isMonth = (d: number) => MONTHS.some((m) => m.first === d);

  const scaleX = left - 15;
  const scaleY = bottom - 11;
  s.slab(24, top - bottom, 5, M.white, { at: [scaleX, (top + bottom) / 2, BED], bevel: 0.8 });
  s.slab(right - left, 16, 5, M.white, { at: [(left + right) / 2, scaleY, BED], bevel: 0.8 });
  const scaleTop = BED + 5.3;
  for (const d of upWeeks) {
    const long = isMonth(d) ? 23 : 5;
    s.sheet(long, 0.9, PRINT, { at: [scaleX + 12 - long / 2, upAt(d), scaleTop] });
  }
  for (const d of acrossWeeks) {
    const long = isMonth(d) ? 15 : 4;
    s.sheet(0.9, long, PRINT, { at: [acrossAt(d), scaleY + 8 - long / 2, scaleTop] });
  }
  for (const m of MONTHS.slice(1)) {
    s.label(m.name, 10.5, { at: [scaleX - 10.5, upAt(m.first) + 3.5, scaleTop] });
    s.label(m.name, 10.5, { at: [acrossAt(m.first) + 3.5, scaleY - 5.4, scaleTop] });
  }
  s.label('known', 10.5, { at: [scaleX - 1, (upAt(day(2, 15)) + upAt(day(3, 1))) / 2, scaleTop], rot: [0, 0, Math.PI / 2], align: 'center', weight: 500 });
  s.label('applied', 10.5, { at: [right - 3, scaleY - 5.4, scaleTop], align: 'right', weight: 500 });

  // ------------------------------------------------------------------ the records
  const corners = RECORDS.map((r) => ({ x: Math.max(left, acrossAt(r.applied)), y: Math.max(bottom, upAt(r.recorded)) }));
  const plates = k.copies(RECORDS.length, (b) => void b.slab(20, 20, STEP, M.white, { bevel: 1 }));
  corners.forEach((c, i) => {
    plates.at(i, (c.x + right) / 2, (c.y + top) / 2, topOf(i) - STEP);
    plates.stretch(i, right - c.x - 20, top - c.y - 20);
  });
  // the weeks are ruled on whatever plate is on top
  const [ben, cora] = [corners[1]!, corners[2]!];
  const rule = (record: number, x0: number, y0: number, x1: number, y1: number) => {
    const z = topOf(record) + 0.4;
    for (const d of acrossWeeks) if (acrossAt(d) > x0 + 1 && acrossAt(d) < x1) s.sheet(isMonth(d) ? 1.3 : 0.7, y1 - y0 - 2, LINE, { at: [acrossAt(d), (y0 + y1) / 2, z] });
    for (const d of upWeeks) if (upAt(d) > y0 + 1 && upAt(d) < y1) s.sheet(x1 - x0 - 2, isMonth(d) ? 1.3 : 0.7, LINE, { at: [(x0 + x1) / 2, upAt(d), z] });
  };
  rule(0, left, bottom, ben.x, top);
  rule(0, ben.x, bottom, right, ben.y);
  rule(1, ben.x, ben.y, right, cora.y);
  rule(2, cora.x, cora.y, right, top);

  /** each record's name, on a key that stands out of its plate when the record holds */
  const keyH = 21;
  const names = new Flips(k, RECORDS.length, { w: 52, h: keyH, px: 12.6, surf: MATTE, bevel: 1.6 });
  const keyAt = [
    { x: (left + ben.x) / 2, y: 26 },
    { x: 6, y: 26 },
    { x: 6, y: top - 13 },
  ];
  const keys = RECORDS.map((r, i) => {
    names.show(i, `${r.owner} ${r.id}`);
    return { ...keyAt[i]!, out: new Spring(0, 0, 150, 0.7), lit: 0, bright: 0 };
  });

  // ------------------------------------------------------------------ the cross slide
  const screwZ = 25;
  const drives = { across: { y: -100, guide: -111 }, up: { x: 53, guide: 63 } };
  s.rod([-172, drives.across.guide, screwZ], [56, drives.across.guide, screwZ], 2.4, M.rod);
  s.rod([drives.up.guide, -104, screwZ], [drives.up.guide, 116, screwZ], 2.4, M.rod);
  s.slab(12, 29, screwZ + 8, M.black, { at: [-172, -105.5, 0], r: 2 });
  s.slab(29, 11, screwZ + 8, M.black, { at: [58, 114, 0], r: 2 });
  // both screws end in one gearbox, under the dials that turn them
  s.slab(34, 32, screwZ + 10, M.black, { at: [58, -103, 0], r: 3 });
  for (const [x, y] of [[-172, -105.5], [51, 114], [65, 114], [47, -94], [69, -112]] as const) s.screw(x, y, screwZ + (y < -90 && x > 0 ? 10 : 8), 2.6, M.steel);

  const lead = 6;
  const screwLength = 226;
  const screws = k.copies(2, (b) =>
    b.in({ rot: [0, Math.PI / 2, 0] }, () => {
      b.cyl(2.6, screwLength, M.rod, { bevel: 0, segs: 10 });
      b.helix(3, 1.15, screwLength, screwLength / lead, M.steel, { radial: 4, step: 9 });
    }),
  );

  const rodZ = { across: 42.5, up: 48 };
  /** the rod that stands at the date it applied, on its nut */
  const upright = k.part((b) => {
    b.rod([0, drives.across.y, rodZ.across], [0, top + 5, rodZ.across], 2.5, M.rod);
    b.slab(22, 25, rodZ.across + 6 - 14, M.black, { at: [0, -105.5, 14], r: 2.5 });
    for (const x of [-1, 1]) b.screw(x * 6.5, -112, rodZ.across + 6, 2.2, M.steel);
  });
  /** the rod that lies at the date it was known */
  const level = k.part((b) => {
    b.rod([-174, 0, rodZ.up], [drives.up.x, 0, rodZ.up], 2.5, M.rod);
    b.slab(25, 22, rodZ.up + 6 - 14, M.black, { at: [58, 0, 14], r: 2.5 });
    for (const y of [-1, 1]) b.screw(65, y * 6.5, rodZ.up + 6, 2.2, M.steel);
  });
  const head = k.part((b) => {
    b.slab(18, 18, 17, M.steel, { at: [0, 0, rodZ.across - 3.5], r: 3.5, bevel: 1.4 });
    b.lathe([[6.4, 0], [6.4, 5], [4.6, 6.5], [0, 6.5]], M.turned, { at: [0, 0, rodZ.up + 8], segs: 24 });
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(x * 6.3, y * 6.3, rodZ.up + 8, 1.4, M.black);
  });
  /** (its own z is that of its lower edge; its spokes lie under the rods) */
  const ring = k.part((b) => {
    b.prism(circle(16.4, 0, 0, 40), 5, M.red, { holes: [circle(12.2, 0, 0, 40)], bevel: 0.8 });
    b.box(26, 3, 3, M.red, { at: [0, 0, 2.5], bevel: 0 });
    b.box(3, 26, 3, M.red, { at: [0, 0, 2.4], bevel: 0 });
    b.cyl(5.5, 22, M.rod, { at: [0, 0, 3], segs: 20, bevel: 0 });
  });
  const ringUp = topOf(RECORDS.length - 1) + 1;

  // ------------------------------------------------------------------ the dials and the answer
  const applied: Slide = { at: LOOKUPS[0].applied, to: LOOKUPS[0].applied, speed: 0 };
  const known: Slide = { at: LOOKUPS[0].known, to: LOOKUPS[0].known, speed: 0 };

  const panel = 127;
  s.label('Owner of Atlas', 12, { at: [panel, 95.5, BED], ink: 'light', align: 'center', weight: 600 });
  const drum = { y: 71, z: BED + 16 };
  const answer = new Flips(k, 1, { w: 88, h: 26, px: 17, time: 0.42 });
  answer.at(0, panel, drum.y, drum.z);
  s.rod([panel - 49, drum.y, drum.z], [panel + 49, drum.y, drum.z], 3, M.rod);
  for (const x of [-1, 1]) s.box(5, 15, drum.z + 4, M.steel, { at: [panel + x * 48.5, drum.y, (drum.z + 4) / 2] });

  const face = BED + 7;
  const r = 29;
  const dials = [
    { name: 'known', x: 103.5, y: 18, slide: known, span: SPAN.known, weeks: upWeeks, stops: [day(2, 15), day(3, 15)], shown: -1, lift: 0 },
    { name: 'applied', x: 103.5, y: -60, slide: applied, span: SPAN.applied, weeks: acrossWeeks, stops: [day(1, 15), day(2, 15), day(3, 15)], shown: -1, lift: 0 },
  ];
  const dates = new Flips(k, 2, { w: 40, h: 17, px: 11.5, time: 0.2 });
  dials.forEach((d, i) => {
    s.lathe([[r + 2.6, 0], [r + 2.6, face + 2.5], [r, face + 2.5], [r - 0.6, face]], M.turned, { at: [d.x, d.y, 0], bevel: 0.9 });
    s.cyl(r, face, M.white, { at: [d.x, d.y, 0], bevel: 0 });
    for (const w of d.weeks) {
      const a = Dial.angle((w - d.span[0]) / (d.span[1] - d.span[0]));
      const long = isMonth(w) ? 7 : 4;
      const mid = r - 2 - long / 2;
      s.sheet(long, isMonth(w) ? 1.6 : 1, PRINT, { at: [d.x + mid * Math.cos(a), d.y + mid * Math.sin(a), face + 0.3], rot: [0, 0, a] });
    }
    s.label(d.name, 11.5, { at: [d.x + 34, d.y + 9, BED], ink: 'light', weight: 600 });
    dates.at(i, d.x + 53, d.y - 7, BED + 9);
  });
  const knobs = k.copies(2, (b) => {
    b.lathe([[17.5, 0], [17.5, 11]], KNURL, { segs: 36 });
    b.lathe([[17.5, 11], [15.5, 13.5], [6, 13.5], [5, 12.5], [0, 12.5]], M.turned, { segs: 36, bevel: 0.5 });
    b.prism([[8, -1.5], [23, -0.7], [23, 0.7], [8, 1.5]], 2, M.ink, { at: [0, 0, 13], bevel: 0.3 });
  });

  // ------------------------------------------------------------------ looking something up
  let which = 0;
  /** `read`: the ring is down on a record; `lift`, `run` and `land` lead to the next one */
  let step: 'read' | 'lift' | 'run' | 'land' = 'read';
  let clock = 0;
  /** (the first answer stands for a second only, so that something soon starts to move) */
  let hold = 1;
  /** the record that holds where the slides are, or are going */
  let holds = lookUp(applied.to, known.to);
  const down = new Spring(topOf(holds), topOf(holds), 190, 0.85);

  function go(to: { applied: number; known: number }, stay = HOLD): void {
    applied.to = to.applied;
    known.to = to.known;
    holds = lookUp(to.applied, to.known);
    applied.speed = known.speed = 0;
    hold = stay;
    if (step !== 'run') {
      step = 'lift';
      clock = 0;
    }
  }
  function next(): void {
    which = (which + 1) % LOOKUPS.length;
    go(LOOKUPS[which]!);
  }
  function read(): void {
    step = 'read';
    clock = 0;
    answer.show(0, `${RECORDS[holds]!.owner}, ${RECORDS[holds]!.id}`);
  }

  function advance(dt: number): void {
    clock += dt;
    if (step === 'read') {
      if (clock > hold) next();
    } else if (step === 'lift') {
      if (clock > LAND) step = 'run';
    } else if (step === 'run') {
      // one slide at a time: first the date it applied, then the date it was known
      if (drive(applied, dt) || drive(known, dt)) return;
      step = 'land';
      clock = 0;
    } else if (clock > LAND) read();
  }

  function draw(f: Frame, all: boolean): void {
    const dt = f.dt;
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));
    const toward = (x: number, goal: number, rate: number) => (all ? goal : ease(x, goal, rate, dt));
    const x = acrossAt(applied.at);
    const y = upAt(known.at);
    upright.position.x = x;
    level.position.y = y;
    head.position.set(x, y, 0);
    down.to = step === 'read' || step === 'land' ? topOf(holds) + 0.5 : ringUp;
    ring.position.set(x, y, to(down));
    screws.pose(0, -170, drives.across.y, screwZ, (x / lead) * Math.PI * 2, 0, 0);
    screws.pose(1, drives.up.x, -112, screwZ, (y / lead) * Math.PI * 2, 0, Math.PI / 2);

    keys.forEach((q, i) => {
      const on = step === 'read' && i === holds;
      const over = f.pointer.over && Math.abs(f.pointer.x - q.x) < 26 && Math.abs(f.pointer.y - q.y) < keyH / 2;
      q.out.to = on ? 1 : over ? 0.3 : 0;
      const out = to(q.out);
      names.at(i, q.x, q.y, topOf(i) + 3 + out * 3 - keyH / 2);
      q.lit = toward(q.lit, on ? 1 : 0, 45);
      names.paint(i, HUE.red, q.lit);
      q.bright = toward(q.bright, on ? 0 : 0.36, 9);
      plates.tint(i, HUE.gray, q.bright);
    });
    names.step(dt, all);
    answer.step(dt, all);

    dials.forEach((d, i) => {
      const { at, to: goal } = d.slide;
      const over = f.pointer.over && Math.hypot(f.pointer.x - d.x, f.pointer.y - d.y) < r;
      d.lift = toward(d.lift, over ? 2.5 : 0.5, 14);
      knobs.pose(i, d.x, d.y, face + d.lift, 0, 0, Dial.angle((at - d.span[0]) / (d.span[1] - d.span[0])));
      // while a dial turns, its date goes by in weeks
      const shown = at === goal ? at : day(2, 15) + Math.round((at - day(2, 15)) / 7) * 7;
      if (shown === d.shown) return;
      d.shown = shown;
      dates.show(i, dateText(shown));
    });
    dates.step(dt, all);
  }

  read();
  /** the first picture shows it at rest */
  let fresh = true;
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        // the later lookup, which finds the correction, or the one that was clicked on since
        if (!settled) {
          settled = true;
          which = LOOKUPS.length - 1;
          go(LOOKUPS[which]!);
        }
        applied.at = applied.to;
        known.at = known.to;
        read();
        draw(f, true);
        return false;
      }
      advance(f.dt);
      draw(f, fresh);
      fresh = false;
      return true;
    },
    press(x, y) {
      const dial = dials.find((d) => Math.hypot(x - d.x, y - d.y) < r + 3);
      if (dial) {
        const stop = dial.stops.find((d) => d > dial.slide.to) ?? dial.stops[0]!;
        go({ applied: applied.to, known: known.to, [dial.name]: stop }, HOLD * 2);
      } else if (x > left && x < right && y > bottom && y < top) {
        const at = (span: readonly [number, number], share: number) => Math.round(mix(span[0], span[1], share));
        go({ applied: at(SPAN.applied, (x - left) / (right - left)), known: at(SPAN.known, (y - bottom) / (top - bottom)) }, HOLD * 2);
      } else next();
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
