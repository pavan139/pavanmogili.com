/**
 * Programs of tool calls, judged by running them.
 *
 * The task stands over the board. The printer on the rods writes a program for it on a card, a few
 * calls of the robot's tools, and the robot runs it on the board of 7 by 7 cells, one cell at a time.
 * The cells it has passed stay down. Then the printer adds the outcome at the top of the card, and
 * lets it down into one of the two boxes:
 *
 *  - The first program ends in the right cell, but it leaves out the pickup.
 *  - The second goes one cell too far. The robot runs into the edge, and none of the program counts.
 *  - The third does what the task says.
 *
 * So the boxes fill with chosen and rejected answers to the same task, the pairs that preference
 * training (DPO) learns from. The outcomes are not written down here: `run` works them out by the
 * rules in the project's README.
 */
import { type Builder, circle, sector, type V2 } from '../build';
import { SIZE, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { plate } from '../shared';
import { HUE, M } from '../surf';

/** The task, and the programs that are proposed for it. Every step goes one cell to the east. */
const TASK = { text: 'Go 2 cells east. Pick up ruby.', steps: 2 };
type Call = { tool: 'move'; steps: number } | { tool: 'pick' };
const PROGRAMS: readonly (readonly Call[])[] = [
  [{ tool: 'move', steps: 2 }],
  [{ tool: 'move', steps: 3 }, { tool: 'pick' }],
  [{ tool: 'move', steps: 2 }, { tool: 'pick' }],
];
/** The board: its size, and the columns of the robot and the ruby. Both are in the middle row. */
const CELLS = 7;
const ROW = 3;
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

/** Seconds: a card is printed, one cell, the lean against the edge, the pickup or a look at a line that is not there, the outcome is added. */
const PRINT = 0.8;
const STEP = 0.6;
const LEAN = 1;
const PICK = 1.1;
const LOOK = 0.4;
const ADD = 0.6;
/** the printer moves over a box, the card is let down, the robot goes back to its start */
const SLIDE = 0.6;
const LOWER = 0.85;
const BACK = 1.1;
/** how long the result stands, and how long it takes to clear it away */
const HOLD = 2.2;
const CLEAR = 2;
/** z at which a card is out of sight behind the wall */
const AWAY = -34;

/** A program on its card, with the times at which things happen to it. */
interface Job extends Outcome {
  calls: string[];
  verdict: string;
  /** which box it goes to (-1 chosen, 1 rejected), and how many cards are in there before it */
  side: number;
  under: number;
  print: number;
  go: number;
  stop: number;
  add: number;
  slide: number;
  lower: number;
  back: number;
  end: number;
}
function schedule(): Job[] {
  const inside = { chosen: 0, rejected: 0 };
  let t = 0;
  return PROGRAMS.map((program, i) => {
    const o = run(program);
    const print = t;
    const go = print + PRINT;
    const stop = go + o.steps * STEP;
    const add = stop + (o.blocked ? LEAN : o.holds ? PICK : LOOK);
    const slide = add + ADD;
    // the card is on its way down before the printer has come to rest, and the printer does not wait for it to land
    const lower = slide + SLIDE * 0.75;
    const back = lower + 0.3;
    t = i < PROGRAMS.length - 1 ? back + SLIDE : lower + LOWER + HOLD;
    return { ...o, calls: program.map(spell), verdict: verdict(o), side: o.good ? -1 : 1, under: inside[o.good ? 'chosen' : 'rejected']++, print, go, stop, add, slide, lower, back, end: t };
  });
}

function build(k: Kit): Rig {
  const s = k.still;
  const W = k.w;
  const H = k.h;
  const jobs = schedule();
  const last = jobs[jobs.length - 1]!;
  const clear = last.end;
  const total = clear + CLEAR;

  // ------------------------------------------------------------------ the board, with the task over it
  const cell = 26;
  const boardW = CELLS * cell + 18;
  const boardX = -W / 2 + boardW / 2;
  const boardY = -H / 2 + boardW / 2 + 1;
  const base = 8;
  const headH = H - boardW - 5;
  const headY = H / 2 - 1 - headH / 2;
  plate(s, boardX, 0, boardW, H - 2, { t: base, surf: M.black, screws: false });
  s.box(boardW, headH, 18, M.black, { at: [boardX, headY, base + 9], bevel: 1.6 });
  s.label(TASK.text, 13.6, { at: [boardX, headY - 4.6, base + 18], align: 'center', ink: 'light' });
  // the rim that the robot can run into
  for (const e of [-1, 1]) {
    s.box(boardW, 4, 16, M.steel, { at: [boardX, boardY + e * (boardW / 2 - 2), base + 8], bevel: 1 });
    s.box(4, boardW - 8, 16, M.steelY, { at: [boardX + e * (boardW / 2 - 2), boardY, base + 8], bevel: 1 });
  }
  const cellX = (c: number) => boardX + (c - (CELLS - 1) / 2) * cell;
  const cellY = (r: number) => boardY + ((CELLS - 1) / 2 - r) * cell;
  /** the keys are the cells: how far they stand out, and how far they go down */
  const top = 17;
  const travel = 4;
  const keys = k.copies(CELLS * CELLS, (b) => void b.box(cell - 1.8, cell - 1.8, 12, M.white, { at: [0, 0, -6], bevel: 1.5 }));

  // ------------------------------------------------------------------ the robot, and the ruby
  const opening = 7.5;
  const robot = k.part((b) => {
    b.slab(23, 20, 7, M.black, { at: [0, 0, 3], r: 3, bevel: 1.2, holes: [circle(opening)] });
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.box(8.4, 4.2, 9, M.rubber, { at: [x * 7.2, y * 11.4, 4.5], bevel: 1.4 });
    b.lathe([[12.6, 10], [12.6, 15], [11.6, 16], [11.6, 22], [10.8, 23], [opening, 23], [opening, 10]], M.turned, { segs: 48, bevel: 0.5 });
    // the bumper in front, and the two eyes over it
    b.prism(sector(13.4, 16, -0.85, 0.85), 6, M.graphite, { at: [0, 0, 7], bevel: 0.8 });
    for (const a of [-0.36, 0.36]) b.cyl(1.25, 0.5, M.ink, { at: [9.4 * Math.cos(a), 9.4 * Math.sin(a), 23], segs: 12, bevel: 0 });
  });
  const half = Array.from({ length: 17 }, (_, i): V2 => [(opening + 0.4) * Math.cos((i * Math.PI) / 16), (opening + 0.4) * Math.sin((i * Math.PI) / 16)]);
  const jaws = k.copies(2, (b) => void b.prism(half, 4, M.graphite, { bevel: 0.6 }), robot);
  const gem = 6.6;
  const ruby = k.part((b) => void b.prism(circle(gem, 0, 0, 8), 8, M.red, { rot: [0, 0, Math.PI / 8], bevel: 2.6 }));

  // ------------------------------------------------------------------ the printer on its rods
  const right = W / 2;
  const left = right - 153;
  const midX = (left + right) / 2;
  const boxW = 75;
  const boxH = 52;
  const boxX = (side: number) => midX + side * ((right - left - boxW) / 2);
  const rim = -H / 2 + 1 + boxH;
  const printer = { w: 78, h: 46, y: H / 2 - 24, z: 31, deep: 28 };
  const lip = printer.y - printer.h / 2;
  for (const y of [10, -10]) s.rod([left, printer.y + y, 11], [right, printer.y + y, 11], 2.4, M.rod);
  for (const x of [left + 2, midX, right - 2]) s.rod([x, rim - 6, 6], [x, printer.y + 14, 6], 1.8, M.rod);
  for (const x of [left + 2, right - 2]) {
    s.box(8, 36, 15, M.black, { at: [x, printer.y, 7.5], bevel: 1.4 });
    s.screw(x, printer.y, 15, 2.4, M.steel);
  }
  const head = k.part((b) => {
    b.box(printer.w, printer.h, printer.deep, M.black, { bevel: 1.8 });
    // the slot that the cards come out of
    b.box(printer.w - 2, 3, printer.deep + 2, M.steel, { at: [0, -printer.h / 2 + 1.5, 0], bevel: 0.7 });
    b.label('proposed', 13.6, { at: [0, -2.8, printer.deep / 2], align: 'center', ink: 'light' });
  });
  /** the hand of the printer: it points at the call that is being run */
  const hand = k.part((b) => {
    b.prism([[4.2, 0], [-1.2, 3.2], [-1.2, -3.2]], 2, M.steel, { bevel: 0.5 });
    b.box(1.8, 24, 1.8, M.steel, { at: [-0.8, 12, 0.6] });
  });

  // ------------------------------------------------------------------ the cards, and the two boxes
  // (the outcome is on a dark band at the top of a card, which is still in the printer during the run)
  const card = { w: 70, h: 43, px: 10, line: 12.6, z: printer.z + 8 };
  const bandY = card.h / 2 - 7.6;
  const callY = (n: number) => card.h / 2 - 21.4 - n * card.line;
  const cards = k.copies(jobs.length, (b) => void b.slab(card.w, card.h, 2, M.paper, { r: 1.4, bevel: 0.5 }));
  const bands = k.copies(jobs.length, (b) => void b.box(card.w - 4, 11.4, 0.6, M.ink, { bevel: 0 }));
  const callInk = k.prints(jobs.length * 2);
  const bandInk = k.prints(jobs.length, 'light');
  const prints = jobs.map((j) => ({ calls: j.calls.map((c) => k.print(c, card.px, 600)), verdict: k.print(j.verdict, card.px, 600) }));
  /** the middle of a card during the run, and with the last line (before that it is in the printer) */
  const hanging = lip + 15 - card.h / 2;
  const written = lip + 2 - card.h / 2;
  /**
   * ... and in its box, which has two steps: a card behind stands higher, so that its upper lines can
   * be read. In the end the cards sink into the slots in the steps.
   */
  const rise = 29.5;
  const ledge = rim + 4;
  const places = jobs.map((j) => {
    const step = jobs.filter((o) => o.side === j.side).length - 1 - j.under;
    return { y: ledge + step * rise + card.h / 2, z: 27 - step * 15 };
  });
  for (const [side, name] of [[-1, 'chosen'], [1, 'rejected']] as const)
    s.in({ at: [boxX(side), rim - boxH / 2, 0] }, (b: Builder) => {
      b.box(boxW, boxH, 3, M.steel, { at: [0, 0, 3.5], bevel: 0.8 });
      for (const e of [-1, 1]) b.box(2.4, boxH, 36, M.steel, { at: [e * (boxW / 2 - 1.2), 0, 22], bevel: 0.8 });
      b.box(boxW, 2.4, 36, M.steel, { at: [0, -boxH / 2 + 1.2, 22], bevel: 0.8 });
      b.slab(boxW, boxH, 4, M.steel, { at: [0, 0, 38], r: 2, bevel: 1.2 });
      b.label(name, 13, { at: [0, -4.4, 42], align: 'center' });
      const y = ledge - rim + boxH / 2;
      for (const [up, z, deep] of [[0, 28.5, 19], [rise, 12.5, 13]] as const) {
        b.box(boxW - 7, up + 16, deep, M.black, { at: [0, y + up / 2 - 8, z], bevel: 0.8 });
        b.box(boxW - 7, 1.4, 1.2, M.steel, { at: [0, y + up - 1.4, z + deep / 2], bevel: 0.4 });
      }
    });

  // ------------------------------------------------------------------ where everything is at a moment
  let clock = 0;
  /** until when a click makes it run faster, and how fast it runs */
  let hurry = 0;
  let pace = 1;
  /** how far the keys under the pointer are down */
  const near = Array.from({ length: keys.max }, () => new Spring(0, 0, 100));

  /** How far the robot has gone, in cells. It is still on its way back while the next card is printed. */
  function gone(t: number): number {
    let x = 0;
    for (const j of jobs) {
      const home = j === last ? total - BACK : j.back;
      for (let i = 0; i < j.steps; i++) x += ramp(j.go + i * STEP, j.go + (i + 1) * STEP, t) - ramp(home, home + BACK, t);
    }
    return x;
  }

  function draw(f: Frame): void {
    const t = clock;
    let now = jobs[0]!;
    for (const j of jobs) if (t >= j.print) now = j;

    // The robot, and the keys it has passed. At the edge it leans against the rim once, slowly.
    const x = gone(t);
    const lean = now.blocked ? ramp(0, 0.45, (t - now.stop) / LEAN) - ramp(0.5, 1, (t - now.stop) / LEAN) : 0;
    robot.position.set(cellX(START + x) + lean * 2, cellY(ROW), top - travel);
    robot.rotation.y = lean * 0.12;
    for (let i = 0; i < keys.max; i++) {
      const c = i % CELLS;
      const r = Math.floor(i / CELLS);
      const under = f.pointer.over && Math.abs(f.pointer.x - cellX(c)) < cell / 2 && Math.abs(f.pointer.y - cellY(r)) < cell / 2;
      if (f.calm) near[i]!.set(0);
      else {
        near[i]!.to = under ? 1 : 0;
        near[i]!.step(f.dt);
      }
      const passed = r === ROW && c >= START ? ramp(c - START - 0.9, c - START - 0.4, x) : 0;
      keys.at(i, cellX(c), cellY(r), top - travel * Math.max(passed, near[i]!.x));
      keys.tint(i, HUE.gray, passed * 0.42);
    }
    // The jaws close the opening of the robot. They part, the ruby rises, and they hold it.
    const pick = now.stop;
    const lifted = now.holds ? ramp(pick + 0.25, pick + 0.95, t) - ramp(clear + 0.1, clear + 0.75, t) : 0;
    const apart = now.holds ? gem * (ramp(pick, pick + 0.45, t) - ramp(clear + 0.6, clear + 1.05, t)) : 0;
    jaws.pose(0, 0, apart, 12, 0, 0, 0);
    jaws.pose(1, 0, -apart, 12, 0, 0, Math.PI);
    const down = ramp(TASK.steps - 0.9, TASK.steps - 0.4, x);
    ruby.position.set(cellX(RUBY), cellY(ROW), mix(top - travel * down, top - travel + 18, lifted));

    // the printer, and its hand
    const at = mix(midX, boxX(now.side), ramp(now.slide, now.slide + SLIDE, t) - ramp(now.back, now.back + SLIDE, t));
    head.position.set(at, printer.y, printer.z);
    const second = now.blocked ? 0 : ramp(now.stop - 0.15, now.stop + 0.35, t);
    const out = ramp(now.go - 0.45, now.go + 0.05, t) - ramp(now.add - 0.1, now.add + 0.4, t);
    hand.position.set(at - card.w / 2 - 0.8, mix(lip + 7, hanging + callY(second), out), card.z + 1.6);

    // The cards. Each comes up inside the printer, and in the end it sinks into its box and goes back behind the wall.
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i]!;
      const print = prints[i]!;
      const sinks = clear + i * 0.08;
      const c = t < sinks + 1.4 ? t : t - total;
      const place = places[i]!;
      const down = ramp(j.lower, j.lower + LOWER, c);
      const fed = mix(mix(printer.y, hanging, ramp(j.print, j.go, c)), written, ramp(j.add, j.add + 0.55, c));
      const cx = c < j.slide ? at : mix(midX, boxX(j.side), ramp(j.slide, j.slide + SLIDE, c));
      const cy = mix(fed, place.y, down) - ramp(sinks, sinks + 0.9, c) * (card.h + 2);
      const cz = mix(AWAY, mix(card.z, place.z, down), ramp(j.print - 0.6, j.print, c) - ramp(sinks + 0.8, sinks + 1.4, c));
      cards.at(i, cx, cy, cz);
      bands.at(i, cx, cy + bandY, cz + 2.2);
      bandInk.print(i, print.verdict, card.px, cx - card.w / 2 + 4.5 + (print.verdict.w * card.px) / 2, cy + bandY, cz + 2.8);
      for (let n = 0; n < 2; n++) {
        const call = print.calls[n];
        if (call) callInk.print(i * 2 + n, call, card.px, cx - card.w / 2 + 4.5 + (call.w * card.px) / 2, cy + callY(n), cz + 2.3);
        else callInk.at(i * 2 + n, 0, 0, -900, 0);
      }
    }
  }

  return {
    update(f) {
      if (f.calm) {
        // the last program has been run, and all cards are in their boxes
        clock = clear;
        draw(f);
        return false;
      }
      pace = ease(pace, clock < hurry ? 2 : 1, 2.5, f.dt);
      clock += f.dt * pace;
      if (clock >= total) {
        clock -= total;
        hurry = 0;
      }
      draw(f);
      return true;
    },
    /** A click finishes the program that is being run. */
    press() {
      hurry = jobs.find((j) => j.back > clock)?.back ?? total;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
