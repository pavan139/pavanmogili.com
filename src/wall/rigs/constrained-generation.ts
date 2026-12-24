/**
 * Constrained generation: which tokens may come next.
 *
 * A program for a robot on a 5 by 5 board is written one token at a time, such as
 * MOVE E 2;PICK a;STOP. Every token is a key. For each part of the grammar a long bar holds the
 * keys down, and only the bar of the part that comes next is drawn back. A token of that part which
 * the board rules out, such as a step off the edge, is held by a lock of its own. What is left
 * stands up, bright. One of these keys goes down, in red, its token is printed on the tape, and the
 * locks change. On the board, the cells within reach come up in the same way, and red marks the one
 * the robot is sent to.
 *
 * What drives what: a magnet at the right end of each bar pulls it in. The bar has two slanting
 * slots that run on fixed pins, so on its way it comes down and frees the keys, and it goes up over
 * their edges again when it is let go. The flywheel of the printer never stops, and everything keeps
 * time with it. The pin on it moves a yoke and with it a plunger, which presses the type onto the
 * tape once in every turn, if a key is down. The gear on the left draws the tape on by the width of
 * each token. The flywheel and the gear are each turned by a motor in the block behind them.
 *
 * The grammar, the board, the start in the middle and the budget of six cells are those of the
 * project, and the locks are computed from them for every token. A click on a key that stands up
 * writes it, so whatever is typed here is a program the robot can carry out. One on a locked key
 * says why it is locked.
 */
import { circle, rrect, slot, spokeHoles, type V2 } from '../build';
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
const ASKED: Readonly<Record<Part, string>> = { command: 'a command', direction: 'a direction', steps: 'the number of steps', item: 'an item', ';': '“;”' };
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

/** A bar covers the lower edge of its keys, or lies below them. It slides to the right on its way down. */
const BAR = 14;
const barY = (open: number): number => mix(-KEY / 2 + 3.2, -KEY / 2 - 0.8, open) - BAR / 2;
const SLIDE = 5;
/** the magnet at its right end: how long it is, how high above and below its middle, and that middle */
const MAGNET = { w: 15, h: 13, y: -KEY / 2 - 7.3 };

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
  const long = width - MAGNET.w - SLIDE - 0.6;
  BARS.push({ part, x: left + long / 2, y, w: long, top });
}
lay('command', TIERS[0], -169, 47.25);
lay('direction', TIERS[1], -169, KEY);
lay(';', TIERS[1], -32, 67);
lay('steps', TIERS[2], -169, KEY);
lay('item', TIERS[2], -59, KEY);

/** the lock of a single key lies under the cover above it, or comes out over its upper edge */
const COVER = 7;
/** the pins of a bar, from its middle when it holds its keys down */
const PIN = { y: -4, w: 3.4 };
const pinX = (d: number, w: number): number => (d * w) / 2 + (d > 0 ? -6 : 11);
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
/** the flywheel of the printer: its middle, its size, and how far off its middle the pin is */
const CRANK = { x: 151, y: -77, z: 48, wheel: 18.5, r: 8 };
/** how many words can be on the tape at a time */
const RUN = 20;

/** ground steel: it stays darker than the white keys under any light */
const STEEL: Surf = { ...M.steel, c: 0x8d9094, r: 0.4 };
/** (without the rings of a turned part) */
const COIL: Surf = { ...M.brass, r: 0.3, g: 0 };
/** the enamel of the keys, with little lacquer over it: under a bright reflection the red one would look pink */
const ENAMEL: Surf = { ...M.white, k: 0.2 };
/** a key that is held down, and a cell that is out of reach */
const LOCKED = 0x36383c;
const FLOOR = 0x55575b;
/** the print on a locked key */
const FAINT = 0xc4c7ca;

