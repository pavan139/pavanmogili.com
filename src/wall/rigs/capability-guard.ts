/**
 * One key and two locks.
 *
 * What a signed capability lets an agent's tool call do, as a lock and its key. The key was cut
 * for note a, and for a single write:
 *
 *  - in its own lock it turns a quarter. The wheel of the lock drives a rack, and the pen on the
 *    rack writes a line of 24 marks: the demo of the project appends 24 bytes;
 *  - that was its only write. The counter goes to 0 and a bolt sinks into the wheel. When the key is
 *    turned again it only leans on the bolt, as the project turns a repeated request away;
 *  - the lock of note b has its groove on the other side. The rib on the blade meets the face of
 *    that lock, so the key does not go all the way in, and nothing behind it moves.
 *
 * An arm carries the key. It swings on a column that also slides, and its wrist shows the key from
 * the side on the way from one lock to the other. A click on a lock sends the key there.
 */
import { circle, gearOutline, sector, soften, type Builder, type V2 } from '../build';
import { SIZE, Spring, clamp, mix, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips } from '../shared';
import { Grain, M, type Surf } from '../surf';

/** what the demo appends: one mark for each byte */
const BYTES = 24;

/** the locks stand this far to the left and right; the arm turns about a column between them */
const LOCK = { x: 96, y: 20 };
const COLUMN = -5;
const REACH = Math.hypot(LOCK.x, LOCK.y - COLUMN);
/** from upright to a lock */
const SWING = Math.PI / 2 - Math.atan2(LOCK.y - COLUMN, LOCK.x);
const QUARTER = Math.PI / 2;

/** heights above the wall */
const PLATE = 8;
const FACE = 25;
/** the key along its shank, from the middle of its collar: the tip, where the rib ends, the bow */
const KEY = { collar: 8, tip: 52, rib: 34, bow: 31, r: 20 };
/** the arm when the key is out, and how deep the key goes: into its own lock, and into the other */
const OUT = FACE + KEY.tip + 2;
const DEPTH = { own: OUT - FACE - KEY.collar - 1, other: OUT - FACE - KEY.rib };

/** the wheel of a lock, and how far a quarter turn moves its rack */
const WHEEL = { r: 41, teeth: 40 };
const STROKE = WHEEL.r * QUARTER;
/** the bolt leaves the wheel this much play, in radians, and the other lock leaves the key this much */
const PLAY = { own: 0.095, other: 0.07 };

/** the cards: their middle, and the height of the axis they turn on */
const CARD = { y: -84, z: 29.5, w: 148, h: 40, t: 4, line: 8 };
/** a mark, and the seconds its ink takes to spread */
const MARK = { w: 1.4, h: 10, s: 0.4 };
/** the joint of a pen on its rack, and how far the pen stands off when it is up, and out of the way */
const PEN = { y: -27, z: 22, up: 0.42, away: 1.1 };

/** what the counter says, by the number of writes that are left */
const LEFT = ['0 writes left', '1 write left'];

const HOLLOW: Surf = { c: 0x0b0c0e, r: 0.9, m: 0 };
const INK: Surf = { c: M.inks.dark, r: 0.7, m: 0 };
/** a little darker than bright steel, so that the faces keep their shape in full light */
const TURNED: Surf = { c: 0xb9bcc0, r: 0.25, m: 1, g: Grain.turned };
const STEEL: Surf = { c: 0xc2c5c9, r: 0.24, m: 1 };
const DARK: Surf = { c: 0x7d8186, r: 0.36, m: 1 };

/** One movement. What it does not name goes on with what it was doing. */
interface Move {
  /** seconds until the next one sets off, which may be while this one still comes to rest */
  next: number;
  /** seconds it takes to get to these places */
  s?: number;
  /** the arm: -1 at the lock of note a, 1 at that of note b, 0 upright */
  side?: number;
  /** how deep the key is in */
  deep?: number;
  /** how far it is turned */
  turn?: number;
  /** how far the card has turned over */
  card?: number;
  /** the pen, while it is not just off the paper: 0 to write, or out of the way */
  pen?: number;
}

