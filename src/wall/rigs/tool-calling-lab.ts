/**
 * Programs of tool calls, judged by running them.
 *
 * The task stands on the sign. Three programs were proposed for it, each a few calls of the robot's
 * tools, and each of them is run: a hand goes to the call that is due, and the robot does it on the
 * cells of its board.
 *
 *  - The first program ends in the right cell, but it leaves out the pickup.
 *  - The second goes one cell too far. The robot leans on the edge, and none of the program counts.
 *  - The third does what the task says.
 *
 * What happened decides whether a program is chosen or rejected: pairs of those are what preference
 * training (DPO) learns from. The outcomes are not written down here: `run` works them out by the
 * rules in the project's README.
 *
 * What drives what: a motor behind the plate turns the brass gear, and that the crank gear. Each turn
 * of the crank gear takes the pin on it through one slot of the step wheel (a Geneva drive), which
 * moves on by a sixth and stands still in between. The gear on the step wheel moves the rack by
 * one cell, and the robot rides on the rack. The motor never waits: while the robot stands at the
 * ruby, the pin swings round its far side, where there is no slot, and comes back from there. The
 * hand rides on a screw with a motor of its own.
 */
import { circle, sector, type V2 } from '../build';
import { carriage, flange, motor, pillow, rail } from '../machine';
import { Geneva, meshed, pitchRadius, rackOutline, rolling, screwTurn, TAU } from '../mechanics';
import { clamp, SIZE, type Frame, glide, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/** The task, and the programs that are proposed for it. Every step goes one cell to the east. */
const TASK = { text: 'Go 2 cells east. Pick up ruby.', steps: 2 };
type Call = { tool: 'move'; steps: number } | { tool: 'pick' };
const PROGRAMS: readonly (readonly Call[])[] = [
  [{ tool: 'move', steps: 2 }],
  [{ tool: 'move', steps: 3 }, { tool: 'pick' }],
  [{ tool: 'move', steps: 2 }, { tool: 'pick' }],
];
/** The board is 7 by 7 cells. Its middle row is shown, where the robot and the ruby are. */
const CELLS = 7;
const START = 4;
const RUBY = START + TASK.steps;

/** What running a program leads to: how many cells it goes, and how it ends. */
interface Outcome {
  steps: number;
  blocked: boolean;
  holds: boolean;
  good: boolean;
}
function run(program: readonly Call[]): Outcome {
  let at = START;
  let blocked = false;
  let holds = false;
  for (const call of program) {
    if (call.tool === 'pick') holds = at === RUBY;
    for (let i = 0; call.tool === 'move' && i < call.steps && !blocked; i++) {
      if (at + 1 < CELLS) at++;
      else blocked = true;
    }
    if (blocked) break;
  }
  return { steps: at - START, blocked, holds, good: !blocked && holds && at === RUBY };
}
const spell = (call: Call): string => (call.tool === 'move' ? `move(east, ${call.steps})` : 'pick(ruby)');
const verdict = (o: Outcome): string => (o.good ? 'task done' : o.blocked ? 'off the board' : 'no pickup');

/** Seconds: a turn of the crank gear, and with it one cell; and how long it takes to get going and to stop. */
const TURN = 1.8;
const SOFT = 0.7;
/**
 * The pin is in a slot during the middle third of a turn. How far past its far side the gear swings
 * before it turns back, in turns: where the robot sets off, at the ruby, and with the robot against
 * the edge of the board.
 */
const NEAR = 0.1;
const FAR = 0.3;
const EDGE = 0.4;
/** px per second of the hand */
const HAND = 110;

/** A program, and the seconds at which things happen to it. */
interface Job extends Outcome {
  calls: string[];
  verdict: string;
  /** the robot stands in its last cell, the drive turns back, the robot leaves the cell; what came of it is shown, the program is judged; all is over */
  stop: number;
  there: number;
  leave: number;
  done: number;
  judged: number;
  end: number;
}
const JOBS = PROGRAMS.map((program): Job => {
  const o = run(program);
  const stop = (NEAR + o.steps - 1 / 3) * TURN + SOFT / 2;
  const there = (NEAR + o.steps + (o.blocked ? EDGE : FAR)) * TURN + SOFT;
  // (a program that forgets the pickup leaves the robot standing there as well, long enough to notice)
  const done = o.blocked ? there : stop + (o.holds ? 1 : 1.3);
  return { ...o, calls: program.map(spell), verdict: verdict(o), stop, there, leave: 2 * there - stop, done, judged: done + 2.2, end: 2 * there };
});

/** a cell, and so the way of the rack for one step of the step wheel */
const CELL = 28;
const PLACES = 6;
const PINION = { teeth: 18, r: (CELL * PLACES) / TAU };
/** the two gears of the drive */
const DRIVE = { teeth: 18, mate: 12, module: 4 };
/** how far the robot gives when it leans on the edge, in px */
const GIVE = 1.8;

function build(k: Kit): Rig {
  const s = k.still;
  const base = 6;
  plate(s, 0, 0, k.w - 2, k.h - 2, { t: base, screws: false });

  // ------------------------------------------------------------------ the sign with the task
  s.box(k.w - 14, 25, 14, M.black, { at: [0, 100, base + 7], bevel: 1.4 });
  for (const e of [-1, 1]) s.screw(e * 163, 100, base + 14, 3, M.steel);
  s.label(TASK.text, 16, { at: [0, 94.6, base + 14], align: 'center', ink: 'light', weight: 700 });

  // ------------------------------------------------------------------ the cells, and the rail under them
  const laneX = -172;
  const laneY = 66;
  const cellX = (c: number) => laneX + (c + 0.5) * CELL;
  const cellTop = 16;
  s.box(CELLS * CELL + 8, 36, 7, M.black, { at: [laneX + (CELLS * CELL) / 2, laneY, base + 3.5], bevel: 1 });
  for (let c = 0; c < CELLS; c++) s.box(CELL - 2, 28, cellTop - 10, c === START ? M.gray : M.white, { at: [cellX(c), laneY, 10 + (cellTop - 10) / 2], bevel: 1.3 });
  // the edge of the board
  const edgeX = laneX + CELLS * CELL + 6;
  s.box(3.4, 34, 24, M.steelY, { at: [edgeX - 0.8, laneY + 1, base + 12], bevel: 1 });
  const railY = 39;
  rail(s, laneX, railY, laneX + CELLS * CELL, railY, { z: base, w: 9, h: 7, step: 49 });

  // ------------------------------------------------------------------ the drive
  const wheelAt: V2 = [-104, -18];
  const geneva = new Geneva(PLACES, 56, 3.6);
  /** from the axis of the crank gear to that of the step wheel */
  const toward = (Math.PI * 3) / 4;
  const driveAt: V2 = [wheelAt[0] - geneva.apart * Math.cos(toward), wheelAt[1] - geneva.apart * Math.sin(toward)];
  const [R, r] = [pitchRadius(DRIVE.teeth, DRIVE.module), pitchRadius(DRIVE.mate, DRIVE.module)];
  const mateToward = -0.04;
  const mateAt: V2 = [driveAt[0] + (R + r) * Math.cos(mateToward), driveAt[1] + (R + r) * Math.sin(mateToward)];
  for (const [x, y] of [wheelAt, driveAt, mateAt]) s.lathe([[9, 0], [9, 1.4], [0, 1.4]], M.brass, { at: [x, y, base], segs: 24 });
  const large = k.part((b) => {
    b.gear({ teeth: DRIVE.teeth, r: R, t: 3, hub: geneva.lock * 0.9 }, M.steel, { bevel: 0.4 });
    // the disk that holds the step wheel between two steps, cut away where the pin is, and the pin
    const free = 0.75;
    const n = 40;
    const disk = Array.from({ length: n + 1 }, (_, i): V2 => {
      const a = free + ((TAU - 2 * free) * i) / n;
      return [geneva.lock * Math.cos(a), geneva.lock * Math.sin(a)];
    });
    const holes = [1.25, 2.2, -2.2, -1.25].map((a) => circle(4, 15.5 * Math.cos(a), 15.5 * Math.sin(a)));
    b.prism([...disk, [geneva.lock * 0.36, 0]], 5, M.black, { at: [0, 0, 3], bevel: 0.7, holes });
    b.cyl(geneva.pin, 7, M.brass, { at: [geneva.pinAt, 0, 3], segs: 18, bevel: 0.6 });
    b.cyl(5, 12, M.turned, { segs: 20 });
    b.screw(0, 0, 12, 3, M.black);
  }, { at: [driveAt[0], driveAt[1], base + 1.6] });
  const small = k.part((b) => {
    b.gear({ teeth: DRIVE.mate, r, t: 4, spokes: 4, hub: 6.5, rim: 4 }, M.brass, { bevel: 0.6, hubSurf: M.turned });
    b.screw(0, 0, 5, 3, M.black);
  }, { at: [mateAt[0], mateAt[1], base + 1.6] });
  /** where the step wheel stands when nothing moves, and the gear on it, with a gap at the rack */
  const wheel0 = toward + geneva.turn(-Math.PI);
  const gearZ = 10.6;
  const wheel = k.part((b) => {
    b.prism(geneva.outline(), 4.4, M.steel, { at: [0, 0, 3.4], bevel: 0.6, crease: 40 });
    b.gear({ teeth: PINION.teeth, r: PINION.r, t: 6, hub: 9 }, M.black, { at: [0, 0, gearZ - 2], rot: [0, 0, rolling(0, PINION.r, PINION.teeth, Math.PI / 2) - wheel0], bevel: 0.5, hubSurf: M.turned });
    b.screw(0, 0, gearZ + 4, 3.4, M.black);
  }, { at: [wheelAt[0], wheelAt[1], base + 1.6] });

  // ------------------------------------------------------------------ the robot on its rack
  const rackY = wheelAt[1] + PINION.r;
  const module = (2 * PINION.r) / PINION.teeth;
  const home = cellX(START);
  // (a tooth of it stands over the step wheel when the robot is at its start)
  const reach = Math.round((home - wheelAt[0]) / (Math.PI * module)) * Math.PI * module;
  const opening = 7;
  const robotZ = cellTop + 1.4;
  const robot = k.part((b) => {
    b.prism(rackOutline(reach - 58, reach + 68, module, 6), 6, M.steel, { at: [0, rackY - laneY, base + gearZ - 0.4 - robotZ], rot: [0, 0, Math.PI], bevel: 0.5 });
    carriage(b, 34, 22, 12, { at: [0, railY - laneY, base - robotZ], w: 9 });
    b.box(9, railY - rackY + 5, 6, M.gray, { at: [0, (rackY + railY) / 2 - laneY, base + gearZ + 2.6 - robotZ], bevel: 1 });
    b.slab(25, 25, 6, M.black, { at: [0, 0, 1], r: 4, bevel: 1.2, holes: [circle(opening)] });
    // (what it meets the edge with, when it has given that much)
    b.box(edgeX - 2.5 - GIVE - cellX(CELLS - 1) - 12, 11, 5, M.rubber, { at: [(edgeX - 2.5 - GIVE - cellX(CELLS - 1) + 12) / 2, 0, 4], bevel: 0.8 });
    b.lathe([[12, 7], [12, 11], [11, 12], [11, 17], [10.2, 18], [opening + 1.4, 18], [opening + 1.4, 7]], M.turned, { segs: 40, bevel: 0.5 });
    for (let i = 0; i < 6; i++) b.prism(sector(opening - 0.6, opening + 1.8, i * (TAU / 6) + 0.1, (i + 1) * (TAU / 6) - 0.1), 11, M.brass, { at: [0, 0, 6], bevel: 0.4 });
  }, { at: [home, laneY, robotZ] });
  const gem = 6;
  const ruby = k.part((b) => void b.prism(circle(gem, 0, 0, 8), 7, M.red, { rot: [0, 0, Math.PI / 8], bevel: 2.4 }));

  // ------------------------------------------------------------------ the programs, and what was found
  const bar = { x: 118, w: 112, h: 34, z: 18 };
  const rowY = (i: number) => 63 - i * 66;
  const callY = (i: number, n: number) => rowY(i) + (JOBS[i]!.calls.length > 1 ? 7.6 - n * 15.2 : 0);
  const findY = (i: number) => rowY(i) - bar.h / 2 - 12.5;
  const finds = new Flips(k, JOBS.length, { w: bar.w - 10, h: 18, px: 13 });
  JOBS.forEach((job, i) => {
    s.slab(bar.w, bar.h, 6, M.white, { at: [bar.x, rowY(i), bar.z - 6], r: 2, bevel: 1.1 });
    for (const e of [-1, 1]) s.box(5, 12, bar.z - 6 - base, M.black, { at: [bar.x + e * (bar.w / 2 - 12), rowY(i), (bar.z - 6 + base) / 2], bevel: 0.6 });
    job.calls.forEach((call, n) => s.label(call, 13.5, { at: [bar.x - bar.w / 2 + 11, callY(i, n) - 4.7, bar.z] }));
    finds.at(i, bar.x, findY(i), base + 13);
    for (const e of [-1, 1]) s.slab(4, 13, 17, M.black, { at: [bar.x + e * (bar.w / 2 - 2), findY(i), base], r: 1.4 });
  });

  // ------------------------------------------------------------------ the hand on its screw
  const screwX = 45;
  const screwZ = 13;
  const [top, foot] = [77, -92] as const;
  const lead = 48;
  for (const y of [top, foot]) pillow(s, screwX, y, base, 3, screwZ - base, { along: 'y', deep: 8 });
  s.in({ at: [screwX, foot - 5, screwZ - 7], rot: [0, 0, Math.PI / 2] }, (b) => motor(b, 14, 17));
  const spindle = k.part((b) => b.in({ at: [0, (foot - top) / 2, 0], rot: [-Math.PI / 2, 0, 0] }, (q) => {
    // (two threads side by side)
    for (const a of [0, Math.PI]) q.thread(3, lead, top - foot, M.steel, { rot: [0, 0, a], segs: 12 });
  }), { at: [screwX, (top + foot) / 2, screwZ] });
  const hand = k.part((b) => {
    b.box(15, 13, 12, M.brass, { bevel: 1.2 });
    b.prism([[6, 4.5], [6, -4.5], [15, -1], [15, 1]], 4, M.red, { at: [0, 0, 3.4], bevel: 0.6 });
  });

  // ------------------------------------------------------------------ where everything is at a moment
  /** the turn of the crank gear for each step: from the pin on the far side, once round, to the far side again */
  const turnOf = (step: number) => step * TAU - Math.PI;
  /** the way of the rack at a turn of the crank gear */
  const wayOf = (turn: number) => (wheel0 - toward - geneva.turn(turn)) * PINION.r;
  /** how far it can turn on until the robot meets the edge */
  let give = Math.PI * 0.75;
  while (wayOf(turnOf(0) + give) < GIVE) give += 0.01;

  let which = 0;
  let clock = 0;
  let asked = -1;
  /** the hand follows a point that goes to the call at an even speed */
  let point = callY(0, 0);
  const handY = new Spring(point, point, 40);
  const tapped = JOBS.map(() => new Spring(0, 0, 90));
  /** the programs that have been judged in this round, and how dark the signs of the rejected ones are */
  const judged = JOBS.map(() => false);
  const dark = JOBS.map(() => new Spring(0, 0, 90));

  /** What the sign of a program says. */
  function sign(i: number): string {
    const job = JOBS[i]!;
    if (i === asked && (i !== which || judged[i])) return 'runs next';
    return judged[i] ? (job.good ? 'chosen' : 'rejected') : i === which && clock >= job.done ? job.verdict : `candidate ${i + 1}`;
  }

  /** the program that follows this one */
  const after = (): number => (asked >= 0 ? asked : (which + 1) % JOBS.length);
  function begin(i: number): void {
    // a new round begins with clean signs
    if (i <= which) judged.fill(false, i);
    which = i;
    asked = -1;
  }

  function draw(f: Frame, all: boolean): void {
    const job = JOBS[which]!;
    const t = clock;
    // the crank gear: a turn for each cell, and a bit more, and all of it back again
    const way = NEAR + job.steps + (job.blocked ? give / TAU : FAR);
    const turn = turnOf(way * (t < job.there ? glide(t, job.there, SOFT) : 1 - glide(t - job.there, job.there, SOFT)) - NEAR);
    large.rotation.z = toward + turn;
    small.rotation.z = meshed(large.rotation.z, DRIVE.teeth, DRIVE.mate, mateToward);
    wheel.rotation.z = toward + geneva.turn(turn);
    robot.position.x = home + wayOf(turn);

    // the ruby rises into the collet of the robot, and is set down again before the robot leaves
    const lifted = job.holds ? ramp(job.stop + 0.1, job.stop + 0.9, t) - ramp(job.leave - 0.9, job.leave - 0.1, t) : 0;
    ruby.position.set(cellX(RUBY), laneY, mix(cellTop - 4, robotZ + 14, lifted));

    // the hand: at the first call, at the second one if there is one and it is reached, and at the next program before
    // the robot sets off for it
    const to = t > job.end - 1.2 ? callY(after(), 0) : callY(which, job.calls.length > 1 && !job.blocked && t > job.stop - 0.3 ? 1 : 0);
    point = all ? to : point + clamp(to - point, -HAND * f.dt, HAND * f.dt);
    handY.to = point;
    const y = all ? handY.set(to).x : handY.step(f.dt);
    hand.position.set(screwX, y, screwZ + 0.5);
    spindle.rotation.y = screwTurn(y - rowY(1), lead);

    if (t >= job.judged) judged[which] = true;
    JOBS.forEach((_, i) => {
      const text = sign(i);
      finds.show(i, text, text.startsWith('candidate') ? i * 0.09 : 0);
      const [p, d] = [tapped[i]!, dark[i]!];
      p.to = f.pointer.over && f.pointer.x > screwX && Math.abs(f.pointer.y - rowY(i) + 10) < 33 ? 1 : 0;
      finds.at(i, bar.x, findY(i), base + 13 + 2 * (all ? p.set(0).x : p.step(f.dt)));
      d.to = text === 'rejected' ? 1 : 0;
      finds.paint(i, HUE.ink, all ? d.set(d.to).x : d.step(f.dt));
    });
    finds.step(f.dt, all);
    robotSpot.x = robot.position.x;
    k.say(
      t < job.stop ? `Candidate ${which + 1} is run: the robot does what it says.`
      : job.blocked ? 'One more cell is off the board, so none of it counts: rejected.'
      : !job.good ? 'It never picked up the ruby, so it is rejected.'
      : t < job.leave && !all ? 'The task is done, so this program is chosen.'
      : 'Chosen and rejected programs become training pairs for a model.',
    );
  }

  // ------------------------------------------------------------------ what the parts are, for whoever points at them
  k.tell({ x: 0, y: 100, z: base + 14, w: k.w - 14, h: 25, name: 'The task', plain: 'What a person asked for, in plain words.', exact: 'An instruction and an initial state' });
  k.tell({ x: laneX + (CELLS * CELL) / 2, y: laneY, z: cellTop, w: CELLS * CELL, h: 30, name: 'The board', plain: 'The robot stands on these cells and may not leave them.', exact: 'One row of a 7 by 7 grid; a move covers 1 to 3 cells' });
  k.tell({ x: driveAt[0], y: driveAt[1], z: 14, w: R * 1.7, h: R * 1.7, name: 'The step drive', plain: 'One turn of this gear moves the robot by one cell, never by half of one.', exact: 'A Geneva drive with 6 places: one step, then a lock' });
  JOBS.forEach((job, i) => k.tell({ x: bar.x, y: rowY(i) - 10, z: bar.z, w: bar.w, h: 54, name: `Candidate ${i + 1}`, plain: 'A program that a model might propose. A tap runs it.', exact: `Run to its end: ${job.verdict}. Pairs like these train DPO` }));
  const robotSpot = k.tell({ x: home, y: laneY - 6, z: robotZ + 18, w: 30, h: 44, name: 'The robot', plain: 'It carries out every call, so a wrong one shows itself.', exact: 'Tools: move, pick, drop; at most 8 calls' });

  begin(0);
  let first = true;
  return {
    update(f) {
      if (f.calm) {
        // all three have been run, and the last one stands with the ruby picked up
        judged.fill(true);
        asked = -1;
        which = JOBS.length - 1;
        clock = JOBS[which]!.there;
        draw(f, true);
        return false;
      }
      clock += f.dt;
      const { end } = JOBS[which]!;
      if (clock >= end) {
        clock -= end;
        begin(after());
      }
      draw(f, first);
      first = false;
      return true;
    },
    /** A tap on a program runs it as soon as the present one is through; one anywhere else, the next one. */
    press(x, y) {
      asked = x > screwX ? JOBS.reduce((best, _, i) => (Math.abs(rowY(i) - 10 - y) < Math.abs(rowY(best) - 10 - y) ? i : best), 0) : after();
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 0.7, build } satisfies RigModule;
