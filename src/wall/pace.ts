/**
 * Decides how finely the wall is drawn, from how long its frames take.
 *
 * It draws fewer pixels when frames run late and gives them back when there is room. Two cases
 * look like a slow machine and are not one: a screen that saves power shows 30 frames a second
 * whatever is asked of it, and a tab that comes back from the background reports one long gap.
 * And some machines cannot do this at any resolution: they get the page with still pictures.
 */

/** what to do next: nothing, draw at the new `scale`, or stop drawing in 3D */
export type Verdict = 'keep' | 'change' | 'stop';

/** frames that are judged together, and how many of the longest do not count (an instrument
    being built, a garbage collection) */
const WINDOW = 40;
const SPARE = 4;
/** the lowest share of the full resolution, and how far a step goes down and up */
const LEAST = 0.42;
const DOWN = 0.8;
const UP = 1.15;
/** a frame this long, in ms, is too long to look at (20 frames a second) */
const LONG = 50;

export class Pace {
  /** share of the full resolution, along one side */
  scale = 1;
  /** how long a frame has to take here, in ms */
  private period = 1000 / 60;
  private readonly times: number[] = [];
  private gaps = 0;
  /** the present way down, step by step: the scale, and the time of a frame there */
  private way: { scale: number; ms: number }[] = [];
  /** windows in time since the last change, and how many it takes to try more pixels */
  private good = 0;
  private wait = 8;
  /** the scale before the present try, or 0 */
  private from = 0;

  /**
   * Pixels to draw for each px of a canvas: as many as the screen can show, within the budget,
   * and of those the share this machine turned out to manage.
   */
  ratio(wanted: number, width: number, height: number, budget: number): number {
    return Math.min(wanted, Math.sqrt(budget / (width * height))) * this.scale;
  }

  /** Takes the time between two frames, in ms. */
  frame(ms: number): Verdict {
    // one long gap is a tab coming back; many in a row are a machine without graphics hardware
    this.gaps = ms > 250 ? this.gaps + 1 : 0;
    if (this.gaps >= 10) return 'stop';
    if (this.gaps) return 'keep';
    if (this.times.push(ms) < WINDOW) return 'keep';
    const kept = this.times.sort((a, b) => a - b).slice(0, WINDOW - SPARE);
    this.times.length = 0;
    const now = kept.reduce((sum, t) => sum + t, 0) / kept.length;
    return now < this.period * 1.08 ? this.onTime(now) : this.late(now);
  }

  private onTime(now: number): Verdict {
    this.way = [];
    if (now < this.period * 0.8) this.period = Math.max(1000 / 60, now);
    if (++this.good > 3) this.from = 0;
    if (this.scale === 1 || this.good < this.wait) return 'keep';
    this.from = this.scale;
    return this.to(Math.min(1, this.scale * UP));
  }

  private late(now: number): Verdict {
    if (this.from) {
      // the last try was too much: go back, and wait longer before the next one
      const scale = this.from;
      this.from = 0;
      this.wait = Math.min(this.wait * 2, 500);
      return this.to(scale);
    }
    if (this.way.at(-1)?.scale === this.scale) this.way.pop();
    this.way.push({ scale: this.scale, ms: now });
    const before = this.way.at(-3);
    const vain = !!before && now > before.ms * 0.9;
    if (!vain && this.scale > LEAST) return this.to(Math.max(LEAST, this.scale * DOWN));
    // Two steps down made no difference, or there is none left: something other than the pixels
    // sets the pace. The finest picture that was as fast as this one will do.
    if (now > LONG) return 'stop';
    const { scale } = this.way.find((w) => w.ms < now * 1.1)!;
    if (scale === this.scale) return 'keep';
    this.period = now;
    this.way = [];
    return this.to(scale);
  }

  private to(scale: number): Verdict {
    this.good = 0;
    if (scale === this.scale) return 'keep';
    this.scale = scale;
    return 'change';
  }
}
