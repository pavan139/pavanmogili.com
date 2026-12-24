/**
 * The workshop: solids with softened edges, collected into one vertex buffer.
 *
 * Every edge has a small bevel, because a machined edge catches the light and a sharp one
 * looks drawn. The bevel is a single strip whose normals run from one face to the other, so it
 * shades as a round and costs two triangles.
 *
 * Units are pixels at the rig's design size. x is right, y is up, z comes out of the page.
 *
 * Edges are cut bright, whatever the faces are made of. So that the shader knows an edge from a
 * face, every face has a mark that is the same at all its corners (the texture coordinates of a
 * solid are free for that): 0, 0 or 1, 0 or 0, 1. A strip between two faces runs from one mark to
 * another.
 */
import earcut from 'earcut';
import { area, layout, letter, type V2 } from './glyph';
import type { Labels, Print } from './labels';
import { gearOutline } from './mechanics';
import { Attribute, compose, Geometry, matrix, multiply, Store, Vec } from './solid';
import { M, type Surf } from './surf';

export type { V2 };
export { gearOutline };
export type V3 = [number, number, number];

export interface Place {
  at?: V3;
  /** turns about x, y, z in radians */
  rot?: V3;
  scale?: number;
}

const _at = new Vec();
const _turn = new Vec();
const _size = new Vec();
const _own = matrix();
/** `o` as it stands in the frame `f`. */
const placed = (f: readonly number[], o: Place | undefined, out: number[]): void => {
  const [at, rot] = [o?.at, o?.rot];
  compose(_own, _at.set(at?.[0] ?? 0, at?.[1] ?? 0, at?.[2] ?? 0), _turn.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0), _size.setScalar(o?.scale ?? 1));
  multiply(out, f as number[], _own);
};

// ---------------------------------------------------------------------------------------
// Outlines
// ---------------------------------------------------------------------------------------

/** A circle, counterclockwise. */
export const circle = (r: number, x = 0, y = 0, n = Math.max(12, Math.min(72, Math.round(6 + r * 0.9)))): V2[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [x + r * Math.cos(a), y + r * Math.sin(a)] as V2;
  });

/** A rectangle with round corners, counterclockwise, centered on x, y. */
export const rrect = (w: number, h: number, r = 0, x = 0, y = 0, n = Math.max(2, Math.min(9, Math.round(2 + r * 0.35)))): V2[] => {
  const q = Math.min(r, w / 2 - 0.01, h / 2 - 0.01);
  if (q <= 0.05) return [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
  const out: V2[] = [];
  const c: [number, number, number][] = [
    [x + w / 2 - q, y - h / 2 + q, -Math.PI / 2],
    [x + w / 2 - q, y + h / 2 - q, 0],
    [x - w / 2 + q, y + h / 2 - q, Math.PI / 2],
    [x - w / 2 + q, y - h / 2 + q, Math.PI],
  ];
  for (const [cx, cy, a0] of c)
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      out.push([cx + q * Math.cos(a), cy + q * Math.sin(a)]);
    }
  return out;
};

/** A slot: a straight channel of this width between two points. */
export const slot = (ax: number, ay: number, bx: number, by: number, w: number, n = 8): V2[] => {
  const a = Math.atan2(by - ay, bx - ax);
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = a - Math.PI / 2 + (i / n) * Math.PI;
    out.push([bx + (w / 2) * Math.cos(t), by + (w / 2) * Math.sin(t)]);
  }
  for (let i = 0; i <= n; i++) {
    const t = a + Math.PI / 2 + (i / n) * Math.PI;
    out.push([ax + (w / 2) * Math.cos(t), ay + (w / 2) * Math.sin(t)]);
  }
  return out;
};

/** A ring sector, counterclockwise. */
export const sector = (r0: number, r1: number, a0: number, a1: number, x = 0, y = 0): V2[] => {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r1) / 6));
  const out: V2[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([x + r1 * Math.cos(a), y + r1 * Math.sin(a)]);
  }
  for (let i = n; i >= 0; i--) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([x + r0 * Math.cos(a), y + r0 * Math.sin(a)]);
  }
  return out;
};

/** Rounds the sharp corners of an outline. */
export const soften = (p: readonly V2[], r: number, n = 4): V2[] => {
  const out: V2[] = [];
  const L = p.length;
  for (let i = 0; i < L; i++) {
    const a = p[(i + L - 1) % L]!;
    const b = p[i]!;
    const c = p[(i + 1) % L]!;
    const ux = a[0] - b[0];
    const uy = a[1] - b[1];
    const vx = c[0] - b[0];
    const vy = c[1] - b[1];
    const lu = Math.hypot(ux, uy);
    const lv = Math.hypot(vx, vy);
    const cos = (ux * vx + uy * vy) / (lu * lv || 1);
    if (cos < -0.86) {
      out.push(b);
      continue;
    }
    const d = Math.min(r, lu * 0.48, lv * 0.48);
    const p0: V2 = [b[0] + (ux / lu) * d, b[1] + (uy / lu) * d];
    const p1: V2 = [b[0] + (vx / lv) * d, b[1] + (vy / lv) * d];
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const s = 1 - t;
      out.push([s * s * p0[0] + 2 * s * t * b[0] + t * t * p1[0], s * s * p0[1] + 2 * s * t * b[1] + t * t * p1[1]]);
    }
  }
  return out;
};

