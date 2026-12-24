/**
 * The way of one request through an application that is built on a language model.
 *
 * A transfer line. Six carriers stand on a rail, a step apart, and with every beat all of them move
 * on by one place. A new one comes in at the left. At each of the four stations a tool comes down
 * and leaves one layer on what the carrier brings, so the whole story can be read from left to
 * right at any moment: pages from the sources, the words that the model writes, the result of a
 * tool, and the clip of the check that holds it together. At the end the bar in front, which said
 * Request, is turned over to Answer, and the carrier goes out. The red one is the one to follow.
 *
 * What drives what: the motor turns one shaft. At its upper end this turns a row of gears, and on
 * every second of them sits a cam that pushes its tool down (or a platform back through the wall)
 * against a spring. At its lower end it turns the barrel. The groove in it runs straight round, so
 * the carriers stand still, and then slants to the next place, so they move. Motor, cams and barrel
 * turn evenly all the time; everything here is worked out from that one turn (`beat`).
 *
 * The words are the first ones that the small model in src/lm writes for a term from src/content.ts,
 * and the pins are its feed-forward units, standing as high as they are active.
 */
import { concepts } from '../../content';
import { loadModel } from '../../lm/load';
import type { StepView } from '../../lm/model';
import type { Builder, V3 } from '../build';
import { LYING, motor, pillow, rail, standoff } from '../machine';
import { Cam, gearOutline, meshed, rackOutline, TAU } from '../mechanics';
import { blend, clamp, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, SIZE, Spring } from '../rig';
import { Dial, plate } from '../shared';
import { HUE, M } from '../surf';

/** The requests, in turn: the term the model is given, and the pages that are taken (of twelve). */
const REQUESTS = [
  { concept: 'eval-gate', pages: [2, 5, 9] },
  { concept: 'cap-issue', pages: [3, 7, 10] },
  { concept: 'time-then', pages: [1, 6, 12] },
] as const;
const PAGES = 3;
const WORDS = 3;
const DOCS = 12;

/** the places on the line, and what the four in the middle are called */
const PLACES = 6;
const NAMES = ['In', 'Sources', 'Model', 'Tools', 'Check', 'Out'] as const;
const OUT = PLACES - 1;

/** How many times faster than the seconds in this file it runs. */
const PACE = 2;
/** Seconds for one turn of the main shaft. In the first part of it the carriers move. */
const BEAT = 4;
const MOVE = 0.37;
/** The cams: how much of a turn they take to push, to hold, and to let go. */
const PUSH = 0.27;
const HOLD = 0.06;
/** When each cam begins to push: the stations one after the other, then the platforms at both ends. */
const FROM = [0.33, 0.33, 0.345, 0.36, 0.375, 0.72] as const;
/** a layer lies on the carrier from this moment on */
const given = (place: number): number => place + FROM[place]! + PUSH + HOLD / 2;
/** what a tool leaves next slides out to it while the tool is up: from here to there of a turn */
const NEXT = [0.19, 0.4] as const;

const lift = (part: number): number => ramp(0, PUSH, part) - ramp(PUSH + HOLD, 2 * PUSH + HOLD, part);
/** How far the carriers have come after this many turns, in places. */
const moved = (beat: number): number => Math.floor(beat) + ramp(0, MOVE, beat - Math.floor(beat));
const frac = (x: number): number => x - Math.floor(x);

/** a hole seen from the front */
const DARK = { c: 0x08090a, r: 1, m: 0 };

/** What the small model writes for a term, and how active its units are at each word. */
interface Draft {
  text: string;
  units: Float32Array;
}
async function write(terms: readonly string[]): Promise<{ drafts: Draft[]; layers: number; ff: number }> {
  const lm = await loadModel();
  const { layers, ff } = lm.config;
  const drafts = terms.map((term) => {
    lm.reset();
    let view: StepView | null = null;
    for (const id of lm.encode(term)) view = lm.feed(id);
    let text = '';
    const units = new Float32Array(WORDS * layers * ff);
    for (let w = 0; w < WORDS && view; w++) {
      // the units that led to a word are those of the token read before it
      units.set(view.mlp, w * layers * ff);
      text += lm.pieces[view.top[0]!]!;
      view = lm.feed(view.top[0]!);
    }
    return { text: text.trim(), units };
  });
  return { drafts, layers, ff };
}