/** How many times faster all of this goes than the numbers say. */
const PACE = 2.2;
/** Seconds: one turn of the flywheel. When it is complete, the type is pressed onto the tape. */
const TURN = 3.2;
/** This far into a turn the machine presses the next key by itself. A visitor who types has five seconds. */
const CHOOSE = 0.6;
const PATIENCE = 5 * PACE;
/** so long a key has to be down before it is printed */
const PRESSED = 0.35;
/** after a click the flywheel goes this much faster until the token is printed */
const RUSH = 2.4;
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
  for (const { x, y, w, top } of BARS) {
    for (const d of [-1, 1]) {
      s.cyl(1.4, 4.6, M.rod, { at: [x + pinX(d, w), y + barY(0) + PIN.y, top], segs: 8, bevel: 0 });
      s.cyl(2.5, 1.5, M.turned, { at: [x + pinX(d, w), y + barY(0) + PIN.y, top + 4.6], segs: 10, bevel: 0.5 });
    }
    // a magnet: its iron, the coil in the middle, and the mouth for the blade of the bar
    s.in({ at: [x + w / 2 + SLIDE + 0.6, y + MAGNET.y, top] }, (b) => {
      b.box(MAGNET.w, MAGNET.h, 7.4, M.gray, { at: [MAGNET.w / 2, 0, 3.7], bevel: 0.8 });
      b.box(MAGNET.w - 6, MAGNET.h - 0.8, 1.6, COIL, { at: [MAGNET.w / 2 + 0.6, 0, 7.6], bevel: 0.6 });
      b.box(0.6, MAGNET.h - 2.6, 5, M.ink, { at: [-0.1, 0, 3.2], bevel: 0 });
    });
  }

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
  s.box(18, 13, 14, M.black, { at: [111.5, CRANK.y, CRANK.z + 7], bevel: 1 });

  // ------------------------------------------------------------------ what moves
  const caps = k.copies(KEYS.length, (b) => void b.slab(KEY, KEY, 28, ENAMEL, { at: [0, 0, -28], r: 4, bevel: 2 }));
  // all the print that moves: on the keys, on the bars, on the items, and on the tape
  const NAMES = KEYS.length;
  const LETTERS = NAMES + BARS.length;
  const WORDS = LETTERS + ITEMS.length;
  const ink = k.prints(WORDS + RUN);
  const px = ({ token }: Key): number => (token.length > 1 ? 12.5 : 16);
  // a bar is graphite and has the name on it. Its edge, which holds the keys, is steel
  const bars = k.copies(BARS.length, (b) => {
    const slots = [-1, 1].map((d) => slot(pinX(d, 40), PIN.y, pinX(d, 40) - SLIDE, PIN.y + barY(0) - barY(1), PIN.w, 5));
    b.prism(rrect(40, BAR - 4, 0.8, 0, -2), 4, M.graphite, { bevel: 0.5, holes: slots });
    b.box(40, 4, 5.2, STEEL, { at: [0, BAR / 2 - 2, 2.6], bevel: 0.8 });
    b.box(12, 5, 3.4, STEEL, { at: [25.5, -1.4, 3.2], bevel: 0.5 });
  });
  const locks = k.copies(KEYS.length, (b) => {
    b.box(KEY - 6, 6.8, 4, M.graphite, { at: [0, 0, 2], bevel: 0.6 });
    b.box(KEY - 6, 4, 5.2, STEEL, { at: [0, -1.4, 2.6], bevel: 0.8 });
  });
  KEYS.forEach((key, i) => {
    caps.at(i, key.x, key.y, 0).stretch(i, key.w - KEY);
    ink.print(i, k.print(key.token, px(key), 680), px(key), key.x, key.y, 0);
    locks.at(i, key.x, key.y, key.top + 0.3).stretch(i, key.w - KEY);
  });
  BARS.forEach(({ part, x, y, w, top }, i) => {
    bars.at(i, x, y, top + 0.2).stretch(i, w - 40);
    // (the short bar has its name in the middle between its two pins)
    const end = part === ';';
    ink.print(NAMES + i, k.print(end ? 'end' : part, 10.5, 650), 10.5, end ? x + 2.5 : x, y - 2, top + 4.6).tint(NAMES + i, M.inks.light);
  });
  const nameX = BARS.map((_, i) => ink.x[(NAMES + i) * 4 + 3]!);
  const nameY = BARS.map((_, i) => ink.y[(NAMES + i) * 4 + 3]!);

  /** 0: held down, 1: standing up. For a bar, 1 is drawn back, and for a lock, shut */
  const rise = KEYS.map(() => new Spring(0, 0, 100));
  const drawn = BARS.map(() => new Spring(0, 0, 140));
  const shut = KEYS.map(() => new Spring(0, 0, 140));

  // (after the cells comes the budget, and then the items)
  const CHIPS = cells.length + BUDGET;
  const floors = k.copies(CHIPS + ITEMS.length, (b) => void b.box(CELL - 3.4, CELL - 3.4, 6, M.white, { at: [0, 0, -3], bevel: 0.9 }));
  cells.forEach(([x, y], i) => floors.at(i, cellX(x), cellY(y), GROUND));
  for (let i = 0; i < BUDGET; i++) floors.at(cells.length + i, PURSE.x + i * PURSE.pitch, PURSE.y, PURSE.z, PURSE.s);
  const raised = cells.map(() => new Spring(0, 0, 80));
  TOKENS.item.forEach((name, i) => ink.print(LETTERS + i, k.print(name, 11, 700), 11, 0, 0, 0));
  const letterY = ITEMS.map((_, i) => ink.y[(LETTERS + i) * 4 + 3]!);

  // seen from above: a ring that straddles what it carries, two wheels, and a pair of eyes at the front
  const robot = k.part((b) => {
    b.lathe([[7.4, 4.4], [10.6, 4.4], [10.6, 11], [9.8, 12], [7.4, 12]], M.turned, { bevel: 0.5, segs: 20 });
    for (const d of [-1, 1]) {
      b.cyl(4, 3.4, M.rubber, { at: [d * 10.6 - 1.7, 0, 4.2], rot: [0, Math.PI / 2, 0], bevel: 0.7, segs: 10 });
      b.ball(1.6, M.white, { at: [d * 2.9, 9.9, 13.6], segs: 10 });
    }
    b.box(11.6, 5.2, 9, M.black, { at: [0, 9.9, 9.2], bevel: 1 });
  });

  const wheel = k.part((b) => void b.gear({ teeth: 18, r: WHEEL, t: 6, hub: 6, bore: 2.4, spokes: 5, spokeWidth: 2, rim: 4 }, M.turned), { at: [-152, TAPE.y, 41.5] });
  // the printer: a flywheel, and a yoke that turns its rounds into one stroke of the plunger each
  const crank = k.part(
    (b) => {
      b.prism(circle(CRANK.wheel, 0, 0, 32), 5, M.turned, { holes: spokeHoles(5, 5, CRANK.wheel - 4, 1.5, 1.2), bevel: 0.7 });
      b.cyl(4.6, 5.4, M.turned, { at: [CRANK.r, 0, 0], bevel: 0.5, segs: 16 });
      b.cyl(2.5, 7.4, M.chrome, { at: [CRANK.r, 0, 4], bevel: 0.6, segs: 14 });
    },
    { at: [CRANK.x, CRANK.y, CRANK.z] },
  );
  const yoke = k.part((b) => {
    b.slab(11, 29, 4.4, M.steelY, { r: 3.4, bevel: 0.9, holes: [slot(0, -9, 0, 9, 5.8)] });
    b.rod([-5, 0, 2.2], [-40.5, 0, 2.2], 2.1, M.rod);
  });

  const type = KEYS.map(({ token }) => k.print(token, TYPE, 620));
  /** where on the tape the middle of each word is, how wide it is, how many have been printed, and seconds since the last one */
  const middle = new Float32Array(RUN).fill(-1e4);
  const width = new Float32Array(RUN);
  let printed = 0;
  let fresh = 0;
  /** how much tape has left the printer, and how much is to */
  const tape = new Spring(0, 0, 5.8);
  /** the turns of the flywheel: at every whole one the plunger is all the way in. And how much faster than usual it goes */
  let turn = 0;
  let rush = 1;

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
  /** the key that is down and not printed yet, or -1, the second at which it went down, and whether a visitor pressed it */
  let waiting = -1;
  let chosen = 0;
  let pressed = false;
  /** how many tokens ago something was said */
  let ago = 2;
  /** Plan a move. Like all of these, it says when it will be over. */
  function move(at: number, time: number, run: Move['run']): number {
    plan.push({ at, time, run });
    return at + time;
  }
  const once = (at: number, run: () => void): void => void move(at, 0, run);
  /** where the robot and the tape will be when everything planned so far is done */
  const end = { ...car };
  /** the way back to the start, last move first */
  const back: ((at: number) => number)[] = [];

  /** The robot turns and drives, or drives and turns, the one into the other. */
  function drive(at: number, to: typeof car, reverse: boolean): number {
    const from = { ...end };
    Object.assign(end, to);
    const angle = Math.abs(to.turn - from.turn);
    const swing = (at: number): number => move(at, 0.4 + 0.25 * angle, (t) => (car.turn = mix(from.turn, to.turn, ramp(0, 1, t))));
    const go = (at: number): number =>
      move(at, 0.5 + 0.45 * Math.abs(to.spent - from.spent), (t) => {
        const way = ramp(0, 1, t);
        car.x = mix(from.x, to.x, way);
        car.y = mix(from.y, to.y, way);
        car.spent = mix(from.spent, to.spent, way);
      });
    if (!angle) return go(at);
    return reverse ? swing(go(at) - 0.25) : go(swing(at) - 0.25);
  }
  function carry(at: number, i: number, up: boolean): number {
    const item = items[i]!;
    once(at, () => void Object.assign(item, { x: car.x, y: car.y, carried: up, came: ++moments }));
    return move(at, 0.8, (t) => (item.up = up ? ramp(0, 1, t) : ramp(1, 0, t)));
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
      if (!open) return;
      const may = TOKENS[open].filter((token) => writer.allows(token));
      const last = may.pop();
      // (the machine is faster than most can read: it speaks at every second token, and always when the steps are next)
      if (!byHand && open !== 'steps' && (++ago < 2 || script[0] === 'STOP')) return;
      ago = 0;
      k.say(open === ';' ? 'Now only “;” can follow. It ends the command.' : `Next comes ${ASKED[open]}. The board allows ${may.length ? `${may.join(', ')} or` : 'only'} ${last}.`);
    });
    ready = at + 0.6;
    due = at + (byHand ? PATIENCE : 0);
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
    ink.print(WORDS + n, type[i]!, TYPE, 0, TAPE.y + 1.4, 0);
    fresh = 0;
  }
  /** A key goes down. Its token is printed when the flywheel comes round. */
  function choose(i: number, byVisitor = false): void {
    red = waiting = i;
    chosen = clock;
    pressed = byVisitor;
    // (the other keys follow once it is on its way)
    once(clock + 0.3, () => (open = null));
  }
  /** The flywheel has come round: the token is printed, the robot does what it completes, and the locks change. */
  function strike(): void {
    if (waiting < 0 || clock < chosen + PRESSED) return;
    play(clock);
    const i = waiting;
    const part = writer.part;
    const space = part === 'command' || part === ';' ? 0 : SPACE;
    waiting = -1;
    pressed = false;
    print(i, tape.to + space);
    tape.to += space + type[i]!.w * TYPE + (part === ';' ? 2 : 0);
    const act = writer.write(KEYS[i]!.token);
    if (act) perform(clock, act);
    if (writer.part) return unlock(clock);
    ago = -1;
    k.say('The program is finished, and the robot can carry it out.');
    // it goes back to the start, and the next program begins on its way
    let home = clock + 0.3;
    while (back.length) home = back.pop()!(home) - 0.2;
    once(clock + TURN / 2, () => (tape.to += 34));
    begin(Math.max(clock, home - 4));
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
    rush = ease(rush, pressed ? RUSH : 1, 6, dt);
    const last = Math.floor(turn);
    turn += (dt / TURN) * rush;
    if (turn >= last + 1) strike();
    if (waiting < 0 && clock >= Math.max(ready, due) && turn % 1 >= CHOOSE) choose(next());
    play(clock);
  }

  /** Which keys may stand now, for each bar whether it is out of their way, and for how long it has been so. */
  const stands = KEYS.map(() => false);
  const clear = BARS.map(() => false);
  const since = BARS.map(() => 0);
  /** how red each key is */
  const paint = KEYS.map(() => 0);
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
        // (it has lost its red before it comes up again)
        const up = stands[i]! && i !== red && (dt === Infinity || paint[i]! < 0.12);
        // (under the pointer a free key comes up a little more, and a locked one stirs)
        rise[i]!.to = +up + (i === under ? (up ? 0.15 : 0.08) : 0) - 0.2 * give[i]!;
        give[i] = ease(give[i]!, 0, 4, dt);
        if (rise[i]!.x > 0.3) down = false;
      }
      drawn[b]!.to = +(wanted || !down);
    }
    for (let i = 0; i < cells.length; i++) if (changed >= place[i]! * WAVE) raised[i]!.to = +near[i]!;
  }
  const springs = [...rise, ...drawn, ...shut, ...raised, tape, ...items.map((item) => item.level)];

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

  /** Why a key is locked now. */
  function why(token: string): string {
    if (!open) return 'every key is locked while one is printed.';
    if (!TOKENS[open].includes(token)) return `${ASKED[open]} has to come next.`;
    if (token === 'PICK') return 'no free item lies under the robot.';
    if (token === 'DROP') return 'the robot holds no item.';
    if (open === 'item') return 'it is not where the robot could take it.';
    return 'that leads off the board, or takes too many moves.';
  }

  // ------------------------------------------------------------------ what its parts say
  const group = (part: Part, name: string, plain: string, exact: string): void => {
    const own = KEYS.filter(({ token }) => TOKENS[part].includes(token));
    const [a, b] = [own[0]!, own[own.length - 1]!];
    k.tell({ x: (a.x + b.x) / 2, y: a.y - 6, z: a.top + 10, w: b.x - a.x + a.w, h: KEY + 14, name, plain, exact });
  };
  group('command', 'Command', 'What the robot does next: move, pick up, put down or stop.', 'command := MOVE direction steps; | PICK item; | DROP item;');
  group('direction', 'Direction', 'Which way to move. A way that leads off the board stays locked.', 'direction := N | E | S | W');
  group(';', 'End sign', 'Every command ends with this sign, so it is the only choice then.', 'program := command{0,8} STOP');
  group('steps', 'Steps', 'How far to move. Numbers that lead off the board stay locked.', 'steps := 1 | 2 | 3');
  group('item', 'Item', 'Which item to pick up or put down.', 'item := a | b | c');
  k.tell({ x: BOARD[0], y: BOARD[1], z: GROUND, w: 126, h: 126, name: 'Board', plain: 'Where the robot would be by now. Bright cells can be reached next.', exact: '5 by 5 cells. The state decides which tokens are masked.' });
  k.tell({ x: BOARD[0], y: PURSE.y, z: PURSE.z, w: 126, h: 32, name: 'Moves left', plain: 'How many more cells the robot may move in this program.', exact: `Budget: ${BUDGET} cells in one program` });
  k.tell({ x: -14, y: TAPE.y, z: TAPE.z, w: 228, h: 34, name: 'Program', plain: 'What has been written so far. It can always be carried out.', exact: 'Legal is not the same as right: the task is checked separately.' });
  k.tell({ x: 139, y: TAPE.y, z: CRANK.z, w: 74, h: 58, name: 'Printer', plain: 'One turn of the crank prints the chosen token on the tape.', exact: 'Tokens are masked before the choice, not repaired after it.' });

  // ------------------------------------------------------------------ drawing it
  const target = cells.map(() => 0);
  /** dt: seconds since the last frame. (After Infinity every color is what it is to become.) */
  function show(dt: number): void {
    for (let i = 0; i < KEYS.length; i++) {
      const { x, y } = KEYS[i]!;
      const z = faceZ(i);
      paint[i] = ease(paint[i]!, +(i === red), 8, dt);
      caps.lift(i, z);
      caps.tint(i, blend(blend(LOCKED, HUE.white, clamp(rise[i]!.x * 1.5)), HUE.red, paint[i]!));
      const lit = clamp(rise[i]!.x * 1.5);
      ink.lift(i, z + 0.4);
      ink.tint(i, blend(FAINT, M.inks.light, paint[i]!), Math.max(1 - lit, paint[i]!));
      locks.slide(i, x, y + lockY(shut[i]!.x));
    }
    for (let i = 0; i < BARS.length; i++) {
      const { x, y } = BARS[i]!;
      const shift = barY(drawn[i]!.x);
      bars.slide(i, x + SLIDE * drawn[i]!.x, y + shift);
      ink.slide(NAMES + i, nameX[i]! + SLIDE * drawn[i]!.x, nameY[i]! + shift);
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
      const z = GROUND + 0.3 + 7 * floor + 9 * item.up + 3.2 * item.level.x;
      floors.at(CHIPS + i, cellX(item.x), cellY(item.y), z + 3, 0.5);
      ink.slide(LETTERS + i, cellX(item.x), cellY(item.y) + letterY[i]!);
      ink.lift(LETTERS + i, z + 3.4);
    }
    robot.position.set(cellX(car.x), cellY(car.y), GROUND + 0.3);
    robot.rotation.z = car.turn;
    for (let i = 0; i < BUDGET; i++) {
      const used = ramp(i, i + 1, car.spent);
      floors.lift(cells.length + i, PURSE.z + mix(1.6, -1.6, used));
      floors.tint(cells.length + i, blend(HUE.white, FLOOR, used));
    }

    wheel.rotation.z = -tape.x / WHEEL;
    const round = turn * 2 * Math.PI;
    crank.rotation.z = Math.PI - round;
    yoke.position.set(CRANK.x - CRANK.r * Math.cos(round), CRANK.y, CRANK.z + 6);
    fresh += dt;
    for (let i = 0; i < RUN; i++) {
      const x = TAPE.exit - tape.x + middle[i]!;
      const on = x + width[i]! / 2 > TAPE.left;
      ink.slide(WORDS + i, x, ink.y[(WORDS + i) * 4 + 3]!);
      ink.lift(WORDS + i, on ? TAPE.z + 0.3 : -900);
      // the newest is red, and the one before it turns black
      const age = (printed - 1 - i) % RUN;
      if (age) ink.tint(WORDS + i, HUE.red, age === 1 ? ramp(0.35, 0, fresh) : 0);
      else ink.tint(WORDS + i, blend(M.paper.c, HUE.red, ramp(0, 0.2, fresh)));
    }
  }

  /** Everything planned happens at once, and everything comes to rest. */
  function settle(): void {
    clock = Math.max(clock, chosen + PRESSED);
    strike();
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
    // (the yoke is all the way out)
    turn = 0.5;
    show(Infinity);
  }

  begin(0);
  pose();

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
      if (i >= 0 && waiting < 0 && clock >= ready && free[i]) {
        // from here on the program is the visitor's
        script = [];
        byHand = true;
        choose(i, true);
      } else if (i >= 0) {
        give[i] = 1;
        // (once a token is printed, the keys are free again before this line has been read)
        if (!free[i] || !open) k.say(`“${KEYS[i]!.token}” ${open ? 'is' : 'was'} locked: ${why(KEYS[i]!.token)}`);
      }
      // beside the keys: the next token at once
      else if (waiting < 0 && clock >= ready) choose(next(), true);
      else pressed = true;
    },
  };
}

export default { ...SIZE.s, pace: PACE, reach: [176, 46], build } satisfies RigModule;
