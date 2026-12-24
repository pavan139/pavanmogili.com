/**
 * resilient-agent-runtime: a message that is sent twice and counts once.
 *
 * The outbox keeps a red message, a credit of 7, and sends copies of it round on a chain. In the
 * inbox a copy pushes a slide from one end to the other, and the slide turns the balance from 0 to 7.
 * The receipt drops off the chain on its way back. The outbox still has the message, so it sends it
 * again. But the slide has already gone all the way, so there is nothing left to push, and the
 * balance stays. The second receipt gets home, and the outbox lets go of the message.
 *
 * What drives what: the brass wheel on the motor drives the chain, all the time and evenly. Its upper
 * side carries messages to the right and its lower side brings receipts back. They only lie on it: a
 * message that leans on something stands still, and the chain slides on below it. The slide has a rack
 * of 14 teeth to a turn of the balance, and its way is seven of them.
 *
 * The case and its numbers are the replay in the project's README: seven units, a lost
 * acknowledgment, a second attempt, a duplicate receipt, still seven units.
 */
import { rrect } from '../build';
import { Chain, rail, strokesRound } from '../machine';
import { pitchRadius, rackOutline, rolling, sprocketOutline, sprocketRadius, TAU } from '../mechanics';
import { glide, type Kit, lasting, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate, Round } from '../shared';
import { Grain, HUE, M } from '../surf';

const CREDIT = 7;

const BASE = 5;
const WHEEL = { x: 86, y: 8, teeth: 13, pitch: 14.55 };
/** the wheel of the motor, inside the chain */
const DRIVE = { x: -28, teeth: 8 };
/** the upper and the lower side of the chain */
const [UPPER, LOWER] = [WHEEL.y + 30.4, WHEEL.y - 30.4];
const Z = 15;
const MODULE = 1.85;
const TEETH = 14;
const GEAR = pitchRadius(TEETH, MODULE);
/** seven teeth of the slide */
const WAY = CREDIT * Math.PI * MODULE;
const BLOCK = { w: 44, h: 24, foot: UPPER + 4 };
const FROM = -149;
/** the slide at rest: its buffer, and the line its rack rolls on */
const SLIDE = { x: 66, end: 136, y: BLOCK.foot + 24 };
const TOUCH = SLIDE.x - BLOCK.w / 2;
const DIAL = { x: 133, y: SLIDE.y + GEAR, r: 24.2 };
const SLIP = { w: 44, h: 21, y: LOWER - 16 };
const TRAY = -80;

/** How fast the chain runs, in px a second, and how long it takes until something moves with it (or has slipped to a stop). */
const RUN = 70;
const SOFT = 1;
/** Seconds after a copy sets off: the first one comes up to the slide and pushes it, the second one goes all the way. Then it is taken in. */
const TOUCHES = lasting(TOUCH - FROM, RUN, SOFT);
const PUSH = [TOUCHES - 0.35, TOUCHES + 0.85] as const;
const ENDS = [PUSH[1], lasting(TOUCH + WAY - FROM, RUN, SOFT)] as const;
const TAKEN = 0.8;
/** The receipts: they come out of the plate, and the chain takes them along. The first one falls off halfway, the second one gets home. */
const OUT = 0.7;
const HALF = lasting(WHEEL.x, RUN, SOFT);
const HOME = lasting(WHEEL.x - FROM, RUN, SOFT);
/** Seconds from the start of a round. Each part of the story sets off before the one before it is over: the first receipt, */
const REPLY1 = ENDS[0] + 0.1;
/** ... it lets go of the chain above the tray, */
const DROP = REPLY1 + OUT - 0.1 + HALF - SOFT;
/** ... no receipt has come, so the second copy goes out, and then its receipt; */
const AGAIN = DROP + 0.5;
const REPLY2 = AGAIN + ENDS[1] + 0.1;
/** ... that one is in the outbox, so the message can go. All of it goes back, and the next message takes its place. */
const CLEAR = REPLY2 + OUT + HOME - 1;
const RESET = CLEAR + 0.4;
const END = RESET + 1.6;
const SEND = [0, AGAIN] as const;
const READY = 0.4;
const REPLY = [REPLY1, REPLY2] as const;
/** The state for a still picture: the second copy has come, and the slide has nowhere to go. */
const TELLING = AGAIN + ENDS[1] - 0.12;