/** Windows between `n` spokes of half width `hw`, from radius r0 to r1, as holes. */
export const spokeHoles = (n: number, r0: number, r1: number, hw: number, round = 6, phase = 0): V2[][] => {
  const out: V2[][] = [];
  for (let i = 0; i < n; i++) {
    const a = phase + (i / n) * Math.PI * 2;
    const b = phase + ((i + 1) / n) * Math.PI * 2;
    const i0 = a + Math.asin(Math.min(0.99, hw / r0));
    const i1 = b - Math.asin(Math.min(0.99, hw / r0));
    const o0 = a + Math.asin(hw / r1);
    const o1 = b - Math.asin(hw / r1);
    const p: V2[] = [];
    const no = Math.max(3, Math.ceil(((o1 - o0) * r1) / 9));
    const ni = Math.max(2, Math.ceil(((i1 - i0) * r0) / 9));
    for (let k = 0; k <= no; k++) p.push([r1 * Math.cos(o0 + ((o1 - o0) * k) / no), r1 * Math.sin(o0 + ((o1 - o0) * k) / no)]);
    for (let k = ni; k >= 0; k--) p.push([r0 * Math.cos(i0 + ((i1 - i0) * k) / ni), r0 * Math.sin(i0 + ((i1 - i0) * k) / ni)]);
    out.push(soften(p, round, 3));
  }
  return out;
};

const ccw = (p: readonly V2[]): V2[] => (area(p) < 0 ? [...p].reverse() : [...p]);
const cw = (p: readonly V2[]): V2[] => (area(p) > 0 ? [...p].reverse() : [...p]);

// ---------------------------------------------------------------------------------------
// The builder
// ---------------------------------------------------------------------------------------

export interface PrismOpts extends Place {
  holes?: readonly V2[][];
  /** width of the softened edge */
  bevel?: number;
  /** strips in the bevel; 1 is enough below 3 px */
  round?: number;
  /** close the back face too (needed when it can be seen from behind or below) */
  back?: boolean;
  /** corners sharper than this many degrees keep a hard side edge */
  crease?: number;
  /** what the sides and the bevel are made of, when that is not the same as the face */
  side?: Surf;
}
export interface SlabOpts extends PrismOpts {
  /** corner radius */
  r?: number;
  /** how far the face sinks in toward its middle, as that of a key cap does */
  dish?: number;
}
/** Blocks and plates are rounder than they were drawn, as far as there is room for it. */
const SOFT = 1.5;
export interface LatheOpts extends Place {
  segs?: number;
  bevel?: number;
  /** turn only part of the way round */
  from?: number;
  to?: number;
}
export interface TubeOpts extends Place {
  radial?: number;
  closed?: boolean;
  caps?: boolean;
}
export type Ink = keyof typeof M.inks;
export interface LabelOpts extends Place {
  ink?: Ink;
  align?: 'left' | 'center' | 'right';
  weight?: number;
  track?: number;
  /** widest the line may be; longer text is set smaller */
  max?: number;
}
export interface GearSpec {
  teeth: number;
  /** pitch radius: two gears mesh when their centers are r1 + r2 apart */
  r: number;
  /** thickness */
  t: number;
  hub?: number;
  bore?: number;
  spokes?: number;
  spokeWidth?: number;
  rim?: number;
}

let grow = 1 << 12;

/** Collects solids. Everything added is transformed by the current frame (see `in`). */
export class Builder {
  private pos = new Float32Array(grow * 3);
  private nor = new Int8Array(grow * 4);
  private col = new Uint8Array(grow * 4);
  private srf = new Uint8Array(grow * 4);
  private uv = new Float32Array(grow * 2);
  private idx = new Uint32Array(grow * 3);
  private nv = 0;
  private ni = 0;
  private frame = matrix();
  /** the transform of the solid being added */
  private readonly e = matrix();
  private inv = 1;
  private cr = 0;
  private cg = 0;
  private cb = 0;
  private ca = 255;
  private s0 = 0;
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  /** how many teeth go by in one turn, of its largest gear: this is heard when it turns (ear.ts) */
  teeth = 0;

  /** what is still to be done, and in which frame, when it is not done at once */
  private plan: [frame: number[], make: () => unknown][] | null;
  private done = 0;

  /** With `later` solids are only noted down, and made by `work`: a large builder is a lot of work. */
  constructor(
    readonly labels: Labels | null = null,
    later = false,
  ) {
    this.plan = later ? [] : null;
  }

  get empty(): boolean {
    return this.nv === 0 && !this.plan?.length;
  }

