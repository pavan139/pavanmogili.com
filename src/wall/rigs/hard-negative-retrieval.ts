/**
 * Hard-negative retrieval: how much of the corpus an index has to open.
 *
 * The 96 documents lie in eight clusters, and here each cluster is a cup under a hatch. The query
 * is the red ball in the middle. With each probe its arm turns to the next nearest cluster and
 * presses the catch, the hatch opens, and the documents of that cluster rise. The counters show
 * what the project measured: recall@5 against exhaustive search for one, two and all eight
 * clusters, each with the limit on candidates it was run with. Nothing was measured in between,
 * and there the counters say so. With all eight open, the index is exhaustive search.
 *
 * The cups are in the order in which they are probed. How many documents each one holds is not
 * recorded, so what rises is the top of a heap and not a count.
 *
 * Source: sources/readmes/hard-negative-retrieval.md, "Index setting" (the table).
 */
import type { Builder, V2 } from '../build';
import { SIZE, Spring, dice, mix, ramp, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, Round, plate } from '../shared';
import { HUE, M } from '../surf';

const CLUSTERS = 8;
/** by the number of clusters searched */
const MEASURED: Record<number, { candidates: string; recall: string }> = {
  1: { candidates: '16', recall: '0.74' },
  2: { candidates: '96', recall: '0.92' },
  8: { candidates: '96', recall: '1.00' },
};

/**
 * Seconds: when the arm sets out for each cluster. The ones that were measured stand for a while,
 * the others follow on an even beat.
 */
const PROBE = [0.4, 2.9, 5.3, 6.2, 7.1, 8, 8.9, 9.8] as const;
/**
 * What each probe sets going, in seconds after that, one thing while the one before comes to rest:
 * the arm swings over, sinks onto the catch and lets go of it, the hatch turns up, the documents
 * rise behind it, and the counters turn from the top down.
 */
const PRESS = 0.46;
const RELEASE = 0.86;
const HATCH = 0.72;
const RISE = 0.98;
const COUNT = 1.1;
/** how long the arm takes from cluster to cluster, a catch down or up, and a hatch or a heap */
const SWING = 0.72;
const LEAN = 0.36;
const TURN = 0.9;
/** and when all of it is at rest */
const SETTLED = 1.9;
/** cup after cup the documents sink back and the hatch closes over them; then the counters clear */
const SINK = 14.2;
const CLOSE = SINK + 0.28;
const WAVE = 0.07;
const HOME = 14.9;
const CLEAR = 15.3;
const END = 16.4;
/** from when to when nothing moves (the last time runs on into the next round) */
const PAUSES = [
  [PROBE[0] + SETTLED, PROBE[1]],
  [PROBE[1] + SETTLED, PROBE[2]],
  [PROBE[7] + SETTLED, SINK],
  [SINK + SETTLED, END + PROBE[0]],
] as const;

/** the middle of the ring, and the ring of cups */
const AT = { x: -62, y: 0 };
const RING = 86;
const CUP = { r: 29, bore: 23.6, top: 32 };
const DECK = 6;
/** the hatches open away from the light, so that no leaf shades the cup it closed */
const LEAF = Math.atan2(0.55, 0.7);

/** a hole seen from above */
const DARK = { c: HUE.ink, r: 0.85, m: 0 };

/** A document. No one sees a ball in a bowl from below, so it has no lower side. */
const BALL = 7.3;
const dome: V2[] = Array.from({ length: 6 }, (_, i) => {
  const a = mix(-0.4, Math.PI / 2, i / 5);
  return [Math.cos(a) * BALL, Math.sin(a) * BALL];
});
const doc = (b: Builder, x: number, y: number, z: number): void => void b.lathe(dome, M.white, { at: [x, y, z], segs: 16 });

/** Where cluster i stands on the ring: clockwise, the first just right of the top. */
const angle = (i: number): number => Math.PI * (0.5 - (i + 0.5) / 4);

