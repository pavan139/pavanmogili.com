/**
 * quorum-lab: an entry that two of five machines hold, and that is never committed.
 *
 * Five machines stand in a ring, seen from above. Each keeps its log as plates on a spindle, and
 * a latch holds down what is committed. A gate, a chain of heavy blocks on a sprocket, runs down
 * between two of them and the other three and pushes the links apart. The old leader still takes
 * an entry and hands a copy to its one follower: two of five, so both latches stay open. The
 * other side chooses a leader of its own, whose entry reaches three, and there the latches close.
 * When the gate has gone up again, the red plates are lifted off and the committed entry takes
 * their place.
 *
 * The rule is Raft's, as the project's README states it: an entry is committed once a majority has
 * it. The latches go by that rule too. When they close is worked out from when the plates land.
 */
import type { V2 } from '../build';
import { SIZE, clamp, mix, ramp, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Round, Track } from '../shared';
import { HUE, M } from '../surf';

/** The machines, round the ring. The gate comes down between the first two and the others. */
const RING: readonly V2[] = [[-98, 44], [-98, -56], [42, -86], [128, -12], [42, 62]];
const LEADER = 0;
const FOLLOWER = 1;
const NEW_LEADER = 3;
const MAJORITY = Math.floor(RING.length / 2) + 1;
/** what a counter says when this many machines have an entry */
const SHARE = RING.map((_, i) => `${i + 1} of ${RING.length}`);

/** Seconds from the start of a round, and how long the gate, a plate and a latch are on their way. */
const AT = { split: 0.4, write: 1.6, copy: 2.95, elect: 4.2, newWrite: 4.7, newCopy: 6.05, heal: 9.5, stepDown: 11.1, retract: 11.2, repair: 11.6, sink: 17, end: 18.6 } as const;
const GATE_TIME = 1.9;
const CARRY = 1.3;
const SWING = 0.8;
/** seconds a flag takes to turn */
const TURN = 0.7;
/** The state for a still picture: the split, one entry open and the other latched. */
const TELLING = 9;

const BASE = 5;
/** a machine: how high its deck is, and the top of the plates that always lie on it */
const DISC = { r: 21.5, t: 6.4 };
const DECK = 25;
const TOP = DECK + DISC.t * 2;
/** z of a plate's middle while it stands on edge in its rack, and while it is carried */
const STAND = 31;
const FLY = 76;
/** z at which a plate is out of sight behind the wall */
const AWAY = -34;
const EDGE = Math.PI / 2;
const RACK = { red: { x: -166, y: -6, n: 2 }, white: { x: 138, y: 60, n: 5 } } as const;

const LINK = { z: 15, half: 27 };
const GATE = { x: -34, top: 107, foot: -119, blocks: 17, pitch: 13.1, teeth: 12 };
const LATCH = { arm: 38, open: 1.75, bearings: [150, 210, 30, -30, 30] } as const;
const FLAG = { w: 46, h: 16, t: 3, z: 26, px: 11.5 };

/** One trip of a plate: up from where it lies, along its way, and down again. */
interface Trip {
  t: number;
  d: number;
  way: readonly V2[];
  /** z where it starts, while it is carried and where it ends, and how far it is turned on edge at both ends */
  z: readonly [number, number, number];
  turn: readonly [number, number];
  /** its place in the stack it travels with */
  layer: number;
}
interface Plate {
  /** the machine it is for, and when it comes to lie there */
  on: number;
  home: number;
  trips: readonly Trip[];
}

