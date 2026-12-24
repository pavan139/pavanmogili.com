/**
 * Retrieval: a question among the passages it is compared with.
 *
 * Every pin is a passage from the project READMEs, at the place its embedding gives it: two of the
 * three dimensions lie in the plate, and the third is the height of the pin. The question has a
 * place among them too. A cross slide carries its red ball there, and a wave runs out from it as it
 * is compared with every passage: the less similar a passage is, the darker its pin goes. The five
 * nearest rise out of the field, one after another, the nearest first. Red rods come out of the
 * ball and join them to the question, and the rack beside the plate shows which project each comes
 * from and how similar it is. When the pointer rests on a pin, only the passages of its project
 * stay bright, and the rack names it.
 *
 * What drives what: the motor at the lower left turns a chain wheel, and the chain runs round the
 * field all the time, to the right along the lower edge and to the left along the upper one. On the
 * bridge a brass wheel stands in each of these two runs. While both of them spin freely, the bridge
 * stands still. A brake that holds one of them lets the chain take the bridge along, to one side or
 * to the other. The motor on the bridge turns the screw in it, and the ring with the ball moves
 * along that, one lead for each turn.
 *
 * Similarity is measured in all 64 dimensions of the embedding, not in the three that can be
 * shown. This is why a pin far away can stay bright, and why a rod sometimes crosses half the
 * plate. The places and the similarities are computed by scripts/embed.py and stored in
 * src/generated/embedding.json.
 */
