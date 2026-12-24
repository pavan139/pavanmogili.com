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
 * What drives what: the motor turns two equal wheels, all the time, and the second one carries a cam.
 * A spring pushes the bar, and the cam holds it back. Once round is one request: the cam lets the bar
 * go as far as the counters let it, brings it back, and holds it. On the way back the pawls slide over
 * the teeth, a second pawl holds each counter, and a finger on the bar pulls the note on. While the cam
 * holds the bar nothing pushes the counters, so that is when the bolt goes in, and when they turn back
 * at the end of a round. The next request follows at once.
 */
import { circle, gearOutline, rrect, slot, soften, spokeHoles, type V2 } from '../build';
import { coil, cylinder, flange, LYING, pivot, rail } from '../machine';
import { Cam, meshed, pawlDrop, ratchetOutline, TAU } from '../mechanics';
import { ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { plate } from '../shared';
import { M, type Surf } from '../surf';

/** The two permissions, and how many writes each of them is good for. */
const GRANTS = [
  { name: 'agent', uses: 3, x: -84 },
  { name: 'helper', uses: 2, x: 92 },
] as const;
/** Seconds for one turn of the cam, which is one request. */
const BEAT = 5;
/**
 * Parts of a turn. The cam lets the bar go, brings it back, and holds it for the rest of the time.
 * After a request that got nowhere the pawls let go meanwhile, the counters turn back, and the pawls fall in again.
 */
const OUT = [0, 0.3] as const;
const HOME = [0.35, 0.67] as const;
const FREE = [0.6, 0.67] as const;
const RENEW = [0.65, 0.95] as const;
const CATCH = [0.93, 1] as const;
/** the bar is all the way out (or it never will be), and the counters have turned */
const TURNED = 0.32;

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
const CAM = { x: 134, y: -66, base: 8, roller: 5, t: 4.4 };
/** The drive: two equal wheels, the motor's and the one that carries the cam. */
const COG = { teeth: 24, r: 34, z: 8.4, t: 2.8 };
const MOTOR = { x: CAM.x - 2 * COG.r, y: CAM.y };
const NOTE = { x: -46, y: -66, w: 138, h: 56, z: 20 };
/** the pen: where it is at rest, and how long the line of one write is */
const PEN = { x: -73, y: -76 };
/** ... and the springy finger beside it, which slides over the slots of the note and pulls it back */
const FINGER = PEN.x - 9;
const INK: Surf = { c: M.inks.dark, r: 0.7, m: 0 };
/** Its line is a dash of this size, drawn as long as the pen has come: how much of an em the dash is long, and how far it stands from the middle of its print. */
const DASH = { px: 30, long: 0.79, up: 0.078 };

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
  // (and the lines in the note, which are type as well)
  const ink = k.prints(digits.length + GRANTS[1].uses);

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
  const camZ = COG.z + COG.t + 0.6;
  const bar = k.part((b) => {
    b.box(barEnd[1] - barEnd[0], BAR.h, 4, M.red, { at: [(barEnd[0] + barEnd[1]) / 2, BAR.y, BAR.z + 2], bevel: 1 });
    for (const g of GRANTS) {
      const p = pivotOf(FROM);
      pivot(b, g.x + p[0], Y + p[1], BAR.z + 4, 2.6, 8);
    }
    // the arm that reaches over the cam, and the roller that hangs from it and runs on the cam's edge
    const x = CAM.x - CAM.base - CAM.roller - STROKE;
    const top = camZ + CAM.t + 0.6;
    b.box(9, BAR.h, top + 4 - BAR.z, M.black, { at: [x, BAR.y, (top + 4 + BAR.z) / 2], bevel: 0.9 });
    b.prism(slot(x, BAR.y, x, CAM.y, 7, 6), 3.6, M.gray, { at: [0, 0, top + 0.8], bevel: 0.9, back: true });
    b.screw(x, BAR.y, top + 4.4, 2.4, M.black);
    b.cyl(CAM.roller, CAM.t + 0.6, M.brass, { at: [x, CAM.y, camZ - 0.2], segs: 20, bevel: 0.6, back: true });
    b.cyl(2.1, 5.2, M.rod, { at: [x, CAM.y, top], segs: 12 });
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
  const cam = new Cam((part) => {
    const turn = (((0.5 - part) % 1) + 1) % 1;
    return STROKE * (1 - ramp(...OUT, turn) + ramp(...HOME, turn));
  }, CAM.base, CAM.roller);
  const disk = k.part((b) => {
    b.prism(cam.outline(60), CAM.t, M.turned, { bevel: 0.8, holes: [circle(3.6, -20, 0)] });
    b.cyl(6.5, CAM.t + 2.6, M.turned, { segs: 20 });
    b.screw(0, 0, CAM.t + 2.6, 3.6, M.black);
  }, { at: [CAM.x, CAM.y, camZ] });
  // the motor's wheel, and the one under the cam (turned, as the cam is: the light on them stays where it is)
  const cogs = k.copies(2, (b) => {
    b.prism(gearOutline(COG.teeth, COG.r), COG.t, M.turned, { holes: [circle(3.4), ...spokeHoles(5, 9.5, 26.5, 2.4, 4)], bevel: 0.7, crease: 26 });
  });
  for (const c of [MOTOR, CAM]) flange(s, c.x, c.y, base, 17, 4, { t: 1.9, balls: 0 });
  s.lathe([[7.4, 0], [7.4, 2], [5, 2], [5, 5], [3.4, 5], [3.4, 4.2], [0, 4.2]], M.brass, { at: [MOTOR.x, MOTOR.y, COG.z + COG.t + 0.1], bevel: 0.6, segs: 24 });

  /** the pawls of the bar, and the ones that hold the counters */
  const pawls = k.copies(4, (b) => void b.prism(soften([[-4.5, 4], [-4.5, -4], [PAWL - 7, -3], [PAWL, 0.6], [PAWL - 1.2, 2], [PAWL - 9, 2.6]], 1.2, 2), 4.6, M.gray, { bevel: 0.6, back: true, holes: [circle(2.7, 0, 0, 12)] }));

  // ------------------------------------------------------------------ the note on its rail
  rail(s, -172, NOTE.y, 26, NOTE.y, { z: base, w: 11, h: 8, step: 46 });
  const note = k.part((b) => {
    for (const x of [-34, 34]) b.box(24, 20, 6, M.black, { at: [x, 0, -7], bevel: 0.8 });
    b.slab(NOTE.w, NOTE.h, 3, M.paper, { at: [0, 0, -3], r: 2, bevel: 0.7 });
    // the slots at its edge that the finger on the bar takes hold of: two of them to a stroke
    for (let i = -2; i < 8; i++) b.box(3, 5, 0.4, INK, { at: [FINGER - NOTE.x + (i * STROKE) / 2, NOTE.h / 2 - 5, 0.1], bevel: 0 });
    // (left of everywhere the pen goes)
    b.label('note', 13, { at: [7 - NOTE.w / 2, 4, 0], weight: 700 });
  });
  const dash = k.print('—', DASH.px, 700);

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
  /** how far round the cam is with the present request, 0 to 1 */
  let turn = 0;
  /** uses that are gone from each counter, and lines in the note */
  let used = 0;
  let canceled = false;
  /** the present request: whether it goes through, and whether it has. One that does not is the last of its round. */
  let passes = true;
  let through = false;
  /** what a tap asked for. Somebody who waits makes the machine a little faster. */
  let wish: 'ask' | 'cancel' | null = null;
  let pace = 1;
  const shut = new Spring(0, 0, 40);
  /** how far each pawl has swung (they follow the teeth softly) */
  const swing = new Float32Array(4).fill(NaN);
  /** the pawl that holds a counter, and the one on the bar: does it ride on the tip of a tooth? */
  const rides = [false, false];

  function next(): void {
    turn -= 1;
    if (!passes) {
      round++;
      used = 0;
    }
    through = false;
    passes = !canceled && GRANTS.every((g) => used < g.uses);
    if (wish === 'ask') wish = null;
  }

  function draw(f: Frame, all: boolean): void {
    disk.rotation.z = turn * TAU;
    cogs.pose(1, CAM.x, CAM.y, COG.z, 0, 0, turn * TAU);
    cogs.pose(0, MOTOR.x, MOTOR.y, COG.z, 0, 0, meshed(turn * TAU, COG.teeth, COG.teeth, Math.PI));
    // the cam lets the bar go, and the counters stop it or go with it
    const free = CAM.base + CAM.roller + STROKE - cam.out(turn * TAU, Math.PI);
    const way = passes ? free : GIVE * (1 - Math.exp(-free / GIVE));
    bar.position.x = way;
    spring.scale.z = (springLong + way) / springLong;

    // at the end of a round the pawls let go, and everything turns back
    const last = !passes && !all;
    const renew = last ? ramp(...RENEW, turn) : 0;
    const off = last ? ramp(...FREE, turn) - ramp(...CATCH, turn) : 0;
    const across = way - PRESS * Math.sin(PITCH / 2);
    const part = through ? 0 : Math.asin(across / PRESS) + PITCH / 2;
    const angle = (used * PITCH + part) * (1 - renew);
    // (a pawl clicks when it falls off a tooth: the one that holds on the way out, the other on the way back)
    const tipAt = -Math.PI / 2 + Math.asin(across / PRESS);
    [HOLD, tipAt].forEach((a, i) => {
      const deep = pawlDrop(angle + PHASE, TEETH, DEEP, a);
      if (rides[i] && deep > 2.5 && passes) k.note?.('latch', GRANTS[i]!.x, Y, i ? 0.3 : 0.5);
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
      if (Math.abs(a - Math.PI / 2) > PITCH * 0.9) return void ink.at(i, 0, 0, -900, 0);
      ink.print(i, d.print, 19, 0, 0, 0);
      const drop = ink.y[i * 4 + 3]!;
      const out = 26 + drop;
      ink.pose(i, g.x + out * Math.cos(a), Y + out * Math.sin(a), wheelZ + 8.3, 0, 0, a - Math.PI / 2);
    });

    // the note goes back with the bar, and the line grows under the pen
    const gone = through ? used - 1 + (1 - way / STROKE) : used;
    note.position.set(NOTE.x - gone * STROKE * (1 - renew), NOTE.y, NOTE.z);
    for (let i = 0; i < GRANTS[1].uses; i++) {
      const done = i < used ? 1 - renew : i === used && passes ? way / STROKE : 0;
      const long = Math.max(0, done * STROKE - 3);
      const j = digits.length + i;
      if (long < 1) {
        ink.at(j, 0, 0, -900, 0);
        continue;
      }
      ink.print(j, dash, DASH.px, note.position.x + PEN.x - NOTE.x + i * STROKE + long / 2, PEN.y + DASH.up * DASH.px, NOTE.z + 0.3);
      ink.stretch(j, (long * (dash.w + 2 * dash.pad)) / DASH.long - 1, (dash.top + dash.bot + 2 * dash.pad) * DASH.px - 1);
    }

    const near = f.pointer.over && f.pointer.x < far + 24 && Math.abs(f.pointer.y - Y) < 26;
    shut.to = canceled ? 1 : near && !all ? 0.16 : 0;
    const inn = all ? shut.set(shut.to).x : shut.step(f.dt);
    bolt.position.x = GRANTS[0].x - mix(58, 46.4, inn);

    // One line for each main step, or they would follow each other too fast to be read. A round begins
    // when the counters turn back, and every second one with how much the two permissions are good for.
    const again = last && turn > FREE[0];
    const spent = again ? 0 : used;
    const [a, h] = [GRANTS[0].uses - spent, GRANTS[1].uses - spent];
    k.say(
      canceled && h ? `The agent’s permission was revoked, so the helper’s ${h > 1 ? `${h} remaining uses are` : 'last use is'} blocked too.`
      : canceled ? 'The agent’s permission was revoked, and the helper’s quota is used up.'
      : !h ? `The helper’s quota is used up. The agent still has ${a} left.`
      : (round + Number(again)) % 2 && spent <= Number(through) ? `Quota: ${GRANTS[0].uses} writes for the agent, ${GRANTS[1].uses} for its helper.`
      : 'Each write by the helper is charged to both quotas.',
    );
  }

  // ------------------------------------------------------------------ what the parts are, for whoever points at them
  k.tell({ x: (barEnd[0] + barEnd[1]) / 2, y: BAR.y, z: BAR.z + 4, w: barEnd[1] - barEnd[0], h: 22, name: 'The request', plain: 'Updates both quotas and writes the line in one step, or does nothing.', exact: 'Nonce, quotas and effect share one transaction' });
  k.tell({ x: GRANTS[0].x, y: Y, z: wheelZ + 10, w: R * 1.8, h: R * 1.8, name: 'The agent’s permission', plain: 'A signed permission, where each write costs one use.', exact: 'A capability: HMAC-SHA256 claims, quota kept by the host' });
  k.tell({ x: GRANTS[1].x, y: Y, z: wheelZ + 10, w: R * 1.8, h: R * 1.8, name: 'The helper’s permission', plain: 'A narrower permission derived from the agent’s. Its uses are charged to both.', exact: 'attenuate(): a child narrows, and charges every ancestor' });
  k.tell({ x: far - 2, y: Y + 4, z: boltZ, w: 34, h: 40, name: 'Cancel', plain: 'Revokes the agent’s permission, which also stops the helper.', exact: 'Revocation: a child works while all its ancestors are active' });
  k.tell({ x: -72, y: NOTE.y, z: NOTE.z, w: 196, h: NOTE.h, name: 'The note', plain: 'The resource being written. A denied request changes nothing in it.', exact: 'A storage failure rolls back the whole call' });
  k.tell({ x: MOTOR.x - 1, y: MOTOR.y, z: COG.z + COG.t, w: 66, h: 72, name: 'The motor’s wheel', plain: 'Runs continuously and drives the wheel beside it.', exact: `${COG.teeth} teeth each, so one turn is one request` });
  k.tell({ x: CAM.x, y: CAM.y, z: camZ + CAM.t, w: 72, h: 72, name: 'The cam', plain: 'One turn per request. It releases the bar but never pushes it.', exact: 'A spring drives, the cam returns' });

  let first = true;
  return {
    update(f) {
      if (f.calm) {
        // the helper has written, the agent's permission was canceled, and a second request got nowhere
        turn = 0;
        round = 1;
        used = 1;
        canceled = true;
        passes = through = false;
        draw(f, true);
        return false;
      }
      pace = ease(pace, wish ? 1.7 : 1, 4, f.dt);
      turn += (f.dt * pace) / BEAT;
      if (turn >= 1) next();
      if (passes && !through && turn > TURNED) {
        through = true;
        used++;
      }
      // the bolt goes in when the counters have turned, and comes out before they turn back
      if (!passes && turn > FREE[0]) canceled = false;
      else if (!canceled && turn < 0.9 && (through || !passes) && (wish === 'cancel' || (through && round % 2 === 1 && used === 1 && turn > HOME[1] - 0.12))) {
        canceled = true;
        wish = null;
      }
      draw(f, first);
      first = false;
      return true;
    },
    /** A tap on the bolt cancels the agent's permission, and one anywhere else calls for the next request. */
    press(x, y) {
      wish = x < far + 24 && y > 0 ? 'cancel' : 'ask';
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

export default { ...SIZE.s, pace: 2, begin: 0.6, build } satisfies RigModule;