async function build(k: Kit): Promise<Rig> {
  const { small } = k;
  const s = k.still;
  const W = k.w;
  const H = k.h;
  // ------------------------------------------------------------------ where things go
  const pitch = small ? 57 : 95;
  const u = pitch / 97;
  const X = (place: number) => (small ? 10.5 : 18) + (place - 2.5) * pitch;
  const base = 8 * u;
  const camY = H / 2 - 50 * u;
  const barrel = { y: -H / 2 + (small ? 25 : 45), z: 34 * u, r: 21 * u, pin: 3.4 * u };
  /** the top of a carrier, on which the layers lie */
  const top = barrel.y + (small ? 38 : 78);
  /** the layers: how high each is, and where it begins */
  const layer = small ? [22, 12, 12, 12] : [34, 18, 18, 18];
  const under = layer.map((_, i) => top + layer.slice(0, i).reduce((a, b) => a + b, 0));
  const load = layer.reduce((a, b) => a + b, 0);
  const wide = 78 * u;
  const bridge = { h: small ? 17 : 25, y: 0, z: 36 * u, t: 5 * u };
  const type = small ? 11.5 : 15;
  const cam = new Cam((part) => 26 * u * lift(part), 15 * u, 5 * u);
  const stroke = 26 * u;
  const rollY = camY - cam.out(-Math.PI / 2, -Math.PI / 2);
  const headY = rollY - 12 * u;
  bridge.y = headY - (small ? 30 : 46);
  const zone = bridge.y - bridge.h / 2 - 5 * u;

  const { drafts, layers, ff } = await write(REQUESTS.map((r) => concepts.find((c) => c.id === r.concept)!.term));

  plate(s, 0, 0, W, H, { t: base, screws: !small });

  // ------------------------------------------------------------------ the gears and the cams
  // (between two gears with a cam sits one that only passes the turn on, so all cams turn the same way)
  const TEETH = 16;
  const r = pitch / 4;
  const gearZ = 14 * u;
  const gears = k.copies(PLACES * 2 - 1, (b) => {
    b.teeth = TEETH;
    b.prism(gearOutline(TEETH, r), 6 * u, M.white, { bevel: 0.8 * u, crease: 26 });
    b.lathe([[7 * u, 6 * u], [7 * u, 8 * u], [3 * u, 8 * u]], { ...M.turned, p: 0 }, { bevel: 0.6 * u, segs: 12 });
  });
  const gearX = (i: number) => X(0) + (i * pitch) / 2;
  for (let i = 0; i < gears.max; i++) {
    s.cyl(11 * u, 5 * u, M.black, { at: [gearX(i), camY, base], segs: 16 });
    s.cyl(3.6 * u, (i % 2 ? 26 : 35) * u - base, M.turned, { at: [gearX(i), camY, base], segs: 14 });
    if (i % 2) gears.tint(i, HUE.gray, 0.75);
  }
  const cams = k.copies(PLACES, (b) => {
    b.prism(cam.outline(48), 7 * u, { ...M.steel, c: 0x9da1a6 }, { bevel: 0.8 * u });
    b.cyl(8 * u, 9.5 * u, M.turned, { segs: 20 });
  });

  // ------------------------------------------------------------------ the motor and the shaft it turns
  const pinion = { teeth: 8, x: gearX(0) - r * 1.5 };
  const shaftX = -W / 2 + 23 * u;
  const shaftZ = 24 * u;
  const motorY = zone - 78 * u;
  const pinionPart = k.part((b) => void b.gear({ teeth: pinion.teeth, r: r / 2, t: 6 * u, hub: 5 * u }, M.brass, { hubSurf: M.turned }), { at: [pinion.x, camY, gearZ] });
  // the two boxes in which bevel gears take the turn round a corner
  s.slab(38 * u, 36 * u, gearZ - 2 * u, M.black, { at: [(pinion.x + shaftX) / 2, camY, 0], r: 3 * u, bevel: 1.2 * u });
  s.box(22 * u, 24 * u, 32 * u, M.black, { at: [shaftX, camY - 24 * u, base + 16 * u], bevel: 1.4 * u });
  s.slab(27 * u, 38 * u, 40 * u, M.black, { at: [shaftX, barrel.y, base], r: 3 * u, bevel: 1.4 * u });
  for (const d of [-1, 1]) s.screw(shaftX + d * 8 * u, barrel.y - d * 13 * u, base + 40 * u, 2.6 * u, M.steel);
  motor(s, 25 * u, 62 * u, { at: [shaftX, motorY + 31 * u, shaftZ - 12.5 * u], rot: [0, 0, Math.PI / 2] });
  const shaft = k.part((b) => {
    const [y0, y1] = [barrel.y + 14 * u, camY - 20 * u];
    b.rod([0, y0, 0], [0, y1, 0], 3.2 * u, M.rod, { segs: 12 });
    // two couplings, each with a clamping screw, so that one can see it turn
    for (const y of [motorY + 50 * u, motorY - 50 * u]) {
      b.cyl(7.4 * u, 22 * u, M.turned, { at: [0, y + 11 * u, 0], rot: [Math.PI / 2, 0, 0], segs: 18, back: true });
      for (const a of [0, Math.PI]) b.in({ at: [0, y, 0], rot: [0, a, 0] }, (q) => void q.box(2 * u, 20 * u, 1.4, M.ink, { at: [0, 0, 7 * u], bevel: 0 }));
    }
  }, { at: [shaftX, 0, shaftZ] });

  // ------------------------------------------------------------------ the barrel, with its groove
  const barrelPart = k.part((b) => {
    const [x0, x1] = [shaftX + 14 * u, W / 2 - 6 * u];
    b.cyl(6 * u, x1 - x0, M.rod, { at: [x0, 0, 0], rot: LYING, segs: 14 });
    b.cyl(barrel.r, X(OUT) - X(0) + 28 * u, M.steelY, { at: [X(0) - 14 * u, 0, 0], rot: LYING, segs: 34, bevel: 1.2 * u, back: true });
    // (its bottom is all that is drawn: a line round the barrel, just above its surface)
    const at = (beat: number): V3 => [X(0) + Math.min(OUT, moved(beat)) * pitch, Math.cos(-beat * TAU) * (barrel.r - 2 * u), Math.sin(-beat * TAU) * (barrel.r - 2 * u)];
    const n = 24;
    b.tube(Array.from({ length: Math.round((OUT + 0.62) * n) + 1 }, (_, i) => at(MOVE + 0.01 - 0.62 + i / n)), barrel.pin * 1.16, M.ink, { radial: 6, caps: false });
  }, { at: [0, barrel.y, barrel.z] });
  pillow(s, W / 2 - 10 * u, barrel.y, base, 6 * u, barrel.z - base, { deep: 12 * u });

  // ------------------------------------------------------------------ the rail, and at both ends the way through the wall
  const railY = top - 37 * u;
  const trackZ = 12 * u;
  const beam = (b: Builder, x0: number, x1: number): void => {
    b.box(x1 - x0, 7 * u, 18 * u, M.steel, { at: [(x0 + x1) / 2, railY - 3.5 * u, trackZ + 9 * u], bevel: u });
    b.box(x1 - x0, 3 * u, 12 * u, M.black, { at: [(x0 + x1) / 2, railY - 8 * u, trackZ + 7 * u], bevel: 0.6 * u });
  };
  beam(s, X(0) + pitch / 2 + 0.6, X(OUT) - pitch / 2 - 0.6);
  for (let i = 1; i < OUT; i++) s.box(10 * u, 6 * u, trackZ + 14 * u - base, M.black, { at: [X(i) - pitch * 0.32, railY - 10 * u, (trackZ + 14 * u + base) / 2], bevel: u });
  const hatch = { w: 93 * u, y0: railY - 13 * u, y1: top + load + (small ? 4 : 6) };
  const lever = { y: hatch.y1 + 14 * u, h: 20 * u };
  for (const i of [0, OUT]) {
    s.in({ at: [X(i), (hatch.y0 + hatch.y1) / 2, base] }, (b) => {
      const h = hatch.y1 - hatch.y0;
      b.box(hatch.w, h, 1.2, DARK, { at: [0, 0, 0.4], bevel: 0 });
      for (const d of [-1, 1]) {
        b.box(2.4 * u, h, 5 * u, M.steel, { at: [d * (hatch.w / 2 - 1.2 * u), 0, 2.5 * u], bevel: 0.6 * u });
        b.box(hatch.w, 2.4 * u, 5 * u, M.steel, { at: [0, d * (h / 2 - 1.2 * u), 2.5 * u], bevel: 0.6 * u });
      }
    });
    // the box of the lever that turns the way of the cam into the longer way of the platform
    s.slab(40 * u, lever.h, 30 * u, M.black, { at: [X(i), lever.y, base], r: 2.6 * u, bevel: 1.2 * u });
    s.cyl(5.4 * u, 2 * u, M.brass, { at: [X(i), lever.y + lever.h / 2, 24 * u], rot: [-Math.PI / 2, 0, 0], segs: 16 });
    for (const d of [-1, 1]) s.screw(X(i) + d * 14 * u, lever.y, base + 30 * u, 2.6 * u, M.steel);
  }
  /** the piece of the rail that goes back through the wall and brings the next carrier, on two guide posts */
  const platforms = k.copies(2, (b) => {
    beam(b, -pitch / 2 + 0.6, pitch / 2 - 0.6);
    for (const d of [-1, 1]) b.cyl(3 * u, 90, M.rod, { at: [d * 34 * u, railY - 12 * u, trackZ - 80], segs: 12 });
  });
  const BACK = 100 * u;

  // ------------------------------------------------------------------ followers: roller, head, and the rods to the tools
  const rodZ = 26 * u;
  const heads = k.copies(PLACES, (b) => {
    b.cyl(cam.roller, 8 * u, M.brass, { at: [0, 0, 22 * u], segs: 14 });
    b.cyl(2 * u, 13 * u, M.steel, { at: [0, 0, 21 * u], segs: 8, bevel: 0 });
    for (const z of [21, 31.4]) b.box(7 * u, 15 * u, 1.6 * u, M.gray, { at: [0, -5 * u, z * u], bevel: 0.4 * u });
    b.slab(88 * u, 7 * u, 13 * u, M.steel, { at: [0, -12 * u, 20 * u], bevel: 0.9 * u });
  });
  const ledge = bridge.y - 4 * u;
  s.box(X(OUT) - X(0) + 88 * u, 7 * u, 26 * u, M.black, { at: [(X(0) + X(OUT)) / 2, ledge, base + 13 * u], bevel: u });
  /** Rings that lie on each other as the turns of a spring, between the ledge and the head. */
  const TURNS = small ? 5 : 6;
  const rings = k.copies(PLACES * TURNS, (b) => void b.tube(Array.from({ length: 12 }, (_, i): V3 => [7.5 * u * Math.cos((i / 12) * TAU), 0, 7.5 * u * Math.sin((i / 12) * TAU)]), 1.2 * u, M.rod, { closed: true, radial: 4 }));
  /** Each tool: the lower edge of its bar when it is up. The layer it holds hangs below that. */
  const toolY = layer.map((h, i) => under[i]! + h + stroke + 1);
  const toolH = 9 * u;
  const rods = k.copies(OUT * 2 + PLACES * 2, (b) => void b.cyl(2.2 * u, 1, M.rod, { bevel: 0, segs: 8 }));
  const tools = k.copies(OUT - 1, (b) => {
    b.slab(90 * u, toolH, 34 * u, M.gray, { at: [0, toolH / 2, 20 * u], bevel: u });
    // two springy fingers hold what it brings
    for (const d of [-1, 1]) b.box(2 * u, 9 * u, 12 * u, M.steel, { at: [d * (wide / 2 + 1.6 * u), -4 * u, 45 * u], bevel: 0.6 * u });
  });
  for (let i = 1; i < OUT; i++) {
    for (const d of [-1, 1]) s.cyl(4.6 * u, 9 * u, M.brass, { at: [X(i) + d * 41 * u, ledge + 4.5 * u, rodZ], rot: [Math.PI / 2, 0, 0], segs: 10, bevel: 0 });
    s.cyl(3 * u, headY - ledge - stroke, M.rod, { at: [X(i), ledge, rodZ], rot: [-Math.PI / 2, 0, 0], segs: 10 });
    // the slot in the wall out of which it takes the next layer
    s.box(wide + 4 * u, layer[i - 1]! + 3 * u, 0.8, DARK, { at: [X(i), toolY[i - 1]! - layer[i - 1]! / 2, base + 0.3], bevel: 0 });
  }
  for (const i of [0, OUT]) s.cyl(4.6 * u, 9 * u, M.brass, { at: [X(i), ledge + 4.5 * u, rodZ], rot: [Math.PI / 2, 0, 0], segs: 14, bevel: 0.5, back: true });

  // the bridge, with the names
  const [b0, b1] = [X(0) - pitch / 2 + 3 * u, X(OUT) + pitch / 2 - 3 * u];
  s.slab(b1 - b0, bridge.h, bridge.t, M.white, { at: [(b0 + b1) / 2, bridge.y, bridge.z], r: 2.4 * u, bevel: 1.1 * u });
  NAMES.forEach((name, i) => {
    s.label(name, type, { at: [X(i), bridge.y - type * 0.35, bridge.z + bridge.t], align: 'center', weight: i % OUT ? 650 : 500 });
    if (i) standoff(s, X(i) - pitch / 2, bridge.y, base, bridge.z, 3.4 * u);
    if (i) s.sheet(0.9, bridge.h - 5 * u, { c: M.inks.gray, r: 0.7, m: 0 }, { at: [X(i) - pitch / 2, bridge.y, bridge.z + bridge.t + 0.2] });
  });

  // ------------------------------------------------------------------ Sources: two shelves of documents
  const shelfH = (zone - (toolY[0]! + toolH) - 6 * u) / 2;
  const docW = (72 * u) / 6;
  const docAt = (i: number) => ({ x: X(1) + ((i % 6) - 2.5) * docW, y: zone - shelfH / 2 - Math.floor(i / 6) * shelfH });
  s.box(76 * u, shelfH * 2, 3 * u, M.black, { at: [X(1), zone - shelfH, base + 1.5 * u], bevel: 0.6 * u });
  for (let i = 0; i < 2; i++) s.box(76 * u, 3 * u, 20 * u, M.steel, { at: [X(1), zone - shelfH * (i + 1) + 2 * u, base + 10 * u], bevel: 0.7 * u });
  const docs = k.copies(DOCS, (b) => {
    b.box(docW - 1.4 * u, shelfH - 8 * u, 20 * u, M.white, { bevel: 0.9 * u });
    b.box(docW - 3 * u, 1.6 * u, 0.6, { ...M.ink, p: 0 }, { at: [0, -shelfH * 0.27, 10 * u], bevel: 0 });
  });

  // ------------------------------------------------------------------ Model: its layers, and a pin for some of the units of each
  const ROWS = 3;
  const across = small ? 7 : 10;
  const step = (70 * u) / across;
  const units = ROWS * across;
  const every = Math.floor(ff / units);
  const bandGap = 4 * u;
  const bandH = (zone - toolY[1]! - toolH - 5 * u - bandGap * (layers - 1)) / layers;
  const bandY = (l: number) => toolY[1]! + toolH + 5 * u + bandH / 2 + l * (bandH + bandGap);
  const bandZ = 6 * u;
  for (let l = 0; l < layers; l++) s.slab(76 * u, bandH, bandZ, M.black, { at: [X(2), bandY(l), base], r: 2 * u, bevel: 0.8 * u });
  const pinStep = Math.min(step, (bandH - 2 * u) / ROWS);
  const pins = k.copies(layers * units, (b) => void b.cyl(pinStep * 0.4, 14 * u, M.gray, { at: [0, 0, -14 * u], segs: 7, bevel: 0.4 * u }));
  for (let i = 0; i < pins.max; i++) {
    const n = i % units;
    pins.at(i, X(2) + ((n % across) - (across - 1) / 2) * step, bandY(Math.floor(i / units)) + ((ROWS - 1) / 2 - Math.floor(n / across)) * pinStep, 0);
  }

  // ------------------------------------------------------------------ Tools: a turret that a rack turns on when its tool goes up
  const turretR = Math.min(41 * u, (zone - toolY[2]! - toolH) / 2 - 2 * u);
  const turretY = toolY[2]! + toolH + 2 * u + turretR;
  const wheel = { teeth: 14, r: stroke / (TAU / 3) };
  s.cyl(17 * u, 2 * u, M.black, { at: [X(3), turretY, base], segs: 24 });
  s.cyl(5 * u, 12 * u, M.turned, { at: [X(3), turretY, base], segs: 14 });
  const turret = k.part((b) => {
    b.gear({ teeth: wheel.teeth, r: wheel.r, t: 4 * u }, M.brass, { at: [0, 0, -4.5 * u] });
    b.lathe([[15 * u, 0], [15 * u, 8 * u], [9 * u, 8 * u], [9 * u, 12 * u], [0, 12 * u]], M.turned, { bevel: 0.8 * u, segs: 26 });
    b.screw(0, 0, 12 * u, 4.4 * u, M.steel);
    // a lens, a keypad, and a stack of records
    for (let q = 0; q < 3; q++) b.in({ rot: [0, 0, (q * TAU) / 3] }, (c) => {
      const y = -turretR + 11 * u;
      c.rod([0, -10 * u, 4 * u], [0, y, 4 * u], 3.6 * u, M.rod);
      if (q === 0) {
        c.lathe([[11 * u, 0], [11 * u, 12 * u], [8.2 * u, 12 * u], [7.8 * u, 9 * u]], M.turned, { at: [0, y, 0], segs: 18 });
        c.cyl(8 * u, 9 * u, { c: 0x121417, r: 0.06, m: 0, k: 1 }, { at: [0, y, 0], segs: 16, bevel: 0 });
      } else if (q === 1) {
        c.slab(19 * u, 21 * u, 11 * u, M.white, { at: [0, y, 0], r: 2 * u, bevel: u });
        for (let i = 0; i < 9; i++) c.box(4 * u, 4 * u, 2 * u, M.black, { at: [((i % 3) - 1) * 5.4 * u, y + (1 - Math.floor(i / 3)) * 5.8 * u, 11.4 * u], bevel: 0.5 * u });
      } else for (let i = 0; i < 3; i++) c.cyl(10 * u, 6 * u, M.white, { at: [0, y + (5.4 - i * 7) * u, 5 * u], rot: [Math.PI / 2, 0, 0], bevel: 0.8 * u, back: true, segs: 12 });
    });
  }, { at: [X(3), turretY, 17 * u] });

  // ------------------------------------------------------------------ Check: a gauge whose needle the tool turns by a rack
  const dialR = Math.min(37 * u, (zone - toolY[3]! - toolH) / 2 - 2 * u);
  const dialY = (zone + toolY[3]! + toolH) / 2;
  const dial = new Dial(k, { at: [X(4), dialY, base], r: dialR, ticks: 24, long: 6 });
  /** the needle turns by this much when the tool is all the way down */
  const SWING = 0.75 * Math.PI;
  s.in({ at: [X(4), dialY, dial.face + 0.25] }, (b) => {
    const [a0, a1] = [Math.PI / 2 - 0.34, Math.PI / 2 + 0.34];
    const arc = (rho: number, from: number, to: number) => Array.from({ length: 9 }, (_, i): [number, number] => [rho * Math.cos(mix(from, to, i / 8)), rho * Math.sin(mix(from, to, i / 8))]);
    b.prism([...arc(dialR * 0.62, a0, a1), ...arc(dialR * 0.48, a1, a0)], 0.4, M.ink, { bevel: 0 });
  });
  // the racks on the tools of these two
  const module = (2 * wheel.r) / wheel.teeth;
  const racks = k.copies(2, (b) => void b.prism(rackOutline(0, 34 * u, module, 3 * u), 4 * u, M.steel, { at: [wheel.r, 0, 14 * u], rot: [0, 0, Math.PI / 2], bevel: 0.3 }));

  // ------------------------------------------------------------------ the carriers, and the layers on them
  const face = { h: 20 * u, y: -18 * u, z: 50 * u, w: 78 * u };
  const chassis = k.copies(PLACES, (b) => {
    b.slab(88 * u, 4 * u, 44 * u, M.steel, { at: [0, -2 * u, 14 * u], bevel: 0.8 * u });
    for (const d of [-1, 1]) {
      b.slab(4 * u, 26 * u, 46 * u, M.black, { at: [d * 42 * u, -15 * u, 12 * u], bevel: 0.8 * u });
      b.cyl(3 * u, 2 * u, M.brass, { at: [d * 44 * u - u, face.y, face.z], rot: LYING, segs: 8, bevel: 0 });
    }
    // the leg with the pin that runs in the groove
    b.box(9 * u, 46 * u, 5 * u, M.black, { at: [0, -27 * u, 33.5 * u], bevel: u });
    b.cyl(barrel.pin, top - barrel.y - barrel.r - 48 * u + 5 * u, M.brass, { at: [0, -48 * u, barrel.z], rot: [Math.PI / 2, 0, 0], segs: 8, bevel: 0 });
  });
  const wheels = k.copies(PLACES * 2, (b) => {
    b.cyl(6 * u, 16 * u, M.turned, { segs: 14, bevel: 0.6 * u });
    b.cyl(1.2 * u, 0.6, M.ink, { at: [3.6 * u, 0, 16 * u], segs: 6, bevel: 0 });
  });
  const wheelX = 26 * u;
  const bars = k.copies(PLACES, (b) => {
    b.box(face.w, face.h, face.h, M.white, { bevel: 1.4 * u });
    b.cyl(2.6 * u, face.w + 8 * u, { ...M.rod, p: 0 }, { at: [-face.w / 2 - 4 * u, 0, 0], rot: LYING, segs: 10 });
  });
  const pageW = wide / PAGES - 1.6 * u;
  const sheets = k.copies(PLACES * PAGES, (b) => {
    b.slab(pageW, layer[0]! - 1, 2.4 * u, M.paper, { at: [0, layer[0]! / 2, 44 * u], r: 1.4 * u, bevel: 0.5 * u });
    for (let q = 0; q < 2; q++) b.box(pageW * (q ? 0.44 : 0.7), 1.8 * u, 0.4, M.gray, { at: [q ? -pageW * 0.13 : 0, layer[0]! * 0.36 - q * 5 * u, 46.6 * u], bevel: 0 });
  });
  /** the words, the result of a tool in brass, and the clip of the check */
  const strips = k.copies(PLACES * 3, (b) => void b.box(wide, layer[1]! - 1, 16 * u, M.white, { at: [0, layer[1]! / 2, 46 * u], bevel: 1.2 * u }));
  for (let c = 0; c < PLACES; c++) strips.tint(c + PLACES, M.brass.c).tint(c + PLACES * 2, 0xa9adb2);
  // the print on all of these
  const px = { face: small ? 10.5 : 15, line: 11, page: small ? 11 : 13 };
  const EACH = PAGES + 5;
  const dark = k.prints(PLACES * EACH);
  const light = k.prints(PLACES * EACH, 'light');
  for (let i = 0; i < dark.max; i++) dark.at(i, 0, 0, -900, 0), light.at(i, 0, 0, -900, 0);
  const inks = [dark, light] as const;
  const said = { request: k.print('Request', px.face, small ? 640 : 700), answer: k.print('Answer', px.face, small ? 640 : 700), result: k.print(small ? 'result' : 'tool result', px.line, 600), checked: k.print(small ? 'check' : 'checked', px.line, 600) };
  const numbers = Array.from({ length: DOCS }, (_, i) => k.print(String(i + 1), px.page, 700));
  // (the first two of the words; on a phone there is no room for them)
  const lines = drafts.map((d) => k.print(small ? 'words' : `${d.text.split(' ').slice(0, 2).join(' ')}…`, px.line, 600));
  const linePx = lines.map((p) => Math.min(px.line, (wide - 8 * u) / p.w));

  // ------------------------------------------------------------------ what each carrier brings
  const cars = Array.from({ length: PLACES }, (_, c) => ({
    /** the turns since it came in: which place it is at, and how far through that beat */
    age: 0,
    request: c % REQUESTS.length,
    pages: [...REQUESTS[c % REQUESTS.length]!.pages] as number[],
    heat: new Spring(0, 0, 40),
  }));
  /** the one that is followed */
  let red = 0;
  /** a page that was asked for by a click */
  let wish = -1;
  /** turns of the main shaft */
  let beat = 0;
  let trips = 0;
  let pace = 1;
  let hurry = false;
  const near = Array.from({ length: DOCS }, () => new Spring(0, 0, 90));
  const level = (request: number, w: number, i: number): number => clamp(drafts[request]!.units[(w * layers + Math.floor(i / units)) * ff + (i % units) * every]!, 0, 1.3);

  // ------------------------------------------------------------------ what they are, for whoever points at them
  const mid = (zone + top) / 2;
  const tall = zone - top - 8 * u;
  const tell = (place: number, name: string, plain: string, exact: string) => k.tell({ x: X(place), y: mid, z: 24 * u, w: 90 * u, h: tall, name, plain, exact });
  tell(0, 'New requests', 'A new request comes in here with every turn of the main shaft.', 'A cam and a lever move the platform');
  tell(1, 'Sources', 'Pages that help with the request are found and laid on it.', 'Retrieval: three pages of twelve in this picture');
  tell(2, 'Model', 'The language model reads the request and its pages, and writes.', `${layers} layers; the pins are feed-forward units of a small model`);
  tell(3, 'Tools', 'What the model cannot do alone, a tool does: look up, calculate, search.', 'Tool calling: a structured request in, a result back');
  tell(4, 'Check', 'Nothing goes out before it has been checked.', 'Validation of the output before it is returned');
  tell(5, 'Answers', 'What arrives here is the answer: the request with all it was given.', 'The bar in front is turned over from Request to Answer');
  k.tell({ x: (X(0) + X(OUT)) / 2, y: camY, z: 20 * u, w: X(OUT) - X(0) + 80 * u, h: 54 * u, name: 'Cams', plain: 'Six shaped wheels turn together. Four push the tools down, and two move the platforms at the ends.', exact: `11 gears of ${TEETH} teeth; ${((BEAT * PUSH) / PACE).toFixed(1)} s down, ${((BEAT * PUSH) / PACE).toFixed(1)} s up` });
  k.tell({ x: (X(0) + X(OUT)) / 2, y: barrel.y, z: barrel.z + barrel.r, w: X(OUT) - X(0) + 40 * u, h: barrel.r * 2, name: 'Barrel', plain: 'It turns evenly, and its groove moves all carriers on by one place at a time.', exact: `Barrel cam: one place per turn, still for ${Math.round((1 - MOVE) * 100)}% of it` });
  k.tell({ x: shaftX, y: motorY, z: shaftZ + 12 * u, w: 28 * u, h: 66 * u, name: 'Motor', plain: 'One motor drives everything here, so nothing can get out of step.', exact: 'One shaft to the cams and to the barrel' });
  const followed = k.tell({ x: 0, y: 0, z: 60 * u, w: 88 * u, h: 30 * u, name: 'Request', plain: 'The red one is the one to follow. A tap on another one follows that.', exact: 'One request, and the context it collects' });

  /** Which numbers a carrier is given when it comes in. */
  function enter(c: number): void {
    const car = cars[c]!;
    car.request = trips++ % REQUESTS.length;
    car.pages = [...REQUESTS[car.request]!.pages];
    if (wish < 0) return;
    // (the page nearest to the one that was clicked makes room for it)
    const at = car.pages.reduce((a, p, i) => (Math.abs(p - wish) < Math.abs(car.pages[a]! - wish) ? i : a), 0);
    car.pages[at] = wish;
    wish = -1;
  }

  function draw(f: Frame, all: boolean): void {
    const n = Math.floor(beat);
    const part = beat - n;
    // the shaft, the gears, the cams, the barrel
    const turn = -beat * TAU;
    for (let i = 0, a = turn; i < gears.max; i++, a = meshed(a, TEETH, TEETH, 0)) gears.pose(i, gearX(i), camY, gearZ, 0, 0, a);
    pinionPart.rotation.z = meshed(turn, TEETH, pinion.teeth, Math.PI);
    shaft.rotation.y = 2 * beat * TAU;
    barrelPart.rotation.x = beat * TAU;
    let down = 0;
    for (let i = 0; i < PLACES; i++) {
      const a = -Math.PI / 2 - (beat - FROM[i]!) * TAU;
      cams.pose(i, X(i), camY, 23 * u, 0, 0, a);
      down = cam.out(a, -Math.PI / 2) - cam.base - cam.roller;
      heads.at(i, X(i), rollY - down, 0);
      const [y0, y1] = [ledge + 6 * u, headY - down - 5 * u];
      for (let q = 0; q < TURNS; q++) rings.pose(i * TURNS + q, X(i), mix(y0, y1, q / (TURNS - 1)), rodZ, 0, 0, q % 2 ? 0.13 : -0.13);
      if (i % OUT) {
        const y = toolY[i - 1]! - down;
        tools.at(i - 1, X(i), y, 0);
        if (i > 2) racks.at(i - 3, X(i), y + toolH, 0);
        for (const d of [0, 1]) rods.aim((i - 1) * 2 + d, X(i) + (d * 2 - 1) * 41 * u, headY - down, rodZ, X(i) + (d * 2 - 1) * 41 * u, y + 2 * u, rodZ);
      } else {
        rods.aim((i ? 1 : 0) + (OUT - 1) * 2, X(i), headY - down, rodZ, X(i), lever.y, rodZ);
        platforms.at(i ? 1 : 0, X(i), 0, (-BACK * down) / stroke);
      }
    }
    const pressed = (i: number): number => lift(frac(beat - FROM[i]!));

    // the carriers
    for (let c = 0; c < PLACES; c++) {
      const car = cars[c]!;
      const age = car.age;
      const place = Math.max(0, moved(age) - 1);
      const at = X(0) + place * pitch;
      // through the wall at both ends, on the platform
      const out = age > OUT + FROM[OUT]! ? ramp(0, PUSH, frac(age) - FROM[OUT]!) : 0;
      const inn = age < 1 ? 1 - ramp(PUSH + HOLD, PUSH * 2 + HOLD, age - FROM[0]!) : 0;
      const away = inn >= 1 || out >= 1;
      const z = away ? -900 : -BACK * (inn + out);
      chassis.at(c, at, top, z);
      for (const d of [0, 1]) wheels.pose(c * 2 + d, at + (d * 2 - 1) * wheelX, railY + 6 * u, trackZ + 2 * u + z, 0, 0, -(place * pitch) / (6 * u));
      const hot = all ? car.heat.set(c === red ? 1 : 0).x : (car.heat.to = c === red ? 1 : 0, car.heat.step(f.dt));
      const roll = ramp(OUT + MOVE * 0.5, OUT + MOVE * 1.02, age) * (Math.PI / 2);
      bars.pose(c, at, top + face.y, face.z + z, roll, 0, 0).tint(c, HUE.red, hot);
      // the two sides of the bar that carry words: what has come in, and what goes out
      const on = hot > 0.5 ? 1 : 0;
      for (const e of [0, 1]) {
        // (what lies on top of the bar is printed only while it turns: seen from in front it would be squashed)
        const seen = e ? roll > 1e-3 : roll < Math.PI / 2 - 1e-3;
        if (seen) inks[on]!.printFace(c * EACH + e, e ? said.answer : said.request, px.face, at, top + face.y, face.z + z, roll - (e * Math.PI) / 2, face.h / 2 + 0.3);
        else inks[on]!.at(c * EACH + e, 0, 0, -900, 0);
        inks[1 - on]!.at(c * EACH + e, 0, 0, -900, 0);
      }

      // the layers: with the tool until it has set them down, then with the carrier
      for (let q = 0; q < OUT - 1; q++) {
        const from = given(q + 1);
        const held = age < from;
        // (the slot hands the tool its next layer in the turn in which it is needed)
        const ready = ramp(q + 1 + NEXT[0], q + 1 + NEXT[1], age);
        const lx = held ? X(q + 1) : at;
        const ly = held ? toolY[q]! - layer[q]! - stroke * pressed(q + 1) - 1 : under[q]!;
        const lz = held ? (ready ? (ready - 1) * 66 * u : -900) : z;
        const gone = lz < -899;
        if (q === 0)
          for (let j = 0; j < PAGES; j++) {
            const px0 = lx + (j - 1) * (pageW + 1.6 * u);
            sheets.at(c * PAGES + j, px0, ly, lz);
            const no1 = numbers[car.pages[j]! - 1]!;
            dark.print(c * EACH + 2 + j, no1, px.page, px0 - pageW / 2 + 3 * u + (no1.w * px.page) / 2, ly + layer[0]! - px.page * 0.72, gone ? -900 : lz + 46.6 * u);
          }
        else if (q === 1) {
          strips.at(c, lx, ly, lz);
          dark.print(c * EACH + 5, lines[car.request]!, linePx[car.request]!, lx, ly + layer[1]! / 2, gone ? -900 : lz + 54 * u + 0.3);
        } else if (q === 2) {
          strips.at(c + PLACES, lx, ly, lz);
          dark.print(c * EACH + 6, said.result, px.line, lx, ly + layer[2]! / 2, gone ? -900 : lz + 54 * u + 0.3);
        } else {
          strips.at(c + PLACES * 2, lx, ly, lz);
          // (its two pins are pushed down past all the layers into the carrier)
          for (const d of [0, 1]) rods.aim((OUT + c) * 2 + d, lx + (d * 2 - 1) * (wide / 2 + 2 * u), ly + layer[3]! - 2 * u, lz + 46 * u, lx + (d * 2 - 1) * (wide / 2 + 2 * u), ly + (layer[3]! - load) * (held ? pressed(4) : 1), lz + 46 * u);
          dark.print(c * EACH + 7, said.checked, px.line, lx, ly + layer[3]! / 2, gone ? -900 : lz + 54 * u + 0.3);
        }
      }
      if (c === red) {
        followed.x = at;
        followed.y = top + face.y;
        followed.w = away ? 0 : 88 * u;
      }
    }

    // Sources: the documents whose pages are taken come forward
    const taker = cars.find((c) => Math.floor(c.age) === 1)!;
    const taken = ramp(NEXT[0], NEXT[1], part) - ramp(0.7, 0.95, part);
    for (let i = 0; i < DOCS; i++) {
      const at = docAt(i);
      const over = f.pointer.over && Math.abs(f.pointer.x - at.x) < docW / 2 && Math.abs(f.pointer.y - at.y) < shelfH / 2;
      near[i]!.to = over || wish === i + 1 ? 4 * u : 0;
      docs.at(i, at.x, at.y, base + 12 * u + (taker.pages.includes(i + 1) ? taken * 11 * u : 0) + (all ? near[i]!.set(near[i]!.to).x : near[i]!.step(f.dt)));
      docs.tint(i, HUE.gray, taker.pages.includes(i + 1) ? 0.55 * (1 - taken) : 0.55);
    }

    // Model: a wave goes up through the layers for each word that is written
    const writer = cars.find((c) => Math.floor(c.age) === 2)!;
    const before = cars.find((c) => Math.floor(c.age) === 3)!;
    for (let i = 0; i < pins.max; i++) {
      const l = Math.floor(i / units);
      const wait = l * 0.03 + ((i % units) % across) * 0.004;
      let was = level(before.request, WORDS - 1, i);
      let v = was;
      for (let w = 0; w < WORDS; w++) {
        const next = level(writer.request, w, i);
        const from = 0.02 + w * 0.13 + wait;
        v += (next - was) * ramp(from, from + 0.14, part);
        was = next;
      }
      pins.lift(i, base + bandZ + (1.4 + 9 * v) * u);
      pins.tint(i, blend(0x3a3c40, HUE.white, clamp(v * 1.5)), 0.9);
    }

    // Tools: on its way up the rack turns the turret on to its next tool (and slips on its way down)
    const since = part - FROM[3]!;
    const up = ramp(PUSH + HOLD, PUSH * 2 + HOLD, since);
    turret.rotation.z = -((n + up) * TAU) / 3;
    dial.needle.rotation.z = Dial.angle(0) - SWING * pressed(4);
  }

  // The first picture: the red one has just come in, and the line is full.
  const start = 0.94;
  function set(to: number): void {
    beat = to;
    for (let c = 0; c < PLACES; c++) cars[c]!.age = (((beat - c) % PLACES) + PLACES) % PLACES;
  }
  set(PLACES + start);
  const LINES = [
    'A request comes in at the left. Follow the red one.',
    'Pages from the sources are laid on the request.',
    'The model reads them and writes its first words.',
    'A tool adds its result.',
    'A check holds everything together before it goes out.',
    'The request goes out as an answer.',
  ];
  /** seconds that a line stands at least, so that the first one can be read too */
  const STAND = 2.3;
  let shown = -1;
  let stood = STAND;
  function tellIt(dt: number): void {
    // (each line comes as the carrier sets off for what it is about)
    const at = Math.floor(cars[red]!.age) % PLACES;
    stood += dt;
    if (at === shown || stood < STAND) return;
    k.say(LINES[(shown = at)]!);
    stood = 0;
  }

  let first = true;
  let settled = false;
  return {
    update(f) {
      if (f.calm) {
        // the red one stands at the end as an answer, and the others show how it got there
        if (settled && !hurry) return false;
        set((settled ? Math.floor(beat) + 1 : PLACES * 2 + OUT) + 0.7);
        settled = true;
        hurry = false;
        tellIt(STAND);
        draw(f, true);
        return false;
      }
      settled = false;
      // a click takes the red one to the end faster
      pace = ease(pace, hurry ? 1.5 : 1, 1.8, f.dt);
      const was = Math.floor(beat);
      set(beat + (f.dt * pace) / BEAT);
      if (Math.floor(beat) !== was) {
        const c = cars.findIndex((q) => q.age < 1);
        enter(c);
        if (c === red) hurry = false;
      }
      tellIt(f.dt);
      draw(f, first);
      first = false;
      return true;
    },
    press(x, y) {
      const doc = Array.from({ length: DOCS }, (_, i) => docAt(i)).findIndex((d) => Math.abs(d.x - x) < docW / 2 && Math.abs(d.y - y) < shelfH / 2);
      const car = cars.findIndex((q) => Math.abs(X(0) + Math.max(0, moved(q.age) - 1) * pitch - x) < pitch / 2 && y < top + load && y > railY);
      if (doc >= 0) wish = doc + 1;
      else if (car >= 0 && car !== red) red = car;
      else hurry = true;
    },
  };
}

// (it begins while all six carriers move on)
export default { ...SIZE.m, reach: [306, 44], pace: PACE, begin: 0.9, build } satisfies RigModule;
