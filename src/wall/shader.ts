/**
 * The light on the wall.
 *
 * Everything opaque is drawn by one shader. What makes solids look like solids is mostly how
 * light fails to reach places, so that is where the work goes:
 *
 *  - The key light is a soft box up and to the left. Its shadow map lies flat on the page: each
 *    texel is where a light ray would meet the page, holding how far out the ray was stopped.
 *    A second, coarser map holds where rays leave the solids again, which says how blurred a
 *    shadow should be: sharp where a part touches what it falls on, soft farther away.
 *  - A picture of the wall from the front, holding color and height, is taken every frame and
 *    averaged into smaller and smaller copies. From it each point reads how much of the room it
 *    can see, and what color light its neighbors throw at it. Polished parts reflect it too.
 *  - The bare page is flat, which makes its light simpler and lets it be better: room light and
 *    the blur of each shadow change slowly across it, so they are worked out for few points with
 *    many samples; and which light rays are stopped above the page can be averaged beforehand,
 *    so that even a wide shadow is perfectly smooth.
 *  - The room itself (src/wall/env.ts) is a photographic studio, filtered for roughness.
 *  - How much light arrives changes slowly across a face, and is by far the most work to find
 *    out. So it is found out first, in a coarse picture of its own (LIGHT_FRAG). Edges, grain,
 *    highlights and lettering are then drawn as finely as the screen can show, and each pixel
 *    takes the light that was found on its own face (lightAt).
 *
 * There is no noise anywhere: the sampling patterns are fixed, so nothing shimmers.
 */

/*
 * Drivers differ, and most are never seen by whoever writes a shader. So: samplers say how precise
 * they are (the default is low, and phones take it at its word), nothing that needs derivatives is
 * read inside a loop or a branch, and no power is taken of a number that rounding can push below 0.
 */

/** Uniforms every pass shares. World units are CSS pixels; z is out of the page. */
export const COMMON = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp samplerCube;
precision highp sampler2DShadow;

uniform vec3 uEye;
uniform vec3 uL;          // toward the key light
uniform vec3 uKey;        // its color times its strength
uniform float uSoft;      // half width of the light, as a slope
uniform vec3 uSky;        // light from the room
uniform vec3 uSkyTilt;    // how much more of it comes from the right, from above, from the front
uniform float uEnvI;

uniform sampler2DShadow uSh;
uniform sampler2D uShBack;
uniform vec4 uShMap;      // page to shadow map: scale xy, offset zw
uniform vec2 uShZ;        // highest z, 1 / range
uniform vec2 uSlope;      // how far the light moves across the page per px of height
uniform float uShCell;    // size of a texel of the coarse map, in px
uniform sampler2D uHigh;  // the highest point anywhere near, on the way to the light
uniform sampler2D uNear;  // and as seen from the front

uniform sampler2D uCap;
uniform vec4 uCapMap;
uniform float uCapPx;     // texels per px

#define PI 3.14159265
#define PAGE_Z .45        // the page as a receiver of shadows, a hair above itself
float sq(float x) { return x * x; }
float pow5(float x) { x = clamp(x, 0., 1.); return x * x * x * x * x; }
/** The shadow map: 1 where the light arrives, blended between four texels. */
float inLight(vec2 uv, float z) { return textureLod(uSh, vec3(uv, (uShZ.x - z) * uShZ.y), 0.); }
vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }

vec2 shUv(vec3 p) { return (p.xy - uSlope * p.z) * uShMap.xy + uShMap.zw; }
vec2 capUv(vec2 p) { return p * uCapMap.xy + uCapMap.zw; }

// The sampling patterns are worked out once (see patterns in stage.ts): where each sample lies in
// a circle of radius 1, and how far out it is, or how much it counts.
const vec3 SEEK_AT[SEEK] = SEEK_LIST;
const vec3 TAP_AT[TAPS] = TAP_LIST;
const vec2 CLOSE_AT[5] = CLOSE_LIST;
const vec2 WAY_TO[DIRS] = WAY_LIST;

/** Most points have nothing higher near them, so nothing can be in the way. One look tells. */
bool free(vec2 c, float zr) { return textureLod(uHigh, c, 0.).r <= zr + .4; }