/**
 * Something that is sent from place to place. The ways add up, so one that begins while the last is
 * still under way takes over from it without a jerk.
 */
class Glide {
  x = 0;
  to = 0;
  private readonly ways: { by: number; s: number; t: number }[] = [];
  go(to: number | undefined, s = 0): void {
    if (to === undefined) return;
    this.ways.push({ by: to - this.to, s, t: 0 });
    this.to = to;
  }
  /** Be there at once. */
  set(x: number): void {
    this.x = this.to = x;
    this.ways.length = 0;
  }
  step(dt: number): void {
    this.x = this.to;
    for (const w of this.ways) this.x -= w.by * (1 - ramp(0, w.s, (w.t += dt)));
    if (this.ways[0] && this.ways[0].t >= this.ways[0].s) this.ways.shift();
  }
}

function build(k: Kit): Rig {
  const s = k.still;

  // ------------------------------------------------------------------ the plate and what is fixed to it
  s.prism(soften(plateOutline(), 6), PLATE, M.graphite, { bevel: 1.6, round: 2 });
  for (const [x, y] of [[-170, -52], [170, -52], [0, -106]] as const) s.screw(x, y, PLATE, 3, M.steel);
  s.lathe([[16, 0], [16, 7], [13, 10], [8, 10]], M.black, { at: [0, COLUMN, PLATE], segs: 32 });
  for (const x of [-LOCK.x, LOCK.x]) {
    // the way of the rack: a rail below it, and two keepers over it
    s.slab(156, 8.5, 11, M.black, { at: [x, -35.7, PLATE], r: 2 });
    for (const d of [-52, 52]) {
      s.box(10, 15, 3, M.black, { at: [x + d, -29.5, 18.6] });
      s.screw(x + d, -34, 20, 2.3, M.steel);
    }
    // the bearings of the card
    for (const d of [-1, 1]) {
      s.slab(6, 14, 27, M.black, { at: [x + d * (CARD.w / 2 + 4), CARD.y, PLATE], r: 1.5 });
      s.cyl(1.7, 4, M.steel, { at: [x + d * (CARD.w / 2 + 2) - 2, CARD.y, CARD.z], rot: [0, QUARTER, 0], segs: 10 });
    }
  }
  s.in({ at: [LOCK.x, CARD.y, CARD.z] }, (b) => card(b, 'note b'));

  // ------------------------------------------------------------------ the counter and its bolt
  const count = new Flips(k, 1, { w: 90, h: 20, px: 13 });
  count.at(0, -125, 101, 24).show(0, LEFT[1]!).step(0, true);
  for (const d of [-1, 1]) s.slab(6, 14, 22, M.black, { at: [-125 + d * 49, 101, PLATE], r: 1.5 });
  s.slab(26, 13, 19, M.black, { at: [-LOCK.x, 79.5, PLATE], r: 2 });
  const bolt = k.part((b) => void b.box(9, 27, 7, M.white, { at: [0, 13.5, 0], bevel: 1 }), { at: [-LOCK.x, 0, 20.5] });

  // ------------------------------------------------------------------ the locks
  k.part((b) => shell(b, true), { at: [-LOCK.x, LOCK.y, 0] });
  const wheel = k.part((b) => rotor(b, -1), { at: [-LOCK.x, LOCK.y, 0] });
  k.part((b) => {
    shell(b, false);
    rotor(b, 1);
  }, { at: [LOCK.x, LOCK.y, 0] });
  const racks = k.copies(2, rack);
  const pens = k.copies(2, pen);

  // ------------------------------------------------------------------ note a
  const note = k.part((b) => card(b, 'note a'), { at: [-LOCK.x, CARD.y, CARD.z] });
  /** a line for each side of the card, and how much there is of each mark, 0 to 1 */
  const marks = k.copies(BYTES * 2, (b) => void b.box(MARK.w, MARK.h, 0.7, INK, { bevel: 0 }), note);
  const inked = new Float32Array(BYTES * 2);
  const markX = (i: number) => mix(-STROKE / 2 + 5, STROKE / 2 - 1.5, i / (BYTES - 1));
  for (let i = 0; i < BYTES; i++) {
    marks.at(i, markX(i), CARD.line, CARD.t / 2);
    marks.at(BYTES + i, markX(i), -CARD.line, -CARD.t / 2);
  }

  // ------------------------------------------------------------------ the arm and the key
  const arm = k.part(carrier);
  const key = k.part(cutKey, { at: [REACH, 0, 0] }, arm);

  // ------------------------------------------------------------------ what happens
  const side = new Glide();
  const deep = new Glide();
  const turn = new Glide();
  const flip = new Glide();
  let writes = 1;
  /** how far along the line the pen has written */
  let written = -STROKE;
  /** how often the card has turned over */
  let turned = 0;

  /** The key goes to a lock and does there what it can. */
  function* visit(lock: -1 | 1): Generator<Move> {
    const own = lock < 0;
    if (turn.to) {
      const s = turn.to === QUARTER ? 1.3 : 0.6;
      yield { s, turn: 0, next: s - 0.15 };
    }
    if (side.to !== lock) {
      if (deep.to) yield { s: 0.8, deep: 0, next: 0.7 };
      const s = 0.65 + 0.55 * Math.abs(side.to - lock);
      yield { s, side: lock, next: s - 0.15 };
    }
    if (!deep.to) yield { s: 0.9, deep: own ? DEPTH.own : DEPTH.other, next: 0.7 };
    if (own && writes) {
      yield { pen: 0, next: 0.25 };
      yield { s: 2, turn: QUARTER, pen: 0, next: 2 };
      yield { next: 0.3 };
      yield { s: 1.3, turn: 0, next: 1.6 };
    } else {
      // it leans on what does not give, and goes back as slowly as it came
      yield { s: 0.6, turn: own ? PLAY.own : PLAY.other, next: 1 };
      yield { s: 0.6, turn: 0, next: 0.5 };
    }
  }
  /** The key goes back to its place, and everything stands still. Then the next note, and one more write. */
  function* home(): Generator<Move> {
    if (deep.to) yield { s: 0.8, deep: 0, next: 0.7 };
    if (side.to) yield { s: 1.2, side: 0, next: 1.2 };
    yield { next: 2.3 };
    if (writes) return;
    // the pen makes room, and the card turns its clean side to the front
    yield { pen: PEN.away, next: 0.2 };
    yield { s: 1.15, card: flip.to + Math.PI, pen: PEN.away, next: 0.7 };
  }
  function* rounds(): Generator<Move> {
    for (;;) {
      yield { next: 0.35 };
      yield* visit(-1);
      yield* visit(-1);
      yield* visit(1);
      yield* home();
    }
  }
  function* asked(lock: -1 | 1): Generator<Move> {
    yield* visit(lock);
    yield* home();
    yield* rounds();
  }

  /** after less motion had put the key back in the middle */
  function* resumed(): Generator<Move> {
    yield* home();
    yield* rounds();
  }
  let story = rounds();
  /** the movement that set off last, and the seconds until the next one does */
  let move: Move = { next: 0 };
  let left = 0;
  function advance(dt: number): void {
    left -= dt;
    while (left <= 0) {
      move = story.next().value as Move;
      left += move.next;
      side.go(move.side, move.s);
      deep.go(move.deep, move.s);
      turn.go(move.turn, move.s);
      flip.go(move.card, move.s);
    }
    side.step(dt);
    deep.step(dt);
    turn.step(dt);
    flip.step(dt);
  }

  const drop = new Spring(0);
  const stylus = new Spring(PEN.up);
  const lean = new Spring(0);
  function draw(f: Frame, all: boolean): void {
    const { pointer: p, dt } = f;
    const to = (v: Spring, goal: number) => ((v.to = goal), all ? v.set(goal).x : v.step(dt));
    // at rest the key leans to the lock the pointer is on
    const near = !all && p.over && Math.abs(p.x) > 24 && side.to === 0;
    const at = side.x + to(lean, near ? Math.sign(p.x) * 0.06 : 0);

    const swing = QUARTER - at * SWING;
    arm.position.set(0, COLUMN, OUT - deep.x);
    arm.rotation.z = swing;
    // the wrist keeps the key upright, and turns it from its side to its tip on the way to a lock
    key.rotation.set(QUARTER * (1 - ramp(0.1, 1, Math.abs(at))), 0, Math.PI - swing + turn.x);

    const driven = side.x < -0.99 ? turn.x : 0;
    wheel.rotation.z = driven;
    const x = -STROKE / 2 + driven * WHEEL.r;
    racks.at(0, -LOCK.x + x, LOCK.y - WHEEL.r, 0).at(1, LOCK.x - STROKE / 2, LOCK.y - WHEEL.r, 0);

    pens.pose(0, -LOCK.x + x, PEN.y, PEN.z, -to(stylus, move.pen ?? PEN.up), 0, 0).pose(1, LOCK.x - STROKE / 2, PEN.y, PEN.z, -PEN.up, 0, 0);
    if (move.pen === 0) written = Math.max(written, x);
    // with the last mark the write is used up
    if (written > markX(BYTES - 1)) writes = 0;
    note.rotation.x = flip.x;
    if (Math.round(flip.x / Math.PI) > turned) {
      // the clean side has come to the front
      turned++;
      writes = 1;
      written = -STROKE;
    }
    // each mark spreads from under the pen when it has got there. On the back it shrinks away twice as
    // fast, or it would shine through while the card comes to rest
    for (let i = 0; i < BYTES * 2; i++) {
      const on = turned % 2 === (i < BYTES ? 0 : 1) && markX(i % BYTES) <= written;
      inked[i] = all ? +on : clamp(inked[i]! + (on ? dt : dt * -2) / MARK.s);
      const less = ramp(0, 1, inked[i]!) - 1;
      marks.stretch(i, MARK.w * less, MARK.h * less);
    }

    count.show(0, LEFT[writes]!).step(dt, all);
    // the bolt can only sink when the notch in the wheel is under it
    bolt.position.y = mix(58.5, 50, to(drop, !writes && turn.x <= PLAY.own ? 1 : 0));
  }

  let calm = false;
  return {
    update(f) {
      if (f.calm) {
        // after the round: the line is written, the counter is at 0, and the other card is blank
        if (!calm) for (const v of [side, deep, turn, flip]) v.set(0);
        calm = true;
        move = { next: 0 };
        turned = writes = 0;
        written = STROKE;
        draw(f, true);
        return false;
      }
      if (calm) {
        story = resumed();
        left = 0;
      }
      calm = false;
      advance(f.dt);
      draw(f, false);
      return true;
    },
    press(x) {
      const lock = Math.abs(x) > 24 ? (x < 0 ? -1 : 1) : writes ? -1 : 1;
      if (calm) {
        side.set(lock);
        deep.set(lock < 0 ? DEPTH.own : DEPTH.other);
        return;
      }
      story = asked(lock);
      // what is under way comes to its end first, but a pause is over at once
      if (!move.s) left = 0;
    },
  };
}

