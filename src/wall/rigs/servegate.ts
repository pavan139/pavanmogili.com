/**
 * servegate: eight requests to a call, and one turn of a shaft to eight requests.
 *
 * Requests wait in four pairs of tubes, a pair to a tenant. The feed shaft has a pocket under every
 * tube, each a step behind the one before it, so the tenants take turns. The pockets carry the
 * requests over the front and set them down in a tray of eight. Then one gate opens under all of
 * them: one call. A row of eight pins comes up on the board for it, and the run is done at 16 rows.
 *
 * What drives what: the motor turns the feed shaft, which never stops. A rib round the barrel cam on
 * that shaft pushes the gate aside once in a turn. At its far end three miter gears in a box turn the
 * screw and a flywheel, which helps the shaft over the push. One turn of the screw moves the nut on
 * by one row. So a turn is eight requests, one call and one row. In the first turn of a run the nut
 * opens and slides back up, and the pins of the run before go down as it passes them.
 *
 * One request in four calls is red and can be followed; a tap on a tube picks another one.
 *
 * Batches of eight, 128 requests and 16 calls are those of the saved run in the project's README.
 * Nothing here says how long a call takes: the batched run was not the faster one.
 */
import { circle, rrect, spokeHoles } from '../build';
import { LYING, motor, pillow } from '../machine';
import { screwTurn, TAU, type V2 } from '../mechanics';
import { blend, type Eye, type Kit, mix, pointAt, ramp, type Rig, type RigModule, SIZE } from '../rig';
import { Flips, plate, Round } from '../shared';
import { HUE, M } from '../surf';

const BATCH = 8;
const CALLS = 16;
const TENANTS = BATCH / 2;

/** How many times faster all of this goes than the numbers say. */
const PACE = 2.2;
/** seconds for a turn of the shaft; what follows is in turns: from one request to the next, and the call */
const TURN = 6.6;
const STEP = 1 / 11;
const LAND = 0.09;
const OPEN = [0.7, 0.8] as const;
const FALL = [0.785, 0.93] as const;
const SHUT = [0.9, 0.995] as const;
const COUNT = 0.87;
const RUN = CALLS * TURN;
/** in the first turn of the next run: the nut goes back, and until then the counters show the last run */
const BACK = [0.03, 0.75] as const;
const CLEAR = 0.45;
/** the page opens on the last calls of a run, as a gate opens */
const FIRST = CALLS - 2 + 0.7;

const BASE = 5;
const BALL = 7;
const PITCH = 19;
const X0 = -127;
const tubeX = (t: number) => X0 + t * PITCH;
/** the shaft, and how far from its axis a pocket carries a request */
const SHAFT = { y: 21, z: 27, r: 4 };
const DRUM = 16;
const POCKET = 14;
const QUEUE = SHAFT.y + DRUM + BALL;
const TRAY = -15;
const GONE = -72;
/** out of sight behind the wall */
const AWAY = -40;
/** how many wait in a tube in sight; one more is behind the header */
const WAIT = 4;
const LIVE = WAIT + 3;
/** the barrel cam: its middle, its size, and where round the shaft the follower stands (from the top, toward the viewer) */
const CAM = { x: 36, r: 15, way: PITCH / 2, at: (2.3 * Math.PI) / 3 };
const SCREW = { x: 78, top: 8, foot: -115, lead: 6 };
const BOARD = { x: 134, y: -7, dx: 9, w: 82 };

/** The place of tube `t` in the turn: first one tube of each tenant, then the other. */
const order = (t: number) => (t >> 1) + (t & 1) * TENANTS;
/** One request is followed, in every fourth call: that of this tube, until another one is tapped. */
const EVERY = 4;
/** the gate: 0 shut, 1 open, for a part of a turn */
const gateAt = (part: number) => ramp(...OPEN, part) * ramp(SHUT[1], SHUT[0], part);

