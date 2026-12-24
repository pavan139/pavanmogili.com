/**
 * The room the machine stands in, for reflections: a studio with a paned soft box up to the
 * left (the same place the key light comes from), a tall strip on the right, a pale ceiling and
 * dark cards beside the lights. The cards matter as much as the lights do: polished steel only
 * looks like steel when it has something dark to reflect.
 *
 * It is drawn once, onto the six sides of a cube, and then blurred for rougher and rougher
 * surfaces, each blur in a smaller copy of the cube.
 */
import type { Gl, Program, Uniforms } from './gl';
import { QUAD_VERT } from './shader';

const SIDE = 256;
/** the first is a mirror, the last as rough as it gets */
const LEVELS = 6;

/** which way a point on a side of the cube looks, as WebGL counts the sides */
const FACING = /* glsl */ `
precision highp float;
precision highp samplerCube;
uniform float uSide;
in vec2 vQ;
out vec4 frag;
vec3 facing() {
  vec2 p = vQ * 2. - 1.;
  int side = int(uSide + .5);
  return normalize(side == 0 ? vec3(1., -p.y, -p.x) : side == 1 ? vec3(-1., -p.y, p.x)
    : side == 2 ? vec3(p.x, 1., p.y) : side == 3 ? vec3(p.x, -1., -p.y)
    : side == 4 ? vec3(p.x, -p.y, 1.) : vec3(-p.x, -p.y, -1.));
}
`;

const ROOM = /* glsl */ `
${FACING}
uniform vec3 uL;
uniform float uNight;
float sq(float x) { return x * x; }
float box(vec2 p, vec2 c, vec2 h, float s) {
  vec2 d = 1. - smoothstep(h - s, h + s, abs(p - c));
  return d.x * d.y;
}
/** position on a card that faces the origin from direction f */
vec2 onCard(vec3 d, vec3 f, out float front) {
  vec3 r = normalize(cross(vec3(0., 1., 0.), f));
  vec3 u = cross(f, r);
  front = step(.05, dot(d, f));
  return vec2(dot(d, r), dot(d, u)) / max(dot(d, f), .05);
}
void main() {
  vec3 d = facing();
  float up = d.y * .5 + .5;
  // walls and ceiling: dark below, pale above
  vec3 c = mix(vec3(.2, .203, .208), vec3(.78, .785, .79), smoothstep(.12, .95, up));
  // Behind the viewer, where flat faces look: a long soft lamp overhead and a standing one at the
  // left, and dark around them. So a sheen passes over every brushed face as the page moves.
  float back = smoothstep(.35, .85, d.z);
  float over = exp(-sq((d.y - .27) / .15)), beside = exp(-sq((d.x + .36) / .13)) * smoothstep(-.7, .1, d.y);
  c = mix(c, vec3(.3, .303, .308) + .34 * smoothstep(-.55, .5, d.y) + .95 * over + .4 * beside, back * .92);
  // a dark band at eye level gives round parts their black line
  c *= 1. - .55 * exp(-sq((d.y + .1) * 9.)) * (1. - back);
  float f;
  vec2 p = onCard(d, uL, f);
  // black cards on both sides of the soft box
  c *= 1. - .8 * f * max(box(p, vec2(-.95, 0.), vec2(.22, .9), .03), box(p, vec2(.86, 0.), vec2(.16, .9), .03));
  // the soft box, in six panes
  float panes = 0.;
  for (int x = 0; x < 3; x++) for (int y = 0; y < 2; y++)
    panes = max(panes, box(p, vec2(float(x - 1) * .39, (float(y) - .5) * .5), vec2(.175, .225), .018));
  c += f * panes * mix(9., 3., uNight) * vec3(1., .985, .96);
  // a strip on the right, and a low one far left
  p = onCard(d, normalize(vec3(.94, .16, .38)), f);
  c += f * box(p, vec2(0.), vec2(.09, .85), .03) * mix(4.2, 2.2, uNight) * vec3(.94, .97, 1.);
  p = onCard(d, normalize(vec3(-.9, -.42, .3)), f);
  c += f * box(p, vec2(0.), vec2(.5, .05), .03) * mix(1.6, .5, uNight);
  c *= mix(.8, .46, uNight);
  frag = vec4(c, 1.);
}
`;

