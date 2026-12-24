/**
 * Hard-negative retrieval: how much of the corpus an index has to open.
 *
 * The 96 documents lie in eight clusters, and here each cluster is a cup under a lid. The query is
 * the red ball in the middle. Its arm goes from cluster to cluster, nearest first, and each one it
 * has passed is open to the search. The counters show what the project measured for one, two and
 * all eight clusters: how much of the top five of exhaustive search was found, with which limit on
 * candidates, and with how many dot products. Nothing was measured in between, and there the
 * counters say "no data". With all eight open, the index is exhaustive search.
 *
 * What drives what: the brass pinion turns the large gear, and the cam and the arm sit on its shaft.
 * Half of the cam's edge is high. Every step turns it under one more roller, whose rod is pushed
 * outward and tips a lid open by the short lever under its hinge. The rods stay out for as long as
 * the high part is under them, and at the end of the turn their springs close the lids again. The
 * gear never stops: it only turns slowly where there are numbers to read.
 *
 * The cups are in the order in which they are probed. How many documents each one holds is not
 * recorded, so what lies in it is the top of a heap and not a count.
 *
 * Source: sources/readmes/hard-negative-retrieval.md, "Index setting" (the table).
 */
import { type Builder, circle, type V2, type V3 } from '../build';
import { LYING, standoff } from '../machine';
import { Cam, gearOutline, meshed, TAU } from '../mechanics';
import { clamp, dice, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M, type Surf } from '../surf';

const CLUSTERS = 8;
/** By the number of clusters searched: the README's table, with the shares rounded to two places. */
const MEASURED: Record<number, readonly [scored: string, found: string, compared: string]> = {
  1: ['up to 16', '0.74', '483'],
  2: ['up to 96', '0.92', '2,066'],
  8: ['up to 96', '1.00', '3,836'],
};

const RAD = Math.PI / 180;
const DECK = 6;
/** the shaft in the middle; the rods fan out from there, the first at the left, one every STEP */
const C = { x: 0, y: -45 };
const STEP = 22 * RAD;
const FIRST = Math.PI / 2 + 3.5 * STEP;
const angle = (i: number): number => FIRST - i * STEP;

/** the cups: how far out they stand, and their size */
const RING = 138;
const CUP = { r: 20.6, bore: 17, top: 25 };
/** the hinge of a lid, the lever under it, and how far a lid opens */
const HINGE = { at: 107, z: 29, lever: 7.2, open: 96 * RAD };
/** the way the lever's end moves is the lift of the cam */
const LIFT = 2 * HINGE.lever * Math.sin(HINGE.open / 2);

/** The cam: its slopes, and how far behind the front slope the edge stays high (as angles). */
const SLOPE = 19 * RAD;
const HIGH = STEP * 7.5 + 4 * RAD;
const FRONT = FIRST + STEP / 2;
const cam = new Cam((part) => {
  const behind = (((part * TAU - FRONT + SLOPE) % TAU) + TAU) % TAU;
  const wave = (v: number) => (1 - Math.cos(clamp(v) * Math.PI)) / 2;
  return LIFT * (wave((behind - SLOPE / 2) / SLOPE) - wave((behind - SLOPE - HIGH) / SLOPE));
}, 40, 4.5);
const GEAR = { teeth: 45, r: 58.5 };
const PINION = { teeth: 10, r: 13, at: -46 * RAD };
/** steps to a whole turn, after which every lid is closed again */
const WHOLE = TAU / STEP;

/** How many times faster than the seconds in this file it runs. */
const PACE = 2;
/**
 * Steps a second: slowly while one, two and all eight clusters are open, quickly over those between
 * them, and quickly while the lids close. A lid is open 0.6 of a step after the arm has set off for it.
 */
