/**
 * The instruments explain themselves. A line under each one says in plain words what is happening
 * at this moment. And a part that is pointed at, tapped, or reached with the keyboard says what it
 * is: plain words first, then the terms and numbers for those who know them. Four red corners
 * close around the part in question.
 */
import { Builder } from './build';
import { Copies } from './parts';
import { type Eye, type Kit, type Region, pointAt, Spring } from './rig';
import { Group } from './solid';
import type { Stage } from './stage';
import { M } from './surf';

/** how long the arms of a corner are, how thick, and how far outside the part they stand, in px */
const ARM = 11;
const THICK = 2.6;
const ROOM = 5;
/** the pointer has to stay on a part for this long, in seconds, so nothing flickers on its way across */
const DWELL = 0.12;
/** ms that words take to go (page.css has the same) */
const FADE = 150;
/** px of the words that have to be in the window, or they stand at its lower edge instead */
const SEEN = 44;

/** The part at a point of an instrument: the one added last lies on top. */
export function partAt(kit: Kit, x: number, y: number, eye: Eye): Region | null {
  const found = kit.at?.(x, y, eye);
  if (found) return found;
  for (let i = kit.parts.length - 1; i >= 0; i--) {
    const r = kit.parts[i]!;
    if (r.w <= 0) continue;
    const p = pointAt(x, y, r.z, eye);
    if (Math.abs(p.x - r.x) <= r.w / 2 && Math.abs(p.y - r.y) <= r.h / 2) return r;
  }
  return null;
}

const textOf = (s: string | (() => string) | undefined): string => (typeof s === 'function' ? s() : (s ?? ''));
const saidOf = (r: Region): string[] => [`${r.name}.`, textOf(r.plain), textOf(r.exact)];
/** Everything that is said about a part. */
export const wordsOf = (r: Region): string => saidOf(r).join(' ').trim();
/** (the same words with another number in them) */
const bare = (said: string[]): string => said.join('|').replace(/\d[\d,.]*/g, '#');

/** Changes the words of a line softly: the old ones fade before the new ones come. */
export function reword(line: HTMLElement, write: () => void): void {
  if (!line.hasChildNodes()) return write();
  line.classList.add('is-changing');
  setTimeout(() => {
    write();
    line.classList.remove('is-changing');
  }, FADE);
}

export class Explainer {
  private readonly corners: Copies;
  private readonly group = new Group();
  /** the middle of the frame, its size, how far out it stands, and whether it is there: 0 to 1 */
  private readonly x = new Spring(0, 0, 130);
  private readonly y = new Spring(0, 0, 130);
  private readonly w = new Spring(0, 0, 130);
  private readonly h = new Spring(0, 0, 130);
  private readonly z = new Spring(0, 0, 130);
  private readonly open = new Spring(0, 0, 160);
  /** the instrument and the part that are explained now, and the one the pointer has just come to */
  private kit: Kit | null = null;
  private part: Region | null = null;
  private next: Region | null = null;
  private waited = 0;
  /** the words, and the figure whose lines have made room for them */
  private readonly words = document.createElement('p');
  private figure: Element | null = null;
  /** what they are about */
  private at: Element | null = null;
  private said: string[] = [];
  private later = 0;

  constructor(stage: Stage) {
    const b = new Builder(null);
    b.slab(ARM, THICK, THICK, M.red, { at: [ARM / 2, THICK / 2, 0], bevel: 0.8 });
    b.slab(THICK, ARM - THICK, THICK, M.red, { at: [THICK / 2, (ARM + THICK) / 2, 0], bevel: 0.8 });
    this.corners = new Copies(b.geometry(), stage.solid, 4);
    this.group.add(this.corners);
    this.words.className = 'tells';
    this.words.ariaHidden = 'true';
  }

  /** What is explained now. */
  get now(): Region | null {
    return this.part;
  }

