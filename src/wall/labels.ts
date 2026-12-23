/**
 * Printed lettering. Every label on the machine is drawn once into one texture, in white on
 * black; the shader reads it as ink coverage, so the same print can be dark, light or red.
 */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat } from 'three';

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

const SIZE = 2048;
export const FACE = '"Instrument Sans", "Instrument Fallback", system-ui, sans-serif';

export class Labels {
  readonly texture: CanvasTexture;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly made = new Map<string, Print>();
  private readonly shelves: { y: number; h: number; x: number }[] = [];
  private bottom = 0;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, SIZE, SIZE);
    const t = new CanvasTexture(canvas);
    t.format = RedFormat;
    t.colorSpace = NoColorSpace;
    t.flipY = false;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = 4;
    this.texture = t;
  }

  /** The print of a line. `px` is the size it will be shown at, in CSS pixels. */
  get(text: string, weight = 600, track = 0, px = 16): Print {
    // three sizes of type: small print, labels, and headings on the machine
    const em = px <= 15 ? 32 : px <= 30 ? 52 : 88;
    const key = `${em}|${weight}|${track}|${text}`;
    const hit = this.made.get(key);
    if (hit) return hit;
    const c = this.ctx;
    c.font = `${weight} ${em}px ${FACE}`;
    c.letterSpacing = `${track * em}px`;
    c.textBaseline = 'alphabetic';
    c.fillStyle = '#fff';
    const w = c.measureText(text).width;
    const pad = Math.ceil(em * 0.12) + 2;
    const top = Math.ceil(em * 0.8);
    const bot = Math.ceil(em * 0.26);
    const bw = Math.ceil(w) + pad * 2;
    const bh = top + bot + pad * 2;
    const at = this.place(bw, bh);
    if (!at) {
      console.warn('[wall] the label texture is full:', text);
      return { w: w / em, pad: 0, top: 0, bot: 0, u0: 0, v0: 0, u1: 0, v1: 0 };
    }
    c.fillText(text, at[0] + pad, at[1] + pad + top);
    const p: Print = {
      w: w / em,
      pad: pad / em,
      top: top / em,
      bot: bot / em,
      u0: at[0] / SIZE,
      v0: at[1] / SIZE,
      u1: (at[0] + pad * 2 + w) / SIZE,
      v1: (at[1] + bh) / SIZE,
    };
    this.made.set(key, p);
    this.texture.needsUpdate = true;
    return p;
  }

  private place(w: number, h: number): [number, number] | null {
    if (w > SIZE) return null;
    let best: { y: number; h: number; x: number } | null = null;
    for (const s of this.shelves) if (s.h >= h && s.h <= h * 1.25 && s.x + w <= SIZE && (!best || s.h < best.h)) best = s;
    if (!best) {
      if (this.bottom + h > SIZE) return null;
      best = { y: this.bottom, h, x: 0 };
      this.bottom += h;
      this.shelves.push(best);
    }
    const x = best.x;
    best.x += w;
    return [x, best.y];
  }

  get used(): number {
    return this.bottom / SIZE;
  }
}