import data from '../../generated/embedding.json';
import { circle, rrect, slot, type V2 } from '../build';
import { Loop, screwTurn, sprocketRadius, TAU } from '../mechanics';
import { SIZE, Spring, clamp, ease, eyeDistance, glide, lasting, mix, ramp, seenAt, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/** How many times faster than the seconds in this file it runs. */
const PACE = 2.2;
/**
 * What one question does, in seconds from the moment its ball stands over its place: the ball is
 * down and the wave runs out from it, and the rods set off, one every EACH seconds.
 */
const REACH = 1;
const EACH = 0.7;
const NEAREST = data.questions[0]!.nearest.length;
/** The other pins get bright again for the next question while the answer still stands. Then the rods go back, and the bridge sets off. */
const CLEAR = REACH + NEAREST * EACH + 0.2;
const DONE = CLEAR + 2.5;
const NEXT = DONE + 0.4;
/** The chain, and the ring on its screw: px a second. The seconds a brake takes to get hold. */
const SPEED = { chain: 86, ring: 125, soft: 0.8 };
/** how far one link of the chain is from the next, and the teeth of its wheels: in the corners, and on the bridge */
const PITCH = 11;
const TEETH = { corner: 14, bridge: 6 };

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const W = k.w;
  const top = k.h / 2;
  const u = small ? 0.62 : 1;

  // ------------------------------------------------------------------ where things go
  const gap = small ? 6 : 12;
  const barH = small ? 30 : 38;
  const barY = top - barH / 2;
  const field = small ? { w: W, h: 216, x: 0, y: top - barH - gap - 108 } : { w: 456, h: k.h - barH - gap, x: -W / 2 + 228, y: -(barH + gap) / 2 };
  const deck = small ? 6 : 8;
  /** the radius of a pin's head, and the heights the pins stand at */
  const r = small ? 3.5 : 5.6;
  const low = deck + 9 * u;
  const high = deck + 42 * u;
  /** the passages that were found stand clear of all others, and under the bridge */
  const found = high + r + 4 * u;
  const ballR = 10.5 * u;
  const ballZ = found + 2 * u;
  const bridgeZ = ballZ + 10 * u;

  // The eye is in front of the middle of the window, so that a tall pin beside it is seen shifted
  // outward. The pins stand a little closer to that point, which makes them fill the plate as seen.
  const far = eyeDistance(window.innerHeight) / k.scale;
  const middle = (k.right - k.left) / 2;
  const lean = (low + high) / 2 / (far - (low + high) / 2);
  const inside = { w: field.w - 50 * u, h: field.h - 88 * u };
  const midY = field.y + 4 * u;
  const placeX = (v: number) => (field.x + (v / 1000 - 0.5) * inside.w + middle * lean) / (1 + lean);
  const placeY = (v: number) => (midY + (v / 1000 - 0.5) * inside.h) / (1 + lean);
  const placeZ = (v: number) => low + (v / 1000) * (high - low);

  // ------------------------------------------------------------------ the passages
  const n = data.passages.length / 3;
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  /** the height its embedding gives it, the height it is raised to when found (or 0), and what moves it */
  const rest = new Float32Array(n);
  const raised = new Float32Array(n);
  const lift: Spring[] = [];
  /** the color of its head: from 1, red, over 0, steel, to -1, dark */
  const tone = new Float32Array(n);
  /** how dark the question leaves it: bright if the similarity is 0.5 or more, dark if it is 0 */
  const shade = new Float32Array(n);
  /** how many seconds the wave takes to get to it */
  const away = new Float32Array(n);
  const names = data.repos.map(([name]) => name as string);
  const everything = `${small ? 'from ' : ''}${names.length} READMEs`;
  const repo = data.repos.flatMap(([, count], i) => Array.from({ length: count as number }, () => i));

  const pins = k.copies(n, (b) => {
    // (the round end of a bar is a dome with the fewest corners there can be)
    b.tube([[0, 0, 0], [0, 0, r * 0.62]], r, M.white, { radial: 10 });
    // (the stem goes on through the plate, so that the pin can be raised)
    b.lathe([[1.2 * u, -found], [1.2 * u, r * 0.2]], { ...M.rod, p: 0 }, { segs: 3 });
  });
  for (let i = 0; i < n; i++) {
    x[i] = placeX(data.passages[i * 3]!);
    y[i] = placeY(data.passages[i * 3 + 1]!);
    rest[i] = placeZ(data.passages[i * 3 + 2]!);
    lift[i] = new Spring(rest[i]!, rest[i]!, 90);
    pins.at(i, x[i]!, y[i]!, rest[i]!);
  }
  const questions = data.questions.map((q) => ({
    text: q.text,
    x: placeX(q.at[0]!),
    y: placeY(q.at[1]!),
    nearest: q.nearest.map(([i, percent]) => ({ i: i!, similarity: percent! / 100 })),
    tenths: q.tenths,
  }));

  // ------------------------------------------------------------------ the plate and the bar
  const rim = small ? 3 : 5;
  plate(s, field.x, field.y, field.w, field.h, { t: deck, screws: false });
  s.prism(rrect(field.w, field.h, 5), deck + 5 * u, M.graphite, { at: [field.x, field.y, 0], bevel: 1, holes: [rrect(field.w - rim * 2, field.h - rim * 2, 3)] });

  // the question is printed on the bar
  const barW = W - (small ? 22 : 32);
  const barZ = barH * 0.7;
  const asked = new Flips(k, 1, { w: barW, h: barH - 6, px: small ? 14 : 18, weight: 600, time: 0.9 });
  asked.at(0, 0, barY, barZ);
  s.rod([-W / 2 + 4, barY, barZ], [W / 2 - 4, barY, barZ], 3.6 * u, M.rod);
  for (const d of [-1, 1]) {
    s.box(9 * u, barH * 0.7, barZ + 7 * u, M.black, { at: [d * (W / 2 - 5 * u), barY, (barZ + 7 * u) / 2], bevel: 1.2 * u });
    s.screw(d * (W / 2 - 5 * u), barY, barZ + 7 * u, 2.8 * u, M.steel);
  }

  // ------------------------------------------------------------------ the cross slide: what stands still
  const [left, right] = [field.x - field.w / 2, field.x + field.w / 2];
  const rail = { top: field.y + field.h / 2 - 17 * u, low: field.y - field.h / 2 + 14 * u, z: bridgeZ - 18 * u };
  for (const y0 of [rail.top, rail.low]) {
    s.rod([left + 4 * u, y0, rail.z], [right - 4 * u, y0, rail.z], 3.4 * u, M.rod, { segs: 14 });
    for (const d of [left + 12 * u, right - 12 * u]) {
      s.box(12 * u, 17 * u, rail.z + 6 * u - deck, M.black, { at: [d, y0, (rail.z + 6 * u + deck) / 2], bevel: 1.2 * u });
      s.screw(d, y0, rail.z + 6 * u, 3 * u, M.steel);
    }
  }

  // ------------------------------------------------------------------ the chain round the field, and its four wheels
  const chainZ = deck + 31 * u;
  const pitch = PITCH * u;
  const R = sprocketRadius(TEETH.corner, pitch);
  const tilt = chainZ / (far - chainZ);
  /** its upright runs, which are seen just inside the frame from the middle of the window */
  const runX = (d: number) => (field.x + d * (field.w / 2 - rim - 7 * u) + middle * tilt) / (1 + tilt);
  const runs = { left: runX(-1), right: runX(1), low: rail.low + 17 * u, top: rail.top - 14 * u };
  const corners = [
    [runs.left + R, runs.low + R],
    [runs.right - R, runs.low + R],
    [runs.right - R, runs.top - R],
    [runs.left + R, runs.top - R],
  ] as const;
  const loop = new Loop(corners.map(([cx, cy]) => ({ x: cx, y: cy, r: R })));
  /** (an even number of links, because every other one is a narrow one) */
  const count = Math.round(loop.long / pitch / 2) * 2;
  const step = loop.long / count;
  const links = k.copies(count, (b) => {
    b.prism(slot(-step / 2, 0, step / 2, 0, 7.4 * u, 3), 2.2 * u, M.steel, { bevel: 0 });
    b.prism(circle(2 * u, -step / 2, 0, 5), 7 * u, { ...M.chrome, p: 0 }, { at: [0, 0, -3 * u], bevel: 0 });
  });
  for (let i = 1; i < count; i += 2) links.tint(i, HUE.graphite, 0.6);
  /** a wheel with a seat for a roller at angle 0, and the next one a tooth further */
  const toothed = (n: number): V2[] => {
    const at = sprocketRadius(n, step);
    return Array.from({ length: n * 4 }, (_, i): V2 => {
      const far = i % 4 > 1;
      const a = ((Math.floor(i / 4) + [-0.17, 0.17, 0.37, 0.63][i % 4]!) * TAU) / n;
      const q = at + (far ? 2.9 : -1.9) * u;
      return [q * Math.cos(a), q * Math.sin(a)];
    });
  };
  /** the windows between the spokes of a wheel, with a cut corner and few points each */
  const windows = (n: number, r0: number, r1: number, spoke: number, cut: number): V2[][] =>
    Array.from({ length: n }, (_, i) => {
      const [a0, a1] = [Math.asin(spoke / r0), Math.asin(spoke / r1)];
      const wide = TAU / n;
      const points = [
        [r1 - cut, a1], [r1, a1 + cut / r1], [r1, wide * 0.38], [r1, wide * 0.62], [r1, wide - a1 - cut / r1], [r1 - cut, wide - a1],
        [r0 + cut / 2, wide - a0], [r0, wide - a0 - cut / 2 / r0], [r0, a0 + cut / 2 / r0], [r0 + cut / 2, a0],
      ] as const;
      return points.map(([q, a]): V2 => [q * Math.cos(a + i * wide), q * Math.sin(a + i * wide)]);
    });
  const wheels = k.copies(4, (b) => {
    b.prism(toothed(TEETH.corner), 2.8 * u, M.gray, { at: [0, 0, -3.4 * u], bevel: 0.7 * u, holes: windows(5, 8 * u, R - 6 * u, 2.2 * u, 3 * u) });
    b.lathe([[7 * u, -3.4 * u], [7 * u, 2.4 * u], [4 * u, 2.4 * u], [4 * u, 4 * u], [0, 4 * u]], M.turned, { bevel: 0.6 * u, segs: 16 });
  });
  const starts = corners.map((_, i) => loop.meets(i));
  corners.forEach(([cx, cy], i) => {
    s.cyl(5 * u, chainZ - 3.4 * u - deck, M.turned, { at: [cx, cy, deck], segs: 14, bevel: 0 });
    // (the first one stands on the shaft of the motor)
    s.cyl((i ? 11 : 19) * u, (i ? 5 : 17) * u, M.black, { at: [cx, cy, deck], bevel: 1.4 * u, segs: i ? 20 : 32 });
  });

  // ------------------------------------------------------------------ the bridge, and the ring on it
  /** px that the ring moves with each turn of its screw, which has three threads side by side */
  const lead = 48 * u;
  /** half the distance between the rod and the screw of the bridge */
  const half = 17 * u;
  const y0 = rail.low;
  const reachY = rail.top - rail.low;
  /** the brass wheels that stand in the chain: their middles, above the upper run and under the lower one */
  const hold = sprocketRadius(TEETH.bridge, step);
  const grips = [{ x: -11 * u, y: runs.low - hold }, { x: 0, y: runs.top + hold }] as const;
  const bridge = k.part((b) => {
    const ends = [{ y: grips[0].y, h: 32 * u }, { y: grips[1].y, h: 24 * u }];
    for (const { y: y1, h } of ends) {
      b.slab(52 * u, h, 15 * u, M.gray, { at: [0, y1, bridgeZ - 10 * u], r: 2.4 * u, bevel: 1.1 * u });
      for (const d of [-1, 1]) for (const e of [-1, 1]) b.screw(d * 21 * u, y1 + e * (h / 2 - 5 * u), bridgeZ + 5 * u, 2.4 * u, M.black);
    }
    // the feet that ride on the two rods, and a caliper on the rim of each brass wheel
    for (const y1 of [rail.top, rail.low]) b.box(38 * u, 14 * u, 16 * u, M.black, { at: [0, y1, rail.z], bevel: u });
    for (const g of grips) b.slab(5 * u, 9 * u, 6 * u, M.black, { at: [g.x - 9.5 * u, g.y, bridgeZ + 5 * u], r: 1.2 * u, bevel: 0.7 * u });
    b.rod([-half, y0 + 8 * u, bridgeZ], [-half, rail.top, bridgeZ], 2.8 * u, M.rod, { segs: 12 });
    // the motor that stands on it, over the bevel gears for the screw
    b.cyl(11 * u, 20 * u, M.black, { at: [half - 3 * u, grips[0].y, bridgeZ + 5 * u], segs: 26, bevel: 1.2 * u });
    b.lathe([[8.4 * u, 0], [8.4 * u, 2 * u], [3 * u, 2 * u], [0, 1.4 * u]], M.turned, { at: [half - 3 * u, grips[0].y, bridgeZ + 25 * u], segs: 22 });
  });
  /** each of them is one part from its teeth in the chain to the disk on the bridge that the brake holds */
  const clutch = k.copies(2, (b) => {
    b.prism(toothed(TEETH.bridge), 2.8 * u, M.brass, { at: [0, 0, chainZ - 3.4 * u], bevel: 0 });
    b.prism(circle(8.6 * u, 0, 0, 26), 2.4 * u, M.brass, { at: [0, 0, bridgeZ + 6.6 * u], bevel: 0.6 * u, holes: windows(3, 3.6 * u, 6.6 * u, 1.1 * u, u) });
    b.cyl(3 * u, 5 * u, M.turned, { at: [0, 0, bridgeZ + 5 * u], segs: 12, bevel: 0.6 * u });
    b.cyl(2.2 * u, bridgeZ - chainZ, M.rod, { at: [0, 0, chainZ], segs: 6, bevel: 0 });
  }, bridge);
  const upLong = reachY - 24 * u;
  const screwY = k.part((b) => {
    b.in({ rot: [-Math.PI / 2, 0, 0] }, (q) => {
      q.cyl(3.2 * u, upLong, M.black, { segs: 9, bevel: 0 });
      for (let i = 0; i < 3; i++) q.helix(3.3 * u, 1.5 * u, upLong, upLong / lead, M.chrome, { phase: (i / 3) * TAU, step: 8, radial: 4 });
    });
  }, { at: [half, y0 + 20 * u, bridgeZ] }, bridge);
  const ring = k.part((b) => {
    b.prism(circle(14.4 * u, 0, 0, 36), 9 * u, M.steel, { at: [0, 0, bridgeZ - 4 * u], holes: [circle(11.6 * u, 0, 0, 30)], bevel: 0.9 * u });
    for (const d of [-1, 1]) b.box(9 * u, 25 * u, 11 * u, d < 0 ? M.gray : M.brass, { at: [d * half, 0, bridgeZ], bevel: 1.2 * u });
  }, undefined, bridge);

  const [here, there] = [{ x: 0, y: 0, a: 0 }, { x: 0, y: 0, a: 0 }];
  /** The chain has run on by `way`, and the bridge stands at `x`: turns all wheels to where that takes them. */
  function run(way: number, x: number): void {
    loop.at(way, here);
    const [x0, y1] = [here.x, here.y];
    let [px, py] = [x0, y1];
    for (let i = 0; i < count; i++) {
      if (i < count - 1) loop.at(way + (i + 1) * step, there);
      const [qx, qy] = i < count - 1 ? [there.x, there.y] : [x0, y1];
      links.pose(i, (px + qx) / 2, (py + qy) / 2, chainZ + (i % 2 ? 0 : 1.1 * u), 0, 0, Math.atan2(qy - py, qx - px));
      [px, py] = [qx, qy];
    }
    // (a seat stands where a roller meets the wheel, and every link is one tooth further)
    corners.forEach(([cx, cy], i) => wheels.pose(i, cx, cy, chainZ, 0, 0, starts[i]!.a + (((way - starts[i]!.s) / step) * TAU) / TEETH.corner));
    const tooth = TAU / TEETH.bridge;
    const low = corners[0][0] + way - starts[0]!.s - (R * Math.PI) / 2 - (x + grips[0].x);
    const high = corners[2][0] - way + starts[2]!.s + (R * Math.PI) / 2 - (x + grips[1].x);
    clutch.pose(0, grips[0].x, grips[0].y, 0, 0, 0, Math.PI / 2 - (low / step) * tooth);
    clutch.pose(1, grips[1].x, grips[1].y, 0, 0, 0, -Math.PI / 2 + (high / step) * tooth);
  }

  // ------------------------------------------------------------------ the rack
  // one bar for each passage found, and the last one for what the pointer is over
  const cells = Array.from({ length: NEAREST + 1 }, (_, i) =>
    small ? { x: (i % 2 ? 1 : -1) * (W / 4 + 1), y: -top + 52 - Math.floor(i / 2) * 21 } : { x: W / 2 - 84, y: i < NEAREST ? 110 - i * 57 : -top + 33 },
  );
  // (high enough for the corners of a bar that turns, and to the left of the middle, where it is seen in the middle)
  const cellZ = small ? 13.5 : 24.5;
  const cellW = small ? W / 2 - 10 : 130;
  const rack = new Flips(k, NEAREST + 1, small ? { w: cellW, h: 18, px: 11.5 } : { w: cellW, h: 23, px: 12 });
  // (beside the others on a phone, the last one is dark, so that nobody takes it for a sixth passage)
  if (small) rack.paint(NEAREST, HUE.graphite, 0.9);
  cells.forEach((c, i) => {
    rack.at(i, c.x, c.y, cellZ);
    for (const d of [-1, 1]) s.box(3, small ? 8 : 12, cellZ + 3, M.steel, { at: [c.x + d * (cellW / 2 + 2), c.y, (cellZ + 3) / 2], bevel: 0.6 });
  });
  // beside the large one, a slide under each bar shows the similarity, on a scale from 0 to 1
  const slide = { x: W / 2 - 142, w: 88, dy: -23 };
  if (!small) {
    plate(s, W / 2 - 77, field.y, 154, field.h);
    const x0 = W / 2 - 144;
    s.label('Nearest passages', 13.5, { at: [x0, field.y + field.h / 2 - 27, 8], ink: 'light' });
    s.label('by cosine similarity', 11.5, { at: [x0, field.y + field.h / 2 - 44, 8], ink: 'light', weight: 500 });
    s.label('Passages from', 11.5, { at: [x0, -top + 57, 8], ink: 'light', weight: 500 });
    for (const c of cells.slice(0, NEAREST)) {
      s.rod([slide.x - 5, c.y + slide.dy, 12], [slide.x + slide.w + 5, c.y + slide.dy, 12], 1.5, M.rod, { segs: 8 });
      for (const e of [-1, 1]) s.box(3, 7, 7, M.black, { at: [slide.x + slide.w / 2 + e * (slide.w / 2 + 6), c.y + slide.dy, 11.5], bevel: 0.6 });
      for (let q = 0; q <= 10; q++) s.sheet(0.8, q % 5 ? 2.4 : 4, { c: M.inks.light, r: 0.6, m: 0 }, { at: [slide.x + (slide.w * q) / 10, c.y + slide.dy - 9, 8.2] });
    }
  }
  const marks = small ? null : k.copies(NEAREST, (b) => void b.box(7, 13, 9, M.white, { bevel: 1 }));
  const values = small ? null : k.prints(NEAREST, 'light');
  const similarity = Array.from({ length: NEAREST }, () => new Spring(0));

  // ------------------------------------------------------------------ what a question moves
  const ball = k.part((b) => void b.ball(ballR, M.red, { segs: 22 }));
  const rods = k.copies(NEAREST, (b) => void b.cyl(2.2 * u, 1, M.red, { bevel: 0, segs: 9 }));
  /** how far each rod has come out, from 0 to 1 */
  const reach = Array.from({ length: NEAREST }, () => new Spring(0, 0, 50));
  const hang = new Spring(1, 1, 40);

  let which = 0;
  /** the question after this one */
  let then = 1;
  /** the slide on its way: from where, for how many seconds; and the seconds since it got there */
  const from = { x: questions[7]!.x, y: questions[7]!.y };
  const at = { x: from.x, y: from.y };
  let travel = 0;
  let clock = 0;
  /** the passage that each rod reaches for */
  const goal = questions[0]!.nearest.map((p) => p.i);
  /** the wave that runs out from the question: the seconds it is on its way, and whether it leaves the pins bright */
  let wave = Infinity;
  let bright = true;
  /** px that the chain has run */
  let chain = 0;
  /** the passage under the pointer and for how long, and the project whose passages stand out (or -1) */
  let over = -1;
  let hovered = 0;
  let chosen = -1;

  // ------------------------------------------------------------------ what they are, for whoever points at them
  const five = small ? { x: 0, y: cells[2]!.y, z: cellZ + 9, w: W - 6, h: 62 } : { x: W / 2 - 77, y: -4, z: 26, w: 146, h: 296 };
  const last = small ? { ...cells[NEAREST]!, z: cellZ + 9, w: cellW, h: 20 } : { x: W / 2 - 77, y: cells[NEAREST]!.y, z: 34, w: 146, h: 30 };
  k.tell({ x: 0, y: barY, z: barZ + barH / 2, w: barW, h: barH - 4, name: 'The question', plain: 'What somebody asks. It is turned into numbers, and so gets a place on the map.', exact: `Latent semantic analysis: TF-IDF and SVD, ${data.dims} dimensions, length 1` });
  k.tell({ x: field.x, y: rail.low + 8 * u, z: chainZ, w: field.w - 20, h: 36 * u, name: 'Chain', plain: 'It runs all the time. The bridge holds on to its lower or its upper side and rides along.', exact: `Roller chain: ${count} links, wheels with ${TEETH.corner} and ${TEETH.bridge} teeth` });
  k.tell({ ...five, name: 'Five nearest', plain: 'The passages most similar to the question. The model gets these to read.', exact: 'Top 5 by cosine similarity, 1 is the same direction' });
  k.tell({ ...last, name: 'Where from', plain: 'Every passage comes from the description of one of the projects on this page.', exact: `${n} passages from ${names.length} READMEs` });
  const about = k.tell({ x: 0, y: 0, z: bridgeZ, w: 44 * u, h: 44 * u, name: 'Its place', plain: 'The question stands here, among the passages most similar to it.', exact: `${data.dims} dimensions, laid out in 3 with t-SNE` });

  function ask(i: number): void {
    which = i % questions.length;
    then = which + 1;
    const q = questions[which]!;
    asked.show(0, q.text);
    [from.x, from.y] = [at.x, at.y];
    // both arrive together, and neither is faster than what drives it
    travel = Math.max(lasting(Math.abs(q.x - at.x), SPEED.chain * u, SPEED.soft), lasting(Math.abs(q.y - at.y), SPEED.ring * u, SPEED.soft));
    clock = -travel;
  }
  /** A wave sets off from the question. It leaves the pins bright, or as dark as they are unlike the question. */
  function send(light: boolean): void {
    const q = questions[which]!;
    for (let p = 0; p < n && !light; p++) {
      away[p] = Math.hypot(x[p]! - q.x, y[p]! - q.y) / (small ? 200 : 290);
      shade[p] = Math.min(0, Number(q.tenths[p]) / 5 - 1);
    }
    [wave, bright] = [0, light];
  }

  /**
   * The passage whose head is seen under the pointer, from where the eye is. One that rises under
   * the pointer moves aside a little, so this goes by the height it had before.
   */
  function look(f: Frame): number {
    if (!f.pointer.over) return -1;
    let best = -1;
    let least = (r * 2) ** 2;
    for (let i = 0; i < n; i++) {
      const p = seenAt(x[i]!, y[i]!, raised[i]! || rest[i]!, f.eye);
      const d = (p.x - f.pointer.x) ** 2 + (p.y - f.pointer.y) ** 2;
      if (d >= least) continue;
      least = d;
      best = i;
    }
    return best;
  }

  /** Everything as it is `clock` seconds after the slide got to its place. */
  function show(f: Frame, all: boolean): void {
    const { dt } = f;
    const step = (v: Spring, to: number): number => {
      v.to = to;
      return all || v.still ? v.set(to).x : v.step(dt);
    };
    const q = questions[which]!;

    // the chain carries the bridge there, and the screw in it the ring
    const way = all || clock >= 0 ? 1 : glide(clock + travel, travel, SPEED.soft);
    at.x = mix(from.x, q.x, way);
    at.y = mix(from.y, q.y, way);
    bridge.position.x = at.x;
    run(chain, at.x);
    screwY.rotation.y = screwTurn(at.y - y0, lead);
    ring.position.y = at.y;
    const z = ballZ + step(hang, clock > -0.3 && clock < DONE + 0.3 ? 0 : 1) * 9 * u;
    ball.position.set(at.x, at.y, z);
    about.x = at.x;
    about.y = at.y;

    // (a rod that is in goes to one of the new passages next)
    q.nearest.forEach((p, j) => {
      if (!all && (clock < 0 || reach[j]!.x > 0.02)) return;
      raised[goal[j]!] = 0;
      goal[j] = p.i;
    });
    q.nearest.forEach((p, j) => {
      const start = REACH + j * EACH;
      const wanted = clock > start && clock < DONE + j * 0.08;
      const i = goal[j]!;
      const out = step(reach[j]!, wanted ? 1 : 0);
      // the pin rises before the rod reaches for it, and stays up until the rod has let go
      const held = clock >= DONE || clock < 0 ? out > 0.5 : clock > start - 0.35;
      raised[i] = held ? found : 0;
      const pinZ = (all && held ? found : lift[i]!.x) + r * 0.3;
      const [tx, ty] = [mix(at.x, x[i]!, out), mix(at.y, y[i]!, out)];
      // (as long as its end is inside the ball there is nothing to see)
      if (Math.hypot(tx - at.x, ty - at.y) < ballR * 0.7) rods.at(j, 0, 0, -900);
      else rods.aim(j, at.x, at.y, z, tx, ty, mix(z, pinZ, out));

      // what was found can still be read while the bridge sets off with the next question
      const shown = wanted && out > 0.97;
      const told = shown || (rack.text(j) !== '' && (clock >= 0 || clock + travel < 0.5 + j * 0.24));
      rack.show(j, shown ? names[repo[i]!]! : told ? rack.text(j) : '');
      const v = clamp(step(similarity[j]!, shown ? p.similarity : told ? similarity[j]!.to : 0));
      const row = cells[j]!.y + slide.dy;
      marks?.at(j, slide.x + v * slide.w, row, 13.4).tint(j, HUE.red, ramp(0, 0.1, v));
      if (v < 0.02) values?.at(j, 0, 0, -900, 0);
      else values?.print(j, k.print(v.toFixed(2), 12.5), 12.5, W / 2 - 25, row, 8.3);
    });

    // (a pointer that only passes over the field does not disturb it)
    const was = over;
    over = look(f);
    hovered = over === was ? hovered + dt : 0;
    if (hovered > 0.15) chosen = over < 0 ? -1 : repo[over]!;
    rack.show(NEAREST, chosen < 0 ? everything : names[chosen]!);
    for (let i = 0; i < n; i++) {
      const kin = repo[i] === chosen;
      const pin = lift[i]!;
      pin.to = raised[i]! || rest[i]! + (i === over || kin ? r * 0.9 : 0);
      if (all) pins.lift(i, pin.set(pin.to).x);
      else if (!pin.still) pins.lift(i, pin.step(dt));

      const compared = wave < away[i]! ? tone[i]! : bright ? 0 : shade[i]!;
      const to = raised[i] ? 1 : chosen >= 0 ? (kin || i === over ? 0 : -1) : compared;
      if (tone[i] === to) continue;
      const v = all || Math.abs(to - tone[i]!) < 0.02 ? to : ease(tone[i]!, to, 5, dt);
      tone[i] = v;
      pins.tint(i, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.72);
    }
    asked.step(dt, all);
    rack.step(dt, all);

    k.say(clock < 0 || clock >= DONE ? 'The next question is carried to its place among the passages.' : 'The five nearest passages go to the model together with the question.');
  }

  ask(0);
  asked.step(0, true);
  rack.show(NEAREST, everything).step(0, true);
  let settled = false;
  let pace = 1;
  let hurry = false;
  return {
    update(f) {
      if (f.calm) {
        // a question with all of its rods out, and after a click the next one
        if (settled) return false;
        settled = true;
        clock = CLEAR - 0.1;
        send(false);
        wave = Infinity;
        show(f, true);
        return false;
      }
      settled = false;
      // (a click while the slide is on its way hurries it a little, and the chain with it)
      pace = ease(pace, hurry && clock < 0 ? 1.3 : 1, 1.8, f.dt);
      const before = clock;
      clock += f.dt * pace;
      chain += SPEED.chain * u * f.dt * pace;
      wave += f.dt;
      if (before < 0 && clock >= 0) send(false);
      if (clock >= CLEAR && !bright) send(true);
      if (clock > NEXT) ask(then);
      show(f, false);
      return true;
    },
    press(px, py) {
      // on to the next question, or to the one that belongs nearest to where the map was clicked
      if (Math.abs(px - field.x) < field.w / 2 && Math.abs(py - field.y) < field.h / 2) {
        let least = Infinity;
        questions.forEach((q, i) => {
          const d = Math.hypot(q.x - px, q.y - py);
          if (i === which || d >= least) return;
          least = d;
          then = i;
        });
      }
      // (the rods that are out go back first)
      if (settled) ask(then);
      else if (clock >= 0) clock = Math.max(clock, DONE);
      hurry = clock < 0;
      settled = false;
    },
  };
}

export default { ...SIZE.m, reach: [308, 35], pace: PACE, begin: 0.7, build } satisfies RigModule;
