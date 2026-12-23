/**
 * The passages: everything the search field above has to read, as a wall of tiles.
 *
 * Each tile is one passage. They stand in the order of the corpus, column by column, so that the
 * tiles of one README lie together; every other README has gray ones. While nothing is asked, a
 * tile is as tall as its passage is long. When someone types, a tile rises with the BM25 score of
 * its passage for what stands in the field so far, and the tiles without a match go dark. When
 * the question is asked, the passages quoted on the page turn red and stand highest. The reading
 * head travels on its bridge to the best match, and the bars in the frame name the README and the
 * section it is from, or those of the tile under the pointer.
 *
 * Until someone uses the field, the wall puts the example questions to the same search itself.
 */
import { ask } from '../../content';
import { watch, type Reading } from '../../page/search/live';
import type { Answer } from '../../page/search/search';
import { rrect, type V2 } from '../build';
import { SIZE, Spring, clamp, ease, mix, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

/** which of the questions under the search field comes first: this one has matches all over the wall */
const FIRST = 2;
/** seconds into an example: the scores come in, the passages are quoted, all go back, and the next one */
const SCORE = 1.4;
const QUOTE = 2.8;
const BACK = 8;
const NEXT = 9.8;
/** and how long the examples hold off after someone has used the field or tapped a tile */
const PAUSE = 6;

const NOTHING: Reading = { scores: null, quoted: [], answered: false };

async function build(k: Kit): Promise<Rig> {
  // the search brings the corpus with it, so it is loaded with the wall and not before
  const { passages, search } = await import('../../page/search/search');
  const n = passages.length;
  const small = k.small;
  const s = k.still;
  /** the scale of everything that is not a tile */
  const u = small ? 0.58 : 1;

  // ------------------------------------------------------------------ the frame
  const field = small ? { w: 340, h: 326, y: 24, cols: 25, gap: 1.5 } : { w: 1130, h: 242, y: 21, cols: 45, gap: 2.4 };
  const rows = Math.ceil(n / field.cols);
  const railY = [field.y + field.h / 2 + (small ? 10 : 15), field.y - field.h / 2 - (small ? 10 : 15)] as const;
  const railZ = 32 * u;
  const beamZ = 100 * u;
  const deck = 12 * u;
  const hole: V2[] = rrect(field.w + 4, field.h + 4, 2, 0, field.y);
  s.prism(rrect(k.w, k.h, 6), deck, M.graphite, { bevel: 1.4, holes: [hole] });
  s.slab(field.w + 8, field.h + 8, 1, { c: HUE.ink, r: 0.9, m: 0 }, { at: [0, field.y, 0] });
  for (const i of [-1, 1]) for (const j of [-1, 1]) s.screw(i * (k.w / 2 - 9 * u), j * (k.h / 2 - 9 * u), deck, 3.4 * u, M.steel);
  const reach = k.w / 2 - 14 * u;
  const posts = small ? 4 : 7;
  for (const rail of railY) {
    s.rod([-reach, rail, railZ], [reach, rail, railZ], 3.6 * u, M.rod);
    for (let i = 0; i < posts; i++) s.box(10 * u, 10 * u, railZ - deck + 3 * u, M.black, { at: [mix(-reach, reach, i / (posts - 1)), rail, (railZ + deck) / 2 - 1.5 * u], bevel: 0.8 });
  }

  // ------------------------------------------------------------------ the tiles
  const stepX = field.w / field.cols;
  const stepY = field.h / rows;
  const tile = { w: stepX - field.gap, h: stepY - field.gap, deep: 110 * u };
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  /** how tall it is when nothing is asked, how tall it is to be, when it hears of it, and now */
  const rest = new Float32Array(n);
  const aim = new Float32Array(n);
  const goal = new Float32Array(n);
  const wait = new Float32Array(n);
  const z = new Float32Array(n);
  const speed = new Float32Array(n);
  /** its color, as it is to be and now: from 1, red, for a quoted one, to -1, dark, for one without a match */
  const hue = new Float32Array(n);
  const tone = new Float32Array(n);
  /** which of the two sets it belongs to, and its number there */
  const gray = new Uint8Array(n);
  const spot = new Uint16Array(n);
  const count = [0, 0];
  let readmes = 0;
  passages.forEach((p, i) => {
    if (i && p.repo !== passages[i - 1]!.repo) readmes++;
    gray[i] = readmes % 2;
    spot[i] = count[gray[i]!]!++;
    x[i] = -field.w / 2 + (Math.floor(i / rows) + 0.5) * stepX;
    y[i] = field.y + field.h / 2 - ((i % rows) + 0.5) * stepY;
    rest[i] = aim[i] = goal[i] = z[i] = (9 + 38 * clamp((p.text.length - 25) / 190)) * u;
  });
  readmes++;
  const sets = [M.white, M.enamel(0xc6cace)].map((surf, g) => k.copies(count[g]!, (b) => void b.box(tile.w, tile.h, tile.deep, surf, { at: [0, 0, -tile.deep / 2], bevel: small ? 0.8 : 1.2 })));
  for (let i = 0; i < n; i++) sets[gray[i]!]!.at(spot[i]!, x[i]!, y[i]!, z[i]!);

  // ------------------------------------------------------------------ the bridge and the reading head
  const bridge = k.part((b) => {
    for (const rail of railY) {
      b.box(66 * u, 19 * u, 20 * u, M.black, { at: [0, rail, railZ], bevel: 1.4 * u });
      b.box(50 * u, 9 * u, 3 * u, M.steel, { at: [0, rail, railZ + 10.6 * u], bevel: 0.6 });
      for (const d of [-1, 1]) b.box(7 * u, 11 * u, beamZ - railZ, M.black, { at: [d * 27 * u, rail, (beamZ + railZ) / 2], bevel: 0.8 });
      b.box(66 * u, 14 * u, 10 * u, M.steel, { at: [0, rail, beamZ], bevel: 1.2 * u });
    }
    for (const d of [-1, 1]) b.rod([d * 27 * u, railY[1], beamZ], [d * 27 * u, railY[0], beamZ], 2.4 * u, M.rod);
  });
  const head = k.part(
    (b) => {
      b.lathe([[22, 0], [22, 9], [16.6, 9], [16.6, 0]].map(([r, h]): V2 => [r! * u, h! * u]), M.turned, { at: [0, 0, beamZ - 4.5 * u], bevel: 0.8, segs: 40 });
      for (const d of [-1, 1]) b.box(13 * u, 17 * u, 11 * u, M.black, { at: [d * 26 * u, 0, beamZ], bevel: 1.2 * u });
    },
    undefined,
    bridge,
  );
  const start = x[Math.floor(n * 0.3)]!;
  const headX = new Spring(start, start, 24, 1);
  const headY = new Spring(field.y, field.y, 34, 1);

  // ------------------------------------------------------------------ the bars
  const barH = small ? 19 : 25;
  const bars = small
    ? [
        { x: 0, y: -k.h / 2 + 41, w: 340, px: 12 },
        { x: -109, y: -k.h / 2 + 17, w: 122, px: 11 },
        { x: 63, y: -k.h / 2 + 17, w: 214, px: 11 },
      ]
    : [
        { x: -353, y: -k.h / 2 + 21, w: 446, px: 14 },
        { x: 56, y: -k.h / 2 + 21, w: 180, px: 13 },
        { x: 415, y: -k.h / 2 + 21, w: 322, px: 13 },
      ];
  const flips = bars.map((bar) => new Flips(k, 1, { w: bar.w, h: barH, px: bar.px, time: 0.3 }).at(0, bar.x, bar.y, deck + barH * 0.3));
  const skyline = `${n} passages from ${readmes} READMEs, each as tall as it is long`;
  const examples = ask.examples.map((text) => `Example: ${text}`);
  if (!small) {
    s.label('README', 12, { at: [-90, bars[1]!.y - 4, deck], ink: 'light' });
    s.label('Section', 12, { at: [193, bars[2]!.y - 4, deck], ink: 'light' });
  }

  // ------------------------------------------------------------------ what is asked
  /** what the page's search is reading, and what the wall shows: that, or an example */
  let page: Reading = NOTHING;
  let now: Reading = NOTHING;
  /** the best match, or -1 */
  let best = -1;
  /** seconds since the last reading, and since the example began */
  let since = 0;
  let clock = 0;
  /** seconds for which the examples stand still */
  let hold = 0;
  let example = FIRST;
  let stage = 0;
  let answer: Answer | null = null;
  let stale = true;
  /** the state for less motion is shown */
  let settled = false;
  /** the tile under the pointer, for how long, and the one that was tapped */
  let over = -1;
  let hovered = 0;
  let picked = -1;
  /** how far the wall has come through the window (see Frame) */
  let seen = 0.5;

  /** Every tile learns how tall it is to be, those near the best match first. */
  function read(r: Reading): void {
    now = r;
    since = 0;
    picked = -1;
    const { scores } = r;
    best = -1;
    if (scores) for (let i = 0; i < n; i++) if (scores[i]! > (best < 0 ? 0 : scores[best]!)) best = i;
    if (r.answered) best = r.quoted[0] ?? -1;
    const from = best < 0 ? headX.x : x[best]!;
    const most = Math.max(6, best < 0 || !scores ? 0 : scores[best]!);
    for (let i = 0; i < n; i++) {
      // (without a match it stays a low part of the skyline)
      const match = scores ? clamp(scores[i]! / most) : 0;
      aim[i] = scores ? rest[i]! * 0.3 + 64 * u * match : rest[i]!;
      hue[i] = scores ? clamp(match * 2) - 1 : 0;
      // (a tile that is waiting already will hear of this in its turn)
      if (wait[i]! <= 0) wait[i] = Math.abs(x[i]! - from) * (small ? 0.0014 : 0.0006) + 0.001;
    }
    r.quoted.forEach((i, place) => {
      hue[i] = 1;
      if (r.answered && scores) aim[i] = (88 - place * 4) * u;
    });
  }

  const stop = watch((r) => {
    page = r;
    stale = true;
    k.wake();
  });

  const places = (a: Answer): number[] => a.hits.map((h) => h.at);

  /** Asks the examples, one after another. */
  function demonstrate(dt: number): void {
    if (hold > 0) {
      hold -= dt;
      return;
    }
    clock += dt;
    const next = clock < SCORE ? 0 : clock < QUOTE ? 1 : clock < BACK ? 2 : 3;
    if (next !== stage) {
      stage = next;
      if (stage === 1) answer = search(ask.examples[example]!);
      if (stage === 3 || !answer) read(NOTHING);
      else read({ scores: answer.scores, quoted: stage === 2 ? places(answer) : [], answered: stage === 2 });
    }
    if (clock < NEXT) return;
    clock = SCORE;
    stage = 0;
    example = (example + 1) % ask.examples.length;
  }

  // ------------------------------------------------------------------ drawing it
  // the eye is in front of the middle of the window: see Wall in ../page.ts
  const far = Math.max(Math.max(window.innerHeight, 640) * 1.35, 900) / k.scale;
  const middle = (k.right - k.left) / 2;

  /**
   * Which tile is seen at this place: the tallest of those whose top covers it, or -1. A tile that
   * rises under the pointer moves aside a little, so this goes by the height it had before.
   */
  function look(px: number, py: number): number {
    const eyeX = middle + (px - middle) * 0.16;
    const midY = (window.innerHeight / k.scale + k.h) * (0.5 - seen);
    const eyeY = midY + (py - midY) * 0.16;
    let found = -1;
    for (let i = 0; i < n; i++) {
      const out = goal[i]! / (far - goal[i]!);
      const dx = Math.abs(x[i]! + (x[i]! - eyeX) * out - px);
      const dy = Math.abs(y[i]! + (y[i]! - eyeY) * out - py);
      if (dx < stepX * 0.55 && dy < stepY * 0.55 && (found < 0 || goal[i]! > goal[found]!)) found = i;
    }
    return found;
  }

  /** Where the head has to be for the top of a tile at `v` to be seen in the middle of its ring. */
  const above = (v: number, eye: number, top: number): number => {
    const a = top / (far - top);
    const b = beamZ / (far - beamZ);
    return (v + (v - eye) * a + eye * b) / (1 + b);
  };

  /** The highest a tile can stand: the reading ring passes just over it. */
  const roof = beamZ - 7 * u;

  /** Moves everything on by one frame, or (`all`) all the way. Returns whether anything moved. */
  function show({ dt }: Frame, all: boolean): boolean {
    let moving = false;
    for (let i = 0; i < n; i++) {
      if (wait[i]! > 0 && !all) {
        wait[i]! -= dt;
        moving = true;
      } else goal[i] = aim[i]!;
      const touched = i === over || i === picked;
      const want = touched ? Math.min(goal[i]! + 10 * u, roof) : goal[i]!;
      const was = z[i]!;
      speed[i]! += ((want - was) * 170 - speed[i]! * 20) * dt;
      z[i]! += speed[i]! * dt;
      if (all || (Math.abs(want - z[i]!) < 0.05 && Math.abs(speed[i]!) < 0.5)) {
        z[i] = want;
        speed[i] = 0;
      } else moving = true;
      const set = sets[gray[i]!]!;
      if (z[i] !== was) set.lift(spot[i]!, z[i]!);
      // (a tile that waits for its height waits for its color too)
      const to = touched ? Math.max(0, hue[i]!) : hue[i]!;
      if (tone[i] !== to && (all || wait[i]! <= 0)) {
        const v = all || Math.abs(to - tone[i]!) < 0.02 ? to : ease(tone[i]!, to, 10, dt);
        tone[i] = v;
        set.tint(spot[i]!, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.5);
        moving = true;
      }
    }

    // the head sets out when the best match has been the same for a moment
    const at = picked >= 0 ? picked : best;
    if (at >= 0 && (all || since > 0.25)) {
      headX.to = above(x[at]!, middle, aim[at]!);
      headY.to = above(y[at]!, 0, aim[at]!);
    }
    if (all) [headX, headY].forEach((v) => v.set(v.to));
    bridge.position.x = headX.step(dt);
    head.position.y = headY.step(dt);
    const there = Math.abs(headX.x - headX.to) < 8 && since > 0.25;

    const named = over >= 0 && hovered > 0.12 ? over : at >= 0 && (there || all) ? at : -1;
    flips[0]!.show(0, headline(named));
    flips[1]!.show(0, named < 0 ? '' : passages[named]!.repo);
    flips[2]!.show(0, named < 0 ? '' : passages[named]!.section, 0.06);
    for (const bar of flips) moving = bar.step(dt, all) || moving;
    return moving || !headX.still || !headY.still || since < 0.3;
  }

  function headline(named: number): string {
    if (named >= 0 && (named === over || named === picked)) return 'This tile is from';
    if (!now.scores) return skyline;
    if (now !== page) return examples[example]!;
    if (now.answered) return best < 0 ? 'No passage matches' : 'The best match is from';
    return best < 0 ? 'No match so far' : 'The best match so far is from';
  }

  flips[0]!.show(0, headline(-1));
  for (const bar of flips) bar.step(0, true);
  return {
    update(f) {
      const used = page.scores !== null || page.quoted.length > 0;
      if (f.calm) {
        // what the page has asked, or else the first example, answered
        if (settled && !stale) return false;
        settled = true;
        stale = false;
        example = FIRST;
        answer = search(ask.examples[example]!);
        read(used ? page : { scores: answer.scores, quoted: places(answer), answered: true });
        show(f, true);
        return false;
      }
      settled = false;
      since += f.dt;
      if (stale) {
        stale = false;
        hold = now === NOTHING ? 0 : PAUSE;
        clock = stage = 0;
        read(page);
      }
      if (!used) demonstrate(f.dt);
      const was = over;
      seen = f.seen;
      over = f.pointer.over ? look(f.pointer.x, f.pointer.y) : -1;
      hovered = over === was ? hovered + f.dt : 0;
      return show(f, false) || !used;
    },
    press(px, py) {
      // the head goes to the tile that was tapped
      const at = look(px, py);
      if (at < 0) return;
      picked = at;
      hold = PAUSE;
      k.wake();
    },
    dispose: stop,
  };
}

export default { ...SIZE.wide, build } satisfies RigModule;
