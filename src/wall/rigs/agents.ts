/**
 * Capability tokens: two pin tumbler locks, cut open, and one key.
 *
 * The key is a token that was signed for one resource, note a, and for two uses. Three things
 * have to agree before a bolt draws back, and each of them is a part of the machine:
 *
 *  - The cuts of the key lift the pins of the lock it is pushed into. In the lock it was cut
 *    for, every pair of pins parts at the shear line, and the plug can turn.
 *  - The register has a tab for each request number. The tab of a used number stands up and
 *    stops the beam, and only the beam takes the pawls out of the gears.
 *  - The counter shows how many uses are left.
 *
 * What drives what: two motors turn two screws all the time, one against the other. The cross slide
 * has a nut on each, which spins along with its screw until a brake holds it. So the slide can take
 * hold softly of the one that carries it up, or of the one that carries it down. A motor on it turns
 * the screw that takes the key into a lock, by a belt. The motor behind the key turns it, the plug
 * turns a crown wheel, that a gear, and the gear draws the bolt. The nose of the bolt is a slope:
 * springs push the note up along it, and it draws the note down again. A cam holds up the beam,
 * which sinks by its own weight, as far as the tab under its foot lets it.
 *
 * No outcome is written down here. The pins stand on the profile of the key, and a request opens
 * its lock if the pins, the counter and the register let it (see `judge`). The five requests in
 * PLAY are the life of one token. A click on a lock sends a new request to it, and a click on a
 * tab sends that number again.
 */
import type { Builder, V2, V3 } from '../build';
import { LYING, motor } from '../machine';
import { Cam, rackOutline, screwTurn, TAU } from '../mechanics';
import { SIZE, clamp, ease, type Frame, glide, type Kit, lasting, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M, type Surf } from '../surf';

/** How deep the key is cut under each pin, from the bow to the tip, in steps. */
const KEY = [2, 0, 3, 1, 4] as const;
/** The locks, each with the key it was pinned for. */
const LOCKS = [
  { name: 'note a', cuts: KEY },
  { name: 'note b', cuts: [2, 3, 3, 0, 4] },
] as const;
const PINS = KEY.length;
const DEEPEST = 4;

/** How often a token may be used, and the request numbers the register has tabs for. */
const USES = 2;
const NUMBERS = 7;

/** A request: its number, and the lock it asks for. */
interface Ask {
  no: number;
  lock: number;
}
/** A use, a replay of it, a different resource, the last use, and one use too many. */
const PLAY: readonly Ask[] = [
  { no: 1, lock: 0 },
  { no: 1, lock: 0 },
  { no: 2, lock: 1 },
  { no: 3, lock: 0 },
  { no: 4, lock: 0 },
];
type Verdict = 'open' | 'misfit' | 'spent' | 'replay';

/**
 * Seconds: the key slides out of a lock or into one, the beam comes down as far as it takes, and the
 * plug turns (or leans on what holds it). Each step sets off while the one before it comes to rest.
 */
const SLIDE = 2.1;
const PRESS = 0.6;
const TURN = 0.95;
const LEAN = 0.5;
/** seconds from the outcome until the plug turns back, or until the key leaves a lock that did not open */
const OPENED = 1.3;
const REFUSED = 2;
/** seconds the sign and what stopped the key still speak of the last request when the next one has begun */
const LINGER = 1.3;
/** seconds until the cross slide holds fast to a screw, and until it has let go of it */
const SOFT = 0.5;
/** by this much of the turn the bolt has let go of the note */
const FREE = 0.55;

/** How far the plug turns, and how far it gets when something holds it. */
const OPEN = 0.8;
const SLACK = 0.045;

/** Sizes that the wide and the narrow layout choose; everything else follows from them. */
interface Look {
  /** the size of details: screws, brackets, clearances */
  u: number;
  /** left face of the locks, and the middle of each plug */
  mouth: number;
  axis: readonly [number, number];
  /** middle of the first pin behind that face, and of the next ones; length of the plug and of the blade */
  first: number;
  pitch: number;
  long: number;
  blade: number;
  /** radius of the plug and of a pin */
  R: number;
  r: number;
  /** heights over the middle of the plug: the uncut key, its lower edge, and one step of a cut */
  blank: number;
  floor: number;
  step: number;
  /** where the tip of a pin rests without a key, and the top of its chamber */
  rest: number;
  roof: number;
  /** walls of the housing above the chambers and below the plug */
  cap: number;
  sole: number;
  /** z of the cut, which runs through the middle of every pin */
  cut: number;
  /** half the size of the bow, and the type on it */
  bow: number;
  px: number;
  /** half the distance between the rods the key rides on */
  rail: number;
  /** the two screws of the cross slide: the way of one turn, and how far they carry it in a second */
  lift: { lead: number; speed: number };
  /** the two signs, what happens and the uses left: middle, size, type */
  sign: { x: number; y: readonly [number, number]; w: number; h: number; px: number };
  /** the register: a tab, the top of one that is down, how far it stands up, and its strip */
  tab: { w: number; h: number; pitch: number; top: number; rise: number; px: number; strip: number };
  /** the crown wheel on the plug, and the gear it turns */
  crown: { r: number; teeth: number };
  gear: { r: number; teeth: number };
  /** a note: its middle, from the face of the lock and the middle of the plug */
  card: { x: number; y: number; w: number; h: number; px: number };
}

const WIDE: Look = {
  u: 1, mouth: 8, axis: [68, -172], first: 26, pitch: 33, long: 184, blade: 180, R: 46, r: 10,
  blank: 16, floor: -31, step: 7.5, rest: -18, roof: 150, cap: 14, sole: 14, cut: 62, bow: 35, px: 16, rail: 49, lift: { lead: 52, speed: 170 },
  sign: { x: -149, y: [203, 170], w: 268, h: 27, px: 15 },
  tab: { w: 29, h: 50, pitch: 33, top: -44, rise: 15, px: 16, strip: 27 },
  crown: { r: 27, teeth: 18 }, gear: { r: 24, teeth: 16 },
  card: { x: 246, y: 106, w: 96, h: 84, px: 17 },
};
const NARROW: Look = {
  u: 0.6, mouth: 2, axis: [43, -115], first: 13.5, pitch: 19.5, long: 106, blade: 100, R: 30, r: 6,
  blank: 10, floor: -20, step: 4.7, rest: -11.5, roof: 100, cap: 10, sole: 9, cut: 40, bow: 22.5, px: 11, rail: 30, lift: { lead: 36, speed: 118 },
  sign: { x: -89, y: [137, 108], w: 150, h: 25, px: 12 },
  tab: { w: 16.2, h: 34, pitch: 18.8, top: -23, rise: 9, px: 12, strip: 17 },
  crown: { r: 16, teeth: 18 }, gear: { r: 14.2, teeth: 16 },
  card: { x: 142, y: 65, w: 60, h: 51, px: 12 },
};