function build(k: Kit): Rig {
  const s = k.still;
  plate(s, 0, 0, 356, 236, { t: BASE, screws: false });
  for (const x of [-169, 58]) for (const y of [-109, 109]) s.screw(x, y, BASE, 3, M.steel);

  // ------------------------------------------------------------------ the tubes
  const left = X0 - PITCH / 2;
  const wide = BATCH * PITCH;
  const mid = left + wide / 2;
  s.slab(wide + 4, 66, 9, M.ink, { at: [mid, 74, BASE], r: 2 });
  for (let t = 0; t <= BATCH; t++) {
    const own = t % 2 === 0;
    s.box(own ? 3.4 : 1.6, 64, own ? 24 : 16, own ? M.steelY : M.black, { at: [left + t * PITCH, 73, 14 + (own ? 12 : 8)], bevel: 0.7 });
  }
  s.slab(wide + 14, 19, 9, M.black, { at: [mid, 103, 33], r: 2 });
  for (const d of [-1, 1]) {
    s.box(6, 19, 30, M.black, { at: [mid + d * (wide / 2 + 4), 103, 20], bevel: 0.8 });
    s.screw(mid + d * (wide / 2 + 1), 103, 42, 2.4, M.steel);
  }
  s.label('requests of four tenants', 11.5, { at: [mid, 99, 42], ink: 'light', align: 'center' });

  // ------------------------------------------------------------------ the shaft
  s.in({ at: [-146, SHAFT.y, SHAFT.z - 13] }, (b) => {
    b.box(21, 32, 9, M.black, { at: [-10.5, 0, -4.5], bevel: 0.8 });
    motor(b, 26, 20, { shaft: 6 });
  });
  for (const x of [tubeX(8) - 6, 61]) pillow(s, x, SHAFT.y, BASE, SHAFT.r, SHAFT.z - BASE, { deep: 6 });
  const shaft = k.part(
    (b) => {
      b.cyl(SHAFT.r, SCREW.x + 140, M.rod, { at: [-140, 0, 0], rot: LYING, segs: 14 });
      for (let t = 0; t < BATCH; t++) {
        // a disk with a pocket in its rim, which is under the tube half a turn before it lets go
        const a = Math.PI - TAU * order(t) * STEP;
        const rim = Math.asin((BALL + 0.6) / DRUM);
        const disk: V2[] = [];
        for (let i = 0; i <= 18; i++) {
          const q = a + rim + ((TAU - 2 * rim) * i) / 18;
          disk.push([DRUM * Math.cos(q), DRUM * Math.sin(q)]);
        }
        for (let i = 1; i < 6; i++) {
          const q = a - Math.PI / 2 - (Math.PI * i) / 6;
          disk.push([(DRUM - 2) * Math.cos(a) + (BALL + 0.6) * Math.cos(q), (DRUM - 2) * Math.sin(a) + (BALL + 0.6) * Math.sin(q)]);
        }
        b.prism(disk, PITCH - 5, t % 4 < 2 ? M.steel : M.gray, { at: [tubeX(t) - PITCH / 2 + 2.5, 0, 0], rot: LYING, bevel: 0.7, back: true });
      }
      // the barrel cam, with a rib that steps aside once in a turn
      b.cyl(CAM.r, 32, M.black, { at: [CAM.x - 11, 0, 0], rot: LYING, segs: 24, back: true, bevel: 1 });
      const rib = Array.from({ length: 48 }, (_, i): [number, number, number] => {
        const a = (i / 48) * TAU;
        const part = (((CAM.at - a) / TAU) % 1 + 1) % 1;
        return [CAM.x + CAM.way * gateAt(part), (CAM.r + 0.6) * Math.cos(a), (CAM.r + 0.6) * Math.sin(a)];
      });
      b.tube(rib, 1.7, M.chrome, { closed: true, radial: 5 });
      b.teeth = BATCH;
    },
    { at: [0, SHAFT.y, SHAFT.z] },
  );

  // ------------------------------------------------------------------ the tray and its gate
  s.slab(wide + 4, 84, 9, M.ink, { at: [mid, -46, BASE], r: 2 });
  for (let t = 0; t <= BATCH; t++) s.box(3.6, 58, 22, M.steelY, { at: [left + t * PITCH, -33, 25], bevel: 0.8 });
  const GATE = TRAY - BALL - 2.4;
  const gate = k.part((b) => {
    // the pegs the requests lie on, on one bar in front of them that slides in two guides, and the arm up to the cam
    for (let t = 0; t < BATCH; t++) b.box(3.2, 4, 34, M.brass, { at: [tubeX(t), 0, 27], bevel: 0.7 });
    b.box(CAM.x - left + 36, 6, 5, M.steel, { at: [(CAM.x + left) / 2 + 2, 0, 46], bevel: 1 });
    const y = SHAFT.y + (CAM.r + 5) * Math.cos(CAM.at) - GATE;
    const z = SHAFT.z + (CAM.r + 5) * Math.sin(CAM.at);
    b.prism([[-6, -3], [6, -3], [6, 9], [3.4, 13], [3.4, y + 1], [-3.4, y + 1], [-3.4, 13], [-6, 9]], 4, M.steel, { at: [CAM.x, 0, 46], bevel: 0.8, back: true });
    for (const d of [-1, 1]) b.cyl(2.5, 48 - z + 5, M.turned, { at: [CAM.x + d * 4.4, y - 1, z - 3], segs: 12, back: true });
    b.box(14, 6, 4, M.steel, { at: [CAM.x, y - 1, 48], bevel: 0.8 });
  });
  for (const x of [left - 7, CAM.x + 21]) {
    s.box(7, 15, 44, M.black, { at: [x, GATE, 27], bevel: 0.9 });
  }
  s.slab(wide + 14, 45, 8, M.black, { at: [mid, -86, 38], r: 2 });
  for (const d of [-1, 1]) for (const e of [-1, 1]) s.cyl(2.2, 1, M.steel, { at: [mid + d * (wide / 2), -86 + e * 15, 46], segs: 10, bevel: 0.4 });
  s.label('model', 13, { at: [mid, -84.5, 46], ink: 'light', align: 'center' });
  s.label('one call for eight requests', 11, { at: [mid, -100.5, 46], ink: 'light', align: 'center', weight: 500 });
  for (const d of [-1, 1]) s.box(8, 38, 33, M.black, { at: [mid + d * (wide / 2 + 1), -86, 21.5], bevel: 0.8 });

  // ------------------------------------------------------------------ the requests
  const clock = new Round(RUN);
  const red = { tube: 4, call: 3 };
  const followed = (call: number): boolean => call % EVERY === red.call;
  /** how red each ball is, and each pin */
  const glow = new Float32Array(BATCH * LIVE);
  const mark = new Float32Array(BATCH * CALLS);
  // (only the half toward the viewer is there)
  const dome = [-8, 20, 48, 76].map((deg): V2 => [BALL * Math.cos((deg * Math.PI) / 180), BALL * Math.sin((deg * Math.PI) / 180)]);
  const balls = k.copies(BATCH * LIVE, (b) => void b.lathe([...dome, [0, BALL]], M.white, { segs: 14, bevel: 0 }));
  /** Request of tube `t` that goes out with call `n`, when the shaft has made `at` turns. */
  function request(t: number, n: number, at: number, fade: number): void {
    const i = t * LIVE + ((n + clock.n * CALLS + LIVE) % LIVE);
    const since = at - n - order(t) * STEP;
    const early = -0.5 - since;
    let y = 0;
    let z = SHAFT.z;
    if (early > 0) {
      // in its tube: it moves down by a place when the one below it has gone
      const place = Math.floor(early);
      const waits = place + 1 - ramp(0, 0.16, place + 1 - early);
      y = QUEUE + Math.min(waits, WAIT) * BALL * 2 - (QUEUE - SHAFT.y - POCKET) * ramp(0.075, 0, early);
      // (it comes up through the wall, behind the header)
      z += (AWAY - SHAFT.z) * ramp(WAIT + 1, WAIT + 1.4, early);
    } else if (since < 0) {
      const a = (since + 0.5) * TAU;
      y = SHAFT.y + POCKET * Math.cos(a);
      z += POCKET * Math.sin(a);
    } else {
      y = mix(mix(SHAFT.y - POCKET, TRAY, ramp(0, LAND, since)), GONE, ramp(...FALL, at - n));
      // (and it leaves behind the front of the model)
      z += (AWAY - SHAFT.z) * ramp(FALL[1], 0.995, at - n);
    }
    balls.at(i, tubeX(t), y, z);
    const is = t === red.tube && followed(n) ? 1 : 0;
    glow[i] = z < 0 ? is : mix(glow[i]!, is, fade);
    balls.tint(i, HUE.red, glow[i]!);
  }

  // ------------------------------------------------------------------ the screw and the board
  s.box(26, 28, 44, M.black, { at: [SCREW.x, SHAFT.y, BASE + 22], bevel: 1.6 });
  s.cyl(6, 2.4, M.brass, { at: [SCREW.x, SHAFT.y, BASE + 44], segs: 18, bevel: 0.5 });
  const wheel = k.part((b) => {
    b.prism(circle(16, 0, 0, 32), 4.6, M.turned, { holes: spokeHoles(5, 5, 12, 1.4, 1), bevel: 0.7 });
    b.cyl(4.4, 7, M.steel, { at: [0, 0, 0], segs: 14, bevel: 0.6 });
  }, { at: [SCREW.x, SHAFT.y, BASE + 47] });
  const DEEP = 20;
  pillow(s, SCREW.x, SCREW.foot + 4, BASE, 3.4, DEEP - BASE, { along: 'y', deep: 6 });
  const screw = k.part((b) => void b.thread(4, SCREW.lead, SCREW.top - SCREW.foot, M.steel, { rot: [Math.PI / 2, 0, 0], segs: 7 }), { at: [SCREW.x, SCREW.top, DEEP] });
  const rowY = (r: number) => BOARD.y - 5 - r * SCREW.lead;
  s.slab(BOARD.w, CALLS * SCREW.lead + 6, 9, M.ink, { at: [BOARD.x, rowY((CALLS - 1) / 2), BASE], r: 2 });
  const nut = k.part((b) => {
    b.box(15, 8, 15, M.brass, { at: [0, 0, DEEP], bevel: 1.2 });
    b.prism([[6, -2.6], [13, -0.7], [13, 0.7], [6, 2.6]], 3, M.steel, { at: [0, 0, 22], bevel: 0.5 });
  }, { at: [SCREW.x, 0, 0] });
  const pins = k.copies(CALLS * BATCH, (b) => void b.prism(rrect(6, 4.2), 10, M.white, { at: [0, 0, -5], bevel: 0 }));

  const signs = new Flips(k, 2, { w: 37, h: 23, px: 18 });
  s.slab(BOARD.w, 104, 8, M.black, { at: [BOARD.x, 62, BASE], r: 2 });
  (['requests', 'calls'] as const).forEach((word, i) => {
    const y = 93 - i * 49;
    s.slab(48, 29, 6, M.ink, { at: [BOARD.x, y, BASE + 8], r: 2 });
    // (as high as they stand, they are seen a little farther out than their frame)
    signs.at(i, BOARD.x - 1.4, y, BASE + 20);
    s.label(word, 11, { at: [BOARD.x, y - 26, BASE + 8], ink: 'light', align: 'center' });
  });

  // ------------------------------------------------------------------ every part, when the shaft has made `at` turns
  let turns = 0;
  let eye: Eye = { x: 0, y: 0, z: 1200 };
  function pose(at: number, dt = 1): void {
    const fade = 1 - Math.exp(-7 * dt);
    turns = at;
    shaft.rotation.x = wheel.rotation.z = at * TAU;
    const call = Math.floor(at);
    gate.position.set(CAM.way * gateAt(at - call), GATE, 0);
    for (let t = 0; t < BATCH; t++) for (let n = call; n < call + LIVE; n++) request(t, n, at, fade);

    screw.rotation.y = -screwTurn(at * SCREW.lead, SCREW.lead);
    // At the end of a run the nut opens and goes back up. The pins of that run go down as it passes them.
    const again = clock.n > 0;
    const back = again ? ramp(...BACK, at) : 1;
    nut.position.y = BOARD.y + 1 - mix(CALLS, at, back) * SCREW.lead;
    let done = 0;
    for (let r = 0; r < CALLS; r++) {
      if (at > r + COUNT) done++;
      const stays = ramp(r, r + 3, (1 - back) * (CALLS + 3));
      for (let c = 0; c < BATCH; c++) {
        const up = Math.max(stays, ramp(r + COUNT + c * 0.008, r + COUNT + 0.08 + c * 0.008, at));
        const q = r * BATCH + c;
        pins.at(q, BOARD.x + (c - (BATCH - 1) / 2) * BOARD.dx, rowY(r), BASE + 5 + up * 6);
        const marked = c === red.tube && followed(r) && (stays > 0 ? r === CALLS - 1 : at < r + 1 + COUNT);
        mark[q] = up < 0.02 ? 0 : mix(mark[q]!, marked ? 1 : 0, fade);
        pins.tint(q, blend(blend(HUE.graphite, HUE.white, up), HUE.red, mark[q]!));
      }
    }
    if (again && at < CLEAR) done = CALLS;
    signs.show(0, String(done * BATCH)).show(1, String(done));
  }

  /** what was said last, and for how many more seconds the answer to a tap stands */
  let said = -1;
  let hush = 0;
  const LINES = [
    `${CALLS * BATCH} requests reached the model in ${CALLS} calls.`,
    'The four tenants take turns, one request at a time.',
    'The requests wait in the tray until there are eight.',
    'Eight requests go to the model together, as one call.',
  ];
  /** Each step of a call is told as it happens, but only one of them in a turn. In every fourth turn, and in the first of a run, nothing new is said. */
  function speak(): void {
    const call = Math.floor(turns);
    const part = turns - call;
    const which = call === CALLS - 1 && part > COUNT ? 0 : call > 0 && part > [0.02, 0.3, 0.7, 2][call % 4]! ? 1 + (call % 4) : -1;
    if (which < 0 || which === said || hush > 0) return;
    said = which;
    k.say(LINES[which]!);
  }

  // ------------------------------------------------------------------ what the parts are
  k.tell({ x: mid, y: 78, z: 30, w: wide, h: 72, name: 'Waiting requests', plain: 'Two tubes for each tenant, such as a customer. A tap picks the request to follow.', exact: 'one queue per tenant, earliest deadline first' });
  k.tell({ x: mid, y: SHAFT.y, z: 40, w: wide, h: 34, name: 'Feed shaft', plain: 'Its pockets take one request from each tenant in turn, so nobody is served twice in a row.', exact: 'round-robin admission; fair by request count' });
  k.tell({ x: CAM.x + 4, y: SHAFT.y - 6, z: 42, w: 36, h: 46, name: 'Barrel cam', plain: 'The rib round it pushes the gate open once in each turn.', exact: '1 turn = 8 requests = 1 backend call' });
  k.tell({ x: SCREW.x, y: SHAFT.y, z: BASE + 52, w: 34, h: 34, name: 'Flywheel', plain: 'It turns with the shaft and helps it to push the gate aside.' });
  k.tell({ x: mid, y: -20, z: 36, w: wide, h: 34, name: 'Tray of eight', plain: 'Requests gather here. The gate lets all of them through at once.', exact: 'batch size 8, collection window 2 ms' });
  k.tell({ x: mid, y: -86, z: 46, w: wide + 14, h: 45, name: 'Model', plain: 'The model answers all eight in one go.', exact: 'flush on size, window, deadline or drain' });
  k.tell({ x: BOARD.x, y: rowY(7.5), z: 16, w: BOARD.w, h: 110, name: 'Calls made', plain: 'Every row is one call to the model and the eight requests in it.', exact: `${CALLS} calls x ${BATCH} = ${CALLS * BATCH} requests (saved run)` });
  k.tell({ x: BOARD.x, y: 62, z: 24, w: BOARD.w, h: 104, name: 'Counters', plain: 'Requests that were sent, and calls it took.', exact: '128 calls at batch size 1, 16 at batch size 8; not a speedup' });

  clock.at = FIRST * TURN;
  pose(FIRST);
  signs.step(0, true);
  let settled = false;
  return {
    update(f) {
      eye = f.eye;
      if (f.calm) {
        if (settled) return false;
        settled = true;
        hush = 0;
        clock.at = (CALLS - 0.36) * TURN;
        pose(CALLS - 0.36);
        signs.step(0, true);
        k.say(LINES[(said = 2)]!);
        return false;
      }
      settled = false;
      hush -= f.dt;
      const dt = clock.step(f.dt);
      pose(clock.at / TURN, dt);
      signs.step(dt);
      speak();
      return true;
    },
    /** A tap on a tube: the lowest request in it is the red one. Anywhere else, the run goes by sooner. */
    press(x, y) {
      const at = pointAt(x, y, SHAFT.z + BALL, eye);
      const t = Math.floor((at.x - left) / PITCH);
      if (t < 0 || t >= BATCH || at.y < SHAFT.y + DRUM) return clock.press(0);
      red.tube = t;
      red.call = Math.ceil(turns - order(t) * STEP + 0.6) % EVERY;
      hush = 2.6 * PACE;
      said = -1;
      settled = false;
      k.say('The red request is the one to follow from here on.');
    },
  };
}

export default { ...SIZE.s, pace: PACE, build } satisfies RigModule;
