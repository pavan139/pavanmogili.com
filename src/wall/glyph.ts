/** Letter outlines (src/generated/glyphs.json) as closed polylines, ready to be made solid. */
import data from '../generated/glyphs.json';

export type V2 = [number, number];
type Raw = { upm: number; ascent: number; descent: number; cap: number; x: number; glyphs: Record<string, [number, string]>; kern: Record<string, number> };
const F = data as unknown as Raw;

export const METRICS = { ascent: F.ascent / F.upm, descent: F.descent / F.upm, cap: F.cap / F.upm, x: F.x / F.upm };

/** Signed area: positive when the points run counterclockwise. */
export const area = (p: readonly V2[]): number => {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j]![0] - p[i]![0]) * (p[j]![1] + p[i]![1]);
  return a / 2;
};

export const inside = (p: V2, poly: readonly V2[]): boolean => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
};

/** A solid outline (counterclockwise) and the holes in it (clockwise). */
export interface Outline {
  outer: V2[];
  holes: V2[][];
}

/** Is there an outline for it (or nothing to draw)? */
export const known = (ch: string): boolean => !ch.trim() || !!F.glyphs[ch];

const cache = new Map<string, Outline[]>();

/** The outlines of one letter at 1 unit = 1 em, baseline at y = 0, starting at x = 0. */
export function letter(ch: string, steps = 7): Outline[] {
  const key = ch + steps;
  const hit = cache.get(key);
  if (hit) return hit;
  const out = trace(F.glyphs[ch]?.[1] ?? '', F.upm, steps);
  cache.set(key, out);
  return out;
}

/** The outlines of a path of M, L, Q, C and Z with y up, where `unit` is 1. */
function trace(src: string, unit: number, steps: number): Outline[] {
  const loops: V2[][] = [];
  let cur: V2[] = [];
  let x = 0;
  let y = 0;
  for (const m of src.matchAll(/([MLQCZ])([^MLQCZ]*)/g)) {
    const n = m[2]!.trim() ? m[2]!.trim().split(/\s+/).map((v) => Number(v) / unit) : [];
    if (m[1] === 'M') {
      cur = [[n[0]!, n[1]!]];
      [x, y] = [n[0]!, n[1]!];
    } else if (m[1] === 'L') {
      cur.push([n[0]!, n[1]!]);
      [x, y] = [n[0]!, n[1]!];
    } else if (m[1] === 'Q') {
      const [cx, cy, ex, ey] = n as [number, number, number, number];
      // flatter curves need fewer points
      const bend = Math.abs((cx - x) * (ey - y) - (cy - y) * (ex - x)) / (Math.hypot(ex - x, ey - y) + 1e-6);
      const k = Math.max(1, Math.min(steps, Math.ceil(Math.sqrt(bend * 900))));
      for (let i = 1; i <= k; i++) {
        const t = i / k;
        const u = 1 - t;
        cur.push([u * u * x + 2 * u * t * cx + t * t * ex, u * u * y + 2 * u * t * cy + t * t * ey]);
      }
      [x, y] = [ex, ey];
    } else if (m[1] === 'C') {
      const [ax, ay, bx, by, ex, ey] = n as [number, number, number, number, number, number];
      const bend = Math.max(Math.hypot(ax - (2 * x + ex) / 3, ay - (2 * y + ey) / 3), Math.hypot(bx - (x + 2 * ex) / 3, by - (y + 2 * ey) / 3));
      const k = Math.max(1, Math.min(steps * 2, Math.ceil(Math.sqrt(bend * 700))));
      for (let i = 1; i <= k; i++) {
        const t = i / k;
        const u = 1 - t;
        const f = (p: number, a: number, b: number, q: number) => u * u * u * p + 3 * u * u * t * a + 3 * u * t * t * b + t * t * t * q;
        cur.push([f(x, ax, bx, ex), f(y, ay, by, ey)]);
      }
      [x, y] = [ex, ey];
    } else {
      const a = cur[0]!;
      const b = cur[cur.length - 1]!;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-5) cur.pop();
      if (cur.length > 2) loops.push(cur);
    }
  }
  // the biggest loop of a nest is solid, a loop inside it is a hole
  const sorted = loops.map((p) => ({ p, a: Math.abs(area(p)) })).sort((a, b) => b.a - a.a);
  const out: Outline[] = [];
  for (const { p } of sorted) {
    const host = out.find((o) => inside(p[0]!, o.outer));
    if (host) host.holes.push(area(p) > 0 ? [...p].reverse() : p);
    else out.push({ outer: area(p) < 0 ? [...p].reverse() : p, holes: [] });
  }
  return out;
}

/** The outlines of an SVG path of M, L, C and Z in a box of `size`, y down: 1 unit = the box, its middle at 0, 0. */
export const outlinesOf = (path: string, size: number): Outline[] =>
  trace(path, size, 7).map((o) => {
    const f = ([x, y]: V2): V2 => [x - 0.5, 0.5 - y];
    // (turned over, they run the other way around)
    return { outer: o.outer.map(f).reverse(), holes: o.holes.map((h) => h.map(f).reverse()) };
  });

export const advance = (ch: string): number => (ch === ' ' ? 0.25 : (F.glyphs[ch]?.[0] ?? 500) / F.upm);
export const kern = (a: string, b: string): number => (F.kern[a + b] ?? 0) / F.upm;

/** Where each letter of a line starts, in ems, and the width of the line. */
export function layout(text: string, track = 0): { ch: string; x: number }[] & { width: number } {
  const out = [] as unknown as { ch: string; x: number }[] & { width: number };
  let x = 0;
  for (let i = 0; i < text.length; i++) {
    if (i) x += kern(text[i - 1]!, text[i]!) + track;
    out.push({ ch: text[i]!, x });
    x += advance(text[i]!);
  }
  out.width = x;
  return out;
}
