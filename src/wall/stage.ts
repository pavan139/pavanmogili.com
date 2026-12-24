/**
 * The stage: one canvas behind the page's text, showing the page itself as a wall that solid
 * things stand on.
 *
 * World units are CSS pixels, measured from the top left of the document (y runs down the page,
 * so it is negative), with z coming out of the screen. The eye sits in front of the middle of
 * the window and looks through it as through a window frame: whatever lies on the page (z = 0)
 * is drawn exactly where the style sheet put it, however the eye moves, and whatever stands
 * out of the page shifts against it. That is what lets real text and solid parts share a page.
 */
import { Room, type Studio } from './env';
import { Gl, type Program, type Target, type Uniforms } from './gl';
import { Labels } from './labels';
import * as S from './shader';
import { Attribute, Geometry, Group, matrix, Mesh, Store } from './solid';

export type Quality = 'low' | 'mid' | 'high';

interface Spec {
  /** samples for the solids: blocker search, shadow, directions and steps of room light */
  solid: [seek: number, taps: number, dirs: number, steps: number];
  /** samples for a shadow on the bare page */
  page: number;
  /** texels per CSS px of the shadow map, the front picture, and on the page shadow and room light */
  shadow: number;
  cap: number;
  field: number;
  soft: number;
  /** and of the light on the solids, which is where nearly all of the work is */
  light: number;
  /** how often brushed metal looks at the room, across its lines */
  looks: number;
  /** pixels drawn for each px of the page: an ordinary screen gets at least this many, because thin
      edges and small print gain from a picture finer than the screen can show */
  least: number;
  /** and the most the canvas may have */
  pixels: number;
}
export const SPEC: Record<Quality, Spec> = {
  low: { solid: [8, 9, 4, 2], page: 12, shadow: 0.9, cap: 0.4, field: 0.6, soft: 0.2, light: 0.75, looks: 3, least: 1, pixels: 4.1e6 },
  mid: { solid: [14, 18, 6, 2], page: 16, shadow: 1.1, cap: 0.5, field: 0.9, soft: 0.25, light: 1, looks: 3, least: 1.25, pixels: 5.2e6 },
  high: { solid: [20, 30, 6, 3], page: 24, shadow: 1.35, cap: 0.6, field: 1.2, soft: 0.33, light: 1.25, looks: 5, least: 1.5, pixels: 8.4e6 },
};
/** How fine the maps are: a part of the spec, less on a machine that has to save. */
type Maps = Pick<Spec, 'shadow' | 'cap' | 'field' | 'soft' | 'light'>;

/** Nothing may stand farther out of the page than this. */
export const TOP = 320;
const PAD = 72;
/** how many texels of a finer map go into one of a coarser map, across */
const POOL = 4;
const TALL = 8;

export interface View {
  /** the area drawn, in page px */
  top: number;
  width: number;
  height: number;
  /** where the eye is, in page px, and how far from the page */
  eyeX: number;
  eyeY: number;
  eyeZ: number;
}

/** What a solid is drawn with. Print and clear parts lie over the rest: they cast no shadow. */
export class Paint {
  constructor(
    readonly program: Program,
    readonly over = 0,
  ) {}
}

