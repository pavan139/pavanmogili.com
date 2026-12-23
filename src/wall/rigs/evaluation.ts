/**
 * Evaluation: test cases, their known answers, and the gate in front of the release.
 *
 * Cases come down the magazine in pairs. The gray tile holds the known answer and the white tile
 * holds the case, both as a field of pins that stand up or lie low. In the comparator two sets of
 * feelers rest on the two fields at once, so both patterns show again on its face, and the dial
 * shows how far they differ. A pair that agrees runs on to the release. One case in four carries
 * a planted fault, a red pin at the wrong height: the needle swings out, the gate comes down in
 * front of the release, and the case is taken out to the tray before the gate goes up again.
 *
 * A click on a pin of a waiting case plants a fault there. A click anywhere else brings on the
 * next case. The patterns come from repeatable dice; the reading of the dial and the two counts
 * are worked out from them as the machine runs.
 */
import { circle, rrect, type V2 } from '../build';
import { SIZE, Spring, clamp, dice, ease, mix, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Dial, Flips, lamps } from '../shared';
import { HUE, M } from '../surf';

/** pins on a tile, along a side and altogether */
const SIDE = 4;
const PINS = SIDE * SIDE;
/** cases in a round, and which of them carries the fault */
const ROUND = 4;
const FAULTY = 1;
/** the dial goes this many pins to either side of zero */
const RANGE = 2;
/** pairs in view: leaving, in the comparator, waiting, and next */
const PAIRS = 4;
/** places in the tray for cases that were taken out; the last one is out of sight in the box */
const TRAY = 3;

/**
 * When each thing begins, in seconds from the moment the belts set off with a case. Before that,
 * below zero, the head lifts off the case ahead of it, and if that one was wrong it is taken out
 * and the gate opens again. The step of a case ends when the head is about to lift off it.
 */
const GOOD = { lift: -0.45, end: 2.5 };
const BAD = { lift: -2.1, eject: -1.7, open: -0.8, swing: 1.95, drop: 2.55, end: 6.1 };
const PRESS = 1.3;
/** When the lowest tile of the stack comes down, and by how much each one follows the one below it. */
const SINK = 0.35;
const WAVE = 0.12;
/** Seconds that each thing takes: the two belts, a tile of the stack, the head, the gate, the tray. */
const TAKES = { feed: 1.25, leave: 2.15, sink: 1.15, head: 0.75, gate: 1.25, tray: 0.9 };

interface Layout {
  /** thickness of plates and bars, 1 in the wide slot */
  unit: number;
  /** a tile, the way from an answer to the case below it, and the pins: pitch, radius, height */
  tile: number;
  row: number;
  pitch: number;
  pin: number;
  high: number;
  /** the belt: its middle and half its width, and along it the magazine, the comparator, the end */
  lane: number;
  half: number;
  feed: number;
  head: number;
  end: number;
  /** the frame of the comparator, and its bars at the sides and at the top; the dial above it */
  frame: readonly [w: number, h: number, side: number, bar: number];
  dial: number;
  /** how wide the magazine is, and from where to where the gate and the tower go */
  magazine: number;
  bay: readonly [from: number, to: number];
  tower: readonly [from: number, to: number];
  bars: number;
  bar: number;
  guide: number;
  wheel: number;
  weight: readonly [r: number, h: number];
  /** the tray: its middle, and the way from one tile to the next */
  tray: number;
  shift: number;
  /** the lamp, the flip bars, and the sizes of print */
  lamp: number;
  flip: readonly [w: number, h: number, px: number];
  print: number;
  numerals: number;
  letters: number;
}

const WIDE: Layout = {
  unit: 1, tile: 60, row: 67, pitch: 13.4, pin: 4.7, high: 14,
  lane: -70, half: 71, feed: -271, head: -118, end: 252,
  frame: [112, 184, 13, 25], dial: 104, magazine: 78, bay: [0, 198], tower: [203, 310],
  bars: 6, bar: 11, guide: 12, wheel: 12, weight: [25, 40],
  tray: -198, shift: 78, lamp: 12, flip: [62, 28, 17], print: 14, numerals: 20, letters: 23,
};
const NARROW: Layout = {
  unit: 0.62, tile: 37, row: 42, pitch: 8.2, pin: 2.9, high: 9,
  lane: -42, half: 45, feed: -156, head: -62, end: 149,
  frame: [74, 120, 9, 18], dial: 66, magazine: 48, bay: [10, 114], tower: [118, 180],
  bars: 5, bar: 8, guide: 8, wheel: 8, weight: [16, 26],
  tray: -132, shift: 47, lamp: 7, flip: [38, 18, 12], print: 11, numerals: 14, letters: 14,
};

