/**
 * Model Router: 36 questions, a small and a large model, and one budget.
 *
 * Every ball is a question. The router turns its red flap and sends the ball to the small or to the
 * large model, and what that costs comes out of the budget on the right. A question that is solved
 * goes on to the top tray. One that is not sinks into a hole in the back of the model. The two
 * trays below hold what the same 36 questions give without a router, to the same scale.
 *
 * The totals are those of the project's README, where responses and costs are simulated. It does
 * not say which question goes to which model, so the order of the balls comes from repeatable dice.
 * A question for the small model takes 1.5 units (54 for all 36), and those for the large model
 * share the rest of what was spent.
 */
import { circle, rrect, sector, type V2, type V3 } from '../build';
import type { Copies } from '../parts';
import { SIZE, clamp, dice, ease, mix, ramp, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Track } from '../shared';
import { Grain, HUE, M } from '../surf';

const QUESTIONS = 36;
const BUDGET = 180;
/** the first is the run that is shown, the others are what it is compared with */
const RESULTS = [
  { name: 'learned router', solved: 25, spent: 180 },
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

/** Seconds of a run: the top tray is cleared, the balls leave the chute one by one, and in the end the budget is filled again. */
const CLEAR = 0.1;
const START = 0.5;
const REFILL = 17.1;
const END = 18.3;
/** A ball leaves at every beat. When the next one goes to the other model, the flap has two beats more to turn. */
const BEAT = 0.165;
const TURN = 2;
/** The last ball of the run leaves the chute, and the first of the next run reaches its end, this much later. */
const NEXT = 3;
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
  const small = { x0: -152, x1: -84, y0: 10, y1: 51, head: 13, px: 10.5 };
  const large = { x0: 6, x1: 128, y0: -10, y1: 51, head: 24, px: 17 };
  // from the chute down the face of the flap, which leans to the other side, past its hub, and through one of the models
  const smallWay: V3[] = [[-60, 84.2, Z], [-30, 83.5, Z], [-49.4, 56.1, Z], [-84, 45.5, Z], [-144.5, 41.7, Z], [-144.5, 27, Z]];
  const largeWay: V3[] = [[-60, 84.2, Z], [-48, 83.7, Z], [-28.6, 56.1, Z], [6, 45.5, Z], [119.5, 41.6, Z], [119.5, 29.4, Z], [14.3, 26, Z], [14.3, 14, Z], [119.5, 10.5, Z], [119.5, -1.6, Z]];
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
  const leave = new Way([[placeX(QUESTIONS - 1), ROWS[0], Z], [-164, ROWS[0], Z], [-164, ROWS[0], AWAY]], 8);

  /** The steel bar a ball rolls on: it lies under the middles of the balls from a, on the left, to b. */
  const ledge = (a: V2, b: V2) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const down = R + 1.2;
    s.box(len, 2.2, 15, M.steel, { at: [(a[0] + b[0]) / 2 + Math.sin(turn) * down, (a[1] + b[1]) / 2 - Math.cos(turn) * down, PLATE + 8.5], rot: [0, 0, turn], bevel: 0.6 });
  };
  /** How high the bars of the chute and the trays are: a line of text fits on their front. */
  const BAR = 14;

  // ------------------------------------------------------------------ the chute
  ledge([-153, 104.7], [164, 113]);
  s.prism(sector(R + 7.8, R + 9.8, Math.PI / 2, Math.PI * 1.5, -153, 96.6), 15, M.steel, { at: [0, 0, PLATE + 1], bevel: 0.5 });
  s.in({ at: [-106.5, 86.4, 0], rot: [0, 0, Math.atan2(84.2 - 89, 100)] }, (b) => {
    b.box(93, BAR, 16, M.black, { at: [0, -R - 0.2 - BAR / 2, PLATE + 8], bevel: 1 });
    b.label(`${QUESTIONS} questions`, 10.5, { at: [0, -R - 11, PLATE + 16], ink: 'light', align: 'center' });
  });

  // ------------------------------------------------------------------ the two models
  for (const [box, name, hole] of [[small, 'small', smallHole], [large, 'large', largeHole]] as const) {
    const x = (box.x0 + box.x1) / 2;
    const w = box.x1 - box.x0;
    const top = box.y1 + box.head / 2;
    s.prism(rrect(w, box.y1 - box.y0 + 6, 1), 2.4, M.gray, { at: [x, (box.y0 + box.y1) / 2, PLATE], bevel: 0.5 });
    // (low enough for the light to reach the balls right under it)
    s.prism(rrect(w + 6, box.head, 3), 13, M.white, { at: [x, top, PLATE], bevel: 1.3 });
    s.label(name, box.px, { at: [x, top - box.px * 0.35, PLATE + 13], align: 'center' });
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
  for (let x = large.x0 + 1; x < large.x1; x += 6) s.box(2.6, 19, 16, M.gray, { at: [x, large.y1 + large.head + 11.5, PLATE + 8], bevel: 0.4 });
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
  // (copies, because a knurl is cut about the z axis of the solid itself)
  const coils = k.copies(2, (b) => {
    b.cyl(5.6, 17, { ...M.black, g: Grain.knurl }, { segs: 20, bevel: 0.8 });
    b.cyl(6.2, 2.4, M.rod, { segs: 20, bevel: 0.6 });
  });
  for (const d of [-1, 1]) {
    coils.pose(d < 0 ? 0 : 1, axle[0] + d * 19, rodY, rodZ, 0, (d * Math.PI) / 2, 0);
    s.box(14, 9, 8, M.black, { at: [axle[0] + d * 28, rodY, PLATE + 11], bevel: 0.6 });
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
  const dot = circle(1.3, 0, 0, 8);
  RESULTS.forEach(({ name, solved, spent }, row) => {
    const y = ROWS[row]!;
    s.box(317, BAR, 16, M.black, { at: [8.5, y - R - 0.2 - BAR / 2, PLATE + 8], bevel: 1 });
    s.label(name, 10.5, { at: [FIRST, y - R - 10.4, PLATE + 16], ink: 'light' });
    s.label(`${spent} units`, 10.5, { at: [161, y - R - 10.4, PLATE + 16], ink: 'light', align: 'right' });
    for (let i = 0; i < QUESTIONS; i++) {
      if (row === 0 || i >= solved) s.prism(dot, 0.4, { c: HUE.gray, r: 0.7, m: 0 }, { at: [placeX(i), y, PLATE], bevel: 0 });
      else s.ball(R, M.gray, { at: [placeX(i), y, Z], segs: 10 });
    }
  });
  s.label(`solved of ${QUESTIONS}`, 10, { at: [-174, ROWS[0] + 10.5, PLATE], ink: 'light' });
  // (they hide the balls that roll out of the top tray)
  const counts = new Flips(k, RESULTS.length, { w: 23, h: 20, px: 12.5 });
  RESULTS.forEach(({ solved }, row) => counts.at(row, -164, ROWS[row]! - 5, PLATE + 14).show(row, String(solved)));
  counts.step(0, true);

  // ------------------------------------------------------------------ the budget
  const gauge = { x: 154.5, w: 43, y0: -26, y1: 119, z: PLATE + 20 };
  const zero = -13;
  const perUnit = 0.6;
  const slotH = BUDGET * perUnit + 8;
  const slotX = gauge.x + 11;
  const middle = (gauge.y0 + gauge.y1) / 2;
  s.prism(rrect(gauge.w, gauge.y1 - gauge.y0, 4), 7, M.black, {
    at: [gauge.x, middle, gauge.z],
    bevel: 1.3,
    holes: [rrect(13, slotH, 3, 11, zero + slotH / 2 - 2 - middle)],
  });
  for (const y of [gauge.y0 + 8, 88]) s.cyl(4, gauge.z - PLATE + 1, M.rod, { at: [gauge.x - 8, y, PLATE], segs: 12 });
  s.prism(rrect(24.8, slotH, 1.5), 1.4, M.white, { at: [gauge.x - 8, zero + slotH / 2 - 2, gauge.z + 7], bevel: 0.4 });
  for (let v = 0; v <= BUDGET; v += 10) {
    const long = v % 60 === 0;
    const len = long ? 4 : 2.6;
    s.box(len, long ? 1 : 0.6, 0.4, { c: HUE.ink, r: 0.7, m: 0 }, { at: [gauge.x + 4 - len / 2, zero + 2 + v * perUnit, gauge.z + 8.5], bevel: 0 });
    if (long) s.label(String(v), 10, { at: [gauge.x - 1, zero + 2 + v * perUnit - 3.6, gauge.z + 8.4], align: 'right' });
  }
  s.label('budget', 10, { at: [gauge.x, gauge.y1 - 12, gauge.z + 7], ink: 'light', align: 'center' });
  const column = k.copies(1, (b) => void b.lathe([[5.4, -5], [5.4, 5], [0, 5]], M.rod, { rot: [-Math.PI / 2, 0, 0], segs: 24, bevel: 0.9 }));

  // ------------------------------------------------------------------ the order of the questions
  // Two sets of 36 balls take turns: while one runs, the other shows the last result until the tray
  // is cleared, and fills the chute behind the last ball of the run.
  const balls = k.copies(QUESTIONS * 2, (b) => void b.ball(R, M.white, { segs: 12 }));
  const roll = dice(6637);
  const solved = new Set<number>();
  while (solved.size < RESULTS[0].solved) solved.add(Math.floor(roll() * QUESTIONS));
  /** 1 for the large model; questions of a kind often come one after the other */
  const side: number[] = [];
  for (let n = 0; n < QUESTIONS; n++) side.push(n > 0 && roll() < 0.72 ? side[n - 1]! : roll() < 0.5 ? 1 : 0);
  /** what a question costs, in units */
  const cheap = RESULTS[2].spent / QUESTIONS;
  const toLarge = side.filter((q) => q).length;
  const dear = (RESULTS[0].spent - cheap * (QUESTIONS - toLarge)) / toLarge;

  // On the collector a ball from the small model has to come half way between two from the large one.
  const longer = solvedWays[1]!.length - solvedWays[0]!.length;
  const speed = longer / (BEAT * (Math.round(longer / ROLL / BEAT - 0.5) + 0.5));
  const dropAt: number[] = [];
  side.forEach((q, n) => dropAt.push(n > 0 ? dropAt[n - 1]! + BEAT * (q === side[n - 1] ? 1 : 1 + TURN) : START));
  const landAt = (n: number): number => dropAt[n]! + solvedWays[side[n]!]!.length / speed;
  /** the place of each solved question in the tray, in the order they arrive */
  const place = new Int16Array(QUESTIONS).fill(-1);
  [...solved].sort((a, b) => landAt(a) - landAt(b)).forEach((n, i) => (place[n] = i));
  /** the way of each question, how far it goes on it, and when it has come to rest */
  const trips = side.map((q, n) => {
    const way = (place[n]! < 0 ? missedWays : solvedWays)[q]!;
    const far = way.length - Math.max(0, place[n]!) * PITCH;
    return { way, far, rest: dropAt[n]! + far / speed + (GO + STOP) / 2 };
  });

  let clock = 0;
  /** the first ball of the set that runs */
  let set = 0;
  let settled = false;
  let hurry = false;
  let pace = 1;
  const lifted = new Spring(0);

  const lean = (n: number): number => (side[n] ? 0.48 : -0.48);

  /** Places every ball. Returns what the count of the top tray says. */
  function moveBalls(): number {
    let count = 0;
    let old = false;
    for (let n = 0; n < QUESTIONS; n++) {
      const { way, far, rest } = trips[n]!;
      const t = clock - dropAt[n]!;
      if (t < 1) {
        // it moves on by a place after each ball that leaves, and then it leaves itself
        let ahead = n;
        for (let i = 0; i < n; i++) ahead -= ramp(0, MOVE, clock - dropAt[i]! - (n - i) * LAG);
        const along = speed * gather(t, GO) - ahead * PITCH;
        if (along < 0) queue.put(balls, set + n, queue.length + along);
        else way.put(balls, set + n, along);
      } else way.put(balls, set + n, far - speed * gather(rest - clock, STOP));
      if (place[n]! >= 0 && clock > rest - 0.15) count++;

      // the ball of the other set: it rolls out of the tray behind the count, and later into the chute
      const other = QUESTIONS - set + n;
      const out = (QUESTIONS - 1 - place[n]!) * PITCH + speed * gather(clock - CLEAR - place[n]! * LAG, GO);
      if (place[n]! >= 0 && out < leave.length) {
        leave.put(balls, other, out);
        old = true;
      } else queue.put(balls, other, queue.length - n * PITCH - speed * gather(dropAt[QUESTIONS - 1]! + NEXT + n * LAG - clock, STOP));
    }
    return old ? RESULTS[0].solved : count;
  }

  function draw(f: Frame): void {
    counts.show(0, String(moveBalls())).step(f.dt, f.calm);

    // Each question is paid for in the moment after it has gone to its model. The flap turns when the
    // last ball for one side has left it, and it is in place before the first for the other side comes.
    let spent = 0;
    let turn = lean(QUESTIONS - 1);
    for (let n = 0; n < QUESTIONS; n++) {
      const t = clock - dropAt[n]!;
      spent += (side[n] ? dear : cheap) * ramp(0.35, 0.95, t);
      turn += (lean(n) - lean((n || QUESTIONS) - 1)) * ramp(-0.12, 0.38, t);
    }
    const high = mix(clamp(1 - spent / BUDGET), 1, ramp(REFILL, END - 0.1, clock)) * BUDGET * perUnit;
    column.at(0, slotX, zero + high / 2 - 3, gauge.z - 4).stretch(0, 0, high);
    flap.rotation.z = turn;
    pull.position.x = axle[0] + TAIL * Math.sin(turn);
    lifted.to = f.pointer.over && Math.hypot(f.pointer.x - axle[0], f.pointer.y - axle[1]) < 34 ? 5 : 0;
    flap.position.z = PLATE + 2 + (f.calm ? lifted.set(lifted.to).x : lifted.step(f.dt));
  }

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the result of a run, and the next 36 questions with a full budget
        clock = 0;
        hurry = false;
        draw(f);
        return false;
      }
      settled = false;
      pace = ease(pace, hurry ? 1.5 : 1, 2.5, f.dt);
      clock += f.dt * pace;
      if (clock >= END) {
        clock -= END;
        set = QUESTIONS - set;
        hurry = false;
      }
      draw(f);
      return true;
    },
    /** A click brings the end of the run, and then the next run, sooner. */
    press() {
      hurry = true;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
