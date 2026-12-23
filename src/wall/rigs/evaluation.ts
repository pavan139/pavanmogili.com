/**
 * Evaluation: test cases, their known answers, and the gate in front of the release.
 *
 * Cases come down the magazine in pairs. The gray tile holds the known answer and the white tile
 * holds the case, both as a field of pins that stand up or lie low. In the comparator two sets of
 * feelers rest on the two fields at once, so both patterns show again on its face, and the dial
 * shows how far they differ. A pair that agrees runs on to the release. One case in four carries
 * a planted fault, a red pin at the wrong height: the needle swings out, the gate drops in front
 * of the release, and the case is taken out to the tray before the gate goes up again.
 *
 * A click on a pin of a waiting case plants a fault there. A click anywhere else brings on the
 * next case. The patterns come from repeatable dice; the reading of the dial and the two counts
 * are worked out from them as the machine runs.
 */
import { circle, rrect, type V2 } from '../build';
import { SIZE, clamp, dice, ease, mix, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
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
/** pairs in view: leaving, in the comparator, waiting, next, and under the cover */
const PAIRS = 5;
/** places in the tray for cases that were taken out; the last one is out of sight in the box */
const TRAY = 3;

/** Seconds from the moment a case is in the comparator until each thing starts. */
const GOOD = { press: 0.3, lift: 0.95, move: 1.3, end: 2.3 };
const BAD = { press: 0.3, swing: 0.62, drop: 1.15, lift: 3.9, eject: 4.2, open: 5.3, move: 6.1, end: 7.1 };
/** Seconds that the head, the gate, and the way from the comparator to the release take. */
const PRESS = 0.3;
const FALL = 0.5;
const LEAVE = 1.9;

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

/** Pins that stand up in the case and not in the answer, less those that are missing. */
const difference = (c: Case): number => c.got.reduce((sum, up, i) => sum + Number(up) - Number(c.answer[i]), 0);

/** 0 to 1 as something heavy falls, with one small bounce at the end. */
const falling = (k: number): number => {
  if (k <= 0.72) return (Math.max(0, k) / 0.72) ** 2;
  const u = clamp((k - 0.72) / 0.28);
  return 1 - 0.12 * u * (1 - u);
};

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
  const flips = new Flips(k, 3, { w: flipW, h: flipH, px: flipPx, time: 0.36 });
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

  // ------------------------------------------------------------------ the cases
  const deep = high + 6 * u;
  const field = (n: number) => k.copies(n * PINS, (b) => void b.cyl(L.pin, deep, M.white, { at: [0, 0, -deep], segs: 14, bevel: 1.1 * u }));
  const answers = k.copies(PAIRS, (b) => void b.prism(rrect(tile, tile, 5 * u), thick, M.gray, { bevel: 1.2 * u }));
  const answerPins = field(PAIRS);
  const tiles = k.copies(PAIRS + TRAY, (b) => void b.prism(rrect(tile, tile, 5 * u), thick, M.white, { bevel: 1.2 * u }));
  const tilePins = field(PAIRS + TRAY);

  /** the case shown by each pair and by each white tile, and how far its pins stand out just now */
  const pairs: Case[] = [];
  const shown: Case[] = [];
  const stands = new Float32Array((PAIRS + TRAY) * PINS);
  const lifted = new Float32Array(PAIRS);
  /** the white tile in each pair, and in each place of the tray, the newest first */
  const inPair = [0, 1, 2, 3, 4];
  const inTray = [5, 6, 7];

  function paint(t: number): void {
    for (let i = 0; i < PINS; i++) tilePins.tint(t * PINS + i, HUE.red, shown[t]!.wrong === i ? 1 : 0);
  }
  function put(t: number, c: Case): void {
    shown[t] = c;
    for (let i = 0; i < PINS; i++) stands[t * PINS + i] = c.got[i] ? high : low;
    paint(t);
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
    for (let i = 0; i < PINS; i++) tilePins.at(t * PINS + i, x + pinX(i), y + pinY(i), z + thick + stands[t * PINS + i]!);
  }

  // the ribs of the belts: one belt feeds the comparator, the next carries on to the release
  const rib = k.small ? 11.75 : 17;
  const ribs1 = Math.ceil((comp - belt0) / rib) - 1;
  const ribs2 = Math.floor((tower0 + 10 - comp) / rib);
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
  /** seconds since the case came in, since the last pair left, and since a case was taken out */
  let clock = 0;
  let gone = GOOD.end - GOOD.move;
  let taken = 99;
  /** a click makes the machine run faster until the next case is in */
  let hurry = false;
  let first = true;
  let settled = false;

  const current = (): Case => pairs[now % PAIRS]!;
  const timing = (c: Case) => (c.wrong < 0 ? GOOD : BAD);

  /** The faulty case goes to the tray, and the oldest tile there comes back into use. */
  function takeOut(): void {
    current().out = true;
    const free = inTray.pop()!;
    inTray.unshift(inPair[now % PAIRS]!);
    inPair[now % PAIRS] = free;
    taken = 0;
  }

  /** The machine moves on by dt seconds. */
  function run(dt: number): void {
    const c = current();
    const at = timing(c);
    if (gone < LEAVE && gone + dt >= LEAVE && !pairs[(now - 1) % PAIRS]!.out) passed++;
    gone = clock < at.move && clock + dt >= at.move ? 0 : gone + dt;
    if (at === BAD && clock < BAD.swing && clock + dt >= BAD.swing) found++;
    clock += dt;
    taken += dt;
    if (at === BAD && !c.out && clock >= BAD.eject) takeOut();
    if (clock < at.end) return;
    clock -= at.end;
    now++;
    hurry = false;
    load(now + PAIRS - 2);
  }

  /** The belts with the pairs on them, and the tray. With `all`, everything goes to its place at once. */
  function drawCases(f: Frame, all: boolean): void {
    const at = timing(current());
    for (let q = 0; q < stands.length; q++) stands[q] = ease(stands[q]!, shown[Math.floor(q / PINS)]!.got[q % PINS] ? high : low, all ? 1e4 : 14, f.dt);

    const fed = ramp(at.move, at.end, clock);
    const left = ramp(0, LEAVE, gone);
    const drop = falling((clock - at.move - 0.42) / 0.55);
    const hidden = top - tile / 2 - 3;
    for (let j = -1; j < PAIRS - 1; j++) {
      const q = (now + j) % PAIRS;
      const over = f.pointer.over && (j === 1 || j === 2) && Math.abs(f.pointer.x - feed) < tile / 2 && Math.abs(f.pointer.y - lane - (j - 1) * stack) < row;
      lifted[q] = ease(lifted[q]!, over ? 5 * u : 0, all ? 1e4 : 12, f.dt);
      let x = feed;
      let y = lane - row / 2;
      let above = row;
      if (j < 0 || (j === 0 && clock >= at.move)) x = mix(comp, L.end, left);
      else if (j === 0) x = comp;
      else if (j === 1) x = mix(feed, comp, fed);
      else {
        y = mix(j === 2 ? y + stack : hidden, y + (j - 2) * stack, drop);
        // under the cover the two tiles of a pair lie one on the other
        if (j === 3) above = Math.min(row, hidden - y);
      }
      // a pair is out of sight from the end of its way on (when the next one leaves, `left` starts over)
      const z = j < 0 && (left >= 1 || clock >= at.move) ? -900 : belt + lifted[q]!;
      layAnswer(q, x, y + above, z);
      layTile(inPair[q]!, x, y, pairs[q]!.out ? -900 : z);
    }

    // a case that is taken out pushes the ones before it toward the box
    const pushed = ramp(0, 0.45, taken);
    layTile(inTray[0]!, comp, mix(lane - row / 2, L.tray, falling((taken - 0.25) / 0.5)), mix(belt, floor, ramp(0.25, 0.5, taken)));
    for (let q = 1; q < TRAY; q++) layTile(inTray[q]!, comp - L.shift * (q - 1 + pushed), L.tray, floor);

    // the belts run as far as the tiles do
    const run1 = (fed * (comp - feed)) % rib;
    const run2 = (left * (L.end - comp)) % rib;
    for (let i = 0; i < ribs1; i++) ribs.at(i, comp - (ribs1 - i) * rib + run1, lane, belt);
    for (let i = 0; i < ribs2; i++) ribs.at(ribs1 + i, comp + i * rib + run2, lane, belt);
  }

  /** The head with its feelers, the dial, the gate and what hangs on it. */
  function drawMachine(f: Frame, all: boolean): void {
    const c = current();
    const bad = c.wrong >= 0;
    const at = timing(c);
    const headZ = pressed + stroke * (1 - ramp(at.press, at.press + PRESS, clock) + ramp(at.lift, at.lift + PRESS, clock));
    head.position.set(comp, lane, headZ);
    const seen = bad && clock > BAD.swing && clock < BAD.lift + PRESS;
    for (let i = 0; i < PINS; i++) {
      // the pins hold the feelers up while the head goes on down
      feelers.at(i, comp + pinX(i), lane + row / 2 + pinY(i), Math.max(headZ + level, face + reach + (c.answer[i] ? high : low)));
      feelers.at(PINS + i, comp + pinX(i), lane - row / 2 + pinY(i), Math.max(headZ + level, face + reach + (c.got[i] ? high : low)));
      feelers.tint(PINS + i, HUE.red, seen && i === c.wrong ? 1 : 0);
    }
    // the dial keeps its reading until the gate opens again
    dial.show(0.5 + (bad && clock > BAD.swing && clock < BAD.open ? difference(c) : 0) / (RANGE * 2)).step(f.dt, all);

    // the counterweight goes up by as much as the gate comes down
    const down = bad ? falling((clock - BAD.drop) / FALL) - ramp(BAD.open, BAD.move, clock) : 0;
    const gateY = shut + travel * (1 - down);
    const weightY = shaft0 + 5 * u + travel * down;
    gate.position.y = gateY;
    weight.position.set(towerX, weightY, cableZ);
    cable.aim(0, mid, gateY + gateH, cableZ, mid, wheelY, cableZ);
    cable.aim(2, towerX, weightY + weightH, cableZ, towerX, wheelY, cableZ);
    for (let i = 0; i < 2; i++) wheels.pose(i, wheelX[i]!, wheelY, cableZ - 1.5 * u, 0, 0, (travel * down) / L.wheel);

    const closed = bad && clock > BAD.drop && clock < BAD.open + 0.4;
    lamp.glow(0, closed ? 1 : 0);
    flips.show(0, String(found)).show(1, closed ? 'shut' : 'open').show(2, String(passed)).step(f.dt, all);
  }

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the next fault has been found, and the gate is shut
        while (hurry || current().wrong < 0 || clock < BAD.drop + FALL || clock > BAD.lift) run(0.05);
      } else {
        settled = false;
        run(f.dt * (hurry ? 3 : 1));
      }
      const all = f.calm || first;
      first = false;
      drawCases(f, all);
      drawMachine(f, all);
      return !f.calm;
    },
    press(x, y) {
      settled = false;
      const j = y < lane + row ? 1 : 2;
      const dy = y - (lane + (j - 1) * stack);
      if (Math.abs(x - feed) > tile / 2 || Math.abs(dy) > row || clock >= timing(current()).move) {
        hurry = true;
        return;
      }
      // the pin nearest to the click; a second click on it takes the fault away again
      const column = clamp(Math.round((x - feed) / pitch + (SIDE - 1) / 2), 0, SIDE - 1);
      const line = clamp(Math.round((SIDE - 1) / 2 - (dy + row / 2) / pitch), 0, SIDE - 1);
      const pin = line * SIDE + column;
      const q = (now + j) % PAIRS;
      plant(pairs[q]!, pairs[q]!.wrong === pin ? -1 : pin);
      paint(inPair[q]!);
    },
  };
}

export default { ...SIZE.m, build } satisfies RigModule;
