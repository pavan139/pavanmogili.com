/**
 * What there is to draw, and where it is: solids made of numbers, and groups that carry them.
 * How they get onto the screen is up to gl.ts and stage.ts.
 */

/** Three numbers that belong together. */
export class Vec {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}
  set(x: number, y: number, z: number): this {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  setScalar(s: number): this {
    return this.set(s, s, s);
  }
}

/** A place, a turn and a size in one: 4 by 4 numbers, column after column. */
export type Matrix = Float32Array | number[];
export const matrix = (): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Turned about z, then y, then x, and made larger; then moved to its place. */
export function compose(out: Matrix, at: Vec, turn: Vec, size: Vec): void {
  let [a, b, c, d, e, f] = [1, 0, 1, 0, 1, 0];
  if (turn.x) [a, b] = [Math.cos(turn.x), Math.sin(turn.x)];
  if (turn.y) [c, d] = [Math.cos(turn.y), Math.sin(turn.y)];
  if (turn.z) [e, f] = [Math.cos(turn.z), Math.sin(turn.z)];
  out[0] = c * e * size.x;
  out[1] = (a * f + b * e * d) * size.x;
  out[2] = (b * f - a * e * d) * size.x;
  out[3] = 0;
  out[4] = -c * f * size.y;
  out[5] = (a * e - b * f * d) * size.y;
  out[6] = (b * e + a * f * d) * size.y;
  out[7] = 0;
  out[8] = d * size.z;
  out[9] = -b * c * size.z;
  out[10] = a * c * size.z;
  out[11] = 0;
  out[12] = at.x;
  out[13] = at.y;
  out[14] = at.z;
  out[15] = 1;
}

/** `b` as it stands in `a`. */
export function multiply(out: Matrix, a: Matrix, b: Matrix): void {
  for (let c = 0; c < 16; c += 4) {
    const [x, y, z, w] = [b[c]!, b[c + 1]!, b[c + 2]!, b[c + 3]!];
    for (let r = 0; r < 4; r++) out[c + r] = a[r]! * x + a[r + 4]! * y + a[r + 8]! * z + a[r + 12]! * w;
  }
}

const own = matrix();

/** Something with a place, and whatever rides on it. */
export class Group {
  readonly position = new Vec();
  readonly rotation = new Vec();
  readonly scale = new Vec(1, 1, 1);
  visible = true;
  parent: Group | null = null;
  readonly children: Group[] = [];
  /** where it stands on the page; good after the last picture */
  readonly matrixWorld = { elements: new Float32Array(matrix()) };

  add(...parts: Group[]): this {
    for (const p of parts) {
      p.removeFromParent();
      p.parent = this;
      this.children.push(p);
    }
    return this;
  }
  removeFromParent(): this {
    const all = this.parent?.children;
    if (all) all.splice(all.indexOf(this), 1);
    this.parent = null;
    return this;
  }

  /** Works out where it stands from where its parent does. */
  place(): void {
    const { elements } = this.matrixWorld;
    if (!this.parent) return compose(elements, this.position, this.rotation, this.scale);
    compose(own, this.position, this.rotation, this.scale);
    multiply(elements, this.parent.matrixWorld.elements, own);
  }
  /** The same for everything that rides on it. (Drawing does this for what is visible.) */
  updateMatrixWorld(): void {
    this.place();
    for (const c of this.children) c.updateMatrixWorld();
  }
}

/** Numbers that are kept in graphics memory as well. */
export class Store {
  /** counts up with every change, and what it was when they were last sent over */
  version = 0;
  sent = -1;
  buffer: WebGLBuffer | null = null;
  constructor(readonly array: Float32Array | Int8Array | Uint8Array) {}
}

/** One property of each corner of a solid, or of each copy of it. */
export class Attribute {
  constructor(
    readonly store: Store,
    /** numbers for each corner or copy */
    readonly size: number,
    /** corner by corner, or copy by copy */
    readonly each: 'corner' | 'copy' = 'corner',
    /** the part of the store that is its own */
    readonly array = store.array,
  ) {}
  get count(): number {
    return this.array.length / this.size;
  }
  get version(): number {
    return this.store.version;
  }
}

/** A solid: its corners, the triangles between them, and how many copies of it there are. */
export class Geometry {
  readonly attributes: Record<string, Attribute> = {};
  instanceCount = 1;
  readonly userData: { teeth?: number } = {};
  /** (gl.ts) how the graphics card reads it, and whether that has to be told again */
  vao: WebGLVertexArrayObject | null = null;
  triangles: WebGLBuffer | null = null;
  fresh = true;
  free: (() => void) | null = null;

  /** (one that is still to be made has no triangles: see Kit.later) */
  constructor(public index: Uint16Array | Uint32Array = new Uint16Array(0)) {}

  set(name: string, a: Attribute): this {
    this.attributes[name] = a;
    this.fresh = true;
    return this;
  }
  /** Leaves out the triangles that are never seen. */
  keep(seen: (a: number, b: number, c: number) => boolean): void {
    const { index } = this;
    const left: number[] = [];
    for (let i = 0; i < index.length; i += 3) if (seen(index[i]!, index[i + 1]!, index[i + 2]!)) left.push(index[i]!, index[i + 1]!, index[i + 2]!);
    this.index = index instanceof Uint16Array ? new Uint16Array(left) : new Uint32Array(left);
  }
}

/** A solid that stands somewhere. */
export class Mesh<Paint = unknown> extends Group {
  constructor(
    readonly geometry: Geometry,
    /** what it is drawn with (Stage.solid, ink or glass) */
    readonly material: Paint,
  ) {
    super();
  }
}
