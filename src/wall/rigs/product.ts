/**
 * One plug for every app, and a switch that a person closes.
 *
 * Two ideas from the text next to it. The first is MCP: an app that has the standard socket takes
 * the standard plug, whatever the app does inside. The second is a human in the loop: an assistant
 * may ask as often as it likes, but its requests get no further than the gap in the line until a
 * person closes it.
 *
 *  - the plug rides from app to app. The three housings differ, the socket does not;
 *  - requests are white beads threaded on the cable. The cable ends at the open knife switch, so
 *    they queue there;
 *  - the closed blade is the missing piece of the line. The beads run down one leg of it and up the
 *    other, along the cable and into the plug, and the app does one thing for each of them;
 *  - the cable behind the switch keeps its length: its loop sinks when the plug comes down;
 *  - none of it waits for the rest: while one app gets its requests, those for the next one are on
 *    their way to the switch.
 *
 * What drives what: a motor turns two lead screws all the time, one of them through a pair of equal
 * gears, so they turn against each other: one carries up and one down. The carriage has a nut on
 * each, which spins along with its screw until a brake holds it. So it takes hold softly, and rides
 * up or down or stays, while the screws never change their speed. An air cylinder on the carriage
 * pushes the plug into the socket. The switch moves nothing: it is the gap in the line, and a hand
 * closes it. In the journal a second motor and screw move the pen.
 *
 * A click on the switch throws it, and a click on an app sends the plug there. Nothing here is
 * data: a calendar, a list and a journal are only three kinds of app.
 */
import { rrect, soften, type Builder, type V2, type V3 } from '../build';
import { cylinder, LYING, motor, pillow, rail } from '../machine';
import { screwTurn } from '../mechanics';
import type { Copies } from '../parts';
import { SIZE, clamp, dice, glide, lasting, mix, ramp, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate, Track } from '../shared';
import { Grain, HUE, M, type Surf } from '../surf';

/** requests to each app: each of them leaves one mark there. Those for the next one come up behind them. */
const REQUESTS = 3;
const BEADS = REQUESTS * 2;
/** what the counter says, by the number of requests at the gap */
const WAITING = Array.from({ length: REQUESTS + 1 }, (_, n) => `${n} waiting`);
/** the fields of keys on the assistant, as the model on the first screen has them */
const LAYERS = 4;

/** seconds: from one run of the assistant through all its fields to the next, and between two requests behind the gap */
const PASS = 1.3;
const GAP = 0.5;
/** seconds the instrument leaves the switch alone: after a click, and until it opens what somebody has closed behind the last request */
const VISITOR = 10;
const REST = 2.3;
/** seconds until the carriage holds fast to a screw, and until it has let go of it */
const SOFT = 0.5;
/** how far the blade stands open, and how far it answers to the pointer, in radians */
const OPEN = 0.92;
const LIFT = 0.055;
/** px a second squared: how hard a bead brakes when the visitor opens the switch under it */
const HALT = 1200;
/** over the last px to its place a bead covers this share of the rest per second */
const SETTLE = 6;
/** z of where the way of the beads begins and ends: behind the wall */
const UNDER = -60;

const HOLLOW: Surf = { c: 0x0b0c0e, r: 0.9, m: 0 };
/** darker than the usual steel, so that the white beads stand out on the blade, and darker still for
    the flat fittings, which would mirror the light into the eye */
const BLADE: Surf = { c: 0xa4a8ac, r: 0.26, m: 1, g: Grain.brushY };
const FITTING: Surf = { c: 0x64686c, r: 0.4, m: 1, g: Grain.brushX };
/** what has been written, ticked or booked: black without a gloss */
const INK: Surf = { c: M.inks.dark, r: 0.7, m: 0 };

/** everything that is not the same in the two layouts */
const WIDE = {
  /** beads and cable: radius, height above the wall */
  bead: 9.5,
  cable: 5,
  way: 48,
  /** the beads, in px a second and a second squared, and the carriage once it holds fast */
  speed: 230,
  push: 520,
  ride: 170,
  hub: { x: -260, y: 0, w: 100, h: 464, d: 62 },
  /** the switch: its base, half the distance between the legs of the blade, hinge and jaws */
  base: { x: -125, y: -40, w: 152, h: 332, t: 18 },
  leg: 40,
  hinge: { y: -48, z: 36 },
  jaw: 76,
  /** the cable: from the assistant to the jaws, over a hook, and down into its loop */
  feed: [-240, 186],
  hook: 150,
  fall: -32,
  bend: 16,
  /** drawn back by `go`, its pins have to clear the guide of each socket it passes */
  plug: { tail: 26, w: 56, h: 62, d: 44, pin: 5, pins: 19, len: 16, go: 26 },
  screws: [48, 74],
  socket: { x: 108, w: 26 },
  app: { x: 222, w: 176, h: 146, d: 34, y: [159, 0, -159] },
};
const NARROW: typeof WIDE = {
  bead: 6.6,
  cable: 3.6,
  way: 34,
  speed: 190,
  push: 420,
  ride: 145,
  hub: { x: -99, y: 123, w: 162, h: 72, d: 44 },
  base: { x: -104, y: -50, w: 106, h: 176, t: 12 },
  leg: 26,
  hinge: { y: -76, z: 25 },
  jaw: 10,
  feed: [-130, 110],
  hook: 62,
  fall: -34,
  bend: 11,
  plug: { tail: 6, w: 36, h: 42, d: 30, pin: 3.4, pins: 13, len: 10, go: 16 },
  screws: [20, 40],
  socket: { x: 58, w: 18 },
  app: { x: 128, w: 104, h: 100, d: 24, y: [107, 0, -107] },
};

/** A cable that hangs in a loop between a fixed hook and the plug, and never gets longer. */
class Loop {
  private readonly links: Copies;
  /** the four pieces: down, round the bottom, up, and round the bend into the plug */
  private readonly len = [0, 0, 0, 0];
  private radius = 0;
  private bottom = 0;
  private ex = 0;
  private ey = 0;
  /** where the last call of `at` ended up */
  x = 0;
  y = 0;

  constructor(
    k: Kit,
    private readonly o: { r: number; x: number; y: number; z: number; bend: number; length: number },
  ) {
    // (see `to`: one, sixteen, one and eight links for the four pieces, and one that ends in the plug)
    this.links = k.copies(27, (b) => void b.cyl(o.r, 1, M.rubber, { bevel: 0, segs: 12 }));
  }

  get length(): number {
    return this.o.length;
  }