interface Case {
  /** which pins stand up in the known answer, and which in the case */
  answer: boolean[];
  got: boolean[];
  /** the pin with the planted fault, or -1 */
  wrong: number;
  /** it has been taken out */
  out: boolean;
}

/** Plants a fault: this one pin has the wrong height, and all others are right. */
function plant(c: Case, pin: number): void {
  c.wrong = pin;
  for (let i = 0; i < PINS; i++) c.got[i] = c.answer[i] !== (i === pin);
}

function caseOf(n: number): Case {
  const roll = dice(977 + n * 7919);
  const answer = Array.from({ length: PINS }, () => roll() < 0.42);
  const c: Case = { answer, got: [...answer], wrong: -1, out: false };
  if (n % ROUND === FAULTY) {
    // by turns a pin stands up that should not, and one is missing
    const missing = Math.floor(n / ROUND) % 2 === 0;
    const able = answer.flatMap((up, i) => (up === missing ? [i] : []));
    plant(c, able[Math.floor(roll() * able.length)]!);
  }
  return c;
}

/** Brings a length back into 0 to n, as a belt brings back its ribs. */
const wrap = (x: number, n: number): number => x - Math.floor(x / n) * n;

/** Pins that stand up in the case and not in the answer, less those that are missing. */
const difference = (c: Case): number => c.got.reduce((sum, up, i) => sum + Number(up) - Number(c.answer[i]), 0);

