/**
 * model-ledger: two release jobs want to publish a model on the same ledger.
 *
 * The ledger is the tower in the middle, one plate for each revision, which sinks into the base as
 * it grows. The crown on top is red, and a block goes in only when its teeth are set for that crown.
 * Both jobs have read the same revision, so their blocks have the same teeth. The one that gets there
 * first goes in, and the crown that rises from it has another shape. The second block comes down on
 * teeth it does not fit, and stays up: stale_revision. Its job lifts it, reads the ledger again, sets
 * the teeth for the new crown, and publishes the revision after that.
 *
 * This is the project's compare and swap: promote() names the revision it expects, is refused with
 * stale_revision when the ledger has moved on, and otherwise writes the next one. Each row of the
 * ledger holds the hash of the row before it; here the shape of a crown is drawn from the one below
 * in the same way. The jobs take turns at being first. A click on one of them lets it win.
 *
 * What drives what. Each carriage has a motor whose pinion rolls along the rack and takes it from its
 * magazine to the tower and back; a cylinder in it lowers the hand. A published plate engages two
 * lead screws with a half nut on either side, and the screws turn together and take the whole tower
 * down by one plate, so the next seat is always at the same height.
 */
import { Group } from '../solid';
import { rrect, soften, type V2 } from '../build';
import { screwTurn } from '../mechanics';
import { dice, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Flips, Round } from '../shared';
import { HUE, M } from '../surf';

// ------------------------------------------------------------------ the machine, in its own frame
/** it leans toward the viewer, who looks down on the teeth */
const LEAN = 0.24;
const MIDDLE_Y = 11;
const MIDDLE_Z = 33;
/** a plate of the ledger: how wide its body is, how high, how deep, and where its back is */
const W = 76;
const BODY = 20;
const DEPTH = 30;
const BACK = 22;
/** the joint between two bodies: its height, the number of teeth, their least height and the step to the next */
const JOINT = 13.4;
const TEETH = 7;
const LOWEST = 2;
const STEP = 4.5;
const PITCH = BODY + JOINT;
const TOOTH = (W - 2) / TEETH;
/** the least a tooth is made: it is stretched from there */
const TIP = 1.5;
/** how far a tooth stands out that sets off: its end is just below the edge of the body */
const IN_RIM = -0.6;
/** the middle of the current plate, and of a block that has just gone in on top of it */
const TOP = 7;
const SEAT = TOP + PITCH;
/** how far above its seat a block travels, and how far above it one stops that does not fit */
const RISE = 19;
const STUCK = 2 * STEP;
/** the lead screws on both sides: their middle, their radius, and the way of a plate in one turn (two threads run side by side) */
const SCREW = { x: W / 2 + 6, r: 5, lead: PITCH / 1.5 };
/** the plates of the tower that are in sight at the start of a round */
const TOWER = 3;
/** where the jobs have their blocks, and where one waits until the other has left */
const HOME = 120;
const WAIT = W + 8;
/** how far apart the blocks in a magazine are, and how many it needs (the last one is out of sight) */
const NEXT = BODY + 3;
const STORE = 4;
const BLOCKS = TOWER + 2 + 2 * STORE;
/** the frame: its lower and upper end */
const FLOOR = -103;
const HEAD = 109;
/** the base: its bottom, its top, its front, how far back its lid goes, half its width, and where the counter is */
const FOOT = -99;
const BASE = -69;
const FRONT = 76;
const LID = BACK + DEPTH + 0.6;
const BASE_W = 70;
const COUNT_X = 26;
/** where a plate comes to rest on the floor of the base, and how far back it is out of sight behind the wall */
const REST = FOOT + 3.2 + BODY / 2;
const AWAY = -100;
/**
 * z of what has gone this part (0 to 1) of the way there. What has arrived waits much farther back:
 * the page plays the sound of whatever stops, and there nobody hears it being moved.
 */
const behind = (gone: number) => (gone < 1 ? AWAY * gone : -900);
/** the pinions on the carriages, and the pitch line of the rack they run along */
const PINION = 9;
const COGS = 14;
const RACK = 100;

// ------------------------------------------------------------------ one round, in seconds
/** both jobs have read the ledger, and set off with a block whose teeth are set for it */
const GO = 0.3;
/** the first one is in; the second one is refused, reads again, and is in; the next round */
const IN = 2.4;
const REFUSED = IN + 2.65;
const AGAIN = IN + 4.9;
const IN2 = AGAIN + 1.6;
const END = IN2 + 3.2;
/** the job that was first has its next block by then, and reads the ledger for it already */
const EARLY = IN2 + 2.2;
/** the other one has only just taken its block, reads the ledger at 0, and lifts it for so much longer */
const LATE = 0.4;

