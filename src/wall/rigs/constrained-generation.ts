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
import { clamp, ease, mix, pointAt, ramp, SIZE, Spring, type Eye, type Kit, type Rig, type RigModule } from '../rig';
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
  /** Can the token that comes next take the robot to this cell? */
  reaches(x: number, y: number): boolean {
    if (this.part !== 'direction' && this.part !== 'steps') return false;
    const most = this.part === 'steps' ? 3 : 1;
    return WAYS.some(([dx, dy], way) => {
      const n = (x - this.x) * dx + (y - this.y) * dy;
      const onLine = x === this.x + n * dx && y === this.y + n * dy;
      return onLine && n > 0 && n <= Math.min(most, this.room(way)) && (this.part === 'direction' || way === this.way);
    });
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

/** ground steel: it stays darker than the white keys under any light */
const STEEL: Surf = { ...M.steel, c: 0x8d9094, r: 0.4 };
/** the enamel of the keys, with little lacquer over it: under a bright reflection the red one would look pink */
const ENAMEL: Surf = { ...M.white, k: 0.2 };
/** a key that is held down, and a cell that is out of reach */
const LOCKED = 0x77797d;
const FLOOR = 0x55575b;

/** Seconds: the first look, the time to read the locks (less when only one key is free), the time a visitor has, the end. */
const OPEN = 1;
const PAUSE = 0.56;
const FORCED = 0.24;
const PATIENCE = 5;
const REST = 2.2;

/** A color between two others. */
const blend = (a: number, b: number, k: number): number =>
  (mix(a >> 16, b >> 16, k) << 16) | (mix((a >> 8) & 255, (b >> 8) & 255, k) << 8) | mix(a & 255, b & 255, k);

interface Move {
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
  const dark = k.prints(KEYS.length, 'dark');
  const light = k.prints(1, 'light');
  const px = ({ token }: Key): number => (token.length > 1 ? 12.5 : 16);
  const faces = KEYS.map((key) => k.print(key.token, px(key), 680));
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
    dark.print(i, faces[i]!, px(key), key.x, key.y, 0);
    locks.at(i, key.x, key.y, key.top + 0.3).stretch(i, key.w - KEY);
  });
  BARS.forEach(({ part, x, y, w, top }, i) => {
    bars.at(i, x, y, top + 0.2).stretch(i, w - 40);
    if (part !== ';') names.print(i, k.print(part, 10.5, 650), 10.5, x, y - 1.8, top + 4.6);
    else names.at(i, 0, 0, -900, 0);
  });
  const nameY = BARS.map((_, i) => names.y[i * 4 + 3]!);

  /** 0: held down, 1: standing up. For a bar, 1 is drawn back, and for a lock, shut */
  const rise = KEYS.map(() => new Spring(0, 0, 300, 0.72));
  const drawn = BARS.map(() => new Spring(0, 0, 420, 1));
  const shut = KEYS.map(() => new Spring(0, 0, 420, 1));

  // (the last ones are the budget)
  const floors = k.copies(cells.length + BUDGET, (b) => void b.slab(CELL - 3.4, CELL - 3.4, 6, M.white, { at: [0, 0, -6], r: 2, bevel: 0.8 }));
  cells.forEach(([x, y], i) => floors.at(i, cellX(x), cellY(y), GROUND));
  for (let i = 0; i < BUDGET; i++) floors.at(cells.length + i, PURSE.x + i * PURSE.pitch, PURSE.y, PURSE.z, PURSE.s);
  const raised = cells.map(() => new Spring(0, 0, 260, 0.85));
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
  const dots = k.copies(36, (b) => void b.cyl(1.1, 0.5, M.ink, { bevel: 0, segs: 8 }));

  const words = k.prints(RUN, 'dark');
  const newest = k.prints(1, 'red');
  const type = KEYS.map(({ token }) => k.print(token, TYPE, 620));
  /** where on the tape the middle of each word is, how wide it is, and how many have been printed */
  const middle = new Float32Array(RUN).fill(-1e4);
  const width = new Float32Array(RUN);
  let printed = 0;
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
  /** the key that was chosen last, and the one under the pointer. -1: none */
  let red = -1;
  let under = -1;
  /** the cell the robot is sent to */
  let goal = -1;
  let byHand = false;
  let idle = 0;

  const car = { x: START[0], y: START[1], turn: 0, spent: 0 };
  /** the items: how far the robot has lifted them, and how many lie under them. The one that `came` last is on top */
  const items = ITEMS.map(([x, y]) => ({ x, y, carried: false, up: 0, came: 0, level: 0 }));
  let moments = 0;

  const plan: Move[] = [];
  let clock = 0;
  const then = (time: number, run: Move['run'] = () => {}): void => void plan.push({ time, run });
  const rest: Move = { time: REST, run: () => {} };
  /** where the robot and the tape will be when everything planned so far is done */
  const end = { ...car, fed: 0 };
  /** the way back to the start, last move first */
  const back: (() => void)[] = [];

  function feed(time: number, length: number, also: Move['run'] = () => {}): void {
    const from = end.fed;
    const to = (end.fed += length);
    then(time, (t) => {
      fed = mix(from, to, ramp(0.15, 1, t));
      also(t);
    });
  }
  function drive(to: typeof car, reverse: boolean): void {
    const from = { ...end };
    Object.assign(end, to);
    const turn = (): void => {
      if (to.turn !== from.turn) then(0.2, (t) => (car.turn = mix(from.turn, to.turn, ramp(0, 1, t))));
    };
    if (!reverse) turn();
    then(0.12 + Math.abs(to.spent - from.spent) * (reverse ? 0.14 : 0.24), (t) => {
      const way = ramp(0, 1, t);
      car.x = mix(from.x, to.x, way);
      car.y = mix(from.y, to.y, way);
      car.spent = mix(from.spent, to.spent, way);
    });
    if (reverse) turn();
  }
  function carry(i: number, up: boolean): void {
    const item = items[i]!;
    then(0, () => void Object.assign(item, { x: car.x, y: car.y, carried: up, came: ++moments }));
    then(0.3, (t) => (item.up = up ? ramp(0, 1, t) : ramp(1, 0, t)));
  }
  function perform(act: Act): void {
    if (act.verb === 'MOVE') {
      const { x, y, turn, spent } = end;
      const [dx, dy] = WAYS[act.way]!;
      // the shorter way round
      const by = (-act.way * Math.PI) / 2 - turn;
      drive({ x: x + dx * act.steps, y: y + dy * act.steps, turn: turn + by - Math.round(by / (Math.PI * 2)) * Math.PI * 2, spent: spent + act.steps }, false);
      back.push(() => drive({ x, y, turn, spent }, true));
    } else {
      const up = act.verb === 'PICK';
      carry(act.item, up);
      back.push(() => carry(act.item, !up));
    }
  }

  /** The locks for the next token, and what it can lead to on the board. */
  function unlock(): void {
    open = writer.part;
    KEYS.forEach(({ token }, i) => (free[i] = writer.allows(token)));
    const to = writer.goal;
    goal = to ? to[1] * SIDE + to[0] : -1;
    cells.forEach(([x, y], i) => (raised[i]!.to = +writer.reaches(x, y)));
    idle = 0;
  }
  function begin(): void {
    writer = new Writer();
    script = PROGRAMS[program++ % PROGRAMS.length]!.match(/[A-Z]+|[\w;]/g) ?? [];
    byHand = false;
    red = -1;
    unlock();
  }
  function print(i: number, at: number): void {
    const n = printed++ % RUN;
    width[n] = type[i]!.w * TYPE;
    middle[n] = at + width[n]! / 2;
    words.print(n, type[i]!, TYPE, 0, TAPE.y + 1.4, 0);
    newest.print(0, type[i]!, TYPE, 0, TAPE.y + 1.4, 0);
  }
  /** One token: its key goes down, it is printed, the robot does what it completes, and the locks change. */
  function choose(i: number): void {
    const { token, x, y } = KEYS[i]!;
    const part = writer.part;
    then(0, () => {
      red = i;
      light.print(0, faces[i]!, px(KEYS[i]!), x, y, 0);
    });
    // the first half of the round presses the token on, the second pulls the plunger back
    then(0.22, (t) => (turned = Math.PI * ramp(0, 1, t)));
    const space = part === 'command' || part === ';' ? 0 : SPACE;
    const at = end.fed + space;
    then(0, () => {
      open = null;
      print(i, at);
    });
    feed(0.32, space + type[i]!.w * TYPE + (part === ';' ? 2 : 0), (t) => (turned = Math.PI * (1 + ramp(0, 1, t))));
    const act = writer.write(token);
    if (act) perform(act);
    if (writer.part) return then(0, unlock);
    plan.push(rest);
    while (back.length) back.pop()!();
    feed(0.35, 34);
    then(0, begin);
  }
  /** The next key when nobody presses one: from the program, or the shortest way to its end. */
  function next(): number {
    const token = script.shift() ?? (writer.allows('STOP') ? 'STOP' : KEYS.find((key) => writer.allows(key.token))!.token);
    return KEYS.findIndex((key) => key.token === token);
  }

  function step(dt: number): void {
    clock += dt;
    while (plan.length) {
      const move = plan[0]!;
      if (clock < move.time) return move.run(clock / move.time);
      move.run(1);
      clock -= move.time;
      plan.shift();
    }
    clock = 0;
    idle += dt;
    if (idle > (byHand ? PATIENCE : free.indexOf(true) === free.lastIndexOf(true) ? FORCED : PAUSE)) choose(next());
  }

  /** A key stands up only once its bar is out of the way, and a bar goes back only when its keys are down. */
  function interlock(): void {
    for (let b = 0; b < BARS.length; b++) {
      const wanted = BARS[b]!.part === open;
      let clear = true;
      for (let i = 0; i < KEYS.length; i++) {
        if (KEYS[i]!.bar !== b) continue;
        // (under the pointer a free key comes up a little more, and a locked one stirs)
        const stands = wanted && free[i]! && i !== red && drawn[b]!.x > 0.85;
        rise[i]!.to = +stands + (i === under ? (stands ? 0.15 : 0.08) : 0);
        shut[i]!.to = +(wanted && !free[i]);
        if (rise[i]!.x > 0.12) clear = false;
      }
      drawn[b]!.to = +(wanted || !clear);
    }
  }
  const springs = [...rise, ...drawn, ...shut, ...raised];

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
  const used = new Float32Array(BUDGET);
  /** dt: seconds since the last frame. (After Infinity every color is what it is to become.) */
  function show(dt: number): void {
    for (let i = 0; i < KEYS.length; i++) {
      const { x, y } = KEYS[i]!;
      const z = faceZ(i);
      paint[i] = ease(paint[i]!, +(i === red), 22, dt);
      caps.lift(i, z);
      caps.tint(i, blend(blend(LOCKED, HUE.white, clamp(rise[i]!.x * 1.5)), HUE.red, paint[i]!));
      const white = i === red && paint[i]! > 0.5;
      dark.lift(i, white ? -900 : z + 0.4);
      if (white) light.lift(0, z + 0.4);
      locks.slide(i, x, y + lockY(shut[i]!.x));
    }
    light.visible = red >= 0 && paint[red]! > 0.5;
    for (let i = 0; i < BARS.length; i++) {
      const { x, y } = BARS[i]!;
      const shift = barY(drawn[i]!.x);
      bars.slide(i, x, y + shift);
      names.slide(i, x, nameY[i]! + shift);
    }

    for (let i = 0; i < cells.length; i++) {
      const up = raised[i]!.x;
      target[i] = ease(target[i]!, +(i === goal), 16, dt);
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
      item.level = ease(item.level, below, 14, dt);
      const floor = raised[Math.round(item.y) * SIDE + Math.round(item.x)]!.x;
      const z = GROUND + 0.3 + 7 * floor + 9 * item.up + 3.8 * item.level;
      discs.at(i, cellX(item.x), cellY(item.y), z);
      letters.slide(i, cellX(item.x), cellY(item.y) + letterY[i]!);
      letters.lift(i, z + 3.9);
    }
    robot.position.set(cellX(car.x), cellY(car.y), GROUND + 0.3);
    robot.rotation.z = car.turn;
    for (let i = 0; i < BUDGET; i++) {
      used[i] = ease(used[i]!, +(car.spent > i + 0.5), 14, dt);
      floors.lift(cells.length + i, PURSE.z + mix(1.6, -1.6, used[i]!));
      floors.tint(cells.length + i, blend(HUE.white, FLOOR, used[i]!));
    }

    wheel.rotation.z = -fed / WHEEL;
    crank.rotation.z = -turned;
    yoke.position.set(CRANK.x + CRANK.r * Math.cos(turned), CRANK.y, CRANK.z + 6);
    const last = (printed - 1) % RUN;
    for (let i = 0; i < RUN; i++) {
      const x = TAPE.exit - fed + middle[i]!;
      const on = x + width[i]! / 2 > TAPE.left;
      words.slide(i, x, words.y[i * 4 + 3]!);
      words.lift(i, on && i !== last ? TAPE.z + 0.3 : -900);
      if (i !== last) continue;
      newest.slide(0, x, newest.y[3]!);
      newest.lift(0, on ? TAPE.z + 0.3 : -900);
    }
    // the holes in the edge of the tape: the first comes after the last, under the cover
    const loop = dots.max * 7;
    for (let i = 0; i < dots.max; i++) dots.at(i, TAPE.left - 8 + ((((i * 7 - fed) % loop) + loop) % loop), TAPE.y - 10, TAPE.z - 0.2);
  }

  /** Everything planned happens at once, and everything comes to rest. */
  function settle(): void {
    while (plan.length) plan.shift()!.run(1);
    clock = 0;
    for (let i = 0; i < 3; i++) {
      interlock();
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

  begin();
  pose();
  idle = PAUSE - OPEN;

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
      interlock();
      for (const spring of springs) spring.step(f.dt);
      show(f.dt);
      return true;
    },
    press(x, y) {
      const i = keyAt(x, y);
      settled = false;
      if (i >= 0 && !plan.length && free[i]) {
        // from here on the program is the visitor's
        script = [];
        byHand = true;
        choose(i);
      } else if (i >= 0) rise[i]!.v += 4.5;
      // beside the keys: the next program, or the next token, at once
      else if (plan[0] === rest) clock = REST;
      else idle = PATIENCE;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
