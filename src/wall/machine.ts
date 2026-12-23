/**
 * Parts of machines, ready to be put together: bearings, rails, links, chains, gear trains. Each is
 * made the way such a part is made, down to its screws, so that whatever is built with them could
 * run. How they move in each other is worked out in mechanics.ts.
 *
 * Everything here stands on z = 0 of where it is put. Shafts either point at the viewer (the parts
 * that are round) or lie along x in front of the plate (`turn` them with `rot`, or give `along`).
 */
import { type Builder, circle, type Place, rrect, slot, type V2, type V3 } from './build';
import { gearOutline, Loop, meshed, pitchRadius, sprocketOutline, sprocketRadius, TAU } from './mechanics';
import type { Copies, Part } from './parts';
import type { Kit } from './rig';
import type { Group } from './solid';
import { M, type Surf } from './surf';

/** lies along x what was built along z, with what pointed at y pointing at the viewer */
export const LYING: V3 = [Math.PI / 2, Math.PI / 2, 0];

// ---------------------------------------------------------------------------------------
// What shafts run in
// ---------------------------------------------------------------------------------------

/** A ball bearing seen from the front: two rings, and the balls between them. `balls: 0` closes it with a shield. */
export function bearing(b: Builder, r: number, bore: number, t: number, o: Place & { balls?: number; surf?: Surf } = {}): void {
  const gap = (r - bore) * 0.42;
  const inner = bore + (r - bore) * 0.29;
  const outer = inner + gap;
  const s = o.surf ?? M.turned;
  b.in(o, (q) => {
    q.lathe([[r, 0], [r, t], [outer, t], [outer, t * 0.3]], s, { bevel: Math.min(0.8, r * 0.05) });
    q.lathe([[inner, t * 0.3], [inner, t], [bore, t], [bore, 0]], s, { bevel: Math.min(0.6, r * 0.04) });
    const mid = (inner + outer) / 2;
    const n = o.balls ?? Math.max(6, Math.floor((mid * TAU) / (gap * 1.3)));
    q.lathe([[outer, t * (n ? 0.32 : 0.82)], [inner, t * (n ? 0.32 : 0.82)]], n ? M.ink : M.black, { bevel: 0 });
    for (let i = 0; i < n; i++) q.ball(gap * 0.47, M.chrome, { at: [mid * Math.cos((i / n) * TAU), mid * Math.sin((i / n) * TAU), t * 0.52], segs: 8 });
  });
}

/** A round flange, screwed on, with a bearing for a shaft that points at the viewer. The bearing's face is at `t`. */
export function flange(b: Builder, x: number, y: number, z: number, r: number, bore: number, o: { t?: number; screws?: number; surf?: Surf; balls?: number } = {}): void {
  const t = o.t ?? Math.max(5, r * 0.4);
  const n = o.screws ?? 4;
  const boss = r * 0.62;
  b.in({ at: [x, y, z] }, (q) => {
    q.lathe([[r, 0], [r, t * 0.55], [boss, t * 0.55], [boss, t], [boss * 0.86, t], [boss * 0.86, t * 0.5]], o.surf ?? M.black, { bevel: 0.8 });
    for (let i = 0; i < n; i++) q.screw(r * 0.81 * Math.cos(((i + 0.5) / n) * TAU), r * 0.81 * Math.sin(((i + 0.5) / n) * TAU), t * 0.55, Math.max(1.6, r * 0.11), M.steel);
    bearing(q, boss * 0.86, bore, t * 0.96, { balls: o.balls });
  });
}