/** Times and values: it eases from each to the next. */
type Keys = readonly (readonly [time: number, value: number])[];
const at = (keys: Keys, t: number) => {
  let v = keys[0]![1];
  for (let i = 1; i < keys.length; i++) v += (keys[i]![1] - keys[i - 1]![1]) * ramp(keys[i - 1]![0], keys[i]![0], t);
  return v;
};
/** how many plates the tower has sunk */
const SINKS: Keys = [[IN + 0.25, 0], [IN + 1.45, 1], [IN2 + 0.25, 1], [IN2 + 1.45, 2]];
/**
 * What the first job does and what the second: how far out its carriage is, how far its hand is
 * above the seat, how far its magazine has risen, and when the hand takes the next block from it.
 * (The second one comes down on a crown it does not fit, leans on it, and is lifted off again.
 * Meanwhile the first one takes its next block.)
 */
const JOBS: readonly { x: Keys; hand: Keys; feed: Keys; taken: number }[] = [
  {
    x: [[GO, HOME], [GO + 1.6, 0], [IN + 0.8, 0], [IN + 2.9, HOME]],
    hand: [[IN - 0.9, RISE], [IN, 0], [IN + 0.3, 0], [IN + 1.1, RISE], [IN + 3.7, RISE], [IN + 4.5, 0], [IN + 4.55, 0], [IN + 5.5, RISE]],
    feed: [[REFUSED + 0.3, 0], [IN + 4.2, NEXT]],
    taken: IN + 4.52,
  },
  {
    x: [[GO + 0.15, HOME], [GO + 1.2, WAIT], [IN + 0.85, WAIT], [IN + 2.1, 0], [IN2 + 0.8, 0], [IN2 + 2.3, HOME]],
    hand: [[IN + 1.85, RISE], [REFUSED, STUCK], [IN + 3.9, STUCK], [AGAIN - 0.1, RISE], [IN2 - 0.9, RISE], [IN2, 0], [IN2 + 0.3, 0], [IN2 + 1.1, RISE], [IN2 + 2, RISE], [IN2 + 2.75, 0], [IN2 + 2.8, 0], [END + LATE, RISE]],
    feed: [[IN2 + 1.2, 0], [IN2 + 2.2, NEXT]],
    taken: IN2 + 2.78,
  },
];

// ------------------------------------------------------------------ the teeth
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
const high = (cut: Cut, c: number) => LOWEST + STEP * cut[c]!;
/** the tooth of a block that fills the gap over a crown */
const low = (cut: Cut, c: number) => JOINT - 0.7 - high(cut, c);

