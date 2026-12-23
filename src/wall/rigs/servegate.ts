/**
 * servegate: four queues, one star wheel, eight requests to a call.
 *
 * Requests roll down four lanes, one lane to a tenant, and wait at the wheel. At every step one
 * finger opens, lane after lane, so a long queue gets no more than its turn. The pockets carry the
 * requests round to a tray with eight places, which runs in step with the wheel like a rack under
 * a pinion. A full tray goes to one of two workers and drops all eight at once, and one bar closes
 * over them: one call. The red request comes in on the lane with the shortest queue.
 *
 * Batches of eight, two workers and the counts (128 requests, 16 backend calls) are those of the
 * saved run in the project's README. The two bars have the same scale. They say how many calls
 * there were and nothing about the time they took. The page opens on the last two calls of the
 * run; after that it starts over. How long each queue is, is only an example.
 */
import type { V2 } from '../build';
import { sector, soften, spokeHoles } from '../build';
import { SIZE, clamp, ease, mix, ramp, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

const BATCH = 8;
const RUN = 128;
/** requests taken in one round: a tray for each worker */
const ROUND = BATCH * 2;
/** requests waiting in each lane; the red one uses the last */
const QUEUE = [7, 4, 8, 2] as const;
const LANES = QUEUE.length;
const SHORT = LANES - 1;
/** as many of one lane can be on the wheel, in the tray and with the workers at the same time */
const UNDERWAY = 7;

/** One step: a finger opens, its request rolls into a pocket, then the wheel turns by one pocket. */
const OPEN = 0.12;
const PICK = 0.13;
const STEP = 0.35;
/** Seconds from the start of a round, for the first and the second worker. */
const FILL = [0.6, 5.15] as const;
const DROP = [3.85, 8.95] as const;
const GONE = [6.4, 12.3] as const;
const END = 13.8;
const FALL = 0.32;
const SHUT = 0.35;
/** the way down a lane, from the inlet to the wheel */
const ROLL = 1.1;
/** The state for a still picture: the last eight are with their worker. */
const TELLING = 10.6;

const POCKETS = 20;
const TURN = (Math.PI * 2) / POCKETS;
const R = 54;
const PITCH = R * TURN;
const HUB: V2 = [-4, 8];
/** pockets from the first lane round to the place where the tray takes over */
const EXIT = 16;
const FIRST = (198 * Math.PI) / 180;
/** a request: a peg with a round head, seen end on */
const PEG = { r: 6.6, z: 10, h: 24 };
const PLACE = PEG.r * 2 + 0.5;
const SLOPE = (9 * Math.PI) / 180;
const INLET = -173.5;
/** z at which a request is out of sight behind the wall */
const AWAY = -34;

const TRAY_Y = HUB[1] - R - 9;
const WELL_Y = -97;
const WORKERS = [-90, 90] as const;
/** the bar of a worker: open above the wells, and shut across them */
const BAR = { open: -81.5, shut: -88.5 };

function build(k: Kit): Rig {
  const s = k.still;
  const [hx, hy] = HUB;

  // ------------------------------------------------------------------ the lanes
  /** where the first request of each lane waits, just clear of the wheel */
  const heads: readonly V2[] = ([[-67.5, -12], [-65.5, 22], [-42.5, 55], [-7, 76]] as const).map(([x, y]) => [hx + x, hy + y]);
  /** a point in lane `i`: `w` places back from the wheel, `off` px below the middle of the pegs */
  const lane = (i: number, w: number, off = 0): V2 => {
    const [x, y] = heads[i]!;
    return [x - Math.cos(SLOPE) * w * PLACE - Math.sin(SLOPE) * off, y + Math.sin(SLOPE) * w * PLACE - Math.cos(SLOPE) * off];
  };
  /** places from the wheel back to the inlet */
  const reach = heads.map(([x]) => (x - INLET) / Math.cos(SLOPE) / PLACE);
  s.prism(soften([[-174, -11], [-60, -29], [16, 60], [16, 101], [-174, 120]], 9), 4, M.graphite, { bevel: 1 });
  reach.forEach((back, i) => {
    for (const [off, from] of [[PEG.r + 1.8, -0.35], [-PEG.r - 2.6, 0.1]] as const) {
      const a = lane(i, from, off);
      const b = lane(i, back, off);
      s.rod([a[0], a[1], 21], [b[0], b[1], 21], 1.7, M.rod, { segs: 10 });
    }
    for (const w of [1.5, back - 1.2]) {
      const [x, y] = lane(i, w);
      s.box(4, 21, 17, M.ink, { at: [x, y, 12.5], rot: [0, 0, -SLOPE], bevel: 0.8 });
    }
  });
  s.box(15, 134, 42, M.ink, { at: [INLET, 53, 21], bevel: 1.6 });
  s.label('tenants', 10.5, { at: [INLET + 3.7, 53, 42], rot: [0, 0, Math.PI / 2], ink: 'light', align: 'center' });
  for (const y of [112, -6]) s.screw(INLET, y, 42, 3, M.steel);

  // the fingers that hold the queues back
  const fingers = k.copies(LANES, (b) => {
    b.box(3, 15, 5, M.steelY, { at: [0, -6, 0], bevel: 0.8 });
    b.cyl(3.6, 7, M.rod, { at: [0, 0, -3], segs: 14 });
  });
  const nudges = heads.map(() => new Spring(0, 0, 160, 0.6));

  // ------------------------------------------------------------------ the wheel
  s.cyl(70, 7, M.ink, { at: [hx, hy, 0], segs: 60, bevel: 1.2 });
  for (const [a, b] of [[-86, 81], [98.5, 117.5], [134.5, 153.5], [170.5, 189.5]] as const)
    s.prism(sector(61.8, 66, (a * Math.PI) / 180, (b * Math.PI) / 180), 17, M.steel, { at: [hx, hy, 9], bevel: 0.9 });
  const wheel = k.part(
    (b) => {
      const outline: V2[] = [];
      for (let i = 0; i < POCKETS; i++)
        for (let q = 0; q <= 6; q++) {
          // half a round for the pocket; the next one leaves a tooth between them
          const a = i * TURN;
          const t = a - Math.PI / 2 - (q / 6) * Math.PI;
          outline.push([R * Math.cos(a) + 7 * Math.cos(t), R * Math.sin(a) + 7 * Math.sin(t)]);
        }
      b.prism(outline, 13, M.chrome, { holes: spokeHoles(5, 17, 36, 4, 5), bevel: 1, back: true });
      b.lathe([[42, 13], [42, 14.6], [39, 14.6], [39, 13]], M.turned, { bevel: 0.6, segs: 48 });
      b.lathe([[14, 13], [14, 17], [11, 20], [5.4, 20], [5.4, 24], [0, 24]], M.turned, { bevel: 0.8, segs: 32 });
    },
    { at: [hx, hy, 11] },
  );

  // ------------------------------------------------------------------ the tray
  const cells = PITCH * BATCH;
  const middle = (cells - PITCH) / 2;
  for (const z of [5, 40]) s.rod([-178, TRAY_Y - 15, z], [178, TRAY_Y - 15, z], 2, M.rod, { segs: 10 });
  for (const x of [-177, 177]) s.box(6, 16, 46, M.ink, { at: [x, TRAY_Y - 15, 23], bevel: 1 });
  const tray = k.part((b) => {
    for (let i = 0; i <= BATCH; i++) b.box(2.6, 13, 26, M.steelY, { at: [(i - 0.5) * PITCH, TRAY_Y - 1.5, 23], bevel: 0.7 });
    b.box(cells + 22, 15, 3, M.ink, { at: [middle, TRAY_Y - 3, 8.5], bevel: 0.8 });
    for (const d of [-1, 1]) b.box(9, 24, 38, M.ink, { at: [middle + d * (cells / 2 + 6.5), TRAY_Y - 7.5, 26], bevel: 1.2 });
  });
  // its floor is a flap on a hinge at the back
  const floor = k.part((b) => void b.box(cells + 1, 2.6, 26, M.steel, { at: [middle, 0, 13], bevel: 0.7 }), { at: [0, TRAY_Y - PEG.r - 1.5, 10] }, tray);

  // ------------------------------------------------------------------ the workers
  const wells: V2[] = [[-cells / 2 - 9, -21], [cells / 2 + 9, -21], [cells / 2 + 9, 19]];
  for (let q = BATCH - 1; q >= 0; q--) {
    const x = q * PITCH - middle;
    wells.push([x + 7.2, 19]);
    for (let j = 0; j <= 6; j++) wells.push([x + 7.2 * Math.cos((-Math.PI * j) / 6), 0.6 + 7.2 * Math.sin((-Math.PI * j) / 6)]);
    wells.push([x - 7.2, 19]);
  }
  wells.push([-cells / 2 - 9, 19]);
  WORKERS.forEach((x, i) => {
    s.box(cells + 18, 40, 7, M.ink, { at: [x, WELL_Y - 1, 3.5], bevel: 1 });
    s.prism(wells, 25, M.graphite, { at: [x, WELL_Y, 7], bevel: 1 });
    s.label(`worker ${i + 1}`, 10.5, { at: [x, WELL_Y - 18, 32], ink: 'light', align: 'center' });
    for (const d of [-1, 1]) s.rod([x + d * (cells / 2 + 4.5), WELL_Y - 9, 35], [x + d * (cells / 2 + 4.5), WELL_Y + 19, 35], 1.7, M.rod, { segs: 10 });
  });
  const bars = k.copies(WORKERS.length, (b) => {
    b.box(cells + 16, 4.4, 5, M.steel, { at: [0, 0, 39.5], bevel: 0.9 });
    for (const d of [-1, 1]) b.box(8, 9, 8, M.steel, { at: [d * (cells / 2 + 4.5), 0, 37.5], bevel: 1.1 });
  });

  // ------------------------------------------------------------------ the two counts
  const TALL = 100;
  const FOOT = -5;
  const COUNTS = [
    { x: 110, name: 'requests', per: 1 },
    { x: 155.5, name: 'calls', per: BATCH },
  ] as const;
  s.slab(97, 157, 5, M.graphite, { at: [131.5, 41.5, 0], r: 5, bevel: 1.2 });
  for (const c of COUNTS) {
    s.box(20, TALL + 5, 2, M.ink, { at: [c.x, FOOT + TALL / 2, 5.6], bevel: 0.6 });
    s.label(c.name, 10.5, { at: [c.x, FOOT + TALL + 9, 5], ink: 'light', align: 'center' });
  }
  for (let i = 0; i <= RUN / BATCH; i++) s.box(i % 4 ? 5 : 9, 1.2, 1.2, M.gray, { at: [(COUNTS[0].x + COUNTS[1].x) / 2, FOOT + (i * TALL * BATCH) / RUN, 5.8], bevel: 0 });
  const columns = k.copies(COUNTS.length, (b) => void b.box(14, 4, 14, M.white, { bevel: 1 }));
  const drums = new Flips(k, COUNTS.length, { w: 36, h: 16, px: 11.5, time: 0.3 });
  COUNTS.forEach((c, i) => drums.at(i, c.x, FOOT - 17, 13));

  // ------------------------------------------------------------------ where every request is
  // Requests are numbered as they are taken, so number j comes from lane j % 4. Everything about a
  // request follows from its number: these give its times, in seconds of the round on show.
  let round = RUN / ROUND - 1;
  const from = (r: number) => (r - round) * END;
  const taken = (j: number) => {
    const r = Math.floor(j / ROUND);
    const n = j - r * ROUND;
    return from(r) + FILL[n < BATCH ? 0 : 1] + (n % BATCH) * STEP;
  };
  const isRed = (j: number) => j % ROUND === SHORT;
  /** When it rolls in: as a place in its queue comes free. The first two of the short lane, red and
   * white, come at the end of the round before, so that they wait there when the next one opens. */
  const arrives = (j: number) => {
    const n = j % ROUND;
    if (j % LANES === SHORT && n < BATCH) return from(Math.floor(j / ROUND) - 1) + END - ROLL - 0.17 + (n - SHORT) * 0.03;
    return taken(j - LANES * QUEUE[j % LANES]!) + PICK;
  };
  /** the step at which it reaches the tray, and the call it goes out with */
  const step = (j: number) => j + EXIT - (j % LANES) * 2;
  const callOf = (j: number) => Math.floor((step(j) - 1) / BATCH);
  const during = (call: number, times: readonly [number, number]) => from(Math.floor(call / 2)) + times[call % 2 ? 1 : 0];
  /** the last request from lane `i` up to number `n` */
  const lastFrom = (i: number, n: number) => n - ((n - i) % LANES);

  // a request keeps its peg for as long as it is in sight; each lane goes round its own set of them
  const sets = QUEUE.map((n) => n + UNDERWAY);
  const total = sets.reduce((a, n) => a + n, 0);
  const profile: V2[] = [[PEG.r, 0]];
  for (const deg of [0, 20, 40, 60, 78]) {
    const a = (deg * Math.PI) / 180;
    profile.push([PEG.r * Math.cos(a), PEG.h - PEG.r * (1 - Math.sin(a))]);
  }
  profile.push([0, profile[profile.length - 1]![1]]);
  const pegs = k.copies(total, (b) => void b.lathe(profile, M.white, { segs: 16 }));
  const clear = () => {
    for (let q = 0; q < total; q++) pegs.at(q, INLET, 0, AWAY);
  };
  const put = (j: number, x: number, y: number, z = PEG.z) => {
    let q = Math.floor(j / LANES) % sets[j % LANES]!;
    for (let i = 0; i < j % LANES; i++) q += sets[i]!;
    pegs.at(q, x, y, z);
    pegs.tint(q, HUE.red, isRed(j) ? 1 : 0);
  };

  /** Request j at second c. The wheel has made `steps` steps, and the tray stands at `tx`. */
  function place(j: number, c: number, steps: number, tx: number): void {
    const i = j % LANES;
    const a = FIRST - i * 2 * TURN;
    const since = c - taken(j);
    if (since < 0) {
      // in its lane, or on the way in: it comes up inside the inlet and rolls out of it
      const came = c - arrives(j);
      if (came < -0.25) return;
      const ahead = lastFrom(i, Math.floor(steps));
      const waits = (j - ahead) / LANES - ramp(PICK, STEP, c - taken(ahead));
      const back = Math.max(waits, mix(reach[i]!, 0, clamp(came / ROLL))) * PLACE;
      return put(j, heads[i]![0] - Math.cos(SLOPE) * back, heads[i]![1] + Math.sin(SLOPE) * back, mix(AWAY, PEG.z, ramp(-0.25, 0, came)));
    }
    if (since < PICK) {
      const q = since / PICK;
      return put(j, mix(heads[i]![0], hx + R * Math.cos(a), q), mix(heads[i]![1], hy + R * Math.sin(a), q * q));
    }
    if (steps < step(j)) {
      const b = a - (steps - j) * TURN;
      return put(j, hx + R * Math.cos(b), hy + R * Math.sin(b));
    }
    const call = callOf(j);
    const cell = (step(j) - 1) % BATCH;
    const fell = c - during(call, DROP);
    if (fell < 0) return put(j, tx + cell * PITCH, mix(hy - R, TRAY_Y, clamp((c - taken(step(j) - 1) - STEP) / 0.1) ** 2));
    const z = mix(PEG.z, AWAY, ramp(0, 0.45, c - during(call, GONE)));
    put(j, WORKERS[call % 2]! + cell * PITCH - middle, mix(TRAY_Y, WELL_Y, clamp(fell / FALL) ** 2), z);
  }

  // ------------------------------------------------------------------ every part at second c
  const longest = Math.max(...QUEUE);
  /** the columns follow the number of calls */
  const grown = new Spring(round * 2, round * 2, 60, 1);
  function pose(c: number): void {
    const base = round * ROUND;
    const half = c < FILL[1] ? 0 : 1;
    const next = base + half * BATCH + clamp(Math.floor((c - FILL[half]) / STEP), -1, BATCH - 1);
    const steps = next + ramp(PICK, STEP, c - taken(next));
    wheel.rotation.z = -steps * TURN;

    // the tray runs with the wheel, then to its worker, drops its load and comes back
    const start = hx + PITCH;
    const over = WORKERS[half]! - middle;
    const back = half ? GONE[1] : DROP[0] + 0.55;
    const full = FILL[half] + STEP * BATCH;
    let x = start - (steps - base - half * BATCH) * PITCH;
    if (c > full) x = mix(x, over, ramp(full + 0.05, DROP[half] - 0.08, c));
    if (c > back) x = mix(over, start, ramp(back, back + 0.65, c));
    tray.position.x = x;
    const fell = c - DROP[half];
    floor.rotation.x = (Math.PI / 2) * ramp(-0.06, 0.1, fell) * ramp(0.52, 0.4, fell);

    for (let j = base - ROUND; j <= next + LANES * (longest + 1); j++) place(j, c, steps, x);

    for (let i = 0; i < LANES; i++) {
      const last = lastFrom(i, next);
      const open = Math.max(ramp(OPEN, 0, taken(last + LANES) - c), ramp(0.3, 0.2, c - taken(last)));
      fingers.pose(i, heads[i]![0] + 9.4, heads[i]![1] + 9, 24, 0, 0, open * 1.1 + nudges[i]!.x);
    }

    // a call counts once its bar has closed; after the last one of the run the count starts over
    let calls = (round % (RUN / ROUND)) * 2;
    WORKERS.forEach((wx, i) => {
      const down = c - DROP[i]! - FALL;
      if (down > SHUT) calls++;
      bars.at(i, wx, mix(BAR.open, BAR.shut, ramp(0, SHUT, down) * ramp(GONE[i]! + 0.75, GONE[i]! + 0.4, c)), 0);
    });
    grown.to = calls;
    COUNTS.forEach((q, i) => drums.show(i, String((calls * BATCH) / q.per)));
  }

  clear();
  pose(0);
  drums.step(0, true);

  let clock = 0;
  /** a click hurries the clock through the rest of the round; it gathers speed and slows down again */
  let hurry = false;
  let pace = 1;
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        round = RUN / ROUND - 1;
        clock = TELLING;
        clear();
      } else {
        settled = false;
        pace = ease(pace, hurry ? 3 : 1, 9, f.dt);
        clock += f.dt * pace;
        if (clock >= END) {
          clock -= END;
          hurry = false;
          round++;
        }
      }
      heads.forEach(([x, y], i) => {
        const p = f.pointer;
        nudges[i]!.to = p.over && p.x < x + 10 && Math.abs(p.y - y - Math.tan(SLOPE) * (x - p.x)) < 13 ? 0.35 : 0;
        nudges[i]!.step(f.dt);
      });
      pose(clock);
      const calls = f.calm ? grown.set(grown.to).x : grown.step(f.dt);
      COUNTS.forEach((q, i) => {
        const h = Math.max(0.1, ((calls * BATCH) / q.per / RUN) * TALL);
        columns.at(i, q.x, FOOT + h / 2, 13).stretch(i, 0, h - 4);
      });
      drums.step(f.dt, f.calm);
      return !f.calm;
    },
    press() {
      const first = FILL[0] - OPEN;
      if (clock < first) clock = first;
      else hurry = true;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
