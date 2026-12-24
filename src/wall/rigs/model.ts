/**
 * The first screen's instrument: a language model at work.
 *
 * It is the small transformer in src/lm, trained on the definitions further down the page and
 * run here one token at a time. Everything that moves shows what it computed:
 *
 *  - the rack: one console per layer, pitched so that the keys are seen from above. The four
 *    triangles of square keys are the attention of the layer's four heads over the last tokens:
 *    each row is a token, each key in it is how much that token drew on an earlier one, and the
 *    newest row is red. The small pins beside them are the feed-forward units. The larger a
 *    number, the higher its key stands and the lighter it is.
 *  - the column on the right: the likeliest next tokens, the likeliest next to the belt, each on a
 *    drum, and a slide on a scale for the chance it has of being drawn at the temperature set.
 *  - the belt: the text so far. The chosen token is set down on its end and is read next. The more
 *    the newest token draws on an earlier one, the higher that one stands and the redder it is.
 *
 * What drives what: the main shaft makes one turn per token. Worms on it turn every drum by a
 * quarter, and miter gears turn the shaft of each layer, whose own worms move the wheels of the
 * four heads on by a tenth of a turn (a field shows ten rows). A motor of its own feeds the belt
 * by the width of one token.
 *
 * In a tall slot (a phone) the belt runs along the upper edge, where it is in the first window, the
 * column stands under it, and the layers under that. The text is read below and rises to the belt.
 *
 * Every part says what it is when it is pointed at (explain.ts). Pointing at a key shows on the
 * belt what this one head looks at, and pointing at a token on the belt marks its column in every
 * head and shows what it drew on itself. The writing waits meanwhile. A press on one of the
 * candidates makes the model say that one.
 */
import { concepts, model as copy } from '../../content';
import { loadModel } from '../../lm/load';
import type { StepView } from '../../lm/model';
import { type Builder, rrect, type V2, type V3 } from '../build';
import type { Print } from '../labels';
import { LYING, motor, pillow } from '../machine';
import type { Copies } from '../parts';
import { blend, clamp, ease, mix, pointAt, ramp, type Eye, type Frame, type Kit, type Region, type Rig, type RigModule, Spring } from '../rig';
import { HUE, M, type Surf } from '../surf';

/** tokens shown in each attention field, and candidates the model hands over */
const N = 10;
const TOP = 12;
/**
 * Seconds: from one token of the term to the next, from reading a token to choosing the one after
 * it, and how long a finished definition stays. While it writes there is always one thing under
 * way: a tile to the belt, then a wave up the layers while the main shaft makes its turn.
 */
const PACE = { read: 0.62, think: 0.98, rest: 1.9 };
/** the seconds a tile takes to the belt at the least, and its average speed if the way is long */
const FLY = 0.72;
const SPEED = 195;
/** seconds after a token was read: from layer to layer, and from row to row */
const WAVE = { layer: 0.13, row: 0.021 };
/** seconds the main shaft takes for its turn, and after which part of a second it sets off */
const TURN = { time: 1.1, wait: 0.12 };
/** the wheel on each drum, and that of each head: teeth, and starts of the worm that drives it */
const DRUM = { teeth: 16, starts: 4 };
const HEAD = { teeth: 20, starts: 2 };
const MITER = 12;
/** the heads' wheels are darker than the keys, which carry the numbers */
const HEAD_STEEL: Surf = { ...M.gray, c: 0x55585d };
/** the marks on the scale of the chances */
const SCALE = [0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 1];
/** seconds one line under the instrument stays at the least */
const LINE = 2.9;
/** how fast a key, a pin and a color follow, per second */
const FOLLOW = { key: 11.5, unit: 9, color: 6 };
/** the bed under a field of keys: dark and dull, so nothing shines between them */
const BED = { c: HUE.ink, r: 0.7, m: 0 };
/** a key at 0 and at its highest, in the rows already read and in the newest one */
const KEY = [0x868a8f, HUE.white] as const;
const NEW = [0x7a2a1c, HUE.red] as const;
/** how steeply the keys are looked down on, in radians */
const PITCH = 0.36;
/** which definition comes first and how far the next one is: neighbors in the list are alike */
const FIRST = 1;
const STRIDE = 7;
/** the definition at hand: an instrument that is built again, for a new size, goes on with it */
let subject = FIRST;
/** tokens already written when the page opens */
const HEAD_START = 11;
/** seconds a key is looked at after the pointer came to rest on it, or after a tap */
const LOOK = 6;

interface Tile {
  kind: 'term' | 'word' | 'end';
  /** middle of the tile along the tape, and its width */
  c: number;
  w: number;
  print: Print;
  /** seconds since it left for the belt, and how long it takes there */
  age: number;
  fly: number;
  /** how red it is, and how far it has been lifted off the belt (0 to 1) */
  glow: number;
  up: number;
  /** how much the token in question draws on it, 0 to 1 */
  part: Spring;
  /** the front of the drum it came from; a token that was given comes up through the belt */
  from: V3 | null;
  /** the token's position in the text, -1 for the end tile */
  pos: number;
}

/** a surface that keeps its color when the part it is on is painted */
const own = (s: Surf): Surf => ({ ...s, p: 0 });

/** The outline of a gear that is small on the screen: straight flanks, four corners a tooth. */
const cogs = (teeth: number, r: number): V2[] =>
  Array.from({ length: teeth * 4 }, (_, i): V2 => {
    const m = (2 * r) / teeth;
    const [rho, wide] = i % 4 === 0 || i % 4 === 3 ? [r - 1.2 * m, 0.86] : [r + 0.9 * m, 0.4];
    const a = ((Math.floor(i / 4) + (i % 4 < 2 ? -1 : 1) * wide * 0.36) / teeth) * Math.PI * 2;
    return [rho * Math.cos(a), rho * Math.sin(a)];
  });
/** A block standing on z = 0, without what is never seen of it. */
const block = (b: Builder, x: number, y: number, z: number, w: number, h: number, t: number, s: Surf, bevel: number): void =>
  void b.prism(rrect(w, h), t, s, { at: [x, y, z], bevel, crease: 100 });
/** A worm about z, its middle at 0. At azimuth `at` it has a gap at its middle, for the tooth of a wheel. */
function worm(b: Builder, r: number, long: number, lead: number, starts: number, at: number, s: Surf): void {
  b.cyl(r * 0.72, long, s, { at: [0, 0, -long / 2], segs: 10, bevel: 0 });
  // (a collar at each end)
  for (const d of [-1, 1]) b.cyl(r * 0.94, long * 0.1, s, { at: [0, 0, (d * long - long * 0.1) / 2], segs: 12, bevel: 0, back: d < 0 });
  for (let i = 0; i < starts; i++) {
    const phase = at - ((long / 2 + (lead / starts) * (i + 0.5)) / lead) * Math.PI * 2;
    b.helix(r * 0.74, r * 0.27, long, long / lead, s, { at: [0, 0, -long / 2], phase, step: 8, radial: 4 });
  }
}
/** A miter gear about z whose cone points at 0, 0, 0: two of them turn shafts that meet at a right angle. */
function miter(b: Builder, r: number, face: number, s: Surf): void {
  b.lathe([[r * 0.5, -r * 1.25], [r, -r * 1.02], [r - face, face - r], [r * 0.3, face - r]], s, { bevel: 0.3, segs: 18 });
  const mid = r - face / 2;
  const high = r * 0.2;
  for (let i = 0; i < MITER; i++)
    b.in({ rot: [0, 0, (i / MITER) * Math.PI * 2] }, (q) => {
      q.in({ at: [mid, 0, -mid], rot: [0, Math.PI / 4, 0] }, (p) => p.prism(rrect(face * 1.3, (Math.PI * r) / MITER * 0.86), high, s, { bevel: high * 0.4, crease: 100 }));
    });
}
/** A block with a brass bush for a shaft along x that lies `high` above z = 0. */
function bush(b: Builder, x: number, y: number, r: number, high: number, w: number): void {
  block(b, x, y, 0, w, r * 3.4, high + r * 1.5, M.black, 0.7);
  b.cyl(r * 1.35, w + r, M.brass, { at: [x - (w + r) / 2, y, high], rot: LYING, segs: 12, bevel: 0 });
}

