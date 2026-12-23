/**
 * resilient-agent-runtime: a message that is sent twice and counts once.
 *
 * The outbox on the left keeps a red message, a credit of 7, and sends copies of it along the upper
 * rail. The cut of the top edge is the message's id. The inbox lowers five pins onto it: the first
 * time they are loose and take the shape, a lever locks them, and the balance turns from 0 to 7.
 * The receipt starts back on the lower rail, but a trapdoor opens under it and it is lost. The
 * outbox still has the message, so it sends it again. Now the locked pins fit the cut, so the
 * inbox knows it: the balance does not turn, and the second receipt gets home and clears the
 * outbox.
 *
 * The case and its numbers are the replay in the project's README: seven units, a lost
 * acknowledgment, a second attempt, a duplicate receipt, still seven units.
 */
import type { V2 } from '../build';
import { rrect } from '../build';
import { SIZE, clamp, mix, ramp, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips, Round } from '../shared';
import { M } from '../surf';

const CREDIT = 7;
/** The cut of the message: how high its edge stands under each pin. */
const CUT = [5, 12, 8, 3, 10] as const;
const PITCH = 10;

/** Seconds from the start of a round: when the two deliveries leave, and when all goes back. */
const SEND = [0.4, 7.6] as const;
const RESET = 17.3;
const END = 18.5;
/** seconds a delivery takes to come up onto the rail, and to go down from it */
const RISE = 1.1;
/** Seconds after a delivery left: it is under the pins, they are down on it, they let go of it. */
const RIDE = 1.9;
const READ = RIDE + 0.7;
/** (the second time they stay down longer, so that there is time to see that they fit) */
const FREE = [READ + 0.9, READ + 1.8] as const;
/** seconds the lever takes to lock the pins */
const LOCK = 0.6;
/** When the two receipts leave. The first gets as far as the trapdoor, the second gets home. */
const REPLY = [SEND[0] + FREE[0] + 0.5, SEND[1] + FREE[1] + 0.5] as const;
const HALFWAY = 1.2;
const HOME = 1.9;
const TRAP = REPLY[0] + HALFWAY;
/** when the first one lies in the tray */
const LOST = TRAP + 1.4;
const CLEAR = REPLY[1] + HOME - 0.1;
/** The state for a still picture: the second delivery is under the pins, and they fit. */
const TELLING = SEND[1] + READ + 0.7;

const OUT = { x: -139, w: 78 };
const IN = { x: 131, w: 94 };
/** the two rails, the foot of the boxes, and the front of their plates */
const DECK = 41;
const LOW = -21;
const FOOT = -106;
const FRONT = 46;
/** the trapdoor: two flaps, hinged at both ends of a gap in the lower rail */
const GAP = { x: -4, w: 60 };
const FLOOR = -92;
/** z of the copies, the kept message and the receipts, and where they are out of sight behind the wall */
const Z = { copy: 5, kept: 22, receipt: 26, away: -34 };
/** (what is all the way there waits much farther back, or it would be heard to jump to where it comes in) */
const hidden = (z: number) => (z > Z.away ? z : -900);

/** the head with the pins: its height when it is up and down, and how far loose pins hang below it */
const HEAD = { up: 94, down: 80, reach: 17 };
/** height of a message without its cut */
const BODY = 21;

