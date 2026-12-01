/**
 * The stage: renderer, a low lamp whose soft shadows follow the view, the table, the marble,
 * a calm fixed-heading camera and one post pass that turns the render into a picture on
 * paper (tone map, ink and wash, and the fade into the page around it).
 */
import {
  BoxGeometry,
  Color,
  DepthTexture,
  DirectionalLight,
  Group,
  HalfFloatType,
  HemisphereLight,
  LinearSRGBColorSpace,
  Mesh,
  MeshStandardMaterial,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  PMREMGenerator,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { PAL, clamp, lerp, ss, type Mats } from './kit';
import { MARBLE_R } from './track';

export interface Framing {
  /** look-at point */
  x: number;
  z: number;
  /** table width and depth that must fit in the free part of the screen */
  w: number;
  d: number;
  pitch?: number;
  yaw?: number;
  /** how tall the subject stands: it is given the room, and the view is centred on it, not on its foot */
  h?: number;
  /** how far behind the subject things can still be made out before they pale into the paper */
  far?: number;
}
export interface Insets {
  left: number;
  top: number;
  bottom: number;
  right?: number;
  /**
   * The picture is a spot illustration: it has no frame, and fades into the bare paper of
   * the page inside each edge of the free area. How far, in CSS pixels: left, top, right, bottom.
   */
  fade?: [number, number, number, number];
}

// A low lamp from the left: long soft shadows fall across the paper, to the right, which is
// what gives white paper its relief. They fall across and not towards the reader, so the bare
// paper in front of a part, where its name goes, is never in shade. (Where the lamp stands is
// set each frame: see `lamp`.)
const SUN = new Vector3(-0.44, 0.82, -0.36).normalize();
const LAMP = { az: -98, el: 43 };
/** the lamp's strength on a surface that faces it, chosen so the table top comes out as bare paper */
const LAMP_ON_TABLE = 2.24;
const UP = new Vector3(0, 1, 0);
const FOV = 30;
const TAN = Math.tan((FOV * Math.PI) / 360);

export const TABLE = { w: 77, d: 58 };

/**
 * Soft shadows are a few samples of the shadow map on a disc, turned by a different angle at
 * every pixel. three takes five, which at this softness reads as hatching; this takes more,
 * so a long shadow across bare paper is an even wash. (If the library's shader ever changes
 * shape the pattern below simply does not match, and its own five stay.)
 */
function evenShadows(taps: number) {
  const five = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5, phi \)[\s\S]*?\) \* 0\.2;/;
  if (!five.test(ShaderChunk.shadowmap_pars_fragment)) return;
  ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replace(
    five,
    `shadow = 0.0;
				for ( int i = 0; i < ${taps}; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, ${taps}, phi ) * radius, shadowCoord.z ) );
				shadow /= ${taps}.0;`,
  );
}

const POST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uTexel;
uniform float uPx;
uniform float uNear;
uniform float uFar;
uniform float uProj;
uniform float uContact;
uniform float uDraw;
uniform float uWash;
uniform vec3 uPaper;
uniform vec4 uFrame;
uniform vec4 uFeather;
uniform vec3 uAir;
varying vec2 vUv;
const vec3 LUMA = vec3(0.3, 0.6, 0.1);
float viewZ(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
vec3 neutral(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= off;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.76) return c;
  float d = 0.24;
  float np = 1.0 - d * d / (peak + d - 0.76);
  c *= np / peak;
  float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c, vec3(np), g);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  // the canvas is measured in CSS pixels, so the paper looks the same on every screen
  vec2 px = gl_FragCoord.xy / uPx;
  // The picture is a spot illustration on the page. It has no frame: inside each edge of
  // the part of the screen that is free for it, it fades into bare paper, as a wash does
  // (its edge wanders by a few pixels, never past the edge itself). Outside there is only
  // paper, the same colour as the page, and nothing below is computed.
  vec4 edge = vec4(gl_FragCoord.x - uFrame.x, gl_FragCoord.y - uFrame.y, uFrame.z - gl_FragCoord.x, uFrame.w - gl_FragCoord.y);
  if (min(min(edge.x, edge.y), min(edge.z, edge.w)) <= 0.0) {
    gl_FragColor = vec4(uPaper, 1.0);
    return;
  }
  vec4 fr = clamp((edge + (vnoise(px / 46.0) - 1.0) * 16.0 * uPx) / max(uFeather, vec4(1.0)), 0.0, 1.0);
  fr = fr * fr * (3.0 - 2.0 * fr);
  float framed = fr.x * fr.y * fr.z * fr.w;
  vec3 col = texture2D(tScene, vUv).rgb;
