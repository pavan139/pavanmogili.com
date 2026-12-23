/**
 * Constrained generation: which tokens may come next.
 *
 * A program for a robot on a 5 by 5 board is written one token at a time, such as
 * MOVE E 2;PICK a;STOP. Every token is a key. For each part of the grammar a long bar holds the
 * keys down, and only the bar of the part that comes next is drawn back. A token of that part which
 * the board rules out, such as a step off the edge, is held by a lock of its own. What is left
 * stands up. One of these keys goes down, in red, its token is printed on the tape, and the locks
 * change. On the board, the cells within reach come up in the same way, and red marks the one the
 * robot is sent to.
 *
 * The grammar, the board, the start in the middle and the budget of six cells are those of the
 * project, and the locks are computed from them for every token. A click on a key that stands up
 * writes it, so whatever is typed here is a program the robot can carry out.
 */
import { circle, rrect, slot, type V2 } from '../build';
import { blend, clamp, ease, mix, pointAt, ramp, SIZE, Spring, type Eye, type Kit, type Rig, type RigModule } from '../rig';
import { plate } from '../shared';
import { HUE, M, type Surf } from '../surf';

// ---------------------------------------------------------------------------------------
// The language and the board
// ---------------------------------------------------------------------------------------

/** the parts of a program, in the words of its grammar: command := MOVE direction steps; | PICK item; | DROP item; */
type Part = 'command' | 'direction' | 'steps' | 'item' | ';';
const TOKENS: Readonly<Record<Part, readonly string[]>> = {
  command: ['MOVE', 'PICK', 'DROP', 'STOP'],
  direction: ['N', 'E', 'S', 'W'],
  steps: ['1', '2', '3'],
  item: ['a', 'b', 'c'],
  ';': [';'],
};

