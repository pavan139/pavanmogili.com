/**
 * eventflow: a window of time that adds up its events, and stays right when one comes late.
 *
 * An event is a bar with as many teeth as its value. On its way it turns the sum by that many: 3 and
 * 4 make 7. The left hand shows how far the stream is complete. At 10 the window posts its total. The
 * red event happened at 4 and comes after that, and the posted 7 becomes 12. The same event once
 * more is stopped by a bolt that fell when it was counted. At 15 the window closes, and what comes
 * for it then is turned away.
 *
 * What drives what: the belt carries the bars. A tumbler pinion swings down onto a bar and passes
 * its teeth on to the sum wheel, tooth by tooth. On the shaft of the time hand sits a cam, and its
 * step pushes the shutter into the way of the bars once the hand has passed 15.
 *
 * Values, sums and times are those of the project's README: 7 at 10, the 5 of time 4 that makes 12,
 * the duplicate, and the 99 that comes after 15. That time stands at 8 in the beginning is made up.
 */
import { rrect, sector } from '../build';
import { bearing, standoff, strokesRound } from '../machine';
import { Cam, Loop, meshed, pitchRadius, rackOutline, TAU, type V2 } from '../mechanics';
import { type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, plate, Round } from '../shared';
import { HUE, M } from '../surf';

const EVENTS = [
  { value: 4, teeth: 4 },
  { value: 5, teeth: 5 },
  { value: 99, teeth: 0 },
] as const;
const RED = 1;
const FIRST = 3;
const POSTED = [FIRST + EVENTS[0].value, FIRST + EVENTS[0].value + EVENTS[1].value] as const;
/** the hand of time: where it begins, when the window ends, and when it closes for good */
const TIME = [8, 10, 15] as const;
/** both dials have this many units in a turn */
const UNITS = 20;

