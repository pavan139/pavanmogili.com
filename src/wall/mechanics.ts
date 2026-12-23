/**
 * How machines work: the outlines of parts that run in each other, and where each of them is when
 * another one has moved. Nothing here draws (machine.ts does). The instruments take their motion
 * from these, so teeth stay in mesh, rods keep their length, and a roller stays on its cam.
 *
 * Angles are radians, counterclockwise as the viewer sees them; `toward` is the direction from one
 * axis to the other. Tested in tests/mechanics.test.mjs.
 */
export type V2 = [number, number];

export const TAU = Math.PI * 2;
const { PI, cos, sin, tan, acos, sqrt, max, min, round, hypot } = Math;

// ---------------------------------------------------------------------------------------
// Gears and racks. Two of them run together if they have the same module (the size of a
// tooth) and their pitch circles touch: that is, their axes are r1 + r2 apart.
// ---------------------------------------------------------------------------------------

/** The pitch radius of a gear with this many teeth. One tooth takes PI * module along it. */
export const pitchRadius = (teeth: number, module: number): number => (teeth * module) / 2;

/** the angle at which teeth press on each other */
const PRESS = (20 * PI) / 180;
const involute = (a: number): number => tan(a) - a;

/** Teeth with involute flanks between two radii, the first one at angle 0. `fat`: 1 leaves no play. */
function toothed(teeth: number, r: number, root: number, tip: number, fat: number): V2[] {
  const m = (2 * r) / teeth;
  const base = r * cos(PRESS);
  const half = (rho: number): number => (PI / (2 * teeth)) * fat + involute(PRESS) - involute(acos(min(1, base / max(rho, base))));
  const foot = min(root + m * 0.36, r - m * 0.3);
  const flank = [foot, r - m * 0.1, r + m * 0.45, tip];
  const wide = min(PI / teeth - 0.02 / teeth, half(foot) + (0.3 * m) / root);
  const out: V2[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i * TAU) / teeth;
    const at = (rho: number, d: number) => out.push([rho * cos(a + d), rho * sin(a + d)]);
    at(root, -wide);
    for (const rho of flank) at(rho, -half(rho));
    for (const rho of flank.reverse()) at(rho, half(rho));
    flank.reverse();
    at(root, wide);
  }
  return out;
}

/** The outline of a gear with its pitch circle at `r`. Its first tooth points along x. */
export const gearOutline = (teeth: number, r: number): V2[] => toothed(teeth, r, r - (2.5 * r) / teeth, r + (2 * r) / teeth, 0.95);

/** The hole of a ring gear, for `holes` of a prism. It has a gap where a gear has its first tooth. */
export const ringOutline = (teeth: number, r: number): V2[] => toothed(teeth, r, r - (1.9 * r) / teeth, r + (2.6 * r) / teeth, 1.06);

/** A rack along x with its teeth up: the pitch line is y = 0 and a tooth stands at x = 0. `back` is how far it reaches down. */
export function rackOutline(from: number, to: number, module: number, back: number): V2[] {
  const p = PI * module;
  const wide = (y: number): number => (p / 4) * 0.95 - y * tan(PRESS);
  const low = -1.25 * module;
  const out: V2[] = [[to, -back], [to, low]];
  for (let i = Math.floor((to - wide(low)) / p); i >= Math.ceil((from + wide(low)) / p); i--)
    out.push([i * p + wide(low), low], [i * p + wide(module), module], [i * p - wide(module), module], [i * p - wide(low), low]);
  out.push([from, low], [from, -back]);
  return out;
}

/** The turn of a gear with `mate` teeth that stands `toward` a gear with `teeth` teeth, turned by `turn`. */
export const meshed = (turn: number, teeth: number, mate: number, toward: number): number => toward + PI - PI / mate + ((toward - turn) * teeth) / mate;

/** The same for a gear inside a ring gear (its axis lies `toward` from the ring's): both turn the same way. */
export const meshedInside = (turn: number, teeth: number, mate: number, toward: number): number => toward - ((toward - turn) * teeth) / mate;