/** One plate for everything: a lobe behind each lock, the cards below, and a tab for the counter. */
function plateOutline(): V2[] {
  const r = 60;
  const lobe = (side: number, a0: number, a1: number): V2[] =>
    Array.from({ length: 25 }, (_, i) => {
      const a = mix(a0, a1, i / 24);
      return [side * LOCK.x + r * Math.cos(a), LOCK.y + r * Math.sin(a)];
    });
  return [
    [-177, -114], [177, -114], [177, -46], [156, -28],
    ...lobe(1, 0, Math.PI - 0.27),
    ...lobe(-1, 0.27, 1.16),
    [-72, 117], [-178, 117], [-178, 80], [-156, 60],
    [-156, -28], [-177, -46],
  ];
}

/** The fixed part of a lock: a steel ring, open below for the rack and above for the bolt. */
function shell(b: Builder, bolted: boolean): void {
  b.cyl(55, 2.5, M.black, { at: [0, 0, PLATE], segs: 72 });
  b.cyl(34, 0.2, HOLLOW, { at: [0, 0, PLATE + 2.5], bevel: 0 });
  const gap = 0.12;
  const arcs = bolted ? [[-QUARTER / 2, QUARTER - gap], [QUARTER + gap, 2.5 * QUARTER]] : [[-QUARTER / 2, 2.5 * QUARTER]];
  for (const [a0, a1] of arcs) b.prism(sector(45.5, 52.5, a0!, a1!), FACE - PLATE, TURNED, { at: [0, 0, PLATE], bevel: 1.4, round: 2 });
}

