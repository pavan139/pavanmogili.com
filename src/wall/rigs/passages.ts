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
import { SIZE, Spring, clamp, ease, mix, ramp, seenAt, type Eye, type Frame, type Kit, type Rig, type RigModule } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

/** which of the questions under the search field comes first: this one has matches all over the wall */
const FIRST = 2;
/** seconds into an example: the scores come in, the passages are quoted, all go back, and the next one */
const SCORE = 1.2;
const QUOTE = 3.3;
const BACK = 7.3;
const NEXT = 10.7;
/** and how long the examples hold off after someone has used the field or tapped a tile */
const PAUSE = 6;
/** seconds a tile takes to get to another height */
const MOVE = 0.6;

const NOTHING: Reading = { scores: null, quoted: [], answered: false };

async function build(k: Kit): Promise<Rig> {
  // the search brings the corpus with it, so it is loaded with the wall and not before
  const { passages, search } = await import('../../page/search/search');
  const n = passages.length;
  const small = k.small;
  const s = k.still;
  /** the scale of everything that is not a tile */
  const u = small ? 0.58 : 1;
  /** px per second: how fast word of a new question gets round, and how fast the head goes at the most */
  const spread = small ? 450 : 830;
  const pace = small ? 240 : 420;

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
  /** how tall it is when nothing is asked, how tall it is to be, what it has heard of that, and when it hears the rest */
  const rest = new Float32Array(n);
  const aim = new Float32Array(n);
  const goal = new Float32Array(n);
  const wait = new Float32Array(n);
  /** the height it comes from, the one it goes to, and how much of that is behind it, 0 to 1 */
  const from = new Float64Array(n);
  const to = new Float64Array(n);
  const gone = new Float32Array(n).fill(1);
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
    rest[i] = aim[i] = goal[i] = (9 + 38 * clamp((p.text.length - 25) / 190)) * u;
    to[i] = rest[i]!;
  });
  readmes++;
  const sets = [M.white, M.enamel(0xc6cace)].map((surf, g) => k.copies(count[g]!, (b) => void b.box(tile.w, tile.h, tile.deep, surf, { at: [0, 0, -tile.deep / 2], bevel: small ? 0.8 : 1.2 })));
  for (let i = 0; i < n; i++) sets[gray[i]!]!.at(spot[i]!, x[i]!, y[i]!, rest[i]!);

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
  /** where the head is to go, and what moves it */
  const target = { x: x[Math.floor(n * 0.3)]!, y: field.y };
  const headX = new Spring(target.x, target.x, 36);
  const headY = new Spring(target.y, target.y, 36);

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
  const flips = bars.map((bar) => new Flips(k, 1, { w: bar.w, h: barH, px: bar.px }).at(0, bar.x, bar.y, deck + barH * 0.3));
  const skyline = `${n} passages from ${readmes} READMEs. The longer the passage, the taller its tile.`;
  const examples = ask.examples.map((text) => `Example: ${text}`);
  if (!small) {
    s.label('README', 12, { at: [-90, bars[1]!.y - 4, deck], ink: 'light' });
    s.label('Section', 12, { at: [193, bars[2]!.y - 4, deck], ink: 'light' });
  }

  // ------------------------------------------------------------------ what is asked
  /** what the page's search is reading, and what the wall shows: that, or an example */
  let page: Reading = NOTHING;
  let now: Reading = NOTHING;
  /** the best match, or -1, and the tile that the head has come to */
  let best = -1;
  let reached = -1;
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
  let eye: Eye = { x: 0, y: 0, z: 1000 };

  /** Every tile learns how tall it is to be, those near the best match first. */
  function read(r: Reading): void {
    now = r;
    since = 0;
    picked = -1;
    const { scores } = r;
    best = -1;
    if (scores) for (let i = 0; i < n; i++) if (scores[i]! > (best < 0 ? 0 : scores[best]!)) best = i;
    if (r.answered) best = r.quoted[0] ?? -1;
    const fromX = best < 0 ? headX.x : x[best]!;
    const fromY = best < 0 ? headY.x : y[best]!;
    const most = Math.max(6, best < 0 || !scores ? 0 : scores[best]!);
    for (let i = 0; i < n; i++) {
      // (without a match it stays a low part of the skyline)
      const match = scores ? clamp(scores[i]! / most) : 0;
      aim[i] = scores ? rest[i]! * 0.3 + 64 * u * match : rest[i]!;
      hue[i] = scores ? clamp(match * 2) - 1 : 0;
      // (a tile that is waiting already will hear of this in its turn)
      if (wait[i]! <= 0) wait[i] = Math.hypot(x[i]! - fromX, y[i]! - fromY) / spread + 0.001;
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
  /**
   * Which tile is seen at this place: the tallest of those whose top covers it, or -1. A tile that
   * rises under the pointer moves aside a little, so this goes by the height it had before.
   */
  function look(px: number, py: number): number {
    let found = -1;
    for (let i = 0; i < n; i++) {
      const at = seenAt(x[i]!, y[i]!, goal[i]!, eye);
      const dx = Math.abs(at.x - px);
      const dy = Math.abs(at.y - py);
      if (dx < stepX * 0.55 && dy < stepY * 0.55 && (found < 0 || goal[i]! > goal[found]!)) found = i;
    }
    return found;
  }

  /** the middle of the page, where the eye is most of the time */
  const middle = (k.right - k.left) / 2;
  /** Where the head has to be for the top of a tile at `v` to be seen in the middle of its ring. */
  const above = (v: number, from: number, top: number): number => {
    const a = top / (eye.z - top);
    const b = beamZ / (eye.z - beamZ);
    return (v + (v - from) * a + from * b) / (1 + b);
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
      const set = sets[gray[i]!]!;
      // (one that is on its way comes to rest before it goes on)
      if (to[i] !== want && (all || gone[i] === 1)) {
        from[i] = to[i]!;
        to[i] = want;
        gone[i] = 0;
      }
      if (gone[i]! < 1) {
        gone[i] = all ? 1 : Math.min(1, gone[i]! + dt / MOVE);
        set.lift(spot[i]!, mix(from[i]!, to[i]!, ramp(0, 1, gone[i]!)));
        moving = true;
      }
      // (a tile that waits for its height waits for its color too)
      const color = touched ? Math.max(0, hue[i]!) : hue[i]!;
      if (tone[i] !== color && (all || wait[i]! <= 0)) {
        const v = all || Math.abs(color - tone[i]!) < 0.02 ? color : ease(tone[i]!, color, 7, dt);
        tone[i] = v;
        set.tint(spot[i]!, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.5);
        moving = true;
      }
    }

    const at = picked >= 0 ? picked : best;
    if (at >= 0) {
      const goX = above(x[at]!, middle, aim[at]!);
      const goY = above(y[at]!, 0, aim[at]!);
      // the head sets out when the best match has been the same for a moment
      if (all || since > 0.25) {
        target.x = goX;
        target.y = goY;
      }
      if (all || Math.hypot(headX.x - goX, headY.x - goY) < 8) reached = at;
    }
    if (all) {
      headX.set(target.x);
      headY.set(target.y);
    }
    // (on a long way it keeps an even speed)
    const most = pace * dt;
    headX.to += clamp(target.x - headX.to, -most, most);
    headY.to += clamp(target.y - headY.to, -most, most);
    bridge.position.x = headX.step(dt);
    head.position.y = headY.step(dt);

    const named = over >= 0 && hovered > 0.12 ? over : at === reached ? at : -1;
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
      eye = f.eye;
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
