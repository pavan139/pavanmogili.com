/**
 * A rig is one instrument on the page: a set of solids and the code that moves them.
 *
 * Each rig is drawn at its own design size, with its middle at 0, 0, x to the right, y up and
 * z out of the page. The page scales it to the slot the layout gives it, so nothing in a rig
 * needs to know where it is.
 */
import { Group, type Object3D } from 'three';
import { Builder, placed, type Ink, type Place } from './build';
import type { Print } from './labels';
import { Copies, Part } from './parts';
import { LAYER, type Stage } from './stage';

/** Where the pointer is, in the rig's own units. */
export interface Pointer {
  x: number;
  y: number;
  /** over the rig */
  over: boolean;
  down: boolean;
}

export interface Frame {
  /** seconds since the rig came into view, and since the last frame (never more than 1/20) */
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
  build(kit: Kit): Rig | Promise<Rig>;
}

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
    this.still = new Builder(stage.labels);
  }

  /** One part that moves on its own. `parent` lets parts ride on parts. */
  part(build: (b: Builder) => void, place?: Place, parent: Object3D = this.root): Part {
    const b = new Builder(this.stage.labels);
    build(b);
    const p = new Part(b.geometry(), this.stage.solid);
    this.put(p, place, parent);
    this.printed(b, p);
    return p;
  }

  /** Many copies of one solid. They start in a heap at the origin: place each with `at`. */
  copies(n: number, build: (b: Builder) => void, parent: Object3D = this.root): Copies {
    const b = new Builder(null);
    build(b);
    const c = new Copies(b.geometry(), this.stage.solid, n);
    this.put(c, undefined, parent);
    return c;
  }

  /** Labels whose text or place changes: see Copies.print. */
  prints(n: number, ink: Ink = 'dark', parent: Object3D = this.root): Copies {
    const c = new Copies(new Builder(null).blank(ink).geometry(), this.stage.ink, n);
    this.over(c, 15);
    this.put(c, undefined, parent);
    return c;
  }

  /** A clear part. It casts no shadow. */
  glass(build: (b: Builder) => void, place?: Place, parent: Object3D = this.root): Part {
    const b = new Builder(this.stage.labels);
    build(b);
    const p = new Part(b.geometry(), this.stage.glass);
    this.over(p, 20);
    this.put(p, place, parent);
    return p;
  }

  /** The print of a line of text, for `Copies.print`. */
  print(text: string, px: number, weight = 600): Print {
    return this.stage.labels.get(text, weight, 0, px * this.scale);
  }

  private over(c: Copies, order: number): void {
    c.layers.set(LAYER.over);
    c.renderOrder = order;
  }
  /** the labels of a finished builder ride on the part it made */
  private printed(b: Builder, on: Object3D): void {
    if (!b.prints) return;
    const p = new Part(b.prints.geometry(), this.stage.ink);
    p.fixed = b.held;
    this.over(p, 15);
    on.add(p);
    this.made.push(p);
  }
  private put(c: Copies, place: Place | undefined, parent: Object3D): void {
    if (place) {
      placed(place, c.matrix);
      c.matrix.decompose(c.position, c.quaternion, c.scale);
    }
    parent.add(c);
    this.made.push(c);
  }

  /** everything opaque in it, for the ear (ear.ts); print and glass make no sound */
  get solids(): Copies[] {
    return this.made.filter((m) => m.material === this.stage.solid);
  }

  /** (the page calls this once the rig is built) */
  finish(): void {
    if (this.still.empty) return;
    const p = new Part(this.still.geometry(), this.stage.solid);
    this.root.add(p);
    this.made.push(p);
    this.printed(this.still, this.root);
  }
  dispose(): void {
    for (const m of this.made) m.discard();
    this.root.removeFromParent();
  }
}

// ---------------------------------------------------------------------------------------
// Motion. Everything on the wall moves as if somebody took care not to make a noise: it gets
// going slowly, never hurries, and is set down rather than dropped (see rigs/README.md).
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
    // two half steps keep stiff springs steady at 30 frames a second
    const h = dt / 2;
    const near = 1 - Math.exp(-w * h);
    for (let i = 0; i < 2; i++) {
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