function build(k: Kit): Rig {
  const s = k.still;

  // ------------------------------------------------------------------ base, boxes and their windows
  s.box(360, 13, 44, M.graphite, { at: [0, FOOT - 6.5, 22], bevel: 1.4 });
  const tall = DECK - FOOT;
  const DRUM = -53;
  const drum = rrect(53, 46, 3, 0, DRUM);
  for (const { x, w, windows, open } of [
    { ...OUT, windows: [rrect(56, 26, 3, 0, LOW + 10.5), drum], open: 1 },
    { ...IN, windows: [drum], open: -1 },
  ]) {
    s.box(w, tall, 3, M.ink, { at: [x, FOOT + tall / 2, 1.5], bevel: 0.6 });
    s.prism(rrect(w, tall, 4, 0, FOOT + tall / 2), FRONT - 40, M.graphite, { at: [x, 0, 40], holes: windows, bevel: 1.2 });
    s.prism(rrect(59, 52, 5, 0, DRUM), 2.4, M.steel, { at: [x, 0, FRONT], holes: [drum], bevel: 0.8 });
    // the side toward the other box has a door for the receipts
    s.box(4, tall - 2, 38, M.ink, { at: [x - open * (w / 2 - 2.5), FOOT + tall / 2, 21], bevel: 0.6 });
    s.box(4, DECK - 6 - LOW - 24, 38, M.ink, { at: [x + open * (w / 2 - 2.5), (DECK - 4 + LOW + 24) / 2, 21], bevel: 0.6 });
    s.box(4, LOW - 6 - FOOT, 38, M.ink, { at: [x + open * (w / 2 - 2.5), (LOW - 6 + FOOT) / 2, 21], bevel: 0.6 });
    // the lid leaves a slot for each lane of messages
    for (const [z0, z1] of open > 0 ? [[2, 4], [20, 21.5], [38, 40]] : [[2, 4], [21, 40]]) s.box(w - 4, 3, z1! - z0!, M.ink, { at: [x, DECK - 2, (z0! + z1!) / 2], bevel: 0.4 });
    for (const d of [-1, 1]) s.screw(x + d * (w / 2 - 7), FOOT + 8, FRONT, 3, M.steel);
  }
  s.label('outbox', 13, { at: [OUT.x, 20, FRONT], ink: 'light', align: 'center' });
  s.label('inbox', 13, { at: [IN.x, 20, FRONT], ink: 'light', align: 'center' });
  s.label('sent', 11, { at: [OUT.x, -91, FRONT], ink: 'light', align: 'center', weight: 500 });
  s.label('balance', 11, { at: [IN.x, -91, FRONT], ink: 'light', align: 'center', weight: 500 });

  // ------------------------------------------------------------------ the bridge between them
  const [x0, x1] = [OUT.x + OUT.w / 2, IN.x - IN.w / 2];
  const [g0, g1] = [GAP.x - GAP.w / 2, GAP.x + GAP.w / 2];
  s.box(x1 - x0 + 8, 5, 16, M.steel, { at: [(x0 + x1) / 2, DECK - 2.5, 12], bevel: 1 });
  for (const [a, b] of [[OUT.x - 32, g0], [g1, x1 + 4]] as const) s.box(b - a, 4.4, 15, M.steel, { at: [(a + b) / 2, LOW - 2.2, Z.receipt + 6.5], bevel: 1 });
  const joints = [x0, g0, g1, x1];
  joints.forEach((x, i) => {
    s.rod([x, LOW - 3, 3], [x, DECK - 3, 3], 2, M.rod, { segs: 10 });
    const next = joints[i + 1];
    if (next !== undefined) s.rod([x, i % 2 ? DECK - 3 : LOW - 3, 3], [next, i % 2 ? LOW - 3 : DECK - 3, 3], 1.6, M.rod, { segs: 10 });
  });
  for (const x of [g0, g1]) s.cyl(4.4, 42, M.rod, { at: [x, LOW - 2.2, 0], segs: 16 });

  // the tray for what is lost
  s.box(68, 15, 3, M.steel, { at: [GAP.x, FOOT + 7.5, 42.5], bevel: 0.9 });
  s.box(68, 2.5, 42, M.steel, { at: [GAP.x, FLOOR - 1.3, 21], bevel: 0.6 });
  for (const d of [-1, 1]) s.box(3, 31, 44, M.steel, { at: [GAP.x + d * 34, FOOT + 15.5, 22], bevel: 0.9 });
  s.label('lost', 11, { at: [GAP.x, FOOT + 3.5, 44], align: 'center' });

  // ------------------------------------------------------------------ the message
  // a cut plate in a steel shoe, which slides on y = 0
  const cut: V2[] = [[-28, 4], [28, 4]];
  for (let i = CUT.length - 1; i >= 0; i--) {
    const x = (i - (CUT.length - 1) / 2) * PITCH;
    const y = BODY + CUT[i]!;
    cut.push([i === CUT.length - 1 ? 28 : x + 2.8, y], [i ? x - 2.8 : -28, y]);
  }
  const KEPT = 0;
  const COPY = 1;
  const messages = k.copies(2, (b) => {
    b.prism(cut, 11, M.red, { at: [0, 0, 1], bevel: 1, back: true });
    b.box(53, 5, 13, M.steel, { at: [0, 2.6, 6.5], bevel: 1.1 });
  });
  const credits = k.prints(2, 'light');
  const credit = k.print(`credit ${CREDIT}`, 11.5);
  const message = (i: number, x: number, y: number, z: number) => {
    messages.at(i, x, y, z);
    credits.print(i, credit, 11.5, x, y + 14.5, z + 12.3);
  };

  // ------------------------------------------------------------------ the receipts
  const receipts = k.copies(2, (b) => {
    b.prism(rrect(48, 17, 8, 0, 12), 13, M.white, { bevel: 1.2, back: true });
    b.box(29, 4.2, 12, M.steel, { at: [0, 2.2, 6.3], bevel: 1 });
  });
  const lines = k.prints(2, 'dark');
  const line = k.print('receipt', 10.5);
  const receipt = (i: number, x: number, y: number, z: number) => {
    receipts.at(i, x, y, z);
    lines.print(i, line, 10.5, x, y + 12, z + 13.2);
  };
  const flaps = k.copies(2, (b) => void b.box(GAP.w / 2 - 0.6, 4.4, 15, M.steel, { at: [GAP.w / 4 - 0.3, 0, 0], bevel: 1 }));

  // ------------------------------------------------------------------ the pins
  // a back plate over each box, and two rods in front of it: one pair guides the head
  s.prism(rrect(IN.w, 78, 5, IN.x, DECK + 36), 5, M.graphite, { bevel: 1.2 });
  s.prism(rrect(OUT.w, 62, 5, OUT.x, DECK + 28), 5, M.graphite, { bevel: 1.2 });
  for (const d of [-1, 1]) {
    s.rod([IN.x + d * 39, DECK - 4, 27], [IN.x + d * 39, 106, 27], 3.2, M.rod, { segs: 14 });
    s.cyl(4.6, 34, M.ink, { at: [IN.x + d * 39, 107, 2], segs: 16 });
    s.rod([OUT.x + d * 33, DECK - 4, 28], [OUT.x + d * 33, DECK + 40, 28], 2.4, M.rod, { segs: 12 });
    s.cyl(3.6, 32, M.ink, { at: [OUT.x + d * 33, DECK + 41, 2], segs: 14 });
  }
  const head = k.part((b) => {
    b.box(66, 10, 30, M.steel, { at: [0, 0, 4], bevel: 1.2 });
    for (const d of [-1, 1]) b.rod([d * 39, -7, 13], [d * 39, 7, 13], 6.4, M.turned, { segs: 20 });
  });
  const pins = k.copies(CUT.length, (b) => {
    b.rod([0, 0, 0], [0, 24, 0], 2.3, M.rod, { segs: 12 });
    b.rod([0, 23, 0], [0, 28, 0], 4, M.white, { segs: 16 });
  });
  const lever = k.part(
    (b) => {
      b.cyl(4.4, 5, M.rod, { segs: 18 });
      b.prism(rrect(5, 19, 2.4, 0, 9.5), 3.4, M.ink, { at: [0, 0, 1], bevel: 0.8 });
    },
    { at: [27, 0, 19] },
    head,
  );

  // ------------------------------------------------------------------ what the two boxes count
  const counts = new Flips(k, 2, { w: 48, h: 42, px: 30 });
  counts.at(0, OUT.x, DRUM, 21).at(1, IN.x, DRUM, 21);
  const verdict = new Flips(k, 1, { w: 58, h: 17, px: 11.5 });
  verdict.at(0, IN.x, LOW + 11, 57);
  s.box(70, 23, 7, M.ink, { at: [IN.x, LOW + 11, FRONT + 2.5], bevel: 1 });
  for (const d of [-1, 1]) s.box(3.2, 21, 20, M.steelY, { at: [IN.x + d * 32, LOW + 11, 57], bevel: 0.9 });

  // ------------------------------------------------------------------ every part at second c
  const lift = new Spring(0);
  const dip = new Spring(0);
  /** z of a receipt: it comes from behind the wall just before it leaves the inbox */
  const out = (since: number, c: number) => hidden(mix(Z.away, Z.receipt, ramp(-0.9, -0.1, since) * ramp(RESET + 1, RESET, c)));
  function pose(c: number): void {
    const second = c >= SEND[1] - RISE - 0.1;
    const t = c - SEND[second ? 1 : 0];
    const free = FREE[second ? 1 : 0];

    // the outbox keeps the message until a receipt is home
    const gone = ramp(CLEAR, CLEAR + 0.9, c) * ramp(END, END - 1, c);
    message(KEPT, OUT.x, DECK - 40 * gone + lift.x * (1 - gone), Z.kept);
    // a copy comes up behind it, rides across, and goes down into the inbox once it is read. Then it
    // is taken back behind the wall: 0 is out of sight there, 1 is up on the rail
    const done = free + RISE;
    const since = t > done ? (second ? c - RESET : 0) : second && t < 0 ? t + RISE + 0.1 : done - t;
    const level = clamp(since / RISE);
    message(COPY, t > done ? OUT.x : mix(OUT.x, IN.x, ramp(0, RIDE, t)), DECK - 40 * ramp(1, 0.32, level), hidden(mix(Z.away, Z.copy, ramp(0, 0.5, level))));

    // the pins: loose the first time, locked from then on
    const down = ramp(RIDE - 0.15, READ, t) * ramp(free + 0.5, free - 0.3, t);
    const y = mix(HEAD.up, HEAD.down, down) - dip.x * (1 - down);
    head.position.set(IN.x, y, 14);
    const locked = SEND[0] + READ;
    for (let i = 0; i < CUT.length; i++) {
      const edge = DECK + BODY + CUT[i]!;
      // how far this pin is pushed up when the head is all the way down
      const full = edge - (HEAD.down - HEAD.reach);
      const loose = RESET + LOCK * 0.6 + i * 0.05;
      const up = c < locked ? clamp(edge - (y - HEAD.reach), 0, full) : full * ramp(loose + 0.6, loose, c);
      pins.at(i, IN.x + (i - (CUT.length - 1) / 2) * PITCH, y - HEAD.reach + up, 11.5);
    }
    lever.rotation.z = (Math.PI / 2) * ramp(locked, locked + LOCK, c) * ramp(RESET + LOCK, RESET, c);

    // the first receipt sinks through the trapdoor, the second gets home
    const first = c - REPLY[0];
    const last = c - REPLY[1];
    const sunk = (LOW - FLOOR) * ramp(TRAP, LOST, c);
    receipt(0, mix(IN.x, GAP.x, ramp(0, HALFWAY, first)), LOW - sunk, out(first, c));
    receipt(1, mix(IN.x, OUT.x, ramp(0, HOME, last)), LOW, out(last, c));
    // The flaps give way under it. Its foot is 15.5 px from their hinges, and its round ends need a
    // little more room the deeper it is. They close behind it while it is set down in the tray
    const open = Math.min(Math.PI / 2, Math.atan2(sunk, 15.5 - 0.35 * sunk)) * ramp(LOST + 0.6, LOST - 0.35, c);
    flaps.pose(0, g0, LOW - 2.2, Z.receipt + 6.5, 0, 0, -open);
    flaps.pose(1, g1, LOW - 2.2, Z.receipt + 6.5, 0, Math.PI, open);

    const over = c > RESET;
    counts.show(0, over || c < SEND[0] + 0.3 ? '0' : c < SEND[1] + 0.3 ? '1' : '2');
    counts.show(1, over || c < locked + 0.4 ? '0' : String(CREDIT));
    verdict.show(0, t < READ || t > free + 1 ? '' : second ? 'match' : 'new');
  }
  pose(0);
  counts.step(0, true);

  const clock = new Round(END);
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        clock.at = TELLING;
        pose(clock.at);
        counts.step(0, true);
        verdict.step(0, true);
        return false;
      }
      settled = false;
      const dt = clock.step(f.dt);
      const { x, over } = f.pointer;
      lift.to = over && x < x0 ? 4 : 0;
      dip.to = over && x > x1 ? 3 : 0;
      lift.step(f.dt);
      dip.step(f.dt);
      pose(clock.at);
      counts.step(dt);
      verdict.step(dt);
      return true;
    },
    press() {
      clock.press(SEND[0]);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
