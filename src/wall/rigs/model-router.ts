/**
 * Model Router: 36 questions, a small and a large model, and one budget.
 *
 * Every ball is a question. The router turns its red flap and sends the ball to the small or to the
 * large model, and what that costs comes out of the budget on the right. A question that is solved
 * goes on to the top tray. One that is not sinks into a hole in the back of the model. The two
 * trays below hold what the same 36 questions give in the other two ways: always the large model,
 * or always the small one. A tap on a tray or on a model runs that way next, on the same machine.
 *
 * What drives what: the balls roll by their own weight. A star wheel lets them go one at a time.
 * Two coils pull a rod from side to side, and that swings the flap by its tail. The screw of the
 * budget turns with every answer, and its nut goes down by what the answer costs.
 *
 * The runs overlap: while the last balls of one roll into the tray, the budget is filled up again,
 * the next balls come into the chute, and the first of them leave it.
 *
 * The totals are those of the project's README, where responses and costs are simulated. It does
 * not say which question goes to which model, so the order of the balls comes from repeatable dice.
 * A question for the small model takes 1.5 units (54 for all 36), and those for the large model
 * share the rest of what was spent.
 */
import { circle, rrect, sector, type V2, type V3 } from '../build';
import { LYING } from '../machine';
import { screwTurn, sprocketRadius, TAU } from '../mechanics';
import type { Copies } from '../parts';
import { SIZE, clamp, dice, ease, glide, mix, pointAt, ramp, type Eye, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, Track } from '../shared';
import { HUE, M } from '../surf';

const QUESTIONS = 36;
const BUDGET = 180;
/** the three ways to answer them all, as the README has them */
const RESULTS = [
  { name: 'with the router', solved: 25, spent: 180 },
  { name: 'always large', solved: 23, spent: 180 },
  { name: 'always small', solved: 13, spent: 54 },
] as const;

/** A ball: its radius, the way from one to the next in a row, and how far out its middle is. */
const R = 4.2;
const PITCH = 8.6;
const Z = 15;

/** The trays: the first place of a row, and the height of the middle of the balls in each. */
const FIRST = -142;
const ROWS = [-44, -72, -100] as const;
const placeX = (i: number): number => FIRST + i * PITCH;

/** How many times faster all of this goes than the numbers say. */
const PACE = 2.1;
/** A ball leaves at every beat. When the next one goes to the other model, the flap has two beats more to turn. */
const BEAT = 0.165;
const TURN = 2;
/**
 * Seconds after the last ball of a run has left the chute: everything is paid and the budget begins
 * to fill up, the first ball of the next run is at the end of the chute, it leaves, and the budget is
 * full. The next run waits a little longer if the trays are not ready for it.
 */
const PAID = 1;
const NEXT = 2;
const GAP = 3.2;
const FULL = 3.55;
/** The result lies in the top tray for this long, or a little longer if there is time, before its balls roll out. */
const HOLD = 1.6;
const REST = 2.6;
/** the next run is chosen this long before its first ball leaves: just before the flap has to know */
const AIM = 0.15;
/** a line under the instrument has this many seconds before the next */
const READ = 2.1 * PACE;
/** about how fast every ball rolls, in px per second (see `speed` in build) */
const ROLL = 125;
/** the seconds a ball takes to get going, to come to rest, and to move on by a place in the chute */
const GO = 0.4;
const STOP = 0.6;
const MOVE = 0.5;
/** in a row one ball moves after the other */
const LAG = 0.05;

/** How far something has come after t seconds if it gathers speed for `over` seconds, up to 1, and then keeps it. Told backwards, this is how it comes to rest. */
const gather = (t: number, over: number): number => {
  const u = clamp(t / over);
  return over * u ** 3 * (1 - u / 2) + Math.max(0, t - over);
};

/** the star wheel: its seats, and how many places it stands before the end of the chute */
const SEATS = 7;
const AHEAD = 3;

const PLATE = 6;
const HOLE = { c: 0x0c0d0f, r: 1, m: 0 };
/** z at which a ball is out of sight behind the wall */
const AWAY = -34;

/** The way of a ball, kept as points about 1 px apart. */
class Way {
  private readonly at: Float32Array;
  private readonly step: number;
  readonly length: number;
  constructor(points: readonly V3[], radius: number) {
    const track = new Track(points, radius);
    this.length = track.length;
    const n = Math.ceil(track.length);
    this.step = track.length / n;
    this.at = new Float32Array((n + 1) * 3);
    for (let i = 0; i <= n; i++) {
      const p = track.at(i * this.step);
      this.at.set([p.x, p.y, p.z], i * 3);
    }
  }
  /** Puts ball i this many px along. */
  put(balls: Copies, i: number, along: number): void {
    const { at } = this;
    const q = clamp(along / this.step, 0, at.length / 3 - 1.001);
    const a = Math.floor(q) * 3;
    const k = q - Math.floor(q);
    balls.at(i, mix(at[a]!, at[a + 3]!, k), mix(at[a + 1]!, at[a + 4]!, k), mix(at[a + 2]!, at[a + 5]!, k));
  }
}