/** z at which something is out of sight behind the plate, and where it waits until then */
const AWAY = -34;
const hidden = (z: number) => (z > AWAY ? z : -900);

function build(k: Kit): Rig {
  const s = k.still;
  const hatch = rrect(BLOCK.w + 6, BLOCK.h + 8, 2, TOUCH + WAY, BLOCK.foot + BLOCK.h / 2);
  const exit = rrect(SLIP.w + 6, SLIP.h + 8, 2, WHEEL.x, SLIP.y);
  plate(s, 0, 0, 356, 236, { t: BASE, holes: [hatch, exit] });
  for (const h of [hatch, exit]) s.prism(h, 0.4, M.ink, { bevel: 0 });

  // ------------------------------------------------------------------ the chain
  const chain = new Chain(k, [{ x: WHEEL.x, y: WHEEL.y, teeth: WHEEL.teeth }, { x: -WHEEL.x, y: WHEEL.y, teeth: WHEEL.teeth }], WHEEL.pitch, Z, { wheel: { ...M.gray, g: Grain.turned } });
  for (const d of [-1, 1]) {
    s.cyl(4, Z + 3, M.rod, { at: [d * WHEEL.x, WHEEL.y, BASE], segs: 14, bevel: 0.6 });
    s.cyl(14, 5, M.black, { at: [d * WHEEL.x, WHEEL.y, BASE], segs: 20, bevel: 1 });
  }
  // what the two sides of it run on
  for (const [y, x0, x1] of [[UPPER - 6.5, -50, 50], [LOWER + 6.5, 0, 50]] as const) s.box(x1 - x0, 5, 14, M.black, { at: [(x0 + x1) / 2, y, BASE + 7], bevel: 0.8 });

  const step = chain.loop.long / chain.count;
  const driveY = LOWER + sprocketRadius(DRIVE.teeth, step);
  const drive = k.part(
    (b) => {
      b.prism(sprocketOutline(DRIVE.teeth, step, step * 0.27), 6, M.brass, { at: [0, 0, -3], bevel: 0.5, crease: 40 });
      b.lathe([[6.5, 3], [6.5, 7], [2.6, 7], [0, 6.6]], M.turned, { segs: 16, bevel: 0.6 });
    },
    { at: [DRIVE.x, driveY, Z] },
  );
  s.cyl(19, 5, M.black, { at: [DRIVE.x, driveY, BASE], segs: 26, bevel: 1.2 });
  for (let i = 0; i < 4; i++) s.cyl(1.7, 1, M.steel, { at: [DRIVE.x + 16 * Math.cos((i + 0.5) * TAU / 4), driveY + 16 * Math.sin((i + 0.5) * TAU / 4), BASE + 5], segs: 8, bevel: 0 });
  /** a hinge of the lower side, where it is at the start */
  const hinge = Array.from({ length: chain.count }, (_, i) => chain.loop.at(i * step, { x: 0, y: 0, a: 0 })).find((p) => p.y < WHEEL.y - 20 && Math.abs(p.x) < 40)!.x;

  // ------------------------------------------------------------------ the messages and the receipts
  // (0 is the message that is kept, 1 a copy of it on its way, 2 and 3 are the receipts)
  const blocks = k.copies(4, (b) => {
    b.prism(rrect(BLOCK.w, BLOCK.h - 3, 3), 13, M.white, { at: [0, 0, -6.5], bevel: 1.2, back: true });
    b.box(BLOCK.w - 12, 4, 11, { ...M.steel, p: 0 }, { at: [0, 1.5 - BLOCK.h / 2, 0], bevel: 0.8 });
  });
  for (const i of [0, 1]) blocks.tint(i, HUE.red);
  const words = k.prints(4);
  for (const i of [0, 1]) words.tint(i, M.inks.light);
  const credit = k.print(`credit ${CREDIT}`, 11);
  const message = (i: number, x: number, y: number, z: number) => {
    blocks.at(i, x, y + BLOCK.h / 2, z);
    words.print(i, credit, 11, x, y + BLOCK.h / 2 + 1.5, z + 6.8);
  };
  const done = k.print('receipt', 10.5);
  const receipt = (i: number, x: number, y: number, z: number) => {
    blocks.pose(i + 2, x, y, z, 0, 0, Math.PI);
    words.print(i + 2, done, 10.5, x, y, z + 6.8);
  };

  // ------------------------------------------------------------------ the inbox: the slide and the balance
  rail(s, 114, SLIDE.y - 13, 176, SLIDE.y - 13, { z: BASE, w: 9, h: 5, step: 20 });
  const slide = k.part((b) => {
    const long = SLIDE.end - SLIDE.x;
    b.box(6, BLOCK.h, 14, M.steelY, { at: [3, BLOCK.foot + BLOCK.h / 2 - SLIDE.y, Z], bevel: 1 });
    b.prism(rackOutline(5, long, MODULE, 7), 7, M.steel, { at: [0, 0, 12], bevel: 0.5, crease: 20 });
    b.prism(rrect(long - 5, 12, 1.5, long / 2 + 2.5, -12.5), 9, M.gray, { at: [0, 0, 10.4], bevel: 0.9 });
    for (const x of [16, long - 8]) b.cyl(2, 1, M.steel, { at: [x, -12.5, 19.4], segs: 10, bevel: 0.4 });
  });
  // where the slide comes to rest, and the dial
  s.box(4, 26, 18, M.black, { at: [SLIDE.end + WAY + 2.4, SLIDE.y - 8, BASE + 9], bevel: 0.8 });
  const FACE = 28;
  s.lathe([[DIAL.r, FACE - 4], [DIAL.r, FACE], [DIAL.r - 9.5, FACE], [DIAL.r - 9.5, FACE - 4]], M.black, { at: [DIAL.x, DIAL.y, 0], segs: 32, bevel: 0.8 });
  strokesRound(s, DIAL.r - 1.6, TEETH, 5, { at: [DIAL.x, DIAL.y, FACE], ink: M.inks.light, long: 7, from: -TAU / 4, to: TAU * 0.75 });
  for (const d of [-1, 1]) s.cyl(2.6, FACE - 4 - BASE, M.steel, { at: [DIAL.x + d * 18, DIAL.y + 12, BASE], segs: 8, bevel: 0 });
  s.label(String(CREDIT), 11.5, { at: [DIAL.x + 2.7, DIAL.y + DIAL.r + 2, BASE], align: 'center', ink: 'light' });
  const zero = rolling(0, GEAR, TEETH, -TAU / 4);
  const balance = k.part(
    (b) => {
      b.gear({ teeth: TEETH, r: GEAR, t: 7, hub: 5, spokes: 0 }, M.brass, { at: [0, 0, 12] });
      b.cyl(3.6, FACE + 5, M.turned, { segs: 14, bevel: 0.7 });
      b.in({ rot: [0, 0, -TAU / 4 - zero] }, (q) => void q.prism([[-7, -2], [DIAL.r - 9, -1], [DIAL.r - 5, 0], [DIAL.r - 9, 1], [-7, 2]], 2.2, M.steel, { at: [0, 0, FACE + 1.5], bevel: 0.5 }));
    },
    { at: [DIAL.x, DIAL.y, 0] },
  );

  // ------------------------------------------------------------------ the panels and what they say
  const PANEL = { x: 149, w: 57, top: 32, foot: -112, z: 41.5 };
  const high = PANEL.top - PANEL.foot;
  const deep = PANEL.z - 5 - BASE;
  for (const [d, word] of [[-1, 'outbox'], [1, 'inbox']] as const) {
    s.box(PANEL.w, high, 5, M.black, { at: [d * PANEL.x, PANEL.foot + high / 2, PANEL.z - 2.5], bevel: 1.2 });
    s.box(PANEL.w - 4, 6, deep, M.black, { at: [d * PANEL.x, PANEL.foot + 4, BASE + deep / 2], bevel: 0.6 });
    for (const e of [-1, 1]) {
      // (open at the top: the message that is let go sinks between these two)
      s.box(3.4, 26, deep, M.black, { at: [d * PANEL.x + e * (BLOCK.w / 2 + 2.6), PANEL.top - 14, BASE + deep / 2], bevel: 0.6 });
      for (const y of [PANEL.top - 7, PANEL.foot + 7]) s.cyl(2, 1, M.steel, { at: [d * PANEL.x + e * (PANEL.w / 2 - 7), y, PANEL.z], segs: 10, bevel: 0.4 });
    }
    s.label(word, 13, { at: [d * PANEL.x, 6, PANEL.z], ink: 'light', align: 'center' });
  }
  // the kept message stands between two guides, high enough for its copies to pass below them
  for (const d of [-1, 1]) s.box(3.4, 66, 14, M.black, { at: [FROM + d * (BLOCK.w / 2 + 2.6), PANEL.top + 7, PANEL.z - 12], bevel: 0.8 });
  s.label('sent', 10.5, { at: [-PANEL.x, -44, PANEL.z], ink: 'light', align: 'center', weight: 500 });
  s.label('balance', 10.5, { at: [PANEL.x, -44, PANEL.z], ink: 'light', align: 'center', weight: 500 });
  const signs = new Flips(k, 3, { w: 46, h: 22, px: 15, pad: 3 });
  // (they stand higher than the panels, and so a little nearer to the middle to look centered)
  signs.at(0, 2 - PANEL.x, -66, PANEL.z + 3.5).at(1, PANEL.x - 2, -66, PANEL.z + 3.5).at(2, 26, WHEEL.y, 20);
  s.slab(52, 30, 5, M.ink, { at: [26, WHEEL.y, BASE], r: 2 });

  // the tray for what is lost
  s.box(66, 20, 3, M.black, { at: [0, TRAY - 17, 30], bevel: 1 });
  s.box(66, 3, 24, M.black, { at: [0, TRAY - SLIP.h / 2 - 1.8, 17], bevel: 0.6 });
  for (const d of [-1, 1]) s.box(3, 32, 26, M.black, { at: [d * 32, TRAY - 11, 18], bevel: 0.8 });
  s.label('lost', 11, { at: [0, TRAY - 20.6, 31.5], ink: 'light', align: 'center' });

  // ------------------------------------------------------------------ every part at second c
  const lift = new Spring(0);
  const round = new Round(END);
  function pose(c: number): void {
    // the slide and the lost receipt go back, and the next message comes up
    const back = ramp(RESET, RESET + 1.5, c);
    // the outbox keeps the message until a receipt is home
    const gone = ramp(CLEAR, CLEAR + 1, c) * (1 - ramp(RESET + 0.5, END, c));
    message(0, FROM, BLOCK.foot - 42 * gone + lift.x * (1 - gone), Z + 13);

    // the copies: the first one moves the slide, the second one finds it where it left it
    // (each comes up behind the kept message, just before it sets off)
    const next = c > END - READY;
    const i = next || c < AGAIN - READY ? 0 : 1;
    const t = c - (next ? END : SEND[i]!);
    const x = i
      ? mix(FROM, TOUCH + WAY, glide(t, ENDS[1], SOFT))
      : mix(FROM, TOUCH, glide(t, TOUCHES, SOFT)) + WAY * ramp(...PUSH, t);
    message(1, x, BLOCK.foot, hidden(mix(AWAY, Z, ramp(-READY, 0, t) - ramp(ENDS[i]! - 0.1, ENDS[i]! + TAKEN, t))));
    // (it is not moved before it is touched)
    const pushed = (i ? WAY : Math.max(0, x - TOUCH)) * (1 - back);
    slide.position.set(SLIDE.x + pushed, SLIDE.y, 0);
    balance.rotation.z = rolling(pushed, GEAR, TEETH, -TAU / 4);

    // the receipts
    REPLY.forEach((t0, j) => {
      const u = c - t0;
      const gone = (j ? WHEEL.x - FROM : WHEEL.x) * glide(u - OUT + 0.1, j ? HOME : HALF, SOFT);
      const fall = j ? 0 : ramp(DROP, DROP + 1.1, c);
      // (the lost one goes when all of it goes back, and the other one once it is in the outbox)
      const z = mix(AWAY, Z, ramp(0, OUT, u) * (j ? 1 - ramp(CLEAR + 0.1, CLEAR + 0.9, c) : 1 - back));
      receipt(j, WHEEL.x - gone, mix(SLIP.y, TRAY, fall), hidden(z));
    });

    // the chain never stops (it runs clockwise)
    const way = RUN * (round.n * END + c);
    chain.run(-way);
    drive.rotation.z = -TAU / 4 + ((hinge - way - DRIVE.x) / step) * (TAU / DRIVE.teeth);

    signs.show(0, c < AGAIN + 0.4 ? '1' : '2');
    signs.show(1, c > RESET + 0.4 || c < ENDS[0] - 0.7 ? '0' : String(CREDIT));
    // (what the inbox found out about a message stands there until the next one comes in)
    signs.show(2, c > RESET + 0.4 || c < TOUCHES - 0.8 ? '' : c < AGAIN + ENDS[1] - 1 ? 'new' : 'seen');
    k.say(
      c < REPLY1 + 0.5 || c > END - 0.3
        ? 'A message adds a credit of 7. It pushes the slide, and the balance turns.'
        : c < AGAIN + 2.4
          ? 'Its receipt is lost, so the outbox sends the same message again.'
          : c < REPLY2 + 1.2
            ? 'The slide has moved already. The balance stays at 7.'
            : 'This receipt gets home. Delivered twice, counted once.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: FROM, y: BLOCK.foot + 12, z: 34, w: 50, h: 30, name: 'Kept message', plain: 'The outbox keeps the original until a receipt has come back.', exact: 'Transactional outbox: intent stored with the action' });
  k.tell({ x: -PANEL.x, y: -40, z: 34, w: PANEL.w, h: 142, name: 'Outbox', plain: 'It sends a copy, and sends it again if no receipt comes.', exact: 'Sent until a receipt comes: five attempts at the most, then a dead letter' });
  k.tell({ x: 0, y: WHEEL.y, z: Z, w: 200, h: 70, name: 'Chain', plain: 'The brass wheel drives it. Messages go out above, receipts come back below.', exact: 'Two databases, no transaction across them' });
  k.tell({ x: 26, y: WHEEL.y, z: 31, w: 52, h: 30, name: 'New or seen', plain: 'The inbox looks up every message: is it new, or was it here before.', exact: 'Same key, same payload: a duplicate receipt, no new credit' });
  k.tell({ x: 118, y: SLIDE.y - 8, z: 20, w: 90, h: 28, name: 'Slide', plain: 'The first copy pushes it to the end. A second copy has nothing left to push.', exact: 'Inbox key + payload check: an idempotent effect' });
  k.tell({ x: DIAL.x, y: DIAL.y, z: FACE, w: 54, h: 54, name: 'Balance', plain: 'It turns with the slide, so it moves once.', exact: '7 fictional units, in one transaction with the inbox key' });
  k.tell({ x: PANEL.x, y: -40, z: 34, w: PANEL.w, h: 142, name: 'Inbox', plain: 'It remembers what it has received, and answers a repeat with a receipt only.', exact: 'Duplicate receipt; 12 of 12 defined failure cases pass' });
  k.tell({ x: 0, y: TRAY - 8, z: 30, w: 66, h: 40, name: 'Lost receipt', plain: 'The credit was made, but the outbox cannot know that.', exact: 'Crash between the commit and its acknowledgment' });

  pose(0);
  signs.step(0, true);
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        round.at = TELLING;
        lift.set(0);
        pose(round.at);
        signs.step(0, true);
        return false;
      }
      settled = false;
      const dt = round.step(f.dt);
      // the kept message comes up a little under the pointer
      lift.to = f.pointer.over && f.pointer.x < -120 && f.pointer.y > 30 ? 4 : 0;
      lift.step(f.dt);
      pose(round.at);
      signs.step(dt);
      return true;
    },
    press() {
      round.press(0);
    },
  };
}

export default { ...SIZE.s, pace: 2, begin: 1.6, reach: [170, 57], build } satisfies RigModule;
