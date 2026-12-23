/**
 * The first screen's instrument: a language model at work.
 *
 * It is the small transformer in src/lm, trained on the definitions further down the page and
 * run here one token at a time. Everything that moves shows what it computed:
 *
 *  - the rack: one console per layer, pitched so that the keys are seen from above. The four
 *    triangles of square keys are the attention of the layer's four heads over the last tokens:
 *    each row is a token, each key in it is how much that token drew on an earlier one, and the
 *    newest row is red. The round pins beside them are the feed-forward units. The larger a
 *    number, the higher its key stands and the lighter it is.
 *  - the column on the right: the likeliest next tokens, the likeliest at the bottom, with the
 *    chance each has of being drawn at the temperature that is set.
 *  - the rail: the text so far. The chosen token drops onto its end and is read next.
 *
 * Pointing at a key prints what it stands for and lifts its two tokens on the rail. Pointing at
 * a token on the rail marks its column in every head. The writing waits meanwhile.
 */
import { concepts, model as copy } from '../../content';
import { loadModel } from '../../lm/load';
import type { StepView } from '../../lm/model';
import type { V3 } from '../build';
import type { Print } from '../labels';
import type { Copies } from '../parts';
import { blend, clamp, ease, mix, ramp, type Eye, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { HUE, M } from '../surf';

/** tokens shown in each attention field, and candidates the model hands over */
const N = 10;
const TOP = 12;
/**
 * Seconds: from one token of the term to the next, from reading a token to choosing the one after
 * it, and how long a finished definition stays. While it writes there is always one thing under
 * way: a tile to the rail, then a wave up the layers, then a wave up the drums.
 */
const PACE = { read: 0.62, think: 0.98, rest: 4.2 };
/** the seconds a tile takes to the rail at the least, and its average speed if the way is long */
const FLY = 0.72;
const SPEED = 215;
/** seconds after a token was read: from layer to layer, from row to row, to the drums and up them */
const WAVE = { layer: 0.13, row: 0.021, drums: 0.42, drum: 0.036 };
/** seconds a drum takes to turn */
const TURN = 0.6;
/** how fast a key, a pin and a color follow, per second */
const FOLLOW = { key: 11.5, unit: 9, color: 6 };
/** the bed under a field of keys: dark and dull, so nothing shines between them */
const BED = { c: HUE.ink, r: 0.7, m: 0 };
/** a key at 0 and at its highest, in the rows already read and in the newest one */
const KEY = [0x868a8f, HUE.white] as const;
const NEW = [0x7a2a1c, HUE.red] as const;
/** how steeply the keys are looked down on, in radians */
const PITCH = 0.36;
/** which definition comes first and how far the next one is: neighbors in the list are alike */
const FIRST = 1;
const STRIDE = 7;
/** the definition at hand: an instrument that is built again, for a new size, goes on with it */
let subject = FIRST;
/** tokens already written when the page opens */
const HEAD_START = 11;
/** seconds a key is looked at after the pointer came to rest on it, or after a tap */
const LOOK = 6;

interface Tile {
  kind: 'term' | 'word' | 'end';
  /** middle of the tile along the tape, and its width */
  c: number;
  w: number;
  print: Print;
  /** seconds since it left for the rail, and how long it takes there */
  age: number;
  fly: number;
  /** how red it is, and how far it has been lifted off the rail (0 to 1) */
  glow: number;
  up: number;
  /** the front of the drum it came from; a token that was given comes up through the rail */
  from: V3 | null;
  /** the token's position in the text, -1 for the end tile */
  pos: number;
}

async function build(k: Kit): Promise<Rig> {
  const lm = await loadModel();
  const { layers, heads, ff, ctx } = lm.config;
  // (page.css gives it a slot nearly twice as tall as it is wide on phones; beside the text it can
  // be a little taller than wide as well, and is laid out as usual)
  const small = k.h > k.w * 1.4;

  // ------------------------------------------------------------------ where things go
  // One unit, u, sets every size; page.css uses the same formula for the controls.
  const u = small ? k.w / 358 : Math.min(k.w / 830, k.h / 668);
  const W = k.w;
  const top = k.h / 2;
  const railH = 46 * u;
  const railY = -k.h / 2 + railH / 2 + 2 * u;
  const label = small ? Math.max(10 * u, 9.5) : Math.max(12 * u, 10.4);
  const plate = 12 * u;

  // The rack. A key is `pitch` wide, and `deep` along the console, which is seen at a slant.
  const pitch = (small ? 6.5 : 9.48) * u;
  const deep = pitch * 1.07;
  const field = N * pitch;
  const gap = (small ? 5.4 : 8) * u;
  /** a strip along the lower edge for the labels, where no key leans over them */
  const strip = (small ? 15 : 20) * u;
  const fields = heads + 1;
  const bandW = fields * field + (fields + 1) * gap;
  const bandH = gap + N * deep + strip;
  const rackX = -W / 2 + bandW / 2;
  const fieldX = (h: number) => rackX - bandW / 2 + gap + h * (field + gap);
  const title = small ? 'attention' : 'attention, four heads';
  /** the lower edge of the keys, from the middle of a console */
  const keysY = strip - bandH / 2;
  /** a tall slot spreads the consoles out */
  const bandGap = (small ? 8 : 14 + clamp((k.h / u - 668) / 3, 0, 26)) * u;
  const bands: { y: number; z: number; lean: number; sin: number; cos: number }[] = [];
  for (let l = layers - 1, edge = top; l >= 0; l--) {
    // each leans back as far as it takes to be seen at the same slant from the middle of the window
    const lean = PITCH - Math.atan((edge - bandH / 2) / 1200);
    const sin = Math.sin(lean);
    const cos = Math.cos(lean);
    const y = edge - (bandH / 2) * cos;
    bands[l] = { y, z: (bandH / 2) * sin + plate * cos + 2 * u, lean, sin, cos };
    edge = y - (bandH / 2) * cos - bandGap;
  }
  const rackBottom = bands[0]!.y - (bandH / 2) * bands[0]!.cos;

  const wires = 16;
  const wire = 2.9 * u;
  const comb = wires * wire;
  const spineX = rackX + bandW / 2 + 11 * u + comb / 2;

  const colW = small ? W : W / 2 - (spineX + comb / 2 + 12 * u);
  const colX = small ? 0 : W / 2 - colW / 2;
  const colZ = (small ? 5 : 17) * u;
  const rowsShown = small ? 5 : TOP;
  const colTop = small ? rackBottom - 12 * u : top;
  const colBottom = small ? railY + railH / 2 + 30 * u : railY + railH / 2 + (28 + wires * 2.9) * u;
  const colH = colTop - colBottom;
  const colHead = (small ? 22 : 27) * u;
  const rowH = (colH - colHead - 7 * u) / rowsShown;
  const drum = Math.min(rowH * 0.72, 30 * u);
  const drumW = (small ? 108 : 86) * u;
  const rowY = (r: number) => colBottom + 6 * u + rowH * (r + 0.5);
  const drumX = colX - colW / 2 + 12 * u + drumW / 2;
  const barX = drumX + drumW / 2 + 9 * u;
  const numW = 34 * u;
  const barMax = colX + colW / 2 - 10 * u - numW - barX;
  const drumZ = colZ + plate + drum * 0.62;

  const endX = W / 2 - 18 * u;
  const tileH = 33 * u;
  const tileT = 12 * u;
  const railZ = 8 * u;
  const type = 16.5 * u;

  /** how long a key is, how far it stands out at 0, and how much farther at 1 */
  const DEEP = (small ? 38 : 52) * u;
  const LOW = 3 * u;
  const HIGH = (small ? 30 : 42) * u;
  const UNIT = (small ? 18 : 24) * u;

  // ------------------------------------------------------------------ what never moves
  const s = k.still;
  for (let l = 0; l < layers; l++) {
    const { y, z, lean, sin, cos } = bands[l]!;
    // the console's body: a wedge from the page to the back of its plate, the keys' shafts inside
    const back = plate - 1 * u;
    const edge = (d: number): readonly [number, number] => [-(z - d * (bandH / 2) * sin - back * cos), y + d * (bandH / 2) * cos - back * sin];
    const low = y - (bandH / 2) * cos - Math.max(0, (DEEP - LOW) * sin - strip * cos);
    const wedge = [edge(1), edge(-1), [0, low], [0, y + (bandH / 2) * cos - back * sin]] as const;
    s.prism(wedge.map(([a, b]) => [a, b]), bandW - 4 * u, M.ink, { at: [rackX - bandW / 2 + 2 * u, 0, 0], rot: [0, Math.PI / 2, 0], bevel: 0.6 * u, back: true });
    s.in({ at: [0, y, z], rot: [-lean, 0, 0] }, (b) => {
      b.slab(bandW, bandH, plate, M.graphite, { at: [rackX, 0, -plate], r: 4 * u, bevel: 1.2 * u });
      for (let i = 0; i < fields; i++) b.slab(field + 2 * u, N * deep + 2 * u, 0.8 * u, BED, { at: [fieldX(i) + field / 2, keysY + (N * deep) / 2, 0], bevel: 0.3 });
      const ty = -bandH / 2 + strip / 2 - label * 0.36;
      b.label(`Layer ${l + 1}`, label, { at: [fieldX(0), ty, 0], ink: 'light' });
      if (l < layers - 1) return;
      b.label(title, label, { at: [fieldX(1), ty, 0], ink: 'light', weight: 400 });
      b.label('feed-forward', label, { at: [fieldX(heads), ty, 0], ink: 'light', weight: 400, max: field });
    });
  }

  // the column of candidates
  s.slab(colW, colH, plate, M.graphite, { at: [colX, colBottom + colH / 2, colZ], r: 5 * u, bevel: 1.2 * u });
  const headY = colTop - colHead * 0.66;
  s.label('Next token', label, { at: [drumX - drumW / 2, headY, colZ + plate], ink: 'light' });
  s.label('probability', label, { at: [barX, headY, colZ + plate], ink: 'light', weight: 400, max: barMax + numW });
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) s.cyl(4 * u, colZ, M.rod, { at: [colX + dx * (colW / 2 - 10 * u), colBottom + colH / 2 + dy * (colH / 2 - 10 * u), 0], segs: 10 });
  // the axles the drums turn on, and the groove each bar runs in
  for (let r = 0; r < rowsShown; r++) {
    s.rod([drumX - drumW / 2 - 5 * u, rowY(r), drumZ], [drumX + drumW / 2 + 5 * u, rowY(r), drumZ], 2.6 * u, M.rod);
    for (const d of [-1, 1]) s.box(3 * u, 9 * u, drumZ - colZ - plate + 4 * u, M.steel, { at: [drumX + d * (drumW / 2 + 4 * u), rowY(r), colZ + plate + (drumZ - colZ - plate) / 2 + 1 * u], bevel: 0.6 * u });
    s.box(barMax + 4 * u, 3 * u, 1.6 * u, BED, { at: [barX + barMax / 2, rowY(r), colZ + plate + 0.6 * u], bevel: 0.4 });
  }

  // the rail runs off the left edge of the window
  const railL = -W / 2 - k.left - 80;
  const railR = W / 2 - 4 * u;
  s.slab(railR - railL, railH, railZ, M.graphite, { at: [(railL + railR) / 2, railY, 0], bevel: 1.2 * u });
  for (const d of [-1, 1]) s.rod([railL, railY + d * (tileH / 2 + 4.4 * u), railZ + 4 * u], [railR, railY + d * (tileH / 2 + 4.4 * u), railZ + 4 * u], 2.8 * u, M.rod, { segs: 12 });
  s.slab(9 * u, railH, railZ + 20 * u, M.steel, { at: [endX + 9 * u, railY, 0], r: 2 * u, bevel: 1.2 * u });

  // the reading head over the newest token, and the wires that carry it to every layer
  const readX = endX - 34 * u;
  const readY = railY + railH / 2 + 5 * u;
  const readZ = railZ + tileT + 14 * u;
  s.slab(62 * u, 13 * u, 13 * u, M.white, { at: [readX, readY, readZ - 6 * u], r: 3 * u, bevel: 1.4 * u });
  for (const d of [-1, 1]) s.cyl(3.2 * u, readZ, M.rod, { at: [readX + d * 24 * u, readY, 0], segs: 10 });
  if (!small) {
    const spineZ = (y: number): number => {
      // level with the middle of each console
      let z = bands[0]!.z;
      for (let l = 1; l < layers; l++) z = mix(z, bands[l]!.z, ramp(bands[l - 1]!.y, bands[l]!.y, y));
      return z + 5 * u;
    };
    const runY = readY + 36 * u;
    const topY = top - comb / 2 - 7 * u;
    const R = 26 * u;
    for (let i = 0; i < wires; i++) {
      const o = (i - (wires - 1) / 2) * wire;
      const pts: V3[] = [];
      const arc = (cx: number, cy: number, r: number, a0: number, a1: number, z0: number, z1: number) => {
        for (let q = 0; q <= 8; q++) {
          const a = a0 + ((a1 - a0) * q) / 8;
          pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), mix(z0, z1, q / 8)]);
        }
      };
      const run = spineZ(runY);
      // up out of the reading head, left under the column, up the side of the rack, into the column
      pts.push([readX + o, readY, readZ]);
      arc(readX - R, runY - R, R + o, 0, Math.PI / 2, readZ, run);
      arc(spineX + R, runY + R, R - o, -Math.PI / 2, -Math.PI, run, run);
      const y0 = runY + R;
      const y1 = topY - R;
      for (let q = 1; q < 48; q++) {
        const y = mix(y0, y1, q / 48);
        pts.push([spineX + o, y, spineZ(y)]);
      }
      arc(spineX + R, y1, R - o, Math.PI, Math.PI / 2, spineZ(y1), colZ + plate + 6 * u);
      pts.push([colX - colW / 2 + 4 * u, topY - o, colZ + plate + 5 * u]);
      s.tube(pts, wire * 0.47, M.plastic(i === 0 ? HUE.red : i % 2 ? 0xd4d6d8 : 0xe9ebec, 0.42), { radial: 7 });
    }
    // every layer clamps onto the same wires: it reads from them and adds to them
    for (let l = 0; l < layers; l++) {
      const y = bands[l]!.y;
      const z = spineZ(y);
      s.box(comb + 8 * u, 13 * u, 12 * u, M.ink, { at: [spineX, y, z], bevel: 1.4 * u });
      s.box(16 * u, 7 * u, 5 * u, M.steel, { at: [spineX - comb / 2 - 9 * u, y, z], bevel: 0.8 * u });
      for (const d of [-1, 1]) s.screw(spineX + d * (comb / 2 - 0.5 * u), y, z + 6 * u, 2.4 * u, M.steel);
    }
    s.box(12 * u, comb + 8 * u, 12 * u, M.ink, { at: [colX - colW / 2 + 1 * u, topY, colZ + plate + 5 * u], bevel: 1.4 * u });
  }

  // ------------------------------------------------------------------ what moves
  const perHead = (N * (N + 1)) / 2;
  const pins = k.copies(layers * heads * perHead, (b) => void b.box(pitch * 0.87, deep * 0.87, DEEP, M.white, { at: [0, 0, -DEEP / 2], bevel: 0.1 * pitch }));
  const pinZ = new Float32Array(pins.max).fill(LOW);
  const pinV = new Float32Array(pins.max);
  const pinAim = new Float32Array(pins.max).fill(LOW);
  const pinTo = new Float32Array(pins.max).fill(LOW);
  const pinRed = new Uint8Array(pins.max);
  const pinGlow = new Float32Array(pins.max);
  const pinAt = (l: number, h: number, r: number, c: number) => (l * heads + h) * perHead + (r * (r + 1)) / 2 + c;
  // the feed-forward units, 12 by 12 in a field of the same size
  const across = Math.ceil(Math.sqrt(ff));
  const step = field / across;
  const units = k.copies(layers * ff, (b) => void b.cyl(step * 0.42, DEEP, M.plastic(HUE.white, 0.32), { at: [0, 0, -DEEP], segs: 12, bevel: 0.08 * step }));
  const unitZ = new Float32Array(units.max).fill(LOW);
  const unitV = new Float32Array(units.max);
  const unitAim = new Float32Array(units.max).fill(LOW);
  const unitTo = new Float32Array(units.max).fill(LOW);

  /** Where the keys of a console stand at height 0, and which way they move: up its slope and out. */
  const foot = { pins: new Float32Array(pins.max * 3), units: new Float32Array(units.max * 3) };
  const stand = (all: Copies, at: Float32Array, i: number, l: number, x: number, up: number) => {
    const { y, z, lean, sin, cos } = bands[l]!;
    at.set([x, y + (keysY + up) * cos, z - (keysY + up) * sin], i * 3);
    all.pose(i, x, 0, 0, -lean, 0, 0);
  };
  const raise = (all: Copies, at: Float32Array, i: number, l: number, high: number) => {
    const { sin, cos } = bands[l]!;
    all.slide(i, at[i * 3]!, at[i * 3 + 1]! + high * sin);
    all.lift(i, at[i * 3 + 2]! + high * cos);
  };
  /** the key looked at, or the column of keys that belongs to the token looked at on the rail */
  let key = -1;
  let looked = -1;
  /** The color goes with the height. */
  const shadePin = (i: number) => {
    const high = clamp((pinZ[i]! - LOW) / HIGH);
    const [plain, red] = [blend(...KEY, high), i === key ? HUE.red : blend(...NEW, high)];
    pins.tint(i, blend(plain, red, pinGlow[i]!));
  };
  const shadeUnit = (i: number) => units.tint(i, blend(KEY[0], KEY[1], clamp((unitZ[i]! - LOW) / UNIT)));
  for (let l = 0; l < layers; l++) {
    for (let h = 0; h < heads; h++) for (let r = 0; r < N; r++) for (let c = 0; c <= r; c++) stand(pins, foot.pins, pinAt(l, h, r, c), l, fieldX(h) + (c + 0.5) * pitch, (N - r - 0.5) * deep);
    for (let n = 0; n < ff; n++) stand(units, foot.units, l * ff + n, l, fieldX(heads) + ((n % across) + 0.5) * step, (across - Math.floor(n / across) - 0.5) * ((N * deep) / across));
  }
  for (let i = 0; i < pins.max; i++) {
    raise(pins, foot.pins, i, Math.floor(i / (heads * perHead)), LOW);
    shadePin(i);
  }
  for (let i = 0; i < units.max; i++) {
    raise(units, foot.units, i, Math.floor(i / ff), LOW);
    shadeUnit(i);
  }

  const drums = k.copies(rowsShown, (b) => void b.box(drumW, drum, drum, M.white, { bevel: 1.6 * u }));
  const drumInk = [k.prints(rowsShown * 2, 'dark'), k.prints(rowsShown * 2, 'light')] as const;
  const bars = k.copies(rowsShown, (b) => void b.box(8 * u, 11 * u, 13 * u, M.white, { bevel: 1.4 * u }));
  const shares = k.prints(rowsShown, 'light');
  const rows = Array.from({ length: rowsShown }, () => ({ id: -1, next: -1, then: -1, turn: 1, wait: 0, len: new Spring(0, 0, 44), to: 0, p: 0 }));
  const share = (p: number) => (p >= 0.01 ? `${Math.round(p * 100)}%` : '<1%');

  const TILES = 90;
  const caps = k.copies(TILES, (b) => void b.box(20 * u, tileH, tileT, M.white, { bevel: 1.8 * u }));
  const tileInk = [k.prints(TILES, 'dark'), k.prints(TILES, 'light')] as const;
  const tiles: (Tile | null)[] = Array.from({ length: TILES }, () => null);
  for (const c of [caps, ...tileInk]) for (let i = 0; i < TILES; i++) c.at(i, 0, 0, -900, 0);
  /** 1 for a tile that is on the rail */
  const onRail = new Uint8Array(TILES);
  let made = 0;
  let tapeEnd = 0;
  const tape = new Spring(0, 0, 50);

  const pieces = lm.pieces.map((p) => p.trim() || p);
  const printOf = (id: number, px: number): Print => k.print(id === lm.config.end ? 'end' : (pieces[id] ?? ''), px, 600);

  // ------------------------------------------------------------------ the writing
  const past = new Float32Array(ctx * layers * heads * ctx);
  let view: StepView | null = null;
  let pos = -1;
  let top12 = new Int32Array(TOP);
  let probs = new Float32Array(1);
  const odds = new Float32Array(TOP);
  const due = new Float32Array(layers * N).fill(1e9);
  let queue: number[] = [];
  let mode: 'read' | 'write' | 'rest' = 'read';
  let clock = 0;
  let heat = 0;
  let written = 0;
  /** the token on its way to the rail, and when it lands */
  let pending = -1;
  let landAt = 0;
  let paused = false;
  /** where the pointer was, and for how long it still counts as looking */
  const gaze = { x: 0, y: 0, left: 0, tap: false };
  /** the token at each place in the text */
  const ids = new Int16Array(ctx);
  /**
   * Nothing moves by itself, because of less motion or its own Pause key. With less motion the
   * finished definition is up, and after Pause it stays at the token it had reached.
   */
  let calm = false;
  let still = false;
  let settled = false;
  let held = false;

  function begin(which: number): void {
    subject = ((which % concepts.length) + concepts.length) % concepts.length;
    lm.reset();
    pos = -1;
    // (the tiles of the last definition no longer belong to a place in the text)
    for (const t of tiles) if (t) t.pos = -1;
    pending = -1;
    written = 0;
    queue = lm.encode(concepts[subject]!.term);
    mode = 'read';
    clock = 0;
  }

  /** The model reads one token, and every key gets a new place to be. */
  function read(id: number, t: number): void {
    view = lm.feed(id);
    pos = view.pos;
    ids[pos] = id;
    past.set(view.attn, pos * layers * heads * ctx);
    probs = view.probs as Float32Array<ArrayBuffer>;
    top12 = view.top as Int32Array<ArrayBuffer>;
    // layer after layer, and in each layer from the newest row up
    for (let l = 0; l < layers; l++) for (let r = 0; r < N; r++) due[l * N + r] = t + l * WAVE.layer + (N - 1 - r) * WAVE.row;
    // (the key looked at stands for the next pair of tokens now)
    say();
  }
  function setRow(l: number, r: number): void {
    const q = pos - (N - 1) + r;
    for (let h = 0; h < heads; h++) {
      const a = q >= 0 ? (q * layers * heads + l * heads + h) * ctx : -1;
      for (let c = 0; c <= r; c++) {
        const key = pos - (N - 1) + c;
        const v = a >= 0 && key >= 0 ? past[a + key]! : 0;
        pinTo[pinAt(l, h, r, c)] = LOW + HIGH * Math.sqrt(v);
      }
    }
    if (r === N - 1 && view) for (let n = 0; n < ff; n++) unitTo[l * ff + n] = LOW + UNIT * clamp(view.mlp[l * ff + n]!, 0, 1.3);
  }
  /** The chance each of the likeliest tokens has of being drawn at the temperature that is set. */
  function weigh(): void {
    let sum = 0;
    for (let r = 0; r < TOP; r++) sum += odds[r] = Math.pow(Math.max(1e-9, probs[top12[r]!]!), 1 / Math.max(heat, 0.05));
    // (at 0 nothing is drawn: the likeliest is taken, and the model's own numbers are shown)
    for (let r = 0; r < TOP; r++) odds[r] = heat < 0.05 ? probs[top12[r]!]! : odds[r]! / sum;
  }
  function setDrums(t: number): void {
    weigh();
    rows.forEach((row, r) => {
      const id = top12[r]!;
      const p = odds[r]!;
      // on a square-root scale, or the runners-up could not be seen
      row.to = Math.sqrt(p) * (barMax - 8 * u);
      row.p = p;
      row.then = -1;
      const wait = t ? t + WAVE.drums + r * WAVE.drum : 0;
      if (id === (row.turn < 1 ? row.next : row.id)) return void (row.wait = wait);
      // a drum that is turning finishes its turn first
      if (row.turn > 0 && row.turn < 1) return void (row.then = id);
      row.next = id;
      row.turn = 0;
      row.wait = wait;
    });
  }

  function choose(): number {
    if (heat < 0.05) return top12[0]!;
    weigh();
    let x = Math.random();
    for (let r = 0; r < TOP; r++) if ((x -= odds[r]!) <= 0) return top12[r]!;
    return top12[0]!;
  }

  /**
   * Puts a token on the rail. It comes `from` its drum, or up through the rail if it was given.
   * Says how many seconds that takes.
   */
  function lay(id: number, kind: Tile['kind'], first: boolean, from: V3 | null): number {
    const print = printOf(id, type);
    const w = Math.max(18 * u, print.w * type + 15 * u);
    const apart = (lm.pieces[id] ?? '').startsWith(' ') || kind === 'end';
    tapeEnd += (first ? 26 * u : apart ? 7 * u : 1.6 * u) + w;
    const i = made++ % TILES;
    const fly = from ? Math.max(FLY, Math.hypot(from[0] - endX, from[1] - railY) / SPEED) : FLY;
    tiles[i] = { kind, c: tapeEnd - w / 2, w, print, age: 0, fly, glow: kind === 'word' ? 1 : 0, up: 0, from, pos: kind === 'end' ? -1 : pos + 1 };
    caps.stretch(i, w - 20 * u);
    for (const c of tileInk) c.at(i, 0, 0, -900, 0);
    return fly;
  }

  function advance(t: number): void {
    if (mode === 'read') {
      const id = queue.shift();
      if (id === undefined) {
        mode = 'write';
        clock = PACE.think - PACE.read + FLY;
        return;
      }
      landAt = t + lay(id, 'term', pos < 0, null);
      pending = id;
      clock = PACE.read;
    } else if (mode === 'write') {
      const id = choose();
      const r = Math.max(0, top12.indexOf(id));
      const from: V3 = [drumX, rowY(Math.min(r, rowsShown - 1)), drumZ + drum * 0.6];
      if (id === lm.config.end || pos >= ctx - 2) {
        lay(lm.config.end, 'end', false, from);
        mode = 'rest';
        clock = PACE.rest;
        return;
      }
      const fly = lay(id, 'word', written === 0, from);
      landAt = t + fly;
      written++;
      pending = id;
      clock = fly + PACE.think;
    } else begin(subject + STRIDE);
  }
  /** Runs ahead without showing it: a page never opens on an idle machine. */
  function skip(words: number, t: number): void {
    // (a token on its way to the rail arrives first)
    if (pending >= 0) read(pending, t);
    pending = -1;
    for (let guard = 0; guard < 300 && mode !== 'rest' && written < words; guard++) {
      advance(t);
      if (pending >= 0) read(pending, t);
      pending = -1;
    }
    for (const x of tiles) if (x) x.age = 9;
    setDrums(t);
  }

  // ------------------------------------------------------------------ drawing it
  function showTiles(dt: number, all: boolean): void {
    tape.to = tapeEnd;
    if (all) tape.set(tapeEnd);
    else tape.step(dt);
    const left = -W / 2 - k.left - 60;
    for (let j = Math.max(0, made - TILES); j < made; j++) {
      const i = j % TILES;
      const t = tiles[i]!;
      t.age = all ? 9 : t.age + dt;
      let x = endX + t.c - tape.x;
      let y = railY;
      let z = railZ + tileT / 2;
      if (x < left) {
        if (onRail[i]) for (const c of [caps, ...tileInk]) c.at(i, 0, 0, -900, 0);
        onRail[i] = 0;
        continue;
      }
      onRail[i] = 1;
      const a = clamp(t.age / t.fly);
      if (a < 1) {
        // off its drum, across to its place over the rail, and down onto it
        if (t.from) {
          x = mix(t.from[0], x, ramp(0, 0.86, a));
          y = mix(t.from[1], railY, ramp(0.04, 0.9, a));
          z = mix(t.from[2] + 16 * u * ramp(0, 0.4, a), z, ramp(0.36, 1, a));
        } else z = mix(-tileT, z, ramp(0, 1, a));
      }
      const lit = t.pos >= 0 && isLit(t.pos);
      t.up = all ? Number(lit) : ease(t.up, Number(lit), 9, dt);
      z += 6 * u * ramp(0, 1, t.up);
      caps.at(i, x, y, z);
      // a tile is red while it is the newest one or looked at
      const red = lit || (t.kind === 'word' && key < 0 && looked < 0 && j === made - 1) ? 1 : 0;
      t.glow = all ? red : ease(t.glow, red, FOLLOW.color, dt);
      caps.tint(i, blend(t.kind === 'term' ? HUE.graphite : t.kind === 'end' ? HUE.gray : HUE.white, HUE.red, t.glow));
      const light = t.kind !== 'word' || t.glow > 0.5 ? 1 : 0;
      tileInk[light].print(i, t.print, type, x, y, z + tileT / 2 + 0.3);
      tileInk[light ? 0 : 1].at(i, 0, 0, -900, 0);
    }
  }

  function showRows(f: Frame, all: boolean): void {
    const px = Math.min(15 * u, drum * 0.54);
    rows.forEach((row, r) => {
      if (all && row.then >= 0) [row.next, row.then, row.turn] = [row.then, -1, 0];
      if (row.turn < 1 && (all || f.t >= row.wait)) {
        row.turn = all ? 1 : Math.min(1, row.turn + f.dt / TURN);
        if (row.turn >= 1) {
          row.id = row.next;
          if (row.then >= 0) [row.next, row.then, row.turn] = [row.then, -1, 0];
        }
      }
      const a = row.turn < 1 ? (ramp(0, 1, row.turn) * Math.PI) / 2 : 0;
      const y = rowY(r);
      drums.pose(r, drumX, y, drumZ, a, 0, 0);
      const hot = r === 0 ? 1 : 0;
      drums.tint(r, HUE.red, hot);
      const put = (at: number, id: number, turn: number) => {
        drumInk[hot ? 0 : 1].at(at, 0, 0, -900, 0);
        if (id < 0) return void drumInk[hot].at(at, 0, 0, -900, 0);
        const p = printOf(id, px);
        drumInk[hot].printFace(at, p, Math.min(px, (drumW - 12 * u) / p.w), drumX, y, drumZ, turn, drum / 2 + 0.3);
      };
      put(r * 2, row.id, a);
      put(r * 2 + 1, row.turn < 1 ? row.next : -1, a - Math.PI / 2);
      // (the bar sets off with its drum, and its number counts along with it)
      if (all || f.t >= row.wait) row.len.to = row.to;
      const w = all ? row.len.set(row.to).x : Math.max(0, row.len.step(f.dt));
      bars.at(r, barX + (8 * u + w) / 2, y, colZ + plate + 7.5 * u).stretch(r, w);
      bars.tint(r, HUE.red, hot);
      const p = k.print(share(Math.abs(w - row.to) < 0.4 * u ? row.p : (w / (barMax - 8 * u)) ** 2), label, 600);
      shares.print(r, p, label, barX + barMax + 6 * u + (p.w * label) / 2, y, colZ + plate + 0.5);
    });
  }

  function showKeys(f: Frame, all: boolean): void {
    for (let l = 0; l < layers; l++)
      for (let r = 0; r < N; r++) {
        const j = l * N + r;
        if (due[j]! > 1e8 || (!all && f.t < due[j]!)) continue;
        due[j] = 1e9;
        setRow(l, r);
      }
    const fade = all ? 1 : 1 - Math.exp(-FOLLOW.color * 2 * f.dt);
    for (let i = 0; i < pinZ.length; i++) {
      const d = pinRed[i]! - pinGlow[i]!;
      const moved = follow(pinTo, pinAim, pinV, pinZ, i, FOLLOW.key, f.dt, all);
      if (!moved && Math.abs(d) < 0.004) continue;
      pinGlow[i] = Math.abs(d) < 0.004 ? pinRed[i]! : pinGlow[i]! + d * fade;
      if (moved) raise(pins, foot.pins, i, Math.floor(i / (heads * perHead)), pinZ[i]!);
      shadePin(i);
    }
    for (let i = 0; i < unitZ.length; i++) {
      if (!follow(unitTo, unitAim, unitV, unitZ, i, FOLLOW.unit, f.dt, all)) continue;
      raise(units, foot.units, i, Math.floor(i / ff), unitZ[i]!);
      shadeUnit(i);
    }
  }
  /** What a Spring does, for a great many things at once. False: this one is there already. */
  function follow(to: Float32Array, aim: Float32Array, v: Float32Array, at: Float32Array, i: number, w: number, dt: number, all: boolean): boolean {
    if (all) {
      aim[i] = at[i] = to[i]!;
      v[i] = 0;
      return true;
    }
    if (Math.abs(to[i]! - at[i]!) < 0.02 && Math.abs(v[i]!) < 0.05 && Math.abs(to[i]! - aim[i]!) < 0.02) return false;
    const h = dt / 2;
    for (let q = 0; q < 2; q++) {
      aim[i]! += (to[i]! - aim[i]!) * (1 - Math.exp(-w * h));
      v[i]! += (w * w * (aim[i]! - at[i]!) - 2 * w * v[i]!) * h;
      at[i]! += v[i]! * h;
    }
    return true;
  }

  /** The newest row is red, or whatever is looked at. */
  function paint(): void {
    for (let l = 0; l < layers; l++)
      for (let h = 0; h < heads; h++)
        for (let r = 0; r < N; r++)
          for (let c = 0; c <= r; c++) {
            pinRed[pinAt(l, h, r, c)] = (key >= 0 ? pinAt(l, h, r, c) === key : looked >= 0 ? c === looked : r === N - 1) ? 1 : 0;
          }
  }
  /** The row and the column a key stands in, counted from the oldest token shown. */
  const cellOf = (i: number): readonly [number, number] => {
    const n = i % perHead;
    const r = Math.floor((Math.sqrt(8 * n + 1) - 1) / 2);
    return [r, n - (r * (r + 1)) / 2];
  };
  const placeOf = (shown: number) => pos - (N - 1) + shown;
  function isLit(p: number): boolean {
    if (key < 0) return looked >= 0 && p === placeOf(looked);
    const [r, c] = cellOf(key);
    return p === placeOf(r) || p === placeOf(c);
  }

  /** The key seen at a point of the page. Keys in front hide the ones behind them. */
  function keyAt(px: number, py: number, eye: Eye): number {
    if (px < rackX - bandW / 2 - 20 * u || px > fieldX(heads) + 20 * u || py < rackBottom - 30 * u) return -1;
    for (let l = 0; l < layers; l++) {
      const { sin, cos } = bands[l]!;
      for (let r = N - 1; r >= 0; r--) {
        for (let n = 0; n < heads * (r + 1); n++) {
          const i = pinAt(l, Math.floor(n / (r + 1)), r, n % (r + 1));
          const y = foot.pins[i * 3 + 1]!;
          const z = foot.pins[i * 3 + 2]!;
          // from its foot to its head, where they are seen on the page
          const near = z / (eye.z - z);
          const top = y + pinZ[i]! * sin;
          const far = (z + pinZ[i]! * cos) / (eye.z - z - pinZ[i]! * cos);
          const y0 = y + (y - eye.y) * near;
          const y1 = top + (top - eye.y) * far;
          const half = (deep / 2) * cos;
          if (py < Math.min(y0, y1) - half || py > Math.max(y0, y1) + half) continue;
          const x = foot.pins[i * 3]!;
          const along = Math.abs(y1 - y0) < 0.01 ? 1 : clamp((py - y0) / (y1 - y0));
          if (Math.abs(x + (x - eye.x) * mix(near, far, along) - px) < pitch / 2) return i;
        }
      }
    }
    return -1;
  }
  /** What the pointer rests on, until it has rested there for a while. */
  function look(f: Frame): void {
    const p = f.pointer;
    if (p.over && (p.x !== gaze.x || p.y !== gaze.y)) Object.assign(gaze, { x: p.x, y: p.y, left: LOOK, tap: false });
    else if (!still) gaze.left -= f.dt;
    let k_ = -1;
    let c = -1;
    if ((p.over || gaze.tap) && gaze.left > 0) {
      k_ = keyAt(gaze.x, gaze.y, f.eye);
      if (k_ >= 0 && placeOf(cellOf(k_)[1]) < 0) k_ = -1;
      if (Math.abs(gaze.y - railY) < railH / 2 && gaze.x < endX)
        for (let j = Math.max(0, made - TILES); j < made; j++) {
          const t = tiles[j % TILES]!;
          if (Math.abs(endX + t.c - tape.x - gaze.x) < t.w / 2 && t.pos >= 0) c = t.pos - placeOf(0);
        }
    }
    if (c < 0 || c >= N) c = -1;
    if (c === looked && k_ === key) return;
    // (it may stay red, and be a little less so)
    if (key >= 0) pinGlow[key]! *= 0.98;
    looked = c;
    key = k_;
    paint();
    say();
  }

  // the line that says what a key stands for, printed on the lower edge of its console
  const line = k.prints(4, 'light');
  const lineX = fieldX(1) + (k.print(title, label, 400).w + 1.3) * label;
  let said = '';
  function say(): void {
    const words: string[] = [];
    let l = layers - 1;
    if (key >= 0) {
      l = Math.floor(key / (heads * perHead));
      const [r, c] = cellOf(key).map(placeOf) as [number, number];
      const v = past[(r * layers * heads + Math.floor(key / perHead)) * ctx + c]!;
      words.push(pieces[ids[r]!]!, copy.looks, pieces[ids[c]!]!, v >= 0.01 ? `${Math.round(v * 100)}%` : '<1%');
    } else if (k.slot && looked < 0) words.push('', matchMedia('(pointer: coarse)').matches ? copy.tap : copy.point);
    const now = `${l} ${words.join(' ')}`;
    if (now === said) return;
    said = now;
    const { y, z, lean, sin, cos } = bands[l]!;
    const up = (strip - bandH) / 2;
    let x = lineX;
    for (let i = 0; i < line.max; i++) {
      if (!words[i]) {
        line.at(i, 0, 0, -900, 0);
        continue;
      }
      const p = k.print(words[i]!, label, i % 2 ? 400 : 600);
      line.printFace(i, p, label, x + (p.w * label) / 2, y + up * cos, z - up * sin, -lean, 0.3 * u);
      x += p.w * label + 4 * u;
    }
  }

  // ------------------------------------------------------------------ its controls
  const panel = k.slot?.querySelector<HTMLElement>('[data-panel]');
  const off = new AbortController();
  if (panel) {
    panel.hidden = false;
    const on = (sel: string, type_: string, fn: (el: HTMLElement) => void) => {
      const el = panel.querySelector<HTMLElement>(sel)!;
      el.addEventListener(type_, () => (fn(el), k.wake()), { signal: off.signal });
      return el;
    };
    const stop = on('[data-model-pause]', 'click', (el) => {
      paused = held = !paused;
      settled = false;
      el.textContent = paused ? copy.resume : copy.pause;
    });
    // (a new size builds it again, and it stays the way it was left)
    paused = stop.textContent === copy.resume;
    const status = panel.querySelector<HTMLElement>('[data-model-status]')!;
    on('[data-model-next]', 'click', () => {
      begin(subject + STRIDE);
      settled = held = false;
      status.textContent = copy.now.replace('{term}', concepts[subject]!.term);
    });
    const out = panel.querySelector<HTMLOutputElement>('[data-model-heat-value]')!;
    const slide = on('[data-model-heat]', 'input', (el) => {
      heat = Number((el as HTMLInputElement).value);
      out.textContent = heat.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
      setDrums(0);
      if (!calm) return;
      begin(subject);
      settled = held = false;
    }) as HTMLInputElement;
    heat = Number(slide.value);
  }

  paint();
  say();
  begin(subject);
  skip(HEAD_START, 0);
  let first = true;

  return {
    update(f) {
      calm = f.calm;
      still = calm || paused;
      if (!still) settled = false;
      else if (!settled) {
        settled = true;
        skip(held ? 0 : 1e9, f.t);
      }
      // the first picture shows it at work, not setting itself up
      const all = still || first;
      first = false;
      if (!still) {
        clock -= f.dt;
        if (pending >= 0 && f.t >= landAt) {
          read(pending, f.t);
          setDrums(f.t);
          pending = -1;
        }
        if (clock <= 0 && pending < 0 && key < 0 && looked < 0) advance(f.t);
      }
      look(f);
      showTiles(f.dt, all);
      showRows(f, all);
      showKeys(f, all);
      return !still;
    },
    press(x, y) {
      Object.assign(gaze, { x, y, left: LOOK, tap: true });
    },
    dispose() {
      off.abort();
      if (panel) panel.hidden = true;
    },
  };
}

export default { build } satisfies RigModule;