function build(k: Kit): Rig {
  const s = k.still;
  s.prism(rrect(k.w, k.h, 6), PLATE, M.graphite, { bevel: 1.2 });

  // ------------------------------------------------------------------ the ways of the balls
  /** the axle of the flap, on the ridge of the router */
  const axle = [-39, 54] as const;
  // the chute (new balls come up behind the budget)
  const queue = new Way([[164, 113, AWAY], [164, 113, Z], [-160, 104.5, Z], [-160, 89, Z], [-60, 84.2, Z]], 7.5);
  const small = { x0: -152, x1: -84, y0: 10, y1: 51, head: 13, px: 11 };
  const large = { x0: 6, x1: 128, y0: -10, y1: 51, head: 24, px: 17 };
  // from the chute down the face of the flap, which leans to the other side, past its hub, and through one of the models
  const smallWay: V3[] = [[-60, 84.2, Z], [-30, 83.5, Z], [-49.4, 56.1, Z], [-84, 45.5, Z], [-144.5, 41.7, Z], [-144.5, 27, Z]];
  const largeWay: V3[] = [[-60, 84.2, Z], [-48, 83.7, Z], [-28.6, 56.1, Z], [6, 45.5, Z], [119.5, 41.6, Z], [119.5, 29.4, Z], [14.3, 26, Z], [14.3, 14, Z], [119.5, 10.5, Z], [119.5, -1.6, Z]];
  /** the star wheel stands under the chute, three places before its end, and reaches up to the middles of the balls */
  const star = { x: -60 - AHEAD * PITCH, ball: 84.2 + AHEAD * PITCH * 0.048, r: sprocketRadius(SEATS, PITCH), y: 0 };
  star.y = star.ball - star.r;
  const smallHole: V3 = [-93, 23.6, AWAY];
  const largeHole: V3 = [17, -5, AWAY];
  /** where the balls turn from the collector into the top tray: to the right of the last one that stays */
  const land = 83;
  const collect: V3[] = [[land, -26.4, Z], [land, ROWS[0], Z], [FIRST, ROWS[0], Z]];
  const solvedWays = [
    new Way([...smallWay, [smallHole[0], 23.7, Z], [smallHole[0], 0.1, Z], ...collect], 8),
    new Way([...largeWay, [largeHole[0], -4.9, Z], [largeHole[0], -16.4, Z], ...collect], 8),
  ];
  const missedWays = [
    new Way([...smallWay, [smallHole[0], smallHole[1], Z], smallHole], 8),
    new Way([...largeWay, [largeHole[0], largeHole[1], Z], largeHole], 8),
  ];
  /** out of the top tray, from its last place on, and behind the count */
  const leave = new Way([[placeX(QUESTIONS - 1), ROWS[0], Z], [-164, ROWS[0], Z], [-164, ROWS[0], AWAY]], 14);

  /** The steel bar a ball rolls on: it lies under the middles of the balls from a, on the left, to b. */
  const ledge = (a: V2, b: V2) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const down = R + 1.2;
    s.box(len, 2.2, 15, M.steel, { at: [(a[0] + b[0]) / 2 + Math.sin(turn) * down, (a[1] + b[1]) / 2 - Math.cos(turn) * down, PLATE + 8.5], rot: [0, 0, turn], bevel: 0.6 });
  };
  /** How high the bars of the trays are: a line of text fits on their front. */
  const BAR = 14;

  // ------------------------------------------------------------------ the chute
  ledge([-153, 104.7], [164, 113]);
  s.prism(sector(R + 7.8, R + 9.8, Math.PI / 2, Math.PI * 1.5, -153, 96.6), 15, M.steel, { at: [0, 0, PLATE + 1], bevel: 0.5 });
  ledge([-153, 88.7], [star.x - 9, star.ball + 0.4]);
  ledge([star.x + 9, star.ball - 0.4], [-58, 84.1]);
  s.prism(rrect(80, 11.6, 2.5), 11, M.black, { at: [12, 95, PLATE], bevel: 0.8 });
  s.label(`${QUESTIONS} questions`, 11, { at: [12, 91.4, PLATE + 11], ink: 'light', align: 'center' });
  s.lathe([[6, 0], [6, 2.4], [3.4, 2.4], [3.4, Z - PLATE + 8], [0, Z - PLATE + 8]], M.gray, { at: [star.x, star.y, PLATE], bevel: 0.5, segs: 16 });
  // one seat for a ball after the other, all the way round
  const wheel = k.part((b) => {
    const seat = R * 1.06;
    const out: V2[] = [];
    for (let i = 0; i < SEATS; i++) {
      const a = (i / SEATS) * TAU;
      for (let q = -2; q <= 2; q++) out.push([star.r * Math.cos(a) - seat * Math.cos(a - q * 0.42), star.r * Math.sin(a) - seat * Math.sin(a - q * 0.42)]);
    }
    b.prism(out, 9, M.steel, { holes: [circle(3.5, 0, 0, 14)], bevel: 0.6, back: true });
  }, { at: [star.x, star.y, Z - 4.5] });

  // ------------------------------------------------------------------ the two models
  for (const [box, name, hole] of [[small, 'small', smallHole], [large, 'large', largeHole]] as const) {
    const x = (box.x0 + box.x1) / 2;
    const w = box.x1 - box.x0;
    const top = box.y1 + box.head / 2;
    s.prism(rrect(w, box.y1 - box.y0 + 6, 1), 2.4, M.gray, { at: [x, (box.y0 + box.y1) / 2, PLATE], bevel: 0.5 });
    // (low enough for the light to reach the balls right under it)
    s.prism(rrect(w + 6, box.head, 3), 13, M.white, { at: [x, top, PLATE], bevel: 1.3 });
    s.label(`${name} model`, box.px, { at: [x, top - box.px * 0.35, PLATE + 13], align: 'center' });
    s.prism(circle(5.6, hole[0], hole[1], 18), 0.4, HOLE, { at: [0, 0, PLATE + 2.4], bevel: 0 });
    s.lathe([[7, 0], [7, 1.4], [5.6, 1.4], [5.6, 0.2]], M.turned, { at: [hole[0], hole[1], PLATE + 2.4], bevel: 0.4, segs: 20 });
  }
  // the walls are open where the balls come in
  const wall = (x: number, y0: number, y1: number) => void s.box(3, y1 - y0, 17, M.black, { at: [x, (y0 + y1) / 2, PLATE + 8.5], bevel: 0.8 });
  wall(small.x0, small.y0, small.y1);
  wall(small.x1, small.y0, 38.4);
  wall(large.x0, large.y0, 38.4);
  wall(large.x1, large.y0, large.y1);
  // cooling fins: the large model does more work
  for (let x = large.x0 + 2; x < large.x1; x += 9.8) s.box(4.4, 11, 16, M.gray, { at: [x, large.y1 + large.head + 7, PLATE + 8], bevel: 0.4 });
  for (const [a, b] of [[[-138, 42.1], [-84, 45.5]], [[-150, 27.4], [-101, 24.2]], [[-99, 1], [74, -25]]] as [V2, V2][]) ledge(a, b);
  for (const [a, b] of [[[6, 45.5], [113, 41.8]], [[21, 26.2], [126, 29.6]], [[8, 14.2], [113, 10.7]], [[25, -4.7], [126, -1.4]]] as [V2, V2][]) ledge(a, b);

  // ------------------------------------------------------------------ the router
  const roof: V2[] = [[-80, 5], [2, 5], [2, 39.7], [-27, 48.4], [-32, 56], [-39, 60], [-46, 56], [-51, 48.4], [-80, 39.7]];
  s.prism(roof, 9, M.black, { at: [0, 0, PLATE], bevel: 1.4 });
  ledge([-84, 45.5], [-50, 55.9]);
  ledge([-28, 55.9], [6, 45.5]);
  s.label('router', 12.5, { at: [axle[0], 9.6, PLATE + 9], ink: 'light', align: 'center' });
  /** a rod pulled from side to side by two coils turns the flap */
  const TAIL = 19;
  const rodY = axle[1] - TAIL * 0.94;
  const rodZ = PLATE + 16;
  for (const d of [-1, 1]) {
    s.cyl(6.2, 17, M.black, { at: [axle[0] + d * 19 + (d < 0 ? -17 : 0), rodY, rodZ], rot: LYING, segs: 14, bevel: 0, back: true });
    for (let i = 0; i < 4; i++) s.cyl(i % 3 ? 6.6 : 7.2, i % 3 ? 3 : 1.8, i % 3 ? M.brass : M.steel, { at: [axle[0] + d * (20.4 + i * 4.4) - 1, rodY, rodZ], rot: LYING, segs: 14, bevel: 0.4, back: true });
    s.box(17, 9, 8, M.black, { at: [axle[0] + d * 27.5, rodY, PLATE + 11], bevel: 0.6 });
  }
  const pull = k.part((b) => {
    b.cyl(1.8, 60, M.rod, { at: [-30, 0, 0], rot: [0, Math.PI / 2, 0], segs: 10 });
    b.box(9, 11, 8, M.steel, { at: [0, 0, 1], bevel: 0.8 });
  }, { at: [axle[0], rodY, rodZ] });
  s.cyl(3, rodZ + 14, M.rod, { at: [axle[0], axle[1], PLATE], segs: 14 });
  const flap = k.part((b) => {
    b.prism([[-3.6, 0], [3.6, 0], [1.7, 25], [-1.7, 25]], 16, M.red, { bevel: 0.9 });
    b.cyl(5.4, rodZ + 11 - PLATE - 2, M.red, { segs: 22, bevel: 0.9 });
    b.prism(rrect(6.4, TAIL + 6.4, 3.2, 0, -TAIL / 2), 4, M.red, { at: [0, 0, rodZ - PLATE + 4], bevel: 0.9 });
    b.screw(0, 0, rodZ - PLATE + 9, 3.4, M.steel);
    b.screw(0, -TAIL, rodZ - PLATE + 8, 2, M.steel);
  }, { at: [axle[0], axle[1], PLATE + 2] });

  // ------------------------------------------------------------------ the trays
  ROWS.forEach((y) => {
    s.box(317, BAR, 16, M.black, { at: [8.5, y - R - 0.2 - BAR / 2, PLATE + 8], bevel: 1 });
    // a dot marks each place
    for (let i = 0; i < QUESTIONS; i++) s.label('.', 14, { at: [placeX(i), y - 0.9, PLATE], ink: 'light', align: 'center' });
  });
  s.label(`solved of ${QUESTIONS}`, 11, { at: [-174, ROWS[0] + 10.5, PLATE], ink: 'light' });
  // (they hide the balls that roll out of a tray)
  const counts = new Flips(k, ROWS.length, { w: 20, h: 20, px: 12.5 });
  ROWS.forEach((y, row) => counts.at(row, -162.5, y - 5, PLATE + 14));
  /** what is written on the front of each tray: the way, and what it spent */
  const fronts = k.prints(ROWS.length * 2, 'light');
  function write(row: number, way: number): void {
    const { name, spent } = RESULTS[way]!;
    const y = ROWS[row]! - R - 6.8;
    const [a, b] = [k.print(name, 11), k.print(`${spent} units`, 11)];
    fronts.print(row * 2, a, 11, FIRST + (a.w * 11) / 2, y, PLATE + 16.2);
    fronts.print(row * 2 + 1, b, 11, 161 - (b.w * 11) / 2, y, PLATE + 16.2);
  }

  // ------------------------------------------------------------------ the budget
  const gauge = { x: 154.5, w: 43, y0: -26, y1: 119, z: PLATE + 20 };
  const zero = -15;
  const perUnit = 0.6;
  const slotH = BUDGET * perUnit + 16;
  const slotX = gauge.x + 11;
  const middle = (gauge.y0 + gauge.y1) / 2;
  s.prism(rrect(gauge.w, gauge.y1 - gauge.y0, 4), 7, M.black, {
    at: [gauge.x, middle, gauge.z],
    bevel: 1.3,
    holes: [rrect(13, slotH, 3, 11, zero + slotH / 2 - 6 - middle)],
  });
  for (const y of [gauge.y0 + 8, 88]) s.cyl(4, gauge.z - PLATE + 1, M.rod, { at: [gauge.x - 8, y, PLATE], segs: 12 });
  s.prism(rrect(24.8, slotH, 1.5), 1.4, M.white, { at: [gauge.x - 8, zero + slotH / 2 - 6, gauge.z + 7], bevel: 0.4 });
  for (let v = 0; v <= BUDGET; v += 10) {
    const long = v % 60 === 0;
    const len = long ? 4 : 2.6;
    s.box(len, long ? 1 : 0.6, 0.4, { c: HUE.ink, r: 0.7, m: 0 }, { at: [gauge.x + 4 - len / 2, zero + 2 + v * perUnit, gauge.z + 8.5], bevel: 0 });
    if (long) s.label(String(v), 10, { at: [gauge.x - 1, zero + 2 + v * perUnit - 3.6, gauge.z + 8.4], align: 'right' });
  }
  s.label('budget', 10, { at: [gauge.x, gauge.y1 - 12, gauge.z + 7], ink: 'light', align: 'center' });
  const screwZ = gauge.z + 2;
  const LEAD = 18;
  for (const y of [zero - 6, zero + slotH - 8]) s.box(12, 2, 9, M.brass, { at: [slotX, y + 1, screwZ], bevel: 0.4 });
  const screw = k.part((b) => void b.thread(3.7, LEAD, slotH - 2, M.steel, { segs: 10 }), { at: [slotX, zero - 5, screwZ], rot: [-Math.PI / 2, 0, 0] });
  const nut = k.part((b) => {
    b.box(12, 9, 11, M.brass, { bevel: 1 });
    b.prism([[-10.5, 0], [-5, -3.4], [5, -3.4], [5, 3.4], [-5, 3.4]], 2, M.white, { at: [0, 0, 5.4], bevel: 0.4 });
  }, { at: [slotX, 0, screwZ] });

  // ------------------------------------------------------------------ the order of the questions
  // Two sets of 36 balls take turns: while one runs, the other shows the last result until the tray
  // is cleared, and fills the chute behind the last ball of the run. The balls of the
  // two trays below are gray.
  const MOST = RESULTS[0].solved;
  const balls = k.copies(QUESTIONS * 2, (b) => void b.ball(R, M.white, { segs: 10 }));
  const grays = k.copies(MOST * 2, (b) => void b.ball(R, M.gray, { segs: 8 }));

  // On the collector a ball from the small model has to come half way between two from the large one.
  const longer = solvedWays[1]!.length - solvedWays[0]!.length;
  const speed = longer / (BEAT * (Math.round(longer / ROLL / BEAT - 0.5) + 0.5));
  /** what a question for the small model costs, in units */
  const cheap = RESULTS[2].spent / QUESTIONS;

  /** One way to answer them all, worked out: where each question goes, what it costs, and how many seconds after the first ball. */
  function plan(way: number) {
    const roll = dice(6637);
    const solved = new Set<number>();
    while (solved.size < RESULTS[way]!.solved) solved.add(Math.floor(roll() * QUESTIONS));
    /** 1 for the large model; with the router, questions of a kind often come one after the other */
    const side: number[] = [];
    for (let n = 0; n < QUESTIONS; n++) side.push(way ? 2 - way : n > 0 && roll() < 0.72 ? side[n - 1]! : roll() < 0.5 ? 1 : 0);
    const toLarge = side.filter((q) => q).length;
    const dear = toLarge && (RESULTS[way]!.spent - cheap * (QUESTIONS - toLarge)) / toLarge;
    const dropAt: number[] = [];
    side.forEach((q, n) => dropAt.push(n > 0 ? dropAt[n - 1]! + BEAT * (q === side[n - 1] ? 1 : 1 + TURN) : 0));
    const landAt = (n: number): number => dropAt[n]! + solvedWays[side[n]!]!.length / speed;
    /** the place of each solved question in the tray, in the order they arrive */
    const place = new Int16Array(QUESTIONS).fill(-1);
    [...solved].sort((a, b) => landAt(a) - landAt(b)).forEach((n, i) => (place[n] = i));
    /** the place of each ball in the next queue: those that fell through are free first */
    const missed = side.map((_, n) => n).filter((n) => place[n]! < 0);
    const again = side.map((_, n) => (place[n]! < 0 ? missed.indexOf(n) : missed.length + place[n]!));
    /** the way of each question, how far it goes on it, and when it has come to rest */
    const trips = side.map((q, n) => {
      const path = (place[n]! < 0 ? missedWays : solvedWays)[q]!;
      const far = path.length - Math.max(0, place[n]!) * PITCH;
      return { path, far, rest: dropAt[n]! + far / speed + (GO + STOP) / 2 };
    });
    return {
      way,
      side,
      cost: side.map((q) => (q ? dear : cheap)),
      dropAt,
      place,
      again,
      trips,
      /** when the last ball leaves the chute, and when the last one has come to rest */
      over: dropAt[QUESTIONS - 1]!,
      done: Math.max(...trips.map(({ rest }) => rest)),
      /** how far the first solved ball has to roll to the left end of the tray */
      first: trips[place.indexOf(0)]!.far,
    };
  }
  type Plan = ReturnType<typeof plan>;
  const plans = RESULTS.map((_, way) => plan(way));

  /** the seconds since the first ball of this run left the chute. It is below 0 for a moment before that */
  let clock = 0;
  /** the set of balls that runs, and which ball of each set has which question */
  let set = 0;
  const order = [0, 1].map((q) => Int16Array.from({ length: QUESTIONS }, (_, n) => q * QUESTIONS + n));
  const turned = new Int16Array(QUESTIONS);
  /** the run that goes on, the one before it, and what was asked for next (-1: nothing) */
  let run = plans[0]!;
  let last = plans[2]!;
  let wish = -1;
  /** the first ball of this run left the chute this much later than that of the one before it */
  let gap = last.over + GAP;
  /** by the clock: when the top tray is cleared, when the first ball of this run was at the end of the chute, and when that of the next is */
  let clear = 0;
  let came = 0;
  let come = 0;
  /** by the clock: when the budget begins to fill up after this run, and when it did after the one before */
  let refill = 0;
  let refilled = 0;
  /** the seats the star wheel has gone on by in all the runs before */
  let seats = 0;
  /** the ways whose results lie in the two trays below, and what lay there before the top tray was cleared */
  const below = [1, 2];
  const before = [1, 2];
  /** which way is printed on the front of each tray */
  const printed = [0, 1, 2];
  let settled = false;
  let hurry = false;
  let pace = 1;

  const lean = (q: number): number => (q ? 0.48 : -0.48);
  /** In a row that sets off ball by ball: the seconds until ball i, counted from the left end of a tray, is out of it. */
  const outAfter = (i: number): number => i * LAG + GO / 2 + (leave.length - (QUESTIONS - 1 - i) * PITCH) / speed;
  /** The latest time at which the balls of a run may set off, so that the first ball of the next one does not catch up with them. */
  const latest = (was: Plan, next: Plan): number => {
    const { solved } = RESULTS[was.way]!;
    return (next.first - (solved + 1) * PITCH) / speed - (solved - 1) * LAG;
  };
  /** The times that follow from two runs: `run` begins `gap` seconds after `last`. */
  function meet(): void {
    clear = Math.max(-AIM, Math.min(last.done - gap + REST, latest(last, run)));
    refill = run.over + PAID;
    // each ball has to be out of the tray, or behind its hole, before it rolls into the chute again
    come = run.over + NEXT;
    for (let n = 0; n < QUESTIONS; n++) {
      const at = last.place[n]!;
      const free = at < 0 ? last.trips[n]!.rest - gap : clear + outAfter(at);
      come = Math.max(come, free - last.again[n]! * LAG + queue.length / speed + STOP / 2);
    }
  }
  meet();
  came = -GAP + NEXT;
  refilled = -GAP + PAID;

  /** Ball `at` of a set on its way into the chute, and in it: the first one gets there at `then`. */
  const wait = (i: number, at: number, then: number): void => queue.put(balls, i, queue.length - at * PITCH - speed * gather(then + at * LAG - clock, STOP));

  /** Places every ball of the two sets. Returns what the count of the top tray says. */
  function moveBalls(): number {
    let count = 0;
    const { dropAt } = run;
    const mine = order[set]!;
    for (let n = 0; n < QUESTIONS; n++) {
      const { path, far, rest } = run.trips[n]!;
      const t = clock - dropAt[n]!;
      if (t < 1) {
        // it moves on by a place after each ball that leaves, and then it leaves itself
        let ahead = n;
        for (let i = 0; i < n; i++) ahead -= ramp(0, MOVE, clock - dropAt[i]! - (n - i) * LAG);
        const along = speed * gather(t, GO) - ahead * PITCH;
        if (along < 0) queue.put(balls, mine[n]!, queue.length + along - speed * gather(came + n * LAG - clock, STOP));
        else path.put(balls, mine[n]!, along);
      } else path.put(balls, mine[n]!, far - speed * gather(rest - clock, STOP));
      if (run.place[n]! >= 0 && clock > rest - 0.15) count++;
    }
    // the balls of the run before: they come to rest, they roll out of the tray behind the count, and later into the chute
    const others = order[1 - set]!;
    let there = 0;
    let old = false;
    for (let n = 0; n < QUESTIONS; n++) {
      const { path, far, rest } = last.trips[n]!;
      const at = last.place[n]!;
      const t = clock + gap;
      const out = at < 0 ? 0 : (QUESTIONS - 1 - at) * PITCH + speed * gather(clock - clear - at * LAG, GO);
      const here = at < 0 ? t < rest : out < leave.length;
      if (!here) wait(others[n]!, last.again[n]!, come);
      else if (at < 0 || clock < clear + at * LAG) path.put(balls, others[n]!, far - speed * gather(rest - t, STOP));
      else leave.put(balls, others[n]!, out);
      if (at >= 0) {
        old ||= here;
        if (t > rest - 0.15) there++;
      }
    }
    return old ? there : count;
  }

  /** The trays below: when the way of one runs now, its balls make room for those of the run before. */
  function moveTrays(): void {
    for (let r = 0; r < 2; r++) {
      const changes = below[r] !== before[r];
      // (the last ball is out before the first of the others comes in)
      const half = clear + outAfter(RESULTS[before[r]!]!.solved - 1);
      const out = clock < half;
      const { solved } = RESULTS[out ? before[r]! : below[r]!]!;
      for (let i = 0; i < MOST; i++) {
        const j = r * MOST + i;
        const by = !changes ? 0 : out ? gather(clock - clear - i * LAG, GO) : gather(half + outAfter(solved - 1) + (STOP - GO) / 2 - i * LAG - clock, STOP);
        const along = (QUESTIONS - 1 - i) * PITCH + speed * by;
        if (i >= solved || along >= leave.length) grays.at(j, 0, 0, -900, 0);
        else {
          leave.put(grays, j, along);
          grays.slide(j, grays.x[j * 4 + 3]!, ROWS[r + 1]!);
        }
      }
      counts.show(r + 1, String(solved));
    }
    // the print on their fronts, and on that of the top tray, fades while it changes: when the last ball is out
    for (let row = 0; row < 3; row++) {
      const now = row ? below[row - 1]! : run.way;
      const then = row ? before[row - 1]! : last.way;
      const half = clear + outAfter(RESULTS[then]!.solved - 1);
      const k = now === then ? 0 : 1 - Math.abs(clamp((clock - half) / 0.7, -1, 1));
      write(row, (printed[row] = clock < half ? then : now));
      for (const j of [row * 2, row * 2 + 1]) fronts.tint(j, HUE.ink, k);
    }
  }

  const fill = (since: number): number => glide(since, FULL - PAID, 0.6);
  function draw(dt: number, all: boolean): void {
    moveTrays();
    counts.show(0, String(moveBalls())).step(dt, all);

    // Each question is paid for in the moment after it has gone to its model. The flap turns when the
    // last ball for one side has left it, and it is in place before the first for the other side comes.
    const { dropAt, side, cost } = run;
    let spent = 0;
    let steps = seats;
    let turn = lean(last.side[QUESTIONS - 1]!);
    for (let n = 0; n < QUESTIONS; n++) {
      const t = clock - dropAt[n]!;
      spent += cost[n]! * ramp(0.35, 0.95, t);
      steps += ramp(0, MOVE, t - AHEAD * LAG);
      turn += (lean(side[n]!) - lean((n ? side : last.side)[(n || QUESTIONS) - 1]!)) * ramp(-0.12, 0.38, t);
    }
    // the star wheel lets the balls on one by one, and in the end the first of the next set
    steps += AHEAD * ramp(come - 0.9, come + 0.05, clock);
    wheel.rotation.z = Math.PI / 2 - (steps / SEATS) * TAU;
    // what the run before left was filled up, this one takes its share, and then it is filled up again
    const had = mix(1 - RESULTS[last.way]!.spent / BUDGET, 1, fill(clock - refilled));
    const full = mix(clamp(had - spent / BUDGET), 1, fill(clock - refill)) * BUDGET * perUnit;
    nut.position.y = budget.y = zero + 2 + full;
    screw.rotation.z = screwTurn(full, LEAD);
    flap.rotation.z = turn;
    pull.position.x = axle[0] + TAIL * Math.sin(turn);
  }

  /** The next run begins when everything is ready for it: the way that was asked for, or the next of the three. */
  function advance(): void {
    const next = plans[wish < 0 ? (run.way + 1) % 3 : wish]!;
    if (clock + AIM < Math.max(run.over + GAP, refill + FULL - PAID - 0.35, come + 1, run.done + HOLD - latest(run, next))) return;
    // the balls that lay in the tray before this run are the ones of the next
    const free = order[1 - set]!;
    for (let n = 0; n < QUESTIONS; n++) turned[last.again[n]!] = free[n]!;
    free.set(turned);
    set = 1 - set;
    seats = (seats + QUESTIONS + AHEAD) % SEATS;
    gap = clock + AIM;
    clock = -AIM;
    came = come - gap;
    refilled = refill - gap;
    last = run;
    run = next;
    wish = -1;
    hurry = false;
    said = 0;
    for (let r = 0; r < 2; r++) {
      before[r] = below[r]!;
      if (below[r] === run.way) below[r] = last.way;
    }
    meet();
  }

  // ------------------------------------------------------------------ what its parts say
  k.tell({ x: -20, y: 100, z: Z, w: 290, h: 34, name: 'Questions', plain: 'Every ball is one of 36 questions. A star wheel lets them go one at a time.', exact: '36 test cases, simulated responses and costs' });
  for (const [box, name, plain, exact] of [
    [small, 'Small model', 'Cheap, but it gets fewer questions right. A tap sends all of them here.', 'Alone: 13 of 36 for 54 units, 1.5 each'],
    [large, 'Large model', 'It gets more right and costs more. A tap sends all of them here.', 'Alone: 23 of 36 for 180 units'],
  ] as const)
    k.tell({ x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1 + box.head) / 2, z: PLATE + 13, w: box.x1 - box.x0, h: box.y1 + box.head - box.y0, name, plain, exact });
  k.tell({ x: axle[0], y: 34, z: PLATE + 14, w: 80, h: 62, name: 'Router', plain: 'It guesses if the small model will do, and turns the red flap that way.', exact: 'Logistic predictor, threshold set on 36 calibration records' });
  k.tell({ x: gauge.x, y: middle, z: gauge.z + 7, w: gauge.w, h: gauge.y1 - gauge.y0, name: 'Budget', plain: 'What may be spent on all questions together. Every answer takes its cost off.', exact: `${BUDGET} units, a cost set by hand and not money` });
  const budget = k.tell({ x: slotX - 2, y: 0, z: screwZ + 7, w: 16, h: 11, name: 'What is left', plain: 'The nut goes down by the cost of each answer.', exact: () => `${Math.round((nut.position.y - zero - 2) / perUnit)} of ${BUDGET} units` });
  ROWS.forEach((y, row) =>
    k.tell({
      x: 0,
      y: y - 5,
      z: PLATE + 16,
      w: 344,
      h: 25,
      name: row ? 'To compare' : 'Solved',
      plain: row ? 'What the same questions give in this other way. A tap runs it.' : 'Questions answered correctly in this run. The others fell through.',
      exact: () => {
        const { name, solved, spent } = RESULTS[printed[row]!]!;
        return `${name[0]!.toUpperCase()}${name.slice(1)}: ${solved} of ${QUESTIONS} for ${spent} units`;
      },
    }),
  );

  /** the lines that have been said in this run, and which run with the router this is */
  let said = 1;
  let round = 0;
  const result = ({ way }: Plan): string => {
    const { solved, spent } = RESULTS[way]!;
    return way ? `Only the ${way === 1 ? 'large' : 'small'} model: ${solved} of ${QUESTIONS} solved for ${spent} units.` : `With the router, ${solved} of ${QUESTIONS} are solved for ${spent} units.`;
  };
  /** How the run before ended, as its last balls come to rest, then what goes on now, and with the router one thing more. */
  function speak(): void {
    const n = Math.min(run.way ? 2 : 3, Math.ceil((clock - last.done + gap + 1) / READ));
    if (n <= said) return;
    said = n;
    if (n === 1) k.say(result(last));
    else if (n === 3) k.say(round++ % 2 ? 'Solved ones roll into the tray. The others fall through.' : 'Every answer is paid for out of a budget of 180 units.');
    else k.say(run.way ? `Now every question goes to the ${run.way === 1 ? 'large' : 'small'} model.` : 'The router sends each question to the small or the large model.');
  }
  let eye: Eye = { x: 0, y: 0, z: 1200 };

  // (it opens with balls in both models, and the top tray is empty)
  clear = -1;
  clock = 3.85;
  draw(0, true);

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the result of a run with the router, or of the way that was tapped, just before the budget is filled again
        const way = Math.max(0, wish);
        run = last = plans[way]!;
        before[0] = below[0] = way === 1 ? 0 : 1;
        before[1] = below[1] = way === 2 ? 0 : 2;
        wish = -1;
        hurry = false;
        clock = refill = run.done + 5;
        gap = clock;
        clear = -9;
        came = refilled = -9;
        come = run.over + NEXT;
        k.say(result(run));
        said = 3;
        draw(0, true);
        return false;
      }
      settled = false;
      eye = f.eye;
      pace = ease(pace, hurry ? 1.25 : 1, 2.5, f.dt);
      clock += f.dt * pace;
      advance();
      speak();
      draw(f.dt, false);
      return true;
    },
    /** A tap on a tray or a model runs that way next. Everywhere the rest of this run goes by sooner. */
    press(x, y) {
      hurry = true;
      settled = false;
      const p = pointAt(x, y, PLATE + 14, eye);
      const row = ROWS.findIndex((at) => Math.abs(p.y - at + 5) < 13);
      const inside = (box: typeof small): boolean => p.x > box.x0 && p.x < box.x1 && p.y > box.y0 && p.y < box.y1 + box.head;
      const way = row >= 0 ? printed[row]! : inside(small) ? 2 : inside(large) ? 1 : Math.abs(p.x - axle[0]) < 40 && Math.abs(p.y - 34) < 34 ? 0 : -1;
      if (way < 0) return;
      wish = way;
      k.say(way ? `The next run sends every question to the ${way === 1 ? 'large' : 'small'} model.` : 'The next run goes through the router.');
    },
  };
}

export default { ...SIZE.s, pace: PACE, build } satisfies RigModule;
