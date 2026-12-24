/**
 * Printed lettering. Every label on the wall is drawn once into one texture, in white on black;
 * the shader reads it as ink coverage, so the same print can be dark, light or red.
 *
 * The texture lives on the graphics card only. A new label is drawn on a small sheet and copied
 * into its place with the next picture, so a word nobody has seen yet costs next to nothing.
 * A label that is no longer shown stays where it is, in case it is wanted again, until the room
 * runs out. Then the ones that have been out of sight the longest make way.
 */
import type { Gl } from './gl';

const HEIGHT = 4096;
/**
 * Smaller and smaller copies of the texture are kept for print that is seen small. Labels stand on
 * a grid that fits the smallest copy, so a new one only changes its own place in each of them.
 */
const COPIES = 4;
const GRID = 1 << (COPIES - 1);
export const FACE = '"Instrument Sans", "Instrument Fallback", system-ui, sans-serif';

/** A stretch of a shelf: a label stands there, or there is room for one. */
interface Spot {
  x: number;
  w: number;
  print: Print | null;
}
/** One row of the texture, taken up from end to end by its spots. */
interface Shelf {
  y: number;
  h: number;
  spots: Spot[];
}

/** A printed line, measured in ems. */
export class Print {
  /** where it is in the texture; only good while somebody holds it */
  u0 = 0;
  v0 = 0;
  u1 = 0;
  v1 = 0;
  /** how many places on the wall show it */
  users = 0;
  /** when it was last let go */
  last = 0;
  placed = false;

  constructor(
    private readonly home: Labels,
    readonly text: string,
    /** size of the letters in the texture */
    readonly em: number,
    readonly weight: number,
    readonly track: number,
    /** advance width */
    readonly w: number,
    /** how far the sheet reaches beyond the letters */
    readonly pad: number,
    /** above and below the baseline */
    readonly top: number,
    readonly bot: number,
  ) {}

  /** Call this before reading its place in the texture, and `drop` once nothing shows it there. */
  hold(): this {
    this.users++;
    if (!this.placed) this.home.place(this);
    return this;
  }
  drop(): void {
    this.users--;
    this.last = this.home.now++;
  }
}

export class Labels {
  readonly texture: WebGLTexture;
  /** how wide the texture is */
  readonly width: number;
  /** the sizes of the letters in it, for small print up to headings on a machine */
  private readonly ems: readonly number[];
  private readonly ctx: CanvasRenderingContext2D;
  /** where the smaller copies are made */
  private readonly small: CanvasRenderingContext2D;
  private readonly made = new Map<string, Print>();
  private readonly shelves: Shelf[] = [];
  private bottom = 0;
  /** the labels on each shelf that are not in the texture yet, and the stretches to wipe */
  private readonly fresh = new Map<Shelf, Spot[]>();
  /** counts up whenever a label is let go */
  now = 1;