function build(k: Kit): Rig {
  const s = k.still;
  const cups = Array.from({ length: CLUSTERS }, (_, i) => ({ x: AT.x + Math.cos(angle(i)) * RING, y: AT.y + Math.sin(angle(i)) * RING }));

  // ------------------------------------------------------------------ the plate and the cups
  plate(s, 0, 0, k.w, k.h, { t: DECK });
  s.lathe([[RING + 7, 0], [RING + 7, 4], [RING - 7, 4], [RING - 7, 0]], M.steel, { at: [AT.x, AT.y, DECK], bevel: 0.8 });
  for (const c of cups) {
    s.lathe([[CUP.r, 0], [CUP.r, CUP.top], [CUP.bore, CUP.top], [CUP.bore, DECK]], M.turned, { at: [c.x, c.y, 0], bevel: 1.2, segs: 36 });
    s.cyl(CUP.bore, 0.6, DARK, { at: [c.x, c.y, DECK + 4], bevel: 0, segs: 28 });
  }

  // each hatch has two leaves, hinged at the rim on opposite sides
  const half: V2[] = Array.from({ length: 13 }, (_, i) => {
    const a = Math.PI * (1 + i / 12);
    return [Math.cos(a) * (CUP.bore - 0.6), CUP.bore + Math.sin(a) * (CUP.bore - 0.6) - (i === 0 || i === 12 ? 0.4 : 0)];
  });
  const leaves = k.copies(CLUSTERS * 2, (b) => {
    b.prism(half, 2.4, M.black, { bevel: 0.6, back: true });
    b.cyl(2, 15, M.rod, { at: [-7.5, 0, 1.2], rot: [0, Math.PI / 2, 0], segs: 10 });
  });
  /** a closed hatch opens a crack under the pointer */
  const ajar = cups.map(() => new Spring(0));

  // the top of a heap: three documents in the hollows between seven, as fruit lies in a bowl
  const heaps = k.copies(CLUSTERS, (b) => {
    doc(b, 0, 0, 0);
    for (let i = 0; i < 6; i++) doc(b, Math.cos((i * Math.PI) / 3) * BALL * 2, Math.sin((i * Math.PI) / 3) * BALL * 2, 0);
    for (let i = 0; i < 3; i++) doc(b, Math.cos((i * 4 + 1) * (Math.PI / 6)) * BALL * 1.155, Math.sin((i * 4 + 1) * (Math.PI / 6)) * BALL * 1.155, BALL * 1.633);
  });
  const roll = dice(5);
  const turned = cups.map(() => roll() * Math.PI);

  // ------------------------------------------------------------------ the query and its arm
  const catches = k.copies(CLUSTERS, (b) => void b.cyl(2.6, 60, M.rod, { at: [0, 0, -60], bevel: 0.8, segs: 12 }));
  const CATCH = { r: 46, z: 52 };
  s.lathe([[17, 0], [17, 10], [9, 14], [9, 44], [0, 44]], M.turned, { at: [AT.x, AT.y, DECK], bevel: 1 });
  const hub = k.part(
    (b) => {
      b.lathe([[11, 0], [11, 9], [0, 9]], M.steel, { bevel: 1 });
      b.ball(11.5, M.red, { segs: 20, at: [0, 0, 17] });
    },
    { at: [AT.x, AT.y, DECK + 44.5] },
  );
  const arm = k.part(
    (b) => {
      b.prism([[8, -4.6], [CATCH.r - 2, -2.6], [CATCH.r + 4, -2.6], [CATCH.r + 4, 2.6], [CATCH.r - 2, 2.6], [8, 4.6]], 5, M.red, { bevel: 1 });
    },
    { at: [0, 0, 2] },
    hub,
  );

  // ------------------------------------------------------------------ the counters
  const X = 118;
  const flips = [
    { y: 71, h: 28, px: 18 },
    { y: 4, h: 28, px: 18 },
    { y: -83, h: 38, px: 27 },
  ].map(({ y, h, px }) => {
    for (const d of [-1, 1]) s.box(4, h * 0.45, 27, M.steel, { at: [X + d * 52, y, 13.5 + DECK / 2], bevel: 0.8 });
    return new Flips(k, 1, { w: 98, h, px, pad: 18 }).at(0, X, y, DECK + 18);
  });
  s.label('clusters searched', 11.5, { at: [X, 97, DECK], ink: 'light', align: 'center' });
  s.label('candidate limit', 11.5, { at: [X, 30, DECK], ink: 'light', align: 'center' });
  // (a little to the right, clear of the open hatch beside it)
  s.label('recall@5 against', 11.5, { at: [X + 5, -36, DECK], ink: 'light', align: 'center' });
  s.label('exhaustive search', 11.5, { at: [X + 5, -50, DECK], ink: 'light', align: 'center' });

  const round = new Round(END);
  let settled = false;
  /** the cup under the pointer, or -1 */
  let over = -1;

  function show(dt: number, all: boolean): void {
    const t = round.at;
    let searched = 0;
    let turn = 0;
    let press = 0;
    PROBE.forEach((from, i) => {
      const since = t - from;
      if (since > COUNT) searched = i + 1;
      turn += ramp(0, SWING, since) * (i ? 1 : 0.5);
      const down = ramp(PRESS, PRESS + LEAN, since) - ramp(RELEASE, RELEASE + LEAN, since);
      press += down;
      catches.at(i, AT.x + Math.cos(angle(i)) * CATCH.r, AT.y + Math.sin(angle(i)) * CATCH.r, CATCH.z - down * 5);
    });
    // on from the last one to where it started
    turn += ramp(HOME, HOME + SWING, t) * 0.5;
    hub.rotation.z = Math.PI / 2 - (turn * Math.PI) / 4;
    arm.rotation.y = press * 0.12;

    cups.forEach((c, i) => {
      const since = t - PROBE[i]!;
      const back = t - i * WAVE;
      const open = ramp(HATCH, HATCH + TURN, since) - ramp(CLOSE, CLOSE + TURN, back);
      const peek = ajar[i]!;
      peek.to = i === over ? 0.13 : 0;
      const a = mix(all ? peek.set(0).x : peek.step(dt), 1, open) * 1.8;
      for (const d of [0, 1]) {
        const side = LEAF + d * Math.PI;
        leaves.pose(i * 2 + d, c.x + Math.cos(side) * CUP.bore, c.y + Math.sin(side) * CUP.bore, CUP.top + 0.3, a, 0, side + Math.PI / 2);
      }
      // the documents wait until the hatch is out of their way, and are down before it closes
      const up = ramp(RISE, RISE + TURN, since) - ramp(SINK, SINK + TURN, back);
      heaps.pose(i, c.x, c.y, mix(DECK + 6, DECK + 26, up), 0, 0, turned[i]!);
    });

    const shown = t > CLEAR ? 0 : searched;
    const m = MEASURED[shown];
    const none = shown ? 'not measured' : '';
    flips[0]!.show(0, `${shown} of ${CLUSTERS}`);
    flips[1]!.show(0, m?.candidates ?? none, WAVE);
    flips[2]!.show(0, m?.recall ?? none, WAVE * 2);
    for (const f of flips) f.step(dt, all);
  }

  show(0, true);
  return {
    update(f) {
      if (f.calm) {
        // two of the eight are open: one can see both what was searched and what was not
        if (settled) return false;
        settled = true;
        round.at = PROBE[2] - 0.1;
        show(0, true);
        return false;
      }
      settled = false;
      over = f.pointer.over ? cups.findIndex((c) => Math.hypot(c.x - f.pointer.x, c.y - f.pointer.y) < CUP.r) : -1;
      show(round.step(f.dt), false);
      return true;
    },
    press() {
      // a pause is over at once, and what is under way goes on faster
      const pause = PAUSES.find(([from, to]) => round.at > from && round.at < to);
      if (pause) round.at = pause[1];
      else round.press(PROBE[0]);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