  /** Bring its end to the tail of the plug. */
  to(x: number, y: number): void {
    const { o, len } = this;
    this.ex = x;
    this.ey = y;
    this.radius = (x - o.bend - o.x) / 2;
    len[1] = Math.PI * this.radius;
    len[3] = (Math.PI * o.bend) / 2;
    this.bottom = (o.y + y - o.bend + len[1] + len[3] - o.length) / 2;
    len[0] = o.y - this.bottom;
    len[2] = y - o.bend - this.bottom;
    let i = 0;
    let s = 0;
    len.forEach((l, n) => {
      // one link for a straight piece, many for a bend
      const count = n === 1 ? 16 : n === 3 ? 8 : 1;
      for (let q = 0; q < count; q++) i = this.lay(i, s + (l * q) / count, s + (l * (q + 1)) / count);
      s += l;
    });
    this.lay(i, s, s + 6);
  }
  private lay(i: number, from: number, to: number): number {
    this.at(from);
    const { x, y } = this;
    this.at(to);
    // (each runs a little into its neighbors, so that no gap opens in a bend)
    const e = (this.o.r * 0.14) / Math.hypot(this.x - x, this.y - y);
    const dx = (this.x - x) * e;
    const dy = (this.y - y) * e;
    this.links.aim(i, x - dx, y - dy, this.o.z, this.x + dx, this.y + dy, this.o.z);
    return i + 1;
  }

  /** The place `s` px along it, left in x and y. Past its end it runs straight on into the plug. */
  at(s: number): void {
    const { o, len, radius, bottom } = this;
    if (s < len[0]!) {
      this.x = o.x;
      this.y = o.y - s;
      return;
    }
    s -= len[0]!;
    if (s < len[1]!) {
      const a = s / radius;
      this.x = o.x + radius * (1 - Math.cos(a));
      this.y = bottom - radius * Math.sin(a);
      return;
    }
    s -= len[1]!;
    if (s < len[2]!) {
      this.x = o.x + radius * 2;
      this.y = bottom + s;
      return;
    }
    s -= len[2]!;
    if (s < len[3]!) {
      const a = s / o.bend;
      this.x = this.ex - o.bend * Math.cos(a);
      this.y = this.ey - o.bend * (1 - Math.sin(a));
      return;
    }
    this.x = this.ex + s - len[3]!;
    this.y = this.ey;
  }
}

