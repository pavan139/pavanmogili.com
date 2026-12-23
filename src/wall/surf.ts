/**
 * Surfaces: what each part of the machine is made of. A surface is five numbers stored on
 * the vertices, so everything opaque on the wall is drawn by one shader, and a whole rig's
 * fixed parts are one draw call however many materials they mix.
 */
export interface Surf {
  /** color, sRGB */
  c: number;
  /** roughness, 0 mirror to 1 chalk */
  r: number;
  /** metalness */
  m: number;
  /** clear lacquer over the color, 0 to 1 */
  k?: number;
  /** the grain of the surface (see Grain) */
  g?: Grain;
  /** how much of a copy's paint (Copies.tint) this surface takes, 0 to 1; all of it if not given */
  p?: number;
}

/** How a surface is worked. The numbers are read by the shader (src/wall/shader.ts). */
export const Grain = {
  plain: 0,
  /** powder coat: a fine orange peel */
  powder: 1,
  /** brushed along x, along y, or in rings about the axis it was turned on */
  brushX: 2,
  brushY: 3,
  turned: 4,
  /** paper, card, felt */
  fiber: 5,
  /** a light source: color times roughness * 8 times the part's own `glow` */
  lamp: 9,
  /** a screen or a print in full color (the part carries its own picture) */
  picture: 10,
  /** knurled grip */
  knurl: 11,
} as const;
export type Grain = (typeof Grain)[keyof typeof Grain];

const enamel = (c: number): Surf => ({ c, r: 0.34, m: 0, k: 1, g: Grain.powder });
const powder = (c: number): Surf => ({ c, r: 0.56, m: 0, k: 0.15, g: Grain.powder });

/**
 * The colors. Steel, graphite, white enamel, and one accent. Red is only ever the thing being
 * talked about: the request, the match, the family of 332. Nothing is red for decoration.
 */
export const HUE = {
  red: 0xc9361d,
  ink: 0x1c1d1f,
  graphite: 0x3a3b3d,
  gray: 0x909295,
  white: 0xf0f1f2,
  /** the page itself, by day and by night */
  page: 0xdfe1e3,
  pageNight: 0x1b1c1f,
} as const;

export const M = {
  // metals
  chrome: { c: 0xe4e6e9, r: 0.05, m: 1 } as Surf,
  steel: { c: 0xd2d5d8, r: 0.27, m: 1, g: Grain.brushX } as Surf,
  steelY: { c: 0xd2d5d8, r: 0.27, m: 1, g: Grain.brushY } as Surf,
  turned: { c: 0xd4d6d9, r: 0.22, m: 1, g: Grain.turned } as Surf,
  rod: { c: 0xd3d6da, r: 0.14, m: 1 } as Surf,
  alu: { c: 0xc3c6c9, r: 0.44, m: 1, g: Grain.powder } as Surf,
  /** brass is for bushings, pins and the odd small wheel, as in a clock */
  brass: { c: 0xcfa24a, r: 0.22, m: 1, g: Grain.turned } as Surf,
  black: { c: 0x26282d, r: 0.42, m: 0.7, g: Grain.powder } as Surf,
  // coats
  /** (less lacquer than the others: red has to stay red) */
  red: { ...enamel(HUE.red), k: 0.35 } as Surf,
  ink: enamel(HUE.ink),
  /** plates and panels: a satin coat, so a large flat part does not mirror the room */
  graphite: { c: HUE.graphite, r: 0.52, m: 0, k: 0.12, g: Grain.powder } as Surf,
  gray: enamel(HUE.gray),
  white: enamel(HUE.white),
  /** printing inks, for labels */
  inks: { dark: 0x1a1b1e, light: 0xf0f1f2, red: HUE.red, gray: 0x6b6e73 },
  // soft things
  rubber: { c: 0x17181b, r: 0.82, m: 0 } as Surf,
  paper: { c: 0xeef0f1, r: 0.92, m: 0, g: Grain.fiber } as Surf,
  card: { c: 0xdfe2e4, r: 0.9, m: 0, g: Grain.fiber } as Surf,
  felt: (c: number): Surf => ({ c, r: 0.97, m: 0, g: Grain.fiber }),
  enamel,
  powder,
  plastic: (c: number, r = 0.4): Surf => ({ c, r, m: 0, k: 0.3 }),
  /** a lamp of this color; `power` 0 to 1 is its strength when the part's glow is 1 */
  lamp: (c: number, power = 0.5): Surf => ({ c, r: power, m: 0, k: 1, g: Grain.lamp }),
};
