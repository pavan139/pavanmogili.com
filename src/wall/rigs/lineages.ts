/**
 * Count Lineages: the 1,151 entries of an LLM leaderboard, sorted by model family.
 *
 * Each ball is one entry, and they lie mixed in grooves. The machine sorts all grooves at once, in
 * two rounds: first the 332 entries of the largest family go to the left, then the 187 without a
 * family label go to the right, and the 632 of the other 126 families are left between them.
 *
 * What drives what, in each round: push pins lift the balls that are to go. Two frames of thin
 * wires slide toward each other, both moved by one pinion, and now the wires carry those balls. The
 * comb, which a pinion pulls along a rack, rolls them over the others to their end, while pushers in
 * the slots of the grooves close up the ones that lie below. The pins come up under the balls, the
 * wires open, and the pins set them down. Every ball is where whatever pushes it has put it.
 *
 * The caliper under the tray measures what that changes. With every entry counted on its own the
 * standard error is 1.0 on its scale. With the families taken into account it is 1.4 to 2.0
 * times as large, and that is how far the caliper opens.
 *
 * The numbers are the ones in sources/readmes/count-lineages.md.
 */
import { rrect, soften, type V2, type V3 } from '../build';
import { knob } from '../machine';
import { gearOutline, rackOutline, rolling } from '../mechanics';
import type { Copies } from '../parts';
import { SIZE, Spring, clamp, dice, glide, lasting, mix, pointAt, ramp, type Frame, type Kit, type Region, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { Grain, M, type Surf } from '../surf';

/** The three groups in the order they are sorted into: how many balls, and what is said of them (on a phone, less). */
const GROUPS = [
  { n: 332, name: '332 in one family', short: '332 in one family', surf: M.red, tell: { name: 'Largest family', plain: 'One of the 332 entries that all come from the same family of models.', exact: '332 of 1,151 entries: 29% of the leaderboard' } },
  { n: 632, name: '632 in 126 other families', short: '632 in 126 others', surf: M.white, tell: { name: 'Another family', plain: 'One of the 632 entries that belong to the 126 other families.', exact: '127 families in all; by size as concentrated as 10 equal ones' } },
  { n: 187, name: '187 with no family label', short: '187 unlabeled', surf: { ...M.gray, c: 0x565a60 }, tell: { name: 'No family label', plain: 'One of the 187 entries whose base model could not be identified.', exact: '84% of the entries have a base-model family' } },
] as const;
/** The standard error with families, as a multiple of the one without: from, to. */
const ERROR = [1.4, 2.0] as const;

/** Seconds: pins going up or down, the wires sliding, and how long after the first ball the last one sets off. */
const RISE = 0.8;
const SLIDE = 0.6;
const WAVE = 0.6;
/** px per second of the comb, what share of that the pushers make, and how long both take to get going */
const COMB = 280;
const PUSH = 0.56;
const SOFT = 0.7;
/** Mixing is the same story backward, and BACK times as fast. For how long the balls rest, mixed and then sorted. */
const BACK = 1.33;
const MIXED = 1.4;
const SORTED = 2.8;
const OPENING = 2.8;

const FLOOR: Surf = { c: 0x17181a, r: 0.75, m: 0 };
/** Ground steel for the carriages, and a darker one for the comb, which has to stand out from bright balls. */
const SATIN: Surf = { ...M.steelY, c: 0xb4b7bb, r: 0.36 };
const DARK_STEEL: Surf = { ...SATIN, c: 0x8b8e93 };
const KNURL: Surf = { ...M.steel, g: Grain.knurl };
const LINE: Surf = { c: M.inks.dark, r: 0.7, m: 0 };

/**
 * Where a ball is that lies at `from`, once what pushes it to `to` has come to `edge`. The tip that
 * pushes is soft: the ball begins to give way when it is still `soft` px away, but never rolls past `to`.
 */
const pushed = (from: number, to: number, edge: number, soft: number): number => {
  const way = Math.abs(from - to);
  if (way < 1e-3) return to;
  const s = Math.min(soft, way);
  const d = from > to ? 1 : -1;
  const [a, b] = [from * d, edge * d];
  return d * Math.max(Math.min(a, b) - Math.max(0, s - Math.abs(a - b)) ** 2 / (4 * s), to * d);
};

/** Half a ball, the half that faces the viewer: there are many, so each is made of few triangles. */
function dome(balls: Copies, r: number): Copies {
  const { position, normal } = balls.geometry.attributes;
  const at = position!.array;
  for (let i = 0; i < at.length; i++) (normal!.array as Int8Array)[Math.floor(i / 3) * 4 + (i % 3)] = Math.round((at[i]! / r) * 127);
  const same = (a: number, b: number) => Math.hypot(at[a * 3]! - at[b * 3]!, at[a * 3 + 1]! - at[b * 3 + 1]!, at[a * 3 + 2]! - at[b * 3 + 2]!) < 1e-3;
  balls.geometry.keep((a, b, c) => !same(a, b) && !same(b, c) && !same(a, c));
  return balls;
}

/** One groove: which balls lie in it, from left to right, by the round in which they are moved. */
interface Lane {
  y: number;
  /** how many balls it holds */
  n: number;
  reds: Ball[];
  /** all that are not red, and of those the bright ones and the ones with no label */
  rest: Ball[];
  whites: Ball[];
  darks: Ball[];
}
interface Ball {
  group: number;
  /** its number in the group */
  i: number;
  /** its places: mixed, after the first round, and sorted */
  from: number;
  then: number;
  to: number;
  /** where it is now */
  x: number;
  /** how far the pointer has raised it */
  up: Spring;
}

/** Deals the balls out to the grooves so that every groove gets its share of each group, and mixes them there. */
function deal(rows: number, seats: number, pitch: number, y: (row: number) => number): Lane[] {
  const roll = dice(57);
  const count = [0, 0, 0];
  // (what does not divide evenly is missing in the outermost grooves)
  const rank = (row: number) => (row < rows / 2 ? rows - 2 - 2 * row : 2 * row - rows + 1);
  const share = (n: number, row: number) => Math.floor(n / rows) + (rank(row) < n % rows ? 1 : 0);
  return Array.from({ length: rows }, (_, row) => {
    // (1,152 places for 1,151 balls: the last one is closed with a screw)
    const n = seats - (row === rows - 1 ? 1 : 0);
    const [red, dark] = [share(GROUPS[0].n, row), share(GROUPS[2].n, row)];
    const groups = Array.from({ length: n }, (_, i): 0 | 1 | 2 => (i < red ? 0 : i < n - dark ? 1 : 2));
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [groups[i], groups[j]] = [groups[j]!, groups[i]!];
    }
    const at = (place: number) => (place - (seats - 1) / 2) * pitch;
    const lane: Lane = { y: y(row), n, reds: [], rest: [], whites: [], darks: [] };
    groups.forEach((group, place) => {
      const own = [lane.reds, lane.whites, lane.darks][group]!;
      const to = at([0, red, n - dark][group]! + own.length);
      const ball = { group, i: count[group]!++, from: at(place), then: group ? at(red + lane.rest.length) : to, to, x: 0, up: new Spring(0, 0, 90) };
      own.push(ball);
      if (group) lane.rest.push(ball);
    });
    return lane;
  });
}