/** A bearing block for a shaft of radius `r` that lies in front of the plate, its axis `high` above it. */
export function pillow(b: Builder, x: number, y: number, z: number, r: number, high: number, o: { along?: 'x' | 'y'; deep?: number; surf?: Surf } = {}): void {
  const deep = o.deep ?? Math.max(8, r * 2.4);
  const wide = Math.max(r * 1.9, r + 4);
  const foot = wide + Math.max(6, r * 1.3);
  const low = Math.min(high * 0.4, Math.max(3, r * 0.7));
  const s = o.surf ?? M.graphite;
  b.in({ at: [x, y, z], rot: [0, 0, o.along === 'y' ? Math.PI / 2 : 0] }, (q) => {
    const top = Array.from({ length: 13 }, (_, i): V2 => [wide * Math.cos((i / 12) * Math.PI), high + wide * Math.sin((i / 12) * Math.PI)]);
    q.in({ at: [-deep / 2, 0, 0], rot: LYING }, (p) => {
      p.prism([[-foot, 0], [foot, 0], [foot, low], [wide, low], ...top, [-wide, low], [-foot, low]], deep, s, { bevel: 0.9, back: true });
      // a bush of brass stands out at both ends
      p.cyl(r * 1.36, deep + 2.4, M.brass, { at: [0, high, -1.2], bore: r, bevel: 0.5, segs: 20, back: true });
    });
    for (const d of [-1, 1]) q.screw(0, d * (wide + foot) * 0.5, low, Math.min(3.2, (foot - wide) * 0.36), M.steel);
  });
}

// ---------------------------------------------------------------------------------------
// What slides run on
// ---------------------------------------------------------------------------------------

/** A ground guide rail from a to b, screwed down through its face. A `carriage` rides on it. */
export function rail(b: Builder, ax: number, ay: number, bx: number, by: number, o: { z?: number; w?: number; h?: number; step?: number; surf?: Surf } = {}): void {
  const w = o.w ?? 10;
  const h = o.h ?? w * 0.7;
  const long = Math.hypot(bx - ax, by - ay);
  const n = Math.max(2, Math.round(long / (o.step ?? w * 5)));
  const holes = Array.from({ length: n }, (_, i) => circle(w * 0.24, (long * (i + 0.5)) / n - long / 2, 0, 12));
  b.in({ at: [(ax + bx) / 2, (ay + by) / 2, o.z ?? 0], rot: [0, 0, Math.atan2(by - ay, bx - ax)] }, (q) => {
    q.box(long, w, h * 0.42, M.black, { at: [0, 0, h * 0.21], bevel: 0.6 });
    q.box(long, w * 0.66, h * 0.5, M.black, { at: [0, 0, h * 0.45], bevel: 0.3 });
    q.prism(rrect(long, w * 0.94, 0.8), h * 0.46, o.surf ?? M.steel, { at: [0, 0, h * 0.54], holes, bevel: 0.7 });
    for (let i = 0; i < n; i++) q.cyl(w * 0.24, 0.4, M.ink, { at: [(long * (i + 0.5)) / n - long / 2, 0, h * 0.56], segs: 12, bevel: 0 });
  });
}

/** The block that rides on a rail of width `w`, centered on it, `long` along x. Its face is at `h` above the rail's foot. */
export function carriage(b: Builder, long: number, wide: number, h: number, o: Place & { w?: number; surf?: Surf; screws?: boolean } = {}): void {
  const w = o.w ?? wide * 0.4;
  const cap = Math.min(5, long * 0.12);
  const leg = (wide - w) / 2 - 0.6;
  b.in(o, (q) => {
    q.slab(long - cap * 2, wide, h * 0.62, o.surf ?? M.gray, { at: [0, 0, h * 0.38], r: 1.4, bevel: 1.1 });
    for (const d of [-1, 1]) {
      q.box(long - cap * 2, leg, h * 0.44, o.surf ?? M.gray, { at: [0, (d * (wide - leg)) / 2, h * 0.22], bevel: 0.6 });
      // the scrapers at its ends
      q.slab(cap - 0.4, wide * 0.94, h * 0.56, M.black, { at: [d * (long / 2 - cap / 2), 0, h * 0.38], r: 1, bevel: 0.6 });
      if (o.screws !== false) for (const e of [-1, 1]) q.screw(d * (long / 2 - cap - Math.min(6, long * 0.16)), e * wide * 0.32, h, Math.min(2.8, wide * 0.085), M.black);
    }
  });
}

// ---------------------------------------------------------------------------------------
// Bars, pins, posts and springs
// ---------------------------------------------------------------------------------------

