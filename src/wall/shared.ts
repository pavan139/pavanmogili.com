/** Parts that more than one instrument uses, so that they look and move alike everywhere. */
import { type Builder, rrect, type V2, type V3 } from './build';
import type { Copies, Part } from './parts';
import { ease, type Kit, ramp, Spring, clamp } from './rig';
import type { Group } from './solid';
import { HUE, M, type Surf } from './surf';

// ---------------------------------------------------------------------------------------
// Mounting plates, gauges, lamps
// ---------------------------------------------------------------------------------------

/**
 * The plate an instrument is mounted on, with a screw in each corner. It stands on z = 0 and its
 * face is at `t`. Holes are outlines in the plate's own coordinates.
 */
export function plate(b: Builder, x: number, y: number, w: number, h: number, o: { t?: number; surf?: Surf; screws?: boolean; holes?: readonly V2[][] } = {}): void {
  const t = o.t ?? 8;
  b.prism(rrect(w, h, 5), t, o.surf ?? M.graphite, { at: [x, y, 0], bevel: 1.2, holes: o.holes });
  if (o.screws === false) return;
  for (const i of [-1, 1]) for (const j of [-1, 1]) b.screw(x + i * (w / 2 - 9), y + j * (h / 2 - 9), t, 3.2, M.steel);
}

export interface DialLook {
  /** middle of the back, and the radius over the ring */
  at: V3;
  r: number;
  /** strokes round the face, and every how many of them is a long one */
  ticks?: number;
  long?: number;
  /** print on the face: where on the scale (0 to 1), and what */
  marks?: readonly (readonly [at: number, text: string])[];
  /** a line of print under the middle */
  text?: string;
  px?: number;
  needle?: Surf;
}

/** A dial gauge: a turned steel can, a white face, and a needle that swings through 270 degrees. */
export class Dial {
  readonly needle: Part;
  readonly value = new Spring(0, 0, 34, 0.9);
  /** z of the face, and of the front of the ring */
  readonly face: number;
  readonly front: number;

  constructor(k: Kit, o: DialLook, parent: Group = k.root) {
    const { r, at } = o;
    const deep = Math.max(9, r * 0.42);
    const lip = r - Math.max(2, r * 0.085);
    this.front = at[2] + deep;
    this.face = this.front - Math.max(3, r * 0.12);
    const z = this.face - at[2];
    const px = o.px ?? Math.max(8, r * 0.2);
    k.still.in({ at }, (b) => {
      b.lathe([[r, 0], [r, deep], [lip, deep], [lip - 1, z]], M.turned, { bevel: Math.max(0.8, r * 0.03) });
      b.cyl(lip, z, M.white, { bevel: 0 });
      const n = o.ticks ?? 40;
      const long = o.long ?? 5;
      for (let i = 0; i <= n; i++) {
        const a = Dial.angle(i / n);
        const l = i % long ? r * 0.07 : r * 0.14;
        const mid = lip * 0.93 - l / 2;
        b.box(l, i % long ? Math.max(0.6, r * 0.014) : Math.max(1, r * 0.026), 0.3, { c: M.inks.dark, r: 0.7, m: 0 }, { at: [mid * Math.cos(a), mid * Math.sin(a), z + 0.15], rot: [0, 0, a], bevel: 0 });
      }
      for (const [v, text] of o.marks ?? []) {
        const a = Dial.angle(v);
        const d = lip * 0.93 - r * 0.14 - px * 0.85;
        b.label(text, px, { at: [d * Math.cos(a), d * Math.sin(a) - px * 0.35, z], align: 'center', weight: 600 });
      }
      if (o.text) b.label(o.text, px * 0.92, { at: [0, -r * 0.68 - px * 0.3, z], align: 'center', weight: 500, max: r * 0.78 });
    });
    const len = lip * 0.8;
    this.needle = k.part(
      (b) => {
        b.prism([[-r * 0.2, -r * 0.035], [len, -r * 0.012], [len, r * 0.012], [-r * 0.2, r * 0.035]], Math.max(1.2, r * 0.035), o.needle ?? M.ink, { bevel: 0.3 });
        b.cyl(r * 0.1, Math.max(2.4, r * 0.08), M.turned, { segs: 16 });
      },
      { at: [at[0], at[1], this.face + 1] },
      parent,
    );
    this.needle.rotation.z = Dial.angle(0);
  }

