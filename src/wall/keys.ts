/**
 * The page's own controls as solid parts: every [data-key] link or button is a key that goes
 * down when it is pressed, and every [data-fader] range input is a slider in a slot. A sign on a
 * key (svg.mark) is cut out of steel. The element underneath stays what it is, so the keyboard and
 * screen readers work as always.
 */
import { Builder } from './build';
import { outlinesOf } from './glyph';
import { Copies, Part } from './parts';
import { clamp, dip, Spring, type Wave } from './rig';
import { Group } from './solid';
import type { Stage } from './stage';
import { Grain, HUE, M } from './surf';

interface Key {
  el: HTMLElement;
  sort: Sort;
  /** page px, middle */
  x: number;
  y: number;
  w: number;
  h: number;
  px: number;
  text: string;
  /** the words on it, line by line as the browser broke them, and how far apart the lines are */
  lines: string[];
  pitch: number;
  /** the middle of the words: beside a sign they are not in the middle of the key */
  tx: number;
  mark: Mark | null;
  up: Spring;
  /** seconds it still goes down for: a quick tap is a whole press too */
  left: number;
}
interface Mark {
  part: Part;
  /** page px, middle */
  x: number;
  y: number;
  size: number;
}
interface Fader {
  el: HTMLInputElement;
  x: number;
  y: number;
  w: number;
  at: Spring;
}

/** how far a key stands out, at rest and pressed */
const UP = 11;
const DOWN = 3.5;
/** seconds a press takes to get there */
const PRESS = 0.16;
const R = 7;
const CAP = { ...M.white, m: 1, g: Grain.brushX };
/** the metal and the print of each sort of key, by day and by night */
const PAINT = {
  '': [
    { cap: HUE.white, light: false },
    { cap: 0x2c2d30, light: true },
  ],
  ink: [
    { cap: HUE.ink, light: true },
    { cap: HUE.white, light: false },
  ],
  red: [
    // (daylight brightens it, and its print is white)
    { cap: 0xa8230d, light: true },
    { cap: HUE.red, light: true },
  ],
} as const;
type Sort = keyof typeof PAINT;
/** a key has room for two lines at the most */
const LINES = 2;
/** a sign is a plate this thick */
const THICK = 3.4;

/** The words of an element as the browser broke them into lines. */
export function linesOf(el: HTMLElement, css: CSSStyleDeclaration): string[] {
  const text = el.textContent!.trim();
  const node = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
  if (!node || css.whiteSpace === 'nowrap') return [text];
  const out: string[] = [];
  const range = document.createRange();
  let top = NaN;
  for (const m of node.textContent!.matchAll(/\S+/g)) {
    range.setStart(node, m.index);
    range.setEnd(node, m.index + m[0].length);
    const t = range.getBoundingClientRect().top;
    if (out.length && Math.abs(t - top) < 4) out[out.length - 1] += ` ${m[0]}`;
    else out.push(m[0]);
    top = t;
  }
  return out;
}

export class Keys {
  private readonly group = new Group();
  private keys: Key[] = [];
  private faders: Fader[] = [];
  private caps: Copies | null = null;
  private dark: Copies | null = null;
  private light: Copies | null = null;
  private slots: Copies | null = null;
  private knobs: Copies | null = null;
  private pressed: HTMLElement | null = null;
  private finger = false;
  private sent = false;
  private night: 0 | 1 = 0;

