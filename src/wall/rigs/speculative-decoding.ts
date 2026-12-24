/**
 * Speculative decoding: how one token is drawn.
 *
 * Every token has a white column as high as p, its probability under the target model, and round
 * it a steel frame as high as q, its probability under the draft model. A ball is taken to a token
 * drawn from q, at a random height below the top of its frame, and tipped toward the column. If
 * there is white behind it, it stays there and the draft is accepted: the chance of that is
 * min(1, p/q). Where the frame is higher than the column, it goes through and rolls out at the back.
 * Then the parts of the columns that stand above their frames are lifted off, in red, and a new ball
 * is drawn from those.
 *
 * Each finished draw is laid into the groove of its column. The grooves fill evenly, although the
 * drafts come from q: what comes out follows p. The numbers for p and q are an example, and the
 * draws are the algorithm itself, run with a fixed seed. A tap inside a frame makes the next draft
 * at that very height.
 *
 * What drives what: a motor on top of each side screw turns it, and the two nuts take the beam up
 * and down between them. The screw along the beam takes the carriage from side to side, and a small
 * servo on that tips the cup with the ball.
 */
import { rrect, type V2, type V3 } from '../build';
import { LYING } from '../machine';
import { screwTurn } from '../mechanics';
import { clamp, dice, ease, mix, pointAt, ramp, SIZE, type Eye, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M, type Surf } from '../surf';

const TOKENS = [
  { name: 'text', p: 0.32, q: 0.2 },
  { name: 'file', p: 0.24, q: 0.34 },
  { name: 'page', p: 0.14, q: 0.24 },
  { name: 'data', p: 0.18, q: 0.1 },
  { name: 'code', p: 0.12, q: 0.12 },
] as const;

/** the size of a ball: one for every finished draw */
const BALL = 10.5;
/** after this many draws the grooves would be full, on average */
const FULL = 43;
/** so this many px stand for a probability of 1 */
const SCALE = BALL * FULL;
/** draws made before the page opens */
const BEFORE = 26;
/**
 * With this seed the last of those is a draft that was rejected, and in the next 60 draws the beam
 * is never in front of the two signs while a ball leans against a column.
 */
const SEED = 6385327;

// ---------------------------------------------------------------------------------------
// The algorithm
// ---------------------------------------------------------------------------------------

interface Draw {
  /** the token drawn from q, and the height of the ball: anywhere from 0 to q */
  draft: number;
  height: number;
  accepted: boolean;
  /** the token that comes out. If the draft was rejected: and where in what is left it was drawn */
  token: number;
  second: number;
}

const drafts = TOKENS.map((t) => t.q);
/** what is left of p once q has been taken off */
const left = TOKENS.map((t) => Math.max(t.p - t.q, 0));

/** The index that `u`, from 0 to 1, falls on when each has a share of the line as long as its weight. */
function pick(weights: readonly number[], u: number): number {
  let rest = u * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length; i++) {
    if (rest < weights[i]!) return i;
    rest -= weights[i]!;
  }
  return weights.length - 1;
}

function draw(roll: () => number, wish?: Pick<Draw, 'draft' | 'height'> | null): Draw {
  const draft = wish?.draft ?? pick(drafts, roll());
  const height = wish?.height ?? roll() * TOKENS[draft]!.q;
  if (height < TOKENS[draft]!.p) return { draft, height, accepted: true, token: draft, second: height };
  const token = pick(left, roll());
  return { draft, height, accepted: false, token, second: TOKENS[token]!.q + roll() * left[token]! };
}

// ---------------------------------------------------------------------------------------
// Where things are
// ---------------------------------------------------------------------------------------

const FOOT = -88;
const columnX = (i: number): number => (i - 2) * 66 - 6;
const tall = (share: number): number => FOOT + share * SCALE;

/** Half the width of a column, and z of its face. The groove for the tally is right of its middle. */
const HALF = 18;
const FACE = 42;
const GROOVE = { x: 9.6, half: 6.1, z: FACE - BALL / 2 - 0.6 };
/** z of the back of a groove */
const DEEP = GROOVE.z - BALL / 2 - 0.4;
/** where the ball meets a column: the middle of the white left of the groove */
const LANE = -7.2;
/** the top bar of a frame */
const BAR = 4;
/** how far the parts left over are lifted */
const LIFT = 9;

