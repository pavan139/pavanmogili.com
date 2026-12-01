/**
 * Shared kit for the request run: palette, materials, a static-geometry batcher, canvas
 * text and small math helpers. Everything static is merged into one mesh per material.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Material,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * A dark stage. Objects are cool white or dark metal; colour comes only from light: each
 * part of the system has its own hue, and the request itself is electric blue.
 */
/**
 * The art direction: paper. One sheet for the ground, white paper for every form, charcoal
 * card for the heavy parts, and a single colour, vermilion, for the request and for whatever
 * the request sets to work. Nothing else is coloured, and nothing changes colour.
 */
export const LOOK = {
  ground: '#e8e7e3',
  form: '#ffffff',
  frame: '#f5f4f1',
  dark: '#30333b',
  accent: '#d53f25',
};

export const PAL = {
  card: LOOK.form,
  cardDim: '#1a1b20',
  balsa: LOOK.frame,
  table: LOOK.ground,
  room: LOOK.ground,
  /** the request, and the parts it sets to work */
  accent: LOOK.accent,
  work: LOOK.accent,
  /** ink printed on the paper */
  ink: '#23262d',
  print: LOOK.dark,
};



export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** smoothstep window: 0 before a, 1 after b */
export const ss = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** ease out with a small overshoot, so parts settle like physical things */
export const back = (x: number) => {
  const t = clamp(x) - 1;
  return 1 + 2.2 * t * t * t + 1.2 * t * t;
};
/** 0 to 1 and back again: for loops that must never jump at the wrap */
export const pingpong = (x: number) => {
  const f = x % 2;
  return f < 1 ? f : 2 - f;
};
/** grows in at the start of a 0..1 journey and shrinks away at its end */
export const inOut = (x: number) => (x <= 0 || x >= 1 ? 0 : Math.min(1, Math.sin(Math.PI * x) * 3.2));
/** rises a→b, falls c→d */
export const bump = (a: number, b: number, c: number, d: number, x: number) => ss(a, b, x) * (1 - ss(c, d, x));

/** 'inlay' is cardDim printed flat on the table: it receives shadows and casts none */
export type MatKey = 'card' | 'cardDim' | 'balsa' | 'accent' | 'ink' | 'grey' | 'inlay';

export interface Mats {
  card: MeshStandardMaterial;
  cardDim: MeshStandardMaterial;
  balsa: MeshStandardMaterial;
  accent: MeshStandardMaterial;
  ink: MeshStandardMaterial;
  grey: MeshStandardMaterial;
  /** the request, and the other requests: balls with a band, so their rolling reads */
  marble: MeshStandardMaterial;
  ghost: MeshStandardMaterial;
  /** smoked glass round the model's layers */
  glass: MeshStandardMaterial;
  /** the parts that are at work at a stop: the district's colour, as matte paint */
  live: MeshStandardMaterial;
}


/** The marble's skin: a band and two dots, so its rolling is readable under the reflections. */
function band(stripe: string | null): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = stripe ? 256 : 4;
  c.height = stripe ? 128 : 4;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, c.width, c.height);
  if (stripe) {
    g.fillStyle = stripe;
    g.fillRect(0, 52, 256, 24);
    g.beginPath();
    g.arc(64, 24, 10, 0, 7);
    g.arc(192, 104, 10, 0, 7);
    g.fill();
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

/** A part in a district's hue. Matte paint, lit like everything else: nothing here gives off light. */
export function tinted(hex: string): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: hex, roughness: 0.74 });
}

