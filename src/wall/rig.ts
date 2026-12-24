/**
 * A rig is one instrument on the page: a set of solids and the code that moves them.
 *
 * Each rig is drawn at its own design size, with its middle at 0, 0, x to the right, y up and
 * z out of the page. The page scales it to the slot the layout gives it, so nothing in a rig
 * needs to know where it is.
 */
import { Builder, type Ink, type Place } from './build';
import type { Print } from './labels';
import { Copies, Part } from './parts';
import { Geometry, Group } from './solid';
import type { Note } from './sound';
import type { Stage } from './stage';

/** Where the pointer is, in the rig's own units. */
export interface Pointer {
  x: number;
  y: number;
  /** over the rig */
  over: boolean;
  down: boolean;
}

export interface Frame {
  /** seconds since the rig came into view, and since the last frame (never more than 1/20), by the
      rig's own clock: see `pace` in RigModule */
  t: number;
  dt: number;
  /** how far the rig has come through the window: 0 as it enters at the bottom, 1 as it leaves */
  seen: number;
  /** the visitor asked for less motion, or paused the page: show a settled state */
  calm: boolean;
  /** 0 day, 1 night */
  night: number;
  pointer: Pointer;
  /** where the eye is: across and up from the middle of the rig, and out from the wall */
  eye: Eye;
}
export interface Eye {
  x: number;
  y: number;
  z: number;
}

/** How far in front of the wall the eye is, in CSS px. (With motion off, tall things lean less.) */
export const eyeDistance = (windowHeight: number, calm = false): number => Math.max(Math.max(windowHeight, 640) * (calm ? 2.4 : 1.35), 900);

/** Where a point at (x, y), `z` above the wall, is seen against the wall. */
export function seenAt(x: number, y: number, z: number, eye: Eye): { x: number; y: number } {
  const out = z / (eye.z - z);
  return { x: x + (x - eye.x) * out, y: y + (y - eye.y) * out };
}
/** The other way round: the point `z` above the wall that is seen at (x, y). */
export function pointAt(x: number, y: number, z: number, eye: Eye): { x: number; y: number } {
  const near = z / eye.z;
  return { x: x + (eye.x - x) * near, y: y + (eye.y - y) * near };
}

/** A wave that runs out over the page from (x, y), in page px. It has come as far as `r`. */
export interface Wave {
  x: number;
  y: number;
  r: number;
}
/** How far a wave pushes down what stands at (x, y), 0 to 1. */
export const dip = (w: Wave | null, x: number, y: number, wide = 80): number => (w ? Math.exp(-(((Math.hypot(x - w.x, y - w.y) - w.r) / wide) ** 2)) : 0);

/**
 * A part that says what it is when somebody points at it (see explain.ts). It may move: its place
 * can be changed at any time, and one that is away has no width.
 */
export interface Region {
  /** its middle, how far its face stands out of the page, and its size */
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /** what it is called, in two or three words */
  name: string;
  /** what it is or does, in one sentence that needs no knowledge of the subject */
  plain: string | (() => string);
  /** and then the terms and numbers for those who know it */
  exact?: string | (() => string);
}

export interface Rig {
  /** Moves the parts. Return false when nothing moved, so the page can rest. */
  update?(f: Frame): boolean | void;
  /** A click or tap on the rig, in its own units. */
  press?(x: number, y: number): void;
  dispose?(): void;
}

export interface RigModule {
  /**
   * Design size in px; the slot's aspect ratio should match. Without one, the rig is laid out in
   * the slot's own pixels (kit.w by kit.h) and built again when the slot changes size.
   */
  size?: readonly [w: number, h: number];
  /** (phones) another design size, when the rig lays itself out differently in a narrow slot */
  small?: readonly [w: number, h: number];
  /** the slot width below which `small` is used (560 if not given) */
  breakAt?: number;
  /**
   * How far its outermost part is from the middle, to the right or to the left, and how far out that
   * stands. At the edges of the page the instrument is drawn a little smaller for it, and stands a
   * little farther in, to stay in the window and clear of the lift.
   */
  reach?: readonly [x: number, z: number];
  /**
   * How many times faster its time goes than the numbers in its file say: `t` and `dt` of its
   * frames are counted that way. Heavy things take longer than light ones.
   */
  pace?: number;
  /** It has been at work for so many seconds, by its own clock, when it is first seen. */
  begin?: number;
  build(kit: Kit): Rig | Promise<Rig>;
}
/** The pace of an instrument that names none. */
export const PACE = 1.7;

/** The slots the page has (page.css gives them the same shapes at the same widths). */
export const SIZE = {
  /** a project's instrument */
  l: { size: [760, 560], small: [360, 420], breakAt: 560 },
  /** a concept's */
  m: { size: [620, 480], small: [360, 320], breakAt: 480 },
  /** a lab's: the same at every width */
  s: { size: [360, 240] },
  /** the full width of the page */
  wide: { size: [1200, 330], small: [360, 420], breakAt: 900 },
} as const satisfies Record<string, Omit<RigModule, 'build'>>;