  /** `density` is how many pixels the screen has for each px. */
  constructor(
    private readonly g: Gl,
    density: number,
  ) {
    // (half as large again as they are seen: sharp strokes need more than one point for each pixel)
    const fine = density > 1.6;
    this.width = fine ? 4096 : 2048;
    this.ems = [15, 22, 30, 50].map((px) => Math.min(136, Math.max(32, Math.round((px * 1.5 * Math.min(3, density)) / 2) * 2)));
    if (!fine) this.ems = [32, 42, 54, 88];
    // the tallest line there can be
    const tall = Math.ceil(this.ems[3]! * 1.5);
    const sheet = (width: number, height: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      // (kept in ordinary memory: it is read out as soon as it is drawn)
      return canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
    };
    this.ctx = sheet(this.width, tall);
    this.small = sheet(this.width / 2, Math.ceil(tall / 2));
    const { gl } = g;
    this.texture = gl.createTexture();
    g.edit(this.texture);
    // (it starts out black, which is no ink)
    gl.texStorage2D(gl.TEXTURE_2D, COPIES, gl.R8, this.width, HEIGHT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  }

  /** The print of a line. `px` is the size it will be shown at, in CSS pixels. */
  get(text: string, weight = 600, track = 0, px = 16): Print {
    const em = this.ems[px <= 15 ? 0 : px <= 22 ? 1 : px <= 30 ? 2 : 3]!;
    const key = `${em}|${weight}|${track}|${text}`;
    const hit = this.made.get(key);
    if (hit) return hit;
    this.type(em, weight, track);
    const w = this.ctx.measureText(text).width;
    const pad = Math.ceil(em * 0.12) + 2;
    const p = new Print(this, text, em, weight, track, w / em, pad / em, Math.ceil(em * 0.8) / em, Math.ceil(em * 0.26) / em);
    this.made.set(key, p);
    return p;
  }
  private type(em: number, weight: number, track: number): void {
    this.ctx.font = `${weight} ${em}px ${FACE}`;
    this.ctx.letterSpacing = `${track * em}px`;
  }

  /** Finds room for a label (Print.hold does this). */
  place(p: Print): void {
    const px = (ems: number) => Math.round(ems * p.em);
    const grid = (v: number) => Math.ceil(v / GRID) * GRID;
    const tall = px(p.top) + px(p.bot) + px(p.pad) * 2;
    const w = grid(Math.ceil(p.w * p.em - 1e-6) + px(p.pad) * 2);
    const h = grid(tall);
    const found = this.room(w, h);
    if (!found) {
      console.warn('[wall] the label texture is full:', p.text);
      return;
    }
    const [shelf, i] = found;
    const spot = shelf.spots[i]!;
    if (spot.w > w) shelf.spots.splice(i + 1, 0, { x: spot.x + w, w: spot.w - w, print: null });
    spot.w = w;
    spot.print = p;
    this.send(shelf, spot);
    p.placed = true;
    p.u0 = spot.x / this.width;
    p.v0 = shelf.y / HEIGHT;
    p.u1 = (spot.x + px(p.pad) * 2 + p.w * p.em) / this.width;
    p.v1 = (shelf.y + tall) / HEIGHT;
  }

  private send(shelf: Shelf, spot: Spot): void {
    if (!this.fresh.has(shelf)) this.fresh.set(shelf, []);
    this.fresh.get(shelf)!.push({ ...spot });
  }

  private room(w: number, h: number): [Shelf, number] | null {
    if (w > this.width) return null;
    const rows = this.shelves.filter((s) => s.h === h);
    for (const s of rows) {
      const i = s.spots.findIndex((q) => !q.print && q.w >= w);
      if (i >= 0) return [s, i];
    }
    if (this.bottom + h <= HEIGHT) {
      const s: Shelf = { y: this.bottom, h, spots: [{ x: 0, w: this.width, print: null }] };
      this.bottom += h;
      this.shelves.push(s);
      return [s, 0];
    }
    // clear the neighbors that together leave room, and that nobody has shown for the longest time
    let best: [Shelf, number, number] | null = null;
    let least = Infinity;
    for (const s of rows)
      for (let a = 0; a < s.spots.length; a++) {
        let wide = 0;
        let last = 0;
        for (let b = a; b < s.spots.length && last < least; b++) {
          const q = s.spots[b]!;
          if (q.print?.users) break;
          wide += q.w;
          last = Math.max(last, q.print?.last ?? 0);
          if (wide < w || last >= least) continue;
          [best, least] = [[s, a, b], last];
          break;
        }
      }
    if (!best) return null;
    const [s, a, b] = best;
    const gone = s.spots.slice(a, b + 1);
    for (const q of gone) if (q.print) q.print.placed = false;
    const free: Spot = { x: gone[0]!.x, w: gone.reduce((sum, q) => sum + q.w, 0), print: null };
    s.spots.splice(a, gone.length, free);
    // (what is left of a longer label would show beside a shorter one)
    this.send(s, free);
    return [s, a];
  }

  /** Copies the new labels into the texture. */
  flush(): void {
    if (!this.fresh.size) return;
    // the ones that stand side by side go over together
    const runs: { shelf: Shelf; spots: Spot[] }[] = [];
    for (const [shelf, spots] of this.fresh) {
      let end = -1;
      let from = 0;
      for (const q of spots) {
        if (q.x !== end || q.x + q.w - from > this.width) {
          runs.push({ shelf, spots: [] });
          from = q.x;
        }
        runs[runs.length - 1]!.spots.push(q);
        end = q.x + q.w;
      }
    }
    this.fresh.clear();
    const { ctx, small, g } = this;
    const { gl } = g;
    g.edit(this.texture);
    for (const { shelf, spots } of runs) {
      const x0 = spots[0]!.x;
      const last = spots[spots.length - 1]!;
      const w = last.x + last.w - x0;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, shelf.h);
      ctx.fillStyle = '#fff';
      for (const { x, print: p } of spots) {
        if (!p) continue;
        this.type(p.em, p.weight, p.track);
        ctx.fillText(p.text, x - x0 + p.pad * p.em, (p.pad + p.top) * p.em);
      }
      // the drawing itself, then half as large, and half of that
      for (let i = 0; i < COPIES; i++) {
        const k = 1 << i;
        if (i) small.drawImage(i > 1 ? small.canvas : ctx.canvas, 0, 0, (w / k) * 2, (shelf.h / k) * 2, 0, 0, w / k, shelf.h / k);
        gl.texSubImage2D(gl.TEXTURE_2D, i, x0 / k, shelf.y / k, w / k, shelf.h / k, gl.RED, gl.UNSIGNED_BYTE, (i ? small : ctx).canvas);
      }
    }
  }

  /** The share of the texture taken by labels that are on show. */
  get used(): number {
    let sum = 0;
    for (const s of this.shelves) for (const q of s.spots) if (q.print?.users) sum += q.w * s.h;
    return sum / (this.width * HEIGHT);
  }
}