/** How blurred the shadow on a point at this height is, in px. 0: nothing seems to be in the way. */
float penumbra(vec2 c, float zr) {
  // who is in the way: anything inside the cone from here to the light
  float sum = 0., cnt = 0.;
  float reach = clamp((uShZ.x - zr) * uSoft, uShCell, REACH);
  for (int i = 0; i < SEEK; i++) {
    vec3 d = SEEK_AT[i] * reach;
    float over = textureLod(uShBack, c + d.xy * uShMap.xy, 0.).r - zr - .4;
    float w = smoothstep(-uShCell, uShCell * .5, over * uSoft - d.z + uShCell * .7) * step(.0, over);
    sum += over * w;
    cnt += w;
  }
  // (it grows as more of the cone is taken, so the edge of the search itself never shows)
  return cnt > .01 ? max(.9, clamp(sum / cnt * uSoft, .9, REACH) * min(1., cnt * 1.5)) : 0.;
}

/** How much of the key light reaches a point: 0 to 1. "even": it lies on a flat face. */
float keyLight(vec3 P, vec3 N, bool even) {
  float nl = dot(N, uL);
  if (nl <= 0.) return 0.;
  // the receiving surface seen from the light: how its height changes across the map
  vec2 lean = clamp(-N.xy * uL.z / max(nl, .12), -3., 3.);
  float zr = P.z + .3 + .6 * (1. - nl);
  vec2 c = shUv(P);
  bool open = free(c, zr);
  // (something round can stand in its own light, so it is still looked at closely)
  if (open && even) return 1.;
  vec2 k = uShMap.xy;
  float pen = open ? 0. : penumbra(c, zr);
  float lit = 0.;
  if (pen == 0.) {
    // out in the light, or beside something thin that the search missed: a close look will do
    for (int i = 0; i < 5; i++) {
      vec2 d = CLOSE_AT[i] * 1.1;
      lit += .2 * inLight(c + d * k, zr + clamp(dot(lean, d), -8., 8.));
    }
    return lit;
  }
  for (int i = 0; i < TAPS; i++) {
    vec2 d = TAP_AT[i].xy * pen * 1.2;
    lit += TAP_AT[i].z * inLight(c + d * k, zr + clamp(dot(lean, d), -8., 8.));
  }
  return lit;
}

vec3 skyFrom(vec3 d) { return uSky * max(.1, 1. + dot(uSkyTilt, d)); }
/** The angle of a slope (0 and up), to a third of a degree. */
float angle(float x) { return x < 1. ? x / (1. + .28 * x * x) : 1.570796 - x / (x * x + .28); }

/**
 * Light from the room and from everything nearby, for a surface facing N. For each direction
 * across the page, the tallest thing in the way sets a horizon: above it is the room, below it
 * is that thing, giving off its own color. "open" is the share of the room that is visible.
 */
vec3 roomLight(vec3 P, vec3 N, out float open) {
  vec3 E = vec3(0.);
  float seenSum = 0., fullSum = 0.;
  float z0 = P.z + .8;
  vec2 c = capUv(P.xy + N.xy * 1.5);
  // each step reads a copy of the picture that is as coarse as the step is long
  float first = 5. * uCapPx * 5. / float(DIRS), fine = log2(max(1., first)), coarser = log2(STRIDE);
  float b = max(N.z, 0.);
  // (where nothing near stands higher, there is only the room to see)
  bool bare = SHORT == 1 && textureLod(uNear, c, 0.).r <= z0;
  for (int i = 0; i < DIRS; i++) {
    vec2 dir = WAY_TO[i];
    float a = dot(N.xy, dir);
    float full = a * .785398 + b * .5;
    if (full <= .01) continue;
    float th = 0.;
    vec3 col = vec3(0.);
    float r = 5., lod = fine;
    if (!bare) for (int s = 0; s < STEPS; s++) {
      vec4 t = textureLod(uCap, c + dir * r * uCapMap.xy, lod);
      float m = max(0., t.a - z0) / r;
      if (m > th) { th = m; col = t.rgb; }
      r *= STRIDE;
      lod += coarser;
    }
    // what blocks the room gives back light of its own color, but never more than it blocked
    vec3 far = skyFrom(vec3(dir * .62, .78));
    float most = max(col.r, max(col.g, col.b));
    col *= min(.62, far.g * .8 / max(most, .001));
    float cs = 1. / (1. + th * th);
    float seen = clamp(a * (.785398 - .5 * (angle(th) + th * cs)) + b * .5 * cs, 0., full);
    E += seen * far + (full - seen) * col;
    seenSum += seen;
    fullSum += full;
  }
  open = fullSum > 0. ? seenSum / fullSum : 0.;
  E *= 2. / float(DIRS);
  // sides and undersides also see the page below them
  float down = .5 * (1. - clamp(N.z, -1., 1.));
  if (down > .02) {
    float r = 4. + P.z * .5;
    vec4 t = textureLod(uCap, capUv(P.xy + N.xy * r), log2(max(1., r * uCapPx)));
    E += down * t.rgb * .9;
  }
  return E;
}