/** What a rig is built with. */
export class Kit {
  readonly root = new Group();
  /** everything that never moves goes in here; it is drawn in one go */
  readonly still: Builder;
  private readonly made: Copies[] = [];
  /** room between the slot and the edges of the window, in the rig's units */
  left = 0;
  right = 0;
  /** Call this when something outside the frame loop changes what the rig shows. */
  wake: () => void = () => {};
  /**
   * One plain sentence about what is happening at this moment. It stands under the instrument
   * until the next one. Call it as often as is convenient: the same words again do nothing.
   */
  say: (text: string) => void = () => {};
  /** the parts that explain themselves; the last one lies on top */
  readonly parts: Region[] = [];
  /** (for a crowd) finds the part at a point that is seen against the wall, before `parts` are looked through */
  at?: (x: number, y: number, eye: Eye) => Region | null;
  /** how fast its time goes while one of its parts is explained, so that the words can be followed */
  tempo = 0.35;
  /** Something heavy was set down here: a wave runs out from it, over the letters and keys of the page. */
  splash: (x: number, y: number) => void = () => {};
  /** Asks for a sound that does not follow from how the parts move, if the sound is on: `note?.(3, x, y)`. */
  note?: Note;

  constructor(
    readonly stage: Stage,
    /** the design size chosen for this slot */
    readonly w: number,
    readonly h: number,
    /** true in a narrow slot (see RigModule.small) */
    readonly small: boolean,
    /** CSS px per unit: how large the rig is shown */
    readonly scale: number,
    /** the slot in the page, for text and controls that belong to the rig */
    readonly slot: HTMLElement | null,
  ) {
    this.still = new Builder(stage.labels, true);
  }

  /** what is still to be made of it, one thing after the other; each says whether it is done */
  private readonly todo: ((until: number) => boolean)[] = [];
  private step = 0;
  private sent = 0;
  /** everything there was to make is made */
  private whole = false;

  /**
   * Building all of an instrument at once would hold the page up for longer than a picture may
   * take. So `build` only says what there is to make, and it is made in small steps, ahead of time.
   * What needs a solid that has its corners waits for its turn here.
   */
  later(job: () => void): void {
    if (this.whole) job();
    else this.todo.push(() => (job(), true));
  }
  /** (the page, after `finish`) Goes on with it until the time is up. False: there is more to do. */
  work(until = Infinity): boolean {
    while (this.step < this.todo.length) {
      if (until !== Infinity && performance.now() >= until) return false;
      if (this.todo[this.step]!(until)) this.step++;
    }
    return (this.whole = true);
  }
  /** (the page) Sends its solids to the graphics card before they are needed. False: there is more to send. */
  send(until = Infinity): boolean {
    while (this.sent < this.made.length) {
      if (performance.now() >= until) return false;
      this.stage.gl.hand(this.made[this.sent++]!.geometry);
    }
    return true;
  }

  /** One part that moves on its own. `parent` lets parts ride on parts. */
  part(build: (b: Builder) => void, place?: Place, parent: Group = this.root): Part {
    return this.make(new Part(new Geometry(), this.stage.solid), build, place, parent, true);
  }

  /** Many copies of one solid. They start in a heap at the origin: place each with `at`. */
  copies(n: number, build: (b: Builder) => void, parent: Group = this.root): Copies {
    return this.make(new Copies(new Geometry(), this.stage.solid, n), build, undefined, parent, false);
  }

  /** Labels whose text or place changes: see Copies.print. */
  prints(n: number, ink: Ink = 'dark', parent: Group = this.root): Copies {
    return this.make(new Copies(new Geometry(), this.stage.ink, n), (b) => void b.blank(ink), undefined, parent, false);
  }

  /** A clear part. It casts no shadow. */
  glass(build: (b: Builder) => void, place?: Place, parent: Group = this.root): Part {
    return this.make(new Part(new Geometry(), this.stage.glass), build, place, parent, false);
  }

  private make<T extends Copies>(c: T, build: (b: Builder) => void, place: Place | undefined, parent: Group, printed: boolean): T {
    if (place?.at) c.position.set(...place.at);
    if (place?.rot) c.rotation.set(...place.rot);
    if (place?.scale) c.scale.setScalar(place.scale);
    parent.add(c);
    this.made.push(c);
    this.later(() => {
      const b = new Builder(printed ? this.stage.labels : null);
      build(b);
      b.geometry(c.geometry);
      this.printed(b, c);
    });
    return c;
  }

  /** The print of a line of text, for `Copies.print`. */
  print(text: string, px: number, weight = 600): Print {
    return this.stage.labels.get(text, weight, 0, px * this.scale);
  }

