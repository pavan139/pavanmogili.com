/**
 * Headings that stand out of the page. The heading stays in the document as text (for reading,
 * selecting, finding and screen readers) and is drawn as solid letters cut from the same
 * outlines, in the same place, at the same size.
 */
import { Group } from 'three';
import { Builder, discard } from './build';
import { letter, METRICS } from './glyph';
import { Part } from './parts';
import { Spring } from './rig';
import type { Stage } from './stage';
import { M, type Surf } from './surf';

interface Letter {
  part: Part;
  /** middle of the letter, in page px */
  x: number;
  y: number;
  up: Spring;
  tiltX: Spring;
  tiltY: Spring;
}

export class Raised {
  readonly group = new Group();
  private readonly letters: Letter[] = [];
  private readonly depth: number;
  private risen = false;
  /** seconds since it was told to rise */
  private age = -1;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;

  constructor(
    private readonly stage: Stage,
    readonly el: HTMLElement,
    surf: Surf,
    /** page px of the document's top left corner in client coordinates */
    ox: number,
    oy: number,
    /** letters that answer to the pointer are drawn one by one; the rest in one piece */
    private readonly live: boolean,
  ) {
    const css = getComputedStyle(el);
    const fs = parseFloat(css.fontSize);
    this.depth = Number(el.dataset.raise) ? Number(el.dataset.raise) * fs : fs * 0.2;
    const bevel = Math.max(0.6, Math.min(3, fs * 0.014));
    const steps = fs > 90 ? 12 : 7;
    const range = document.createRange();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let all: Builder | null = live ? null : new Builder();
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const text = node.nodeValue ?? '';
      for (let i = 0; i < text.length; i++) {
        const ch = text[i]!;
        if (!ch.trim()) continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r || !r.width) continue;
        const outlines = letter(ch, steps);
        const x = r.left - ox;
        const y = r.top - oy + METRICS.ascent * fs;
        const mx = x + r.width / 2;
        const my = y - METRICS.x * 0.6 * fs;
        const b = all ?? new Builder();
        const cx = live ? mx : 0;
        const cy = live ? my : 0;
        for (const g of outlines) {
          const f = (p: readonly [number, number]): [number, number] => [x - cx + p[0] * fs, cy - y + p[1] * fs];
          b.prism(g.outer.map(f), this.depth, surf, { holes: g.holes.map((h) => h.map(f)), bevel, round: fs > 90 ? 2 : 1, crease: 28, back: live, side: SIDES });
        }
        if (live) {
          const part = new Part(b.geometry(), stage.solid);
          part.position.set(mx, -my, 0);
          this.group.add(part);
          this.letters.push({ part, x: mx, y: my, up: new Spring(0, 0, 90, 0.72), tiltX: new Spring(0, 0, 160, 0.42), tiltY: new Spring(0, 0, 160, 0.42) });
        }
      }
    }
    if (all && !all.empty) {
      const part = new Part(all.geometry(), stage.solid);
      this.group.add(part);
      const r = el.getBoundingClientRect();
      this.letters.push({ part, x: r.left - ox, y: r.top - oy, up: new Spring(0, 0, 90, 0.8), tiltX: new Spring(0), tiltY: new Spring(0) });
    }
    all = null;
    const r = el.getBoundingClientRect();
    this.top = r.top - oy;
    this.bottom = r.bottom - oy;
    this.left = r.left - ox;
    this.right = r.right - ox;
    for (const l of this.letters) l.part.scale.z = 0.001;
    stage.scene.add(this.group);
  }

  /** Take the color the page asks for (ink by day, white by night). */
  paint(hex: number): void {
    for (const l of this.letters) l.part.paint(hex);
  }

  /** Stand up, one letter after another; or be standing already. */
  rise(at = 0): void {
    if (this.risen) return;
    this.risen = true;
    this.age = -at;
  }
  settle(): void {
    this.risen = true;
    this.age = 10;
    for (const l of this.letters) {
      l.up.set(1);
      l.part.scale.z = 1;
    }
  }

  /** The pointer, in page px; returns false when nothing moved. */
  update(dt: number, px: number, py: number, over: boolean, down: boolean): boolean {
    if (!this.risen) return false;
    this.age += dt;
    let moved = false;
    const reach = this.depth * 3.2;
    this.letters.forEach((l, i) => {
      const go = this.age > i * 0.045;
      l.up.to = go ? 1 : 0;
      if (this.live) {
        // a letter leans away from the pointer that rests on it, like a loose key
        const dx = px - l.x;
        const dy = py - l.y;
        const d = Math.hypot(dx, dy);
        const k = over && go ? Math.max(0, 1 - d / (reach * 1.3)) : 0;
        l.tiltY.to = (dx / reach) * k * 0.34;
        l.tiltX.to = (dy / reach) * k * 0.34;
        if (down && d < reach * 0.6) l.up.to = 0.35;
      }
      if (l.up.still && l.tiltX.still && l.tiltY.still) return;
      moved = true;
      l.part.scale.z = Math.max(0.001, l.up.step(dt));
      l.part.rotation.set(l.tiltX.step(dt), l.tiltY.step(dt), 0);
      // turning about its middle: keep the whole letter in front of the page
      l.part.position.z = (Math.abs(l.tiltX.x) + Math.abs(l.tiltY.x)) * this.depth * 1.2;
    });
    return moved;
  }

  dispose(): void {
    for (const l of this.letters) discard(l.part.geometry);
    this.group.removeFromParent();
  }
}

/** Built as sign letters are: a satin face in the page's color, and steel around the sides. */
export const headingSurf: Surf = { ...M.ink, r: 0.5, k: 0.1 };
const SIDES: Surf = { c: 0xbfc2c6, r: 0.3, m: 1, p: 0 };
