/**
 * Retrieval: a question among the passages it is compared with.
 *
 * Every white ball is a passage from the project READMEs, at the place its embedding gives it:
 * two of the three dimensions lie in the plate, and the third is the height of the pin. The
 * question on the bar has a place among them too. Its red ball comes up there, and a wave runs out
 * from it as it is compared with every passage: the less similar a passage is, the darker its ball
 * goes. The five nearest rise out of the field, one after another, the nearest first. Red rods join
 * them to the question, and the rack beside the plate shows which project each comes from and how
 * similar it is. When the pointer rests on a ball, only the passages of its project stay white, and
 * the rack names it.
 *
 * Similarity is measured in all 64 dimensions of the embedding, not in the three that can be
 * shown. This is why a ball far away can stay bright, and why a rod sometimes crosses half the
 * plate. The places and the similarities are computed by scripts/embed.py and stored in
 * src/generated/embedding.json.
 */
import data from '../../generated/embedding.json';
import { circle, rrect } from '../build';
import { SIZE, Spring, clamp, ease, ramp, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

/** what one question does, in seconds from the moment it is asked */
const SINK = 0.7;
const RISE = 1;
const COMPARE = 1.7;
const REACH = 2.9;
/** from one rod to the next, and how long one takes to get there */
const EACH = 0.55;
const GROW = 0.4;
/** the answer stands for four seconds, and then it is cleared away */
const NEAREST = data.questions[0]!.nearest.length;
const DONE = REACH + NEAREST * EACH + 4;
const NEXT = DONE + 1;

/** a hole or a groove, seen from above */
const DARK = { c: HUE.ink, r: 0.8, m: 0 };

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const W = k.w;
  const top = k.h / 2;

  // ------------------------------------------------------------------ where things go
  const gap = small ? 6 : 12;
  const barH = small ? 30 : 38;
  const barY = top - barH / 2;
  const field = small ? { w: W, h: 216, x: 0, y: top - barH - gap - 108 } : { w: 456, h: k.h - barH - gap, x: -W / 2 + 228, y: -(barH + gap) / 2 };
  const deck = small ? 6 : 8;
  /** the radius of a ball, and the heights the pins stand at */
  const r = small ? 3.3 : 5.5;
  const low = deck + (small ? 8 : 13);
  const high = deck + (small ? 38 : 78);
  /** the passages that were found stand clear of all others, and the question over them */
  const found = high + r * 3;
  const askZ = found + (small ? 14 : 30);
  const askR = small ? 6 : 10.5;
  const deep = askZ + 30;

  // The eye is in front of the middle of the window, so that a tall pin beside it is seen shifted
  // outward. The pins stand a little closer to that point, which makes them fill the plate as seen.
  const far = Math.max(Math.max(window.innerHeight, 640) * 1.35, 900) / k.scale;
  const middle = (k.right - k.left) / 2;
  const lean = (low + high) / 2 / (far - (low + high) / 2);
  const inside = { w: field.w - (small ? 20 : 28), h: field.h - (small ? 20 : 30) };
  const placeX = (v: number) => (field.x + (v / 1000 - 0.5) * inside.w + middle * lean) / (1 + lean);
  const placeY = (v: number) => (field.y + (v / 1000 - 0.5) * inside.h) / (1 + lean);
  const placeZ = (v: number) => low + (v / 1000) * (high - low);

  // ------------------------------------------------------------------ the passages
  const n = data.passages.length / 3;
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  /** the height its embedding gives it, the height it is raised to when found (or 0), and now */
  const rest = new Float32Array(n);
  const raised = new Float32Array(n);
  const z = new Float32Array(n);
  /** the color of its ball: from 1, red, over 0, white, to -1, dark */
  const tone = new Float32Array(n);
  /** how dark the question leaves it: white if the similarity is 0.5 or more, dark if it is 0 */
  const shade = new Float32Array(n);
  /** how far it is from the question */
  const away = new Float32Array(n);
  const names = data.repos.map(([name]) => name as string);
  const everything = `${names.length} READMEs`;
  const repo = data.repos.flatMap(([, count], i) => Array.from({ length: count as number }, () => i));

  const pins = k.copies(n, (b) => {
    b.ball(r, M.white, { segs: 9 });
    // (the stem goes on through the plate, so that the pin can be raised)
    b.lathe([[small ? 0.7 : 1.1, -deep], [small ? 0.7 : 1.1, 0]], { ...M.rod, p: 0 }, { segs: 5 });
  });
  for (let i = 0; i < n; i++) {
    x[i] = placeX(data.passages[i * 3]!);
    y[i] = placeY(data.passages[i * 3 + 1]!);
    rest[i] = z[i] = placeZ(data.passages[i * 3 + 2]!);
    pins.at(i, x[i]!, y[i]!, z[i]!);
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
  plate(s, field.x, field.y, field.w, field.h, { t: deck, screws: false, holes: questions.map((q) => circle(askR + 1.5, q.x - field.x, q.y - field.y, 24)) });
  s.prism(rrect(field.w, field.h, 5), deck + (small ? 5 : 9), M.graphite, { at: [field.x, field.y, 0], bevel: 1, holes: [rrect(field.w - rim * 2, field.h - rim * 2, 3)] });
  for (const q of questions) s.cyl(askR + 2, 0.6, DARK, { at: [q.x, q.y, 0], bevel: 0, segs: 24 });

  // the question is printed on the bar, and its ball waits in the cup beside it
  const cup = barH / 2;
  const cupX = -W / 2 + cup;
  const cupZ = small ? 11 : 18;
  s.lathe([[cup, 0], [cup, cupZ], [askR + 1.6, cupZ], [askR + 1, 0.6]], M.turned, { at: [cupX, barY, 0], bevel: 1 });
  s.cyl(askR + 1.6, 0.6, DARK, { at: [cupX, barY, 0], bevel: 0, segs: 24 });
  const barW = W - cup * 2 - (small ? 22 : 32);
  const barX = W / 2 - barW / 2 - (small ? 7 : 10);
  const barZ = barH * 0.7;
  const asked = new Flips(k, 1, { w: barW, h: barH - 6, px: small ? 13.5 : 17, weight: 500, time: 0.5 });
  asked.at(0, barX, barY, barZ);
  s.rod([barX - barW / 2 - 6, barY, barZ], [barX + barW / 2 + 6, barY, barZ], small ? 2.6 : 3.6, M.rod);
  for (const d of [-1, 1]) s.box(small ? 4 : 5, barH * 0.5, barZ + 5, M.steel, { at: [barX + d * (barW / 2 + (small ? 4 : 5)), barY, (barZ + 5) / 2], bevel: 1 });

  // ------------------------------------------------------------------ the rack
  // one bar for each passage found, and the last one for what the pointer is over
  const cells = Array.from({ length: NEAREST + 1 }, (_, i) =>
    small ? { x: (i % 2 ? 1 : -1) * (W / 4 + 1), y: -top + 52 - Math.floor(i / 2) * 21 } : { x: W / 2 - 77, y: i < NEAREST ? 110 - i * 57 : -top + 25 },
  );
  const cellZ = small ? 11 : 22;
  const cellW = small ? W / 2 - 10 : 134;
  const rack = new Flips(k, NEAREST + 1, small ? { w: cellW, h: 18, px: 11.5, time: 0.35 } : { w: cellW, h: 25, px: 12, time: 0.35 });
  cells.forEach((c, i) => {
    rack.at(i, c.x, c.y, cellZ);
    for (const d of [-1, 1]) s.box(3, small ? 8 : 12, cellZ + 3, M.steel, { at: [c.x + d * (cellW / 2 + 2), c.y, (cellZ + 3) / 2], bevel: 0.6 });
  });
  // beside the large one, a slide under each bar shows the similarity, on a scale from 0 to 1
  const slide = { x: W / 2 - 142, w: 88, dy: -23 };
  if (!small) {
    plate(s, W / 2 - 77, field.y, 154, field.h);
    const left = W / 2 - 144;
    s.label('Nearest passages', 13.5, { at: [left, field.y + field.h / 2 - 27, 8], ink: 'light' });
    s.label('by cosine similarity', 11.5, { at: [left, field.y + field.h / 2 - 44, 8], ink: 'light', weight: 500 });
    s.label('Passages from', 11.5, { at: [left, -top + 48, 8], ink: 'light', weight: 500 });
    for (const c of cells.slice(0, NEAREST)) {
      s.box(slide.w + 8, 3, 1.2, DARK, { at: [slide.x + slide.w / 2, c.y + slide.dy, 8.3], bevel: 0.3 });
      for (let q = 0; q <= 4; q++) s.box(0.8, 3.5, 0.5, M.rod, { at: [slide.x + (slide.w * q) / 4, c.y + slide.dy - 7, 8.2], bevel: 0 });
    }
  }
  const marks = small ? null : k.copies(NEAREST, (b) => void b.box(7, 13, 9, M.white, { bevel: 1 }));
  const values = small ? null : k.prints(NEAREST, 'light');
  const similarity = Array.from({ length: NEAREST }, () => new Spring(0, 0, 120, 0.85));

  // ------------------------------------------------------------------ what a question moves
  const waiting = k.part((b) => void b.ball(askR, M.red, { segs: 20 }), { at: [cupX, barY, 0] });
  const ball = k.part((b) => {
    b.ball(askR, M.red, { segs: 20 });
    // (black: a polished stem would mirror the red of the ball and look like a sixth rod)
    b.cyl(small ? 1.8 : 3, deep, M.black, { at: [0, 0, -deep], segs: 12 });
  });
  const rods = k.copies(NEAREST, (b) => void b.cyl(small ? 1.5 : 2.4, 1, M.red, { bevel: 0, segs: 9 }));
  /** how far each rod has come out, from 0 to 1 */
  const reach = new Float32Array(NEAREST);
  const under = -askR * 2;
  const askLift = new Spring(under, under, 70, 0.8);
  const waitZ = cupZ + 2;
  const waitLift = new Spring(waitZ, waitZ, 90, 0.85);

  let which = 0;
  let clock = 0;
  /** the passage under the pointer and for how long, and the project whose passages stand out (or -1) */
  let over = -1;
  let hovered = 0;
  let chosen = -1;

  function ask(i: number): void {
    for (const f of questions[which]!.nearest) raised[f.i] = 0;
    which = i % questions.length;
    clock = 0;
    const q = questions[which]!;
    asked.show(0, q.text);
    askLift.set(under);
    ball.position.set(q.x, q.y, under);
    for (let p = 0; p < n; p++) {
      away[p] = Math.hypot(x[p]! - q.x, y[p]! - q.y);
      shade[p] = Math.min(0, Number(q.tenths[p]) / 5 - 1);
    }
  }

  /**
   * The passage whose ball is seen under the pointer, from where the eye is. A ball that rises under
   * the pointer moves aside a little, so this goes by the height it had before.
   */
  function look(f: Frame): number {
    if (!f.pointer.over) return -1;
    const middleY = (window.innerHeight / k.scale + k.h) * (0.5 - f.seen);
    // (the eye follows the pointer a little: see Wall in ../page.ts)
    const eyeX = middle + (f.pointer.x - middle) * 0.16;
    const eyeY = middleY + (f.pointer.y - middleY) * 0.16;
    let best = -1;
    let least = (r * 2) ** 2;
    for (let i = 0; i < n; i++) {
      const height = raised[i]! || rest[i]!;
      const out = height / (far - height);
      const d = (x[i]! + (x[i]! - eyeX) * out - f.pointer.x) ** 2 + (y[i]! + (y[i]! - eyeY) * out - f.pointer.y) ** 2;
      if (d >= least) continue;
      least = d;
      best = i;
    }
    return best;
  }

  /** Everything as it is `clock` seconds after the question was asked. */
  function show(f: Frame, all: boolean): void {
    const { dt } = f;
    const step = (v: Spring, to: number) => ((v.to = to), all ? v.set(to).x : v.step(dt));
    const q = questions[which]!;
    // (a click can end an answer at any moment, so all that is out goes back from where it is)
    const asking = clock < DONE;
    const gone = asking ? clock > SINK : waitLift.to !== waitZ && clock < DONE + 0.7;
    const up = asking ? clock > RISE : askLift.to === askZ && clock < DONE + 0.4;
    waiting.position.z = step(waitLift, gone ? -askR - 4 : waitZ);
    ball.position.z = step(askLift, up ? askZ : under);

    q.nearest.forEach((p, j) => {
      const from = REACH + j * EACH;
      const wanted = asking && clock > from;
      reach[j] = all ? Number(wanted) : clamp(reach[j]! + (wanted ? dt : -dt) / GROW);
      // the pin rises before the rod reaches for it, and stays up until the rod has let go
      const held = asking ? clock > from - 0.45 : raised[p.i]! > 0 && reach[j]! > 0;
      raised[p.i] = held ? found + p.similarity * r * 2 : 0;
      const out = ramp(0, 1, reach[j]!);
      if (out < 0.01) rods.at(j, 0, 0, -900, 0);
      else rods.aim(j, q.x, q.y, ball.position.z, q.x + (x[p.i]! - q.x) * out, q.y + (y[p.i]! - q.y) * out, ball.position.z + (z[p.i]! - ball.position.z) * out);

      const shown = reach[j] === 1;
      rack.show(j, shown ? names[repo[p.i]!]! : '', shown ? 0 : j * 0.05);
      const v = clamp(step(similarity[j]!, shown ? p.similarity : 0));
      const at = cells[j]!.y + slide.dy;
      marks?.at(j, slide.x + v * slide.w, at, 13.4).tint(j, HUE.red, ramp(0, 0.1, v));
      if (v < 0.02) values?.at(j, 0, 0, -900, 0);
      else values?.print(j, k.print(v.toFixed(2), 12.5), 12.5, W / 2 - 25, at, 8.3);
    });

    // (a pointer that only passes over the field does not disturb it)
    const was = over;
    over = look(f);
    hovered = over === was ? hovered + dt : 0;
    if (hovered > 0.15) chosen = over < 0 ? -1 : repo[over]!;
    rack.show(NEAREST, chosen < 0 ? everything : names[chosen]!);
    const front = (clock - COMPARE) * (small ? 330 : 460);
    const wave = small ? 60 : 100;
    for (let i = 0; i < n; i++) {
      const kin = repo[i] === chosen;
      const behind = (front - away[i]!) / wave;
      const bump = behind > 0 && behind < 1 ? Math.sin(behind * Math.PI) * r * 6 : 0;
      const want = raised[i]! || rest[i]! + bump + (i === over ? r * 3.2 : kin ? r * 1.2 : 0);
      if (z[i] !== want) {
        z[i] = all || Math.abs(want - z[i]!) < 0.02 ? want : ease(z[i]!, want, 11, dt);
        pins.lift(i, z[i]!);
      }

      const to = raised[i] ? 1 : chosen >= 0 ? (kin || i === over ? 0 : -1) : asking && behind > 0 ? shade[i]! : 0;
      if (tone[i] === to) continue;
      const v = all || Math.abs(to - tone[i]!) < 0.02 ? to : ease(tone[i]!, to, 10, dt);
      tone[i] = v;
      pins.tint(i, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.7);
    }
    asked.step(dt, all);
    rack.step(dt, all);
  }

  ask(0);
  asked.step(0, true);
  rack.show(NEAREST, everything).step(0, true);
  let settled = false;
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
      clock += f.dt;
      if (clock > NEXT) ask(which + 1);
      show(f, false);
      return true;
    },
    press() {
      // on to the next question, after what is out has gone back
      if (settled || clock < SINK) ask(which + 1);
      else clock = Math.max(clock, DONE);
      settled = false;
    },
  };
}

export default { ...SIZE.m, build } satisfies RigModule;