type Step = 'plug in' | 'run' | 'plug out' | 'travel';

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const g = small ? NARROW : WIDE;
  const { bead, way, base, leg, hinge, jaw, plug, app } = g;
  const left = base.x - leg;
  const right = base.x + leg;
  /** the blade: how far its legs reach from the hinge, and its front edge from the axis */
  const reach = jaw - hinge.y + (small ? 4 : 6);
  const edge = way - hinge.z;

  plate(s, 0, 0, k.w, k.h, { t: 5, screws: false });

  // ------------------------------------------------------------------ the assistant
  const keys = assistant(k, g);

  // ------------------------------------------------------------------ the knife switch
  const tip = hinge.y + reach;
  const end = tip + (small ? 6 : 8);
  const bar = small ? { w: 74, h: 17, y: -121 } : { w: 100, h: 24, y: -170 };
  s.prism(rrect(base.w, base.h, small ? 6 : 8), base.t, M.black, { at: [base.x, base.y, 0], bevel: small ? 1.6 : 2.4, round: 2, holes: [rrect(bar.w + 6, bar.h + 6, 2, 0, bar.y - base.y)] });
  s.box(bar.w + 8, bar.h + 8, 1, HOLLOW, { at: [base.x, bar.y, 0.5], bevel: 0 });
  const queue = new Flips(k, 1, { w: bar.w, h: bar.h, px: small ? 12 : 15 });
  queue.at(0, base.x, bar.y, base.t - bar.h / 2 + (small ? 4 : 7)).show(0, WAITING[REQUESTS]!).step(0, true);
  const foot = small ? 7.5 : 10;
  for (const i of [-1, 1]) for (const j of [-1, 1]) s.screw(base.x + i * (base.w / 2 - foot), base.y + j * (base.h / 2 - foot), base.t, small ? 3 : 4.4, M.steel);
  s.label('Approval', small ? 12.5 : 16, { at: [base.x, small ? -104 : -133, base.t], ink: 'light', align: 'center' });
  const u = small ? 0.68 : 1;
  for (const x of [left, right]) {
    // the jaws: two leaves of sprung brass, and behind them the fin the cable ends on
    const m = Math.sign(x - base.x);
    s.box(26 * u, 34 * u, 4 * u, FITTING, { at: [x, jaw - 2, base.t + 2 * u] });
    for (const d of [-1, 1]) {
      s.box(2.6 * u, 24 * u, way - bead - base.t - 1, M.brass, { at: [x + d * 5.2 * u, jaw, (way - bead - 1 + base.t) / 2], bevel: 0.8 });
      s.box(2.6 * u, 24 * u, 5 * u, M.brass, { at: [x + d * 6.6 * u, jaw, way - bead - 2.4 * u], rot: [0, d * 0.5, 0], bevel: 0.8 });
    }
    s.box(5 * u, 26 * u, way - base.t - 1, M.brass, { at: [x, end + 12 * u, (way - 1 + base.t) / 2] });
    s.cyl(8 * u, 9 * u, FITTING, { at: [x + m * 13 * u, end + 12 * u, base.t], segs: 6 });
    s.box(20 * u, 14 * u, 4 * u, FITTING, { at: [x + m * 6 * u, end + 12 * u, base.t + 2 * u] });
    // the hinge
    const px = x + m * 18 * u;
    s.prism([[-13 * u, 0], [13 * u, 0], [13 * u, hinge.z - base.t], [7 * u, hinge.z - base.t + 9 * u], [-7 * u, hinge.z - base.t + 9 * u], [-13 * u, hinge.z - base.t]], 9 * u, FITTING, {
      at: [px - 4.5 * u, hinge.y, base.t],
      rot: [Math.PI / 2, Math.PI / 2, 0],
      back: true,
    });
    s.rod([x, hinge.y, hinge.z], [px, hinge.y, hinge.z], 4 * u, M.rod);
    s.cyl(6.5 * u, 4 * u, M.steel, { at: [px + m * 4.5 * u, hinge.y, hinge.z], rot: [0, (m * Math.PI) / 2, 0], segs: 6 });
  }

  /** the way of the beads along the blade, from tip to tip */
  const legs = new Track([[-leg, reach, 0], [-leg, 0, 0], [leg, 0, 0], [leg, reach, 0]], small ? 11 : 16);
  const blade = k.part(
    (b) => {
      const flat = (q: readonly number[]): V2 => [q[0]!, q[1]!];
      b.prism([...legs.line(3 * u).map(flat), ...legs.line(-3 * u).map(flat).reverse()], edge * 2, BLADE, { at: [0, 0, -edge], bevel: 1, back: true });
      // the bar that joins the legs, bolted on behind the way of the beads, and the handle
      const y = reach - (small ? 26 : 38);
      const z = -4 * u;
      b.slab(leg * 2 - 6 * u, 19 * u, 14 * u, M.red, { at: [0, y, z - 7 * u], r: 3, bevel: 1.4, back: true });
      for (const d of [-1, 1]) b.cyl(5.4 * u, 4 * u, M.steel, { at: [d * (leg + 3 * u), y, z], rot: [0, (d * Math.PI) / 2, 0], segs: 6 });
      b.in({ at: [0, y + 9 * u, z], rot: [-Math.PI / 2, 0, 0] }, (q) => {
        q.lathe([[10 * u, 0], [10 * u, 5 * u], [8 * u, 5 * u]], M.turned, { segs: 24 });
        q.lathe([[8 * u, 4 * u], [10.5 * u, 12 * u], [13 * u, 28 * u], [13.4 * u, 44 * u], [12 * u, 55 * u], [8 * u, 61 * u], [0, 63 * u]], M.red, { segs: 28, bevel: 0.6 });
      });
    },
    { at: [base.x, hinge.y, hinge.z] },
  );

  // ------------------------------------------------------------------ the cable
  const [fx, fy] = g.feed as [number, number];
  // (the beads come onto it behind the wall, where nobody sees it)
  const feed = new Track([[fx, fy, UNDER], [fx, fy, way], ...(small ? [] : [[left, fy, way] as V3]), [left, tip, way]], g.bend);
  s.tube(clip(feed, way - UNDER, feed.length - (end - tip)), g.cable, M.rubber, { radial: 12 });
  const over = new Track([[right, tip, way], [right, g.hook, way], [g.fall, g.hook, way], [g.fall, g.hook - g.bend * 1.5, way]], g.bend);
  s.tube(clip(over, end - tip, over.length), g.cable, M.rubber, { radial: 12 });
  s.box(6 * u, 5 * u, way - 2, M.black, { at: [(right + g.fall) / 2, g.hook, (way - 2) / 2] });
  s.slab(24 * u, 16 * u, 4 * u, M.black, { at: [(right + g.fall) / 2, g.hook, 0], r: 3 });
  // the rest hangs free. It is long enough for the plug in the lowest app
  const top = g.hook - g.bend * 1.5;
  const tuck = (plug.tail + plug.go - g.bend - g.fall) / 2;
  const low = app.y[2]! - g.bend - 4;
  const loop = new Loop(k, { r: g.cable, x: g.fall, y: top, z: way, bend: g.bend, length: top - low + 4 + Math.PI * (tuck + g.bend / 2) });

  // ------------------------------------------------------------------ the screws, the rail and the plug
  const [upX, downX] = g.screws as [number, number];
  const railX = (upX + downX) / 2;
  const railZ = small ? 11 : 14;
  /** the ends of the screws, in the gear case and in their bearings */
  const ends = [-k.h / 2 + 28 * u, k.h / 2 - 18 * u] as const;
  const long = ends[1] - ends[0] + 12 * u;
  const midY = (ends[0] + ends[1]) / 2;
  rail(s, railX, ends[0], railX, ends[1] + 6 * u, { z: 5, w: 10 * u, h: 7 * u, step: 38 * u, surf: M.graphite });
  for (const x of g.screws) pillow(s, x, ends[1], 0, 4 * u, railZ, { along: 'y', deep: 10 * u });
  // the case with the two gears, and the motor on one of them
  s.in({ at: [railX, ends[0] - 1 * u, 0] }, (b) => {
    const w = downX - upX + 30 * u;
    b.prism(rrect(w, 17 * u, 4 * u), railZ + 11 * u, M.black, { bevel: 1.4 });
    for (const d of [-1, 1]) {
      b.screw(d * (w / 2 - 5 * u), 0, railZ + 11 * u, 2.6 * u, M.steel);
      b.cyl(7.6 * u, 2.6 * u, M.brass, { at: [(d * (downX - upX)) / 2, 8.4 * u, railZ], rot: [-Math.PI / 2, 0, 0], segs: 20, bevel: 0.5 });
    }
  });
  s.in({ at: [downX, ends[0] - 9.6 * u, railZ - 11 * u], rot: [0, 0, Math.PI / 2] }, (b) => motor(b, 22 * u, 17 * u));
  // (a steep thread: one turn carries the plug this far, so that the screws need not spin fast)
  const thread = small ? 44 : 52;
  const screws = k.copies(2, (b) => void b.thread(5 * u, thread, long, M.steel, { at: [0, -long / 2, 0], rot: [-Math.PI / 2, 0, 0], segs: 12 }));
  /** the face of the carriage, and the axis of the cylinder on it, from the middle of the plug */
  const cartZ = railZ * 2 - 5 * u;
  const ramY = plug.h / 2 + 9 * u;
  const ramZ = cartZ + 7 * u;
  const cart = k.part((b) => {
    const w = downX - upX + 34 * u;
    const h = plug.h + 32 * u;
    b.slab(w, h, railZ + 4 * u, M.gray, { at: [0, 7 * u, railZ - 9 * u], r: 4, bevel: 1.4, back: true });
    // the nuts: long ones, which stand out at both ends
    for (const x of g.screws) for (const y of [7 * u - h / 2, 7 * u + h / 2]) b.cyl(7.4 * u, 5 * u, M.brass, { at: [x - railX, y + 2.5 * u, railZ], rot: [Math.PI / 2, 0, 0], segs: 20, bevel: 0.6 * u, back: true });
    // what the plug slides on, from the edge of the carriage as far as the socket
    const to = plug.tail + plug.w + plug.go - 1 - railX;
    b.slab(to + w / 2 - 1, 18 * u, 3 * u, M.steel, { at: [(to - w / 2 + 1) / 2, 0, cartZ] });
    for (const i of [-1, 1]) b.screw(i * (w / 2 - 6 * u), 9 * u - h / 2, cartZ, 3 * u, M.steel);
    cylinder(b, 6 * u, 38 * u, { at: [-32 * u, ramY, cartZ + 7 * u - 6 * u - 1] });
  });
  const stem = k.part((b) => {
    connector(b, g);
    // the rod of the cylinder, and the lug it pushes
    b.rod([4 * u, ramY, ramZ - way], [50 * u, ramY, ramZ - way], 2.2 * u, M.rod, { segs: 12 });
    b.box(8 * u, 18 * u, 11 * u, M.black, { at: [50 * u, ramY - 3 * u, ramZ - way], bevel: 1.2 * u });
    b.cyl(3.2 * u, 3 * u, M.brass, { at: [54 * u, ramY, ramZ - way], rot: LYING, segs: 6, bevel: 0.4 });
  });

  // ------------------------------------------------------------------ the apps
  for (const y of app.y) s.in({ at: [g.socket.x, y, 0] }, (b) => socket(b, g));
  const marks = [calendar(k, g), list(k, g), journal(k, g)];

  // ------------------------------------------------------------------ the requests
  const beads = k.copies(BEADS, (b) => void b.ball(bead, M.white, { segs: small ? 20 : 26 }));
  /** from the tail of the plug on: through it into the socket, and in there down behind the wall */
  const inside = new Track([[0, 0, way], [plug.w + g.socket.w / 2, 0, way], [plug.w + g.socket.w / 2, 0, UNDER]], g.bend);
  /** along the whole way: where the blade begins, where it ends, where the plug begins, and where the app has it */
  const cut = feed.length;
  const join = cut + legs.length;
  const tail = join + over.length + loop.length;
  const far = tail + plug.w;
  const gate = cut - (end - tip) - bead - 1;
  /** Beads that touch are this far apart. One that rolls up to them nudges them on by this much. */
  const apart = bead * 2 + 1;
  const nudge = bead * 0.4;
  /** the next one sets off when the one in front of it has this much of a lead */
  const lead = apart + g.speed * (GAP - g.speed / g.push / 2);
  /** how far each request has come (less than nothing: there is none), and how fast it is */
  const pos = new Float32Array(BEADS).fill(-1);
  const speed = new Float32Array(BEADS);
  /** they take turns: which of them is in front, and how many there are */
  let first = 0;
  let count = 0;
  const nth = (n: number): number => (first + n) % BEADS;

  function place(i: number, p: number, angle: number): void {
    if (p < 0) return void beads.at(i, 0, 0, -900);
    if (p < cut) {
      const a = feed.at(p);
      beads.at(i, a.x, a.y, a.z);
    } else if (p < join) {
      // (a bead on the blade goes with it)
      const a = legs.at(p - cut);
      beads.at(i, base.x + a.x, hinge.y + a.y * Math.cos(angle) - edge * Math.sin(angle), hinge.z + a.y * Math.sin(angle) + edge * Math.cos(angle));
    } else if (p < join + over.length) {
      const a = over.at(p - join);
      beads.at(i, a.x, a.y, way);
    } else if (p < tail) {
      loop.at(p - join - over.length);
      beads.at(i, loop.x, loop.y, way);
    } else {
      const a = inside.at(p - tail);
      beads.at(i, stem.position.x + a.x, stem.position.y + a.y, a.z);
    }
  }

  // ------------------------------------------------------------------ what happens
  let step: Step = 'plug in';
  let at = 0;
  let from = app.y[0]!;
  /** seconds since the carriage set off from there */
  let rode = 9;
  let want = 0;
  /** how many requests this app is still to get, and how many there are in front of the gap */
  let due = REQUESTS;
  let before = 0;
  let closed = false;
  /** seconds since the visitor threw the switch */
  let idle = 99;
  /** seconds since the assistant began its last run, and how far the screws have carried since they were at 0 */
  let pass = 0;
  let ran = 0;
  const swing = new Spring(OPEN, OPEN, 45);
  const slide = new Spring(0);
  /** marks made in each app */
  const done = [0, 0, 0];

  /** One more request, `p` px on its way. */
  function ask(p = 0): void {
    const i = nth(count++);
    pos[i] = p;
    speed[i] = 0;
  }
  // (at the beginning they are there, so that the first thing to be seen is something that happens)
  for (let i = 0; i < REQUESTS; i++) ask(gate - i * apart - (REQUESTS - 1 - i) * nudge);

  /** seconds the plug takes from one app to the other */
  const trip = () => lasting(Math.abs(app.y[at]! - from), g.ride, SOFT);
  /** how many requests are on this part of the way */
  function between(a: number, b: number): number {
    let n = 0;
    for (const p of pos) if (p > a && p <= b) n++;
    return n;
  }
  /** (one is counted while it rolls into its place, so that the number is there when it is) */
  const waits = () => between(gate - bead * 5, gate + 1);

  /** The story: each step ends when its work is done, so a click can come at any time. */
  function advance(dt: number): void {
    idle += dt;
    rode += dt;
    ran = (ran + g.ride * dt) % thread;
    // the assistant never rests. Every run of it can end in a request, if there is room for one at the switch
    pass += dt;
    if (pass > PASS) {
      pass -= PASS;
      if (before < (due || REQUESTS) && count < BEADS) ask();
    }
    switch (step) {
      case 'plug in':
        slide.to = 1;
        // (the hand is at the switch while the plug goes in)
        if (slide.x > 0.4 || want !== at) step = 'run';
        break;
      case 'run': {
        const running = between(gate + 1, Infinity) > 0;
        const crossing = between(gate + 1, join) > 0;
        // the visitor wants another app: what is past the gap goes through first
        if (want !== at) closed = crossing;
        else if (due) closed ||= idle > VISITOR && waits() >= due;
        // it opens behind the last request
        else if (closed && !crossing && idle > REST) closed = false;
        // and once the app has them all, the plug goes on to the next one
        if (!running && (!due || want !== at) && !closed && swing.x > OPEN * 0.7) {
          if (want === at) want = (at + 1) % app.y.length;
          step = 'plug out';
        }
        break;
      }
      case 'plug out':
        slide.to = 0;
        // (its pins are clear of the guide by the time the carriage has got going)
        if (slide.x < 0.08) {
          from = app.y[at]!;
          rode = 0;
          at = want;
          done[at] = 0;
          due = REQUESTS;
          step = 'travel';
        }
        break;
      case 'travel':
        // (and it sets out for the socket while the carriage comes to rest in front of it)
        if (rode > trip() - 0.28) step = 'plug in';
    }
  }

  /** a bead brakes evenly, and over the last px, this many, it glides into its place */
  const coast = g.push / SETTLE ** 2;
  /** The highest speed at which it still comes to rest within `d` px. */
  const brake = (d: number): number => (d < coast ? Math.max(0, d) * SETTLE : Math.sqrt(2 * g.push * (d - coast / 2)));

  /** Each request rolls up to the gap and nudges those that lie there. Once it is closed they go on, one after the other. */
  function flow(dt: number): void {
    const shut = closed && swing.x < 0.02;
    let ahead = Infinity;
    before = 0;
    for (let n = 0; n < count; n++) {
      const i = nth(n);
      const p = pos[i]!;
      const v = speed[i]!;
      let stop = ahead - apart;
      if (p <= gate + 1) {
        // (only the app the plug is in, and is to stay in, gets anything)
        const open = shut && slide.x > 0.97 && want === at && due > 0;
        // its place in the line leaves room for the nudges of those that are still to come
        if (!open || ahead - p < lead) stop = gate - before * apart - Math.max(0, REQUESTS - 1 - before) * nudge;
        before++;
      } else if (!shut && p < join) {
        // On a blade that opens it rolls out and goes up with it. One that is about to leave it does so.
        if (p + (v * v) / HALT / 2 < (p < cut ? cut : join)) stop = p;
      }
      speed[i] = Math.max(v - HALT * dt, Math.min(g.speed, v + g.push * dt, brake(stop - p)));
      const q = p + speed[i]! * dt;
      if (p <= gate + 1 && q > gate + 1) {
        due--;
        before--;
      }
      if (p < far && q >= far) done[at] = Math.min(REQUESTS, done[at]! + 1);
      pos[i] = q;
      for (let m = n; m > 0 && pos[nth(m - 1)]! < pos[nth(m)]! + apart; m--) pos[nth(m - 1)] = pos[nth(m)]! + apart;
      ahead = q;
    }
    // (they come to the end of the way in the order in which they set off)
    if (count && pos[first]! >= tail + inside.length) {
      pos[first] = -1;
      first = nth(1);
      count--;
    }
  }

  /** The state that explains itself: the switch closed and requests on their way, or all waiting. */
  function settle(): void {
    slide.set((slide.to = 1));
    swing.set((swing.to = closed ? 0 : OPEN));
    at = want;
    from = app.y[at]!;
    for (let i = 0; i < done.length; i++) done[i] = i === at ? (closed ? 1 : 0) : i < at ? REQUESTS : 0;
    step = 'run';
    pos.fill(-1);
    count = 0;
    due = before = closed ? 0 : REQUESTS;
    if (closed) {
      ask(join + over.length + loop.length * 0.34);
      ask(cut + legs.length * 0.2);
    } else for (let i = 0; i < REQUESTS; i++) ask(gate - i * apart);
  }

  function draw(f: Frame, all: boolean): void {
    const { pointer: p, dt } = f;
    const near = p.over && Math.abs(p.x - base.x) < base.w / 2 && Math.abs(p.y - base.y) < base.h / 2;
    // (it lies all the way down when there is a request to carry)
    swing.to = closed ? (near && !count ? LIFT : 0) : OPEN - (near ? LIFT * 1.5 : 0);
    const angle = Math.max(0, all ? swing.x : swing.step(dt));
    blade.rotation.x = angle;
    // (once a brake holds its nut the carriage goes as fast as the thread does)
    const y = from === app.y[at] ? from : mix(from, app.y[at]!, glide(rode, trip(), SOFT));
    const x = plug.tail + plug.go * (all ? slide.x : slide.step(dt));
    cart.position.set(railX, y, 0);
    stem.position.set(x, y, way);
    screws.pose(0, upX, midY, railZ, 0, screwTurn(ran, thread), 0).pose(1, downX, midY, railZ, 0, screwTurn(-ran, thread), 0);
    loop.to(x, y);
    for (let i = 0; i < BEADS; i++) place(i, pos[i]!, angle);
    for (let i = 0; i < marks.length; i++) marks[i]!(done[i]!, dt, all);
    queue.show(0, WAITING[Math.min(REQUESTS, waits())]!).step(dt, all);
    keys(all ? Infinity : pass);
  }

  // ------------------------------------------------------------------ what the parts are, for whoever points at them
  const { hub, socket: port } = g;
  const NAMES = ['calendar', 'list', 'journal'] as const;
  k.tell({ x: hub.x, y: hub.y, z: hub.d, w: hub.w, h: hub.h, name: 'The assistant', plain: 'A model that wants something done, and asks an app to do it.', exact: 'The MCP client: it lists the tools of an app and calls them' });
  k.tell({ x: (g.fall + right) / 2, y: g.hook - 30 * u, z: way, w: 90 * u, h: 90 * u, name: 'The line', plain: 'Each ball is one request on its way to the app.', exact: 'tools/call messages, sent as JSON-RPC 2.0' });
  k.tell({ x: railX, y: midY, z: railZ, w: 50 * u, h: long, name: 'The carriage', plain: 'Two screws turn all the time. It holds on to one of them, and rides to another app.', exact: 'One client, many servers, one protocol' });
  k.tell({ x: base.x, y: (base.y + base.h / 2 + hinge.y) / 2 - 20 * u, z: hinge.z, w: base.w, h: base.h / 2 + base.y - hinge.y + 40 * u, name: 'The switch', plain: 'While it is open, no request gets past. Only a person closes it.', exact: 'Human in the loop: consent before the first call' });
  k.tell({ x: base.x, y: bar.y, z: base.t, w: bar.w + 8, h: bar.h + 8, name: 'Waiting', plain: 'The number of requests that stand at the open switch.', exact: 'They are held in order, and none of them is lost' });
  const PLAIN = ['An app that books a day for each request.', 'An app that ticks a line for each request.', 'An app that writes a line for each request.'] as const;
  app.y.forEach((y, i) => k.tell({ x: (port.x + app.x + app.w / 2) / 2, y, z: app.d, w: app.x + app.w / 2 - port.x, h: app.h, name: `The ${NAMES[i]!}`, plain: PLAIN[i]!, exact: 'An MCP server: the inside differs, the socket does not' }));
  const plugged = k.tell({ x: 0, y: 0, z: way + plug.d / 2, w: plug.w, h: plug.h, name: 'The plug', plain: 'One standard plug. It fits every app that has the socket.', exact: 'Model Context Protocol (MCP): N + M parts, not N x M' });

  /** The line under the instrument: one while the plug goes to an app, and one while this gets its requests. */
  function speak(): void {
    plugged.x = stem.position.x + plug.w / 2;
    plugged.y = stem.position.y;
    const plugs = step !== 'run' || (due && !closed);
    k.say(
      !plugs ? `A person closed the switch, so the ${NAMES[at]!} gets the requests.`
      : !want || idle < VISITOR ? 'Requests wait at the open switch until a person closes it.'
      : `The same standard plug fits the ${NAMES[want]!}.`,
    );
  }

  let calm = false;
  return {
    update(f) {
      if (f.calm) {
        if (!calm) {
          closed = true;
          want = 1;
        }
        calm = true;
        settle();
        draw(f, true);
        speak();
        return false;
      }
      calm = false;
      advance(f.dt);
      flow(f.dt);
      draw(f, false);
      speak();
      return true;
    },
    press(x, y) {
      if (x > g.socket.x) {
        want = app.y.reduce((best, v, i) => (Math.abs(v - y) < Math.abs(app.y[best]! - y) ? i : best), 0);
      } else {
        closed = !closed;
        idle = 0;
      }
    },
  };
}

