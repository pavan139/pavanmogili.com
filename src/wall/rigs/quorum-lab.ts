/**
 * quorum-lab: an entry counts once three of five servers have it. Two are not enough.
 *
 * Every server has a slide. It goes up for the red entry and down for the steel one, so a server
 * can never hold both. Each slide that moves takes up a length of cable, always the same, and a
 * weight at the end of the cable rises by that much: it adds up who has the entry. A line on the
 * scale marks three of five.
 *
 * A block cuts the network between the first two servers and the others. The old leader still
 * writes the red entry and sends it to its one follower: two of five. The other three choose a
 * leader of their own, and its entry reaches three. When the network is whole again, the red one
 * gives way to it.
 *
 * Each server has a rotor that never stops, inside its hollow crank. A leader keeps sending small
 * beads along the line, which only say that it is still there; an entry goes out as a larger one in
 * the same row. Once no bead comes through the block any more, the three on the other side choose a
 * leader of their own.
 *
 * What drives what: a message that arrives turns the server's crank a quarter, the crank pin moves
 * the slide in its slot, a pulley on the slide pushes the cable aside and the cable lifts the
 * weight. The pinion moves the block that cuts the line by its rack.
 *
 * The rule and the story are those of the project's README: a minority leader accepts a write, and
 * it does not appear in the committed history.
 */
import { circle, rrect, slot } from '../build';
import { rail } from '../machine';
import { rackOutline, rolling, TAU, type V2 } from '../mechanics';
import { blend, type Kit, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate, Round } from '../shared';
import { HUE, M } from '../surf';

const X = [-146, -102, -34, 10, 54] as const;
const [OLD, FOLLOWER, THIRD, NEW, FIFTH] = [0, 1, 2, 3, 4] as const;
const MAJORITY = Math.floor(X.length / 2) + 1;

/** what runs along the line: how fast, and from one bead to the next */
const SPEED = 55;
const BEAT = 0.72;
/** the second at which a leader sends its bead number `n` */
const sent = (n: number) => n * BEAT;
/** Seconds from the start of a round. It begins as everything goes back to where it was. */
const AT = { cut: 2.5, write: 2.3, copy: sent(4), stuck: sent(5), elect: 5.2, newWrite: 5.5, newCopy: sent(9), heal: 9, repair: sent(13), end: sent(21) } as const;
const CUT = 1.2;
const CRANK = 1;
const BACK = 1.3;
/** the way of a bead from one server to the next, in seconds, and how long before it is there the crank sets off */
const HOP = 44 / SPEED;
const EARLY = 0.13;
/** The state for a still picture: two have the red entry, and three have the other one. */
const TELLING = 8.6;
/** how fast the rotors turn, in radians a second */
const ROTOR = 3.75;

const BASE = 5;
/** the cables and pulleys, the crank with its pin, and the line the messages run on */
const Z = 22;
const PULLEY = 6;
const R = 18;
const GAP = 22;
const FIXED = 76;
const LINE = { y: 40, z: 43 };
const TAG = -40;
const GATE = { x: -68, way: 26, module: 1.6, teeth: 13 };
/** the two weights (red, steel), the pulleys over them, and where they hang when nobody has the entry */
const SCALE = { x: [109, 151], mid: 130, wide: 86, top: 95, r: 8, low: -46 } as const;

/** a pulley (or an end, with r = 0) that a cable passes: 1 if it lies to the left of the cable, -1 to the right */
interface Turn {
  x: number;
  y: number;
  r: number;
  side: 1 | -1;
}

