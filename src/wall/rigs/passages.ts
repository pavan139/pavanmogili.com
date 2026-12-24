/**
 * The passages: everything the search field above has to read, as a wall of steel tiles.
 *
 * Each tile is one passage. They stand in the order of the corpus, column by column, so that the
 * tiles of one README lie together; every other README has gray ones. While nothing is asked, a
 * tile is as high as its passage is long. When someone types, a tile rises with the BM25 score of
 * its passage for what stands in the field so far, and the tiles without a match go dark. When
 * the question is asked, the passages quoted on the page turn red and stand highest. The bars in
 * the frame name the README and the section of the best match, or of the tile under the pointer.
 *
 * What drives what: every tile stands on a push rod of its own, which runs in a guide bar. A motor
 * turns the long screw along the upper edge, and its nut takes the bridge along on two rails. A
 * second motor on the bridge turns the screw that moves the reading ring up and down.
 *
 * Until someone uses the field, the wall puts the example questions to the same search itself. The
 * bridge reads the passages on its way to the right, and behind it each tile has its score. Then the
 * quoted ones turn red, and on the way back the ring goes around each of them. At the last one the
 * other tiles return to what they were, and the next question comes in. The bridge never stops.
 */
import { ask } from '../../content';
import { watch, type Reading } from '../../page/search/live';
import type { Answer } from '../../page/search/search';
import { rrect, type V2 } from '../build';
import { carriage, LYING, motor, pillow, rail } from '../machine';
import { screwTurn, TAU } from '../mechanics';
import { SIZE, Spring, clamp, ease, mix, ramp, seenAt, type Eye, type Frame, type Kit, type Region, type Rig, type RigModule } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

/** How many times faster than the seconds in this file it runs. */
const PACE = 2.2;
/** which of the questions under the search field comes first: this one has matches all over the wall */
const FIRST = 2;
/** seconds for which the examples hold off after someone has emptied the field, and after a tap on a tile */
const PAUSE = { emptied: 5, tapped: 11 };
/** seconds a tile takes to get to another height */
const MOVE = 0.7;
/** seconds the ring takes for one turn around a tile */
const LAP = 1.15;
/** a tile that waits for the bridge to pass it */
const LATE = 1e9;

const NOTHING: Reading = { scores: null, quoted: [], answered: false };

/** The number of columns that leaves the fewest places empty, with tiles about `shape` times as wide as high. */
function columns(n: number, w: number, h: number, shape: number): number {
  let [best, least] = [1, Infinity];
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const off = Math.abs(Math.log((w * rows) / (h * cols) / shape)) * 2 + (rows * cols - n) * 0.03;
    if (off < least) [best, least] = [cols, off];
  }
  return best;
}