/** Khronos neutral tone map: leaves colors alone until they are nearly white. (It also takes off
    what a shiny coat adds to a color. The coats here are satin, so half of that is enough, and
    graphite stays gray.) */
vec3 toneMap(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  c -= .5 * (x < .08 ? x - 6.25 * x * x : .04);
  float p = max(c.r, max(c.g, c.b));
  if (p < .76) return c;
  float q = 1. - .0576 / (p + .24 - .76);
  c *= q / p;
  return mix(c, vec3(q), 1. - 1. / (.15 * (p - q) + 1.));
}
vec3 encode(vec3 c) {
  c = clamp(c, 0., 1.);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
}
`;

/** Highlights and reflections, for the solids and the glass. */
const GLOSS = /* glsl */ `
uniform samplerCube uEnv;
uniform float uEnvLod;
vec3 room(vec3 d, float rough) {
  float s = 1. - rough;
  return textureLod(uEnv, d, uEnvLod * (1. - s * s)).rgb * uEnvI;
}
float ggx(float nh, float a) { float d = nh * nh * (a * a - 1.) + 1.; return a * a / (PI * d * d); }
float vis(float nl, float nv, float a) {
  float a2 = a * a;
  return .5 / (nl * sqrt(nv * nv * (1. - a2) + a2) + nv * sqrt(nl * nl * (1. - a2) + a2) + 1e-4);
}
vec2 envFit(float rough, float nv) {
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float k = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * k + r.zw;
}
`;

const ATTRIBUTES = /* glsl */ `
in vec3 position;
in vec4 normal;
in vec4 aCol;
in vec4 aSrf;
in vec2 aUv;
in vec4 iX, iY, iZ;       // rows of this copy's own transform
in vec4 iTint;            // a color to paint it, and how much
in vec4 iExt;             // extra width, extra height, glow, -
in vec4 iUv;              // which label it carries: offset, scale
uniform mat4 modelMatrix;

vec3 solid(out vec3 local) {
  vec3 p = position;
  p.xy += sign(p.xy) * iExt.xy * .5;
  local = p;
  vec4 h = vec4(p, 1.);
  return (modelMatrix * vec4(dot(iX, h), dot(iY, h), dot(iZ, h), 1.)).xyz;
}
vec3 facing() {
  vec3 n = normal.xyz;
  return mat3(modelMatrix) * vec3(dot(iX.xyz, n), dot(iY.xyz, n), dot(iZ.xyz, n));
}
`;

export const SOLID_VERT = /* glsl */ `
precision highp float;
${ATTRIBUTES}
uniform mat4 uView;
// (centroid: a sliver of a bevel is lit where it is, not where the middle of its pixel is)
centroid out vec3 vP, vN;
out vec3 vL, vLn, vCol;
out vec4 vS;
out vec2 vUv;
out float vGlow;
flat out int vG;
flat out vec3 vX, vY;     // which way the part's own x and y point
void main() {
  vP = solid(vL);
  vN = facing();
  vLn = normal.xyz;
  vX = normalize(mat3(modelMatrix) * vec3(iX.x, iY.x, iZ.x));
  vY = normalize(mat3(modelMatrix) * vec3(iX.y, iY.y, iZ.y));
  float paint = iTint.a * aCol.a;
  vCol = mix(aCol.rgb, iTint.rgb, paint);
  vS = aSrf;
  // (a part that turns red loses lacquer, as M.red has less: red has to stay red)
  vS.z *= 1. - .65 * paint * smoothstep(.1, .5, iTint.r - max(iTint.g, iTint.b));
  vG = int(aSrf.w * 255. / 8.);
  vUv = aUv * iUv.zw + iUv.xy;
  vGlow = iExt.z;
  gl_Position = uView * vec4(vP, 1.);
}
`;

export const SOLID_FRAG = /* glsl */ `
${COMMON}
${GLOSS}
uniform sampler2D uAtlas;
uniform sampler2D uLight;   // the coarse picture of the light: from the room, and how much of the key light
uniform sampler2D uLightZ;  // and how far away the thing is that it was found on
uniform vec4 uLightMap;     // its points on the page: where the first one is, and px from one to the next
uniform vec2 uLightPx;      // its size in proportion to the canvas
uniform vec3 uDeep;         // turns its depth into px from the eye
centroid in vec3 vP, vN;
in vec3 vL, vLn, vCol;
in vec4 vS;
in vec2 vUv;
in float vGlow;
flat in int vG;
flat in vec3 vX, vY;
out vec4 frag;