function build(k: Kit): Rig {
  const L = k.small ? NARROW : WIDE;
  const { unit: u, tile, row, pitch, high, lane, half, feed, head: comp } = L;
  const [bay0, bay1] = L.bay;
  const [tower0, tower1] = L.tower;
  const [weightR, weightH] = L.weight;
  const [flipW, flipH, flipPx] = L.flip;
  const s = k.still;
  const edge = -k.w / 2;
  const top = k.h / 2;
  const laneTop = lane + half;
  const laneBottom = lane - half;

  // ------------------------------------------------------------------ heights out of the page
  const floor = 8 * u;
  const belt = floor + 5 * u;
  const thick = 8 * u;
  const face = belt + thick;
  /** a pin that lies low, and what spans the belt: high enough to let the other pins pass */
  const low = 0.7;
  const clear = face + high + 3 * u;
  const cover = clear + 5 * u;
  const front = cover + 6 * u;

  // ------------------------------------------------------------------ the bed
  s.prism(rrect(bay1 - edge, laneTop + 7 + top, 5), floor, M.graphite, { at: [(bay1 + edge) / 2, (laneTop + 7 - top) / 2, 0], bevel: 1.2 });
  const belt0 = edge + 6;
  s.box(L.end - belt0, half * 2 - 8, belt - floor, { c: HUE.ink, r: 0.72, m: 0 }, { at: [(L.end + belt0) / 2, lane, (floor + belt) / 2], bevel: 0.8 });
  s.rod([belt0, laneBottom + 3, belt - 4 * u], [belt0, laneTop - 3, belt - 4 * u], 6 * u, M.rod);
  // the rails leave room for the cases to come down from the magazine, and out to the tray
  const rail = (from: number, to: number, y: number) => s.box(to - from, 5 * u, 13 * u, M.steel, { at: [(from + to) / 2, y, floor + 6.5 * u], bevel: 0.8 });
  rail(feed + tile / 2 + 9 * u, tower0, laneTop);
  rail(belt0, comp - tile / 2 - 5 * u, laneBottom);
  rail(comp + tile / 2 + 5 * u, tower0, laneBottom);
  rail(feed + L.magazine / 2, bay0 - 4 * u, L.tray - tile / 2 - 4 * u);

  // ------------------------------------------------------------------ covers and their print
  const windowAt = (x: number, y: number): V2[] => rrect(flipW + 6 * u, flipH + 5 * u, 2).map(([a, b]) => [a + x, b + y]);
  /** A cover plate on four posts. */
  const lid = (x: number, y: number, w: number, h: number, holes: V2[][] = []) => {
    s.prism(rrect(w, h, 4), front - cover, M.graphite, { at: [x, y, cover], bevel: 1.4 * u, holes });
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const px = x + i * (w / 2 - 7 * u);
        const py = y + j * (h / 2 - 7 * u);
        s.cyl(2.6 * u, cover - floor, M.rod, { at: [px, py, floor], segs: 8 });
        s.screw(px, py, front, 2.8 * u, M.steel);
      }
  };
  const print = (text: string, x: number, y: number, px = L.print, z = front) => s.label(text, px, { at: [x, y - px * 0.36, z], ink: 'light', align: 'center' });

  // the magazine: one case waits in the open, and the cover hides the next
  const stack = row * 2;
  const magazine0 = laneTop + 10;
  const lid0 = lane + stack + row / 2 + tile / 2 + 4 * u;
  s.prism(rrect(L.magazine, top - magazine0, 5), floor, M.graphite, { at: [feed, (top + magazine0) / 2, 0], bevel: 1.2 });
  for (const d of [-1, 1]) s.box(4 * u, top - magazine0 - 4, 22 * u, M.steel, { at: [feed + d * (tile / 2 + 4 * u), (top + magazine0) / 2, floor + 11 * u], bevel: 0.8 });
  lid(feed, (top + lid0) / 2, L.magazine, top - lid0);
  print('Test', feed, (top + lid0) / 2 + L.print * 0.62);
  print('cases', feed, (top + lid0) / 2 - L.print * 0.62);

  // along the bottom: how many faults were found, the state of the gate, how many cases passed
  const box1 = laneBottom - 6 * u;
  const flipY = (box1 - top) / 2 - L.print * 0.55;
  const captionY = flipY + flipH / 2 + L.print * 0.95;
  const boxY = (box1 - top) / 2;
  lid(feed, boxY, L.magazine, box1 + top, [windowAt(0, flipY - boxY)]);
  print('Faults', feed, captionY);

  // ------------------------------------------------------------------ the gate
  const mid = (bay0 + bay1) / 2;
  const bayW = bay1 - bay0;
  const sill1 = laneBottom - 3 * u;
  const wheelY = top - 6 * u - L.wheel;
  s.prism(rrect(tower1 - bay0, top - laneTop - 10, 5), floor, M.graphite, { at: [(tower1 + bay0) / 2, (top + laneTop + 10) / 2, 0], bevel: 1.2 });
  // the guides stand above the belt and bridge it, and a lip in front holds the gate in
  const guide1 = wheelY - 8 * u;
  const lipZ = clear + 3 * u;
  const lip = 54 * u - lipZ;
  for (const d of [-1, 1]) {
    const x = mid + d * (bayW / 2 - L.guide / 2 - 1);
    s.box(L.guide, guide1 - laneTop - 4, lipZ, M.black, { at: [x, (guide1 + laneTop + 4) / 2, lipZ / 2], bevel: 1 });
    s.box(L.guide + 5 * u, guide1 - sill1, lip, M.black, { at: [x - d * 2 * u, (guide1 + sill1) / 2, lipZ + lip / 2], bevel: 1.6 * u });
    s.box(1.8 * u, guide1 - sill1 - 8 * u, 1, M.steelY, { at: [x - d * 2 * u, (guide1 + sill1) / 2, lipZ + lip], bevel: 0.3 });
  }
  // the sill has a seat for the point of every bar
  const barX = (i: number) => (i - (L.bars - 1) / 2) * ((bayW - 2 * L.guide - L.bar - 8) / (L.bars - 1));
  const seat = 12 * u;
  const sill: V2[] = [[-bayW / 2, -top], [bayW / 2, -top], [bayW / 2, sill1]];
  for (let i = L.bars - 1; i >= 0; i--) sill.push([barX(i) + L.bar / 2 + 1.5, sill1], [barX(i), sill1 - seat], [barX(i) - L.bar / 2 - 1.5, sill1]);
  sill.push([-bayW / 2, sill1]);
  const stateX = bayW * 0.14;
  s.prism(sill, front, M.black, { at: [mid, 0, 0], bevel: 1.6 * u, holes: [windowAt(stateX, flipY)] });
  print('Gate', mid + stateX, captionY);
  const lamp = lamps(k, 1, L.lamp);
  lamp.at(0, mid - bayW * 0.23, flipY, front);

  const gateH = half * 2 + 17 * u;
  const shut = sill1 - seat + 1;
  const travel = laneTop - 5 * u - shut;
  const cableZ = 34 * u;
  const gate = k.part((b) => {
    const h = L.bar / 2;
    const z = belt + 1 + 24 * u;
    for (let i = 0; i < L.bars; i++) b.prism([[-h, seat], [0, 0], [h, seat], [h, gateH], [-h, gateH]], 24 * u, M.steelY, { at: [barX(i), 0, belt + 1], bevel: 1.3 * u });
    [0.19, 0.44, 0.69, 0.945].forEach((share, q) => {
      const y = gateH * share;
      b.box(bayW - 2 * L.guide - 4 * u, (q === 3 ? 17 : 10) * u, 7 * u, M.steel, { at: [0, y, z + 3 * u], bevel: 1.1 * u });
      for (let i = 0; i < L.bars; i++) b.cyl(3 * u, 2.4 * u, M.turned, { at: [barX(i), y, z + 6.5 * u], segs: 10 });
    });
    b.cyl(4.5 * u, 6 * u, M.turned, { at: [0, gateH - 2, cableZ], rot: [-Math.PI / 2, 0, 0], segs: 14 });
  });
  gate.position.x = mid;

  // ------------------------------------------------------------------ the tower with the counterweight
  const towerW = tower1 - tower0;
  const towerX = (tower0 + tower1) / 2;
  const shaft0 = laneTop + 7;
  const shaft1 = top - 9 * u;
  const shaft = rrect(weightR * 2 + 18 * u, shaft1 - shaft0, 6 * u).map(([x, y]): V2 => [x, y + (shaft0 + shaft1) / 2]);
  s.prism(rrect(towerW, k.h, 5), front - cover, M.graphite, { at: [towerX, 0, cover], bevel: 1.4 * u, holes: [shaft, windowAt(0, flipY)] });
  s.prism(rrect(towerW, shaft0 + top, 5), 2, M.black, { at: [towerX, (shaft0 - top) / 2, 0], bevel: 0.6 });
  // the wall toward the belt has an opening for the cases
  const wall = (x: number, from: number, to: number) => s.box(4 * u, to - from, cover, M.black, { at: [x, (from + to) / 2, cover / 2], bevel: 0.6 });
  wall(tower1 - 3 * u, -top + 4, top - 4);
  wall(tower0 + 3 * u, laneTop + 4, top - 4);
  wall(tower0 + 3 * u, -top + 4, laneBottom - 4);
  s.letters('Release', L.letters, 3 * u, M.white, { at: [towerX, lane - L.letters * 0.36, front], align: 'center', bevel: 0.5 });
  print('Passed', towerX, captionY);

  const weight = k.part((b) => {
    const h = weightH / 3;
    b.in({ rot: [-Math.PI / 2, 0, 0] }, (q) => {
      for (let i = 0; i < 3; i++) q.lathe([[0, i * h], [weightR, i * h], [weightR, (i + 1) * h - 1.6], [weightR / 2, (i + 1) * h - 1.6]], M.turned, { bevel: 1.2 * u, segs: 36 });
      q.lathe([[weightR * 0.3, weightH - 3], [weightR * 0.3, weightH + 5 * u], [0, weightH + 5 * u]], M.rod, { segs: 14 });
    });
  });
  const wheelX = [mid + L.wheel, towerX - L.wheel] as const;
  const wheels = k.copies(2, (b) => {
    const r = L.wheel;
    const holes = [0, 1, 2, 3, 4].map((i) => circle(r * 0.18, r * 0.58 * Math.cos(i * 1.2566), r * 0.58 * Math.sin(i * 1.2566), 10));
    b.prism(circle(r, 0, 0, 32), 3 * u, M.steel, { at: [0, 0, 3 * u], bevel: 0.7 * u, holes });
    b.lathe([[r, -3 * u], [r, 0], [r - 2 * u, 1.5 * u], [r - 2 * u, 3 * u]], M.turned, { segs: 32 });
    b.cyl(r * 0.26, 9 * u, M.turned, { segs: 12 });
  });
  for (const x of wheelX) s.cyl(3.4 * u, cableZ - 3 * u, M.rod, { at: [x, wheelY, 0], segs: 10 });
  const cable = k.copies(3, (b) => void b.cyl(1.7 * u, 1, M.rod, { bevel: 0, segs: 8 }));
  cable.aim(1, wheelX[0], wheelY + L.wheel, cableZ, wheelX[1], wheelY + L.wheel, cableZ);

  /** the flip bars: faults found, the state of the gate, cases passed */
  const flips = new Flips(k, 3, { w: flipW, h: flipH, px: flipPx });
  [feed, mid + stateX, towerX].forEach((x, i) => flips.at(i, x, flipY, front - flipH / 2 + 7 * u));

  // ------------------------------------------------------------------ the comparator
  const [frameW, frameH, side, bar] = L.frame;
  const frameZ = clear + 15 * u;
  s.prism(rrect(frameW, frameH, 8 * u), frameZ - clear, M.black, { at: [comp, lane, clear], bevel: 2 * u, holes: [rrect(frameW - side * 2, frameH - bar * 2, 4 * u)] });
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const x = comp + i * (frameW / 2 - side / 2 - 1);
      const y = lane + j * (frameH / 2 - side / 2 - 1);
      s.cyl(5 * u, clear, M.rod, { at: [x, y, 0], segs: 14 });
      s.screw(x, y, frameZ, 3.4 * u, M.steel);
    }
  const barMid = frameH / 2 - bar / 2 - 0.5;
  print(k.small ? 'Answer' : 'Known answer', comp, lane + barMid, k.small ? 11 : 12, frameZ);
  print(k.small ? 'Case' : 'Test case', comp, lane - barMid, k.small ? 11 : 12, frameZ);

  const dialY = top - 2 - L.dial;
  // each number stands a little above its stroke, where the needle does not cover it
  const marks = [-2, -1, 1, 2].map((v) => [0.5 + v / (RANGE * 2) - Math.sign(v) * 0.042, String(Math.abs(v))] as const);
  const dial = new Dial(k, { at: [comp, dialY, floor], r: L.dial, ticks: RANGE * 20, long: 5, marks, text: 'difference', px: L.numerals });
  dial.value.set(0.5);
  s.cyl(16 * u, floor, M.black, { at: [comp, dialY, 0] });
  const neck = lane + frameH / 2;
  s.cyl(6.5 * u, dialY - L.dial - neck + 8, M.rod, { at: [comp, neck - 4, clear + 5 * u], rot: [-Math.PI / 2, 0, 0], segs: 16 });

  /** where a pin stands in its field */
  const pinX = (i: number) => ((i % SIDE) - (SIDE - 1) / 2) * pitch;
  const pinY = (i: number) => ((SIDE - 1) / 2 - Math.floor(i / SIDE)) * pitch;
  /** A feeler lies almost level with the face of the head until a pin holds it up. */
  const headT = 16 * u;
  const level = headT + 0.8;
  const reach = headT + 11 * u;
  const pressed = face + low + reach - headT;
  const stroke = high + 13 * u;
  const headW = frameW - side * 2 - 3;
  const headH = frameH - bar * 2 - 3;
  const head = k.part((b) => {
    b.prism(rrect(headW, headH, 3 * u), headT, M.white, { bevel: 1.4 * u });
    // a dark ring marks the hole of every feeler
    for (const y of [row / 2, -row / 2]) for (let i = 0; i < PINS; i++) b.cyl(L.pin + 0.9 * u, 0.3, M.ink, { at: [pinX(i), y + pinY(i), headT], segs: 18, bevel: 0 });
    for (const i of [-1, 1]) for (const j of [-1, 1]) b.cyl(3 * u, 38 * u, M.rod, { at: [i * (headW / 2 - 5 * u), j * (headH / 2 - 5 * u), -38 * u], segs: 10 });
  });
  const feelers = k.copies(PINS * 2, (b) => void b.cyl(L.pin, reach, M.turned, { at: [0, 0, -reach], segs: 16, bevel: 1.3 * u }));
  /** where a feeler is held by a pin that stands up, and the px over which it comes to rest there */
  const held = face + reach + high;
  const soft = 5 * u;
  const feelerZ = (headZ: number, up: boolean): number => {
    const z = headZ + level;
    return !up || z > held + soft ? z : held + Math.max(0, z - held + soft) ** 2 / (4 * soft);
  };

  // ------------------------------------------------------------------ the cases
  const deep = high + 6 * u;
  /** so far down, a tile with its pins is behind the wall */
  const sunk = 45 * u;
  const field = (n: number) => k.copies(n * PINS, (b) => void b.cyl(L.pin, deep, M.white, { at: [0, 0, -deep], segs: 14, bevel: 1.1 * u }));
  const answers = k.copies(PAIRS, (b) => void b.prism(rrect(tile, tile, 5 * u), thick, M.gray, { bevel: 1.2 * u }));
  const answerPins = field(PAIRS);
  const tiles = k.copies(PAIRS + TRAY, (b) => void b.prism(rrect(tile, tile, 5 * u), thick, M.white, { bevel: 1.2 * u }));
  const tilePins = field(PAIRS + TRAY);

  /** the case shown by each pair and by each white tile, and how far its pins stand out just now */
  const pairs: Case[] = [];
  const shown: Case[] = [];
  const stands = Array.from({ length: (PAIRS + TRAY) * PINS }, () => new Spring(low));
  const lifted = Array.from({ length: PAIRS }, () => new Spring(0, 0, 120));
  /** the white tile in each pair, and in each place of the tray, the newest first */
  const inPair = [0, 1, 2, 3];
  const inTray = [4, 5, 6];

  /** A pin is as red as it is far from the height it should have. */
  function paint(i: number): void {
    const right = shown[Math.floor(i / PINS)]!.answer[i % PINS] ? high : low;
    tilePins.tint(i, HUE.red, Math.abs(stands[i]!.x - right) / (high - low));
  }
  function put(t: number, c: Case): void {
    shown[t] = c;
    for (let i = 0; i < PINS; i++) {
      stands[t * PINS + i]!.set(c.got[i] ? high : low);
      paint(t * PINS + i);
    }
  }
  function load(n: number): void {
    const c = caseOf(n);
    pairs[n % PAIRS] = c;
    put(inPair[n % PAIRS]!, c);
  }
  function layAnswer(q: number, x: number, y: number, z: number): void {
    answers.at(q, x, y, z);
    for (let i = 0; i < PINS; i++) answerPins.at(q * PINS + i, x + pinX(i), y + pinY(i), z + thick + (pairs[q]!.answer[i] ? high : low));
  }
  function layTile(t: number, x: number, y: number, z: number): void {
    tiles.at(t, x, y, z);
    for (let i = 0; i < PINS; i++) tilePins.at(t * PINS + i, x + pinX(i), y + pinY(i), z + thick + stands[t * PINS + i]!.x);
  }

  // the ribs of the belts: one belt feeds the comparator, the next carries on to the release
  // (each has one rib more than there is room for, and that one is on its way back)
  const rib = k.small ? 11.75 : 17;
  const ribs1 = Math.ceil((comp - belt0) / rib) + 1;
  const ribs2 = Math.ceil((L.end - comp) / rib) + 1;
  // (with sloping sides: an upright one, seen edge-on, can draw a thin line on the tile above it)
  const ribL = half * 2 - 14 * u;
  const ribEnd: V2[] = [[-1.7 * u, 0], [1.7 * u, 0], [0.8 * u, 2 * u], [-0.8 * u, 2 * u]];
  const ribs = k.copies(ribs1 + ribs2, (b) => void b.prism(ribEnd, ribL, M.black, { at: [0, ribL / 2, 0], rot: [Math.PI / 2, 0, 0] }));

  // ------------------------------------------------------------------ the sequence
  // three rounds were run before the first picture, so the tray and the counts have a past
  let now = ROUND * TRAY;
  let found = TRAY;
  // (the last of them is still on its way to the release)
  let passed = now - found - 1;
  inTray.forEach((t, q) => put(t, caseOf(now - ROUND * (q + 1) + FAULTY)));
  for (let j = -1; j < PAIRS - 1; j++) load(now + j);
  /** seconds since the belts set off with the present case; in the first picture it has come in */
  let clock = TAKES.feed;
  /** a click makes the machine run faster, and skip its rest, until it moves on to the next case */
  let hurry = false;
  let pace = 1;
  /** how red the feeler on the wrong pin is, and how bright the lamp */
  let red = 0;
  let light = 0;
  let first = true;
  let settled = false;

  const current = (): Case => pairs[now % PAIRS]!;
  const previous = (): Case => pairs[(now - 1) % PAIRS]!;
  const timing = (c: Case) => (c.wrong < 0 ? GOOD : BAD);
  /** from when on everything stands still, until the head lifts */
  const rests = (): number => (current().wrong < 0 ? PRESS + TAKES.head : BAD.drop + TAKES.gate);

  /** The faulty case goes to the tray, and the oldest tile there comes back into use. */
  function takeOut(): void {
    const q = (now - 1) % PAIRS;
    pairs[q]!.out = true;
    const free = inTray.pop()!;
    inTray.unshift(inPair[q]!);
    inPair[q] = free;
  }

  /** The machine moves on by dt seconds. */
  function run(dt: number): void {
    const c = current();
    const next = clock + dt;
    if (clock < TAKES.leave && next >= TAKES.leave && !previous().out) passed++;
    if (c.wrong >= 0 && clock < BAD.swing && next >= BAD.swing) found++;
    if (previous().wrong >= 0 && !previous().out && next >= BAD.eject) takeOut();
    clock = next;
    const { lift, end } = timing(c);
    if (clock < end) return;
    clock += lift - end;
    now++;
    hurry = false;
    load(now + PAIRS - 2);
  }

  /** The middle of a tile of the pair j: of the case (0), or of the answer above it (1). */
  function tileY(j: number, above: 0 | 1): number {
    const y = lane + (above - 0.5) * row;
    if (j < 1) return y;
    // the lower pair comes down into the lane, and the next one out of the cover, where its two
    // tiles lay one on the other
    const from = SINK + WAVE * ((j - 1) * 2 + above);
    return mix(j === 1 ? y + stack : top - tile / 2 - 3, y + (j - 1) * stack, ramp(from, from + TAKES.sink, clock));
  }

  /** The pair that waits at this place of the magazine, if there is one. */
  function pairAt(x: number, y: number): number | undefined {
    if (Math.abs(x - feed) > tile / 2 || y > lid0) return undefined;
    // (the one in the lane waits until the belts set off with it)
    for (let j = clock < 0 ? 0 : 1; j < PAIRS - 1; j++) if (Math.abs(y - (tileY(j, 0) + tileY(j, 1)) / 2) < row) return j;
    return undefined;
  }

  /** The belts with the pairs on them, and the tray. With `all`, everything goes to its place at once. */
  function drawCases(f: Frame, all: boolean): void {
    for (let i = 0; i < stands.length; i++) {
      const pin = stands[i]!;
      pin.to = shown[Math.floor(i / PINS)]!.got[i % PINS] ? high : low;
      if (pin.still) continue;
      if (all) pin.set(pin.to);
      else pin.step(f.dt);
      paint(i);
    }

    const fed = ramp(0, TAKES.feed, clock);
    const left = ramp(0, TAKES.leave, clock);
    const over = f.pointer.over ? pairAt(f.pointer.x, f.pointer.y) : undefined;
    for (let j = -1; j < PAIRS - 1; j++) {
      const q = (now + j) % PAIRS;
      const up = lifted[q]!;
      up.to = j === over ? 5 * u : 0;
      if (all) up.set(up.to);
      const x = j < 0 ? mix(comp, L.end, left) : j > 0 ? feed : mix(feed, comp, fed);
      // a new pair comes up from behind the wall, under the cover, and one that has left is gone
      const below = j < PAIRS - 2 ? 0 : sunk * (1 - ramp(GOOD.lift, SINK, clock));
      const z = j < 0 && left >= 1 ? -900 : belt + up.step(f.dt) - below;
      layAnswer(q, x, tileY(j, 1), z);
      if (!pairs[q]!.out) layTile(inPair[q]!, x, tileY(j, 0), z);
    }

    // the cases in the tray move up toward the box, and the one that is taken out follows them
    const { out } = previous();
    const shifted = out ? ramp(BAD.eject, BAD.eject + TAKES.tray, clock) : 1;
    const down = out ? ramp(BAD.eject + 0.25, BAD.eject + 0.35 + TAKES.tray, clock) : 1;
    // (it is over the belt for the first two thirds of its way)
    layTile(inTray[0]!, comp, mix(lane - row / 2, L.tray, down), mix(belt, floor, ramp(0.65, 1, down)));
    for (let q = 1; q < TRAY; q++) layTile(inTray[q]!, comp - L.shift * (q - 1 + shifted), L.tray, floor);
    if (out) {
      // the oldest one makes room in the box: it goes down behind the wall
      const below = ramp(BAD.eject, BAD.eject + 0.5, clock);
      layTile(inPair[(now - 1) % PAIRS]!, comp - L.shift * (TRAY - 1), L.tray, below < 1 ? floor - sunk * below : -900);
    }

    // The ribs run on as far as the tiles do, and go back to the start of their belt behind the wall.
    // (The second belt counts from the first fault found here, which is the one in the still picture.)
    const run1 = (now + fed) * (comp - feed);
    const run2 = (now - ROUND * TRAY - FAULTY + left) * (L.end - comp);
    for (let i = 0; i < ribs1; i++) {
      const x = comp - ribs1 * rib + wrap(i * rib + run1, ribs1 * rib);
      ribs.at(i, x, lane, x < belt0 ? -900 : belt);
    }
    for (let i = 0; i < ribs2; i++) {
      const x = comp + wrap(i * rib + run2, ribs2 * rib);
      ribs.at(ribs1 + i, x, lane, x > L.end ? -900 : belt);
    }
  }

  /** The head with its feelers, the dial, the gate and what hangs on it. */
  function drawMachine(f: Frame, all: boolean): void {
    const c = current();
    const before = previous();
    // the case before is under the head until the belts set off
    const under = clock < 0 ? before : c;
    const bad = under.wrong >= 0;
    const { lift } = timing(before);
    const headZ = pressed + stroke * (ramp(lift, lift + TAKES.head, clock) - ramp(PRESS, PRESS + TAKES.head, clock));
    head.position.set(comp, lane, headZ);
    const seen = bad && (clock < 0 ? clock < BAD.lift + TAKES.head / 2 : clock > BAD.swing);
    red = all ? Number(seen) : ease(red, Number(seen), 5, f.dt);
    for (let i = 0; i < PINS; i++) {
      // the pins hold the feelers up while the head goes on down
      feelers.at(i, comp + pinX(i), lane + row / 2 + pinY(i), feelerZ(headZ, under.answer[i]!));
      feelers.at(PINS + i, comp + pinX(i), lane - row / 2 + pinY(i), feelerZ(headZ, under.got[i]!));
      feelers.tint(PINS + i, HUE.red, i === under.wrong ? red : 0);
    }
    // the dial keeps its reading until the gate opens again
    const read = bad && (clock < 0 ? clock < BAD.open : clock > BAD.swing);
    dial.show(0.5 + (read ? difference(under) : 0) / (RANGE * 2)).step(f.dt, all);

    // the counterweight goes up by as much as the gate comes down
    const opening = before.wrong < 0 ? 0 : 1 - ramp(BAD.open, BAD.open + TAKES.gate, clock);
    const down = opening + (c.wrong < 0 ? 0 : ramp(BAD.drop, BAD.drop + TAKES.gate, clock));
    const gateY = shut + travel * (1 - down);
    const weightY = shaft0 + 5 * u + travel * down;
    gate.position.y = gateY;
    weight.position.set(towerX, weightY, cableZ);
    cable.aim(0, mid, gateY + gateH, cableZ, mid, wheelY, cableZ);
    cable.aim(2, towerX, weightY + weightH, cableZ, towerX, wheelY, cableZ);
    for (let i = 0; i < 2; i++) wheels.pose(i, wheelX[i]!, wheelY, cableZ - 1.5 * u, 0, 0, (travel * down) / L.wheel);

    // (the bar has turned when the gate arrives)
    const closed = down > 0.5;
    light = all ? Number(closed) : ease(light, Number(closed), 5, f.dt);
    lamp.glow(0, light);
    flips.show(0, String(found)).show(1, closed ? 'shut' : 'open').show(2, String(passed)).step(f.dt, all);
  }

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the next fault has been found, and the gate is shut
        while (hurry || current().wrong < 0 || clock < rests()) run(0.05);
      } else {
        settled = false;
        pace = ease(pace, hurry ? 2 : 1, 2.5, f.dt);
        run(hurry && clock >= rests() ? timing(current()).end - clock : f.dt * pace);
      }
      const all = f.calm || first;
      first = false;
      drawCases(f, all);
      drawMachine(f, all);
      return !f.calm;
    },
    press(x, y) {
      settled = false;
      const j = pairAt(x, y);
      if (j === undefined) {
        hurry = true;
        return;
      }
      // the pin nearest to the click; a second click on it takes the fault away again
      const column = clamp(Math.round((x - feed) / pitch + (SIDE - 1) / 2), 0, SIDE - 1);
      const line = clamp(Math.round((SIDE - 1) / 2 - (y - tileY(j, 0)) / pitch), 0, SIDE - 1);
      const pin = line * SIDE + column;
      const c = pairs[(now + j) % PAIRS]!;
      plant(c, c.wrong === pin ? -1 : pin);
    },
  };
}

export default { ...SIZE.m, build } satisfies RigModule;
