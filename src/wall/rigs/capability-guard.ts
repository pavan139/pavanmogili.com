/**
 * Two permissions, one made from the other, and one bar that has to move both of their counters.
 *
 * An agent was given a signed permission for a few writes, and made a smaller one from it for a
 * helper. In the project, each call with the smaller one is charged to both, and it works only
 * while both of them do. Here that is a machine:
 *
 *  - a request of the helper is one stroke of the red bar. Its two pawls turn both counters on by one
 *    tooth, and the pen on it writes a line. Either all of that happens or none of it;
 *  - a counter at 0 has its pin against a stop, so it cannot turn, and with it the bar stands still;
 *  - a bolt cancels the agent's permission. It holds that counter, and so the helper is stopped too,
 *    whatever its own counter says.
 *
 * What drives what: a spring pushes the bar, and a cam holds it back. Once round for the cam is one
 * request: it lets the bar go as far as the counters let it, and brings it back. On the way back the
 * pawls slide over the teeth, a second pawl holds each counter, and a finger on the bar pulls the note on.
 */
import { circle, rrect, soften, type V2 } from '../build';
import { coil, cylinder, flange, LYING, pivot, rail } from '../machine';
import { Cam, pawlDrop, ratchetOutline, TAU } from '../mechanics';
import { ease, type Frame, glide, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { plate } from '../shared';
import { M, type Surf } from '../surf';

/** The two permissions, and how many writes each of them is good for. */
const GRANTS = [
  { name: 'agent', uses: 3, x: -84 },
  { name: 'helper', uses: 2, x: 92 },
] as const;
/** What happens in a round: requests of the helper, and in every second round the agent's permission is canceled. */
type Step = 'ask' | 'cancel' | 'rest' | 'renew';
const ROUNDS: readonly (readonly Step[])[] = [
  ['ask', 'ask', 'ask', 'rest', 'renew'],
  ['ask', 'cancel', 'ask', 'rest', 'renew'],
];
/** Seconds: the cam sets off after the first of these, goes round once in the second, and the step takes the third. */
const SETOFF = 0.7;
const ROUND = 4;
const LASTS: Record<Step, number> = { ask: 6.6, cancel: 3, rest: 2.4, renew: 3 };

/** A counter: its teeth, their size, and where a pawl presses on one of them. */
const TEETH = 12;
const PITCH = TAU / TEETH;
const R = 56;
const DEEP = 7;
const PRESS = 52;
const Y = 48;
/** the pawl of the bar is at the lowest tooth: it takes it as far to the right as it stood to the left */
const FROM = -Math.PI / 2 - PITCH / 2;
const STROKE = 2 * PRESS * Math.sin(PITCH / 2);
/** the pawl that holds a counter, and how a pawl lies: from its tip to its pivot, at the lowest tooth */
const HOLD = Math.PI / 4;
const BACK: V2 = [-24, -9];
const PAWL = Math.hypot(...BACK);
/** the teeth stand so that one of them has its steep side at the tip of the pawl */
const PHASE = FROM + (PITCH * 0.12 * (R - PRESS)) / DEEP;
/** how far the bar gets when a counter holds it */
const GIVE = 1.4;

const BAR = { y: -15, h: 10, z: 7 };
const CAM = { x: 140, y: -66, base: 8, roller: 5 };
const NOTE = { x: -46, y: -66, w: 138, h: 56, z: 20 };
/** the pen: where it is at rest, and how long the line of one write is */
const PEN = { x: -73, y: -76 };
/** ... and the springy finger beside it, which slides over the slots of the note and pulls it back */
const FINGER = PEN.x - 9;
const INK: Surf = { c: M.inks.dark, r: 0.7, m: 0 };

function build(k: Kit): Rig {
  const s = k.still;
  const base = 6;
  plate(s, 0, 0, k.w - 2, k.h - 2, { t: base });

  // ------------------------------------------------------------------ the counters
  const wheels = k.copies(2, (b) => {
    b.teeth = TEETH;
    b.prism(ratchetOutline(TEETH, R, DEEP), 5.5, M.steel, { at: [0, 0, 0], rot: [0, 0, PHASE], bevel: 0.6, crease: 30, holes: [circle(14)] });
    // on it a disk with a notch for each tooth, which the bolt fits, and the pin that meets the stop at 0
    const rim: V2[] = [];
    for (let i = 0; i < TEETH; i++)
      for (const [r, a] of [[50, -0.44], [50, -0.07], [45.5, -0.06], [45.5, 0.06], [50, 0.07]] as const) rim.push([r * Math.cos(i * PITCH + a), r * Math.sin(i * PITCH + a)]);
    b.prism(rim, 2.5, M.white, { at: [0, 0, 5.5], bevel: 0.5, crease: 30 });
    b.cyl(2, 5.5, M.brass, { at: [47 * Math.cos(pinAt), 47 * Math.sin(pinAt), 8], segs: 12, bevel: 0.5 });
  });
  const wheelZ = 11;
  const digits = GRANTS.flatMap((g, w) => Array.from({ length: g.uses + 1 }, (_, used) => ({ w, a: Math.PI / 2 - used * PITCH, print: k.print(String(g.uses - used), 19, 700) })));
  const digitInk = k.prints(digits.length);

  GRANTS.forEach((g, w) => {
    s.cyl(8, wheelZ + 8 - base, M.brass, { at: [g.x, Y, base], segs: 20 });
    // the cover stands on the fixed axle, and shows one number
    s.in({ at: [g.x, Y, wheelZ + 9] }, (b) => {
      b.prism(circle(42.5, 0, 0, 64), 3, M.black, { bevel: 0.8, holes: [rrect(16, 22, 2.4, 0, 26)] });
      b.label('uses left', 11.5, { at: [0, 0.5, 3], align: 'center', ink: 'light', weight: 500 });
      b.label(g.name, 17, { at: [0, -16.5, 3], align: 'center', ink: 'light', weight: 700 });
      b.screw(0, -30, 3, 3.2, M.steel);
    });
    // the stop for the pin
    const a = stopAt(g.uses);
    s.in({ at: [g.x, Y, base], rot: [0, 0, a] }, (b) => {
      b.box(9, 11, 18, M.black, { at: [65, 2.5, 9], bevel: 1 });
      b.box(25, 6, 4, M.steel, { at: [57, 3, 19], bevel: 0.8 });
      b.screw(65, 3, 21, 2.2, M.black);
    });
    // the pivot of the pawl that holds it
    const p = pivotOf(HOLD);
    pivot(s, g.x + p[0], Y + p[1], base, 3, wheelZ + 7 - base);
  });

  // ------------------------------------------------------------------ the bar, its spring and its cam
  const barEnd = [-136, 148] as const;
  const bar = k.part((b) => {
    b.box(barEnd[1] - barEnd[0], BAR.h, 4, M.red, { at: [(barEnd[0] + barEnd[1]) / 2, BAR.y, BAR.z + 2], bevel: 1 });
    for (const g of GRANTS) {
      const p = pivotOf(FROM);
      pivot(b, g.x + p[0], Y + p[1], BAR.z + 4, 2.6, 8);
    }
    // the arm to the roller on the cam
    const x = CAM.x - CAM.base - CAM.roller - STROKE;
    b.box(9, BAR.y - CAM.y + 4, 4, M.gray, { at: [x, (BAR.y + CAM.y) / 2, BAR.z + 6], bevel: 0.9 });
    b.screw(x, BAR.y, BAR.z + 8, 2.6, M.black);
    b.cyl(CAM.roller, 6, M.brass, { at: [x, CAM.y, BAR.z + 1], segs: 20, bevel: 0.6, back: true });
    b.cyl(2.2, 10, M.rod, { at: [x, CAM.y, BAR.z + 1], segs: 12 });
    // the arm with the pen, and the finger that takes the note along on the way back
    const front = NOTE.z + 3;
    b.box(8, 8, front + 5 - BAR.z, M.black, { at: [PEN.x, BAR.y, (front + 5 + BAR.z) / 2], bevel: 0.9 });
    b.box(6, BAR.y - PEN.y - 2, 3.6, M.gray, { at: [PEN.x, (BAR.y + PEN.y) / 2 + 1, front + 4.8], bevel: 0.9 });
    b.box(10, 5, 2, M.brass, { at: [PEN.x - 6, NOTE.y + NOTE.h / 2 - 5, front + 4], bevel: 0.6 });
    b.box(2, 4, front + 4 - NOTE.z, M.brass, { at: [FINGER, NOTE.y + NOTE.h / 2 - 5, (front + 4.6 + NOTE.z) / 2], bevel: 0.4 });
    b.lathe([[0.7, 0], [2.4, 3.6], [4, 4], [4, 10], [2.6, 11], [0, 11]], M.black, { at: [PEN.x, PEN.y, NOTE.z + 0.8], segs: 16, bevel: 0.5 });
  });
  for (const x of [-8, 143]) {
    s.box(12, BAR.h + 10, BAR.z - base + 0.6, M.black, { at: [x, BAR.y, (BAR.z + base) / 2], bevel: 0.4 });
    s.box(12, BAR.h + 14, 3, M.black, { at: [x, BAR.y, BAR.z + 6], bevel: 0.8 });
    for (const e of [-1, 1]) s.screw(x, BAR.y + e * (BAR.h / 2 + 3.6), BAR.z + 7.5, 2, M.steel);
  }
  const wall = -162;
  s.box(9, 18, 16, M.black, { at: [wall - 4.5, BAR.y, base + 8], bevel: 1.1 });
  const springLong = barEnd[0] - wall;
  const spring = k.part((b) => coil(b, 5.4, 1.1, springLong, 7, M.rod, { step: 12, radial: 5 }), { at: [wall, BAR.y, BAR.z + 5], rot: LYING });
  // (it holds the bar back over the first and the last part of a turn)
  const held = (turn: number) => 1 - ramp(0.08, 0.42, turn) + ramp(0.54, 0.94, turn);
  const cam = new Cam((part) => STROKE * held((((0.5 - part) % 1) + 1) % 1), CAM.base, CAM.roller);
  flange(s, CAM.x, CAM.y, base, 17, 4, { t: 3, balls: 0 });
  const disk = k.part((b) => {
    b.prism(cam.outline(64), 5, M.steel, { bevel: 0.8, holes: [circle(3.6, -20, 0)] });
    b.cyl(6.5, 8, M.turned, { segs: 20 });
    b.screw(0, 0, 8, 3.6, M.black);
  }, { at: [CAM.x, CAM.y, base + 3.2] });

  /** the pawls of the bar, and the ones that hold the counters */
  const pawls = k.copies(4, (b) => void b.prism(soften([[-4.5, 4], [-4.5, -4], [PAWL - 7, -3], [PAWL, 0.6], [PAWL - 1.2, 2], [PAWL - 9, 2.6]], 1.2, 2), 4.6, M.gray, { bevel: 0.6, back: true, holes: [circle(2.7, 0, 0, 12)] }));

  // ------------------------------------------------------------------ the note on its rail
  rail(s, -172, NOTE.y, 62, NOTE.y, { z: base, w: 11, h: 8, step: 46 });
  const note = k.part((b) => {
    for (const x of [-34, 34]) b.box(24, 20, 6, M.black, { at: [x, 0, -7], bevel: 0.8 });
    b.slab(NOTE.w, NOTE.h, 3, M.paper, { at: [0, 0, -3], r: 2, bevel: 0.7 });
    // the slots at its edge that the finger on the bar takes hold of: two of them to a stroke
    for (let i = -2; i < 8; i++) b.box(3, 5, 0.4, INK, { at: [FINGER - NOTE.x + (i * STROKE) / 2, NOTE.h / 2 - 5, 0.1], bevel: 0 });
    // (left of everywhere the pen goes)
    b.label('note', 13, { at: [7 - NOTE.w / 2, 4, 0], weight: 700 });
  });
  const lines = k.copies(GRANTS[1].uses, (b) => void b.box(1, 3.4, 0.6, INK, { bevel: 0 }), note);

  // ------------------------------------------------------------------ the bolt that cancels the agent's permission
  const boltZ = wheelZ + 5.6;
  const far = GRANTS[0].x - 73;
  s.box(20, 20, boltZ - 6 - base, M.black, { at: [far - 4, Y, (boltZ - 6 + base) / 2], bevel: 1 });
  cylinder(s, 6, 20, { at: [far - 14, Y, boltZ - 6] });
  s.label('cancel', 11, { at: [far - 17.4, Y - 28, base], ink: 'light' });
  const bolt = k.part((b) => {
    b.box(24, 4.6, 3, M.steelY, { at: [-12, 0, 0], bevel: 0.7 });
    b.cyl(3.4, 4, M.steel, { at: [-26, 0, 0], rot: LYING, segs: 14, bevel: 0.6 });
  }, { at: [0, Y, boltZ + 1.6] });

  // ------------------------------------------------------------------ what happens
  let round = 0;
  let step = 0;
  let clock = 0;
  /** uses that are gone from each counter, and lines in the note */
  let used = 0;
  let canceled = false;
  /** the present request: whether it goes through, and whether it has */
  let passes = true;
  let through = false;
  let asked: Step | null = null;
  /** a request that waits makes the machine a little faster */
  let pace = 1;
  const now = (): Step => ROUNDS[round % ROUNDS.length]![step]!;
  const shut = new Spring(0, 0, 40);
  /** how far each pawl has swung (they follow the teeth softly) */
  const swing = new Float32Array(4).fill(NaN);
  /** the pawl that holds a counter, and the one on the bar: does it ride on the tip of a tooth? */
  const rides = [false, false];

  function next(to?: Step): void {
    if (now() === 'renew') {
      round++;
      step = used = 0;
    } else step++;
    if (to) step = ROUNDS[round % ROUNDS.length]!.indexOf(to);
    clock = 0;
    through = false;
    passes = !canceled && GRANTS.every((g) => used < g.uses);
    if (now() === 'cancel') canceled = true;
    if (now() === 'renew') canceled = false;
  }

  function draw(f: Frame, all: boolean): void {
    const at = now();
    const t = clock;
    const turn = at === 'ask' ? glide(t - SETOFF, ROUND, 0.8) : 0;
    disk.rotation.z = turn * TAU;
    // the cam lets the bar go, and the counters stop it or go with it
    const free = CAM.x - cam.out(turn * TAU, Math.PI) - (CAM.x - CAM.base - CAM.roller - STROKE);
    const way = passes || at !== 'ask' ? free : GIVE * (1 - Math.exp(-free / GIVE));
    if (at === 'ask' && passes && !through && turn > 0.48) {
      through = true;
      used++;
    }
    bar.position.x = way;
    spring.scale.z = (springLong + way) / springLong;

    // at the end of a round the pawls let go, and everything turns back
    const renew = at === 'renew' ? ramp(0.5, 2.4, t) : 0;
    const off = at === 'renew' ? ramp(0, 0.5, t) - ramp(2.4, 2.9, t) : 0;
    const across = way - PRESS * Math.sin(PITCH / 2);
    const part = through ? 0 : Math.asin(across / PRESS) + PITCH / 2;
    const angle = (used * PITCH + part) * (1 - renew);
    // (a pawl clicks when it falls off a tooth: the one that holds on the way out, the other on the way back)
    const tipAt = -Math.PI / 2 + Math.asin(across / PRESS);
    [HOLD, tipAt].forEach((a, i) => {
      const deep = pawlDrop(angle + PHASE, TEETH, DEEP, a);
      if (rides[i] && deep > 2.5 && at === 'ask') k.note?.('latch', GRANTS[i]!.x, Y, i ? 0.3 : 0.5);
      rides[i] = deep < 0.6 || (rides[i]! && deep < 2.5);
    });
    GRANTS.forEach((g, w) => {
      wheels.pose(w, g.x, Y, wheelZ, 0, 0, angle);
      // the pawl on the bar pushes a tooth, and slides back over the next one
      const push = pivotOf(FROM);
      lay(w, g.x + push[0] + way, Y + push[1], g.x, tipAt, through ? R - pawlDrop(angle + PHASE, TEETH, DEEP, tipAt) : PRESS);
      const hold = pivotOf(HOLD);
      lay(2 + w, g.x + hold[0], Y + hold[1], g.x, HOLD, R - pawlDrop(angle + PHASE, TEETH, DEEP, HOLD));
    });
    function lay(i: number, px: number, py: number, x: number, a: number, r: number): void {
      const to = Math.atan2(Y + r * Math.sin(a) - py, x + r * Math.cos(a) - px) - off * 0.3;
      swing[i] = all || Number.isNaN(swing[i]!) ? to : ease(swing[i]!, to, 22, f.dt);
      pawls.pose(i, px, py, wheelZ + 0.4, 0, 0, swing[i]!);
    }
    digits.forEach((d, i) => {
      const a = d.a + angle;
      const g = GRANTS[d.w]!;
      // (only what stands near the window is drawn)
      if (Math.abs(a - Math.PI / 2) > PITCH * 0.9) return void digitInk.at(i, 0, 0, -900, 0);
      digitInk.print(i, d.print, 19, 0, 0, 0);
      const drop = digitInk.y[i * 4 + 3]!;
      const out = 26 + drop;
      digitInk.pose(i, g.x + out * Math.cos(a), Y + out * Math.sin(a), wheelZ + 8.3, 0, 0, a - Math.PI / 2);
    });

    // the note goes back with the bar, and the line grows under the pen
    const gone = through ? used - 1 + (1 - way / STROKE) : used;
    note.position.set(NOTE.x - gone * STROKE * (1 - renew), NOTE.y, NOTE.z);
    for (let i = 0; i < lines.max; i++) {
      const done = i < used ? 1 - renew : i === used && at === 'ask' ? way / STROKE : 0;
      const long = Math.max(0, done * STROKE - 3);
      if (long < 1) lines.at(i, 0, 0, -900);
      else lines.at(i, PEN.x - NOTE.x + i * STROKE + long / 2, PEN.y - NOTE.y, 0.3).stretch(i, long - 1);
    }

    const near = f.pointer.over && f.pointer.x < far + 24 && Math.abs(f.pointer.y - Y) < 26;
    shut.to = canceled ? 1 : near && !all ? 0.16 : 0;
    const inn = all ? shut.set(shut.to).x : shut.step(f.dt);
    bolt.position.x = GRANTS[0].x - mix(58, 46.4, inn);

    const [a, h] = [GRANTS[0].uses - used, GRANTS[1].uses - used];
    k.say(
      at === 'renew' ? `The agent may write ${GRANTS[0].uses} times, and its helper ${GRANTS[1].uses} times.`
      : at === 'cancel' ? 'The agent’s permission is canceled. Its helper was not told.'
      : at === 'ask' && t < SETOFF + ROUND * 0.42 ? 'The helper asks to write. Both counters have to turn.'
      : passes ? `Done: one line is written, and both counters paid for it.`
      : canceled && h ? `The helper has ${h} ${h > 1 ? 'uses' : 'use'} left, but the agent’s permission is gone.`
      : canceled ? 'The agent’s permission is gone, and the helper’s uses are too.'
      : `The helper’s uses are gone, though the agent still has ${a}.`,
    );
  }

  // ------------------------------------------------------------------ what the parts are, for whoever points at them
  k.tell({ x: (barEnd[0] + barEnd[1]) / 2, y: BAR.y, z: BAR.z + 4, w: barEnd[1] - barEnd[0], h: 22, name: 'The request', plain: 'One bar turns both counters and writes. It does all of it or nothing.', exact: 'Nonce, quotas and effect share one transaction' });
  k.tell({ x: GRANTS[0].x, y: Y, z: wheelZ + 10, w: R * 1.8, h: R * 1.8, name: 'The agent’s permission', plain: 'A signed permission. Each write takes one use away from it.', exact: 'A capability: HMAC-SHA256 claims, quota kept by the host' });
  k.tell({ x: GRANTS[1].x, y: Y, z: wheelZ + 10, w: R * 1.8, h: R * 1.8, name: 'The helper’s permission', plain: 'A smaller one, made from the agent’s. Its uses are taken from both.', exact: 'attenuate(): a child narrows, and charges every ancestor' });
  k.tell({ x: far - 2, y: Y + 4, z: boltZ, w: 34, h: 40, name: 'Cancel', plain: 'It holds the agent’s counter, and so the helper stops as well.', exact: 'Revocation: a child works while all its ancestors are active' });
  k.tell({ x: -54, y: NOTE.y, z: NOTE.z, w: 232, h: NOTE.h, name: 'The note', plain: 'What the permission is for. A refused request leaves no trace in it.', exact: 'A storage failure rolls back the whole call' });
  k.tell({ x: CAM.x - 6, y: CAM.y, z: 14, w: 76, h: 72, name: 'The cam', plain: 'Once round is one request. It only lets the bar go; it never forces it.', exact: 'A spring drives, the cam returns' });

  // (what stands still at first is the beginning of a round)
  round = 1;
  step = ROUNDS[1]!.length - 1;
  used = 0;
  clock = 1.2;
  let first = true;
  return {
    update(f) {
      if (f.calm) {
        // the helper has written, the agent's permission was canceled, and a second request got nowhere
        round = 1;
        step = 3;
        used = 1;
        canceled = true;
        passes = through = false;
        draw(f, true);
        return false;
      }
      pace = ease(pace, asked ? 1.5 : 1, 4, f.dt);
      clock += f.dt * pace;
      if (clock >= LASTS[now()]) {
        const wish = asked;
        asked = null;
        const plan = ROUNDS[round % ROUNDS.length]!;
        if (wish === 'cancel' && !canceled) {
          round = now() === 'renew' ? 0 : 1;
          next('cancel');
        } else if (wish === 'ask' && now() !== 'renew' && plan[step + 1] !== 'ask') {
          step = 1;
          round = 0;
          next();
        } else next();
      }
      draw(f, first);
      first = false;
      return true;
    },
    /** A tap on the bolt cancels the agent's permission, and one anywhere else is one more request. */
    press(x, y) {
      asked = x < far + 24 && y > 0 ? 'cancel' : 'ask';
      const at = now();
      // (a pause is over at once)
      const over = at === 'ask' ? SETOFF + ROUND + 0.6 : at === 'renew' ? LASTS.renew : 1.6;
      if (clock > over) clock = Math.max(clock, LASTS[at] - 0.2);
    },
  };
}

/** Where the pivot of a pawl is whose tip is at this angle of the counter, from the axis of that. */
function pivotOf(tip: number): V2 {
  const [c, s] = [Math.cos(tip - FROM), Math.sin(tip - FROM)];
  return [PRESS * Math.cos(tip) + BACK[0] * c - BACK[1] * s, PRESS * Math.sin(tip) + BACK[0] * s + BACK[1] * c];
}
/** The stop is where the pin on a counter has got to at 0. Both counters are the same, so it depends on the uses. */
const stopAt = (uses: number): number => (Math.PI * 5) / 6 + (uses - GRANTS[0].uses) * PITCH;
/** ... and the pin on the counter, which is left a little play */
const pinAt = stopAt(0) - 2 / 47 - GIVE / PRESS;

export default { ...SIZE.s, build } satisfies RigModule;