export function makeMats(): Mats {
  const std = (color: string, roughness: number, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  const marble = std(PAL.accent, 0.6);
  marble.map = band('#5e170a');
  const ghost = std('#b4b7bd', 0.7);
  ghost.map = band(null);
  const glass = std('#10141f', 0.06);
  glass.transparent = true;
  glass.opacity = 0.3;
  glass.depthWrite = false;
  return {
    card: std(PAL.card, 0.82),
    cardDim: std(PAL.cardDim, 0.94),
    balsa: std(PAL.balsa, 0.78),
    accent: tinted(PAL.accent),
    ink: std(LOOK.dark, 0.8),
    grey: std('#cfcfd1', 0.9),
    marble,
    ghost,
    glass,
    live: tinted(PAL.accent),
  };
}

const M = new Matrix4();
/** A box with softened edges. Thin plates and slivers stay plain boxes (nothing to round). */
export function boxGeo(w: number, h: number, d: number): BufferGeometry {
  const least = Math.min(w, h, d);
  if (least < 0.11) return new BoxGeometry(w, h, d);
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(0.055, least * 0.24));
}

/** Collects static geometry per material and merges it once. */
export class Batch {
  /** What is being built now. Each section becomes its own group, so it can be shown alone. */
  section = 'base';
  private parts = new Map<string, BufferGeometry[]>();
  /**
   * The outline on the table of everything that stands on it, per section, as closed loops of
   * x and z. It is the plan a section leaves on the paper while it is folded away.
   */
  plans = new Map<string, number[][]>();
  private foot(loop: number[]) {
    if (this.section === 'base') return;
    let list = this.plans.get(this.section);
    if (!list) this.plans.set(this.section, (list = []));
    list.push(loop);
  }
  add(mat: MatKey, g: BufferGeometry) {
    const id = `${this.section}|${mat}`;
    let list = this.parts.get(id);
    if (!list) this.parts.set(id, (list = []));
    list.push(g.index ? g.toNonIndexed() : g);
  }
  /** box by centre x/z, sitting on y0 */
  box(mat: MatKey, w: number, h: number, d: number, x: number, z: number, y0 = 0, ry = 0) {
    const g = boxGeo(w, h, d);
    M.makeRotationY(ry);
    g.applyMatrix4(M).translate(x, y0 + h / 2, z);
    this.add(mat, g);
    if (y0 > -0.05 && y0 < 0.2 && Math.max(w, d) >= 0.3) {
      const c = Math.cos(ry);
      const s = Math.sin(ry);
      const loop: number[] = [];
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) loop.push(x + (u * w * c + v * d * s) / 2, z + (-u * w * s + v * d * c) / 2);
      this.foot(loop);
    }
  }
  cyl(mat: MatKey, r: number, h: number, x: number, z: number, y0 = 0, seg = 24) {
    const g = new CylinderGeometry(r, r, h, seg);
    g.translate(x, y0 + h / 2, z);
    this.add(mat, g);
    if (y0 > -0.05 && y0 < 0.2 && r >= 0.2) {
      const loop: number[] = [];
      for (let i = 0; i < 28; i++) loop.push(x + Math.cos((i / 28) * Math.PI * 2) * r, z + Math.sin((i / 28) * Math.PI * 2) * r);
      this.foot(loop);
    }
  }
  /** One merged mesh per material, grouped by section. */
  build(mats: Mats): Map<string, Group> {
    const out = new Map<string, Group>();
    for (const [id, list] of this.parts) {
      const [section, key] = id.split('|') as [string, MatKey];
      const merged = mergeGeometries(list, false);
      if (!merged) continue;
      let group = out.get(section);
      if (!group) out.set(section, (group = new Group()));
      const mesh = new Mesh(merged, key === 'inlay' ? mats.cardDim : mats[key]);
      mesh.receiveShadow = true;
      mesh.castShadow = key !== 'inlay';
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      for (const g of list) g.dispose();
    }
    this.parts.clear();
    return out;
  }
}

/**
 * Closed loops of x and z, drawn on the table as fine ruled lines: each edge is a thin strip,
 * run on by half its width at both ends so corners close.
 */