const SIDE = 5;
const START: V2 = [2, 2];
/** cells the robot may move in one program, and commands before STOP */
const BUDGET = 6;
const LONGEST = 8;
/** one step to the N, E, S and W */
const WAYS: readonly V2[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** where a, b and c lie */
const ITEMS: readonly V2[] = [[4, 2], [2, 0], [0, 3]];
const PROGRAMS = ['MOVE E 2;PICK a;STOP', 'MOVE N 2;MOVE W 1;STOP', 'MOVE S 2;PICK b;STOP'];

type Act = { verb: 'MOVE'; way: number; steps: number } | { verb: 'PICK' | 'DROP'; item: number };

/** A program being written, and the board as it will be after the commands so far. */
class Writer {
  /** what comes next. After STOP: nothing */
  part: Part | null = 'command';
  private commands = 0;
  private verb = '';
  private way = 0;
  /** the steps or the item of the command being written */
  private choice = 0;
  private x = START[0];
  private y = START[1];
  private moves = BUDGET;
  private readonly items = ITEMS.map(([x, y]) => ({ x, y, held: false }));

  /** How many cells are free that way: up to the edge, and within what is left of the budget. */
  private room(way: number): number {
    const edge = [SIDE - 1 - this.y, SIDE - 1 - this.x, this.y, this.x][way]!;
    return Math.min(edge, this.moves);
  }
  private can(verb: string, item: { x: number; y: number; held: boolean }): boolean {
    return verb === 'PICK' ? !item.held && item.x === this.x && item.y === this.y : item.held;
  }

  /** May this token come next? */
  allows(token: string): boolean {
    // the grammar
    if (!this.part || !TOKENS[this.part].includes(token)) return false;
    // the board
    switch (this.part) {
      case 'command':
        if (token === 'STOP') return true;
        if (this.commands === LONGEST) return false;
        return token === 'MOVE' ? WAYS.some((_, way) => this.room(way) > 0) : this.items.some((i) => this.can(token, i));
      case 'direction':
        return this.room(TOKENS.direction.indexOf(token)) > 0;
      case 'steps':
        return Number(token) <= this.room(this.way);
      case 'item':
        return this.can(this.verb, this.items[TOKENS.item.indexOf(token)]!);
      case ';':
        return true;
    }
  }
  /** Which key takes the robot to this cell next, counted from the left of its row? -1: none does. */
  reaches(x: number, y: number): number {
    if (this.part !== 'direction' && this.part !== 'steps') return -1;
    const most = this.part === 'steps' ? 3 : 1;
    for (let way = 0; way < WAYS.length; way++) {
      const [dx, dy] = WAYS[way]!;
      const n = (x - this.x) * dx + (y - this.y) * dy;
      const onLine = x === this.x + n * dx && y === this.y + n * dy;
      if (!onLine || n < 1 || n > Math.min(most, this.room(way))) continue;
      if (this.part === 'direction') return way;
      if (way === this.way) return n - 1;
    }
    return -1;
  }
  /** The cell a move leads to, once its steps have been written. */
  get goal(): V2 | null {
    const [dx, dy] = WAYS[this.way]!;
    return this.part === ';' && this.verb === 'MOVE' ? [this.x + dx * this.choice, this.y + dy * this.choice] : null;
  }
  /** Add a token. The one that ends a command returns what the robot has to do. */
  write(token: string): Act | null {
    switch (this.part) {
      case 'command':
        this.verb = token;
        this.part = token === 'STOP' ? null : token === 'MOVE' ? 'direction' : 'item';
        return null;
      case 'direction':
        this.way = TOKENS.direction.indexOf(token);
        this.part = 'steps';
        return null;
      case 'steps':
        this.choice = Number(token);
        this.part = ';';
        return null;
      case 'item':
        this.choice = TOKENS.item.indexOf(token);
        this.part = ';';
        return null;
      default:
        this.part = 'command';
        this.commands++;
        return this.act();
    }
  }
  private act(): Act {
    const { way, choice } = this;
    if (this.verb === 'MOVE') {
      this.x += WAYS[way]![0] * choice;
      this.y += WAYS[way]![1] * choice;
      this.moves -= choice;
      return { verb: 'MOVE', way, steps: choice };
    }
    const verb = this.verb === 'PICK' ? 'PICK' : 'DROP';
    Object.assign(this.items[choice]!, { x: this.x, y: this.y, held: verb === 'PICK' });
    return { verb, item: choice };
  }
}

// ---------------------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------------------

const KEY = 28;
const GAP = 5;
/** the console: its middle, its width, and its upper and lower edge */
const CONSOLE = { x: -67, w: 218, high: 116, low: -48 };
/** It has three tiers, with a row of keys on each: y of the row, and z of the top of the tier. */
const TIERS = [
  { y: 90, top: 46 },
  { y: 38, top: 36 },
  { y: -14, top: 26 },
] as const;
/** the face of a key that is held down and of one that stands up, from the top of its tier */
const DOWN = -3;
const UP = 21;

interface Bar {
  part: Part;
  x: number;
  y: number;
  w: number;
  top: number;
}
interface Key extends Omit<Bar, 'part'> {
  token: string;
  /** which bar holds it */
  bar: number;
}
const BARS: Bar[] = [];
const KEYS: Key[] = [];
/** The keys of one part, side by side, and the bar that holds them. */
function lay(part: Part, { y, top }: (typeof TIERS)[number], left: number, w: number): void {
  const tokens = TOKENS[part];
  tokens.forEach((token, i) => KEYS.push({ token, bar: BARS.length, x: left + w / 2 + i * (w + GAP), y, w, top }));
  const width = tokens.length * (w + GAP) - GAP;
  BARS.push({ part, x: left + width / 2, y, w: width, top });
}
lay('command', TIERS[0], -169, 47.25);
lay('direction', TIERS[1], -169, KEY);
lay(';', TIERS[1], -32, 67);
lay('steps', TIERS[2], -169, KEY);
lay('item', TIERS[2], -59, KEY);

/** a bar covers the lower edge of its keys, or lies below them */
const BAR = 14;
const barY = (open: number): number => mix(-KEY / 2 + 4.6, -KEY / 2 - 1.2, open) - BAR / 2;
/** the lock of a single key lies under the cover above it, or comes out over its upper edge */
const COVER = 7;
const lockY = (shut: number): number => KEY / 2 + mix(4.9, -1.7, shut);

/** the board: a cell, the middle of the board, and z of its floor */
const CELL = 24;
const BOARD: V2 = [113, 52.6];
const GROUND = 19;
const cellX = (x: number): number => BOARD[0] + (x - 2) * CELL;
const cellY = (y: number): number => BOARD[1] + (y - 2) * CELL;
/** the budget is shown in cells too, only smaller */
const PURSE = { x: 118, y: -32, z: 24, pitch: 10, s: 0.4 };

/** the tape: its height on the page, its z, where it goes under the cover, and where it leaves the printer */
const TAPE = { y: -84, h: 26, z: 34, left: -130, exit: 97 };
const TYPE = 16;
const SPACE = 4.4;
const WHEEL = 19;
/** the crank of the printer: its middle, and how far off it the pin is */
const CRANK = { x: 151, y: -79, z: 48, r: 7 };
/** how many words can be on the tape at a time */
const RUN = 20;
/** The tape comes from behind the wall and goes back there, round a bend under the printer and one under the cover. */
const HOLES = { n: 56, pitch: 7, from: -208, left: -136, right: 110, bend: 12 };

/** ground steel: it stays darker than the white keys under any light */
const STEEL: Surf = { ...M.steel, c: 0x8d9094, r: 0.4 };
/** the enamel of the keys, with little lacquer over it: under a bright reflection the red one would look pink */
const ENAMEL: Surf = { ...M.white, k: 0.2 };
/** a key that is held down, and a cell that is out of reach */
const LOCKED = 0x77797d;
const FLOOR = 0x55575b;

/** Seconds from one change of the locks to the next key, less when only one is free, and the time a visitor has. */
const PAUSE = 1.05;
const FORCED = 0.8;
const PATIENCE = 5;
/** the first look, and the rest at the end of a program */
const OPEN = 1;
const REST = 2.35;
/** One round of the crank: halfway through it the token is pressed on. */
const ROUND = 1;
/** Keys that stand side by side move one after the other. */
const WAVE = 0.05;

interface Move {
  /** the second at which it begins, and how many it takes */
  at: number;
  time: number;
  /** t: how much of its time has passed, 0 to 1 */
  run(t: number): void;
}

function build(k: Kit): Rig {
  // ------------------------------------------------------------------ what never moves
  const s = k.still;
  plate(s, 0, 0, 352, 236, { t: 6, screws: false });

  // the console: a well for every key, covers for the locks, and guides for the bars
  const { x: midX, w: wide } = CONSOLE;
  const coverY = (y: number): number => y + KEY / 2 + 4.8;
  TIERS.forEach(({ y, top }, i) => {
    // (a tier reaches down to the cover of the next)
    const high = i ? coverY(y) + COVER / 2 : CONSOLE.high;
    const low = TIERS[i + 1] ? coverY(TIERS[i + 1]!.y) + COVER / 2 : CONSOLE.low;
    const wells = KEYS.filter((key) => key.top === top).map((key) => rrect(key.w + 1.8, KEY + 1.8, 4.6, key.x, key.y));
    s.prism(rrect(wide, high - low, 4, midX, (high + low) / 2), top - 6, M.black, { at: [0, 0, 6], bevel: 1.2, holes: wells });
    s.box(wide - 12, COVER, 7, M.graphite, { at: [midX, coverY(y), top + 3.5], bevel: 0.8 });
    for (const d of [-1, 1]) s.screw(midX + d * (wide / 2 - 11), coverY(y), top + 7, 2.2, STEEL);
  });
  s.box(wide - 6, CONSOLE.high - CONSOLE.low - 6, 1, M.rubber, { at: [midX, (CONSOLE.high + CONSOLE.low) / 2, 7], bevel: 0 });
  for (const { x, y, w, top } of BARS) for (const d of [-1, 1]) s.box(5, 20, 7, M.black, { at: [x + d * (w / 2 + 0.6), y - KEY / 2 - 5, top + 3.5], bevel: 0.8 });

  // the board
  const cells: V2[] = [];
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) cells.push([x, y]);
  s.prism(rrect(126, 126, 5, ...BOARD), 18, M.black, { at: [0, 0, 6], bevel: 0.7, holes: cells.map(([x, y]) => rrect(CELL - 2.6, CELL - 2.6, 2.4, cellX(x), cellY(y))) });
  s.box(122, 122, 1, M.rubber, { at: [...BOARD, 7], bevel: 0 });
  s.prism(rrect(127, 127, 5, ...BOARD), 27, STEEL, { at: [0, 0, 6], bevel: 0.8, holes: [rrect(120.4, 120.4, 2, ...BOARD)] });

  // what is left of the budget
  const tray = rrect(BUDGET * PURSE.pitch + 1, PURSE.pitch + 1, 1.6, PURSE.x + ((BUDGET - 1) / 2) * PURSE.pitch, PURSE.y);
  s.prism(rrect(126, 32, 5, BOARD[0], PURSE.y), PURSE.z - 6, M.black, { at: [0, 0, 6], bevel: 0.8, holes: [tray] });
  s.prism(tray, 1, M.rubber, { at: [0, 0, PURSE.z - 5], bevel: 0 });
  s.label('moves left', 10.5, { at: [57, PURSE.y - 3.6, PURSE.z], ink: 'light' });

  // the tape: a bed between two rods, a cover at one end, the printer at the other
  s.box(270, 42, 24, M.black, { at: [-10, TAPE.y, 18], bevel: 1 });
  s.box(290, TAPE.h, 1, M.paper, { at: [-25, TAPE.y, TAPE.z - 0.5], bevel: 0 });
  for (const d of [-1, 1]) s.rod([-134, TAPE.y + d * 16.6, TAPE.z - 1], [106, TAPE.y + d * 16.6, TAPE.z - 1], 1.4, M.rod);
  s.slab(48, 58, 34, M.black, { at: [-152, TAPE.y, 6], r: 5, bevel: 1.2 });
  s.slab(74, 58, CRANK.z - 6, M.black, { at: [139, TAPE.y, 6], r: 5, bevel: 1.2 });
  s.label('program', 11, { at: [139, TAPE.y - 23, CRANK.z], ink: 'light', align: 'center' });
  for (const [x, half, z] of [[-152, 24, 40], [139, 37, CRANK.z]] as const)
    for (const i of [-1, 1]) for (const j of [-1, 1]) s.screw(x + i * (half - 5.4), TAPE.y + j * 23.6, z, 2.3, STEEL);
  // the guide of the plunger
  s.box(15, 13, 14, M.black, { at: [111, CRANK.y, CRANK.z + 7], bevel: 1 });

  // ------------------------------------------------------------------ what moves
  const caps = k.copies(KEYS.length, (b) => void b.slab(KEY, KEY, 28, ENAMEL, { at: [0, 0, -28], r: 4, bevel: 2 }));
  const texts = k.prints(KEYS.length, 'dark');
  const px = ({ token }: Key): number => (token.length > 1 ? 12.5 : 16);
  // a bar is graphite and has the name on it. Its edge, which holds the keys, is steel
  const bars = k.copies(BARS.length, (b) => {
    b.box(40, BAR - 3.4, 4, M.graphite, { at: [0, -1.7, 2], bevel: 0.7 });
    b.box(40, 4, 5.2, STEEL, { at: [0, BAR / 2 - 2, 2.6], bevel: 0.8 });
  });
  const names = k.prints(BARS.length, 'light');
  const locks = k.copies(KEYS.length, (b) => {
    b.box(KEY - 6, 6.8, 4, M.graphite, { at: [0, 0, 2], bevel: 0.6 });
    b.box(KEY - 6, 4, 5.2, STEEL, { at: [0, -1.4, 2.6], bevel: 0.8 });
  });
  KEYS.forEach((key, i) => {
    caps.at(i, key.x, key.y, 0).stretch(i, key.w - KEY);
    texts.print(i, k.print(key.token, px(key), 680), px(key), key.x, key.y, 0);
    locks.at(i, key.x, key.y, key.top + 0.3).stretch(i, key.w - KEY);
  });
  BARS.forEach(({ part, x, y, w, top }, i) => {
    bars.at(i, x, y, top + 0.2).stretch(i, w - 40);
    if (part !== ';') names.print(i, k.print(part, 10.5, 650), 10.5, x, y - 1.8, top + 4.6);
    else names.at(i, 0, 0, -900, 0);
  });
  const nameY = BARS.map((_, i) => names.y[i * 4 + 3]!);

  /** 0: held down, 1: standing up. For a bar, 1 is drawn back, and for a lock, shut */
  const rise = KEYS.map(() => new Spring(0, 0, 100));
  const drawn = BARS.map(() => new Spring(0, 0, 140));
  const shut = KEYS.map(() => new Spring(0, 0, 140));

  // (the last ones are the budget)
  const floors = k.copies(cells.length + BUDGET, (b) => void b.slab(CELL - 3.4, CELL - 3.4, 6, M.white, { at: [0, 0, -6], r: 2, bevel: 0.8 }));
  cells.forEach(([x, y], i) => floors.at(i, cellX(x), cellY(y), GROUND));
  for (let i = 0; i < BUDGET; i++) floors.at(cells.length + i, PURSE.x + i * PURSE.pitch, PURSE.y, PURSE.z, PURSE.s);
  const raised = cells.map(() => new Spring(0, 0, 80));
  const discs = k.copies(ITEMS.length, (b) => {
    b.cyl(6.2, 3.4, M.rod, { bevel: 0.5, segs: 24 });
    b.cyl(5.4, 0.4, M.white, { at: [0, 0, 3.2], bevel: 0, segs: 24 });
  });
  const letters = k.prints(ITEMS.length, 'dark');
  TOKENS.item.forEach((name, i) => letters.print(i, k.print(name, 10.5, 700), 10.5, 0, 0, 0));
  const letterY = ITEMS.map((_, i) => letters.y[i * 4 + 3]!);

  // seen from above: a ring that straddles what it carries, two wheels, and a pair of eyes at the front
  const robot = k.part((b) => {
    b.lathe([[6.6, 4.4], [10.4, 4.4], [10.4, 11], [9.6, 12], [6.6, 12]], M.turned, { bevel: 0.5, segs: 32 });
    for (const d of [-1, 1]) {
      b.cyl(4, 3.4, M.rubber, { at: [d * 10.6 - 1.7, 0, 4.2], rot: [0, Math.PI / 2, 0], bevel: 0.7, segs: 16 });
      b.ball(1.6, M.white, { at: [d * 2.9, 9.9, 13.6], segs: 10 });
    }
    b.box(11.6, 5.2, 9, M.black, { at: [0, 9.9, 9.2], bevel: 1 });
  });

  const wheel = k.part((b) => void b.gear({ teeth: 32, r: WHEEL, t: 6, hub: 6, bore: 2.4, spokes: 5, spokeWidth: 2, rim: 4 }, M.turned), { at: [-152, TAPE.y, 41.5] });
  // the printer: a crank, and a yoke that turns its rounds into one stroke of the plunger for every token
  const crank = k.part(
    (b) => {
      b.prism(circle(13, 0, 0, 48), 5, STEEL, { holes: [circle(2.7, -6, 5, 16), circle(2.7, -6, -5, 16)], bevel: 0.7 });
      b.cyl(2.5, 7.4, M.chrome, { at: [CRANK.r, 0, 4], bevel: 0.6, segs: 18 });
    },
    { at: [CRANK.x, CRANK.y, CRANK.z] },
  );
  const yoke = k.part((b) => {
    b.slab(12, 27, 4.4, M.steelY, { r: 3.4, bevel: 0.9, holes: [slot(0, -8, 0, 8, 5.8)] });
    b.rod([-5, 0, 2.2], [-40, 0, 2.2], 2.1, M.rod);
  });
  const dots = k.copies(HOLES.n, (b) => void b.cyl(1.1, 0.5, M.ink, { bevel: 0, segs: 8 }));

  const words = k.prints(RUN, 'dark');
  const type = KEYS.map(({ token }) => k.print(token, TYPE, 620));
  /** where on the tape the middle of each word is, how wide it is, how many have been printed, and seconds since the last one */
  const middle = new Float32Array(RUN).fill(-1e4);
  const width = new Float32Array(RUN);
  let printed = 0;
  let fresh = 0;
  /** how much tape has left the printer, and how far the crank has turned */
  let fed = 0;
  let turned = 0;

  // ------------------------------------------------------------------ the state of the machine
  let writer = new Writer();
  let script: string[] = [];
  let program = 0;
  /** the part whose bar is drawn back, and the keys that may stand up then */
  let open: Part | null = null;
  const free = KEYS.map(() => false);
  /** the cells within reach, which key each belongs to, and seconds since they and the locks changed */
  const near = cells.map(() => false);
  const place = cells.map(() => 0);
  let changed = 0;
  /** the key that was chosen last, and the one under the pointer. -1: none */
  let red = -1;
  let under = -1;
  /** the cell the robot is sent to */
  let goal = -1;
  let byHand = false;

  const car = { x: START[0], y: START[1], turn: 0, spent: 0 };
  /** the items: how far the robot has lifted them, and how many lie under them. The one that `came` last is on top */
  const items = ITEMS.map(([x, y]) => ({ x, y, carried: false, up: 0, came: 0, level: new Spring(0) }));
  let moments = 0;

  // ------------------------------------------------------------------ the moves, each into the next
  const plan: Move[] = [];
  let clock = 0;
  /** the second from which a key can be pressed, and the one at which the machine goes on by itself */
  let ready = 0;
  let due = 0;
  /** the rest at the end of a program */
  const rest = { from: 0, to: 0 };
  /** Plan a move. Like all of these, it says when it will be over. */
  function move(at: number, time: number, run: Move['run']): number {
    plan.push({ at, time, run });
    return at + time;
  }
  const once = (at: number, run: () => void): void => void move(at, 0, run);
  /** where the robot and the tape will be when everything planned so far is done */
  const end = { ...car, fed: 0 };
  /** the way back to the start, last move first */
  const back: ((at: number) => number)[] = [];

  function feed(at: number, length: number): number {
    const from = end.fed;
    const to = (end.fed += length);
    return move(at, 0.55, (t) => (fed = mix(from, to, ramp(0, 1, t))));
  }
  /** The robot turns and drives, or drives and turns, the one into the other. */
  function drive(at: number, to: typeof car, reverse: boolean): number {
    const from = { ...end };
    Object.assign(end, to);
    const angle = Math.abs(to.turn - from.turn);
    const turn = (at: number): number => move(at, 0.3 + 0.16 * angle, (t) => (car.turn = mix(from.turn, to.turn, ramp(0, 1, t))));
    const go = (at: number): number =>
      move(at, 0.3 + 0.28 * Math.abs(to.spent - from.spent), (t) => {
        const way = ramp(0, 1, t);
        car.x = mix(from.x, to.x, way);
        car.y = mix(from.y, to.y, way);
        car.spent = mix(from.spent, to.spent, way);
      });
    if (!angle) return go(at);
    return reverse ? turn(go(at) - 0.15) : go(turn(at) - 0.15);
  }
  function carry(at: number, i: number, up: boolean): number {
    const item = items[i]!;
    once(at, () => void Object.assign(item, { x: car.x, y: car.y, carried: up, came: ++moments }));
    return move(at, 0.5, (t) => (item.up = up ? ramp(0, 1, t) : ramp(1, 0, t)));
  }
  function perform(at: number, act: Act): number {
    if (act.verb === 'MOVE') {
      const { x, y, turn, spent } = end;
      const [dx, dy] = WAYS[act.way]!;
      // the shorter way round
      const by = (-act.way * Math.PI) / 2 - turn;
      back.push((at) => drive(at, { x, y, turn, spent }, true));
      return drive(at, { x: x + dx * act.steps, y: y + dy * act.steps, turn: turn + by - Math.round(by / (Math.PI * 2)) * Math.PI * 2, spent: spent + act.steps }, false);
    }
    const up = act.verb === 'PICK';
    back.push((at) => carry(at, act.item, !up));
    return carry(at, act.item, up);
  }

  /** The locks change for the next token, and the board shows what it can lead to. */
  function unlock(at: number): void {
    once(at, () => {
      open = writer.part;
      KEYS.forEach(({ token }, i) => (free[i] = writer.allows(token)));
      const to = writer.goal;
      goal = to ? to[1] * SIDE + to[0] : -1;
      cells.forEach(([x, y], i) => {
        const key = writer.reaches(x, y);
        near[i] = key >= 0;
        if (near[i]) place[i] = key;
      });
      changed = 0;
    });
    const choice = KEYS.filter(({ token }) => writer.allows(token)).length > 1;
    ready = at + 0.6;
    due = at + (byHand ? PATIENCE : choice ? PAUSE : FORCED);
  }
  function begin(at: number): void {
    writer = new Writer();
    script = PROGRAMS[program++ % PROGRAMS.length]!.match(/[A-Z]+|[\w;]/g) ?? [];
    byHand = false;
    once(at, () => (red = -1));
    unlock(at);
  }
  function print(i: number, at: number): void {
    const n = printed++ % RUN;
    width[n] = type[i]!.w * TYPE;
    middle[n] = at + width[n]! / 2;
    words.print(n, type[i]!, TYPE, 0, TAPE.y + 1.4, 0);
    fresh = 0;
  }
  /** One token: its key goes down, it is printed, the robot does what it completes, and the locks change. */
  function choose(i: number): void {
    const at = clock;
    const { token } = KEYS[i]!;
    const part = writer.part;
    red = i;
    move(at, ROUND, (t) => (turned = 2 * Math.PI * ramp(0, 1, t)));
    // (the other keys follow once it is on its way)
    once(at + 0.3, () => (open = null));
    const pressed = at + ROUND / 2;
    const space = part === 'command' || part === ';' ? 0 : SPACE;
    const on = end.fed + space;
    once(pressed, () => print(i, on));
    const out = feed(pressed + 0.04, space + type[i]!.w * TYPE + (part === ';' ? 2 : 0));
    const act = writer.write(token);
    // (the locks set off a little before the robot has come to rest: they take a moment to get there)
    if (writer.part) return unlock(act ? perform(pressed, act) - 0.1 : pressed - 0.1);
    rest.from = out;
    rest.to = out + REST;
    let home = rest.to;
    while (back.length) home = back.pop()!(home) - 0.1;
    feed(rest.to, 34);
    begin(Math.max(rest.to, home - PAUSE));
  }
  /** The next key when nobody presses one: from the program, or the shortest way to its end. */
  function next(): number {
    const token = script.shift() ?? (writer.allows('STOP') ? 'STOP' : KEYS.find((key) => writer.allows(key.token))!.token);
    return KEYS.findIndex((key) => key.token === token);
  }

  /** Brings every move to this second, and takes those that are over off the plan. */
  function play(until: number): void {
    for (let i = 0; i < plan.length; ) {
      const { at, time, run } = plan[i]!;
      const ends = at + time;
      if (until >= at) run(until < ends ? (until - at) / time : 1);
      if (until < ends) i++;
      else plan.splice(i, 1);
    }
  }
  function step(dt: number): void {
    clock += dt;
    if (clock >= due) choose(next());
    play(clock);
  }

  /** Which keys may stand now, for each bar whether it is out of their way, and for how long it has been so. */
  const stands = KEYS.map(() => false);
  const clear = BARS.map(() => false);
  const since = BARS.map(() => 0);
  /** a key that cannot be chosen gives a little when it is pressed */
  const give = KEYS.map(() => 0);
  /** A key stands up only once its bar is out of the way, and a bar goes back only when its keys are down. */
  function interlock(dt: number): void {
    changed += dt;
    for (let b = 0; b < BARS.length; b++) {
      const wanted = BARS[b]!.part === open;
      // (a key takes hold slowly: by the time it gets there the bar is gone, and the other way round)
      const out = wanted && drawn[b]!.x > 0.6;
      since[b] = out === clear[b] ? since[b]! + dt : dt;
      clear[b] = out;
      let down = true;
      let late = 0;
      for (let i = 0; i < KEYS.length; i++) {
        if (KEYS[i]!.bar !== b) continue;
        if (since[b]! >= late) stands[i] = out && free[i]!;
        if (changed >= late) shut[i]!.to = +(wanted && !free[i]);
        late += WAVE;
        const up = stands[i]! && i !== red;
        // (under the pointer a free key comes up a little more, and a locked one stirs)
        rise[i]!.to = +up + (i === under ? (up ? 0.15 : 0.08) : 0) - 0.2 * give[i]!;
        give[i] = ease(give[i]!, 0, 4, dt);
        if (rise[i]!.x > 0.3) down = false;
      }
      drawn[b]!.to = +(wanted || !down);
    }
    for (let i = 0; i < cells.length; i++) if (changed >= place[i]! * WAVE) raised[i]!.to = +near[i]!;
  }
  const springs = [...rise, ...drawn, ...shut, ...raised, ...items.map((item) => item.level)];

  /** z of the face of a key */
  const faceZ = (i: number): number => KEYS[i]!.top + mix(DOWN, UP, rise[i]!.x);
  let eye: Eye = { x: 0, y: 0, z: 1000 };
  /** The key at a point of the page, or -1. Keys stand out of the page: the line from the eye meets them before it. */
  function keyAt(x: number, y: number): number {
    return KEYS.findIndex((key, i) => {
      const at = pointAt(x, y, faceZ(i), eye);
      return Math.abs(at.x - key.x) < (key.w + GAP) / 2 && Math.abs(at.y - key.y) < KEY / 2 + 2;
    });
  }

  // ------------------------------------------------------------------ drawing it
  const paint = KEYS.map(() => 0);
  const target = cells.map(() => 0);
  /** dt: seconds since the last frame. (After Infinity every color is what it is to become.) */
  function show(dt: number): void {
    for (let i = 0; i < KEYS.length; i++) {
      const { x, y } = KEYS[i]!;
      const z = faceZ(i);
      paint[i] = ease(paint[i]!, +(i === red), 8, dt);
      caps.lift(i, z);
      caps.tint(i, blend(blend(LOCKED, HUE.white, clamp(rise[i]!.x * 1.5)), HUE.red, paint[i]!));
      texts.lift(i, z + 0.4);
      texts.tint(i, M.inks.light, paint[i]!);
      locks.slide(i, x, y + lockY(shut[i]!.x));
    }
    for (let i = 0; i < BARS.length; i++) {
      const { x, y } = BARS[i]!;
      const shift = barY(drawn[i]!.x);
      bars.slide(i, x, y + shift);
      names.slide(i, x, nameY[i]! + shift);
    }

    for (let i = 0; i < cells.length; i++) {
      const up = raised[i]!.x;
      target[i] = ease(target[i]!, +(i === goal), 7, dt);
      floors.lift(i, GROUND + 7 * up);
      floors.tint(i, blend(blend(FLOOR, HUE.white, clamp(up)), HUE.red, target[i]!));
    }
    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      if (item.carried) {
        item.x = car.x;
        item.y = car.y;
      }
      let below = 0;
      for (const other of items) if (other.came < item.came && other.carried === item.carried && other.x === item.x && other.y === item.y) below++;
      item.level.to = below;
      const floor = raised[Math.round(item.y) * SIDE + Math.round(item.x)]!.x;
      const z = GROUND + 0.3 + 7 * floor + 9 * item.up + 3.8 * item.level.x;
      discs.at(i, cellX(item.x), cellY(item.y), z);
      letters.slide(i, cellX(item.x), cellY(item.y) + letterY[i]!);
      letters.lift(i, z + 3.9);
    }
    robot.position.set(cellX(car.x), cellY(car.y), GROUND + 0.3);
    robot.rotation.z = car.turn;
    for (let i = 0; i < BUDGET; i++) {
      const used = ramp(i, i + 1, car.spent);
      floors.lift(cells.length + i, PURSE.z + mix(1.6, -1.6, used));
      floors.tint(cells.length + i, blend(HUE.white, FLOOR, used));
    }

    wheel.rotation.z = -fed / WHEEL;
    crank.rotation.z = -turned;
    yoke.position.set(CRANK.x + CRANK.r * Math.cos(turned), CRANK.y, CRANK.z + 6);
    fresh += dt;
    for (let i = 0; i < RUN; i++) {
      const x = TAPE.exit - fed + middle[i]!;
      const on = x + width[i]! / 2 > TAPE.left;
      words.slide(i, x, words.y[i * 4 + 3]!);
      words.lift(i, on ? TAPE.z + 0.3 : -900);
      // the newest is red, and the one before it turns black
      const age = (printed - 1 - i) % RUN;
      if (age) words.tint(i, HUE.red, age === 1 ? ramp(0.35, 0, fresh) : 0);
      else words.tint(i, blend(M.paper.c, HUE.red, ramp(0, 0.2, fresh)));
    }
    // the holes in the edge of the tape: the first comes after the last, behind the wall
    const { n, pitch, from, left, right, bend } = HOLES;
    for (let i = 0; i < n; i++) {
      const x = from + ((((i * pitch - fed) % (n * pitch)) + n * pitch) % (n * pitch));
      const over = Math.max(x - right, left - x, 0);
      const a = Math.min(over / bend, Math.PI / 2);
      dots.at(i, clamp(x, left, right) + Math.sign(x) * bend * Math.sin(a), TAPE.y - 10, TAPE.z - 0.2 - bend * (1 - Math.cos(a)) - (over - a * bend));
    }
  }

  /** Everything planned happens at once, and everything comes to rest. */
  function settle(): void {
    play(Infinity);
    clock = Math.max(clock, ready);
    for (let i = 0; i < 3; i++) {
      interlock(Infinity);
      for (const spring of springs) spring.set(spring.to);
    }
  }
  /** The most telling moment is the choice of the steps: the board leaves room for some of them only. */
  function pose(): void {
    settle();
    while (!byHand && writer.part !== 'steps') {
      choose(next());
      settle();
    }
    show(Infinity);
  }

  begin(0);
  pose();
  due = clock + OPEN;

  let settled = false;
  return {
    update(f) {
      eye = f.eye;
      under = f.pointer.over && !f.calm ? keyAt(f.pointer.x, f.pointer.y) : -1;
      if (f.calm) {
        if (!settled) pose();
        settled = true;
        return false;
      }
      settled = false;
      step(f.dt);
      interlock(f.dt);
      for (const spring of springs) spring.step(f.dt);
      show(f.dt);
      return true;
    },
    press(x, y) {
      const i = keyAt(x, y);
      settled = false;
      if (i >= 0 && clock >= ready && free[i]) {
        // from here on the program is the visitor's
        script = [];
        byHand = true;
        choose(i);
      } else if (i >= 0) give[i] = 1;
      // beside the keys: the next program, or the next token, at once
      else if (clock > rest.from && clock < rest.to) clock = rest.to;
      else due = Math.min(due, Math.max(clock, ready));
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