async function build(k: Kit): Promise<Rig> {
  // the search brings the corpus with it, so it is loaded with the wall and not before
  const { passages, search } = await import('../../page/search/search');
  const n = passages.length;
  const small = k.small;
  const s = k.still;
  /** the scale of everything that is not a tile */
  const u = small ? 0.58 : 1;
  /** px per second: how fast word of a new question gets round, and how fast the ring goes at the most */
  const spread = small ? 450 : 830;
  const pace = small ? 122 : 300;

  // ------------------------------------------------------------------ the frame
  const field = small ? { w: 324, h: 318, y: 26, gap: 1.5 } : { w: 1084, h: 242, y: 21, gap: 2.4 };
  const cols = columns(n, field.w, field.h, small ? 1.4 : 1.9);
  const rows = Math.ceil(n / cols);
  const railY = [field.y + field.h / 2 + (small ? 11 : 15), field.y - field.h / 2 - (small ? 10 : 15)] as const;
  const beamZ = 88 * u;
  const deck = 12 * u;
  /** the rails, the face of the carriages on them, and the axis of the long screw */
  const railH = 8 * u;
  const rideZ = deck + 15 * u;
  const screwZ = rideZ + 9 * u;
  const hole: V2[] = rrect(field.w + 4, field.h + 4, 2, 0, field.y);
  s.prism(rrect(k.w, k.h, 6), deck, M.graphite, { bevel: 1.4, holes: [hole] });
  s.prism(rrect(field.w + (small ? 8 : 10), field.h + (small ? 8 : 10), 3), 2, M.steel, { at: [0, field.y, deck], bevel: 0.6, holes: [rrect(field.w + 3, field.h + 3, 1.5)] });
  s.slab(field.w + 8, field.h + 8, 1, { c: HUE.ink, r: 0.9, m: 0 }, { at: [0, field.y, 0] });
  for (const i of [-1, 1]) for (const j of small ? [1, -1] : [-1]) s.screw(i * (k.w / 2 - 9 * u), j * (k.h / 2 - 9 * u), deck, 3.4 * u, M.steel);
  const reach = k.w / 2 - (small ? 7 : 26);
  for (const y of railY) rail(s, -reach, y, reach, y, { z: deck, w: 9 * u, h: railH, step: small ? 48 : 90 });

  // ------------------------------------------------------------------ the tiles
  const stepX = field.w / cols;
  const stepY = field.h / rows;
  const tile = { w: stepX - field.gap, h: stepY - field.gap, deep: 12 * u };
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  /** how tall it is when nothing is asked, how tall it is to be, what it has heard of that, and when it hears the rest */
  const rest = new Float32Array(n);
  const aim = new Float32Array(n);
  const goal = new Float32Array(n);
  const wait = new Float32Array(n);
  /** the height it comes from, the one it goes to, and how much of that is behind it, 0 to 1 */
  const from = new Float64Array(n);
  const to = new Float64Array(n);
  const gone = new Float32Array(n).fill(1);
  /** its color, as it is to be, what it has heard of that, and now: from 1, red, for a quoted one, to -1, dark, for one without a match */
  const hue = new Float32Array(n);
  const shade = new Float32Array(n);
  const tone = new Float32Array(n);
  /** which of the two sets it belongs to, and its number there */
  const gray = new Uint8Array(n);
  const spot = new Uint16Array(n);
  const count = [0, 0];
  let readmes = 0;
  passages.forEach((p, i) => {
    if (i && p.repo !== passages[i - 1]!.repo) readmes++;
    gray[i] = readmes % 2;
    spot[i] = count[gray[i]!]!++;
    x[i] = -field.w / 2 + (Math.floor(i / rows) + 0.5) * stepX;
    y[i] = field.y + field.h / 2 - ((i % rows) + 0.5) * stepY;
    rest[i] = aim[i] = goal[i] = (16 + 32 * clamp((p.text.length - 25) / 190)) * u;
    to[i] = rest[i]!;
  });
  readmes++;
  // a tile is the head of its push rod
  const rod = { ...M.rod, p: 0 };
  const sets = [M.white, M.enamel(0xc2c6ca)].map((surf, g) =>
    k.copies(count[g]!, (b) => {
      b.box(tile.w, tile.h, tile.deep, surf, { at: [0, 0, -tile.deep / 2], bevel: small ? 0.8 : 1.2 });
      b.tube([[0, 0, -90 * u], [0, 0, -tile.deep]], 3 * u, rod, { radial: 4, caps: false });
    }),
  );
  // the bars that guide the rods, one under each row, and lids on the places that are left over
  for (let r = 0; r < rows; r++) s.box(field.w, tile.h * 0.62, 5 * u, M.black, { at: [0, field.y + field.h / 2 - (r + 0.5) * stepY, 1 + 2.5 * u], bevel: 0.6 });
  for (let i = n; i < rows * cols; i++) {
    const at = [-field.w / 2 + (Math.floor(i / rows) + 0.5) * stepX, field.y + field.h / 2 - ((i % rows) + 0.5) * stepY] as const;
    s.box(tile.w, tile.h, 14 * u, M.black, { at: [...at, 7 * u], bevel: 1 });
    s.screw(...at, 14 * u, 3 * u, M.steel);
  }
  for (let i = 0; i < n; i++) sets[gray[i]!]!.at(spot[i]!, x[i]!, y[i]!, rest[i]!);

  // ------------------------------------------------------------------ the bridge and the reading head
  const long = k.w / 2 - (small ? 6 : 31);
  const thread = small ? 2.8 : 4.4;
  /** how far the bridge moves with one turn of the long screw, and the ring with one turn of its own */
  const lead = small ? 15 : 34;
  const lift = 26 * u;
  /** half the width of the bridge, from its middle to its guide rod and to its screw */
  const side = 27 * u;
  for (const d of small ? [] : [-1, 1]) pillow(s, d * (long - 4), railY[0], deck, thread * 0.8, screwZ - deck, { deep: 8, surf: M.black });
  if (small) for (const d of [-1, 1]) s.box(6, 9, screwZ + thread + 1 - deck, M.black, { at: [d * (long - 1), railY[0], (screwZ + thread + 1 + deck) / 2], bevel: 0.8 });
  else {
    motor(s, 20, 24, { at: [long + 1, railY[0], screwZ - 10], rot: [0, 0, Math.PI] });
    s.box(20, 18, screwZ - 10 - deck, M.black, { at: [long + 13, railY[0], (screwZ - 10 + deck) / 2], bevel: 0.8 });
  }
  const drive = k.part((b) => void b.thread(thread, lead, long * 2 - 6, M.steel, { at: [-long + 3, 0, 0], rot: LYING, segs: 9 }), { at: [0, railY[0], screwZ] });
  const span = railY[0] - railY[1];
  const bridge = k.part((b) => {
    for (const y of railY) {
      carriage(b, 62 * u, 19 * u, 15 * u, { at: [0, y, deck], w: 9 * u, screws: false });
      for (const d of [-1, 1]) b.box(8 * u, 13 * u, beamZ - rideZ, M.black, { at: [d * 26 * u, y, (beamZ + rideZ) / 2], bevel: 0.8 });
      b.box(64 * u, 14 * u, 10 * u, M.gray, { at: [0, y, beamZ], bevel: 1.2 * u });
      if (!small) for (const d of [-1, 1]) b.screw(d * 12, y, beamZ + 5, 2.6);
    }
    // the nut on the long screw, the rod that guides the ring, and the motor that turns its screw
    b.box(24 * u, 15 * u, 17 * u, M.brass, { at: [0, railY[0], screwZ], bevel: 1.2 * u });
    b.rod([-side, railY[1], beamZ], [-side, railY[0], beamZ], 2.6 * u, M.rod);
    b.box(19 * u, 19 * u, 19 * u, M.black, { at: [side, railY[0], beamZ + 2 * u], bevel: 1.4 * u });
    b.lathe([[7 * u, 0], [7 * u, 2.4 * u], [3 * u, 2.4 * u], [0, 2 * u]], M.turned, { at: [side, railY[0], beamZ + 11.5 * u], bevel: 0.4, segs: 18 });
  });
  const upright = k.part((b) => void b.thread(3.4 * u, lift, span, M.steel, { rot: [-Math.PI / 2, 0, 0], segs: 9 }), { at: [side, railY[1], beamZ] }, bridge);
  const head = k.part(
    (b) => {
      b.lathe([[21, 0], [21, 9], [15.6, 9], [15.6, 0]].map(([r, h]): V2 => [r! * u, h! * u]), M.turned, { at: [0, 0, beamZ - 4.5 * u], bevel: 0.8, segs: 40 });
      b.box(12 * u, 20 * u, 11 * u, M.black, { at: [-side, 0, beamZ], bevel: 1.2 * u });
      b.box(12 * u, 16 * u, 11 * u, M.brass, { at: [side, 0, beamZ], bevel: 1.2 * u });
    },
    undefined,
    bridge,
  );
  /** how far to the left and to the right the bridge can go: it stops short of the ends of the screw */
  const far = small ? 151 : 529;
  /** and how far up and down the ring can go between the two ends of the bridge (at the edges it does not get to the middle of a tile, but still has it in its hole) */
  const lane = (v: number): number => clamp(v, railY[1] + 29 * u, railY[0] - 29 * u);
  /** where the ring is to go, and what moves it */
  const target = { x: -far * 0.93, y: field.y };
  const headX = new Spring(target.x, target.x, 60);
  const headY = new Spring(target.y, target.y, 60);

  // ------------------------------------------------------------------ the bars
  const barH = small ? 19 : 25;
  const bars = small
    ? [
        { x: 0, y: -k.h / 2 + 41, w: 340, px: 12 },
        { x: -103, y: -k.h / 2 + 17, w: 134, px: 11 },
        { x: 69, y: -k.h / 2 + 17, w: 202, px: 11 },
      ]
    : [
        { x: -353, y: -k.h / 2 + 21, w: 446, px: 14 },
        { x: 56, y: -k.h / 2 + 21, w: 180, px: 13 },
        { x: 415, y: -k.h / 2 + 21, w: 322, px: 13 },
      ];
  const flips = bars.map((bar) => new Flips(k, 1, { w: bar.w, h: barH, px: bar.px }).at(0, bar.x, bar.y, deck + barH * 0.3));
  const skyline = `${n} passages from ${readmes} READMEs`;
  const examples = ask.examples.map((text) => `Example: ${text}`);
  if (!small) {
    s.label('README', 12, { at: [-102, bars[1]!.y - 4, deck], ink: 'light' });
    s.label('Section', 12, { at: [193, bars[2]!.y - 4, deck], ink: 'light' });
  }

  // ------------------------------------------------------------------ what is asked
  /** what the page's search is reading, and what the wall shows: that, or an example */
  let page: Reading = NOTHING;
  let now: Reading = NOTHING;
  /** the best match, or -1 */
  let best = -1;
  /** the tiles that the ring goes to, one after another, whether it then begins again, and how often it has been around the one it is at */
  let tour: number[] = [];
  let again = true;
  let laps = 0;
  /** the last tile that it has come to, or -1 */
  let reached = -1;
  /** seconds since the last reading, and for which the examples still stand back */
  let since = 0;
  let hold = 0;
  /** what the bridge does for an example: it goes to the left end, reads on its way to the right, and visits the quoted ones on its way back */
  let leg: 'home' | 'read' | 'visit' = 'home';
  let example = FIRST;
  const answers: Answer[] = [];
  const answer = (): Answer => (answers[example] ??= search(ask.examples[example]!));
  /** how high the ring is when the bridge begins to read, and when all is read: there it will visit the first one */
  const climb = { from: field.y, to: field.y };
  /** which way the bridge goes when there is nothing to go to */
  let way = 1;
  let stale = true;
  /** the state for less motion is shown */
  let settled = false;
  /** the tile under the pointer, for how long, and the one that was tapped */
  let over = -1;
  let hovered = 0;
  let picked = -1;
  let eye: Eye = { x: 0, y: 0, z: 1000 };

  /** What each tile is to be for these scores, or, without any, when nothing is asked. */
  function plan(scores: Float32Array | null, quoted: readonly number[], answered: boolean): void {
    const most = Math.max(6, best < 0 || !scores ? 0 : scores[best]!);
    for (let i = 0; i < n; i++) {
      // (without a match it stays a low part of the skyline)
      const match = scores ? clamp(scores[i]! / most) : 0;
      aim[i] = scores ? 14 * u + 50 * u * match : rest[i]!;
      hue[i] = scores ? clamp(match * 2) - 1 : 0;
    }
    quoted.forEach((i, place) => {
      hue[i] = 1;
      if (answered) aim[i] = (76 - place * 4) * u;
    });
  }

  /** Every tile learns that from here on, those near this place first. */
  function tell(fromX: number, fromY: number): void {
    for (let i = 0; i < n; i++) {
      // (a tile that is waiting already will hear of this in its turn)
      if (wait[i]! <= 0 || wait[i]! >= LATE / 2) wait[i] = Math.hypot(x[i]! - fromX, y[i]! - fromY) / spread + 0.001;
    }
  }

  /** Sends the ring to these tiles, once or `forever`. */
  function visit(tiles: number[], forever: boolean): void {
    // (at the one where it is it stays for one more turn)
    if (tiles[0] !== reached) laps = 0;
    else if (laps > 1) laps = 1 + (laps % 1);
    tour = tiles;
    again = forever;
  }

  /** Shows what the page has asked, all over the wall, beginning at the best match. */
  function read(r: Reading): void {
    now = r;
    since = 0;
    picked = -1;
    const { scores } = r;
    best = -1;
    if (scores) for (let i = 0; i < n; i++) if (scores[i]! > (best < 0 ? 0 : scores[best]!)) best = i;
    if (r.answered) best = r.quoted[0] ?? -1;
    plan(scores, r.quoted, r.answered && !!scores);
    tell(best < 0 ? headX.x : x[best]!, best < 0 ? headY.x : y[best]!);
    visit(scores && !r.answered ? (best < 0 ? [] : [best]) : [...r.quoted], true);
    if (tour[0] !== reached) reached = -1;
    leg = 'home';
  }

  const stop = watch((r) => {
    page = r;
    stale = true;
    k.wake();
  });

  const places = (a: Answer): number[] => a.hits.map((h) => h.at);

  /** The tiles that the bridge has passed learn their scores, those near the ring first. */
  function pass(): void {
    const seen = below(headX.x, middle);
    for (let i = 0; i < n; i++) if (wait[i]! >= LATE / 2 && x[i]! < seen) wait[i] = Math.abs(y[i]! - headY.x) / spread / 2 + 0.001;
  }

  /** Asks the examples, one after another. */
  function demonstrate(dt: number): void {
    const home = headX.x < end(-1) + 8;
    if (hold > 0 && (picked >= 0 || !home)) {
      hold -= dt;
      return;
    }
    if (picked >= 0) {
      // (after a tap all go back, and the bridge goes to where the next example begins)
      picked = reached = -1;
      visit([], false);
      plan(null, [], false);
      tell(headX.x, headY.x);
      leg = 'home';
    }
    if (leg === 'read') {
      pass();
      if (headX.x < end(1) - 8) return;
      // all are read: the quoted ones turn red, and the ring goes to them on its way back
      now = { scores: answer().scores, quoted: places(answer()), answered: true };
      plan(now.scores, now.quoted, true);
      for (let i = 0; i < n; i++) if (wait[i]! >= LATE / 2) wait[i] = 0.001;
      now.quoted.forEach((i, place) => (wait[i] = 0.001 + place * 0.12));
      visit([...now.quoted].sort((a, b) => x[b]! - x[a]!), false);
      leg = 'visit';
    } else if (leg === 'visit') {
      const last = tour[0] ?? -1;
      if (tour.length > 1 || last !== reached) return;
      plan(null, now.quoted, true);
      tell(last < 0 ? headX.x : x[last]!, last < 0 ? headY.x : y[last]!);
      leg = 'home';
    } else if (home && !tour.length) {
      if (now.scores && now !== page) example = (example + 1) % ask.examples.length;
      const { scores, hits } = answer();
      now = { scores, quoted: [], answered: false };
      best = hits[0]?.at ?? -1;
      reached = -1;
      goal.set(aim);
      shade.set(hue);
      plan(scores, [], false);
      wait.fill(LATE);
      const first = hits.reduce((a, h) => (x[h.at]! > x[a]! ? h.at : a), best);
      climb.from = headY.x;
      climb.to = first < 0 ? field.y : lane(above(y[first]!, 0, LOW));
      leg = 'read';
    }
  }

  // ------------------------------------------------------------------ what the parts are
  const ring = k.tell({ x: 0, y: 0, z: beamZ + 5 * u, w: 44 * u, h: 44 * u, name: 'Reading ring', plain: 'Travels to the passages that match the question best.', exact: 'BM25 ranking, at most two from one README; two screws move the ring' });
  k.tell({ x: 0, y: railY[0], z: screwZ, w: k.w - 20 * u, h: 14 * u, name: 'Long screw', plain: 'Turns, and its brass nut takes the bridge along to the left or right.', exact: 'A screw with a long lead, driven by the motor at its end' });
  const found: Region = { x: 0, y: 0, z: 0, w: tile.w, h: tile.h, name: '', plain: '' };
  k.at = (px, py, from) => {
    if (Math.hypot(px - seenAt(ring.x, ring.y, ring.z, from).x, py - seenAt(ring.x, ring.y, ring.z, from).y) < 26 * u) return null;
    const i = look(px, py);
    if (i < 0) return null;
    found.x = x[i]!;
    found.y = y[i]!;
    found.z = goal[i]!;
    found.name = 'One passage';
    found.plain = `A sentence from the README of ${passages[i]!.repo} that the search can quote.`;
    found.exact = now.scores ? `BM25 score for this question: ${now.scores[i]!.toFixed(1)}` : 'Ranked with BM25, in the browser';
    return found;
  };

  // ------------------------------------------------------------------ drawing it
  /**
   * Which tile is seen at this place: the tallest of those whose top covers it, or -1. A tile that
   * rises under the pointer moves aside a little, so this goes by the height it had before.
   */
  function look(px: number, py: number): number {
    let found = -1;
    for (let i = 0; i < n; i++) {
      const at = seenAt(x[i]!, y[i]!, goal[i]!, eye);
      const dx = Math.abs(at.x - px);
      const dy = Math.abs(at.y - py);
      if (dx < stepX * 0.55 && dy < stepY * 0.55 && (found < 0 || goal[i]! > goal[found]!)) found = i;
    }
    return found;
  }

  /** how high most of the tiles stand */
  const LOW = 30 * u;
  /** the middle of the page, where the eye is most of the time */
  const middle = (k.right - k.left) / 2;
  /** Where the head has to be for the top of a tile at `v` to be seen in the middle of its ring. */
  const above = (v: number, from: number, top: number): number => {
    const a = top / (eye.z - top);
    const b = beamZ / (eye.z - beamZ);
    return (v + (v - from) * a + from * b) / (1 + b);
  };

  /** The other way round: what is seen at the height of the tiles in the middle of a ring at `v`. */
  const below = (v: number, from: number): number => {
    const a = LOW / (eye.z - LOW);
    const b = beamZ / (eye.z - beamZ);
    return (v * (1 + b) + from * (a - b)) / (1 + a);
  };
  /** Where the bridge turns: there the ring is seen over the first column (-1) or over the last one (1). */
  const end = (side: number): number => clamp(above(x[side < 0 ? 0 : n - 1]!, middle, LOW), -far, far);

  /** The highest a tile can stand: the reading ring passes just over it. */
  const roof = beamZ - 7 * u;

  /** Moves everything on by one frame, or (`all`) all the way. */
  function show({ dt }: Frame, all: boolean): void {
    for (let i = 0; i < n; i++) {
      if (all) wait[i] = 0;
      if (wait[i]! > 0) wait[i]! -= dt;
      else {
        goal[i] = aim[i]!;
        shade[i] = hue[i]!;
      }
      const touched = i === over || i === picked;
      const want = touched ? Math.min(goal[i]! + 10 * u, roof) : goal[i]!;
      const set = sets[gray[i]!]!;
      // (one that is on its way comes to rest before it goes on)
      if (to[i] !== want && (all || gone[i] === 1)) {
        from[i] = to[i]!;
        to[i] = want;
        gone[i] = 0;
      }
      if (gone[i]! < 1) {
        gone[i] = all ? 1 : Math.min(1, gone[i]! + dt / MOVE);
        set.lift(spot[i]!, mix(from[i]!, to[i]!, ramp(0, 1, gone[i]!)));
      }
      const color = touched ? Math.max(0, shade[i]!) : shade[i]!;
      if (tone[i] !== color) {
        const v = all || Math.abs(color - tone[i]!) < 0.02 ? color : ease(tone[i]!, color, 7, dt);
        tone[i] = v;
        set.tint(spot[i]!, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.74);
      }
    }

    travel(dt, all);
    k.say(spoken());

    const named = over >= 0 && hovered > 0.12 ? over : reached;
    flips[0]!.show(0, headline(named));
    flips[1]!.show(0, named < 0 ? '' : passages[named]!.repo);
    flips[2]!.show(0, named < 0 ? '' : passages[named]!.section, 0.06);
    for (const bar of flips) bar.step(dt, all);
  }

  /** Moves the bridge and the ring on by one frame. */
  function travel(dt: number, all: boolean): void {
    let most = pace * dt;
    const at = tour[0] ?? -1;
    if (at >= 0) {
      // (the height at which its tile will stand)
      const goX = clamp(above(x[at]!, middle, aim[at]!), -far, far);
      const goY = lane(above(y[at]!, 0, aim[at]!));
      if (all || Math.hypot(headX.x - goX, headY.x - goY) < 9 * u) reached = at;
      // it goes around the tile that it has come to
      if (reached === at) laps += dt / LAP;
      const off = all ? 0 : 10.5 * u * ramp(0, 0.3, laps);
      // (it sets out when the best match has been the same for a moment)
      if (all || since > 0.25 || leg === 'visit') {
        target.x = clamp(goX - off * Math.sin(laps * TAU), -far, far);
        target.y = lane(goY + off * Math.cos(laps * TAU));
      }
      if (laps >= (again ? 2 : 1) && tour.length > (again ? 1 : 0)) {
        tour.shift();
        if (again) tour.push(at);
        laps = 0;
      }
    } else if (leg === 'read') {
      target.x = end(1);
      target.y = mix(climb.from, climb.to, ramp(end(-1), end(1), headX.x));
    } else if (now.scores && now === page) {
      // nothing matches: it looks all over the wall for something
      if ((end(way) - headX.x) * way < 10) way = -way;
      target.x = end(way);
      target.y = field.y;
      most *= 0.5;
    } else {
      target.x = end(-1);
      if (hold > 0) most *= 0.35;
    }
    if (all) {
      headX.set(target.x);
      headY.set(target.y);
    }
    // (on a long way it keeps an even speed, and no screw turns so fast that its thread is a blur)
    headX.to += clamp(target.x - headX.to, -most, most);
    headY.to += clamp(target.y - headY.to, -Math.min(most, lift * 8.5 * dt), Math.min(most, lift * 8.5 * dt));
    bridge.position.x = headX.step(dt);
    head.position.y = headY.step(dt);
    // the nuts move because the screws turn
    drive.rotation.x = screwTurn(headX.x, lead);
    upright.rotation.y = screwTurn(headY.x, lift);
    ring.x = headX.x;
    ring.y = headY.x;
  }

  function spoken(): string {
    if (picked >= 0) return 'The ring marks the tapped tile. The bars name its README and section.';
    if (!now.scores) return 'Each tile is one passage. The longer ones stand higher.';
    if (now.answered && best < 0) return 'No passage matches well enough, so nothing is quoted.';
    if (now.answered && now.quoted.length === 1) return 'The answer quotes the red one, the best match. The ring marks it.';
    if (now.answered) return settled ? 'The answer quotes the red ones. The ring marks the best match.' : 'The answer quotes the red ones, and the ring visits each.';
    return best < 0 ? 'No passage shares a word with this yet.' : 'The better a passage matches, the higher its tile rises.';
  }

  function headline(named: number): string {
    if (named >= 0 && (named === over || named === picked)) return 'This tile is from';
    if (!now.scores) return named < 0 ? skyline : 'This quote is from';
    if (now !== page) return examples[example]!;
    if (now.answered) return best < 0 ? 'No passage matches' : named < 0 || named === best ? 'The best match is from' : 'Another quote is from';
    return best < 0 ? 'No match so far' : 'The best match so far is from';
  }

  flips[0]!.show(0, headline(-1));
  for (const bar of flips) bar.step(0, true);
  return {
    update(f) {
      eye = f.eye;
      const used = page.scores !== null || page.quoted.length > 0;
      if (f.calm) {
        // what the page has asked, or else the first example, answered
        if (settled && !stale) return false;
        settled = true;
        stale = false;
        example = FIRST;
        read(used ? page : { scores: answer().scores, quoted: places(answer()), answered: true });
        show(f, true);
        return false;
      }
      settled = false;
      since += f.dt;
      if (stale) {
        stale = false;
        hold = now === NOTHING || used ? 0 : PAUSE.emptied;
        read(page);
      }
      if (!used) demonstrate(f.dt);
      const was = over;
      over = f.pointer.over ? look(f.pointer.x, f.pointer.y) : -1;
      hovered = over === was ? hovered + f.dt : 0;
      show(f, false);
      return true;
    },
    press(px, py) {
      // the ring goes to the tile that was tapped
      const at = look(px, py);
      if (at < 0) return;
      if (now.scores && now !== page) {
        // (what the bridge has not come to yet learns the scores at once, and the quoted ones turn red)
        now = { scores: answer().scores, quoted: places(answer()), answered: true };
        plan(now.scores, now.quoted, true);
        tell(x[at]!, y[at]!);
      }
      picked = at;
      hold = PAUSE.tapped;
      since = 1;
      if (reached !== at) reached = -1;
      visit([at], true);
      k.wake();
    },
    dispose: stop,
  };
}

export default { ...SIZE.wide, reach: [594, 45], pace: PACE, begin: 1.1, build } satisfies RigModule;
