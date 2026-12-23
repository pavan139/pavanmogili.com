/**
 * Printed lettering. Every label on the wall is drawn once into one texture, in white on black;
 * the shader reads it as ink coverage, so the same print can be dark, light or red.
 *
 * The texture lives on the graphics card only. A new label is drawn on a small sheet and copied
 * into its place with the next picture, so a word nobody has seen yet costs next to nothing.
 */
import { Box2, CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, UnsignedByteType, Vector2, type WebGLRenderer } from 'three';

/** A printed line, measured in ems. */
export interface Print {
  /** advance width */
  w: number;
  /** how far the sheet reaches beyond the letters */
  pad: number;
  /** above and below the baseline */
  top: number;
  bot: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** Room for every label of every instrument: all of them together take about two thirds of it. */
const WIDTH = 2048;
const HEIGHT = 4096;
/** the tallest line */
const LINE = 128;
export const FACE = '"Instrument Sans", "Instrument Fallback", system-ui, sans-serif';

/** One row of labels, filled from the left. */
interface Shelf {
  y: number;
  h: number;
  x: number;
}
interface Fresh {
  x: number;
  w: number;
  draw(dx: number): void;
}

export class Labels {
  readonly texture: DataTexture;
  private readonly sheet: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly made = new Map<string, Print>();
  private readonly shelves: Shelf[] = [];
  private bottom = 0;
  /** the labels on each shelf that are not in the texture yet; they stand side by side */
  private readonly fresh = new Map<Shelf, Fresh[]>();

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
    const c = this.ctx;
    const font = `${weight} ${em}px ${FACE}`;
    const spacing = `${track * em}px`;
    c.font = font;
    c.letterSpacing = spacing;
    const w = c.measureText(text).width;
    const pad = Math.ceil(em * 0.12) + 2;
    const top = Math.ceil(em * 0.8);
    const bot = Math.ceil(em * 0.26);
    const bw = Math.ceil(w) + pad * 2;
    const bh = top + bot + pad * 2;
    const shelf = this.place(bw, bh);
    if (!shelf) {
      console.warn('[wall] the label texture is full:', text);
      return { w: w / em, pad: 0, top: 0, bot: 0, u0: 0, v0: 0, u1: 0, v1: 0 };
    }
    const x = shelf.x;
    shelf.x += bw;
    if (!this.fresh.has(shelf)) this.fresh.set(shelf, []);
    this.fresh.get(shelf)!.push({
      x,
      w: bw,
      draw(dx) {
        c.font = font;
        c.letterSpacing = spacing;
        c.fillText(text, dx + pad, pad + top);
      },
    });
    const p: Print = {
      w: w / em,
      pad: pad / em,
      top: top / em,
      bot: bot / em,
      u0: x / WIDTH,
      v0: shelf.y / HEIGHT,
      u1: (x + pad * 2 + w) / WIDTH,
      v1: (shelf.y + bh) / HEIGHT,
    };
    this.made.set(key, p);
    return p;
  }

  /** Copies the new labels into the texture. */
  flush(renderer: WebGLRenderer): void {
    const c = this.ctx;
    let left = this.fresh.size;
    for (const [shelf, row] of this.fresh) {
      const x0 = row[0]!.x;
      const w = row.reduce((sum, f) => sum + f.w, 0);
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, shelf.h);
      c.fillStyle = '#fff';
      for (const f of row) f.draw(f.x - x0);
      // (the smaller copies are made once, after the last row)
      this.texture.mipmapsAutoUpdate = --left === 0;
      renderer.copyTextureToTexture(this.sheet, this.texture, new Box2(new Vector2(0, 0), new Vector2(w, shelf.h)), new Vector2(x0, shelf.y));
    }
    this.fresh.clear();
  }

  private place(w: number, h: number): Shelf | null {
    if (w > WIDTH) return null;
    const open = this.shelves.find((s) => s.h === h && s.x + w <= WIDTH);
    if (open) return open;
    if (this.bottom + h > HEIGHT) return null;
    const shelf = { y: this.bottom, h, x: 0 };
    this.bottom += h;
    this.shelves.push(shelf);
    return shelf;
  }

  /** The share of the texture that is taken. */
  get used(): number {
    return this.bottom / HEIGHT;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