  /** Adds a part that explains itself, and hands it back so that it can be moved along. */
  tell(region: Region): Region {
    this.parts.push(region);
    return region;
  }

  /** the labels of a finished builder ride on the part it made */
  private printed(b: Builder, on: Group): void {
    if (!b.prints) return;
    const p = new Part(b.prints.geometry(), this.stage.ink);
    p.fixed = b.held;
    on.add(p);
    this.made.push(p);
  }

  /** everything opaque in it, for the ear (ear.ts); print and glass make no sound */
  get solids(): Copies[] {
    return this.made.filter((m) => m.material === this.stage.solid);
  }

  /** (the page calls this once the rig is built) */
  finish(): void {
    const { still } = this;
    if (still.empty) return;
    const p = new Part(new Geometry(), this.stage.solid);
    this.root.add(p);
    this.made.push(p);
    this.todo.push((until) => still.work(until));
    this.later(() => {
      still.geometry(p.geometry);
      this.printed(still, this.root);
    });
  }
  dispose(): void {
    for (const m of this.made) m.discard();
    // (one that is taken away before it is made: nothing holds these labels yet)
    if (!this.whole) for (const p of this.still.held) p.drop();
    this.root.removeFromParent();
  }
}

// ---------------------------------------------------------------------------------------
// Motion. Everything on the wall moves briskly and without a jolt: it speeds up and slows down
// softly, and is set down rather than dropped (see rigs/README.md).
// ---------------------------------------------------------------------------------------

/**
 * A spring: `x` chases `to`. It takes hold slowly, because the place it pulls toward is on its way
 * to `to` as well, so it can be told something else at any moment and never jerks. Stiffness is per
 * second squared: it has arrived after about 7 / √k seconds. Damping 1 never overshoots.
 */
export class Spring {
  v = 0;
  private aim: number;
  constructor(
    public x: number,
    public to = x,
    private readonly k = 60,
    private readonly z = 1,
  ) {
    this.aim = x;
  }
  step(dt: number): number {
    const w = Math.sqrt(this.k);
    // (small steps keep a stiff spring steady when pictures come late)
    const n = Math.max(2, Math.ceil(w * dt * 2.5));
    const h = dt / n;
    const near = 1 - Math.exp(-w * h);
    for (let i = 0; i < n; i++) {
      this.aim += (this.to - this.aim) * near;
      this.v += (this.k * (this.aim - this.x) - 2 * this.z * w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
  /** Go there at once. */
  set(x: number): this {
    this.x = this.to = this.aim = x;
    this.v = 0;
    return this;
  }
  get still(): boolean {
    return Math.abs(this.to - this.x) < 1e-3 && Math.abs(this.v) < 1e-3 && Math.abs(this.to - this.aim) < 1e-3;
  }
}

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** A color between two others (0xrrggbb). */
export const blend = (a: number, b: number, k: number): number =>
  (mix(a >> 16, b >> 16, k) << 16) | (mix((a >> 8) & 255, (b >> 8) & 255, k) << 8) | mix(a & 255, b & 255, k);
/**
 * 0 to 1 as x goes from a to b, the way a steady hand moves something: no jolt at either end, and
 * fastest halfway, at 1.9 times the average. With a and b the same it is a step.
 */
export const ramp = (a: number, b: number, x: number): number => {
  const q = (x - a) / (b - a);
  const k = Number.isNaN(q) ? (x < a ? 0 : 1) : clamp(q);
  return k * k * k * (k * (6 * k - 15) + 10);
};
/**
 * For a long way: 0 to 1 over `time` seconds, `t` seconds after it set off. It takes `soft` seconds
 * to get going, runs at an even speed, and takes as long to stop. (A ramp is almost twice as fast
 * halfway as on average.)
 */
export function glide(t: number, time: number, soft = 0.6): number {
  const a = Math.min(soft, time / 2);
  const k = clamp(t, 0, time);
  // (stopping is starting backwards)
  const s = Math.min(k, time - k);
  const part = (s < a ? (s / a) ** 3 * (a - s / 2) : s - a / 2) / (time - a);
  return k < time / 2 ? part : 1 - part;
}
/** The seconds a glide of this many px takes, at this speed once it is under way. */
export const lasting = (way: number, speed: number, soft = 0.6): number => (way > speed * soft ? way / speed + soft : 2 * Math.sqrt((way * soft) / speed));
/**
 * Moves x toward `to`, covering the same share of the gap per second at any frame rate. It starts
 * at full speed, so it is for light and color; what moves gets a Spring.
 */
export const ease = (x: number, to: number, rate: number, dt: number): number => to + (x - to) * Math.exp(-rate * dt);

/** Repeatable random numbers: the same rig looks the same on every visit. */
export const dice = (seed: number): (() => number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
