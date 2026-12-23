/**
 * Decides how finely the wall is drawn, from how long its frames take.
 *
 * It draws fewer pixels when frames run late and gives them back when there is room. Two cases
 * look like a slow machine and are not one: a phone that saves power draws 30 frames a second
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
  /** where the present way down began: the scale, and the time of a frame there */
  private top: { scale: number; ms: number } | null = null;
  /** windows in time since the last change, and how many it takes to try more pixels */
  private good = 0;
  private wait = 8;
  /** the scale before the present try, or 0 */
  private from = 0;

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
    this.top = null;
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
    this.top ??= { scale: this.scale, ms: now };
    const { scale, ms } = this.top;
    const least = this.scale <= LEAST;
    if ((least || this.scale < scale * DOWN) && now > ms * 0.9) {
      // far fewer pixels made no difference, so the time goes elsewhere
      if (now > LONG) return 'stop';
      this.period = now;
      this.top = null;
      return this.to(scale);
    }
    if (least) return now > LONG ? 'stop' : 'keep';
    return this.to(Math.max(LEAST, this.scale * DOWN));
  }

  private to(scale: number): Verdict {
    this.good = 0;
    if (scale === this.scale) return 'keep';
    this.scale = scale;
    return 'change';
  }
}