const SPEED = { slow: 0.36, opening: 1.8, closing: 2.3 };
const speedAt = (gone: number): number => {
  const opening = ramp(2.4, 3.6, gone) - ramp(6.7, 7.8, gone);
  const closing = gone > CLUSTERS ? ramp(8.4, 10, gone) - ramp(15.2, 17, gone) : 1 - ramp(15.2 - WHOLE, 17 - WHOLE, gone);
  return SPEED.slow + (SPEED.opening - SPEED.slow) * opening + (SPEED.closing - SPEED.slow) * closing;
};
/** What was measured is read from here on, and after a click on a cluster it turns at this speed for so many seconds. */
const READ = [0.7, 1.7, 7.7, WHOLE + 0.7] as const;
const CREEP = { speed: 0.18, time: 5 };

/** A document. No one sees a ball in a bowl from below, so it has no lower side. */
const BALL = 5.4;
const dome: V2[] = Array.from({ length: 4 }, (_, i) => {
  const a = (6 + 28 * i) * RAD;
  return [Math.cos(a) * BALL, Math.sin(a) * BALL];
});
const doc = (b: Builder, x: number, y: number, z: number): void => void b.lathe(dome, M.white, { at: [x, y, z], segs: 9 });

/** A plain block that stands on z0, for the many small parts whose edges are too fine to see. */
const block = (b: Builder, w: number, h: number, t: number, s: Surf, x: number, y: number, z0: number): void =>
  void b.prism([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], t, s, { at: [x, y, z0], bevel: 0, back: true });

