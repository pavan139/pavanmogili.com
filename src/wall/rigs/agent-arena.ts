/**
 * agent-arena: one new wall, and two ways to plan the route again.
 *
 * A desk with the same map on it twice. A gantry sets the same steel block on both maps, across the
 * route. D* Lite keeps what it knows and works through the few cells whose distance has changed;
 * breadth-first search lets its whole field sink and starts again from nothing. A pin stands high
 * when its cell was expanded since the change, half high when it is still known from before, and
 * low when nothing is known about it, so the relief that is left at the end is the work done. The
 * red cord is the route.
 *
 * Both planners run here, on the map below, and the counters count their expansions as the
 * project does: every change of a label for D* Lite, every cell taken from the queue for
 * breadth-first search. Over the three walls in SITES they expand about as many cells, one against
 * the other, as in the project's own test. A click on a map puts the wall there.
 *
 * What drives what. The gantry stands on a pinion at either end, which rolls along a rack beside the
 * maps and takes it up and down the desk. A motor on its left end turns a lead screw, whose two
 * nuts take the arms across; the one on its right end turns the shaft, and with it both arms.
 */
import { Group } from '../solid';
import { rrect, type V2 } from '../build';
import { motor } from '../machine';
import { gearOutline, rackOutline, rolling, screwTurn } from '../mechanics';
import { clamp, type Eye, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE } from '../rig';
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

/**
 * The desk slopes, so that the relief on it shows its sides. Measured on the slope, with y = 0 in
 * the middle of the maps: the maps, the rim in front of them, and the one behind, where the gantry
 * waits.
 */
const TILT = 0.36;
const PITCH = 11.1;
const FIELD = N * PITCH;
const FRONT = -FIELD / 2 - 13;
const BACK = FIELD / 2 + 27;
const DESK_W = 316;
/** where the middle of the maps is on the page, and the middle of each map */
const DESK_Y = 8;
const DESK_Z = 35;
const MAPS = [-(FIELD / 2 + 6.5), FIELD / 2 + 6.5] as const;
const NAMES = ['D* Lite', 'Breadth-first'] as const;
/** height of the front with the counters */
const PANEL = 36;

/** how high a pin stands: nothing known about the cell, known from before, expanded in this round */
const LOW = 1.5;
const KEPT = 6;
const HIGH = 18;
const PIN = 26;
const WALL = 21;
const POST = 24;
const CORD = 2.6;
/** the most lengths of cord a route takes, with one new wall anywhere on this map */
const LINKS = 38;
/** the cells that have a pin: all but the walls, the start and the goal */
const PINS = Array.from({ length: CELLS }, (_, c) => c).filter((c) => !isWall(c) && c !== START && c !== GOAL);

/**
 * The gantry: one shaft across both maps, with an arm for each that carries a block. How high the
 * shaft is, how far an arm reaches, the size of a block, and how far the arms turn up to carry one
 * and to wait.
 */
const SHAFT = 34;
const REACH = 21;
const BLOCK = 21;
const CARRY = 1.15;
const WAIT = 1.62;
const PARK = FIELD / 2 + 16;
/** the lead screw behind the shaft (seen from the shaft), and how far it takes its nuts in one turn */
const SCREW = { y: 6, z: 13, lead: 44 };
/** the pinions of the gantry, the pitch line of their racks, and where these are on both sides */
const PINION = { r: 9, teeth: 12, rack: 4.5, x: 154.4 };
/** from the shaft down to the foot of a block that stands on the desk */
const DROP = SHAFT - 1;
/** how far down the slope the foot of a block is from the shaft that carries it */
const foot = (turn: number) => REACH * Math.cos(turn) + DROP * Math.sin(turn);

/** expansions a second, and after how many of them a counter turns, so that it has the time to */
const RATE = 30;
const TOLD = 25;
/** how fast the pins follow, per second, and seconds until a wave has passed from cell to cell */
const FOLLOW = 9;
const RIPPLE = 0.045;
/** seconds from the new wall to the first expansion */
const PAUSE = 0.4;
/** how much of its time the last cord has to have taken when the gantry sets off for the next wall */
const SOON = 0.35;
/** seconds for a way of this many px of the end of a cord, and how many times as long the gantry takes, which is heavy */
const lasts = (way: number): number => 0.5 + way / 250;
const HEAVY = 1.35;
/** how much of the time of a gantry move is over when the next one sets off */
const EARLY = 0.8;
/** seconds in which something that is sent elsewhere on its way loses the speed it had */
const FADE = 0.5;

