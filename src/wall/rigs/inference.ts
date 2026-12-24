/**
 * Inference: speculative decoding, done by a press.
 *
 * The small model is a table that counts which token follows which. Its light carriage sets four
 * drafted tokens into the nests of the press, one after the other. The larger model is the
 * transformer of the first screen (src/lm). It checks all four in one stroke: its own first
 * choices come down in the windows of the platen, each on top of the draft it is compared with.
 * Drafts that agree are let down onto the tape. The first one that does not is tipped back with
 * whatever was drafted after it, and the larger model's own token, in red, takes its place.
 *
 * What drives what: the motor on the crown turns a pinion by a chain, the pinion turns the large
 * gear, and the crank on that pushes the platen down and pulls it up, along two posts. It never
 * stops: one turn is one step, and everything else keeps time with it. The springs round the posts
 * carry the weight of the platen. The carriage runs along a rack on two pinions. A second motor sits
 * on the axle of the tape's first roller, and the cleats of the tape take the tiles along.
 *
 * A tap on the small model changes how many tokens it drafts, a tap on the tape begins another
 * text, and one anywhere else hurries the press.
 *
 * Both models are at work here. The pairs are counted in the browser from the definitions the
 * transformer was trained on, and the next step is worked out while the last one is played.
 */
import { concepts } from '../../content';
import { loadModel } from '../../lm/load';
import type { SiteLm } from '../../lm/model';
import { circle, rrect, slot, soften, spokeHoles, type V2, type V3 } from '../build';
import type { Print } from '../labels';
import { Chain, flange, motor } from '../machine';
import { meshed, rackOutline, rolling, TAU } from '../mechanics';
import { ease, glide, lasting, mix, pointAt, ramp, SIZE, Spring, type Eye, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M, type Surf } from '../surf';

/** tokens drafted before each check */
const DRAFTS = 4;

/** Seconds. One turn of the crank, which is one step, and the moment in it at which the platen is lowest. */
const TURN = 9.7;
const LOWEST = 6;
/** The carriage: from nest to nest, and how long it stays at each. */
const BEAT = 0.8;
const STAY = 0.1;
/** a tile coming out of the hopper, and the same for pushing it into its nest */
const SET = 0.45;
/** the larger model's tokens come out into the windows of the platen this long before it is lowest */
const SHOW = 1.6;
/** a draft let down, drafts tipping back once the platen is out of their way, a trap door, and the larger model's token, which starts higher */
const FREE = 0.1;
const SINK = 0.8;
const TIPS = 0.95;
const TIP = 1.05;
const DOOR = 0.45;
const LOWER = 1.1;
/** and then what is not needed any more goes out of sight */
const CLEAR = 0.7;
/** when several tiles do the same, each sets off this much after the one before it */
const WAVE = 0.09;
/** the door under a tile is this far ahead of it */
const AHEAD = 0.3;
/** The long hauls, of the tape and of the carriage: places a second at the fastest, and the seconds until they are that fast. */
const TAPE = { speed: 2, soft: 0.6 };
const HAUL = { speed: 3.3, soft: 0.6 };

const COUNT = ['none', 'one', 'two', 'three', 'four'];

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
 *
 * `wish` can be changed at any time: how many tokens to draft, and whether to go on to the next text.
 */
function* decode(lm: SiteLm, pairs: Pairs, wish: { drafts: number; next: boolean }): Generator<Step | null, never> {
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
    for (let first = true; first || (!wish.next && last !== end && count + DRAFTS < ctx); first = false) {
      const drafted: number[] = [];
      for (let id = pairs.next(last); id !== undefined && drafted.length < wish.drafts; id = pairs.next(id)) drafted.push(id);
      let accepted = 0;
      while (accepted < drafted.length && last !== end && drafted[accepted] === choice) {
        read(choice);
        accepted++;
        yield null;
      }
      const own = last === end ? null : choice;
      if (first) wish.next = false;
      else if (wish.next) break;
      yield { term: first ? term : null, drafted, accepted, own };
      if (own !== null) {
        read(own);
        yield null;
      }
    }
  }
}

/** Lets the page draw a frame. */
const breathe = () => new Promise<void>((done) => setTimeout(done));

// ---------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------

/** the platen: ground steel, darker than the polished parts, so that the white tiles stand out */
const GROUND: Surf = { ...M.steel, c: HUE.gray, r: 0.36 };

/** turned so that a solid standing on the page stands on the floor instead, its back to the page */
const UPRIGHT: V3 = [-Math.PI / 2, 0, 0];