function build(k: Kit): Rig {
  const s = k.still;
  const dirs = Array.from({ length: CLUSTERS }, (_, i) => [Math.cos(angle(i)), Math.sin(angle(i))] as const);
  const cups = dirs.map(([x, y]) => ({ x: C.x + x * RING, y: C.y + y * RING }));
  const rodZ = HINGE.z - HINGE.lever * 0.86;

  // ------------------------------------------------------------------ the plate, the cups and the guides of the rods
  plate(s, 0, 0, k.w, k.h, { t: DECK, screws: false });
  for (const c of cups) {
    s.lathe([[CUP.r, 0], [CUP.r, CUP.top - DECK - 1], [CUP.r - 1, CUP.top - DECK], [CUP.bore, CUP.top - DECK], [CUP.bore, 0]], M.turned, { at: [c.x, c.y, DECK], bevel: 0, segs: 24 });
    s.prism(circle(CUP.bore + 0.5, 0, 0, 20), 0.6, { c: HUE.ink, r: 0.85, m: 0 }, { at: [c.x, c.y, DECK], bevel: 0 });
  }
  const guide = { in: 77, out: 89 };
  const from = angle(CLUSTERS - 1) - 0.14;
  const to = FIRST + 0.14;
  const edge = (r: number): V2[] => Array.from({ length: 25 }, (_, i) => [r * Math.cos(mix(from, to, i / 24)), r * Math.sin(mix(from, to, i / 24))]);
  s.prism([...edge(guide.out), ...edge(guide.in).reverse()], 14, M.black, { at: [C.x, C.y, rodZ - 7], bevel: 1 });
  for (let i = 0; i < CLUSTERS; i++) {
    s.in({ at: [C.x, C.y, 0], rot: [0, 0, angle(i)] }, (b) => {
      b.cyl(4.2, guide.out - guide.in + 6, M.brass, { at: [guide.in - 3, 0, rodZ], rot: LYING, segs: 10, bevel: 0 });
      for (const d of [-1, 1]) block(b, 5, 3, HINGE.z + 3 - DECK, M.steel, HINGE.at, d * 7, DECK);
    });
    if (i === CLUSTERS - 1) break;
    // (between two rods, and not between all, a post that holds the arch)
    if (i % 2) continue;
    const a = angle(i) - STEP / 2;
    const [x, y] = [C.x + 83 * Math.cos(a), C.y + 83 * Math.sin(a)];
    standoff(s, x, y, DECK, rodZ - 7, 4);
    s.prism(circle(3.2, x, y, 6), 2.4, M.steel, { at: [0, 0, rodZ + 7], bevel: 0.5 });
  }

  // ------------------------------------------------------------------ gear, cam and arm on one shaft, and the pinion
  const camZ = rodZ - 5;
  s.cyl(16, 4, M.black, { at: [C.x, C.y, DECK], segs: 20 });
  const wheel = k.part(
    (b) => {
      b.prism(gearOutline(GEAR.teeth, GEAR.r), 6, M.gray, { at: [0, 0, DECK + 4], bevel: 0 });
      const holes = Array.from({ length: 6 }, (_, i) => circle(5.6, 26 * Math.cos((i / 6) * TAU), 26 * Math.sin((i / 6) * TAU), 12));
      // (a shade darker than other steel, so that it does not flash as it turns through the light)
      b.prism(cam.outline(72), 10, { ...M.steel, c: 0xb0b4b9, r: 0.35 }, { at: [0, 0, camZ], bevel: 0.8, holes });
      b.lathe([[14, 0], [14, 4], [10, 7], [10, 11], [0, 11]], M.turned, { at: [0, 0, camZ + 10], segs: 22, bevel: 0 });
      b.ball(11, M.red, { segs: 18, at: [0, 0, camZ + 27] });
      // the arm lies on the cam, with its tip over the roller that was lifted last
      const long = cam.base + LIFT - 3;
      b.in({ rot: [0, 0, FRONT + STEP / 2] }, (q) => {
        q.prism([[8, -4.4], [long - 4, -2.2], [long, 0], [long - 4, 2.2], [8, 4.4]], 4.5, M.red, { at: [0, 0, camZ + 10.4], bevel: 1 });
      });
    },
    { at: [C.x, C.y, 0] },
  );
  const apart = GEAR.r + PINION.r;
  const pin: V3 = [C.x + apart * Math.cos(PINION.at), C.y + apart * Math.sin(PINION.at), DECK + 3];
  s.cyl(9, 3, M.black, { at: [pin[0], pin[1], DECK], segs: 16 });
  const pinion = k.part(
    (b) => {
      b.prism(gearOutline(PINION.teeth, PINION.r), 8, M.brass, { bevel: 0.5 });
      b.cyl(5.4, 11, M.turned, { segs: 18, bevel: 0.7 });
      b.cyl(2.8, 14, M.rod, { segs: 6, bevel: 0.6 });
    },
    { at: pin },
  );

  // ------------------------------------------------------------------ rods, springs, lids and documents (built along x, outward)
  const rods = k.copies(CLUSTERS, (b) => {
    const end = HINGE.at - LIFT / 2 - cam.base - cam.roller;
    b.cyl(cam.roller, 8, M.brass, { at: [0, 0, -4], segs: 12, bevel: 0 });
    for (const z of [-6, 4.2]) block(b, 12, 6.4, 1.8, M.gray, 3, 0, z);
    block(b, 3.4, 11, 12, M.gray, 8.6, 0, -6);
    b.cyl(2.2, end - 9, M.rod, { at: [9, 0, 0], rot: LYING, segs: 7, bevel: 0 });
    block(b, 5, 5, 7, M.steel, end, 0, -3.5);
  });
  const TURNS = 5;
  const rings = k.copies(CLUSTERS * TURNS, (b) => {
    b.tube(Array.from({ length: 8 }, (_, i): V3 => [0, 4.8 * Math.cos((i / 8) * TAU), 4.8 * Math.sin((i / 8) * TAU)]), 1, M.rod, { closed: true, radial: 3 });
  });
  const lids = k.copies(CLUSTERS, (b) => {
    b.prism(circle(CUP.r - 1.2, RING - HINGE.at, 0, 24), 2.6, M.gray, { at: [0, 0, -1.6], bevel: 0.6, back: true });
    block(b, 14, 9, 2.6, M.gray, 6, 0, -1.6);
    b.cyl(1.8, 18, M.rod, { at: [0, 9, 0], rot: [Math.PI / 2, 0, 0], segs: 8, bevel: 0 });
    // the lever, straight down when the lid is half open
    b.in({ rot: [0, HINGE.open / 2, 0] }, (q) => block(q, 2.6, 3.6, HINGE.lever + 1.4, M.steel, 0, 0, -HINGE.lever - 1.4));
  });
  const heaps = k.copies(CLUSTERS, (b) => {
    for (let i = 0; i < 6; i++) doc(b, Math.cos((i / 6) * TAU) * BALL * 2, Math.sin((i / 6) * TAU) * BALL * 2, 0);
    for (let i = 0; i < 3; i++) doc(b, Math.cos((i * 4 + 1) * (Math.PI / 6)) * BALL * 1.155, Math.sin((i * 4 + 1) * (Math.PI / 6)) * BALL * 1.155, BALL * 1.5);
  });
  const roll = dice(5);
  cups.forEach((c, i) => heaps.pose(i, c.x, c.y, DECK + 3, 0, 0, roll() * Math.PI));

  // ------------------------------------------------------------------ the counters
  const cells = [
    { x: -127, y: -65, name: 'clusters open' },
    { x: -127, y: -103, name: 'documents scored' },
    { x: 127, y: -65, name: 'top five found' },
    { x: 127, y: -103, name: 'comparisons' },
  ];
  const wide = 82;
  const flips = new Flips(k, cells.length, { w: wide, h: 16, px: 12, weight: 650 });
  cells.forEach((c, i) => {
    flips.at(i, c.x, c.y, DECK + 9);
    for (const d of [-1, 1]) s.box(3, 9, 12, M.steel, { at: [c.x + d * (wide / 2 + 2.4), c.y, DECK + 6], bevel: 0.6 });
    s.label(c.name, 10.8, { at: [c.x, c.y + 13.5, DECK], ink: 'light', align: 'center', weight: 600 });
  });

  // ------------------------------------------------------------------ what they are, for whoever points at them
  k.tell({ x: C.x, y: C.y, z: camZ + 10, w: 78, h: 78, name: 'Cam', plain: 'One half of its edge is high. Each step brings that under one more rod.', exact: `${STEP / RAD} degrees a step, one turn a round` });
  k.tell({ x: C.x, y: C.y, z: camZ + 30, w: 34, h: 34, name: 'The query', plain: 'What is being searched for. Its arm goes to the nearest cluster first.', exact: 'Clusters ranked by centroid, nearest probed first' });
  const nearest = k.tell({ x: cups[0]!.x, y: cups[0]!.y, z: CUP.top, w: 44, h: 44, name: 'One cluster', plain: 'Documents with a similar meaning lie together, so most of them can be skipped.', exact: 'Spherical k-means++, 96 documents in 8 clusters' });
  const facts = [
    ['Clusters open', 'How many of the eight groups the search looks into.', 'Probes: 1, 2 and 8 were measured'],
    ['Documents scored', 'How many documents may be compared word by word, at the most.', 'Candidate limit; exact MaxSim reranking'],
    ['Top five found', 'How much of the full search’s top five is found. It does not say the answers are right.', 'Agreement recall@5 with exhaustive MaxSim'],
    ['Comparisons', 'How many pairs of words are compared for one query, on average.', 'Mean token dot products: 482.9, 2,066.3, 3,836'],
  ] as const;
  facts.forEach(([name, plain, exact], i) => k.tell({ x: cells[i]!.x, y: cells[i]!.y + 5, z: DECK + 18, w: wide, h: 30, name, plain, exact }));

  // ------------------------------------------------------------------ the search
  /** how far the arm has gone in this round, and the steps of the rounds before it */
  let gone = 0.1;
  let before = 0;
  /** where a click sends it (or -1), how much it follows that, and for how many seconds more it stays there */
  let wish = -1;
  const pull = new Spring(0, 0, 90);
  let stay = 0;
  let hold = 0;
  /** the closed lid under the pointer is lifted a crack, and its roller leaves the cam */
  const crack = cups.map(() => new Spring(0, 0, 60));
  let settled = false;

  function show(f: Frame, all: boolean): void {
    const turn = -(gone + before) * STEP;
    wheel.rotation.z = turn;
    pinion.rotation.z = meshed(turn, GEAR.teeth, PINION.teeth, PINION.at);
    let open = 0;
    dirs.forEach(([cx, cy], i) => {
      const a = angle(i);
      const over = f.pointer.over && Math.hypot(cups[i]!.x - f.pointer.x, cups[i]!.y - f.pointer.y) < CUP.r;
      const c = crack[i]!;
      c.to = over ? 1.6 : 0;
      const out = Math.max(cam.out(turn, a), cam.base + cam.roller + (all ? c.set(0).x : c.step(f.dt)));
      const lift = out - cam.base - cam.roller;
      rods.pose(i, C.x + cx * out, C.y + cy * out, rodZ, 0, 0, a);
      for (let j = 0; j < TURNS; j++) {
        const r = mix(out + 11.6, guide.in - 4.2, j / (TURNS - 1));
        rings.pose(i * TURNS + j, C.x + cx * r, C.y + cy * r, rodZ, 0, 0, a);
      }
      // the end of the lever is as far from the hinge as the rod has pushed it
      const up = HINGE.open / 2 + Math.asin(clamp((lift - LIFT / 2) / HINGE.lever, -1, 1));
      lids.pose(i, C.x + cx * HINGE.at, C.y + cy * HINGE.at, HINGE.z, 0, -up, a);
      if (lift > LIFT * 0.7) open++;
    });
    const last = cups[clamp(Math.round(gone) - 1, 0, CLUSTERS - 1)]!;
    nearest.x = last.x;
    nearest.y = last.y;

    // (while the lids close it is not the nearest clusters that are open, and nothing is searched)
    const closing = gone > CLUSTERS && open < CLUSTERS;
    const m = closing ? null : MEASURED[open];
    const none = open && !closing ? 'no data' : '';
    flips.show(0, `${open} of ${CLUSTERS}`);
    for (let i = 0; i < 3; i++) flips.show(i + 1, m?.[i] ?? none);
    flips.step(f.dt, all);
    // (one line for each row of the table)
    if (closing) return;
    if (open === 1) k.say('One cluster searched finds 3.7 of the five best matches on average.');
    else if (open === 2) k.say('Two clusters find 4.6 of the five, for about four times the work.');
    else if (open === CLUSTERS) k.say('With all eight open nothing is skipped, and it takes the most work.');
  }

  flips.show(0, `0 of ${CLUSTERS}`).step(0, true);
  return {
    update(f) {
      if (f.calm) {
        // two of the eight are open: one can see both what was searched and what was not
        if (settled) return false;
        settled = true;
        gone = 2;
        wish = -1;
        pull.set(0);
        show(f, true);
        return false;
      }
      settled = false;
      const { dt } = f;
      // where it is sent: there quickly, and then on slowly for a while
      if (wish >= 0 && !stay && Math.abs(wish - gone) < 0.08) stay = hold || 0.01;
      if (stay && (stay -= dt) <= 0) [stay, wish] = [0, -1];
      pull.to = wish < 0 ? 0 : 1;
      const sent = wish < 0 || stay ? CREEP.speed : clamp((wish - gone) * 2.6, -3.6, 3.6);
      gone += mix(speedAt(gone), sent, pull.step(dt)) * dt;
      if (gone >= WHOLE) {
        gone -= WHOLE;
        before += WHOLE;
        if (wish >= 0) wish -= WHOLE;
      }
      show(f, false);
      return true;
    },
    press(x, y) {
      const i = cups.findIndex((c) => Math.hypot(c.x - x, c.y - y) < CUP.r + 3);
      // a click on a cluster opens the index up to there, forward or back; anywhere else it goes on to the next numbers
      const closing = gone > CLUSTERS + 0.5;
      wish = i >= 0 ? i + READ[0] + (closing ? WHOLE : 0) : READ.find((at) => at > gone + 0.4) ?? READ[0] + WHOLE;
      hold = i >= 0 ? CREEP.time : 0;
      stay = 0;
      settled = false;
    },
  };
}

export default { ...SIZE.s, pace: PACE, begin: 1, build } satisfies RigModule;