/** A number that glides to another one, and can be sent elsewhere on its way without a jerk. */
class Glide {
  /** where it is going */
  goal: number;
  private from: number;
  private time = FADE;
  private t = FADE;
  /** its speed per second, now and when it was sent off */
  private v = 0;
  private kept = 0;
  constructor(public now: number) {
    this.goal = this.from = now;
  }
  /** how much of its time is over */
  get share(): number {
    return clamp(this.t / this.time);
  }
  /** Go there in this many seconds. If it is on its way there already, it stays on it. */
  send(goal: number, time: number): void {
    if (goal === this.goal) return;
    this.goal = goal;
    this.from = this.now;
    this.kept = this.v;
    this.time = Math.max(time, FADE);
    this.t = 0;
  }
  step(dt: number): void {
    this.t += dt;
    const q = clamp(this.t / FADE);
    const now = mix(this.from, this.goal, ramp(0, this.time, this.t)) + this.kept * FADE * q * (1 - q) ** 3 * (1 + 3 * q);
    // (a paused page is drawn as well, and no time goes by in it)
    if (dt) this.v = (now - this.now) / dt;
    this.now = now;
  }
  /** Be there at once. */
  finish(): void {
    this.now = this.from = this.goal;
    this.t = this.time;
    this.v = this.kept = 0;
  }
}

interface Board {
  /** height of each pin, how fast it moves, the place it is pulled toward, and where it is going */
  z: Float32Array;
  v: Float32Array;
  aim: Float32Array;
  to: Float32Array;
  /** when a wave gets to each pin, and how low it lets the pin sink */
  due: Float32Array;
  low: number;
  plan: Plan;
  /** expansions shown so far */
  shown: number;
  /** the route the cord lies along, and how many cells of it are laid */
  route: number[];
  out: Glide;
}

const colX = (c: number) => (col(c) - (N - 1) / 2) * PITCH;
const rowY = (c: number) => ((N - 1) / 2 - row(c)) * PITCH;