  /** Points at a part of an instrument, or at nothing. Returns true while something moves. */
  update(dt: number, kit: Kit | null, part: Region | null, at: Element | null, soon = false): boolean {
    if (part !== this.next) {
      this.next = part;
      this.waited = 0;
    }
    this.waited += dt;
    if (part !== this.part && (soon || this.waited >= DWELL)) {
      // (from one instrument to another it does not travel: it opens there anew)
      if (part && kit && (kit !== this.kit || this.open.x < 0.02)) {
        kit.root.add(this.group);
        this.kit = kit;
        this.x.set(part.x);
        this.y.set(part.y);
        this.z.set(part.z);
        this.w.set(part.w + 26);
        this.h.set(part.h + 26);
        this.open.set(0);
      }
      this.part = part;
    }
    const p = this.part;
    if (p) {
      this.x.to = p.x;
      this.y.to = p.y;
      this.z.to = p.z + 3;
      this.w.to = p.w;
      this.h.to = p.h;
    }
    this.open.to = p ? 1 : 0;
    this.tell(p, at);
    if (this.next === this.part && [this.x, this.y, this.w, this.h, this.z, this.open].every((s) => s.still)) {
      this.group.visible = this.open.x > 0.01;
      return false;
    }
    for (const s of [this.x, this.y, this.w, this.h, this.z, this.open]) s.step(dt);
    this.group.visible = this.open.x > 0.01;
    const k = Math.max(0.01, this.open.x);
    const px = 1 / (this.kit?.scale ?? 1);
    for (let i = 0; i < 4; i++) {
      const sx = i === 0 || i === 3 ? -1 : 1;
      const sy = i < 2 ? -1 : 1;
      this.corners.pose(i, this.x.x + sx * (this.w.x / 2 + ROOM * px), this.y.x + sy * (this.h.x / 2 + ROOM * px), this.z.x, 0, 0, (i * Math.PI) / 2, k * px);
    }
    return true;
  }

  /** Writes what a part is into the place of the lines under its instrument. Whatever stands there goes first. */
  private tell(part: Region | null, at: Element | null): void {
    const figure = part ? at : null;
    const said = part ? saidOf(part) : [];
    // (somebody has scrolled since, and the words went with the page)
    const lost = !!figure && figure === this.at && this.astray();
    if (figure === this.at && !lost && bare(said) === bare(this.said)) {
      // (a number that runs is changed where it stands)
      if (said.join() === this.said.join()) return;
      this.said = said;
      if (this.words.classList.contains('is-on')) this.write();
      return;
    }
    this.said = said;
    clearTimeout(this.later);
    this.words.classList.remove('is-on');
    if (figure && (figure !== this.at || lost)) this.place(figure);
    this.at = figure;
    this.later = window.setTimeout(() => {
      if (!figure) return this.free();
      this.write();
      this.words.classList.add('is-on');
    }, FADE);
  }
  private write(): void {
    const strong = document.createElement('strong');
    const more = document.createElement('span');
    strong.textContent = this.said[0]!;
    more.textContent = this.said[2]!;
    this.words.replaceChildren(strong, ` ${this.said[1]} `, more);
  }

  /** The place of the lines under an instrument, or the lower edge of the window when that is out of sight. */
  private place(figure: Element): void {
    this.free();
    const lines = figure.querySelector<HTMLElement>('.says, figcaption');
    const top = lines?.getBoundingClientRect().top ?? Infinity;
    const out = top > innerHeight - SEEN || top < 0;
    this.words.classList.toggle('is-low', out);
    // (measured, because where an element that floats "would have been" depends on the layout)
    this.words.style.top = out ? '' : `${lines!.offsetTop}px`;
    (out ? document.body : figure).append(this.words);
    if (out) return;
    this.figure = figure;
    figure.classList.add('is-told');
  }
  private astray(): boolean {
    if (!this.figure) return false;
    const { top, bottom } = this.words.getBoundingClientRect();
    return top > innerHeight - SEEN || bottom < 0;
  }
  /** Its lines come back. */
  private free(): void {
    this.words.remove();
    this.words.replaceChildren();
    this.figure?.classList.remove('is-told');
    this.figure = null;
  }

  /** (the instrument is taken down) */
  leave(kit: Kit): void {
    if (this.kit !== kit) return;
    this.group.removeFromParent();
    this.kit = this.part = this.next = null;
    this.open.set(0);
    this.tell(null, null);
  }
}
