/**
 * model-ledger: two release jobs want to publish a model on the same ledger.
 *
 * The ledger is the tower in the middle, one plate for each revision, and no two of its joints are
 * cut alike. Red marks the crown of the current revision: a block only goes in when its teeth were
 * cut for that crown. Both jobs have read the same revision, so their blocks have the same teeth.
 * The one that gets there first goes in, and the crown that rises from it has another shape. The
 * second block comes down on teeth it does not fit, and stays up: stale_revision. The job lifts it,
 * reads the ledger again, sets the teeth for the new crown, and publishes the revision after that.
 *
 * This is the project's compare and swap: promote() names the revision it expects, is refused with
 * stale_revision when the ledger has moved on, and otherwise writes the next one. Each row of the
 * ledger holds the hash of the row before it; here the shape of a crown is drawn from the one below
 * in the same way. The jobs take turns at being first. A click on one of them lets it win.
 */
import { Group } from 'three';
import { rrect, soften, type V2 } from '../build';
import { dice, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

// ------------------------------------------------------------------ the machine, in its own frame
/** it leans toward the viewer, who looks down on the teeth */
const LEAN = 0.24;
const MIDDLE_Y = 5;
const MIDDLE_Z = 33;
/** a plate of the ledger: how wide its body is, how high, how deep, and where its back is */
const W = 76;
const BODY = 20;
const DEPTH = 30;
const BACK = 22;
/** the joint between two bodies: its height, the number of teeth, and the step between their heights */
const JOINT = 12.5;
const TEETH = 7;
const STEP = 4.5;
const LOWEST = 2;
const PITCH = BODY + JOINT;
const TOOTH = (W - 2) / TEETH;
/** the middle of the current plate, and of a block that has just gone in on top of it */
const TOP = 7;
const SEAT = TOP + PITCH;
/** how far above its seat a block travels, and how far above it one stops that does not fit */
const RISE = 19;
const STUCK = 2 * STEP;
/** plates that have gone down into the base stay there */
const SUNK = -91;
/** where the jobs have their blocks, and where one waits until the other has left */
const HOME = 120;
const WAIT = W + 8;
/** the blanks in a magazine: how far apart, and how many there are (the last one is out of sight) */
const BLANK = BODY + 1;
const STORE = 4;
/** plates and blocks in all: three in the tower, one in each hand, and the magazines */
const BLOCKS = 3 + 2 + 2 * STORE;
/** the ends of the frame */
const FLOOR = -103;
const HEAD = 109;
const BASE = -76;
/** the pinions on the carriages, and the pitch line of the rack they run along */
const PINION = 9;
const COGS = 14;
const RACK = 100;

// ------------------------------------------------------------------ one round, in seconds
/** both jobs read, and set off */
const READ = 0;
const GO = 1;
/** the first one goes down and is in; the tower sinks, and the first job makes way for the second */
const DOWN = 2.05;
const IN = 2.5;
const SINK = 2.95;
const SWAP = 3.5;
/** the second one goes down, and is refused */
const DOWN2 = 4.55;
const REFUSED = 4.85;
/** it is lifted, its job reads again, and it goes down once more */
const UP = 6.3;
const AGAIN = 6.7;
const DOWN3 = 7.8;
const IN2 = 8.25;
const SINK2 = 8.7;
const LEAVE = 9.3;
/** both take a new block from the magazine; the result stands still; the round is over */
const TAKE = [9.4, 10.3];
const DONE = 11.4;
const END = 13.5;
/** the first round begins with everything read, this long before the jobs set off */
const REST = 0.9;

/** How high the teeth of a crown are, 0 to 2, from left to right. */
type Cut = readonly number[];
const cuts: Cut[] = [];
/**
 * The crown of a revision. Each is drawn from the one before it. (A block cut for the old crown has
 * to stand level on the new one, so there is a tooth on either side that has come up all the way.)
 */
function crown(n: number): Cut {
  while (cuts.length <= n) {
    const last = cuts[cuts.length - 1] ?? Array<number>(TEETH).fill(0);
    const roll = dice(last.reduce((seed, h) => seed * 3 + h, cuts.length));
    const sides = [[0, 1, 2], [4, 5, 6]];
    let cut: number[];
    do cut = Array.from({ length: TEETH }, () => Math.floor(roll() * 3));
    while (!sides.every((side) => side.some((c) => cut[c]! - last[c]! === 2) && side.some((c) => !cut[c])));
    cuts.push(cut);
  }
  return cuts[n]!;
}

function build(k: Kit): Rig {
  const frame = new Group();
  frame.rotation.x = LEAN;
  frame.position.set(0, MIDDLE_Y, MIDDLE_Z);
  k.root.add(frame);
  /** a point of the page, seen from the side, in the frame's own y and z */
  const inFrame = (y: number, z: number): V2 => [(y - MIDDLE_Y) * Math.cos(LEAN) + (z - MIDDLE_Z) * Math.sin(LEAN), (z - MIDDLE_Z) * Math.cos(LEAN) - (y - MIDDLE_Y) * Math.sin(LEAN)];

  // ------------------------------------------------------------------ what stands still
  k.part((b) => {
    const outline: V2[] = [[-160, FLOOR], [160, FLOOR], [160, BASE], [54, BASE], [54, 66], [160, 66], [160, HEAD], [-160, HEAD], [-160, 66], [-54, 66], [-54, BASE], [-160, BASE]];
    b.prism(soften(outline, 5), 7, M.graphite, { at: [0, 0, -7], bevel: 1.2, back: true });
    // the ribs behind it, seen from the side and turned
    const [ly, lz] = inFrame(-96, 0.5);
    const [hy, hz] = inFrame(108, 0.5);
    for (const d of [-1, 1]) b.prism([[-lz, ly], [6.5, FLOOR + 3], [6.5, HEAD - 3], [-hz, hy]], 6, M.black, { at: [d * 46 - 3, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 1, back: true });

    // the base, with the window for the counter
    b.prism(rrect(124, BASE - FLOOR, 3), 6, M.black, { at: [0, (BASE + FLOOR) / 2, 56], bevel: 1, holes: [rrect(46, 21, 2, 30, 0)] });
    for (const d of [-1, 1]) {
      b.box(10, BASE - FLOOR, 56, M.black, { at: [d * 57, (BASE + FLOOR) / 2, 28], bevel: 0 });
      // the columns that guide the plates; a block comes down between their tips
      b.lathe([[4.6, 0], [4.6, SEAT - 6 - FLOOR], [1.6, SEAT + 1 - FLOOR], [0, SEAT + 1 - FLOOR]], M.rod, { at: [d * (W / 2 + 5.8), FLOOR, BACK + DEPTH / 2], rot: [-Math.PI / 2, 0, 0], bevel: 0.5, segs: 16 });
    }
    b.label('current', 11, { at: [-50, (BASE + FLOOR) / 2 + 2.6, 62], ink: 'light' });
    b.label('revision', 11, { at: [-50, (BASE + FLOOR) / 2 - 10.4, 62], ink: 'light' });

    // the magazines
    for (const [i, d] of [-1, 1].entries()) {
      const notch: V2[] = [[-44, FLOOR], [44, FLOOR], [44, 20], [14, 20], [14, -34], [-14, -34], [-14, 20], [-44, 20]];
      b.in({ at: [d * HOME, 0, 0] }, (q) => {
        q.prism(soften(notch, 4), 5, M.graphite, { at: [0, 0, 53], bevel: 1.1, holes: [rrect(78, 16.6, 2, 0, -88)] });
        for (const e of [-1, 1]) q.box(5, 20 - FLOOR, 53, M.black, { at: [e * 41.5, (20 + FLOOR) / 2, 26.5], bevel: 0.8 });
        q.box(80, 20 - FLOOR, 4, M.black, { at: [0, (20 + FLOOR) / 2, 2], bevel: 0 });
        q.label(`job ${i + 1}`, 13, { at: [0, -64, 58], ink: 'light', align: 'center', weight: 700 });
      });
    }

    // the rail the carriages hang on, and the rack in front of them
    b.rod([-150, 88, 9], [150, 88, 9], 3.6, M.rod);
    const pitch = (Math.PI * 2 * PINION) / COGS;
    const teeth: V2[] = [[146, RACK + 8], [-146, RACK + 8]];
    for (let x = -146; x + pitch <= 146.1; x += pitch) teeth.push([x, RACK - 1.2], [x + pitch * 0.3, RACK - 1.2], [x + pitch * 0.5, RACK + 1.3], [x + pitch * 0.8, RACK + 1.3]);
    b.prism(teeth, 6, M.steel, { at: [0, 0, 46], bevel: 0, crease: 20 });
    for (const d of [-1, 1]) b.slab(12, 32, 55, M.black, { at: [d * 152, 93, 0], r: 2.5, bevel: 1.2 });
  }, undefined, frame);

  // ------------------------------------------------------------------ what moves
  // revision 0 is no model: a table, on a rack that sinks into the base
  const table = k.part((b) => {
    b.slab(W, 14, DEPTH, M.steel, { at: [0, BODY / 2 - 7, BACK], r: 1.5, bevel: 1 });
    const rack: V2[] = [];
    for (let y = -BODY / 2 - 88; y < -BODY / 2 + 5; y += 5) rack.push([7, y], [7, y + 1.4], [9.4, y + 2.4], [9.4, y + 4]);
    b.prism([...rack, ...rack.map(([x, y]): V2 => [-x, y]).reverse()], 16, M.steel, { at: [0, 0, BACK + 7], bevel: 0, crease: 20 });
    b.label('revision 0', 11, { at: [0, BODY / 2 - 11, BACK + DEPTH], align: 'center' });
  }, undefined, frame);
  const bodies = k.copies(BLOCKS, (b) => void b.prism(rrect(W, BODY, 2), DEPTH, M.white, { at: [0, 0, BACK], bevel: 1.1, holes: [rrect(65, 14.8, 1)] }), frame);
  const names = new Flips(k, BLOCKS, { w: 64, h: 14, px: 11.5, time: 0.24 }, frame);
  // a tooth stands 2 px deep in the body it belongs to, and is stretched to the length it has
  const tooth = (white: boolean) => k.copies(BLOCKS * TEETH + (white ? 0 : TEETH), (b) => void b.prism(rrect(TOOTH - 0.7, 2), DEPTH - 3, white ? M.white : M.gray, { at: [0, 0, BACK + 1.5], bevel: 0.6 }), frame);
  const keys = tooth(true);
  const crowns = tooth(false);

  const carriages = k.copies(2, (b) => {
    b.slab(42, 26, 36, M.black, { at: [0, 85, 4], r: 4, bevel: 1.4 });
    b.cyl(2.6, 14, M.turned, { at: [0, RACK - PINION, 40], segs: 12, bevel: 0.5 });
  }, frame);
  const pinions = k.copies(2, (b) => void b.gear({ teeth: COGS, r: PINION, t: 5, hub: 4, bore: 2.4, rim: 3 }, M.steel), frame);
  const hands = k.copies(2, (b) => {
    b.slab(36, 14, 9, M.steelY, { at: [0, 0, BACK - 9.6], r: 2, bevel: 0.8 });
    for (const d of [-1, 1]) b.rod([d * 10, 4, BACK - 6], [d * 10, 38, BACK - 6], 2.3, M.rod, { segs: 12 });
  }, frame);

  const signs = new Flips(k, 2, { w: 76, h: 15, px: 11, time: 0.24 }, frame);
  for (const i of [0, 1]) signs.at(i, (i * 2 - 1) * HOME, -88, 50);
  const count = new Flips(k, 1, { w: 44, h: 19, px: 15, weight: 700, time: 0.24 }, frame).at(0, 30, (BASE + FLOOR) / 2, 52);

  // ------------------------------------------------------------------ the state of it
  /** the revision both jobs have read, the job that will be first, and the time in this round */
  let base = 0;
  let first = 0;
  let time = GO - REST;
  /** a click: the rest of the round goes by quickly, and this job is first in the next one */
  let hurry = false;
  let next = 1;
  /** which copy is where: the tower from the top, the block of each job, and its magazine from the top */
  let tower = [0, 1, 2];
  let held = [3, 4];
  let store = [0, 1].map((i) => Array.from({ length: STORE }, (_, j) => 5 + i * STORE + j));
  /** how far a job lifts its block when the pointer is on it */
  const nod = [new Spring(0, 0, 160, 0.7), new Spring(0, 0, 160, 0.7)];

  function turnOver(): void {
    const [a, b, c] = tower as [number, number, number];
    tower = [held[1 - first]!, held[first]!, a];
    held = store.map((s) => s[0]!);
    store = store.map((s, i) => [...s.slice(1), i ? c : b]);
    base += 2;
    first = next;
    next = 1 - first;
    time = READ;
    hurry = false;
  }

  /** A block or plate: its place, how far its teeth are set for one crown and then another, and its own crown. */
  function place(i: number, x: number, y: number, name: string): void {
    bodies.at(i, x, y, 0);
    names.at(i, x, y, BACK + DEPTH - 6.7).show(i, name);
  }
  /** The teeth of a block: `long` is how far each stands out below the body. */
  function key(i: number, x: number, y: number, long: (c: number) => number): void {
    for (let c = 0; c < TEETH; c++) {
      const e = long(c);
      keys.at(i * TEETH + c, x + (c - (TEETH - 1) / 2) * TOOTH, y - BODY / 2 + 1 - e / 2, 0).stretch(i * TEETH + c, 0, e);
    }
  }
  function rise(i: number, x: number, y: number, cut: Cut, up: number, red: number): void {
    for (let c = 0; c < TEETH; c++) {
      const h = mix(-0.6, LOWEST + STEP * cut[c]!, up);
      const q = i * TEETH + c;
      crowns.at(q, x + (c - (TEETH - 1) / 2) * TOOTH, y + BODY / 2 - 1 + h / 2, 0).stretch(q, 0, h).tint(q, HUE.red, red);
    }
  }
  /** the length of a tooth that fills the gap over a crown */
  const fits = (cut: Cut, c: number) => JOINT - 0.7 - LOWEST - STEP * cut[c]!;

  function draw(f: Frame, all: boolean): void {
    const t = time;
    const second = 1 - first;
    const sunk = ramp(SINK, SINK + 0.55, t) + ramp(SINK2, SINK2 + 0.55, t);
    const plateY = (n: number) => Math.max(SUNK, TOP + PITCH * (n - base - sunk));

    // the tower: its joints fit, and only the crown on top is red
    table.position.y = plateY(0);
    const redOf = (n: number) => (n < base ? 0 : 1 - ramp(0, 0.4, t - (n === base ? IN : IN2)));
    rise(BLOCKS, 0, plateY(0), crown(0), 1, base ? 0 : redOf(0));
    tower.forEach((i, j) => {
      const n = base - j;
      const y = n > 0 ? plateY(n) : SUNK;
      place(i, 0, y, n > 0 ? `revision ${n}` : '');
      key(i, 0, y, (c) => (n > 0 ? fits(crown(n - 1), c) : -0.6));
      rise(i, 0, y, crown(Math.max(0, n)), n > 0 ? 1 : 0, redOf(n));
    });

    for (const job of [0, 1]) {
      const d = job * 2 - 1;
      const leads = job === first;
      // where its carriage is, and how far its hand is above the seat
      const x = d * (leads
        ? HOME * (1 - ramp(GO, GO + 1.05, t) + ramp(SWAP, SWAP + 1, t))
        : mix(mix(HOME, WAIT, ramp(GO + 0.1, GO + 0.8, t)), 0, ramp(SWAP + 0.05, SWAP + 1.05, t)) + HOME * ramp(LEAVE, LEAVE + 1, t));
      const inAt = leads ? IN : IN2;
      let h = RISE * (1 - ramp(leads ? DOWN : DOWN3, inAt, t) + ramp(leads ? SINK : SINK2, (leads ? SINK : SINK2) + 0.4, t));
      if (!leads && t < UP) h = Math.max(STUCK, RISE * (1 - ramp(DOWN2, DOWN2 + 0.45, t)));
      else if (!leads && t < DOWN3) h = mix(STUCK, RISE, ramp(UP, UP + 0.3, t));
      const take = TAKE[leads ? 0 : 1]!;
      h -= RISE * (ramp(take + 0.3, take + 0.65, t) - ramp(take + 0.7, take + 1.1, t));
      nod[job]!.to = f.pointer.over && f.pointer.x * d > 60 && !all ? 4 : 0;
      h += nod[job]!.step(f.dt) * ramp(WAIT, HOME, Math.abs(x));

      carriages.at(job, x, 0, 0);
      pinions.pose(job, x, RACK - PINION, 45, 0, 0, x / PINION + Math.PI / 2 + (((job * 2 - 1) * HOME) / PINION) * 0);
      hands.at(job, x, SEAT + h, 0);

      // its block: on the hand until it is in, then part of the tower
      const n = base + (leads ? 1 : 2);
      const done = t >= inAt;
      const i = held[job]!;
      const bx = done ? 0 : x;
      const by = done ? plateY(n) : SEAT + h;
      const reads = t < READ + 0.2 ? '' : `revision ${leads || t < AGAIN + 0.1 ? base + 1 : base + 2}`;
      place(i, bx, by, reads);
      key(i, bx, by, (c) => {
        const late = c * 0.07;
        const set = mix(-0.6, fits(crown(base), c), ramp(READ + 0.25 + late, READ + 0.45 + late, t));
        return leads ? set : mix(set, fits(crown(base + 1), c), ramp(AGAIN + 0.25 + late, AGAIN + 0.45 + late, t));
      });
      rise(i, bx, by, crown(n), ramp(0.05, 0.4, t - inAt), leads ? redOf(n) : 1);

      // its magazine: a spring lifts the next blank to where the hand can take it
      const up = BLANK * ramp(take, take + 0.3, t);
      store[job]!.forEach((s, j) => {
        const y = !j && t > take + 0.68 ? SEAT + h : SEAT - BLANK * (j + 1) + up;
        place(s, d * HOME, y, '');
        key(s, d * HOME, y, () => -0.6);
        rise(s, d * HOME, y, crown(0), 0, 0);
      });

      signs.show(job, leads
        ? t < IN ? `read ${base}` : `published ${base + 1}`
        : t < REFUSED ? `read ${base}` : t < AGAIN ? 'stale_revision' : t < IN2 ? `read ${base + 1}` : `published ${base + 2}`);
    }
    count.show(0, String(base + (t < IN ? 0 : t < IN2 ? 1 : 2)));
    for (const flips of [names, signs, count]) flips.step(f.dt, all);
  }

  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        // the refusal, in a tower that has grown a little
        while (base < 2) turnOver();
        time = REFUSED + 0.6;
        draw(f, true);
        return false;
      }
      settled = false;
      time += f.dt * (hurry ? 3 : 1);
      if (time >= (hurry ? DONE : END)) turnOver();
      draw(f, false);
      return true;
    },
    press(x) {
      if (Math.abs(x) > 60) next = x < 0 ? 0 : 1;
      if (time < GO) first = next;
      else hurry = true;
      settled = false;
    },
  };
}

export default { ...SIZE.s, build } satisfies RigModule;