/** Part of a track, as points for Builder.tube. */
function clip(track: Track, a: number, b: number): V3[] {
  const n = Math.ceil((b - a) / 4);
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = track.at(a + ((b - a) * i) / n);
    return [p.x, p.y, p.z];
  });
}

/** A steel collar with a dark bore, along +z: where a cable goes into a housing. */
function gland(b: Builder, r: number, len: number): void {
  b.lathe([[r * 1.6, 0], [r * 1.6, len], [r * 1.12, len], [r * 1.12, 0.4]], M.turned, { segs: 28 });
  b.cyl(r * 1.13, 0.5, HOLLOW, { segs: 24, bevel: 0 });
}

/**
 * The assistant: a housing with four fields of keys, as many as the model on the first screen has
 * layers. Returns what moves them: each run goes through all four, up to where the requests come
 * out. It wants to know how many seconds ago the last one began.
 */
function assistant(k: Kit, g: typeof WIDE): (since: number) => void {
  const { hub } = g;
  const small = k.small;
  const s = k.still;
  const rows = small ? 5 : 8;
  const pitch = small ? 6.9 : 10;
  const size = rows * pitch;
  const cap = pitch - (small ? 1.4 : 1.7);
  // one over the other; in the narrow layout side by side, with the last one at the way out
  const field = (l: number): V2 => (small ? [(1.5 - l) * 36.5, -11] : [0, l * 101 - 173]);
  const panes = small ? [rrect(size + 36.5 * 3 + 4, size + 4, 2, 0, -11)] : Array.from({ length: LAYERS }, (_, l) => rrect(size + 4, size + 4, 2, ...field(l)));
  s.in({ at: [hub.x, hub.y, 0] }, (b) => {
    const { w, h, d } = hub;
    b.prism(rrect(w, h, small ? 7 : 9), d - 3, M.black, { bevel: small ? 2 : 3, round: 2 });
    b.prism(rrect(w - 6, h - 6, small ? 5 : 7), 3, M.graphite, { at: [0, 0, d - 3], bevel: 1, holes: panes });
    b.label('Assistant', small ? 12.5 : 16, { at: small ? [-w / 2 + 10, h / 2 - 16, d] : [-size / 2 - 2, h / 2 - 24, d], ink: 'light' });
    if (small) b.in({ at: [g.feed[0]! - hub.x, -h / 2, g.way], rot: [Math.PI / 2, 0, 0] }, (q) => gland(q, g.bead, 5));
    else b.in({ at: [w / 2, g.feed[1]!, g.way], rot: [0, Math.PI / 2, 0] }, (q) => gland(q, g.bead, 8));
  });

  const each = (rows * (rows + 1)) / 2;
  const keys = k.copies(LAYERS * each, (b) => void b.box(cap, cap, 8, M.white, { bevel: small ? 0.8 : 1.2 }));
  const roll = dice(11);
  const gain = Float32Array.from({ length: keys.max }, () => roll() ** 2);
  const delay = new Float32Array(keys.max);
  const rest = hub.d - 1.5;
  for (let l = 0, i = 0; l < LAYERS; l++) {
    const [x, y] = field(l);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c <= r; c++, i++) {
        keys.at(i, hub.x + x - size / 2 + (c + 0.5) * pitch, hub.y + y + size / 2 - (r + 0.5) * pitch, rest);
        delay[i] = l * 0.16 + (c / rows) * 0.24;
      }
  }
  return (since) => {
    for (let i = 0; i < keys.max; i++) {
      // (the end of one run overlaps with the beginning of the next)
      const t = since - delay[i]!;
      const up = Math.max(bump(t / 0.6), bump((t + PASS) / 0.6));
      keys.lift(i, rest + up * gain[i]! * (small ? 6 : 9));
      // the less a key has to say, the grayer it is
      keys.tint(i, HUE.gray, since < Infinity ? 0.7 * (1 - up * Math.sqrt(gain[i]!)) : 0);
    }
  };
}