/**
 * The turn of a pinion on a rack that has moved by `way`. The rack lies `toward` from the pinion,
 * and `way` counts the way the pinion's rim moves there when it turns counterclockwise.
 */
export const rolling = (way: number, r: number, teeth: number, toward: number): number => toward + way / r + PI / teeth;

/** The turn of a right-hand screw about its own axis when its nut has moved `way` along it. `lead`: the way of one turn. */
export const screwTurn = (way: number, lead: number): number => (-way / lead) * TAU;

/** The turn of a worm wheel after the worm has turned by `turn`: one tooth each time round. */
export const wormWheel = (turn: number, teeth: number, starts = 1): number => (turn * starts) / teeth;

/**
 * A sun gear, planets round it, and a ring that stands still. `ring` has as many teeth as it takes.
 * Put the ring gear up with a turn of `phase`.
 */
export class Planetary {
  readonly sun: number;
  readonly planet: number;
  readonly ring: number;
  readonly phase: number;
  constructor(sun: number, planet: number) {
    this.sun = sun;
    this.planet = planet;
    this.ring = sun + 2 * planet;
    this.phase = (PI * (planet - 1)) / this.ring;
  }
  /** the turn of the arm that carries the planets */
  carrier(sun: number): number {
    return (sun * this.sun) / (this.sun + this.ring);
  }
  /** the turn of a planet whose axis lies `toward` from the middle (`toward` goes round with the arm) */
  turn(sun: number, toward: number): number {
    return meshed(sun, this.sun, this.planet, toward);
  }
}

// ---------------------------------------------------------------------------------------
// Cranks, rods and levers
// ---------------------------------------------------------------------------------------

/** How far out a slide is that a crank of radius `r`, turned by `a`, moves with a rod. `off`: how far the slide's line passes the axis. */
export const slider = (a: number, r: number, rod: number, off = 0): number => r * cos(a) + sqrt(max(0, rod * rod - (r * sin(a) - off) ** 2));

/** Where two bars meet that reach from p and from q. `side`: which way they bend, seen from p to q (1 is left). */
export function joint(p: Readonly<V2>, q: Readonly<V2>, a: number, b: number, side: 1 | -1 = 1): V2 {
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const d = max(1e-6, hypot(dx, dy));
  const k = (d * d + a * a - b * b) / (2 * d);
  const h = side * sqrt(max(0, a * a - k * k));
  return [p[0] + (dx * k - dy * h) / d, p[1] + (dy * k + dx * h) / d];
}

/** The end of a bar that is turned by `a` about p. */
export const tipOf = (p: Readonly<V2>, long: number, a: number): V2 => [p[0] + long * cos(a), p[1] + long * sin(a)];
export const angleTo = (p: Readonly<V2>, q: Readonly<V2>): number => Math.atan2(q[1] - p[1], q[0] - p[0]);

// ---------------------------------------------------------------------------------------
// Cams, indexing wheels and ratchets
// ---------------------------------------------------------------------------------------

/**
 * A cam that lifts a roller. `lift` gives the height for each part of a turn (0 to 1); it has to be
 * smooth and come back to where it began.
 */
export class Cam {
  readonly lift: (part: number) => number;
  readonly base: number;
  readonly roller: number;
  /** `base` is the radius where it does not lift, and `roller` that of the roller */
  constructor(lift: (part: number) => number, base: number, roller: number) {
    this.lift = lift;
    this.base = base;
    this.roller = roller;
  }
  outline(n = 72): V2[] {
    const far = (a: number): number => this.base + this.roller + this.lift((((a / TAU) % 1) + 1) % 1);
    return Array.from({ length: n }, (_, i) => {
      const a = (i / n) * TAU;
      const r = far(a);
      const slope = (far(a + 1e-3) - far(a - 1e-3)) / 2e-3;
      // the roller's middle runs along `far`; the cam is a roller's radius inside of that
      const nx = r * cos(a) + slope * sin(a);
      const ny = r * sin(a) - slope * cos(a);
      const l = hypot(nx, ny);
      return [r * cos(a) - (nx / l) * this.roller, r * sin(a) - (ny / l) * this.roller] as V2;
    });
  }
  /** From the cam's axis to the middle of the roller, which stands `toward` from it, when the cam has turned by `turn`. */
  out(turn: number, toward = PI / 2): number {
    return this.base + this.roller + this.lift(((((toward - turn) / TAU) % 1) + 1) % 1);
  }
}

