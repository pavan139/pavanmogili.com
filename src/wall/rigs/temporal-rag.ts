/**
 * Temporal RAG: who owned Atlas on February 15, looked up twice.
 *
 * The two plates are the records that the example in the README answers with. Across lies the date
 * a record applies to, up the date it is known by. The correction lies on top of the record it
 * corrects, which stays as it was. The upright rod is clamped at the date that is asked about. The
 * other one is moved to the date of knowledge. Where they cross, a red stylus rides on the plates,
 * and whichever record lies on top there is the answer.
 *
 * What drives what: the brass pinion of the motor turns the large wheel, which never stops. A pin
 * on the wheel runs in the level slot of an arm (a Scotch yoke), and the arm is part of the
 * carriage that holds the level rod. So the rod goes up and down its rail once for each turn. It is
 * slowest where it turns round, and that is at the two dates of knowledge. The stylus is pressed on
 * the plates by a spring and climbs on to the upper one by itself.
 *
 * The README gives the two lookups and their answers, not the days on which the records begin.
 * So the scales name only the days of the lookups: the lower plate begins somewhere before the
 * first, and the correction somewhere between the two.
 *
 * A click makes the other lookup, or the one whose half of the plates was clicked: the wheel
 * hurries there by the shorter way, and then turns slowly for a while.
 */