  private note(make: () => unknown): this {
    this.plan!.push([this.frame, make]);
    return this;
  }
  /** Makes what was noted down, one solid after the other, until the time is up. False: there is more. */
  work(until = Infinity): boolean {
    const { plan, frame } = this;
    if (!plan) return true;
    this.plan = null;
    while (this.done < plan.length && (until === Infinity || performance.now() < until)) {
      const [at, make] = plan[this.done++]!;
      this.frame = at;
      make();
    }
    this.frame = frame;
    if (this.done === plan.length) return true;
    this.plan = plan;
    return false;
  }

  /** Runs `fn` in a local frame. */
  in(o: Place, fn: (b: this) => void): this {
    const was = this.frame;
    placed(was, o, (this.frame = matrix()));
    fn(this);
    this.frame = was;
    return this;
  }

  private begin(s: Surf, o?: Place): void {
    const { e } = this;
    placed(this.frame, o, e);
    this.inv = 1 / Math.hypot(e[0]!, e[1]!, e[2]!);
    this.dress(s);
  }
  private dress(s: Surf): void {
    this.cr = (s.c >> 16) & 255;
    this.cg = (s.c >> 8) & 255;
    this.cb = s.c & 255;
    this.ca = Math.round((s.p ?? 1) * 255);
    this.s0 = Math.round(s.r * 255);
    this.s1 = Math.round(s.m * 255);
    this.s2 = Math.round((s.k ?? 0) * 255);
    this.s3 = (s.g ?? 0) * 8 + 4;
  }

