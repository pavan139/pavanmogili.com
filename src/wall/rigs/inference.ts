/**
 * Inference: speculative decoding, done by a press.
 *
 * The small model is a table that counts which token follows which. Its light carriage sets four
 * drafted tokens into the nests of the press, one after the other. The larger model is the
 * transformer of the first screen (src/lm). It checks all four in one stroke: its own first
 * choices come down in the windows of the platen, each on top of the draft it is compared with.
 * Drafts that agree drop onto the tape. The first one that does not is tipped out with whatever
 * was drafted after it, and the larger model's own token, in red, falls into its place.
 *
 * Both models are at work here. The pairs are counted in the browser from the definitions the
 * transformer was trained on, and the next step is worked out while the last one is played.
 */
import { concepts } from '../../content';
import { SiteLm } from '../../lm/model';
import { circle, rrect, slot, soften, type V2, type V3 } from '../build';
import type { Print } from '../labels';
import { clamp, ease, mix, ramp, SIZE, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M, type Surf } from '../surf';
import { loadModel } from './model';

/** tokens drafted before each check */
const DRAFTS = 4;

/** Seconds. The carriage: to the first nest, from nest to nest, setting a tile down, and back. */
const GO = 0.55;
const NEXT = 0.44;
const SET = 0.17;
const BACK = 0.6;
/** the platen: down, resting on the tiles, up */
const DOWN = 0.95;
const HOLD = 0.95;
const UP = 1.1;
/** tiles tipping out, tiles falling, the extra token after four good drafts, and the pause */
const TIP = 0.55;
const FALL = 0.75;
const EXTRA = 1.35;
const REST = 2.6;

// ---------------------------------------------------------------------------------------
// The two models
// ---------------------------------------------------------------------------------------

/** What one stroke of the press settles. */
interface Step {
  /** the tokens of a term, when a new text begins with this step */
  term: number[] | null;
  drafted: number[];
  /** how many drafts, from the first on, are what the larger model would have written */
  accepted: number;
  /** the larger model's own token after those, or null once the text has ended */
  own: number | null;
}

/** The small model: for every token, how often each other token came right after it. */
class Pairs {
  private readonly after = new Map<number, Map<number, number>>();
  /** how many different pairs were seen */
  size = 0;

  read(text: readonly number[]): void {
    for (let i = 1; i < text.length; i++) {
      const row = this.after.get(text[i - 1]!) ?? new Map<number, number>();
      if (!row.has(text[i]!)) this.size++;
      row.set(text[i]!, (row.get(text[i]!) ?? 0) + 1);
      this.after.set(text[i - 1]!, row);
    }
  }
  /** The token that followed this one most often. Nothing follows the end of a text. */
  next(id: number): number | undefined {
    let best: number | undefined;
    let most = 0;
    for (const [other, count] of this.after.get(id) ?? [])
      if (count > most) {
        best = other;
        most = count;
      }
    return best;
  }
}

/**
 * Writes one definition after the other. It hands over a step when one is settled, and null
 * each time the transformer has read a token: that takes it up to a few milliseconds, so the
 * caller can stop there and go on in the next frame.
 *
 * The engine reads one token at a time, so the check ends at the first draft that differs. What
 * comes after it would be thrown away, and this way the model has read the accepted text only.
 */
function* decode(lm: SiteLm, pairs: Pairs): Generator<Step | null, never> {
  const { end, ctx } = lm.config;
  for (let n = 0; ; n = (n + 1) % concepts.length) {
    const term = lm.encode(concepts[n]!.term);
    lm.reset();
    let last = end;
    let choice = end;
    let count = 0;
    const read = (id: number): void => {
      last = id;
      count++;
      if (id !== end) choice = lm.feed(id).top[0]!;
    };
    for (const id of term) {
      read(id);
      yield null;
    }
    for (let first = true; last !== end && count + DRAFTS < ctx; first = false) {
      const drafted: number[] = [];
      for (let id = pairs.next(last); id !== undefined && drafted.length < DRAFTS; id = pairs.next(id)) drafted.push(id);
      let accepted = 0;
      while (accepted < drafted.length && last !== end && drafted[accepted] === choice) {
        read(choice);
        accepted++;
        yield null;
      }
      const own = last === end ? null : choice;
      yield { term: first ? term : null, drafted, accepted, own };
      if (own !== null) {
        read(own);
        yield null;
      }
    }
  }
}

/** The first screen is always in the middle of a text. This is its model with a memory of its own. */
const copyOf = (lm: SiteLm): SiteLm => Object.assign(Object.create(SiteLm.prototype) as SiteLm, structuredClone(lm));

/** Lets the page draw a frame. */
const breathe = () => new Promise<void>((done) => setTimeout(done));

// ---------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------

/** the platen: ground steel, darker than the polished parts, so that the white tiles stand out */
const GROUND: Surf = { ...M.steel, c: HUE.gray, r: 0.36 };

/** turned so that a solid standing on the page stands on the floor instead, its back to the page */
const UPRIGHT: V3 = [-Math.PI / 2, 0, 0];

