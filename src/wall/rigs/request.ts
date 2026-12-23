/**
 * The way of one request through an application that is built on a language model.
 *
 * A red carrier rides on two rails past four machines, and each of them puts something on it:
 *
 *  - Sources: three pages are let down out of the rack.
 *  - Model: the layers work one after the other, from the lowest up, and a word comes down the
 *    chute. The pins are the feed-forward units of the small model in src/lm, and they stand as
 *    high as they are active. The words are the first ones it writes when it is given a term
 *    from the list this instrument stands in.
 *  - Tools: the turret turns to one of its three heads, which leaves a result.
 *  - Check: the comparator measures what the carrier brings and leaves a bar on it that holds
 *    it together. Then it pushes the gate open.
 *
 * At the end of the track the load moves over to the white shelf: the answer is what the request
 * has picked up on its way. There everything rests for a moment. With the next request the answer
 * leaves through the hatch behind the shelf, and the carrier goes back for the first page.
 *
 * Where everything is follows from the clock alone (see `plan`), so nothing can get out of step.
 * A click on a page puts it into the next request, and any click lets this one finish faster.
 */
import { concepts } from '../../content';
import { loadModel } from '../../lm/load';
import type { StepView } from '../../lm/model';
import { type Builder, sector } from '../build';
import type { Print } from '../labels';
import { SIZE, clamp, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Dial, plate, type Spot, Track } from '../shared';
import { HUE, M } from '../surf';

/** The requests, in turn: the term the model is given, and the pages that are taken (of twelve). */
const REQUESTS = [
  { concept: 'time-then', pages: [1, 4, 8] },
  { concept: 'eval-gate', pages: [2, 6, 9] },
  { concept: 'cap-issue', pages: [3, 5, 10] },
] as const;
/** what goes on the carrier: this many pages and words */
const PAGES = 3;
const WORDS = 3;

/** Seconds: until the first request sets off, for each thing a machine does, and at the end of a round. */
const START = 0.25;
const LOWER = 0.65;
const THINK = 0.6;
const SLIDE = 0.8;
const TURN = 1.1;
const REACH = 0.55;
const TEST = 0.6;
const GATE = 0.9;
const GIVE = 0.85;
const PULL = 0.7;
const REST = 2;
/** the carrier sets off this much before what it waits for is down: nobody sees the last of it */
const HAND = 0.05;
/** the wave through the pins: from layer to layer, along a layer, and what one pin takes */
const WAVE = { layer: 0.12, along: 0.2, pin: 0.5 };
/**
 * What goes back to its place with the next request, while the carrier is on its way, takes a
 * second each: the answer through the hatch, the gate, the needle, and one page after the other.
 */
const RESET = { answer: 0.1, gate: 0.8, needle: 1.2, page: 1.9, next: 0.15 };
/** The carrier: px a second at its fastest, and the seconds until it is that fast. Then its long way back. */
const RIDE = { speed: 430, soft: 0.55 };
const RETURN = { speed: 540, soft: 1 };

/** The seconds it takes to go this far. */
const lasting = (px: number, { speed, soft }: typeof RIDE): number => Math.max(0.55, px > speed * soft ? px / speed + soft : 2 * Math.sqrt((px * soft) / speed));
/**
 * How much of the way is done after `t` of `time` seconds. Unlike with a ramp, which would be
 * twice as fast halfway as on average, there is a stretch at an even speed between the slow
 * start and the slow stop.
 */
function glide(t: number, time: number, soft: number): number {
  const a = Math.min(soft, time / 2);
  const k = clamp(t, 0, time);
  // (stopping is starting backwards)
  const s = Math.min(k, time - k);
  const part = (s < a ? (s / a) ** 3 * (a - s / 2) : s - a / 2) / (time - a);
  return k < time / 2 ? part : 1 - part;
}

/** What the small model writes for a term, and how active its units are at each word. */
interface Draft {
  words: string[];
  units: Float32Array;
}
async function write(terms: readonly string[]): Promise<{ drafts: Draft[]; layers: number; ff: number }> {
  const lm = await loadModel();
  const { layers, ff } = lm.config;
  const drafts = terms.map((term) => {
    lm.reset();
    let view: StepView | null = null;
    for (const id of lm.encode(term)) view = lm.feed(id);
    const words: string[] = [];
    const units = new Float32Array(WORDS * layers * ff);
    for (let w = 0; w < WORDS && view; w++) {
      // the units that led to a word are those of the token read before it
      units.set(view.mlp, w * layers * ff);
      words.push(lm.pieces[view.top[0]!]!.trim());
      view = lm.feed(view.top[0]!);
    }
    return { words, units };
  });
  return { drafts, layers, ff };
}

/** What a carrier brings to the end of the track. */
interface Load {
  pages: number[];
  /** each word, its place on the carrier, and its width */
  words: { print: Print; x: number; w: number }[];
  units: Float32Array;
  /** the head of the turret */
  tool: number;
}

