/**
 * Temporal RAG: who owned Atlas on February 15, looked up twice.
 *
 * The plates are the two records that the example in the README answers with. Across lies the date
 * a record applies to, up the date it is known by. The correction lies on top of the record it
 * corrects, which stays as it was.
 *
 * Two dials set the two dates. Each turns a lead screw that carries one rod of a cross slide.
 * Where the rods cross, a red ring comes down; the record it lands on holds at both dates, so its
 * name stands out and is shown as the answer.
 *
 * The README gives the two lookups and their answers, not the days on which the records begin.
 * So the scales name only the days of the lookups: the lower plate begins somewhere before the
 * first, and the correction somewhere between the two.
 *
 * A click makes the other lookup, or the one whose half of the plates was clicked.
 */
import { circle } from '../build';
import { SIZE, clamp, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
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

/** The two records of the example. The second corrects the first. */
const RECORDS = [
  { id: 'a2', owner: 'Ben' },
  { id: 'a3', owner: 'Cora' },
] as const;

/** Both lookups ask about the same day: once as known then, and once as known a month later. */
const APPLIED = day(2, 15);
const LOOKUPS = [
  { known: day(2, 15), finds: 0 },
  { known: day(3, 15), finds: 1 },
] as const;

/** the dates the scales cover */
const SPAN = { applied: [day(1, 8), day(3, 31)], known: [day(1, 27), day(3, 24)] } as const;
/** where on the wall those dates lie */
const FIELD = { left: -141, right: 44, bottom: -70, top: 112 };
const acrossAt = (d: number): number => mix(FIELD.left, FIELD.right, (d - SPAN.applied[0]) / (SPAN.applied[1] - SPAN.applied[0]));
const upAt = (d: number): number => mix(FIELD.bottom, FIELD.top, (d - SPAN.known[0]) / (SPAN.known[1] - SPAN.known[0]));

/** heights: the bed, and each plate on it */
const BED = 6;
const STEP = 11;
const topOf = (record: number): number => BED + STEP * (record + 1);

/** seconds the slide takes from one date to the other */
const RUN = 2.6;
/** seconds the ring has to lift, how long before the end of the run it lands, and how long that takes */
const LIFT = 0.35;
const NEAR = 0.2;
const LAND = 0.65;
/** seconds an answer stands, and a bar takes to roll over (see Flips) */
const HOLD = 3.1;
const ROLL = 0.6;
/** The date things are known by, when the slide is this many seconds along its run. */
const knownAt = (along: number): number => mix(LOOKUPS[0].known, LOOKUPS[1].known, ramp(0, RUN, along));

const LINE: Surf = { c: 0xa7a9ad, r: 0.9, m: 0 };
const PRINT: Surf = { c: M.inks.dark, r: 0.7, m: 0 };
const KNURL: Surf = { ...M.steel, g: Grain.knurl };
/** (enamel mirrors the lamp once it is painted red, and red has to stay red) */
const MATTE: Surf = { ...M.white, k: 0, r: 0.92 };

function build(k: Kit): Rig {
  const s = k.still;
  const { left, right, bottom, top } = FIELD;

  // ------------------------------------------------------------------ the bed and its scales
  plate(s, -56, 0, 248, 240, { t: BED, screws: false });
  plate(s, 127, 0, 106, 240, { t: BED });
  const weeks = (from: number, to: number) => Array.from({ length: 13 }, (_, i) => day(2, 1) + (i - 4) * 7).filter((d) => d > from && d < to);
  const acrossWeeks = weeks(...SPAN.applied);
  const upWeeks = weeks(...SPAN.known);
  /** the days of the lookups are marked on the scales by name */
  const asked: number[] = LOOKUPS.map((l) => l.known);

  const scaleX = left - 20;
  const scaleY = bottom - 11;
  s.slab(36, top - bottom, 5, M.white, { at: [scaleX, (top + bottom) / 2, BED], bevel: 0.8 });
  s.slab(right - left, 16, 5, M.white, { at: [(left + right) / 2, scaleY, BED], bevel: 0.8 });
  const scaleTop = BED + 5.3;
  for (const d of upWeeks) {
    const long = asked.includes(d) ? 35 : 5;
    s.sheet(long, 0.9, PRINT, { at: [scaleX + 18 - long / 2, upAt(d), scaleTop] });
    if (long > 5) s.label(dateText(d), 11, { at: [scaleX, upAt(d) + 3.5, scaleTop], align: 'center' });
  }
  for (const d of acrossWeeks) {
    const long = d === APPLIED ? 15 : 4;
    s.sheet(0.9, long, PRINT, { at: [acrossAt(d), scaleY + 8 - long / 2, scaleTop] });
  }
  s.label(dateText(APPLIED), 11, { at: [acrossAt(APPLIED) + 7, scaleY - 5.4, scaleTop] });
  s.label('known', 11, { at: [scaleX + 4, upAt((asked[0]! + asked[1]!) / 2) + 6, scaleTop], rot: [0, 0, Math.PI / 2], align: 'center', weight: 500 });
  s.label('applied', 11, { at: [right - 3, scaleY - 5.4, scaleTop], align: 'right', weight: 500 });

  // ------------------------------------------------------------------ the records
  const edge = { x: acrossAt(APPLIED - 14), y: [upAt(asked[0]! - 14), upAt((asked[0]! + asked[1]!) / 2)] };
  const plates = k.copies(RECORDS.length, (b) => void b.slab(20, 20, STEP, M.white, { bevel: 1 }));
  edge.y.forEach((y, i) => {
    plates.at(i, (edge.x + right) / 2, (y + top) / 2, topOf(i) - STEP);
    plates.stretch(i, right - edge.x - 20, top - y - 20);
    // the weeks are ruled on whatever plate is on top
    const [y1, z] = [edge.y[i + 1] ?? top, topOf(i) + 0.4];
    for (const d of acrossWeeks) if (acrossAt(d) > edge.x + 1) s.sheet(0.7, y1 - y - 2, LINE, { at: [acrossAt(d), (y + y1) / 2, z] });
    for (const d of upWeeks) if (upAt(d) > y + 1 && upAt(d) < y1 - 1) s.sheet(right - edge.x - 2, 0.7, LINE, { at: [(edge.x + right) / 2, upAt(d), z] });
  });

  /** each record's name, on a key that stands out of its plate when the record holds */
  const keyH = 21;
  const names = new Flips(k, RECORDS.length, { w: 52, h: keyH, px: 12.6, surf: MATTE, bevel: 1.6 });
  const keys = RECORDS.map((r, i) => {
    names.show(i, `${r.owner} ${r.id}`);
    return { x: 6, y: [17, top - 13][i]!, out: new Spring(0), lit: 0, bright: 0 };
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

  // (two threads side by side, so that a screw carries its nut far with few turns)
  const lead = 12;
  const screwLength = 226;
  const screws = k.copies(2, (b) =>
    b.in({ rot: [0, Math.PI / 2, 0] }, () => {
      b.cyl(2.6, screwLength, M.rod, { bevel: 0, segs: 10 });
      for (const phase of [0, Math.PI]) b.helix(3, 1.15, screwLength, screwLength / lead, M.steel, { radial: 4, step: 9, phase });
    }),
  );

  const rodZ = { across: 42.5, up: 48 };
  /** the rod that stands at the date it applied, on its nut */
  const x = acrossAt(APPLIED);
  s.rod([x, drives.across.y, rodZ.across], [x, top + 5, rodZ.across], 2.5, M.rod);
  s.slab(22, 25, rodZ.across + 6 - 14, M.black, { at: [x, -105.5, 14], r: 2.5 });
  for (const side of [-1, 1]) s.screw(x + side * 6.5, -112, rodZ.across + 6, 2.2, M.steel);
  /** the rod that lies at the date it was known; its end points at the scale */
  const level = k.part((b) => {
    b.rod([left + 17, 0, rodZ.up], [drives.up.x, 0, rodZ.up], 2.5, M.rod);
    b.cyl(4, 9, M.black, { at: [left + 17, 0, rodZ.up], rot: [0, Math.PI / 2, 0], bevel: 0.8 });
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
  const ringUp = topOf(RECORDS.length - 1) + 5;

  // ------------------------------------------------------------------ the dials and the answer
  const panel = 127;
  s.label('Owner of Atlas', 12, { at: [panel, 95.5, BED], ink: 'light', align: 'center', weight: 600 });
  const drum = { y: 71, z: BED + 16 };
  const answer = new Flips(k, 1, { w: 88, h: 26, px: 17 });
  answer.at(0, panel, drum.y, drum.z);
  s.rod([panel - 49, drum.y, drum.z], [panel + 49, drum.y, drum.z], 3, M.rod);
  for (const x of [-1, 1]) s.box(5, 15, drum.z + 4, M.steel, { at: [panel + x * 48.5, drum.y, (drum.z + 4) / 2] });

  const face = BED + 7;
  const r = 29;
  const dials = [
    { name: 'known', x: 103.5, y: 18, date: knownAt, span: SPAN.known, weeks: upWeeks, marks: asked },
    { name: 'applied', x: 103.5, y: -60, date: () => APPLIED, span: SPAN.applied, weeks: acrossWeeks, marks: [APPLIED] },
  ].map((d) => ({ ...d, shown: -1, lift: new Spring(0.5) }));
  const dates = new Flips(k, 2, { w: 40, h: 17, px: 11.5 });
  dials.forEach((d, i) => {
    s.lathe([[r + 2.6, 0], [r + 2.6, face + 2.5], [r, face + 2.5], [r - 0.6, face]], M.turned, { at: [d.x, d.y, 0], bevel: 0.9 });
    s.cyl(r, face, M.white, { at: [d.x, d.y, 0], bevel: 0 });
    for (const w of d.weeks) {
      const a = Dial.angle((w - d.span[0]) / (d.span[1] - d.span[0]));
      const long = d.marks.includes(w) ? 7 : 4;
      const mid = r - 2 - long / 2;
      s.sheet(long, long > 4 ? 1.6 : 1, PRINT, { at: [d.x + mid * Math.cos(a), d.y + mid * Math.sin(a), face + 0.3], rot: [0, 0, a] });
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
  /** `read`: the ring is down on a record; `run`: it is up, on its way to the next date; `land`: it comes down */
  let step: 'read' | 'run' | 'land' = 'read';
  let clock = 0;
  /** (the first answer stands for a moment only, so that something soon starts to move) */
  let hold = 0.8;
  /** the record that holds at the two dates */
  let holds: number = LOOKUPS[which]!.finds;
  const down = new Spring(topOf(holds));
  /**
   * How far along its run the slide is, in seconds, and which way these go by: forward to the later
   * date (1), back to the earlier one (-1). They turn round slowly, so a slide that is sent back
   * halfway does as well.
   */
  let along = 0;
  const pace = new Spring(0);
  const goal = () => (which ? RUN : 0);

  function go(lookup: number, stay = HOLD): void {
    which = lookup;
    pace.to = which ? 1 : -1;
    holds = LOOKUPS[which]!.finds;
    hold = stay;
    step = 'run';
    clock = 0;
  }
  const next = (stay = HOLD) => go((which + 1) % LOOKUPS.length, stay);
  function read(): void {
    step = 'read';
    clock = 0;
    answer.show(0, `${RECORDS[holds]!.owner}, ${RECORDS[holds]!.id}`);
  }

  function advance(dt: number): void {
    clock += dt;
    along = clamp(along + pace.step(dt) * dt, 0, RUN);
    if (step === 'read') {
      if (clock > hold) next();
    } else if (step === 'run') {
      if (clock < LIFT || Math.abs(goal() - along) > NEAR) return;
      step = 'land';
      clock = 0;
    } else if (clock > LAND) read();
  }

  function draw(f: Frame, all: boolean): void {
    const dt = f.dt;
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));
    const toward = (x: number, goal: number, rate: number) => (all ? goal : ease(x, goal, rate, dt));
    const y = upAt(knownAt(along));
    level.position.y = y;
    head.position.set(x, y, 0);
    down.to = step === 'run' ? ringUp : topOf(holds) + 0.5;
    ring.position.set(x, y, to(down));
    screws.pose(0, -170, drives.across.y, screwZ, (x / lead) * Math.PI * 2, 0, 0);
    screws.pose(1, drives.up.x, -112, screwZ, (y / lead) * Math.PI * 2, 0, Math.PI / 2);

    keys.forEach((q, i) => {
      const on = step === 'read' && i === holds;
      const over = f.pointer.over && Math.abs(f.pointer.x - q.x) < 26 && Math.abs(f.pointer.y - q.y) < keyH / 2;
      q.out.to = on ? 1 : over ? 0.3 : 0;
      const out = to(q.out);
      names.at(i, q.x, q.y, topOf(i) + 3 + out * 3 - keyH / 2);
      q.lit = toward(q.lit, on ? 1 : 0, 8);
      names.paint(i, HUE.red, q.lit);
      q.bright = toward(q.bright, on ? 0 : 0.36, 9);
      plates.tint(i, HUE.gray, q.bright);
    });
    names.step(dt, all);
    answer.step(dt, all);

    dials.forEach((d, i) => {
      const over = f.pointer.over && Math.hypot(f.pointer.x - d.x, f.pointer.y - d.y) < r;
      d.lift.to = over ? 2.5 : 0.5;
      knobs.pose(i, d.x, d.y, face + to(d.lift), 0, 0, Dial.angle((d.date(along) - d.span[0]) / (d.span[1] - d.span[0])));
      // (while a dial turns, its date goes by in weeks, and each is right when it has rolled up)
      const shown = APPLIED + Math.round((d.date(along + pace.x * ROLL) - APPLIED) / 7) * 7;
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
          go(LOOKUPS.length - 1);
        }
        along = goal();
        read();
        draw(f, true);
        return false;
      }
      advance(f.dt);
      draw(f, fresh);
      fresh = false;
      return true;
    },
    press(px, py) {
      const onPlates = px > left && px < right && py > bottom && py < top;
      if (onPlates) go(py > (bottom + top) / 2 ? 1 : 0, HOLD * 2);
      else next(HOLD * 2);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
