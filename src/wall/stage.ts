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
import {
  Color,
  type Camera,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  NoToneMapping,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PerspectiveCamera,
  RawShaderMaterial,
  RedFormat,
  RGBAFormat,
  Scene,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  BackSide,
  FrontSide,
  BufferGeometry,
  BufferAttribute,
  type Texture,
  DataTexture,
} from 'three';
import { studio } from './env';
import { Labels } from './labels';
import * as S from './shader';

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
  /** most pixels the canvas may have */
  pixels: number;
}
const SPEC: Record<Quality, Spec> = {
  low: { solid: [8, 9, 4, 2], page: 12, shadow: 0.9, cap: 0.4, field: 0.6, soft: 0.2, pixels: 1.3e6 },
  mid: { solid: [14, 18, 6, 2], page: 16, shadow: 1.1, cap: 0.5, field: 0.9, soft: 0.25, pixels: 2.6e6 },
  high: { solid: [20, 30, 6, 3], page: 24, shadow: 1.35, cap: 0.6, field: 1.2, soft: 0.33, pixels: 4.2e6 },
};

/** Nothing may stand farther out of the page than this. */
export const TOP = 320;
const PAD = 72;
const POOL = 4;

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

/** what is drawn in which pass: prints and glass cast no shadow and leave no height */
export const LAYER = { solid: 0, wall: 1, over: 2, wallCap: 3 } as const;

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly labels = new Labels();
  /** what every solid is drawn with, and clear parts */
  readonly solid: RawShaderMaterial;
  readonly glass: RawShaderMaterial;
  readonly ink: RawShaderMaterial;
  readonly light = new Vector3(-0.47, 0.6, 0.86).normalize();
  private readonly eye = new PerspectiveCamera();
  private readonly front = new OrthographicCamera();
  private readonly spec: Spec;
  private readonly shade: RawShaderMaterial;
  private readonly shadeBack: RawShaderMaterial;
  private readonly cap: RawShaderMaterial;
  private readonly pool: RawShaderMaterial;
  private readonly veil: RawShaderMaterial;
  private readonly soft: RawShaderMaterial;
  private readonly field: RawShaderMaterial;
  private readonly wallMat: RawShaderMaterial;
  private readonly wallCap: RawShaderMaterial;
  private readonly quadScene = new Scene();
  private readonly quad: Mesh;
  private wall: Mesh | null = null;
  private wall2: Mesh | null = null;
  private shRT!: WebGLRenderTarget;
  private backRT!: WebGLRenderTarget;
  private poolRT!: WebGLRenderTarget;
  private capRT!: WebGLRenderTarget;
  private veilRT!: WebGLRenderTarget;
  private softRT!: WebGLRenderTarget;
  private fieldRT!: WebGLRenderTarget;
  private size = '';
  private env: ReturnType<typeof studio>[] = [];
  private readonly u;
  private ratio = 1;
  /** 0 day, 1 night */
  private dark = -1;
  readonly stats = { ms: 0, calls: 0, triangles: 0 };
  /** the driver refused a shader (three.js would log it, and draw nothing) */
  private refused = false;

  constructor(canvas: HTMLCanvasElement, readonly quality: Quality) {
    this.spec = SPEC[quality];
    const r = new WebGLRenderer({ canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
    r.autoClear = false;
    r.toneMapping = NoToneMapping;
    r.setPixelRatio(1);
    r.info.autoReset = false;
    r.debug.onShaderError = (gl, program, vertex, fragment) => {
      this.refused = true;
      console.warn('[wall] no shader', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment));
    };
    this.renderer = r;
    this.scene.matrixWorldAutoUpdate = true;

    const L = this.light;
    this.u = {
      uEye: { value: new Vector3() },
      uL: { value: L },
      uKey: { value: new Color(1, 1, 1) },
      uSoft: { value: 0.15 },
      uSky: { value: new Color(1, 1, 1) },
      uSkyTilt: { value: new Vector3(-0.12, 0.42, 0.1) },
      uEnvI: { value: 1 },
      uEnv: { value: null as Texture | null },
      uEnvLod: { value: 5 },
      uSh: { value: null as Texture | null },
      uShBack: { value: null as Texture | null },
      uShMap: { value: new Vector4() },
      uShZ: { value: new Vector2(TOP, 1 / (TOP + 24)) },
      uSlope: { value: new Vector2(L.x / L.z, L.y / L.z) },
      uShCell: { value: 6 },
      uCap: { value: null as Texture | null },
      uCapMap: { value: new Vector4() },
      uCapPx: { value: 0.5 },
      uAtlas: { value: this.labels.texture },
      uPic: { value: blank() },
      uVeil: { value: null as Texture | null },
      uVeilPx: { value: 0.5 },
      uSoftMap: { value: null as Texture | null },
      uSoftUv: { value: new Vector4() },
      uFieldMap: { value: null as Texture | null },
      uFieldUv: { value: new Vector4() },
      uFrom: { value: null as Texture | null },
    };
    const taps = (n: [number, number, number, number], reach: number, stride = 3.1) => ({
      SEEK: n[0],
      TAPS: n[1],
      DIRS: n[2],
      STEPS: n[3],
      STRIDE: stride.toFixed(1),
      REACH: reach.toFixed(1),
    });
    const make = (vertexShader: string, fragmentShader: string, defines: Record<string, string | number> = {}) =>
      new RawShaderMaterial({ glslVersion: GLSL3, uniforms: this.u, vertexShader, fragmentShader, defines, blending: NoBlending });
    const none = taps([1, 1, 1, 1], 8);
    this.solid = make(S.SOLID_VERT, S.SOLID_FRAG, taps(this.spec.solid, 26));
    this.glass = make(S.SOLID_VERT, S.GLASS_FRAG, none);
    // printed labels: the solids' own light, with little to spend on a few thin strokes
    this.ink = make(S.SOLID_VERT, S.SOLID_FRAG, { ...taps([5, 6, 4, 2], 26), PRINT: 1 });
    this.ink.polygonOffset = true;
    this.ink.polygonOffsetFactor = this.ink.polygonOffsetUnits = -1;
    for (const m of [this.glass, this.ink]) Object.assign(m, { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    this.cap = make(S.CAP_VERT, S.CAP_FRAG, none);
    this.shade = make(S.SHADOW_VERT, S.SHADOW_FRAG);
    this.shade.colorWrite = false;
    this.shade.side = FrontSide;
    this.shadeBack = make(S.SHADOW_VERT, S.SHADOW_FRAG);
    this.shadeBack.side = BackSide;
    this.pool = make(S.QUAD_VERT, S.POOL_FRAG, { POOL });
    this.veil = make(S.QUAD_VERT, S.VEIL_FRAG, none);
    this.soft = make(S.QUAD_VERT, S.SOFT_FRAG, taps([48, 1, 16, 5], 42, 2.4));
    this.field = make(S.QUAD_VERT, S.FIELD_FRAG, taps([1, this.spec.page, 1, 1], 42));
    this.wallMat = make(S.WALL_VERT, S.WALL_FRAG, none);
    this.wallCap = make(S.WALL_VERT, S.WALL_CAP_FRAG, none);
    this.wallCap.allowOverride = false;
    for (const m of [this.pool, this.veil, this.soft, this.field]) Object.assign(m, { depthTest: false, depthWrite: false });

    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(tri, this.pool);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.setNight(0);
  }

  /** Room light, 0 day to 1 night. Two studios are kept and the nearer one is reflected. */
  setNight(k: number): void {
    if (k === this.dark) return;
    this.dark = k;
    const n = k > 0.5 ? 1 : 0;
    this.env[n] ??= studio(this.renderer, this.light, n);
    this.u.uEnv.value = this.env[n]!.texture;
    this.u.uEnvLod.value = this.env[n]!.lod;
    // together, sky and key light a bare page to exactly 1 (see WALL_FRAG)
    const key = 0.6 + 0.06 * k;
    this.u.uKey.value.setRGB(1.008, 1, 0.985).multiplyScalar(key / this.light.z);
    this.u.uSky.value.setRGB(0.99, 1, 1.012).multiplyScalar((1 - key) / (1 + this.u.uSkyTilt.value.z * 0.78));
    this.u.uEnvI.value = 1;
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
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aWall', new BufferAttribute(new Float32Array(col), 3));
    g.setIndex(idx);
    if (!this.wall) {
      this.wall = new Mesh(g, this.wallMat);
      this.wall2 = new Mesh(g, this.wallCap);
      for (const m of [this.wall, this.wall2]) m.frustumCulled = false;
      this.wall.renderOrder = 10;
      this.wall.layers.set(LAYER.wall);
      this.wall2.layers.set(LAYER.wallCap);
      this.scene.add(this.wall, this.wall2);
    } else {
      this.wall.geometry.dispose();
      this.wall.geometry = this.wall2!.geometry = g;
    }
  }

  /** `ratio` is drawing-buffer pixels per CSS px, before the budget is applied. */
  resize(width: number, height: number, ratio: number): void {
    const most = Math.sqrt(this.spec.pixels / (width * height));
    this.ratio = Math.min(ratio, most);
    const key = `${width}|${height}|${this.ratio.toFixed(3)}`;
    if (key === this.size) return;
    const old = this.size.split('|');
    this.size = key;
    this.renderer.setSize(Math.round(width * this.ratio), Math.round(height * this.ratio), false);
    if (old[0] === String(width) && old[1] === String(height)) return;
    for (const t of [this.shRT, this.backRT, this.poolRT, this.capRT, this.veilRT, this.softRT, this.fieldRT]) t?.dispose();
    const s = this.spec;
    const up = (v: number, m: number) => Math.ceil(v / m) * m;
    const reachX = Math.abs(this.u.uSlope.value.x) * TOP;
    const reachY = Math.abs(this.u.uSlope.value.y) * TOP;
    const cell = 2 * POOL;
    const sw = Math.min(4096, up((width + reachX + 80) * s.shadow, cell));
    const sh = Math.min(4096, up((height + reachY + 80) * s.shadow, cell));
    const depth = new DepthTexture(sw, sh, UnsignedIntType);
    depth.compareFunction = LessEqualCompare;
    depth.minFilter = depth.magFilter = LinearFilter;
    this.shRT = new WebGLRenderTarget(sw, sh, { format: RedFormat, type: UnsignedByteType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: depth, generateMipmaps: false });
    const half = { format: RedFormat, type: HalfFloatType, generateMipmaps: false } as const;
    this.backRT = new WebGLRenderTarget(sw / 2, sh / 2, { ...half, minFilter: NearestFilter, magFilter: NearestFilter });
    this.poolRT = new WebGLRenderTarget(sw / cell, sh / cell, { ...half, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    const cw = up((width + PAD * 2) * s.cap, 32);
    const ch = up((height + PAD * 2) * s.cap, 32);
    this.capRT = new WebGLRenderTarget(cw, ch, { format: RGBAFormat, type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
    this.veilRT = new WebGLRenderTarget(sw / 2, sh / 2, { format: RedFormat, type: UnsignedByteType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
    const flat = { type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false } as const;
    this.softRT = new WebGLRenderTarget(Math.ceil(width * s.soft) + 4, Math.ceil(height * s.soft) + 4, { ...flat, format: RGBAFormat });
    this.fieldRT = new WebGLRenderTarget(Math.ceil(width * s.field) + 2, Math.ceil(height * s.field) + 2, { ...flat, format: RedFormat });
    this.u.uSh.value = depth;
    this.u.uShBack.value = this.poolRT.texture;
    this.u.uCap.value = this.capRT.texture;
    this.u.uVeil.value = this.veilRT.texture;
    this.u.uSoftMap.value = this.softRT.texture;
    this.u.uFieldMap.value = this.fieldRT.texture;
    this.u.uVeilPx.value = s.shadow / 2;
    this.u.uShCell.value = cell / s.shadow;
    this.u.uCapPx.value = s.cap;
  }

  get pixelRatio(): number {
    return this.ratio;
  }

  private pass(target: WebGLRenderTarget | null, camera: Camera, over: RawShaderMaterial | null, layers: number[], clear?: [number, number, number, number]): void {
    const r = this.renderer;
    this.scene.overrideMaterial = over;
    camera.layers.disableAll();
    for (const l of layers) camera.layers.enable(l);
    r.setRenderTarget(target);
    if (clear) {
      r.setClearColor(new Color().setRGB(clear[0], clear[1], clear[2]), clear[3]);
      r.clear(true, true, false);
    }
    r.render(this.scene, camera);
  }
  private fill(target: WebGLRenderTarget, material: RawShaderMaterial): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.front);
  }

  render(v: View): void {
    const t0 = performance.now();
    const { u, spec: s, front, eye } = this;
    this.renderer.info.reset();
    this.labels.flush(this.renderer);
    u.uEye.value.set(v.eyeX, -v.eyeY, v.eyeZ);
    const y1 = -v.top;
    const y0 = y1 - v.height;

    // the shadow map covers the window and everything whose shadow can reach into it; its
    // corner moves in whole texels, so scrolling never makes an edge crawl
    const snap = (x: number, step: number) => Math.floor(x / step) * step;
    const cell = (2 * POOL) / s.shadow;
    const sw = this.shRT.width / s.shadow;
    const sh = this.shRT.height / s.shadow;
    const sx = snap(-40 + Math.min(0, -u.uSlope.value.x * TOP), cell);
    const sy = snap(y0 - 40 + Math.min(0, -u.uSlope.value.y * TOP), cell);
    u.uShMap.value.set(1 / sw, 1 / sh, -sx / sw, -sy / sh);

    const big = 16 / s.cap;
    const cw = this.capRT.width / s.cap;
    const ch = this.capRT.height / s.cap;
    const cx = snap(-PAD, big);
    const cy = snap(y0 - PAD, big);
    u.uCapMap.value.set(1 / cw, 1 / ch, -cx / cw, -cy / ch);
    front.left = cx;
    front.right = cx + cw;
    front.bottom = cy;
    front.top = cy + ch;
    front.near = 0;
    front.far = TOP + 60;
    front.position.set(0, 0, TOP + 10);
    front.updateProjectionMatrix();

    this.pass(this.shRT, front, this.shade, [LAYER.solid], [0, 0, 0, 0]);
    this.scene.matrixWorldAutoUpdate = false;
    this.pass(this.backRT, front, this.shadeBack, [LAYER.solid], [0, 0, 0, 0]);
    u.uFrom.value = this.backRT.texture;
    this.fill(this.poolRT, this.pool);
    this.pass(this.capRT, front, this.cap, [LAYER.solid, LAYER.wallCap], [0, 0, 0, 0]);

    // the light on the bare page (these maps move in whole texels too)
    const over = (map: Vector4, t: WebGLRenderTarget, res: number, edge: number) => {
      const w = t.width / res;
      const h = t.height / res;
      map.set(1 / w, 1 / h, edge / res / w, -snap(y0 - edge / res, 1 / res) / h);
    };
    over(u.uSoftUv.value, this.softRT, s.soft, 1);
    over(u.uFieldUv.value, this.fieldRT, s.field, 0);
    this.fill(this.veilRT, this.veil);
    this.fill(this.softRT, this.soft);
    this.fill(this.fieldRT, this.field);

    // the window frame, seen from the eye
    const near = v.eyeZ - TOP - 8;
    const k = near / v.eyeZ;
    eye.position.copy(u.uEye.value);
    eye.updateMatrixWorld();
    eye.projectionMatrix.makePerspective((0 - v.eyeX) * k, (v.width - v.eyeX) * k, (y1 + v.eyeY) * k, (y0 + v.eyeY) * k, near, v.eyeZ + 60);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    this.pass(null, eye, null, [LAYER.solid, LAYER.wall, LAYER.over], [0, 0, 0, 1]);
    this.scene.matrixWorldAutoUpdate = true;
    this.stats.ms = performance.now() - t0;
    this.stats.calls = this.renderer.info.render.calls;
    this.stats.triangles = this.renderer.info.render.triangles;
  }

  /** Compiles every shader without blocking the page. */
  async warm(): Promise<void> {
    const all = new Scene();
    const g = this.quad.geometry;
    for (const m of [this.solid, this.ink, this.glass, this.cap, this.shade, this.shadeBack, this.pool, this.veil, this.soft, this.field, this.wallMat, this.wallCap]) all.add(new Mesh(g, m));
    await this.renderer.compileAsync(all, this.front);
  }

  /**
   * What is wrong with the picture just drawn, or null. A driver can refuse a shader or a render
   * target without an exception, and the page would go black. Only for the first picture: it
   * waits for the graphics card.
   */
  fault(): string | null {
    if (this.refused) return 'shader-refused';
    const gl = this.renderer.getContext();
    const error = gl.getError();
    if (error === gl.INVALID_FRAMEBUFFER_OPERATION || error === gl.OUT_OF_MEMORY) return `webgl-error-${error}`;
    // a column of pixels near the left edge, where the wall is bare: dark by night, never black
    const { height } = this.renderer.domElement;
    const column = new Uint8Array(height * 4);
    gl.readPixels(2, 0, 1, height, gl.RGBA, gl.UNSIGNED_BYTE, column);
    return column.some((v, i) => i % 4 < 3 && v > 8) ? null : 'black-picture';
  }

  dispose(): void {
    for (const t of [this.shRT, this.backRT, this.poolRT, this.capRT, this.veilRT, this.softRT, this.fieldRT]) t?.dispose();
    for (const e of this.env) e?.dispose();
    this.labels.dispose();
    this.renderer.dispose();
  }
}

function blank(): Texture {
  const t = new DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
}