export function planGeo(loops: number[][], width: number): BufferGeometry {
  const pos: number[] = [];
  const h = width / 2;
  for (const loop of loops) {
    const n = loop.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      let ax = loop[i * 2];
      let az = loop[i * 2 + 1];
      let bx = loop[j * 2];
      let bz = loop[j * 2 + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-4) continue;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      ax -= ux * h;
      az -= uz * h;
      bx += ux * h;
      bz += uz * h;
      const nx = -uz * h;
      const nz = ux * h;
      pos.push(ax + nx, 0, az + nz, bx + nx, 0, bz + nz, ax - nx, 0, az - nz, ax - nx, 0, az - nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  return g;
}

/** A moving part: its own mesh, casting and receiving shadows. */
export function part(geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  return m;
}

export interface TextOpts {
  /** world height of a line of text */
  h: number;
  color?: string;
  weight?: number;
  font?: string;
  align?: 'left' | 'center' | 'right';
  /** letter spacing in em */
  track?: number;
  opacity?: number;
}

const ATLAS = 2048;
let atlas: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; tex: CanvasTexture; mat: MeshBasicMaterial; x: number; y: number; row: number } | null = null;
function getAtlas() {
  if (atlas) return atlas;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  const mat = new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return (atlas = { canvas, g, tex, mat, x: 0, y: 0, row: 0 });
}

/**
 * Ink printed on a plane. Every label is drawn into one shared 2048 px atlas (one texture
 * upload, one material), at a resolution that matches its size on the table.
 */
export function text(str: string, o: TextOpts): Mesh {
  const A = getAtlas();
  const g = A.g;
  const px = Math.min(96, Math.max(30, Math.round(o.h * 120)));
  const font = `${o.weight ?? 600} ${px}px ${o.font ?? "'Instrument Sans', system-ui, sans-serif"}`;
  g.font = font;
  (g as unknown as { letterSpacing: string }).letterSpacing = `${(o.track ?? 0) * px}px`;
  const lines = str.split('\n');
  const lineH = Math.round(px * 1.18);
  const pad = 6;
  const w = Math.min(ATLAS, Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + 12);
  const h = lineH * lines.length + 8;
  if (A.x + w + pad > ATLAS) {
    A.x = 0;
    A.y += A.row + pad;
    A.row = 0;
  }
  const x0 = A.x;
  const y0 = A.y;
  A.x += w + pad;
  A.row = Math.max(A.row, h);
  g.globalAlpha = o.opacity ?? 1;
  g.fillStyle = o.color ?? PAL.ink;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  lines.forEach((l, i) => g.fillText(l, x0 + w / 2, y0 + lineH * i + px * 0.92));
  A.tex.needsUpdate = true;
  const k = o.h / px;
  const geo = new PlaneGeometry(w * k, h * k);
  if (o.align === 'left') geo.translate((w * k) / 2, 0, 0);
  if (o.align === 'right') geo.translate((-w * k) / 2, 0, 0);
  const u0 = x0 / ATLAS;
  const u1 = (x0 + w) / ATLAS;
  const v1 = 1 - y0 / ATLAS;
  const v0 = 1 - (y0 + h) / ATLAS;
  geo.attributes.uv.array.set([u0, v1, u1, v1, u0, v0, u1, v0]);
  const m = new Mesh(geo, A.mat);
  m.renderOrder = 2;
  return m;
}

/** A thin straight link between two points (a citation, a wire), drawn as a stretched box. */
export function link(mat: Material): Mesh {
  const m = new Mesh(new BoxGeometry(1, 1, 1).translate(0, 0, 0.5), mat);
  m.visible = false;
  return m;
}
export function setLink(m: Mesh, ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick: number) {
  m.visible = thick > 0.002;
  if (!m.visible) return;
  m.position.set(ax, ay, az);
  m.lookAt(bx, by, bz);
  m.scale.set(thick, thick, Math.hypot(bx - ax, by - ay, bz - az));
}

/** Text standing up, facing the front (+z), centred at (x, y, z). */
export function wallText(str: string, x: number, y: number, z: number, o: TextOpts): Mesh {
  const m = text(str, o);
  m.position.set(x, y, z);
  return m;
}
