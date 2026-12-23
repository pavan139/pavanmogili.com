/**
 * Agent Regression Lab: faults are planted on purpose, one type at a time, and the check has to
 * stop every one of them before a release goes out.
 *
 * The board has a row of pins for each type of fault. The injector on the left pushes a row out,
 * red, and the roller runs over the board, pushes every pin in and counts it. A row that is done
 * turns its latch aside. The release rests on a bolt, and the bolt can only draw back when no
 * latch is left in its way.
 *
 * The numbers are those of the project's README: 128 injected faults of 8 types, all caught. It
 * does not say how many there were of each type or what they are called. So the rows carry no
 * print, and that they are equally long is the layout of the board, not a count for each type.
 */
import { circle, rrect, sector } from '../build';
import { SIZE, clamp, ease, mix, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { HUE, M } from '../surf';

const TYPES = 8;
const COLUMNS = 16;

/** Seconds: to push a row out, to roll over it, and for both; then the end of the run. */
const PLANT = 0.44;
const ROLL = 0.68;
const TURN = PLANT + ROLL;
const DRAW = TYPES * TURN + 0.25;
const RESET = DRAW + 3.2;
const END = RESET + 1.25;

/** The board: its middle and size, and the way from pin to pin. */
const BOARD = { x: -42, y: 7, w: 196, h: 184, dx: 11, dy: 22.5 };
const PIN = 4.2;
/** how far a pin stands out, how deep it goes in, and the radius of the roller that pushes it */
const HIGH = 12;
const DEEP = -3;
const ROLLER = 12.5;

const HOLE = { c: 0x101113, r: 0.95, m: 0 };

/** heights out of the page: the base plate, the board, the pins that lie flush */
const BASE = 6;
const FACE = 16;
const FLUSH = FACE + 0.9;
const AXLE = FLUSH + ROLLER;

/** the column on the right: the bar behind the latches, and the shaft of the release */
const LATCH = { x: 77, long: 13 };
const BAR = LATCH.x + LATCH.long + 5;
const SHAFT = { x: 144, w: 62, floor: -104 };
const TILE = { w: 58, h: 40, up: 36, down: SHAFT.floor + 12 + 20 };
const BOLT = TILE.up - TILE.h / 2 - 4;
/** how far the bar draws the bolt back */
const PULL = 11;
const COUNTER = { x: 144, y: 95.5, r: 28, wide: 17.5, z: -1.6 };

const pinX = (column: number): number => BOARD.x + (column - (COLUMNS - 1) / 2) * BOARD.dx;
const rowY = (row: number): number => BOARD.y + ((TYPES - 1) / 2 - row) * BOARD.dy;
/** where the roller rests, on the left and on the right */
const REST = [pinX(0) - ROLLER - 5, pinX(COLUMNS - 1) + ROLLER + 5] as const;

/** 0 to 1 as something heavy falls, with one small bounce at the end. */
const falling = (k: number): number => {
  if (k <= 0.72) return (Math.max(0, k) / 0.72) ** 2;
  const u = clamp((k - 0.72) / 0.28);
  return 1 - 0.1 * u * (1 - u);
};

function build(k: Kit): Rig {
  const s = k.still;

  // ------------------------------------------------------------------ what never moves
  s.prism(rrect(k.w, k.h, 6), BASE, M.graphite, { bevel: 1.2 });
  s.prism(rrect(BOARD.w, BOARD.h, 4), FACE - BASE, M.white, { at: [BOARD.x, BOARD.y, BASE], bevel: 1.2 });
  for (let r = 0; r < TYPES; r++) {
    // the hole of every pin: a ring round a pin that lies flush, and dark when the pin is in
    for (let c = 0; c < COLUMNS; c++) s.prism(circle(PIN + 0.9, pinX(c), rowY(r), 14), 0.3, HOLE, { at: [0, 0, FACE], bevel: 0 });
    // the button the injector pushes, and the post the latch turns on
    s.cyl(2.6, 6, M.rod, { at: [BOARD.x - BOARD.w / 2 - 5, rowY(r), BASE + 6], rot: [0, Math.PI / 2, 0], segs: 10 });
    s.cyl(2.2, 13, M.turned, { at: [LATCH.x, rowY(r), BASE], segs: 10 });
  }
  // the rails of the roller and of the injector
  const railY = [BOARD.y + BOARD.h / 2 + 7, BOARD.y - BOARD.h / 2 - 7] as const;
  for (const y of railY) s.rod([REST[0] - 14, y, 22], [REST[1] + 12, y, 22], 2.4, M.rod);
  const injectorX = -168;
  s.rod([injectorX, railY[0], 18], [injectorX, railY[1], 18], 2.4, M.rod);
  for (const y of railY) for (const x of [REST[0] - 14, REST[1] + 12, injectorX]) s.cyl(3.6, 20, M.black, { at: [x, y, BASE], segs: 12 });
  s.label('8 fault types', 11, { at: [BOARD.x, -112.5, BASE], ink: 'light', align: 'center' });

  // the shaft of the release: two walls, a floor with two buffers, and a wall the springs lean on
  for (const d of [-1, 1]) s.box(4, 162, 20, M.black, { at: [SHAFT.x + d * (SHAFT.w / 2 + 2), SHAFT.floor + 79, BASE + 10], bevel: 0.8 });
  s.box(SHAFT.w + 8, 6, 20, M.black, { at: [SHAFT.x, SHAFT.floor - 3, BASE + 10], bevel: 0.8 });
  for (const d of [-1, 1]) s.helix(6, 1.3, 11, 3.5, M.rod, { at: [SHAFT.x + d * 17, SHAFT.floor, BASE + 10], rot: [-Math.PI / 2, 0, 0], radial: 6, step: 14 });
  for (const y of [98, -84]) s.box(17, 7, 17, M.black, { at: [BAR - PULL / 2 + 1, y, BASE + 9], bevel: 1 });

  // the counter: three drums behind a window
  s.prism(rrect(70, 50, 4), 26 - BASE, M.black, { at: [COUNTER.x, 92, BASE], bevel: 1.2, holes: [rrect(COUNTER.wide * 3 + 3, 22, 1.5).map(([x, y]) => [x, y + COUNTER.y - 92])] });
  const drumX = (i: number) => COUNTER.x + (1 - i) * COUNTER.wide;
  // (only the front of each drum: the rest would show above the housing)
  const drum = sector(COUNTER.r - 6, COUNTER.r, Math.PI - 0.6, Math.PI + 0.6);
  for (let i = 0; i < 3; i++) s.prism(drum, COUNTER.wide - 1, M.white, { at: [drumX(i) - COUNTER.wide / 2 + 0.5, COUNTER.y, COUNTER.z], rot: [0, Math.PI / 2, 0], bevel: 0.6 });
  s.label('of 128 caught', 10, { at: [COUNTER.x, 72, 26], ink: 'light', align: 'center' });

  // ------------------------------------------------------------------ what moves
  // (thin lacquer: a red pin has to stay red)
  const pins = k.copies(TYPES * COLUMNS, (b) => void b.prism(circle(PIN, 0, 0, 14), HIGH + 2, { ...M.white, k: 0.3 }, { at: [0, 0, -HIGH - 2], bevel: 0.9 }));
  const roller = k.part((b) => {
    const long = railY[0] - railY[1] - 10;
    b.cyl(ROLLER, long, M.rod, { at: [0, BOARD.y - long / 2, AXLE], rot: [-Math.PI / 2, 0, 0], segs: 44, bevel: 1.2 });
    for (const y of railY) {
      b.box(22, 13, 26, M.black, { at: [0, y, 27], bevel: 1.6 });
      b.screw(0, y, 40, 3.2, M.steel);
    }
  });
  const injector = k.part((b) => {
    b.box(19, 18, 22, M.black, { at: [injectorX, 0, 20], bevel: 1.6 });
    b.screw(injectorX, 0, 31, 3.4, M.steel);
  });
  const plunger = k.part((b) => void b.cyl(3.2, 13, M.rod, { at: [injectorX + 8, 0, BASE + 6], rot: [0, Math.PI / 2, 0], segs: 12, bevel: 0.8 }));
  const latches = k.copies(TYPES, (b) => {
    b.prism(rrect(LATCH.long + 5, 8, 3.6).map(([x, y]) => [x + LATCH.long / 2 - 1.5, y]), 7, M.steel, { at: [0, 0, BASE + 2], bevel: 0.9 });
    b.cyl(2.4, 2, M.turned, { at: [0, 0, BASE + 9], segs: 12 });
  });
  const bar = k.part((b) => {
    b.box(9, 196, 12, M.steelY, { at: [BAR, 7, BASE + 8], bevel: 1.2 });
    b.cyl(4, 34, M.rod, { at: [BAR + 3, BOLT, BASE + 9], rot: [0, Math.PI / 2, 0], segs: 16, bevel: 1.2 });
  });
  const springs = k.part((b) => {
    for (const y of [66, -34, -68]) b.helix(4.2, 1, 9, 5, M.rod, { at: [0, y, BASE + 9], rot: [0, Math.PI / 2, 0], radial: 5, step: 12 });
  });
  const springEnd = SHAFT.x - SHAFT.w / 2 - 4;
  springs.position.x = springEnd;
  const tile = k.part((b) => {
    b.prism(rrect(TILE.w, TILE.h, 4), 16, M.white, { at: [0, 0, BASE + 3], bevel: 1.4 });
    b.label('release', 13.5, { at: [0, -4.6, BASE + 19], align: 'center' });
    b.cyl(3.4, 4, M.turned, { at: [0, TILE.h / 2 - 1, BASE + 9], rot: [-Math.PI / 2, 0, 0], segs: 12 });
  });
  tile.position.x = SHAFT.x;
  const rope = k.copies(1, (b) => void b.cyl(1.1, 1, M.rod, { bevel: 0, segs: 8 }));
  const digits = k.prints(30);
  const digit = Array.from({ length: 10 }, (_, q) => k.print(String(q), 17));

  /** Each drum turns a tenth on while the one to its right goes from 9 to 0. */
  function count(value: number): void {
    let v = value;
    for (let i = 0; i < 3; i++) {
      const at = v % 10;
      for (let q = 0; q < 10; q++) {
        const turn = (((at - q + 15) % 10) - 5) * (Math.PI / 5);
        if (Math.abs(turn) > 0.6) digits.at(i * 10 + q, 0, 0, -900, 0);
        else digits.printFace(i * 10 + q, digit[q]!, 17, drumX(i), COUNTER.y, COUNTER.z, turn, COUNTER.r + 0.2);
      }
      v = Math.floor(v / 10) + clamp(at - 9);
    }
  }

  // ------------------------------------------------------------------ the run
  // the first row has been planted when the first picture is drawn
  let clock = PLANT;
  let shown = 0;
  let drawn = 0;
  let lifted = 0;
  let hurry = false;
  let settled = false;

  function setPin(row: number, column: number, high: number): void {
    const i = row * COLUMNS + column;
    pins.at(i, pinX(column), rowY(row), FLUSH + high).tint(i, HUE.red, clamp(high / 4));
  }
  /** Sets the pins of a row this long after its turn began, and returns how many are caught. */
  function drawRow(row: number, since: number, rollerX: number): number {
    let caught = 0;
    const way = row % 2 ? -1 : 1;
    for (let c = 0; c < COLUMNS; c++) {
      const ahead = (pinX(c) - rollerX) * way;
      const out = HIGH * ramp(c * 0.014, c * 0.014 + 0.22, since);
      // the roller holds down what is under it, and what it has passed drops in
      const room = ahead >= ROLLER ? HIGH : ahead > 0 ? ROLLER - Math.sqrt(ROLLER ** 2 - ahead ** 2) : DEEP * clamp(-ahead / 6);
      if (ahead <= 0) caught++;
      setPin(row, c, Math.min(out, room));
    }
    return caught;
  }
  for (let row = 0; row < TYPES; row++) for (let c = 0; c < COLUMNS; c++) setPin(row, c, 0);

  function draw(f: Frame, all: boolean): void {
    const row = Math.min(TYPES - 1, Math.floor(clock / TURN));
    const since = clock - row * TURN;
    const from = row % 2;
    const x = mix(REST[from]!, REST[1 - from]!, ramp(PLANT, TURN, since));
    roller.position.x = x;
    for (; drawn < row; drawn++) drawRow(drawn, TURN, REST[1 - (drawn % 2)]!);
    const caught = row * COLUMNS + drawRow(row, since, x);

    const back = ramp(RESET, RESET + 0.75, clock);
    if (back > 0) for (let r = 0; r < TYPES; r++) for (let c = 0; c < COLUMNS; c++) setPin(r, c, DEEP * (1 - back));
    shown = all ? caught : clock < RESET ? ease(shown, caught, 18, f.dt) : TYPES * COLUMNS * (1 - back);
    count(Math.abs(shown - caught) < 0.02 ? caught : shown);

    const next = row < TYPES - 1 ? ramp(PLANT + 0.1, PLANT + 0.5, since) : -back * (TYPES - 1);
    const y = rowY(row + next);
    injector.position.y = plunger.position.y = y;
    plunger.position.x = 5 * (ramp(0, 0.1, since) - ramp(PLANT - 0.12, PLANT, since)) * (row === TYPES - 1 && since > TURN ? 0 : 1);

    for (let r = 0; r < TYPES; r++) {
      const done = ramp(r * TURN + TURN, r * TURN + TURN + 0.2, clock) - ramp(RESET + 0.95, RESET + 1.15, clock);
      latches.pose(r, LATCH.x, rowY(r), 0, 0, 0, (-done * Math.PI) / 2);
    }
    const drawnBack = PULL * (ramp(DRAW, DRAW + 0.18, clock) - ramp(RESET + 0.75, RESET + 0.95, clock));
    bar.position.x = -drawnBack;
    springs.scale.x = (springEnd - BAR - 4.5 + drawnBack) / 9;
    springs.position.x = BAR + 4.5 - drawnBack;

    tile.position.y = mix(TILE.up, TILE.down, falling((clock - DRAW - 0.1) / 0.5) - back);
    const over = f.pointer.over && Math.abs(f.pointer.x - SHAFT.x) < TILE.w / 2 && Math.abs(f.pointer.y - tile.position.y) < TILE.h / 2;
    tile.position.z = lifted = ease(lifted, over ? 5 : 0, all ? 1e4 : 12, f.dt);
    rope.aim(0, SHAFT.x, tile.position.y + TILE.h / 2, BASE + 9, SHAFT.x, 72, BASE + 9);
  }

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        clock = DRAW + 1.5;
        draw(f, true);
        return false;
      }
      settled = false;
      const before = clock;
      clock += f.dt * (hurry ? 3 : 1);
      if (Math.floor(clock / TURN) !== Math.floor(before / TURN)) hurry = false;
      if (clock >= END) {
        clock -= END;
        drawn = 0;
        shown = 0;
      }
      draw(f, false);
      return true;
    },
    press() {
      // on to the next row, or to the next run
      if (clock > DRAW + 0.6 && clock < RESET) clock = RESET;
      else hurry = true;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
