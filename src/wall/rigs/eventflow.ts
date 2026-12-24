/**
 * eventflow: a window of time that adds up its events, and stays right when one comes late.
 *
 * An event is a bar with as many teeth as its value. On its way it turns the sum by that many: 3 and
 * 4 make 7. The left hand shows how far the stream is complete. At 10 the window posts its total. The
 * red event happened at 4 and comes after that, and the posted 7 becomes 12. The same event once
 * more is stopped by a bolt that fell when it was counted. At 15 the window closes, and what comes
 * for it then is turned away.
 *
 * What drives what: a chain over two chain wheels carries the bars and never stops. It slips along
 * under a bar that is held, and it is turned round to take back one that was refused. A tumbler
 * pinion swings down onto a bar and passes its teeth on to the sum wheel, tooth by tooth. On the
 * shaft of the time hand sits a cam, and its step pushes the shutter into the way of the bars once
 * the hand has passed 15.
 *
 * Values, sums and times are those of the project's README: 7 at 10, the 5 of time 4 that makes 12,
 * the duplicate, and the 99 that comes after 15. That time stands at 8 in the beginning is made up.
 */
import { circle, sector, slot } from '../build';
import { standoff, strokesRound } from '../machine';
import { Cam, Loop, meshed, pitchRadius, rackOutline, sprocketOutline, sprocketRadius, TAU, type V2 } from '../mechanics';
import { glide, type Kit, lasting, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate, Round } from '../shared';
import { HUE, M } from '../surf';

/** The bars in the order they come. The red one comes twice. */
const EVENTS = [
  { value: 4, teeth: 4 },
  { value: 5, teeth: 5 },
  { value: 5, teeth: 5 },
  { value: 99, teeth: 0 },
] as const;
const [RED, AGAIN, LAST] = [1, 2, 3] as const;
const FIRST = 3;
const POSTED = [FIRST + EVENTS[0].value, FIRST + EVENTS[0].value + EVENTS[1].value] as const;
/** the hand of time: where it begins, when the window ends, and when it closes for good */
const TIME = [8, 10, 15] as const;
/** both dials have this many units in a turn */
const UNITS = 20;

/** how fast the chain runs, and the seconds a bar takes to go with it, or to be stopped by what is in its way */
const SPEED = 92;
const GRIP = 0.8;
/**
 * Seconds a bar takes to the pinion, over it (for each tooth), and away; and seconds the pinion
 * takes to swing down or up.
 */
const COME = 3.2;
const TOOTH = 0.35;
const LEAVE = 1.3;
const SWING = 0.5;
const counting = (i: number) => EVENTS[i]!.teeth * TOOTH;
/** when each bar sets off, and how long those that are refused stand still */
const GO = [0, 5.2, 9.3, 14.5] as const;
const HELD = 1;
const COUNTED = [GO[0] + COME + counting(0), GO[RED] + COME + counting(RED)] as const;
/** time reaches 10 and the total is posted; time goes on to 15; and all is set back for the next round */
const POST = 5.4;
const CLOSE = 12.8;
const RESET = 16.9;
const END = 18.6;
/** The state for a still picture: the late event has been counted and the total is corrected. */
const TELLING = COUNTED[1] + 0.5;