interface Look {
  /** the size of details: rails, screws, the tools on the turret */
  u: number;
  /** type of the names of the machines, and of the request and the answer */
  px: number;
  big: number;
  /** heights of the three rows of the track, and the radius of its turns */
  rows: readonly [number, number, number];
  bend: number;
  /** the carrier; the shelf for the answer has the same size */
  car: { w: number; h: number };
  /** the rack: its height, the room for its name, how many documents, and a page */
  rack: { h: number; name: number; docs: number };
  page: { w: number; h: number; px: number };
  /** a word (type 0: too small to be printed), and where the first one begins */
  word: { h: number; px: number; x: number };
  /** the turned piece that a tool leaves, and its place on the carrier */
  piece: { r: number; x: number };
  /** heights of the machines on the second and the third row, and where they begin and end */
  second: readonly [y0: number, y1: number];
  third: readonly [y0: number, y1: number];
  tools: readonly [x0: number, x1: number];
  model: readonly [x0: number, x1: number];
  check: readonly [x0: number, x1: number];
  /** the pins of a layer: rows of them, their distance, and every how many units has one */
  pins: { rows: number; step: number; every: number };
  chute: number;
  /** the turret: its height, and how far its tools are from the axis */
  turret: { y: number; arm: number };
  /** the comparator, and the gate with the length of its arm and of the crank that turns it */
  dial: { x: number; y: number; r: number };
  gate: { x: number; y: number; long: number; crank: number };
}

const WIDE: Look = {
  u: 1, px: 15, big: 17,
  rows: [146, -55, -213], bend: 38,
  car: { w: 130, h: 25 },
  rack: { h: 52, name: 92, docs: 12 }, page: { w: 34, h: 38, px: 12.5 },
  word: { h: 18, px: 11, x: -40 }, piece: { r: 9.5, x: -51 },
  second: [-13, 117], third: [-171, -85],
  tools: [-310, -132], model: [-118, 178], check: [-174, 178],
  pins: { rows: 4, step: 5.95, every: 1 }, chute: 146,
  turret: { y: 45, arm: 61 },
  dial: { x: -62, y: -122, r: 34 }, gate: { x: 159, y: -147, long: 73, crank: 13 },
};
const NARROW: Look = {
  u: 0.66, px: 12, big: 12.5,
  rows: [96, -37, -138], bend: 26,
  car: { w: 80, h: 18 },
  rack: { h: 36, name: 62, docs: 9 }, page: { w: 26, h: 27, px: 11 },
  word: { h: 10, px: 0, x: -23.5 }, piece: { r: 5.2, x: -30.5 },
  second: [-9, 75], third: [-110, -58],
  tools: [-180, -79], model: [-73, 96], check: [-96, 96],
  pins: { rows: 3, step: 5, every: 2 }, chute: 74,
  turret: { y: 28, arm: 40 },
  dial: { x: -24, y: -81, r: 21 }, gate: { x: 84, y: -96, long: 47, crank: 8 },
};

