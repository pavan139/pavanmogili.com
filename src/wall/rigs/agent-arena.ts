/**
 * agent-arena: one new wall, and two ways to plan the route again.
 *
 * A desk with the same map on it twice. A gantry sets the same steel block on both maps, across the
 * route. D* Lite keeps what it knows and works through the few cells whose distance has changed;
 * breadth-first search lets its whole field drop and starts again from nothing. A pin stands high
 * when its cell was expanded since the change, half high when it is still known from before, and
 * low when nothing is known about it, so the relief that is left at the end is the work done. The
 * red cord is the route.
 *
 * Both planners run here, on the map below, and the counters count their expansions as the
 * project does: every change of a label for D* Lite, every cell taken from the queue for
 * breadth-first search. Over the three walls in SITES they expand about as many cells, one against
 * the other, as in the project's own test. A click on a map puts the wall there.
 */
import { Group } from 'three';
import { rrect, type V2, type V3 } from '../build';
import { clamp, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

/** The map from above: S is the start, G the goal, # a wall. */
const MAP = [
  '......#.....G',
  '.#.#..#.###..',
  '.#.#..#......',
  '.#.#..#.###..',
  '.#.#..#.....#',
  '.#....#..#..#',
  '.#.#..#..#..#',
  '...#.....#..#',
  '...#.........',
  '...#..#..#..#',
  '...#..#..#..#',
  '...#..#..#..#',
  'S..#.........',
];
const N = MAP.length;
const CELLS = N * N;
const START = MAP.join('').indexOf('S');
const GOAL = MAP.join('').indexOf('G');
/** where the new wall goes, one round after another */
const SITES = [2 + 6 * N, 6 + 7 * N, 11 + 5 * N];
const col = (c: number) => c % N;
const row = (c: number) => Math.floor(c / N);
const isWall = (c: number) => MAP[row(c)]?.[col(c)] === '#';
/** the walls as straight blocks: the first cell of each, and how many cells it covers across and down */
const BLOCKS = Array.from({ length: CELLS }, (_, c) => c).flatMap((c) => {
  if (!isWall(c) || (col(c) && isWall(c - 1)) || isWall(c - N)) return [];
  let across = 1;
  let down = 1;
  while (col(c) + across < N && isWall(c + across)) across++;
  while (isWall(c + down * N)) down++;
  return [{ c, across, down }];
});
/** the cells next to each cell: left, right, up, down */
const NEXT = Array.from({ length: CELLS }, (_, c) =>
  [[-1, 0], [1, 0], [0, -1], [0, 1]]
    .filter(([x, y]) => col(c) + x! >= 0 && col(c) + x! < N && row(c) + y! >= 0 && row(c) + y! < N)
    .map(([x, y]) => c + x! + y! * N),
);

// ---------------------------------------------------------------------------------------
// The two planners
// ---------------------------------------------------------------------------------------

interface Plan {
  /** the cells expanded, in order, and whether each was then known or had its distance struck out */
  work: { cell: number; known: boolean }[];
  /** the cells from start to goal; empty when there is no way */
  route: number[];
}

/**
 * D* Lite (Koenig and Likhachev, 2002). It searches from the goal and keeps two values for each
 * cell: `g`, the distance it has settled on, and `rhs`, the distance that follows from its
 * neighbors. Where the two differ the cell waits in a queue, and a repair works through the queue
 * only as far as it can matter to the start. (The start stays where it is on this map, so the keys
 * need no correction for a start that moved.)
 */
class DStarLite {
  private readonly g = new Float64Array(CELLS).fill(Infinity);
  private readonly rhs = new Float64Array(CELLS).fill(Infinity);
  /** the cells that wait: two keys, and a number that puts equals in the order they came */
  private readonly queue = new Map<number, [number, number, number]>();
  private came = 0;

  constructor(private readonly walls: ReadonlySet<number>) {
    this.rhs[GOAL] = 0;
    this.update(GOAL);
  }

  private key(c: number): [number, number, number] {
    const d = Math.min(this.g[c]!, this.rhs[c]!);
    return [d + Math.abs(col(c) - col(START)) + Math.abs(row(c) - row(START)), d, this.came];
  }
  private update(c: number): void {
    if (c !== GOAL) {
      let best = Infinity;
      if (!this.walls.has(c)) for (const n of NEXT[c]!) if (!this.walls.has(n)) best = Math.min(best, this.g[n]! + 1);
      this.rhs[c] = best;
    }
    this.queue.delete(c);
    if (this.g[c] === this.rhs[c]) return;
    this.queue.set(c, this.key(c));
    this.came++;
  }
  private first(): number {
    let best = -1;
    let least: readonly number[] = [Infinity, Infinity, Infinity];
    // (a heap would pay off on a larger map)
    for (const [c, q] of this.queue) if (before(q, least)) [best, least] = [c, q];
    return best;
  }

  /** The walls next to or on these cells have changed. */
  changed(cells: readonly number[]): void {
    for (const c of new Set(cells.flatMap((c) => [c, ...NEXT[c]!]))) this.update(c);
  }
  plan(): Plan {
    const { g, rhs, queue } = this;
    const work: Plan['work'] = [];
    for (;;) {
      const c = this.first();
      if (c < 0 || (rhs[START] === g[START] && !before(queue.get(c)!, this.key(START)))) break;
      queue.delete(c);
      const known = g[c]! > rhs[c]!;
      g[c] = known ? rhs[c]! : Infinity;
      work.push({ cell: c, known });
      if (!known) this.update(c);
      for (const n of NEXT[c]!) this.update(n);
    }
    // downhill from the start
    const route: number[] = [];
    if (g[START]! < Infinity) for (let c = START; route.push(c), c !== GOAL; ) c = NEXT[c]!.filter((n) => !this.walls.has(n)).reduce((a, b) => (g[b]! < g[a]! ? b : a));
    return { work, route };
  }
}
/** whether one key comes before another (their first two numbers, then the order they came in) */
const before = (a: readonly number[], b: readonly number[]): boolean => {
  const i = a[0] !== b[0] ? 0 : a[1] !== b[1] ? 1 : 2;
  return a[i]! < b[i]!;
};

/** Breadth-first search from the start, with nothing kept from the last time. */
function breadthFirst(walls: ReadonlySet<number>): Plan {
  const from = new Map([[START, START]]);
  const work: Plan['work'] = [];
  // (a Map hands out its keys in the order they were added, and takes more while it does)
  for (const c of from.keys()) {
    work.push({ cell: c, known: true });
    if (c === GOAL) break;
    for (const n of NEXT[c]!) if (!walls.has(n) && !from.has(n)) from.set(n, c);
  }
  const route: number[] = [];
  if (from.has(GOAL)) for (let c = GOAL; route.unshift(c), c !== START; ) c = from.get(c)!;
  return { work, route };
}

// ---------------------------------------------------------------------------------------
// The instrument
// ---------------------------------------------------------------------------------------

/** the desk slopes, so that the relief on it shows its sides */
const TILT = 0.36;
const PITCH = 11.3;
const FIELD = N * PITCH;
const RIM = 14;
/** middle of the desk top on the page, and its half length up the slope */
const DESK_Y = 11;
const DESK_Z = 36;
const HALF = FIELD / 2 + RIM;
const DESK_W = 323;
/** middle of each map */
const MAPS = [-(FIELD / 2 + 6.5), FIELD / 2 + 6.5] as const;
const NAMES = ['D* Lite', 'Breadth-first'] as const;

/** how high a pin stands: nothing known about the cell, known from before, expanded in this round */
const LOW = 1.5;
const KEPT = 6;
const HIGH = 14;
const PIN = 24;
const WALL = 14;
const BLOCK = 17;
const CORD = 2.7;
/**
 * The gantry: one shaft across both maps with an arm for each. How far off the desk the shaft is,
 * how far an arm reaches from it and how far down, and how far back the arms turn to carry a block
 * and to wait.
 */
const SHAFT = 27;
const REACH = 21;
const DIP = SHAFT - BLOCK - 1.4;
const CARRY = 1.2;
const REST_TURN = 1.62;
/** where the shaft waits */
const PARK = HALF + 9;

/** expansions a second; cord a second, in cells */
const RATE = 30;
const FEED = 48;
/** seconds before the first round, between the wall and the first expansion, and at the end */
const REST = 0.9;
const DROP = 0.55;
const HOLD = 2.8;

interface Board {
  /** height of each pin, how fast it moves, and where it is going */
  z: Float32Array;
  v: Float32Array;
  to: Float32Array;
  plan: Plan;
  /** expansions shown so far */
  shown: number;
  /** the route the cord lies along, and how many cells of it lie there now and in the end */
  route: number[];
  out: number;
  outTo: number;
}

function build(k: Kit): Rig {
  const s = k.still;
  const desk = new Group();
  desk.position.set(0, DESK_Y, DESK_Z);
  desk.rotation.x = -TILT;
  k.root.add(desk);
  const tilted = { at: [0, DESK_Y, DESK_Z] as V3, rot: [-TILT, 0, 0] as V3 };
  /** the point of the desk's face that is `y` up the slope and `z` above it, on the page */
  const onPage = (y: number, z: number): V2 => [DESK_Y + y * Math.cos(TILT) + z * Math.sin(TILT), DESK_Z - y * Math.sin(TILT) + z * Math.cos(TILT)];
  const cellX = (side: number, c: number) => MAPS[side]! + (col(c) - (N - 1) / 2) * PITCH;
  const cellY = (c: number) => ((N - 1) / 2 - row(c)) * PITCH;

  // ------------------------------------------------------------------ the desk
  const [edgeY, edgeZ] = onPage(-HALF, 0);
  const foot = edgeY - 42;
  s.in(tilted, (b) => {
    b.slab(DESK_W, HALF * 2, 7, M.graphite, { at: [0, 0, -7], bevel: 1.2 });
    for (const x of MAPS) {
      b.label('start', 10.5, { at: [x - FIELD / 2 + 1, -FIELD / 2 - 10.5, 0], ink: 'light', weight: 500 });
      b.label('goal', 10.5, { at: [x + FIELD / 2 - 1, FIELD / 2 + 3.5, 0], ink: 'light', weight: 500, align: 'right' });
      for (const { c, across, down } of BLOCKS) {
        b.slab(across * PITCH - 1.4, down * PITCH - 1.4, WALL, M.ink, { at: [x + (col(c) + across / 2 - N / 2) * PITCH, (N / 2 - row(c) - down / 2) * PITCH, 0], bevel: 1.4 });
      }
      for (const c of [START, GOAL]) b.lathe([[5, 0], [5, 3], [3.6, 4.4], [3.6, 7], [5, 8.4], [5, 10], [0, 10]], M.turned, { at: [x + (col(c) + 0.5 - N / 2) * PITCH, (N / 2 - row(c) - 0.5) * PITCH, 0], bevel: 0.5, segs: 18 });
    }
  });
  // the front of the desk, with a window for each counter
  const face = edgeZ - 1;
  const windows = MAPS.map((x) => x + FIELD / 2 - 27);
  const cy = (edgeY + foot) / 2;
  s.prism(rrect(DESK_W, 42), 12, M.graphite, { at: [0, cy, face - 12], bevel: 1.2, holes: windows.map((x) => rrect(54, 29, 3, x, 0)) });
  s.box(DESK_W, 42, face - 34, M.black, { at: [0, cy, (face - 34) / 2], bevel: 0 });
  MAPS.forEach((x, i) => {
    s.label(NAMES[i]!, 14, { at: [x - FIELD / 2, cy + 3, face], ink: 'light', weight: 700 });
    s.label('cells expanded', 10.5, { at: [x - FIELD / 2, cy - 12, face], ink: 'light', weight: 500 });
  });
  // the cheeks that carry it, and the rails of the gantry on top of them
  const cheek: V2[] = [onPage(PARK + 10, 14), onPage(-HALF - 3, 14), [foot - 2, edgeZ + 8], [foot - 2, 0], [onPage(PARK + 10, 14)[0], 0]].map(([y, z]) => [-z!, y!]);
  for (const d of [-1, 1]) s.prism(cheek, 7, M.black, { at: [(d * (DESK_W + 7)) / 2 - 3.5, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 1.2, back: true });
  s.in(tilted, (b) => {
    for (const d of [-1, 1]) b.rod([d * (DESK_W / 2 + 3.5), -HALF, 16], [d * (DESK_W / 2 + 3.5), PARK + 9, 16], 2.4, M.rod);
  });

  // ------------------------------------------------------------------ what moves on it
  const pins = k.copies(CELLS * 2, (b) => void b.prism(rrect(PITCH - 1.5, PITCH - 1.5), PIN, M.white, { bevel: 1.1 }), desk);
  // a length of cord from one cell to the next, round at both ends
  const r = CORD / PITCH;
  const cord = k.copies(80, (b) => void b.lathe([[0, -r], [CORD * 0.7, -r * 0.7], [CORD, 0], [CORD, 1], [CORD * 0.7, 1 + r * 0.7], [0, 1 + r]], M.red, { bevel: 0, segs: 8 }), desk);
  const shaft = k.part((b) => {
    b.rod([-DESK_W / 2 - 3.5, 0, SHAFT], [DESK_W / 2 + 3.5, 0, SHAFT], 2.8, M.rod);
    for (const d of [-1, 1]) b.slab(13, 20, 16, M.black, { at: [d * (DESK_W / 2 + 3.5), 0, SHAFT - 10], r: 2.5 });
  }, undefined, desk);
  const arms = k.copies(2, (b) => {
    b.rod([-9, 0, 0], [9, 0, 0], 5.6, M.black, { segs: 16 });
    b.box(6, REACH - 2, 4, M.steelY, { at: [0, -REACH / 2 - 1, -DIP / 2 + 1.6], rot: [Math.atan2(DIP - 3, REACH - 4), 0, 0], bevel: 0.8 });
    b.slab(PITCH - 0.6, PITCH - 0.6, 3.4, M.black, { at: [0, -REACH, -DIP], r: 1.6, bevel: 0.7 });
  }, desk);
  const blocks = k.copies(2, (b) => void b.slab(PITCH - 1, PITCH - 1, BLOCK, M.steel, { bevel: 1.3 }), desk);

  const counts = new Flips(k, 2, { w: 50, h: 24, px: 17, time: 0.2 });
  windows.forEach((x, i) => counts.at(i, x, cy, face - 11));

  // ------------------------------------------------------------------ the maps
  const walls = new Set<number>();
  for (let c = 0; c < CELLS; c++) if (MAP[row(c)]![col(c)] === '#') walls.add(c);
  const planner = new DStarLite(walls);
  const boards = [planner.plan(), breadthFirst(walls)].map((plan): Board => {
    const to = new Float32Array(CELLS).fill(LOW);
    for (const w of plan.work) to[w.cell] = KEPT;
    return { z: to.slice(), v: new Float32Array(CELLS), to, plan, shown: plan.work.length, route: plan.route, out: plan.route.length - 1, outTo: plan.route.length - 1 };
  });
  /** cells without a pin: the walls that never move, the start and the goal */
  const bare = new Set([...walls, START, GOAL]);
  boards.forEach((_, i) => {
    for (let c = 0; c < CELLS; c++) pins.at(i * CELLS + c, cellX(i, c), cellY(c), bare.has(c) ? -900 : LOW - PIN);
  });

  // ------------------------------------------------------------------ a round
  /** the gantry: where its arms are on a map, how far up the slope its shaft is, and its turn */
  const at = { x: 0, y: PARK, turn: REST_TURN };
  const from = { ...at };
  /** its moves, one after another: where to, how long, and what happens when it gets there */
  let moves: { x: number; y: number; turn: number; time: number; then?: () => void }[] = [];
  let moved = 0;
  /** the cell the block stands on, or -1 while the gantry holds it */
  let placed = -1;
  let site = -1;
  /** the cell a visitor chose for the next round */
  let chosen = -1;
  let clock = 0;
  /** when the wall came down, and when the last cord was laid */
  let landedAt = -1;
  let doneAt = REST - HOLD;

  /** Bring the arms over a cell, or down on it. */
  const go = (c: number, turn: number, time: number, then?: () => void) => void moves.push({ x: (col(c) - (N - 1) / 2) * PITCH, y: cellY(c) + REACH, turn, time, then });

  /** What was high is now known from before. Then the gantry moves the block to its next cell. */
  function begin(): void {
    const old = placed;
    const c = chosen >= 0 ? chosen : SITES[(site = (site + 1) % SITES.length)]!;
    chosen = -1;
    landedAt = -1;
    for (const b of boards) for (let i = 0; i < CELLS; i++) b.to[i] = Math.min(b.to[i]!, KEPT);
    for (const i of [0, 1]) counts.show(i, '0');
    moves = [];
    moved = 0;
    Object.assign(from, at);
    if (old >= 0) {
      go(old, CARRY, 0.85);
      go(old, 0, 0.4, () => (placed = -1));
      go(old, CARRY, 0.35);
    }
    go(c, CARRY, old < 0 ? 0.95 : 0.7, () => {
      // the route ends before the new wall
      for (const b of boards) if (b.route.includes(c)) b.outTo = b.route.indexOf(c) - 1;
    });
    go(c, 0, 0.45, () => land(c, old));
    go(c, CARRY, 0.35);
    moves.push({ x: 0, y: PARK, turn: REST_TURN, time: 0.8 });
  }

  /** The wall stands: both planners plan again. */
  function land(c: number, old: number): void {
    placed = c;
    walls.add(c);
    walls.delete(old);
    planner.changed(old < 0 ? [c] : [old, c]);
    [planner.plan(), breadthFirst(walls)].forEach((plan, i) => {
      const b = boards[i]!;
      b.plan = plan;
      b.shown = 0;
      b.to[c] = LOW;
      if (!i) return;
      b.to.fill(LOW);
      b.outTo = 0;
    });
    landedAt = clock;
    doneAt = Infinity;
  }

  /** Expands the next cells of a plan, and lays the route when all are done. */
  function expand(b: Board, upTo: number): void {
    for (; b.shown < Math.min(upTo, b.plan.work.length); b.shown++) {
      const w = b.plan.work[b.shown]!;
      b.to[w.cell] = w.known ? HIGH : LOW;
    }
  }

  /** The cord is drawn in as far as the old and the new route agree, and laid again from there. */
  function lay(b: Board, all: boolean, dt: number): boolean {
    const next = b.plan.route;
    if (b.shown === b.plan.work.length && b.route !== next) {
      let same = 0;
      while (same + 1 < next.length && next[same + 1] === b.route[same + 1]) same++;
      b.outTo = Math.min(same, b.outTo);
      if (all) b.out = b.outTo;
      if (b.out <= b.outTo) {
        b.route = next;
        b.outTo = next.length - 1;
      }
    }
    b.out = all ? b.outTo : b.out + clamp(b.outTo - b.out, -FEED * 1.6 * dt, FEED * dt);
    return b.route === next && b.out === b.outTo;
  }

  function advance(dt: number, all: boolean): void {
    clock += dt;
    moved += dt;
    for (let m = moves[0]; m; m = moves[0]) {
      const q = all ? 1 : ramp(0, m.time, moved);
      at.x = mix(from.x, m.x, q);
      at.y = mix(from.y, m.y, q);
      at.turn = mix(from.turn, m.turn, q);
      if (q < 1) break;
      moves.shift();
      moved -= m.time;
      Object.assign(from, at);
      m.then?.();
    }
    let laid = true;
    boards.forEach((b, i) => {
      if (landedAt >= 0) {
        expand(b, all ? Infinity : (clock - landedAt - DROP) * RATE);
        if (b.shown) counts.show(i, String(b.shown));
      }
      if (!lay(b, all, dt)) laid = false;
    });
    if (landedAt >= 0 && laid && doneAt === Infinity) doneAt = clock;
  }

  // ------------------------------------------------------------------ drawing it
  /** The cell under a point of the page: where the line of sight through it meets the pins. */
  function cellAt(px: number, py: number): number {
    const vh = window.innerHeight;
    const eye: V3 = [(k.right - k.left) / 2, ((vh / k.scale + k.h) * (0.5 - seen)), Math.max(vh * 1.35, 900) / k.scale];
    const up = Math.cos(TILT);
    const out = Math.sin(TILT);
    const off = (y: number, z: number) => (y - DESK_Y) * out + (z - DESK_Z) * up;
    const t = (KEPT - off(eye[1], eye[2])) / (off(py, 0) - off(eye[1], eye[2]));
    const x = mix(eye[0], px, t);
    const y = (mix(eye[1], py, t) - DESK_Y) * up - (mix(eye[2], 0, t) - DESK_Z) * out;
    const i = x < 0 ? 0 : 1;
    const q = Math.floor((x - MAPS[i]!) / PITCH + N / 2);
    const w = Math.floor(N / 2 - y / PITCH);
    return q >= 0 && q < N && w >= 0 && w < N ? w * N + q : -1;
  }
  let seen = 0.5;

  function draw(f: Frame, all: boolean): void {
    const under = f.pointer.over ? cellAt(f.pointer.x, f.pointer.y) : -1;
    boards.forEach((b, i) => {
      for (let c = 0; c < CELLS; c++) {
        if (bare.has(c)) continue;
        const to = b.to[c]! + (c === under && c !== placed ? 3 : 0);
        if (all) {
          b.z[c] = to;
          b.v[c] = 0;
        } else {
          b.v[c]! += (260 * (to - b.z[c]!) - 26 * b.v[c]!) * f.dt;
          b.z[c]! += b.v[c]! * f.dt;
        }
        const z = b.z[c]!;
        pins.lift(i * CELLS + c, z - PIN);
        pins.tint(i * CELLS + c, HUE.gray, z < KEPT ? mix(0.62, 0.3, clamp((z - LOW) / (KEPT - LOW))) : mix(0.3, 0, clamp((z - KEPT) / (HIGH - KEPT))));
      }
      const top = (c: number) => (c === START || c === GOAL ? 10 : b.z[c]!) + CORD - 0.6;
      for (let j = 0; j < 40; j++) {
        const q = clamp(b.out - j);
        const n = i * 40 + j;
        if (q <= 0) {
          cord.at(n, 0, 0, -900, 0);
          continue;
        }
        const a = b.route[j]!;
        const e = b.route[j + 1]!;
        cord.aim(n, cellX(i, a), cellY(a), top(a), mix(cellX(i, a), cellX(i, e), q), mix(cellY(a), cellY(e), q), mix(top(a), top(e), q));
      }
      const x = MAPS[i]! + at.x;
      arms.pose(i, x, at.y, SHAFT, -at.turn, 0, 0);
      if (placed >= 0) return void blocks.at(i, cellX(i, placed), cellY(placed), 1);
      // the foot of a block, seen from the shaft, turns with the arm that holds it
      const down = DIP + BLOCK;
      blocks.pose(i, x, at.y - REACH * Math.cos(at.turn) - down * Math.sin(at.turn), SHAFT + REACH * Math.sin(at.turn) - down * Math.cos(at.turn), -at.turn, 0, 0);
    });
    shaft.position.y = at.y;
    counts.step(f.dt, all);
  }

  for (const i of [0, 1]) counts.show(i, '0');
  counts.step(0, true);
  let settled = false;
  return {
    update(f) {
      seen = f.seen;
      if (f.calm) {
        if (settled) return false;
        settled = true;
        if (landedAt < 0) begin();
        advance(0, true);
        draw(f, true);
        return false;
      }
      settled = false;
      if (clock > doneAt + (chosen >= 0 ? 0 : HOLD) && !moves.length) begin();
      advance(f.dt, false);
      draw(f, false);
      return true;
    },
    press(x, y) {
      const c = cellAt(x, y);
      chosen = c >= 0 && !bare.has(c) && c !== placed ? c : -1;
      settled = false;
    },
  };
}


export default { ...SIZE.s, build } satisfies RigModule;