/**
 * A Geneva wheel: a pin on a driver that keeps turning moves it on by one place, and holds it still
 * the rest of the time. The wheel stands `toward` = 0 from the driver, `apart` away.
 */
export class Geneva {
  readonly places: number;
  readonly apart: number;
  readonly pin: number;
  /** from the driver's axis to the pin, and from the wheel's axis to its rim */
  readonly pinAt: number;
  readonly rim: number;
  constructor(places: number, apart: number, pin: number) {
    this.places = places;
    this.apart = apart;
    this.pin = pin;
    this.pinAt = apart * sin(PI / places);
    this.rim = apart * cos(PI / places);
  }
  /** the radius of the disk on the driver that holds the wheel between two moves */
  get lock(): number {
    return this.pinAt - this.pin * 1.9;
  }
  /** The wheel: slots for the pin, and between them hollows for the locking disk. A slot points along x. */
  outline(): V2[] {
    const { places, apart, pin, rim } = this;
    const slot = pin * 1.08;
    const deep = apart - this.pinAt;
    const hollow = this.lock + 0.4;
    const out: V2[] = [];
    for (let k = 0; k < places; k++) {
      const a = (k * TAU) / places;
      const turn = (x: number, y: number) => out.push([x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)]);
      const mouth = sqrt(rim * rim - slot * slot);
      turn(mouth, -slot);
      for (let i = 0; i <= 6; i++) turn(deep - slot * sin((i / 6) * PI), -slot * cos((i / 6) * PI));
      turn(mouth, slot);
      // (the driver's axis as the wheel sees it at rest)
      const b = a + PI / places;
      const [cx, cy] = [apart * cos(b), apart * sin(b)];
      const reach = acos(min(1, (apart * apart + hollow * hollow - rim * rim) / (2 * apart * hollow)));
      for (let i = 0; i <= 8; i++) {
        const c = b + PI + reach - (2 * reach * i) / 8;
        out.push([cx + hollow * cos(c), cy + hollow * sin(c)]);
      }
    }
    return out;
  }
  /** The turn of the wheel when the driver has turned by `driver` (0: the pin points at the wheel, in the middle of a move). */
  turn(driver: number): number {
    const whole = round(driver / TAU);
    const d = driver - whole * TAU;
    const half = PI / 2 - PI / this.places;
    const part = Math.abs(d) >= half ? (Math.sign(d) * PI) / this.places : Math.atan2(this.pinAt * sin(d), this.apart - this.pinAt * cos(d));
    return PI - (whole * TAU) / this.places - part;
  }
}

/** the share of a ratchet's tooth that is its long slope */
const SLOPE = 0.88;
/** A ratchet wheel: it can turn counterclockwise, and a pawl stops it from turning back. */
export function ratchetOutline(teeth: number, r: number, deep: number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i * TAU) / teeth;
    for (let k = 0; k < 4; k++) {
      const rho = r - (deep * k) / 3;
      const b = a + ((TAU / teeth) * SLOPE * k) / 3;
      out.push([rho * cos(b), rho * sin(b)]);
    }
  }
  return out;
}
/** How far down (0 to `deep`) the tip of the pawl is, which stands `toward` from the ratchet, when that has turned by `turn`. */
export const pawlDrop = (turn: number, teeth: number, deep: number, toward: number): number => {
  const part = (((((toward - turn) / TAU) * teeth) % 1) + 1) % 1;
  return deep * (part < SLOPE ? part / SLOPE : (1 - part) / (1 - SLOPE));
};