/** A connecting rod: an eye at 0, 0, another one at `long`, 0, and a slot milled out between them. */
export function link(b: Builder, long: number, w: number, t: number, s: Surf, o: Place & { bore?: number; solid?: boolean } = {}): void {
  const bore = o.bore ?? w * 0.24;
  const holes = [circle(bore, 0, 0, 14), circle(bore, long, 0, 14)];
  if (!o.solid && long > w * 3.4) holes.push(slot(w * 0.95, 0, long - w * 0.95, 0, w * 0.34, 5));
  b.prism(slot(0, 0, long, 0, w, 9), t, s, { ...o, holes, bevel: Math.min(1, t * 0.25), back: true });
}

/** A pivot pin with a ring that keeps the bar on it: `t` is how high it stands. */
export function pivot(b: Builder, x: number, y: number, z: number, r: number, t: number, s: Surf = M.turned): void {
  b.lathe([[r, 0], [r, t], [r * 0.55, t], [0, t * 0.94]], s, { at: [x, y, z], bevel: r * 0.18, segs: 16 });
  b.lathe([[r * 1.55, t * 0.62], [r * 1.55, t * 0.62 + Math.max(0.8, r * 0.3)], [r, t * 0.62 + Math.max(0.8, r * 0.3)]], M.black, { at: [x, y, z], bevel: 0.3, segs: 16 });
}

/** A hexagonal post that keeps two plates apart. */
export function standoff(b: Builder, x: number, y: number, z0: number, z1: number, r: number, s: Surf = M.steel): void {
  b.prism(Array.from({ length: 6 }, (_, i): V2 => [r * Math.cos((i / 6) * TAU), r * Math.sin((i / 6) * TAU)]), z1 - z0, s, { at: [x, y, z0], bevel: r * 0.12 });
}

/** A coil spring along z, with its ends ground flat. Stretch the part it is on to press it together. */
export function coil(b: Builder, r: number, wire: number, long: number, turns: number, s: Surf = M.rod, o: Place & { radial?: number; step?: number } = {}): void {
  const n = Math.round(turns * (o.step ?? 16));
  const flat = 0.9 / turns;
  const pts = Array.from({ length: n + 1 }, (_, i): V3 => {
    const u = i / n;
    // (the first and the last turn lie flat)
    const v = Math.min(1, Math.max(0, (u - flat) / (1 - 2 * flat)));
    const a = u * turns * TAU;
    return [r * Math.cos(a), r * Math.sin(a), wire + (long - 2 * wire) * (v * 0.94 + 0.06 * u)];
  });
  b.tube(pts, wire, s, { ...o, radial: o.radial ?? 6 });
}

/** The still part of an air cylinder along x, from its foot at 0 to `long`; its axis is `r` + 1 above z = 0. The rod is yours to move. */
export function cylinder(b: Builder, r: number, long: number, o: Place & { surf?: Surf } = {}): void {
  const cap = Math.max(5, r * 0.75);
  const z = r + 1;
  b.in(o, (q) => {
    q.cyl(r * 0.86, long - cap * 2, o.surf ?? M.chrome, { at: [cap, 0, z], rot: LYING, bevel: 0, segs: 22 });
    for (const x of [cap / 2, long - cap / 2]) {
      q.box(cap, r * 2, r * 2, M.black, { at: [x, 0, z], bevel: 1.1 });
      // a fitting for the air
      q.cyl(r * 0.24, r * 0.4, M.brass, { at: [x, 0, z + r], segs: 10, bevel: 0.4 });
    }
    for (const d of [-1, 1]) q.rod([1, d * r * 0.76, z + r * 0.76], [long - 1, d * r * 0.76, z + r * 0.76], Math.max(0.7, r * 0.09), M.steel, { segs: 7 });
    q.cyl(r * 0.42, 2.4, M.brass, { at: [long, 0, z], rot: LYING, segs: 16, bevel: 0.5 });
  });
}