function build(k: Kit): Rig {
  const s = k.still;
  const at = (i: number) => RING[i]!;

  // ------------------------------------------------------------------ the two halves of the base
  s.slab(130, 236, BASE, M.graphite, { at: [-115, 0, 0], r: 6, bevel: 1.2 });
  s.prism([[-18, -118], [150, -118], [180, -88], [180, 92], [-18, 92]], BASE, M.graphite, { bevel: 1.2 });
  for (const [x, y] of [[-171, 109], [-171, -109], [-59, 109], [-59, -109], [-9, -109], [144, -109], [171, -83], [171, 83]] as const) s.screw(x, y, BASE, 3, M.steel);

  // ------------------------------------------------------------------ the machines
  for (const [x, y] of RING) {
    s.lathe([[31, 0], [31, 8], [29.4, 9.6], [27.6, 19], [27.6, DECK - 2.4], [26.4, DECK], [0, DECK]], M.turned, { at: [x, y, 0], segs: 40, bevel: 0.8 });
    // the last plate lies on a dark one, which stands for everything older
    s.cyl(DISC.r + 3.4, DISC.t - 0.5, M.ink, { at: [x, y, DECK], segs: 36, bevel: 1.1 });
    s.cyl(DISC.r, DISC.t - 0.5, M.white, { at: [x, y, DECK + DISC.t], segs: 36, bevel: 1.1 });
    s.lathe([[3.2, TOP - 2], [3.2, 52], [1.6, 54.6], [0, 55]], M.rod, { at: [x, y, 0], segs: 14 });
  }

  // ------------------------------------------------------------------ the links
  /** a point on the line from machine `i` to `p`, just inside the machine's rim */
  const rim = (i: number, p: V2): V2 => {
    const [x, y] = at(i);
    const q = 27 / Math.hypot(p[0] - x, p[1] - y);
    return [x + (p[0] - x) * q, y + (p[1] - y) * q];
  };
  const link = (a: V2, b: V2) => void s.rod([a[0], a[1], LINK.z], [b[0], b[1], LINK.z], 3, M.rod, { segs: 14 });
  for (const [a, b] of [[0, 1], [2, 3], [3, 4]] as const) link(rim(a, at(b)), rim(b, at(a)));

  // the two that the gate cuts: each half swings aside on a post of its own
  const halves = ([[LEADER, 4], [FOLLOWER, 2]] as const).flatMap(([a, b]) => {
    const [ax, ay] = at(a);
    const [bx, by] = at(b);
    const angle = Math.atan2(by - ay, bx - ax);
    const cut = ay + Math.tan(angle) * (GATE.x - ax);
    return [-1, 1].map((side) => {
      const x = GATE.x + side * Math.cos(angle) * LINK.half;
      const y = cut + side * Math.sin(angle) * LINK.half;
      link(rim(side < 0 ? a : b, [GATE.x, cut]), [x, y]);
      s.cyl(5, LINK.z + 5, M.rod, { at: [x, y, 0], segs: 16 });
      return { x, y, cut, side, angle: side < 0 ? angle : angle + Math.PI };
    });
  });
  const swings = k.copies(halves.length, (b) => {
    b.rod([0, 0, 0], [LINK.half - 5, 0, 0], 3, M.rod, { segs: 14 });
    b.rod([LINK.half - 8, 0, 0], [LINK.half - 0.4, 0, 0], 5, M.steel, { segs: 16 });
  });

  // ------------------------------------------------------------------ the gate
  // parked along the top edge; it runs over the sprocket and down between the two halves
  const bend = (GATE.teeth * GATE.pitch) / (Math.PI * 2);
  const run = new Track([[180, GATE.top, 0], [GATE.x, GATE.top, 0], [GATE.x, GATE.foot, 0]], bend);
  const parked = GATE.blocks * GATE.pitch;
  const shut = run.length - 13;
  for (const d of [-10, 10]) s.tube(run.line(d, 3), 1.7, M.rod, { radial: 8 });
  const axle: V2 = [GATE.x + bend, GATE.top - bend];
  s.cyl(6, 40, M.rod, { at: [axle[0], axle[1], 0], segs: 18 });
  const blocks = k.copies(GATE.blocks, (b) => {
    b.prism([[-6.2, -2.8], [-4.4, -7.6], [4.4, -7.6], [6.2, -2.8], [6.2, 2.8], [4.4, 7.6], [-4.4, 7.6], [-6.2, 2.8]], 42, M.ink, { at: [0, 0, 4], bevel: 1 });
    b.cyl(2.7, 1.8, M.rod, { at: [0, 0, 46], segs: 14, bevel: 0.6 });
  });
  const nose = k.part((b) => void b.prism([[-6.4, -7.6], [2, -7.6], [12, 0], [2, 7.6], [-6.4, 7.6]], 42, M.steel, { at: [0, 0, 4], bevel: 1.2 }));
  const sprocket = k.part(
    (b) => {
      const teeth: V2[] = [];
      for (let i = 0; i < GATE.teeth; i++)
        for (const [r, off] of [[12.5, -0.34], [18, -0.12], [18, 0.12], [12.5, 0.34]] as const) {
          const a = ((i + off) / GATE.teeth) * Math.PI * 2;
          teeth.push([r * Math.cos(a), r * Math.sin(a)]);
        }
      b.teeth = GATE.teeth;
      b.prism(teeth, 9, M.rod, { bevel: 0.9, back: true });
      b.cyl(7, 13, M.turned, { segs: 20 });
    },
    { at: [axle[0], axle[1], 27] },
  );

  // ------------------------------------------------------------------ the entries
  for (const { x, y, n } of [RACK.red, RACK.white]) {
    const w = n * DISC.t + 1;
    const mid = x + (w - 1) / 2;
    s.box(w + 9, 46, 3, M.ink, { at: [mid, y, BASE + 1.5], bevel: 0.6 });
    for (const d of [-1, 1]) {
      s.box(w + 9, 5, 22, M.ink, { at: [mid, y + d * 24.5, BASE + 11], bevel: 1 });
      s.box(3.4, 54, 26, M.steelY, { at: [mid + d * (w / 2 + 2.6), y, BASE + 13], bevel: 0.8 });
    }
  }
  /** where plate `i` stands in its rack */
  const place = (rack: { x: number; y: number }, i: number): V2 => [rack.x + i * DISC.t, rack.y];
  const take = (t: number, from: V2, to: number): Trip => ({ t, d: CARRY, way: [from, at(to)], z: [STAND, FLY, TOP], turn: [EDGE, 0], layer: 0 });
  /** (two that leave a stack together stay one above the other until they have parted) */
  const hand = (t: number, from: number, to: number, layer: number): Trip => ({ t, d: CARRY, way: [at(from), at(to)], z: [TOP + layer * DISC.t, FLY + layer * DISC.t, TOP], turn: [0, 0], layer: 0 });
  const retract = (from: number, i: number): Trip => ({ t: AT.retract + i * 0.15, d: CARRY, way: [at(from), place(RACK.red, i)], z: [TOP, FLY, STAND], turn: [0, EDGE], layer: 0 });
  const plate = (on: number, trips: readonly Trip[], last = trips[trips.length - 1]!): Plate => ({ on, trips, home: last.t + last.d });

  // a leader takes the plates for its side together, keeps the lowest and hands on the others
  const write = take(AT.write, place(RACK.red, 0), LEADER);
  const copy = hand(AT.copy, LEADER, FOLLOWER, 1);
  const red = [
    plate(LEADER, [write, retract(LEADER, 0)], write),
    plate(FOLLOWER, [{ ...write, layer: 1 }, copy, retract(FOLLOWER, 1)], copy),
  ];
  const newWrite = take(AT.newWrite, place(RACK.white, 2), NEW_LEADER);
  const white = [
    plate(NEW_LEADER, [newWrite]),
    ...[4, 2].map((on, i) => plate(on, [{ ...newWrite, layer: i + 1 }, hand(AT.newCopy, NEW_LEADER, on, i + 1)])),
    // once the links are closed again, the first two get theirs along them
    ...[[LEADER, 4], [FOLLOWER, NEW_LEADER, 2]].map(([on, ...via]) =>
      plate(on!, [{ ...take(AT.repair, place(RACK.white, on!), on!), d: 2.4, way: [place(RACK.white, on!), ...via.map(at), at(on!)] }]),
    ),
  ];
  const plates = [...red, ...white];
  const discs = k.copies(plates.length, (b) => void b.cyl(DISC.r, DISC.t - 0.5, M.white, { bore: 3.6, back: true, segs: 36, bevel: 1.1 }));
  red.forEach((_, i) => discs.tint(i, HUE.red));

  /** When a majority has an entry; never, if fewer get it. */
  const committed = (entry: readonly Plate[]) => entry.map((p) => p.home).sort((a, b) => a - b)[MAJORITY - 1] ?? Infinity;
  /** When machine `i` has an entry that is committed. */
  const settledAt = (i: number) => Math.min(...[red, white].map((entry) => Math.max(committed(entry), entry.find((p) => p.on === i)?.home ?? Infinity)));
  const count = (entry: readonly Plate[], c: number) => entry.reduce((n, p) => n + (c >= p.home ? 1 : 0), 0);

  // ------------------------------------------------------------------ the latches
  const arms = k.copies(RING.length, (b) => {
    // a lever with a hook that closes round the spindle from the side
    const { arm } = LATCH;
    const outline: V2[] = [[0, -3.2], [arm - 8.6, -2.6]];
    for (let i = 0; i <= 5; i++) outline.push([arm - 4.4 * Math.cos((Math.PI * i) / 5), 4.4 * Math.sin((Math.PI * i) / 5)]);
    outline.push([arm + 4.4, -3.4], [arm + 8.6, -3.4]);
    for (let i = 0; i <= 8; i++) outline.push([arm + 8.6 * Math.cos((Math.PI * i) / 8), 8.6 * Math.sin((Math.PI * i) / 8)]);
    outline.push([arm - 11, 2.8], [0, 3.2]);
    b.prism(outline, 4, M.chrome, { bevel: 0.9 });
    b.lathe([[7, 0], [7, 4.6], [5.8, 6], [0, 6]], M.rod, { segs: 20 });
    b.cyl(2.4, 7.4, M.ink, { segs: 12 });
  });
  const latches = LATCH.bearings.map((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const x = at(i)[0] + LATCH.arm * Math.cos(a);
    const y = at(i)[1] + LATCH.arm * Math.sin(a);
    s.cyl(4.6, TOP + 1, M.rod, { at: [x, y, 0], segs: 16 });
    const opens = [AT.write, AT.copy, AT.newCopy, AT.newWrite, AT.newCopy][i]!;
    // (the new leader is the first to know what is committed, and the others hear it from there)
    return { x, y, a: a + Math.PI, opens: opens - 0.1, closes: settledAt(i) + (i === NEW_LEADER ? 0.05 : 0.2), nudge: new Spring(0) };
  });
  const [, reached] = red;

  // ------------------------------------------------------------------ how many have each entry, and who leads
  const tally = new Flips(k, 2, { w: 54, h: 24, px: 15 });
  ([[-98, -6], [70, -12]] as const).forEach(([x, y], i) => {
    s.box(64, 32, 9, M.ink, { at: [x, y, BASE + 4.5], bevel: 1.2 });
    for (const d of [-1, 1]) s.box(3.6, 29, 26, M.steelY, { at: [x + d * 29.6, y, BASE + 13], bevel: 0.9 });
    tally.at(i, x, y, 24);
  });
  // a flag beside each leader; seen from its edge until that machine leads
  const posts = [[-85, 88], [116, -57]] as const;
  for (const [x, y] of posts)
    for (const d of [-1, 1]) {
      s.box(4, 8, FLAG.z + 3 - BASE, M.steelY, { at: [x + d * (FLAG.w / 2 + 3), y, (FLAG.z + 3 + BASE) / 2], bevel: 0.9 });
      s.rod([x + d * (FLAG.w / 2 - 1), y, FLAG.z], [x + d * (FLAG.w / 2 + 6), y, FLAG.z], 1.6, M.rod, { segs: 10 });
    }
  const flags = k.copies(posts.length, (b) => void b.box(FLAG.w, FLAG.h, FLAG.t, M.white, { bevel: 0.9 }));
  const words = k.prints(posts.length);
  const word = k.print('leader', FLAG.px);
  const raise = (i: number, up: number) => {
    const [x, y] = posts[i]!;
    const turn = EDGE * (1 - up);
    flags.pose(i, x, y, FLAG.z, turn, 0, 0);
    words.printFace(i, word, FLAG.px, x, y, FLAG.z, turn, FLAG.t / 2 + 0.3);
  };

  // ------------------------------------------------------------------ every part at second c
  function gate(c: number): void {
    const end = mix(parked, shut, ramp(AT.split, AT.split + GATE_TIME, c) * ramp(AT.heal + GATE_TIME, AT.heal, c));
    // each piece lies between two points of the way, so it turns little by little as it goes round
    const tip = run.at(end);
    let front = tip;
    for (let i = 1; i <= GATE.blocks; i++) {
      const back = run.at(end - i * GATE.pitch);
      blocks.pose(i - 1, (front.x + back.x) / 2, (front.y + back.y) / 2, 0, 0, 0, Math.atan2(front.y - back.y, front.x - back.x));
      front = back;
    }
    const before = run.at(end - GATE.pitch / 2);
    const after = run.at(end + GATE.pitch / 2);
    nose.position.set(tip.x, tip.y, 0);
    nose.rotation.z = Math.atan2(after.y - before.y, after.x - before.x);
    sprocket.rotation.z = (end - parked) / bend;
    // the nose parts the links as it comes near, and they close behind it as slowly
    halves.forEach((h, i) => swings.pose(i, h.x, h.y, LINK.z, 0, 0, h.angle + h.side * 1.12 * ramp(h.cut + 34, h.cut - 10, tip.y)));
  }

  function carry(i: number, c: number): void {
    // at the end the white plates sink into their machines, and the rack fills up again from below
    const sunk = AT.sink + 0.5;
    const refill = i >= red.length && c > sunk;
    const { trips } = plates[i]!;
    let trip = trips[0]!;
    for (const t of trips) if (c >= t.t && !refill) trip = t;
    const { way } = trip;
    const off = trip.layer * DISC.t;
    const q = refill ? 0 : clamp((c - trip.t) / trip.d);
    let z = mix(mix(trip.z[0], trip.z[1], ramp(0, 0.36, q)), trip.z[2], ramp(0.64, 1, q));
    if (refill) {
      // (until then a plate waits much farther back, or it would be heard to jump from its machine to the rack)
      const from = sunk + 0.1 + ((way[0]![0] + off - RACK.white.x) / DISC.t) * 0.06;
      z = c < from ? -900 : mix(AWAY, z, ramp(from, from + 0.75, c));
    } else if (i >= red.length) z = mix(z, AWAY, ramp(AT.sink, sunk, c));
    // each leg of the way begins while the one before it ends, and so the corners are round
    let [x, y] = way[0]!;
    for (let j = 1; j < way.length; j++) {
      const gone = ramp(mix(0.12, 0.84, (j - 1) / way.length), mix(0.12, 0.84, (j + 1) / way.length), q);
      x += (way[j]![0] - way[j - 1]![0]) * gone;
      y += (way[j]![1] - way[j - 1]![1]) * gone;
    }
    const turn = mix(trip.turn[0], trip.turn[1], ramp(0.2, 0.76, q));
    discs.pose(i, x + off * Math.sin(turn), y, z + off * Math.cos(turn), 0, turn, 0);
  }

  function pose(c: number): void {
    gate(c);
    for (let i = 0; i < plates.length; i++) carry(i, c);

    latches.forEach((l, i) => {
      // two are not enough: the old leader's latches lean over to close, wait, and go back
      const lean = reached!.home + 0.1 + i * 0.09;
      const tries = i <= FOLLOWER ? 0.22 * ramp(lean, lean + 0.7, c) * ramp(lean + 1.7, lean + 1, c) : 0;
      const open = ramp(l.opens, l.opens + SWING, c) * ramp(l.closes + SWING, l.closes, c) - tries + l.nudge.x;
      const high = ramp(l.opens, l.opens + 0.3, c) * ramp(AT.sink + 0.4, AT.sink, c);
      arms.pose(i, l.x, l.y, TOP + 1.2 + high * DISC.t, 0, 0, l.a + open * LATCH.open);
    });

    tally.show(0, (c < AT.retract && SHARE[count(red, c) - 1]) || '');
    tally.show(1, (c < AT.sink && SHARE[count(white, c) - 1]) || '');
    const over = ramp(AT.sink + TURN, AT.sink, c);
    raise(0, 1 - ramp(AT.stepDown, AT.stepDown + TURN, c) * over);
    raise(1, ramp(AT.elect, AT.elect + TURN, c) * over);
  }

  const clock = new Round(AT.end);
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        clock.at = TELLING;
        pose(clock.at);
        tally.step(0, true);
        return false;
      }
      settled = false;
      const dt = clock.step(f.dt);
      // the latch of the machine under the pointer gives a little
      latches.forEach((l, i) => {
        const [x, y] = at(i);
        l.nudge.to = f.pointer.over && Math.hypot(f.pointer.x - x, f.pointer.y - y) < 31 ? 0.09 : 0;
        l.nudge.step(f.dt);
      });
      pose(clock.at);
      tally.step(dt);
      return true;
    },
    press() {
      clock.press(AT.split);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