/** A crank: an arm that reaches up to the pin at 0, `r`, and on the other side a weight that balances the pin and the rod. */
function web(r: number, eye: number, hub: number, far: number): V2[] {
  const out: V2[] = [];
  const arc = (y: number, size: number, from: number, to: number) => {
    for (let i = 0; i <= 12; i++) out.push([size * Math.cos(mix(from, to, i / 12)), y + size * Math.sin(mix(from, to, i / 12))]);
  };
  arc(r, eye, -0.1, Math.PI + 0.1);
  out.push([-hub, 0]);
  arc(0, far, Math.PI * 1.25, Math.PI * 1.75);
  out.push([hub, 0]);
  return soften(out, hub * 0.4);
}

/** A connecting rod hanging from 0, 0: two eyes of radius r1 and r2, and a shank between them. */
function pitman(length: number, r1: number, r2: number, w1: number, w2: number): V2[] {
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

// ---------------------------------------------------------------------------------------
// The press
// ---------------------------------------------------------------------------------------

async function build(k: Kit): Promise<Rig> {
  const lm = await loadModel();
  const { end, params } = lm.config;
  const pairs = new Pairs();
  /** the most tokens there are in a term */
  let longest = 0;
  for (const c of concepts) {
    const term = lm.encode(c.term);
    longest = Math.max(longest, term.length);
    pairs.read([...term, ...lm.encode(c.plain), end]);
  }
  const wish = { drafts: DRAFTS, next: false };
  const work = decode(lm, pairs, wish);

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
  const pressX = right - fit(2, 5) - half;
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
  const stroke = fit(52, 38);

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

  const pinion = Math.round(gear.teeth * 0.23);
  const pinionR = (gear.r * pinion) / gear.teeth;
  /** the direction from the large gear to the pinion */
  const lean = 0.3;
  const pin = { x: pressX + (gear.r + pinionR) * Math.cos(lean), y: gear.y + (gear.r + pinionR) * Math.sin(lean) };
  // a chain of this pitch comes from the motor, which stands beside it
  const link = fit(7.4, 5);
  const COGS = 8;
  const mot = { x: pressX + half - fit(31, 19), y: pin.y, w: fit(36, 23), t: fit(17, 11) };
  const chainZ = front + fit(30, 20);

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
  /** the seconds the carriage takes to the first nest */
  const go = lasting((nestX(0) - parkX) / pitch, HAUL.speed, HAUL.soft);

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
  // the motor: its shaft comes toward the viewer
  s.slab(mot.w, mot.w, mot.t - 4, M.black, { at: [mot.x, mot.y, front], r: 2 });
  for (let i = 0; i < 3; i++) s.slab(mot.w + 2, mot.w + 2, 2, M.gray, { at: [mot.x, mot.y, front + 1 + ((mot.t - 6) * i) / 2.4], r: 2.5, bevel: 0.5 });
  flange(s, mot.x, mot.y, front + mot.t - 4, mot.w * 0.42, fit(3, 2), { t: fit(5, 4), balls: 0, surf: M.graphite });
  s.cyl(fit(3, 2), chainZ - front, M.rod, { at: [mot.x, mot.y, front], segs: 10 });
  s.cyl(pinionR * 0.95, fit(4, 2.6), M.turned, { at: [pin.x, pin.y, front] });
  for (const d of [-1, 1]) {
    const x = pressX + d * postX;
    s.rod([x, table - 4, postZ], [x, crownTop + fit(18, 12), postZ], postR, M.rod, { segs: 28 });
    s.cyl(postR * 1.5, fit(8, 5), M.turned, { at: [x, table, postZ], rot: UPRIGHT });
    s.cyl(postR * 1.65, fit(4, 2.5), M.turned, { at: [x, crownTop, postZ], rot: UPRIGHT });
    s.prism(circle(postR * 1.5, 0, 0, 6), fit(11, 7), M.steel, { at: [x, crownTop + fit(4, 2.5), postZ], rot: UPRIGHT, bevel: 1 });
  }
  const named = (text: string, d: number, y: number, weight = 700) => s.label(text, fit(14, 11), { at: [pressX + d * (half - fit(13, 6)), y, front], ink: 'light', weight, align: d < 0 ? 'left' : 'right' });
  const low = crownY + fit(12, 14);
  named('Larger model', -1, low);
  named(`${params.toLocaleString('en-US')} weights`, 1, low, 600);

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
  // a motor in the bay on the left stands on the axle of the first roller
  const wheelY = floor + tile.h + 1;
  const box = fit(24, 17);
  motor(s, box, fit(36, 25), { at: [tapeL, bedY + 1, axisZ - box / 2], rot: [0, 0, -Math.PI / 2] });
  s.box(box, fit(20, 14), axisZ - box / 2 - 3, M.black, { at: [tapeL, bedY + fit(21, 15), (axisZ - box / 2 + 3) / 2] });
  for (const x of [tapeL, tapeR]) s.rod([x, x < 0 ? bedY + 1 : wheelY + fit(8, 6), axisZ], [x, wheelY, axisZ], fit(2.6, 2), M.rod);

  // the carriage runs on a toothed rail, which the bed and two posts carry
  const cog = small ? { teeth: 13, r: 7.8 } : { teeth: 13, r: 10.4 };
  const cut = (2 * cog.r) / cog.teeth;
  const toothY = railY - railH / 2 - cut;
  // (its teeth point down)
  s.prism(rackOutline(-(pressX + half - 4), -railL, cut, railH + cut), 7, M.steel, { at: [0, toothY, front], rot: [0, 0, Math.PI], bevel: 0.5 });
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
  const bars = new Flips(k, 3, { ...bar });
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
  const wheel = k.part(
    (b) => {
      b.gear({ teeth: gear.teeth, r: gear.r, t: fit(12, 8), hub: gear.r * 0.3, bore: fit(6, 4), spokes: 6, spokeWidth: gear.r * 0.07, rim: gear.r * 0.16 }, M.turned);
      // the crank, with the pin that drives the rod
      b.prism(web(crankR, fit(12, 8), fit(16, 11), fit(43, 27)), fit(6, 4), M.black, { at: [0, 0, fit(14, 9)], bevel: 1.2 });
      b.cyl(fit(6, 4), fit(23, 16), M.rod, { at: [0, crankR, fit(14, 9)] });
    },
    { at: [pressX, gear.y, front + fit(6, 4)] },
  );
  const drive = k.part(
    (b) => {
      b.gear({ teeth: pinion, r: pinionR, t: fit(15, 10), hub: pinionR * 0.55, bore: pinionR * 0.22 }, M.steel);
      b.cyl(pinionR * 0.3, chainZ - front, M.rod, { bevel: 0.6 });
    },
    { at: [pin.x, pin.y, front + fit(4.5, 3)] },
  );
  const chain = new Chain(k, [{ ...pin, teeth: COGS }, { ...mot, teeth: COGS }], link, chainZ, { wheel: M.brass });
  // (the rollers are seen from their side: on top of each is a wheel with five spokes)
  const rollers = k.copies(2, (b) => {
    const t = fit(4.4, 3.4);
    b.prism(circle(roller - 2, 0, 0, 40), t, M.steel, { holes: [circle(fit(3, 2.2), 0, 0, 14), ...spokeHoles(5, fit(8, 5.6), roller - fit(6.5, 5), fit(1.6, 1.2), 2)], bevel: 0.8, back: true });
    b.cyl(fit(6.4, 4.6), t + fit(2.4, 1.8), M.brass, { bore: fit(3, 2.2), segs: 18, bevel: 0.6 });
  });
  const rodZ = front + fit(27, 18);
  const rod = k.part((b) => {
    const r1 = fit(14, 9);
    const r2 = fit(11.5, 7.5);
    const t = fit(9, 6);
    b.prism(pitman(reach, r1, r2, r1 * 0.62, r2 * 0.62), t, M.steelY, { holes: [circle(fit(6.2, 4.2)), circle(fit(5.2, 3.2), 0, -reach)], bevel: 1.2 });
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
  const cogX = hopper.w / 2 - fit(20, 13);
  const cogY = toothY - cog.r;
  const carriage = k.part(
    (b) => {
      const z = carryZ;
      const rail = railY - table;
      // the foot, in front of the rail, with a bearing for each wheel
      b.box(hopper.w - 4, railH + fit(8, 5), fit(11, 8), M.black, { at: [0, rail + fit(2, 1.5), front + 9 + fit(5.5, 4)], bevel: 1.2 });
      for (const d of [-1, 1]) {
        b.box(cog.r * 0.8, rail - (cogY - table), 5, M.black, { at: [d * cogX, (rail + cogY - table) / 2, front + 11.6], bevel: 1 });
        b.cyl(cog.r * 0.5, 6.5, M.brass, { at: [d * cogX, cogY - table, front + 9.5], bevel: 0.6 });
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
  // a pinion under the rack, and in front of its teeth a flange with three holes, which keeps it there
  const cogs = k.copies(
    2,
    (b) => {
      b.gear({ teeth: cog.teeth, r: cog.r, t: 5.6, hub: cog.r * 0.5, bore: 1 }, M.black);
      const holes = [0, 1, 2].map((i) => circle(cog.r * 0.24, cog.r * 0.8 * Math.cos((i * TAU) / 3), cog.r * 0.8 * Math.sin((i * TAU) / 3), 14));
      b.prism(circle(cog.r + cut * 1.1, 0, 0, 30), 1.5, M.brass, { at: [0, 0, 6.8], holes, bevel: 0.4, back: true });
    },
    carriage,
  );

  // ------------------------------------------------------------------ the tape and the tiles
  const cleats = k.copies(Math.ceil((tapeR - tapeL) / pitch) + 4, (b) => void b.box(fit(2.6, 2), tile.h - 6, fit(10, 7), M.steel, { bevel: 0.6 }));

  /** from the axis of a roller to the middle of a tile that goes round it */
  const ring = mid - axisZ;
  /** how far round the tiles go, in radians: a little less than half, so behind the belt they go on into the wall */
  const WRAP = 2.7;
  /** a tile is stiff and heavy: over so many px it gets into the turn, and out of it (a nest is farther than half of that from the end of the tape) */
  const slow = fit(32, 18);
  /** this far past the end of the tape they are inside the wall */
  const gone = (WRAP + 1) * ring;
  /** Where the tape carries something: `u` is its place on the straight run, or how far past its end. */
  const spot = { x: 0, z: 0, turn: 0 };
  function along(u: number, out: number): void {
    const d = u > (tapeL + tapeR) / 2 ? 1 : -1;
    const from = d > 0 ? tapeR : tapeL;
    const past = d * (u - from);
    const a = WRAP * glide(past + slow / 2, WRAP * ring + slow, slow);
    const ahead = past - a * ring;
    spot.x = from + d * (out * Math.sin(a) + ahead * Math.cos(a));
    spot.z = axisZ + out * Math.cos(a) - ahead * Math.sin(a);
    spot.turn = d * a;
  }

  /**
   * Every token has a tile of its own, from the moment it is drafted until it leaves the tape. The
   * first four tiles are something else: the larger model's choices, in the windows of the platen.
   * There are enough for the text on the left, two steps, and the term of the next text.
   */
  const tiles = k.copies(DRAFTS + Math.ceil((nestX(0) - tapeL + gone) / pitch) + 2 * (DRAFTS + 1) + longest, (b) => void b.box(tile.w, tile.h, tile.t, M.white, { bevel: fit(1.8, 1.4) }));
  const letters = k.prints(tiles.max);
  const words: Print[] = [];
  /** a tile on the tape comes forward under the pointer */
  const lifted = Array.from({ length: tiles.max }, () => new Spring(0, 0, 120));
  const pieces = lm.pieces.map((p) => p.trim() || p);

  /** The token that ends a text is gray, the others are white unless they are given a color. */
  function dress(i: number, id: number, hue?: number): void {
    words[i] = k.print(id === end ? 'end' : pieces[id]!, tile.px, 600);
    tint(i, hue ?? HUE.gray, hue !== undefined ? 1 : id === end ? 0.5 : 0);
  }
  function tint(i: number, hue: number, paint = 1): void {
    tiles.tint(i, hue, paint);
    letters.tint(i, M.inks.light, hue === HUE.gray ? 0 : paint);
  }
  /** Stand a tile somewhere (its middle), turned about x or about y, with its print on its face. */
  function put(i: number, x: number, y: number, z: number, rx = 0, ry = 0, s = 1): void {
    const word = words[i]!;
    tiles.pose(i, x, y, z, rx, ry, 0, s);
    letters.print(i, word, Math.min(tile.px, (tile.w - fit(9, 6)) / word.w), 0, 0, 0);
    const up = letters.y[i * 4 + 3]!;
    const out = tile.t / 2 + 0.3;
    const c = Math.cos(rx);
    const d = Math.sin(rx);
    letters.pose(i, x + Math.sin(ry) * out, y + up * c - d * out, z + up * d + Math.cos(ry) * c * out, rx, ry, 0);
  }
  function hide(i: number): void {
    tiles.at(i, 0, 0, -900, 0);
    letters.at(i, 0, 0, -900, 0);
  }
  function carry(i: number, u: number, lift = 0): void {
    if (u < tapeL - gone || u > tapeR + gone) return hide(i);
    along(u, ring + lift);
    put(i, spot.x, tapeY, spot.z, 0, spot.turn);
  }

  // (until they are needed they stand in the beam of the platen, where nobody sees them)
  for (let i = 0; i < DRAFTS; i++) dress(i, end, HUE.ink);
  /** the tiles that are not in use, the one that has been out of sight the longest first */
  const spare: number[] = [];
  function drop(i: number): void {
    hide(i);
    lifted[i]!.set(0);
    spare.push(i);
  }
  for (let i = DRAFTS; i < tiles.max; i++) drop(i);
  function make(id: number, hue?: number): number {
    const i = spare.shift()!;
    dress(i, id, hue);
    return i;
  }

  // ------------------------------------------------------------------ what is being played
  let step: Step;
  let ahead: Step | null = null;
  let clock = 0;
  let pace = 1;
  let hurry = false;
  /** the tiles of this step: its drafts, and the larger model's own token (or -1). That of the step before stays red for a while */
  const drafts: number[] = [];
  let own = -1;
  let old = -1;
  let oldId = end;
  /** the text on the tape: the tile of each token, or -1 for an empty place between two texts, and the number of the first */
  const text: number[] = [];
  let first = 0;
  /** the number of the first token that this step adds */
  let base = 0;
  /** the runs of the tape: from when on, for how many seconds, and which token is under nest 0 before and after */
  const runs = [{ at: 0, time: 1, from: 0, to: 0 }];
  /** what the bars say: tokens written and strokes made before this step */
  let written = 0;
  let strokes = 0;
  /** the strokes since the page was opened, so that the wheels go on from where they stand */
  let turns = 0;
  /** the seats that went down with a draft when the last step ended, and come back up in this one */
  const sank = new Uint8Array(DRAFTS);
  /** when each part of this step begins, in seconds: the carriage goes back, the tape makes room for one more, the token of the larger model comes down, and all of them have come to rest */
  const at = { back: 0, extra: 0, own: 0, clear: 0 };
  let cleared = false;

  /** tokens that this step adds to the tape */
  const added = () => step.accepted + (step.own === null ? 0 : 1);
  const bonus = () => step.own !== null && step.accepted === DRAFTS;
  /** when the carriage is at a nest */
  const arrives = (i: number) => go + i * BEAT;
  /** when the door under a nest begins to open. A draft that is tipped back has left it by then */
  const opens = (i: number) => (i < step.accepted || step.accepted === step.drafted.length ? LOWEST + FREE + i * WAVE : at.own - AHEAD);

  function roll(from: number, places: number): void {
    const { to } = runs[runs.length - 1]!;
    runs.push({ at: from, time: lasting(places, TAPE.speed, TAPE.soft), from: to, to: to + places });
  }
  /** which token is under nest 0 */
  let now = 0;
  function run(t: number): void {
    now = runs[0]!.from;
    for (const r of runs) if (t >= r.at) now = mix(r.from, r.to, glide(t - r.at, r.time, TAPE.soft));
  }
  /** where the tape has a token */
  const on = (n: number): number => nestX(0) + (n - now) * pitch;

  /** Begin a step: everything it will show is known already. */
  function begin(next: Step): void {
    step = next;
    hurry = cleared = false;
    if (step.term) written = strokes = 0;
    base = first + text.length;
    drafts.length = 0;
    step.drafted.forEach((id, i) => {
      drafts.push(make(id));
      if (i < step.accepted) dress(i, id, HUE.ink);
    });
    own = step.own === null ? -1 : make(step.own, HUE.red);
    at.back = arrives(step.drafted.length - 1) + STAY;
    // when the accepted drafts are on the tape. After four of them it makes room for one more
    at.extra = opens(step.accepted - 1) + AHEAD + SINK;
    if (bonus()) roll(at.extra, 1);
    at.own = bonus() ? at.extra + 0.25 : step.accepted < step.drafted.length ? LOWEST + TIPS + TIP - 0.2 : opens(step.accepted) + AHEAD;
    at.clear = own < 0 ? at.extra : at.own + LOWER;
  }
  /** The tokens of this step belong to the text now. The tape takes them on, and then the term of a new text if this one is over. */
  function clear(next: Step): void {
    cleared = true;
    run(at.clear);
    while (on(first) < tapeL - gone) {
      const i = text.shift()!;
      if (i >= 0) drop(i);
      first++;
    }
    for (let i = 0; i < step.accepted; i++) text.push(drafts[i]!);
    if (own >= 0) text.push(own);
    if (next.term) {
      // it comes from behind the right end, so the tape stays empty up to there
      while (on(first + text.length) < tapeR + pitch) text.push(-1);
      for (const id of next.term) text.push(make(id, HUE.graphite));
    }
    roll(at.clear, first + text.length - runs[runs.length - 1]!.to);
  }
  /** On to the next step. What was tipped back is in the wall by now. */
  function finish(next: Step): void {
    for (let i = 0; i < DRAFTS; i++) {
      sank[i] = i >= step.accepted && i < step.drafted.length ? 1 : 0;
      if (sank[i]) drop(drafts[i]!);
    }
    if (old >= 0) dress(old, oldId);
    old = own;
    oldId = step.own ?? end;
    written += added();
    strokes++;
    turns++;
    // the tape may still be running
    runs.splice(0, runs.length - 1);
    runs[0]!.at -= TURN;
    clock -= TURN;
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

  // ------------------------------------------------------------------ drawing it
  /** the crank, in radians from its highest point. After a rest it is a little early, and the clock catches up with it */
  const crank = (t: number): number => Math.PI + ((t - LOWEST) / TURN) * TAU + early.x;
  const early = new Spring(0, 0, 1);
  const wrist = (a: number): number => gear.y + crankR * Math.cos(a) - Math.sqrt(reach * reach - (crankR * Math.sin(a)) ** 2);

  function showPress(a: number): number {
    wheel.rotation.z = -a;
    drive.rotation.z = meshed(-a - turns * TAU, gear.teeth, pinion, lean);
    chain.run((drive.rotation.z * COGS * chain.loop.long) / chain.count / TAU);
    rod.position.set(pressX + crankR * Math.sin(a), gear.y + crankR * Math.cos(a), rodZ);
    rod.rotation.z = Math.asin((-crankR * Math.sin(a)) / reach);
    const y = wrist(a) - wristAt;
    pressed.position.y = y;
    springs.scale.z = (y - raised + springLen) / springLen;
    return y;
  }

  /** how far the larger model's token for a nest has come out of the beam into its window */
  const shown = (i: number, t: number): number => ramp(LOWEST - SHOW + i * WAVE, LOWEST - SHOW + 0.9 + i * WAVE, t);

  /** where the carriage is */
  function carriageX(t: number): number {
    if (t <= go) return mix(parkX, nestX(0), glide(t, go, HAUL.soft));
    const i = Math.min(step.drafted.length - 1, Math.floor((t - go) / BEAT));
    const since = t - arrives(i) - STAY;
    if (i < step.drafted.length - 1) return nestX(i) + pitch * glide(since, BEAT - STAY, 0.32);
    const way = nestX(i) - parkX;
    return nestX(i) - way * glide(since, lasting(way / pitch, HAUL.speed, HAUL.soft), HAUL.soft);
  }

  function draw(f: Frame, all: boolean): void {
    const t = clock;
    const a = crank(t);
    const die = showPress(a);
    const cx = carriageX(t);
    carriage.position.x = light.x = cx;
    windows.y = die + pane / 2;
    for (let i = 0; i < 2; i++) {
      const dx = i ? cogX : -cogX;
      cogs.pose(i, dx, cogY - table, front + 0.5, 0, 0, rolling(cx + dx, cog.r, cog.teeth, Math.PI / 2));
    }

    run(t);
    const leaving = ramp(at.clear, at.clear + CLEAR, t);
    // new tiles grow where nobody sees it, in the hopper and in the beam of the platen
    const made = mix(0.2, 1, ramp(0, 0.7, t));

    // the drafts: out of the hopper, into the nest, and then onto the tape or out of line
    for (let i = 0; i < DRAFTS; i++) {
      // the larger model's token comes through the last door that is open
      const last = own >= 0 && i === Math.min(step.accepted, DRAFTS - 1);
      const shuts = last ? at.own + 0.75 : opens(i) + AHEAD + 0.5;
      const open = last || i < step.accepted ? ramp(opens(i), opens(i) + DOOR, t) - ramp(shuts, shuts + DOOR, t) : 0;
      doors.pose(i, nestX(i), table - 0.5, lane, (open * Math.PI) / 2, 0, 0);
      // a draft that is tipped back goes down and into the wall at the end, and its seat comes back empty
      const out = i >= step.accepted && i < step.drafted.length;
      const wait = LOWEST + TIPS + (i - step.accepted) * WAVE;
      const tip = out ? ramp(wait, wait + TIP, t) : 0;
      const empty = sank[i] ? 1 - ramp(0, go, t) : 0;
      const full = out ? leaving : 0;
      const tilt = tip * 0.66 + full * 1.24 + empty * 1.9;
      const sunk = (full + empty) * fit(86, 65);
      seats.pose(i, nestX(i), armY - sunk, armZ, -tilt, 0, 0);
      if (i >= step.drafted.length || (cleared && !out)) continue;
      const tileAt = drafts[i]!;
      const set = arrives(i) - 0.1;
      const x = t < arrives(i) ? cx : nestX(i);
      const near = (carryZ - mid) * (1 - ramp(set, set + SET, t));
      if (!out && t >= opens(i) + AHEAD + SINK) carry(tileAt, on(base + i));
      else if (!out || t < LOWEST + TIPS) {
        const down = out ? 0 : ramp(opens(i) + AHEAD, opens(i) + AHEAD + SINK, t);
        put(tileAt, x, mix(nestY, tapeY, down) + (1 - ramp(set - SET, set, t)) * (tile.h + 6), mid + near, 0, 0, made);
      } else {
        const y = nestY - armY;
        const z = mid - armZ;
        const c = Math.cos(tilt);
        const d = Math.sin(tilt);
        put(tileAt, x, armY - sunk + y * c + z * d, armZ + z * c - y * d, -tilt);
        tint(tileAt, HUE.gray, Math.max(tip * 0.45, step.drafted[i] === end ? 0.5 : 0));
      }
    }

    // the larger model's tokens come down in the windows with the platen, and go up again
    const away = bonus() ? ramp(at.extra - 0.5, at.extra + 0.25, t) : leaving;
    for (let i = 0; i < DRAFTS; i++) put(i, nestX(i), die + pane / 2 + (i < step.accepted ? 1 - shown(i, t) + away : 1) * (tile.h + 6), mid);
    if (own >= 0 && !cleared) {
      if (t >= at.own + LOWER) carry(own, on(base + step.accepted));
      else {
        const window = die + pane / 2 + (bonus() ? 1 : 1 - shown(step.accepted, t)) * (tile.h + 6);
        put(own, nestX(Math.min(step.accepted, DRAFTS - 1)), mix(window, tapeY, ramp(at.own, at.own + LOWER, t)), mid, 0, 0, made);
      }
    }
    // that of the step before stays red until the next one comes, and is a token like any other then
    if (old >= 0) {
      const k = ramp(LOWEST - SHOW - 0.6, LOWEST - SHOW + 0.6, t);
      tint(old, k < 0.5 ? HUE.red : HUE.gray, k < 0.5 ? 1 - k * 2 : oldId === end ? k - 0.5 : 0);
      if (k === 1) old = -1;
    }

    // the text so far
    for (let n = 0; n < text.length; n++) {
      const i = text[n]!;
      if (i < 0) continue;
      const u = on(first + n);
      const lift = lifted[i]!;
      lift.to = f.pointer.over && Math.abs(f.pointer.x - u) < pitch / 2 && Math.abs(f.pointer.y - tapeY) < tile.h / 2 ? 7 : 0;
      carry(i, u, all ? lift.set(lift.to).x : lift.step(f.dt));
    }
    // (the front of the tape runs to the left)
    const spin = (-now * pitch) / roller;
    rollers.pose(0, tapeL, wheelY, axisZ, UPRIGHT[0], spin, 0).pose(1, tapeR, wheelY, axisZ, UPRIGHT[0], spin, 0);
    const lap = cleats.max * pitch;
    for (let i = 0; i < cleats.max; i++) {
      // one that leaves the tape on the left comes back on the right
      const u = on(i - 0.5) - tapeL + gone;
      const x = u - Math.floor(u / lap) * lap + tapeL - gone;
      if (x > tapeR + gone) cleats.at(i, 0, 0, -900, 0);
      else {
        along(x, lane + fit(4.5, 3) - axisZ);
        cleats.pose(i, spot.x, tapeY, spot.z, 0, spot.turn, 0);
      }
    }

    bars.step(f.dt, all);
  }

  /** the tokens of this step that lie on the tape by now */
  const passed = (): number => (clock >= (bonus() ? at.extra : at.clear) - 0.25 ? step.accepted : 0) + (own >= 0 && clock >= at.clear - 0.25 ? 1 : 0);
  /** What the bars say at this moment of the step. They are told only when it changes. */
  const told = [-1, -1, -1];
  function report(t: number): void {
    const verdict = t >= LOWEST + 0.2 ? step.accepted : t > go ? -1 : told[0]!;
    // (a bar has turned when the tiles it counts have come to rest)
    const total = written + passed();
    const passes = strokes + (t >= LOWEST ? 1 : 0);
    if (verdict !== told[0]) bars.show(0, verdict < 0 ? '' : `${verdict} of ${step.drafted.length}`);
    if (total !== told[1]) bars.show(1, String(total));
    if (passes !== told[2]) bars.show(2, String(passes));
    told[0] = verdict;
    told[1] = total;
    told[2] = passes;
  }

  // ------------------------------------------------------------------ what its parts say
  const light = k.tell({ x: parkX, y: table + tile.h + hopper.h / 2, z: carryZ + tile.t / 2, w: hopper.w, h: hopper.h + fit(24, 16), name: 'Small model', plain: 'A quick, simple model that guesses the next few tokens. A tap changes how many.', exact: () => `Bigram table, ${pairs.size} token pairs. Drafts up to ${wish.drafts} at a time.` });
  k.tell({ x: pressX, y: crownY + (crownTop - crownY) / 2, z: front, w: half * 2, h: crownTop - crownY, name: 'Larger model', plain: 'The model from the first screen. One turn of the crank is one check of all drafts.', exact: `${params.toLocaleString('en-US')} weights. One pass scores every drafted position.` });
  const windows = k.tell({ x: pressX, y: 0, z: front, w: bay, h: pane, name: 'Its own choices', plain: 'What the larger model would write at each place, right above the draft.', exact: 'Greedy decoding: the highest logit at each position' });
  k.tell({ x: pressX, y: nestY, z: mid + tile.t / 2, w: bay, h: tile.h, name: 'Drafted tokens', plain: 'Guesses wait here for the check. All up to the first wrong one are kept.', exact: 'Everything after the first mismatch is thrown away.' });
  k.tell({ x: (left + right) / 2, y: tapeY, z: front - 4, w: k.w - fit(24, 16), h: tile.h, name: 'The text', plain: 'What has been written so far. A tap here begins another text.', exact: 'Same text as the larger model alone, in fewer passes' });
  const counts = [
    ['Accepted', 'How many of the drafted tokens the larger model kept.', 'Length of the longest matching prefix'],
    ['Tokens', 'How many tokens of this text have been written.', 'Accepted drafts, and one token of its own per pass'],
    ['Passes', 'How many times the larger model had to run for them.', () => `${((written + passed()) / Math.max(1, strokes + (clock >= LOWEST ? 1 : 0))).toFixed(1)} tokens per pass so far. Without drafts: 1.0`],
  ] as const;
  counts.forEach(([name, plain, exact], i) => k.tell({ x: boardX, y: barY(i), z: fit(20, 12), w: boardW - fit(16, 8), h: bar.h + fit(12, 8), name, plain, exact }));

  /** The line under the instrument: one for each part of a step. */
  let part = '';
  function speak(t: number): void {
    const now = t < at.back ? 'draft' : t < LOWEST + 0.3 ? 'check' : 'keep';
    if (now === part) return;
    part = now;
    const n = step.drafted.length;
    const kept = step.accepted;
    if (now === 'draft') return k.say(`The small model drafts ${COUNT[n]} ${n === 1 ? 'token' : 'tokens, one after the other'}.`);
    if (now === 'check') return k.say(n === 1 ? 'The larger model checks the draft in one pass.' : `The larger model checks ${n === 2 ? 'both' : `all ${COUNT[n]}`} in one pass.`);
    const which = kept === 0 ? (n === 1 ? 'does not keep it' : 'keeps none of them') : `keeps ${kept < n ? `the first ${kept === 1 ? 'one' : COUNT[kept]}` : n === 1 ? 'it' : n === 2 ? 'both' : `all ${COUNT[n]}`}`;
    k.say(`The larger model ${which}${own < 0 ? '. The text is done.' : ` ${kept === 0 ? 'but' : 'and'} adds its own token, in red.`}`);
  }

  function advance(dt: number): void {
    think();
    // (after a tap it runs a third faster)
    pace = ease(pace, hurry ? 1.35 : 1, 2.5, dt);
    clock += dt * pace;
    if (clock < at.clear) return;
    // (by now the next step has been worked out, or else it is done here, so that the press need not stop)
    if (!cleared) clear((ahead = thought()));
    if (clock >= TURN) finish(thought());
  }

  // the first step has been taken when the page opens, so the tape is not empty
  for (let piece = 0; !ahead; piece++) {
    if (piece % 2) await breathe();
    think();
  }
  const opening = thought();
  for (const id of opening.term ?? []) text.push(make(id, HUE.graphite));
  runs[0]!.from = runs[0]!.to = text.length;
  begin(opening);
  // the platen is on its way up, and the drafts that were kept are let down
  clock = LOWEST + 0.5;
  report(clock);
  bars.step(0, true);
  let settled = false;
  let eye: Eye = { x: 0, y: 0, z: 1200 };

  return {
    update(f) {
      if (f.calm) {
        // the first step with a rejected draft, when all of it is done, and the platen up
        if (settled) return false;
        settled = true;
        while (cleared || step.accepted === step.drafted.length) {
          const next = thought();
          if (!cleared) clear(next);
          finish(next);
        }
        clock = at.clear;
        early.set(0);
        early.set(TAU - (crank(clock) % TAU));
        report(clock);
        part = '';
        speak(clock);
        draw(f, true);
        return false;
      }
      settled = false;
      early.to = 0;
      early.step(f.dt);
      advance(f.dt);
      eye = f.eye;
      report(clock);
      speak(clock);
      draw(f, false);
      return true;
    },
    press(x, y) {
      const p = pointAt(x, y, light.z, eye);
      if (Math.abs(p.x - light.x) < light.w / 2 && Math.abs(p.y - light.y) < light.h / 2) {
        wish.drafts = (wish.drafts % DRAFTS) + 1;
        k.say(`The small model will draft ${wish.drafts === 1 ? 'one token' : `up to ${COUNT[wish.drafts]} tokens`} at a time.`);
      } else if (y < bedY) {
        if (!ahead?.term) {
          wish.next = true;
          // (once the tape has moved on, the next step is settled)
          if (!cleared) ahead = null;
        }
        k.say(`Another text begins after ${ahead && !ahead.term ? 'the next' : 'this'} step.`);
      }
      hurry = true;
    },
  };
}

export default { ...SIZE.m, pace: 1.7, build } satisfies RigModule;