async function build(k: Kit): Promise<Rig> {
  const d = k.small ? NARROW : WIDE;
  const { u, car, page, word, piece, rows } = d;
  const s = k.still;
  const W = k.w;
  const H = k.h;
  const base = 8 * u;
  const { drafts, layers, ff } = await write(REQUESTS.map((r) => concepts.find((c) => c.id === r.concept)!.term));

  /**
   * The plate of a machine, and its name on a block in the upper left corner. The block is as high
   * as the machine: from the side they lean together, and nothing comes in front of the name.
   */
  const mount = (name: string, [x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number], h = d.px * 1.4): void => {
    const top = 37 * u;
    const w = k.print(name, d.px, 600).w * d.px + d.px * 1.3;
    plate(s, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, { t: base, screws: false });
    s.box(w, h, top - base, M.graphite, { at: [x0 + w / 2, y1 - h / 2, (top + base) / 2], bevel: 1.4 * u });
    s.label(name, d.px, { at: [x0 + w / 2, y1 - h / 2 - d.px * 0.34, top], align: 'center', ink: 'light' });
  };

  // ------------------------------------------------------------------ the track: an S of three rows
  const side = W / 2 - car.w / 2 - 2 * u;
  /** where the carrier stands when it hands over, and the middle of the shelf */
  const shelfX = W / 2 - car.w / 2;
  const dockX = shelfX - car.w - 2 * u;
  const railZ = 12 * u;
  const gauge = 9 * u;
  const way = new Track(
    [
      [-W / 2 + 6 * u, rows[0], railZ],
      [side, rows[0], railZ],
      [side, rows[1], railZ],
      [-side, rows[1], railZ],
      [-side, rows[2], railZ],
      [dockX + car.w / 2 - 2 * u, rows[2], railZ],
    ],
    d.bend,
  );
  /**
   * Where the carrier is after each px of its way. Around the bends the points lie closer together,
   * so it takes them slower, and it stands on two axles, so it turns into them little by little.
   */
  const path: Spot[] = [];
  const axle = 15 * u;
  for (let q = 0; q <= way.length; ) {
    const [back, front] = [way.at(q - axle), way.at(q + axle)];
    const a = Math.atan2(front.y - back.y, front.x - back.x);
    // (it goes left in the second row, which is half a turn to the right here, never to the left)
    path.push({ x: (back.x + front.x) / 2, y: (back.y + front.y) / 2, z: 0, a: a > 1 ? a - Math.PI * 2 : a });
    const sight = 60 * u;
    const [from, here, to] = [way.at(q - sight), way.at(q), way.at(q + sight)];
    q += 1 / (1 + (0.8 * Math.hypot(from.x + to.x - 2 * here.x, from.y + to.y - 2 * here.y)) / sight);
  }
  const along = (c: number): Spot => {
    const a = path[Math.floor(c)]!;
    const b = path[Math.floor(c) + 1]!;
    const k = c % 1;
    return { x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), z: 0, a: mix(a.a, b.a, k) };
  };
  /** How far along its way it is when it stands at this x in this row. */
  const stop = (row: number, x: number): number => {
    let best = 0;
    let near = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const off = Math.hypot(path[i]!.x - x, path[i]!.y - rows[row]!);
      if (off < near) [best, near] = [i, off];
    }
    // (it stops to the fraction of a px, or what it is given would not fit its place)
    const { x: at } = path[best]!;
    return best + clamp((x - at) / (path[best + 1]!.x - at), -0.5, 0.5);
  };
  const home = stop(0, -side);
  const dock = stop(2, dockX);
  for (const e of [-1, 1]) s.tube(way.line(e * gauge), 3 * u, M.rod, { radial: 10 });
  const ties = Math.floor(way.length / (38 * u));
  for (let i = 0; i <= ties; i++) {
    const p = way.at(4 * u + (i / ties) * (way.length - 8 * u));
    s.box(6 * u, 30 * u, 5 * u, M.black, { at: [p.x, p.y, railZ - 5 * u], rot: [0, 0, p.a], bevel: u });
    s.cyl(3 * u, railZ - 7 * u, M.black, { at: [p.x, p.y, 0], segs: 10 });
  }

  // ------------------------------------------------------------------ what goes on the carrier, and where
  // (y is over the deck, which is at the height of the track)
  const deep = { from: 28 * u, to: 68 * u };
  const pageX = (j: number) => (j - 1) * (page.w + 4 * u);
  const pageY = page.h / 2 - 3 * u;
  const pageZ = 34 * u;
  const wordZ = 56 * u;
  const pieceZ = 50.5 * u;
  const pieceT = 11 * u;
  const bar = { w: car.w - 6 * u, h: 4.5 * u, z: 56 * u, deep: 17 * u };
  const barY = word.h + bar.h / 2;
  const loads: Load[] = drafts.map((draft, i) => {
    const prints = draft.words.map((text) => k.print(text, 11, 600));
    // the words fill the room between the piece and the end of the bar
    const gap = 1.6 * u;
    const room = bar.w / 2 - 4.5 * u - word.x - gap * (WORDS - 1);
    const margin = (room - prints.reduce((sum, print) => sum + print.w * word.px, 0)) / WORDS;
    let end = word.x - gap;
    const words = prints.map((print) => {
      const w = print.w * word.px + margin;
      end += gap + w;
      return { print, x: end - w / 2, w };
    });
    return { pages: REQUESTS[i]!.pages.map((p) => Math.floor((p * d.rack.docs) / 12)), words, units: draft.units, tool: i % 3 };
  });

  // ------------------------------------------------------------------ Sources: a rack of documents
  const { docs, name } = d.rack;
  const docPitch = (W - name - 4 * u) / docs;
  const docX = (i: number) => -W / 2 + name + (i + 0.5) * docPitch;
  const docY = H / 2 - 6 * u - page.h / 2;
  const latchY = docY - page.h / 2 - 2.8 * u;
  mount('Sources', [-W / 2, W / 2], [H / 2 - d.rack.h, H / 2], d.rack.h);
  for (let i = 0; i <= docs; i++) s.box(2.4 * u, page.h + 4 * u, 32 * u, M.steel, { at: [docX(i) - docPitch / 2, docY, base + 16 * u], bevel: 0.7 * u });
  for (let i = 0; i < docs; i++) {
    s.box(page.w, page.h - 1, 20 * u, M.card, { at: [docX(i), docY, base + 10 * u], bevel: 0.6 * u });
    for (let q = 1; q < 5; q++) s.box(page.w - 2, 0.5, 0.6 * u, M.gray, { at: [docX(i), docY - page.h / 2 + 0.4, base + q * 4 * u], bevel: 0 });
  }
  const topY = docY + page.h / 2 + 1.4 * u;
  s.rod([docX(0) - docPitch / 2, topY, 38 * u], [docX(docs) - docPitch / 2, topY, 38 * u], 1.6 * u, M.rod);
  const sheet = (b: Builder): void => {
    b.slab(page.w, page.h, 2.4 * u, M.paper, { r: 1.2 * u, bevel: 0.5 * u });
    for (let q = 0; q < 3; q++) b.box(page.w * (q === 2 ? 0.45 : 0.72), 1.8 * u, 0.4, M.gray, { at: [q === 2 ? -page.w * 0.135 : 0, -(1 + q * 6) * u, 2.5 * u], bevel: 0 });
  };
  /** the front page of every document: in the rack, on the carrier or on the shelf */
  const fronts = k.copies(docs, sheet);
  const numbers = Array.from({ length: docs }, (_, i) => k.print(String(i + 1), page.px, 700));
  const frontInk = k.prints(docs);
  /** the middle of the number on a page, from the middle of the page */
  const numberX = (n: Print) => (n.w * page.px) / 2 - page.w / 2 + 4 * u;
  const numberY = page.h / 2 - page.px * 0.7;
  const latches = k.copies(docs, (b) => void b.cyl(2.6 * u, 34 * u, M.rod, { segs: 12 }));

  // ------------------------------------------------------------------ Model: its layers and a chute for the words
  const units = Math.floor(ff / d.pins.every);
  const across = Math.ceil(units / d.pins.rows);
  const { step } = d.pins;
  const bandW = across * step + 5 * u;
  const bandH = d.pins.rows * step + 1.5 * u;
  const bandX = d.model[0] + 13 * u + bandW / 2;
  const bandGap = (d.second[1] - d.second[0] - d.px * 1.45 - 5 * u - layers * bandH) / (layers - 1);
  const bandY = (l: number) => d.second[0] + 5 * u + bandH / 2 + l * (bandH + bandGap);
  /** each layer stands farther out than the one below it, as on the first screen */
  const bandZ = (l: number) => base + (4 + l * 7) * u;
  const bandT = 5 * u;
  mount('Model', d.model, d.second);
  for (let l = 0; l < layers; l++) {
    s.slab(bandW, bandH, bandT, M.black, { at: [bandX, bandY(l), bandZ(l)], r: 2 * u, bevel: 0.8 * u });
    for (const e of [-1, 1]) s.box(4 * u, bandH - 4 * u, bandZ(l) - base, M.steel, { at: [bandX + e * (bandW / 2 - 6 * u), bandY(l), (bandZ(l) + base) / 2] });
  }
  const pins = k.copies(layers * units, (b) => void b.cyl(step * 0.4, 24 * u, M.plastic(0x5b5e63, 0.38), { at: [0, 0, -24 * u], segs: 8, bevel: 0.5 * u }));
  for (let i = 0; i < pins.max; i++) {
    const n = i % units;
    const l = Math.floor(i / units);
    pins.at(i, bandX + ((n % across) - (across - 1) / 2) * step, bandY(l) + ((d.pins.rows - 1) / 2 - Math.floor(n / across)) * step, 0);
  }

  const chuteTop = d.second[1] - 18 * u;
  const chuteH = chuteTop - d.second[0];
  const chuteY = d.second[0] + chuteH / 2;
  const chuteW = word.px ? 46 * u : 24;
  s.box(chuteW, chuteH, wordZ - 9 * u - base, M.black, { at: [d.chute, chuteY, (wordZ - 9 * u + base) / 2], bevel: u });
  for (const e of [-1, 1]) s.box(4 * u, chuteH + 4 * u, 20 * u, M.steelY, { at: [d.chute + e * (chuteW / 2 + 2 * u), chuteY, wordZ - 2 * u], bevel: u });
  const hopperY = d.second[1] - 12 * u;
  s.box(chuteW + 10 * u, Math.max(21 * u, word.h + 3), 46 * u, M.black, { at: [d.chute, hopperY, wordZ - 7 * u], bevel: 2 * u });
  s.screw(d.chute, hopperY, wordZ + 16 * u, 3.4 * u, M.steel);

  // ------------------------------------------------------------------ Tools: a turret with three heads
  const turretX = (d.tools[0] + d.tools[1]) / 2;
  const { y: turretY, arm } = d.turret;
  /** how far a head goes down to the carrier */
  const reach = turretY - arm - (rows[1] + piece.r);
  mount('Tools', d.tools, d.second);
  s.cyl(16 * u, 38 * u, M.black, { at: [turretX, turretY, base] });
  const turret = k.part((b) => {
    b.cyl(30 * u, 9 * u, M.turned, { at: [0, 0, -14 * u] });
    for (let q = 0; q < 12; q++) b.cyl(2 * u, 0.6, M.ink, { at: [25 * u * Math.cos((q * Math.PI) / 6), 25 * u * Math.sin((q * Math.PI) / 6), -5 * u], segs: 8, bevel: 0 });
    for (let q = 0; q < 3; q++) b.in({ rot: [0, 0, (q * Math.PI * 2) / 3] }, (c) => void c.box(18 * u, 18 * u, 17 * u, M.black, { at: [0, -22 * u, 0], bevel: 1.4 * u }));
    b.cyl(14 * u, 16 * u, M.turned, { at: [0, 0, -6 * u] });
    b.screw(0, 0, 10 * u, 6.4 * u, M.steel);
  }, { at: [turretX, turretY, wordZ] });
  /** the stem starts inside the hub, so that it is still in its socket when the head is out */
  const stem = (b: Builder): void => void b.cyl(4.6 * u, arm - 10 * u, M.rod, { rot: [Math.PI / 2, 0, 0], segs: 14 });
  // a lens, a keypad, and a drum of records
  const heads = [
    k.part((b) => {
      stem(b);
      b.lathe([[14 * u, 0], [14 * u, 19 * u], [10.8 * u, 19 * u], [10.2 * u, 15 * u]], M.turned, { at: [0, -arm, -10 * u] });
      b.cyl(10.4 * u, 16 * u, { c: 0x121417, r: 0.06, m: 0, k: 1 }, { at: [0, -arm, -10 * u] });
    }, undefined, turret),
    k.part((b) => {
      stem(b);
      b.slab(24 * u, 28 * u, 17 * u, M.white, { at: [0, -arm, -9 * u], r: 2.4 * u, bevel: u });
      b.box(17 * u, 5.6 * u, 0.6, M.ink, { at: [0, -arm + 9 * u, 8.2 * u], bevel: 0 });
      for (let q = 0; q < 9; q++) b.box(4.6 * u, 3.8 * u, 2.4 * u, M.black, { at: [((q % 3) - 1) * 6.2 * u, -arm + (1.8 - Math.floor(q / 3) * 5.5) * u, 8.8 * u], bevel: 0.6 * u });
    }, undefined, turret),
    k.part((b) => {
      stem(b);
      for (let q = 0; q < 3; q++) b.cyl(13 * u, 8.2 * u, M.white, { at: [0, -arm + (5 - q * 9.2) * u, 0], rot: [-Math.PI / 2, 0, 0], bevel: 1.2 * u, back: true });
      b.cyl(11 * u, 27 * u, M.ink, { at: [0, -arm - 13.5 * u, 0], rot: [-Math.PI / 2, 0, 0] });
    }, undefined, turret),
  ];
  const result = k.part((b) => {
    const { r } = piece;
    b.lathe([[r, 0], [r, pieceT], [r * 0.74, pieceT], [r * 0.7, pieceT - 1.6 * u], [r * 0.32, pieceT - 1.6 * u]], M.turned, { bevel: 0.8 * u });
    b.cyl(r * 0.33, pieceT - 3 * u, M.ink, { bevel: 0 });
  });

  // ------------------------------------------------------------------ Check: a comparator and a gate
  const { x: checkX, y: dialY, r: dialR } = d.dial;
  mount('Check', d.check, d.third);
  s.cyl(dialR * 0.5, 34 * u, M.black, { at: [checkX, dialY, base] });
  const dial = new Dial(k, { at: [checkX, dialY, 40 * u], r: dialR, ticks: 40, long: 5 });
  // the readings that pass
  s.in({ at: [checkX, dialY, dial.face + 0.2] }, (b) => void b.prism(sector(dialR * 0.46, dialR * 0.6, Dial.angle(0.59), Dial.angle(0.41)), 0.4, M.ink, { bevel: 0 }));
  /** the guide of the spindle, which also holds the next bar */
  const guideY = d.third[0] + 6 * u;
  s.box(bar.w + 7 * u, 13 * u, 27 * u, M.black, { at: [checkX, guideY, bar.z], bevel: 1.6 * u });
  for (const e of [-1, 1]) {
    s.box(9 * u, 18 * u, bar.z - base, M.black, { at: [checkX + e * (bar.w / 2 - 6 * u), guideY + 3 * u, (bar.z + base) / 2], bevel: 1.2 * u });
    s.screw(checkX + e * (bar.w / 2 - 6 * u), guideY, bar.z + 13.5 * u, 3 * u, M.steel);
  }
  /** how far it goes down */
  const stroke = guideY - (rows[2] + barY);
  const spindle = k.part((b) => void b.cyl(3.6 * u, 56 * u, M.rod, { rot: [-Math.PI / 2, 0, 0], segs: 14 }), { at: [checkX, guideY, 45 * u] });
  const clamps = k.part((b) => {
    b.box(bar.w, bar.h, bar.deep, M.steel, { bevel: 1.2 * u });
    for (const e of [-1, 1]) b.box(3 * u, 9 * u, bar.deep, M.steel, { at: [e * (bar.w / 2 - 1.5 * u), -3 * u, 0], bevel: u });
  });
  // The comparator opens the gate with a rod. The pin at its end slides in the slot of a crank,
  // which leans as far to the left when the gate is shut as to the right when it is open.
  const { x: gateX, y: gateY, long, crank } = d.gate;
  const rodY = gateY + crank;
  const rodZ = 44 * u;
  s.cyl(9 * u, 30 * u, M.black, { at: [gateX, gateY, base] });
  const gate = k.part((b) => {
    b.box(long, 9 * u, 8 * u, M.white, { at: [-long / 2 + 2 * u, 0, 6 * u], bevel: 1.4 * u });
    b.box(12 * u, 9.6 * u, 8.6 * u, M.ink, { at: [-long + 8 * u, 0, 6 * u], bevel: 1.4 * u });
    b.in({ rot: [0, 0, -Math.PI / 4] }, (c) => {
      c.slab(8.4 * u, crank * 1.6, 5 * u, M.steel, { at: [0, crank * 0.8, 0], r: 3.6 * u, bevel: 0.8 * u });
      c.slab(3 * u, crank * 0.56, 0.4, M.ink, { at: [0, crank * 1.21, 5 * u], r: 1.5 * u, bevel: 0 });
    });
    b.cyl(7.4 * u, 12 * u, M.turned);
    b.screw(0, 0, 12 * u, 4 * u, M.steel);
  }, { at: [gateX, gateY, 38 * u] });
  const rodL = gateX - crank - checkX;
  const link = k.part((b) => {
    b.cyl(2.8 * u, rodL, M.rod, { at: [-rodL, 0, 0], rot: [0, Math.PI / 2, 0], segs: 12 });
    b.cyl(1.4 * u, 7 * u, M.rod, { at: [0, 0, -2 * u], segs: 10 });
    b.ball(3.4 * u, M.rod, { at: [0, 0, 0] });
  });
  for (const q of [0.42, 0.72]) {
    const x = mix(checkX + dialR, gateX - crank, q);
    s.box(10 * u, 15 * u, rodZ + 7 * u - base, M.black, { at: [x, rodY, (rodZ + 7 * u + base) / 2], bevel: 1.4 * u });
    s.screw(x, rodY, rodZ + 7 * u, 2.8 * u, M.steel);
  }

  // ------------------------------------------------------------------ the shelf for the answer, and the hatch behind it
  const hatch = { w: car.w - 3 * u, h: page.h + 6 * u };
  s.in({ at: [shelfX, rows[2], 0] }, (b) => {
    b.box(car.w, car.h, deep.to - deep.from, M.white, { at: [0, -car.h / 2 - 1.5 * u, (deep.from + deep.to) / 2], bevel: 2.6 * u });
    b.box(car.w - 16 * u, car.h - 6 * u, deep.from, M.black, { at: [0, -car.h / 2 - 1.5 * u, deep.from / 2] });
    b.box(car.w - 6 * u, 2 * u, deep.to - 5 * u, M.steel, { at: [0, -u, deep.to / 2], bevel: 0.7 * u });
    b.label('Answer', d.big, { at: [0, -car.h / 2 - 1.5 * u - d.big * 0.33, deep.to], align: 'center', weight: 700 });
    // the hatch is as dark as an opening
    b.box(hatch.w, hatch.h, 1.6 * u, { c: 0x08090a, r: 1, m: 0 }, { at: [0, hatch.h / 2, 0.8 * u], bevel: 0 });
    b.box(car.w, 5 * u, 14 * u, M.white, { at: [0, hatch.h + 2.5 * u, 7 * u], bevel: 1.2 * u });
    for (const e of [-1, 1]) b.box(4 * u, hatch.h + 1, 14 * u, M.white, { at: [e * (car.w / 2 - 2 * u), hatch.h / 2, 7 * u], bevel: 1.2 * u });
  });

  // ------------------------------------------------------------------ the carrier
  const bogie = k.part((b) => {
    b.slab(46 * u, 26 * u, 5 * u, M.black, { at: [0, 0, 18 * u], r: 4 * u, bevel: 1.2 * u });
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.lathe([[5.4 * u, 0], [4 * u, 4 * u], [5.4 * u, 8 * u], [5.4 * u, 10 * u], [0, 10 * u]], M.turned, { at: [x * 15 * u, y * (gauge + 8 * u), 8 * u], segs: 16 });
    b.cyl(8 * u, 7 * u, M.turned, { at: [0, 0, 23 * u] });
  });
  const carrier = k.part((b) => {
    const mid = (deep.from + deep.to) / 2;
    b.box(car.w, car.h, deep.to - deep.from, M.red, { at: [0, -car.h / 2 - 1.5 * u, mid], bevel: 2.6 * u });
    b.box(car.w - 6 * u, 2 * u, deep.to - deep.from - 5 * u, M.steel, { at: [0, -u, mid], bevel: 0.7 * u });
    // two chocks keep a turned piece in its place
    for (const e of [-1, 1]) b.box(2.4 * u, 2.6 * u, pieceT, M.black, { at: [piece.x + e * 6 * u, 1.2 * u, pieceZ + pieceT / 2], bevel: 0.6 * u });
    b.label('Request', d.big, { at: [0, -car.h / 2 - 1.5 * u - d.big * 0.33, deep.to], align: 'center', ink: 'light', weight: 700 });
  });
  /** the end stop pushes the load over to the shelf */
  const pusher = k.part((b) => void b.box(4 * u, 15 * u, deep.to - deep.from - 6 * u, M.steel, { at: [0, 7.5 * u, (deep.from + deep.to) / 2], bevel: u }));
  const blocks = k.copies(WORDS, (b) => void b.box(18, word.h, 16 * u, M.white, { bevel: 1.4 * u }));
  const blockInk = k.prints(WORDS);

  // ------------------------------------------------------------------ the plan of a round
  let round = 0;
  let now = loads[0]!;
  let last: Load | null = null;
  let clock = 0;
  let pace = 1;
  let fast = false;
  /** the page that a click asked for */
  let wish = -1;
  /** the rides of the carrier: from when until when, and from where to where on its way */
  const rides: { at: number; end: number; from: number; to: number; soft: number }[] = [];
  /** when things begin */
  const when = { page: [0, 0, 0], think: [0, 0, 0], turn: 0, reach: 0, test: 0, gate: 0, give: 0, back: 0, end: 0 };

  /** What comes down is on its way already while the carrier rolls to its place under it. */
  function plan(): void {
    let t = round ? 0 : START;
    let place = round ? dock : home;
    rides.length = 0;
    const ride = (to: number) => {
      const how = round && !rides.length ? RETURN : RIDE;
      const time = lasting(Math.abs(to - place), { speed: how.speed * u, soft: how.soft });
      rides.push({ at: t, end: t + time, from: place, to, soft: how.soft });
      place = to;
      t += time;
    };
    now.pages.forEach((doc, j) => {
      ride(stop(0, docX(doc) - pageX(j)));
      when.page[j] = t - 0.3;
      t = when.page[j]! + LOWER - HAND;
    });
    now.words.forEach((w, j) => {
      ride(stop(1, d.chute - w.x));
      // (until the carrier has made room, the word before this one is in its way)
      const down = t + 0.24;
      when.think[j] = down - SLIDE - THINK;
      t = down - HAND;
    });
    ride(stop(1, turretX - piece.x));
    when.reach = t - 0.25;
    when.turn = when.reach - TURN + HAND;
    // the head has to be clear of what it leaves
    t = when.reach + REACH + 0.3;
    ride(stop(2, checkX));
    when.test = t - 0.25;
    when.gate = when.test + TEST;
    // the arm swings toward the carrier, and is out of its way before it gets there
    t = when.gate + 0.3;
    ride(dock);
    when.give = t - 0.1;
    when.back = when.give + GIVE + PULL;
    when.end = when.back + REST;
  }
  plan();

  // ------------------------------------------------------------------ drawing it
  /** a page under the pointer comes forward, and one that was clicked stays there; the turret stirs */
  const near = Array.from({ length: docs }, () => new Spring(0, 0, 120));
  const stir = new Spring(0, 0, 120);
  /** how far out a pin stands for a word, 0 to 1.3 */
  const level = (load: Load, w: number, i: number): number => clamp(load.units[(w * layers + Math.floor(i / units)) * ff + (i % units) * d.pins.every]!, 0, 1.3);

  function draw(f: Frame, all: boolean): void {
    const t = clock;
    const p = f.pointer;
    const soft = (s: Spring, to: number): number => {
      s.to = to;
      return all ? s.set(to).x : s.step(f.dt);
    };
    /** how much of its way back something has done that sets off at this moment of the round */
    const reset = (at: number): number => (last ? ramp(at, at + 1, t) : 1);

    let place = rides[0]!.from;
    for (const r of rides) if (t >= r.at) place = mix(r.from, r.to, glide(t - r.at, r.end - r.at, r.soft));
    const spot = along(place);
    bogie.position.set(spot.x, spot.y, 0);
    bogie.rotation.z = spot.a;
    carrier.position.set(spot.x, spot.y, 0);
    const over = ramp(when.give, when.give + GIVE, t);
    const pushed = over - ramp(when.give + GIVE, when.back, t);
    pusher.position.set(spot.x + (pushed - 0.5) * (car.w - 6 * u), spot.y, 0);

    // The load rides with the carrier until it moves over to the shelf. When the next round begins
    // it goes back through the hatch, and only then can the machines hand out the parts again.
    const load = last && t < RESET.answer + 1 ? last : now;
    const old = load !== now;
    const lx = old ? shelfX : spot.x + (shelfX - dockX) * over;
    const ly = old ? rows[2] : spot.y;
    const lz = old ? -reset(RESET.answer) * (wordZ + 40) : 0;
    /** what a machine gives away grows inside of it, where nobody sees it */
    const made = old ? 1 : reset(RESET.answer + 1);

    // Sources
    for (let i = 0; i < docs; i++) {
      const j = now.pages.indexOf(i);
      const was = last ? last.pages.indexOf(i) : -1;
      const at = j < 0 ? Infinity : when.page[j]!;
      let x = docX(i);
      let y = docY;
      let z: number = pageZ;
      let there = false;
      if (old && was >= 0) [x, y, z] = [lx + pageX(was), ly + pageY, z + lz];
      else if (t > at) {
        // down out of the rack, and only then over to its place, if that is not right under it
        const down = (t - at) / LOWER;
        x = mix(x, lx + pageX(j), ramp(0.5, 1, down));
        y = mix(y, ly + pageY, ramp(0, 1, down));
      } else {
        // the page behind one that was taken comes forward through the rack
        const out = was < 0 ? 1 : reset(RESET.page + (PAGES - 1 - was) * RESET.next);
        z = out ? mix(-40, z, out) : -900;
        there = out === 1;
      }
      const under = p.over && Math.abs(p.x - docX(i)) < docPitch / 2 && p.y > latchY;
      z += soft(near[i]!, there && (under || i === wish) ? 5 * u : 0);
      const n = numbers[i]!;
      fronts.at(i, x, y, z);
      frontInk.print(i, n, page.px, x + numberX(n), y + numberY, z + 2.4 * u + 0.3);
      const drawn = j < 0 ? 0 : ramp(at - 0.2, at + 0.3, t) - ramp(at + 0.4, at + 0.9, t);
      latches.at(i, docX(i), latchY, base - 34 * u * drawn);
    }

    // Model: a wave goes up through the layers and along each of them toward the chute, and the
    // pins take the values of the word that is being written
    for (let i = 0; i < pins.max; i++) {
      const l = Math.floor(i / units);
      const wait = l * WAVE.layer + (((i % units) % across) / across) * WAVE.along;
      let was = level(last ?? now, WORDS - 1, i);
      let v = was;
      for (let j = 0; j < WORDS; j++) {
        const next = level(now, j, i);
        v += (next - was) * ramp(when.think[j]! + wait, when.think[j]! + wait + WAVE.pin, t);
        was = next;
      }
      pins.lift(i, bandZ(l) + bandT + (1.6 + 14 * v) * u);
      pins.tint(i, HUE.white, clamp(v * 1.6));
    }
    load.words.forEach((w, j) => {
      const off = when.think[j]! + THINK;
      const x = old || t > off + SLIDE - HAND ? lx + w.x : d.chute;
      const y = mix(hopperY, ly + word.h / 2, old ? 1 : ramp(off, off + SLIDE, t));
      blocks.at(j, x, y, wordZ + lz, made).stretch(j, w.w - 18);
      if (word.px) blockInk.print(j, w.print, word.px, x, y, wordZ + lz + 8 * u + 0.3);
    });

    // Tools
    const busy = t > when.turn && t < when.reach + REACH * 2;
    const nudge = soft(stir, !busy && p.over && Math.hypot(p.x - turretX, p.y - turretY) < arm ? 0.09 : 0);
    turret.rotation.z = nudge - ((round - 1 + ramp(when.turn, when.turn + TURN, t)) * Math.PI * 2) / 3;
    const down = ramp(when.reach, when.reach + REACH, t) - ramp(when.reach + REACH, when.reach + REACH * 2, t);
    for (let q = 0; q < heads.length; q++) {
      const a = (q * Math.PI * 2) / 3;
      const out = q === now.tool ? down * reach : 0;
      heads[q]!.rotation.z = a;
      heads[q]!.position.set(out * Math.sin(a), -out * Math.cos(a), 0);
    }
    // the result is inside the tool until the head has touched the carrier
    const left = old || t >= when.reach + REACH;
    const a = turret.rotation.z + (now.tool * Math.PI * 2) / 3;
    const out = arm + down * reach;
    result.position.set(left ? lx + piece.x : turretX + out * Math.sin(a), left ? ly + piece.r : turretY - out * Math.cos(a), pieceZ + lz);
    result.scale.setScalar(made);

    // Check
    const pressed = ramp(when.test, when.test + TEST, t) - ramp(when.gate, when.gate + TEST, t);
    spindle.position.y = guideY - pressed * stroke;
    const held = old || t >= when.gate;
    clamps.position.set(held ? lx : checkX, held ? ly + barY : guideY - pressed * stroke, bar.z + lz);
    clamps.scale.setScalar(made);
    // the needle keeps its reading until the next request
    const read = last ? 1 - reset(RESET.needle) : 0;
    dial.needle.rotation.z = Dial.angle(0.5 * (read + ramp(when.test, when.gate, t)));
    const open = (last ? 1 - reset(RESET.gate) : 0) + ramp(when.gate, when.gate + GATE, t);
    gate.rotation.z = (1 - open) * (Math.PI / 2);
    link.position.set(gateX + crank * Math.tan(((open - 0.5) * Math.PI) / 2), rodY, rodZ);
  }

  /** The next request, with the page that was clicked. */
  function follow(): void {
    round++;
    last = now;
    now = loads[round % loads.length]!;
    if (wish >= 0 && !now.pages.includes(wish)) {
      const nearest = now.pages.reduce((a, b) => (Math.abs(b - wish) < Math.abs(a - wish) ? b : a));
      now = { ...now, pages: now.pages.map((doc) => (doc === nearest ? wish : doc)) };
    }
    wish = -1;
    clock = 0;
    fast = false;
    plan();
  }

  let first = true;
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        // the answer on its shelf, with everything the machines have added to it
        if (settled && !fast) return false;
        if (settled) follow();
        settled = true;
        fast = false;
        clock = when.back;
        draw(f, true);
        return false;
      }
      settled = false;
      // (after a click it runs at up to twice the speed)
      pace = ease(pace, fast ? 2 : 1, 2.5, f.dt);
      clock += f.dt * pace;
      if (clock > when.end) follow();
      draw(f, first);
      first = false;
      return true;
    },
    press(x, y) {
      fast = true;
      const doc = Math.round((x - docX(0)) / docPitch);
      if (y > latchY && doc >= 0 && doc < docs) wish = doc;
      // at rest there is nothing to wait for
      if (clock > when.back) clock = when.end;
    },
  };
}

export default { ...SIZE.m, build } satisfies RigModule;