export class Stage {
  readonly gl: Gl;
  readonly scene = new Group();
  readonly labels: Labels;
  /** what every solid is drawn with, and print, and clear parts */
  readonly solid: Paint;
  readonly ink: Paint;
  readonly glass: Paint;
  private readonly lamp: Program;
  /** toward the key light */
  readonly light = unit(-0.47, 0.6, 0.86);
  private readonly spec: Spec;
  private readonly shade: Program;
  private readonly shadeBack: Program;
  private readonly cap: Program;
  private readonly pool: Program;
  private readonly tall: Program;
  private readonly taller: Program;
  private readonly high: Program;
  private readonly block: Program;
  private readonly near: Program;
  private readonly veil: Program;
  private readonly soft: Program;
  private readonly field: Program;
  private readonly wallMat: Program;
  private readonly wallCap: Program;
  private readonly room: Room;
  private readonly rooms: (Studio | undefined)[] = [];
  private wall: Mesh | null = null;
  private shRT!: Target;
  private backRT!: Target;
  private poolRT!: Target;
  private tallRT!: Target;
  private tallerRT!: Target;
  private highRT!: Target;
  private capRT!: Target;
  private blockRT!: Target;
  private nearRT!: Target;
  private veilRT!: Target;
  private softRT!: Target;
  private fieldRT!: Target;
  private lightRT!: Target;
  private readonly blocks: number;
  private maps!: Maps;
  private size = '';
  private readonly u;
  /** 0 day, 1 night */
  private dark = -1;
  readonly stats = { ms: 0, calls: 0, triangles: 0 };
  /** what is in sight: solids, and what lies over them */
  private readonly solids: Mesh<Paint>[] = [];
  private readonly overs: Mesh<Paint>[] = [];

  /** (`size` is what resize() takes. A driver that is busy with shaders keeps everyone waiting who
      asks it for a canvas of another size, so that comes first.) */
  constructor(canvas: HTMLCanvasElement, readonly quality: Quality, size: Parameters<Stage['resize']>) {
    this.spec = SPEC[quality];
    this.blocks = quality === 'high' ? 16 : 8;
    const g = (this.gl = new Gl(canvas));
    this.labels = new Labels(g, Math.max(size[2], SPEC[quality].least));
    const L = this.light;
    this.u = {
      uEye: { value: [0, 0, 0] },
      uL: { value: L },
      uKey: { value: [1, 1, 1] },
      uSoft: { value: 0.19 },
      uSky: { value: [1, 1, 1] },
      uSkyTilt: { value: [-0.12, 0.42, 0.1] },
      uEnvI: { value: 1 },
      uEnvLod: { value: 5 },
      uShMap: { value: [0, 0, 0, 0] },
      uShZ: { value: [TOP, 1 / (TOP + 24)] },
      uSlope: { value: [L[0] / L[2], L[1] / L[2]] },
      uShCell: { value: 6 },
      uCapMap: { value: [0, 0, 0, 0] },
      uCapPx: { value: 0.5 },
      uVeilPx: { value: 0.5 },
      uSoftUv: { value: [0, 0, 0, 0] },
      uFieldUv: { value: [0, 0, 0, 0] },
      uView: { value: matrix() },
      uLightMap: { value: [0, 0, 1, 1] },
      uLightPx: { value: [1, 1] },
      uDeep: { value: [1, 1, 1] },
    } satisfies Uniforms;
    this.resize(...size);
    const taps = (n: [number, number, number, number], reach: number, stride = 3.1) => ({
      SHORT: stride === 3.1 ? 1 : 0,
      SEEK: n[0],
      TAPS: n[1],
      DIRS: n[2],
      STEPS: n[3],
      STRIDE: stride.toFixed(1),
      REACH: reach.toFixed(1),
      ...patterns(n[0], n[1], n[2]),
    });
    const none = taps([1, 1, 1, 1], 8);
    this.lamp = g.program(S.LIGHT_VERT, S.LIGHT_FRAG, taps(this.spec.solid, 26));
    const looks = { ...none, LOOKS: this.spec.looks };
    this.solid = new Paint(g.program(S.SOLID_VERT, S.SOLID_FRAG, looks));
    // printed labels lie in the light of what they are printed on
    this.ink = new Paint(g.program(S.SOLID_VERT, S.SOLID_FRAG, { ...looks, PRINT: 1 }), 1);
    this.glass = new Paint(g.program(S.SOLID_VERT, S.GLASS_FRAG, none), 2);
    this.cap = g.program(S.CAP_VERT, S.CAP_FRAG, none);
    this.shade = g.program(S.SHADOW_VERT, S.SHADOW_FRAG);
    this.shadeBack = this.shade;
    const pool = (step: number, around = 0, height = '(t).r') => g.program(S.QUAD_VERT, S.POOL_FRAG, { STEP: step, AROUND: around, 'HEIGHT(t)': height });
    const { shadow, cap } = this.spec;
    this.pool = pool(POOL);
    this.tall = pool(TALL, 0, '(uShZ.x - (t).r / uShZ.y)');
    this.taller = pool(2);
    // (as far as the widest shadow reaches, and as far as the longest look across the page)
    this.high = pool(1, Math.ceil((52 * shadow) / (2 * TALL)));
    this.block = pool(this.blocks, 0, '(t).a');
    this.near = pool(1, Math.ceil(((this.spec.solid[3] > 2 ? 102 : 36) * cap) / this.blocks));
    this.veil = g.program(S.QUAD_VERT, S.VEIL_FRAG, none);
    this.soft = g.program(S.QUAD_VERT, S.SOFT_FRAG, taps([this.spec.page * 5, 1, 16, 5], 42, 2.4));
    this.field = g.program(S.QUAD_VERT, S.FIELD_FRAG, taps([1, this.spec.page, 1, 1], 42));
    this.wallMat = g.program(S.WALL_VERT, S.WALL_FRAG, none);
    this.wallCap = g.program(S.WALL_VERT, S.WALL_CAP_FRAG, none);
    this.room = new Room(g);
    g.bind('uAtlas', this.labels.texture);
    this.setNight(0);
  }