#ifdef PAINT
  float d0 = texture2D(tDepth, vUv).x;
  float zv = viewZ(d0);
  float lum0 = dot(col, LUMA);
  // Paper layers. Where something stands close in front of a surface, that surface is in
  // its shade: the soft dark where a sheet meets the table, or one sheet lies on another.
  // It is the depth buffer with its own blur taken away, measured over about half a unit of
  // table. On a flat face the samples cancel in pairs, so a face never shades itself, and a
  // sheet far in front casts nothing.
  if (uContact > 0.0) {
    float z0 = zv;
    vec2 ring = uTexel * clamp(uProj * 0.5 / z0, 3.0 * uPx, 22.0 * uPx);
    // (turned by a different angle at every pixel of the screen, in a pattern the eye
    // averages, so eight samples neither band nor speckle)
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    mat2 rot = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
    float occ = 0.0;
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 0.7853982;
      vec2 dir = rot * vec2(cos(a), sin(a)) * (mod(float(i), 2.0) < 0.5 ? 1.0 : 0.56);
      // (whole texels, so the two taps of a pair are true mirror images)
      vec2 tap = floor(ring * dir / uTexel + 0.5) * uTexel;
      float da = z0 - viewZ(texture2D(tDepth, vUv + tap).x);
      float db = z0 - viewZ(texture2D(tDepth, vUv - tap).x);
      occ += da * (1.0 - smoothstep(0.8, 1.7, abs(da))) + db * (1.0 - smoothstep(0.8, 1.7, abs(db)));
    }
    col *= 1.0 - uContact * 0.26 * smoothstep(0.0, 0.3, occ * 0.125);
  }
  // A wash dries darker at its rim. A point that is darker than the paper around it lies just
  // inside the edge of a darker shape, which is where the pigment pools. Only ever darker:
  // nothing here can make a halo.
  vec2 rim = uTexel * uPx * 3.6;
  float around = dot(
    texture2D(tScene, vUv + rim * vec2(1.0, 0.0)).rgb + texture2D(tScene, vUv - rim * vec2(1.0, 0.0)).rgb
    + texture2D(tScene, vUv + rim * vec2(0.0, 1.0)).rgb + texture2D(tScene, vUv - rim * vec2(0.0, 1.0)).rgb
    + texture2D(tScene, vUv + rim * vec2(0.7, 0.7)).rgb + texture2D(tScene, vUv - rim * vec2(0.7, 0.7)).rgb
    + texture2D(tScene, vUv + rim * vec2(0.7, -0.7)).rgb + texture2D(tScene, vUv - rim * vec2(0.7, -0.7)).rgb,
    LUMA) * 0.125;
  // (the one accent is a flat, clean colour: it takes no part in this)
  float chroma = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
  col *= 1.0 - 0.42 * (1.0 - smoothstep(0.12, 0.4, chroma)) * clamp((around - lum0) / max(around, 0.05), 0.0, 0.5);