  constructor(
    private readonly stage: Stage,
    private readonly root: HTMLElement,
    private readonly wake: () => void,
    /** the words on a key have changed, and with them perhaps the place of everything next to it */
    private readonly changed: () => void,
    /** a key goes down or comes up, or a slider passes a mark, here on the page */
    private readonly touched: (what: 'down' | 'up' | 'mark', x: number) => void,
  ) {
    stage.scene.add(this.group);
    root.addEventListener('pointerdown', (e) => {
      this.finger = e.pointerType === 'touch';
      this.press((e.target as HTMLElement).closest<HTMLElement>('[data-key]'));
    }, { passive: true });
    // (a finger that scrolls the page begins with a press as well: a key is only heard if it was a tap)
    root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-key]');
      const k = this.finger && this.keys.find((q) => q.el === el);
      if (k) this.touched('down', k.x);
    });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => this.press(null), { passive: true });
    root.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      this.finger = false;
      this.press((e.target as HTMLElement).closest<HTMLElement>('[data-key]'));
    });
    // (not on the page: a link inside it takes the focus somewhere else before the key comes up)
    for (const n of ['keyup', 'blur']) addEventListener(n, () => this.press(null));
    root.addEventListener('input', (e) => {
      const f = this.faders.find((q) => q.el === e.target);
      if (!f) return;
      this.touched('mark', f.x + f.w * this.share(f.el));
      this.wake();
    });
  }

  setNight(on: boolean): void {
    this.night = on ? 1 : 0;
    this.sent = false;
  }

  private press(el: HTMLElement | null): void {
    if (el === this.pressed) return;
    const k = this.keys.find((q) => q.el === (el ?? this.pressed));
    if (k && !this.finger) this.touched(el ? 'down' : 'up', k.x);
    if (k && el) k.left = PRESS;
    this.pressed = el;
    this.wake();
  }

  /** Measure the controls and build them again if any came, went, or changed its words. */
  layout(ox: number, oy: number): void {
    const find = (sel: string) => [...this.root.querySelectorAll<HTMLElement>(sel)].filter((e) => e.offsetParent !== null);
    const old = new Map(this.keys.map((k) => [k.el, k]));
    this.keys = find('[data-key]').map((el) => {
      const r = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      const svg = el.querySelector('.mark');
      const mark = svg && this.sign(svg, ox, oy, old.get(el)?.mark ?? null);
      const words = document.createRange();
      if (mark) words.selectNodeContents(el.lastChild!);
      const w = words.getBoundingClientRect();
      return {
        el,
        sort: ((el.dataset.key ?? '') in PAINT ? el.dataset.key : '') as Sort,
        x: r.left - ox + r.width / 2,
        y: r.top - oy + r.height / 2,
        w: r.width,
        h: r.height,
        px: parseFloat(css.fontSize),
        text: el.textContent!.trim(),
        lines: linesOf(el, css),
        pitch: parseFloat(css.lineHeight),
        tx: (mark ? w.left + w.width / 2 : r.left + r.width / 2) - ox,
        mark,
        up: old.get(el)?.up ?? new Spring(UP, UP, 950),
        left: 0,
      };
    });
    for (const { mark } of old.values()) if (mark && !this.keys.some((k) => k.mark?.part === mark.part)) mark.part.discard();
    const was = new Map(this.faders.map((f) => [f.el, f.at]));
    this.faders = find('[data-fader]').map((e) => {
      const el = e as HTMLInputElement;
      const r = el.getBoundingClientRect();
      const k = this.share(el);
      return { el, x: r.left - ox, y: r.top - oy + r.height / 2, w: r.width, at: was.get(el) ?? new Spring(k, k, 2000) };
    });
    const n = this.keys.length;
    if (n && (!this.caps || this.caps.max < n)) {
      for (const c of [this.caps, this.dark, this.light]) c?.discard();
      const cap = new Builder();
      cap.slab(R * 2 + 6, R * 2 + 6, UP + 6, CAP, { r: R, bevel: 1.8, dish: 1.1, at: [0, 0, -UP - 6] });
      this.caps = this.add(cap, n, false);
      this.dark = this.add(new Builder().blank('dark'), n * LINES, true);
      this.light = this.add(new Builder().blank('light'), n * LINES, true);
    }
    const m = this.faders.length;
    if (m && (!this.slots || this.slots.max < m)) {
      this.slots?.discard();
      this.knobs?.discard();
      const slot = new Builder();
      slot.slab(12, 9, 2.4, M.ink, { r: 4.4, bevel: 0.8 });
      this.slots = this.add(slot, m, false);
      const knob = new Builder();
      knob.slab(18, 30, 13, M.white, { r: 4, bevel: 1.8, dish: 0.8, at: [0, 0, 2] });
      knob.box(2.2, 22, 1.2, M.red, { at: [0, 0, 15.2], bevel: 0.4 });
      this.knobs = this.add(knob, m, false);
    }
    this.sent = false;
  }
  /** The sign of a key where the page has it. It is cut only once for each size. */
  private sign(svg: Element, ox: number, oy: number, was: Mark | null): Mark {
    const r = svg.getBoundingClientRect();
    let part = was?.size === r.width ? was.part : null;
    if (!part) {
      const b = new Builder();
      const f = (p: readonly [number, number]): [number, number] => [p[0] * r.width, p[1] * r.width];
      for (const o of outlinesOf(svg.querySelector('path')!.getAttribute('d')!, 24)) b.prism(o.outer.map(f), THICK, M.sign, { holes: o.holes.map((h) => h.map(f)), bevel: 0.6, crease: 28, side: M.signSide });
      part = new Part(b.geometry(), this.stage.solid);
      this.group.add(part);
    }
    return { part, x: r.left - ox + r.width / 2, y: r.top - oy + r.height / 2, size: r.width };
  }
  private add(b: Builder, n: number, print: boolean): Copies {
    const c = new Copies(b.geometry(), print ? this.stage.ink : this.stage.solid, n);
    this.group.add(c);
    return c;
  }
  private share(el: HTMLInputElement): number {
    const a = Number(el.min || 0);
    return clamp((Number(el.value) - a) / (Number(el.max || 100) - a));
  }

  /** Returns true while something moves. `from` and `to` are the edges of the window on the page. */
  update(dt: number, px: number, py: number, over: boolean, wave: Wave | null, from: number, to: number): boolean {
    let moved = !this.sent;
    const { caps, dark, light } = this;
    if (caps && dark && light) {
      if (!this.sent) {
        caps.shown = this.keys.length;
        dark.shown = light.shown = this.keys.length * LINES;
      }
      this.keys.forEach((k, i) => {
        if (k.mark) k.mark.part.visible = k.y + k.h > from && k.y - k.h < to;
        const hover = over && Math.abs(px - k.x) < k.w / 2 && Math.abs(py - k.y) < k.h / 2;
        k.up.to = this.pressed === k.el || k.left > 0 ? DOWN : (k.el as HTMLButtonElement).disabled ? 6 : hover ? UP + 3 : UP - 7 * dip(wave, k.x, k.y);
        const text = k.el.textContent!.trim();
        if (this.sent && k.up.still && k.left <= 0 && text === k.text) return;
        k.left -= dt;
        if (text !== k.text) {
          k.lines = [text];
          k.text = text;
          this.changed();
        }
        moved = true;
        const z = k.up.step(dt);
        caps.at(i, k.x, -k.y, z);
        caps.stretch(i, k.w - (R * 2 + 6), k.h - (R * 2 + 6));
        const paint = PAINT[k.sort][this.night];
        caps.tint(i, paint.cap);
        k.mark?.part.paint(paint.light ? M.sign.c : HUE.ink);
        k.mark?.part.position.set(k.mark.x, -k.mark.y, z);
        const on = paint.light ? light : dark;
        const off = paint.light ? dark : light;
        for (let j = 0; j < LINES; j++) {
          const line = k.lines[j];
          off.at(i * LINES + j, 0, 0, -900, 0);
          if (line) on.print(i * LINES + j, this.stage.labels.get(line, 600, 0, k.px), k.px, k.tx, -k.y + ((k.lines.length - 1) / 2 - j) * k.pitch, z + 0.3);
          else on.at(i * LINES + j, 0, 0, -900, 0);
        }
      });
    }
    if (this.slots && this.knobs) {
      if (!this.sent) this.slots.shown = this.knobs.shown = this.faders.length;
      this.faders.forEach((f, i) => {
        f.at.to = this.share(f.el);
        if (this.sent && f.at.still) return;
        moved = true;
        const k = f.at.step(dt);
        this.slots!.at(i, f.x + f.w / 2, -f.y, 0);
        this.slots!.stretch(i, f.w - 12);
        this.knobs!.at(i, f.x + 10 + (f.w - 20) * k, -f.y, 0);
      });
    }
    this.sent = true;
    return moved;
  }
}
