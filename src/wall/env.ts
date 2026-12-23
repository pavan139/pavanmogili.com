/**
 * The room the machine stands in, for reflections: a studio with a paned soft box up to the
 * left (the same place the key light comes from), a tall strip on the right, a pale ceiling and
 * dark cards beside the lights. The cards matter as much as the lights do: polished steel only
 * looks like steel when it has something dark to reflect.
 */
import { BackSide, BoxGeometry, GLSL3, Mesh, PMREMGenerator, RawShaderMaterial, Scene, type Texture, Vector3, type WebGLRenderer } from 'three';

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uL;
uniform float uNight;
in vec3 vD;
out vec4 frag;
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
  vec3 d = normalize(vD);
  float up = d.y * .5 + .5;
  // walls and ceiling: dark below, pale above
  vec3 c = mix(vec3(.2, .203, .208), vec3(.78, .785, .79), smoothstep(.12, .95, up));
  // the wall behind the viewer is one long gradient, which is what flat metal shows
  float back = smoothstep(.45, 1., d.z);
  c = mix(c, vec3(.5, .503, .508) + vec3(.62) * smoothstep(-.35, .55, d.y - d.x * .35), back * .85);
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
  c *= mix(1., .46, uNight);
  frag = vec4(c, 1.);
}
`;

export function studio(renderer: WebGLRenderer, light: Vector3, night: number): { texture: Texture; lod: number; dispose(): void } {
  const mat = new RawShaderMaterial({
    glslVersion: GLSL3,
    side: BackSide,
    depthWrite: false,
    uniforms: { uL: { value: light }, uNight: { value: night } },
    vertexShader: /* glsl */ `
      precision highp float;
      in vec3 position;
      uniform mat4 modelViewMatrix, projectionMatrix;
      out vec3 vD;
      void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: FRAG,
  });
  const geo = new BoxGeometry(10, 10, 10);
  const scene = new Scene();
  scene.add(new Mesh(geo, mat));
  const gen = new PMREMGenerator(renderer);
  const rt = gen.fromScene(scene, 0, 0.1, 30, { size: 256 });
  gen.dispose();
  geo.dispose();
  mat.dispose();
  // level 5 of 8 is as rough as it gets (PMREMGenerator.lodToRoughness)
  return { texture: rt.texture, lod: Math.log2(rt.width) - 3, dispose: () => rt.dispose() };
}