/**
 * The part the key turns: a toothed wheel, and on it a face with a plug in the middle. The keyway
 * has its groove on one side, and there is a notch in the rim for the bolt.
 */
function rotor(b: Builder, side: -1 | 1): void {
  b.teeth = WHEEL.teeth;
  b.prism(gearOutline(WHEEL.teeth, WHEEL.r), 5, DARK, { at: [0, 0, PLATE + 2.6], bevel: 0.5, crease: 26, holes: [circle(33)] });
  const R = 36;
  const a0 = QUARTER + Math.asin(6 / R);
  const a1 = QUARTER * 5 - Math.asin(8 / R);
  const rim: V2[] = Array.from({ length: 65 }, (_, i) => {
    const a = mix(a0, a1, i / 64);
    return [R * Math.cos(a), R * Math.sin(a)];
  });
  const base = PLATE + 7.6;
  b.prism([...rim, [8, 28.5], [-6, 28.5]], FACE - base, TURNED, { at: [0, 0, base], bevel: 1, holes: [circle(22, 0, 0, 48), circle(2.3, 29, 0), circle(2.3, -29, 0)] });
  const way = soften([[-3.5, -11.5], [3.5, -11.5], [3.5, 11.5], [-3.5, 11.5], [-3.5, 4.4], [-8.5, 4.4], [-8.5, -3.2], [-3.5, -3.2]], 1, 2);
  b.prism(circle(20.5, 0, 0, 48), FACE - base - 0.8, TURNED, { at: [0, 0, base], bevel: 0.8, holes: [side < 0 ? way : way.map(([x, y]) => [-x, y])] });
}