import { circle, rrect, sector, slot } from '../build';
import { carriage, flange, rail, strokes } from '../machine';
import { meshed, pitchRadius, TAU } from '../mechanics';
import { SIZE, ease, type Frame, type Kit, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/** The two records of the example. The second corrects the first. */
const RECORDS = [
  { id: 'a2', owner: 'Ben' },
  { id: 'a3', owner: 'Cora' },
] as const;
/**
 * Both lookups ask about February 15: once as known then, and once as known four weeks later. Each
 * is made while the pin of the wheel is at `turn`, its lowest and its highest place.
 */
const LOOKUPS = [
  { known: 'Feb 15', finds: 0, y: -32, turn: -Math.PI / 2 },
  { known: 'Mar 15', finds: 1, y: 30, turn: Math.PI / 2 },
] as const;
const WEEK = (LOOKUPS[1].y - LOOKUPS[0].y) / 4;
/** halfway between the two, and how far the pin of the wheel is from its axis */
const MIDDLE = (LOOKUPS[0].y + LOOKUPS[1].y) / 2;
const CRANK = (LOOKUPS[1].y - LOOKUPS[0].y) / 2;

/** How many times faster than the seconds in this file it runs, and the seconds of one turn of the wheel. */
const PACE = 2;
const ROUND = 8.4;
/** The answer comes when the wheel is this near to a lookup, and is taken down when it is this far on. */
const COMES = 0.95;
const GOES = 1.25;

const BED = 6;
/** the field of the two dates, and the date that is asked about */
const FIELD = { left: -130, right: 46, bottom: -92, top: 82 };
const ASKED = -62;
/** the plates: how thick they are, where they begin, and how wide the slope at their edge is */
const THICK = 9;
const FIRST = { x: ASKED - WEEK * 1.5, y: LOOKUPS[0].y - WEEK * 2.5 };
const SECOND = MIDDLE;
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
  strokes(s, LOOKUPS[0].y - WEEK * 3, LOOKUPS[1].y + WEEK * 3, 10, 6, { at: [scale.x + 14, 0, scale.z], rot: [0, 0, Math.PI / 2], long: 9 });
  strokes(s, ASKED - WEEK * 4, ASKED + WEEK * 6, 10, 5, { at: [0, scale.y + 8.5, scale.z], long: 9 });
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
  // (clear of where the level rod turns round)
  const key = RECORDS.map((_, i) => ({ x: 6, y: LOOKUPS[i]!.y + (i ? 22 : -21), out: new Spring(0, 0, 50), lit: 0, dim: 0 }));

  // ------------------------------------------------------------------ the upright rod, clamped at the date that is asked about
  const crossZ = 42;
  s.rod([ASKED, scale.y - 2, crossZ], [ASKED, top + 3, crossZ], 2.6, M.rod);
  for (const [y, h] of [[scale.y - 1, 15], [top + 2, 9]] as const) {
    s.slab(16, h, crossZ + 5 - scale.z, M.black, { at: [ASKED, y, scale.z], r: 2, bevel: 1 });
    s.screw(ASKED, y, crossZ + 5, h > 10 ? 3.6 : 2.6, M.brass);
  }

  // ------------------------------------------------------------------ the rail, and the carriage with the level rod, the stylus's block and the arm
  const railX = 63;
  rail(s, railX, -115, railX, top + 2, { z: BED, w: 11, h: 10, step: 33 });
  const cross = crossZ + 6;
  /** the arm is this far below the rod, so that the wheel has room between the two signs */
  const arm = { y: -16, z: 24, t: 6 };
  const module = 2;
  const wheel = { teeth: 38, r: pitchRadius(38, module), x: 129, y: MIDDLE + arm.y };
  const guideX = 170;
  const slide = k.part((b) => {
    carriage(b, 42, 24, 18, { at: [railX, -6, BED], rot: [0, 0, Math.PI / 2], w: 11, screws: false });
    b.slab(27, 19, cross + 5 - 24, M.black, { at: [railX, 1.5, 24], r: 2, bevel: 1 });
    for (const d of [-1, 1]) b.screw(railX + d * 8.5, 1.5, cross + 5, 2.4, M.steel);
    // (it ends well before the scale: from the side it is seen farther to the left than it is)
    b.rod([left + 18, 0, cross], [railX, 0, cross], 2.6, M.rod);
    b.cyl(4, 8, M.brass, { at: [left + 18, 0, cross], rot: [0, Math.PI / 2, 0], bevel: 0.8, segs: 14 });
    // the arm with its slot, screwed on the carriage, and the bush at its other end
    b.prism(rrect(guideX - 50, 14.4, 2.4, (guideX + 50) / 2, arm.y), arm.t, M.steel, { at: [0, 0, arm.z], bevel: 0.9, holes: [slot(wheel.x - CRANK, arm.y, wheel.x + CRANK, arm.y, 7.4, 7)] });
    for (const d of [-1, 1]) b.screw(railX + d * 7, arm.y, arm.z + arm.t, 2.6, M.black);
    b.slab(10.5, 18, 10, M.black, { at: [guideX, arm.y, arm.z - 2], r: 1.6, bevel: 0.9 });
    // the block in which the two rods cross
    b.slab(19, 19, 16, M.steel, { at: [ASKED, 0, crossZ - 5], r: 3.5, bevel: 1.3, holes: [circle(5, 0, 0, 20)] });
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.screw(ASKED + x * 6.7, y * 6.7, crossZ + 11, 1.4, M.black);
  });
  // the rod that keeps the far end of the arm on its way
  const guide = { from: wheel.y - CRANK - 13, to: wheel.y + CRANK + 13, z: arm.z + arm.t / 2 };
  s.rod([guideX, guide.from, guide.z], [guideX, guide.to, guide.z], 2.1, M.rod);
  for (const y of [guide.from, guide.to]) {
    s.box(8.4, 7, guide.z + 4 - BED, M.black, { at: [guideX, y, (guide.z + 4 + BED) / 2], bevel: 0.9 });
    s.screw(guideX, y, guide.z + 4, 2.2, M.steel);
  }

  // ------------------------------------------------------------------ the wheel with its pin, and the motor's pinion
  const away = -2.27;
  const pinion = { teeth: 10, r: pitchRadius(10, module), x: 0, y: 0 };
  pinion.x = wheel.x + (wheel.r + pinion.r) * Math.cos(away);
  pinion.y = wheel.y + (wheel.r + pinion.r) * Math.sin(away);
  flange(s, wheel.x, wheel.y, BED, 15, 4, { t: 4.4, balls: 0 });
  flange(s, pinion.x, pinion.y, BED, 14, 3, { t: 3.6, balls: 0 });
  const large = k.part((b) => {
    b.gear({ teeth: wheel.teeth, r: wheel.r, t: 5, spokes: 5, spokeWidth: 3, hub: 9, rim: 8.4 }, M.gray, { hubSurf: M.turned });
    // (its weight balances the pin and what the pin moves)
    b.prism(sector(wheel.r - 18, wheel.r - 4.4, Math.PI - 0.66, Math.PI + 0.66), 4, M.turned, { at: [0, 0, 5], bevel: 0.8 });
    for (const d of [-1, 1]) b.screw(-(wheel.r - 11) * Math.cos(d * 0.42), (wheel.r - 11) * Math.sin(d * 0.42), 9, 2, M.black);
    b.lathe([[4, 0], [4, 8], [2.4, 8], [0, 7.6]], M.brass, { at: [0, 0, 0], bevel: 0.5, segs: 16 });
    // the pin with its roller, and the washer that keeps the arm on it
    b.cyl(5.4, 3, M.black, { at: [CRANK, 0, 5], segs: 18, bevel: 0.6 });
    b.cyl(3.4, arm.z + arm.t - 11 - 5, M.brass, { at: [CRANK, 0, 5], segs: 16, bevel: 0.4 });
    b.lathe([[5.2, 0], [5.2, 1.6], [2.6, 1.6], [2.6, 2.8], [0, 2.8]], M.brass, { at: [CRANK, 0, arm.z + arm.t - 11 + 0.4], bevel: 0.5, segs: 18 });
  }, { at: [wheel.x, wheel.y, 11] });
  const small = k.part((b) => void b.gear({ teeth: pinion.teeth, r: pinion.r, t: 7, hub: 4 }, M.brass, { hubSurf: M.turned }), { at: [pinion.x, pinion.y, 10] });

  // ------------------------------------------------------------------ the stylus where the rods cross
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
  /** how far the wheel has turned (it begins on its way to the later date), and how fast it turns: 1 is its own speed */
  let turn = -0.15;
  const drive = new Spring(1, 1, 60);
  /** the lookup somebody asked for: how far the wheel has turned by then, and which way it hurries there (0: it does not) */
  let goal: number = LOOKUPS[1].turn;
  let way = 0;
  /** it has got there, and turns slowly for a while */
  let stay = false;
  /** the lookup it is at or on its way to, and the record it has found (or -1) */
  let which = 1;
  let found = -1;

  const about = {
    stylus: k.tell({ x: ASKED, y: MIDDLE, z: 50, w: 32, h: 32, name: 'Stylus', plain: 'It touches whichever record lies on top where the two dates cross.', exact: 'The newest visible record at the as_of date' }),
  };
  // (on the scale and on the sign alike)
  for (const at of [{ x: scale.x, y: (top + bottom) / 2, z: scale.z, w: 40, h: top - bottom }, { x: panel, y: rows[0]!.y, z: 32, w: 84, h: 28 }])
    k.tell({ ...at, name: 'Known on', plain: 'What had been written down by this date. Later corrections are not seen.', exact: 'known_at: the recording time cutoff, inclusive' });
  k.tell({ x: (left + right) / 2, y: scale.y, z: scale.z, w: right - left, h: 17, name: 'Applied on', plain: 'The day the question is about. It is the same in both lookups.', exact: 'as_of: the effective time cutoff, inclusive' });
  key.forEach((q, i) =>
    k.tell({ x: q.x, y: q.y, z: topOf(i) + 6, w: 58, h: 24, name: i ? 'Correction' : 'First record', plain: i ? 'It came in later and names Cora. It lies on the old record and does not replace it.' : 'The record that was there first. It names Ben, and nobody rewrites it.', exact: i ? 'Event a3, same entity, attribute and boundary' : 'Event a2, immutable once it is appended' }),
  );
  k.tell({ x: wheel.x, y: wheel.y, z: 30, w: 80, h: 80, name: 'Wheel', plain: 'It never stops. Its pin slides in the slot and takes the level rod to both dates of knowledge.', exact: 'Scotch yoke: one turn makes both lookups' });
  k.tell({ x: panel, y: rows[1]!.y, z: 32, w: 84, h: 28, name: 'Answer', plain: 'The answer and the record it was taken from, so it can be looked up.', exact: 'Ben cites a2, Cora cites a3' });

  /** how far the wheel is from where this lookup is made, from 0 to half a turn */
  const off = (lookup: number): number => Math.abs(((((turn - LOOKUPS[lookup]!.turn) % TAU) + TAU + Math.PI) % TAU) - Math.PI);

  /** Make this lookup next: on to it, or back if that is much shorter. */
  function go(lookup: number): void {
    const on = (((LOOKUPS[lookup]!.turn - turn) % TAU) + TAU) % TAU;
    way = on > TAU * 0.6 ? -1 : 1;
    goal = turn + (way > 0 ? on : on - TAU);
    stay = false;
    which = lookup;
  }

  function draw(f: Frame, all: boolean): void {
    const { dt } = f;
    const y = MIDDLE + CRANK * Math.sin(turn);
    slide.position.y = y;
    large.rotation.z = turn;
    small.rotation.z = meshed(turn, wheel.teeth, pinion.teeth, away);
    const z = topOf(0) + THICK * ramp(SECOND - SLOPE - 3, SECOND + 2, y);
    stylus.position.set(ASKED, y, z);
    about.stylus.y = y;

    // the answer comes when the stylus rests on a record, and is taken down before it leaves that
    const goalOf = LOOKUPS[which]!;
    found = off(which) < (found === goalOf.finds ? GOES : COMES) ? goalOf.finds : -1;
    key.forEach((q, i) => {
      const over = f.pointer.over && Math.abs(f.pointer.x - q.x) < 29 && Math.abs(f.pointer.y - q.y) < 12;
      q.out.to = i === found ? 1 : over ? 0.4 : 0;
      const out = all ? q.out.set(q.out.to).x : q.out.step(dt);
      const lit = i === found ? 1 : 0;
      q.lit = all ? lit : ease(q.lit, lit, 6, dt);
      q.dim = all ? 1 - lit : ease(q.dim, 1 - lit, 4, dt);
      const at = topOf(i) - 2 + out * 5;
      keys.at(i, q.x, q.y, at).tint(i, HUE.red, q.lit);
      plates.tint(i, HUE.gray, q.dim * 0.55);
      const on = q.lit > 0.5 ? 1 : 0;
      inks[on]!.print(i, names[i]!, 12.5, q.x, q.y, at + 6.3);
      inks[1 - on]!.at(i, 0, 0, -900, 0);
    });
    flips.show(0, goalOf.known);
    const record = RECORDS[found];
    flips.show(1, record ? `${record.owner}, ${record.id}` : '');
    flips.step(dt, all);
    k.say(which ? 'By March 15 a correction had come in. The answer is Cora.' : 'Going by what was known on February 15, the answer is Ben.');
  }

  /** the first picture has nothing on its way but the wheel */
  let fresh = true;
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        // the later lookup, which finds the correction, or the one that was clicked on since
        if (!settled) {
          if (!way) go(1);
          turn = goal;
          way = 0;
          drive.set(1);
        }
        settled = true;
        draw(f, true);
        return false;
      }
      settled = false;
      if (way && (goal - turn) * way < 0.5) [way, stay] = [0, true];
      if (turn > goal + 0.5) stay = false;
      drive.to = way ? way * 2.2 : stay ? 0.35 : 1;
      // (it is said and shown which date is next shortly before the rod gets into the other half)
      if (!way && !stay) which = Math.sin(turn + 0.18) > 0 ? 1 : 0;
      turn += (TAU / ROUND) * drive.step(f.dt) * f.dt;
      draw(f, fresh);
      fresh = false;
      return true;
    },
    press(px, py) {
      const onPlates = px > left && px < right && py > bottom && py < top;
      go(onPlates ? (py > SECOND ? 1 : 0) : 1 - which);
      settled = false;
    },
  };
}

export default { ...SIZE.s, pace: PACE, build } satisfies RigModule;