function build(k: Kit): Rig {
  const frame = new Group();
  frame.rotation.x = LEAN;
  frame.position.set(0, MIDDLE_Y, MIDDLE_Z);
  k.root.add(frame);
  /** a point of the page, seen from the side, in the frame's own y and z */
  const inFrame = (y: number, z: number): V2 => [(y - MIDDLE_Y) * Math.cos(LEAN) + (z - MIDDLE_Z) * Math.sin(LEAN), (z - MIDDLE_Z) * Math.cos(LEAN) - (y - MIDDLE_Y) * Math.sin(LEAN)];

  // ------------------------------------------------------------------ what stands still
  const baseY = (BASE + FOOT) / 2;
  k.part((b) => {
    const outline: V2[] = [[-160, FLOOR], [160, FLOOR], [160, BASE], [58, BASE], [58, 66], [160, 66], [160, HEAD], [-160, HEAD], [-160, 66], [-58, 66], [-58, BASE], [-160, BASE]];
    b.prism(soften(outline, 5), 7, M.graphite, { at: [0, 0, -7], bevel: 1.2, back: true });
    // the ribs behind it, seen from the side and turned
    const [ly, lz] = inFrame(-96, 0.5);
    const [hy, hz] = inFrame(108, 0.5);
    for (const d of [-1, 1]) b.prism([[-lz, ly], [6.5, FLOOR + 3], [6.5, HEAD - 3], [-hz, hy]], 6, M.black, { at: [d * 46 - 3, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 1, back: true });

    // the base: the tower goes down into it, behind the housing of the counter
    b.prism(rrect(BASE_W * 2, BASE - FOOT, 3), 6, M.black, { at: [0, baseY, FRONT - 6], bevel: 1.1, holes: [rrect(79, 16.6, 2, COUNT_X, 0)] });
    b.box(BASE_W * 2 - 10, 3, FRONT - 6 - LID, M.black, { at: [0, BASE - 1.6, (FRONT - 6 + LID) / 2], bevel: 0 });
    b.box(BASE_W * 2 - 10, BASE - FOOT, 1.4, M.black, { at: [0, baseY, LID + 0.7], bevel: 0 });
    b.box(BASE_W * 2 - 10, 3, FRONT - 6, M.black, { at: [0, FOOT + 1.6, (FRONT - 6) / 2], bevel: 0 });
    for (const d of [-1, 1]) {
      b.box(10, BASE - FOOT - 0.4, FRONT - 6, M.black, { at: [d * (BASE_W - 5.2), baseY, (FRONT - 6) / 2], bevel: 0.8 });
    }
    b.label('current', 11.5, { at: [-64.5, baseY - 4.2, FRONT], ink: 'light' });

    // the magazines
    const notch: V2[] = [[-44, FLOOR], [44, FLOOR], [44, 20], [22, 20], [22, -36], [-22, -36], [-22, 20], [-44, 20]];
    for (const i of [0, 1]) {
      b.in({ at: [(i * 2 - 1) * HOME, 0, 0] }, (q) => {
        q.prism(soften(notch, 4), 5, M.graphite, { at: [0, 0, 53], bevel: 1.1, holes: [rrect(79, 16.6, 2, 0, -88)] });
        for (const d of [-1, 1]) q.box(3, 20 - FLOOR, 53, M.black, { at: [d * 42.5, (20 + FLOOR) / 2, 26.5], bevel: 0.8 });
        q.box(80, 20 - FLOOR, 4, M.black, { at: [0, (20 + FLOOR) / 2, 2], bevel: 0 });
        q.label(`job ${i + 1}`, 13, { at: [0, -63, 58], ink: 'light', align: 'center', weight: 700 });
      });
    }

    // the rail the carriages hang on, and the rack in front of them
    b.rod([-150, 88, 9], [150, 88, 9], 3.6, M.rod);
    const pitch = (Math.PI * 2 * PINION) / COGS;
    const rack: V2[] = [[147, RACK + 8], [-147, RACK + 8], [-147, RACK + 1.4]];
    for (let x = -36 * pitch; x < 147 - pitch / 2; x += pitch) rack.push([x - pitch * 0.34, RACK + 1.4], [x - pitch * 0.13, RACK - 1.3], [x + pitch * 0.13, RACK - 1.3], [x + pitch * 0.34, RACK + 1.4]);
    rack.push([147, RACK + 1.4]);
    b.prism(rack, 6, M.steel, { at: [0, 0, 46], bevel: 0, crease: 20 });
    for (const d of [-1, 1]) b.slab(12, 32, 55, M.black, { at: [d * 152, 93, 0], r: 2.5, bevel: 1.2 });
  }, undefined, frame);

  // ------------------------------------------------------------------ what moves
  const bodies = k.copies(BLOCKS, (b) => {
    b.prism(rrect(W, BODY, 2), DEPTH, M.white, { at: [0, 0, BACK], bevel: 1.1, holes: [rrect(65, 14.8, 1)] });
    // the half nuts, which the thread of the screws runs through
    for (const d of [-1, 1]) b.box(3.4, 9, 10, M.brass, { at: [d * (W / 2 + 1), -4.5, BACK + DEPTH / 2], bevel: 0.6 });
  }, frame);
  const screws = k.copies(2, (b) => b.in({ rot: [-Math.PI / 2, 0, 0] }, (q) => {
    for (const a of [0, Math.PI]) q.thread(SCREW.r, SCREW.lead, SEAT - 5 - FOOT, M.steel, { rot: [0, 0, a], segs: 9 });
  }), frame);
  const names = new Flips(k, BLOCKS, { w: 64, h: 14, px: 11.5 }, frame);
  // (first the teeth under all the blocks, then the crowns on top of them)
  const teeth = k.copies(2 * BLOCKS * TEETH, (b) => void b.prism(rrect(TOOTH - 0.7, TIP), DEPTH - 3, M.white, { at: [0, 0, BACK + 1.5], bevel: 0.6 }), frame);
  const CROWNS = BLOCKS * TEETH;

  const carriages = k.copies(2, (b) => {
    b.slab(42, 26, 32, M.black, { at: [0, 85, 4], r: 4, bevel: 1 });
    b.slab(42, 26, 4, M.steelY, { at: [0, 85, 36.5], r: 4, bevel: 1 });
    b.cyl(2.6, 14, M.turned, { at: [0, RACK - PINION, 40], segs: 12, bevel: 0.5 });
  }, frame);
  const pinions = k.copies(2, (b) => void b.gear({ teeth: COGS, r: PINION, t: 5, hub: 4, bore: 2.4, rim: 3 }, M.brass, { hubSurf: M.turned }), frame);
  const hands = k.copies(2, (b) => {
    b.slab(36, 14, 9, M.steelY, { at: [0, 0, BACK - 9.6], r: 2, bevel: 0.8 });
    for (const d of [-1, 1]) b.rod([d * 10, 4, BACK - 6], [d * 10, 38, BACK - 6], 2.3, M.rod, { segs: 12 });
  }, frame);
  const signs = new Flips(k, 3, { w: 77, h: 15, px: 11 }, frame);
  for (const i of [0, 1]) signs.at(i, (i * 2 - 1) * HOME, -88, 50);
  // the third one is the counter
  signs.at(2, COUNT_X, baseY, FRONT - 9);

  // ------------------------------------------------------------------ the state of it
  /** the revision both jobs read (the ledger starts with a few, so that there is a tower) */
  let base = TOWER;
  const clock = new Round(END);
  /** the job that is first in this round, and in the next */
  let first = 0;
  let next = 1;
  /** the one that was second in the round before, and takes its block at the end of it */
  let late = 1;
  /** which block is where: in the tower and in the magazines from the top, and in the hands */
  const tower = Array.from({ length: TOWER }, (_, i) => i);
  let held = [TOWER, TOWER + 1];
  const store = [0, 1].map((job) => Array.from({ length: STORE }, (_, i) => TOWER + 2 + job * STORE + i));
  /** a job lifts its block a little when the pointer is on it */
  const nod = [new Spring(0), new Spring(0)];

  function turnOver(): void {
    tower.unshift(held[1 - first]!, held[first]!);
    held = store.map((s) => s.shift()!);
    // the two plates that went behind the wall are used again
    tower.splice(TOWER).forEach((i, job) => store[job]!.push(i));
    base += 2;
    late = 1 - first;
    first = next;
    next = 1 - first;
  }

  // ------------------------------------------------------------------ drawing it
  /** the middle of the plate of a revision when the tower has sunk so many times, down to the floor of the base */
  const lies = (n: number, sunk: number) => Math.max(REST, TOP + PITCH * (n - base - sunk));
  /** and on its way (so that what comes down on the floor is set down there) */
  const plateY = (n: number) => {
    const sunk = at(SINKS, clock.at);
    const from = Math.floor(sunk);
    return mix(lies(n, from), lies(n, from + 1), sunk - from);
  };
  /** the height of the joint under it (it closes on the floor of the base, and the teeth give way) */
  const joint = (n: number) => plateY(n) - plateY(n - 1) - BODY;
  /** when a revision is published: before this round, in it, or after it */
  const publishedAt = (n: number) => (n <= base ? -Infinity : n === base + 1 ? IN : n === base + 2 ? IN2 : Infinity);
  /** how far tooth `c` of a block has been set: it is done from the left, after its job has read the ledger */
  const isSet = (c: number, read: number) => ramp(read + 0.1 + c * 0.07, read + 0.55 + c * 0.07, clock.at);

  /** how far a tooth under the plate (or the block) of a revision is out */
  function keyOf(i: number, n: number, c: number): number {
    const own = low(crown(n - 1), c);
    if (n <= base) return own;
    if (n > base + 2) return mix(IN_RIM, own, isSet(c, EARLY));
    // both jobs set their block for the revision they have read, and the second one does it again
    const old = mix(IN_RIM, low(crown(base), c), isSet(c, i === held[late] ? 0 : EARLY - END));
    return n === base + 1 ? old : mix(old, own, isSet(c, AGAIN));
  }

  /** Sets one tooth: it stands out by `e`, up or down from the edge of a body. (Drawn in, it is not there at all.) */
  function setTooth(q: number, x: number, edge: number, z: number, up: 1 | -1, e: number): void {
    const h = Math.max(TIP, e);
    teeth.at(q, x + ((q % TEETH) - (TEETH - 1) / 2) * TOOTH, edge + up * (e - h / 2), e > IN_RIM ? z : -900).stretch(q, 0, h - TIP);
  }

  /** Sets block `i` as the plate of revision `n`, or as what is going to be it. */
  function setPlate(i: number, n: number, x: number, y: number, z: number, name: string): void {
    bodies.at(i, x, y, z);
    names.at(i, x, y, z + BACK + DEPTH - 6.7).show(i, name);
    const since = clock.at - publishedAt(n);
    // only the last crown is red
    const red = 1 - ramp(0, 0.6, clock.at - publishedAt(n + 1));
    for (let c = 0, q = i * TEETH; c < TEETH; c++, q++) {
      setTooth(q, x, y - BODY / 2, z, -1, Math.min(keyOf(i, n, c), joint(n)));
      const up = ramp(0.1 + c * 0.06, 0.7 + c * 0.06, since);
      setTooth(CROWNS + q, x, y + BODY / 2, z, 1, Math.min(mix(IN_RIM, high(crown(n), c), up), joint(n + 1) - low(crown(n), c)));
      if (red > 0) teeth.tint(CROWNS + q, HUE.red, red);
      else teeth.tint(CROWNS + q, HUE.gray, 0.55);
    }
  }

  /** Sets a block that has not been taken from its magazine yet. */
  function setSpare(i: number, x: number, y: number, z: number): void {
    bodies.at(i, x, y, z);
    names.at(i, x, y, z + BACK + DEPTH - 6.7).show(i, 'model');
    for (let q = i * TEETH; q < (i + 1) * TEETH; q++) {
      teeth.lift(q, -900);
      teeth.lift(CROWNS + q, -900);
    }
  }

  function drawJob(f: Frame, job: number, all: boolean): void {
    const t = clock.at;
    const side = job * 2 - 1;
    const second = job !== first;
    const plan = JOBS[second ? 1 : 0]!;
    const x = side * at(plan.x, t);
    nod[job]!.to = f.pointer.over && f.pointer.x * side > 60 && !all ? 4 : 0;
    // (it does not lift anything while it is down at the magazine)
    const up = job === late && t < LATE ? at(JOBS[1]!.hand, END + t) : at(plan.hand, t);
    const hand = SEAT + up + (all ? nod[job]!.set(0) : nod[job]!).step(f.dt) * ramp(WAIT, HOME, Math.abs(x)) * (up / RISE);
    carriages.at(job, x, 0, 0);
    // (a gap between two of its teeth is up when it is in the middle, where the rack has a tooth)
    pinions.pose(job, x, RACK - PINION, 45, 0, 0, Math.PI / 2 + Math.PI / COGS + x / PINION);
    hands.at(job, x, hand, 0);

    // its block rides on the hand until it is in, and then on the tower
    const n = base + (second ? 2 : 1);
    const isIn = t >= publishedAt(n);
    const readAgain = second && t > AGAIN;
    const name = t < 0.15 && job === late ? 'model' : `revision ${readAgain ? n : base + 1}`;
    setPlate(held[job]!, n, isIn ? 0 : x, isIn ? plateY(n) : hand, 0, name);

    // its magazine: a spring lifts the next block to where the hand can take it, and another one
    // comes in from behind the wall under the last
    const spares = store[job]!;
    const early = !second && t > EARLY;
    if (early) setPlate(spares[0]!, base + 3, x, hand, 0, `revision ${base + 3}`);
    for (let j = early ? 1 : 0; j < STORE; j++) {
      setSpare(spares[j]!, side * HOME, !j && t > plan.taken ? hand : SEAT - NEXT * (j + 1) + at(plan.feed, t), j === STORE - 1 ? behind(ramp(1.4, 0.2, t)) : 0);
    }

    signs.show(job, early ? `read ${base + 2}` : isIn ? `published ${n}` : second && t > REFUSED && !readAgain ? 'stale_revision' : `read ${readAgain ? n - 1 : base}`);
  }

  function draw(f: Frame, dt: number, all: boolean): void {
    const t = clock.at;
    for (let j = 0; j < TOWER; j++) {
      // a plate that lies on the floor of the base is not seen there, and goes behind the wall. Its
      // label is turned back there, where nobody sees or hears it
      const down = SINKS[(TOWER - j) * 2 - 1]?.[0] ?? END;
      const z = behind(ramp(0.2, 1.4, t - down));
      setPlate(tower[j]!, base - j, 0, plateY(base - j), z, z < AWAY ? 'model' : `revision ${base - j}`);
    }
    for (let job = 0; job < 2; job++) drawJob(f, job, all);
    signs.show(2, `revision ${base + (t < IN ? 0 : t < IN2 ? 1 : 2)}`);
    // the pointer finds the block that is at the tower or on its way there
    const near = Math.abs(at(JOBS[0]!.x, t)) < Math.abs(at(JOBS[1]!.x, t)) && t < IN + 1 ? 0 : 1;
    const job = near ? 1 - first : first;
    blockIs.x = (job * 2 - 1) * at(JOBS[near]!.x, t);
    blockIs.y = seen(SEAT + at(JOBS[near]!.hand, t), 52).y;
    names.step(dt, all);
    signs.step(dt, all);
    for (const i of [0, 1]) screws.pose(i, (i * 2 - 1) * SCREW.x, FOOT, BACK + DEPTH / 2, 0, screwTurn(at(SINKS, t), SCREW.lead / PITCH), 0);

    const [one, two] = [`Job ${first + 1}`, `Job ${2 - first}`];
    if (t < IN + 1.1) k.say(`Both jobs have read revision ${base}. ${one} is first, and its block fits.`);
    else if (t < AGAIN + 0.2) k.say(`${two} still has the old teeth. It does not fit and is refused.`);
    else k.say(`${two} reads the ledger again. Now it fits, and no work is lost.`);
  }

  // ------------------------------------------------------------------ what each part is
  /** a point of the frame as a point of the page */
  const seen = (y: number, z: number) => ({ y: MIDDLE_Y + y * Math.cos(LEAN) - z * Math.sin(LEAN), z: MIDDLE_Z + z * Math.cos(LEAN) + y * Math.sin(LEAN) });
  for (const i of [0, 1]) k.tell({ x: (i * 2 - 1) * HOME, ...seen(-42, 58), w: 88, h: 120, name: `Job ${i + 1}`, plain: 'A program that wants to publish its model as the next revision.', exact: 'promote(expected_revision): a compare-and-swap' });
  k.tell({ x: 0, ...seen(TOP + BODY / 2 + 6, 52), w: W, h: 14, name: 'Red teeth', plain: 'Their shape follows from the plate below. Only a block cut for them goes in.', exact: 'Each row stores the SHA-256 hash of the row before it' });
  k.tell({ x: 0, ...seen(-28, 52), w: W, h: 66, name: 'The ledger', plain: 'All revisions so far. Changing an old one would break the fit of the rest.', exact: 'A hash-chained audit log that can be verified' });
  k.tell({ x: 0, ...seen(baseY, FRONT), w: BASE_W * 2, h: BASE - FOOT, name: 'Counter', plain: 'The newest revision, which every job has to start from.', exact: 'It moves by one with each promotion or rollback that succeeds' });
  k.tell({ x: 0, ...seen(RACK + 2, 50), w: 290, h: 16, name: 'Rack', plain: 'The carriages roll along it with a small gear and bring the blocks.', exact: 'A recorded race of four promoters has exactly one winner' });
  for (const d of [-1, 1]) k.tell({ x: d * (SCREW.x + 2), ...seen(-14, 40), w: 14, h: 92, name: 'Lead screw', plain: 'Both screws turn together and take the ledger down by one plate.', exact: 'So the next block always finds its seat at the same height' });
  const blockIs = k.tell({ x: 0, ...seen(SEAT, 52), w: W, h: BODY + 4, name: 'Next block', plain: 'The model that wants to go in, with teeth for the revision its job has read.', exact: 'Refused with stale_revision when the ledger has moved on' });

  let settled = false;
  let started = false;
  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        clock.at = REFUSED + 0.3;
        draw(f, 0, true);
        return false;
      }
      settled = false;
      const round = clock.n;
      const dt = clock.step(f.dt);
      if (clock.n > round) turnOver();
      draw(f, dt, !started);
      started = true;
      return true;
    },
    press(x) {
      if (Math.abs(x) > 60) next = x < 0 ? 0 : 1;
      // (with motion off there is no round to finish)
      if (settled) turnOver();
      else if (clock.at > GO) clock.press(GO);
      else [first, next] = [next, 1 - next];
      settled = false;
    },
  };
}

export default { ...SIZE.s, pace: 1.8, begin: 0.8, reach: [158, 110], build } satisfies RigModule;