/**
 * The caliper: a beam with a scale from 1.0 to 2.0, a fixed jaw, and two carriages. What it
 * measures lies in the window between them. Returns what moves it: at 0 it is shut and both
 * carriages stand at 1.0, at 1 the window covers exactly ERROR.
 */
function caliper(k: Kit, top: number, h: number): (open: number, dt: number, all: boolean) => void {
  const small = k.small;
  const s = k.still;
  const deck = 8;
  const y = top - (small ? 36 : 60);
  const beamH = small ? 26 : 36;
  const back = deck + (small ? 4 : 6);
  const face = back + (small ? 7 : 10);
  const left = -k.w / 2 + (small ? 9 : 16);
  const right = k.w / 2 - (small ? 7 : 12);
  /** the jaws: how wide, how far down and how far up */
  const jaw = small ? 27 : 50;
  const low = small ? -60 : -74;
  const high = small ? 30 : 47;
  /** the carriages: how wide with the lip, and how far the lip reaches over the scale */
  const wide = small ? [58, 40] as const : [116, 66] as const;
  const lip = small ? 6 : 10;
  const tall = beamH + (small ? 10 : 16);
  const front = face + (small ? 14 : 18);
  /** where 1.0 is on the beam, and px from there to 2.0 */
  const one = left + jaw + wide[0];
  const unit = right - (small ? 11 : 18) - wide[1] - one;
  const at = (v: number) => one + (v - 1) * unit;
  /** (large) under this height the carriages leave the scale free, and the middle of their counters */
  const cut = -beamH * 0.24;
  const midY = small ? 0 : (tall / 2 + cut) / 2;

  plate(s, 0, top - h / 2, k.w, h, { t: deck });

  // the beam and its scale, which is cut into it
  s.box(right - left, beamH, face - back, M.steel, { at: [(left + right) / 2, y, (face + back) / 2], bevel: 1 });
  for (let i = 0; i <= 50; i += small ? 2.5 : 1) {
    const tenth = i % 5 === 0;
    const l = tenth ? beamH * 0.36 : beamH * 0.19;
    s.sheet(tenth ? 1.5 : 0.9, l, LINE, { at: [at(1 + i / 50), y - beamH / 2 + 1 + l / 2, face + 0.2] });
    if (i % (small ? 10 : 5) === 0) s.label((1 + i / 50).toFixed(1), small ? 11 : 13, { at: [at(1 + i / 50) + 3, y - beamH / 2 + (small ? 10 : 14), face] });
  }
  // the groove in which the red tape runs, and what holds the beam at the far end
  const tape = small ? 3 : 5;
  const tapeY = y + beamH / 2 - (small ? 4 : 6);
  s.box(right - left - jaw, tape + 1, 0.3, LINE, { at: [(left + jaw + right) / 2, tapeY, face], bevel: 0 });
  s.box(small ? 10 : 15, beamH + (small ? 8 : 12), face + 4 - deck, M.black, { at: [right - 1, y, (face + 4 + deck) / 2], bevel: 1.2 });
  s.screw(right - 1, y, face + 4, small ? 2.6 : 3.8, M.steel);

  // the fixed jaw is one piece with the beam, the other with its carriage
  const blade = (d: 1 | -1): V2[] => {
    const w = d * jaw;
    return soften([[0, low], [w * 0.13, low], [w * 0.3, low * 0.72], [w, -tall / 2], [w, tall / 2], [w * 0.42, tall / 2], [w * 0.12, high], [0, high]], small ? 2 : 3);
  };
  s.prism(blade(-1), face + 3 - deck, M.steelY, { at: [left + jaw, y, deck], bevel: small ? 1.2 : 2 });

  const what = small ? ['Standard error of', 'item-rest correlations'] : ['Standard error of item-rest correlations'];
  const than = small ? ['compared with counting', 'every entry on its own'] : ['compared with counting every entry on its own'];
  what.forEach((line, i) => s.label(line, small ? 12 : 14, { at: [small ? 2 : 24, y - (small ? 29 + i * 13.5 : 47), deck], ink: 'light' }));
  than.forEach((line, i) => s.label(line, small ? 11 : 13, { at: [small ? 2 : 24, y - (small ? 56.5 + i * 13 : 66), deck], ink: 'light', weight: 500 }));

  /** A carriage to the left (-1) or to the right (1) of the window. */
  const carriage = (d: 1 | -1, w: number) => {
    // a division of its vernier is a fifth of one on the beam longer, or shorter: it reads to 0.004
    const step = (unit / 50) * (d < 0 ? 1.2 : 0.8);
    const free = step * 5 + 7;
    return k.part((b) => {
      const window = rrect(small ? 27 : 40, small ? 17 : 22, 1.5, (d * (lip + w)) / 2, midY);
      const body: V2[] = small
        ? [[lip, -tall / 2], [w, -tall / 2], [w, tall / 2], [lip, tall / 2]]
        : [[lip, cut], [free, cut], [free, -tall / 2], [w, -tall / 2], [w, tall / 2], [lip, tall / 2]];
      b.prism(soften(body.map(([x, q]) => [d * x, q]), small ? 2 : 3), front - face - 0.6, SATIN, { at: [0, 0, face + 0.6], bevel: 1.4, holes: [window] });
      // the lip lies flat on the beam, so that its edge can be read from any side
      const [from, to] = [small ? -beamH / 2 : cut, beamH / 2 - 0.5];
      b.box(lip + 4, to - from, 1.6, M.steelY, { at: [d * (lip / 2 + 2), (from + to) / 2, face + 1.1], bevel: 0.7 });
      // what runs along the upper and the lower edge of the beam
      const edge = (tall - beamH) / 2 - 0.5;
      const foot = small ? lip : free;
      b.box(w - lip, edge, face - deck, M.black, { at: [(d * (lip + w)) / 2, (tall + beamH + 1) / 4, (face + deck + 2) / 2], bevel: 0.6 });
      b.box(w - foot, edge, face - deck, M.black, { at: [(d * (foot + w)) / 2, -(tall + beamH + 1) / 4, (face + deck + 2) / 2], bevel: 0.6 });
      if (!small) {
        b.box(free + 2, edge + 1, face - deck - 1, M.white, { at: [(d * free) / 2 + d, -beamH / 2 - 0.4 - edge / 2, (face + deck + 3) / 2], bevel: 0.4 });
        for (let i = 0; i <= 5; i++) b.sheet(i % 5 ? 0.9 : 1.5, i % 5 ? 4.6 : 6.6, LINE, { at: [d * i * step, -beamH / 2 - (i % 5 ? 3 : 4), face + 1.2] });
      }
      if (d < 0) b.prism(blade(1), face - back, SATIN, { at: [-w, 0, back + 0.6], bevel: small ? 1.2 : 2 });
      // a locking screw on top
      b.cyl(small ? 4 : 6, small ? 6 : 9, KNURL, { at: [d * (w - (small ? 13 : 22)), tall / 2 - 0.5, (face + front) / 2 - 2], rot: [-Math.PI / 2, 0, 0], bevel: 0.8 });
    });
  };
  const lower = carriage(-1, wide[0]);
  const upper = carriage(1, wide[1]);
  const counters = new Flips(k, 2, { w: small ? 25 : 37.5, h: small ? 15.5 : 20, px: small ? 11.5 : 15 });
  // the wheel under the thumb rolls on the upper edge of the beam and takes the carriage along
  const rr = small ? 8 : 12;
  const thumb = k.part((b) => {
    b.teeth = 32;
    knob(b, rr, small ? 7 : 10, { surf: M.steel });
  });
  // (shut, the tape is hidden under the lips)
  const band = k.part((b) => void b.box(4, tape, 1, M.red, { bevel: 0.3 }));

  const moving = { y, z: front, h: tall };
  k.tell({ x: (left + right) / 2, y, z: face, w: right - left, h: beamH, name: 'Scale', plain: 'How many times as large the uncertainty gets once families are counted.', exact: '1.0 is the model-level standard error' });
  const tells = [
    k.tell({ ...moving, x: 0, w: wide[0], name: 'Lower end', plain: 'The smallest increase that was measured.', exact: 'Family-level standard error: 1.4 times the model-level one' }),
    k.tell({ ...moving, x: 0, w: wide[1], name: 'Upper end', plain: 'The largest increase: twice the uncertainty.', exact: '16 to 52% of the flagged items lose significance' }),
  ] as const;

  let apart = false;
  const count = () => ERROR.forEach((v, i) => counters.show(i, (apart ? v : 1).toFixed(1)));
  count();
  counters.step(0, true);
  return (open, dt, all) => {
    const a = at(mix(1, ERROR[0], open));
    const b = at(mix(1, ERROR[1], open));
    lower.position.set(a, y, 0);
    upper.position.set(b, y, 0);
    tells[0].x = a - wide[0] / 2;
    tells[1].x = b + wide[1] / 2;
    counters.at(0, a - (lip + wide[0]) / 2, y + midY, front - (small ? 9.5 : 12.5));
    counters.at(1, b + (lip + wide[1]) / 2, y + midY, front - (small ? 9.5 : 12.5));
    // the counters turn when the carriages have all but arrived
    if (apart ? open < 0.06 : open > 0.94) {
      apart = !apart;
      count();
    }
    counters.step(dt, all);
    thumb.position.set(a - lip - (small ? 13 : 26), y + beamH / 2 + rr, deck + 1);
    thumb.rotation.z = -a / rr;
    band.position.set((a + b) / 2, tapeY, face + 0.6);
    band.stretch(0, Math.max(0, b - a - 4));
  };
}

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const W = k.w;

  // ------------------------------------------------------------------ where things go
  const rows = small ? 32 : 24;
  const seats = small ? 36 : 48;
  /** from ball to ball, and from groove to groove */
  const pitch = small ? 7.5 : 13.1;
  const groove = small ? 7.5 : 13.7;
  const r = pitch * 0.495;
  const fieldW = seats * pitch;
  const fieldH = rows * groove;
  const seat = (i: number) => (i - (seats - 1) / 2) * pitch;
  // from the top down: the rack, the pinion that runs in it, a rail, the balls, a rail, print
  const top = k.h / 2;
  const teeth = 12;
  const gear = small ? 6 : 9;
  const module = (2 * gear) / teeth;
  const bar = small ? 5 : 8;
  const rackY = top - bar;
  const gearY = rackY - gear;
  const rod = small ? 2.6 : 4;
  const lip = small ? 3 : 4.5;
  const railY = gearY - gear - module - rod - 1;
  const midY = railY - rod - 1 - lip - fieldH / 2;
  const lowY = 2 * midY - railY;
  const bottom = lowY - rod - (small ? 18 : 23);
  /** how far ahead of the comb and of a pusher a ball begins to give way */
  const ahead = small ? 17 : 26;
  const nudge = small ? 7 : 10;
  /** the tips of the pushers, and half the width of the tray with the room for them */
  const tip = small ? 3.5 : 6;
  const half = fieldW / 2 + nudge + pitch + tip + 1;
  // heights: the floor, the body round it, the balls in their grooves, the wires, the balls on the wires
  const deck = 8;
  const body = small ? 11 : 13;
  const rest = deck + r;
  const wire = small ? 0.4 : 0.55;
  const apart = groove / 2;
  const shut = r * 0.42;
  const seated = Math.sqrt((r + wire) ** 2 - shut ** 2);
  const wires = rest + seated + 0.2;
  const lifted = wires + seated - rest;
  const railZ = body + (small ? 1.5 : 2.5) + rod;

  const lanes = deal(rows, seats, pitch, (row) => midY + ((rows - 1) / 2 - row) * groove);
  /** how many grooves have one ball fewer of a kind: the teeth of the comb and the pushers are longer there */
  const most = { red: Math.max(...lanes.map((l) => l.reds.length)), dark: Math.min(...lanes.map((l) => l.n - l.darks.length)), rest: Math.max(...lanes.map((l) => l.n - l.darks.length)) };
  const short = lanes.map((l) => ({
    red: (most.red - l.reds.length) * pitch,
    dark: (l.n - l.darks.length - most.dark) * pitch,
    rest: (most.rest - (l.n - l.darks.length)) * pitch,
  }));

  // ------------------------------------------------------------------ the tray
  const midPlate = (top + bottom) / 2;
  s.prism(rrect(W, top - bottom, 5), body, M.graphite, { at: [0, midPlate, 0], bevel: 1.2, holes: [rrect(half * 2 + lip * 2 - 1, fieldH + lip * 2 - 1, 4, 0, midY - midPlate)] });
  s.slab(half * 2 + lip, fieldH + lip, deck, FLOOR, { at: [0, midY, 0], bevel: 0.1 });
  s.prism(rrect(half * 2 + lip * 2, fieldH + lip * 2, 4 + lip), r * 1.6, M.steel, { at: [0, midY, deck], bevel: 1.2, holes: [rrect(half * 2, fieldH, 3)] });
  const ridge: V2[] = [[-half, 0], [half, 0], [half, small ? 0.6 : 0.9], [-half, small ? 0.6 : 0.9]];
  for (let i = 1; i < rows; i++) s.prism(ridge, r * 0.5, M.gray, { at: [0, midY + (rows / 2 - i) * groove, deck], bevel: 0 });
  // 1,152 places for 1,151 balls
  s.cyl(r * 0.96, r * 1.1, M.black, { at: [seat(seats - 1), lanes[rows - 1]!.y, deck], segs: 20 });
  s.screw(seat(seats - 1), lanes[rows - 1]!.y, deck + r * 1.1, r * 0.62, M.steel);
  // the names stand under the places where the groups will lie
  const under = [-fieldW / 2 + 1, small ? 11 : seat(most.red) - r + 2, fieldW / 2];
  GROUPS.forEach((g, i) => {
    const at: V3 = [under[i]!, bottom + (small ? 6 : 8), body];
    s.label(small ? g.short : g.name, small ? 11 : 12.5, { at, ink: 'light', weight: 500, align: i > 1 ? 'right' : i && small ? 'center' : 'left' });
  });
  if (!small) for (const d of [-1, 1]) s.screw(d * (W / 2 - 11), bottom + 11, body, 3.2, M.steel);

  // two round rails on ribs, and a rack along the upper edge
  for (const y of [railY, lowY]) {
    s.box(W - 6, rod * 1.2, railZ - body, M.black, { at: [0, y, (railZ + body) / 2], bevel: 0.4 });
    s.rod([-W / 2 + 5, y, railZ], [W / 2 - 5, y, railZ], rod, M.rod, { segs: 14 });
  }
  const mesh = small ? 5 : 8;
  s.prism(rackOutline(-W / 2 + 2, W / 2 - 2, module, bar - 1.5), mesh, M.steel, { at: [0, rackY, body], rot: [0, 0, Math.PI], bevel: 0, crease: 10 });

  // ------------------------------------------------------------------ the wires, and the pinions that slide them
  const cog = small ? 4 : 6;
  const cogModule = (2 * cog) / teeth;
  const barW = small ? 4 : 5;
  const rackBack = cogModule * 1.25 + 0.6;
  const inner = half + lip + 1 + barW / 2;
  const cogX = inner + barW / 2 + rackBack + cog;
  const outer = cogX + cog + rackBack + barW / 2;
  const barZ = body + (small ? 1 : 1.6);
  const barT = wires - wire - barZ;
  /** One frame: a wire for each groove, on two bars that have a piece of rack each. `d`: 1 moves down to close, -1 up. */
  const frame = (d: 1 | -1, x: number) =>
    k.part((b) => {
      for (const l of lanes) b.tube([[-x, l.y + d * apart, wires + (d < 0 ? wire : 0)], [x, l.y + d * apart, wires + (d < 0 ? wire : 0)]], wire, M.rod, { radial: 5, caps: false });
      for (const e of [-1, 1]) {
        b.box(barW, fieldH + groove * 2, barT, M.steelY, { at: [e * x, midY, barZ + barT / 2], bevel: 0.7 });
        // the teeth look at the pinion between the two bars
        const inward = e * d;
        b.prism(rackOutline(-cog * 3, cog * 3, cogModule, rackBack), barT * 0.9, M.steel, { at: [e * x - (inward * (barW / 2 + rackBack)), midY, barZ], rot: [0, 0, (inward * Math.PI) / 2], bevel: 0.2, crease: 10 });
      }
    });
  const sinking = frame(1, outer);
  const rising = frame(-1, inner);
  const cogs = k.copies(2, (b) => void b.prism(gearOutline(teeth, cog), barT * 0.86, M.brass, { bevel: 0 }));
  for (const e of [-1, 1]) {
    s.cyl(cog * 0.42, barT + 3, M.turned, { at: [e * cogX, midY, body], segs: 12 });
    for (const j of [-1, 1]) s.box(outer - inner + barW + 3, groove, wires + 1.5 - body, M.black, { at: [(e * (inner + outer)) / 2, midY + j * (fieldH / 2 - groove * 0.4), (wires + 1.5 + body) / 2], bevel: 1 });
  }

  // ------------------------------------------------------------------ the comb
  /** half its spine, and from the middle of that to the tips of its teeth */
  const spine = small ? 3.6 : 5.5;
  const reach = small ? 7 : 11;
  const spineZ = rest + lifted + r + (small ? 1.2 : 1.8);
  const thick = small ? 6 : 9;
  const wide = small ? 17 : 27;
  const comb = k.part((b) => {
    const over = small ? 5 : 8;
    b.prism(rrect(spine * 2, railY - lowY + over * 2, 2), thick, DARK_STEEL, { at: [0, midY, spineZ], bevel: 1.4, holes: [-1, 1].map((d) => rrect(spine * 0.7, fieldH / 2 - 16, spine * 0.3, 0, d * (fieldH / 4))) });
    for (const y of [railY, lowY]) {
      b.box(wide, over * 2, spineZ + 1 - railZ + rod * 0.6, M.black, { at: [0, y, (spineZ + 1 + railZ - rod * 0.6) / 2], bevel: 1 });
      for (const d of small ? [0] : [-1, 1]) b.screw(d * (wide / 2 - 4), y, spineZ + 1, small ? 1.6 : 2.2, M.steel);
    }
    b.screw(0, midY, spineZ + thick, small ? 2 : 3);
    // the arm that carries the pinion, and the motor that turns it
    b.box(small ? 6 : 9, gearY - railY + (small ? 4 : 6), 2.4, M.black, { at: [0, (gearY + railY) / 2 + 2, spineZ - 1], bevel: 0.6 });
    b.lathe([[gear * 0.72, 0], [gear * 0.72, thick], [gear * 0.4, thick], [0, thick * 0.9]], M.turned, { at: [0, gearY, spineZ], bevel: 0.6, segs: 20 });
    // one tooth over each groove, as long to either side as the balls there need it
    lanes.forEach((l, i) => {
      const q = short[i]!;
      const low = rest + lifted - r * 0.5;
      b.box(reach * 2 + q.red + q.dark, groove * 0.46, spineZ + 0.6 - low, M.steel, { at: [(q.dark - q.red) / 2, l.y, (spineZ + 0.6 + low) / 2], bevel: small ? 0.4 : 0.8 });
    });
  });
  const pinion = k.part((b) => void b.gear({ teeth, r: gear, t: mesh - 2, hub: gear * 0.45, bore: gear * 0.2 }, M.steel, { bevel: 0.3 }), { at: [0, gearY, body + 1] }, comb);

  // ------------------------------------------------------------------ the pushers, the pins and the balls
  const pushers = ([-1, 1] as const).map((d) =>
    k.part((b) =>
      lanes.forEach((l, i) => {
        const q = d < 0 ? short[i]!.red : short[i]!.rest;
        // (its face touches the ball whose middle is at the place of the part)
        b.box(tip, groove * 0.5, r * 1.3, M.brass, { at: [d * (r + tip / 2) - q, l.y, deck + r * 0.65], bevel: small ? 0.4 : 0.8 });
      }),
    ),
  );
  const pins = k.copies(GROUPS[0].n, (b) => void b.tube([[0, 0, -r * 2.4], [0, 0, 0]], r * 0.42, M.rod, { radial: 4, caps: false }));
  const segs = 10;
  const sets = GROUPS.map((g) => dome(k.copies(g.n, (b) => void b.lathe([[r, 0], [r * 0.71, r * 0.704], [0, r]], g.surf, { segs, bevel: 0 })), r));

  // ------------------------------------------------------------------ the two rounds, second by second
  const home = seat(seats - 1) + r + ahead + reach;
  const ends = [seat(most.red - 1) + r + reach, seat(most.dark) - r - reach] as const;
  const aside = ends[0] - reach * 2 - ahead - pitch - 2;
  const lows = [
    [seat(0) - nudge, seat(most.red)],
    [seat(seats - 1) + pitch + nudge, seat(most.rest - 1)],
  ] as const;
  const speed = small ? 205 : COMB;
  const T = [{ from: home, to: ends[0], up: 0.3 }, { from: aside, to: ends[1], up: 0 }].map((p, i) => {
    const sweep = lasting(Math.abs(p.to - p.from), speed, SOFT);
    const push = lasting(Math.abs(lows[i]![1] - lows[i]![0]), speed * PUSH, SOFT);
    return { ...p, sweep, push, close: 0, go: 0, low: 0, catch: 0, open: 0, down: 0, away: 0, leave: 0, end: 0 };
  });
  T.forEach((q, i) => {
    if (i) q.up = T[0]!.down + 1.3;
    q.close = q.up + WAVE + RISE;
    q.go = q.close + 0.4;
    q.low = q.go + 0.7;
    q.catch = Math.max(q.go + q.sweep, q.low + q.push);
    q.open = q.catch + 0.4;
    q.down = q.open + 0.5;
    // the comb steps out of the way as soon as the balls beside it are down
    q.away = q.down + 0.7;
    q.leave = lasting(Math.abs((i ? home : aside) - q.to), speed * 0.6, SOFT);
    q.end = q.away + q.leave;
  });
  const [one, two] = T as [(typeof T)[0], (typeof T)[0]];
  const whole = two.end + 0.6;
  const combAt = (t: number) => {
    let x = home;
    x += (one.to - home) * glide(t - one.go, one.sweep, SOFT);
    x += (aside - one.to) * glide(t - one.away, one.leave, SOFT);
    x += (two.to - aside) * glide(t - two.go, two.sweep, SOFT);
    return x + (home - two.to) * glide(t - two.away, two.leave, SOFT);
  };

  const measure = caliper(k, bottom - (small ? 9 : 12), bottom - (small ? 9 : 12) + top);
  /** how far the pointer reaches */
  const push = small ? 40 : 60;
  /** the second of the story it has come to, and how fast it goes on */
  let now = 0;
  const pace = new Spring(0, 0, 40);
  /** which way it goes, or for how long it has not */
  let going: 1 | 0 | -1 = 0;
  let still = 0;

  /** How high the balls of a round are held, 0 to 1, and the pins under them. */
  const held = (q: (typeof T)[0], rise: number, sink: number) => ramp(q.up + rise, q.up + rise + RISE, now) - ramp(q.down + sink, q.down + sink + RISE, now);
  const pinned = (q: (typeof T)[0], rise: number, sink: number) =>
    now < q.catch ? ramp(q.up + rise, q.up + rise + RISE, now) - ramp(q.close + SLIDE, q.close + SLIDE + 0.6, now) : ramp(q.catch, q.catch + 0.5, now) - ramp(q.down + sink, q.down + sink + RISE, now);
  const span = fieldW / WAVE;

  function draw(f: Frame, all: boolean): void {
    const x = combAt(now);
    comb.position.x = x;
    pinion.rotation.z = rolling(x, gear, teeth, Math.PI / 2);
    const round = now < two.up ? 0 : 1;
    const q = T[round]!;
    // the wires
    const closed = ramp(q.close, q.close + SLIDE, now) - ramp(q.open, q.open + SLIDE, now);
    const slid = closed * (apart - shut);
    sinking.position.y = -slid;
    rising.position.y = slid;
    for (const e of [0, 1]) cogs.pose(e, e ? cogX : -cogX, midY, barZ, 0, 0, rolling(e ? -slid : slid, cog, teeth, e ? 0 : Math.PI));
    // the pushers: each goes to work in its round, sinks into its slots there, and comes up again at home
    pushers.forEach((p, i) => {
      const c = T[i]!;
      const [from, to] = lows[i]!;
      const back = now > c.catch + 0.35;
      const under = ramp(c.catch, c.catch + 0.35, now) - ramp(c.open, c.open + 0.5, now);
      p.position.set(back ? from : mix(from, to, glide(now - c.low, c.push, SOFT)), 0, under > 0.999 ? -900 : -under * r * 1.6);
    });
    const face = clamp(x, one.to, home);
    const rear = now < two.go ? -1e4 : now < two.go + two.sweep ? x : two.to;
    const g = pushers.map((_, i) => mix(lows[i]![0], lows[i]![1], glide(now - T[i]!.low, T[i]!.push, SOFT)));
    let up = false;
    const lean = small ? 0 : 1;
    lanes.forEach((l, i) => {
      const gap = short[i]!;
      /** puts a ball down where it is now; `up`: how high it is held, 0 to 1 */
      const put = (b: Ball, bx: number, h: number) => {
        b.x = bx;
        // the pointer raises those near it, as long as neither the wires nor the comb are in the way
        const d = f.pointer.over && !all ? Math.hypot(bx - f.pointer.x, l.y - f.pointer.y) / push : 1;
        b.up.to = d < 1 ? r * 1.6 * (1 - d * d) ** 2 : 0;
        if (all) b.up.set(0);
        const room = lean * (1 - closed) * (1 - h) * ramp(0, r * 10, Math.abs(bx - x) - reach - pitch - r);
        sets[b.group]!.at(b.i, bx, l.y, rest + h * lifted + b.up.step(f.dt) * room);
      };
      const prop = (b: Ball, h: number, at: number) => {
        const z = pinned(q, h, at);
        if (z > 0.01) up = true;
        pins.at(b.i, b.x, l.y, z > 0.01 ? deck + 0.4 + z * lifted : -900);
      };
      const { reds, rest: others, whites, darks } = l;
      // `edge`: where the ball would be if it lay in a row with all between it and what pushes them.
      // First round: the comb brings the red ones to the left
      let edge = (now < one.go + one.sweep ? face : one.to) - reach - gap.red - r;
      for (let j = reds.length - 1; j >= 0; j--, edge -= pitch) {
        const b = reds[j]!;
        const bx = pushed(b.from, b.to, edge, ahead);
        const [rise, sink] = [(b.from + fieldW / 2) / span, (seat(most.red) - b.to) / (span * 1.4)];
        put(b, bx, held(one, rise, sink));
        if (!round) prop(b, rise, sink);
      }
      if (!round) {
        edge = g[0]! - gap.red;
        for (const b of others) {
          const bx = pushed(b.from, b.then, edge, nudge);
          put(b, bx, 0);
          edge += pitch;
        }
        return;
      }
      // Second round: it brings the ones with no label to the right, and the others close up
      edge = rear + reach + gap.dark + r;
      for (const b of darks) {
        const bx = pushed(b.then, b.to, edge, ahead);
        const [rise, sink] = [((b.then - seat(most.red)) / span) * 0.9, (b.to - seat(most.dark)) / (span * 1.4)];
        put(b, bx, held(two, rise, sink));
        prop(b, rise, sink);
        edge += pitch;
      }
      edge = g[1]! - gap.rest;
      for (let j = whites.length - 1; j >= 0; j--, edge -= pitch) {
        const b = whites[j]!;
        put(b, pushed(b.then, b.to, edge, nudge), 0);
      }
    });
    pins.shown = up ? GROUPS[round ? 2 : 0].n : 0;
    measure(ramp(whole - OPENING, whole, now), f.dt, all);
    k.say(
      going < 0 && now < whole - 1
        ? 'Mixed again: every entry counts as if it stood on its own.'
        : now < one.close
          ? 'Each ball is one of 1,151 entries on a leaderboard.'
          : now < two.up
            ? '332 entries belong to one family. They all roll to the left.'
            : now < two.down
              ? '187 entries have no family label. They roll to the right.'
              : 'Counted by family, the uncertainty is 1.4 to 2.0 times as large.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  const combTell = k.tell({ x: 0, y: midY, z: spineZ + thick, w: spine * 2 + 4, h: railY - lowY, name: 'Comb', plain: 'Rolls the raised balls over the others to the end where their group lies.', exact: 'Driven by a pinion on the rack along the upper edge' });
  k.tell({ x: 0, y: rackY, z: body + mesh, w: W, h: bar * 2, name: 'Rack', plain: 'The comb climbs along these teeth, one after another.', exact: `Pinion with ${teeth} teeth: one turn moves the comb ${teeth} teeth` });
  for (const e of [-1, 1]) k.tell({ x: (e * (inner + outer)) / 2, y: midY, z: wires, w: outer - inner + barW + 2, h: fieldH, name: 'Wire frames', plain: 'Close under the raised balls and carry them until the comb is done.', exact: 'One pinion between two racks moves both frames, in opposite directions' });
  const found = GROUPS.map((g): Region => ({ x: 0, y: 0, z: rest + r, w: r * 2, h: r * 2, ...g.tell }));
  k.at = (px, py, eye) => {
    const p = pointAt(px, py, rest + r * 0.6, eye);
    const l = lanes[Math.floor((midY + fieldH / 2 - p.y) / groove)];
    if (!l || Math.abs(pointAt(px, py, spineZ, eye).x - comb.position.x) < reach + 2) return null;
    for (const b of [...l.reds, ...l.rest])
      if (Math.abs(b.x - p.x) < pitch / 2) {
        const t = found[b.group]!;
        t.x = b.x;
        t.y = l.y;
        return t;
      }
    return null;
  };

  /** Sorts them or mixes them, whichever comes next; on the way, it turns round. */
  function press(): void {
    const rested = !going;
    going = going > 0 || (rested && now > 0) ? -1 : 1;
    pace.to = going > 0 ? 1 : -BACK;
    // (at either end of the story everything gets going slowly by itself)
    if (rested) pace.set(pace.to);
  }

  return {
    update(f) {
      if (f.calm) {
        now = whole;
        going = still = 0;
        draw(f, true);
        combTell.x = comb.position.x;
        return false;
      }
      if (!going && (still += f.dt) > (now > 0 ? SORTED : MIXED)) press();
      if (going) now = clamp(now + pace.step(f.dt) * f.dt, 0, whole);
      if ((going > 0 && now >= whole) || (going < 0 && now <= 0)) going = still = 0;
      draw(f, false);
      combTell.x = comb.position.x;
      return true;
    },
    press,
  };
}

export default { ...SIZE.l, build } satisfies RigModule;
