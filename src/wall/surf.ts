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
  /** knurled grip */
  knurl: 11,
} as const;
export type Grain = (typeof Grain)[keyof typeof Grain];

/**
 * Everything is metal, worked the way a fine watch is: faces brushed or blasted, edges cut bright
 * (the shader does that, see `cut` there). So a surface is mostly a color and how it was finished.
 */
const brushed = (c: number, r = 0.34): Surf => ({ c, r, m: 1, g: Grain.brushX });
const blasted = (c: number, r = 0.46): Surf => ({ c, r, m: 1, g: Grain.powder });
/** Metal under a thin clear coat. It keeps part of its color in the shade, so print on it can be read anywhere. */
const satin = (c: number): Surf => ({ c, r: 0.34, m: 0.86, g: Grain.brushY });

/**
 * The colors. Steel, blackened steel, and one accent. Red is only ever the thing being talked
 * about: the request, the match, the family of 332. Nothing is red for decoration.
 */
export const HUE = {
  red: 0xc42a12,
  ink: 0x17181a,
  graphite: 0x2d2e31,
  gray: 0x85888c,
  white: 0xdfe1e4,
  /** the page itself, by day and by night */
  page: 0xdfe1e3,
  pageNight: 0x1b1c1f,
} as const;

export const M = {
  // metals
  chrome: { c: 0xe4e6e9, r: 0.05, m: 1 } as Surf,
  steel: brushed(0xd2d5d8, 0.27),
  steelY: { ...brushed(0xd2d5d8, 0.27), g: Grain.brushY } as Surf,
  turned: { c: 0xd4d6d9, r: 0.22, m: 1, g: Grain.turned } as Surf,
  rod: { c: 0xd3d6da, r: 0.14, m: 1 } as Surf,
  alu: blasted(0xc3c6c9, 0.44),
  /** brass is for bushings, pins and the odd small wheel, as in a clock */
  brass: { c: 0xcfa24a, r: 0.22, m: 1, g: Grain.turned } as Surf,
  /** blackened steel */
  black: brushed(0x232529, 0.32),
  // finishes
  /** (anodized) */
  red: { ...satin(HUE.red), m: 0.9 } as Surf,
  ink: brushed(HUE.ink, 0.26),
  /** gunmetal: plates and panels */
  graphite: brushed(HUE.graphite, 0.4),
  gray: satin(HUE.gray),
  /** the brightest one, for whatever carries words */
  white: satin(HUE.white),
  /** words and signs cut out of plate, and their sides. They are read in the shade too, so they keep more of their white */
  sign: { c: 0xf0f1f3, r: 0.38, m: 0.55, g: Grain.brushY } as Surf,
  signSide: { c: 0x6e7176, r: 0.3, m: 1, p: 0 } as Surf,
  /** printing inks, for labels */
  inks: { dark: 0x141517, light: 0xf4f5f6, red: HUE.red, gray: 0x6b6e73 },
  /** burnished black, for grips, feet and buffers */
  rubber: blasted(0x1b1c1f, 0.56),
  /** thin sheets, rolled bright */
  paper: { ...satin(0xe4e6e8), g: Grain.brushX } as Surf,
  card: { ...satin(0xc6c9cc), g: Grain.brushX } as Surf,
  /** the floor of a tray */
  felt: (c: number): Surf => blasted(c, 0.7),
  enamel: satin,
  powder: blasted,
  plastic: (c: number, r = 0.4): Surf => blasted(c, r),
  /** a lamp of this color; `power` 0 to 1 is its strength when the part's glow is 1 */
  lamp: (c: number, power = 0.5): Surf => ({ c, r: power, m: 0, k: 1, g: Grain.lamp }),
};