/**
 * The light at a point of a face. The coarse picture has four points around it. Those that lie on
 * the same face count, and the others hardly: light does not run over an edge. (Something so thin
 * that the coarse picture missed it stands in the light of the open room.)
 */
vec4 lightAt(vec3 P, vec3 N) {
  vec2 q = gl_FragCoord.xy * uLightPx - .5, i = floor(q), f = q - i;
  ivec2 last = textureSize(uLight, 0) - 1;
  vec4 sum = vec4(skyFrom(N) * .8, .9) * 1e-4;
  float all = 1e-4;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(k & 1, k >> 1);
    ivec2 at = clamp(ivec2(i + o), ivec2(0), last);
    float deep = texelFetch(uLightZ, at, 0).r;
    if (deep == 1.) continue;
    float far = uDeep.x / (uDeep.y - deep * uDeep.z);
    vec2 on = uLightMap.xy + vec2(at) * uLightMap.zw;
    float off = dot(vec3(uEye.xy + (on - uEye.xy) * far / uEye.z, uEye.z - far) - P, N);
    vec2 near = mix(1. - f, f, o);
    float w = (near.x * near.y + .003) / (.03 + off * off);
    sum += w * texelFetch(uLight, at, 0);
    all += w;
  }
  return sum / all;
}
#ifdef PRINT
  #define OUT(c) frag = vec4(encode(toneMap(c)) * ink, ink)
#else
  #define OUT(c) frag = vec4(encode(toneMap(c)), 1.)
#endif

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

/** What a polished surface sees: the room (that is e), or the page and its neighbors where it looks at them. */
vec3 mirror(vec3 P, vec3 R, vec3 e, float rough, float open) {
  e *= mix(open, 1., smoothstep(.1, .9, R.z) * .75);
  if (R.z > .55) return e;
  float wide = rough * 1.1 + .05;
  float t = R.z < -.03 ? min(P.z / -R.z, 260.) : 260.;   // where the ray meets the page
  float near = min(t, 22.);
  vec4 a = textureLod(uCap, capUv(P.xy + R.xy * near), log2(max(1., near * wide * uCapPx)));
  vec4 b = textureLod(uCap, capUv(P.xy + R.xy * t), log2(max(1., t * wide * uCapPx)));
  float ha = smoothstep(-6., 6., a.a - (P.z + R.z * near));
  float hb = R.z < -.03 ? 1. : smoothstep(-30., 40., b.a - (P.z + R.z * t));
  // (a color far away reaches it paler, or polished parts would seem to be stained)
  b.rgb = mix(vec3(dot(b.rgb, vec3(.3, .5, .2))), b.rgb, .4);
  vec3 c = mix(mix(e, b.rgb, hb), a.rgb, ha);
  return mix(c, e, smoothstep(.2, .55, R.z));
}

void main() {
  vec3 N = normalize(vN);
  vec3 G0 = N;
  vec3 V = normalize(uEye - vP);
  vec3 base = lin(vCol);
  float rough = vS.x, metal = vS.y, coat = vS.z;
  int G = vG;
  float px = max(length(fwidth(vL)), 1e-4);   // how many units one pixel covers here
  vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  float fine = clamp(1.6 - px * .8, 0., 1.);
  vec3 emit = vec3(0.);
  // which way the lines of a brushed face run, and how much its lines differ
  vec3 along = vec3(0.);
  float line = 0.;
#ifdef PRINT
  // Printed lettering: ink laid over whatever is underneath. Four looks into each pixel, each at
  // print twice as fine as the pixel, keep the strokes sharp.
  float ink = 0.;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(k == 0 ? -.125 : k == 1 ? .375 : k == 2 ? -.375 : .125, k == 0 ? -.375 : k == 1 ? -.125 : k == 2 ? .125 : .375);
    ink += .25 * textureGrad(uAtlas, vUv + ux * o.x + uy * o.y, ux * .5, uy * .5).r;
  }
  if (ink < .01) discard;
  G = 0;
