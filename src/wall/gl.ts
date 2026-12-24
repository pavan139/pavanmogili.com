/**
 * The renderer: the small part of WebGL 2 that the wall needs.
 *
 * A general 3D library is several times the code of everything else on this page, and a slow
 * phone spends most of the wait for its first picture reading code. The wall draws one kind of
 * thing, copies of a solid, in a handful of passes. That takes no more than this.
 */
import { contextOf } from '../device';
import type { Geometry, Mesh, Store } from './solid';

/** the uniforms: numbers, vectors and textures, by name. Every pass is given the same ones. */
export type Uniforms = Record<string, { value: number | ArrayLike<number> | WebGLTexture | null }>;

/** where the shaders find each property of a corner or a copy */
const PLACE: Record<string, number> = { position: 0, normal: 1, aCol: 2, aWall: 2, aSrf: 3, aUv: 4, iX: 5, iY: 6, iZ: 7, iTint: 8, iExt: 9, iUv: 10 };
/** what a copy is like when nothing is said: as it was built, where it was built, unpainted */
const PLAIN: Record<string, readonly number[]> = { iX: [1, 0, 0, 0], iY: [0, 1, 0, 0], iZ: [0, 0, 1, 0], iTint: [0, 0, 0, 0], iExt: [0, 0, 0, 0], iUv: [0, 0, 1, 1] };
/** each texture has a unit of its own, so it is bound once and stays; the last one is for changes */
const UNITS = ['uSh', 'uShBack', 'uCap', 'uAtlas', 'uEnv', 'uSoftMap', 'uFieldMap', 'uVeil', 'uFrom', 'uHigh', 'uNear', 'uLight', 'uLightZ'];
const EDIT = 15;

/** A picture that is drawn to be read by a later pass. */
export interface Target {
  frame: WebGLFramebuffer;
  texture: WebGLTexture;
  /** how far away what is in the picture is, if that was asked for */
  depth: WebGLTexture | null;
  width: number;
  height: number;
  /** smaller copies are made after each drawing */
  mips: boolean;
  free(): void;
}
/** `shadow`: only depth, read with a comparison. The others hold color or a single number. */
type Kind = 'shadow' | 'number' | 'byte' | 'color';

