/**
 * The sound of the page, fetched when somebody asks for it. It listens to the instruments in the
 * window (ear.ts) and lets a few of the contacts it hears be struck (voice.ts).
 *
 * A few: the instrument in the middle of the window, or under the pointer, is in front, and the
 * ones around it are faint. When a great many things touch at once, only some of them are heard,
 * and each of them softer, so a tray full of balls is a patter and not a roar.
 */
import { Ear, type Hit, type Kind, type Solid } from './ear';
import { Voice } from './voice';

/** An instrument in the window: what it is made of, and its place on the page in px. */
export interface Near {
  kit: { readonly solids: readonly Solid[]; readonly scale: number };
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The window on the page in px, and the pointer if it is over it. */
export interface View {
  top: number;
  width: number;
  height: number;
  pointer: { x: number; y: number } | null;
}

/** about how many contacts a second are heard at the most, and how many at once */
const RATE = 9;
const ONCE = 4;
/** the hard ones among them, which are always let in */
const HARD = { from: 0.45, rate: 5, once: 3 };
/** (one ball among many, or one tooth, takes up less room than a tile) */
const TAKES: Partial<Record<Kind, number>> = { ball: 0.5, tick: 0.7 };
/** from the middle of the window: at this share of the way to its edge an instrument is half as loud */
const HALF = 0.24;

interface Heard {
  hit: Hit;
  x: number;
  y: number;
  near: number;
  loud: number;
}

export class Sound {
  private readonly voice: Voice;
  private readonly ears = new WeakMap<object, { ear: Ear; near: number }>();
  private readonly heard: Heard[] = [];
  /** contacts that may still be heard; time fills it up again */
  private left = ONCE;
  private hard = HARD.once;
  /** how many there were lately and how many of them were heard, per second */
  private flood = 0;
  private crowd = 0;
  private running = false;

  constructor(private readonly ctx: BaseAudioContext) {
    this.voice = new Voice(ctx, true);
  }

  /** On, or off (it goes out softly). */
  turn(on: boolean, now = this.ctx.currentTime): void {
    this.voice.level.gain.setTargetAtTime(on ? 1 : 0, now, on ? 0.01 : 0.05);
  }

  /** After every picture: what has touched since the one before? */
  listen(dt: number, all: readonly Near[], view: View, now = this.ctx.currentTime): void {
    const { heard } = this;
    heard.length = 0;
    const { pointer, width: W, height: H } = view;
    const inside = (n: Near) => !!pointer && pointer.x > n.x && pointer.x < n.x + n.w && pointer.y > n.y && pointer.y < n.y + n.h;
    const chosen = all.find(inside);
    let balls = 0;
    let slide = 0;
    for (const n of all) {
      let e = this.ears.get(n.kit);
      if (!e) this.ears.set(n.kit, (e = { ear: new Ear(n.kit.solids, n.kit.scale), near: 0 }));
      const cx = n.x + n.w / 2;
      const cy = n.y + n.h / 2;
      // how far it is from where the visitor looks, as a share of the way to the edge of the window
      const dx = Math.max(0, Math.abs(cx - W / 2) - n.w / 2) / (W / 2);
      const dy = Math.max(0, Math.abs(cy - view.top - H * 0.48) - n.h / 2) / (H / 2);
      const away = chosen ? (n === chosen ? 0 : 0.5 + Math.hypot(dx, dy) / 2) : Math.hypot(dx, dy);
      e.near += (1 / (1 + (away / HALF) ** 2) - e.near) * (1 - Math.exp(-dt / 0.25));
      for (const hit of e.ear.listen(dt, cx, -cy)) {
        const x = (cx + hit.x) / (W / 2) - 1;
        const y = 1 - (cy - hit.y - view.top) / (H / 2);
        // what lies outside of the window is not heard
        const near = e.near * Math.max(0, Math.min(1, (1.25 - Math.max(Math.abs(x), Math.abs(y))) / 0.25));
        if (near > 0.03) heard.push({ hit, x, y, near, loud: near * (0.12 + hit.force) });
      }
      balls = Math.max(balls, e.ear.rolling * e.near);
      slide = Math.max(slide, e.ear.sliding * e.near);
    }

    this.left = Math.min(ONCE, this.left + dt * RATE * 1.6);
    this.hard = Math.min(HARD.once, this.hard + dt * HARD.rate);
    this.crowd *= Math.exp(-dt / 0.6);
    this.flood *= Math.exp(-dt / 0.3);
    heard.sort((a, b) => b.loud - a.loud);
    let n = 0;
    let tick = false;
    for (const h of heard) {
      // two gears that mesh pass the same tooth
      if (h.hit.kind === 'tick' && h.hit.late) {
        if (tick) continue;
        tick = true;
      }
      const takes = TAKES[h.hit.kind] ?? 1;
      this.flood += takes / 0.3;
      // Which ones of a great many are heard is left to chance: let in one by one as soon as there
      // is room, they would come like the ticks of a clock.
      if (h.loud > HARD.from && this.hard >= 1) this.hard--;
      else if (this.left < takes || Math.random() * this.flood > RATE) continue;
      this.left = Math.max(0, this.left - takes);
      this.crowd += takes / 0.6;
      this.voice.strike(h.hit, h.x, h.y, h.near / Math.sqrt(1 + this.crowd / 9), now + 0.004 + (h.hit.late || (n * (0.6 + Math.random() * 0.8) * 9) / 1000));
      n++;
    }
    this.run(balls, slide, now);
  }

  /** Nothing moves any more. */
  rest(now = this.ctx.currentTime): void {
    this.run(0, 0, now);
  }
  private run(balls: number, slide: number, now: number): void {
    const on = balls > 0.004 || slide > 0.004;
    if (!on && !this.running) return;
    this.running = on;
    this.voice.run(balls, slide, now);
  }

  /** One of the page's own controls was touched. `x` and `y` are its place in the window, -1 to 1. */
  touch(what: Touch, x: number, y: number, now = this.ctx.currentTime): void {
    const [kind, force, size] = TOUCH[what];
    this.voice.strike({ kind, force, size, x: 0, y: 0, late: 0 }, x, y, 1, now + 0.002);
  }
}

/** A key goes down or comes up, a slider passes a mark, a letter of a heading is pushed in. */
export type Touch = 'down' | 'up' | 'mark' | 'letter';
const TOUCH: Record<Touch, readonly [Kind, force: number, size: number]> = {
  down: ['tap', 0.42, 30],
  up: ['key', 0.16, 18],
  mark: ['tick', 0.2, 18],
  letter: ['tap', 0.3, 52],
};