/** A stepping motor that lies along x: its face is at x = 0 and its shaft, `shaft` long, points at +x. Its axis is `w` / 2 above z = 0. */
export function motor(b: Builder, w: number, long: number, o: Place & { shaft?: number } = {}): void {
  b.in(o, (q) => {
    const z = w / 2;
    q.box(w * 0.2, w, w, M.gray, { at: [-w * 0.1, 0, z], bevel: 1.4 });
    q.box(w * 0.2, w, w, M.gray, { at: [-long + w * 0.1, 0, z], bevel: 1.4 });
    // the laminations between its two ends
    const n = Math.max(3, Math.round((long - w * 0.4) / 4));
    for (let i = 0; i < n; i++) q.box(((long - w * 0.4) / n) * 0.86, w * 0.97, w * 0.97, M.black, { at: [-long + w * 0.2 + ((long - w * 0.4) * (i + 0.5)) / n, 0, z], bevel: 0.5 });
    q.cyl(w * 0.26, 2, M.steel, { at: [0, 0, z], rot: LYING, segs: 20, bevel: 0.5 });
    if (o.shaft) q.cyl(w * 0.09, o.shaft, M.rod, { at: [0, 0, z], rot: LYING, segs: 12, bevel: 0.5 });
    for (const d of [-1, 1]) q.screw(-w * 0.1, d * w * 0.38, w, w * 0.06, M.steel);
  });
}

/** A knurled knob that points at the viewer. */
export function knob(b: Builder, r: number, t: number, o: Place & { surf?: Surf } = {}): void {
  b.in(o, (q) => {
    q.lathe([[r * 0.8, 0], [r * 0.8, t * 0.2], [r, t * 0.2], [r, t * 0.88]], { ...(o.surf ?? M.black), g: 11 }, { bevel: 0.5 });
    q.lathe([[r, t * 0.88], [r * 0.92, t], [r * 0.62, t], [r * 0.56, t * 0.9], [0, t * 0.9]], o.surf ?? M.turned, { bevel: 0.7 });
  });
}

/** A hand wheel that points at the viewer: a round rim, spokes, and a grip to turn it by at angle 0. */
export function handwheel(b: Builder, r: number, t: number, o: Place & { spokes?: number; surf?: Surf; grip?: Surf } = {}): void {
  const rim = Math.max(2, r * 0.1);
  const n = o.spokes ?? 3;
  b.in(o, (q) => {
    q.tube(circle(r - rim, 0, 0, 40).map(([x, y]): V3 => [x, y, t * 0.6]), rim, o.surf ?? M.chrome, { closed: true, radial: 10 });
    for (let i = 0; i < n; i++) q.rod([0, 0, t * 0.45], [(r - rim) * Math.cos((i / n) * TAU), (r - rim) * Math.sin((i / n) * TAU), t * 0.6], rim * 0.62, M.steel, { segs: 10 });
    q.lathe([[r * 0.24, 0], [r * 0.24, t * 0.8], [r * 0.12, t * 0.8], [0, t * 0.76]], M.turned, { bevel: 0.7 });
    q.lathe([[rim * 0.7, 0], [rim * 1.15, t * 0.24], [rim * 1.15, t * 0.8], [rim * 0.7, t], [0, t]], o.grip ?? M.black, { at: [r - rim, 0, t * 0.6], bevel: 0.8, segs: 14 });
  });
}

// ---------------------------------------------------------------------------------------
// Engraved scales
// ---------------------------------------------------------------------------------------

const engraved = (ink: number): Surf => ({ c: ink, r: 0.6, m: 0, p: 0 });

/** Strokes along x from `from` to `to`, hanging down from y = 0. Every `long`th one is longer. */
export function strokes(b: Builder, from: number, to: number, n: number, high: number, o: Place & { long?: number; ink?: number; thick?: number } = {}): void {
  const s = engraved(o.ink ?? M.inks.dark);
  b.in(o, (q) => {
    for (let i = 0; i <= n; i++) {
      const tall = i % (o.long ?? 5) ? high * 0.6 : high;
      q.sheet(o.thick ?? (i % (o.long ?? 5) ? 0.8 : 1.2), tall, s, { at: [from + ((to - from) * i) / n, -tall / 2, 0.2] });
    }
  });
}
/** Strokes round a ring, pointing inward from radius `r`. */
export function strokesRound(b: Builder, r: number, n: number, high: number, o: Place & { long?: number; ink?: number; from?: number; to?: number } = {}): void {
  const s = engraved(o.ink ?? M.inks.dark);
  const [from, to] = [o.from ?? 0, o.to ?? TAU];
  const all = to - from >= TAU - 1e-6 ? n - 1 : n;
  b.in(o, (q) => {
    for (let i = 0; i <= all; i++) {
      const a = from + ((to - from) * i) / n;
      const tall = i % (o.long ?? 5) ? high * 0.6 : high;
      q.sheet(tall, i % (o.long ?? 5) ? 0.8 : 1.2, s, { at: [(r - tall / 2) * Math.cos(a), (r - tall / 2) * Math.sin(a), 0.2], rot: [0, 0, a] });
    }
  });
}