/** One rise and fall between 0 and 1. */
const bump = (x: number): number => (x > 0 && x < 1 ? Math.sin(x * Math.PI) ** 2 : 0);

/** The plug. Its middle line is the way of the beads: x = 0 at its tail, z = 0 at the pins. */
function connector(b: Builder, g: typeof WIDE): void {
  const { w, h, d, pin, pins, len } = g.plug;
  const u = w / 56;
  const n = 8 * u;
  const body = soften([[0, -h / 2], [w, -h / 2], [w, -n], [w - 13 * u, -n], [w - 13 * u, n], [w, n], [w, h / 2], [0, h / 2]], 5 * u, 4);
  // two shells with a seam between them
  b.prism(body, d / 2 - 0.8, M.white, { at: [0, 0, -d / 2], bevel: 1, back: true });
  b.prism(rrect(w - 14 * u, h - 2, 4 * u, w / 2 - 7 * u), 2, M.gray, { at: [0, 0, -1], bevel: 0 });
  b.prism(body, d / 2 - 0.8, M.white, { at: [0, 0, 0.8], bevel: 3.4 * u, round: 3 });
  // (in the small one the word is as wide as the plug is behind its notch, so it stands beside the notch)
  if (u < 0.8) b.label('MCP', 11, { at: [w / 2 - 1.5, n + 0.6, d / 2], align: 'center' });
  else b.label('MCP', 14.5 * u, { at: [w / 2 - 6 * u, -5.2 * u, d / 2], align: 'center' });
  for (const y of [-pins, pins]) {
    b.cyl(pin * 1.7, 2.5 * u, M.black, { at: [w - 0.5, y, 0], rot: [0, Math.PI / 2, 0], segs: 18 });
    b.lathe([[pin, 0], [pin, len - 3 * u], [pin * 0.55, len], [0, len]], M.brass, { at: [w, y, 0], rot: [0, Math.PI / 2, 0], segs: 18 });
  }
  b.in({ rot: [0, -Math.PI / 2, 0] }, (q) => gland(q, g.bead, 7 * u));
}