  /** Where on the ring a share of the scale is: from lower left over the top to lower right. */
  static angle(v: number): number {
    return ((225 - 270 * v) * Math.PI) / 180;
  }
  /** Swing to this share of the scale, 0 to 1. */
  show(v: number): this {
    this.value.to = clamp(v);
    return this;
  }
  step(dt: number, all = false): boolean {
    if (all) this.value.set(this.value.to);
    if (this.value.still && !all) return false;
    this.needle.rotation.z = Dial.angle(clamp(all ? this.value.x : this.value.step(dt), -0.02, 1.02));
    return true;
  }
}

/** Signal lamps: a lens in a steel collar, standing on z. Light one with `glow(i, 1)`. */
export const lamps = (k: Kit, n: number, r = 7, hue: number = HUE.red, parent: Group = k.root): Copies =>
  k.copies(
    n,
    (b) => {
      b.lathe([[r * 1.35, 0], [r * 1.35, r * 0.7], [r, r * 0.7], [r * 0.96, r * 0.3]], M.turned, { bevel: 0.7, segs: 24 });
      b.lathe([[r * 0.97, r * 0.35], [r * 0.93, r * 0.75], [r * 0.7, r * 1.1], [r * 0.38, r * 1.3], [0, r * 1.36]], M.lamp(hue, hue === HUE.red ? 0.17 : 0.4), { bevel: 0.1, segs: 24 });
    },
    parent,
  );

// ---------------------------------------------------------------------------------------
// Text that changes
// ---------------------------------------------------------------------------------------

export interface FlipLook {
  /** size of the bar; it is as deep as it is high */
  w: number;
  h: number;
  /** size of the type; a text too long for the bar is printed smaller, and leaves `pad` free */
  px: number;
  pad?: number;
  weight?: number;
  surf?: Surf;
  bevel?: number;
  /** seconds for one turn, if it is not the usual one */
  time?: number;
}

/**
 * Square bars that carry a line of text and roll over to show the next one. This is how
 * anything on the wall changes what it says: numbers, words, single letters.
 */
export class Flips {
  readonly bars: Copies;
  private readonly inks: { dark: Copies | null; light: Copies | null } = { dark: null, light: null };
  private readonly cells: { x: number; y: number; z: number; now: string; next: string; then: string | null; turn: number; wait: number; light: boolean; stale: boolean }[];