#else
  // The edge between two faces is cut bright, down to the bare metal (see build.ts for the marks).
  // Red and brass keep their color there.
  vec2 e0 = vUv, e1 = vUv - vec2(1., 0.), e2 = vUv - vec2(0., 1.);
  float top = max(base.r, max(base.g, base.b)), low = min(base.r, min(base.g, base.b));
  float cut = step(.5, metal) * smoothstep(.008, .05, min(dot(e0, e0), min(dot(e1, e1), dot(e2, e2))));
  // (not on dark letters that stand on a bright wall: the edge would eat into them. Only letters are this little of a metal.)
  cut *= max(step(.82, metal), smoothstep(.02, .3, top));
  float hue = smoothstep(.3, .6, (top - low) / max(top, .001));
  base = mix(base, vec3(.52, .53, .55), cut * (1. - .85 * hue));
  rough = mix(rough, .16, cut);
  metal = mix(metal, 1., cut);
  coat *= 1. - cut;
  fine *= 1. - cut;
#endif

  if (G == 1) {
    // powder coat: a faint orange peel, only up close
    vec2 q = abs(vLn.z) > .5 ? vL.xy : (abs(vLn.x) > .5 ? vL.yz : vL.xz);
    q /= 3.4;
    float h = noise(q);
    N = normalize(N + vec3(h - noise(q + vec2(.4, 0.)), h - noise(q + vec2(0., .4)), 0.) * .018 * fine);
  } else if (G == 2 || G == 3) {
    vec2 q = (G == 2 ? vL.yx : vL.xy) + vL.zz;
    float n = LOOKS > 3
      ? noise(vec2(q.x * 2.3, q.y * .03)) * .5 + noise(vec2(q.x * 5.1, q.y * .016 + 7.)) * .5 - .5
      : (noise(vec2(q.x * 3.1, q.y * .025)) - .5) * .75;
    N = normalize(N + (G == 2 ? vY : vX) * n * .05 * fine);
    along = G == 2 ? vX : vY;
    line = n * fine;
  } else if (G == 4) {
    // turned on a lathe: fine rings, so highlights open into a fan
    vec2 dir = normalize(vL.xy + 1e-5);
    float r = length(vL.xy);
    float n = noise(vec2(r * 2.3, 3.)) * .6 + noise(vec2(r * 5.1, 9.)) * .4 - .5;
    N = normalize(N + (vX * dir.x + vY * dir.y) * n * .12 * fine * step(.5, abs(vLn.z)));
    along = vY * dir.x - vX * dir.y;
    line = n * fine;
  } else if (G == 5) {
    base *= .97 + .05 * (noise(vL.xy * .9) * .5 + noise(vL.xy * .31 + 4.) * .5);
  } else if (G == 9) {
    emit = base * vS.x * 8. * vGlow;
    // (colored glass with no light behind it is dark)
    base *= mix(.1, .55, min(vGlow, 1.));
    rough = .25;
  } else if (G == 11) {
    vec2 q = vec2(atan(vL.y, vL.x + 1e-5) * length(vL.xy), vL.z);
    vec2 k = sin(mat2(.7071, .7071, -.7071, .7071) * q * 2.2);
    N = normalize(N + vec3(normalize(vL.xy + 1e-5).yx * vec2(-1., 1.) * k.x, k.y) * .25 * fine);
  }

  // where the surface turns within a pixel, as every bevel does, that pixel shows a blur of what
  // the surface reflects, not one ray of it
  vec3 tx = dFdx(vN), ty = dFdy(vN);
  float turn = min(.35 * (dot(tx, tx) + dot(ty, ty)), .3);
  rough = sqrt(sqrt(sq(rough * rough) + turn));
  coat *= 1. - smoothstep(.02, .3, turn);

  float nv = clamp(dot(N, V), .02, 1.);
  vec4 light = lightAt(vP, G0);
  vec3 E = light.rgb;
  float lit = light.a;
  // how much of the room is in sight here
  float open = min(1., E.g / skyFrom(G0).g);
  float nl = max(dot(N, uL), 0.);

  // A brushed face is smooth along its lines and rough across them.
  vec3 across = cross(G0, along);
  float drawn = length(across);
  across /= max(drawn, .001);
#ifdef PRINT
  vec3 f0 = vec3(.012);   // ink is matte: small print must not catch the soft box
  drawn = 0.;
#else
  // (the blackest metal still mirrors a little, or it would be a hole; red metal mirrors only red)
  vec3 f0 = mix(vec3(.04), base + .02 * (1. - hue), metal);
  drawn = metal > .3 && drawn > .5 ? 1. - cut : 0.;