/** The socket every app has: two channels for the pins, open to the front, and a guide between them. */
function socket(b: Builder, g: typeof WIDE): void {
  const { pin, pins, h } = g.plug;
  const { w } = g.socket;
  const u = g.plug.w / 56;
  const floor = g.way - pin - 1.5;
  const front = g.way + 12 * u;
  const half = h / 2 + 11 * u;
  const slot = pin + 1.8 * u;
  b.box(w, half * 2, floor, M.gray, { at: [w / 2, 0, floor / 2] });
  const wall = (y0: number, y1: number) => b.box(w, y1 - y0, front - floor + 2, M.gray, { at: [w / 2, (y0 + y1) / 2, (front + floor - 2) / 2] });
  wall(pins + slot, half);
  wall(-pins + slot, pins - slot);
  wall(-half, -pins - slot);
  for (const y of [-pins, pins]) {
    b.box(w - 1, slot * 2, 1, M.black, { at: [w / 2, y, floor + 0.5], bevel: 0 });
    for (const d of [-1, 1]) b.box(w - 1, 1.2 * u, front - floor - 1, M.brass, { at: [w / 2, y + d * (slot - 0.4 * u), (front + floor) / 2], bevel: 0.3 });
    b.box(3 * u, slot * 2, front - floor, M.gray, { at: [w - 1.5 * u, y, (front + floor) / 2] });
  }
  b.box(10 * u, 13 * u, 24 * u, M.steel, { at: [-3.5 * u, 0, g.way] });
  for (const y of [-half + 7 * u, half - 7 * u]) b.screw(w / 2, y, front, 3.4 * u, M.steel);
}

/** Shows how much an app has done: `n` marks out of REQUESTS. */
type Marks = (n: number, dt: number, all: boolean) => void;

/** seconds a mark takes to come or to go, and how much of one has gone when the next one follows it */
const MARK = 0.8;
const NEXT = 0.15;
/** seconds the pen takes along a line, and back to the beginning of the next one */
const PEN = 0.75;

/** Marks that turn over one after the other. `show` draws one, 0 to 1. */
function counted(show: (j: number, v: number) => void): Marks {
  const v = new Float32Array(REQUESTS);
  for (let j = 0; j < REQUESTS; j++) show(j, 0);
  return (n, dt, all) => {
    for (let j = 0; j < REQUESTS; j++) {
      const to = j < n ? 1 : 0;
      if (v[j] === to) continue;
      if (all) v[j] = to;
      else if (to) v[j] = clamp(v[j]! + dt / MARK);
      else if (j === n || v[j - 1]! < 1 - NEXT) v[j] = clamp(v[j]! - dt / MARK);
      show(j, ramp(0, 1, v[j]!));
    }
  };
}