function build(k: Kit): Rig {
  const s = k.still;
  const desk = new Group();
  desk.position.set(0, DESK_Y, DESK_Z);
  desk.rotation.x = -TILT;
  k.root.add(desk);
  /** the point `y` up the slope and `z` above it, on the page */
  const onPage = (y: number, z: number): V2 => [DESK_Y + y * Math.cos(TILT) + z * Math.sin(TILT), DESK_Z - y * Math.sin(TILT) + z * Math.cos(TILT)];

  // ------------------------------------------------------------------ the desk
  const railX = DESK_W / 2 + 3.5;
  s.in({ at: [0, DESK_Y, DESK_Z], rot: [-TILT, 0, 0] }, (b) => {
    b.slab(DESK_W, BACK - FRONT, 7, M.graphite, { at: [0, (BACK + FRONT) / 2, -7], bevel: 1.2 });
    b.box(DESK_W, 1.5, 1.5, M.steel, { at: [0, FRONT + 0.8, 0.2], bevel: 0.5 });
    for (const x of MAPS) {
      b.label('start', 11, { at: [x - FIELD / 2 + 1, -FIELD / 2 - 9.5, 0], ink: 'light', weight: 500 });
      b.label('goal', 11, { at: [x + FIELD / 2 - 10, FIELD / 2 + 12, 0], ink: 'light', weight: 500, align: 'right' });
      for (const { c, across, down } of BLOCKS) {
        b.slab(across * PITCH - 1.4, down * PITCH - 1.4, WALL, M.rubber, { at: [x + colX(c) + ((across - 1) * PITCH) / 2, rowY(c) - ((down - 1) * PITCH) / 2, 0], bevel: 1.3 });
      }
      // the posts at the start and the goal, with a neck that the cord is tied to
      for (const c of [START, GOAL]) b.lathe([[5, 0], [5, POST - 11], [3, POST - 9], [3, POST - 2.6], [5, POST - 2], [5, POST], [0, POST]], M.turned, { at: [x + colX(c), rowY(c), 0], bevel: 0.5, segs: 18 });
    }
    for (const d of [-1, 1]) {
      b.rod([d * railX, FRONT, 16], [d * railX, BACK - 1, 16], 2.4, M.rod, { segs: 10 });
      // (a prism has no back: both racks turn their faces to the middle, where they are seen from)
      b.prism(d < 0 ? rackOutline(FRONT + 4, BACK - 3, 1.5, 4) : rackOutline(3 - BACK, -4 - FRONT, 1.5, 4), 4, M.steel, { at: [d * (PINION.x + 2), 0, PINION.rack], rot: [Math.PI / 2, (-d * Math.PI) / 2, 0], bevel: 0 });
    }
  });
  // the front, with a window for each counter
  const [edgeY, edgeZ] = onPage(FRONT, 0);
  const face = edgeZ - 0.6;
  const mid = edgeY - PANEL / 2;
  const windows = MAPS.map((x) => x + FIELD / 2 - 26);
  s.prism(rrect(DESK_W, PANEL), 12, M.graphite, { at: [0, mid, face - 12], bevel: 1.2, holes: windows.map((x) => rrect(52, 27, 3, x, 0)) });
  s.box(DESK_W, PANEL, face - 34, M.black, { at: [0, mid, (face - 34) / 2], bevel: 0 });
  MAPS.forEach((x, i) => {
    s.label(NAMES[i]!, 14, { at: [x - FIELD / 2, mid + 2.5, face], ink: 'light', weight: 700 });
    s.label('cells expanded', 11, { at: [x - FIELD / 2, mid - 11.5, face], ink: 'light', weight: 500 });
  });
  // the cheeks that carry it all: outlines seen from the side, turned to stand across the page
  const [topY, topZ] = onPage(BACK, 14);
  const cheek: V2[] = [[-topZ, topY], [-onPage(FRONT - 3, 14)[1], onPage(FRONT - 3, 14)[0]], [-edgeZ - 8, edgeY - PANEL - 2], [0, edgeY - PANEL - 2], [0, topY]];
  for (const d of [-1, 1]) s.prism(cheek, 7, M.black, { at: [d * railX - 3.5, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 1.2, back: true });

  // ------------------------------------------------------------------ what moves on it
  const pins = k.copies(PINS.length * 2, (b) => void b.prism(rrect(PITCH - 1.5, PITCH - 1.5), PIN, M.white, { bevel: 1.1 }), desk);
  // round bars: the lengths of both cords, and for each arm its nut on the lead screw and the bar down to its hub
  const bars = k.copies(LINKS * 2 + 4, (b) => void b.cyl(1, 1, M.white, { bevel: 0, segs: 7 }), desk);
  for (let i = 0; i < LINKS * 2; i++) bars.tint(i, HUE.red);
  for (const i of [0, 1]) bars.tint(LINKS * 2 + i, 0xcfa24a, 0.9);
  const shaft = k.part((b) => {
    b.rod([-railX, 0, SHAFT], [railX, 0, SHAFT], 2.8, M.rod);
    for (const d of [-1, 1]) {
      b.slab(13, 20, 38, M.black, { at: [d * railX, 0.5, SHAFT - 18], r: 2.5 });
      b.rod([d * PINION.x, 0, PINION.rack + PINION.r], [d * railX, 0, PINION.rack + PINION.r], 2.4, M.rod, { segs: 8 });
      motor(b, 12, 11, { at: [d * railX, 0.5, SHAFT + 20], rot: [0, -Math.PI / 2, 0] });
    }
  }, undefined, desk);
  const screw = k.part((b) => void b.thread(2.8, SCREW.lead, 2 * railX - 12, M.steel, { at: [6 - railX, 0, 0], rot: [0, Math.PI / 2, 0], segs: 7 }), undefined, desk);
  const pinions = k.copies(2, (b) => void b.prism(gearOutline(PINION.teeth, PINION.r), 4, M.brass, { at: [0, 0, -2], bevel: 0, crease: 26 }), desk);
  // an arm ends in a cup, which fits over the ring on top of a block
  const hand = BLOCK - DROP;
  const arms = k.copies(2, (b) => {
    b.rod([-4.5, 0, 0], [4.5, 0, 0], 5.4, M.black, { segs: 14 });
    b.box(6.4, REACH - 1, 4, M.steelY, { at: [0, -REACH / 2 - 1, hand / 2 + 2.5], rot: [Math.atan2(-hand - 3, REACH - 3), 0, 0], bevel: 0.8 });
    b.cyl(5, 5.4, M.turned, { at: [0, -REACH, hand + 0.4], segs: 14, bevel: 0.8 });
  }, desk);
  const blocks = k.copies(2, (b) => {
    b.slab(PITCH - 1, PITCH - 1, BLOCK - 5, M.steel, { bevel: 0.6 });
    b.slab(PITCH - 0.6, PITCH - 0.6, 5, M.rubber, { at: [0, 0, BLOCK - 5], bevel: 1.2 });
    b.cyl(4, 3.4, M.turned, { at: [0, 0, BLOCK - 0.4], bore: 2, segs: 14, bevel: 0.6 });
  }, desk);

  const counts = new Flips(k, 2, { w: 48, h: 23, px: 17 });
  windows.forEach((x, i) => counts.at(i, x, mid, face - 10.5));

  // ------------------------------------------------------------------ the maps
  const walls = new Set(Array.from({ length: CELLS }, (_, c) => c).filter(isWall));
  const planner = new DStarLite(walls);
  const boards = [planner.plan(), breadthFirst(walls)].map((plan, i): Board => {
    const to = new Float32Array(CELLS).fill(LOW);
    for (const w of plan.work) to[w.cell] = KEPT;
    PINS.forEach((c, j) => pins.at(i * PINS.length + j, MAPS[i]! + colX(c), rowY(c), to[c]! - PIN));
    const due = new Float32Array(CELLS).fill(Infinity);
    return { z: to.slice(), v: new Float32Array(CELLS), aim: to.slice(), to, due, low: KEPT, plan, shown: plan.work.length, route: plan.route, out: new Glide(plan.route.length - 1) };
  });

  // ------------------------------------------------------------------ a round
  /** the gantry: where on a map it holds the foot of its blocks, and how far its arms are turned up */
  const at = { x: new Glide(0), y: new Glide(PARK - foot(WAIT)), turn: new Glide(WAIT) };
  /**
   * its moves, one after another: where to, what makes way when it sets off (and how long that
   * takes), and what happens when it is there
   */
  let moves: { x: number; y: number; turn: number; first?: () => number; then?: () => void }[] = [];
  /** the cell the blocks stand on, or -1 while the gantry holds them */
  let placed = -1;
  /** the cell of the new wall: as the planners know it, and where it is about to stand */
  let known = -1;
  let next = -1;
  let site = -1;
  /** whether the wall that is on its way will stand on a route (one that a visitor has set may not) */
  let across = true;
  /** what the line under it is about: a wall that somebody waits for, the search, or its result */
  let about: 'wall' | 'search' | 'result' = 'wall';
  let clock = 0;
  /** when the new wall came down, and how much of its time the last cord has taken after that */
  let landedAt = Infinity;
  let laid = 0;

  /** The gantry sets off on the next of its moves. A longer way takes more time. */
  function setOff(): void {
    const m = moves[0];
    if (!m) return;
    const way = Math.hypot(m.x - at.x.now, m.y - at.y.now, (m.turn - at.turn.now) * Math.hypot(REACH, DROP));
    const time = Math.max(HEAVY * lasts(way), m.first?.() ?? 0);
    at.x.send(m.x, time);
    at.y.send(m.y, time);
    at.turn.send(m.turn, time);
  }
  /** Bring the arms over a cell, let them down on it, and turn them up again. */
  function visit(c: number, then: () => void, first?: () => number, low?: () => number): void {
    // (over the cells at the back only as far as the shaft can go)
    const over = { x: colX(c), y: Math.min(rowY(c), PARK - foot(CARRY)), turn: CARRY };
    moves.push({ ...over, first }, { x: over.x, y: rowY(c), turn: 0, first: low, then }, over);
  }

  /** What the last round found is now known from before, first of all in the cells next to this one. */
  function settle(c: number): number {
    for (const b of boards) {
      expand(b, Infinity, KEPT);
      sink(b, KEPT, (p) => Math.hypot(col(p) - col(c), row(p) - row(c)));
    }
    return 0;
  }
  /**
   * The gantry takes the blocks to this cell. If nobody asked for it, the last cord is still on its
   * way then, and the relief stays as it is until the arms come down for the blocks: that is the time
   * to read the result.
   */
  function begin(c: number, asked: boolean): void {
    about = asked ? 'wall' : 'result';
    if (asked) settle(c);
    landedAt = Infinity;
    laid = 0;
    across = boards.some((b) => b.plan.route.includes(c));
    next = known;
    moves = [];
    // (if its arms are down, they come up where they are)
    if (at.turn.now < CARRY * 0.9) moves.push({ x: at.x.goal, y: at.y.goal, turn: CARRY });
    // (and the pins around the blocks make way before these lean over)
    if (placed >= 0) visit(placed, () => (placed = -1), undefined, () => (asked ? 0 : settle(placed)));
    visit(c, () => land(c), () => {
      // the cords are out of the way when it gets there
      next = c;
      return Math.max(...boards.map((b) => (b.route.includes(c) ? lasts((b.out.now - b.route.indexOf(c) + 1) * PITCH) : 0)));
    });
    moves.push({ x: 0, y: PARK - foot(WAIT), turn: WAIT });
    setOff();
  }

  /** The wall stands: both planners plan again, and the one that keeps nothing lets its field sink. */
  function land(c: number): void {
    walls.delete(known);
    walls.add(c);
    planner.changed(known < 0 ? [c] : [known, c]);
    placed = known = c;
    [planner.plan(), breadthFirst(walls)].forEach((plan, i) => {
      const b = boards[i]!;
      b.plan = plan;
      b.shown = 0;
      if (i) sink(b, LOW, (p) => Math.hypot(col(p) - col(c), row(p) - row(c)));
      b.to[c] = LOW;
    });
    landedAt = clock;
    about = 'search';
  }

  /** Lets the pins of a map sink to this height, in a wave: `far` says how many cells it has to go. */
  function sink(b: Board, low: number, far: (cell: number) => number): void {
    b.low = low;
    for (const p of PINS) b.due[p] = clock + far(p) * RIPPLE;
  }

  /** Shows the expansions of a map up to this number, and how high the cells stand then. */
  function expand(b: Board, count: number, high = HIGH): void {
    for (; b.shown < Math.min(count, b.plan.work.length); b.shown++) {
      const w = b.plan.work[b.shown]!;
      b.to[w.cell] = w.known ? high : LOW;
      // (the wave has nothing to do here any more)
      b.due[w.cell] = Infinity;
    }
  }

  /** What a counter says. It leaves out the last step before the end, if that would come too soon. */
  function told(b: Board): number {
    const all = b.plan.work.length;
    return b.shown === all ? all : TOLD * Math.max(0, Math.min(Math.floor(b.shown / TOLD), Math.round(all / TOLD) - 1));
  }

  /**
   * Moves the cord of a map toward where it belongs, and says how much of its time it has taken on
   * its way along the new route. A new wall cuts it. Breadth-first search has no use for what is left and draws it in; D*
   * Lite draws it in as far as the new route has another way, and lays it again from there.
   */
  function lay(b: Board, i: number, all: boolean, dt: number): number {
    const { route } = b.plan;
    const done = b.shown === b.plan.work.length;
    const cut = b.route.indexOf(next);
    let to = cut < 0 ? b.route.length - 1 : cut - 1;
    if (i && !done) to = 0;
    else if ((done || b.shown) && b.route !== route) {
      let same = 0;
      while (same + 1 < route.length && route[same + 1] === b.route[same + 1]) same++;
      to = Math.min(to, same);
      if (done && (all || b.out.now < to + 1e-3)) {
        b.route = route;
        to = route.length - 1;
      }
    }
    b.out.send(to, lasts(Math.abs(to - b.out.now) * PITCH));
    if (all) b.out.finish();
    else b.out.step(dt);
    return b.route === route ? b.out.share : 0;
  }

  function advance(dt: number, all: boolean): void {
    clock += dt;
    at.x.step(dt);
    at.y.step(dt);
    at.turn.step(dt);
    // the next move sets off while this one comes to rest, unless something has to happen first
    while (moves[0] && (all || Math.min(at.x.share, at.y.share, at.turn.share) >= (moves[0].then ? 1 : EARLY))) {
      moves.shift()!.then?.();
      setOff();
    }
    if (all) for (const g of [at.x, at.y, at.turn]) g.finish();
    const landed = landedAt < Infinity;
    laid = landed ? 1 : 0;
    boards.forEach((b, i) => {
      for (const p of PINS) {
        if (all ? b.due[p] === Infinity : clock < b.due[p]!) continue;
        b.due[p] = Infinity;
        b.to[p] = Math.min(b.to[p]!, b.low);
      }
      if (landed) {
        expand(b, all ? Infinity : (clock - landedAt - PAUSE) * RATE);
        counts.show(i, String(told(b)));
      }
      laid = Math.min(laid, lay(b, i, all, dt));
    });
  }

  // ------------------------------------------------------------------ drawing it
  let eye: Eye = { x: 0, y: 0, z: 1000 };
  /** The cell under a point of the page: where the line of sight through it meets the pins. */
  function cellAt(px: number, py: number): number {
    // how far the eye and the point are above the slope, and where on it the line between them ends
    const above = (y: number, z: number) => (y - DESK_Y) * Math.sin(TILT) + (z - DESK_Z) * Math.cos(TILT) - KEPT;
    const t = above(eye.y, eye.z) / (above(eye.y, eye.z) - above(py, 0));
    const x = mix(eye.x, px, t);
    const y = (mix(eye.y, py, t) - DESK_Y) * Math.cos(TILT) - (mix(eye.z, 0, t) - DESK_Z) * Math.sin(TILT);
    const q = Math.floor((x - MAPS[x < 0 ? 0 : 1]) / PITCH + N / 2);
    const w = Math.floor(N / 2 - y / PITCH);
    return q >= 0 && q < N && w >= 0 && w < N ? w * N + q : -1;
  }

  function draw(f: Frame, all: boolean): void {
    // the shaft gives way as the arms turn, so that a block comes straight down on its cell
    const up = at.turn.now;
    const shaftY = Math.min(PARK, at.y.now + foot(up));
    // (each pin does what a Spring does)
    const h = f.dt / 2;
    const near = 1 - Math.exp(-FOLLOW * h);
    const under = f.pointer.over ? cellAt(f.pointer.x, f.pointer.y) : -1;
    boards.forEach((b, i) => {
      PINS.forEach((c, j) => {
        const to = b.to[c]! + (c === under && c !== placed ? 3 : 0);
        if (all) {
          b.z[c] = b.aim[c] = to;
          b.v[c] = 0;
        } else
          for (let q = 0; q < 2; q++) {
            b.aim[c]! += (to - b.aim[c]!) * near;
            b.v[c]! += (FOLLOW * FOLLOW * (b.aim[c]! - b.z[c]!) - 2 * FOLLOW * b.v[c]!) * h;
            b.z[c]! += b.v[c]! * h;
          }
        const z = b.z[c]!;
        pins.lift(i * PINS.length + j, z - PIN);
        // the less a pin has to say, the grayer it is
        pins.tint(i * PINS.length + j, HUE.gray, z < KEPT ? mix(0.92, 0.5, clamp((z - LOW) / (KEPT - LOW))) : mix(0.5, 0, clamp((z - KEPT) / (HIGH - KEPT))));
      });
      const top = (c: number) => (c === START || c === GOAL ? POST - 6.5 : b.z[c]! + CORD - 0.6);
      for (let j = 0; j < LINKS; j++) {
        const q = clamp(Math.min(b.out.now, b.route.length - 1) - j);
        const n = i * LINKS + j;
        if (q < 1e-3) {
          bars.at(n, 0, 0, -900, 0);
          continue;
        }
        const a = b.route[j]!;
        const e = b.route[j + 1]!;
        const [ax, ay, az] = [colX(a), rowY(a), top(a)];
        const [dx, dy, dz] = [colX(e) - ax, rowY(e) - ay, top(e) - az];
        // (it begins a little before its cell, so that the corners are filled)
        const p = -CORD / Math.hypot(dx, dy, dz);
        bars.aim(n, MAPS[i]! + ax + dx * p, ay + dy * p, az + dz * p, MAPS[i]! + ax + dx * q, ay + dy * q, az + dz * q, CORD);
      }
      const x = MAPS[i]! + at.x.now;
      arms.pose(i, x, shaftY, SHAFT, -up, 0, 0);
      if (placed >= 0) blocks.at(i, MAPS[i]! + colX(placed), rowY(placed), 1);
      else blocks.pose(i, x, shaftY - foot(up), SHAFT + REACH * Math.sin(up) - DROP * Math.cos(up), -up, 0, 0);
    });
    shaft.position.y = shaftY;
    screw.position.set(0, shaftY + SCREW.y, SHAFT + SCREW.z);
    screw.rotation.x = screwTurn(at.x.now, SCREW.lead);
    for (const i of [0, 1]) {
      const x = MAPS[i]! + at.x.now;
      bars.aim(LINKS * 2 + i, x - 5, shaftY + SCREW.y, SHAFT + SCREW.z, x + 5, shaftY + SCREW.y, SHAFT + SCREW.z, 5);
      bars.aim(LINKS * 2 + 2 + i, x, shaftY, SHAFT, x, shaftY + SCREW.y, SHAFT + SCREW.z, 2.6);
      // (as the racks do, each of them turns its face to the middle)
      const turn = rolling(shaftY, PINION.r, PINION.teeth, -Math.PI / 2);
      pinions.pose(i, (i * 2 - 1) * PINION.x, shaftY, PINION.rack + PINION.r, Math.PI / 2, (0.5 - i) * Math.PI, i ? Math.PI - turn : turn);
    }
    [beamIs.y, beamIs.z] = onPage(shaftY + 4, SHAFT + 14);
    [wallIs.y, wallIs.z] = onPage(shaftY - foot(up), BLOCK);
    if (placed >= 0) [wallIs.y, wallIs.z] = onPage(rowY(placed), BLOCK);
    wallIs.x = MAPS[0] + (placed >= 0 ? colX(placed) : at.x.now);

    const [mine, other] = boards.map((b) => b.plan.work.length);
    if (about === 'wall') k.say(across ? 'A new wall is on its way, and it will stand across the route.' : 'A new wall is on its way, to a cell beside the route.');
    else if (about === 'search' && !all) k.say('D* Lite repairs what the wall changed. The other one starts anew.');
    else if (!boards[0]!.plan.route.length) k.say('This wall closes the last way. Both planners find no route.');
    else k.say(`Both routes are equally long, for ${mine} cell${mine === 1 ? '' : 's'} against ${other}.`);
    counts.step(f.dt, all);
  }

  // ------------------------------------------------------------------ what each part is
  const spot = (x: number, y: number, z: number, w: number, h: number) => ({ x, y: onPage(y, z)[0], z: onPage(y, z)[1], w, h });
  k.tell({ ...spot(MAPS[0], 0, KEPT, FIELD, FIELD * 0.94), name: 'D* Lite', plain: 'It keeps what it knows and repairs only the part that the new wall changed.', exact: 'Incremental search that keeps g and rhs for every cell' });
  k.tell({ ...spot(MAPS[1], 0, KEPT, FIELD, FIELD * 0.94), name: 'Breadth-first', plain: 'It forgets everything and searches the whole map again, step by step.', exact: 'Both agree in all 156 saved cases, 30 of them without a route' });
  MAPS.forEach((x, i) => k.tell({ x, y: mid, z: face, w: FIELD, h: PANEL, name: 'Counter', plain: 'How many cells this planner had to work through after the new wall.', exact: i ? 'But D* Lite checked more edges: 102,522 against 52,268' : 'Saved test, 156 repairs: 5,108 cells against 13,193' }));
  const beamIs = k.tell({ ...spot(0, PARK, SHAFT, DESK_W, 22), name: 'Gantry', plain: 'It sets the same new wall on both maps at the same moment.', exact: 'Rack and pinion for one way, a lead screw for the other' });
  const wallIs = k.tell({ ...spot(MAPS[0], PARK, SHAFT, 20, 26), name: 'New wall', plain: 'The world has changed. A tap on a free cell puts the wall there.', exact: 'One changed cell; both planners get the same map' });

  /** the next of the walls in SITES */
  const another = () => SITES[(site = (site + 1) % SITES.length)]!;

  for (const i of [0, 1]) counts.show(i, '0');
  counts.step(0, true);
  begin(another(), true);
  let settled = false;
  return {
    update(f) {
      eye = f.eye;
      if (f.calm) {
        if (settled) return false;
        settled = true;
        advance(0, true);
        draw(f, true);
        return false;
      }
      settled = false;
      if (!moves.length && laid > SOON) begin(another(), false);
      advance(f.dt, false);
      draw(f, false);
      return true;
    },
    press(x, y) {
      const c = cellAt(x, y);
      begin(PINS.includes(c) && c !== known ? c : another(), true);
      settled = false;
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 0.5, build } satisfies RigModule;
