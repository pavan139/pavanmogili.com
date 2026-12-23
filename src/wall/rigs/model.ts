/**
 * The first screen's instrument: a language model at work.
 *
 * It is the small transformer in src/lm, trained on the definitions further down the page and
 * run here one token at a time. Everything that moves shows what it computed:
 *
 *  - the rack: one band per layer. The four triangles of square keys are the attention of the
 *    layer's four heads over the last tokens: each row is a token, each key in it is how much
 *    that token drew on an earlier one, and the newest row is red. The round pins beside them
 *    are the feed-forward units.
 *  - the column on the right: the likeliest next tokens, the likeliest at the bottom.
 *  - the rail: the text so far. The chosen token drops onto its end and is read next.
 */
import metaUrl from '../../generated/site-lm.json?url';
import weightsUrl from '../../generated/site-lm.bin?url';
import { concepts, model as copy } from '../../content';
import { SiteLm, type LmMeta, type StepView } from '../../lm/model';
import type { V3 } from '../build';
import type { Print } from '../labels';
import { clamp, mix, ramp, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { HUE, M } from '../surf';

/** tokens shown in each attention field, and candidates the model hands over */
const N = 12;
const TOP = 12;
/** seconds per token while it reads the term, while it writes, and at the end */
const PACE = { read: 0.17, write: 0.46, rest: 3.4 };
/** seconds a tile takes to reach the rail */
const FLY = 0.3;
/** the bed under a field of keys: dark and dull, so nothing shines between them */
const BED = { c: HUE.ink, r: 0.7, m: 0 };
/** which definition comes first and how far the next one is: neighbors in the list are alike */
const FIRST = 1;
const STRIDE = 7;
/** tokens already written when the page opens */
const HEAD_START = 9;

interface Tile {
  kind: 'term' | 'word' | 'end';
  /** middle of the tile along the tape, and its width */
  c: number;
  w: number;
  print: Print;
  /** seconds since it left for the rail; it lands at FLY */
  age: number;
  /** the front of the drum it came from; a token that was given comes up through the rail */
  from: V3 | null;
  /** the token's position in the text, -1 for the end tile */
  pos: number;
}

let loading: Promise<SiteLm> | null = null;
/** One model for the page: the weights are fetched once. */
export const loadModel = (): Promise<SiteLm> =>
  (loading ??= Promise.all([
    fetch(metaUrl).then((r) => r.json() as Promise<LmMeta>),
    fetch(weightsUrl).then((r) => r.arrayBuffer()),
  ]).then(([meta, w]) => new SiteLm(meta, w)));

async function build(k: Kit): Promise<Rig> {
  const lm = await loadModel();
  const { layers, heads, ff, ctx } = lm.config;
  const small = k.w < 560;

  // ------------------------------------------------------------------ where things go
  // One unit, u, sets every size; page.css uses the same formula for the controls.
  const u = small ? k.w / 358 : Math.min(k.w / 830, k.h / 668);
  const W = k.w;
  const top = k.h / 2;
  const railH = 46 * u;
  const railY = -k.h / 2 + railH / 2 + 2 * u;
  const pitch = (small ? 5.42 : 7.9) * u;
  const field = N * pitch;
  const gap = (small ? 5.4 : 8) * u;
  const label = (small ? 10 : 12) * u;
  /** room for the labels; more in the top band, where tall keys lean over it */
  const head = (l: number) => (small ? 17 : l === layers - 1 ? 30 : 22) * u;
  const fields = heads + 1;
  const bandW = fields * field + (fields + 1) * gap;
  const bandH = (l: number) => head(l) + field + gap;
  const rackX = -W / 2 + bandW / 2;
  /** a tall slot spreads the bands out */
  const bandGap = (small ? 6 : 10 + clamp((k.h / u - 668) / 3, 0, 18)) * u;
  const bandY = (l: number): number => (l === layers - 1 ? top - bandH(l) / 2 : bandY(l + 1) - bandH(l + 1) / 2 - bandGap - bandH(l) / 2);
  const bandZ = (l: number) => (small ? 4 + l * 5 : 6 + l * 11) * u;
  const plate = 12 * u;
  const rackBottom = bandY(0) - bandH(0) / 2;
  const fieldX = (h: number) => rackX - bandW / 2 + gap + h * (field + gap);
  const fieldY = (l: number) => bandY(l) - bandH(l) / 2 + gap;

  const wires = 16;
  const wire = 2.9 * u;
  const comb = wires * wire;
  const spineX = rackX + bandW / 2 + 11 * u + comb / 2;

  const colW = small ? W : W / 2 - (spineX + comb / 2 + 12 * u);
  const colX = small ? 0 : W / 2 - colW / 2;
  const colZ = small ? 5 * u : bandZ(1);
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

  // ------------------------------------------------------------------ what never moves
  const s = k.still;
  for (let l = 0; l < layers; l++) {
    const y = bandY(l);
    const z = bandZ(l);
    const h = bandH(l);
    s.slab(bandW, h, plate, M.graphite, { at: [rackX, y, z], r: 5 * u, bevel: 1.2 * u });
    // four posts hold the band off the page, a little farther out for each layer
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) s.cyl(4 * u, z, M.rod, { at: [rackX + dx * (bandW / 2 - 9 * u), y + dy * (h / 2 - 9 * u), 0], segs: 10 });
    const ty = y + h / 2 - 15 * u;
    s.label(`Layer ${l + 1}`, label, { at: [fieldX(0), ty, z + plate], ink: 'light' });
    if (l === layers - 1) {
      s.label(small ? 'attention' : 'attention, four heads', label, { at: [fieldX(1), ty, z + plate], ink: 'light', weight: 400 });
      s.label('feed-forward', label, { at: [fieldX(heads), ty, z + plate], ink: 'light', weight: 400, max: field });
    }
    for (let i = 0; i < fields; i++) s.slab(field + 2 * u, field + 2 * u, 0.8 * u, BED, { at: [fieldX(i) + field / 2, fieldY(l) + field / 2, z + plate], bevel: 0.3 });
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
      // follows the staircase of the layers
      let z = bandZ(0);
      for (let l = 1; l < layers; l++) z = mix(z, bandZ(l), ramp(bandY(l) - bandH(l) / 2 - 26 * u, bandY(l) - bandH(l) / 2 + 24 * u, y));
      return z + 17 * u;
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
      const y = bandY(l);
      const z = spineZ(y);
      s.box(comb + 8 * u, 13 * u, 12 * u, M.ink, { at: [spineX, y, z], bevel: 1.4 * u });
      s.box(16 * u, 7 * u, 5 * u, M.steel, { at: [spineX - comb / 2 - 9 * u, y, z], bevel: 0.8 * u });
      for (const d of [-1, 1]) s.screw(spineX + d * (comb / 2 - 0.5 * u), y, z + 6 * u, 2.4 * u, M.steel);
    }
    s.box(12 * u, comb + 8 * u, 12 * u, M.ink, { at: [colX - colW / 2 + 1 * u, topY, colZ + plate + 5 * u], bevel: 1.4 * u });
  }

  // ------------------------------------------------------------------ what moves
  const DEEP = (small ? 52 : 80) * u;
  const LOW = 3 * u;
  const HIGH = (small ? 34 : 56) * u;
  const perHead = (N * (N + 1)) / 2;
  const pins = k.copies(layers * heads * perHead, (b) => void b.box(pitch * 0.87, pitch * 0.87, DEEP, M.white, { at: [0, 0, -DEEP / 2], bevel: 0.1 * pitch }));
  const pinZ = new Float32Array(pins.max).fill(LOW);
  const pinV = new Float32Array(pins.max);
  const pinTo = new Float32Array(pins.max).fill(LOW);
  const pinBase = new Float32Array(pins.max);
  const pinAt = (l: number, h: number, r: number, c: number) => (l * heads + h) * perHead + (r * (r + 1)) / 2 + c;
  for (let l = 0; l < layers; l++)
    for (let h = 0; h < heads; h++)
      for (let r = 0; r < N; r++)
        for (let c = 0; c <= r; c++) {
          const i = pinAt(l, h, r, c);
          pinBase[i] = bandZ(l) + plate;
          pins.at(i, fieldX(h) + (c + 0.5) * pitch, fieldY(l) + (N - r - 0.5) * pitch, pinBase[i]! + LOW);
        }
  // the feed-forward units, 12 by 12 like the fields next to them
  const across = Math.ceil(Math.sqrt(ff));
  const step = field / across;
  const units = k.copies(layers * ff, (b) => void b.cyl(step * 0.4, DEEP, M.plastic(0xb4b7bb, 0.32), { at: [0, 0, -DEEP], segs: 12, bevel: 0.08 * step }));
  const unitZ = new Float32Array(units.max).fill(LOW);
  const unitTo = new Float32Array(units.max).fill(LOW);
  for (let l = 0; l < layers; l++)
    for (let n = 0; n < ff; n++)
      units.at(l * ff + n, fieldX(heads) + ((n % across) + 0.5) * step, fieldY(l) + field - (Math.floor(n / across) + 0.5) * step, bandZ(l) + plate + LOW);

  const drums = k.copies(rowsShown, (b) => void b.box(drumW, drum, drum, M.white, { bevel: 1.6 * u }));
  const drumInk = [k.prints(rowsShown * 2, 'dark'), k.prints(rowsShown * 2, 'light')] as const;
  const bars = k.copies(rowsShown, (b) => void b.box(8 * u, 11 * u, 13 * u, M.white, { bevel: 1.4 * u }));
  const shares = k.prints(rowsShown, 'light');
  const rows = Array.from({ length: rowsShown }, () => ({ id: -1, next: -1, then: -1, turn: 1, wait: 0, len: new Spring(0, 0, 260, 0.85), share: '' }));

  const TILES = 90;
  const caps = k.copies(TILES, (b) => void b.box(20 * u, tileH, tileT, M.white, { bevel: 1.8 * u }));
  const tileInk = [k.prints(TILES, 'dark'), k.prints(TILES, 'light')] as const;
  const tiles: (Tile | null)[] = Array.from({ length: TILES }, () => null);
  for (const c of [caps, ...tileInk]) for (let i = 0; i < TILES; i++) c.at(i, 0, 0, -900, 0);
  /** 1 for a tile that is on the rail */
  const onRail = new Uint8Array(TILES);
  let made = 0;
  let tapeEnd = 0;
  const tape = new Spring(0, 0, 210, 0.9);

  const pieces = lm.pieces.map((p) => p.trim() || p);
  const printOf = (id: number, px: number): Print => k.print(id === lm.config.end ? 'end' : (pieces[id] ?? ''), px, 600);

  // ------------------------------------------------------------------ the writing
  const past = new Float32Array(ctx * layers * heads * ctx);
  let view: StepView | null = null;
  let pos = -1;
  let top12 = new Int32Array(TOP);
  let probs = new Float32Array(1);
  const due = new Float32Array(layers * N).fill(1e9);
  let subject = FIRST;
  let queue: number[] = [];
  let mode: 'read' | 'write' | 'rest' = 'read';
  let clock = 0;
  let heat = 0;
  let written = 0;
  /** the token on its way to the rail, and when it lands */
  let pending = -1;
  let landAt = 0;
  let paused = false;
  /** the column of keys under the pointer: a token on the rail, seen from every later token */
  let looked = -1;
  /** less motion: the finished definition is up, and nothing changes until a control is used */
  let still = false;
  let settled = false;

  function begin(which: number): void {
    subject = ((which % concepts.length) + concepts.length) % concepts.length;
    lm.reset();
    pos = -1;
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
    past.set(view.attn, pos * layers * heads * ctx);
    probs = view.probs as Float32Array<ArrayBuffer>;
    top12 = view.top as Int32Array<ArrayBuffer>;
    // layer after layer, and in each layer from the newest row up
    for (let l = 0; l < layers; l++) for (let r = 0; r < N; r++) due[l * N + r] = t + l * 0.05 + (N - 1 - r) * 0.008;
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
    if (r === N - 1 && view) for (let n = 0; n < ff; n++) unitTo[l * ff + n] = LOW + 26 * u * clamp(view.mlp[l * ff + n]!, 0, 1.3);
  }
  function setDrums(t: number): void {
    rows.forEach((row, r) => {
      const id = top12[r]!;
      const p = probs[id]!;
      // on a square-root scale, or the runners-up could not be seen
      row.len.to = Math.sqrt(p) * (barMax - 8 * u);
      row.share = p >= 0.01 ? `${Math.round(p * 100)}%` : '<1%';
      row.then = -1;
      if (id === (row.turn < 1 ? row.next : row.id)) return;
      // a drum that is turning finishes its turn first
      if (row.turn > 0 && row.turn < 1) return void (row.then = id);
      row.next = id;
      row.turn = 0;
      row.wait = t + 0.14 + r * 0.012;
    });
  }

  function choose(): number {
    if (heat < 0.05) return top12[0]!;
    let sum = 0;
    const w = Array.from(top12, (id) => {
      const v = Math.pow(Math.max(1e-9, probs[id]!), 1 / heat);
      sum += v;
      return v;
    });
    let x = Math.random() * sum;
    for (let r = 0; r < w.length; r++) if ((x -= w[r]!) <= 0) return top12[r]!;
    return top12[0]!;
  }

  /** Puts a token on the rail. It comes `from` its drum, or up through the rail if it was given. */
  function lay(id: number, kind: Tile['kind'], first: boolean, from: V3 | null): void {
    const print = printOf(id, type);
    const w = Math.max(18 * u, print.w * type + 15 * u);
    const apart = (lm.pieces[id] ?? '').startsWith(' ') || kind === 'end';
    tapeEnd += (first ? 26 * u : apart ? 7 * u : 1.6 * u) + w;
    const i = made++ % TILES;
    tiles[i] = { kind, c: tapeEnd - w / 2, w, print, age: 0, from, pos: kind === 'end' ? -1 : pos + 1 };
    caps.stretch(i, w - 20 * u);
    caps.tint(i, kind === 'term' ? HUE.graphite : kind === 'end' ? HUE.gray : HUE.red);
    for (const c of tileInk) c.at(i, 0, 0, -900, 0);
  }

  function advance(t: number): void {
    if (mode === 'read') {
      const id = queue.shift();
      if (id === undefined) {
        mode = 'write';
        clock = 0.5;
        return;
      }
      lay(id, 'term', pos < 0, null);
      pending = id;
      clock = PACE.read + FLY * 0.4;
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
      lay(id, 'word', written === 0, from);
      written++;
      pending = id;
      clock = PACE.write;
    } else {
      begin(subject + STRIDE);
      return;
    }
    landAt = t + FLY;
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
      const a = clamp(t.age / FLY);
      if (a < 1) {
        const rest = endX + t.c - tapeEnd;
        const e = a * a * (3 - 2 * a);
        x = t.from ? mix(t.from[0], rest, e) : rest;
        y = t.from ? mix(t.from[1], railY, a * a) : railY;
        z = t.from ? mix(t.from[2], z, e) + Math.sin(a * Math.PI) * 30 * u : mix(-tileT, z, e);
      }
      const newest = j === made - 1;
      const lit = t.pos >= 0 && looked >= 0 && t.pos === pos - (N - 1) + looked;
      if (lit) z += 5 * u;
      caps.at(i, x, y, z);
      // a tile is red while it is the newest one, then turns white
      const red = t.kind === 'word' ? (newest || lit ? 1 : clamp(1 - (t.age - FLY) * 2.4)) : 0;
      if (t.kind === 'word') caps.tint(i, HUE.red, red);
      const light = t.kind !== 'word' || red > 0.5 ? 1 : 0;
      tileInk[light].print(i, t.print, type, x, y, z + tileT / 2 + 0.3);
      tileInk[light ? 0 : 1].at(i, 0, 0, -900, 0);
    }
  }

  function showRows(f: Frame, all: boolean): void {
    const px = Math.min(15 * u, drum * 0.54);
    rows.forEach((row, r) => {
      if (all && row.then >= 0) [row.next, row.then, row.turn] = [row.then, -1, 0];
      if (row.turn < 1 && (all || f.t >= row.wait)) {
        row.turn = all ? 1 : Math.min(1, row.turn + f.dt / 0.17);
        if (row.turn >= 1) {
          row.id = row.next;
          if (row.then >= 0) [row.next, row.then, row.turn] = [row.then, -1, 0];
        }
      }
      const a = row.turn < 1 ? (row.turn * row.turn * (3 - 2 * row.turn) * Math.PI) / 2 : 0;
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
      const w = all ? row.len.set(row.len.to).x : Math.max(0, row.len.step(f.dt));
      bars.at(r, barX + (8 * u + w) / 2, y, colZ + plate + 7.5 * u).stretch(r, w);
      bars.tint(r, HUE.red, hot);
      const p = k.print(row.share || ' ', label, 600);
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
    const h = Math.min(f.dt, 1 / 30);
    const fall = Math.exp(-29 * h);
    for (let i = 0; i < pinZ.length; i++) {
      const to = pinTo[i]!;
      const d = to - pinZ[i]!;
      if (all) {
        pinZ[i] = to;
        pinV[i] = 0;
      } else {
        if (Math.abs(d) < 0.02 && Math.abs(pinV[i]!) < 0.05) continue;
        // (a firm spring with a little overshoot: keys on a machine, not a wave)
        pinV[i] = (pinV[i]! + 520 * d * h) * fall;
        pinZ[i] = pinZ[i]! + pinV[i]! * h;
      }
      pins.lift(i, pinBase[i]! + pinZ[i]!);
    }
    const e = all ? 0 : Math.exp(-15 * f.dt);
    for (let i = 0; i < unitZ.length; i++) {
      const to = unitTo[i]!;
      if (Math.abs(to - unitZ[i]!) < 0.02) continue;
      unitZ[i] = to + (unitZ[i]! - to) * e;
      units.lift(i, bandZ(Math.floor(i / ff)) + plate + unitZ[i]!);
    }
  }

  /** The newest row is red; so is the column of a token under the pointer. */
  function paint(): void {
    for (let l = 0; l < layers; l++)
      for (let h = 0; h < heads; h++)
        for (let r = 0; r < N; r++)
          for (let c = 0; c <= r; c++) {
            const on = looked >= 0 ? c === looked : r === N - 1;
            pins.tint(pinAt(l, h, r, c), HUE.red, on ? 1 : 0);
          }
  }
  function look(f: Frame): void {
    let c = -1;
    const p = f.pointer;
    if (Math.abs(p.y - railY) < railH / 2 && p.x < endX) {
      for (let j = Math.max(0, made - TILES); j < made; j++) {
        const t = tiles[j % TILES]!;
        if (Math.abs(endX + t.c - tape.x - p.x) < t.w / 2 && t.pos >= 0) c = t.pos - (pos - (N - 1));
      }
    }
    if (c < 0 || c >= N) c = -1;
    if (c === looked) return;
    looked = c;
    paint();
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
    on('[data-model-pause]', 'click', (el) => {
      paused = !paused;
      el.textContent = paused ? copy.resume : copy.pause;
    });
    on('[data-model-next]', 'click', () => {
      begin(subject + STRIDE);
      settled = false;
    });
    const out = panel.querySelector<HTMLOutputElement>('[data-model-heat-value]')!;
    const slide = on('[data-model-heat]', 'input', (el) => {
      heat = Number((el as HTMLInputElement).value);
      out.textContent = heat.toFixed(2).replace(/0$/, '').replace(/\.0$/, '');
      if (!still) return;
      begin(subject);
      settled = false;
    }) as HTMLInputElement;
    heat = Number(slide.value);
  }

  paint();
  begin(FIRST);
  skip(HEAD_START, 0);
  let first = true;

  return {
    update(f) {
      still = f.calm;
      if (!still) settled = false;
      else if (settled) return false;
      else {
        settled = true;
        skip(1e9, f.t);
      }
      // the first picture shows it at work, not setting itself up
      const all = f.calm || first;
      first = false;
      if (!paused && !f.calm) {
        clock -= f.dt;
        if (pending >= 0 && f.t >= landAt) {
          read(pending, f.t);
          setDrums(f.t);
          pending = -1;
        }
        if (clock <= 0 && pending < 0) advance(f.t);
      }
      look(f);
      showTiles(f.dt, all);
      showRows(f, all);
      showKeys(f, all);
      return !f.calm;
    },
    dispose() {
      off.abort();
      if (panel) panel.hidden = true;
    },
  };
}

export default { build } satisfies RigModule;
