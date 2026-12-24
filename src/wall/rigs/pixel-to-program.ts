/**
 * pixel-to-program: a program is read one token at a time, and draws its picture in pins.
 *
 * The program is written on a chain of tiles that runs up through a reading frame, and the sign in
 * the frame says what the token stands for. The numbers of a shape set the pointers on the rulers of
 * the screen: where the shape begins, and how far it reaches. A low ridge in the pins follows them.
 * Once an instruction is complete, an arm goes down over the screen, and behind it the pins of the
 * shape come forward in its color. There is one pin for each pixel of the 32 by 32 image. The chain
 * does not wait for the arm: meanwhile the next instruction is read. When the program begins again,
 * the arm goes back up and takes the picture with it.
 *
 * What drives what: a motor on the axle of the lower drum moves the chain by one tile for each sixth
 * of a turn. The arm hangs on a screw, and a turn of the screw is six rows of pins.
 *
 * The program and the rules are the project's (its scene.py): a shape has a kind, a color, x, y,
 * width and height, in pixels from the upper left corner; a pixel belongs to an ellipse when its
 * middle does; a later shape covers an earlier one. A click on the screen moves the rectangle
 * there: its x and y change on the tiles, and the program is read again.
 */
import { circle, rrect, slot, type V2 } from '../build';
import type { Print } from '../labels';
import { motor } from '../machine';
import { screwTurn } from '../mechanics';
import { clamp, type Eye, type Frame, glide, type Kit, mix, pointAt, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

const PROGRAM = 'SCENE RECT RED 2 3 10 8 ELLIPSE BLUE 15 12 12 10 END'.split(' ');
const LAST = PROGRAM.length - 1;
/** what the tokens of a shape stand for, in their order */
const FIELDS = ['shape', 'color', 'x', 'y', 'width', 'height'];
/** the place of the rectangle in the program */
const RECT = 1;
const COLORS: Record<string, number> = { RED: HUE.red, BLUE: 0x2f4b6e };
const SIDE = 32;

// ------------------------------------------------------------------ the screen
/** the pins: how far apart they are, how long, and where their faces are at rest */
const P = 6;
const PIN = 60;
const FACE = 38;
/** the upper left corner of the image */
const X0 = -147;
const Y0 = 87;
/** from the image to the outside of the frame, on the sides with a ruler and on the others */
const RULED = 28;
const PLAIN = 9;
const FRAME = SIDE * P + RULED + PLAIN;
/** how far the pins come out for a rectangle, and for the rim and the middle of an ellipse */
const FLAT = 17;
const RIM = 9;
const DOME = 25;
/** height of the ridge that follows the jaws, and of the bump under the pointer */
const RIDGE = 4;
const BUMP = 5;
/** the screw of the arm, how high the arm is, and the row it waits at */
const SCREW = { x: 62, z: 62 };
const ARM = FACE + DOME + BUMP + 2;
const PARK = -0.4;

// ------------------------------------------------------------------ the chain
/**
 * The hinges of the chain are one tile apart, and so are the corners of the six-sided drums it
 * runs over: three tiles make a half turn. With RUN tiles between the drums, in front and behind,
 * the program fits on the chain exactly twice, and its end meets its beginning.
 */
const T = 17;
const RUN = PROGRAM.length - 3;
const TILES = 2 * PROGRAM.length;
/** the middle of the chain across, the axles of the drums, and the front of a tile that hangs straight */
const XT = 117;
const AXLE = 25;
const FRONT = AXLE + T + 2.2;
/** the place of the head, in tiles from the lowest one in front */
const HEAD = 3;
/** The hinge that is u tiles from the lowest one in front: how far up it is, and how far around. */
const up = (u: number) => (u < RUN ? u - RUN / 2 : u < RUN + 3 ? RUN / 2 : u < 2 * RUN + 3 ? 1.5 * RUN + 3 - u : -RUN / 2);
const around = (u: number) => (u < RUN ? 0 : u < RUN + 3 ? u - RUN : u < 2 * RUN + 3 ? 3 : u - 2 * RUN) * (Math.PI / 3);
const hingeY = (u: number) => (up(u) + Math.sin(around(u))) * T;
const hingeZ = (u: number) => AXLE + Math.cos(around(u)) * T;

// ------------------------------------------------------------------ time, in seconds
/** the chain brings a tile. It is read a little before it comes to rest, and the next one sets off then */
const BRING = 1.05;
const READ = 0.25;
const NEXT = 0.1;
/** the arm goes down over a row of pins, or back up, and gets going and stops; and its way back to the top */
const ROW = 0.17;
const LIFT = 0.1;
const SOFT = 0.7;
const BACK = 2.3;
/** the token that sends it to the top: by then the picture has been complete for a while, for this long at least */
const WIPE = 3;
const SEEN = 0.8;
/** how fast the pins follow, per second */
const FOLLOW = 9;

interface Tile {
  word: string;
  print: Print;
  /** light on a dark or a colored tile */
  ink: 'dark' | 'light';
}

function build(k: Kit): Rig {
  const s = k.still;

  // ------------------------------------------------------------------ the screen
  s.slab(356, 236, 5, M.graphite, { r: 7, bevel: 1.2 });
  const cx = X0 - RULED + FRAME / 2;
  const cy = Y0 + RULED - FRAME / 2;
  const middle: V2 = [X0 + (SIDE * P) / 2, Y0 - (SIDE * P) / 2];
  s.prism(rrect(FRAME, FRAME, 4), 29, M.black, { at: [cx, cy, 5], bevel: 1.2, holes: [rrect(SIDE * P + 1.4, SIDE * P + 1.4, 0, middle[0] - cx, middle[1] - cy)] });
  // the plate the pins come through
  s.prism(rrect(SIDE * P, SIDE * P), 5, M.gray, { at: [...middle, FACE - 8], bevel: 0 });
  // a ruler on two sides, which counts pixels from the corner
  const ruler = RULED - 9;
  s.slab(FRAME - 4, ruler, 3, M.graphite, { at: [cx, Y0 + 7 + ruler / 2, 34], bevel: 0.6 });
  s.slab(ruler, FRAME - 5 - ruler, 3, M.graphite, { at: [X0 - 7 - ruler / 2, cy - (ruler + 1) / 2, 34], bevel: 0.6 });
  for (let i = 0; i <= SIDE; i += 4) {
    const long = i % 8 ? 2.6 : 4;
    s.prism(rrect(0.9, long), 0.4, M.white, { at: [X0 + i * P, Y0 + 7.6 + long / 2, 37], bevel: 0 });
    s.prism(rrect(long, 0.9), 0.4, M.white, { at: [X0 - 7.6 - long / 2, Y0 - i * P, 37], bevel: 0 });
    if (i % 8) continue;
    // (the last one keeps clear of the bearing of the screw)
    s.label(String(i), 10.5, { at: [X0 + i * P - (i === SIDE ? 5 : 0), Y0 + 16.3, 37], ink: 'light', align: 'center' });
    s.label(String(i), 10.5, { at: [X0 - 18.6, Y0 - i * P - 3.8, 37], ink: 'light', align: 'center' });
  }
  const pins = k.copies(SIDE * SIDE, (b) => void b.prism(rrect(P - 0.8, P - 0.8), PIN, { ...M.white, k: 0.35 }, { bevel: 0 }));
  for (let p = 0; p < SIDE * SIDE; p++) pins.at(p, X0 + ((p % SIDE) + 0.5) * P, Y0 - (Math.floor(p / SIDE) + 0.5) * P, FACE - PIN);
  // the pointers, two on each ruler, and the rods they slide on
  const pointers = k.copies(4, (b) => void b.prism([[0, 0.6], [4.2, 5.5], [4.2, 13], [-4.2, 13], [-4.2, 5.5]], 8, M.steelY, { bevel: 0.9 }));
  s.rod([X0 - 5, Y0 + 9.6, 41.5], [X0 + SIDE * P + 5, Y0 + 9.6, 41.5], 1.5, M.rod);
  s.rod([X0 - 9.6, Y0 + 5, 41.5], [X0 - 9.6, Y0 - SIDE * P - 5, 41.5], 1.5, M.rod);

  // ------------------------------------------------------------------ the arm
  const LEAD = 6 * P;
  const reach = { top: Y0 + 14, foot: Y0 - SIDE * P - 8 };
  s.rod([X0 + SIDE * P + 4.6, reach.top, 40], [X0 + SIDE * P + 4.6, reach.foot, 40], 2.6, M.rod);
  for (const y of [reach.top + 3, reach.foot - 1]) s.box(17, 7, SCREW.z + 2, M.black, { at: [SCREW.x - 1, y, 5 + (SCREW.z + 2) / 2], bevel: 1 });
  const screw = k.part(
    (b) => b.in({ rot: [Math.PI / 2, 0, 0] }, (q) => {
      for (const a of [0, Math.PI]) q.thread(3.4, LEAD, reach.top - reach.foot, M.steel, { rot: [0, 0, a], segs: 9, deep: 1.1 });
      q.cyl(4.6, 5, M.turned, { at: [0, 0, -11.5], segs: 16, bevel: 0.8 });
    }),
    { at: [SCREW.x, reach.top, SCREW.z] },
  );
  const arm = k.part((b) => {
    const edge = X0 - 3;
    b.prism(rrect(SCREW.x - 8 - edge, 9, 2, (SCREW.x - 8 + edge) / 2, 0), 7, M.graphite, { at: [0, 0, ARM], bevel: 1.1 });
    b.box(SCREW.x - 14 - edge, 1.6, 1.4, M.steel, { at: [(SCREW.x - 14 + edge) / 2, 0, ARM + 7.4], bevel: 0.4 });
    b.box(18, 20, 14, M.black, { at: [SCREW.x - 13, 0, ARM + 1], bevel: 1.4 });
    b.box(13, 14, 20, M.brass, { at: [SCREW.x + 0.5, 0, SCREW.z + 2], bevel: 1.2 });
    b.box(10, 18, 34, M.black, { at: [X0 + SIDE * P + 4.6, 0, 53], bevel: 1 });
    for (const y of [-6, 6]) b.cyl(1.9, 1.2, M.steel, { at: [SCREW.x - 13, y, ARM + 8], segs: 10, bevel: 0.4 });
  });

  // ------------------------------------------------------------------ the chain and the head
  for (const d of [-1, 1]) s.prism(slot(0, (-RUN / 2) * T, 0, (RUN / 2) * T, 40, 6), 3.5, M.steelY, { at: [XT + d * 40 - 1.75, 0, AXLE], rot: [0, Math.PI / 2, 0], bevel: 0.7, back: true });
  const drums = k.copies(2, (b) => {
    b.in({ rot: [0, Math.PI / 2, 0] }, (q) => {
      q.prism(circle(T - 1.6, 0, 0, 6), 72, M.black, { at: [0, 0, -36], bevel: 0 });
      q.cyl(4, 87, M.turned, { at: [0, 0, -44], segs: 12, bevel: 0.7, back: true });
    });
  });
  const tiles = k.copies(TILES, (b) => {
    b.prism(rrect(72, T - 1.8), 3.2, M.white, { at: [0, 0, -1], bevel: 0.7, crease: 100 });
    b.prism(rrect(75.5, 1.8), 1.8, { ...M.rod, p: 0 }, { at: [0, -T / 2, -0.9], bevel: 0 });
  });
  const inks = { dark: k.prints(TILES, 'dark'), light: k.prints(TILES, 'light') };

  motor(s, 22, 12, { at: [XT + 44, (-RUN / 2) * T, AXLE - 11], rot: [0, 0, Math.PI] });

  // the reading frame, screwed to the sides of the chain, with the sign in it
  const headY = (HEAD + 0.5 - RUN / 2) * T - 1;
  const front = FRONT + 1.2;
  s.prism(rrect(89, 27, 3, XT, headY), 8, M.black, { at: [0, 0, front], bevel: 1, holes: [rrect(74, T + 0.6, 1, XT, headY + 1.4)] });
  s.prism(rrect(89, 26, 3, XT, headY - 24.5), 16, M.black, { at: [0, 0, front], bevel: 1, holes: [rrect(64, 16.4, 1.5, XT, headY - 24.5)] });
  for (const d of [-1, 1]) for (const y of [headY + 1.4, headY - 24.5]) s.cyl(1.8, 1, M.steel, { at: [XT + d * 40.6, y, front + (y < headY ? 16 : 8)], segs: 10, bevel: 0.4 });
  const sign = new Flips(k, 1, { w: 61.5, h: 14.4, px: 12, time: 0.45 });
  sign.at(0, XT, headY - 24.5, front + 8.6).show(0, 'start').step(0, true);

  // ------------------------------------------------------------------ the state of it
  const program = [...PROGRAM];
  const number = (i: number) => Number(program[i]);

  /** how far out each pin is, its speed, the place it is pulled toward, and how far out it belongs */
  const out = new Float32Array(SIDE * SIDE);
  const speed = new Float32Array(SIDE * SIDE);
  const aim = new Float32Array(SIDE * SIDE);
  const want = new Float32Array(SIDE * SIDE);
  /** the color a pin belongs in, and the one it has; 0 is the white of an empty image */
  const color = new Int32Array(SIDE * SIDE);
  const has = new Int32Array(SIDE * SIDE);

  /** the pointers, in pixels: where the shape begins and ends across, and down */
  const left = new Spring(0);
  const right = new Spring(0);
  const top = new Spring(0);
  const bottom = new Spring(0);
  /** how far the ridges of the two calipers are up, and their height in each column and row */
  const ridgeX = new Spring(0);
  const ridgeY = new Spring(0);
  const inColumn = new Float32Array(SIDE);
  const inRow = new Float32Array(SIDE);
  const springs = [left, right, top, bottom, ridgeX, ridgeY];

  /**
   * the place of the chain, in tiles that have passed the head, and how many go by in a second;
   * where its move began, how fast it was then, and the token it brings
   */
  let tape = 0;
  let pace = 0;
  let from = 0;
  let carried = 0;
  let token = 0;
  /** seconds since the chain set off for this token, and whether the head has read it */
  let into = 0;
  let heard = false;
  /** the shape that is drawn (its place in the program, or 0), and for how long */
  let shape = 0;
  let since = 0;
  /** the row the arm is at, how fast it goes, and what these were when its move began; and for how long it has been going back up */
  let row = PARK;
  let going = 0;
  let start = PARK;
  let push = 0;
  let wiped = BACK;
  /** how long it takes for a shape: first up to its first row, if it is below that, and then down over it */
  let climb = 0;
  let pass = 0;

  // ------------------------------------------------------------------ reading
  function go(to: number): void {
    from = tape;
    carried = pace;
    token = to;
    into = 0;
    heard = false;
  }
  /** Sends the arm back up. */
  function wipe(): void {
    if (wiped < BACK || row === PARK) return;
    shape = wiped = ridgeX.to = ridgeY.to = 0;
    start = row;
    push = going;
  }

  /** What a token does once the head has read it. */
  function read(i: number): void {
    const field = i && i < LAST ? (i - 1) % FIELDS.length : -1;
    sign.show(0, FIELDS[field] ?? (i ? 'end' : 'start'));
    if (i === WIPE) wipe();
    if (i === RECT) left.to = right.to = top.to = bottom.to = 0;
    if (field === 2) left.to = right.to = number(i);
    if (field === 3) top.to = bottom.to = number(i);
    if (field === 4) right.to = left.to + number(i);
    if (field === 5) bottom.to = top.to + number(i);
    if (field === 2) ridgeX.to = 1;
    if (field === 3) ridgeY.to = 1;
    if (field < FIELDS.length - 1) return;
    shape = i - field;
    since = 0;
    start = row;
    push = going;
    const first = number(shape + 3) - 0.5;
    climb = row > first ? (row - first) * LIFT + SOFT : 0;
    pass = (first + number(shape + 5) + 1 - (climb ? first : row)) * ROW + SOFT;
  }

  /** Sends out the pins of the shape in this many of its rows. */
  function send(rows: number): void {
    const round = program[shape] === 'ELLIPSE';
    const w = number(shape + 4);
    const h = number(shape + 5);
    for (let r = 0; r < Math.min(h, Math.round(rows)); r++) {
      for (let c = 0; c < w; c++) {
        const dx = (c + 0.5) / (w / 2) - 1;
        const dy = (r + 0.5) / (h / 2) - 1;
        const inside = 1 - dx * dx - dy * dy;
        if (round && inside < 0) continue;
        const p = (number(shape + 3) + r) * SIDE + number(shape + 2) + c;
        want[p] = round ? RIM + (DOME - RIM) * Math.sqrt(inside) : FLAT;
        color[p] = COLORS[program[shape + 1]!]!;
      }
    }
  }

  /** What is left of a speed of 1, `q` (0 to 1) into a move that comes to rest where it is meant to. */
  const rest = (q: number): number => q * (1 - q) ** 3 * (1 + 3 * q);

  function advance(dt: number): void {
    into += dt;
    // (a longer way takes more time, but less for each tile)
    const travel = BRING * Math.sqrt(token - from) * (token - from > 1.5 ? 0.6 : 1);
    const q = travel ? clamp(into / travel) : 1;
    // it comes to rest at the token, whatever speed it had when it was sent there
    const now = mix(from, token, ramp(0, 1, q)) + carried * travel * rest(q);
    // (a paused page is drawn as well, and no time goes by in it)
    if (dt) pace = (now - tape) / dt;
    tape = now;
    if (!heard && into > travel - READ) {
      heard = true;
      read(token % PROGRAM.length);
    }
    const was = row;
    if (shape) {
      since += dt;
      const first = number(shape + 3);
      const from = climb ? first - 0.5 : start;
      const down = since - climb;
      row = down < 0 ? mix(start, from, glide(since, climb, SOFT)) : mix(from, first + number(shape + 5) + 0.5, glide(down, pass, SOFT));
      // (a speed it still had is lost on the first of the two ways)
      const time = climb || pass;
      row += push * time * rest(clamp(since / time));
      // (the pins between the pointers go back in once, when the arm is past the shape)
      if (down > pass * 0.9 && down - dt <= pass * 0.9) ridgeX.to = ridgeY.to = 0;
      if (down > 0) send(row - first);
    } else if (wiped < BACK) {
      // the last image goes back in behind the arm on its way up
      wiped += dt;
      row = mix(start, PARK, glide(wiped, BACK, SOFT)) + push * BACK * rest(clamp(wiped / BACK));
      const from = Math.max(0, Math.ceil(row)) * SIDE;
      want.fill(0, from);
      color.fill(0, from);
    }
    if (dt) going = (row - was) / dt;
    // (the chain waits for the arm only if the next token needs it)
    const next = (token + 1) % PROGRAM.length;
    const busy = shape && since < climb + pass + (next === WIPE ? SEEN : 0) && (next === WIPE || (next && next % FIELDS.length === 0));
    if (heard && into > travel - NEXT && !busy) go(token + 1);
  }

  /** Reads the program to its end at once. */
  function finish(): void {
    go(Math.floor(tape / PROGRAM.length) * PROGRAM.length + LAST);
    want.fill(0);
    color.fill(0);
    for (let i = 0; i <= LAST; i++) {
      read(i);
      if (shape) send(SIDE);
    }
    start = row = number(shape + 3) + number(shape + 5) + 0.5;
    push = going = 0;
    since = 99;
    wiped = BACK;
    ridgeX.to = ridgeY.to = 0;
    for (const q of springs) q.set(q.to);
    tape = from = token;
    pace = 0;
    heard = true;
  }

  // ------------------------------------------------------------------ drawing it
  function write(i: number): Tile {
    const word = program[i % PROGRAM.length]!;
    const plain = Number(word) >= 0;
    tiles.tint(i, COLORS[word] ?? (plain ? HUE.white : HUE.ink));
    inks.dark.at(i, 0, 0, -900, 0);
    inks.light.at(i, 0, 0, -900, 0);
    return { word, print: k.print(word, 12, 600), ink: plain ? 'dark' : 'light' };
  }
  const chain = Array.from({ length: TILES }, (_, i) => write(i));

  /** 1 in the first and in the last column (or row) between two jaws, and less on the way there */
  const edge = (c: number, a: number, b: number) => Math.max(0, 1 - Math.abs(c - a), 1 - Math.abs(c - Math.max(a, b - 1)));

  function draw(f: Frame, all: boolean): void {
    for (const q of springs) q.step(f.dt);
    [left, right].forEach((q, i) => pointers.pose(i, X0 + q.x * P, Y0, 37.3, 0, 0, 0));
    [top, bottom].forEach((q, i) => pointers.pose(2 + i, X0, Y0 - q.x * P, 37.3, 0, 0, Math.PI / 2));
    arm.position.y = Y0 - row * P;
    screw.rotation.y = -screwTurn(row * P, LEAD);
    for (let c = 0; c < SIDE; c++) {
      inColumn[c] = RIDGE * ridgeX.x * edge(c, left.x, right.x);
      inRow[c] = RIDGE * ridgeY.x * edge(c, top.x, bottom.x);
    }

    const under = pointAt(f.pointer.x, f.pointer.y, FACE, f.eye);
    // (each pin does what a Spring does)
    const h = f.dt / 2;
    const near = 1 - Math.exp(-FOLLOW * h);
    for (let p = 0; p < SIDE * SIDE; p++) {
      const c = p % SIDE;
      const r = Math.floor(p / SIDE);
      // how far a pin is out that belongs to no shape: it changes its color only then
      let idle = all ? 0 : Math.max(inColumn[c]!, inRow[r]!);
      if (f.pointer.over && !all) idle += BUMP * Math.exp(-((X0 + (c + 0.5) * P - under.x) ** 2 + (Y0 - (r + 0.5) * P - under.y) ** 2) / 260);
      if (all || out[p]! < idle + 1) has[p] = color[p]!;
      const to = idle + (has[p] === color[p] ? want[p]! : 0);
      if (all) {
        out[p] = aim[p] = to;
        speed[p] = 0;
      } else {
        for (let q = 0; q < 2; q++) {
          aim[p]! += (to - aim[p]!) * near;
          speed[p]! += (FOLLOW * FOLLOW * (aim[p]! - out[p]!) - 2 * FOLLOW * speed[p]!) * h;
          out[p]! += speed[p]! * h;
        }
      }
      pins.lift(p, FACE - PIN + out[p]!);
      // (over less than what the lowest pins of a shape stand out by, so none turns pale under a quick pointer)
      pins.tint(p, has[p]!, has[p] ? clamp((out[p]! - idle) / (RIM - BUMP)) : 0);
    }

    for (let i = 0; i < TILES; i++) {
      const u = (((HEAD + tape - i) % TILES) + TILES) % TILES;
      const v = (u + 1) % TILES;
      // (a tile takes a new number while it is away from the front)
      if (u > RUN && chain[i]!.word !== program[i % PROGRAM.length]) chain[i] = write(i);
      const y = (hingeY(u) + hingeY(v)) / 2;
      const z = (hingeZ(u) + hingeZ(v)) / 2;
      const turn = Math.atan2(hingeZ(v) - hingeZ(u), hingeY(v) - hingeY(u));
      tiles.pose(i, XT, y, z, turn, 0, 0);
      inks[chain[i]!.ink].printFace(i, chain[i]!.print, 12, XT, y, z, turn, 2.5);
    }
    for (const d of [0, 1]) drums.pose(d, XT, (d - 0.5) * RUN * T, AXLE, -tape * (Math.PI / 3), 0, 0);
    sign.step(f.dt, all);
    k.say(
      f.calm
        ? 'The program has run to its end, and the picture is complete.'
        : shape > FIELDS.length && since > climb + 0.4
          ? 'A later shape covers an earlier one. This one completes the picture.'
          : shape
            ? 'A color, a place and a size make one shape, and the arm draws it.'
            : 'The program is a row of words and numbers, read one at a time.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: XT, y: 28, z: FRONT, w: 80, h: 150, name: 'Program', plain: 'One word or number on each tile. Together they describe the picture.', exact: `${PROGRAM.length} tokens: kind, color, x, y, width, height` });
  k.tell({ x: XT, y: headY - 12, z: front + 16, w: 90, h: 54, name: 'Reader', plain: 'It reads the tile behind it, and its sign says what the tile stands for.', exact: 'a parser with a fixed order of fields' });
  k.tell({ x: middle[0], y: middle[1], z: FACE, w: SIDE * P, h: SIDE * P, name: 'Picture', plain: 'One pin for each pixel. A click moves the rectangle and runs the program again.', exact: '32 x 32 pixels, origin in the upper left corner' });
  k.tell({ x: middle[0], y: Y0 + 12, z: 40, w: SIDE * P, h: 22, name: 'Pointers', plain: 'They show where the shape begins and how far it reaches.', exact: 'from x to x + width, in pixels; the same for y' });
  k.tell({ x: SCREW.x, y: 0, z: SCREW.z, w: 16, h: 200, name: 'Screw', plain: 'With every turn, the arm on it moves down by six rows of pins.', exact: 'two threads side by side: one turn = six of 32 rows' });

  // (the program has been read as far as the width of the ellipse, and the rectangle is there)
  for (let i = 0; i < 12; i++) {
    read(i);
    if (shape) send(SIDE);
  }
  for (const q of springs) q.set(q.to);
  start = row = number(RECT + 3) + number(RECT + 5) + 0.5;
  since = 99;
  tape = 11;
  go(12);

  let first = true;
  let settled = false;
  let eye: Eye = { x: 0, y: 0, z: 1000 };
  return {
    update(f) {
      eye = f.eye;
      if (f.calm) {
        if (settled) return false;
        settled = true;
        finish();
        draw(f, true);
        return false;
      }
      settled = false;
      advance(f.dt);
      draw(f, first);
      first = false;
      return true;
    },
    press(x, y) {
      const under = pointAt(x, y, FACE, eye);
      const c = (under.x - X0) / P;
      const r = (Y0 - under.y) / P;
      if (c >= 0 && c < SIDE && r >= 0 && r < SIDE) {
        // the rectangle goes there with its middle, as far as the image has room for it
        const w = number(RECT + 4);
        const h = number(RECT + 5);
        program[RECT + 2] = String(clamp(Math.round(c - w / 2), 0, SIDE - w));
        program[RECT + 3] = String(clamp(Math.round(r - h / 2), 0, SIDE - h));
      }
      wipe();
      go((Math.floor(tape / PROGRAM.length) + 1) * PROGRAM.length);
      settled = false;
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 2, reach: [162, 60], build } satisfies RigModule;
