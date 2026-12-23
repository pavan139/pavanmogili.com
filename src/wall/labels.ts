/**
 * Printed lettering. Every label on the wall is drawn once into one texture, in white on black;
 * the shader reads it as ink coverage, so the same print can be dark, light or red.
 *
 * The texture lives on the graphics card only. A new label is drawn on a small sheet and copied
 * into its place with the next picture, so a word nobody has seen yet costs next to nothing.
 * A label that is no longer shown stays where it is, in case it is wanted again, until the room
 * runs out. Then the ones that have been out of sight the longest make way.
 */
import { Box2, CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, UnsignedByteType, Vector2, type WebGLRenderer } from 'three';

const WIDTH = 2048;
const HEIGHT = 4096;
/** the tallest line */
const LINE = 128;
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
  readonly texture: DataTexture;
  private readonly sheet: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly made = new Map<string, Print>();
  private readonly shelves: Shelf[] = [];
  private bottom = 0;
  /** the labels on each shelf that are not in the texture yet, and the stretches to wipe */
  private readonly fresh = new Map<Shelf, Spot[]>();
  /** counts up whenever a label is let go */
  now = 1;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = LINE;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.sheet = new CanvasTexture(canvas);
    const t = new DataTexture(null, WIDTH, HEIGHT, RedFormat, UnsignedByteType);
    t.colorSpace = NoColorSpace;
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 4;
    // it starts out empty: there is nothing to send over
    t.source.dataReady = false;
    t.needsUpdate = true;
    this.texture = t;
  }

  /** The print of a line. `px` is the size it will be shown at, in CSS pixels. */
  get(text: string, weight = 600, track = 0, px = 16): Print {
    // four sizes of type, from small print to headings on a machine
    const em = px <= 15 ? 32 : px <= 22 ? 42 : px <= 30 ? 54 : 88;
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
    const w = Math.ceil(p.w * p.em - 1e-6) + px(p.pad) * 2;
    const h = px(p.top) + px(p.bot) + px(p.pad) * 2;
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
    p.u0 = spot.x / WIDTH;
    p.v0 = shelf.y / HEIGHT;
    p.u1 = (spot.x + px(p.pad) * 2 + p.w * p.em) / WIDTH;
    p.v1 = (shelf.y + h) / HEIGHT;
  }

  private send(shelf: Shelf, spot: Spot): void {
    if (!this.fresh.has(shelf)) this.fresh.set(shelf, []);
    this.fresh.get(shelf)!.push({ ...spot });
  }

  private room(w: number, h: number): [Shelf, number] | null {
    if (w > WIDTH) return null;
    const rows = this.shelves.filter((s) => s.h === h);
    for (const s of rows) {
      const i = s.spots.findIndex((q) => !q.print && q.w >= w);
      if (i >= 0) return [s, i];
    }
    if (this.bottom + h <= HEIGHT) {
      const s: Shelf = { y: this.bottom, h, spots: [{ x: 0, w: WIDTH, print: null }] };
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
  flush(renderer: WebGLRenderer): void {
    if (!this.fresh.size) return;
    // the ones that stand side by side go over together
    const runs: { shelf: Shelf; spots: Spot[] }[] = [];
    for (const [shelf, spots] of this.fresh) {
      let end = -1;
      let from = 0;
      for (const q of spots) {
        if (q.x !== end || q.x + q.w - from > WIDTH) {
          runs.push({ shelf, spots: [] });
          from = q.x;
        }
        runs[runs.length - 1]!.spots.push(q);
        end = q.x + q.w;
      }
    }
    this.fresh.clear();
    const c = this.ctx;
    runs.forEach(({ shelf, spots }, i) => {
      const x0 = spots[0]!.x;
      const last = spots[spots.length - 1]!;
      const w = last.x + last.w - x0;
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, shelf.h);
      c.fillStyle = '#fff';
      for (const { x, print: p } of spots) {
        if (!p) continue;
        this.type(p.em, p.weight, p.track);
        c.fillText(p.text, x - x0 + p.pad * p.em, (p.pad + p.top) * p.em);
      }
      // (the smaller copies are made once, after the last one)
      this.texture.mipmapsAutoUpdate = i === runs.length - 1;
      renderer.copyTextureToTexture(this.sheet, this.texture, new Box2(new Vector2(0, 0), new Vector2(w, shelf.h)), new Vector2(x0, shelf.y));
    });
  }

  /** The share of the texture taken by labels that are on show. */
  get used(): number {
    let sum = 0;
    for (const s of this.shelves) for (const q of s.spots) if (q.print?.users) sum += q.w * s.h;
    return sum / (WIDTH * HEIGHT);
  }

  dispose(): void {
    this.texture.dispose();
    this.sheet.dispose();
  }
}
