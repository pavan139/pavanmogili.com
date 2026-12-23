/**
 * Count Lineages: the 1,151 entries of an LLM leaderboard, sorted by model family.
 *
 * Each ball in the tray is one entry. They lie mixed until the comb goes over them. In front of
 * it balls change places, always within a row, so that every row is a lane of its own. Behind it
 * the 332 entries of the largest family lie on the left, the 187 without a family label on the
 * right, and the 632 of the other 126 families between them. Then the comb goes back and mixes
 * them again.
 *
 * The caliper under the tray measures what that changes. With every entry counted on its own the
 * standard error is 1.0 on its scale. With the families taken into account it is 1.4 to 2.0
 * times as large, and that is how far the caliper opens.
 *
 * The numbers are the ones in sources/readmes/count-lineages.md.
 */
import { gearOutline, rrect, soften, type V2, type V3 } from '../build';
import type { Copies } from '../parts';
import { SIZE, clamp, dice, ease, mix, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { Grain, M, type Surf } from '../surf';

/** The three groups in the order they are sorted into: how many balls, and what is said of them (on a phone, less). */
const GROUPS = [
  { n: 332, name: '332 in one family', short: '332 in one family', surf: M.red },
  { n: 632, name: '632 in 126 other families', short: '632 in 126 others', surf: M.white },
  { n: 187, name: '187 with no family label', short: '187 unlabeled', surf: M.ink },
] as const;
/** The standard error with families, as a multiple of the one without: from, to. */
const ERROR = [1.4, 2.0] as const;

/** Seconds that the comb needs for each group, and how much faster it goes back. */
const SWEEP = [3.7, 1.5, 0.6] as const;
const BACK = 2;
/** Seconds that the balls lie still, mixed and then sorted. */
const MIXED = 0.3;
const SORTED = 3;
/** Seconds that the caliper takes to open or shut, and how long before the comb stops or leaves it begins. */
const OPENING = 0.95;
const AHEAD = 0.4;

/** A ball rises, crosses and comes down. All of it takes this long, and more for every place it crosses. */
const LIFT = 0.24;
const FLIGHT = [0.45, 0.022] as const;
/** How high they cross, in radii: the ball that comes in passes over the one that leaves. */
const LANES = [4.4, 2.2] as const;

const FLOOR: Surf = { c: 0x17181a, r: 0.75, m: 0 };
/** Ground steel for the carriages, and a darker one for the comb, which has to stand out from white balls. */
const SATIN: Surf = { ...M.steelY, c: 0xb4b7bb, r: 0.36 };
const DARK_STEEL: Surf = { ...SATIN, c: 0x8b8e93 };
const KNURL: Surf = { ...M.steel, g: Grain.knurl };
const LINE: Surf = { c: M.inks.dark, r: 0.7, m: 0 };

/** A place in the tray, and the group it belongs to once they are sorted. */
interface Spot {
  x: number;
  y: number;
  row: number;
  group: number;
}

/** One ball going from one place in its row to another. */
interface Flight {
  from: number;
  to: number;
  start: number;
  time: number;
  high: number;
}

interface Ball {
  group: number;
  /** its number in the group */
  i: number;
  /** where it lies while they are mixed */
  x: number;
  y: number;
  flights: Flight[];
  /** how far the pointer has raised it */
  up: number;
}

/**
 * Rows of balls that interlock, the longer ones with `cols` in them. In each corner a screw
 * takes the place of three balls: 25 rows of 47 and 46, or 31 rows of 38 and 37, then hold
 * exactly 1,151. They come in the order they are sorted: from left to right.
 */
function pack(rows: number, cols: number, pitch: number, midY: number): Spot[] {
  const spots: Spot[] = [];
  for (let row = 0; row < rows; row++) {
    const short = row % 2;
    const skip = Math.max(0, 2 - Math.min(row, rows - 1 - row));
    const y = midY + ((rows - 1) / 2 - row) * pitch * Math.sqrt(0.75);
    for (let c = skip; c < cols - short - skip; c++) spots.push({ x: (c + (short - cols + 1) / 2) * pitch, y, row, group: 0 });
  }
  spots.sort((a, b) => a.x - b.x || b.y - a.y);
  let i = 0;
  GROUPS.forEach((g, group) => {
    for (let n = 0; n < g.n; n++) spots[i++]!.group = group;
  });
  return spots;
}

/** Where a ball is along its flight, and how high over its place, `t` seconds after it started. */
const along = (q: Flight, t: number) => mix(q.from, q.to, ramp(LIFT * 0.7, q.time - LIFT * 0.7, t));
const height = (q: Flight, t: number) => q.high * Math.min(ramp(0, LIFT, t), ramp(0, LIFT, q.time - t));

/**
 * Mixes the balls, row by row, and works out how to sort them again: from left to right, every
 * place with a ball of another group gets one of the right group from further along the row,
 * which leaves its own place to the ball that was in the way. They land shortly before the comb
 * arrives, `due` seconds after it left, and set out early enough to cross without touching
 * another ball. Returns the balls, and how long after the first of them the comb can leave.
 */
function plan(spots: readonly Spot[], pitch: number, due: (x: number) => number): { balls: Ball[]; leave: number } {
  const roll = dice(45);
  const count = GROUPS.map(() => 0);
  const balls: Ball[] = [];
  let begin = 0;
  let late = 0;
  const lanes: Spot[][] = [];
  for (const p of spots) (lanes[p.row] ??= []).push(p);
  lanes.forEach((lane, row) => {
    const groups = lane.map((p) => p.group);
    for (let i = groups.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [groups[i], groups[j]] = [groups[j]!, groups[i]!];
    }
    const now = lane.map(({ x, y }, j): Ball => ({ group: groups[j]!, i: count[groups[j]!]!++, x, y, flights: [], up: 0 }));
    balls.push(...now);
    const flown: Flight[] = [];
    // (neighboring rows cross at different heights)
    const [over, under] = LANES.map((l) => ((l + (row % 2)) * pitch) / 2);
    lane.forEach((spot, i) => {
      const out = now[i]!;
      if (out.group === spot.group) return;
      const fit = lane.flatMap((p, q) => (q > i && now[q]!.group === spot.group && p.group !== spot.group ? q : []));
      // the nearest that lies where the other ball belongs; or else the farthest, so that one has time to fly again
      const j = fit.find((q) => lane[q]!.group === out.group) ?? fit.at(-1)!;
      const into = now[j]!;
      const near = spot.x;
      const far = lane[j]!.x;
      const time = FLIGHT[0] + (FLIGHT[1] * (far - near)) / pitch;
      const free = Math.max(...[...into.flights, ...out.flights].map(landing));
      const start = Math.max(free, due(near) - time - roll() * 0.3);
      const a: Flight = { from: far, to: near, start, time, high: over! };
      const b: Flight = { from: near, to: far, start, time, high: under! };
      // if another ball is in the way: a little sooner, and only if there is no room, later
      let step = -0.03;
      while (flown.some((q) => touch(a, q, pitch * 0.92) || touch(b, q, pitch * 0.92))) {
        if (a.start + step < free) step = 0.03;
        a.start = b.start = a.start + step;
      }
      into.flights.push(a);
      out.flights.push(b);
      flown.push(a, b);
      begin = Math.min(begin, a.start);
      late = Math.max(late, landing(a) - due(near));
      now[i] = into;
      now[j] = out;
    });
  });
  // the first of them sets out at second 0
  for (const b of balls) for (const q of b.flights) q.start -= begin;
  return { balls, leave: late - begin };
}
const landing = (q: Flight) => q.start + q.time;
/** Whether two balls of a row come closer than this while both are in the air. */
function touch(a: Flight, b: Flight, d: number): boolean {
  const end = Math.min(landing(a), landing(b));
  for (let t = Math.max(a.start, b.start); t < end; t += 0.02) {
    const x = along(a, t - a.start) - along(b, t - b.start);
    const z = height(a, t - a.start) - height(b, t - b.start);
    if (x * x + z * z < d * d) return true;
  }
  return false;
}

/** Passes through these points, [second, place], starting and stopping gently and never turning back. */
function glide(p: readonly V2[]): (t: number) => number {
  const slope = p.map(([t, x], i) => {
    const a = p[i - 1];
    const b = p[i + 1];
    if (!a || !b) return 0;
    const u = (x - a[1]) / (t - a[0]);
    const v = (b[1] - x) / (b[0] - t);
    return (2 * u * v) / (u + v);
  });
  return (t) => {
    let i = 0;
    while (i < p.length - 2 && t > p[i + 1]![0]) i++;
    const h = p[i + 1]![0] - p[i]![0];
    const k = clamp((t - p[i]![0]) / h);
    return mix(p[i]![1], p[i + 1]![1], k * k * (3 - 2 * k)) + h * k * (1 - k) * ((1 - k) * slope[i]! - k * slope[i + 1]!);
  };
}

/** Keeps the half of each ball that faces the viewer: the rest is never seen, and there are many. */
function halve(balls: Copies): Copies {
  const at = balls.geometry.getAttribute('position');
  const all = balls.geometry.getIndex()!;
  const tip = at.getZ(at.count - 1) - 0.01;
  const keep: number[] = [];
  for (let i = 0; i < all.count; i += 3) {
    const t = [all.getX(i), all.getX(i + 1), all.getX(i + 2)];
    const z = t.map((v) => at.getZ(v));
    // (a triangle with two corners at the tip has no area)
    if (z.every((v) => v > -0.01) && z.filter((v) => v > tip).length < 2) keep.push(...t);
  }
  balls.geometry.setIndex(keep);
  return balls;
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
  const y = top - (small ? 40 : 58);
  const beamH = small ? 26 : 36;
  const back = deck + (small ? 4 : 6);
  const face = back + (small ? 7 : 10);
  const left = -k.w / 2 + (small ? 9 : 16);
  const right = k.w / 2 - (small ? 7 : 12);
  /** the jaws: how wide, how far down and how far up */
  const jaw = small ? 27 : 50;
  const low = small ? -60 : -76;
  const high = small ? 32 : 47;
  /** the carriages: how wide with the lip, and how far the lip reaches over the scale */
  const wide = small ? [58, 40] as const : [116, 66] as const;
  const lip = small ? 6 : 10;
  const tall = beamH + (small ? 10 : 16);
  const front = face + (small ? 14 : 18);
  /** where 1.0 is on the beam, and px from there to 2.0 */
  const one = left + jaw + wide[0];
  const unit = right - (small ? 11 : 18) - wide[1] - one;
  const at = (v: number) => one + (v - 1) * unit;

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

  s.label('Standard error', small ? 13 : 15, { at: [small ? 2 : 24, y - (small ? 37 : 46), deck], ink: 'light' });
  const than = small ? ['compared with counting', 'every entry on its own'] : ['compared with counting every entry on its own'];
  than.forEach((line, i) => s.label(line, small ? 11.5 : 13, { at: [small ? 2 : 24, y - (small ? 52 + i * 15 : 65), deck], ink: 'light', weight: 500 }));

  /** A carriage to the left (-1) or to the right (1) of the window. */
  const carriage = (d: 1 | -1, w: number) => {
    const mid = (d * (lip + w)) / 2;
    return k.part((b) => {
      // the lip lies flat on the scale, so that its edge can be read from any side
      b.box(lip + 4, beamH - 1, 1.6, M.steelY, { at: [d * (lip / 2 + 2), 0, face + 1.1], bevel: 0.7 });
      const window = rrect(small ? 27 : 40, small ? 17 : 22, 1.5);
      b.prism(rrect(w - lip, tall, small ? 3 : 4), front - face - 0.6, SATIN, { at: [mid, 0, face + 0.6], bevel: 1.6, holes: [window] });
      for (const e of [-1, 1]) b.box(w - lip, (tall - beamH) / 2 - 0.5, face - deck, M.black, { at: [mid, (e * (tall + beamH + 1)) / 4, (face + deck + 2) / 2], bevel: 0.6 });
      if (d < 0) b.prism(blade(1), face - back, SATIN, { at: [-w, 0, back + 0.6], bevel: small ? 1.2 : 2 });
      // a locking screw on top
      b.cyl(small ? 4 : 6, small ? 6 : 9, KNURL, { at: [mid, tall / 2 - 0.5, (face + front) / 2 - 2], rot: [-Math.PI / 2, 0, 0], bevel: 0.8 });
    });
  };
  const lower = carriage(-1, wide[0]);
  const upper = carriage(1, wide[1]);
  const counters = new Flips(k, 2, { w: small ? 25 : 37.5, h: small ? 15.5 : 20, px: small ? 11.5 : 15, time: 0.4 });
  // the roller that a thumb turns runs along the lower edge of the beam
  const rr = small ? 8 : 13;
  const roller = k.part((b) => {
    b.prism(gearOutline(32, rr), small ? 6 : 9, M.steel, { bevel: 0.4 });
    b.cyl(rr * 0.62, small ? 7 : 10.5, M.turned, { segs: 20 });
  });
  // (shut, the tape is hidden under the lips)
  const band = k.part((b) => void b.box(4, tape, 1, M.red, { bevel: 0.3 }));

  let apart = false;
  const count = () => ERROR.forEach((v, i) => counters.show(i, (apart ? v : 1).toFixed(1)));
  count();
  counters.step(0, true);
  return (open, dt, all) => {
    const a = at(mix(1, ERROR[0], open));
    const b = at(mix(1, ERROR[1], open));
    lower.position.set(a, y, 0);
    upper.position.set(b, y, 0);
    counters.at(0, a - (lip + wide[0]) / 2, y, front - (small ? 9.5 : 12.5));
    counters.at(1, b + (lip + wide[1]) / 2, y, front - (small ? 9.5 : 12.5));
    if (apart !== open > 0.6) {
      apart = !apart;
      count();
    }
    counters.step(dt, all);
    roller.position.set(a - lip - (small ? 13 : 22), y - beamH / 2 - rr, deck + 1);
    roller.rotation.z = a / rr;
    band.position.set((a + b) / 2, tapeY, face + 0.6);
    band.stretch(0, Math.max(0, b - a - 4));
  };
}

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const W = k.w;

  // ------------------------------------------------------------------ where things go
  const rows = small ? 31 : 25;
  const cols = small ? 38 : 47;
  /** the ends of the tray, over which the comb waits */
  const dock = small ? 19 : 32;
  const pitch = (W - dock * 2) / cols;
  const r = pitch * 0.495;
  const fieldW = cols * pitch;
  const fieldH = ((rows - 1) * Math.sqrt(0.75) + 1) * pitch;
  // from the top down: the rack, the pinion that runs in it, a rail, the balls, a rail, print
  const top = k.h / 2;
  const teeth = 12;
  const gear = small ? 6 : 9;
  const module = (2 * gear) / teeth;
  const bar = small ? 5 : 8;
  const rackY = top - bar - module;
  const gearY = rackY - gear;
  const rod = small ? 2.6 : 4;
  const lip = small ? 3 : 4.5;
  const railY = gearY - gear - module - rod - 1;
  const midY = railY - rod - 1 - lip - fieldH / 2;
  const lowY = 2 * midY - railY;
  const bottom = lowY - rod - (small ? 18 : 23);
  /** heights: of the floor, of the body round it, and of the balls */
  const deck = 8;
  const body = small ? 11 : 13;
  const rest = deck + r;
  const tops = rest + r;
  const railZ = body + (small ? 1.5 : 2.5) + rod;

  const spots = pack(rows, cols, pitch, midY);
  /** where each group ends */
  const ends = GROUPS.map((_, i) => Math.max(...spots.filter((p) => p.group === i).map((p) => p.x)) + pitch / 2);

  // ------------------------------------------------------------------ the tray
  const tub = rrect(fieldW + lip * 2 - 1, fieldH + lip * 2 - 1, pitch * 1.4, 0, midY - (top + bottom) / 2);
  s.prism(rrect(W, top - bottom, 5), body, M.graphite, { at: [0, (top + bottom) / 2, 0], bevel: 1.2, holes: [tub] });
  s.slab(fieldW + lip, fieldH + lip, deck, FLOOR, { at: [0, midY, 0], bevel: 0.1 });
  const rim = rrect(fieldW + lip * 2, fieldH + lip * 2, pitch * 1.4 + lip);
  s.prism(rim, r * 1.6, M.steel, { at: [0, midY, deck], bevel: 1.2, holes: [rrect(fieldW, fieldH, pitch * 1.4)] });
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const x = i * (fieldW / 2 - pitch * 0.94);
      const y = midY + j * (fieldH / 2 - pitch * 0.77);
      s.cyl(pitch * 0.7, r * 1.1, M.black, { at: [x, y, deck], segs: 24 });
      s.screw(x, y, deck + r * 1.1, pitch * 0.62, M.steel);
    }
  // the names stand under the places where the groups will lie
  const under = [-fieldW / 2 + 1, ends[0]! + 2, fieldW / 2];
  GROUPS.forEach((g, i) => {
    const at: V3 = [under[i]!, bottom + (small ? 6 : 8), body];
    s.label(small ? g.short : g.name, small ? 11 : 12.5, { at, ink: 'light', weight: 500, align: i < 2 ? 'left' : 'right' });
  });

  // two round rails on ribs, and a rack along the upper edge
  for (const y of [railY, lowY]) {
    s.box(W - 6, rod * 1.2, railZ - body, M.black, { at: [0, y, (railZ + body) / 2], bevel: 0.4 });
    s.rod([-W / 2 + 5, y, railZ], [W / 2 - 5, y, railZ], rod, M.rod, { segs: 14 });
  }
  const tooth = (2 * Math.PI * gear) / teeth;
  const mesh = small ? 5 : 8;
  const n = Math.floor(W / 2 / tooth - 0.6);
  const rack: V2[] = [[W / 2 - 2, top - 1.5], [-W / 2 + 2, top - 1.5], [-W / 2 + 2, rackY + module]];
  for (let i = -n; i <= n; i++) {
    const x = i * tooth;
    rack.push([x - tooth * 0.36, rackY + module], [x - tooth * 0.12, rackY - module * 0.86], [x + tooth * 0.12, rackY - module * 0.86], [x + tooth * 0.36, rackY + module]);
  }
  rack.push([W / 2 - 2, rackY + module]);
  s.prism(rack, mesh, M.steel, { at: [0, 0, body], bevel: 0, crease: 10 });

  // ------------------------------------------------------------------ the comb
  /** half its spine, and from the middle of that to the tips of its teeth */
  const half = small ? 3.6 : 5.5;
  const reach = small ? 11.5 : 20;
  const spineZ = tops + (small ? 1.6 : 2.4);
  const comb = k.part((b) => {
    const wide = small ? 17 : 27;
    const over = small ? 5 : 8;
    b.box(half * 2, railY - lowY + over * 2, small ? 7 : 10, DARK_STEEL, { at: [0, midY, spineZ + (small ? 3.5 : 5)], bevel: 1.4 });
    for (const y of [railY, lowY]) {
      b.box(wide, over * 2, spineZ + 1 - railZ + rod * 0.6, M.black, { at: [wide / 2 - half - 1, y, (spineZ + 1 + railZ - rod * 0.6) / 2], bevel: 1 });
      b.screw(0, y, spineZ + (small ? 7 : 10), small ? 2.2 : 3.4);
    }
    for (let i = 1; i < 6; i++) b.screw(0, mix(railY, lowY, i / 6), spineZ + (small ? 7 : 10), small ? 1.5 : 2.2);
    // the arm that carries the pinion
    b.box(small ? 6 : 9, gearY - railY + (small ? 4 : 6), 2.4, M.black, { at: [wide / 2 - half + 1, (gearY + railY) / 2 + 2, body + 1.8], bevel: 0.6 });
    // one tooth in the groove between each two rows, pointing forward and down
    const drop = spineZ + 2 - tops + r * 0.2;
    const out = reach - half + 1;
    const w = small ? 1.1 : 1.8;
    const len = Math.hypot(drop, out);
    for (let i = 0; i + 1 < rows; i++)
      b.prism([[0, -w], [len, -w * 0.3], [len, w * 0.3], [0, w]], w * 1.5, M.steel, {
        at: [half - 1, midY + (rows / 2 - 1 - i) * pitch * Math.sqrt(0.75), spineZ + 2],
        rot: [0, Math.atan2(drop, out), 0],
        bevel: 0.4,
      });
  });
  const pinionX = (small ? 17 : 27) / 2 - half + 1;
  const pinion = k.part(
    (b) => {
      b.gear({ teeth, r: gear, t: mesh - 3.4, hub: gear * 0.5, bore: gear * 0.2 }, M.steel, { bevel: 0.3 });
      b.screw(0, 0, mesh - 2.4, gear * 0.34);
    },
    { at: [pinionX, gearY, body + 3.2] },
    comb,
  );

  // ------------------------------------------------------------------ the balls, and the way of the comb
  const way: V2[] = [[0, -fieldW / 2 - reach]];
  SWEEP.forEach((sec, i) => way.push([way[i]![0] + sec, i < 2 ? ends[i]! - reach : fieldW / 2 + half + 2]));
  const combAt = glide(way);
  const sweep = way[3]![0];
  /** how many seconds after it left the tips of the comb get to this place */
  const reached = (x: number): number => {
    let a = 0;
    let b = sweep;
    for (let i = 0; i < 16; i++) {
      const m = (a + b) / 2;
      if (combAt(m) + reach < x) a = m;
      else b = m;
    }
    return a;
  };
  const { balls, leave } = plan(spots, pitch, (x) => reached(x - r - 4));
  const whole = leave + sweep;
  const sets = GROUPS.map((g) => halve(k.copies(g.n, (b) => void b.ball(r, g.surf, { segs: 12 }))));

  const measure = caliper(k, bottom - (small ? 9 : 12), bottom - (small ? 9 : 12) + top);
  /** how far the pointer reaches */
  const push = small ? 40 : 60;
  /** how far they are sorted, in seconds of the sweep; its speed; which way it goes, or for how long it has not */
  let now = 0;
  let speed = 0;
  let going: 1 | 0 | -1 = 0;
  let still = 0;
  /** how far the caliper is open, 0 to 1 */
  let open = 0;

  function draw(f: Frame, all: boolean): void {
    comb.position.x = combAt(now - leave);
    pinion.rotation.z = (comb.position.x + pinionX) / gear + Math.PI / teeth;
    for (const b of balls) {
      let x = b.x;
      let z = rest;
      for (const q of b.flights) {
        const t = now - q.start;
        if (t <= 0) break;
        x = t < q.time ? along(q, t) : q.to;
        z = rest + (t < q.time ? height(q, t) : 0);
      }
      // the pointer raises those near it, but not into the comb
      const d = f.pointer.over ? Math.hypot(x - f.pointer.x, b.y - f.pointer.y) / push : 1;
      const room = clamp((Math.abs(x - comb.position.x) - reach - r) / (r * 4));
      b.up = all ? 0 : ease(b.up, d < 1 ? r * 3 * room * (1 - d * d) ** 2 : 0, 11, f.dt);
      sets[b.group]!.at(b.i, x, b.y, z + b.up);
    }
    // it opens as the comb arrives, and shuts before the balls are mixed again
    const sorted = going >= 0 && now > whole - AHEAD && still < SORTED - AHEAD;
    open = clamp(open + (all ? 1 : f.dt / OPENING) * (sorted ? 1 : -1));
    measure(ramp(0, 1, open), f.dt, all);
  }

  return {
    update(f) {
      if (f.calm) {
        now = whole;
        going = speed = still = 0;
        draw(f, true);
        return false;
      }
      if (!going && (still += f.dt) > (now > 0 ? SORTED : MIXED)) going = now > 0 ? -1 : 1;
      speed = ease(speed, going > 0 ? 1 : going * BACK, 7, f.dt);
      now = clamp(now + speed * f.dt, 0, whole);
      if ((going > 0 && now >= whole) || (going < 0 && now <= 0)) going = speed = still = 0;
      draw(f, false);
      return true;
    },
    /** Sorts them or mixes them, whichever comes next; on the way, it turns round. */
    press() {
      going = going > 0 || (!going && now > 0) ? -1 : 1;
    },
  };
}

export default { ...SIZE.l, build } satisfies RigModule;