const BASE = 5;
const MODULE = 3;
const PITCH = Math.PI * MODULE;
const SUM: V2 = [72, 38];
const CLOCK: V2 = [-72, 38];
const RING = 49;
const SUM_R = pitchRadius(UNITS, MODULE);
const TUMBLER = { teeth: 12, r: pitchRadius(12, MODULE), down: (-70 * Math.PI) / 180, up: (-50 * Math.PI) / 180 };
const FAR = SUM_R + TUMBLER.r;
const PIN_X = SUM[0] + FAR * Math.cos(TUMBLER.down);
/** the pitch line of the bars' teeth, and the chain they lie on: its links, its two wheels, and how high its plates are */
const RACK = SUM[1] + FAR * Math.sin(TUMBLER.down) - TUMBLER.r;
const LYING = RACK - 19.6;
const LINK = { long: 12.6, n: 42, high: 7, slat: 1.6 };
const WHEEL = { teeth: 7, r: sprocketRadius(7, LINK.long) };
/** (so far apart that the chain closes) */
const CHAIN = { x: (LINK.n * LINK.long - TAU * WHEEL.r) / 4, y: LYING - LINK.high / 2 - LINK.slat - WHEEL.r };
const BAR = 50;
const BODY = RACK - 1.25 * MODULE - LYING;
const HOME = 151;
/** the bolts that remember which events were counted, and how deep they and the shutter come down */
const BOLTS = 0;
const DOWN = 10;