/** A month of day tiles. A booked day is turned over. */
function calendar(k: Kit, g: typeof WIDE): Marks {
  const { x: x0, w, h, d } = g.app;
  const y0 = g.app.y[0]!;
  const small = k.small;
  const s = k.still;
  /** (a month of 31 days that begins on a Thursday fills five weeks) */
  const FIRST = 4;
  const DAYS = 31;
  const booked = [8, 14, 22];
  const px = small ? 13.3 : 22.9;
  const py = small ? 13.8 : 20;
  const tile = small ? { w: 11.6, h: 12, t: 2.6 } : { w: 20.4, h: 17.6, t: 4 };
  const bed = { w: px * 7 + 4, h: py * 5 + 4, y: small ? -9 : -13 };
  s.in({ at: [x0, y0, 0] }, (b) => {
    b.prism(rrect(w, h, small ? 7 : 11), d, M.graphite, { bevel: 1.4, holes: [rrect(bed.w, bed.h, 3, 0, bed.y)] });
    b.box(bed.w + 2, bed.h + 2, d - (small ? 8 : 11), M.black, { at: [0, bed.y, (d - (small ? 8 : 11)) / 2], bevel: 0 });
    // the rods the days turn on
    for (let r = 0; r < 5; r++) b.rod([-bed.w / 2, bed.y + (2 - r) * py, d - (small ? 4 : 5.5)], [bed.w / 2, bed.y + (2 - r) * py, d - (small ? 4 : 5.5)], small ? 0.6 : 0.9, M.rod, { segs: 6 });
    b.label('Calendar', small ? 11.5 : 16, { at: [-bed.w / 2 + 2, h / 2 - (small ? 16 : 22), d], ink: 'light' });
    // the rings it hangs on
    for (const i of small ? [18, 34] : [36, 62]) {
      const r = small ? 3.4 : 5;
      b.tube(Array.from({ length: 11 }, (_, n) => [i, h / 2 - r * 0.6 + Math.sin((n / 10) * Math.PI) * r * 1.6, d - 3 + Math.cos((n / 10) * Math.PI) * -r * 1.4]), small ? 1.2 : 1.8, M.rod);
    }
  });
  const z = d - (small ? 4 : 5.5);
  const tiles = k.copies(DAYS, (b) => {
    b.slab(tile.w, tile.h, tile.t / 2, M.white, { r: small ? 1.5 : 2.4, bevel: 0.8 });
    b.slab(tile.w, tile.h, tile.t / 2, INK, { r: small ? 1.5 : 2.4, bevel: 0.8, rot: [Math.PI, 0, 0] });
  });
  const dark = small ? null : k.prints(DAYS, 'dark');
  const light = small ? null : k.prints(REQUESTS, 'light');
  const place = (i: number, turn: number, j = -1): void => {
    const x = x0 + ((((i + FIRST) % 7) - 3) * px);
    const y = y0 + bed.y + (2 - Math.floor((i + FIRST) / 7)) * py;
    // (it comes forward to turn, or it would strike the bed)
    const lift = z + Math.abs(Math.sin(turn)) * tile.h * 0.42;
    tiles.pose(i, x, y, lift, turn, 0, 0);
    const p = k.print(String(i + 1), 11.5, 600);
    dark?.printFace(i, p, 11.5, x, y, lift, turn, tile.t / 2 + 0.2);
    if (j >= 0) light?.printFace(j, p, 11.5, x, y, lift, turn - Math.PI, tile.t / 2 + 0.2);
  };
  for (let i = 0; i < DAYS; i++) place(i, 0);
  return counted((j, v) => place(booked[j]! - 1, v * Math.PI, j));
}

/** A sheet on a clipboard, with a box to tick for each line. */
function list(k: Kit, g: typeof WIDE): Marks {
  const { x: x0, w, h, d } = g.app;
  const y0 = g.app.y[1]!;
  const small = k.small;
  const s = k.still;
  const u = small ? 0.62 : 1;
  const sheet = { w: w - 16 * u, h: h - 20 * u, y: -5 * u };
  const pitch = small ? 15.5 : 23;
  const rowY = (r: number) => (small ? 14 : 19) - r * pitch;
  const box = { x: -sheet.w / 2 + (small ? 13 : 21), a: small ? 11 : 17, t: small ? 2.6 : 4 };
  s.in({ at: [x0, y0, 0] }, (b) => {
    b.prism(rrect(w, h, 5 * u), d - 7, M.graphite, { bevel: 2 });
    b.prism(rrect(sheet.w, sheet.h, 2, 0, sheet.y), 7, M.white, { at: [0, 0, d - 7], bevel: 0.8, holes: Array.from({ length: 4 }, (_, r) => rrect(box.a + 3, box.a + 3, 2, box.x, rowY(r))) });
    b.box(20 * u, h * 0.6, 0.6, HOLLOW, { at: [box.x, rowY(1.5), d - 6.6], bevel: 0 });
    b.label('List', small ? 11.5 : 16, { at: [-sheet.w / 2 + (small ? 7 : 12), h / 2 - (small ? 21 : 37), d] });
    [0.62, 0.48, 0.66, 0.4].forEach((l, r) => b.slab(sheet.w * l, 4.4 * u, 0.8, INK, { at: [box.x + (small ? 11 : 17) + (sheet.w * l) / 2, rowY(r), d], r: 2 * u, bevel: 0.3 }));
    // the clip
    b.slab(72 * u, 15 * u, 7, FITTING, { at: [8 * u, h / 2 - 5 * u, d - 5], r: 4 * u, bevel: 1.4 });
    b.cyl(4 * u, 64 * u, M.rod, { at: [-24 * u, h / 2 + 2 * u, d + 1], rot: [0, Math.PI / 2, 0], segs: 14, back: true });
  });
  const flaps = k.copies(4, (b) => {
    const { a, t } = box;
    const line = small ? 1.5 : 2.2;
    b.slab(a, a, t / 2 - 0.3, M.white, { r: 2 * u, bevel: 0.5 });
    b.prism(rrect(a, a, 2 * u), 0.6, INK, { at: [0, 0, t / 2 - 0.4], holes: [rrect(a - line * 2, a - line * 2, 1)], bevel: 0.1 });
    b.in({ rot: [Math.PI, 0, 0] }, (q) => {
      q.slab(a, a, t / 2, INK, { r: 2 * u, bevel: 0.5 });
      const c = a / 17;
      q.prism(soften([[-5.4 * c, 0.4 * c], [-3.4 * c, 2.4 * c], [-1.2 * c, 0], [3.8 * c, 5 * c], [5.8 * c, 3 * c], [-1.2 * c, -4.2 * c]], 0.6 * c, 2), 0.8, M.white, { at: [0, 0, t / 2], bevel: 0.3 });
    });
  });
  const place = (r: number, turn: number): void => {
    flaps.pose(r, x0 + box.x, y0 + rowY(r), d - box.t / 2 + Math.abs(Math.sin(turn)) * box.a * 0.45, turn, 0, 0);
  };
  place(3, 0);
  return counted((j, v) => place(j, v * Math.PI));
}

