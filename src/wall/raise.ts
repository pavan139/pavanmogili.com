/**
 * Headings that stand out of the page. The heading stays in the document as text (for reading,
 * selecting, finding and screen readers) and is drawn as solid letters cut from the same
 * outlines, in the same place, at the same size.
 */
import { Builder } from './build';
import { known, letter, METRICS } from './glyph';
import { Part } from './parts';
import { dip, Spring, type Wave } from './rig';
import { Group } from './solid';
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
  private readonly size: number;
  /** the letters are there, or never will be */
  ready = false;
  private color = 0x1c1d20;
  private risen = false;
  /** seconds since it was told to rise */
  private age = -1;
  /** where its box is, in page px, and where it was when the letters were cut */
  top: number;
  bottom: number;
  left: number;
  private readonly from = { x: 0, y: 0 };
  /** what the letters were cut for: as long as this is the same, they only have to be moved */
  private readonly cut: string;

  constructor(
    private readonly stage: Stage,
    readonly el: HTMLElement,
    /** page px of the document's top left corner in client coordinates */
    ox: number,
    oy: number,
    /** letters that answer to the pointer are drawn one by one; the rest in one piece */
    private readonly live: boolean,
  ) {
    const box = el.getBoundingClientRect();
    const fs = (this.size = parseFloat(getComputedStyle(el).fontSize));
    this.cut = cutOf(el, box);
    this.top = box.top - oy;
    this.bottom = box.bottom - oy;
    this.left = box.left - ox;
    this.depth = Number(el.dataset.raise) ? Number(el.dataset.raise) * fs : fs * 0.2;
    // The text itself is shown until there are letters. A translated page can have some that there
    // is no outline for: then it stays.
    el.classList.add('is-plain');
    this.ready = [...el.textContent!].some((ch) => !known(ch));
  }

  /** Cuts the letters out. That takes a moment, so it is done when the heading comes near. */
  cutOut(ox: number, oy: number): void {
    const { el, stage, live, size: fs } = this;
    this.ready = true;
    this.follow(ox, oy);
    this.group.position.set(0, 0, 0);
    this.from.x = this.left;
    this.from.y = this.top;
    stage.scene.add(this.group);
    el.classList.remove('is-plain');
    const surf = headingSurf;
    const bevel = Math.max(0.7, Math.min(4, fs * 0.024));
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
          b.prism(g.outer.map(f), this.depth, surf, { holes: g.holes.map((h) => h.map(f)), bevel, round: bevel > 2 ? 3 : bevel > 1.2 ? 2 : 1, crease: 28, back: live, side: headingSide });
        }
        if (live) {
          const part = new Part(b.geometry(), stage.solid);
          part.position.set(mx, -my, 0);
          this.group.add(part);
          this.letters.push({ part, x: mx, y: my, up: new Spring(0, 0, 110), tiltX: new Spring(0, 0, 140), tiltY: new Spring(0, 0, 140) });
        }
      }
    }
    if (all && !all.empty) {
      const part = new Part(all.geometry(), stage.solid);
      this.group.add(part);
      this.letters.push({ part, x: this.left, y: this.top, up: new Spring(0, 0, 90), tiltX: new Spring(0), tiltY: new Spring(0) });
    }
    all = null;
    for (const l of this.letters) l.part.scale.z = 0.001;
    this.paint(this.color);
    if (this.risen) this.settle();
  }

  /** The heading is somewhere else on the page now. False: it reads or breaks differently, so cut it again. */
  follow(ox: number, oy: number): boolean {
    const box = this.el.getBoundingClientRect();
    if (cutOf(this.el, box) !== this.cut) return false;
    this.top = box.top - oy;
    this.bottom = box.bottom - oy;
    this.left = box.left - ox;
    this.group.position.set(this.left - this.from.x, this.from.y - this.top, 0);
    return true;
  }

  /** Take the color the page asks for (ink by day, white by night). */
  paint(hex: number): void {
    this.color = hex;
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
  update(dt: number, px: number, py: number, over: boolean, down: boolean, wave: Wave | null = null): boolean {
    if (!this.risen) return false;
    px -= this.group.position.x;
    py += this.group.position.y;
    this.age += dt;
    let moved = false;
    const reach = this.depth * 3.2;
    this.letters.forEach((l, i) => {
      const go = this.age > i * 0.035;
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
        l.up.to *= 1 - 0.6 * dip(wave, l.x + this.group.position.x, l.y - this.group.position.y);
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

  /** Is there a letter here that can be pushed in? */
  holds(px: number, py: number): boolean {
    const { x, y } = this.group.position;
    return this.live && this.risen && this.letters.some((l) => Math.hypot(px - x - l.x, py + y - l.y) < this.depth * 3.2 * 0.6);
  }

  dispose(): void {
    for (const l of this.letters) l.part.discard();
    this.group.removeFromParent();
  }
}

/** The words of a heading, their size, and the box they were broken into. */
const cutOf = (el: HTMLElement, box: DOMRect): string => `${el.textContent} ${getComputedStyle(el).fontSize} ${box.width.toFixed(1)}x${box.height.toFixed(1)}`;

/** Cut from thick plate: a brushed face in the page's color, and darker sides. (Low in the window steel
    mirrors the dark end of the room. A little of its white stays, so a heading is read there too.) */
const headingSurf: Surf = { ...M.steelY, r: 0.36, m: 0.58 };
/** (this much of the page's color makes them gray under white letters, and black under dark ones) */
const headingSide: Surf = { c: 0x17181a, r: 0.3, m: 0.8, p: 0.4 };