/** A shader, told what it needs when it is used. It is translated in the background. */
export class Program {
  private readonly handle: WebGLProgram;
  private readonly parts: WebGLShader[];
  private list: { name: string; at: WebGLUniformLocation; type: number; last: ArrayLike<number> | number | null }[] | null = null;
  /** where the matrix of a solid goes */
  model: WebGLUniformLocation | null = null;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertex: string,
    fragment: string,
    defines: Record<string, string | number> = {},
  ) {
    const head = `#version 300 es\n${Object.entries(defines)
      .map(([k, v]) => `#define ${k} ${v}\n`)
      .join('')}`;
    const p = (this.handle = gl.createProgram());
    this.parts = [
      [gl.VERTEX_SHADER, vertex] as const,
      [gl.FRAGMENT_SHADER, fragment] as const,
    ].map(([type, source]) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, head + source);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    for (const [name, at] of Object.entries(PLACE)) if (new RegExp(`\\b${name}\\b`).test(vertex)) gl.bindAttribLocation(p, at, name);
    gl.linkProgram(p);
  }

  /** (`ext` tells without waiting; a browser without it is asked when the shader is used) */
  done(ext: { COMPLETION_STATUS_KHR: number } | null): boolean {
    return !ext || !!this.gl.getProgramParameter(this.handle, ext.COMPLETION_STATUS_KHR);
  }

  /** Look it over once it is translated. A driver may refuse it. */
  check(): void {
    this.list ?? this.finish();
  }

  private finish(): NonNullable<Program['list']> {
    const { gl, handle } = this;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      const said = [gl.getProgramInfoLog(handle), ...this.parts.map((s) => gl.getShaderInfoLog(s))].join(' ');
      throw Object.assign(new Error(`[wall] a shader was refused: ${said}`), { why: 'shader-refused' });
    }
    for (const s of this.parts) gl.deleteShader(s);
    gl.useProgram(handle);
    const list: NonNullable<Program['list']> = [];
    const n = (gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number) ?? 0;
    for (let i = 0; i < n; i++) {
      const { name, type } = gl.getActiveUniform(handle, i)!;
      const at = gl.getUniformLocation(handle, name)!;
      if (name === 'modelMatrix') this.model = at;
      else if (UNITS.includes(name)) gl.uniform1i(at, UNITS.indexOf(name));
      else list.push({ name, at, type, last: null });
    }
    return (this.list = list);
  }

  /** The next things are drawn with this one. */
  use(u: Uniforms): void {
    const { gl } = this;
    const list = this.list ?? this.finish();
    gl.useProgram(this.handle);
    for (const q of list) {
      const v = u[q.name]!.value as number | ArrayLike<number>;
      if (typeof v === 'number') {
        if (v !== q.last) gl.uniform1f(q.at, v);
        q.last = v;
        continue;
      }
      const last = q.last as number[] | null;
      let same = !!last;
      for (let i = 0; same && i < v.length; i++) same = v[i] === last![i];
      if (same) continue;
      q.last = Array.from(v);
      if (q.type === gl.FLOAT_VEC2) gl.uniform2fv(q.at, v as Float32List);
      else if (q.type === gl.FLOAT_VEC3) gl.uniform3fv(q.at, v as Float32List);
      else if (q.type === gl.FLOAT_VEC4) gl.uniform4fv(q.at, v as Float32List);
      else gl.uniformMatrix4fv(q.at, false, v as Float32List);
    }
  }
  free(): void {
    this.gl.deleteProgram(this.handle);
  }
}

export class Gl {
  readonly gl: WebGL2RenderingContext;
  private readonly parallel: { COMPLETION_STATUS_KHR: number } | null;
  private readonly plain: WebGLBuffer;
  private readonly corner: WebGLVertexArrayObject;
  private readonly made: { free(): void }[] = [];
  readonly stats = { calls: 0, triangles: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = contextOf(canvas);
    if (!gl) throw new Error('[wall] no WebGL 2');
    this.gl = gl;
    // (textures of numbers can only be drawn into, and read between their points, when asked for)
    for (const name of ['EXT_color_buffer_float', 'EXT_color_buffer_half_float', 'OES_texture_float_linear']) gl.getExtension(name);
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.depthFunc(gl.LEQUAL);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.polygonOffset(-1, -1);
    // (what is made smaller is read number by number, the depth in a shadow map too)
    const exact = gl.createSampler();
    gl.samplerParameteri(exact, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.samplerParameteri(exact, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindSampler(UNITS.indexOf('uFrom'), exact);
    this.plain = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.plain);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Object.values(PLAIN).flat()), gl.STATIC_DRAW);
    // one triangle that covers everything
    this.corner = gl.createVertexArray();
    gl.bindVertexArray(this.corner);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
  }

  program(vertex: string, fragment: string, defines?: Record<string, string | number>): Program {
    const p = new Program(this.gl, vertex, fragment, defines);
    this.made.push(p);
    return p;
  }
  /** Waits until these are translated, without holding up the page. */
  async ready(programs: readonly Program[]): Promise<void> {
    while (programs.some((p) => !p.done(this.parallel))) await new Promise((next) => setTimeout(next, 8));
    for (const p of programs) p.check();
  }

  /** Hands a texture to every shader that asks for it by this name. */
  bind(name: string, texture: WebGLTexture, kind: number = this.gl.TEXTURE_2D): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + UNITS.indexOf(name));
    this.gl.bindTexture(kind, texture);
  }
  /** Takes a texture up to change it. */
  edit(texture: WebGLTexture, kind: number = this.gl.TEXTURE_2D): void {
    this.gl.activeTexture(this.gl.TEXTURE0 + EDIT);
    this.gl.bindTexture(kind, texture);
  }

  /** A picture to draw into. `solid`: things in front of each other are told apart; `deep`: and how
      far away they are can be read later. */
  target(width: number, height: number, kind: Kind, o: { smooth?: boolean; mips?: boolean; solid?: boolean; deep?: boolean } = {}): Target {
    const { gl } = this;
    const sheet = (format: number, mips = false, smooth = false) => {
      const texture = gl.createTexture();
      this.edit(texture);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? 1 + Math.floor(Math.log2(Math.max(width, height))) : 1, format, width, height);
      const set = (k: number, v: number) => gl.texParameteri(gl.TEXTURE_2D, k, v);
      set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      set(gl.TEXTURE_MAG_FILTER, smooth || mips ? gl.LINEAR : gl.NEAREST);
      set(gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : smooth ? gl.LINEAR : gl.NEAREST);
      if (kind === 'shadow') {
        set(gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
        set(gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      }
      return texture;
    };
    const texture = sheet({ shadow: gl.DEPTH_COMPONENT24, number: gl.R16F, byte: gl.R8, color: gl.RGBA16F }[kind], o.mips, o.smooth);
    const depth = o.deep ? sheet(gl.DEPTH_COMPONENT24) : null;
    const frame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    let buffer: WebGLRenderbuffer | null = null;
    gl.framebufferTexture2D(gl.FRAMEBUFFER, kind === 'shadow' ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    if (kind === 'shadow') {
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    }
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    else if (o.solid) {
      buffer = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, buffer);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return {
      frame,
      texture,
      depth,
      width,
      height,
      mips: !!o.mips,
      free() {
        gl.deleteFramebuffer(frame);
        gl.deleteTexture(texture);
        gl.deleteTexture(depth);
        gl.deleteRenderbuffer(buffer);
      },
    };
  }

  /** Whatever comes next is drawn into this (null: the picture for the screen), on a clean sheet. */
  into(t: Target | null, clean = true): void {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.frame : this.paper);
    gl.viewport(0, 0, t?.width ?? this.canvas.width, t?.height ?? this.canvas.height);
    if (!clean) return;
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, t ? 0 : 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  private paper: WebGLFramebuffer | null = null;
  private sheets: WebGLRenderbuffer[] = [];
  /**
   * The size of the picture for the screen. Every pixel of it is made of several samples, so that
   * edges are smooth: four, or two where the pixels themselves are tiny, as on a phone.
   */
  screen(width: number, height: number, tiny: boolean): void {
    const { gl, canvas } = this;
    // (a canvas loses its picture even when it is given the size it has)
    if (this.paper && canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    for (const s of this.sheets) gl.deleteRenderbuffer(s);
    this.paper ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paper);
    this.sheets = [
      [gl.RGBA8, gl.COLOR_ATTACHMENT0] as const,
      [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT] as const,
    ].map(([format, place]) => {
      const can = [...((gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null) ?? [])].sort((a, b) => a - b);
      const sheet = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, sheet);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, can.find((n) => n >= (tiny ? 2 : 4)) ?? can.at(-1) ?? 0, format, width, height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, sheet);
      return sheet;
    });
  }
  /** The picture is finished: put it on the screen. */
  show(): void {
    const { gl } = this;
    const { width, height } = this.canvas;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.paper);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    // (what is on the sheets is not needed again: a phone need not even store it)
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** It is finished: make its smaller copies. */
  shrink(t: Target): void {
    this.edit(t.texture);
    this.gl.generateMipmap(this.gl.TEXTURE_2D);
  }

  /** Covers all of a target. */
  fill(t: Target, p: Program, u: Uniforms): void {
    const { gl } = this;
    this.into(t, false);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    p.use(u);
    this.cover();
    if (t.mips) this.shrink(t);
  }
  cover(): void {
    this.gl.bindVertexArray(this.corner);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
    this.stats.calls++;
    this.stats.triangles++;
  }

  /** Draws one solid, as often as there are copies of it, with the program in use. */
  draw(mesh: Mesh, p: Program): void {
    const { gl } = this;
    const g = mesh.geometry;
    if (!g.instanceCount) return;
    if (g.fresh) this.describe(g);
    gl.bindVertexArray(g.vao);
    if (p.model) gl.uniformMatrix4fv(p.model, false, mesh.matrixWorld.elements);
    gl.drawElementsInstanced(gl.TRIANGLES, g.index.length, g.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, 0, g.instanceCount);
    this.stats.calls++;
    this.stats.triangles += (g.index.length / 3) * g.instanceCount;
  }

  /** Sends over what has changed in a solid since the last picture. */
  send(g: Geometry): void {
    for (const name in g.attributes) {
      const { store } = g.attributes[name]!;
      if (store.buffer && store.sent !== store.version) this.upload(store);
    }
  }
  private upload(s: Store): void {
    const { gl } = this;
    s.sent = s.version;
    if (s.buffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.array);
      return;
    }
    s.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, s.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, s.array, gl.DYNAMIC_DRAW);
  }

  /** Sends a solid over before it is needed, so that the picture it is first seen in is not late. */
  hand(g: Geometry): void {
    if (g.fresh) this.describe(g);
  }

  /** Tells the graphics card where the numbers of a solid are. */
  private describe(g: Geometry): void {
    const { gl } = this;
    g.fresh = false;
    const vao = (g.vao ??= gl.createVertexArray());
    gl.bindVertexArray(vao);
    if (!g.triangles) {
      g.triangles = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.triangles);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.index, gl.STATIC_DRAW);
    }
    Object.keys(PLAIN).forEach((name, i) => {
      if (g.attributes[name] || g.attributes.aWall) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.plain);
      gl.enableVertexAttribArray(PLACE[name]!);
      gl.vertexAttribPointer(PLACE[name]!, 4, gl.FLOAT, false, 0, i * 16);
      // (read once for all the copies there are, however many)
      gl.vertexAttribDivisor(PLACE[name]!, 1e6);
    });
    for (const [name, a] of Object.entries(g.attributes)) {
      const { store, array } = a;
      if (!store.buffer) this.upload(store);
      gl.bindBuffer(gl.ARRAY_BUFFER, store.buffer);
      const [type, bytes] = array instanceof Float32Array ? [gl.FLOAT, 4] : array instanceof Int8Array ? [gl.BYTE, 1] : [gl.UNSIGNED_BYTE, 1];
      const at = PLACE[name]!;
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, a.size, type, bytes === 1, 0, array.byteOffset - store.array.byteOffset);
      gl.vertexAttribDivisor(at, a.each === 'copy' ? 1 : 0);
    }
    gl.bindVertexArray(null);
    g.free = () => {
      gl.deleteVertexArray(g.vao);
      gl.deleteBuffer(g.triangles);
      for (const a of Object.values(g.attributes)) {
        gl.deleteBuffer(a.store.buffer);
        a.store.buffer = null;
      }
      g.vao = g.triangles = g.free = null;
      g.fresh = true;
    };
  }

  /** Give everything back. */
  dispose(): void {
    for (const m of this.made) m.free();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
