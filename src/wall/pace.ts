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

/** Frames that are judged together: this many, or as many as there are after this time, in ms,
    but not fewer than FEW. A slow machine is helped sooner that way. */
const WINDOW = 40;
const SOON = 900;
const FEW = 12;
/** the share of them that counts: the longest do not (an instrument being built, a garbage
    collection) */
const KEPT = 0.9;
/** the lowest share of the full resolution, and how far a step goes down and up. A machine that
    is far behind takes one large step instead of several small ones. */
const LEAST = 0.42;
const DOWN = 0.8;
const FAR = 0.5;
const UP = 1.15;
/** pixels for each px of the page that are never given up, unless the screen has fewer: small
    print has to stay legible */
const FLOOR = 1;
/** a frame this long, in ms, is too long to look at (20 frames a second) */
const LONG = 50;

export class Pace {
  /** share of the full resolution, along one side. The light is worked out with all of it, which is
      most of the work; edges and print give up less (see ratio). */
  scale = 1;
  /** how long a frame has to take here, in ms */
  private period = 1000 / 60;
  private readonly times: number[] = [];
  private since = 0;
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
   * and of those a share that goes with what this machine turned out to manage.
   */
  ratio(wanted: number, width: number, height: number, budget: number): number {
    const full = Math.min(wanted, Math.sqrt(budget / (width * height)));
    return Math.min(full, Math.max(FLOOR, full * Math.sqrt(this.scale)));
  }

  /** Takes the time between two frames, in ms. */
  frame(ms: number): Verdict {
    // one long gap is a tab coming back; many in a row are a machine without graphics hardware
    this.gaps = ms > 250 ? this.gaps + 1 : 0;
    if (this.gaps >= 10) return 'stop';
    if (this.gaps) return 'keep';
    this.since += ms;
    const n = this.times.push(ms);
    if (n < WINDOW && (n < FEW || this.since < SOON)) return 'keep';
    const kept = this.times.sort((a, b) => a - b).slice(0, Math.floor(n * KEPT));
    this.times.length = this.since = 0;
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
    // (the time a frame takes goes with the square of the scale, at most. A little less, because
    // a picture that only just fits comes late now and then.)
    const step = Math.max(FAR, Math.min(DOWN, 0.95 * Math.sqrt(this.period / now)));
    if (!vain && this.scale > LEAST) return this.to(Math.max(LEAST, this.scale * step));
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
