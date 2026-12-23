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
 * What drives what: a message that arrives turns the server's crank a quarter, the crank pin moves
 * the slide in its slot, a pulley on the slide pushes the cable aside and the cable lifts the
 * weight. The pinion moves the block that cuts the line by its rack.
 *
 * The rule and the story are those of the project's README: a minority leader accepts a write, and
 * it does not appear in the committed history.
 */
import { rrect, slot } from '../build';
import { rail } from '../machine';
import { rackOutline, rolling, TAU, type V2 } from '../mechanics';
import { blend, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate, Round } from '../shared';
import { HUE, M } from '../surf';

const X = [-146, -102, -34, 10, 54] as const;
const [OLD, FOLLOWER, THIRD, NEW, FIFTH] = [0, 1, 2, 3, 4] as const;
const MAJORITY = Math.floor(X.length / 2) + 1;

/** Seconds from the start of a round. */
const AT = { cut: 0.5, write: 2.6, copy: 3.5, stuck: 4.9, elect: 8, newWrite: 8.8, newCopy: 9.7, heal: 13.9, repair: 15.7, back: 22.7, end: 25.1 } as const;
const CUT = 1.6;
const CRANK = 1.1;
const HOP = 0.95;
/** The state for a still picture: two have the red entry, and three have the other one. */
const TELLING = 12.6;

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
    b.cyl(r - 0.6, Z + 1.4 - z0, M.black, { at: [x, y, z0], segs: 8, bevel: 0 });
    b.cyl(r + 2, 2, M.turned, { at: [x, y, Z + 1.4], segs: 18, bevel: 0.5 });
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
    s.cyl(25, 3, M.ink, { at: [x, 0, BASE], segs: 30, bevel: 0.8 });
    // what guides the slide, and carries the line above it and the sign below it
    for (const y of [LINE.y, TAG]) {
      for (const d of [-1, 1]) s.prism(rrect(6, 13), 24, M.black, { at: [x + d * 7, y, BASE], bevel: 0 });
      s.box(20, 13, 5, M.black, { at: [x, y, 31], bevel: 0.8 });
    }
    s.cyl(8.4, 17, M.gray, { at: [x - 8.5, LINE.y, LINE.z], rot: [Math.PI / 2, Math.PI / 2, 0], segs: 14, bevel: 1.4, back: true });
  }
  for (const [a, b] of [[X[0], GATE.x - 9], [GATE.x + 9, X[4]]] as const) s.rod([a, LINE.y, LINE.z], [b, LINE.y, LINE.z], 1.8, M.rod, { segs: 8 });
  const cranks = k.copies(X.length, (b) => {
    b.cyl(21.6, 6, M.white, { segs: 28, bevel: 1 });
    b.lathe([[5, 6], [5, 8], [2.4, 8], [0, 7.6]], M.turned, { segs: 14, bevel: 0.6 });
    b.cyl(2.7, 14, M.rod, { at: [R, 0, 5], segs: 12, bevel: 0.6 });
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
  /** from a leader to another server, or as far as the block that is in the way */
  const messages = [
    { t: AT.copy, from: OLD, to: X[FOLLOWER], red: true, d: HOP },
    { t: AT.stuck, from: OLD, to: GATE.x - 14, red: true, d: 1.2, back: AT.stuck + 2 },
    { t: AT.newCopy, from: NEW, to: X[THIRD], d: HOP },
    { t: AT.newCopy + 0.2, from: NEW, to: X[FIFTH], d: HOP },
    { t: AT.repair, from: NEW, to: X[FOLLOWER], d: 1.5 },
    { t: AT.repair + 1.1, from: NEW, to: X[OLD], d: 1.7 },
  ] as const;
  const beads = k.copies(messages.length, (b) => void b.lathe([[4, -7], [6, -5], [6, 5], [4, 7]], M.white, { rot: [0, Math.PI / 2, 0], segs: 16, bevel: 0.8 }));
  messages.forEach((m, i) => 'red' in m && beads.tint(i, HUE.red));
  /** when each server takes the red entry, and when the steel one: a little before its message has come to rest */
  const early = 0.15;
  const red = [AT.write, AT.copy + HOP - early, 99, 99, 99];
  const steel = [AT.repair + 1.1 + 1.7 - early, AT.repair + 1.5 - early, AT.newCopy + HOP - early, AT.newWrite, AT.newCopy + 0.2 + HOP - early];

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
    s.slab(13, 11, 1.6, M.black, { at: [SCALE.mid, mark(n), BASE + 6], r: 1 });
    s.label(String(n), 10.5, { at: [SCALE.mid, mark(n) - 3.7, BASE + 7.8], ink: 'light', align: 'center', weight: most ? 700 : 500 });
  }
  const weights = k.copies(2, (b) => {
    b.prism(rrect(24, 11, 2), 13, M.white, { at: [0, 0, BASE + 11], bevel: 1.2 });
    b.cyl(2.6, 5, M.brass, { at: [0, 5, Z], rot: [-Math.PI / 2, 0, 0], segs: 10, bevel: 0.6 });
  });
  weights.tint(0, HUE.red);

  // ------------------------------------------------------------------ the signs
  const signs = new Flips(k, X.length + 1, { w: 40, h: 14, px: 10.5, pad: 2 });
  X.forEach((x, i) => signs.at(i, x, TAG, 41));
  signs.at(X.length, SCALE.mid + 17, -105, 17);
  s.slab(SCALE.wide, 20, 5, M.black, { at: [SCALE.mid, -105, BASE], r: 2 });
  s.label('entry', 10.5, { at: [SCALE.mid - 9, -108.6, BASE + 5], ink: 'light', align: 'right' });

  // ------------------------------------------------------------------ every part at second c
  const nudges = X.map(() => new Spring(0));
  const ups = X.map(() => 0);
  function pose(c: number): void {
    const home = ramp(AT.back + 1.6, AT.back, c);
    X.forEach((x, i) => {
      const turn = ramp(red[i]!, red[i]! + CRANK, c) - ramp(steel[i]!, steel[i]! + (red[i]! < 99 ? 2.4 : CRANK), c) * (red[i]! < 99 ? 2 : 1);
      const a = turn * home * (Math.PI / 2) + nudges[i]!.x;
      const up = (ups[i] = Math.sin(a));
      cranks.pose(i, x, 0, BASE + 4, 0, 0, a);
      slides.at(i, x, up * R, 0);
      // (dark in the middle, so that one color never turns into the other)
      cranks.tint(i, blend(HUE.graphite, turn > 0 ? HUE.red : HUE.white, Math.min(1, Math.abs(turn * home) * 1.4)));
    });
    let first = 0;
    cables.forEach(({ turns }, i) => {
      const y = SCALE.low + at(i, first, ups) - slack[i]!;
      first += turns.length;
      weights.at(i, SCALE.x[i]!, y, 0);
      wires.aim(pieces + i, SCALE.x[i]!, y + 8, Z, SCALE.x[i]!, SCALE.top, Z);
    });

    const cut = ramp(AT.cut, AT.cut + CUT, c) * ramp(AT.heal + CUT, AT.heal, c);
    block.position.set(GATE.x, LINE.y - cut * GATE.way, 0);
    pinion.rotation.z = rolling(cut * GATE.way, pinionR, GATE.teeth, Math.PI);

    messages.forEach((m, i) => {
      const gone = 'back' in m ? ramp(m.back + 1, m.back, c) : 1;
      const x = mix(X[m.from], m.to, ramp(m.t, m.t + m.d, c) * gone);
      // (inside a server it is out of sight)
      beads.at(i, x, LINE.y, c > m.t && c < ('back' in m ? m.back + 1 : m.t + m.d + 0.2) ? LINE.z : -900);
    });

    const over = c > AT.back;
    X.forEach((_, i) => signs.show(i, (i === OLD && (over || c < AT.heal + 1)) || (i === NEW && !over && c > AT.elect) ? 'leader' : 'server'));
    const won = Math.max(...[steel[THIRD]!, steel[FIFTH]!]) + CRANK;
    signs.show(X.length, over || c < AT.copy + HOP ? '' : c < won - 0.2 ? 'open' : 'counts');
    k.say(
      c < AT.write - 0.3
        ? 'The network breaks: two servers here, three over there.'
        : c < AT.stuck
          ? 'The leader writes a red entry and sends it to the others.'
          : c < AT.elect - 0.2
            ? 'Only two of five have it. It does not count.'
            : c < won - 0.2
              ? 'The other three choose a leader, which writes its own entry.'
              : c < AT.heal
                ? 'Three of five have this one. That is a majority, so it counts.'
                : c < steel[OLD]! + 2
                  ? 'The network is whole again. The red entry gives way.'
                  : c < AT.back
                    ? 'All five servers hold the same history.'
                    : 'Back to the start, before anything was written.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: (X[0] + X[1]) / 2, y: -9, z: 24, w: 90, h: 76, name: 'Two servers', plain: 'Cut off from the rest, they can write an entry, but never make it count.', exact: 'minority partition: accepted, never committed' });
  k.tell({ x: X[3], y: -9, z: 24, w: 136, h: 76, name: 'Three servers', plain: 'More than half of the five. What they agree on stays.', exact: 'majority of 2f + 1 servers: f + 1 = 3, f = 2' });
  k.tell({ x: -46, y: LINE.y, z: 48, w: 236, h: 18, name: 'Network', plain: 'Messages run along this line from the leader to the other servers.', exact: 'AppendEntries, from the leader to each follower' });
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
        pose(clock.at);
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
      pose(clock.at);
      signs.step(dt);
      return true;
    },
    press() {
      clock.press(AT.cut);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
