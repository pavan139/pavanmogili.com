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
import { SIZE, Spring, clamp, mix, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Round } from '../shared';
import { HUE, M } from '../surf';

const TYPES = 8;
const COLUMNS = 16;

/**
 * Seconds of a row's turn: the injector pushes, the pins come out from left to right, and the roller
 * sets off over them. It has not come to rest yet when the next row's turn begins.
 */
const TURN = 1.34;
const PUSH = 0.45;
const OUT = { at: 0.17, each: 0.02, takes: 0.5 };
const ROLL = { at: 0.76, takes: 1 };
/** how long a pin takes to go in, and how much of that before the roller stands over it */
const PRESS = { takes: 0.3, ahead: 0.72 };
/** then the bolt draws back, the release is let down and rests, and everything goes back */
const DRAW = TYPES * TURN + 0.45;
const LOWER = DRAW + 0.4;
const LANDED = LOWER + 1.3;
const RESET = LANDED + 2.3;
const END = RESET + 2.1;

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
/** when in a row's turn the roller stands over each pin, counted from the side it sets off from */
const MEETS = Array.from({ length: COLUMNS }, (_, c) => {
  let t = ROLL.at;
  while (mix(REST[0], REST[1], ramp(ROLL.at, ROLL.at + ROLL.takes, t)) < pinX(c)) t += 0.001;
  return t;
});
const CAUGHT = MEETS[COLUMNS - 1]!;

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

  /** Turns a drum of the counter, so that it shows this digit or stands between two of them. */
  function turn(drum: number, at: number): void {
    for (let q = 0; q < 10; q++) {
      const a = (((at - q + 15) % 10) - 5) * (Math.PI / 5);
      if (Math.abs(a) > 0.6) digits.at(drum * 10 + q, 0, 0, -900, 0);
      else digits.printFace(drum * 10 + q, digit[q]!, 17, drumX(drum), COUNTER.y, COUNTER.z, a, COUNTER.r + 0.2);
    }
  }

  // ------------------------------------------------------------------ the run
  const round = new Round(END);
  // the first row has come out when the first picture is drawn
  round.at = ROLL.at;
  /** how far each drum has turned, in digits: ones, tens and hundreds */
  const counted = [0, 1, 2].map(() => new Spring(0, 0, 80));
  const lifted = new Spring(0);
  let settled = false;

  for (let r = 0; r < TYPES; r++) for (let c = 0; c < COLUMNS; c++) pins.at(r * COLUMNS + c, pinX(c), rowY(r), FLUSH);
  /** Sets the pins of a row this long after its turn began, and says how many of them are caught. */
  function setRow(row: number, since: number): number {
    let caught = 0;
    for (let c = 0; c < COLUMNS; c++) {
      const i = row * COLUMNS + c;
      // every other row is rolled over from the right
      const met = MEETS[row % 2 ? COLUMNS - 1 - c : c]!;
      if (since >= met) caught++;
      const from = OUT.at + c * OUT.each;
      const out = ramp(from, from + OUT.takes, since);
      // a pin gives way before the roller, which has it down when it stands over it
      const last = met + PRESS.takes * (1 - PRESS.ahead);
      const down = ramp(last - PRESS.takes, last, since);
      // at the end they come back up, from one corner of the board to the other
      const wave = RESET + 0.2 + (row + c) * 0.025;
      const high = HIGH * out * (1 - down) + DEEP * (down - ramp(wave, wave + 0.6, round.at));
      pins.lift(i, FLUSH + high);
      pins.tint(i, HUE.red, clamp(high / 4));
    }
    return caught;
  }

  function draw(f: Frame, all: boolean): void {
    const { at } = round;
    const n = clamp(Math.floor((at - ROLL.at) / TURN), 0, TYPES - 1);
    roller.position.x = mix(REST[n % 2]!, REST[1 - (n % 2)]!, ramp(ROLL.at, ROLL.at + ROLL.takes, at - n * TURN));

    const back = ramp(RESET, RESET + 1.1, at);
    let caught = 0;
    let pushed = 0;
    let step = -back * (TYPES - 1);
    for (let r = 0; r < TYPES; r++) {
      const since = at - r * TURN;
      caught += setRow(r, since);
      // the plunger is out of the button again before the injector goes on to the next row
      pushed += ramp(0, PUSH, since) - ramp(PUSH + 0.05, PUSH * 2 + 0.05, since);
      if (r < TYPES - 1) step += ramp(TURN - 0.54, TURN, since);
      const home = RESET + 1.35 + r * 0.03;
      const aside = ramp(CAUGHT, CAUGHT + 0.5, since) - ramp(home, home + 0.5, at);
      latches.pose(r, LATCH.x, rowY(r), 0, 0, 0, (-aside * Math.PI) / 2);
    }
    injector.position.y = plunger.position.y = rowY(step);
    plunger.position.x = 5 * pushed;

    counted.forEach((drum, i) => {
      const digit = Math.floor(caught / 10 ** i);
      drum.to = digit;
      if (all) drum.set(digit);
      // each drum turns back to 0 by itself: the way is shorter
      turn(i, back > 0 ? (digit % 10) * (1 - back) : drum.step(f.dt));
      if (back > 0) drum.set(0);
    });

    const drawn = PULL * (ramp(DRAW, DRAW + 0.55, at) - ramp(RESET + 1.1, RESET + 1.65, at));
    bar.position.x = -drawn;
    springs.scale.x = (springEnd - BAR - 4.5 + drawn) / 9;
    springs.position.x = BAR + 4.5 - drawn;

    // it goes up a little too far, and is set down on the bolt once that is back
    const over = 3 * (ramp(RESET, RESET + 1.2, at) - ramp(RESET + 1.6, END, at));
    tile.position.y = mix(TILE.up, TILE.down, ramp(LOWER, LANDED, at) - ramp(RESET, RESET + 1.2, at)) + over;
    const under = f.pointer.over && Math.abs(f.pointer.x - SHAFT.x) < TILE.w / 2 && Math.abs(f.pointer.y - tile.position.y) < TILE.h / 2;
    lifted.to = under ? 5 : 0;
    tile.position.z = all ? lifted.set(lifted.to).x : lifted.step(f.dt);
    rope.aim(0, SHAFT.x, tile.position.y + TILE.h / 2, BASE + 9, SHAFT.x, 72, BASE + 9);
  }

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        round.at = LANDED + 0.5;
        draw(f, true);
        return false;
      }
      settled = false;
      round.step(f.dt);
      draw(f, false);
      return true;
    },
    press() {
      // faster through the run, or on to the next one
      if (round.at > LANDED && round.at < RESET) round.at = RESET;
      else round.press(0);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