/** z of the beam that carries the ball, how far above it the ball sits, and how far it has to turn for the ball to touch a column */
const BEAM = 53;
const SEAT = 9;
const TOUCH = Math.asin((BEAM - FACE - BALL / 2) / SEAT);
/** tipped this far it lets go of the ball, which has come down by `dip` and in to `z` by then */
const OVER = 1.05;
const MOUTH = { dip: SEAT * (1 - Math.cos(OVER)), z: BEAM - SEAT * Math.sin(OVER) };
/** where the ball gets onto the beam: under the end of the rail */
const HOME = { x: 138, y: 83.5 };
const STOCK = 27;
const railY = (x: number): number => HOME.y + 17.5 + (HOME.x - x) * 0.04;

/** the strip under the grooves has notches: how far it slides to let the balls out */
const SHIFT = 15;
const NAME_Y = FOOT - 16;
const NAME_Z = 46;
/** the two signs */
const SIGN_Y = 13;
const SIGN = { w: 68, h: 21, x: [57, 128] } as const;

/** frames, strip: ground steel, darker than the white columns under any light */
const GROUND: Surf = { ...M.steelY, c: HUE.gray, r: 0.34 };
/** (the back of a groove stays dark when its block is painted) */
const DARK: Surf = { ...M.black, p: 0 };
/** turned so that an outline is seen from above, with its y pointing into the page */
const UPRIGHT: V3 = [-Math.PI / 2, 0, 0];

/** The screws: made in pieces that fit onto each other, each a whole number of turns long. Two threads run round each. */
const SCREW = { r: 3.1, lead: 112 / 3, long: 112 };
/** the screw along the beam lies this far below its rod */
const BELOW = 8.4;

/** Seconds: the first look, and the rest at the end. */
const OPEN = 0.8;
const REST = 2.4;
/** Every move takes this long, or longer if it goes far: then it has this speed on average, in px per second. */
const MOVE = 0.55;
const SPEED = 165;
/** The balls on the rail roll on one after the other: from one to the next, and until the last one is there. */
const NEXT = 0.03;
const ROLL = MOVE + (STOCK - 1) * NEXT;
/** How fast the balls sink when the tally starts again, and how much later each groove is than the one before it. */
const SINK = 80;
const LAG = 0.06;
/** behind the names they turn to the back, round a bend of this radius, and go on until they are behind the wall */
const BEND = 8;
const BEHIND = -30;
/** a line under the instrument stands for this many seconds at the least */
const STAND = 2.3;