/** A connecting rod hanging from 0, 0: two eyes of radius r1 and r2, and a shank between them. */
function link(length: number, r1: number, r2: number, w1: number, w2: number): V2[] {
  const out: V2[] = [];
  const eye = (y: number, r: number, from: number, to: number) => {
    for (let i = 0; i <= 14; i++) {
      const a = mix(from, to, i / 14);
      out.push([r * Math.cos(a), y + r * Math.sin(a)]);
    }
  };
  const a1 = Math.asin(w1 / r1);
  const a2 = Math.asin(w2 / r2);
  eye(0, r1, -Math.PI / 2 + a1, Math.PI * 1.5 - a1);
  eye(-length, r2, Math.PI / 2 + a2, Math.PI * 2.5 - a2);
  return out;
}

/** A rail with teeth along its lower edge, one at every multiple of `step`. Its root is at y = 0. */
function rack(from: number, to: number, h: number, step: number): V2[] {
  const out: V2[] = [[to, h], [from, h], [from, 0]];
  const deep = (step / Math.PI) * 1.9;
  for (let i = Math.ceil(from / step + 0.5); i < to / step - 0.5; i++) out.push([(i - 0.36) * step, 0], [(i - 0.13) * step, -deep], [(i + 0.13) * step, -deep], [(i + 0.36) * step, 0]);
  out.push([to, 0]);
  return out;
}

// ---------------------------------------------------------------------------------------
// The press
// ---------------------------------------------------------------------------------------

