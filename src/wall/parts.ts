/** Things that move: single parts, and many copies of one solid drawn together. */
import { Color, InstancedBufferAttribute, type InstancedBufferGeometry, Mesh, type RawShaderMaterial } from 'three';
import { discard } from './build';
import type { Print } from './labels';

const _c = new Color();
const attr = (g: InstancedBufferGeometry, name: string, n: number, fill: readonly [number, number, number, number]): Float32Array => {
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a.set(fill, i * 4);
  const b = new InstancedBufferAttribute(a, 4);
  g.setAttribute(name, b);
  return a;
};

/**
 * Copies of one solid. Each has its own place, turn and size, and can be painted, lit, made
 * wider or given a label. The arrays are written directly; `send` uploads what changed.
 */
export class Copies extends Mesh<InstancedBufferGeometry, RawShaderMaterial> {
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  private tints: Float32Array | null = null;
  private exts: Float32Array | null = null;
  private uvs: Float32Array | null = null;
  /** the label each copy shows */
  private readonly lines: Print[] = [];
  /** the labels that are part of the solid itself */
  fixed: readonly Print[] = [];

  constructor(
    geometry: InstancedBufferGeometry,
    material: RawShaderMaterial,
    readonly max: number,
  ) {
    super(geometry, material);
    this.frustumCulled = false;
    this.x = attr(geometry, 'iX', max, [1, 0, 0, 0]);
    this.y = attr(geometry, 'iY', max, [0, 1, 0, 0]);
    this.z = attr(geometry, 'iZ', max, [0, 0, 1, 0]);
    geometry.instanceCount = max;
  }

  /** how many of them are drawn */
  get shown(): number {
    return this.geometry.instanceCount;
  }
  set shown(n: number) {
    this.geometry.instanceCount = Math.max(0, Math.min(this.max, n));
    this.visible = n > 0;
  }

  /** Place one, unturned. */
  at(i: number, x: number, y: number, z: number, s = 1): this {
    const k = i * 4;
    const { x: X, y: Y, z: Z } = this;
    X[k] = s;
    X[k + 1] = X[k + 2] = 0;
    X[k + 3] = x;
    Y[k + 1] = s;
    Y[k] = Y[k + 2] = 0;
    Y[k + 3] = y;
    Z[k + 2] = s;
    Z[k] = Z[k + 1] = 0;
    Z[k + 3] = z;
    this.touch('iX');
    this.touch('iY');
    this.touch('iZ');
    return this;
  }

  /** Move one in or out of the page and nothing else (the cheapest move there is). */
  lift(i: number, z: number): void {
    this.z[i * 4 + 3] = z;
    this.touch('iZ');
  }
  slide(i: number, x: number, y: number): void {
    this.x[i * 4 + 3] = x;
    this.y[i * 4 + 3] = y;
    this.touch('iX');
    this.touch('iY');
  }

  /** Place one, turned about x, then y, then z. */
  pose(i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, s = 1): this {
    const a = Math.cos(rx);
    const b = Math.sin(rx);
    const c = Math.cos(ry);
    const d = Math.sin(ry);
    const e = Math.cos(rz);
    const f = Math.sin(rz);
    const k = i * 4;
    const { x: X, y: Y, z: Z } = this;
    X[k] = s * c * e;
    X[k + 1] = s * (b * d * e - a * f);
    X[k + 2] = s * (a * d * e + b * f);
    X[k + 3] = x;
    Y[k] = s * c * f;
    Y[k + 1] = s * (b * d * f + a * e);
    Y[k + 2] = s * (a * d * f - b * e);
    Y[k + 3] = y;
    Z[k] = -s * d;
    Z[k + 1] = s * b * c;
    Z[k + 2] = s * a * c;
    Z[k + 3] = z;
    this.touch('iX');
    this.touch('iY');
    this.touch('iZ');
    return this;
  }

