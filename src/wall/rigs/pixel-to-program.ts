/**
 * pixel-to-program: a program is read one token at a time, and draws its picture in pins.
 *
 * The program is written on a chain of tiles that runs up through a reading head. The head comes
 * down on each tile, and the sign in it says what the token stands for. The numbers of a shape set
 * two calipers on the rulers of the screen: where the shape begins, and how far it reaches. A low
 * ridge in the pins follows the jaws. Once an instruction is complete, the pins of the shape come
 * forward in its color, row by row and in each row from the left. There is one pin for each pixel
 * of the 32 by 32 image.
 *
 * The program and the rules are the project's (its scene.py): a shape has a kind, a color, x, y,
 * width and height, in pixels from the upper left corner; a pixel belongs to an ellipse when its
 * middle does; a later shape covers an earlier one. A click on the screen moves the rectangle
 * there: its x and y change on the tiles, and the program is read again.
 */
import { circle, rrect, slot, type V2 } from '../build';
import type { Print } from '../labels';
import { clamp, type Eye, type Frame, type Kit, mix, pointAt, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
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
const FLAT = 28;
const RIM = 10;
const DOME = 52;
/** height of the ridge that follows the jaws, and of the bump under the pointer */
const RIDGE = 4.5;
const BUMP = 8;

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
/**
 * The beat: the chain brings a tile, the head sets off a little before it is there, has read it a
 * little after, and is on its way up when the chain brings the next one.
 */
const BRING = 0.44;
const EARLY = 0.22;
const TOUCH = 0.12;
const NEXT = 0.24;
/** from the last number of a shape to its first row, from row to row, and until the next tile */
const AFTER = 0.3;
const ROW = 0.07;
const SETTLE = 0.3;
/** a pin sets off this much of a row later than the one to its left */
const LAG = 0.2;
/** from row to row as the image goes back */
const BACK = 0.03;
/** before the first token, and at the end */
const REST = 0.6;
const HOLD = 2.9;
/** how fast the pins follow, per second */
const FOLLOW = 10;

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
    const long = i % 8 ? 3 : 5;
    s.prism(rrect(0.9, long), 0.4, M.white, { at: [X0 + i * P, Y0 + 7.6 + long / 2, 37], bevel: 0 });
    s.prism(rrect(long, 0.9), 0.4, M.white, { at: [X0 - 7.6 - long / 2, Y0 - i * P, 37], bevel: 0 });
    if (i % 8) continue;
    s.label(String(i), 10, { at: [X0 + i * P, Y0 + 16.5, 37], ink: 'light', align: 'center' });
    s.label(String(i), 10, { at: [X0 - 19.6, Y0 - i * P - 3.6, 37], ink: 'light', align: 'center' });
  }
  // (less lacquer than white enamel has, so that a painted pin keeps its color in the light)
  const pins = k.copies(SIDE * SIDE, (b) => void b.prism(rrect(P - 0.8, P - 0.8), PIN, { ...M.white, k: 0.35 }, { bevel: 0.7, crease: 100 }));
  for (let p = 0; p < SIDE * SIDE; p++) pins.at(p, X0 + ((p % SIDE) + 0.5) * P, Y0 - (Math.floor(p / SIDE) + 0.5) * P, FACE - PIN);
  // the jaws of the calipers: a measuring edge at x = 0, the image below it, the jaw to one side
  const jaws = (side: number) => k.copies(2, (b) => void b.prism([[0, 1], [0, 13.5], [side * 9, 13.5], [side * 9, 7], [side * 2, 1]], 8, M.steelY, { bevel: 0.9 }));
  const before = jaws(-1);
  const after = jaws(1);

  // ------------------------------------------------------------------ the chain and the head
  for (const d of [-1, 1]) s.prism(slot(0, (-RUN / 2) * T, 0, (RUN / 2) * T, 40, 6), 3.5, M.steelY, { at: [XT + d * 40 - 1.75, 0, AXLE], rot: [0, Math.PI / 2, 0], bevel: 0.7, back: true });
  const drums = k.copies(2, (b) => {
    b.in({ rot: [0, Math.PI / 2, 0] }, (q) => {
      q.prism(circle(T - 1.6, 0, 0, 6), 72, M.black, { at: [0, 0, -36], bevel: 0 });
      q.cyl(4, 88, M.turned, { at: [0, 0, -44], segs: 12, bevel: 0.7, back: true });
    });
  });
  const tiles = k.copies(TILES, (b) => {
    b.prism(rrect(72, T - 1.8), 3.2, M.white, { at: [0, 0, -1], bevel: 0.7, crease: 100 });
    b.prism(rrect(75.5, 1.8), 1.8, { ...M.rod, p: 0 }, { at: [0, -T / 2, -0.9], bevel: 0 });
  });
  const inks = { dark: k.prints(TILES, 'dark'), light: k.prints(TILES, 'light') };

  // the head slides on two posts, and carries the sign
  const headY = (HEAD + 0.5 - RUN / 2) * T - 1;
  for (const d of [-1, 1]) s.rod([XT + d * 46, headY, 5], [XT + d * 46, headY, FRONT + 18], 2.4, M.rod);
  const head = k.part((b) => {
    b.prism(rrect(102, 27, 3), 9, M.black, { bevel: 1, holes: [rrect(74, T + 0.6, 1, 0, 1.4)] });
    b.prism(rrect(102, 26, 3), 18, M.black, { at: [0, -24.5, 0], bevel: 1, holes: [rrect(64, 16.4, 1.5)] });
  });
  const sign = new Flips(k, 1, { w: 61.5, h: 14.4, px: 12 }, head);
  sign.at(0, 0, -24.5, 9.8).show(0, 'start').step(0, true);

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

  /** the jaws, in pixels: where the shape begins and ends across, and down */
  const left = new Spring(0);
  const right = new Spring(0);
  const top = new Spring(0);
  const bottom = new Spring(0);
  /** how far the ridges of the two calipers are up, and their height in each column and row */
  const ridgeX = new Spring(0);
  const ridgeY = new Spring(0);
  const inColumn = new Float32Array(SIDE);
  const inRow = new Float32Array(SIDE);
  /** how far the head is off the tiles */
  const lift = new Spring(2.5, 2.5, 150);
  const springs = [left, right, top, bottom, ridgeX, ridgeY, lift];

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
  let into = -REST;
  let heard = false;
  /** the shape that comes out (its place in the program, or 0), for how long, and its rows so far */
  let shape = 0;
  let since = 0;
  let sent = 0;
  /** rows of the last image that have gone back, and for how long they have been going */
  let cleared = SIDE;
  let wiped = 0;

  // ------------------------------------------------------------------ reading
  function go(to: number): void {
    from = tape;
    carried = pace;
    token = to;
    into = 0;
    heard = false;
    if (token % PROGRAM.length) return;
    shape = cleared = wiped = ridgeX.to = ridgeY.to = 0;
  }

  /** What a token does once the head has read it. */
  function read(i: number): void {
    const field = i && i < LAST ? (i - 1) % FIELDS.length : -1;
    sign.show(0, FIELDS[field] ?? (i ? 'end' : 'start'));
    if (!i) left.to = right.to = top.to = bottom.to = 0;
    if (field === 0) {
      right.to = left.to;
      bottom.to = top.to;
    }
    if (field === 2) left.to = right.to = number(i);
    if (field === 3) top.to = bottom.to = number(i);
    if (field === 4) right.to = left.to + number(i);
    if (field === 5) bottom.to = top.to + number(i);
    if (field === 2) ridgeX.to = 1;
    if (field === 3) ridgeY.to = 1;
    if (field < FIELDS.length - 1) return;
    shape = i - field;
    since = sent = 0;
  }

  /** Sends out the pins of the shape whose turn has come after this many rows. */
  function send(rows: number): void {
    const round = program[shape] === 'ELLIPSE';
    const w = number(shape + 4);
    const h = number(shape + 5);
    if (sent >= h + w * LAG) return;
    sent = rows;
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w && r + c * LAG < rows; c++) {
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

  /** Seconds until the next token. A complete shape comes out first, and a finished image is held. */
  function stay(i: number): number {
    if (i === LAST) return HOLD;
    return i && i % FIELDS.length === 0 ? AFTER + (number(i) + number(i - 1) * LAG) * ROW + SETTLE : NEXT;
  }

  function advance(dt: number): void {
    into += dt;
    const i = token % PROGRAM.length;
    // (a longer way takes more time, but less for each tile)
    const travel = BRING * Math.sqrt(token - from);
    const q = travel ? clamp(into / travel) : 1;
    // it comes to rest at the token, whatever speed it had when it was sent there
    const now = mix(from, token, ramp(0, 1, q)) + carried * travel * q * (1 - q) ** 3 * (1 + 3 * q);
    // (a paused page is drawn as well, and no time goes by in it)
    if (dt) pace = (now - tape) / dt;
    tape = now;
    const there = into - travel;
    lift.to = there > -EARLY && there < TOUCH + 0.04 ? 0 : 2.5;
    if (!heard && there > TOUCH) {
      heard = true;
      read(i);
    }
    // the last image goes back from the top down
    wiped += dt;
    for (; cleared < Math.min(SIDE, wiped / BACK); cleared++) for (const a of [want, color]) a.fill(0, cleared * SIDE, (cleared + 1) * SIDE);
    if (shape) {
      since += dt;
      if (since > AFTER) ridgeX.to = ridgeY.to = 0;
      send((since - AFTER) / ROW);
    }
    if (heard && there > TOUCH + stay(i)) go(token + 1);
  }

  /** Reads the program to its end at once. */
  function finish(): void {
    go(Math.floor(tape / PROGRAM.length) * PROGRAM.length + LAST);
    want.fill(0);
    color.fill(0);
    for (let i = 0; i <= LAST; i++) {
      read(i);
      if (shape) send(Infinity);
    }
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
    before.pose(0, X0 + left.x * P, Y0, 37.3, 0, 0, 0);
    after.pose(0, X0 + right.x * P, Y0, 37.3, 0, 0, 0);
    after.pose(1, X0, Y0 - top.x * P, 37.3, 0, 0, Math.PI / 2);
    before.pose(1, X0, Y0 - bottom.x * P, 37.3, 0, 0, Math.PI / 2);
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
      // a pin changes its color only while it is in the plate
      if (all || out[p]! < 1) has[p] = color[p]!;
      let to = has[p] === color[p] ? want[p]! : 0;
      if (all) {
        out[p] = aim[p] = to;
        speed[p] = 0;
      } else {
        to += Math.max(inColumn[c]!, inRow[r]!);
        if (f.pointer.over) to += BUMP * Math.exp(-((X0 + (c + 0.5) * P - under.x) ** 2 + (Y0 - (r + 0.5) * P - under.y) ** 2) / 260);
        for (let q = 0; q < 2; q++) {
          aim[p]! += (to - aim[p]!) * near;
          speed[p]! += (FOLLOW * FOLLOW * (aim[p]! - out[p]!) - 2 * FOLLOW * speed[p]!) * h;
          out[p]! += speed[p]! * h;
        }
      }
      pins.lift(p, FACE - PIN + out[p]!);
      pins.tint(p, has[p]!, has[p] ? clamp(out[p]! / 7) : 0);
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
    head.position.set(XT, headY, FRONT + 1.3 + lift.x);
    sign.step(f.dt, all);
  }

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
      draw(f, false);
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
      go((Math.floor(tape / PROGRAM.length) + 1) * PROGRAM.length);
      settled = false;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