async function build(k: Kit): Promise<Rig> {
  const lm = copyOf(await loadModel());
  const { end, params } = lm.config;
  const pairs = new Pairs();
  for (const c of concepts) pairs.read([...lm.encode(c.term), ...lm.encode(c.plain), end]);
  const work = decode(lm, pairs);

  // ------------------------------------------------------------------ where things go
  const { small } = k;
  /** a size in the wide layout, and in the narrow one */
  const fit = (wide: number, narrow: number): number => (small ? narrow : wide);
  const left = -k.w / 2;
  const right = k.w / 2;
  const top = k.h / 2 - fit(4, 3);
  const floor = -k.h / 2 + fit(9, 7);

  /** one place on the tape, and the tile that stands in it */
  const pitch = fit(75, 54);
  const tile = { w: fit(68, 48), h: fit(38, 28), t: fit(16, 12), px: fit(16.5, 12.5) };
  /** the lane the tiles fall through: its back, the middle of a tile in it, and the faces beside it */
  const lane = fit(64, 44);
  const mid = lane + tile.t / 2;
  const front = lane + tile.t + 4;

  // the press stands on the right, four places wide between its two solid ends
  const bay = DRAFTS * pitch;
  const half = bay / 2 + fit(54, 28);
  const pressX = right - 2 - half;
  const nestX = (i: number) => pressX + (i - (DRAFTS - 1) / 2) * pitch;
  const rib = pitch - tile.w - 2;
  const endW = half - bay / 2 - rib / 2;
  const postX = bay / 2 + fit(25, 14);
  const postR = fit(12, 7);
  const postZ = fit(38, 26);

  const tapeY = floor + tile.h / 2;
  const table = fit(-122, -80);
  const nestY = table + tile.h / 2;
  const bedY = floor + tile.h + fit(7, 5);
  const stroke = fit(44, 32);

  // the platen, measured from the foot of its dies
  const pane = tile.h + 4;
  const beam = fit(42, 24);
  const peak = pane + fit(74, 46);
  const wristAt = pane + fit(58, 34);
  const raised = table + tile.h + stroke;

  // the drive
  const crankR = stroke / 2;
  const gear = small ? { teeth: 44, r: 41, y: 112 } : { teeth: 56, r: 68, y: 161 };
  const reach = gear.y + crankR - raised - wristAt;
  const crownY = fit(124, 85);
  const crownTop = fit(208, 139);

  // the tape is a belt around two upright rollers
  const roller = fit(23, 16);
  const axisZ = lane - roller - 1;
  const tapeL = left + fit(60, 32);
  const tapeR = right - fit(52, 36);

  // the small model's side: the results above, and the place where its carriage waits
  const boardW = fit(198, 76);
  const boardX = left + 2 + boardW / 2;
  const parkX = fit(-198, -141);
  const railH = fit(8, 6);
  const railY = table - fit(18, 13);
  const railL = parkX - fit(58, 34);

  // ------------------------------------------------------------------ what never moves
  const s = k.still;
  plate(s, pressX, (top - k.h / 2) / 2, half * 2, top + k.h / 2, { screws: false });

  // the crown, an arch between the two posts
  const arch = fit(18, 10);
  s.prism(
    soften([[-half, crownY], [-bay * 0.36, crownY], [-bay * 0.28, crownY + arch], [bay * 0.28, crownY + arch], [bay * 0.36, crownY], [half, crownY], [half, crownTop], [-half, crownTop]], fit(10, 6)),
    front - 8,
    M.graphite,
    { at: [pressX, 0, 8], bevel: 2 },
  );
  s.cyl(fit(24, 14), fit(7, 5), M.turned, { at: [pressX, gear.y, front] });
  for (const d of [-1, 1]) {
    const x = pressX + d * postX;
    s.rod([x, table - 4, postZ], [x, crownTop + fit(18, 12), postZ], postR, M.rod, { segs: 28 });
    s.cyl(postR * 1.5, fit(8, 5), M.turned, { at: [x, table, postZ], rot: UPRIGHT });
    s.cyl(postR * 1.65, fit(4, 2.5), M.turned, { at: [x, crownTop, postZ], rot: UPRIGHT });
    s.prism(circle(postR * 1.5, 0, 0, 6), fit(11, 7), M.steel, { at: [x, crownTop + fit(4, 2.5), postZ], rot: UPRIGHT, bevel: 1 });
  }
  if (small) {
    s.label('Larger', 11, { at: [pressX - half + 6, crownTop - 16, front], ink: 'light' });
    s.label('model', 11, { at: [pressX - half + 6, crownTop - 29, front], ink: 'light' });
    s.label(params.toLocaleString('en-US'), 11, { at: [pressX + half - 6, crownTop - 33, front], ink: 'light', align: 'right' });
    s.label('parameters', 11, { at: [pressX + half - 6, crownTop - 46, front], ink: 'light', weight: 500, align: 'right' });
  } else {
    s.label('Larger model', 14, { at: [pressX - half + 13, gear.y + 14, front], ink: 'light', weight: 700 });
    s.label(params.toLocaleString('en-US'), 14, { at: [pressX + half - 13, gear.y + 14, front], ink: 'light', weight: 700, align: 'right' });
    s.label('parameters', 12, { at: [pressX + half - 13, gear.y - 3, front], ink: 'light', weight: 500, align: 'right' });
  }

  // the bed: two solid ends, and between them four chutes from the nests down to the tape
  const bedH = table - bedY;
  const bedAt = bedY + bedH / 2;
  for (const d of [-1, 1]) {
    s.box(endW, bedH, front - 8, M.graphite, { at: [pressX + d * (half - endW / 2), bedAt, front / 2 + 4], bevel: 1.5 });
    s.screw(pressX + d * (half - endW / 2), bedY + fit(15, 9), front, fit(6, 3.6), M.steel);
  }
  s.box(bay, bedH - 5, 3, M.black, { at: [pressX, bedAt - 2.5, lane - 6], bevel: 0.6 });
  for (let i = 0; i <= DRAFTS; i++) s.box(rib, bedH, front - lane + 5, M.steelY, { at: [nestX(i) - pitch / 2, bedAt, (front + lane - 5) / 2], bevel: 1 });
  // behind the chutes is a bin for the drafts that are tipped out, and the shaft of the arms that do it
  const armY = table - fit(14, 10);
  const armZ = lane - fit(30, 20);
  s.rod([pressX - bay / 2, armY, armZ], [pressX + bay / 2, armY, armZ], fit(3.4, 2.4), M.rod);

  // the tape: a floor with round ends, and the belt standing on it
  const loop = (r: number) => slot(tapeL, -axisZ, tapeR, -axisZ, r * 2, 14);
  s.prism(loop(axisZ - 2), fit(5, 4), M.steel, { at: [0, floor - fit(5, 4), 0], rot: UPRIGHT, back: true });
  s.prism(loop(roller), tile.h + 1, M.rubber, { at: [0, floor, 0], rot: UPRIGHT, bevel: 0.6 });
  for (const x of [tapeL, tapeR]) s.cyl(roller - 2, 3.5, M.turned, { at: [x, floor + tile.h + 1, axisZ], rot: UPRIGHT });

  // the carriage runs on a toothed rail, which the bed and two posts carry
  const cog = small ? { teeth: 8, r: 5.5 } : { teeth: 10, r: 8 };
  const tooth = (2 * Math.PI * cog.r) / cog.teeth;
  s.prism(rack(railL, pressX + half - 4, railH, tooth), 7, M.steel, { at: [0, railY - railH / 2, front], bevel: 0.7 });
  s.box(fit(6, 4), railH + fit(12, 8), 11, M.black, { at: [railL, railY, front + 4], bevel: 1 });
  for (const x of [railL + fit(12, 8), boardX + boardW / 2 - fit(12, 8)]) {
    s.cyl(fit(6, 4), front, M.rod, { at: [x, railY, 0] });
    s.cyl(fit(10, 7), 5, M.turned, { at: [x, railY, 8] });
  }

  // ------------------------------------------------------------------ the results
  const bar = small ? { w: 62, h: 24, px: 13.5 } : { w: 76, h: 44, px: 21 };
  const barX = small ? boardX : boardX + boardW / 2 - 26 - bar.w / 2;
  const barY = (i: number) => top - fit(20, 24) - bar.h / 2 - i * fit(66, 46);
  const foot = barY(2) - bar.h / 2 - fit(20, 6);
  const bars = new Flips(k, 3, { ...bar, time: 0.45 });
  const wells: V2[][] = [];
  ['Accepted', 'Tokens', 'Passes'].forEach((name, i) => {
    // each bar turns in a well in the plate
    wells.push(rrect(bar.w + 6, bar.h + 6, 3, barX - boardX, barY(i) - (top + foot) / 2));
    s.box(bar.w + 12, bar.h + 12, 1, M.rubber, { at: [barX, barY(i), 1], bevel: 0 });
    bars.at(i, barX, barY(i), fit(17, 9));
    if (small) s.label(name, 11, { at: [boardX, barY(i) + bar.h / 2 + 8, 8], ink: 'light', align: 'center' });
    else s.label(name, 14, { at: [boardX - boardW / 2 + 13, barY(i) - 5, 8], ink: 'light' });
  });
  plate(s, boardX, (top + foot) / 2, boardW, top - foot, { screws: false, holes: wells });
  // under them the bay where the carriage waits
  const bayH = foot - 5 - bedY;
  plate(s, boardX, bedY + bayH / 2, boardW, bayH, { screws: false, holes: [rrect(boardW - fit(22, 12), bayH - fit(22, 12), 3)] });
  s.box(boardW - 8, bayH - 8, 2, M.black, { at: [boardX, bedY + bayH / 2, 2], bevel: 0 });

  // ------------------------------------------------------------------ the drive
  const pinion = Math.round(gear.teeth * 0.23);
  const pinionR = (gear.r * pinion) / gear.teeth;
  const lean = 0.42;
  const wheel = k.part(
    (b) => {
      b.gear({ teeth: gear.teeth, r: gear.r, t: fit(12, 8), hub: gear.r * 0.3, bore: fit(6, 4), spokes: 6, spokeWidth: gear.r * 0.07, rim: gear.r * 0.16 }, M.turned);
      // the crank: a disc with the pin that drives the rod
      b.cyl(crankR * 1.55, fit(6, 4), M.black, { at: [0, 0, fit(14, 9)], bevel: 1.2 });
      b.cyl(fit(6, 4), fit(23, 16), M.rod, { at: [0, crankR, fit(14, 9)] });
    },
    { at: [pressX, gear.y, front + fit(6, 4)] },
  );
  const drive = k.part(
    (b) => {
      b.gear({ teeth: pinion, r: pinionR, t: fit(15, 10), hub: pinionR * 0.55, bore: pinionR * 0.22 }, M.steel);
      b.cyl(pinionR * 0.3, fit(21, 14), M.black, { bevel: 0.6 });
    },
    { at: [pressX + (gear.r + pinionR) * Math.cos(lean), gear.y + (gear.r + pinionR) * Math.sin(lean), front + fit(4.5, 3)] },
  );
  const rodZ = front + fit(27, 18);
  const rod = k.part((b) => {
    const r1 = fit(14, 9);
    const r2 = fit(11.5, 7.5);
    const t = fit(9, 6);
    b.prism(link(reach, r1, r2, r1 * 0.62, r2 * 0.62), t, M.steelY, { holes: [circle(fit(6.2, 4.2)), circle(fit(5.2, 3.2), 0, -reach)], bevel: 1.2 });
    b.slab(r2 * 0.62, reach - r1 - r2 - 8, 0.6, M.black, { at: [0, -reach / 2 - 1, t], r: 3, bevel: 0.2 });
    b.cyl(fit(8, 5.4), 2.4, M.turned, { at: [0, 0, t] });
  });

  // ------------------------------------------------------------------ the platen
  const pressed = k.part(
    (b) => {
      const foot = fit(12, 7);
      // the dies: windows in which the larger model shows its own tokens
      b.box(bay + rib, pane, 3, M.ink, { at: [0, pane / 2, lane - 5], bevel: 0.4 });
      for (let i = 0; i <= DRAFTS; i++) {
        const x = (i - DRAFTS / 2) * pitch;
        b.box(rib, pane + 4, front - lane + 5, M.black, { at: [x, pane / 2 + 2, (front + lane - 7) / 2], bevel: 1 });
        b.screw(x, pane + fit(13, 8), front, fit(4.6, 3), M.black);
      }
      for (const d of [-1, 1]) b.box(endW - 1, pane - foot + 4, front - 12, GROUND, { at: [d * (half - endW / 2 - 0.5), (pane + foot) / 2 + 2, front / 2 + 6], bevel: 2 });
      // the beam over them, highest where the rod takes hold, with a shallow pocket on either side
      const shoulder = bay * 0.24;
      const edge = half - 1;
      const low = pane + beam;
      const line = (x: number) => mix(peak, low, (x - shoulder) / (edge - shoulder));
      const deep = 3;
      const wall = fit(11, 7);
      const from = fit(36, 24);
      const to = edge - fit(26, 16);
      const sill = pane + fit(26, 16);
      const pockets = [-1, 1].map((d) => soften([[d * from, sill], [d * to, sill], [d * to, line(to) - wall], [d * shoulder, peak - wall], [d * from, peak - wall]], fit(6, 4)));
      const body = soften([[-edge, pane], [edge, pane], [edge, low], [shoulder, peak], [-shoulder, peak], [-edge, low]], fit(9, 5));
      b.prism(body, front - 12 - deep, GROUND, { at: [0, 0, 12], bevel: 0 });
      b.prism(body, deep, GROUND, { at: [0, 0, front - deep], bevel: 2.2, holes: pockets });
      for (const p of pockets) b.prism(p, 0.6, M.black, { at: [0, 0, front - deep], bevel: 0 });
      b.cyl(fit(15, 9), fit(10, 6), M.turned, { at: [0, wristAt, front] });
      b.cyl(fit(5, 3), fit(42, 27), M.rod, { at: [0, wristAt, front] });
      b.cyl(fit(7.5, 5), 3, M.turned, { at: [0, wristAt, front + fit(36.5, 24.5)] });
    },
    { at: [pressX, raised, 0] },
  );
  // two springs around the posts carry the platen
  const springAt = table + fit(8, 5);
  const springLen = raised + fit(12, 7) - springAt;
  const springs = k.part(
    (b) => {
      for (const d of [-1, 1]) b.helix(postR + fit(5.4, 3.4), fit(2.7, 1.7), springLen, fit(5.5, 5), M.steel, { at: [pressX + d * postX, -postZ, 0], step: 22, radial: 8 });
    },
    { at: [0, springAt, 0], rot: UPRIGHT },
  );

  // ------------------------------------------------------------------ the nests
  /** A tile stands on a trap door, which is hinged at the back and swings down. */
  const doors = k.copies(DRAFTS, (b) => void b.box(tile.w, 3, tile.t + 3, M.steel, { at: [0, -1.5, (tile.t + 3) / 2], bevel: 0.7 }));
  /** Behind it is a seat on two arms. The seat tips back with a tile that is not accepted. */
  const seats = k.copies(DRAFTS, (b) => {
    const y = table - armY;
    const z = lane - armZ;
    b.box(tile.w, tile.h - 2, 3, M.black, { at: [0, y + (tile.h - 2) / 2 - 2, z - 2.2], bevel: 0.7 });
    for (const d of [-1, 1]) b.rod([d * tile.w * 0.27, 0, 0], [d * tile.w * 0.27, y + fit(9, 7), z - 4], fit(2.4, 1.8), M.steel, { segs: 10 });
  });

  // ------------------------------------------------------------------ the carriage of the small model
  const carryZ = front + fit(17, 14) + tile.t / 2;
  const hopper = { w: fit(92, 58), h: fit(46, 34) };
  const cogX = hopper.w / 2 - fit(17, 11);
  const cogY = railY - railH / 2 - (cog.r / cog.teeth) * 2.1 - cog.r;
  const carriage = k.part(
    (b) => {
      const z = carryZ;
      const rail = railY - table;
      // the foot, in front of the rail, with a bearing for each cog
      b.box(hopper.w - 4, railH + fit(8, 5), fit(12, 9), M.black, { at: [0, rail + fit(2, 1.5), front + 8 + fit(6, 4.5)], bevel: 1.2 });
      for (const d of [-1, 1]) {
        b.box(cog.r * 1.1, rail - (cogY - table), 5, M.black, { at: [d * cogX, (rail + cogY - table) / 2, front + 10.5], bevel: 1 });
        b.cyl(cog.r * 0.62, 6, M.turned, { at: [d * cogX, cogY - table, front + 8] });
        b.box(fit(4.6, 3.4), tile.h + fit(12, 9), fit(8, 6), M.steelY, { at: [d * (hopper.w / 2 - fit(4.3, 3.2)), (tile.h - fit(4, 3)) / 2, z], bevel: 0.8 });
        b.rod([d * (hopper.w / 2 - 9), tile.h + hopper.h, z], [d * (hopper.w / 2 - 9), tile.h * 1.8 + hopper.h + fit(8, 5), z], fit(2.2, 1.6), M.rod);
      }
      // the hopper, and the next blank tile standing in it
      const y = tile.h + 4 + hopper.h;
      const face = z + tile.t / 2 + 6;
      b.box(hopper.w, hopper.h, tile.t + 12, M.graphite, { at: [0, y - hopper.h / 2, z], bevel: 2 });
      b.box(tile.w, tile.h, tile.t, M.white, { at: [0, y - 4 + tile.h * 0.3, z], bevel: 1.6 });
      if (small) ['Small', 'model'].forEach((t, i) => b.label(t, 11, { at: [0, y - 14 - i * 13, face], ink: 'light', align: 'center' }));
      else {
        b.label('Small model', 13, { at: [0, y - 19, face], ink: 'light', align: 'center', weight: 700 });
        b.label(`${pairs.size} token pairs`, 11, { at: [0, y - 35, face], ink: 'light', align: 'center', weight: 500 });
      }
    },
    { at: [parkX, table, 0] },
  );
  const cogs = k.copies(2, (b) => void b.gear({ teeth: cog.teeth, r: cog.r, t: 6, hub: cog.r * 0.5, bore: 1 }, M.steel), carriage);

  // ------------------------------------------------------------------ the tape and the tiles
  const cleats = k.copies(Math.ceil((tapeR - tapeL) / pitch) + 4, (b) => void b.box(fit(2.6, 2), tile.h - 6, fit(10, 7), M.steel, { bevel: 0.6 }));

  /** Tiles 0 to 3 are the drafts, 4 to 8 the larger model's tokens, and the rest are on the tape. */
  const OWN = DRAFTS;
  const TAPE = OWN + DRAFTS + 1;
  const ROOM = 26;
  const tiles = k.copies(TAPE + ROOM, (b) => void b.box(tile.w, tile.h, tile.t, M.white, { bevel: fit(1.8, 1.4) }));
  const inks = [k.prints(tiles.max, 'dark'), k.prints(tiles.max, 'light')] as const;
  const sheets = [tiles, ...inks];
  const words: (Print | null)[] = Array.from({ length: tiles.max }, () => null);
  const isLight = new Uint8Array(tiles.max);
  const lifted = new Float32Array(tiles.max);
  const pieces = lm.pieces.map((p) => p.trim() || p);

  /** The token that ends a text is gray, the others are white unless they are given a color. */
  function dress(i: number, id: number, hue?: number): void {
    words[i] = k.print(id === end ? 'end' : pieces[id]!, tile.px, 600);
    tint(i, hue ?? HUE.gray, hue !== undefined ? 1 : id === end ? 0.5 : 0);
  }
  function tint(i: number, hue: number, paint = 1): void {
    tiles.tint(i, hue, paint);
    isLight[i] = paint > 0.5 && hue !== HUE.gray ? 1 : 0;
  }
  const hide = (i: number): void => {
    for (const c of sheets) c.at(i, 0, 0, -900, 0);
  };
  /** Stand a tile somewhere (its middle), turned about x or about y, with its print on its face. */
  function put(i: number, x: number, y: number, z: number, rx = 0, ry = 0): void {
    const word = words[i];
    if (!word) return hide(i);
    tiles.pose(i, x, y, z, rx, ry, 0);
    const ink = inks[isLight[i] ? 1 : 0]!;
    inks[isLight[i] ? 0 : 1]!.at(i, 0, 0, -900, 0);
    ink.print(i, word, Math.min(tile.px, (tile.w - fit(9, 6)) / word.w), 0, 0, 0);
    const up = ink.y[i * 4 + 3]!;
    const out = tile.t / 2 + 0.3;
    const c = Math.cos(rx);
    const d = Math.sin(rx);
    ink.pose(i, x + Math.sin(ry) * out, y + up * c - d * out, z + up * d + Math.cos(ry) * c * out, rx, ry, 0);
  }

  /** Where the tape carries something: `u` is its place on the straight run, or how far past its end. */
  const spot = { x: 0, z: 0, turn: 0 };
  function along(u: number, out: number): void {
    const over = u < tapeL ? u - tapeL : u > tapeR ? u - tapeR : 0;
    const a = clamp(over / out, -Math.PI, Math.PI);
    const past = over - a * out;
    spot.x = (over < 0 ? tapeL : over > 0 ? tapeR : u) + out * Math.sin(a) - past;
    spot.z = axisZ + out * Math.cos(a);
    spot.turn = a;
  }
  /** Tiles that have gone round an end are out of sight behind the belt. */
  const behind = Math.PI * (mid - axisZ) + tile.w * 0.6;
  function carry(i: number, u: number, lift = 0): void {
    if (u < tapeL - behind || u > tapeR + behind) return hide(i);
    along(u, mid - axisZ + lift);
    put(i, spot.x, tapeY, spot.z, 0, spot.turn);
  }

  // ------------------------------------------------------------------ what is being played
  let step: Step;
  let ahead: Step | null = null;
  let clock = 0;
  let hurry = false;
  /** the tape: the first and the last token on it, and the one that comes to stand under nest 0 */
  let first = 0;
  let last = 0;
  let base = 0;
  /** what the bars say: tokens written and strokes made before this step */
  let written = 0;
  let strokes = 0;
  /** the seats that went down with a draft when the last step ended, and come back up in this one */
  const sank = new Uint8Array(DRAFTS);
  /** when each part of this step begins, in seconds */
  const at = { press: 0, land: 0, lift: 0, tip: 0, drop: 0, extra: 0, rest: 0, clear: 0, end: 0 };

  const slotOf = (n: number) => TAPE + (n % ROOM);
  /** Put a token at the end of the tape, or leave a place empty. */
  function lay(id: number | null, hue?: number): void {
    const i = slotOf(last++);
    if (id === null) words[i] = null;
    else dress(i, id, hue);
    first = Math.max(first, last - ROOM);
  }
  /** tokens that this step adds to the tape */
  const added = () => step.accepted + (step.own === null ? 0 : 1);
  const bonus = () => step.own !== null && step.accepted === DRAFTS;

  /** Begin a step: everything it will show is known already. */
  function begin(next: Step): void {
    step = next;
    clock = 0;
    hurry = false;
    if (step.term) written = strokes = 0;
    step.drafted.forEach((id, i) => {
      dress(i, id);
      if (i < step.accepted) dress(OWN + i, id, HUE.ink);
    });
    if (step.own !== null) dress(OWN + step.accepted, step.own, HUE.red);
    at.press = GO + step.drafted.length * NEXT + 0.3;
    at.land = at.press + DOWN;
    at.lift = at.land + HOLD;
    at.tip = at.lift + UP * 0.8;
    at.drop = at.tip + (step.accepted < step.drafted.length ? TIP : 0.1);
    at.extra = at.drop + FALL;
    at.rest = at.extra + (bonus() ? EXTRA : 0);
    at.clear = at.rest + REST;
    at.end = 1e9;
  }
  /** Hand the new tokens to the tape and start on the next step. */
  function finish(next: Step): void {
    for (let i = 0; i < DRAFTS; i++) {
      sank[i] = i >= step.accepted && i < step.drafted.length ? 1 : 0;
      if (i < step.accepted) lay(step.drafted[i]!);
    }
    if (step.own !== null) lay(step.own);
    written += added();
    strokes++;
    if (next.term) {
      lay(null);
      for (const id of next.term) lay(id, HUE.graphite);
    }
    base = last;
    begin(next);
  }
  /** One small piece of the next step's work. */
  function think(): void {
    if (!ahead) ahead = work.next().value;
  }
  const thought = (): Step => {
    while (!ahead) think();
    const next = ahead;
    ahead = null;
    return next;
  };
  /** how many places the tape has to move before the next step */
  const room = (): number => added() + (ahead?.term ? ahead.term.length + 1 : 0);

  // ------------------------------------------------------------------ drawing it
  /** the crank, in radians from its highest point: slow to start, then down hard */
  function crank(t: number): number {
    if (t <= at.press) return 0;
    if (t < at.land) return Math.PI * ((t - at.press) / DOWN) ** 2.3;
    // it rocks a little against the brake, which moves the platen by nothing
    if (t < at.lift) return Math.PI + 0.06 * Math.exp(-8 * (t - at.land)) * Math.sin(26 * (t - at.land));
    return Math.PI * (1 + ramp(at.lift, at.lift + UP, t));
  }
  const wrist = (a: number): number => gear.y + crankR * Math.cos(a) - Math.sqrt(reach * reach - (crankR * Math.sin(a)) ** 2);

  function showPress(t: number): number {
    const a = crank(t);
    wheel.rotation.z = -a;
    drive.rotation.z = (a * gear.teeth) / pinion + Math.PI / pinion + lean * (1 + gear.teeth / pinion);
    rod.position.set(pressX + crankR * Math.sin(a), gear.y + crankR * Math.cos(a), rodZ);
    rod.rotation.z = Math.asin((-crankR * Math.sin(a)) / reach);
    const y = wrist(a) - wristAt;
    pressed.position.y = y;
    springs.scale.z = (y - raised + springLen) / springLen;
    return y;
  }

  /** where the carriage is */
  function carriageX(t: number): number {
    const n = step.drafted.length;
    if (t <= GO) return mix(parkX, nestX(0), ramp(0, GO, t));
    const i = Math.min(n - 1, Math.floor((t - GO) / NEXT));
    const since = t - GO - i * NEXT;
    return i < n - 1 ? mix(nestX(i), nestX(i + 1), ramp(SET, NEXT, since)) : mix(nestX(i), parkX, ramp(SET, SET + BACK, since));
  }

  /** what is left of a fall from this height after this many seconds, with one small bounce */
  const gravity = fit(1700, 1300);
  function fall(height: number, since: number): number {
    if (since <= 0) return height;
    const lands = Math.sqrt((2 * height) / gravity);
    if (since < lands) return height - (gravity * since * since) / 2;
    const b = since - lands;
    return Math.max(0, gravity * b * (lands * 0.12 - b / 2));
  }

  function draw(f: Frame, all: boolean): void {
    const t = clock;
    const die = showPress(t);
    const cx = carriageX(t);
    carriage.position.x = cx;
    for (let i = 0; i < 2; i++) {
      const dx = i ? cogX : -cogX;
      cogs.pose(i, dx, cogY - table, front + 0.5, 0, 0, (cx + dx) / cog.r);
    }

    // the tape makes room for the extra token of a full step, and at the end for the next step
    const early = bonus() ? 1 : 0;
    const total = room();
    const moved = early * ramp(at.extra, at.extra + 0.45, t) + (total - early) * ramp(at.clear, at.end, t);
    const leaving = ramp(at.clear, at.clear + 0.4, t);

    // the drafts: out of the hopper, into the nest, and then onto the tape or out of line
    const tip = ramp(at.tip, at.tip + TIP * 0.85, t);
    for (let i = 0; i < DRAFTS; i++) {
      const open = i < Math.min(added(), DRAFTS) ? ramp(at.drop - 0.14, at.drop, t) - ramp(at.drop + 0.5, at.drop + 0.75, t) : 0;
      doors.pose(i, nestX(i), table - 0.5, lane, (open * Math.PI) / 2, 0, 0);
      // a draft that is tipped out goes down into the bin at the end, and its seat comes back empty
      const out = i >= step.accepted && i < step.drafted.length;
      const back = sank[i] ? 1 - ramp(0, GO, t) : 0;
      const tilt = out ? tip * (0.66 + 0.2 * leaving) : back * 0.86;
      const sunk = (out ? leaving * leaving : back) * fit(86, 65);
      seats.pose(i, nestX(i), armY - sunk, armZ, -tilt, 0, 0);
      if (i >= step.drafted.length) {
        hide(i);
        continue;
      }
      const set = GO + i * NEXT;
      if (t < set) {
        put(i, cx, nestY + (1 - ramp(set - 0.26, set - 0.03, t)) * (tile.h + 6), carryZ);
      } else if (i < step.accepted) {
        if (t < at.drop) put(i, nestX(i), nestY, mix(carryZ, mid, ramp(set, set + SET, t)));
        else if (t < at.extra) put(i, nestX(i), tapeY + fall(nestY - tapeY, t - at.drop), mid);
        else carry(i, nestX(i) - moved * pitch);
      } else {
        const y = nestY - armY;
        const z = mid - armZ;
        const c = Math.cos(tilt);
        const d = Math.sin(tilt);
        const near = (carryZ - mid) * (1 - ramp(set, set + SET, t));
        put(i, nestX(i), armY - sunk + y * c + z * d, armZ + z * c - y * d + near, -tilt);
        tint(i, HUE.gray, Math.max(tip * 0.45, step.drafted[i] === end ? 0.5 : 0));
      }
    }

    // the larger model's tokens come down in the windows with the platen, and go up again
    const shown = ramp(at.press + DOWN * 0.3, at.press + DOWN * 0.92, t);
    for (let i = 0; i <= DRAFTS; i++) {
      const own = step.own !== null && i === step.accepted;
      if (!own && i >= step.accepted) {
        hide(OWN + i);
        continue;
      }
      const w = Math.min(i, DRAFTS - 1);
      // how far it is drawn up into the platen, out of sight
      const up = own ? 1 - (i === DRAFTS ? ramp(at.extra + 0.4, at.extra + 0.7, t) : shown) : 1 - shown + (early ? ramp(at.extra, at.extra + 0.35, t) : leaving);
      const leaves = i === DRAFTS ? at.extra + 0.72 : at.drop;
      if (up >= 1) hide(OWN + i);
      else if (!own || t < leaves) put(OWN + i, nestX(w), die + pane / 2 + up * (tile.h + 6), mid);
      else if (t < at.rest) put(OWN + i, nestX(w), tapeY + fall(raised + pane / 2 - tapeY, t - leaves), mid);
      else {
        carry(OWN + i, nestX(0) + (i - moved) * pitch);
        tint(OWN + i, HUE.red, 1 - ramp(at.clear, at.clear + 0.5, t));
      }
    }
    if (early) {
      const open = ramp(at.extra + 0.55, at.extra + 0.7, t) - ramp(at.extra + 1.1, at.extra + 1.3, t);
      if (open > 0) doors.pose(DRAFTS - 1, nestX(DRAFTS - 1), table - 0.5, lane, (open * Math.PI) / 2, 0, 0);
    }

    // the text so far
    for (let n = first; n < last; n++) {
      const u = nestX(0) + (n - base - moved) * pitch;
      const i = slotOf(n);
      const over = f.pointer.over && Math.abs(f.pointer.x - u) < pitch / 2 && Math.abs(f.pointer.y - tapeY) < tile.h / 2;
      lifted[i] = ease(lifted[i]!, over ? 7 : 0, 14, f.dt);
      carry(i, u, lifted[i]);
    }
    const phase = moved - Math.floor(moved);
    for (let i = 0; i < cleats.max; i++) {
      along(nestX(0) + (i - 0.5 - phase) * pitch - Math.ceil((nestX(0) - tapeL) / pitch + 1) * pitch, lane + fit(4.5, 3) - axisZ);
      cleats.pose(i, spot.x, tapeY, spot.z, 0, spot.turn, 0);
    }

    bars.step(f.dt, all);
  }

  /** What the bars say at this moment of the step. They are told only when it changes. */
  const told = [-1, -1, -1];
  function report(t: number): void {
    const verdict = t >= at.lift + 0.3 ? step.accepted : t > GO ? -1 : told[0]!;
    const total = written + (t >= at.drop + 0.3 ? step.accepted : 0) + (step.own !== null && t >= at.rest - 0.3 ? 1 : 0);
    const passes = strokes + (t >= at.land ? 1 : 0);
    if (verdict !== told[0]) bars.show(0, verdict < 0 ? '' : `${verdict} of ${step.drafted.length}`);
    if (total !== told[1]) bars.show(1, String(total));
    if (passes !== told[2]) bars.show(2, String(passes));
    told[0] = verdict;
    told[1] = total;
    told[2] = passes;
  }

  function advance(dt: number): void {
    think();
    clock += dt * (hurry ? 3 : 1);
    if (clock < at.clear) return;
    // it waits here if the next step is not worked out yet
    if (!ahead) {
      clock = at.clear;
      return;
    }
    if (at.end > 1e8) at.end = at.clear + 0.5 + Math.min(1.5, 0.09 * room());
    if (clock < at.end) return;
    finish(thought());
  }

  // the first step has been taken when the page opens, so the tape is not empty
  for (let piece = 0; !ahead; piece++) {
    if (piece % 2) await breathe();
    think();
  }
  const opening = thought();
  last = base = 0;
  for (const id of opening.term ?? []) lay(id, HUE.graphite);
  base = last;
  begin(opening);
  clock = at.clear - 0.7;
  report(clock);
  bars.step(0, true);
  let settled = false;

  return {
    update(f) {
      if (f.calm) {
        // the first step with a rejected draft, at rest
        if (settled) return false;
        settled = true;
        while (step.accepted === step.drafted.length) finish(thought());
        clock = at.rest;
        report(clock);
        draw(f, true);
        return false;
      }
      settled = false;
      advance(f.dt);
      report(clock);
      draw(f, false);
      return true;
    },
    press() {
      hurry = true;
      if (clock >= at.rest && clock < at.clear) clock = at.clear;
    },
  };
}

export default { ...SIZE.m, build } satisfies RigModule;