  /**
   * Lay one between two points. It has to be made 1 px long, standing on z = 0 (for a rod:
   * `b.cyl(r, 1, M.rod, { bevel: 0, segs: 10 })`); `s` scales its width.
   */
  aim(i: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number, s = 1): this {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz) || 1e-4;
    const flat = Math.hypot(dx, dy);
    // two directions across it: one in the plane of the page, one square to both
    const ux = flat < 1e-4 ? 1 : -dy / flat;
    const uy = flat < 1e-4 ? 0 : dx / flat;
    const vx = (-dz * uy) / len;
    const vy = (dz * ux) / len;
    const vz = (dx * uy - dy * ux) / len;
    const k = i * 4;
    this.x.set([ux * s, vx * s, dx, ax], k);
    this.y.set([uy * s, vy * s, dy, ay], k);
    this.z.set([0, vz * s, dz, az], k);
    this.touch('iX');
    this.touch('iY');
    this.touch('iZ');
    return this;
  }

  /** Paint one: `k` is how much of its own color the paint covers. */
  tint(i: number, hex: number, k = 1): this {
    this.tints ??= attr(this.geometry, 'iTint', this.max, [0, 0, 0, 0]);
    this.tints[i * 4] = ((hex >> 16) & 255) / 255;
    this.tints[i * 4 + 1] = ((hex >> 8) & 255) / 255;
    this.tints[i * 4 + 2] = (hex & 255) / 255;
    this.tints[i * 4 + 3] = k;
    this.touch('iTint');
    return this;
  }
  private ext(): Float32Array {
    return (this.exts ??= attr(this.geometry, 'iExt', this.max, [0, 0, 0, 0]));
  }
  /** Make one wider and taller without touching its edges. */
  stretch(i: number, w: number, h = 0): this {
    const e = this.ext();
    e[i * 4] = w;
    e[i * 4 + 1] = h;
    this.touch('iExt');
    return this;
  }
  /** How strongly its lamps burn. */
  glow(i: number, v: number): this {
    this.ext()[i * 4 + 2] = v;
    this.touch('iExt');
    return this;
  }

  /** (label sheets, see Kit.labels) Print a line on one: its middle at x, y, and its height in px. */
  print(i: number, p: Print, px: number, x: number, y: number, z: number): this {
    this.uvs ??= attr(this.geometry, 'iUv', this.max, [0, 0, 1, 1]);
    const was = this.lines[i];
    if (was !== p) {
      p.hold();
      was?.drop();
      this.lines[i] = p;
    }
    const w = (p.w + p.pad * 2) * px;
    const h = (p.top + p.bot + p.pad * 2) * px;
    // centered on the x-height, which is where a line of small letters looks centered
    this.at(i, x, y + ((p.top - p.bot) / 2 - 0.35) * px, z);
    this.stretch(i, w - 1, h - 1);
    this.uvs.set([p.u0, p.v1, p.u1 - p.u0, p.v0 - p.v1], i * 4);
    this.touch('iUv');
    return this;
  }

  /**
   * Print a line on one side of a drum that turns about the x axis: the drum's middle, how far
   * it has turned, and the distance from its middle to the side.
   */
  printFace(i: number, p: Print, px: number, x: number, y: number, z: number, turn: number, out: number): this {
    this.print(i, p, px, 0, 0, 0);
    const dy = this.y[i * 4 + 3]!;
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    return this.pose(i, x, y - s * out + c * dy, z + c * out + s * dy, turn, 0, 0);
  }

  /** Take them down for good. */
  discard(): void {
    for (const p of [...this.lines, ...this.fixed]) p?.drop();
    discard(this.geometry);
    this.removeFromParent();
  }

  private touch(name: string): void {
    (this.geometry.attributes[name] as InstancedBufferAttribute).needsUpdate = true;
  }
}

/** One moving part. Move it with position and rotation, as any three.js object. */
export class Part extends Copies {
  constructor(geometry: InstancedBufferGeometry, material: RawShaderMaterial) {
    super(geometry, material, 1);
  }
  paint(hex: number, k = 1): this {
    return this.tint(0, hex, k);
  }
  light(v: number): this {
    return this.glow(0, v);
  }
}

export const hex = (r: number, g: number, b: number): number => _c.setRGB(r, g, b).getHex();