/** A toothed bar in mesh with the wheel, y = 0 on its pitch line, with the joint for the pen. */
function rack(b: Builder): void {
  const m = (2 * WHEEL.r) / WHEEL.teeth;
  const pitch = Math.PI * m;
  const half = 42;
  const top: V2[] = [];
  // (at rest the bar stands half a stroke to the left; there a gap has to be under the wheel)
  for (let i = 12; i > -14; i--) {
    const x = (i + 0.5) * pitch + STROKE / 2;
    if (Math.abs(x) > half - 3) continue;
    top.push([x + pitch * 0.36, -1.12 * m], [x + pitch * 0.115, 0.92 * m], [x - pitch * 0.115, 0.92 * m], [x - pitch * 0.36, -1.12 * m]);
  }
  b.prism([[-half, -10], [half, -10], [half, -1.12 * m], ...top, [-half, -1.12 * m]], 5, STEEL, { at: [0, 0, PLATE + 2.6], bevel: 0.5, crease: 20 });
  const y = PEN.y - LOCK.y + WHEEL.r;
  b.box(13, 9, PEN.z - PLATE - 6, M.black, { at: [0, y, (PEN.z + PLATE + 6) / 2] });
  b.cyl(2.6, 15, M.steel, { at: [-7.5, y, PEN.z], rot: [0, QUARTER, 0], segs: 12 });
}

/** A pen on its lever, which turns about the x axis; at 0 the tip is on the card. */
function pen(b: Builder): void {
  const y = CARD.y + CARD.line - PEN.y;
  const tip = CARD.z + CARD.t / 2 + 0.6 - PEN.z;
  b.rod([0, 2, 0], [0, y, tip + 7], 2.2, M.black, { segs: 10 });
  b.lathe([[0.7, 0], [2, 4], [4.4, 5], [4.4, 14], [2.4, 15], [0, 15]], M.black, { at: [0, y, tip], segs: 18, bevel: 0.5 });
}