/** A wheel for a roller chain: round seats at the pitch circle, for rollers of radius `roller`. A gap points along x. */
export function sprocketOutline(teeth: number, pitch: number, roller: number): V2[] {
  const r = sprocketRadius(teeth, pitch);
  const step = TAU / teeth;
  const out: V2[] = [];
  const seat = roller * 1.06;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const [cx, cy] = [r * cos(a), r * sin(a)];
    for (let k = 0; k <= 5; k++) {
      const b = a + PI + (k / 5 - 0.5) * PI * 0.9 * -1;
      out.push([cx + seat * cos(b), cy + seat * sin(b)]);
    }
    const tip = r + roller * 1.05;
    out.push([tip * cos(a + step * 0.4), tip * sin(a + step * 0.4)], [tip * cos(a + step * 0.6), tip * sin(a + step * 0.6)]);
  }
  return out;
}
/** The pitch radius of a chain wheel whose teeth stand `pitch` apart in a straight line. */
export const sprocketRadius = (teeth: number, pitch: number): number => pitch / (2 * sin(PI / teeth));

// ---------------------------------------------------------------------------------------
// Belts and chains
// ---------------------------------------------------------------------------------------

/** A belt or a chain round wheels, given counterclockwise. It runs counterclockwise, outside of all of them. */
export class Loop {
  readonly long: number;
  private readonly runs: { from: V2; way: number; long: number; wheel: { x: number; y: number; r: number } | null; a: number }[] = [];

  constructor(wheels: readonly { x: number; y: number; r: number }[]) {
    const n = wheels.length;
    // the direction in which the belt leaves each wheel, as seen from its axis
    const leaves = wheels.map((p, i) => {
      const q = wheels[(i + 1) % n]!;
      return Math.atan2(q.y - p.y, q.x - p.x) - acos((p.r - q.r) / hypot(q.x - p.x, q.y - p.y));
    });
    let long = 0;
    wheels.forEach((w, i) => {
      const a = leaves[(i + n - 1) % n]!;
      const b = leaves[i]!;
      const round = (((b - a) % TAU) + TAU) % TAU;
      this.runs.push({ from: [0, 0], way: 0, long: round * w.r, wheel: w, a });
      const q = wheels[(i + 1) % n]!;
      const from: V2 = [w.x + w.r * cos(b), w.y + w.r * sin(b)];
      const to: V2 = [q.x + q.r * cos(b), q.y + q.r * sin(b)];
      const straight = hypot(to[0] - from[0], to[1] - from[1]);
      this.runs.push({ from, way: b + PI / 2, long: straight, wheel: null, a: 0 });
      long += round * w.r + straight;
    });
    this.long = long;
  }

  /** The point `s` px along it, and which way it goes there. */
  at(s: number, out: { x: number; y: number; a: number } = { x: 0, y: 0, a: 0 }): { x: number; y: number; a: number } {
    let left = ((s % this.long) + this.long) % this.long;
    for (const q of this.runs) {
      if (left > q.long) {
        left -= q.long;
        continue;
      }
      if (q.wheel) {
        const a = q.a + left / q.wheel.r;
        out.x = q.wheel.x + q.wheel.r * cos(a);
        out.y = q.wheel.y + q.wheel.r * sin(a);
        out.a = a + PI / 2;
      } else {
        out.x = q.from[0] + left * cos(q.way);
        out.y = q.from[1] + left * sin(q.way);
        out.a = q.way;
      }
      break;
    }
    return out;
  }
  /** How far along the belt it first touches this wheel (to turn a wheel in step with a chain). */
  meets(wheel: number): { s: number; a: number } {
    let s = 0;
    for (let i = 0; i < wheel * 2; i++) s += this.runs[i]!.long;
    return { s, a: this.runs[wheel * 2]!.a };
  }
}
