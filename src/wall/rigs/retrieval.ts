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
 * What drives what: the motor at the lower left turns the long screw under the field, and the bridge
 * moves along it. The motor on the bridge turns the screw in the bridge, and the ring with the ball
 * moves along that. Both run off a brass nut, one lead for each turn.
 *
 * Similarity is measured in all 64 dimensions of the embedding, not in the three that can be
 * shown. This is why a pin far away can stay bright, and why a rod sometimes crosses half the
 * plate. The places and the similarities are computed by scripts/embed.py and stored in
 * src/generated/embedding.json.
 */
import data from '../../generated/embedding.json';
import { type Builder, circle, rrect, type V2, type V3 } from '../build';
import { LYING, motor, pillow } from '../machine';
import { screwTurn, TAU } from '../mechanics';
import { SIZE, Spring, clamp, ease, eyeDistance, glide, lasting, mix, ramp, seenAt, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/**
 * What one question does, in seconds from the moment its ball stands over its place: the ball comes
 * down, the wave runs out from it, and the rods set off, one every EACH seconds.
 */
const COMPARE = 0.5;
const REACH = 2.4;
const EACH = 0.7;
/** the answer stands for a while, then the rods go back and the ball lifts */
const NEAREST = data.questions[0]!.nearest.length;
const DONE = REACH + NEAREST * EACH + 4;
const NEXT = DONE + 1.3;
/** the slide: px a second once it is under way, and the seconds it takes to get there */
const SLIDE = { speed: 190, soft: 0.8 };
/** a pin has gone dark this long after the wave got to it */
const CREST = 0.3;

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
  const inside = { w: field.w - 34 * u, h: field.h - 84 * u };
  const midY = field.y + 6 * u;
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

  // (nobody sees the underside of a head)
  const head: V2[] = Array.from({ length: 4 }, (_, i) => {
    const a = ((6 + 28 * i) * Math.PI) / 180;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
  const pins = k.copies(n, (b) => {
    b.lathe(head, M.white, { segs: 8 });
    // (the stem goes on through the plate, so that the pin can be raised)
    b.lathe([[1.2 * u, -found], [1.2 * u, r * 0.2]], { ...M.rod, p: 0 }, { segs: 4 });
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
  const asked = new Flips(k, 1, { w: barW, h: barH - 6, px: small ? 14 : 18, weight: 600 });
  asked.at(0, 0, barY, barZ);
  s.rod([-W / 2 + 4, barY, barZ], [W / 2 - 4, barY, barZ], 3.6 * u, M.rod);
  for (const d of [-1, 1]) {
    s.box(9 * u, barH * 0.7, barZ + 7 * u, M.black, { at: [d * (W / 2 - 5 * u), barY, (barZ + 7 * u) / 2], bevel: 1.2 * u });
    s.screw(d * (W / 2 - 5 * u), barY, barZ + 7 * u, 2.8 * u, M.steel);
  }

  // ------------------------------------------------------------------ the cross slide: what stands still
  const [left, right] = [field.x - field.w / 2, field.x + field.w / 2];
  const rail = { top: field.y + field.h / 2 - 17 * u, low: field.y - field.h / 2 + 14 * u, screw: field.y - field.h / 2 + 34 * u, z: bridgeZ - 18 * u };
  /** px that a nut moves with each turn of its screw, which has three threads side by side */
  const lead = 48 * u;
  const threads = (long: number, rot: V3) => (b: Builder) =>
    void b.in({ rot }, (q) => {
      q.cyl(3.2 * u, long, M.black, { segs: 9, bevel: 0 });
      for (let i = 0; i < 3; i++) q.helix(3.3 * u, 1.5 * u, long, long / lead, M.chrome, { phase: (i / 3) * TAU, step: 9, radial: 4 });
    });
  for (const y0 of [rail.top, rail.low]) {
    s.rod([left + 4 * u, y0, rail.z], [right - 4 * u, y0, rail.z], 3.4 * u, M.rod, { segs: 14 });
    for (const d of [left + 12 * u, right - 12 * u]) {
      s.box(12 * u, 17 * u, rail.z + 6 * u - deck, M.black, { at: [d, y0, (rail.z + 6 * u + deck) / 2], bevel: 1.2 * u });
      s.screw(d, y0, rail.z + 6 * u, 3 * u, M.steel);
    }
  }
  const across = { from: left + 60 * u, to: right - 14 * u };
  motor(s, 24 * u, 40 * u, { at: [across.from - 10 * u, rail.screw, rail.z - 12 * u], shaft: 12 * u });
  for (const d of [across.from + 6 * u, across.to - 4 * u]) pillow(s, d, rail.screw, deck, 3.7 * u, rail.z - deck, { deep: 9 * u });
  const long = across.to - across.from;
  const screwX = k.part(threads(long, LYING), { at: [across.from, rail.screw, rail.z] });

  // ------------------------------------------------------------------ the bridge, and the ring on it
  /** half the distance between its rod and its screw */
  const half = 17 * u;
  const y0 = rail.low;
  const reachY = rail.top - rail.low;
  const bridge = k.part((b) => {
    b.slab(52 * u, 24 * u, 15 * u, M.gray, { at: [0, rail.top, bridgeZ - 10 * u], r: 2.4 * u, bevel: 1.1 * u });
    b.slab(52 * u, 40 * u, 15 * u, M.gray, { at: [0, (rail.low + rail.screw) / 2, bridgeZ - 10 * u], r: 2.4 * u, bevel: 1.1 * u });
    // the feet that ride on the two rods, and the nut on the screw
    for (const y1 of [rail.top, rail.low]) b.box(38 * u, 14 * u, 16 * u, M.black, { at: [0, y1, rail.z], bevel: u });
    b.prism(circle(9 * u, 0, 0, 6), 26 * u, M.brass, { at: [-13 * u, rail.screw, rail.z], rot: LYING, bevel: u, back: true });
    b.rod([-half, y0 + 8 * u, bridgeZ], [-half, rail.top, bridgeZ], 2.8 * u, M.rod, { segs: 12 });
    for (const d of [-1, 1]) for (const e of [-1, 1]) {
      b.screw(d * 20 * u, rail.top + e * 7 * u, bridgeZ + 5 * u, 2.4 * u, M.black);
      if (d < 0) b.screw(d * 20 * u, (rail.low + rail.screw) / 2 + e * 14 * u, bridgeZ + 5 * u, 2.4 * u, M.black);
    }
    // the motor that stands on it, over the bevel gears for the screw
    b.cyl(12 * u, 20 * u, M.black, { at: [half - 3 * u, rail.low + 9 * u, bridgeZ + 5 * u], segs: 26, bevel: 1.2 * u });
    b.lathe([[9 * u, 0], [9 * u, 2 * u], [3 * u, 2 * u], [0, 1.4 * u]], M.turned, { at: [half - 3 * u, rail.low + 9 * u, bridgeZ + 25 * u], segs: 22 });
  });
  const upLong = reachY - 24 * u;
  const screwY = k.part(threads(upLong, [-Math.PI / 2, 0, 0]), { at: [half, y0 + 20 * u, bridgeZ] }, bridge);
  const ring = k.part((b) => {
    b.prism(circle(14.4 * u, 0, 0, 36), 9 * u, M.steel, { at: [0, 0, bridgeZ - 4 * u], holes: [circle(11.6 * u, 0, 0, 30)], bevel: 0.9 * u });
    for (const d of [-1, 1]) b.box(9 * u, 25 * u, 11 * u, d < 0 ? M.gray : M.brass, { at: [d * half, 0, bridgeZ], bevel: 1.2 * u });
  }, undefined, bridge);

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
  const from = { x: questions[0]!.x, y: questions[0]!.y };
  const at = { x: from.x, y: from.y };
  let travel = 0;
  let clock = 0;
  /** the passage under the pointer and for how long, and the project whose passages stand out (or -1) */
  let over = -1;
  let hovered = 0;
  let chosen = -1;

  // ------------------------------------------------------------------ what they are, for whoever points at them
  const five = small ? { x: 0, y: cells[2]!.y, z: cellZ + 9, w: W - 6, h: 62 } : { x: W / 2 - 77, y: -4, z: 26, w: 146, h: 296 };
  const last = small ? { ...cells[NEAREST]!, z: cellZ + 9, w: cellW, h: 20 } : { x: W / 2 - 77, y: cells[NEAREST]!.y, z: 34, w: 146, h: 30 };
  k.tell({ x: 0, y: barY, z: barZ + barH / 2, w: barW, h: barH - 4, name: 'The question', plain: 'What somebody asks. It is turned into numbers, and so gets a place on the map.', exact: `Latent semantic analysis: TF-IDF and SVD, ${data.dims} dimensions, length 1` });
  k.tell({ x: field.x, y: rail.screw - 8 * u, z: rail.z, w: field.w - 20, h: 34 * u, name: 'Long screw', plain: 'It turns, and the bridge moves left or right to where the question belongs.', exact: 'Lead screw with three starts: one lead for each turn' });
  k.tell({ ...five, name: 'Five nearest', plain: 'The passages most similar to the question. The model gets these to read.', exact: 'Top 5 by cosine similarity, 1 is the same direction' });
  k.tell({ ...last, name: 'Where from', plain: 'Every passage comes from the description of one of the projects on this page.', exact: `${n} passages from ${names.length} READMEs` });
  const about = k.tell({ x: 0, y: 0, z: bridgeZ, w: 44 * u, h: 44 * u, name: 'Its place', plain: 'The question stands here, among the passages most similar to it.', exact: `${data.dims} dimensions, laid out in 3 with t-SNE` });

  function ask(i: number): void {
    for (const f of questions[which]!.nearest) raised[f.i] = 0;
    which = i % questions.length;
    then = which + 1;
    const q = questions[which]!;
    asked.show(0, q.text);
    [from.x, from.y] = [at.x, at.y];
    travel = lasting(Math.hypot(q.x - at.x, q.y - at.y), SLIDE.speed * u, SLIDE.soft);
    clock = -travel;
    for (let p = 0; p < n; p++) {
      away[p] = Math.hypot(x[p]! - q.x, y[p]! - q.y) / (small ? 200 : 290);
      shade[p] = Math.min(0, Number(q.tenths[p]) / 5 - 1);
    }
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
    const asking = clock >= 0 && clock < DONE;

    // the two screws carry the bridge and the ring there; both arrive together
    const way = all || clock >= 0 ? 1 : glide(clock + travel, travel, SLIDE.soft);
    at.x = mix(from.x, q.x, way);
    at.y = mix(from.y, q.y, way);
    bridge.position.x = at.x;
    screwX.rotation.x = screwTurn(at.x - across.from, lead);
    screwY.rotation.y = screwTurn(at.y - y0, lead);
    ring.position.y = at.y;
    const z = ballZ + step(hang, clock > -0.15 && clock < DONE + 0.7 ? 0 : 1) * 9 * u;
    ball.position.set(at.x, at.y, z);
    about.x = at.x;
    about.y = at.y;

    q.nearest.forEach((p, j) => {
      const start = REACH + j * EACH;
      const wanted = clock > start && clock < DONE + j * 0.08;
      const out = step(reach[j]!, wanted ? 1 : 0);
      // the pin rises before the rod reaches for it, and stays up until the rod has let go
      const held = asking ? clock > start - 0.35 : raised[p.i]! > 0 && out > 0.5;
      raised[p.i] = held ? found : 0;
      const pinZ = (all && held ? found : lift[p.i]!.x) + r * 0.3;
      const [tx, ty] = [mix(at.x, x[p.i]!, out), mix(at.y, y[p.i]!, out)];
      // (as long as its end is inside the ball there is nothing to see)
      if (Math.hypot(tx - at.x, ty - at.y) < ballR * 0.7) rods.at(j, 0, 0, -900);
      else rods.aim(j, at.x, at.y, z, tx, ty, mix(z, pinZ, out));

      const shown = wanted && out > 0.97;
      rack.show(j, shown ? names[repo[p.i]!]! : '');
      const v = clamp(step(similarity[j]!, shown ? p.similarity : 0));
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

      // it goes dark when the wave has got to it, and bright again from the question outward
      const compared = asking ? (clock - COMPARE - away[i]! > CREST ? shade[i]! : 0) : clock < 0 ? 0 : clock - DONE > away[i]! / 2 ? 0 : tone[i]!;
      const to = raised[i] ? 1 : chosen >= 0 ? (kin || i === over ? 0 : -1) : compared;
      if (tone[i] === to) continue;
      const v = all || Math.abs(to - tone[i]!) < 0.02 ? to : ease(tone[i]!, to, 5, dt);
      tone[i] = v;
      pins.tint(i, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.72);
    }
    asked.step(dt, all);
    rack.step(dt, all);

    k.say(
      clock < 0 || clock >= DONE ? 'The next question is carried to its place among the passages.'
      : clock < REACH ? 'It is compared with every passage, and the unrelated ones go dark.'
      : clock < REACH + 3 ? 'The nearest ones are picked out, the best match first.'
      : 'These five passages go to the model together with the question.',
    );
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
        clock = DONE - 0.1;
        show(f, true);
        return false;
      }
      settled = false;
      // (a click while the slide is on its way hurries it a little)
      pace = ease(pace, hurry && clock < 0 ? 1.5 : 1, 1.8, f.dt);
      clock += f.dt * pace;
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

export default { ...SIZE.m, reach: [308, 35], build } satisfies RigModule;