// ---------------------------------------------------------------------------------------
// Gear trains, chains and belts: these move
// ---------------------------------------------------------------------------------------

export interface Wheel {
  teeth: number;
  /** the gear that drives it (its place in the list; the one before it if not given), and in which direction from that one it stands */
  from?: number;
  toward?: number;
  /** or: it sits on the same shaft as this one */
  on?: number;
  z?: number;
  t?: number;
  surf?: Surf;
  spokes?: number;
  /** size of a tooth, if it is not that of the train (it has to be the same for two that mesh) */
  module?: number;
}

/**
 * Gears that turn each other. Only the first one is given a place; every other one is set where it
 * meshes with the gear that drives it. Turn the first one, and all of them go with it.
 */
export class Train {
  readonly gears: Part[] = [];
  readonly at: { x: number; y: number; z: number; r: number; turn: number }[] = [];

  constructor(
    k: Kit,
    x: number,
    y: number,
    module: number,
    private readonly wheels: readonly Wheel[],
    parent: Group = k.root,
  ) {
    wheels.forEach((w, i) => {
      const r = pitchRadius(w.teeth, w.module ?? module);
      const base = i ? this.at[w.on ?? w.from ?? i - 1]! : { x, y, z: 0, r: 0, turn: 0 };
      const far = i && w.on === undefined ? base.r + r : 0;
      const p = { x: base.x + far * Math.cos(w.toward ?? 0), y: base.y + far * Math.sin(w.toward ?? 0), z: w.z ?? base.z, r, turn: 0 };
      this.at.push(p);
      const t = w.t ?? 6;
      this.gears.push(k.part((b) => void b.gear({ teeth: w.teeth, r, t, spokes: w.spokes, hub: Math.max(3, r * 0.26) }, w.surf ?? M.steel, { hubSurf: M.turned }), { at: [p.x, p.y, p.z] }, parent));
    });
    this.turn(0);
  }

  /** Turn the first gear to this angle. */
  turn(a: number): void {
    this.wheels.forEach((w, i) => {
      const p = this.at[i]!;
      if (!i) p.turn = a;
      else if (w.on !== undefined) p.turn = this.at[w.on]!.turn;
      else {
        const j = w.from ?? i - 1;
        p.turn = meshed(this.at[j]!.turn, this.wheels[j]!.teeth, w.teeth, w.toward ?? 0);
      }
      this.gears[i]!.rotation.z = p.turn;
    });
  }
}

/** A roller chain over chain wheels, given counterclockwise by their middles and numbers of teeth. */
export class Chain {
  readonly loop: Loop;
  readonly links: Copies;
  readonly wheels: Part[];
  readonly count: number;
  /** where a roller first meets each wheel, and how far one link turns the wheel */
  private readonly start: { s: number; a: number; tooth: number }[];
  private readonly spots = [{ x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: 0 }];