function build(k: Kit): Rig {
  const s = k.still;
  plate(s, 0, 0, 356, 236, { t: BASE, screws: false });
  for (const x of [-169, 74]) for (const y of [-109, 109]) s.screw(x, y, BASE, 3, M.steel);

  // ------------------------------------------------------------------ the pulleys
  const wheel = (b: typeof s, x: number, y: number, r: number, z0: number) => {
    b.cyl(r - 0.6, Z + 1.4 - z0, M.black, { at: [x, y, z0], segs: 7, bevel: 0 });
    b.cyl(r + 2, 2, M.turned, { at: [x, y, Z + 1.4], segs: r > PULLEY ? 18 : 14, bevel: 0.5 });
    b.cyl(r * 0.45, 1.8, M.black, { at: [x, y, Z + 3.4], segs: 6, bevel: 0 });
  };
  const posts = [...new Set(X.flatMap((x) => [x - GAP, x + GAP]))];
  for (const x of posts) for (const d of [-1, 1]) wheel(s, x, d * FIXED, PULLEY, BASE);
  const over = SCALE.x.map((x, i) => x + (i ? SCALE.r : -SCALE.r));
  for (const x of over) wheel(s, x, SCALE.top, SCALE.r, BASE);
  wheel(s, over[1]!, -84, SCALE.r, BASE);
  for (const d of [-1, 1]) s.cyl(3.4, Z - 1, M.brass, { at: [-174, d * (FIXED - PULLEY), BASE], segs: 12, bevel: 0.6 });

  // ------------------------------------------------------------------ the five servers
  for (const x of X) {
    s.cyl(25, 3, M.ink, { at: [x, 0, BASE], segs: 26, bevel: 0.8 });
    // what guides the slide, and carries the line above it and the sign below it
    for (const y of [LINE.y, TAG]) {
      for (const d of [-1, 1]) s.prism(rrect(6, 13), 24, M.black, { at: [x + d * 7, y, BASE], bevel: 0 });
      s.box(20, 13, 5, M.black, { at: [x, y, 31], bevel: 0.8 });
    }
    s.cyl(8.4, 17, M.gray, { at: [x - 8.5, LINE.y, LINE.z], rot: [Math.PI / 2, Math.PI / 2, 0], segs: 14, bevel: 1.4, back: true });
  }
  for (const [a, b] of [[X[0], GATE.x - 9], [GATE.x + 9, X[4]]] as const) s.rod([a, LINE.y, LINE.z], [b, LINE.y, LINE.z], 1.8, M.rod, { segs: 8 });
  const cranks = k.copies(X.length, (b) => {
    b.prism(circle(21.6, 0, 0, 28), 6, M.white, { holes: [circle(14.6, 0, 0, 20)], bevel: 1 });
    b.cyl(2.7, 14, M.rod, { at: [R, 0, 5], segs: 10, bevel: 0 });
  });
  const rotors = k.copies(X.length, (b) => {
    // six blades that lean back a little
    const blades = Array.from({ length: 6 }, (_, i) => [[4, 0.02], [13.4, 0.3], [13.4, 0.82], [4, 0.72]].map(([r, a]): V2 => [r! * Math.cos((i + a!) * (TAU / 6)), r! * Math.sin((i + a!) * (TAU / 6))])).flat();
    b.prism(blades, 3, M.steelY, { bevel: 0.5, crease: 20 });
    b.cyl(4.6, 5, M.brass, { segs: 12, bevel: 0.7 });
  });
  const slides = k.copies(X.length, (b) => {
    // a slot for the crank pin, which only ever is on its right side, and a stem to each pulley
    b.prism(rrect(29, 13, 3, 10, 0), 5, M.steel, { at: [0, 0, 17.5], bevel: 0.8, holes: [slot(0, 0, R, 0, 5.8, 5)] });
    for (const d of [-1, 1]) {
      b.box(6, 54, 5, M.steelY, { at: [0, d * 33, 20], bevel: 0.7 });
      wheel(b, 0, d * (FIXED - PULLEY * 2 - 1), PULLEY, 17);
    }
  });

  // ------------------------------------------------------------------ the block that cuts the line
  const pinionR = (GATE.module * GATE.teeth) / 2;
  s.box(24, 8, 7, M.black, { at: [GATE.x, LINE.y + 42, 30], bevel: 0.8 });
  s.box(24, 8, 7, M.black, { at: [GATE.x, LINE.y - 38, 30], bevel: 0.8 });
  s.box(9, 96, 6, M.steelY, { at: [GATE.x, LINE.y + 2, 32], bevel: 0.7 });
  for (const y of [LINE.y + 42, LINE.y - 38]) s.box(8, 8, 26, M.black, { at: [GATE.x, y, 18], bevel: 0.6 });
  const block = k.part((b) => {
    // (at rest the piece of the line in it closes the gap; pushed down, the solid part is there)
    b.prism(rrect(16, 58, 2, 0, 16), 6, M.black, { at: [0, 0, 35.5], bevel: 1, back: true });
    b.rod([-9, 0, LINE.z], [9, 0, LINE.z], 1.8, M.rod, { segs: 8 });
    for (const d of [-1, 1]) b.box(3.6, 9, 6, M.gray, { at: [d * 5.6, 0, 43], bevel: 0.8 });
    b.slab(15, 24, 10, M.steelY, { at: [0, GATE.way + 4, 41], r: 1.5 });
    b.prism(rackOutline(-14, 44, GATE.module, 3), 5, M.steel, { at: [8, 0, 36], rot: [0, 0, -Math.PI / 2], bevel: 0.4 });
  });
  const pinionAt: V2 = [GATE.x + 8 + pinionR, LINE.y + 24];
  s.cyl(3, 36, M.rod, { at: [...pinionAt, BASE], segs: 12, bevel: 0.4 });
  const pinion = k.part(
    (b) => {
      b.gear({ teeth: GATE.teeth, r: pinionR, t: 6 }, M.brass);
      b.cyl(6, 5, M.black, { at: [0, 0, 8], segs: 16, bevel: 0.9 });
    },
    { at: [...pinionAt, 35.5] },
  );

  // ------------------------------------------------------------------ the messages
  // three rows of beads: from the old leader to the right, and from the new one to either side.
  // Each says how far its bead number `n` goes, and has as many beads as can be under way at once
  const rows = [
    { from: OLD, way: 1, first: 0, beads: 6, far: (n: number) => (n < 2 ? 200 : n < 15 ? 44 : 0) },
    { from: NEW, way: -1, first: 6, beads: 5, far: (n: number) => (n < 8 || n > 19 ? 0 : n < 13 || n > 18 ? 44 : n < 17 ? 156 : 112) },
    { from: NEW, way: 1, first: 11, beads: 2, far: (n: number) => (n < 8 || n > 19 ? 0 : 44) },
  ] as const;
  const beads = k.copies(13, (b) => void b.lathe([[4, -7], [6, -5], [6, 5], [4, 7]], M.white, { rot: [0, Math.PI / 2, 0], segs: 12, bevel: 0 }));
  /** when each server takes the red entry, and when the steel one: a little before its message is there */
  const red = [AT.write, AT.copy + HOP - EARLY, 99, 99, 99];
  const steel = [AT.repair + 156 / SPEED - EARLY, AT.repair + 112 / SPEED - EARLY, AT.newCopy + HOP - EARLY, AT.newWrite, AT.newCopy + HOP - EARLY];
  const won = AT.newCopy + HOP - EARLY + CRANK;

  // ------------------------------------------------------------------ the cables and what they lift
  const chainOf = (d: 1 | -1): { turns: Turn[]; movers: Turn[] } => {
    // (the upper cable runs under the fixed pulleys, the lower one over them)
    const turns: Turn[] = [{ x: -174, y: d * (FIXED - PULLEY), r: 0, side: 1 }];
    const movers: Turn[] = [];
    X.forEach((x, i) => {
      if (!i || X[i - 1]! + GAP !== x - GAP) turns.push({ x: x - GAP, y: d * FIXED, r: PULLEY, side: d });
      const mover: Turn = { x, y: 0, r: PULLEY, side: d > 0 ? -1 : 1 };
      movers.push(mover);
      turns.push(mover, { x: x + GAP, y: d * FIXED, r: PULLEY, side: d });
    });
    if (d < 0) turns.push({ x: over[1]!, y: -84, r: SCALE.r, side: 1 });
    turns.push({ x: over[d > 0 ? 0 : 1]!, y: SCALE.top, r: SCALE.r, side: d > 0 ? -1 : 1 });
    return { turns, movers };
  };
  const cables = [chainOf(1), chainOf(-1)];
  const pieces = cables.reduce((n, c) => n + c.turns.length, 0);
  const wires = k.copies(pieces + 2, (b) => void b.cyl(1.1, 1, M.rod, { bevel: 0, segs: 5 }));
  /** The length of a cable up to the top of its last pulley. With `first`, its pieces are laid from that one on. */
  function measure(turns: readonly Turn[], first = -1): number {
    let long = 0;
    let was = 0;
    for (let i = 1; i < turns.length; i++) {
      const [p, q] = [turns[i - 1]!, turns[i]!];
      const [dx, dy] = [q.x - p.x, q.y - p.y];
      const [far, off] = [Math.hypot(dx, dy), q.side * q.r - p.side * p.r];
      const way = Math.atan2(dy, dx) - Math.asin(off / far);
      long += Math.sqrt(far * far - off * off);
      if (i > 1) long += (((way - was) * p.side + TAU + Math.PI) % TAU - Math.PI) * p.r;
      was = way;
      const [nx, ny] = [-Math.sin(way), Math.cos(way)];
      if (first >= 0) wires.aim(first + i - 1, p.x - p.side * p.r * nx, p.y - p.side * p.r * ny, Z, q.x - q.side * q.r * nx, q.y - q.side * q.r * ny, Z);
    }
    const last = turns[turns.length - 1]!;
    return long + (((-Math.PI / 2 - was) * last.side + TAU * 2) % TAU) * last.r;
  }
  const lay = (up: number, d: 1 | -1) => d * (FIXED - PULLEY * 2 - 1) + R * up;
  const at = (c: number, first?: number, ups?: readonly number[]) => {
    const d = c ? -1 : 1;
    cables[c]!.movers.forEach((m, i) => (m.y = d * Math.max(FIXED - PULLEY * 2 - 1, d * lay(ups?.[i] ?? 0, d))));
    return measure(cables[c]!.turns, first);
  };
  const slack = [at(0), at(1)];
  /** what one slide adds */
  const unit = at(0, -1, [1]) - slack[0]!;

  const mark = (n: number) => SCALE.low + n * unit;
  s.slab(SCALE.wide, mark(5) - mark(0) + 34, 6, M.black, { at: [SCALE.mid, (mark(0) + mark(5)) / 2, BASE], r: 2 });
  for (const x of SCALE.x) rail(s, x, mark(0) - 13, x, mark(5) + 13, { z: BASE + 6, w: 7, step: 60 });
  for (let n = 0; n <= X.length; n++) {
    const most = n === MAJORITY;
    s.box(most ? 74 : 20, most ? 1.8 : 1, 1, M.white, { at: [SCALE.mid, mark(n) + (most ? -unit / 2 : 0), BASE + 6.4], bevel: 0 });
    s.box(13, 11, 1.6, M.black, { at: [SCALE.mid, mark(n), BASE + 6.8], bevel: 0.5 });
    s.label(String(n), 10.5, { at: [SCALE.mid, mark(n) - 3.7, BASE + 7.8], ink: 'light', align: 'center', weight: most ? 700 : 500 });
  }
  // ------------------------------------------------------------------ the signs, and the two weights
  const signs = new Flips(k, X.length + 3, { w: 40, h: 14, px: 10.5, pad: 2 });
  const WEIGHT = X.length + 1;
  for (const i of [0, 1]) signs.bars.stretch(WEIGHT + i, -15, -2);
  signs.paint(WEIGHT, HUE.red);
  X.forEach((x, i) => signs.at(i, x, TAG, 41));
  signs.at(X.length, SCALE.mid + 17, -105, 17);
  s.slab(SCALE.wide, 20, 5, M.black, { at: [SCALE.mid, -105, BASE], r: 2 });
  s.label('entry', 10.5, { at: [SCALE.mid - 9, -108.6, BASE + 5], ink: 'light', align: 'right' });

  // ------------------------------------------------------------------ every part at second c
  const nudges = X.map(() => new Spring(0));
  const ups = X.map(() => 0);
  let spun = 0;
  function pose(c: number, dt: number): void {
    const home = ramp(BACK, 0, c);
    spun = (spun + dt * ROTOR) % TAU;
    X.forEach((x, i) => {
      // (as the round begins they still stand where the last one has left them)
      const turn = c < BACK ? -home : ramp(red[i]!, red[i]! + CRANK, c) - ramp(steel[i]!, steel[i]! + (red[i]! < 99 ? 1.75 : CRANK), c) * (red[i]! < 99 ? 2 : 1);
      const a = turn * (Math.PI / 2) + nudges[i]!.x;
      const up = (ups[i] = Math.sin(a));
      cranks.pose(i, x, 0, BASE + 4, 0, 0, a);
      rotors.pose(i, x, 0, BASE + 4.5, 0, 0, spun + i * 0.4);
      slides.at(i, x, up * R, 0);
      // (dark in the middle, so that one color never turns into the other)
      cranks.tint(i, blend(HUE.graphite, turn > 0 ? HUE.red : HUE.white, Math.min(1, Math.abs(turn) * 1.4)));
    });
    let first = 0;
    cables.forEach(({ turns }, i) => {
      const y = SCALE.low + at(i, first, ups) - slack[i]!;
      first += turns.length;
      signs.at(WEIGHT + i, SCALE.x[i]!, y, BASE + 18);
      wires.aim(pieces + i, SCALE.x[i]!, y + 5, Z, SCALE.x[i]!, SCALE.top, Z);
    });

    const cut = ramp(AT.cut, AT.cut + CUT, c) * ramp(AT.heal + CUT, AT.heal, c);
    block.position.set(GATE.x, LINE.y - cut * GATE.way, 0);
    pinion.rotation.z = rolling(cut * GATE.way, pinionR, GATE.teeth, Math.PI);

    for (const { from, way, first, beads: many, far } of rows) {
      const last = Math.floor(c / BEAT);
      for (let n = last; n > last - many; n--) {
        const t = c - sent(n);
        const i = first + (((n % many) + many) % many);
        const message = (from === OLD && (n === 4 || n === 5)) || (from === NEW && (n === 9 || (n === 13 && way < 0)));
        // (one of the red ones goes on as far as the block, waits, and turns back)
        const stuck = from === OLD && n === 5;
        const on = n >= 0 && (stuck ? t < HOP + 1.7 : t * SPEED < far(n));
        const x = X[from] + way * Math.min(t * SPEED, 44 * (stuck ? 1 : 9)) + (stuck ? (GATE.x - 15 - X[FOLLOWER]) * ramp(HOP, HOP + 0.7, t) * ramp(HOP + 1.7, HOP + 1, t) : 0);
        // (inside a server it is out of sight)
        beads.at(i, x, LINE.y, on ? LINE.z : -900, message ? 1 : 0.74);
        beads.tint(i, !message ? HUE.gray : from === OLD ? HUE.red : HUE.white, message ? 1 : 0.4);
      }
    }

    X.forEach((_, i) => signs.show(i, (i === OLD && c < steel[OLD]!) || (i === NEW && c > AT.elect) ? 'leader' : 'server'));
    signs.show(X.length, c < AT.copy + HOP ? '' : c < won - 0.2 ? 'open' : 'counts');
    k.say(
      c < AT.copy + 0.5
        ? 'The network breaks: two servers here, three over there.'
        : c < AT.elect + 0.4
          ? 'Only two of five have the red entry, so it does not count.'
          : c < AT.heal + 0.4
            ? c < won - 0.4
              ? 'The other three choose a leader, which writes its own entry.'
              : 'Three of five have the entry of the new leader, so it counts.'
            : 'The network is whole again, and the red entry gives way.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: (X[0] + X[1]) / 2, y: -9, z: 24, w: 90, h: 76, name: 'Two servers', plain: 'Cut off from the rest, they can write an entry, but never make it count.', exact: 'minority partition: accepted, never committed' });
  k.tell({ x: X[3], y: -9, z: 24, w: 136, h: 76, name: 'Three servers', plain: 'More than half of the five. What they agree on stays.', exact: 'majority of 2f + 1 servers: f + 1 = 3, f = 2' });
  k.tell({ x: -46, y: LINE.y, z: 48, w: 236, h: 18, name: 'Network', plain: 'Messages run along this line from the leader to the others. The small ones only say that it is still there.', exact: 'AppendEntries, from the leader to each follower' });
  k.tell({ x: GATE.x + 5, y: LINE.y + 16, z: 46, w: 34, h: 66, name: 'Network break', plain: 'Pushed down, this block stops every message between the two sides.', exact: 'network partition, 2 | 3' });
  k.tell({ x: -46, y: 78, z: 26, w: 250, h: 26, name: 'Red cable', plain: 'Every server that takes the red entry pulls it in by the same length.', exact: 'a cable adder: lift = sum of the slides' });
  k.tell({ x: -46, y: -78, z: 26, w: 250, h: 26, name: 'Steel cable', plain: 'It counts the servers that have the other entry in the same way.', exact: 'one entry per log index on each server' });
  k.tell({ x: SCALE.mid, y: (mark(0) + mark(5)) / 2, z: 24, w: SCALE.wide, h: mark(5) - mark(0) + 34, name: 'The count', plain: 'Each weight shows how many servers have its entry. Three is the line to pass.', exact: 'commit when matchIndex reaches 3 of 5, in the current term' });
  k.tell({ x: SCALE.mid, y: -105, z: 17, w: SCALE.wide, h: 20, name: 'Entry', plain: 'Open until three of the five servers have it. From then on it counts.', exact: 'open: accepted by a leader; counts: committed' });

  signs.step(0, true);
  const clock = new Round(AT.end);
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        clock.at = TELLING;
        for (const n of nudges) n.set(0);
        pose(clock.at, 0);
        signs.step(0, true);
        return false;
      }
      settled = false;
      const dt = clock.step(f.dt);
      // the crank of the server under the pointer gives a little
      X.forEach((x, i) => {
        nudges[i]!.to = f.pointer.over && Math.hypot(f.pointer.x - x, f.pointer.y) < 24 ? 0.1 : 0;
        nudges[i]!.step(f.dt);
      });
      pose(clock.at, dt);
      signs.step(dt);
      return true;
    },
    press() {
      clock.press(0);
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 2.6, build } satisfies RigModule;