#endif
  vec3 col = base * (1. - metal) * (E + uKey * nl * lit);

  // the key light is wide, so its highlight is too
  vec3 H = normalize(V + uL);
  float nh = max(dot(N, H), 0.), vh = max(dot(V, H), 0.);
  float a = clamp(rough * rough + uSoft * .3, .004, 1.);
  vec3 F = f0 + (1. - f0) * pow5(1. - vh);
  float spot = ggx(nh, a) * mix(1., sq(rough * rough / a), .6);
  if (drawn > 0.) {
    float wide = .4;
    float q = sq(dot(H, cross(across, G0)) / a) + sq(dot(H, across) / wide) + nh * nh;
    spot = mix(spot, 1. / (PI * a * wide * q * q) * (1. + .8 * line), drawn);
    a = mix(a, sqrt(a * wide), drawn);
  }
  col += F * spot * vis(nl, nv, a) * nl * lit * uKey * PI;

  vec3 R = reflect(-V, coat > .05 && metal < .3 ? G0 : N);
  vec2 k = envFit(rough, nv);
  if (metal > .3 || coat < .05) {
    vec3 e = drawn < 1. ? room(R, rough) : vec3(0.);
    if (drawn > 0.) {
      // what it mirrors is drawn out across the lines: a few looks, each leaning a little farther
      vec4 sum = vec4(0.);
      for (int i = 0; i < LOOKS; i++) {
        float t = 2. * float(i) / float(LOOKS - 1) - 1.;
        sum += vec4(room(reflect(-V, normalize(N + across * t * .36)), rough + .16 / float(LOOKS)), 1.) * (1. - .5 * abs(t));
      }
      e = mix(e, sum.rgb / sum.a * (1. + .55 * line), drawn);
    }
    // (the soft box is far brighter than anything it falls on: held back, or faces would burn out)
    float hi = max(e.r, max(e.g, e.b));
    e *= mix(1., (hi < .9 ? hi : .9 + (hi - .9) / (1. + (hi - .9) / 1.1)) / max(hi, 1e-3), metal * smoothstep(.12, .2, rough));
    col += mirror(vP, R, e, rough, open) * (f0 * k.x + k.y);
  }
  if (coat > .05) {
    float fc = (.04 + .96 * pow5(1. - nv)) * coat;
    float ca = .09 + uSoft * .3;
    // (the soft box is far brighter than anything painted: held back, or colors would wash out)
    col = col * (1. - fc) + min(mirror(vP, R, room(R, .34), .34, open), vec3(3.)) * fc;
    col += coat * (.04 + .96 * pow5(1. - vh)) * ggx(nh, ca) * vis(nl, nv, ca) * nl * lit * uKey * PI * .25;
  }
#ifndef PRINT
  // a soft coat glows a little where the eye only grazes it, so every edge looks padded
  col += (1. - metal) * sq(1. - nv) * .16 * E * mix(base, vec3(.5), .35);
#endif
  OUT(col + emit);
}
`;

/** The coarse picture of the light: what the room gives, and how much of the key light arrives. */
export const LIGHT_VERT = /* glsl */ `
precision highp float;
${ATTRIBUTES}
uniform mat4 uView;
centroid out vec3 vP, vN;
void main() {
  vec3 l;
  vP = solid(l);
  vN = facing();
  gl_Position = uView * vec4(vP, 1.);
}
`;
export const LIGHT_FRAG = /* glsl */ `
${COMMON}
centroid in vec3 vP, vN;
out vec4 frag;
void main() {
  vec3 N = normalize(vN);
  vec3 turn = abs(dFdx(vN)) + abs(dFdy(vN));
  float open;
  vec3 E = roomLight(vP, N, open);
  frag = vec4(E, keyLight(vP, N, turn.x + turn.y + turn.z < 1e-3));
}
`;

/** The front picture: color and height of whatever is nearest the viewer. */
export const CAP_VERT = /* glsl */ `
precision highp float;
${ATTRIBUTES}
uniform mat4 uView;
out vec3 vP, vN, vCol;
out vec4 vS;
out float vGlow;
flat out int vG;
void main() {
  vec3 l;
  vP = solid(l);
  vN = facing();
  vCol = mix(aCol.rgb, iTint.rgb, iTint.a * aCol.a);
  vS = aSrf;
  vGlow = iExt.z;
  vG = int(aSrf.w * 255. / 8.);
  gl_Position = uView * vec4(vP, 1.);
}
`;
export const CAP_FRAG = /* glsl */ `
${COMMON}
in vec3 vP, vN, vCol;
in vec4 vS;
in float vGlow;
flat in int vG;
out vec4 frag;
void main() {
  vec3 base = lin(vCol);
  vec3 N = normalize(vN);
  float nl = max(dot(N, uL), 0.);
  float lit = inLight(shUv(vP + N), vP.z + 1.);
  vec3 c = vG == 9
    ? base * (vS.x * 8. * vGlow + mix(.06, .3, min(vGlow, 1.)))
    : base * (skyFrom(N) * .8 + uKey * nl * lit) * mix(1., .8, vS.y);
  frag = vec4(min(c, vec3(12.)), vP.z);
}
`;

/** The shadow maps: the page seen along the light. */
export const SHADOW_VERT = /* glsl */ `
precision highp float;
${ATTRIBUTES}
uniform vec4 uShMap;
uniform vec2 uShZ;
uniform vec2 uSlope;
out float vZ;
void main() {
  vec3 l;
  vec3 p = solid(l);
  vZ = p.z;
  vec2 uv = (p.xy - uSlope * p.z) * uShMap.xy + uShMap.zw;
  gl_Position = vec4(uv * 2. - 1., (uShZ.x - p.z) * uShZ.y * 2. - 1., 1.);
}
`;
export const SHADOW_FRAG = /* glsl */ `
precision highp float;
in float vZ;
out vec4 frag;
void main() { frag = vec4(vZ, 0., 0., 1.); }
`;

export const QUAD_VERT = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vQ;
void main() { vQ = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }
`;