/** A card on pins at its ends, the same on both sides, so that it can be turned over. */
function card(b: Builder, title: string): void {
  const { w, h, t, line } = CARD;
  b.box(w, h, t, M.paper, { bevel: 0.8 });
  for (const turn of [0, Math.PI])
    b.in({ rot: [turn, 0, 0] }, (q) => {
      q.box(STROKE + 6, 1.1, 0.5, M.gray, { at: [0, line - 6.6, t / 2], bevel: 0 });
      q.label(title, 13, { at: [0, -14.5, t / 2], align: 'center' });
    });
}

/** The outline of a bar with round ends of two sizes, one at x0 and one at x1. */
function taper(x0: number, r0: number, x1: number, r1: number): V2[] {
  const lean = Math.asin((r0 - r1) / (x1 - x0));
  const end = (x: number, r: number, a0: number, a1: number): V2[] =>
    Array.from({ length: 13 }, (_, i) => {
      const a = mix(a0, a1, i / 12);
      return [x + r * Math.cos(a), r * Math.sin(a)];
    });
  return [...end(x0, r0, QUARTER - lean, 3 * QUARTER + lean), ...end(x1, r1, lean - QUARTER, QUARTER - lean)];
}

/** The arm along the x axis, with its hub and the column that slides in the plate. */
function carrier(b: Builder): void {
  b.prism(taper(0, 14, REACH - 20, 7.5), 8, M.white, { at: [0, 0, -4], bevel: 1.6, round: 2, back: true, holes: [taper(25, 7.6, 63, 5)] });
  b.lathe([[10.5, 3.8], [10.5, 8], [0, 8]], M.black, { segs: 28 });
  b.screw(0, 0, 8, 5, M.steel);
  b.cyl(7.5, OUT, M.rod, { at: [0, 0, -OUT - 3], segs: 20 });
  // the wrist
  b.cyl(4.6, 14, STEEL, { at: [REACH - 23, 0, 0], rot: [0, QUARTER, 0], segs: 16 });
}
/** The key: its shank is the z axis, with the tip at the back. */
function cutKey(b: Builder): void {
  const { collar, tip, rib, bow, r } = KEY;
  b.lathe([[0, -collar], [10, -collar], [11, 1 - collar], [11, -1.6], [10, -1], [10, 1], [11, 1.6], [11, collar - 1], [10, collar], [0, collar]], STEEL, { segs: 28, bevel: 0.5 });
  // drawn as it is seen from the side: the bow to the right, the cuts below
  b.in({ rot: [Math.PI, QUARTER, 0] }, (q) => {
    const neck = Math.asin(9 / r);
    const outline: V2[] = [...Array.from({ length: 41 }, (_, i): V2 => {
      const a = mix(neck - Math.PI, Math.PI - neck, i / 40);
      return [bow + r * Math.cos(a), r * Math.sin(a)];
    }), [collar - 1.5, 9], [collar - 1.5, -9]];
    q.prism(outline, 8, M.red, { at: [0, 0, -4], bevel: 1.8, round: 2, back: true, holes: [circle(3.6, bow + 13, 0)] });
    q.label('a', 23, { at: [bow - 4, -6, 4], align: 'center', ink: 'light' });
    const cuts: V2[] = [[-14, -10], [-17, -5], [-20, -5], [-23, -9], [-26, -9], [-29, -4], [-32, -4], [-35, -10], [-38, -10], [-41, -6.5], [-44, -6.5], [-47, -9]];
    q.prism([[-6, 10], [-6, -10], ...cuts, [-tip, -3], [-tip, 4], [6 - tip, 10]], 5.5, STEEL, { at: [0, 0, -2.75], bevel: 0.8, back: true });
    q.box(rib - 6, 6, 3.4, DARK, { at: [-(rib + 6) / 2, 0.6, 4], bevel: 0.8 });
    q.box(tip - 9, 1.2, 0.4, INK, { at: [-(tip + 3) / 2, 6.2, 2.7], bevel: 0 });
  });
}

export default { ...SIZE.s, build } satisfies RigModule;