  private reserve(v: number, i: number): void {
    if (this.nv + v > this.pos.length / 3) {
      const n = Math.max(this.nv + v, Math.ceil((this.pos.length / 3) * 1.8));
      grow = Math.max(1 << 12, Math.min(1 << 16, n >> 1));
      const cp = <T extends Float32Array | Int8Array | Uint8Array>(a: T, k: number): T => {
        const b = new (a.constructor as new (n: number) => T)(n * k);
        b.set(a);
        return b;
      };
      this.pos = cp(this.pos, 3);
      this.nor = cp(this.nor, 4);
      this.col = cp(this.col, 4);
      this.srf = cp(this.srf, 4);
      this.uv = cp(this.uv, 2);
    }
    if (this.ni + i > this.idx.length) {
      const b = new Uint32Array(Math.max(this.ni + i, Math.ceil(this.idx.length * 1.8)));
      b.set(this.idx);
      this.idx = b;
    }
  }

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, w = 0): number {
    const e = this.e;
    const i = this.nv++;
    const p = this.pos;
    p[i * 3] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
    p[i * 3 + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
    p[i * 3 + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
    const k = this.inv * 127;
    const n = this.nor;
    n[i * 4] = Math.round((e[0]! * nx + e[4]! * ny + e[8]! * nz) * k);
    n[i * 4 + 1] = Math.round((e[1]! * nx + e[5]! * ny + e[9]! * nz) * k);
    n[i * 4 + 2] = Math.round((e[2]! * nx + e[6]! * ny + e[10]! * nz) * k);
    const c = this.col;
    c[i * 4] = this.cr;
    c[i * 4 + 1] = this.cg;
    c[i * 4 + 2] = this.cb;
    c[i * 4 + 3] = this.ca;
    const s = this.srf;
    s[i * 4] = this.s0;
    s[i * 4 + 1] = this.s1;
    s[i * 4 + 2] = this.s2;
    s[i * 4 + 3] = this.s3;
    this.uv[i * 2] = u;
    this.uv[i * 2 + 1] = w;
    return i;
  }

  private t(a: number, b: number, c: number): void {
    const i = this.idx;
    i[this.ni++] = a;
    i[this.ni++] = b;
    i[this.ni++] = c;
  }
  private q(a: number, b: number, c: number, d: number): void {
    this.t(a, b, c);
    this.t(a, c, d);
  }

  /** A solid from an outline, standing on z = 0 and `t` thick. */
  prism(outline: readonly V2[], t: number, s: Surf, o: PrismOpts = {}): this {
    if (this.plan) return this.note(() => this.prism(outline, t, s, o));
    this.begin(s, o);
    const bevel = Math.min(o.bevel ?? 1, t * 0.49);
    const rounds = bevel > 0 ? (o.round ?? (bevel > 3 ? 3 : 1)) : 0;
    const crease = Math.cos(((o.crease ?? 32) * Math.PI) / 180);
    const loops = [ccw(outline), ...(o.holes ?? []).map(cw)];
    /** the outline of the face, and of each hole in it, one after the other */
    const caps: number[] = [];
    const holes: number[] = [];
    const capIds: number[][] = [];
    const backIds: number[][] = [];
    for (const L of loops) {
      const n = L.length;
      this.reserve(n * (2 * (rounds + 2) + 2), n * 6 * (rounds + 2) + n * 12);
      const ex: number[] = [];
      const ey: number[] = [];
      for (let i = 0; i < n; i++) {
        const a = L[i]!;
        const b = L[(i + 1) % n]!;
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        ex.push(dy / l);
        ey.push(-dx / l);
      }
      // for each corner: the normal seen from the edge before it and from the edge after it
      const before: number[][] = [];
      const after: number[][] = [];
      const rings = rounds + 2;
      const inset: V2[] = [];
      if (o.side) this.dress(o.side);
      for (let i = 0; i < n; i++) {
        const j = (i + n - 1) % n;
        const dot = ex[j]! * ex[i]! + ey[j]! * ey[i]!;
        let mx = ex[j]! + ex[i]!;
        let my = ey[j]! + ey[i]!;
        const k = 1 / Math.max(0.35, 1 + dot);
        mx *= k;
        my *= k;
        inset.push([mx, my]);
        const smooth = dot > crease;
        const ln = Math.hypot(mx, my) || 1;
        const ring = (nx: number, ny: number): number[] => {
          const ids: number[] = [];
          const [x, y] = L[i]!;
          ids.push(this.v(x, y, 0, nx, ny, 0, 0, 0));
          for (let r = 0; r <= rounds; r++) {
            const a = rounds ? (r / rounds) * (Math.PI / 2) : 0;
            const off = bevel * (1 - Math.cos(a));
            ids.push(this.v(x - mx * off, y - my * off, t - bevel + bevel * Math.sin(a), nx * Math.cos(a), ny * Math.cos(a), Math.sin(a), 0, rounds ? r / rounds : 0));
          }
          return ids;
        };
        if (smooth) {
          const r = ring(mx / ln, my / ln);
          before.push(r);
          after.push(r);
        } else {
          before.push(ring(ex[j]!, ey[j]!));
          after.push(ring(ex[i]!, ey[i]!));
        }
      }
      for (let i = 0; i < n; i++) {
        const a = after[i]!;
        const b = before[(i + 1) % n]!;
        for (let r = 0; r + 1 < rings; r++) this.q(a[r]!, b[r]!, b[r + 1]!, a[r + 1]!);
        // a hard corner's bevel leaves a sliver between its two halves
        const p = before[i]!;
        const c = after[i]!;
        if (p !== c && rounds) for (let r = 1; r + 1 < rings; r++) this.q(p[r]!, c[r]!, c[r + 1]!, p[r + 1]!);
      }
      const ids: number[] = [];
      const bids: number[] = [];
      if (o.side) this.dress(s);
      if (caps.length) holes.push(caps.length / 2);
      for (let i = 0; i < n; i++) {
        const x = L[i]![0] - inset[i]![0] * bevel;
        const y = L[i]![1] - inset[i]![1] * bevel;
        caps.push(x, y);
        ids.push(this.v(x, y, t, 0, 0, 1, 0, 1));
        if (o.back) bids.push(this.v(L[i]![0], L[i]![1], 0, 0, 0, -1));
      }
      capIds.push(ids);
      backIds.push(bids);
    }
    const flat = capIds.flat();
    const flatBack = backIds.flat();
    const { dish } = o as SlabOpts;
    if (dish) return this.hollow(caps, t, dish);
    const faces = earcut(caps, holes);
    this.reserve(0, faces.length * 2);
    for (let i = 0; i < faces.length; i += 3) {
      const [p, q, r] = [faces[i]!, faces[i + 1]!, faces[i + 2]!];
      this.t(flat[p]!, flat[q]!, flat[r]!);
      if (o.back) this.t(flatBack[r]!, flatBack[q]!, flatBack[p]!);
    }
    return this;
  }

  /** A face that sinks in toward its middle: rings of its outline, each smaller and deeper. */
  private hollow(outline: readonly number[], t: number, deep: number): this {
    const n = outline.length / 2;
    const RINGS = 3;
    let [X, Y] = [0, 0];
    for (let i = 0; i < n; i++) {
      X = Math.max(X, Math.abs(outline[i * 2]!));
      Y = Math.max(Y, Math.abs(outline[i * 2 + 1]!));
    }
    this.reserve(n * RINGS + 1, n * RINGS * 6);
    const middle = this.v(0, 0, t - deep, 0, 0, 1, 0, 1);
    let last: number[] = [];
    for (let k = 0; k < RINGS; k++) {
      const s = 1 - k / RINGS;
      const ring = Array.from({ length: n }, (_, i) => {
        const x = outline[i * 2]! * s;
        const y = outline[i * 2 + 1]! * s;
        const nx = (-2 * deep * x) / (X * X);
        const ny = (-2 * deep * y) / (Y * Y);
        const l = Math.hypot(nx, ny, 1);
        return this.v(x, y, t - deep * (1 - s * s), nx / l, ny / l, 1 / l, 0, 1);
      });
      for (let i = 0; i < n && k; i++) this.q(last[i]!, last[(i + 1) % n]!, ring[(i + 1) % n]!, ring[i]!);
      last = ring;
    }
    for (let i = 0; i < n; i++) this.t(last[i]!, last[(i + 1) % n]!, middle);
    return this;
  }

  /** A plate with round corners, standing on z = 0, centered on x and y. */
  slab(w: number, h: number, t: number, s: Surf, o: SlabOpts = {}): this {
    if (!o.holes?.length && !(o.r && o.r > 0.6)) return this.box(w, h, t, s, { ...o, at: [o.at?.[0] ?? 0, o.at?.[1] ?? 0, (o.at?.[2] ?? 0) + t / 2], bevel: o.bevel ?? 1 }, o.rot ? 'base' : undefined);
    const bevel = o.bevel ?? 1;
    const at = { ...o, bevel: Math.max(bevel, Math.min(bevel * SOFT, (o.r ?? 0) * 0.9, t * 0.45)) };
    return this.prism(rrect(w, h, o.r ?? 0), t, s, at);
  }

  /** A block centered on its middle. 24 corners and 44 triangles, edges softened. */
  box(w: number, h: number, d: number, s: Surf, o: Place & { bevel?: number } = {}, from?: 'base'): this {
    if (from === 'base') {
      // (turned about the middle of its base, as a slab is)
      return this.in({ at: [o.at![0], o.at![1], o.at![2] - d / 2], rot: o.rot }, (b) => void b.box(w, h, d, s, { at: [0, 0, d / 2], bevel: o.bevel }));
    }
    if (this.plan) return this.note(() => this.box(w, h, d, s, o));
    this.begin(s, o);
    this.reserve(24, 132);
    const sharp = o.bevel ?? 1;
    const b = Math.min(Math.max(sharp, Math.min(sharp * SOFT, w * 0.22, h * 0.22, d * 0.3)), w * 0.49, h * 0.49, d * 0.49);
    const X = w / 2;
    const Y = h / 2;
    const Z = d / 2;
    const id = new Array<number>(24);
    for (let c = 0; c < 8; c++) {
      const sx = c & 1 ? 1 : -1;
      const sy = c & 2 ? 1 : -1;
      const sz = c & 4 ? 1 : -1;
      id[c * 3] = this.v(sx * X, sy * (Y - b), sz * (Z - b), sx, 0, 0);
      id[c * 3 + 1] = this.v(sx * (X - b), sy * Y, sz * (Z - b), 0, sy, 0, 1, 0);
      id[c * 3 + 2] = this.v(sx * (X - b), sy * (Y - b), sz * Z, 0, 0, sz, 0, 1);
      if (sx * sy * sz > 0) this.t(id[c * 3]!, id[c * 3 + 1]!, id[c * 3 + 2]!);
      else this.t(id[c * 3]!, id[c * 3 + 2]!, id[c * 3 + 1]!);
    }
    const bit = [1, 2, 4];
    for (let a = 0; a < 3; a++) {
      const u = bit[(a + 1) % 3]!;
      const w2 = bit[(a + 2) % 3]!;
      const f = (c: number) => id[c * 3 + a]!;
      this.q(f(bit[a]!), f(bit[a]! | u), f(bit[a]! | u | w2), f(bit[a]! | w2));
      this.q(f(0), f(w2), f(u | w2), f(u));
      // edges parallel to axis a, between the faces of the other two axes
      const p = (a + 1) % 3;
      const r = (a + 2) % 3;
      for (let k = 0; k < 4; k++) {
        const c = (k & 1 ? u : 0) | (k & 2 ? w2 : 0);
        const flip = !((k & 1 ? 1 : 0) ^ (k & 2 ? 1 : 0));
        const c1 = c | bit[a]!;
        if (flip) this.q(id[c * 3 + p]!, id[c * 3 + r]!, id[c1 * 3 + r]!, id[c1 * 3 + p]!);
        else this.q(id[c * 3 + p]!, id[c1 * 3 + p]!, id[c1 * 3 + r]!, id[c * 3 + r]!);
      }
    }
    return this;
  }

  /**
   * A turned part. The profile is [radius, z] from the back to the front, about the z axis.
   * Corners get a small bevel, so a profile can be written as it would be drawn.
   */
  lathe(profile: readonly V2[], s: Surf, o: LatheOpts = {}): this {
    if (this.plan) return this.note(() => this.lathe(profile, s, o));
    this.begin(s, o);
    const bevel = o.bevel ?? 0.7;
    const rmax = profile.reduce((a, p) => Math.max(a, p[0]), 0);
    const segs = o.segs ?? Math.max(10, Math.min(72, Math.round(8 + rmax * 0.75)));
    const from = o.from ?? 0;
    const to = o.to ?? Math.PI * 2;
    // points with their normals, in strips that share no normal across a hard corner
    const pts: [r: number, z: number, nr: number, nz: number, mark: number][] = [];
    const N = profile.length;
    const seg = (i: number): [number, number, number] => {
      const a = profile[i]!;
      const b = profile[i + 1]!;
      const dr = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dr, dz) || 1;
      return [dz / l, -dr / l, l];
    };
    let mark = 0;
    for (let i = 0; i < N; i++) {
      const [r, z] = profile[i]!;
      const a = i > 0 ? seg(i - 1) : null;
      const b = i < N - 1 ? seg(i) : null;
      if (!a) pts.push([r, z, b![0], b![1], mark]);
      else if (!b) pts.push([r, z, a[0], a[1], mark]);
      else if (a[0] * b[0] + a[1] * b[1] > 0.88) {
        const nx = a[0] + b[0];
        const nz = a[1] + b[1];
        const l = Math.hypot(nx, nz);
        pts.push([r, z, nx / l, nz / l, mark]);
      } else {
        const ba = Math.min(bevel, a[2] * 0.45);
        const bb = Math.min(bevel, b[2] * 0.45);
        // back along the first segment, on along the second
        pts.push([r + a[1] * ba, z - a[0] * ba, a[0], a[1], mark]);
        mark = 1 - mark;
        pts.push([r - b[1] * bb, z + b[0] * bb, b[0], b[1], mark]);
      }
    }
    const R = pts.length;
    this.reserve(R * (segs + 1), R * segs * 6);
    const base = this.nv;
    for (const [r, z, nr, nz, u] of pts)
      for (let k = 0; k <= segs; k++) {
        const a = from + ((to - from) * k) / segs;
        const c = Math.cos(a);
        const d = Math.sin(a);
        this.v(Math.max(0, r) * c, Math.max(0, r) * d, z, nr * c, nr * d, nz, u);
      }
    for (let j = 0; j + 1 < R; j++)
      for (let k = 0; k < segs; k++) {
        const a = base + j * (segs + 1) + k;
        this.q(a, a + 1, a + segs + 2, a + segs + 1);
      }
    return this;
  }

  /** A round bar standing on z = 0 along the z axis (turn it with `rot`). */
  cyl(r: number, len: number, s: Surf, o: LatheOpts & { bore?: number; back?: boolean } = {}): this {
    const b = o.bore ?? 0;
    const p: V2[] = [];
    if (o.back) p.push([b, 0]);
    p.push([r, 0], [r, len], [b, len]);
    if (b > 0) p.push([b, Math.max(0, len - Math.max(len, b * 2))]);
    return this.lathe(p, s, o);
  }

  /** A straight bar between two points. */
  rod(a: V3, b: V3, r: number, s: Surf, o: { segs?: number } = {}): this {
    const d = sub(b, a);
    const len = Math.hypot(...d);
    if (len < 1e-3) return this;
    const [x, y, z] = [d[0] / len, d[1] / len, d[2] / len];
    // the shortest turn that takes the z axis there
    const k = 1 / (1 + z);
    const turn = z < -0.99999 ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, ...a, 1] : [1 - k * x * x, -k * x * y, -x, 0, -k * x * y, 1 - k * y * y, -y, 0, x, y, z, 0, ...a, 1];
    const was = this.frame;
    multiply((this.frame = matrix()), was, turn);
    this.lathe([[0, 0], [r, 0], [r, len], [0, len]], s, { segs: o.segs ?? Math.max(8, Math.min(20, Math.round(7 + r * 1.2))), bevel: Math.min(0.8, r * 0.3) });
    this.frame = was;
    return this;
  }

  /** A bent bar, pipe or cable through these points. */
  tube(points: readonly V3[], r: number, s: Surf, o: TubeOpts = {}): this {
    if (this.plan) return this.note(() => this.tube(points, r, s, o));
    this.begin(s, o);
    const n = points.length;
    if (n < 2) return this;
    const radial = o.radial ?? Math.max(6, Math.min(16, Math.round(6 + r)));
    const closed = o.closed ?? false;
    this.reserve((n + (closed ? 1 : 2)) * (radial + 1) + 2, (n + 1) * radial * 6);
    const P = points;
    const T = P.map((_, i) => norm(sub(P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!, P[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!)));
    // the first ring's "up": as close to z as the tangent allows
    let U = along([0, 0, 1], T[0]!, -T[0]![2]);
    if (dot(U, U) < 1e-4) U = along([1, 0, 0], T[0]!, -T[0]![0]);
    const count = closed ? n + 1 : n;
    const base = this.nv;
    for (let i = 0; i < count; i++) {
      const p = P[i % n]!;
      const t = T[i % n]!;
      U = norm(along(U, t, -dot(U, t)));
      const W: V3 = [t[1] * U[2] - t[2] * U[1], t[2] * U[0] - t[0] * U[2], t[0] * U[1] - t[1] * U[0]];
      for (let k = 0; k <= radial; k++) {
        const a = (k / radial) * Math.PI * 2;
        const c = Math.cos(a);
        const d = Math.sin(a);
        const nx = U[0] * c + W[0] * d;
        const ny = U[1] * c + W[1] * d;
        const nz = U[2] * c + W[2] * d;
        this.v(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r, nx, ny, nz);
      }
    }
    for (let i = 0; i + 1 < count; i++)
      for (let k = 0; k < radial; k++) {
        const a = base + i * (radial + 1) + k;
        this.q(a, a + 1, a + radial + 2, a + radial + 1);
      }
    if (!closed && o.caps !== false) {
      for (const end of [0, n - 1]) {
        const p = P[end]!;
        const t = T[end]!;
        const g = end ? 1 : -1;
        const c = this.v(p[0] + t[0] * g * r * 0.35, p[1] + t[1] * g * r * 0.35, p[2] + t[2] * g * r * 0.35, t[0] * g, t[1] * g, t[2] * g);
        const ring = base + end * (radial + 1);
        for (let k = 0; k < radial; k++) {
          if (end) this.t(c, ring + k, ring + k + 1);
          else this.t(c, ring + k + 1, ring + k);
        }
      }
    }
    return this;
  }

  ball(r: number, s: Surf, o: Place & { segs?: number } = {}): this {
    if (this.plan) return this.note(() => this.ball(r, s, o));
    const n = o.segs ?? Math.max(10, Math.min(40, Math.round(10 + r)));
    const p: V2[] = [];
    for (let i = 0; i <= n / 2; i++) {
      const a = -Math.PI / 2 + (i / Math.floor(n / 2)) * Math.PI;
      p.push([r * Math.cos(a), r * Math.sin(a)]);
    }
    // (a sphere's normals are its own points: smoother than the lathe's averages)
    this.begin(s, o);
    this.reserve(p.length * (n + 1), p.length * n * 6);
    const base = this.nv;
    for (const [pr, pz] of p)
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * Math.PI * 2;
        this.v(pr * Math.cos(a), pr * Math.sin(a), pz, (pr / r) * Math.cos(a), (pr / r) * Math.sin(a), pz / r);
      }
    for (let j = 0; j + 1 < p.length; j++)
      for (let k = 0; k < n; k++) {
        const a = base + j * (n + 1) + k;
        this.q(a, a + 1, a + n + 2, a + n + 1);
      }
    return this;
  }

  /** A gear standing on z = 0. Its teeth start at angle 0. */
  gear(g: GearSpec, s: Surf, o: Place & { bevel?: number; hubSurf?: Surf } = {}): this {
    this.teeth = Math.max(this.teeth, g.teeth);
    const m = (2 * g.r) / g.teeth;
    const root = g.r - m * 1.12;
    const rim = g.rim ?? Math.max(4, g.r * 0.12);
    const hub = g.hub ?? Math.max(5, g.r * 0.24);
    const bore = g.bore ?? hub * 0.45;
    const holes: V2[][] = [circle(bore)];
    if (g.spokes && root - rim > hub + 4) holes.push(...spokeHoles(g.spokes, hub, root - rim, g.spokeWidth ?? Math.max(2, g.r * 0.05), Math.min(8, g.r * 0.08)));
    return this.in(o, (b) => {
      b.prism(gearOutline(g.teeth, g.r), g.t, s, { holes, bevel: o.bevel ?? Math.min(1, m * 0.18), back: true, crease: 26 });
      // the hub stands a little proud on both sides
      b.lathe([[hub * 0.98, -g.t * 0.3], [hub * 0.98, g.t * 1.3], [bore, g.t * 1.3], [bore, -g.t * 0.3]], o.hubSurf ?? s, { bevel: 0.8 });
    });
  }

  /**
   * A screw thread about the z axis, from z = 0, with its core. It is a right-hand one: a nut that
   * is kept from turning moves on by `lead` with each turn (screwTurn in mechanics.ts).
   */
  thread(r: number, lead: number, length: number, s: Surf, o: Place & { deep?: number; segs?: number } = {}): this {
    const deep = o.deep ?? Math.min(lead * 0.42, r * 0.34);
    const segs = o.segs ?? 14;
    const core = r - deep;
    if (this.plan) return this.note(() => this.thread(r, lead, length, s, o));
    this.begin(s, o);
    // ground, flank, crest, flank: where each begins along one turn, and its radius
    const turn = [[0, core, 0], [0.32, core, 0], [0.5, r, 1], [0.82, r, 1], [1, core, 0]] as const;
    const last = Math.ceil((length / lead) * segs);
    this.reserve((last + segs + 1) * 8, (last + segs) * 24);
    let was: number[] = [];
    for (let k = -segs; k <= last; k++) {
      const a = (k / segs) * Math.PI * 2;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      const now: number[] = [];
      for (let i = 0; i < 4; i++) {
        const [f0, r0, m0] = turn[i]!;
        const [f1, r1, m1] = turn[i + 1]!;
        const dz = (f1 - f0) * lead;
        const l = Math.hypot(dz, r1 - r0);
        const [nr, nz] = [dz / l, (r0 - r1) / l];
        const at = (f: number) => Math.min(length, Math.max(0, (k / segs + f) * lead));
        now.push(this.v(r0 * c, r0 * d, at(f0), nr * c, nr * d, nz, m0), this.v(r1 * c, r1 * d, at(f1), nr * c, nr * d, nz, m1));
      }
      for (let i = 0; i < 8 && was.length; i += 2) this.q(was[i]!, now[i]!, now[i + 1]!, was[i + 1]!);
      was = now;
    }
    return this;
  }

  /** A cap screw with a hex socket, head up. `r` is the radius of the head. */
  screw(x: number, y: number, z: number, r: number, s: Surf = M.black): this {
    const h = r * 0.8;
    const hex = Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2 + (((x * 7.3 + y * 3.1) % 6) + 6);
      return [r * 0.52 * Math.cos(a), r * 0.52 * Math.sin(a)] as V2;
    });
    this.prism(circle(r, 0, 0, Math.max(12, Math.round(10 + r))), h, s, { at: [x, y, z], holes: [hex], bevel: r * 0.16 });
    // the bottom of the socket
    return this.prism(hex, h * 0.25, { c: 0x0c0d0f, r: 0.6, m: 0.4 }, { at: [x, y, z], bevel: 0 });
  }

  /** A helix about the z axis from z = 0: a spring, a screw thread, a spiral of rail. */
  helix(r: number, wire: number, length: number, turns: number, s: Surf, o: Place & { radial?: number; step?: number; phase?: number } = {}): this {
    const n = Math.max(8, Math.round(Math.abs(turns) * (o.step ?? 22)));
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (o.phase ?? 0) + (i / n) * turns * Math.PI * 2;
      pts.push([r * Math.cos(a), r * Math.sin(a), (i / n) * length]);
    }
    return this.tube(pts, wire, s, { ...o, radial: o.radial ?? 8 });
  }

  /** Solid letters standing on z = 0, baseline at y = 0. `size` is the em in pixels. */
  letters(text: string, size: number, depth: number, s: Surf, o: PrismOpts & { align?: 'left' | 'center' | 'right'; track?: number } = {}): this {
    const line = layout(text, o.track ?? 0);
    const dx = o.align === 'center' ? -line.width / 2 : o.align === 'right' ? -line.width : 0;
    return this.in(o, (b) => {
      for (const { ch, x } of line)
        for (const g of letter(ch)) {
          const f = (p: V2): V2 => [(p[0] + x + dx) * size, p[1] * size];
          b.prism(g.outer.map(f), depth, s, { holes: g.holes.map((h) => h.map(f)), bevel: o.bevel ?? Math.min(1.2, size * 0.02), crease: 28, side: o.side ?? s });
        }
    });
  }

  /**
   * A printed line, laid over whatever is there. The baseline is at y = 0 and the print lies
   * just above z: give the z of the surface it is printed on.
   */
  label(text: string, size: number, o: LabelOpts = {}): this {
    if (!this.labels) return this;
    const g = this.labels.get(text, o.weight ?? 600, o.track ?? 0, size).hold();
    let k = size;
    if (o.max && g.w * k > o.max) k = o.max / g.w;
    const w = g.w * k;
    const x0 = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
    const pad = g.pad * k;
    this.held.push(g);
    const p = (this.prints ??= new Builder(null));
    p.frame = [...this.frame];
    p.begin({ c: M.inks[o.ink ?? 'dark'], r: 0.55, m: 0 }, o);
    p.reserve(4, 6);
    const top = g.top * k + pad;
    const bot = -g.bot * k - pad;
    p.q(
      p.v(x0 - pad, bot, 0.25, 0, 0, 1, g.u0, g.v1),
      p.v(x0 + w + pad, bot, 0.25, 0, 0, 1, g.u1, g.v1),
      p.v(x0 + w + pad, top, 0.25, 0, 0, 1, g.u1, g.v0),
      p.v(x0 - pad, top, 0.25, 0, 0, 1, g.u0, g.v0),
    );
    return this;
  }
  /** the labels printed so far: they are drawn separately, over the solids */
  prints: Builder | null = null;
  readonly held: Print[] = [];

  /** A sheet 1 px square that takes its text from the copy it is drawn for (Copies.print). */
  blank(ink: Ink = 'dark'): this {
    return this.sheet(1, 1, { c: M.inks[ink], r: 0.55, m: 0 });
  }

  /** A flat sheet facing the viewer with texture coordinates 0 to 1 (for pictures). */
  sheet(w: number, h: number, s: Surf, o: Place = {}): this {
    if (this.plan) return this.note(() => this.sheet(w, h, s, o));
    this.begin(s, o);
    this.reserve(4, 6);
    this.q(this.v(-w / 2, -h / 2, 0, 0, 0, 1, 0, 0), this.v(w / 2, -h / 2, 0, 0, 0, 1, 1, 0), this.v(w / 2, h / 2, 0, 0, 0, 1, 1, 1), this.v(-w / 2, h / 2, 0, 0, 0, 1, 0, 1));
    return this;
  }

  /** The finished solid (`into` one that was waiting for it). The builder can be thrown away after that. */
  geometry(g = new Geometry()): Geometry {
    this.work();
    const n = this.nv;
    // The last part goes first: what is built later stands in front of what was there, and a
    // pixel that is covered already costs nothing (see Stage.render).
    const all = this.idx.subarray(0, this.ni).reverse();
    for (let i = 0; i < all.length; i += 3) [all[i], all[i + 2]] = [all[i + 2]!, all[i]!];
    g.index = n < 65536 ? new Uint16Array(all) : new Uint32Array(all);
    g.set('position', new Attribute(new Store(this.pos.slice(0, n * 3)), 3));
    g.set('normal', new Attribute(new Store(this.nor.slice(0, n * 4)), 4));
    g.set('aCol', new Attribute(new Store(this.col.slice(0, n * 4)), 4));
    g.set('aSrf', new Attribute(new Store(this.srf.slice(0, n * 4)), 4));
    g.set('aUv', new Attribute(new Store(this.uv.slice(0, n * 2)), 2));
    if (this.teeth) g.userData.teeth = this.teeth;
    return g;
  }
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** `a`, and from there `k` times `d` */
const along = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