/**
 * A coarse map keeps the highest point of each block, so no thin part is ever missed. The maps
 * that tell what is anywhere near look beyond their own blocks too (AROUND).
 */
export const POOL_FRAG = /* glsl */ `
precision highp float;
precision highp sampler2D;
uniform sampler2D uFrom;
uniform vec2 uShZ;
out vec4 frag;
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy) * STEP - AROUND, last = textureSize(uFrom, 0) - 1;
  float h = 0.;
  for (int y = 0; y < STEP + 2 * AROUND; y++) for (int x = 0; x < STEP + 2 * AROUND; x++) h = max(h, HEIGHT(texelFetch(uFrom, clamp(o + ivec2(x, y), ivec2(0), last), 0)));
  frag = vec4(h, 0., 0., 1.);
}
`;

/** Which rays are stopped before they reach the page: this one is averaged into smaller copies. */
export const VEIL_FRAG = /* glsl */ `
${COMMON}
in vec2 vQ;
out vec4 frag;
void main() { frag = vec4(1. - inLight(vQ, PAGE_Z), 0., 0., 1.); }
`;

/** What changes slowly across the bare page: the light of the room, and how blurred a shadow is. */
export const SOFT_FRAG = /* glsl */ `
${COMMON}
uniform vec4 uSoftUv;     // page to this map: scale xy, offset zw
in vec2 vQ;
out vec4 frag;
void main() {
  vec2 p = (vQ - uSoftUv.zw) / uSoftUv.xy;
  float open;
  vec3 E = roomLight(vec3(p, 0.), vec3(0., 0., 1.), open);
  vec2 c = shUv(vec3(p, 0.));
  frag = vec4(E, free(c, PAGE_Z) ? .9 : max(.9, penumbra(c, PAGE_Z)));
}
`;

/** How much of the key light reaches the bare page. */
export const FIELD_FRAG = /* glsl */ `
${COMMON}
uniform sampler2D uVeil;
uniform float uVeilPx;    // texels per px
uniform sampler2D uSoftMap;
uniform vec4 uSoftUv;
uniform vec4 uFieldUv;
in vec2 vQ;
out vec4 frag;
void main() {
  vec2 p = (vQ - uFieldUv.zw) / uFieldUv.xy;
  vec2 c = shUv(vec3(p, 0.));
  float r = textureLod(uSoftMap, p * uSoftUv.xy + uSoftUv.zw, 0.).a * 1.2;
  // most of the page is all light or all shadow as far as the blur reaches, and one look tells
  float all = textureLod(uVeil, c, ceil(log2(max(r * uVeilPx * 2., 1.)))).r;
  if (all == 0. || all > .9999) { frag = vec4(1. - all); return; }
  // each sample stands for the area around it: that is how far the map has to be averaged
  float lod = log2(max(r * uVeilPx * 2.1 / sqrt(float(TAPS)), .01));
  float wide = smoothstep(-1., 0., lod);
  float sum = 0.;
  for (int i = 0; i < TAPS; i++) {
    vec2 uv = c + TAP_AT[i].xy * r * uShMap.xy;
    float dark = 0.;
    if (wide > 0.) dark += wide * textureLod(uVeil, uv, max(lod, 0.)).r;
    if (wide < 1.) dark += (1. - wide) * (1. - inLight(uv, PAGE_Z));
    sum += TAP_AT[i].z * dark;
  }
  frag = vec4(1. - sum, 0., 0., 1.);
}
`;