/** Seconds a bar takes to the pinion, over it, and away; and seconds the pinion takes to swing down or up. */
const COME = 2.5;
const COUNT = 1.8;
const LEAVE = 1.7;
const SWING = 0.55;
const [GO4, GO5, AGAIN, GO99] = [0.4, 7.4, 14.2, 21.4];
const POST = 6.4;
const CLOSE = 18.9;
const STOPS = [{ t: AGAIN, d: 1.7 }, { t: GO99, d: 1.2 }] as const;
const LEAN = 1.7;
const RESET = 27.6;
const END = 30.4;
/** The state for a still picture: the late event has been counted and the total is corrected. */
const TELLING = GO5 + COME + COUNT + 0.5;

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
/** the pitch line of the bars' teeth, and the belt they lie on */
const RACK = SUM[1] + FAR * Math.sin(TUMBLER.down) - TUMBLER.r;
const BELT = { x: 111, r: 9, thick: 2.4, y: RACK - 31 };
const LYING = BELT.y + BELT.r + BELT.thick;
const BAR = 50;
const BODY = RACK - 1.25 * MODULE - LYING;
const HOME = 150;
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
    s.lathe([[RING, FACE - 4], [RING, FACE], [RING - 19, FACE], [RING - 19, FACE - 4]], M.black, { at: [x, y, 0], segs: 48, bevel: 1 });
    s.lathe([[RING - 18.4, FACE - 1], [RING - 18.4, FACE + 1], [RING - 20, FACE + 1], [RING - 20, FACE - 1]], M.turned, { at: [x, y, 0], segs: 44, bevel: 0.5 });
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

  // ------------------------------------------------------------------ the belt
  for (const d of [-1, 1]) {
    s.cyl(BELT.r, 24, M.steel, { at: [d * BELT.x, BELT.y, 8], segs: 24, bevel: 0.8 });
    bearing(s, 6.4, 2.8, 3, { at: [d * BELT.x, BELT.y, 32], balls: 0 });
    s.cyl(2.8, 28, M.rod, { at: [d * BELT.x, BELT.y, 8], segs: 12, bevel: 0.6 });
  }
  s.slab(BELT.x * 2 - 28, 13, 12, M.black, { at: [0, BELT.y, BASE], r: 2 });
  const loop = new Loop([-1, 1].map((d) => ({ x: d * BELT.x, y: BELT.y, r: BELT.r + BELT.thick / 2 })));
  const line = (r: number) => rrect(BELT.x * 2 + r * 2, r * 2, r, 0, BELT.y, 9);
  s.prism(line(BELT.r + BELT.thick), 20, M.rubber, { at: [0, 0, 10], bevel: 0.5, crease: 40, holes: [line(BELT.r)] });
  const CLEATS = 36;
  const cleats = k.copies(CLEATS, (b) => void b.box(2.4, BELT.thick + 0.8, 20.8, M.gray, { bevel: 0.5 }));

  // ------------------------------------------------------------------ the bars
  const bodies = k.copies(EVENTS.length, (b) => void b.box(BAR, BODY, 20, M.white, { at: [0, LYING + BODY / 2, 20], bevel: 1.2 }));
  // (one more tooth on each bar lies in front of the others and is what its bolt catches)
  const starts = EVENTS.map((_, i) => EVENTS.slice(0, i).reduce((n, e) => n + e.teeth, 0));
  const TEETH = EVENTS.reduce((n, e) => n + e.teeth, 0);
  const teeth = k.copies(TEETH + EVENTS.length, (b) => void b.prism(rackOutline(-PITCH / 2, PITCH / 2, MODULE, 1.25 * MODULE + 0.4), 7, M.steel, { bevel: 0.5, crease: 20 }));
  bodies.tint(RED, HUE.red);
  for (let q = 0; q < EVENTS[RED].teeth; q++) teeth.tint(starts[RED]! + q, HUE.red);
  teeth.tint(TEETH + RED, HUE.red);
  const dark = k.prints(2, 'dark');
  const light = k.prints(1, 'light');
  const words = EVENTS.map((e) => k.print(`+${e.value}`, 12.5));
  const boltZ = (i: number) => 20 + i * 3.6;

  // where they come from, and where the counted ones are kept
  for (const [d, word] of [[-1, 'events'], [1, 'window']] as const) {
    s.box(48, 56, 4, M.black, { at: [d * HOME, RACK - 21, 35], bevel: 1.2 });
    for (const y of [RACK + 5, RACK - 47]) s.box(48, 4, 28, M.black, { at: [d * HOME, y, 19], bevel: 0.7 });
    s.label(word, 10.5, { at: [d * HOME, RACK - 24.5, 37], ink: 'light', align: 'center' });
  }

  // ------------------------------------------------------------------ the shutter and the bolts
  const bars = k.copies(EVENTS.length + 1, (b) => {
    b.box(6, 44, 4, M.steelY, { at: [0, 22, 0], bevel: 0.8 });
    b.cyl(cam.roller, 7, M.turned, { at: [0, 45, -3.5], segs: 14, bevel: 0.6 });
  });
  s.box(24, 12, 20, M.black, { at: [CLOCK[0], RACK + 19, BASE + 10], bevel: 1 });
  s.box(30, 24, 30, M.black, { at: [BOLTS, RACK + 24, BASE + 15], bevel: 1.2 });
  for (const d of [-1, 1]) s.screw(BOLTS + d * 10, RACK + 31, BASE + 30, 2, M.steel);
  s.label('seen', 10.5, { at: [BOLTS, RACK + 17, BASE + 30], ink: 'light', align: 'center' });
  const tipUp = RACK + MODULE + 4;

  // ------------------------------------------------------------------ the signs
  s.slab(272, 29, 8, M.black, { at: [0, -101, BASE], r: 2 });
  const signs = new Flips(k, 2, { w: 66, h: 20, px: 13.5, pad: 4.5 });
  signs.at(0, -23.5, -101, 21).at(1, 91.5, -101, 21);
  s.label('posted total', 11, { at: [-69, -104.6, BASE + 8], ink: 'light', align: 'right' });
  s.label('event', 11, { at: [48, -104.6, BASE + 8], ink: 'light', align: 'right' });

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
    bodies.at(i, x, 0, z);
    for (let q = 0; q < e.teeth; q++) teeth.at(starts[i]! + q, x + ((e.teeth - 1) / 2 - q) * PITCH, RACK, z + 11);
    teeth.at(TEETH + i, x + BAR / 2 - 5, RACK - 1, z + boltZ(i) - 1.3, 0.4);
    (i === RED ? light : dark).print(i === RED ? 0 : i >> 1, words[i]!, 12.5, x, LYING + BODY / 2, z + 30.3);
  };

  const round = new Round(END);
  const spot = { x: 0, y: 0, a: 0 };
  function pose(c: number): void {
    // the time, the cam, and the shutter that it pushes down
    const v = mix(TIME[0], TIME[1], ramp(4.9, POST, c)) + (TIME[2] - TIME[1]) * ramp(CLOSE, CLOSE + 2.2, c) + (UNITS + TIME[0] - TIME[2]) * ramp(RESET, END - 0.2, c);
    const turned = -(v / UNITS) * TAU;
    clock.rotation.z = turned;
    const shut = cam.out(turned, -TAU / 4) - cam.base - cam.roller;
    bars.at(0, CLOCK[0], CLOCK[1] - cam.base - cam.roller - 45 - shut, 15.5);

    // the bars: two are counted, and one of them comes again
    let n = FIRST;
    let near = 0;
    let way = round.n * 4 * HOME;
    [GO4, GO5].forEach((t0, i) => {
      const t = c - t0;
      const over = EVENTS[i]!.teeth * ramp(COME, COME + COUNT, t);
      const from = COME + COUNT + 0.25;
      const x = mix(-HOME, meets(i), ramp(0, COME, t)) + over * PITCH + (HOME - meets(i) - EVENTS[i]!.teeth * PITCH) * ramp(from, from + LEAVE, t);
      n += over;
      near += ramp(COME - SWING + 0.1, COME, t) * ramp(from + SWING, COME + COUNT, t);
      way += x + HOME;
      if (i !== RED || c < AGAIN - 0.2) place(i, x, t > 0 && t < from + LEAVE);
    });
    STOPS.forEach(({ t, d }, j) => {
      const i = j ? 2 : RED;
      const stop = (j ? CLOCK[0] : BOLTS - 6) - 4 - BAR / 2;
      const x = mix(-HOME, stop, ramp(0, d, c - t) * ramp(d + LEAN + d, d + LEAN, c - t));
      way += x + HOME;
      if (j || c >= AGAIN - 0.2) place(i, x, c > t && c < t + 2 * d + LEAN);
    });
    n -= (POSTED[1] - FIRST) * ramp(RESET, END - 0.3, c);

    sum.rotation.z = -(n / UNITS) * TAU;
    const toward = mix(TUMBLER.up, TUMBLER.down, near) + lean.x * (1 - near);
    tumbler.position.set(SUM[0] + FAR * Math.cos(toward), SUM[1] + FAR * Math.sin(toward), 11);
    tumbler.rotation.z = rollsAt(n, toward);
    for (let i = 0; i < CLEATS; i++) {
      // (it runs clockwise: the upper side goes to the right)
      const p = loop.at((i / CLEATS) * loop.long - way, spot);
      cleats.pose(i, p.x, p.y, 20, 0, 0, p.a);
    }
    // a bolt falls once its event has been counted
    for (let i = 0; i <= 2; i++) {
      const counted = i === 0 ? 1 : ramp(0, 0.6, c - [GO4, GO5][i - 1]! - COME - COUNT - LEAVE) * ramp(RESET + 0.8, RESET, c);
      bars.at(i + 1, BOLTS - 6 + i * 6, tipUp - DOWN * counted, boltZ(i === 0 ? 2 : i - 1) + 0.2);
    }

    const reset = c > RESET;
    const second = GO5 + COME + COUNT;
    signs.show(0, reset || c < POST ? '' : String(c < second + 0.3 ? POSTED[0] : POSTED[1]));
    const [met, late] = [AGAIN + STOPS[0].d, GO99 + STOPS[1].d];
    signs.show(1, reset ? '' : c > late ? 'too late' : c > GO99 ? '' : c > met ? 'seen before' : c > AGAIN ? '' : c > second || (c > GO4 + COME + COUNT && c < GO5) ? 'counted' : '');
    k.say(
      reset
        ? 'Then the next round begins, with a 3 in the window.'
        : c < GO4 + COME + COUNT
          ? 'The window adds up what happened from 0 to 10. A 4 arrives.'
          : c < GO5
            ? `Time has reached 10, so the total is posted: ${POSTED[0]}.`
            : c < second
              ? 'A 5 comes late. It happened at 4, so it still belongs here.'
              : c < AGAIN
                ? `The ${POSTED[0]} is taken back, and ${POSTED[1]} is posted.`
                : c < CLOSE
                  ? 'The same event comes a second time. It is not added again.'
                  : c < GO99
                    ? 'Time reaches 15, and the window closes for good.'
                    : 'An event for this window comes too late. It is turned away.',
    );
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: CLOCK[0], y: CLOCK[1], z: FACE, w: RING * 2, h: RING * 2, name: 'Time', plain: 'How far the stream is complete. The bright rim is the window, from 0 to 10.', exact: 'watermark = slowest partition - 2; window [0, 10)' });
  k.tell({ x: SUM[0], y: SUM[1], z: FACE, w: RING * 2, h: RING * 2, name: 'Sum', plain: 'A bar with five teeth moves this hand on by five.', exact: '1 tooth = 1 unit; 3 + 4 = 7, + 5 = 12' });
  k.tell({ x: CLOCK[0], y: RACK + 12, z: 24, w: 28, h: 30, name: 'Shutter', plain: 'It comes down at 15. After that, nothing more gets into this window.', exact: 'closes at end + allowed lateness = 10 + 5' });
  k.tell({ x: BOLTS, y: RACK + 22, z: 34, w: 32, h: 34, name: 'Seen', plain: 'A bolt falls for every event that was counted, so the same one cannot count twice.', exact: 'dedup by (partition, offset) and a payload fingerprint' });
  k.tell({ x: 0, y: BELT.y + 14, z: 30, w: 236, h: 34, name: 'Events', plain: 'Each bar is one event. The number on it is what it adds.', exact: 'order of arrival, not of event time' });
  k.tell({ x: 0, y: -101, z: 30, w: 272, h: 29, name: 'Posted total', plain: 'The result the window gives out. A late event corrects it.', exact: 'retract 7, then upsert 12' });

  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        round.at = TELLING;
        pose(round.at);
        signs.step(0, true);
        return false;
      }
      settled = false;
      const dt = round.step(f.dt);
      // the tumbler comes toward the pointer a little while it is free
      lean.to = f.pointer.over && Math.hypot(f.pointer.x - PIN_X, f.pointer.y - RACK - 20) < 40 ? -0.1 : 0;
      lean.step(f.dt);
      pose(round.at);
      signs.step(dt);
      return true;
    },
    press() {
      round.press(GO4);
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