  /** Room light, 0 day to 1 night. */
  setNight(k: number): void {
    if (k === this.dark) return;
    this.dark = k;
    // together, sky and key light a bare page to exactly 1 (see WALL_FRAG)
    const key = 0.6 + 0.06 * k;
    const { uKey, uSky, uSkyTilt } = this.u;
    const strong = key / this.light[2];
    uKey.value = [1.008 * strong, strong, 0.985 * strong];
    const sky = (1 - key) / (1 + uSkyTilt.value[2]! * 0.78);
    uSky.value = [0.99 * sky, sky, 1.012 * sky];
  }

  /** The page's own colors, as bands down the page: [bottom of the band in px, color]. */
  setWall(width: number, bands: readonly { top: number; bottom: number; color: number }[]): void {
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const M = 400; // the wall runs on past the window's edges
    for (const b of bands) {
      const i = pos.length / 3;
      pos.push(-M, -b.bottom, 0, width + M, -b.bottom, 0, width + M, -b.top, 0, -M, -b.top, 0);
      const c = [(b.color >> 16) / 255, ((b.color >> 8) & 255) / 255, (b.color & 255) / 255];
      for (let k = 0; k < 4; k++) col.push(...c);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    this.wall?.geometry.free?.();
    const g = new Geometry(new Uint16Array(idx));
    g.set('position', new Attribute(new Store(new Float32Array(pos)), 3));
    g.set('aWall', new Attribute(new Store(new Float32Array(col)), 3));
    this.wall = new Mesh(g, null);
  }

  /** `ratio` is drawing-buffer pixels per CSS px, and `share` how much of the full work goes into
      the light, 0 to 1 (see Pace). */
  resize(width: number, height: number, ratio: number, share = 1): void {
    this.gl.screen(Math.round(width * ratio), Math.round(height * ratio), ratio > 2.2);
    const p = this.spec;
    const s: Maps = (this.maps = {
      shadow: Math.min(p.shadow, Math.max(0.9, p.shadow * share)),
      cap: Math.max(0.4, p.cap * share),
      field: Math.max(0.6, p.field * share),
      soft: Math.max(0.2, p.soft * share),
      light: Math.min(ratio, Math.max(0.5, p.light * share)),
    });
    const key = [width, height, ...Object.values(s).map((v) => v.toFixed(3))].join(' ');
    if (key === this.size) return;
    this.size = key;
    for (const t of [this.shRT, this.backRT, this.poolRT, this.tallRT, this.tallerRT, this.highRT, this.capRT, this.blockRT, this.nearRT, this.veilRT, this.softRT, this.fieldRT, this.lightRT]) t?.free();
    const g = this.gl;
    const up = (v: number, m: number) => Math.ceil(v / m) * m;
    const reachX = Math.abs(this.u.uSlope.value[0]!) * TOP;
    const reachY = Math.abs(this.u.uSlope.value[1]!) * TOP;
    const cell = 2 * POOL;
    const sw = Math.min(4096, up((width + reachX + 80) * s.shadow, 2 * TALL));
    const sh = Math.min(4096, up((height + reachY + 80) * s.shadow, 2 * TALL));
    this.shRT = g.target(sw, sh, 'shadow', { smooth: true });
    this.backRT = g.target(sw / 2, sh / 2, 'number', { solid: true });
    this.poolRT = g.target(sw / cell, sh / cell, 'number', { smooth: true });
    this.tallRT = g.target(sw / TALL, sh / TALL, 'number');
    this.tallerRT = g.target(sw / TALL / 2, sh / TALL / 2, 'number');
    this.highRT = g.target(sw / TALL / 2, sh / TALL / 2, 'number');
    const cw = up((width + PAD * 2) * s.cap, 32);
    const ch = up((height + PAD * 2) * s.cap, 32);
    this.capRT = g.target(cw, ch, 'color', { mips: true, solid: true });
    this.blockRT = g.target(cw / this.blocks, ch / this.blocks, 'number');
    this.nearRT = g.target(cw / this.blocks, ch / this.blocks, 'number');
    this.veilRT = g.target(sw / 2, sh / 2, 'byte', { mips: true });
    this.softRT = g.target(Math.ceil(width * s.soft) + 4, Math.ceil(height * s.soft) + 4, 'color', { smooth: true });
    this.fieldRT = g.target(Math.ceil(width * s.field) + 2, Math.ceil(height * s.field) + 2, 'number', { smooth: true });
    this.lightRT = g.target(Math.ceil(width * s.light), Math.ceil(height * s.light), 'color', { deep: true });
    g.bind('uLight', this.lightRT.texture);
    g.bind('uLightZ', this.lightRT.depth!);
    g.bind('uSh', this.shRT.texture);
    g.bind('uShBack', this.poolRT.texture);
    g.bind('uHigh', this.highRT.texture);
    g.bind('uNear', this.nearRT.texture);
    g.bind('uCap', this.capRT.texture);
    g.bind('uVeil', this.veilRT.texture);
    g.bind('uSoftMap', this.softRT.texture);
    g.bind('uFieldMap', this.fieldRT.texture);
    this.u.uVeilPx.value = s.shadow / 2;
    this.u.uShCell.value = cell / s.shadow;
    this.u.uCapPx.value = s.cap;
  }

  /** Finds everything that is to be drawn, and where it stands. */
  private gather(q: Group): void {
    if (!q.visible) return;
    q.place();
    if (q instanceof Mesh) {
      this.gl.send(q.geometry);
      ((q.material as Paint).over ? this.overs : this.solids).push(q as Mesh<Paint>);
    }
    for (const c of q.children) this.gather(c);
  }
  /** Draws everything that is solid. */
  private all(p: Program): void {
    p.use(this.u);
    for (const m of this.solids) this.gl.draw(m, p);
  }

  render(v: View): void {
    const t0 = performance.now();
    const { u, maps: s, gl: g } = this;
    const { gl } = g;
    g.stats.calls = g.stats.triangles = 0;
    this.labels.flush();
    this.solids.length = this.overs.length = 0;
    this.gather(this.scene);
    const n = this.dark > 0.5 ? 1 : 0;
    const room = (this.rooms[n] ??= this.room.build(this.light, n));
    g.bind('uEnv', room.texture, gl.TEXTURE_CUBE_MAP);
    u.uEnvLod.value = room.lod;
    u.uEye.value = [v.eyeX, -v.eyeY, v.eyeZ];
    const y1 = -v.top;
    const y0 = y1 - v.height;

    // the shadow map covers the window and everything whose shadow can reach into it; its
    // corner moves in whole texels, so scrolling never makes an edge crawl
    const snap = (x: number, step: number) => Math.floor(x / step) * step;
    const cell = (2 * POOL) / s.shadow;
    const sw = this.shRT.width / s.shadow;
    const sh = this.shRT.height / s.shadow;
    const sx = snap(-40 + Math.min(0, -u.uSlope.value[0]! * TOP), cell);
    const sy = snap(y0 - 40 + Math.min(0, -u.uSlope.value[1]! * TOP), cell);
    u.uShMap.value = [1 / sw, 1 / sh, -sx / sw, -sy / sh];

    const big = 16 / s.cap;
    const cw = this.capRT.width / s.cap;
    const ch = this.capRT.height / s.cap;
    const cx = snap(-PAD, big);
    const cy = snap(y0 - PAD, big);
    u.uCapMap.value = [1 / cw, 1 / ch, -cx / cw, -cy / ch];

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    g.into(this.shRT);
    this.all(this.shade);
    gl.cullFace(gl.FRONT);
    g.into(this.backRT);
    this.all(this.shadeBack);
    const reduce = (from: Target, to: Target, p: Program) => {
      g.bind('uFrom', from.texture);
      g.fill(to, p, u);
    };
    reduce(this.backRT, this.poolRT, this.pool);
    reduce(this.shRT, this.tallRT, this.tall);
    reduce(this.tallRT, this.tallerRT, this.taller);
    reduce(this.tallerRT, this.highRT, this.high);

    // straight from the front
    const far = TOP + 60;
    u.uView.value = [2 / cw, 0, 0, 0, 0, 2 / ch, 0, 0, 0, 0, -2 / far, 0, -1 - (2 * cx) / cw, -1 - (2 * cy) / ch, (2 * (TOP + 10)) / far - 1, 1];
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    g.into(this.capRT);
    this.all(this.cap);
    if (this.wall) {
      this.wallCap.use(u);
      g.draw(this.wall, this.wallCap);
    }
    g.shrink(this.capRT);
    reduce(this.capRT, this.blockRT, this.block);
    reduce(this.blockRT, this.nearRT, this.near);

    // the light on the bare page (these maps move in whole texels too)
    const over = (t: Target, res: number, edge: number) => {
      const w = t.width / res;
      const h = t.height / res;
      return [1 / w, 1 / h, edge / res / w, -snap(y0 - edge / res, 1 / res) / h];
    };
    u.uSoftUv.value = over(this.softRT, s.soft, 1);
    u.uFieldUv.value = over(this.fieldRT, s.field, 0);
    g.fill(this.veilRT, this.veil, u);
    g.fill(this.softRT, this.soft, u);
    g.fill(this.fieldRT, this.field, u);

    // the window frame, seen from the eye
    const near = v.eyeZ - TOP - 8;
    const end = v.eyeZ + 60;
    u.uView.value = frustum(v.eyeX, -v.eyeY, v.eyeZ, v.width, y0, y1, near, end);
    const { width: lw, height: lh } = this.lightRT;
    const [px, py] = [v.width / lw, v.height / lh];
    u.uLightMap.value = [px / 2, y0 + py / 2, px, py];
    u.uLightPx.value = [lw / g.canvas.width, lh / g.canvas.height];
    u.uDeep.value = [end * near, end, end - near];
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    // (of two parts at the same depth the first one drawn stays: see Builder.geometry)
    gl.depthFunc(gl.LESS);
    g.into(this.lightRT);
    this.all(this.lamp);
    g.into(null);
    // (The side of a tall part right in front of the eye is a sliver, too thin for the graphics card
    // to tell how deep it lies. Pushed back a little, it cannot show through what hides it.)
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(0.05, 0);
    this.all(this.solid.program);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    gl.depthFunc(gl.LEQUAL);
    if (this.wall) {
      this.wallMat.use(u);
      g.draw(this.wall, this.wallMat);
    }
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    // print first, then clear parts, the farthest first
    this.overs.sort((a, b) => a.material.over - b.material.over || a.matrixWorld.elements[14]! - b.matrixWorld.elements[14]!);
    let paint: Paint | null = null;
    for (const m of this.overs) {
      if (m.material !== paint) {
        paint = m.material;
        paint.program.use(u);
        if (paint === this.ink) gl.enable(gl.POLYGON_OFFSET_FILL);
        else gl.disable(gl.POLYGON_OFFSET_FILL);
      }
      g.draw(m, paint.program);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    g.show();
    this.stats.ms = performance.now() - t0;
    this.stats.calls = g.stats.calls;
    this.stats.triangles = g.stats.triangles;
  }

  /** Waits for the shaders, without blocking the page. */
  async warm(): Promise<void> {
    await this.gl.ready([this.lamp, this.solid.program, this.ink.program, this.glass.program, this.cap, this.shade, this.pool, this.tall, this.taller, this.high, this.block, this.near, this.veil, this.soft, this.field, this.wallMat, this.wallCap, ...this.room.programs]);
  }

  /**
   * What is wrong with the picture just drawn, or null. A driver can refuse a render target
   * without an exception, and the page would go black. Only for the first picture: it waits for
   * the graphics card.
   */
  fault(): string | null {
    const { gl, canvas } = this.gl;
    const error = gl.getError();
    if (error === gl.INVALID_FRAMEBUFFER_OPERATION || error === gl.OUT_OF_MEMORY) return `webgl-error-${error}`;
    // a column of pixels near the left edge, where the wall is bare: dark by night, never black
    const column = new Uint8Array(canvas.height * 4);
    gl.readPixels(2, 0, 1, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, column);
    return column.some((v, i) => i % 4 < 3 && v > 8) ? null : 'black-picture';
  }

  dispose(): void {
    this.gl.dispose();
  }
}

/**
 * Where the shaders take their samples: spread evenly over a circle, turn after turn by the
 * golden angle, or in a ring of directions. Written out as numbers, so that no pixel has to work
 * out a sine. A sample of a shadow counts the less the farther out it is.
 */
function patterns(seek: number, taps: number, dirs: number): Record<string, string> {
  const at = (i: number, n: number, turn: number) => {
    const r = Math.sqrt((i + 0.5) / n);
    return [r * Math.cos(i * 2.399963 + turn), r * Math.sin(i * 2.399963 + turn), r] as const;
  };
  const list = (kind: string, n: number, row: (i: number) => readonly number[]) =>
    `${kind}[${n}](${Array.from({ length: n }, (_, i) => `${kind}(${row(i).map((v) => v.toFixed(6)).join(', ')})`).join(', ')})`;
  const counts = Array.from({ length: taps }, (_, i) => Math.exp((-1.5 * (i + 0.5)) / taps));
  const all = counts.reduce((a, b) => a + b, 0);
  return {
    SEEK_LIST: list('vec3', seek, (i) => at(i, seek, 0.7)),
    TAP_LIST: list('vec3', taps, (i) => [...at(i, taps, 2.1).slice(0, 2), counts[i]! / all]),
    CLOSE_LIST: list('vec2', 5, (i) => at(i, 5, 2.1).slice(0, 2)),
    WAY_LIST: list('vec2', dirs, (i) => [Math.cos(((i + 0.35) * 2 * Math.PI) / dirs), Math.sin(((i + 0.35) * 2 * Math.PI) / dirs)]),
  };
}

const unit = (x: number, y: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};

/** What the eye sees through the window: a frame as wide as the page, from y0 up to y1, on the wall. */
function frustum(x: number, y: number, z: number, width: number, y0: number, y1: number, near: number, far: number): number[] {
  // where the edges of the window are, one px in front of the eye
  const [l, r, b, t] = [-x / z, (width - x) / z, (y0 - y) / z, (y1 - y) / z];
  const [sx, sy] = [2 / (r - l), 2 / (t - b)];
  const [ox, oy] = [(r + l) / (r - l), (t + b) / (t - b)];
  const [c, d] = [-(far + near) / (far - near), (-2 * far * near) / (far - near)];
  // (moving the eye to the origin comes first)
  return [sx, 0, 0, 0, 0, sy, 0, 0, ox, oy, c, -1, -sx * x - ox * z, -sy * y - oy * z, -c * z + d, z];
}