function build(k: Kit): Rig {
  const s = k.still;
  plate(s, 0, 0, 356, 236, { t: BASE });

  // ------------------------------------------------------------------ the two dials
  const FACE = 28;
  const hand = (b: typeof s, z: number, long: number) => {
    b.prism([[-2.4, -10], [2.4, -10], [1.1, long - 5], [0, long], [-1.1, long - 5]], 2.4, M.steelY, { at: [0, 0, z], bevel: 0.6 });
    b.cyl(5.4, z + 4, M.turned, { segs: 16, bevel: 0.8 });
  };
  for (const [[x, y], word] of [[CLOCK, 'time'], [SUM, 'sum']] as const) {
    s.lathe([[RING, FACE - 4], [RING, FACE], [RING - 19, FACE], [RING - 19, FACE - 4]], M.black, { at: [x, y, 0], segs: 46, bevel: 1 });
    s.lathe([[RING - 18.4, FACE - 1], [RING - 18.4, FACE + 1], [RING - 20, FACE + 1], [RING - 20, FACE - 1]], M.turned, { at: [x, y, 0], segs: 38, bevel: 0.5 });
    strokesRound(s, RING - 2, UNITS, 6, { at: [x, y, FACE], ink: M.inks.light, long: 5 });
    [0, 5, 10, 15].forEach((n) => {
      const a = TAU / 4 - (n / UNITS) * TAU;
      s.label(String(n), 10.5, { at: [x + (RING - 13.6) * Math.cos(a), y + (RING - 13.6) * Math.sin(a) - 3.6, FACE], ink: 'light', align: 'center' });
    });
    for (const a of [0.125, 0.375, 0.625, 0.875]) standoff(s, x + (RING - 5) * Math.cos(a * TAU), y + (RING - 5) * Math.sin(a * TAU), BASE, FACE - 4, 3);
    s.label(word, 11, { at: [x, 101, BASE], ink: 'light', align: 'center' });
  }
  // the part of time that belongs to the window, as a bright ring on the left dial
  s.prism(sector(RING - 0.5, RING + 3, -TAU / 4, TAU / 4), FACE - BASE, M.steel, { at: [CLOCK[0], CLOCK[1], BASE], bevel: 0.7 });

  /** the cam turns with the hand: it pushes the shutter down from 15 on, until the next window begins */
  const cam = new Cam((part) => {
    const v = ((part + 0.25) % 1) * UNITS;
    return 14 * ramp(12.8, 14.8, v) * ramp(20, 17, v);
  }, 9, 4.6);
  const clock = k.part(
    (b) => {
      b.prism(cam.outline(80), 7, M.brass, { at: [0, 0, 12], bevel: 0.8, crease: 30 });
      // (it stops short of the numbers, so that the 10 it rests at can be read)
      hand(b, FACE + 2, RING - 20.5);
    },
    { at: [...CLOCK, 0] },
  );
  const sum = k.part(
    (b) => {
      b.gear({ teeth: UNITS, r: SUM_R, t: 7, spokes: 5, hub: 8 }, M.steel, { at: [0, 0, 11], rot: [0, 0, TAU / 4] });
      hand(b, FACE + 2, RING - 9);
      b.teeth = UNITS;
    },
    { at: [...SUM, 0] },
  );
  // the tumbler pinion: its pin rides in a slot round the shaft of the sum
  s.prism(sector(FAR - 8, FAR + 8, TUMBLER.down - 0.3, TUMBLER.up + 0.3), 4, M.black, { at: [...SUM, BASE], bevel: 0.8 });
  s.prism(sector(FAR - 3.4, FAR + 3.4, TUMBLER.down - 0.07, TUMBLER.up + 0.07), 0.4, M.ink, { at: [...SUM, BASE + 4], bevel: 0 });
  const tumbler = k.part((b) => {
    b.gear({ teeth: TUMBLER.teeth, r: TUMBLER.r, t: 7, hub: 6 }, M.brass, { hubSurf: M.turned });
    b.cyl(3, 14, M.rod, { at: [0, 0, -4], segs: 12, bevel: 0.6 });
  });

  // ------------------------------------------------------------------ the chain
  for (const d of [-1, 1]) {
    s.cyl(9, 8, M.black, { at: [d * CHAIN.x, CHAIN.y, BASE - 0.5], segs: 16, bevel: 0 });
    s.cyl(3.2, 27.5, M.rod, { at: [d * CHAIN.x, CHAIN.y, 6], segs: 10, bevel: 0.6 });
  }
  // its upper side slides along a rail, on posts
  const under = CHAIN.y + WHEEL.r - LINK.high / 2;
  s.box(CHAIN.x * 2 - 34, 2.6, 17, M.steelY, { at: [0, under - 1.6, 19.5], bevel: 0.6 });
  s.slab(CHAIN.x * 2 - 34, 9, 12, M.black, { at: [0, CHAIN.y - 1.5, BASE], r: 2 });
  for (const x of [-64, 0, 64]) s.box(7, 8, 9, M.black, { at: [x, under - 6.4, 17], bevel: 0 });
  const loop = new Loop([-1, 1].map((d) => ({ x: d * CHAIN.x, y: CHAIN.y, r: WHEEL.r })));
  const wheels = k.copies(2, (b) => {
    const holes = Array.from({ length: 5 }, (_, i) => circle(2.5, 7.8 * Math.cos((i / 5) * TAU), 7.8 * Math.sin((i / 5) * TAU), 8));
    b.prism(sprocketOutline(WHEEL.teeth, LINK.long, 3), 7, M.steel, { at: [0, 0, 20], holes, bevel: 0.5, crease: 40 });
    b.lathe([[4.8, 26], [4.8, 30], [3, 30], [3, 28]], M.brass, { segs: 14, bevel: 0.6 });
  });
  // every other link lies a little further in front, and all of them carry a slat for the bars
  const links = k.copies(LINK.n, (b) => {
    b.prism(slot(-LINK.long / 2, 0, LINK.long / 2, 0, LINK.high, 4), 2, M.steelY, { at: [0, 0, 28], bevel: 0.6 });
    b.box(LINK.long - 1, LINK.slat + 1, 20, M.gray, { at: [0, -(LINK.high + LINK.slat - 1) / 2, 20], bevel: 0 });
    b.cyl(1.5, 0.9, M.black, { at: [-LINK.long / 2, 0, 29.8], segs: 8, bevel: 0 });
  });
  for (let i = 0; i < LINK.n; i += 2) links.tint(i, HUE.graphite, 0.62);

  // ------------------------------------------------------------------ the signs, and the bars
  // (both are bars that carry a line of text)
  s.slab(272, 29, 8, M.black, { at: [0, -101, BASE], r: 2 });
  const SIGN = { w: 66, h: 20 };
  const signs = new Flips(k, 2 + EVENTS.length, { ...SIGN, px: 13.5, pad: 4.5 });
  signs.at(0, -23.5, -101, 21).at(1, 91.5, -101, 21);
  for (const i of [0, 1]) signs.bars.stretch(i, 8);
  s.label('posted total', 11, { at: [-69, -104.6, BASE + 8], ink: 'light', align: 'right' });
  s.label('event', 11, { at: [48, -104.6, BASE + 8], ink: 'light', align: 'right' });
  // (one more tooth on each bar lies in front of the others and is what its bolt catches)
  const starts = EVENTS.map((_, i) => EVENTS.slice(0, i).reduce((n, e) => n + e.teeth, 0));
  const TEETH = EVENTS.reduce((n, e) => n + e.teeth, 0);
  const teeth = k.copies(TEETH + EVENTS.length, (b) => void b.prism(rackOutline(-PITCH / 2, PITCH / 2, MODULE, 1.25 * MODULE + 0.4), 7, M.steel, { bevel: 0.5, crease: 20 }));
  EVENTS.forEach((e, i) => {
    signs.bars.stretch(2 + i, BAR - SIGN.w, BODY - SIGN.h);
    signs.show(2 + i, `+${e.value}`);
    if (i !== RED && i !== AGAIN) return;
    signs.paint(2 + i, HUE.red);
    for (let q = 0; q < e.teeth; q++) teeth.tint(starts[i]! + q, HUE.red);
    teeth.tint(TEETH + i, HUE.red);
  });
  signs.step(0, true);
  /** the heights of the bolts above the page: each one catches only the bar whose tooth lies there */
  const boltZ = (i: number) => 20 + [0, 1, 1, 2][i]! * 3.6;

  // where they come from, and where the counted ones are kept
  for (const [d, word] of [[-1, 'events'], [1, 'window']] as const) {
    s.box(48, 56, 4, M.black, { at: [d * HOME, RACK - 21, 35], bevel: 1.2 });
    for (const y of [RACK + 5, RACK - 47]) s.box(46, 4, 28, M.black, { at: [d * HOME, y, 19], bevel: 0.7 });
    s.label(word, 10.5, { at: [d * HOME, RACK - 24.5, 37], ink: 'light', align: 'center' });
  }

  // ------------------------------------------------------------------ the shutter and the bolts
  const bars = k.copies(4, (b) => {
    b.box(6, 44, 4, M.steelY, { at: [0, 22, 0], bevel: 0.8 });
    b.cyl(cam.roller, 7, M.turned, { at: [0, 45, -3.5], segs: 14, bevel: 0.6 });
  });
  s.box(24, 12, 20, M.black, { at: [CLOCK[0], RACK + 19, BASE + 10], bevel: 1 });
  s.box(30, 24, 30, M.black, { at: [BOLTS, RACK + 24, BASE + 15], bevel: 1.2 });
  for (const d of [-1, 1]) s.screw(BOLTS + d * 10, RACK + 31, BASE + 30, 2, M.steel);
  s.label('seen', 10.5, { at: [BOLTS, RACK + 17, BASE + 30], ink: 'light', align: 'center' });
  const tipUp = RACK + MODULE + 4;

  // ------------------------------------------------------------------ every part at second c
  /** The turn of the tumbler when the sum stands at `n` and it points this way from there. */
  const rollsAt = (n: number, toward: number) => meshed(TAU / 4 - (n / UNITS) * TAU, UNITS, TUMBLER.teeth, toward);
  // a gap of the tumbler stands this far from its lowest point when it is down, and a tooth of the bar has to be there
  const step = TAU / TUMBLER.teeth;
  const gap = (((-TAU / 4 - rollsAt(FIRST, TUMBLER.down) - step / 2) % step) + step) % step;
  const phase = -gap * TUMBLER.r;
  /** where the middle of a bar is when its first tooth meets the tumbler */
  const meets = (i: number) => PIN_X + phase - ((EVENTS[i]!.teeth - 1) / 2) * PITCH;
  const lean = new Spring(0);

  const place = (i: number, x: number, shown: boolean) => {
    const z = shown ? 0 : -900;
    const e = EVENTS[i]!;
    signs.at(2 + i, x, LYING + BODY / 2, z + 20);
    for (let q = 0; q < e.teeth; q++) teeth.at(starts[i]! + q, x + ((e.teeth - 1) / 2 - q) * PITCH, RACK, z + 11);
    teeth.at(TEETH + i, x + BAR / 2 - 5, RACK - 1, z + boltZ(i) - 1.3, 0.4);
  };
  /** the bolts, from the left: that of the red bar, of the 4, and of the 3 that was counted before */
  const boltX = (i: number) => BOLTS - 6 + i * 6;
  /** where a bar is stopped: the second red one by its bolt, the last one by the shutter */
  const stops = [boltX(0) - 3 - 1.9 - (BAR / 2 - 5), CLOCK[0] - 3 - BAR / 2] as const;
  const trips = stops.map((x) => lasting(HOME + x, SPEED, GRIP));

  const round = new Round(END);
  const spots = [{ x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: 0 }] as const;
  /** how far the chain has run */
  let run = 0;
  function pose(c: number, dt: number, still: boolean): void {
    // the time, the cam, and the shutter that it pushes down
    const v = mix(TIME[0], TIME[1], ramp(POST - 1.3, POST, c)) + (TIME[2] - TIME[1]) * ramp(CLOSE, CLOSE + 1.8, c) + (UNITS + TIME[0] - TIME[2]) * ramp(RESET, END, c);
    const turned = -(v / UNITS) * TAU;
    clock.rotation.z = turned;
    const shut = cam.out(turned, -TAU / 4) - cam.base - cam.roller;
    bars.at(0, CLOCK[0], CLOCK[1] - cam.base - cam.roller - 45 - shut, 15.5);

    // two bars are counted
    let n = FIRST;
    let near = 0;
    for (let i = 0; i <= RED; i++) {
      const t = c - GO[i]!;
      const count = counting(i);
      const over = EVENTS[i]!.teeth * ramp(COME, COME + count, t);
      const from = COME + count + 0.15;
      const x = mix(-HOME, meets(i), glide(t, COME, GRIP)) + over * PITCH + (HOME - meets(i) - EVENTS[i]!.teeth * PITCH) * glide(t - from, LEAVE, GRIP);
      n += over;
      near += ramp(COME - SWING, COME, t) * ramp(from + SWING, COME + count, t);
      place(i, x, t > 0 && t < from + LEAVE);
    }
    n -= (POSTED[1] - FIRST) * ramp(RESET, END, c);
    // two are refused. The chain turns round for each of them, takes it back, and turns round again
    let back = 0;
    for (let j = 0; j < 2; j++) {
      const i = AGAIN + j;
      const [t, d] = [c - GO[i]!, trips[j]!];
      const home = d + HELD;
      place(i, mix(-HOME, stops[j]!, glide(t, d, GRIP) - glide(t - home, d, GRIP)), t > 0 && t < home + d && !still);
      back += ramp(home - 0.3, home + 0.4, t) - ramp(home + d - 0.3, home + d + 0.4, t);
    }

    sum.rotation.z = -(n / UNITS) * TAU;
    const toward = mix(TUMBLER.up, TUMBLER.down, near) + lean.x * (1 - near);
    tumbler.position.set(SUM[0] + FAR * Math.cos(toward), SUM[1] + FAR * Math.sin(toward), 11);
    tumbler.rotation.z = rollsAt(n, toward);

    // (it runs clockwise: the upper side goes to the right)
    run = (run - dt * SPEED * (1 - 2 * back)) % loop.long;
    for (let i = 0; i < LINK.n; i++) {
      const [p, q] = [spots[i % 2]!, spots[1 - (i % 2)]!];
      if (!i) loop.at(run, p);
      loop.at(run + (i + 1) * LINK.long, q);
      links.pose(i, (p.x + q.x) / 2, (p.y + q.y) / 2, i % 2 ? 0.7 : 0, 0, 0, Math.atan2(q.y - p.y, q.x - p.x));
    }
    for (let i = 0; i < 2; i++) {
      // (a gap stands where a link meets the wheel, and each link turns it by one tooth)
      const { s: from, a } = loop.meets(i);
      wheels.pose(i, i ? CHAIN.x : -CHAIN.x, CHAIN.y, 0, 0, 0, a + (((run - from) / LINK.long) * TAU) / WHEEL.teeth);
    }
    // a bolt falls once its event has been counted
    for (let i = 0; i <= 2; i++) {
      const counted = i === 2 ? 1 : ramp(0, 0.7, c - COUNTED[1 - i]!) * ramp(RESET + 0.8, RESET, c);
      bars.at(i + 1, boltX(i), tipUp - DOWN * counted, boltZ(i === 2 ? LAST : 1 - i) + 0.2);
    }

    const reset = c > RESET;
    signs.show(0, reset || c < POST ? '' : String(c < COUNTED[1] ? POSTED[0] : POSTED[1]));
    const met = GO[AGAIN] + trips[0]! - 0.2;
    const late = GO[LAST] + trips[1]! - 0.2;
    signs.show(1, reset ? '' : c > late ? 'too late' : c > GO[LAST] ? '' : c > met ? 'seen before' : c > COUNTED[1] || (c > COUNTED[0] && c < GO[RED] + 1) ? 'counted' : '');
    k.say(
      c > END - 0.4 || c < POST
        ? 'The window adds up what happened from 0 to 10. A 4 arrives.'
        : c < COUNTED[1] + 0.6
          ? `A 5 comes late. It happened at 4, so the posted ${POSTED[0]} becomes ${POSTED[1]}.`
          : c < GO[LAST]
            ? 'The same event comes a second time. It is not added again.'
            : 'An event for this window comes too late. It is turned away.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: CLOCK[0], y: CLOCK[1], z: FACE, w: RING * 2, h: RING * 2, name: 'Time', plain: 'How far the stream is complete. The bright rim is the window, from 0 to 10.', exact: 'watermark = slowest partition - 2; window [0, 10)' });
  k.tell({ x: SUM[0], y: SUM[1], z: FACE, w: RING * 2, h: RING * 2, name: 'Sum', plain: 'A bar with five teeth moves this hand on by five.', exact: '1 tooth = 1 unit; 3 + 4 = 7, + 5 = 12' });
  k.tell({ x: CLOCK[0], y: RACK + 12, z: 24, w: 28, h: 30, name: 'Shutter', plain: 'It comes down at 15. After that, nothing more gets into this window.', exact: 'closes at end + allowed lateness = 10 + 5' });
  k.tell({ x: BOLTS, y: RACK + 22, z: 34, w: 32, h: 34, name: 'Seen', plain: 'A bolt falls for every event that was counted, so the same one cannot count twice.', exact: 'dedup by (partition, offset) and a payload fingerprint' });
  k.tell({ x: 0, y: CHAIN.y + 14, z: 30, w: 236, h: 40, name: 'Events', plain: 'Each bar is one event. The number on it is what it adds.', exact: 'order of arrival, not of event time' });
  k.tell({ x: 0, y: -101, z: 30, w: 272, h: 29, name: 'Posted total', plain: 'The result the window gives out. A late event corrects it.', exact: 'retract 7, then upsert 12' });

  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        round.at = TELLING;
        pose(round.at, 0, true);
        signs.step(0, true);
        return false;
      }
      settled = false;
      const dt = round.step(f.dt);
      // the tumbler comes toward the pointer a little while it is free
      lean.to = f.pointer.over && Math.hypot(f.pointer.x - PIN_X, f.pointer.y - RACK - 20) < 40 ? -0.1 : 0;
      lean.step(f.dt);
      pose(round.at, dt, false);
      signs.step(dt);
      return true;
    },
    press() {
      round.press(0);
    },
  };
}

export default { ...SIZE.s, pace: 2.2, begin: 2.2, build } satisfies RigModule;