function build(k: Kit): Rig {
  // ------------------------------------------------------------------ what never moves
  const s = k.still;
  // the plate has a window behind every gap between a column and the top of its frame
  const gaps = TOKENS.flatMap(({ p, q }, i) => (q > p ? [{ x: columnX(i), y: (tall(p) + tall(q) - BAR) / 2, h: (q - p) * SCALE - BAR }] : []));
  plate(s, 0, 0, 352, 236, { t: 6, screws: false, holes: gaps.map((g) => rrect(HALF * 2 - 1, g.h, 1, g.x, g.y)) });
  for (const g of gaps) s.box(HALF * 2 + 4, g.h + 4, 1, M.rubber, { at: [g.x, g.y, 1], bevel: 0 });

  // seen from above: a column with its groove, and the frame round it
  const from = GROOVE.x - GROOVE.half;
  const to = GROOVE.x + GROOVE.half;
  const column: V2[] = [[-HALF, -6], [HALF, -6], [HALF, -FACE], [to, -FACE], [to, -DEEP], [from, -DEEP], [from, -FACE], [-HALF, -FACE]];
  const inner = HALF + 0.6;
  const outer = HALF + 4.4;
  TOKENS.forEach(({ p, q }, i) => {
    const x = columnX(i);
    // up to where the frame crosses it (what stands above that is a block of its own)
    const h = Math.min(p * SCALE, q * SCALE - BAR);
    s.prism(column, h, M.white, { at: [x, FOOT, 0], rot: UPRIGHT, bevel: 1.2 });
    const top = q * SCALE;
    const bar = top - BAR;
    s.box(GROOVE.half * 2, h - 0.6, 1, DARK, { at: [x + GROOVE.x, FOOT + h / 2, DEEP], bevel: 0 });
    s.box(GROOVE.half * 2, BAR, 1, DARK, { at: [x + GROOVE.x, FOOT + bar + BAR / 2, DEEP], bevel: 0 });
    const arch: V2[] = [[-outer, 0], [-outer, top], [outer, top], [outer, 0], [inner, 0], [inner, bar], [-inner, bar], [-inner, 0]];
    s.prism(arch, DEEP - 6, GROUND, { at: [x, FOOT, 6], bevel: 0 });
    // (its bar is open where the balls sink)
    s.prism([[-outer, 0], [-outer, top], [from, top], [from, bar], [-inner, bar], [-inner, 0]], FACE - DEEP, GROUND, { at: [x, FOOT, DEEP], bevel: 0 });
    s.prism([[to, bar], [to, top], [outer, top], [outer, 0], [inner, 0], [inner, bar]], FACE - DEEP, GROUND, { at: [x, FOOT, DEEP], bevel: 0 });
    s.prism(arch, 4, GROUND, { at: [x, FOOT, FACE], bevel: 0.8 });
  });
  // (balls that leave the grooves sink between this foot and the names)
  s.box(330, 26, DEEP - 6, M.black, { at: [-6, FOOT - 13, (DEEP + 6) / 2], bevel: 0.8 });
  for (const d of [-1, 1]) s.box(9, 11, FACE - 4, M.black, { at: [d * 157 - 6, FOOT - 4, 6 + (FACE - 4) / 2], bevel: 1 });

  // a motor on top of each side screw, a bearing at its foot, and the rail with the balls
  for (const d of [-1, 1]) {
    for (let i = 0; i < 4; i++) s.box(i % 2 ? 11.4 : 13, 2.6, i % 2 ? 13 : 15, i ? M.black : M.gray, { at: [d * 169, 105.4 + i * 3.2, BEAM], bevel: 0.6 });
    s.box(10, 12, BEAM - 12, M.black, { at: [d * 169, 110.4, 6 + (BEAM - 12) / 2], bevel: 0.8 });
    s.box(13, 5, BEAM + 1, M.black, { at: [d * 169, -115.5, 6 + (BEAM + 1) / 2], bevel: 1 });
    s.cyl(4.6, 1.6, M.brass, { at: [d * 169, -113, BEAM], rot: UPRIGHT, segs: 14, bevel: 0.4 });
  }
  const railL = -148;
  for (const d of [-1, 1]) s.rod([railL, railY(railL) - 5, BEAM + d * 3.6], [HOME.x - 6, railY(HOME.x - 6) - 5, BEAM + d * 3.6], 1.1, M.rod, { segs: 8 });
  // (its box is as wide as it has to be to hide a new ball)
  s.box(21, 18, BEAM + 3, M.black, { at: [railL - 2.5, railY(railL) - 1, 6 + (BEAM + 3) / 2], bevel: 1.4 });
  for (const d of [-1, 1]) s.box(3, 16, 15, M.black, { at: [HOME.x + d * 7.6, railY(HOME.x), BEAM], bevel: 0.7 });
  s.box(18.2, 16, BEAM - 13, M.black, { at: [HOME.x, railY(HOME.x), 6 + (BEAM - 13) / 2], bevel: 0.7 });

  // what the columns and the frames stand for
  const infoX = 98;
  s.box(9, 9, 6, M.white, { at: [infoX - 65, 54, 9], bevel: 0.8 });
  s.label('large model (p)', 12.5, { at: [infoX - 54, 50, 6], ink: 'light' });
  s.prism([[-5, -5], [-5, 5], [5, 5], [5, -5], [3, -5], [3, 3], [-3, 3], [-3, -5]], 6, GROUND, { at: [infoX - 65, 37, 6], bevel: 0.5 });
  s.label('small model (q)', 12.5, { at: [infoX - 54, 33, 6], ink: 'light' });
  TOKENS.forEach(({ name }, i) => {
    s.box(57, 17, 5, M.white, { at: [columnX(i), NAME_Y, NAME_Z - 2.5], bevel: 1.4 });
    s.label(name, 13, { at: [columnX(i), NAME_Y - 4.4, NAME_Z], align: 'center', weight: 650 });
  });

  // ------------------------------------------------------------------ what moves
  const bars = new Flips(k, 2, { w: SIGN.w, h: SIGN.h, px: 13 });
  SIGN.x.forEach((x, i) => bars.at(i, x, SIGN_Y, 18));
  const chance = TOKENS.map(({ p, q }) => Math.min(1, p / q));
  const odds = chance.map((c) => `keep ${Math.round(c * 100)}%`);

  /** the parts of the columns that stand above their frames, on two pins each. 1: lifted off, and red */
  const blocks = k.part((b) =>
    TOKENS.forEach(({ p, q }, i) => {
      if (p <= q) return;
      b.in({ at: [columnX(i), tall(q) + 0.4, 0] }, (b) => {
        const h = (p - q) * SCALE - 0.4;
        b.prism(column, h, M.white, { rot: UPRIGHT, bevel: 1.2, back: true });
        b.box(GROOVE.half * 2, h - 0.6, 1, DARK, { at: [GROOVE.x, h / 2, DEEP], bevel: 0 });
        for (const x of [-11, 0]) b.cyl(1.6, LIFT + 6, { ...M.rod, p: 0 }, { at: [x, 1, FACE - 9], rot: [Math.PI / 2, 0, 0], bevel: 0, segs: 10 });
      });
    }),
  );
  let lifted = 0;

  // two screws at the sides, of two pieces each, and one of three along the beam
  const screws = k.copies(7, (b) => {
    b.cyl(SCREW.r - 1, SCREW.long, M.steel, { segs: 8, bevel: 0 });
    for (const phase of [0, Math.PI]) b.helix(SCREW.r - 0.9, 1, SCREW.long, SCREW.long / SCREW.lead, M.rod, { step: 9, radial: 4, phase });
  });
  /** the beam: a rod between two blocks, each with a nut on its screw. The one on the right has the motor of the third screw */
  const beam = k.part((b) => {
    b.rod([-163, 0, 0], [163, 0, 0], 1.3, M.rod, { segs: 10 });
    for (const d of [-1, 1]) {
      b.box(11, 19, 8, M.black, { at: [d * 169, -4, -1.5], bevel: 1.1 });
      b.cyl(5, 21, M.brass, { at: [d * 169, -14.5, 0], rot: UPRIGHT, segs: 14, bevel: 0.7 });
    }
  });
  /** the carriage: a nut on the screw, two cheeks that reach up to the rod, and the servo */
  const carriage = k.part((b) => {
    b.cyl(5, 21, M.brass, { at: [-10.5, -BELOW, 0], rot: LYING, segs: 14, bevel: 0.7 });
    for (const d of [-1, 1]) b.box(2.6, 15, 9, M.black, { at: [d * 10.4, -3.4, 0], bevel: 0.7 });
    b.cyl(4.4, 4.6, M.gray, { at: [11.7, 0, 0], rot: LYING, segs: 14, bevel: 0.7 });
  });
  /** the cup, which turns on the rod */
  const cup = k.part((b) => {
    b.cyl(3.5, 17, M.steel, { at: [-8.5, 0, 0], rot: LYING, bevel: 0.6, segs: 14 });
    for (const d of [-1, 1]) b.box(2.4, 9, 8.5, M.steel, { at: [d * 7, 5.4, 0], bevel: 0.6 });
  });
  /** where the ball sits when the saddle is level, and how far that is tipped */
  const hand = { x: HOME.x, y: HOME.y, tip: 0 };

  /** The strip under the grooves. It slides to the right when the tally starts again. */
  const strip = k.part((b) => {
    const edge: V2[] = [[-168, -DEEP], [156, -DEEP], [156, -FACE]];
    for (let i = TOKENS.length - 1; i >= 0; i--) {
      const x = columnX(i) + GROOVE.x - SHIFT;
      edge.push([x + GROOVE.half, -FACE], [x + GROOVE.half, -DEEP - 2], [x - GROOVE.half, -DEEP - 2], [x - GROOVE.half, -FACE]);
    }
    b.prism([...edge, [-168, -FACE]], 4.4, GROUND, { at: [0, FOOT - 4.8, 0], rot: UPRIGHT, bevel: 0.6 });
  });

  const balls = k.copies(STOCK + FULL + 1, (b) => void b.ball(BALL / 2, M.chrome, { segs: 12 }));
  /** which balls are on the rail, from its end back, in the grooves, the newest last, and put away */
  const rail: number[] = [];
  const kept: number[] = [];
  const spare: number[] = [];
  for (let i = balls.max - 1; i >= 0; i--) (i < STOCK ? rail : spare).push(i);
  /** seconds since the balls on the rail began to roll on */
  let rolled = ROLL;
  /** how many balls each groove holds once everything planned so far is done */
  const tally = TOKENS.map(() => 0);
  const room = TOKENS.map(({ p }) => Math.floor(p * FULL));
  /** the groove each ball lies in, and at which height */
  const groove = new Uint8Array(balls.max);
  const lies = new Float32Array(balls.max);
  /** The ball in play (-1: none). `off` is how much it is at x, y, z, and not in the saddle, 0 to 1. */
  const ball = { i: -1, red: 0, off: 0, x: 0, y: 0, z: 0 };
  /** how red the newest ball in a groove still is */
  let red = 0;
  /** The height of the next ball in a groove, which counts from now on. */
  const stack = (token: number): number => FOOT + (tally[token]!++ + 0.5) * BALL;

  /** A draw is finished: its ball stays in the groove. */
  function keep(i: number, token: number, y: number, isRed: boolean): void {
    kept.push(i);
    groove[i] = token;
    lies[i] = y;
    red = isRed ? 1 : 0;
    balls.at(i, columnX(token) + GROOVE.x, y, GROOVE.z);
  }
  function putAway(i: number): void {
    spare.push(i);
    balls.at(i, 0, 0, -900, 0).tint(i, HUE.red, 0);
  }
  function takeOut(): number {
    const i = spare.pop()!;
    // (those after the last one ever used need not be drawn)
    balls.shown = Math.max(balls.shown, i + 1);
    return i;
  }

  // ------------------------------------------------------------------ the moves, each into the next
  interface Move {
    /** the second of the story at which it begins, and how many it takes */
    at: number;
    time: number;
    /** t: how much of its time has passed, 0 to 1 */
    run(t: number): void;
  }
  const plan: Move[] = [];
  /** seconds of the story so far, when all that is planned is done, and when the next draw begins */
  let clock = 0;
  let done = 0;
  let over = OPEN;
  let pace = 1;
  let hurry = false;
  /** Plan a move. Like all of these, it says when it will be over. */
  function move(at: number, time: number, run: Move['run']): number {
    plan.push({ at, time, run });
    return at + time;
  }
  const once = (at: number, run: () => void): void => void move(at, 0, run);

  /** where the saddle will be once everything planned so far is done */
  const end = { ...hand };
  /** The saddle goes along the beam (x), the beam goes up or down with it (y), or the saddle tips. */
  function go(at: number, what: 'x' | 'y' | 'tip', to: number, time = Math.max(MOVE, Math.abs(to - end[what]) / SPEED)): number {
    const from = end[what];
    end[what] = to;
    return move(at, time, (t) => (hand[what] = mix(from, to, ramp(0, 1, t))));
  }

  /** The next ball is let down from the rail onto the saddle, and the others roll on. */
  function load(at: number, isRed: boolean): number {
    once(at, () => {
      Object.assign(ball, { i: rail.shift()!, x: HOME.x, y: railY(HOME.x), z: BEAM });
      rail.push(takeOut());
      rolled = 0;
    });
    // (they follow when it is out of their way)
    move(at + 0.15, ROLL, (t) => (rolled = t * ROLL));
    return move(at, 0.6, (t) => {
      ball.off = ramp(1, 0, t);
      ball.red = isRed ? ramp(0, 1, t) : 0;
    });
  }
  /** Take the ball to a token, then to a height there. */
  function reach(at: number, token: number, up: number): number {
    const there = go(at, 'x', columnX(token) + LANE);
    return Math.max(there, go(mix(at, there, 0.6), 'y', FOOT + up));
  }
  /** Nothing stands behind it: the ball goes on, is set down on top of the column, and rolls out at the back. */
  function lose(at: number, token: number): number {
    const { x } = end;
    const top = tall(TOKENS[token]!.p) + BALL / 2;
    go(at + 0.2, 'y', top + 1 + MOUTH.dip);
    const tipped = go(at, 'tip', OVER, 0.75);
    const gone = move(tipped - 0.06, 1, (t) => {
      ball.off = 1;
      ball.x = x;
      ball.y = top + ramp(0.4, 0, t);
      ball.z = mix(MOUTH.z, -8, ramp(0, 1, t));
    });
    once(gone, () => {
      putAway(ball.i);
      ball.i = -1;
    });
    // (the beam gives way at once, or it would hide the ball)
    return tipped - 0.2;
  }
  /** Lay the ball into the groove of its column, on top of the others. */
  function lay(at: number, token: number, isRed: boolean): number {
    const x = columnX(token) + GROOVE.x;
    const y = stack(token);
    // where the top bar of the frame crosses the groove, the ball goes in above it, and sinks behind it
    const bar = tall(TOKENS[token]!.q);
    const sinks = y > bar - 11.3 && y < bar + 3.3;
    const mouth = (sinks ? bar + 3.3 : y) + 3;
    go(at, 'tip', 0);
    const there = Math.max(go(at + 0.25, 'x', x), go(at + 0.25, 'y', mouth + MOUTH.dip));
    const tipped = go(there - 0.12, 'tip', OVER);
    const time = MOVE + (sinks ? 0.3 : 0);
    const inside = move(tipped - 0.06, time, (t) => {
      ball.off = 1;
      ball.x = x;
      ball.y = mix(mouth, y, ramp(1 - MOVE / time, 1, t));
      ball.z = mix(MOUTH.z, GROOVE.z, ramp(0, MOVE / time, t));
    });
    once(inside, () => {
      keep(ball.i, token, y, isRed);
      ball.i = -1;
    });
    return tipped;
  }
  /** Back to the end of the rail, once the ball has left the saddle. */
  function back(at: number): number {
    go(at + 0.2, 'tip', 0);
    return Math.max(go(at + 0.45, 'y', HOME.y), go(at + 0.55, 'x', HOME.x));
  }
  /** A groove is full: the strip slides until its notches are under the balls, they sink, and the tally starts again. */
  function clear(at: number): number {
    const deep = Math.max(...tally) * BALL + FOOT - NAME_Y + BEND + GROOVE.z - BEHIND;
    const time = deep / SINK;
    tally.fill(0);
    move(at, 0.6, (t) => (strip.position.x = SHIFT * ramp(0, 1, t)));
    const late = LAG * (TOKENS.length - 1);
    const empty = move(at + 0.48, time + late, (t) => {
      for (const i of kept) {
        const from = groove[i]! * LAG;
        const y = lies[i]! - deep * ramp(from, from + time, t * (time + late));
        // behind its name it turns to the back, and goes out of sight there
        const on = Math.max(0, NAME_Y + BEND / 2 - y);
        const a = Math.min(on / BEND, Math.PI / 2);
        balls.slide(i, columnX(groove[i]!) + GROOVE.x, on ? NAME_Y + BEND / 2 - BEND * Math.sin(a) : y);
        balls.lift(i, GROOVE.z - BEND * (1 - Math.cos(a)) - (on - a * BEND));
      }
      if (t < 1) return;
      kept.forEach(putAway);
      kept.length = 0;
    });
    move(empty - 0.1, 0.6, (t) => (strip.position.x = SHIFT * ramp(1, 0, t)));
    return at + 1.2;
  }

  const roll = dice(SEED);
  let second = false;
  /** a draft that was tapped in, and the eye that saw it */
  let wish: Pick<Draw, 'draft' | 'height'> | null = null;
  let eye: Eye = { x: 0, y: 0, z: 1200 };
  /** what is still to be said, and for how long the last line has stood */
  const words: string[] = [];
  let told = STAND;
  /** (a line that has not been said when the next but one comes is left out) */
  const speak = (text: string): void => {
    if (words.length > 1) words.shift();
    words.push(text);
  };
  const tellAt = (at: number, text: string): void => once(at, () => speak(text));
  /** Plan the next draw. When a draft is accepted at once, another draw follows before the rest. */
  function next(): void {
    let at = over;
    once(at, () => void bars.show(1, ''));
    // (what was lifted off goes back)
    move(at, 0.7, (t) => {
      lifted = Math.min(lifted, ramp(1, 0, t));
      red = Math.min(red, ramp(1, 0, t));
    });
    if (tally.some((n, i) => n >= room[i]!)) at = clear(at);
    const d = draw(roll, wish);
    wish = null;
    const { q, name } = TOKENS[d.draft]!;
    tellAt(at + 0.3, `The small model drafts “${name}”.`);
    // it sets off while the ball still settles
    at = load(at, false) - 0.15;
    once(at, () => void bars.show(0, odds[d.draft]!));
    // (clear of the names below, and of the bar above)
    at = reach(at, d.draft, clamp(d.height * SCALE, 6, q * SCALE - BAR - BALL / 2 - 1)) - 0.1;
    if (d.accepted) {
      tellAt(at, `The ball meets the block, so “${name}” is kept.`);
      at = go(at, 'tip', TOUCH);
    } else {
      tellAt(at, `The block does not reach that high: “${name}” is rejected.`);
      at = lose(at, d.draft);
      once(at, () => void bars.show(1, 'rejected'));
      move(at + 0.8, 0.8, (t) => (lifted = ramp(0, 1, t)));
      tellAt(at + 1.6, `The red parts are left. From them comes “${TOKENS[d.token]!.name}”.`);
      at = load(back(at) - 0.15, true) - 0.15;
      at = go(reach(at, d.token, LIFT + d.second * SCALE) - 0.1, 'tip', TOUCH);
    }
    once(at - 0.1, () => void bars.show(1, d.accepted ? 'accepted' : 'redrawn'));
    done = back(lay(at + 0.4, d.token, !d.accepted));
    if (!d.accepted || second) tellAt(done, 'The rows of balls grow like the blocks, not like the frames.');
    second = d.accepted && !second;
    over = second ? done - 0.15 : done + REST;
  }
  /** Brings every move to this second of the story, and drops those that are over. */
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
    // (a click takes it to the next rest a little faster)
    if (clock >= done) hurry = false;
    pace = ease(pace, hurry ? 1.25 : 1, 2.5, dt);
    clock += dt * pace;
    if (clock >= over) next();
    play(clock);
  }

  // ------------------------------------------------------------------ drawing it
  function show(): void {
    blocks.position.y = lifted * LIFT;
    blocks.paint(HUE.red, ramp(0, 0.6, lifted));
    const y0 = hand.y - SEAT;
    beam.position.set(0, y0, BEAM);
    carriage.position.set(hand.x, y0, BEAM);
    cup.position.set(hand.x, y0, BEAM);
    cup.rotation.x = -hand.tip;
    draft.x = hand.x;
    draft.y = hand.y - 6;
    const up = screwTurn(y0, SCREW.lead);
    const along = screwTurn(hand.x, SCREW.lead);
    for (let i = 0; i < 4; i++) screws.pose(i, i < 2 ? -169 : 169, -112 + (i % 2) * SCREW.long, BEAM, UPRIGHT[0], up, 0);
    for (let i = 0; i < 3; i++) screws.pose(4 + i, (i - 1.5) * SCREW.long, y0 - BELOW, BEAM, Math.PI / 2, -along, Math.PI / 2);
    for (let j = 0; j < STOCK; j++) {
      const x = HOME.x - (j + 1 - ramp(j * NEXT, j * NEXT + MOVE, rolled)) * BALL;
      // (the last one comes up inside the box first)
      balls.at(rail[j]!, x, railY(x), j < STOCK - 1 ? BEAM : mix(BEHIND, BEAM, ramp(0, j * NEXT, rolled)));
    }
    if (kept.length) balls.tint(kept[kept.length - 1]!, HUE.red, red);
    if (ball.i >= 0) {
      const y = hand.y - SEAT * (1 - Math.cos(hand.tip));
      const z = BEAM - SEAT * Math.sin(hand.tip);
      balls.at(ball.i, mix(hand.x, ball.x, ball.off), mix(y, ball.y, ball.off), mix(z, ball.z, ball.off)).tint(ball.i, HUE.red, ball.red);
    }
  }

  // ------------------------------------------------------------------ what its parts say
  k.tell({ x: -5, y: railY(-5), z: BEAM, w: 290, h: 15, name: 'Supply', plain: 'Every ball is one token drawn at random.', exact: 'Repeatable random numbers, one seed' });
  TOKENS.forEach(({ name, p, q }, i) =>
    k.tell({
      x: columnX(i),
      y: (NAME_Y - 9 + tall(Math.max(p, q)) + LIFT) / 2,
      z: FACE,
      w: outer * 2,
      h: tall(Math.max(p, q)) + LIFT - NAME_Y + 9,
      name: `“${name}”`,
      plain: 'Block: how likely the large model writes it. Frame: the small one. Balls: results so far.',
      exact: () => `p ${p.toFixed(2)}, q ${q.toFixed(2)}, kept with min(1, p/q) = ${chance[i]!.toFixed(2)}. Results: ${tally[i]}`,
    }),
  );
  k.tell({ x: SIGN.x[0], y: SIGN_Y, z: 28, w: SIGN.w, h: SIGN.h, name: 'Chance to keep', plain: 'How often a draft of this token is kept: block height over frame height.', exact: 'min(1, p/q)' });
  k.tell({ x: SIGN.x[1], y: SIGN_Y, z: 28, w: SIGN.w, h: SIGN.h, name: 'Verdict', plain: 'Kept if there is block behind the ball. If not, a new token is drawn.', exact: 'After a rejection: normalized max(p - q, 0)' });
  const draft = k.tell({ x: HOME.x, y: HOME.y, z: BEAM + 6, w: 28, h: 30, name: 'The draft', plain: 'One guess of the small model, held at a random height inside its frame.', exact: 'Token from q, height u times q with u uniform in 0 to 1' });

  balls.shown = STOCK;
  let last!: Draw;
  for (let n = 0; n < BEFORE; n++) {
    last = draw(roll);
    keep(takeOut(), last.token, stack(last.token), !last.accepted);
  }
  lifted = last.accepted ? 0 : 1;
  bars.show(0, odds[last.draft]!).show(1, last.accepted ? 'accepted' : 'redrawn').step(0, true);
  speak('The small model drafts, and the large model decides what to keep.');
  show();

  let settled = false;
  let asked = false;
  return {
    update(f) {
      if (f.calm && settled) return false;
      settled = f.calm;
      // calm: what is planned is done at once, and a tap makes one more draw
      if (f.calm) {
        if (asked) next();
        play(Infinity);
        clock = done;
      } else step(f.dt);
      bars.step(f.dt, f.calm);
      eye = f.eye;
      told += f.dt;
      if (words.length && (f.calm || told >= STAND)) {
        told = 0;
        k.say(f.calm ? words.splice(0).pop()! : words.shift()!);
      }
      show();
      asked = false;
      return !f.calm;
    },
    press(x, y) {
      asked = true;
      settled = false;
      // inside a frame: the next draft is made there
      const at = pointAt(x, y, FACE, eye);
      const i = TOKENS.findIndex(({ q }, i) => Math.abs(at.x - columnX(i)) < outer + 3 && at.y > FOOT && at.y < tall(q) + 4);
      if (i >= 0) {
        wish = { draft: i, height: clamp((at.y - FOOT) / SCALE, 0, TOKENS[i]!.q * 0.999) };
        words.length = told = 0;
        k.say(`The next draft will be “${TOKENS[i]!.name}”, at the height of the tap.`);
      }
      if (clock < done) hurry = true;
      else clock = over;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