  constructor(
    private readonly k: Kit,
    readonly n: number,
    private readonly o: FlipLook,
    private readonly parent: Group = k.root,
  ) {
    this.bars = k.copies(n, (b) => void b.box(o.w, o.h, o.h, o.surf ?? M.white, { bevel: o.bevel ?? Math.min(2, o.h * 0.07) }), parent);
    this.cells = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, now: '', next: '', then: null, turn: 1, wait: 0, light: false, stale: true }));
  }

  /** Put a bar somewhere: the middle of the bar. */
  at(i: number, x: number, y: number, z: number): this {
    const c = this.cells[i]!;
    if (c.x !== x || c.y !== y || c.z !== z) Object.assign(c, { x, y, z, stale: true });
    return this;
  }

  /**
   * Roll over to this text, `wait` seconds from now. Does nothing if the bar already shows it. A
   * bar that is turning finishes its turn first, and then goes on to the text it was given last.
   */
  show(i: number, text: string, wait = 0): this {
    const c = this.cells[i]!;
    if (text === this.text(i)) return this;
    if (c.turn > 0 && c.turn < 1) {
      c.then = text === c.next ? null : text;
      return this;
    }
    // (one that has not begun to turn yet can still be told otherwise)
    if (text === c.now) {
      c.next = text;
      c.turn = 1;
      return this;
    }
    c.next = text;
    c.turn = 0;
    c.wait = wait;
    return this;
  }
  /** The text it shows, or is turning to. */
  text(i: number): string {
    const c = this.cells[i]!;
    return c.then ?? c.next;
  }

  /** Paint a bar. Text on a red or a dark bar is printed light. */
  paint(i: number, hue: number, k = 1): this {
    const c = this.cells[i]!;
    const light = k > 0.5 && (hue === HUE.red || hue === HUE.ink || hue === HUE.graphite);
    this.bars.tint(i, hue, k);
    if (light !== c.light) Object.assign(c, { light, stale: true });
    return this;
  }

  /** Moves the bars that are turning. With `all`, everything is finished at once. */
  step(dt: number, all = false): boolean {
    let moving = false;
    this.cells.forEach((c, i) => {
      if (all && c.then !== null) [c.next, c.then] = [c.then, null];
      if (c.turn < 1) {
        if (all) c.turn = 1;
        else if (c.wait > 0) c.wait -= dt;
        else c.turn = Math.min(1, c.turn + dt / (this.o.time ?? 0.6));
        if (c.turn >= 1) {
          c.now = c.next;
          if (c.then !== null) [c.next, c.then, c.turn, c.wait] = [c.then, null, 0, 0];
        }
        moving = c.stale = true;
      }
      if (!c.stale) return;
      c.stale = false;
      const a = c.turn < 1 ? (ramp(0, 1, c.turn) * Math.PI) / 2 : 0;
      this.bars.pose(i, c.x, c.y, c.z, a, 0, 0);
      this.face(c.light, i * 2, c.now, c, a);
      this.face(c.light, i * 2 + 1, c.turn < 1 ? c.next : '', c, a - Math.PI / 2);
    });
    return moving;
  }

  private face(light: boolean, j: number, text: string, c: { x: number; y: number; z: number }, turn: number): void {
    const { o, k } = this;
    const name = light ? 'light' : 'dark';
    this.inks[light ? 'dark' : 'light']?.at(j, 0, 0, -900, 0);
    const line = text.trim();
    if (!line) return void this.inks[name]?.at(j, 0, 0, -900, 0);
    let on = this.inks[name];
    if (!on) {
      on = this.inks[name] = k.prints(this.n * 2, name, this.parent);
      for (let q = 0; q < this.n * 2; q++) on.at(q, 0, 0, -900, 0);
    }
    const p = k.print(line, o.px, o.weight ?? 600);
    on.printFace(j, p, Math.min(o.px, (o.w - (o.pad ?? Math.min(o.h * 0.24, o.w * 0.16))) / p.w), c.x, c.y, c.z, turn, o.h / 2 + 0.3);
  }
}

// ---------------------------------------------------------------------------------------
// Ways through a rig
// ---------------------------------------------------------------------------------------

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** the way it is heading, in the plane of the page, in radians */
  a: number;
}

/** A path of straight runs with round corners, to lay rails along and to move things on. */
export class Track {
  private readonly p: V3[] = [];
  private readonly d: number[] = [0];
  /** which way it goes at each of the points `p` */
  private readonly way: V3[] = [];