/** The page itself. */
export const WALL_VERT = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 aWall;
uniform mat4 uView;
out vec3 vP;
out vec3 vC;
void main() { vP = position; vC = aWall; gl_Position = uView * vec4(position, 1.); }
`;
export const WALL_FRAG = /* glsl */ `
${COMMON}
${GLOSS}
uniform sampler2D uFieldMap;
uniform vec4 uFieldUv;
uniform sampler2D uSoftMap;
uniform vec4 uSoftUv;
in vec3 vP;
in vec3 vC;
out vec4 frag;

/** A small map drawn large: read through a cubic spline, or its grid would show. */
vec4 smooth4(sampler2D map, vec2 uv) {
  vec2 n = vec2(textureSize(map, 0));
  vec2 p = uv * n - .5, i = floor(p), f = p - i;
  vec2 a = (1. - f) * (1. - f) * (1. - f) / 6., d = f * f * f / 6.;
  vec2 b = 2. / 3. - f * f * (1. - .5 * f);
  vec2 g0 = a + b, g1 = 1. - g0;
  vec2 h0 = (i - .5 + b / g0) / n, h1 = (i + 1.5 + d / g1) / n;
  return g0.y * (g0.x * texture(map, h0) + g1.x * texture(map, vec2(h1.x, h0.y)))
    + g1.y * (g0.x * texture(map, vec2(h0.x, h1.y)) + g1.x * texture(map, h1));
}

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec3 E = smooth4(uSoftMap, vP.xy * uSoftUv.xy + uSoftUv.zw).rgb;
  float lit = texture(uFieldMap, vP.xy * uFieldUv.xy + uFieldUv.zw).r;
  // a bare, fully lit page shows exactly the color the style sheet gives it
  vec3 full = uSky * (1. + uSkyTilt.z * .78) + uKey * uL.z;
  vec3 col = lin(vC) * (E + uKey * uL.z * lit) / full;
  // A sheet of metal, brushed upright: faint lines, and a broad sheen that stays with the window
  // while the page moves. (Both are held so low that text on it reads as on plain paint.)
  vec3 V = normalize(uEye - vP);
  vec3 seen = room(reflect(-V, vec3(0., 0., 1.)), .5);
  float line = (noise(vec2(vP.x * 1.7, vP.y * .012)) - .5) * .8;
  float light = smoothstep(.02, .4, col.g);
  col *= 1. + (seen.g - .75 * uEnvI) * mix(.5, .16, light) + line * mix(.12, .05, light);
  // a soft shoulder above the page's own white, so nothing clips
  vec3 over = max(col - .86, 0.);
  col = min(col, .86) + .14 * over / (over + .14);
  frag = vec4(encode(col), 1.);
}
`;
export const WALL_CAP_FRAG = /* glsl */ `
${COMMON}
in vec3 vP;
in vec3 vC;
out vec4 frag;
void main() {
  float lit = inLight(shUv(vP), 1.);
  frag = vec4(lin(vC) * (uSky * .85 + uKey * uL.z * lit), 0.);
}
`;

/** Clear parts: what they add to what is behind them (premultiplied). */
export const GLASS_FRAG = /* glsl */ `
${COMMON}
${GLOSS}
centroid in vec3 vP, vN;
in vec3 vL, vLn, vCol;
in vec4 vS;
in vec2 vUv;
in float vGlow;
flat in int vG;
out vec4 frag;
void main() {
  vec3 N = normalize(vN);
  vec3 V = normalize(uEye - vP);
  if (dot(N, V) < 0.) N = -N;
  float nv = clamp(dot(N, V), .02, 1.);
  float F = .04 + .96 * pow5(1. - nv);
  vec3 H = normalize(V + uL);
  vec3 tint = lin(vCol);
  float edge = pow(1. - nv, 2.5);
  float body = clamp(vS.x * (.25 + .75 * edge) + edge * .1, 0., 1.);
  vec3 col = room(reflect(-V, N), .06) * F
    + uKey * ggx(max(dot(N, H), 0.), .05) * .12
    + tint * body * (uSky + uKey * .5) + tint * vGlow;
  frag = vec4(encode(col), clamp(body + F, 0., 1.));
}
`;
