/**
 * Speculative decoding: how one token is drawn.
 *
 * Every token has a white column as high as p, its probability under the target model, and round
 * it a steel frame as high as q, its probability under the draft model. A ball is taken to a token
 * drawn from q, at a random height below the top of its frame, and tipped toward the column. If
 * there is white behind it, it stays there and the draft is accepted: the chance of that is
 * min(1, p/q). Where the frame is higher than the column, it falls through. Then the parts of the
 * columns that stand above their frames are lifted off, in red, and a new ball is drawn from those.
 *
 * Each finished draw drops into the groove of its column. The grooves fill evenly, although the
 * drafts come from q: what comes out follows p. The numbers for p and q are an example, and the
 * draws are the algorithm itself, run with a fixed seed.
 */
import { rrect, type V2, type V3 } from '../build';
import { clamp, dice, mix, ramp, SIZE, Spring, type Kit, type Rig, type RigModule } from '../rig';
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
/** draws made before the page opens. (With this seed the last one is a draft that was rejected.) */
const BEFORE = 26;
const SEED = 1344993;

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

function draw(roll: () => number): Draw {
  const draft = pick(drafts, roll());
  const height = roll() * TOKENS[draft]!.q;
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
const OVER = 1.05;
/** where the ball gets onto the beam: under the end of the rail */
const HOME = { x: 138, y: 83.5 };
const STOCK = 27;
const railY = (x: number): number => HOME.y + 17.5 + (HOME.x - x) * 0.04;

/** the strip under the grooves has notches: how far it slides to let the balls out, and how far they fall */
const SHIFT = 15;
const NAME_Y = FOOT - 17;

/** frames, strip: ground steel, darker than the white columns under any light */
const GROUND: Surf = { ...M.steelY, c: HUE.gray, r: 0.34 };
/** (the back of a groove stays dark when its block is painted) */
const DARK: Surf = { ...M.black, p: 0 };
/** turned so that an outline is seen from above, with its y pointing into the page */
const UPRIGHT: V3 = [-Math.PI / 2, 0, 0];

/** Seconds. */
const OPEN = 0.8;
const REST = 2.4;
const GRAVITY = 1200;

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
    // (its bar is open where the balls fall)
    s.prism([[-outer, 0], [-outer, top], [from, top], [from, bar], [-inner, bar], [-inner, 0]], FACE - DEEP, GROUND, { at: [x, FOOT, DEEP], bevel: 0 });
    s.prism([[to, bar], [to, top], [outer, top], [outer, 0], [inner, 0], [inner, bar]], FACE - DEEP, GROUND, { at: [x, FOOT, DEEP], bevel: 0 });
    s.prism(arch, 4, GROUND, { at: [x, FOOT, FACE], bevel: 0.8 });
  });
  // (balls that leave the grooves fall between this foot and the names)
  s.box(330, 26, DEEP - 6, M.black, { at: [-6, FOOT - 13, (DEEP + 6) / 2], bevel: 0.8 });
  for (const d of [-1, 1]) s.box(9, 11, FACE - 4, M.black, { at: [d * 157 - 6, FOOT - 4, 6 + (FACE - 4) / 2], bevel: 1 });

  // two posts for the beam, and the rail with the balls
  for (const d of [-1, 1]) {
    s.rod([d * 169, -112, BEAM], [d * 169, 113, BEAM], 2.6, M.rod);
    for (const y of [-111, 111]) s.box(13, 9, BEAM, M.black, { at: [d * 169, y, 6 + BEAM / 2], bevel: 1 });
  }
  const railL = -148;
  for (const d of [-1, 1]) s.rod([railL, railY(railL) - 5, BEAM + d * 3.6], [HOME.x - 6, railY(HOME.x - 6) - 5, BEAM + d * 3.6], 1.1, M.rod, { segs: 8 });
  // (its box is as wide as it has to be to hide a new ball)
  s.box(21, 18, BEAM + 3, M.black, { at: [railL - 2.5, railY(railL) - 1, 6 + (BEAM + 3) / 2], bevel: 1.4 });
  for (const d of [-1, 1]) s.box(3, 16, 15, M.black, { at: [HOME.x + d * 7.6, railY(HOME.x), BEAM], bevel: 0.7 });
  s.box(18.2, 16, BEAM - 13, M.black, { at: [HOME.x, railY(HOME.x), 6 + (BEAM - 13) / 2], bevel: 0.7 });

  // what the columns and the frames stand for
  const infoX = 98;
  s.box(9, 9, 6, M.white, { at: [infoX - 65, 62, 9], bevel: 0.8 });
  s.label('p, target', 12, { at: [infoX - 56, 58, 6], ink: 'light' });
  s.prism([[-5, -5], [-5, 5], [5, 5], [5, -5], [3, -5], [3, 3], [-3, 3], [-3, -5]], 6, GROUND, { at: [infoX + 13, 62, 6], bevel: 0.5 });
  s.label('q, draft', 12, { at: [infoX + 23, 58, 6], ink: 'light' });

  // ------------------------------------------------------------------ what moves
  const bars = new Flips(k, 2, { w: 144, h: 21, px: 14.5, time: 0.35 });
  bars.at(0, infoX, 40, 18).at(1, infoX, 15, 18);
  const ratio = TOKENS.map(({ p, q }) => `p/q = ${(p / q).toFixed(2)}`);

  /** the names. That of the token in play comes forward */
  const tiles = k.copies(TOKENS.length, (b) => void b.box(57, 19, 5, M.white, { bevel: 1.4 }));
  const names = k.prints(TOKENS.length, 'dark');
  const forward = TOKENS.map(() => new Spring(0, 0, 170, 0.9));
  TOKENS.forEach(({ name }, i) => names.print(i, k.print(name, 13, 650), 13, columnX(i), NAME_Y, 0));
  let active = 0;

  /** the parts of the columns that stand above their frames, on two pins each. 1: lifted off, and red */
  const blocks = TOKENS.flatMap(({ p, q }, i) =>
    p > q
      ? k.part(
          (b) => {
            const h = (p - q) * SCALE - 0.4;
            b.prism(column, h, M.white, { rot: UPRIGHT, bevel: 1.2, back: true });
            b.box(GROOVE.half * 2, h - 0.6, 1, DARK, { at: [GROOVE.x, h / 2, DEEP], bevel: 0 });
            for (const x of [-11, 0]) b.cyl(1.6, LIFT + 6, { ...M.rod, p: 0 }, { at: [x, 1, FACE - 9], rot: [Math.PI / 2, 0, 0], bevel: 0, segs: 10 });
          },
          { at: [columnX(i), tall(q) + 0.4, 0] },
        )
      : [],
  );
  const seat = blocks.map((b) => b.position.y);
  let lifted = 0;

  const beam = k.part((b) => {
    b.rod([-169, 0, 0], [169, 0, 0], 1.2, M.rod, { segs: 10 });
    for (const d of [-1, 1]) b.box(12, 15, 13, M.black, { at: [d * 169, 0, 0], bevel: 1.2 });
  });
  const saddle = k.part((b) => {
    b.cyl(3.7, 17, M.black, { at: [-8.5, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 0.6 });
    for (const d of [-1, 1]) b.box(2.4, 10, 8.5, M.black, { at: [d * 7, 5.2, 0], bevel: 0.6 });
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

  // first the balls on the rail, then those in the grooves, then the one in play
  const balls = k.copies(STOCK + FULL + 1, (b) => void b.ball(BALL / 2, M.chrome, { segs: 16 }));
  /** how far the balls on the rail have rolled on since one was let out, 0 to 1 */
  let rolled = 1;
  const tally = TOKENS.map(() => 0);
  let total = 0;
  const room = TOKENS.map(({ p }) => Math.floor(p * FULL));
  /** the height of each ball in the grooves */
  const stacked = new Float32Array(FULL + 1);
  /** the ball in play, and where it is unless the saddle holds it */
  const ball = { shown: false, held: false, red: 0, x: 0, y: 0, z: 0 };
  /** how red the newest ball in a groove still is */
  let red = 0;
  const heightOf = (token: number): number => FOOT + (tally[token]! + 0.5) * BALL;

  /** A draw is finished: its ball stays in the groove. */
  function keep(token: number, isRed: boolean): void {
    if (total) balls.tint(STOCK + total - 1, HUE.red, 0);
    stacked[total] = heightOf(token);
    balls.at(STOCK + total, columnX(token) + GROOVE.x, stacked[total]!, GROOVE.z);
    tally[token]!++;
    total++;
    red = isRed ? 1 : 0;
    ball.shown = false;
  }

  // ------------------------------------------------------------------ the moves, one after the other
  interface Move {
    time: number;
    /** t: how much of its time has passed, 0 to 1 */
    run(t: number): void;
  }
  /** nothing moves, so that the result can be read */
  const rest: Move = { time: REST, run() {} };
  const plan: Move[] = [rest];
  /** seconds since the first move of the plan began */
  let clock = REST - OPEN;
  let hurry = false;
  const then = (time: number, run: Move['run']): void => void plan.push({ time, run });
  /** where the saddle will be once everything planned so far is done */
  const end = { x: HOME.x, y: HOME.y };
  function go(time: number, x: number, y: number, along?: Move['run']): void {
    const { x: x0, y: y0 } = end;
    end.x = x;
    end.y = y;
    then(time, (t) => {
      hand.x = mix(x0, x, ramp(0, 1, t));
      hand.y = mix(y0, y, ramp(0, 1, t));
      along?.(t);
    });
  }

  /** The next ball drops from the rail onto the saddle. For a new draft, what was lifted off goes back. */
  function load(isRed: boolean): void {
    then(0.45, (t) => {
      if (!isRed) {
        lifted = Math.min(lifted, 1 - ramp(0, 1, t));
        red = Math.min(red, 1 - ramp(0, 1, t));
      }
      rolled = ramp(0.2, 1, t);
      const down = Math.min(1, t / 0.5);
      ball.shown = true;
      ball.held = down === 1;
      ball.red = isRed ? ramp(0, 0.5, t) : 0;
      ball.x = HOME.x;
      ball.y = mix(railY(HOME.x), HOME.y, down * down);
      ball.z = BEAM;
    });
  }
  /** Take the ball to a token, then to a height, and tip it toward the column. */
  function test(token: number, share: number, up: number, holds: boolean): void {
    const x = columnX(token) + LANE;
    // (clear of the names below, and of the bar above)
    const y = FOOT + up + (up ? share * SCALE : clamp(share * SCALE, 6, TOKENS[token]!.q * SCALE - BAR - BALL / 2 - 1));
    go(0.6, x, end.y, () => (active = token));
    go(0.5, x, y);
    then(0.22, (t) => (hand.tip = TOUCH * ramp(0, 1, t)));
    if (holds) return;
    // nothing is there: it rolls over the top of the column and out at the back, and the beam makes way
    const top = tall(TOKENS[token]!.p);
    const y0 = y - SEAT * (1 - Math.cos(TOUCH));
    const time = 0.75;
    end.y += 14;
    then(time, (t) => {
      const sec = t * time;
      hand.tip = mix(TOUCH, OVER, ramp(0, 0.25, t));
      hand.y = y + 14 * ramp(0.2, 0.8, t);
      ball.held = false;
      ball.x = x;
      ball.z = FACE + BALL / 2 - 30 * sec - 56 * sec * sec;
      // (at first only its back is on the edge)
      const over = Math.max(0, ball.z - FACE);
      ball.y = Math.max(top + Math.sqrt(Math.max(0, (BALL / 2) ** 2 - over * over)), y0 - (GRAVITY * sec * sec) / 2);
      ball.shown = t < 1;
    });
  }
  /** Let the ball into the groove of its column, just below the top, and go back for the next one. */
  function drop(token: number, up: number): void {
    const x = columnX(token) + GROOVE.x;
    const y = tall(TOKENS[token]!.p) + up - 8;
    go(0.5, x, y, (t) => (hand.tip = TOUCH * (1 - ramp(0, 0.4, t))));
    then(0.2, (t) => (hand.tip = OVER * ramp(0, 1, t)));
    const y0 = y - SEAT * (1 - Math.cos(OVER));
    const z0 = BEAM - SEAT * Math.sin(OVER);
    const time = 0.5;
    then(time, (t) => {
      const sec = t * time;
      hand.tip = OVER * (1 - ramp(0.4, 1, t));
      ball.held = false;
      ball.x = x;
      ball.y = Math.max(heightOf(token), y0 - (GRAVITY * sec * sec) / 2);
      ball.z = mix(z0, GROOVE.z, Math.min(1, sec / 0.1));
      if (t === 1) keep(token, up > 0);
    });
    go(0.6, HOME.x, HOME.y);
  }
  /** A column is full: the strip slides until its notches are under the grooves, and the tally starts again. */
  function clear(): void {
    then(0.35, (t) => (strip.position.x = SHIFT * ramp(0, 1, t)));
    const time = 0.65;
    then(time, (t) => {
      const fallen = (GRAVITY * (t * time) ** 2) / 2;
      // (behind the names they are out of sight)
      for (let i = 0; i < total; i++) balls.slide(STOCK + i, balls.x[(STOCK + i) * 4 + 3]!, Math.max(NAME_Y, stacked[i]! - fallen));
      if (t < 1) return;
      balls.tint(STOCK + total - 1, HUE.red, 0);
      total = 0;
      tally.fill(0);
    });
    then(0.35, (t) => (strip.position.x = SHIFT * ramp(1, 0, t)));
  }

  const roll = dice(SEED);
  let second = false;
  /** Plan the next draw. When a draft is accepted at once, another draw follows before the rest. */
  function next(): void {
    if (tally.some((n, i) => n >= room[i]!)) clear();
    const d = draw(roll);
    then(0, () => void bars.show(0, ratio[d.draft]!).show(1, ''));
    load(false);
    test(d.draft, d.height, 0, d.accepted);
    then(0.35, () => void bars.show(1, d.accepted ? 'accepted' : 'rejected'));
    if (d.accepted) drop(d.token, 0);
    else {
      go(0.8, HOME.x, HOME.y, (t) => {
        hand.tip = OVER * (1 - ramp(0, 0.4, t));
        lifted = ramp(0.2, 0.9, t);
      });
      load(true);
      test(d.token, d.second, LIFT, true);
      then(0.35, () => void bars.show(1, 'drawn again'));
      drop(d.token, LIFT);
    }
    second = d.accepted && !second;
    if (!second) plan.push(rest);
  }
  function step(dt: number): void {
    clock += dt * (hurry ? 3 : 1);
    for (;;) {
      if (!plan.length) next();
      const move = plan[0]!;
      if (move === rest) hurry = false;
      if (clock < move.time) return move.run(clock / move.time);
      move.run(1);
      clock -= move.time;
      plan.shift();
    }
  }

  // ------------------------------------------------------------------ drawing it
  function show(): void {
    for (let i = 0; i < blocks.length; i++) {
      blocks[i]!.position.y = seat[i]! + lifted * LIFT;
      blocks[i]!.paint(HUE.red, ramp(0, 0.6, lifted));
    }
    beam.position.set(0, hand.y - SEAT, BEAM);
    saddle.position.set(hand.x, hand.y - SEAT, BEAM);
    saddle.rotation.x = -hand.tip;
    for (let j = 0; j < STOCK; j++) {
      const x = HOME.x - (j + 1 - rolled) * BALL;
      balls.at(j, x, railY(x), BEAM);
    }
    if (total) balls.tint(STOCK + total - 1, HUE.red, red);
    const i = STOCK + total;
    balls.shown = ball.shown ? i + 1 : i;
    if (ball.held) balls.at(i, hand.x, hand.y - SEAT * (1 - Math.cos(hand.tip)), BEAM - SEAT * Math.sin(hand.tip));
    else balls.at(i, ball.x, ball.y, ball.z);
    balls.tint(i, HUE.red, ball.red);
    for (let t = 0; t < TOKENS.length; t++) {
      const z = 45 + forward[t]!.x;
      tiles.at(t, columnX(t), NAME_Y, z);
      names.lift(t, z + 2.8);
    }
  }

  for (let n = 1; n < BEFORE; n++) keep(draw(roll).token, false);
  const last = draw(roll);
  keep(last.token, !last.accepted);
  active = last.token;
  lifted = last.accepted ? 0 : 1;
  forward[active]!.set(4);
  bars.show(0, ratio[last.draft]!).show(1, last.accepted ? 'accepted' : 'drawn again').step(0, true);
  show();

  let settled = false;
  return {
    update(f) {
      if (f.calm && settled) return false;
      settled = f.calm;
      // calm: what is planned is done at once
      if (f.calm) {
        while (plan.length) plan.shift()!.run(1);
        clock = 0;
      } else step(f.dt);
      bars.step(f.dt, f.calm);
      const over = f.pointer.over && f.pointer.y < tall(0.34) ? f.pointer.x : NaN;
      for (let i = 0; i < TOKENS.length; i++) {
        const to = i === active || Math.abs(over - columnX(i)) < 30 ? 4 : 0;
        if (f.calm) forward[i]!.set(to);
        else {
          forward[i]!.to = to;
          forward[i]!.step(f.dt);
        }
      }
      show();
      return !f.calm;
    },
    press() {
      if (plan[0] !== rest) hurry = true;
      else clock = REST;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