#endif
  col = neutral(col * 1.17);
  col = mix(col, col * col * (3.0 - 2.0 * col), 0.22);
  col = mix(col * 12.92, 1.055 * pow(max(col, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
#ifdef PAINT
  // Ink and wash. First the drawing: a ruled graphite line wherever a surface ends or folds.
  // Depth, as the depth buffer stores it, is exactly flat across any plane, so its second
  // difference is zero on every face and non-zero only at edges and folds. Lettering lies
  // flat on its surface, so it is never touched.
  //
  // The opening: the page starts as bare paper and the picture is made on it, from the top
  // left corner as a hand would. First the drawing (and whatever is ink: lettering, the black
  // card), then the paint.
  // (once it is over, none of this is computed)
  //
  // Distance pales, as it does in any ink painting: what lies well behind the subject is
  // drawn fainter and washed thinner, towards the bare paper.
  float air = uAir.z * smoothstep(uAir.x, uAir.y, zv);
  col = mix(col, uPaper, air);
  float inkIn = 1.0;
  if (uWash < 3.5) {
    // (across the picture's own place on the page, so the hand starts where the picture does)
    vec2 at = clamp((gl_FragCoord.xy - uFrame.xy) / max(uFrame.zw - uFrame.xy, vec2(1.0)), 0.0, 1.0);
    float across = dot(at, vec2(0.55, -0.45)) + 0.45;
    inkIn = smoothstep(0.0, 0.07, uDraw * 1.25 - across - 0.16 * vnoise(px / 70.0));
    float washIn = smoothstep(0.0, 0.35, uWash * 1.7 - across - 0.3 * vnoise(px / 210.0));
    float flat_ = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
    float inky = (1.0 - smoothstep(0.3, 0.55, dot(col, LUMA))) * (1.0 - smoothstep(0.1, 0.3, flat_));
    col = mix(uPaper, col, max(washIn, inky * inkIn));
  }
  // The three taps are a whole number of texels apart, and never less than one. Depth is
  // read unfiltered, so a fraction would round one way on one side and the other way on the
  // other, and the slope of every surface would be mistaken for a fold in it.
  vec2 o = uTexel * max(floor(uPx * 0.85 + 0.5), 1.0);
  float fold = abs(texture2D(tDepth, vUv - vec2(o.x, 0.0)).x + texture2D(tDepth, vUv + vec2(o.x, 0.0)).x - 2.0 * d0)
    + abs(texture2D(tDepth, vUv - vec2(0.0, o.y)).x + texture2D(tDepth, vUv + vec2(0.0, o.y)).x - 2.0 * d0);
  // (less a few steps of the depth buffer itself, so its own rounding is never drawn)
  float line = smoothstep(0.0004, 0.0013, max(fold - 0.000004, 0.0) / max(1.0 - d0, 0.0001));
  // graphite takes the tooth of the paper: the line keeps its place and its width, and only
  // its weight varies along it
  // (at the very back of the depth range its steps are too coarse to find edges in: nothing
  // is drawn there, and nothing that far away has an edge worth drawing)
  line *= (0.8 + 0.4 * vnoise(px / 2.4)) * inkIn * (1.0 - air) * smoothstep(0.004, 0.02, 1.0 - d0);
  // (graphite only ever darkens: on black card it does not show at all)
  col = min(col, mix(col, vec3(0.27, 0.28, 0.31), line * 0.6));
  // Then the paint: a wash is never quite even, and pigment settles into the tooth of the
  // paper, more where the wash is darker. Bare paper carries no pigment at all, so it is
  // exactly the page: the picture has no ground of its own, only what is drawn on it.
  float wash = vnoise(px / 170.0) * 0.6 + vnoise(px / 46.0) * 0.4;
  float tooth = vnoise(px / 2.3) * 0.72 + hash(floor(px)) * 0.28;
  float pigment = max(1.0 - dot(col, vec3(0.3, 0.6, 0.1)) - 0.075, 0.0);
  // (and solid ink covers the paper: black card is black, not speckled)
  pigment *= 1.0 - 0.8 * smoothstep(0.55, 0.85, pigment);
  col *= 1.0 - 0.12 * pigment * (wash - 0.5) * 2.0;
  col *= 1.0 - 0.2 * pigment * (tooth - 0.5);
#endif
  // Bare paper is the page itself, to the last digit: whatever comes within a step or two of
  // its colour is its colour. (Everything else is dithered a little, so no gradient bands.)
  float drawn = smoothstep(0.013, 0.04, distance(col, uPaper));
  col = mix(uPaper, col + (hash(gl_FragCoord.xy) - 0.5) * 0.006, drawn);
  gl_FragColor = vec4(mix(uPaper, col, framed), 1.0);
}`;

export class Stage {
  renderer: WebGLRenderer;
  scene = new Scene();
  camera = new PerspectiveCamera(FOV, 1, 2, 600);
  /** static world goes here once merged; moving parts are added by stations */
  world = new Group();
  marble: Mesh;
  width = 1;
  height = 1;
  pixelRatio = 1;
  insets: Insets = { left: 0, top: 0, bottom: 0 };
  /** the insets as drawn: they ease, so the picture glides when the page around it changes */
  private ins = { left: 0, top: 0, bottom: 0, right: 0, fade: [0, 0, 0, 0] };
  /**
   * Where the picture is cut off. An edge that moves out (the picture gains room) glides with
   * the insets above; one that moves in does so at once, near enough: words are coming in
   * there, and the picture must be out of their way before they arrive.
   */
  private crop = { left: 0, top: 0, bottom: 0, right: 0 };
  /** where the lamp is asked to lean, -1 to 1 each way, and where it is */
  private lampWant = { x: 0, y: 0, reach: 1 };
  private lampAt = { x: 0, y: 0, reach: 1 };
  /** how deep the framing is, eased (for the paling of distance) */
  private span = 20;

  private sun = new DirectionalLight('#fff5ef', 2.7);
  /** the sky fills every shadow; the ground half takes the colour of the ground, so forms pick it up */
  private hemi = new HemisphereLight('#eceef3', PAL.table, 1.5);
  /**
   * Makes a material take the colour of the world, at a given tone (1 the ground itself,
   * lower for the lane cut into it). The colour is flat paint: lit and shadowed like the rest.
   */
  painted<T extends MeshStandardMaterial>(mat: T, tone: number): T {
    mat.color.copy(new Color(PAL.table).multiplyScalar(tone));
    return mat;
  }
  private rt: WebGLRenderTarget;
  /** scene colour with ambient occlusion folded in */
  private rtAO: WebGLRenderTarget;
  private gtao: GTAOPass | null = null;
  /**
   * What is printed on a surface and is not a thing standing on it: the plan lines on the
   * table, lettering, the rings the request rests in. It is drawn without depth, and it takes
   * no part in the shading. (Found once, when the shading first runs: see `render`.)
   */
  private prints: Mesh[] | null = null;
  private printsOn: boolean[] = [];
  /** ambient occlusion can be switched off at run time (the first thing to go if frames run long) */
  ao = true;
  get hasAO() {
    return !!this.gtao && this.ao;
  }
  private post: ShaderMaterial;
  private postScene = new Scene();
  private postCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private cur = { x: 0, y: 0.4, z: 0, dist: 150, pitch: 52, yaw: 0, ready: false };
  private far = 30;
  private lightR = new Vector3();
  private lightU = new Vector3();
  private shadowExt = 0;
  private tmp = new Vector3();
  private q = new Quaternion();
  private axis = new Vector3();
  private maxRatio: number;

  constructor(
    public root: HTMLElement,
    mats: Mats,
    opts: { pixelBudget: number; msaa: number; post: number; shadows: boolean },
  ) {
    if (opts.shadows) evenShadows(opts.post >= 2 ? 14 : 9);
    const r = (this.renderer = new WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }));
    // the scene is drawn in linear light and converted once, in the post pass; keeping the
    // renderer linear too means every material compiles one program, not two
    r.outputColorSpace = LinearSRGBColorSpace;
    r.setClearColor(PAL.room);
    r.shadowMap.enabled = opts.shadows;
    r.shadowMap.type = PCFShadowMap;
    r.domElement.setAttribute('aria-hidden', 'true');
    root.prepend(r.domElement);
    this.maxRatio = Math.min(devicePixelRatio || 1, 2.5);
    this.budget = opts.pixelBudget;

    const s = this.scene;
    s.background = new Color(PAL.room);
    // a matte model needs daylight: a warm key, and a broad cool sky that fills every shadow
    s.add(this.hemi);
    const sun = this.sun;
    sun.castShadow = opts.shadows;
    const mapSize = opts.msaa >= 4 ? 2048 : 1536;
    sun.shadow.mapSize.set(mapSize, mapSize);
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    sun.shadow.radius = 4.6;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 260;
    s.add(sun, sun.target);
    // a cool fill from the far side: faces turned away from the key keep their shape
    const fill = new DirectionalLight('#e3e6ee', 0.5);
    fill.position.set(-SUN.x * 60, SUN.y * 30, -SUN.z * 60);
    s.add(fill);
    // light-space axes for texel snapping
    this.lightR.crossVectors(new Vector3(0, 1, 0), SUN).normalize();
    this.lightU.crossVectors(SUN, this.lightR).normalize();

    // the ground: one flat colour for the table and the floor around it (see `painted`)
    // cut into small faces: depth across one table-sized triangle is not exact enough to
    // keep the lane's inlay (a fiftieth of a unit above) reliably on top
    const sheet = new BoxGeometry(TABLE.w, 0.4, TABLE.d, 28, 1, 22);
    const top = new Mesh(sheet, this.painted(new MeshStandardMaterial({ roughness: 0.95 }), 1));
    top.position.y = -0.2;
    top.receiveShadow = true;
    // (the floor is cut into small faces for the same reason, and one more: the drawing is made
    // from depth, and depth interpolated across a triangle hundreds of units wide is rough
    // enough to be mistaken for edges, which would shade the far floor grey)
    // (the floor is the page the board stands on: the same paper, so the picture ends nowhere)
    const floor = new Mesh(new PlaneGeometry(1400, 1400, 56, 56), this.painted(new MeshStandardMaterial({ roughness: 0.95 }), 1));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -3;
    floor.receiveShadow = true;
    s.add(top, floor, this.world);

    // the marble: the request
    // a small studio of soft lights, seen only in the balls and the glass. Everything else is matte.
    const pm = new PMREMGenerator(r);
    const env = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    for (const [m, k] of [
      [mats.marble, 0.5],
      [mats.ghost, 0.4],
      [mats.glass, 0.9],
    ] as const) {
      m.envMap = env;
      m.envMapIntensity = k;
    }
    this.marble = new Mesh(new SphereGeometry(MARBLE_R, 64, 40), mats.marble);
    this.marble.castShadow = true;
    s.add(this.marble);

    // the depth of the picture is kept: the drawing (the graphite lines) is made from it
    this.rt = new WebGLRenderTarget(4, 4, { samples: opts.msaa, type: HalfFloatType, depthBuffer: true, depthTexture: new DepthTexture(4, 4) });
    this.rtAO = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false });
    if (opts.post >= 2) {
      // ground-truth ambient occlusion: the soft shade where surfaces meet, at half resolution
      const g = (this.gtao = new GTAOPass(this.scene, this.camera, 4, 4));
      g.output = GTAOPass.OUTPUT.Default;
      g.blendIntensity = 0.85;
      g.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.3, thickness: 1.4, scale: 1.25, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 10, radiusExponent: 1, rings: 2.5, samples: 16 });
    }
    this.post = new ShaderMaterial({
      uniforms: {
        tScene: { value: this.rt.texture },
        tDepth: { value: this.rt.depthTexture },
        uTexel: { value: [1, 1] },
        uPx: { value: 1 },
        uNear: { value: 1 },
        uFar: { value: 100 },
        uProj: { value: 1 },
        uContact: { value: 0 },
        // (4 is "long finished": the opening's sweep is past every corner)
        uDraw: { value: 4 },
        uWash: { value: 4 },
        // bare paper: the lit table top as it leaves this pass, and the colour of the page
        // itself (--paper in the stylesheets, #f5efea), so the picture has no edge
        uPaper: { value: new Color(245 / 255, 239 / 255, 234 / 255) },
        uFrame: { value: [0, 0, 1e5, 1e5] },
        uFeather: { value: [1, 1, 1, 1] },
        uAir: { value: [1e4, 2e4, 0] },
      },
      defines: opts.post > 0 ? { PAINT: 1 } : {},
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: POST_FRAG,
      depthTest: false,
      depthWrite: false,
    });
    const quad = new Mesh(new PlaneGeometry(2, 2), this.post);
    quad.frustumCulled = false;
    this.postScene.add(quad);
  }

  budget: number;

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.applyRatio();
    this.cur.ready = false;
  }

  /** scale the drawing buffer (the governor calls this) */
  scale = 1;
  applyRatio() {
    const cap = Math.sqrt(this.budget / (this.width * this.height));
    const pr = Math.max(0.5, Math.min(this.maxRatio, cap) * this.scale);
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    // exactly the canvas's own size (it rounds down): the finish reads the depth of the
    // picture pixel by pixel, and the two grids must be one grid
    const w = Math.max(1, Math.floor(this.width * pr));
    const h = Math.max(1, Math.floor(this.height * pr));
    this.rt.setSize(w, h);
    this.rtAO.setSize(w, h);
    this.post.uniforms.uTexel.value = [1 / w, 1 / h];
    this.gtao?.setSize(Math.round(w * 0.7), Math.round(h * 0.7));
    this.camera.aspect = this.width / this.height;
  }

  /** roll the marble to p (it has moved by `moved` along `dir`) */
  private last = new Vector3(NaN, 0, 0);
  setMarble(p: Vector3) {
    const m = this.marble;
    if (!Number.isNaN(this.last.x)) {
      this.tmp.subVectors(p, this.last);
      const dist = this.tmp.length();
      if (dist > 1e-5 && dist < 5) {
        this.axis.set(this.tmp.z, 0, -this.tmp.x).normalize();
        this.q.setFromAxisAngle(this.axis, dist / MARBLE_R);
        m.quaternion.premultiply(this.q);
      }
    }
    this.last.copy(p);
    m.position.copy(p);
  }

  /** the next frame() jumps straight to its framing (after a cut) */
  snap() {
    this.cur.ready = false;
  }

  /** ease the camera towards a framing; rate is 1/s (higher is snappier) */
  frame(f: Framing, dt: number, rate: number) {
    const { width: W, height: H } = this;
    // the panel's footprint eases too: when it changes, the view glides instead of jumping
    const insets = this.ins;
    // (a cut, a still for a picture, or reduced motion: nothing glides)
    const still = !this.cur.ready || rate >= 1e3;
    const ki = still ? 1 : 1 - Math.exp(-3 * dt);
    insets.left = lerp(insets.left, this.insets.left, ki);
    insets.top = lerp(insets.top, this.insets.top, ki);
    insets.bottom = lerp(insets.bottom, this.insets.bottom, ki);
    insets.right = lerp(insets.right, this.insets.right ?? 0, ki);
    for (let i = 0; i < 4; i++) insets.fade[i] = lerp(insets.fade[i], this.insets.fade?.[i] ?? 0, ki);
    const crop = this.crop;
    const kin = still ? 1 : 1 - Math.exp(-16 * dt);
    const edge = (now: number, to: number) => lerp(now, to, to > now ? kin : ki);
    crop.left = edge(crop.left, this.insets.left);
    crop.top = edge(crop.top, this.insets.top);
    crop.bottom = edge(crop.bottom, this.insets.bottom);
    crop.right = edge(crop.right, this.insets.right ?? 0);
    // the subject is centred in the part of the picture that is fully there, inside the fades
    const [fl, ft, fr, fb] = insets.fade;
    const coreL = insets.left + fl * 0.55;
    const coreR = insets.right + fr * 0.55;
    const coreT = insets.top + ft * 0.5;
    const coreB = insets.bottom + fb * 0.55;
    const freeW = Math.max(120, W - coreL - coreR);
    const freeH = Math.max(120, H - coreT - coreB);
    const pitch = f.pitch ?? 44;
    // wide pictures have room to show a little of each stop's surroundings
    // (the factor fades out for wide shots, so zooming between a stop and the whole table has no jump)
    const roomy = freeW / freeH > 1.15 ? lerp(1.04, 1, ss(18, 42, f.w)) : 0.96;
    const sinP = Math.sin((pitch * Math.PI) / 180);
    const cosP = Math.cos((pitch * Math.PI) / 180);
    const tall = f.h ?? 2.4;
    const dW = (((f.w * roomy) / 2) * H) / (freeW * TAN);
    // (seen from lower down, what stands up takes more of the picture, and what lies flat less)
    const dH = (((f.d * sinP) / 2 + (tall * cosP) / 2 + 0.5) * H) / (freeH * TAN);
    // A large picture gives a stop air. The mechanism is not blown up to fill it: a marble is
    // never much more than fifty pixels across, however large the screen, so the mechanism
    // stays the size a model is and stands in bare paper, which is where its notes go. (A
    // phone's picture never reaches that size. And this too fades out for wide shots.)
    const most = 40 + freeW * 0.017;
    const least = (H / (2 * TAN * most)) * (1 - ss(18, 42, f.w));
    const dist = Math.max(dW, dH, least);
    const c = this.cur;
    const k = c.ready ? 1 - Math.exp(-rate * dt) : 1;
    c.ready = true;
    c.x = lerp(c.x, f.x, k);
    c.y = lerp(c.y, tall * 0.4, k);
    c.z = lerp(c.z, f.z, k);
    c.dist = lerp(c.dist, dist, k);
    c.pitch = lerp(c.pitch, pitch, k);
    c.yaw = lerp(c.yaw, f.yaw ?? 0, k);
    const p = (c.pitch * Math.PI) / 180;
    const y = (c.yaw * Math.PI) / 180;
    const cam = this.camera;
    cam.position.set(c.x + Math.sin(y) * Math.cos(p) * c.dist, c.y + Math.sin(p) * c.dist, c.z + Math.cos(y) * Math.cos(p) * c.dist);
    cam.lookAt(c.x, c.y, c.z);
    // keep the subject in the part of the screen the page leaves free
    const shiftX = (coreL - coreR) / 2;
    const shiftY = (coreB - coreT) / 2;
    cam.setViewOffset(W, H, -shiftX, shiftY, W, H);
    // A depth range tight enough that thin inlays on the table never flicker against it, and
    // wide enough that neither end of it is ever in the picture: a table turned low still
    // has its front edge, and the floor runs on past the top of the screen.
    cam.near = Math.max(2, c.dist * 0.3);
    cam.far = c.dist * 4.5 + 200;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    // distance begins to pale a little way behind the subject
    this.span = lerp(this.span, f.d, k);
    this.far = lerp(this.far, f.far ?? Math.max(22, f.d * 1.1), k);
    const reach = (this.span / 2) * Math.cos(p) + 5;
    const air = this.post.uniforms.uAir.value as number[];
    air[0] = c.dist + reach;
    air[1] = c.dist + reach + this.far;
    air[2] = 0.78;

    // The lamp. It leans a little where it is asked to (towards the pointer, or drifting on
    // its own), so the shadows on the paper are never quite still.
    const kl = still ? 1 : 1 - Math.exp(-2.2 * dt);
    this.lampAt.x = lerp(this.lampAt.x, this.lampWant.x, kl);
    this.lampAt.y = lerp(this.lampAt.y, this.lampWant.y, kl);
    this.lampAt.reach = lerp(this.lampAt.reach, this.lampWant.reach, kl);
    const az = ((LAMP.az + this.lampAt.x * 16 * this.lampAt.reach) * Math.PI) / 180;
    const el = ((LAMP.el + this.lampAt.y * 6 * this.lampAt.reach) * Math.PI) / 180;
    SUN.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.lightR.crossVectors(UP, SUN).normalize();
    this.lightU.crossVectors(SUN, this.lightR).normalize();
    // (the lower it stands, the brighter it burns: the table top stays the colour of paper)
    this.sun.intensity = LAMP_ON_TABLE / Math.sin(el);

    // the shadow frustum follows the view and snaps to whole texels, so edges do not crawl
    const want = clamp(c.dist * TAN * Math.max(W / H, 1 / sinP) * 1.12 + 3, 12, 64);
    const ext = want > this.shadowExt || want < this.shadowExt * 0.6 ? Math.ceil(want / 8) * 8 : this.shadowExt;
    const sc = this.sun.shadow.camera;
    if (ext !== this.shadowExt) {
      this.shadowExt = ext;
      sc.left = sc.bottom = -ext;
      sc.right = sc.top = ext;
      sc.updateProjectionMatrix();
    }
    const texel = (2 * ext) / this.sun.shadow.mapSize.x;
    const t = this.tmp.set(c.x, 0, c.z);
    const a = t.dot(this.lightR);
    const b = t.dot(this.lightU);
    t.addScaledVector(this.lightR, Math.round(a / texel) * texel - a).addScaledVector(this.lightU, Math.round(b / texel) * texel - b);
    this.sun.target.position.copy(t);
    this.sun.position.copy(t).addScaledVector(SUN, 120);
    this.sun.target.updateMatrixWorld();
  }

  /** world point to CSS pixels; returns false when behind the camera */
  project(p: Vector3, out: { x: number; y: number }): boolean {
    const v = this.tmp.copy(p).project(this.camera);
    out.x = (v.x * 0.5 + 0.5) * this.width;
    out.y = (-v.y * 0.5 + 0.5) * this.height;
    return v.z < 1;
  }

  /**
   * The opening. `ink` and `wash` run 0 to 1: how much of the drawing, and of the paint, is on
   * the paper. Past 1 is finished.
   */
  setDrawn(ink: number, wash: number) {
    this.post.uniforms.uDraw.value = ink >= 1 ? 4 : ink;
    this.post.uniforms.uWash.value = wash >= 1 ? 4 : wash;
  }

  /** lean the lamp: x and y from -1 to 1, and how far it may go (1 is a little, for a stop) */
  lamp(x: number, y: number, reach = 1) {
    this.lampWant.x = clamp(x, -1, 1);
    this.lampWant.y = clamp(y, -1, 1);
    this.lampWant.reach = reach;
  }

  render() {
    const r = this.renderer;
    const u = this.post.uniforms;
    u.uPx.value = this.pixelRatio;
    // the picture's place on the page, in device pixels from the bottom left
    const pr = this.pixelRatio;
    const i = this.ins;
    const c = this.crop;
    const w = this.rt.width;
    const h = this.rt.height;
    const x0 = c.left * pr;
    const x1 = (this.width - c.right) * pr;
    const y0 = c.bottom * pr;
    const y1 = (this.height - c.top) * pr;
    const frame = u.uFrame.value as number[];
    frame[0] = x0;
    frame[1] = y0;
    frame[2] = x1;
    frame[3] = y1;
    const feather = u.uFeather.value as number[];
    feather[0] = i.fade[0] * pr;
    feather[1] = i.fade[3] * pr;
    feather[2] = i.fade[2] * pr;
    feather[3] = i.fade[1] * pr;
    // nothing is drawn where the page covers the picture (a margin is kept, for the finish
    // reads a little way around every pixel)
    const pad = 48;
    const sx = Math.max(0, Math.floor(x0) - pad);
    const sy = Math.max(0, Math.floor(y0) - pad);
    this.rt.scissor.set(sx, sy, Math.min(w, Math.ceil(x1) + pad) - sx, Math.min(h, Math.ceil(y1) + pad) - sy);
    this.rt.scissorTest = true;
    u.uNear.value = this.camera.near;
    u.uFar.value = this.camera.far;
    // device pixels per table unit, one unit from the eye
    u.uProj.value = (this.height * this.pixelRatio) / (2 * TAN);
    // where true ambient occlusion runs, it does this job
    u.uContact.value = this.gtao && this.ao ? 0 : 1;
    r.setRenderTarget(this.rt);
    r.render(this.scene, this.camera);
    let src = this.rt;
    if (this.gtao && this.ao) {
      // The pass draws the scene again, as depth and normals, to find where surfaces meet.
      // Print is left out of that: drawn there it would be a sheet lying a hair above the
      // paper, and every fine line of the plan would be shaded as the edge of one.
      if (!this.prints) {
        const found: Mesh[] = [];
        this.scene.traverse((o) => {
          const m = o as Mesh;
          if (m.isMesh && !Array.isArray(m.material) && m.material.depthWrite === false) found.push(m);
        });
        this.prints = found;
      }
      const prints = this.prints;
      for (let k = 0; k < prints.length; k++) {
        this.printsOn[k] = prints[k].visible;
        prints[k].visible = false;
      }
      // its depth-and-normal pass must not re-render the shadow map
      r.shadowMap.autoUpdate = false;
      this.gtao.render(r, this.rtAO, this.rt, 0, false);
      r.shadowMap.autoUpdate = true;
      for (let k = 0; k < prints.length; k++) prints[k].visible = this.printsOn[k];
      src = this.rtAO;
    }
    u.tScene.value = src.texture;
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
  }
}