  /** `z` is the height of its middle. The pitch is fitted a little, so that the chain closes. */
  constructor(
    k: Kit,
    wheels: readonly { x: number; y: number; teeth: number }[],
    readonly pitch: number,
    private readonly z: number,
    o: { surf?: Surf; wheel?: Surf; parent?: Group } = {},
  ) {
    const roller = pitch * 0.27;
    const sizes = wheels.map((w) => sprocketRadius(w.teeth, pitch));
    this.loop = new Loop(wheels.map((w, i) => ({ x: w.x, y: w.y, r: sizes[i]! })));
    this.count = Math.round(this.loop.long / pitch / 2) * 2;
    this.start = wheels.map((w, i) => ({ ...this.loop.meets(i), tooth: TAU / w.teeth }));
    const t = pitch * 0.14;
    const plate = slot(-pitch / 2, 0, pitch / 2, 0, pitch * 0.62, 4);
    this.links = k.copies(
      this.count,
      (b) => {
        for (const d of [-1, 1]) b.prism(plate, t, o.surf ?? M.steel, { at: [0, 0, d * roller * 1.15 - t / 2 + (d > 0 ? t / 2 : -t / 2)], bevel: 0.3 });
        b.cyl(roller, roller * 2.2, M.black, { at: [-pitch / 2, 0, -roller * 1.1], segs: 8, bevel: 0 });
        for (const d of [-1, 1]) b.cyl(roller * 0.55, t * 0.7, M.chrome, { at: [(d * pitch) / 2, 0, roller * 1.15 + t], segs: 8, bevel: 0.2 });
      },
      o.parent,
    );
    this.wheels = wheels.map((w, i) =>
      k.part(
        (b) => {
          const r = sizes[i]!;
          b.teeth = w.teeth;
          const holes = r > pitch * 2.4 ? Array.from({ length: 5 }, (_, j) => circle(r * 0.17, r * 0.52 * Math.cos((j / 5) * TAU), r * 0.52 * Math.sin((j / 5) * TAU), 12)) : [];
          b.prism(sprocketOutline(w.teeth, pitch, roller), roller * 1.5, o.wheel ?? M.black, { at: [0, 0, -roller * 0.75], bevel: 0.4, holes, crease: 40 });
          b.lathe([[r * 0.27, 0], [r * 0.27, roller * 2.6], [r * 0.12, roller * 2.6], [0, roller * 2.5]], M.turned, { at: [0, 0, -roller * 0.75], bevel: 0.5, segs: 18 });
        },
        { at: [w.x, w.y, z] },
        o.parent,
      ),
    );
    this.run(0);
  }

  /** Let it run on by `way` px (counted from the start). The wheels turn with it. */
  run(way: number): void {
    const step = this.loop.long / this.count;
    const [p, q] = this.spots as [{ x: number; y: number; a: number }, { x: number; y: number; a: number }];
    for (let i = 0; i < this.count; i++) {
      this.loop.at(way + i * step, p);
      this.loop.at(way + (i + 1) * step, q);
      this.links.pose(i, (p.x + q.x) / 2, (p.y + q.y) / 2, this.z + (i % 2 ? this.pitch * 0.07 : 0), 0, 0, Math.atan2(q.y - p.y, q.x - p.x));
    }
    this.wheels.forEach((w, i) => {
      // a gap stands where a roller meets the wheel, and every link is one tooth further
      const { s, a, tooth } = this.start[i]!;
      w.rotation.z = a + ((way - s) / step) * tooth;
    });
  }
}

/** A toothed belt: the band stands still where it is, and cleats run along it. */
export class Belt {
  readonly loop: Loop;
  private readonly cleats: Copies;
  private readonly n: number;
  private readonly spot = { x: 0, y: 0, a: 0 };

  constructor(
    k: Kit,
    wheels: readonly { x: number; y: number; r: number }[],
    private readonly z: number,
    o: { wide?: number; thick?: number; step?: number; surf?: Surf; cleat?: Surf; parent?: Group } = {},
  ) {
    const thick = o.thick ?? 2.4;
    const wide = o.wide ?? 12;
    this.loop = new Loop(wheels.map((w) => ({ ...w, r: w.r + thick / 2 })));
    const { long } = this.loop;
    const N = Math.max(24, Math.round(long / 7));
    const line = (off: number) => Array.from({ length: N }, (_, i): V2 => {
      const p = this.loop.at((i / N) * long);
      return [p.x + off * Math.sin(p.a), p.y - off * Math.cos(p.a)];
    });
    k.part((b) => void b.prism(line(thick / 2), wide, o.surf ?? M.rubber, { at: [0, 0, z - wide / 2], holes: [line(-thick / 2)], bevel: 0.4, crease: 40 }), undefined, o.parent);
    this.n = Math.max(4, Math.round(long / (o.step ?? 12)));
    this.cleats = k.copies(this.n, (b) => void b.box(2.2, thick + 1.2, wide + 0.8, o.cleat ?? M.steel, { bevel: 0.4 }), o.parent);
    this.run(0);
  }
  run(way: number): void {
    for (let i = 0; i < this.n; i++) {
      const p = this.loop.at(way + (i / this.n) * this.loop.long, this.spot);
      this.cleats.pose(i, p.x, p.y, this.z, 0, 0, p.a);
    }
  }
}

export { gearOutline };