/**
 * What a rough surface sees: many small mirrors, tilted the way the GGX formula says. Each
 * sample stands for a piece of the room and reads a copy of it that is as coarse as that piece.
 */
const BLUR = /* glsl */ `
${FACING}
uniform samplerCube uEnv;
uniform float uRough;
void main() {
  vec3 n = facing();
  if (uRough < .001) { frag = vec4(textureLod(uEnv, n, 0.).rgb, 1.); return; }
  float a = uRough * uRough, a2 = a * a;
  vec3 x = normalize(cross(abs(n.z) < .99 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), n));
  vec3 y = cross(n, x);
  vec3 sum = vec3(0.);
  float all = 0.;
  for (int i = 0; i < 160; i++) {
    float u = (float(i) + .5) / 160., t = float(i) * 2.399963;
    // the tilt of the mirror, and from it where the light comes from
    float c2 = (1. - u) / (1. + (a2 - 1.) * u);
    float nl = 2. * c2 - 1.;
    if (nl <= 0.) continue;
    float s = sqrt(max(0., 1. - nl * nl));
    vec3 l = n * nl + (x * cos(t) + y * sin(t)) * s;
    float d = a2 / (3.14159265 * (c2 * (a2 - 1.) + 1.) * (c2 * (a2 - 1.) + 1.));
    float piece = 4. / (160. * d), texel = 4. * 3.14159265 / (6. * ${SIDE}. * ${SIDE}.);
    sum += textureLod(uEnv, l, max(0., .5 * log2(piece / texel) + .5)).rgb * nl;
    all += nl;
  }
  frag = vec4(sum / all, 1.);
}
`;

export interface Studio {
  texture: WebGLTexture;
  /** the copy for the roughest surfaces */
  lod: number;
  free(): void;
}

export class Room {
  private readonly room: Program;
  private readonly blur: Program;
  constructor(private readonly g: Gl) {
    this.room = g.program(QUAD_VERT, ROOM);
    this.blur = g.program(QUAD_VERT, BLUR);
  }
  get programs(): Program[] {
    return [this.room, this.blur];
  }

  /** Builds it, by day (0) or by night (1). */
  build(light: ArrayLike<number>, night: number): Studio {
    const { g } = this;
    const { gl } = g;
    const cube = (levels: number) => {
      const t = gl.createTexture();
      g.edit(t, gl.TEXTURE_CUBE_MAP);
      gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, gl.RGBA16F, SIDE, SIDE);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    const sharp = cube(1 + Math.log2(SIDE));
    const texture = cube(LEVELS);
    const u: Uniforms = { uSide: { value: 0 }, uL: { value: light }, uNight: { value: night }, uRough: { value: 0 } };
    const frame = gl.createFramebuffer();
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const paint = (t: WebGLTexture, level: number, p: Program) => {
      for (let side = 0; side < 6; side++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + side, t, level);
        gl.viewport(0, 0, SIDE >> level, SIDE >> level);
        u.uSide!.value = side;
        p.use(u);
        g.cover();
      }
    };
    paint(sharp, 0, this.room);
    g.edit(sharp, gl.TEXTURE_CUBE_MAP);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    g.bind('uEnv', sharp, gl.TEXTURE_CUBE_MAP);
    for (let level = 0; level < LEVELS; level++) {
      u.uRough!.value = 1 - Math.sqrt(1 - level / (LEVELS - 1));
      paint(texture, level, this.blur);
    }
    gl.deleteFramebuffer(frame);
    gl.deleteTexture(sharp);
    return { texture, lod: LEVELS - 1, free: () => gl.deleteTexture(texture) };
  }
}