/** The beam pushes the release aside with a wedge that is this much wider for every px it is higher. */
const WEDGE = 12 / 26;
/** The way of one turn of the other two screws: the one of the key, and that of the foot. */
const LEAD = { along: 50, foot: 34 } as const;
/** A corner made round: 0 up to x = 0, and x from there on. */
const soft = (x: number, round: number): number => (x > round ? x : x < -round ? 0 : (x + round) ** 2 / (4 * round));

/** A solid that has the same outline all along x. The outline is given as [distance behind the cut, height]. */
function along(b: Builder, outline: readonly V2[], x: number, length: number, s: Surf): void {
  b.prism(outline, length, s, { at: [x, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 0, back: true });
}

function build(k: Kit): Rig {
  const d = k.small ? NARROW : WIDE;
  const { u, R, r, mouth, axis, crown, gear, card, tab } = d;
  const s = k.still;
  const W = k.w;
  const pinX = (i: number) => d.first + i * d.pitch;
  const root = (cut: number) => d.blank - cut * d.step;

  // ------------------------------------------------------------------ the key and the pins, as numbers
  /** The upper edge of a key, x px in front of its shoulder: cuts with 45 degree flanks, and a slope at the tip. */
  function edge(cuts: readonly number[], x: number): number {
    if (x < 0 || x > d.blade) return -1e3;
    let y = Math.min(d.blank, d.rest - 4 * u + (d.blade - x));
    for (let i = 0; i < PINS; i++) y = Math.min(y, root(cuts[i]!) + Math.max(0, Math.abs(x - pinX(i)) - r * 0.4));
    return y;
  }
  /** How high the tip of pin i stands while the shoulder of the key is `out` px short of the lock. */
  function lift(i: number, out: number): number {
    let y = d.rest;
    for (let q = -4; q <= 4; q++) {
      const dx = (q / 4) * r;
      y = Math.max(y, edge(KEY, pinX(i) + out + dx) - Math.max(0, Math.abs(dx) - r * 0.32));
    }
    return y;
  }
  /** A key pin ends at the shear line when it stands in the cut it was made for; its driver makes up the difference. */
  const own = (l: number, i: number) => R - root(LOCKS[l]!.cuts[i]!);
  const pair = R - root(0) + (R - root(DEEPEST));
  /** With the key all the way in: is pin i of this lock off the shear line? */
  const off = (l: number, i: number) => Math.abs(lift(i, 0) + own(l, i) - R) > 0.5;
  /** where the shoulder of the key waits, in front of the lock */
  const home = d.blade + 6 * u;
  /**
   * How high the pins ride while the key slides, px by px. They are too heavy to follow every flank:
   * each is carried at the average height of the edge around it, and the closer the key gets to its
   * place, the less of the edge that is, until the pin stands in its cut.
   */
  const rides = KEY.map((_, i) => {
    const wide = Math.round(d.pitch * 0.3);
    const sharp = Array.from({ length: Math.ceil(home) + wide + 2 }, (_, n) => lift(i, n));
    return Float32Array.from({ length: Math.ceil(home) + 2 }, (_, n) => {
      const w = Math.min(n, wide);
      let sum = 0;
      for (let q = -w; q <= w; q++) sum += sharp[n + q]!;
      return sum / (w * 2 + 1);
    });
  });
  const ride = (i: number, out: number) => {
    // (not `floor`: a key that is home can be a rounding error below 0)
    const n = Math.trunc(out);
    return mix(rides[i]![n]!, rides[i]![n + 1]!, out - n);
  };

  // ------------------------------------------------------------------ the plate
  const top = d.roof + d.cap;
  const base = 8 * u;
  const high = axis[0] + top;
  const low = axis[1] - R - d.sole;
  /** the middle of the gap between the locks */
  const between = (axis[0] - R - d.sole + axis[1] + top) / 2;
  plate(s, 0, (high + low) / 2, W, high - low + 8 * u, { t: base, screws: false });
  // (the other two corners are taken by other parts, and in the narrow layout all four are)
  if (!k.small) for (const d of [-1, 1]) s.screw(d * (W / 2 - 9), (high + low) / 2 - d * ((high - low) / 2 + 4 * u - 9), base, 3.2, M.steel);

  // ------------------------------------------------------------------ the housings, and what is fixed to them
  const gap = 1.2 * u;
  const w = r + 1.2 * u;
  const gearX = mouth + d.long + 12 * u + gear.r;
  const gearZ = d.cut + crown.r;
  const boltY = gear.r + 12.5 * u;
  const holdX = gearX + gear.r + 10 * u;
  const strapX = holdX + 18 * u;
  const eyeX = strapX + 14 * u;
  const cardZ = 62 * u;
  const guideZ = 56 * u;
  for (const y of axis) {
    s.in({ at: [mouth, y, d.cut] }, (b) => {
      const deep = d.cut - base;
      // the chambers are open down to the shear line; behind them the block is black
      const comb: V2[] = [[0, top], [0, R + gap]];
      for (let i = 0; i < PINS; i++) comb.push([pinX(i) - w, R + gap], [pinX(i) - w, d.roof], [pinX(i) + w, d.roof], [pinX(i) + w, R + gap]);
      comb.push([d.long, R + gap], [d.long, top]);
      b.prism(comb, w, M.steel, { at: [0, 0, -w], bevel: 1.1 * u });
      b.box(d.long, top - R - gap, deep - w, M.black, { at: [d.long / 2, (top + R + gap) / 2, -(deep + w) / 2], bevel: 0.6 });
      b.box(d.long, d.sole - gap, deep, M.steel, { at: [d.long / 2, -R - (d.sole + gap) / 2, -deep / 2], bevel: 1.1 * u });
      // the bore the plug turns in
      const bore: V2[] = [[deep, -R - gap], [deep, R + gap]];
      for (let q = 0; q <= 16; q++) {
        const a = Math.PI / 2 - (q / 16) * Math.PI;
        bore.push([(R + gap) * Math.cos(a), (R + gap) * Math.sin(a)]);
      }
      along(b, bore, 0, d.long, M.black);
      for (let i = 0; i < PINS; i++) b.cyl(r * 0.86, 5 * u, M.turned, { at: [pinX(i), top, -r - 2 * u], rot: [-Math.PI / 2, 0, 0], segs: 18 });
      // the shear line: a wire in front of the pins
      const z = r + 2.4 * u;
      b.rod([-5 * u, R + gap / 2, z], [d.long + 5 * u, R + gap / 2, z], 0.8 * u, M.rod, { segs: 6 });
      for (const x of [-3.5 * u, d.long + 3.5 * u]) b.cyl(2.2 * u, deep + z + 2 * u, M.steel, { at: [x, R + gap / 2, -deep], segs: 10 });
    });
    // the axle of the gear, and the strap that guides the bolt
    s.cyl(4.6 * u, gearZ + 8 * u - base, M.rod, { at: [gearX, y, base], segs: 14 });
    s.screw(gearX, y, gearZ + 8 * u, 6 * u, M.steel);
    const front = gearZ + 13 * u;
    for (const e of [-1, 1]) s.box(8 * u, 7 * u, front - base, M.black, { at: [strapX, y + boltY + e * 11 * u, (front + base) / 2], bevel: u });
    s.box(8 * u, 29 * u, 4 * u, M.steel, { at: [strapX, y + boltY, front], bevel: u });
    // the rods the note slides on
    for (const e of [-1, 1]) {
      const x = mouth + card.x + e * card.w * 0.4;
      // (the upper ends stay behind the note however high it is)
      const ends = [y + card.y - card.h / 2 - 7 * u, y + card.y + card.h / 2 - 14 * u] as const;
      s.rod([x, ends[0], guideZ], [x, ends[1], guideZ], 2.4 * u, M.rod);
      for (const at of ends) s.box(9 * u, 7 * u, 60 * u - base, M.black, { at: [x, at, (60 * u + base) / 2], bevel: u });
    }
  }

  // ------------------------------------------------------------------ the plugs, each with a crown wheel on its end
  const plugs = k.copies(2, (b) => {
    const back: V2[] = [];
    const a0 = Math.acos(w / R);
    for (let q = 0; q <= 20; q++) back.push([R * Math.cos(a0 - (q / 10) * a0), R * Math.sin(a0 - (q / 10) * a0)]);
    along(b, back, 0, d.long, M.black);
    // in front of that, the slot for the key, and the holes for the pins over it
    b.box(d.long, d.floor - u + R, w, M.graphite, { at: [d.long / 2, (d.floor - u - R) / 2, -w / 2], bevel: 0.9 * u });
    const roof = d.blank + 2 * u;
    for (let i = 0; i <= PINS; i++) {
      const x0 = i ? pinX(i - 1) + w : 0;
      const x1 = i < PINS ? pinX(i) - w : d.long;
      b.box(x1 - x0, R - roof, w, M.graphite, { at: [(x0 + x1) / 2, (R + roof) / 2, -w / 2], bevel: 0.9 * u });
    }
    b.cyl(crown.r + 4 * u, 9 * u, M.turned, { at: [d.long, 0, 0], rot: [0, Math.PI / 2, 0], back: true });
    const tooth = (Math.PI * 2 * crown.r) / crown.teeth;
    for (let q = 0; q < crown.teeth; q++) {
      const a = (q / crown.teeth) * Math.PI * 2;
      b.box(7 * u, 8 * u, tooth * 0.48, M.steel, { at: [d.long + 12 * u, crown.r * Math.sin(a), crown.r * Math.cos(a)], rot: [Math.PI / 2 - a, 0, 0], bevel: 0.7 * u });
    }
  });

  // ------------------------------------------------------------------ pins and springs
  // all are made at one length, and each is stretched to its own
  const LEN = 40 * u;
  const COIL = 60 * u;
  const upright = { at: [0, -LEN / 2, 0] as [number, number, number], rot: [-Math.PI / 2, 0, 0] as [number, number, number], segs: 18, bevel: 0.8 * u };
  const keyPins = k.copies(2 * PINS, (b) => void b.lathe([[0, 0], [r * 0.32, 0], [r, r * 0.68], [r, LEN], [0, LEN]], M.brass, upright));
  const drivers = k.copies(2 * PINS, (b) => void b.lathe([[0, 0], [r, 0], [r, LEN], [r * 0.6, LEN], [r * 0.6, LEN + 5 * u], [0, LEN + 5 * u]], M.rod, upright));
  // (the last four push the notes up)
  const springs = k.copies(2 * PINS + 4, (b) => void b.helix(r * 0.78, 1.5 * u, COIL, 7, M.rod, { step: 13, radial: 5 }));

  // ------------------------------------------------------------------ gears, bolts and notes
  const gears = k.copies(2, (b) => void b.gear({ ...gear, t: 10 * u, hub: 8.5 * u, bore: 4.6 * u, spokes: 5, spokeWidth: 2.4 * u, rim: 4 * u }, M.steel));
  const bolts = k.copies(2, (b) => {
    // x = 0 is the place over the axle of the gear
    const end = eyeX + 12.5 * u - gearX;
    b.prism([[-12 * u, -6.5 * u], [end - 13 * u, -6.5 * u], [end, 5.5 * u], [end, 6.5 * u], [-12 * u, 6.5 * u]], 16 * u, M.steel, { at: [0, 0, -8 * u], bevel: 1.2 * u, back: true });
    // its rack hangs down to the gear: their pitch lines touch, and a tooth stands over the axle
    b.prism(rackOutline(-46 * u, 12 * u, (2 * gear.r) / gear.teeth, 8 * u), 14 * u, M.steel, { at: [0, gear.r - boltY, -7 * u], rot: [0, 0, Math.PI], bevel: 0.5 * u, back: true });
  });
  const notes = k.copies(2, (b) => {
    b.slab(card.w, card.h, 3 * u, M.paper, { r: 3 * u, bevel: 0.6 * u });
    for (let q = 0; q < 4; q++) b.box(card.w * (q === 3 ? 0.42 : 0.78), 2 * u, 0.5, M.gray, { at: [q === 3 ? -card.w * 0.18 : 0, card.h * 0.1 - q * 11 * u, 3 * u + 0.1], bevel: 0 });
    for (const e of [-1, 1]) b.cyl(5.5 * u, card.h - 6 * u, M.black, { at: [e * card.w * 0.4, 3 * u - card.h / 2, guideZ - cardZ], rot: [-Math.PI / 2, 0, 0], segs: 14 });
    // the eye that the bolt goes through, on a stem
    const x = eyeX - mouth - card.x;
    const y = boltY - card.y;
    const z = gearZ - cardZ + 11 * u;
    const foot = -card.h / 2 + 4 * u;
    b.box(12 * u, foot - y - 8 * u, 5 * u, M.steel, { at: [x, (y + 8 * u + foot) / 2, 5 * u], bevel: u });
    // (its lower bar lies against the bolt from below)
    for (const e of [-9, 13]) b.box(5 * u, 5 * u, z, M.steel, { at: [x, y + e * u, 2.5 * u + z / 2], bevel: u });
    b.box(9 * u, 27 * u, 4 * u, M.steel, { at: [x, y + 2 * u, z + 2.5 * u], bevel: u });
  });
  const names = LOCKS.map((lock) => k.print(lock.name, card.px, 700));
  const nameInk = k.prints(2);

  // ------------------------------------------------------------------ the keys
  const bowEnd = -9 * u - d.bow * 2;
  /** A key with its shoulder at 0 and its blade along x. The bow says what it is good for: `mid` is the middle of what is seen of it. */
  function cutKey(b: Builder, cuts: readonly number[], name: string, bow: Surf, mid: number): void {
    const t = 10 * u;
    const line: V2[] = [];
    let last = NaN;
    for (let x = d.blade; x > 0; x -= 0.5) {
      const slope = edge(cuts, x - 0.5) - edge(cuts, x);
      if (Math.abs(slope - last) > 1e-3) line.push([x, edge(cuts, x)]);
      last = slope;
    }
    line.push([-2 * u, edge(cuts, 0)]);
    b.prism([[-2 * u, d.floor], [d.blade - 8 * u, d.floor], ...line], t, M.steel, { at: [0, 0, -t / 2], bevel: 0.9 * u, back: true });
    b.box(d.blade - 26 * u, 2.4 * u, 0.5, { ...M.black, r: 0.6 }, { at: [d.blade / 2 - 13 * u, d.floor + 8 * u, t / 2 + 0.1], bevel: 0 });
    b.box(9 * u, d.blank - d.floor + 8 * u, 18 * u, M.turned, { at: [-5.5 * u, (d.blank + d.floor) / 2, 0], bevel: 1.5 * u });
    b.slab(d.bow * 2, d.bow * 2, 14 * u, bow, { at: [-9 * u - d.bow, 0, -7 * u], r: d.bow * 0.62, bevel: 2.4 * u, back: true });
    b.label(name, d.px, { at: [mid, d.px * 0.18, 7 * u], align: 'center', ink: 'light', weight: 700 });
    b.label(`${USES} uses`, Math.max(11, d.px * 0.8), { at: [mid, -d.px * 1.02, 7 * u], align: 'center', ink: 'light', weight: 500 });
  }
  // the token for the other note hangs on the plate: nobody was given it
  s.in({ at: [mouth - d.blade - 26 * u, axis[1] + 8 * u, base + 9 * u] }, (b) => {
    cutKey(b, LOCKS[1].cuts, LOCKS[1].name, M.black, -9 * u - d.bow);
    b.screw(-9 * u - d.bow, d.bow - 9 * u, 7 * u, 4.6 * u, M.steel);
    for (const i of [1, 4]) b.cyl(3 * u, 18 * u, M.steel, { at: [pinX(i), d.floor - 3.4 * u, -9 * u], segs: 12 });
  });
  const key = k.part((b) => {
    // (the jaws cover the end of its bow)
    cutKey(b, KEY, LOCKS[0].name, M.red, -4.5 * u - d.bow);
    // the jaws that hold it, on the shaft that turns it
    for (const z of [-1, 1]) b.box(14 * u, 22 * u, 4 * u, M.black, { at: [bowEnd + 2 * u, 0, z * 9.2 * u], bevel: u });
    b.box(7 * u, 22 * u, 22 * u, M.black, { at: [bowEnd - 5 * u, 0, 0], bevel: u });
    b.screw(bowEnd + 2.5 * u, 0, 11.2 * u, 4 * u, M.steel);
    b.cyl(5 * u, 7 * u, M.rod, { at: [bowEnd - 13 * u, 0, 0], rot: [0, Math.PI / 2, 0], segs: 18 });
  });

  // ------------------------------------------------------------------ the cross slide that carries the key
  const railZ = 48 * u;
  const posts = [-W / 2 + 9 * u, mouth - 13 * u] as const;
  const postZ = 24 * u;
  const postTop = axis[0] + d.rail + 20 * u;
  const postLow = low + 8 * u;
  for (const x of posts)
    for (const y of [postLow, postTop]) {
      s.box(15 * u, 9 * u, 24 * u, M.black, { at: [x, y, base + 12 * u], bevel: 1.2 * u });
      s.cyl(6.4 * u, 11 * u, M.brass, { at: [x, y + 5.5 * u, postZ], rot: [Math.PI / 2, 0, 0], segs: 18, bevel: 0.5 * u, back: true });
    }
  // (the one between the sign and the lock is a short one)
  posts.forEach((x, i) => s.in({ at: [x, postTop + 6 * u, postZ - 9 * u], rot: [0, 0, -Math.PI / 2] }, (b) => motor(b, 18 * u, (i ? 16 : 21) * u)));
  const tall = postTop - postLow;
  const lifts = k.copies(2, (b) => void b.thread(4.6 * u, d.lift.lead, tall, M.steel, { at: [0, -tall / 2, 0], rot: [-Math.PI / 2, 0, 0], segs: 10 }));
  /** the pulley on the screw that moves the key, and the smaller one of its motor, which is in a case */
  const feed = { x: posts[0] + 9 * u, y: 25 * u, r: 16.5 * u, high: 70 * u, small: 8 * u };
  const slide = k.part((b) => {
    for (const y of [-d.rail, d.rail]) {
      b.rod([posts[0], y, railZ], [posts[1], y, railZ], 3.6 * u, M.rod);
      for (const x of posts) b.box(14 * u, 17 * u, 40 * u, M.black, { at: [x, y, 36 * u], bevel: 1.4 * u });
      // the nuts on the two screws
      for (const x of posts) for (const e of [-1, 1]) b.cyl(6.6 * u, 3 * u, M.brass, { at: [x, y + e * 8.4 * u + 1.5 * u, postZ], rot: [Math.PI / 2, 0, 0], segs: 16, bevel: 0.4 * u, back: true });
    }
    // what the screw of the key runs in, its motor, and the belt between them
    b.box(14 * u, d.rail * 2, 6 * u, M.black, { at: [posts[0], 0, railZ - 3 * u], bevel: u });
    b.box(10 * u, 24 * u, 9 * u, M.black, { at: [posts[1], feed.y + 7 * u, railZ], bevel: u });
    b.box(14 * u, 34 * u, 28 * u, M.black, { at: [feed.x, feed.high + 1.5 * u, railZ], bevel: 1.4 * u });
    b.in({ at: [feed.x + 5 * u, feed.high, railZ - 9 * u], rot: [0, Math.PI, 0] }, (q) => q.in({ at: [0, 0, -18 * u] }, (m) => motor(m, 18 * u, 34 * u)));
    // (it leaves both pulleys at the angle a)
    const a = Math.asin((feed.r - feed.small) / (feed.high - feed.y));
    const belt: V3[] = [];
    for (let i = 0; i <= 18; i++) {
      const way = a - (i / 18) * (Math.PI + 2 * a);
      belt.push([feed.x, feed.y + (feed.r + 0.5 * u) * Math.sin(way), railZ + (feed.r + 0.5 * u) * Math.cos(way)]);
    }
    const inside = (e: number): V3 => [feed.x, feed.high + feed.small * Math.sin(a), railZ + e * feed.small * Math.cos(a)];
    b.tube([inside(1), ...belt, inside(-1)], 1.7 * u, M.rubber, { radial: 7 });
  });
  const run = posts[1] - feed.x;
  const feedScrew = k.part((b) => {
    // (with a groove for the belt)
    b.lathe([[0, -3.4 * u], [feed.r + 1.6 * u, -3.4 * u], [feed.r + 1.6 * u, -1.6 * u], [feed.r - 1.2 * u, 0], [feed.r + 1.6 * u, 1.6 * u], [feed.r + 1.6 * u, 3.4 * u], [7 * u, 3.4 * u], [7 * u, 6 * u], [0, 6 * u]], M.brass, { rot: LYING, bevel: 0.4 * u, segs: 32 });
    // (three holes: with more of them it would seem to run backward when it is at its fastest)
    for (let q = 0; q < 3; q++) b.cyl(3.3 * u, 0.4 * u, M.black, { at: [3.3 * u, 12.2 * u * Math.cos((q / 3) * TAU), 12.2 * u * Math.sin((q / 3) * TAU)], rot: LYING, segs: 16, bevel: 0 });
    b.thread(3.4 * u, LEAD.along * u, run, M.steel, { rot: LYING, segs: 10 });
  }, { at: [feed.x, feed.y, railZ] }, slide);
  const carriage = k.part((b) => {
    const x = bowEnd - 18 * u;
    b.box(17 * u, d.rail * 2 + 20 * u, 14 * u, M.black, { at: [x, 0, railZ + 2 * u], bevel: 1.6 * u });
    for (const y of [-d.rail, d.rail]) b.cyl(7.2 * u, 20 * u, M.brass, { at: [x - 10 * u, y, railZ], rot: LYING, segs: 18, bevel: 0.6 * u, back: true });
    b.cyl(7 * u, 20 * u, M.brass, { at: [x - 10 * u, feed.y, railZ], rot: LYING, segs: 6, bevel: 0.6 * u, back: true });
    // the motor that turns the key
    b.in({ at: [x + 9 * u, 0, d.cut - 16 * u] }, (q) => motor(q, 32 * u, 20 * u));
  });

  // ------------------------------------------------------------------ the register: a tab for each number, and the beam over them
  const tabX = (n: number) => -W / 2 + 45 * u + (n - 0.5) * tab.pitch;
  const midX = tabX((NUMBERS + 1) / 2);
  const span = NUMBERS * tab.pitch;
  const stripY = tab.top - tab.h - 6 * u + tab.strip / 2;
  const beamY = tab.top + 35 * u;
  /** the way of the beam. A tab that stands up leaves it almost none. */
  const drop = tab.rise + u;
  s.box(span + 8 * u, tab.strip, 4 * u, M.steel, { at: [midX, stripY, 27 * u], bevel: 1.2 * u });
  s.label('Used requests', Math.max(11, 12.5 * u), { at: [tabX(1) - tab.w / 2 + u, stripY - Math.max(11, 12.5 * u) * 0.35, 29 * u] });
  for (let n = 0; n <= NUMBERS; n++) s.box(3 * u, tab.h - 6 * u, 14 * u, M.black, { at: [tabX(n + 0.5), tab.top - tab.h / 2 - 8 * u, base + 7 * u], bevel: 0.8 * u });
  for (const e of [-1, 1]) s.box(5 * u, tab.strip, 18 * u, M.black, { at: [midX + e * (span / 2 + 1.5 * u), stripY, base + 9 * u], bevel: u });
  const tabs = k.copies(NUMBERS, (b) => void b.box(tab.w, tab.h, 8 * u, M.white, { bevel: 1.4 * u }));
  const digits = Array.from({ length: NUMBERS }, (_, i) => k.print(String(i + 1), tab.px, 700));
  const digitInk = k.prints(NUMBERS);

  // the beam slides on two short rods; its foot goes to the number that is asked for
  const beamGuides = [midX - span * 0.36, midX + span * 0.36] as const;
  for (const x of beamGuides) {
    s.rod([x, beamY + 14 * u, 14 * u], [x, tab.top + 4 * u, 14 * u], 2.2 * u, M.rod);
    s.box(9 * u, 6 * u, 10 * u, M.black, { at: [x, beamY + 14 * u, base + 5 * u], bevel: u });
  }
  const wedgeX = midX + span / 2 + 4 * u;
  /** the screw on the beam that takes the foot to a number, and the cam that holds the beam up */
  const footZ = 35 * u;
  const lifter = new Cam((part) => drop * (0.5 - 0.5 * Math.cos(part * TAU)), 7 * u, 4 * u);
  const camY = beamY - lifter.base - lifter.roller - drop;
  s.cyl(9 * u, 1.4 * u, M.brass, { at: [midX, camY, base], segs: 24 });
  const beam = k.part((b) => {
    b.box(span + 8 * u, 11 * u, 9 * u, M.steel, { at: [midX, 0, 26 * u], bevel: 1.3 * u });
    for (const x of beamGuides) b.box(9 * u, 11 * u, 12 * u, M.black, { at: [x, 0, 16 * u], bevel: u });
    b.prism([[-6, 14], [-6, -12], [1, -12], [13, 14]].map(([x, y]) => [x! * u, y! * u] as V2), 10 * u, M.steel, { at: [wedgeX, 0, 12 * u], bevel: u });
    b.cyl(lifter.roller, 5 * u, M.brass, { at: [midX, 0, 9 * u], segs: 16, bevel: 0.5 * u, back: true });
    b.cyl(2 * u, 12 * u, M.rod, { at: [midX, 0, 12 * u], segs: 10 });
    // what the screw of the foot runs in, and its motor
    for (const e of [-1, 1]) b.box(5 * u, 9 * u, 9 * u, M.black, { at: [midX + e * (span / 2 + 1.5 * u), 0, footZ - 1.5 * u], bevel: 0.8 * u });
    b.in({ at: [midX - span / 2 - 1.5 * u, 0, footZ - 7 * u] }, (q) => motor(q, 14 * u, 18 * u));
  });
  const camWheel = k.part((b) => {
    b.prism(lifter.outline(48), 4.4 * u, M.steel, { bevel: 0.7 * u });
    b.cyl(3.4 * u, 7 * u, M.turned, { segs: 16 });
  }, { at: [midX, camY, 9.4 * u] });
  const footScrew = k.part((b) => void b.thread(2.4 * u, LEAD.foot * u, span, M.steel, { at: [-span / 2, 0, 0], rot: LYING, segs: 8 }), { at: [midX, 0, footZ] }, beam);
  const foot = k.part((b) => {
    b.box(tab.w - 8 * u, 13 * u, 9 * u, M.black, { at: [0, 0, footZ - u], bevel: 1.4 * u });
    b.cyl(3.6 * u, tab.w - 5 * u, M.brass, { at: [(5 * u - tab.w) / 2, 0, footZ], rot: LYING, segs: 14, bevel: 0.4 * u, back: true });
    b.box(tab.w - 12 * u, 19 * u, 4 * u, M.black, { at: [0, -5 * u, 32.6 * u], bevel: 0.8 * u });
    b.box(tab.w - 12 * u, 9 * u, 15 * u, M.steel, { at: [0, -11.5 * u, 22 * u], bevel: 1.2 * u });
  });

  // ------------------------------------------------------------------ the release: one bar that holds both gears
  const release = k.part((b) => {
    // a roller on the wedge, a rod between the locks, and a pawl in each gear
    const roll = 5 * u;
    const y = beamY - 5 * u;
    const x = wedgeX + u + (roll * Math.hypot(12, 26) + 7 * u * 12) / 26;
    b.cyl(roll, 11 * u, M.turned, { at: [x, y, 11 * u], segs: 18 });
    b.box(6 * u, between - y + 6 * u, 6 * u, M.steel, { at: [x, (between + y) / 2, 12 * u], bevel: u });
    b.rod([x, between, 12.4 * u], [holdX, between, 12.4 * u], 3 * u, M.rod);
    b.box(9 * u, axis[0] - axis[1] + 13 * u, 7 * u, M.steelY, { at: [holdX, (axis[0] + axis[1]) / 2, 13 * u], bevel: 1.2 * u });
    for (const at of axis) {
      b.box(9 * u, 13 * u, gearZ - 6 * u, M.steel, { at: [holdX, at, (gearZ + 16 * u) / 2], bevel: 1.2 * u });
      b.prism([[-2, -4.6], [-6.4, -2.1], [-11, -1], [-11, 1], [-6.4, 2.1], [-2, 4.6]].map(([px, py]) => [px! * u, py! * u] as V2), 8 * u, M.steel, { at: [holdX, at, gearZ - 4 * u], bevel: 0.6 * u });
    }
  });

  // ------------------------------------------------------------------ the signs: what happens, and the uses that are left
  const { sign } = d;
  const signZ = base + sign.h / 2 + 2 * u;
  // (with less lacquer than other white parts: the counter has to stay red when it is painted)
  const signs = new Flips(k, 2, { w: sign.w, h: sign.h, px: sign.px, surf: { ...M.white, k: 0.3 } });
  sign.y.forEach((y, i) => {
    signs.at(i, sign.x, y, signZ);
    s.rod([sign.x - sign.w / 2 - 4 * u, y, signZ], [sign.x + sign.w / 2 + 4 * u, y, signZ], 3 * u, M.rod);
    for (const e of [-1, 1]) s.box(4 * u, sign.h * 0.6, signZ + 5 * u - base, M.black, { at: [sign.x + e * (sign.w / 2 + 4 * u), y, (signZ + 5 * u + base) / 2], bevel: u });
  });

  // ------------------------------------------------------------------ requests
  /** the numbers that were used, and the uses that are left */
  const used = new Set<number>();
  let left = USES;
  let step = 0;
  /** the request, and the one before it: the key is still in that lock when a request begins */
  let ask: Ask = PLAY[0]!;
  let last = ask;
  let verdict: Verdict = 'open';
  let was: Verdict = 'open';
  /** seconds since the request began */
  let clock = 0;
  let told = false;
  /** whether the line under the instrument says what this request asks for */
  let asked = true;
  /** what a click asked for. Number 0 is the next one that is free. */
  let queued: Ask | null = null;
  /** The last click again, and the seconds since then: what was clicked gives a little at once. */
  const tapped = { no: 0, lock: 0, ago: 9 };
  const gives = (after: number) => tapped.ago > after && tapped.ago < after + 0.3;
  /** when each step of this request sets off */
  const at = { ride: 0, push: 0, press: 0, turn: 0, told: 0, rest: 0, drop: 0, next: 0 };
  /** seconds the cross slide takes to the other lock */
  const RIDE = lasting(axis[0] - axis[1], d.lift.speed, SOFT);

  /** What the machine makes of a request: first the pins, then the counter, then the register. */
  function judge(q: Ask): Verdict {
    for (let i = 0; i < PINS; i++) if (off(q.lock, i)) return 'misfit';
    if (left < 1) return 'spent';
    return used.has(q.no) ? 'replay' : 'open';
  }
  const outcome = (): string =>
    ({
      open: `Request ${ask.no} opened ${LOCKS[ask.lock]!.name}`,
      misfit: k.small ? `Wrong key for ${LOCKS[ask.lock]!.name}` : `This key does not fit ${LOCKS[ask.lock]!.name}`,
      spent: k.small ? 'The key is used up' : 'This key has no uses left',
      replay: k.small ? `Number ${ask.no} was used` : `Request ${ask.no} was already used`,
    })[verdict];
  const showLeft = () => void signs.show(1, `${left} ${left === 1 ? 'use' : 'uses'} left`);

  function begin(q: Ask, tap = false): void {
    // (another try at the same lock follows too soon for a line of its own)
    asked = tap || !used.size || q.lock !== ask.lock;
    last = ask;
    was = verdict;
    ask = q;
    verdict = judge(q);
    clock = 0;
    told = false;
    const open = verdict === 'open';
    // (the tip of the blade is clear of the lock before the key is quite out)
    at.ride = SLIDE - 0.25;
    at.push = ask.lock === last.lock ? SLIDE - 0.5 : at.ride + RIDE - 0.25;
    at.press = at.push + SLIDE - 0.5;
    at.turn = at.press + (open ? PRESS : 0.1);
    at.told = at.turn + (open ? TURN * FREE : LEAN);
    at.rest = at.told + (open ? TURN * (1 - FREE) + 0.1 : 0.9);
    // (the plug has turned back before the key leaves)
    at.drop = at.told + (open ? OPENED : REFUSED);
    at.next = open ? at.drop + TURN : at.drop;
    signs.show(0, `Request ${q.no} for ${LOCKS[q.lock]!.name}`, LINGER);
    showLeft();
  }
  /** A new token: all of its uses are left, and every number is free. */
  function renew(): void {
    used.clear();
    left = USES;
  }
  /** The next request: the one a click asked for, or the next one of PLAY. */
  function follow(): void {
    if (verdict === 'open') used.add(ask.no);
    if (queued) {
      const no = queued.no || Math.max(ask.no, ...used) + 1;
      if (no > NUMBERS) renew();
      begin({ no: no > NUMBERS ? 1 : no, lock: queued.lock }, true);
      queued = null;
      // when the clicks stop, the story begins again
      step = PLAY.length - 1;
      return;
    }
    step = (step + 1) % PLAY.length;
    if (step === 0) renew();
    begin(PLAY[step]!);
  }

  // ------------------------------------------------------------------ moving it
  let row = axis[0] as number;
  let out = home;
  let turn = 0;
  let footX = tabX(ask.no);
  /** how far the two screws have carried since they were at 0 */
  let ran = 0;
  const press = new Spring(0, 0, 70);
  const tabUp = digits.map(() => new Spring(0));
  // what the pointer does: it draws a tab out, tries a note, and pushes a pin up as a pick would
  const tabOut = digits.map(() => new Spring(0));
  const tried = LOCKS.map(() => new Spring(0));
  const picked = Array.from({ length: 2 * PINS }, () => new Spring(0));
  /** how red a pin, a tab or the counter is that stops the key */
  const pinHot = new Float32Array(2 * PINS);
  const tabHot = new Float32Array(NUMBERS);
  let leftHot = 0;

  function advance(dt: number, all: boolean): void {
    clock += dt;
    tapped.ago = all ? 9 : tapped.ago + dt;
    // a click cuts the rest short, but the outcome is always seen
    if (queued && clock > at.rest) clock = Math.max(clock, at.drop);
    ran = (ran + d.lift.speed * dt) % d.lift.lead;
    // (once a brake holds its nut the slide goes as fast as the thread does)
    row = mix(axis[last.lock]!, axis[ask.lock]!, glide(clock - at.ride, RIDE, SOFT));
    out = home * (ramp(0, SLIDE, clock) - ramp(at.push, at.push + SLIDE, clock));
    footX = mix(tabX(last.no), tabX(ask.no), ramp(0.35, Math.min(2.9, 0.8 + 0.42 * Math.abs(ask.no - last.no)), clock));
    // the beam comes down for a key that fits and has uses left, and stops on a tab that stands up
    const way = verdict === 'open' ? drop : verdict === 'replay' ? drop - tab.rise : 0;
    press.to = clock > at.press && clock < at.next - 0.3 ? way : 0;
    if (verdict === 'open') {
      turn = OPEN * (ramp(at.turn, at.turn + TURN, clock) - ramp(at.drop, at.next, clock));
    } else {
      turn = SLACK * (ramp(at.turn, at.told, clock) - ramp(at.rest - LEAN, at.rest, clock));
    }

    if (clock >= at.told && !told) {
      told = true;
      signs.show(0, outcome());
      if (verdict === 'open') left--;
      showLeft();
    }
    const shown = told && clock < at.drop;
    // (what stopped the last request is still marked while the key slides out; the pins move then)
    const lingers = clock < LINGER;
    const heat = (now: number, on: boolean) => (all ? Number(on) : ease(now, on ? 1 : 0, 4, dt));
    for (let j = 0; j < 2 * PINS; j++) pinHot[j] = heat(pinHot[j]!, shown && Math.floor(j / PINS) === ask.lock && off(ask.lock, j % PINS));
    for (let n = 1; n <= NUMBERS; n++) {
      tabHot[n - 1] = heat(tabHot[n - 1]!, (shown && verdict === 'replay' && n === ask.no) || (lingers && was === 'replay' && n === last.no));
      tabUp[n - 1]!.to = (used.has(n) ? tab.rise : 0) - (tapped.no === n && gives(0) ? d.step : 0);
    }
    leftHot = heat(leftHot, (shown && verdict === 'spent') || (lingers && was === 'spent' && !left));
    if (clock > at.next) follow();
  }

  function draw(f: Frame, all: boolean): void {
    const p = f.pointer;
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(f.dt));
    slide.position.set(0, row, 0);
    // the left one carries up, the right one down
    lifts.pose(0, posts[0], (postTop + postLow) / 2, postZ, 0, screwTurn(ran, d.lift.lead), 0).pose(1, posts[1], (postTop + postLow) / 2, postZ, 0, screwTurn(-ran, d.lift.lead), 0);
    feedScrew.rotation.x = screwTurn(-out, LEAD.along * u);
    carriage.position.set(mouth - out, row, 0);
    key.position.set(mouth - out, row, d.cut);
    key.rotation.x = turn;
    held.x = mouth - out + d.blade / 2 - d.bow - 4 * u;
    held.y = row;
    speak();
    for (let l = 0; l < 2; l++) {
      const y = axis[l]!;
      const inside = Math.abs(row - y) < 1;
      const phi = inside && out < 1 ? turn : 0;
      // (nothing is picked in a plug that is about to turn)
      const held = inside && verdict === 'open' && clock > at.press;
      const c = Math.cos(phi);
      const n = Math.sin(phi);
      plugs.pose(l, mouth, y, d.cut, phi, 0, 0);
      gears.pose(l, gearX, y, gearZ - 5 * u, 0, 0, Math.PI / gear.teeth + (phi * crown.r) / gear.r);
      const drawn = phi * crown.r;
      bolts.at(l, gearX - drawn, y + boltY, gearZ);
      for (let i = 0; i < PINS; i++) {
        const j = l * PINS + i;
        const x = mouth + pinX(i);
        const v = picked[j]!;
        const near = p.over && Math.abs(p.x - x) < d.pitch / 2 && p.y > y - R && p.y < y + top;
        // (a click on a lock runs through its pins)
        const wave = !tapped.no && tapped.lock === l && gives(i * 0.07);
        v.to = (near || wave) && !held ? d.step : 0;
        const tip = (inside ? ride(i, out) : d.rest) + to(v);
        // the key pin turns with the plug; the driver stays above the shear line
        const len = own(l, i);
        const mid = tip + len / 2;
        keyPins.pose(j, x, y + mid * c, d.cut + mid * n, phi, 0, 0).stretch(j, 0, len - LEN);
        drivers.at(j, x, y + tip + (len + pair) / 2, d.cut).stretch(j, 0, pair - len - LEN);
        const head = tip + pair;
        springs.aim(j, x, y + head, d.cut, x, y + head + (d.roof - head) / COIL, d.cut);
        // of a pair that is off the line, the pin that crosses it is marked
        const high = tip + len > R;
        keyPins.tint(j, HUE.red, high ? pinHot[j]! : 0);
        drivers.tint(j, HUE.red, high ? 0 : pinHot[j]!);
      }
      // a note that is locked has only the play of its bolt
      const near = p.over && Math.abs(p.x - mouth - card.x) < card.w / 2 && Math.abs(p.y - y - card.y) < card.h / 2;
      const free = soft(drawn - 2 * u, 1.6 * u) - soft(drawn - 15 * u, 1.6 * u);
      tried[l]!.to = near && !drawn ? 1.2 * u : 0;
      const up = free + to(tried[l]!);
      for (const e of [0, 1]) {
        const at = mouth + card.x + (e * 2 - 1) * card.w * 0.4;
        const foot = y + card.y - card.h / 2 - 4 * u;
        springs.aim(2 * PINS + l * 2 + e, at, foot, guideZ, at, foot + (4 * u + up) / COIL, guideZ, 0.62);
      }
      const name = names[l]!;
      notes.at(l, mouth + card.x, y + card.y + up, cardZ);
      nameInk.print(l, name, card.px, mouth + card.x - card.w * 0.39 + (name.w * card.px) / 2, y + card.y + card.h * 0.3 + up, cardZ + 3.3 * u);
    }
    const down = to(press);
    beam.position.y = beamY - down;
    // the cam stands under its roller as high as the beam does
    camWheel.rotation.z = Math.acos(clamp(1 - (2 * down) / drop, -1, 1)) - Math.PI / 2;
    footScrew.rotation.x = screwTurn(footX - midX, LEAD.foot * u);
    foot.position.set(footX, beamY - down, 0);
    release.position.x = down * WEDGE;
    for (let i = 0; i < NUMBERS; i++) {
      const x = tabX(i + 1);
      const up = to(tabUp[i]!);
      const near = p.over && Math.abs(p.x - x) < tab.pitch / 2 && p.y < tab.top + up && p.y > tab.top - tab.h;
      tabOut[i]!.to = near ? 2 * u : 0;
      const z = 19 * u + to(tabOut[i]!);
      tabs.at(i, x, tab.top - tab.h / 2 + up, z).tint(i, HUE.red, tabHot[i]!);
      digitInk.print(i, digits[i]!, tab.px, x, tab.top - 13 * u + up, z + 4 * u + 0.3);
    }
    signs.paint(1, HUE.red, leftHot).step(f.dt, all);
  }

  // ------------------------------------------------------------------ what the parts are, for whoever points at them
  k.tell({ x: posts[0], y: (postTop + postLow) / 2, z: postZ, w: 22 * u, h: tall, name: 'The screws', plain: 'Two of them turn all the time, one against the other. The slide holds on to one to ride up or down.', exact: 'Lead screws, and nuts that spin along until a brake holds them' });
  const held = k.tell({ x: 0, y: 0, z: d.cut, w: d.blade + d.bow * 2 + 9 * u, h: d.bow * 2, name: 'The key', plain: 'A signed permission: good for one note, and for two uses.', exact: 'A capability token: resource, scope, quota, signature' });
  LOCKS.forEach(({ name }, l) => {
    const y = axis[l]!;
    k.tell({ x: mouth + d.long / 2, y: y + (R + d.roof) / 2, z: d.cut, w: d.long, h: d.roof - R, name: `Lock of ${name}`, plain: 'It opens only if all five pairs of pins part along one line.', exact: 'Checked on every call: does the token name this resource?' });
    k.tell({ x: mouth + card.x, y: y + card.y, z: cardZ, w: card.w, h: card.h, name: name.replace('n', 'N'), plain: 'What the lock protects. It rises when its bolt is drawn.', exact: 'The resource a tool call wants to read or change' });
  });
  k.tell({ x: midX, y: (tab.top + stripY) / 2, z: 23 * u, w: span, h: tab.top + tab.rise - stripY + tab.strip, name: 'Used requests', plain: 'The tab of a used number stays up, so that number never works again.', exact: 'Replay protection: each request carries a one-time nonce' });
  k.tell({ x: midX, y: beamY, z: 26 * u, w: span, h: 20 * u, name: 'The release beam', plain: 'It has to sink before the lock can turn. A raised tab holds it up.', exact: 'Key fits AND uses left AND number is new' });
  k.tell({ x: sign.x, y: sign.y[1], z: signZ + sign.h / 2, w: sign.w, h: sign.h, name: 'Uses left', plain: 'Each opening takes one use away. At zero the key is worthless.', exact: 'A quota kept by the server, not by the agent' });
  k.tell({ x: mouth - home + 60 * u, y: axis[1], z: base + 14 * u, w: d.blade + d.bow * 2, h: d.bow * 2, name: 'Another key', plain: 'The key for note b. This agent was never given it.', exact: 'Least privilege: only the rights the task needs' });

  /** The line under the instrument: what came of a request, and before that, where it matters, what it asks for. */
  function speak(): void {
    const asks = asked && !told && clock > LINGER;
    const { no, lock } = told || asks ? ask : last;
    const v = told ? verdict : was;
    k.say(
      asks ? (used.has(no) ? `Request ${no} is sent a second time.` : `Request ${no} asks for ${LOCKS[lock]!.name}.`)
      : v === 'misfit' ? 'The pins do not line up: this key is for another note.'
      : v === 'spent' ? 'The key fits, but both of its uses are gone.'
      : v === 'replay' ? `Number ${no} was used before, and its raised tab blocks the lock.`
      : 'The right key, a use left and a new number open the lock.',
    );
  }

  // (the key is out of the lock at first, and sets off at once)
  begin(ask);
  clock = at.push;
  let first = true;
  let settled = false;
  return {
    update(f) {
      if (!f.calm) {
        settled = false;
        advance(f.dt, first);
        draw(f, first);
        first = false;
        return true;
      }
      // the outcome at once: at first, the key turned in the lock it was cut for
      if (settled && !queued) return false;
      if (settled) follow();
      settled = true;
      clock = at.rest;
      advance(0, true);
      draw(f, true);
      return false;
    },
    press(x, y) {
      const n = Math.round((x - tabX(1)) / tab.pitch) + 1;
      if (n >= 1 && n <= NUMBERS && y < beamY && y > stripY - tab.strip / 2) queued = { no: n, lock: 0 };
      else queued = { no: 0, lock: y < (x > mouth ? between : stripY) ? 1 : 0 };
      Object.assign(tapped, queued, { ago: 0 });
    },
  };
}

export default { ...SIZE.m, pace: 2, begin: 0.5, reach: [307, 96], build } satisfies RigModule;