/** An open book, and a pen on a gantry that writes a line in it. */
function journal(k: Kit, g: typeof WIDE): Marks {
  const { x: x0, w, h, d } = g.app;
  const y0 = g.app.y[2]!;
  const small = k.small;
  const s = k.still;
  const u = small ? 0.62 : 1;
  const page = { w: w / 2 - 9 * u, h: h - 18 * u };
  const lines = Float32Array.of(0.78, 0.84, 0.52).map((l) => l * (page.w - 16 * u));
  const lineY = (j: number) => y0 + (small ? 14 : 20) - j * (small ? 14 : 21);
  const lineX = x0 + 11 * u;
  s.in({ at: [x0, y0, 0] }, (b) => {
    b.prism(rrect(w, h, 4 * u), d - 14, M.black, { bevel: 1.6 });
    for (const i of [-1, 1]) {
      // the pages rise from the edge to the fold and drop into it, as in a thick book
      b.in({ at: [i * (page.w / 2 + 1), page.h / 2, d - 14], rot: [Math.PI / 2, 0, 0] }, (q) => {
        const p = page.w / 2;
        q.prism(soften([[-p, 0], [p, 0], [p, i > 0 ? 10 : 6], [p * 0.55, i > 0 ? 11 : 13], [-p * 0.55, i > 0 ? 13 : 11], [-p, i > 0 ? 6 : 10]], 3, 5), page.h, M.paper, { bevel: 0.6, back: true });
      });
    }
    b.label('Journal', small ? 11 : 16, { at: [-page.w + (small ? 2.6 : 7), page.h / 2 - (small ? 16 : 22), d - 0.8] });
    [0.74, 0.62, 0.78, 0.5].forEach((l, r) => b.slab(page.w * l, 3 * u, 0.7, INK, { at: [-page.w + 8 * u + (page.w * l) / 2, (small ? 14 : 20) - r * (small ? 14 : 21), d - 1.4], r: 1, bevel: 0.2 }));
    // what the gantry runs on: a rod below, and above a screw with its motor
    b.rod([4 * u, 3 * u - h / 2, d + 3], [w / 2 - 4 * u, 3 * u - h / 2, d + 3], 2 * u, M.rod);
    b.in({ at: [2 * u, h / 2 - 3 * u, d + 3 - 7 * u] }, (q) => motor(q, 14 * u, 22 * u));
    for (const j of [-1, 1]) {
      for (const x of [4 * u, w / 2 - 5 * u]) b.box(5 * u, 7 * u, 18, M.black, { at: [x, j * (h / 2 - 3 * u), d - 5] });
    }
  });
  const ink = k.copies(REQUESTS, (b) => void b.box(1, 3 * u, 0.7, INK, { bevel: 0 }));
  const lead = 40 * u;
  const spindle = k.part((b) => void b.thread(2.6 * u, lead, w / 2 - 8 * u, M.steel, { rot: LYING, segs: 8 }), { at: [x0 + 4 * u, y0 + h / 2 - 3 * u, d + 3] });
  const gantry = k.part((b) => {
    b.box(6 * u, h + 2, 4, M.steelY, { at: [0, 0, 0] });
    for (const j of [-1, 1]) b.box(11 * u, 9 * u, 9, M.black, { at: [0, j * (h / 2 - 3 * u), -1] });
  });
  /** (measured from the point of its nib, which writes just left of the gantry) */
  const pen = k.part((b) => {
    const along = (l: number): V3 => [0.56 * l * u, 0.4 * l * u, 0.73 * l * u];
    b.box(13 * u, 13 * u, 8, M.black, { at: [10 * u, 7 * u, 10] });
    b.rod([0, 0, 0], along(11), 1.5 * u, M.rod, { segs: 10 });
    b.rod(along(9), along(15), 2.8 * u, M.rod, { segs: 14 });
    b.rod(along(15), along(52), 3.8 * u, M.ink, { segs: 16 });
    b.rod(along(50), along(54), 3 * u, M.rod, { segs: 14 });
  });
  /** how far each line is written, and how far it has been taken back again, 0 to 1 */
  const written = new Float32Array(REQUESTS);
  const back = new Float32Array(REQUESTS);
  /** the pen: the line it is at, how far it has come to the beginning of that, and from where */
  let row = 0;
  let come = 1;
  let fromX = 0;
  let fromY = lineY(0);
  let x = fromX;
  let y = fromY;
  const up = new Spring(4, 4, 180);
  return (n, dt, all) => {
    for (let j = 0; j < REQUESTS; j++) {
      if (all) {
        written[j] = j < n ? 1 : 0;
        back[j] = 0;
      } else if (back[j] || (j >= n && written[j])) {
        if (j === n || !written[j - 1] || back[j - 1]! > NEXT) back[j]! += dt / MARK;
        if (back[j]! >= 1) written[j] = back[j] = 0;
      }
    }
    // the pen goes to where the next line begins and is set down, and the line grows behind it
    let next = 0;
    while (next < n && written[next] === 1) next++;
    const due = next < n && !back[next];
    if (row !== Math.min(next, REQUESTS - 1)) {
      row = Math.min(next, REQUESTS - 1);
      come = 0;
      fromX = x;
      fromY = y;
    }
    come = all ? 1 : Math.min(1, come + dt / PEN);
    const down = due && come > 0.6;
    up.to = down ? 0 : 4;
    if (down && come === 1 && up.x < 1) written[row] = Math.min(1, written[row]! + dt / PEN);
    for (let j = 0; j < REQUESTS; j++) {
      const len = lines[j]! * ramp(0, 1, written[j]!) * (1 - ramp(0, 1, back[j]!));
      // (the ink comes up out of the paper while the nib is set down on it, and goes back into it at last)
      const wet = down && j === row ? ramp(3, 1, up.x) : 0;
      ink.at(j, lineX + len / 2, lineY(j), mix(d - 8, d - 1, Math.max(wet, ramp(0, 10, len)))).stretch(j, Math.max(0, len - 1));
    }
    x = mix(fromX, 0, ramp(0, 1, come)) + (back[row] ? 0 : lines[row]! * ramp(0, 1, written[row]!));
    y = mix(fromY, lineY(row), ramp(0, 1, come));
    gantry.position.set(lineX + x + 10 * u, y0, d + 8);
    spindle.rotation.x = screwTurn(x, lead);
    pen.position.set(lineX + x, y, d + (all ? up.set(up.to).x : up.step(dt)));
  };
}

export default { ...SIZE.m, pace: 2, begin: 0.3, build } satisfies RigModule;