  constructor(points: readonly V3[], radius = 20) {
    const { p, way } = this;
    points.forEach((b, i) => {
      const a = points[i - 1];
      const c = points[i + 1];
      const straight = () => {
        p.push([...b]);
        const { x, y, z } = a ? toward(a, b) : toward(b, c!);
        way.push([x, y, z]);
      };
      if (!a || !c) return straight();
      const u = toward(b, a);
      const v = toward(b, c);
      const cos = Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y + u.z * v.z));
      if (cos < -0.999) return straight();
      // a round corner of this radius starts this far before the corner
      const half = Math.acos(cos) / 2;
      const back = Math.min(radius / Math.tan(half), u.len * 0.48, v.len * 0.48);
      const n = Math.max(3, Math.ceil((Math.PI - half * 2) / 0.16));
      const s: V3 = [b[0] + u.x * back, b[1] + u.y * back, b[2] + u.z * back];
      const e: V3 = [b[0] + v.x * back, b[1] + v.y * back, b[2] + v.z * back];
      const w = Math.sin(half);
      // a conic through the corner with this weight is a true arc
      const on = (t: number): V3 => {
        const k0 = (1 - t) * (1 - t);
        const k1 = 2 * t * (1 - t) * w;
        const k2 = t * t;
        return [0, 1, 2].map((j) => (s[j]! * k0 + b[j]! * k1 + e[j]! * k2) / (k0 + k1 + k2)) as V3;
      };
      for (let q = 0; q <= n; q++) {
        const t = q / n;
        p.push(on(t));
        const d = toward(on(Math.max(0, t - 0.001)), on(Math.min(1, t + 0.001)));
        way.push([d.x, d.y, d.z]);
      }
    });
    for (let i = 1; i < p.length; i++) this.d.push(this.d[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1], p[i]![2] - p[i - 1]![2]));
  }

  get length(): number {
    return this.d[this.d.length - 1]!;
  }

  /** The place `s` px along; it runs straight on past either end. */
  at(s: number): Spot {
    const { p, d } = this;
    let lo = 0;
    let hi = p.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (d[m]! <= s) lo = m;
      else hi = m;
    }
    // from point to point along a curve, or what rides on it would be nudged at every one of them
    const a = p[lo]!;
    const b = p[hi]!;
    const u = this.way[lo]!;
    const v = this.way[hi]!;
    const len = Math.max(1e-6, d[hi]! - d[lo]!);
    const k = (s - d[lo]!) / len;
    if (k <= 0 || k >= 1) {
      const [from, to] = k <= 0 ? [a, u] : [b, v];
      const by = k <= 0 ? s - d[lo]! : s - d[hi]!;
      return { x: from[0] + to[0] * by, y: from[1] + to[1] * by, z: from[2] + to[2] * by, a: Math.atan2(to[1], to[0]) };
    }
    const at = (j: 0 | 1 | 2): number => {
      const way = b[j] - a[j];
      return a[j] + k * (u[j] * len + k * (3 * way - (2 * u[j] + v[j]) * len + k * ((u[j] + v[j]) * len - 2 * way)));
    };
    const going = (j: 0 | 1): number => {
      const way = b[j] - a[j];
      return u[j] * len + k * (2 * (3 * way - (2 * u[j] + v[j]) * len) + 3 * k * ((u[j] + v[j]) * len - 2 * way));
    };
    return { x: at(0), y: at(1), z: at(2), a: Math.atan2(going(1), going(0)) };
  }

  /** The whole path as points for Builder.tube, `off` px to its left and `lift` px higher. */
  line(off = 0, lift = 0): V3[] {
    const { p } = this;
    return p.map((q, i) => {
      const a = p[Math.max(0, i - 1)]!;
      const b = p[Math.min(p.length - 1, i + 1)]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [q[0] - ((b[1] - a[1]) / l) * off, q[1] + ((b[0] - a[0]) / l) * off, q[2] + lift];
    });
  }
}

const toward = (a: V3, b: V3) => {
  const x = b[0] - a[0];
  const y = b[1] - a[1];
  const z = b[2] - a[2];
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len, len };
};

// ---------------------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------------------

/**
 * The clock of a story that is told over and over. A click takes it through the rest of the round
 * at twice the speed: it gathers it slowly, and slows down again when the next round begins.
 */
export class Round {
  /** seconds into the round, and how many rounds there have been */
  at = 0;
  n = 0;
  private pace = 1;
  private hurry = false;
  constructor(private readonly end: number) {}
  /** Goes on, and says how many seconds of the story went by. */
  step(dt: number): number {
    this.pace = ease(this.pace, this.hurry ? 1.5 : 1, 1.8, dt);
    const by = dt * this.pace;
    this.at += by;
    if (this.at >= this.end) {
      this.at -= this.end;
      this.n++;
      this.hurry = false;
    }
    return by;
  }
  /** A click. Before the moment `first` there is nothing to see yet, so it goes straight there. */
  press(first: number): void {
    if (this.at < first) this.at = first;
    else this.hurry = true;
  }
}

/** How far something has fallen (0 to 1) after the part `k` of its time. It bounces once. */
export function falling(k: number, bounce = 0.1): number {
  if (k <= 0.72) return (Math.max(0, k) / 0.72) ** 2;
  const u = clamp((k - 0.72) / 0.28);
  return 1 - bounce * u * (1 - u);
}
