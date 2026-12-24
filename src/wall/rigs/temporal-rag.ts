/**
 * Temporal RAG: who owned Atlas on February 15, looked up twice.
 *
 * The two plates are the records that the example in the README answers with. Across lies the date
 * a record applies to, up the date it is known by. The correction lies on top of the record it
 * corrects, which stays as it was. The upright rod is clamped at the date that is asked about. The
 * other one is moved to the date of knowledge. Where they cross, a red stylus rides on the plates,
 * and whichever record lies on top there is the answer.
 *
 * What drives what: the hand wheel turns a gear, that turns a pinion, and the pinion moves a rack.
 * The rack is screwed to the carriage that holds the level rod, so the rod goes up and down its
 * rail. The stylus is pressed on the plates by a spring and climbs on to the upper one by itself.
 *
 * The README gives the two lookups and their answers, not the days on which the records begin.
 * So the scales name only the days of the lookups: the lower plate begins somewhere before the
 * first, and the correction somewhere between the two.
 *
 * A click makes the other lookup, or the one whose half of the plates was clicked.
 */
import { circle } from '../build';
import { carriage, handwheel, pivot, rail, strokes } from '../machine';
import { meshed, pitchRadius, rackOutline, rolling } from '../mechanics';
import { SIZE, clamp, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/** The two records of the example. The second corrects the first. */
const RECORDS = [
  { id: 'a2', owner: 'Ben' },
  { id: 'a3', owner: 'Cora' },
] as const;
/** Both lookups ask about February 15: once as known then, and once as known four weeks later. */
const LOOKUPS = [
  { known: 'Feb 15', finds: 0, y: -44 },
  { known: 'Mar 15', finds: 1, y: 42 },
] as const;
const WEEK = (LOOKUPS[1].y - LOOKUPS[0].y) / 4;

/** Seconds: for the way from one date to the other, and how long an answer stands. */
const RUN = 2.6;
const HOLD = 4;

const BED = 6;
/** the field of the two dates, and the date that is asked about */
const FIELD = { left: -130, right: 46, bottom: -92, top: 82 };
const ASKED = -62;
/** the plates: how thick they are, where they begin, and how wide the slope at their edge is */
const THICK = 9;
const FIRST = { x: ASKED - WEEK * 1.5, y: LOOKUPS[0].y - WEEK * 1.5 };
const SECOND = (LOOKUPS[0].y + LOOKUPS[1].y) / 2;
const SLOPE = 9;
const topOf = (record: number): number => BED + THICK * (record + 1);

function build(k: Kit): Rig {
  const s = k.still;
  const { left, right, bottom, top } = FIELD;

  // ------------------------------------------------------------------ the question, the bed and its scales
  s.slab(360, 25, 10, M.white, { at: [0, 107.5, 0], r: 3, bevel: 1.2 });
  s.label('Who owned Atlas on February 15?', 14.5, { at: [0, 102.4, 10], align: 'center', weight: 650 });
  for (const d of [-1, 1]) s.screw(d * 170, 107.5, 10, 3, M.black);
  plate(s, 0, -15.5, 360, 209, { t: BED, screws: false });

  const scale = { x: left - 23, y: bottom - 12, z: BED + 4 };
  s.slab(40, top - bottom, 4, M.white, { at: [scale.x, (top + bottom) / 2, BED], r: 1.6, bevel: 0.8 });
  s.slab(right - left, 17, 4, M.white, { at: [(left + right) / 2, scale.y, BED], r: 1.6, bevel: 0.8 });
  // (a stroke for each week)
  strokes(s, LOOKUPS[0].y - WEEK * 2, LOOKUPS[1].y + WEEK, 7, 6, { at: [scale.x + 14, 0, scale.z], rot: [0, 0, Math.PI / 2], long: 9 });
  strokes(s, ASKED - WEEK * 3, ASKED + WEEK * 4, 7, 5, { at: [0, scale.y + 8.5, scale.z], long: 9 });
  for (const l of LOOKUPS) {
    s.sheet(39, 1.2, { c: M.inks.dark, r: 0.7, m: 0 }, { at: [scale.x, l.y, scale.z + 0.2] });
    s.label(l.known, 11, { at: [scale.x - 0.5, l.y + 3.6, scale.z], align: 'center', weight: 650 });
  }
  s.label('known', 11, { at: [scale.x + 4, (LOOKUPS[0].y + LOOKUPS[1].y) / 2 + 6, scale.z], rot: [0, 0, Math.PI / 2], align: 'center', weight: 500 });
  s.label('Feb 15', 11, { at: [ASKED + 12, scale.y - 5.2, scale.z], weight: 650 });
  s.label('applied', 11, { at: [right - 4, scale.y - 5.2, scale.z], align: 'right', weight: 500 });

  // ------------------------------------------------------------------ the records
  const plates = k.copies(RECORDS.length, (b) => {
    b.box(20, 20, THICK, M.white, { at: [0, 0, THICK / 2], bevel: 0.9 });
  });
  const wide = right - FIRST.x;
  [FIRST.y, SECOND].forEach((y, i) => plates.at(i, (FIRST.x + right) / 2, (y + top) / 2, topOf(i) - THICK).stretch(i, wide - 20, top - y - 20));
  // the slope over which the stylus gets on to the upper plate
  s.prism([[0, 0], [SLOPE, THICK], [SLOPE + 1, 0]], wide - 2, M.powder(HUE.gray, 0.85), { at: [FIRST.x + 1, SECOND - SLOPE, topOf(0)], rot: [Math.PI / 2, Math.PI / 2, 0], bevel: 0.3 });
  /** each record's name, on a key that stands out of its plate when the record is found */
  const keys = k.copies(RECORDS.length, (b) => void b.slab(58, 22, 6, M.white, { r: 2, bevel: 1 }));
  const inks = [k.prints(2), k.prints(2, 'light')] as const;
  const names = RECORDS.map((r) => k.print(`${r.owner}, ${r.id}`, 12.5, 650));
  const key = RECORDS.map((_, i) => ({ x: 6, y: LOOKUPS[i]!.y + 21, out: new Spring(0, 0, 50), lit: 0, dim: 0 }));

  // ------------------------------------------------------------------ the upright rod, clamped at the date that is asked about
  const crossZ = 42;
  s.rod([ASKED, scale.y - 2, crossZ], [ASKED, top + 3, crossZ], 2.6, M.rod);
  for (const [y, h] of [[scale.y - 1, 15], [top + 2, 9]] as const) {
    s.slab(16, h, crossZ + 5 - scale.z, M.black, { at: [ASKED, y, scale.z], r: 2, bevel: 1 });
    s.screw(ASKED, y, crossZ + 5, h > 10 ? 3.6 : 2.6, M.brass);
  }

  // ------------------------------------------------------------------ the rail, the carriage with the level rod, and its rack
  const railX = 63;
  const railH = 10;
  rail(s, railX, -115, railX, top + 2, { z: BED, w: 11, h: railH, step: 33 });
  const module = 2;
  const pinion = { teeth: 13, r: pitchRadius(13, module), x: 0, y: -20 };
  const wheel = { teeth: 20, r: pitchRadius(20, module), x: 0, y: pinion.y };
  /** the pitch line of the rack */
  const rackX = railX + 17;
  pinion.x = rackX + pinion.r;
  wheel.x = pinion.x + pinion.r + wheel.r;
  const rackZ = 17;
  const cross = crossZ + 6;
  const slide = k.part((b) => {
    carriage(b, 30, 24, 18, { at: [railX, 0, BED], rot: [0, 0, Math.PI / 2], w: 11, screws: false });
    b.slab(27, 22, cross + 5 - 24, M.black, { at: [railX, 0, 24], r: 2, bevel: 1 });
    for (const d of [-1, 1]) b.screw(railX + 7, d * 6, cross + 5, 2.4, M.steel);
    // (it ends well before the scale: from the side it is seen farther to the left than it is)
    b.rod([left + 18, 0, cross], [railX, 0, cross], 2.6, M.rod);
    b.cyl(4, 8, M.brass, { at: [left + 18, 0, cross], rot: [0, Math.PI / 2, 0], bevel: 0.8, segs: 14 });
    b.prism(rackOutline(-32, 70, module, 4), 7, M.steel, { at: [rackX, 0, rackZ], rot: [0, 0, -Math.PI / 2], bevel: 0.4 });
  });
  // (the teeth of an outline along x point up; turned like this they point at the pinion)
  const small = k.part((b) => void b.gear({ teeth: pinion.teeth, r: pinion.r, t: 13, hub: 4.6 }, M.brass, { hubSurf: M.turned }), { at: [pinion.x, pinion.y, rackZ - 1] });
  const large = k.part((b) => {
    b.gear({ teeth: wheel.teeth, r: wheel.r, t: 6, spokes: 4, spokeWidth: 4, hub: 6 }, M.gray, { hubSurf: M.turned });
    b.cyl(3, 12, M.rod, { at: [0, 0, 6], segs: 12 });
    handwheel(b, 26, 13, { at: [0, 0, 14] });
  }, { at: [wheel.x, wheel.y, rackZ + 5] });
  for (const p of [pinion, wheel]) {
    s.cyl(8, 6, M.black, { at: [p.x, p.y, BED], segs: 20 });
    s.cyl(p === pinion ? 2 : 2.6, 30 - BED, M.turned, { at: [p.x, p.y, BED], segs: 12 });
  }

  // ------------------------------------------------------------------ the stylus where the rods cross
  const block = k.part((b) => {
    b.slab(19, 19, 16, M.steel, { at: [0, 0, crossZ - 5], r: 3.5, bevel: 1.3, holes: [circle(5, 0, 0, 20)] });
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(x * 6.7, y * 6.7, crossZ + 11, 1.4, M.black);
  }, { at: [ASKED, 0, 0] });
  const stylus = k.part((b) => {
    b.cyl(3.6, crossZ + 2, M.rod, { at: [0, 0, 4], segs: 16 });
    b.prism(circle(15.5, 0, 0, 36), 4, M.red, { at: [0, 0, 5], holes: [circle(11.6, 0, 0, 30)], bevel: 0.8 });
    for (let i = 0; i < 3; i++) b.box(13, 2.6, 2.6, M.red, { at: [6.5 * Math.cos((i * Math.PI * 2) / 3 + 0.5), 6.5 * Math.sin((i * Math.PI * 2) / 3 + 0.5), 7], rot: [0, 0, (i * Math.PI * 2) / 3 + 0.5], bevel: 0 });
    b.ball(4, M.chrome, { at: [0, 0, 4], segs: 14 });
    b.cyl(4.4, 5, M.red, { at: [0, 0, crossZ + 5], segs: 18, bevel: 1 });
  });

  // ------------------------------------------------------------------ what was known, and the answer
  const panel = 129;
  const flips = new Flips(k, 2, { w: 72, h: 24, px: 14, weight: 700 });
  const rows = [{ y: 46, text: 'As known on' }, { y: -98, text: 'Owner' }];
  rows.forEach((q, i) => {
    flips.at(i, panel, q.y, BED + 14);
    // (so far above its sign that the sign does not cover it when it is seen from below)
    s.label(q.text, 12, { at: [panel, q.y + 22.5, BED], ink: 'light', align: 'center', weight: 600 });
    s.rod([panel - 42, q.y, BED + 14], [panel + 42, q.y, BED + 14], 2.6, M.rod);
    for (const d of [-1, 1]) s.box(4.5, 13, 18, M.steel, { at: [panel + d * 40.5, q.y, BED + 9], bevel: 0.8 });
  });

  // ------------------------------------------------------------------ looking something up
  let which = 0;
  let clock = 0;
  /** (the first answer stands for a moment only, so that something soon starts to move) */
  let hold = 2.2;
  /** where the slide set off, how fast it was then and is now, for how many seconds it is on its way, and where it is */
  let from: number = LOOKUPS[0].y;
  let speed = 0;
  let push = 0;
  let going = RUN;
  let y: number = LOOKUPS[0].y;

  const about = {
    stylus: k.tell({ x: ASKED, y, z: 50, w: 32, h: 32, name: 'Stylus', plain: 'It touches whichever record lies on top where the two dates cross.', exact: 'The newest visible record at the as_of date' }),
  };
  // (on the scale and on the sign alike)
  for (const at of [{ x: scale.x, y: (top + bottom) / 2, z: scale.z, w: 40, h: top - bottom }, { x: panel, y: rows[0]!.y, z: 32, w: 84, h: 28 }])
    k.tell({ ...at, name: 'Known on', plain: 'What had been written down by this date. Later corrections are not seen.', exact: 'known_at: the recording time cutoff, inclusive' });
  k.tell({ x: (left + right) / 2, y: scale.y, z: scale.z, w: right - left, h: 17, name: 'Applied on', plain: 'The day the question is about. It is the same in both lookups.', exact: 'as_of: the effective time cutoff, inclusive' });
  key.forEach((q, i) =>
    k.tell({ x: q.x, y: q.y, z: topOf(i) + 6, w: 58, h: 24, name: i ? 'Correction' : 'First record', plain: i ? 'It came in later and names Cora. It lies on the old record and does not replace it.' : 'The record that was there first. It names Ben, and nobody rewrites it.', exact: i ? 'Event a3, same entity, attribute and boundary' : 'Event a2, immutable once it is appended' }),
  );
  k.tell({ x: wheel.x, y: wheel.y, z: 34, w: 54, h: 54, name: 'Hand wheel', plain: 'Turning it moves the level rod to another date of knowledge.', exact: `Gears ${wheel.teeth} to ${pinion.teeth}, then a rack` });
  k.tell({ x: panel, y: rows[1]!.y, z: 32, w: 84, h: 28, name: 'Answer', plain: 'The answer and the record it was taken from, so it can be looked up.', exact: 'Ben cites a2, Cora cites a3' });

  function go(lookup: number, stay = HOLD): void {
    if (lookup === which && clock < 0) return;
    which = lookup;
    from = y;
    push = speed;
    going = clamp(Math.abs(LOOKUPS[which]!.y - y) / (LOOKUPS[1].y - LOOKUPS[0].y), 0.4) * RUN;
    clock = -going;
    hold = stay;
  }

  function draw(f: Frame, all: boolean): void {
    const { dt } = f;
    const goal = LOOKUPS[which]!;
    const was = y;
    y = mix(from, goal.y, all ? 1 : ramp(-going, 0, clock));
    // (called back halfway, it slows down before it turns round)
    const q = clamp(1 + clock / going);
    if (!all) y += push * going * q * (1 - q) ** 3 * (1 + 3 * q);
    speed = all || dt <= 0 ? 0 : (y - was) / dt;
    slide.position.y = y;
    // the pinion rolls on the rack, which lies to its left and goes up when it turns clockwise
    const turn = rolling(pinion.y - y, pinion.r, pinion.teeth, Math.PI);
    small.rotation.z = turn;
    large.rotation.z = meshed(turn, pinion.teeth, wheel.teeth, 0);
    block.position.y = y;
    const z = topOf(0) + THICK * ramp(SECOND - SLOPE - 3, SECOND + 2, y);
    stylus.position.set(ASKED, y, z);
    about.stylus.y = y;

    // (the answer is taken down before the slide sets off, and comes when the stylus has got there)
    const found: number = all || clock > 0.15 ? goal.finds : -1;
    key.forEach((q, i) => {
      const over = f.pointer.over && Math.abs(f.pointer.x - q.x) < 29 && Math.abs(f.pointer.y - q.y) < 12;
      q.out.to = i === found ? 1 : over ? 0.4 : 0;
      const out = all ? q.out.set(q.out.to).x : q.out.step(dt);
      const lit = i === found ? 1 : 0;
      q.lit = all ? lit : ease(q.lit, lit, 6, dt);
      q.dim = all ? 1 - lit : ease(q.dim, i === goal.finds && clock > -0.4 ? 0 : 1, 4, dt);
      const at = topOf(i) - 2 + out * 5;
      keys.at(i, q.x, q.y, at).tint(i, HUE.red, q.lit);
      plates.tint(i, HUE.gray, q.dim * 0.55);
      const on = q.lit > 0.5 ? 1 : 0;
      inks[on]!.print(i, names[i]!, 12.5, q.x, q.y, at + 6.3);
      inks[1 - on]!.at(i, 0, 0, -900, 0);
    });
    flips.show(0, goal.known);
    const record = RECORDS[found];
    flips.show(1, record ? `${record.owner}, ${record.id}` : '');
    flips.step(dt, all);
    k.say(
      clock < 0 ? (which ? 'The same question again, as known four weeks later.' : 'Back to what was known on February 15.')
      : which ? 'By then a correction had come in. The answer is Cora.'
      : 'Going by what was known on that day, the answer is Ben.',
    );
  }

  /** the first picture shows it at rest */
  let fresh = true;
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        // the later lookup, which finds the correction, or the one that was clicked on since
        if (!settled) go(1);
        settled = true;
        clock = 1;
        draw(f, true);
        return false;
      }
      settled = false;
      clock += f.dt;
      if (clock > hold) go(1 - which);
      draw(f, fresh);
      fresh = false;
      return true;
    },
    press(px, py) {
      const onPlates = px > left && px < right && py > bottom && py < top;
      go(onPlates ? (py > SECOND ? 1 : 0) : 1 - which, HOLD * 1.5);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