async function build(k: Kit): Promise<Rig> {
  const lm = await loadModel();
  const { layers, heads, ff, ctx, dim, vocab } = lm.config;
  // (page.css gives it a slot nearly twice as tall as it is wide on phones; beside the text it can
  // be a little taller than wide as well, and is laid out as usual)
  const small = k.h > k.w * 1.4;

  // ------------------------------------------------------------------ where things go
  // One unit, u, sets every size; page.css uses the same formula for the controls.
  const u = small ? k.w / 358 : Math.min(k.w / 830, k.h / 668);
  const W = k.w;
  const top = k.h / 2;
  const railH = 47 * u;
  /** the side of the belt on which everything else stands */
  const over = small ? -1 : 1;
  const railY = small ? top - 21 * u - railH / 2 : -top + railH / 2 + 2 * u;
  const label = small ? Math.max(10 * u, 9.5) : Math.max(12 * u, 10.4);
  const plate = 12 * u;

  // The rack. A key is `pitch` wide, and `deep` along the console, which is seen at a slant.
  const gap = (small ? 5.4 : 8) * u;
  /** beside the rack of a tall slot runs the main shaft; in a wide one it runs along the column */
  const beside = small ? 21 * u : 0;
  const pitch = small ? (W - beside - 6 * gap) / (N * (heads + 1)) : 9.48 * u;
  const deep = pitch * 1.05;
  const field = N * pitch;
  /** a strip along the lower edge for the labels, where no key leans over them, and a lane along the upper one for the shaft */
  const strip = (small ? 15 : 20) * u;
  const lane = (small ? 8.4 : 10) * u;
  const fields = heads + 1;
  const bandW = fields * field + (fields + 1) * gap;
  const bandH = lane + N * deep + strip;
  const rackX = beside + bandW / 2 - W / 2;
  const fieldX = (h: number) => rackX - bandW / 2 + gap + h * (field + gap);
  /** the lower edge of the keys, and the shaft, from the middle of a console */
  const keysY = strip - bandH / 2;
  const laneY = (bandH - lane) / 2;
  /** how high all shafts lie over the page, and the shaft of a layer over its console */
  const shaftZ = 22 * u;
  const laneZ = 4.4 * u;
  /** a tall slot spreads the consoles out */
  const bandGap = (small ? 8 : 14 + clamp((k.h / u - 668) / 3, 0, 26)) * u;
  const bands: { y: number; z: number; lean: number; sin: number; cos: number; shaft: number }[] = [];
  // (the last layer on top. The first console to be placed is the one at the edge of the slot)
  for (let n = 0, edge = small ? 6 * u - top : top; n < layers; n++) {
    // each leans back as far as it takes to be seen at the same slant from the middle of the window,
    // about its upper edge, so that the shafts of all layers lie at one height
    const lean = PITCH - Math.atan((edge - (over * bandH) / 2) / 1200);
    const sin = Math.sin(lean);
    const cos = Math.cos(lean);
    const y = edge - ((over * bandH) / 2) * cos;
    bands[small ? n : layers - 1 - n] = { y, z: shaftZ + laneY * sin - laneZ * cos, lean, sin, cos, shaft: y + laneY * cos + laneZ * sin };
    edge = y - over * ((bandH / 2) * cos + bandGap);
  }
  const [lowest, highest] = [bands[0]!, bands[layers - 1]!];
  const rackBottom = lowest.y - (bandH / 2) * lowest.cos;

  const wires = 12;
  const wire = 2.9 * u;
  const comb = wires * wire;
  const wireZ = 7 * u;
  const rackR = rackX + bandW / 2;
  const spineX = rackR + 9 * u + comb / 2;

  const colL = small ? -W / 2 : spineX + comb / 2 + 9 * u;
  const colW = W / 2 - colL;
  const colX = colL + colW / 2;
  const colZ = 4 * u;
  const board = 10 * u;
  /** the face of the column */
  const face = colZ + board;
  const rowsShown = small ? 5 : TOP;
  const colTop = small ? railY - railH / 2 - 30 * u : top;
  const colBottom = small ? highest.y + (bandH / 2) * highest.cos + 12 * u : railY + railH / 2 + 28 * u + comb;
  const colH = colTop - colBottom;
  const colHead = (small ? 46 : 54) * u;
  const rowH = (colH - colHead - 7 * u) / rowsShown;
  const rowY = (r: number) => colBottom + 6 * u + rowH * (small ? rowsShown - r - 0.5 : r + 0.5);
  /** the main shaft, and the wheel by which its worm turns a drum (it stands in front of the shaft) */
  const mainX = colL + (small ? 10 : 16) * u;
  const wormR = 5.6 * u;
  const wheelR = 8 * u;
  const drum = Math.min(rowH * 0.66, 27 * u);
  const drumW = (small ? 100 : 80) * u;
  const drumX = mainX + 12 * u + drumW / 2;
  const drumZ = shaftZ + wormR * 0.84 + wheelR;
  /** where a slide starts, and how far it goes for a certainty */
  const barX = drumX + drumW / 2 + 19 * u;
  const numW = 34 * u;
  const barMax = colX + colW / 2 - 21 * u - numW - barX;
  const barZ = face + 6 * u;

  const endX = W / 2 - 18 * u;
  const tileH = 32 * u;
  const tileT = 12 * u;
  const type = 16.5 * u;
  /** the belt: links on two chains that turn back round a wheel at its end; between them there is room to lift a tile */
  const LINK = { pitch: 13 * u, t: 3 * u, from: 8.5 * u, to: 19.5 * u };
  const roll = { x: endX + 5 * u, r: 10 * u, z: 13 * u };
  const railZ = roll.z + roll.r + LINK.t;

  /** how long a key is, how far it stands out at 0, and how much farther at 1 */
  const DEEP = (small ? 36 : 50) * u;
  const LOW = 3 * u;
  const HIGH = (small ? 30 : 42) * u;
  const UNIT = (small ? 18 : 24) * u;

  // ------------------------------------------------------------------ what never moves
  const s = k.still;
  const dir = small ? -1 : 1;
  const headR = field * 0.2;
  /** the pitch line of a head's wheel touches that of its worm */
  const headWorm = headR * 0.19;
  const headX = (h: number) => fieldX(h) + field - headR * 1.12;
  const headY = laneY - headR - headWorm;
  for (let l = 0; l < layers; l++) {
    const { y, z, lean, sin, cos } = bands[l]!;
    // the console's body: a wedge from the page to the back of its plate, the keys' shafts inside
    const back = plate - 1 * u;
    const edge = (d: number): readonly [number, number] => [-(z - d * (bandH / 2) * sin - back * cos), y + d * (bandH / 2) * cos - back * sin];
    const low = y - (bandH / 2) * cos - Math.max(0, (DEEP - LOW) * sin - strip * cos);
    const wedge = [edge(1), edge(-1), [0, low], [0, y + (bandH / 2) * cos - back * sin]] as const;
    s.prism(wedge.map(([a, b]) => [a, b]), bandW - 4 * u, M.ink, { at: [rackX - bandW / 2 + 2 * u, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 0.6 * u, back: true });
    s.in({ at: [0, y, z], rot: [-lean, 0, 0] }, (b) => {
      b.slab(bandW, bandH, plate, M.graphite, { at: [rackX, 0, -plate], r: 4 * u, bevel: 1.2 * u });
      for (let i = 0; i < fields; i++) b.slab(field + 2 * u, N * deep + 2 * u, 0.8 * u, BED, { at: [fieldX(i) + field / 2, keysY + (N * deep) / 2, 0], bevel: 0.3 });
      // the lane of the layer's shaft, its bushes, and the posts of the heads' wheels
      b.slab(bandW - 5 * u, lane - 1.6 * u, 0.6 * u, BED, { at: [rackX, laneY, 0], bevel: 0.2 });
      for (const x of [rackX - bandW / 2 + 5 * u, fieldX(heads) - gap / 2, rackR - 5 * u]) bush(b, x, laneY, 2 * u, laneZ, 5 * u);
      for (let h = 0; h < heads; h++) b.cyl(headR * 0.13, laneZ + 4.4 * u, M.turned, { at: [headX(h), headY, 0], segs: 8, bevel: 0 });
      const ty = -bandH / 2 + strip / 2 - label * 0.36;
      b.label(`Layer ${l + 1}`, label, { at: [fieldX(0), ty, 0], ink: 'light' });
      if (l === 0 && k.slot) b.label(matchMedia('(pointer: coarse)').matches ? copy.tap : copy.point, label, { at: [fieldX(heads) + field, ty, 0], ink: 'light', align: 'right' });
      if (l < layers - 1) return;
      b.label(copy.attention, label, { at: [fieldX(0) + (small ? 48 : 54) * u, ty, 0], ink: 'light', weight: 400 });
      b.label(copy.forward, label, { at: [fieldX(heads), ty, 0], ink: 'light', weight: 400, max: field });
    });
  }

  // the column of candidates
  const right = colX + colW / 2;
  s.slab(colW, colH, board, M.graphite, { at: [colX, colBottom + colH / 2, colZ], r: 5 * u, bevel: 1.2 * u });
  const headLine = colTop - (small ? 14 : 17) * u;
  s.label(copy.comes, label * 1.15, { at: [drumX - drumW / 2, headLine, face], ink: 'light' });
  s.label('next token', label, { at: [drumX - drumW / 2, headLine - 16 * u, face], ink: 'light', weight: 400 });
  s.label('probability', label, { at: [barX, headLine - 16 * u, face], ink: 'light', weight: 400, max: barMax + numW });
  for (const x of [colL + 6 * u, right - 6 * u]) for (const y of [colBottom + 6 * u, colTop - 6 * u]) s.screw(x, y, face, 2.6 * u, M.steel);
  /** where a chance stands on the scale: by its square root, or the runners-up could not be seen */
  const scaleX = (p: number) => barX + Math.sqrt(p) * barMax;
  let free = -1e9;
  for (const p of SCALE.filter((p) => barMax > 220 * u || p === 0.1 || p === 1 || (p === 0.5 && barMax > 100 * u))) {
    const x = scaleX(p);
    if (x - free < 24 * u) continue;
    free = x;
    s.label(`${p * 100}%`, label * 0.92, { at: [x, headLine - (small ? 29 : 32) * u, face], ink: 'light', weight: 500, align: 'center' });
  }
  const mark: Surf = { c: M.inks.light, r: 0.6, m: 0 };
  for (let r = 0; r < rowsShown; r++) {
    const y = rowY(r);
    // the axle of the drum in its two brackets
    s.rod([mainX - 4.5 * u, y, drumZ], [drumX + drumW / 2 + 6 * u, y, drumZ], 2.2 * u, M.rod, { segs: 8 });
    for (const x of [mainX + 8.8 * u, drumX + drumW / 2 + 3.6 * u]) block(s, x, y, face, 3 * u, 9 * u, drumZ - face + 4.5 * u, M.black, 0.6 * u);
    // the spool that lets the band out, the rail its slide runs on, and the scale
    block(s, barX - 5 * u, y, face, 9 * u, 13 * u, 12 * u, M.black, 1 * u);
    block(s, barX + (barMax + 9 * u) / 2, y, face, barMax + 11 * u, 3.4 * u, 3 * u, M.steel, 0.5 * u);
    for (const p of SCALE) s.sheet(1 * u, 4.4 * u, mark, { at: [scaleX(p), y - 10 * u, face + 0.2] });
  }

  // The belt runs off the left edge of the window. Here are its bed, its two side bars, and the wheel
  // at its end (a plain one, so nobody could tell that it turns) with the motor that feeds it.
  const railL = -W / 2 - k.left - 80;
  const railR = roll.x + 6 * u;
  s.slab(railR - railL, railH - 4 * u, 3 * u, M.black, { at: [(railL + railR) / 2, railY, 0], bevel: 0.8 * u });
  for (const d of [-1, 1]) {
    s.slab(railR - railL, 3 * u, roll.z + 5 * u, M.steel, { at: [(railL + railR) / 2, railY + d * (railH / 2 - 1.5 * u), 0], bevel: 0.7 * u });
    s.cyl(4 * u, 2 * u, M.brass, { at: [roll.x, railY + d * (railH / 2 + (d > 0 ? 2 * u : 0)), roll.z], rot: [Math.PI / 2, 0, 0], segs: 16, bevel: 0.4 });
  }
  s.rod([roll.x, railY - railH / 2 + 3 * u, roll.z], [roll.x, railY + railH / 2 - 3 * u, roll.z], 4 * u, M.rod, { segs: 12 });
  s.rod([roll.x, railY - LINK.from + 1 * u, roll.z], [roll.x, railY + LINK.from - 1 * u, roll.z], roll.r, M.rod, { segs: 18 });
  s.in({ at: [roll.x, railY + over * (railH / 2 + 4 * u), roll.z - 9 * u], rot: [0, 0, (-over * Math.PI) / 2], scale: u }, (b) => motor(b, 18, 27, { shaft: 4 }));

  // the sign of the rail stands on its upper edge
  const signW = k.print(copy.sofar, label * 1.05).w * label * 1.05 + 20 * u;
  const signX = (small ? -W / 2 : rackX - bandW / 2) + signW / 2;
  const signZ = 14 * u;
  s.slab(signW, 24 * u, signZ, M.graphite, { at: [signX, railY + railH / 2 + 8 * u, 0], r: 4 * u, bevel: 1.2 * u });
  s.label(copy.sofar, label * 1.05, { at: [signX, railY + railH / 2 + 11 * u - label * 0.38, signZ], ink: 'light', align: 'center' });

  // the reading head over the newest token, and the wires that carry it to every layer
  const readX = endX - 34 * u;
  const readY = railY + over * (railH / 2 + 5 * u);
  const readZ = railZ + tileT + 12 * u;
  s.slab(56 * u, 12 * u, 10 * u, M.white, { at: [readX, readY, readZ - 10 * u], r: 3 * u, bevel: 1.4 * u, back: true });
  for (const d of [-1, 1]) s.box(5 * u, 8 * u, readZ - 8 * u, M.black, { at: [readX + d * 22 * u, readY, readZ / 2 - 4 * u], bevel: 0.7 * u });
  const runY = readY + 13 * u + comb / 2 + 5 * u;
  const topY = top - comb / 2 - 7 * u;
  if (!small) {
    const R = 26 * u;
    for (let i = 0; i < wires; i++) {
      const o = (i - (wires - 1) / 2) * wire;
      const pts: V3[] = [];
      const arc = (cx: number, cy: number, r: number, a0: number, a1: number, z0: number) => {
        for (let q = 0; q <= 8; q++) {
          const a = a0 + ((a1 - a0) * q) / 8;
          pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), mix(z0, wireZ, ramp(0, 1, q / 8))]);
        }
      };
      // up out of the reading head, left under the column, up the side of the rack, into the column
      pts.push([readX + o, readY, readZ - 3 * u]);
      arc(readX - R, runY - R, R + o, 0, Math.PI / 2, readZ - 3 * u);
      arc(spineX + R, runY + R, R - o, -Math.PI / 2, -Math.PI, wireZ);
      arc(spineX + R, topY - R, R - o, Math.PI, Math.PI / 2, wireZ);
      if (colL - spineX > R) pts.push([colL, topY - o, wireZ]);
      s.tube(pts, wire * 0.47, M.plastic(i === 0 ? HUE.red : i % 2 ? 0xd4d6d8 : 0xe9ebec, 0.42), { radial: 5 });
    }
    // every layer clamps onto the same wires: it reads from them and adds to them
    for (const { shaft: y } of bands) {
      s.box(comb + 8 * u, 11 * u, 5 * u, M.ink, { at: [spineX, y, wireZ + 4 * u], bevel: 1 * u });
      for (const d of [-1, 1]) s.screw(spineX + d * (comb / 2 + 0.6 * u), y, wireZ + 6.5 * u, 2 * u, M.steel);
      s.box(9 * u, 6 * u, 4 * u, M.steel, { at: [rackR + 1 * u, y, wireZ + 3 * u], bevel: 0.7 * u });
      // the bush on the column in which the layer's shaft ends
      s.in({ at: [0, 0, face] }, (b) => bush(b, colL + 4.4 * u, y, 2 * u, shaftZ - face, 5 * u));
    }
    s.box(9 * u, comb + 7 * u, face + 3 * u, M.ink, { at: [colL - 3 * u, topY, (face + 3 * u) / 2], bevel: 1.2 * u });
  }

  // ------------------------------------------------------------------ the shafts
  /** the side of a layer's shaft on which the gear stands that drives it: where the next drum is farther away */
  const miterR = 6 * u;
  const sides = bands.map(({ shaft }) => {
    let near = rowY(0);
    for (let r = 0; r < rowsShown; r++) if (Math.abs(rowY(r) - shaft) < Math.abs(near - shaft)) near = rowY(r);
    return near > shaft ? -1 : 1;
  });
  const drumLead = ((wheelR * Math.PI * 2) / DRUM.teeth) * DRUM.starts;
  // from its motor, on the side of the belt, to the gear of the farthest layer
  const feedY = small ? colTop - 9 * u : colBottom + 9 * u;
  const endY = small ? lowest.shaft - (sides[0]! < 0 ? 9 : 6) * u : highest.shaft + (sides[layers - 1]! > 0 ? 9 : 6) * u;
  const [mainLow, mainTop] = [Math.min(feedY, endY), Math.max(feedY, endY)];
  const main = k.part((b) => {
    b.rod([0, mainLow, 0], [0, mainTop, 0], 2.6 * u, M.rod, { segs: 12 });
    for (let r = 0; r < rowsShown; r++) b.in({ at: [0, rowY(r), 0], rot: [-Math.PI / 2, 0, 0] }, (q) => worm(q, wormR, 15 * u, drumLead, DRUM.starts, -Math.PI / 2, M.steel));
    bands.forEach(({ shaft }, l) => b.in({ at: [0, shaft, 0], rot: [(sides[l]! * Math.PI) / 2, 0, 0] }, (q) => miter(q, miterR, 3 * u, M.brass)));
  }, { at: [mainX, 0, shaftZ] });
  // its bearings stand halfway between two drums, away from the layers' shafts
  const seats: number[] = [];
  const seat = (y: number) => {
    if (seats.every((q) => Math.abs(q - y) > 70 * u) && bands.every((q) => Math.abs(q.shaft - y) > 17 * u)) seats.push(y);
  };
  for (let r = 0; r + 1 < rowsShown; r++) seat((rowY(r) + rowY(r + 1)) / 2);
  for (const y of seats) s.in({ at: [mainX, y, face], scale: u }, (b) => pillow(b, 0, 0, 0, 2.6, (shaftZ - face) / u, { along: 'y', deep: 7 }));
  if (small) for (let l = 0; l + 1 < layers; l++) s.in({ at: [mainX, (bands[l]!.shaft + bands[l + 1]!.shaft) / 2, 0], scale: u }, (b) => pillow(b, 0, 0, 0, 2.6, shaftZ / u, { along: 'y', deep: 7 }));
  s.in({ at: [mainX, feedY, shaftZ - 8 * u], rot: [0, 0, (over * Math.PI) / 2], scale: u }, (b) => motor(b, 16, 30));

  // a layer's shaft, from the far end of its console to the gear on the main shaft
  const headLead = ((headR * Math.PI * 2) / HEAD.teeth) * HEAD.starts;
  const shafts = k.copies(layers, (b) => {
    b.rod([small ? rackR - mainX : rackX - bandW / 2 + 2 * u - mainX, 0, 0], [-dir * 2.8 * u, 0, 0], 2 * u, M.rod, { segs: 10 });
    for (let h = 0; h < heads; h++) b.in({ at: [headX(h) - mainX, 0, 0], rot: LYING }, (q) => worm(q, headWorm * 1.2, headR * 0.9, headLead, HEAD.starts, Math.PI, M.steel));
    b.in({ rot: [dir > 0 ? Math.PI / 2 : 0, (dir * Math.PI) / 2, 0] }, (q) => miter(q, miterR, 3 * u, M.brass));
  });
  // the wheel of each head: it moves on by one of the ten rows its field shows
  const wheels = k.copies(layers * heads, (b) => {
    const holes = Array.from({ length: 5 }, (_, i): V2[] => Array.from({ length: 6 }, (__, j): V2 => {
      const a = ((i + 0.5) / 5) * Math.PI * 2;
      const c = (j / 6) * Math.PI * 2;
      return [headR * (0.56 * Math.cos(a) + 0.17 * Math.cos(c)), headR * (0.56 * Math.sin(a) + 0.17 * Math.sin(c))];
    }));
    b.teeth = HEAD.teeth;
    b.prism(cogs(HEAD.teeth, headR), 4 * u, HEAD_STEEL, { at: [0, 0, -2 * u], bevel: 0.6 * u, holes, crease: 100 });
    b.cyl(headR * 0.3, 5.4 * u, M.brass, { at: [0, 0, -2 * u], segs: 12, bevel: 0.6 * u });
  });
  /** Puts a copy on a console: where it stands, and how it is turned about the console's own normal. */
  const mount = (all: Copies, i: number, l: number, x: number, y: number, z: number, spin: number, size = 1): void => {
    const { sin, cos } = bands[l]!;
    const [c, d] = [Math.cos(spin) * size, Math.sin(spin) * size];
    all.at(i, x, y, z);
    all.x.set([c, -d, 0], i * 4);
    all.y.set([cos * d, cos * c, sin], i * 4);
    all.z.set([-sin * d, -sin * c, cos], i * 4);
  };
  /** Everything the main shaft drives, when it has made this many turns. */
  function drive(turns: number): void {
    const a = turns * Math.PI * 2;
    main.rotation.y = -a;
    const shaft = dir * a;
    for (let l = 0; l < layers; l++) {
      const { y, z, lean, sin, cos } = bands[l]!;
      shafts.pose(l, mainX, bands[l]!.shaft, shaftZ, shaft - lean + Math.PI / MITER, 0, 0);
      for (let h = 0; h < heads; h++) mount(wheels, l * heads + h, l, headX(h), y + headY * cos + laneZ * sin, z - headY * sin + laneZ * cos, (shaft * HEAD.starts) / HEAD.teeth);
    }
  }

  // ------------------------------------------------------------------ what moves
  const perHead = (N * (N + 1)) / 2;
  const PINS = layers * heads * perHead;
  const UNITS = layers * ff;
  /** all keys are cut from the same bar; those of the feed-forward units are smaller and stand on a corner */
  const bar = pitch * 0.87;
  const keys = k.copies(PINS + UNITS, (b) => void b.prism(rrect(bar, bar), DEEP, M.white, { at: [0, 0, -DEEP], bevel: 0.1 * pitch, crease: 100 }));
  const pinZ = new Float32Array(PINS).fill(LOW);
  const pinV = new Float32Array(PINS);
  const pinAim = new Float32Array(PINS).fill(LOW);
  const pinTo = new Float32Array(PINS).fill(LOW);
  const pinRed = new Uint8Array(PINS);
  const pinGlow = new Float32Array(PINS);
  const pinAt = (l: number, h: number, r: number, c: number) => (l * heads + h) * perHead + (r * (r + 1)) / 2 + c;
  // the feed-forward units, 12 by 12 in a field of the same size
  const across = Math.ceil(Math.sqrt(ff));
  const step = field / across;
  const unitZ = new Float32Array(UNITS).fill(LOW);
  const unitV = new Float32Array(UNITS);
  const unitAim = new Float32Array(UNITS).fill(LOW);
  const unitTo = new Float32Array(UNITS).fill(LOW);

  /** Where the keys of a console stand at height 0, and which way they move: up its slope and out. */
  const foot = new Float32Array(keys.max * 3);
  const stand = (i: number, l: number, x: number, up: number, spin: number, size: number) => {
    const { y, z, sin, cos } = bands[l]!;
    foot.set([x, y + (keysY + up) * cos, z - (keysY + up) * sin], i * 3);
    mount(keys, i, l, x, 0, 0, spin, size);
  };
  const raise = (i: number, l: number, high: number) => {
    const { sin, cos } = bands[l]!;
    keys.slide(i, foot[i * 3]!, foot[i * 3 + 1]! + high * sin);
    keys.lift(i, foot[i * 3 + 2]! + high * cos);
  };
  /** the key looked at, or the column of keys that belongs to the token looked at on the rail */
  let key = -1;
  let looked = -1;
  /** The color goes with the height. */
  const shadePin = (i: number) => {
    const high = clamp((pinZ[i]! - LOW) / HIGH);
    const [plain, red] = [blend(...KEY, high), i === key ? HUE.red : blend(...NEW, high)];
    keys.tint(i, blend(plain, red, pinGlow[i]!));
  };
  const shadeUnit = (i: number) => keys.tint(PINS + i, blend(KEY[0], KEY[1], clamp((unitZ[i]! - LOW) / UNIT)));
  for (let l = 0; l < layers; l++) {
    for (let h = 0; h < heads; h++) for (let r = 0; r < N; r++) for (let c = 0; c <= r; c++) stand(pinAt(l, h, r, c), l, fieldX(h) + (c + 0.5) * pitch, (N - r - 0.5) * deep, 0, 1);
    for (let n = 0; n < ff; n++) stand(PINS + l * ff + n, l, fieldX(heads) + ((n % across) + 0.5) * step, (across - Math.floor(n / across) - 0.5) * ((N * deep) / across), Math.PI / 4, (step * 0.63) / bar);
  }
  for (let i = 0; i < PINS; i++) {
    raise(i, Math.floor(i / (heads * perHead)), LOW);
    shadePin(i);
  }
  for (let i = 0; i < UNITS; i++) {
    raise(PINS + i, Math.floor(i / ff), LOW);
    shadeUnit(i);
  }

  const drums = k.copies(rowsShown, (b) => {
    b.box(drumW, drum, drum, M.white, { bevel: 1.6 * u });
    for (const d of [-1, 1]) b.box(2.4 * u, drum + 0.8 * u, drum + 0.8 * u, own(M.black), { at: [d * (drumW / 2 - 4 * u), 0, 0], bevel: 0.8 * u });
    b.in({ at: [mainX - drumX - 2.4 * u, 0, 0], rot: [0, Math.PI / 2, 0] }, (q) => {
      q.prism(cogs(DRUM.teeth, wheelR), 4.8 * u, own(M.brass), { bevel: 0.5 * u, crease: 100 });
      q.cyl(3.6 * u, 8 * u, own(M.turned), { segs: 12, bevel: 0.4 * u });
    });
  });
  /** a band of steel, drawn out by the slide at its end */
  const bars = k.copies(rowsShown, (b) => {
    b.box(8 * u, 8 * u, 2.4 * u, M.white, { bevel: 0.6 * u });
    b.box(7 * u, 13 * u, 9 * u, own(M.gray), { at: [5.5 * u, 0, -1.4 * u], bevel: 1 * u });
    b.box(1.2 * u, 13.4 * u, 1 * u, M.white, { at: [5.5 * u, 0, 3.2 * u], bevel: 0 });
  });
  const rows = Array.from({ length: rowsShown }, () => ({ id: -1, next: -1, len: new Spring(0, 0, 32), p: 0 }));
  const share = (p: number) => (p >= 0.01 ? `${Math.round(p * 100)}%` : '<1%');

  /** as many as there is room for on the belt, and some more */
  const TILES = Math.ceil((endX - railL) / (32 * u)) + 4;
  const LIFT = (small ? 11 : 16) * u;
  /** (under each runs a keel between the two chains: that is what lifts it) */
  const caps = k.copies(TILES, (b) => {
    b.slab(20 * u, tileH, tileT, M.white, { r: 3 * u, bevel: 1.8 * u, dish: 0.9 * u, at: [0, 0, -tileT / 2] });
    b.prism(rrect(9 * u, 6 * u), LIFT, own(M.steel), { at: [0, 0, -tileT / 2 - LIFT + 0.5 * u], bevel: 0, crease: 100 });
  });
  /** everything printed on what moves: two faces and a share for each row, and the tiles */
  const inks = k.prints(rowsShown * 3 + TILES);
  const ink = (i: number, light: boolean) => inks.tint(i, light ? M.inks.light : M.inks.dark);
  const tileInk = rowsShown * 3;
  const tiles: (Tile | null)[] = Array.from({ length: TILES }, () => null);
  const away = (i: number) => {
    caps.at(i, 0, 0, -900, 0);
    inks.at(tileInk + i, 0, 0, -900, 0);
  };
  for (let i = 0; i < TILES; i++) away(i);
  /** 1 for a tile that is on the belt */
  const onBelt = new Uint8Array(TILES);
  let made = 0;
  let tapeEnd = 0;
  const tape = new Spring(0, 0, 32);
  /** the links in sight: along the bed, and round the wheel at the end */
  const bend = Math.PI * roll.r + LINK.pitch;
  const LINKS = Math.ceil((roll.x - railL + bend) / LINK.pitch) + 1;
  const links = k.copies(LINKS, (b) => {
    const [mid, high] = [(LINK.from + LINK.to) / 2, LINK.to - LINK.from];
    for (const d of [-1, 1]) {
      b.prism(rrect(LINK.pitch - 1.6 * u, high, 0, 0, d * mid), LINK.t, M.gray, { bevel: 0.7 * u, crease: 100 });
    }
  });
  /** where a hinge is, `s` px from the top of the wheel, and the next one (x and z) */
  const hinge = [0, 0, 0, 0];
  const hingeAt = (j: number, s: number) => {
    const a = Math.max(0, -s / roll.r);
    hinge[j] = roll.x - Math.max(0, s) + roll.r * Math.sin(a);
    hinge[j + 1] = roll.z + roll.r * Math.cos(a);
  };
  /** the belt has run on by `way`: each link reaches from hinge to hinge */
  function feed(way: number): void {
    const all = LINKS * LINK.pitch;
    for (let i = 0; i < LINKS; i++) {
      const s = ((((way + i * LINK.pitch) % all) + all) % all) - bend;
      hingeAt(0, s);
      hingeAt(2, s - LINK.pitch);
      links.pose(i, (hinge[0]! + hinge[2]!) / 2, railY, (hinge[1]! + hinge[3]!) / 2, 0, Math.atan2(hinge[1]! - hinge[3]!, hinge[2]! - hinge[0]!), 0);
    }
  }

  const pieces = lm.pieces.map((p) => p.trim() || p);
  const printOf = (id: number, px: number): Print => k.print(id === lm.config.end ? 'end' : (pieces[id] ?? ''), px, 600);

  // ------------------------------------------------------------------ the writing
  const past = new Float32Array(ctx * layers * heads * ctx);
  let view: StepView | null = null;
  let pos = -1;
  let top12 = new Int32Array(TOP);
  /** the turn the main shaft is in, 0 to 1; how many it has made; and whether the drums are out of date */
  let turn = 1;
  let turns = 0;
  let stale = false;
  let probs = new Float32Array(1);
  const odds = new Float32Array(TOP);
  const due = new Float32Array(layers * N).fill(1e9);
  let queue: number[] = [];
  let mode: 'read' | 'write' | 'rest' = 'read';
  let clock = 0;
  let heat = 0;
  let written = 0;
  /** the token on its way to the belt, and when it lands */
  let pending = -1;
  /** the main shaft was pressed: the next piece comes as soon as this one is read */
  let hurry = false;
  let landAt = 0;
  let paused = false;
  /** when the newest token was read, and the one a visitor has picked to come next */
  let readAt = -9;
  let wanted = -1;
  /** the candidate looked at */
  let row = -1;
  /** how much the token in question draws on each token of the text: the mean of all heads, or one head's share */
  const drawn = new Float32Array(ctx);
  let mostDrawn = 1;
  let eye: Eye = { x: 0, y: 0, z: 1215 / k.scale };
  /** where the pointer was, and for how long it still counts as looking */
  const gaze = { x: 0, y: 0, left: 0, tap: false };
  /** the token at each place in the text */
  const ids = new Int16Array(ctx);
  /**
   * Nothing moves by itself, because of less motion or its own Pause key. With less motion the
   * finished definition is up, and after Pause it stays at the token it had reached.
   */
  let calm = false;
  let still = false;
  let settled = false;
  let held = false;

  function begin(which: number): void {
    subject = ((which % concepts.length) + concepts.length) % concepts.length;
    lm.reset();
    pos = -1;
    // (the tiles of the last definition no longer belong to a place in the text)
    for (const t of tiles) if (t) t.pos = -1;
    pending = -1;
    written = 0;
    queue = lm.encode(concepts[subject]!.term);
    mode = 'read';
    clock = 0;
  }

  /** The model reads one token, and every key gets a new place to be. */
  function read(id: number, t: number): void {
    view = lm.feed(id);
    pos = view.pos;
    ids[pos] = id;
    past.set(view.attn, pos * layers * heads * ctx);
    probs = view.probs as Float32Array<ArrayBuffer>;
    top12 = view.top as Int32Array<ArrayBuffer>;
    readAt = t;
    // layer after layer, and in each layer from the newest row up
    for (let l = 0; l < layers; l++) for (let r = 0; r < N; r++) due[l * N + r] = t + l * WAVE.layer + (N - 1 - r) * WAVE.row;
    relate();
  }
  /** Which tokens the newest one draws on, or the one that is looked at. */
  function relate(): void {
    const of = looked >= 0 ? placeOf(looked) : key >= 0 ? placeOf(cellOf(key)[0]) : pos;
    drawn.fill(0);
    mostDrawn = 1e-6;
    if (of < 0) return;
    const one = key >= 0 ? Math.floor(key / perHead) : -1;
    for (let p = 0; p <= of; p++) {
      const at = of * layers * heads;
      if (one >= 0) drawn[p] = past[(at + one) * ctx + p]!;
      else for (let n = 0; n < layers * heads; n++) drawn[p]! += past[(at + n) * ctx + p]! / (layers * heads);
      if (p < of) mostDrawn = Math.max(mostDrawn, drawn[p]!);
    }
  }
  function setRow(l: number, r: number): void {
    const q = pos - (N - 1) + r;
    for (let h = 0; h < heads; h++) {
      const a = q >= 0 ? (q * layers * heads + l * heads + h) * ctx : -1;
      for (let c = 0; c <= r; c++) {
        const key = pos - (N - 1) + c;
        const v = a >= 0 && key >= 0 ? past[a + key]! : 0;
        pinTo[pinAt(l, h, r, c)] = LOW + HIGH * Math.sqrt(v);
      }
    }
    if (r === N - 1 && view) for (let n = 0; n < ff; n++) unitTo[l * ff + n] = LOW + UNIT * clamp(view.mlp[l * ff + n]!, 0, 1.3);
  }
  /** The chance each of the likeliest tokens has of being drawn at the temperature that is set. */
  function weigh(): void {
    let sum = 0;
    for (let r = 0; r < TOP; r++) sum += odds[r] = Math.pow(Math.max(1e-9, probs[top12[r]!]!), 1 / Math.max(heat, 0.05));
    // (at 0 nothing is drawn: the likeliest is taken, and the model's own numbers are shown)
    for (let r = 0; r < TOP; r++) odds[r] = heat < 0.05 ? probs[top12[r]!]! : odds[r]! / sum;
  }
  function setBars(): void {
    weigh();
    rows.forEach((row, r) => {
      row.p = odds[r]!;
      row.len.to = Math.sqrt(row.p) * barMax;
    });
  }

  function choose(): number {
    if (heat < 0.05) return top12[0]!;
    weigh();
    let x = Math.random();
    for (let r = 0; r < TOP; r++) if ((x -= odds[r]!) <= 0) return top12[r]!;
    return top12[0]!;
  }

  /**
   * Puts a token on the belt. It comes `from` its drum, or up through the belt if it was given.
   * Says how many seconds that takes.
   */
  function lay(id: number, kind: Tile['kind'], first: boolean, from: V3 | null): number {
    const print = printOf(id, type);
    const w = Math.max(18 * u, print.w * type + 15 * u);
    const apart = (lm.pieces[id] ?? '').startsWith(' ') || kind === 'end';
    tapeEnd += (first ? 26 * u : apart ? 7 * u : 1.6 * u) + w;
    const i = made++ % TILES;
    const fly = from ? Math.max(FLY, Math.hypot(from[0] - endX, from[1] - railY) / SPEED) : FLY;
    tiles[i] = { kind, c: tapeEnd - w / 2, w, print, age: 0, fly, glow: kind === 'word' ? 1 : 0, up: 0, part: new Spring(0, 0, 60), from, pos: kind === 'end' ? -1 : pos + 1 };
    caps.stretch(i, w - 20 * u);
    inks.at(tileInk + i, 0, 0, -900, 0);
    return fly;
  }

  function advance(t: number): void {
    if (mode === 'read') {
      const id = queue.shift();
      if (id === undefined) {
        mode = 'write';
        clock = PACE.think - PACE.read + FLY;
        return;
      }
      landAt = t + lay(id, 'term', pos < 0, null);
      pending = id;
      clock = PACE.read;
    } else if (mode === 'write') {
      const id = wanted >= 0 ? wanted : choose();
      wanted = -1;
      const r = Math.max(0, top12.indexOf(id));
      const from: V3 = [drumX, rowY(Math.min(r, rowsShown - 1)), drumZ + drum * 0.6];
      if (id === lm.config.end || pos >= ctx - 2) {
        lay(lm.config.end, 'end', false, from);
        mode = 'rest';
        clock = PACE.rest;
        return;
      }
      const fly = lay(id, 'word', written === 0, from);
      landAt = t + fly;
      written++;
      pending = id;
      clock = fly + PACE.think;
    } else begin(subject + STRIDE);
  }
  /** Runs ahead without showing it: a page never opens on an idle machine. */
  function skip(words: number, t: number): void {
    // (a token on its way to the belt arrives first)
    if (pending >= 0) read(pending, t);
    pending = -1;
    for (let guard = 0; guard < 300 && mode !== 'rest' && written < words; guard++) {
      advance(t);
      if (pending >= 0) read(pending, t);
      pending = -1;
    }
    for (const x of tiles) if (x) x.age = 9;
    stale = true;
  }

  // ------------------------------------------------------------------ drawing it
  function showTiles(dt: number, all: boolean): void {
    tape.to = tapeEnd;
    if (all) tape.set(tapeEnd);
    else tape.step(dt);
    feed(tape.x);
    const left = -W / 2 - k.left - 60;
    for (let j = Math.max(0, made - TILES); j < made; j++) {
      const i = j % TILES;
      const t = tiles[i]!;
      t.age = all ? 9 : t.age + dt;
      let x = endX + t.c - tape.x;
      let y = railY;
      let z = railZ + tileT / 2;
      if (x < left) {
        if (onBelt[i]) away(i);
        onBelt[i] = 0;
        continue;
      }
      onBelt[i] = 1;
      const a = clamp(t.age / t.fly);
      if (a < 1) {
        // off its drum, across to its place over the belt, and down onto it
        if (t.from) {
          x = mix(t.from[0], x, ramp(0, 0.86, a));
          y = mix(t.from[1], railY, ramp(0.04, 0.9, a));
          z = mix(t.from[2] + 16 * u * ramp(0, 0.4, a), z, ramp(0.36, 1, a));
        } else z = mix(-tileT, z, ramp(0, 1, a));
      }
      const lit = t.pos >= 0 && isLit(t.pos);
      t.up = all ? Number(lit) : ease(t.up, Number(lit), 9, dt);
      // the more it matters to the token in question, the higher it stands
      t.part.to = t.pos >= 0 && !lit ? Math.min(1, drawn[t.pos]! / mostDrawn) ** 1.5 : 0;
      if (all) t.part.set(t.part.to);
      else t.part.step(dt);
      z += Math.min(LIFT, 6 * u * ramp(0, 1, t.up) + LIFT * t.part.x);
      caps.at(i, x, y, z);
      // a tile is red while it is the newest one or looked at
      const red = lit || (t.kind === 'word' && key < 0 && looked < 0 && j === made - 1) ? 1 : 0;
      t.glow = all ? red : ease(t.glow, red, FOLLOW.color, dt);
      caps.tint(i, blend(t.kind === 'term' ? HUE.graphite : t.kind === 'end' ? HUE.gray : HUE.white, HUE.red, Math.max(t.glow, 0.42 * t.part.x)));
      inks.print(tileInk + i, t.print, type, x, y, z + tileT / 2 + 0.3);
      ink(tileInk + i, t.kind !== 'word' || t.glow > 0.5);
    }
  }

  /** One turn of the main shaft: every drum rolls over to the next word, and the slides set off with it. */
  function showRows(f: Frame, all: boolean): void {
    if (stale && (all || (turn >= 1 && f.t >= readAt + TURN.wait))) {
      stale = false;
      turn = 0;
      rows.forEach((row, r) => ([row.id, row.next] = [row.next, top12[r]!]));
      setBars();
    }
    if (turn < 1) {
      turn = all ? 1 : Math.min(1, turn + f.dt / TURN.time);
      if (turn >= 1) {
        // (the wheels are back where they were after 80 turns)
        turns = (turns + 1) % 80;
        for (const row of rows) row.id = row.next;
      }
    }
    const part = turn < 1 ? ramp(0, 1, turn) : 0;
    drive(turns + part);
    const a = (part * Math.PI) / 2;
    const px = Math.min(15 * u, drum * 0.56);
    rows.forEach((row, r) => {
      const y = rowY(r);
      const hot = r === 0;
      drums.pose(r, drumX, y, drumZ, a, 0, 0).tint(r, HUE.red, hot ? 1 : 0);
      const put = (at: number, id: number, turned: number) => {
        if (id < 0) return void inks.at(at, 0, 0, -900, 0);
        const p = printOf(id, px);
        inks.printFace(at, p, Math.min(px, (drumW - 16 * u) / p.w), drumX, y, drumZ, turned, drum / 2 + 0.3);
        ink(at, hot);
      };
      put(r * 3, row.id, a);
      put(r * 3 + 1, turn < 1 ? row.next : -1, a - Math.PI / 2);
      const w = all ? row.len.set(row.len.to).x : Math.max(0, row.len.step(f.dt));
      bars.at(r, barX + w / 2 - 4 * u, y, barZ).stretch(r, w).tint(r, HUE.red, hot ? 1 : 0);
      // (the number counts along with its slide)
      const p = k.print(share(Math.abs(w - row.len.to) < 0.4 * u ? row.p : (w / barMax) ** 2), label, 600);
      inks.print(r * 3 + 2, p, label, right - 12 * u - (p.w * label) / 2, y, face + 0.5);
      ink(r * 3 + 2, true);
    });
  }

  function showKeys(f: Frame, all: boolean): void {
    for (let l = 0; l < layers; l++)
      for (let r = 0; r < N; r++) {
        const j = l * N + r;
        if (due[j]! > 1e8 || (!all && f.t < due[j]!)) continue;
        due[j] = 1e9;
        setRow(l, r);
      }
    const fade = all ? 1 : 1 - Math.exp(-FOLLOW.color * 2 * f.dt);
    for (let i = 0; i < pinZ.length; i++) {
      const d = pinRed[i]! - pinGlow[i]!;
      const moved = follow(pinTo, pinAim, pinV, pinZ, i, FOLLOW.key, f.dt, all);
      if (!moved && Math.abs(d) < 0.004) continue;
      pinGlow[i] = Math.abs(d) < 0.004 ? pinRed[i]! : pinGlow[i]! + d * fade;
      if (moved) raise(i, Math.floor(i / (heads * perHead)), pinZ[i]!);
      shadePin(i);
    }
    for (let i = 0; i < unitZ.length; i++) {
      if (!follow(unitTo, unitAim, unitV, unitZ, i, FOLLOW.unit, f.dt, all)) continue;
      raise(PINS + i, Math.floor(i / ff), unitZ[i]!);
      shadeUnit(i);
    }
  }
  /** What a Spring does, for a great many things at once. False: this one is there already. */
  function follow(to: Float32Array, aim: Float32Array, v: Float32Array, at: Float32Array, i: number, w: number, dt: number, all: boolean): boolean {
    if (all) {
      aim[i] = at[i] = to[i]!;
      v[i] = 0;
      return true;
    }
    if (Math.abs(to[i]! - at[i]!) < 0.02 && Math.abs(v[i]!) < 0.05 && Math.abs(to[i]! - aim[i]!) < 0.02) return false;
    const h = dt / 2;
    for (let q = 0; q < 2; q++) {
      aim[i]! += (to[i]! - aim[i]!) * (1 - Math.exp(-w * h));
      v[i]! += (w * w * (aim[i]! - at[i]!) - 2 * w * v[i]!) * h;
      at[i]! += v[i]! * h;
    }
    return true;
  }

  /** The newest row is red, or whatever is looked at. */
  function paint(): void {
    for (let l = 0; l < layers; l++)
      for (let h = 0; h < heads; h++)
        for (let r = 0; r < N; r++)
          for (let c = 0; c <= r; c++) {
            pinRed[pinAt(l, h, r, c)] = (key >= 0 ? pinAt(l, h, r, c) === key : looked >= 0 ? c === looked : r === N - 1) ? 1 : 0;
          }
  }
  /** The row and the column a key stands in, counted from the oldest token shown. */
  const cellOf = (i: number): readonly [number, number] => {
    const n = i % perHead;
    const r = Math.floor((Math.sqrt(8 * n + 1) - 1) / 2);
    return [r, n - (r * (r + 1)) / 2];
  };
  const placeOf = (shown: number) => pos - (N - 1) + shown;
  function isLit(p: number): boolean {
    if (key < 0) return looked >= 0 && p === placeOf(looked);
    const [r, c] = cellOf(key);
    return p === placeOf(r) || p === placeOf(c);
  }

  /** The candidate at a point of the page, or -1. */
  function rowAt(px: number, py: number): number {
    const q = pointAt(px, py, drumZ, eye);
    if (q.x < drumX - drumW / 2 - 6 * u || q.x > colX + colW / 2) return -1;
    const r = Math.floor((over * (q.y - rowY(0))) / rowH + 0.5);
    return r >= 0 && r < rowsShown ? r : -1;
  }
  /** The key seen at a point of the page. Keys in front hide the ones behind them. */
  function keyAt(px: number, py: number, eye: Eye): number {
    if (px < rackX - bandW / 2 - 20 * u || px > fieldX(heads) + 20 * u || py < rackBottom - 30 * u) return -1;
    for (let l = 0; l < layers; l++) {
      const { sin, cos } = bands[l]!;
      for (let r = N - 1; r >= 0; r--) {
        for (let n = 0; n < heads * (r + 1); n++) {
          const i = pinAt(l, Math.floor(n / (r + 1)), r, n % (r + 1));
          const y = foot[i * 3 + 1]!;
          const z = foot[i * 3 + 2]!;
          // from its foot to its head, where they are seen on the page
          const near = z / (eye.z - z);
          const top = y + pinZ[i]! * sin;
          const far = (z + pinZ[i]! * cos) / (eye.z - z - pinZ[i]! * cos);
          const y0 = y + (y - eye.y) * near;
          const y1 = top + (top - eye.y) * far;
          const half = (deep / 2) * cos;
          if (py < Math.min(y0, y1) - half || py > Math.max(y0, y1) + half) continue;
          const x = foot[i * 3]!;
          const along = Math.abs(y1 - y0) < 0.01 ? 1 : clamp((py - y0) / (y1 - y0));
          if (Math.abs(x + (x - eye.x) * mix(near, far, along) - px) < pitch / 2) return i;
        }
      }
    }
    return -1;
  }
  /** What the pointer rests on, until it has rested there for a while. */
  function look(f: Frame): void {
    const p = f.pointer;
    if (p.over && (p.x !== gaze.x || p.y !== gaze.y)) Object.assign(gaze, { x: p.x, y: p.y, left: LOOK, tap: false });
    else if (!still) gaze.left -= f.dt;
    let k_ = -1;
    let c = -1;
    row = -1;
    if ((p.over || gaze.tap) && gaze.left > 0) {
      row = rowAt(gaze.x, gaze.y);
      k_ = keyAt(gaze.x, gaze.y, f.eye);
      if (k_ >= 0 && placeOf(cellOf(k_)[1]) < 0) k_ = -1;
      if (Math.abs(gaze.y - railY) < railH / 2 && gaze.x < endX)
        for (let j = Math.max(0, made - TILES); j < made; j++) {
          const t = tiles[j % TILES]!;
          if (Math.abs(endX + t.c - tape.x - gaze.x) < t.w / 2 && t.pos >= 0) c = t.pos - placeOf(0);
        }
    }
    if (c < 0 || c >= N) c = -1;
    if (c === looked && k_ === key) return;
    // (it may stay red, and be a little less so)
    if (key >= 0) pinGlow[key]! *= 0.98;
    looked = c;
    key = k_;
    paint();
    relate();
  }

  // ------------------------------------------------------------------ what its parts say
  const word = (id: number): string => `“${id === lm.config.end ? 'end' : pieces[id]!}”`;
  const percent = (p: number): string => (p >= 0.01 ? `${Math.round(p * 100)}%` : 'less than 1%');
  const fill = (text: string, values: Record<string, string | number>): string => text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
  const tells = copy.tells;
  if (!small) {
    k.tell({ x: spineX, y: (runY + top) / 2, z: wireZ + wire, w: comb, h: top - runY, ...tells.wires, exact: fill(tells.wires.exact, { dim }) });
    k.tell({
      x: roll.x, y: railY + railH / 2 + 20 * u, z: roll.z + 9 * u, w: 18 * u, h: 30 * u, name: 'The feed motor',
      plain: 'It moves the text to the left by exactly the width of the newest piece.', exact: 'One piece is one token: a word, or a part of one.',
    });
  }
  k.tell({ x: readX, y: readY, z: readZ, w: 56 * u, h: 12 * u, ...tells.reader });
  k.tell({
    x: mainX, y: (mainTop + mainLow) / 2 - over * 14 * u, z: shaftZ, w: 14 * u, h: mainTop - mainLow + 32 * u, name: 'The main shaft',
    plain: 'One turn for each new piece of text. It drives the four layers and all the drums.', exact: `Worms, ${DRUM.starts} starts on ${DRUM.teeth} teeth: a quarter turn for each drum.`,
  });
  k.tell({
    x: barX + barMax / 2, y: colBottom + (colH - colHead) / 2, z: barZ, w: barMax, h: colH - colHead - 10 * u, name: 'The slides',
    plain: 'The farther a slide is out, the likelier it is that its piece of text comes next.', exact: 'The scale is a square root, so that small chances can be seen.',
  });
  k.tell({ x: colX, y: colTop - colHead / 2, z: face, w: colW - 6 * u, h: colHead - 4 * u, ...tells.next, exact: fill(tells.next.exact, { vocab, top: TOP }) });
  for (let l = 0; l < layers; l++) {
    const { y, z, sin, cos } = bands[l]!;
    const up = keysY + (N * deep) / 2;
    const place = (i: number) => ({ x: fieldX(i) + field / 2, y: y + up * cos, z: z - up * sin + LOW, w: field, h: N * deep * cos });
    for (let h = 0; h < heads; h++) {
      const mine = () => key >= 0 && Math.floor(key / perHead) === l * heads + h;
      const region: Region = {
        ...place(h),
        name: '',
        plain: () => (mine() ? fill(tells.key.plain, { share: percent(past[(placeOf(cellOf(key)[0]) * layers * heads + l * heads + h) * ctx + placeOf(cellOf(key)[1])]!) }) : tells.head.plain),
        exact: () => {
          if (mine()) return fill(tells.key.exact, { layer: l + 1, head: h + 1 });
          let best = 0;
          const at = (pos * layers * heads + l * heads + h) * ctx;
          for (let p = 0; p <= pos; p++) if (past[at + p]! > past[at + best]!) best = p;
          return pos < 0 ? '' : fill(best === pos ? tells.head.own : tells.head.exact, { newest: word(ids[pos]!), other: word(ids[best]!), share: percent(past[at + best]!) });
        },
      };
      Object.defineProperty(region, 'name', {
        get: () => (mine() ? fill(cellOf(key)[0] === cellOf(key)[1] ? tells.key.own : tells.key.name, { one: word(ids[placeOf(cellOf(key)[0])]!), other: word(ids[placeOf(cellOf(key)[1])]!) }) : fill(tells.head.name, { layer: l + 1, head: h + 1 })),
      });
      k.tell(region);
    }
    k.tell({ ...place(heads), name: fill(tells.units.name, { layer: l + 1 }), plain: tells.units.plain, exact: fill(tells.units.exact, { ff }) });
  }
  /** a candidate, and a token on the rail: there are many of them, so one description moves along */
  const candidate: Region = { x: drumX, y: 0, z: drumZ + drum / 2, w: drumW, h: drum, name: '', plain: '' };
  const token: Region = { x: 0, y: railY, z: 0, w: 0, h: tileH, name: '', plain: '' };
  k.at = (px, py, from) => {
    eye = from;
    const r = rowAt(px, py);
    if (r >= 0) {
      const id = rows[r]!.next;
      candidate.y = rowY(r);
      candidate.name = word(id);
      candidate.plain = fill(mode === 'write' && !calm ? tells.candidate.plain : tells.candidate.only, { share: percent(odds[r]!) });
      candidate.exact = fill(heat < 0.05 ? tells.candidate.exact : tells.candidate.drawn, { rank: r + 1, vocab, top: TOP, heat: heat.toFixed(2).replace(/\.?0+$/, '') });
      return candidate;
    }
    const q = pointAt(px, py, railZ + tileT, from);
    if (Math.abs(q.y - railY) > railH / 2 || q.x > endX) return null;
    for (let j = Math.max(0, made - TILES); j < made; j++) {
      const t = tiles[j % TILES]!;
      const x = endX + t.c - tape.x;
      if (Math.abs(x - q.x) > t.w / 2 || t.pos < 0) continue;
      Object.assign(token, { x, z: caps.z[(j % TILES) * 4 + 3]! + tileT / 2, w: t.w });
      token.name = word(ids[t.pos]!);
      token.plain = t.pos === pos ? tells.token.newest : t.kind === 'term' ? tells.token.given : tells.token.own;
      token.exact = fill(tells.token.exact, { place: t.pos + 1 });
      return token;
    }
    return null;
  };

  // ------------------------------------------------------------------ what is said meanwhile
  let saidAt = -9;
  let topic = 0;
  function talk(t: number): void {
    if (calm) return k.say('A finished definition, written one piece at a time.');
    if (t - saidAt < LINE || pos < 0) return;
    saidAt = t;
    if (mode === 'rest') return k.say('The definition is finished. The next term follows.');
    if (mode === 'read') return k.say('The model reads the term it has to define.');
    const newest = word(ids[pos]!);
    topic = (topic + 1) % 3;
    if (topic === 1) return k.say(`The four layers read ${newest} and look back from there.`);
    if (topic === 2) {
      let best = 0;
      for (let p = 0; p < pos; p++) if (drawn[p]! > drawn[best]!) best = p;
      if (key < 0 && looked < 0) return k.say(`${newest} draws most on ${word(ids[best]!)}, which stands up on the belt.`);
    }
    k.say(`After ${newest}, the likeliest next piece is ${word(top12[0]!)}, with ${percent(odds[0]!)}.`);
  }

  // ------------------------------------------------------------------ its controls
  const panel = k.slot?.querySelector<HTMLElement>('[data-panel]');
  const off = new AbortController();
  if (panel) {
    panel.hidden = false;
    const on = (sel: string, type_: string, fn: (el: HTMLElement) => void) => {
      const el = panel.querySelector<HTMLElement>(sel)!;
      el.addEventListener(type_, () => (fn(el), k.wake()), { signal: off.signal });
      return el;
    };
    const stop = on('[data-model-pause]', 'click', (el) => {
      paused = held = !paused;
      settled = false;
      // (told to go on, it goes on at once, also at the end of a definition)
      if (!paused) clock = Math.min(clock, 0.3);
      el.textContent = paused ? copy.resume : copy.pause;
    });
    // (a new size builds it again, and it stays the way it was left)
    paused = stop.textContent === copy.resume;
    const status = panel.querySelector<HTMLElement>('[data-model-status]')!;
    on('[data-model-next]', 'click', () => {
      begin(subject + STRIDE);
      settled = held = false;
      status.textContent = copy.now.replace('{term}', concepts[subject]!.term);
    });
    const out = panel.querySelector<HTMLOutputElement>('[data-model-heat-value]')!;
    const slide = on('[data-model-heat]', 'input', (el) => {
      heat = Number((el as HTMLInputElement).value);
      out.textContent = heat.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
      if (!stale) setBars();
      if (!calm) return;
      begin(subject);
      settled = held = false;
    }) as HTMLInputElement;
    heat = Number(slide.value);
  }

  paint();
  begin(subject);
  skip(HEAD_START, 0);
  // (the next word sets off while the machine still rises from the page)
  clock = 0.15;
  let first = true;

  return {
    update(f) {
      calm = f.calm;
      still = calm || paused;
      if (!still) settled = false;
      else if (!settled) {
        settled = true;
        skip(held ? 0 : 1e9, f.t);
      }
      // the first picture shows it at work, not setting itself up
      const all = still || first;
      first = false;
      if (!still) {
        clock -= f.dt;
        if (pending >= 0 && f.t >= landAt) {
          read(pending, f.t);
          stale = true;
          pending = -1;
        }
        if (hurry && pending < 0) {
          clock = Math.min(clock, 0.3);
          hurry = false;
        }
        if (clock <= 0 && pending < 0 && key < 0 && looked < 0 && (row < 0 || wanted >= 0 || mode !== 'write')) advance(f.t);
      }
      eye = f.eye;
      look(f);
      showTiles(f.dt, all);
      showRows(f, all);
      showKeys(f, all);
      talk(f.t);
      return !still;
    },
    press(x, y) {
      Object.assign(gaze, { x, y, left: LOOK, tap: true });
      const r = rowAt(x, y);
      if (mode !== 'write' || still) return;
      // (a press on the main shaft asks for the next piece at once)
      if (Math.abs(pointAt(x, y, shaftZ, eye).x - mainX) < 9 * u && y < mainTop && y > mainLow - 20 * u) return void (hurry = true);
      if (r < 0 || pending >= 0) return;
      wanted = rows[r]!.next;
      clock = Math.min(clock, 0.1);
    },
    dispose() {
      off.abort();
      if (panel) panel.hidden = true;
    },
  };
}

export default { pace: 1.9, build } satisfies RigModule;
