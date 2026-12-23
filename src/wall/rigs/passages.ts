/**
 * The passages: everything the search field above has to read, as a wall of steel tiles.
 *
 * Each tile is one passage. They stand in the order of the corpus, column by column, so that the
 * tiles of one README lie together; every other README has gray ones. While nothing is asked, a
 * tile is as high as its passage is long. When someone types, a tile rises with the BM25 score of
 * its passage for what stands in the field so far, and the tiles without a match go dark. When
 * the question is asked, the passages quoted on the page turn red and stand highest. The bars in
 * the frame name the README and the section of the best match, or of the tile under the pointer.
 *
 * What drives what: every tile stands on a push rod of its own, which runs in a guide bar. A motor
 * turns the long screw along the upper edge, and its nut takes the bridge along on two rails. A
 * second motor on the bridge turns the screw that moves the reading ring up and down.
 *
 * Until someone uses the field, the wall puts the example questions to the same search itself.
 */
import { ask } from '../../content';
import { watch, type Reading } from '../../page/search/live';
import type { Answer } from '../../page/search/search';
import { rrect, type V2 } from '../build';
import { carriage, LYING, motor, pillow, rail } from '../machine';
import { screwTurn } from '../mechanics';
import { SIZE, Spring, clamp, ease, mix, ramp, seenAt, type Eye, type Frame, type Kit, type Region, type Rig, type RigModule } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

/** which of the questions under the search field comes first: this one has matches all over the wall */
const FIRST = 2;
/** seconds into an example: the scores come in, the passages are quoted, all go back, and the next one */
const SCORE = 2.4;
const QUOTE = 5;
const BACK = 9.6;
const NEXT = 13;
/** and how long the examples hold off after someone has used the field or tapped a tile */
const PAUSE = 6;
/** seconds a tile takes to get to another height */
const MOVE = 0.7;

/** how far the bridge and the ring move with one turn of their screws */
const LEAD = 26;

const NOTHING: Reading = { scores: null, quoted: [], answered: false };

/** The number of columns that leaves the fewest places empty, with tiles about `shape` times as wide as high. */
function columns(n: number, w: number, h: number, shape: number): number {
  let [best, least] = [1, Infinity];
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const off = Math.abs(Math.log((w * rows) / (h * cols) / shape)) * 2 + (rows * cols - n) * 0.03;
    if (off < least) [best, least] = [cols, off];
  }
  return best;
}

async function build(k: Kit): Promise<Rig> {
  // the search brings the corpus with it, so it is loaded with the wall and not before
  const { passages, search } = await import('../../page/search/search');
  const n = passages.length;
  const small = k.small;
  const s = k.still;
  /** the scale of everything that is not a tile */
  const u = small ? 0.58 : 1;
  /** px per second: how fast word of a new question gets round, and how fast the ring goes at the most */
  const spread = small ? 450 : 830;
  const pace = small ? 160 : 280;

  // ------------------------------------------------------------------ the frame
  const field = small ? { w: 324, h: 318, y: 26, gap: 1.5 } : { w: 1084, h: 242, y: 21, gap: 2.4 };
  const cols = columns(n, field.w, field.h, small ? 1.4 : 1.9);
  const rows = Math.ceil(n / cols);
  const railY = [field.y + field.h / 2 + (small ? 11 : 15), field.y - field.h / 2 - (small ? 10 : 15)] as const;
  const beamZ = 88 * u;
  const deck = 12 * u;
  /** the rails, the face of the carriages on them, and the axis of the long screw */
  const railH = 8 * u;
  const rideZ = deck + 15 * u;
  const screwZ = rideZ + 9 * u;
  const hole: V2[] = rrect(field.w + 4, field.h + 4, 2, 0, field.y);
  s.prism(rrect(k.w, k.h, 6), deck, M.graphite, { bevel: 1.4, holes: [hole] });
  s.prism(rrect(field.w + (small ? 8 : 10), field.h + (small ? 8 : 10), 3), 2, M.steel, { at: [0, field.y, deck], bevel: 0.6, holes: [rrect(field.w + 3, field.h + 3, 1.5)] });
  s.slab(field.w + 8, field.h + 8, 1, { c: HUE.ink, r: 0.9, m: 0 }, { at: [0, field.y, 0] });
  for (const i of [-1, 1]) for (const j of small ? [1, -1] : [-1]) s.screw(i * (k.w / 2 - 9 * u), j * (k.h / 2 - 9 * u), deck, 3.4 * u, M.steel);
  const reach = k.w / 2 - (small ? 7 : 26);
  for (const y of railY) rail(s, -reach, y, reach, y, { z: deck, w: 9 * u, h: railH, step: small ? 48 : 90 });

  // ------------------------------------------------------------------ the tiles
  const stepX = field.w / cols;
  const stepY = field.h / rows;
  const tile = { w: stepX - field.gap, h: stepY - field.gap, deep: 12 * u };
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
    rest[i] = aim[i] = goal[i] = (16 + 32 * clamp((p.text.length - 25) / 190)) * u;
    to[i] = rest[i]!;
  });
  readmes++;
  // a tile is the head of its push rod
  const rod = { ...M.rod, p: 0 };
  const sets = [M.white, M.enamel(0xc2c6ca)].map((surf, g) =>
    k.copies(count[g]!, (b) => {
      b.box(tile.w, tile.h, tile.deep, surf, { at: [0, 0, -tile.deep / 2], bevel: small ? 0.8 : 1.2 });
      b.tube([[0, 0, -90 * u], [0, 0, -tile.deep]], 3 * u, rod, { radial: 4, caps: false });
    }),
  );
  // the bars that guide the rods, one under each row, and lids on the places that are left over
  for (let r = 0; r < rows; r++) s.box(field.w, tile.h * 0.62, 5 * u, M.black, { at: [0, field.y + field.h / 2 - (r + 0.5) * stepY, 1 + 2.5 * u], bevel: 0.6 });
  for (let i = n; i < rows * cols; i++) {
    const at = [-field.w / 2 + (Math.floor(i / rows) + 0.5) * stepX, field.y + field.h / 2 - ((i % rows) + 0.5) * stepY] as const;
    s.box(tile.w, tile.h, 14 * u, M.black, { at: [...at, 7 * u], bevel: 1 });
    s.screw(...at, 14 * u, 3 * u, M.steel);
  }
  for (let i = 0; i < n; i++) sets[gray[i]!]!.at(spot[i]!, x[i]!, y[i]!, rest[i]!);

  // ------------------------------------------------------------------ the bridge and the reading head
  const long = k.w / 2 - (small ? 6 : 31);
  const thread = small ? 2.8 : 4.4;
  const lead = LEAD * u;
  /** half the width of the bridge, from its middle to its guide rod and to its screw */
  const side = 27 * u;
  for (const d of small ? [] : [-1, 1]) pillow(s, d * (long - 4), railY[0], deck, thread * 0.8, screwZ - deck, { deep: 8, surf: M.black });
  if (small) for (const d of [-1, 1]) s.box(6, 9, screwZ + thread + 1 - deck, M.black, { at: [d * (long - 1), railY[0], (screwZ + thread + 1 + deck) / 2], bevel: 0.8 });
  else {
    motor(s, 20, 24, { at: [long + 1, railY[0], screwZ - 10], rot: [0, 0, Math.PI] });
    s.box(20, 18, screwZ - 10 - deck, M.black, { at: [long + 13, railY[0], (screwZ - 10 + deck) / 2], bevel: 0.8 });
  }
  const drive = k.part((b) => void b.thread(thread, lead, long * 2 - 6, M.steel, { at: [-long + 3, 0, 0], rot: LYING, segs: 9 }), { at: [0, railY[0], screwZ] });
  const span = railY[0] - railY[1];
  const bridge = k.part((b) => {
    for (const y of railY) {
      carriage(b, 62 * u, 19 * u, 15 * u, { at: [0, y, deck], w: 9 * u, screws: false });
      for (const d of [-1, 1]) b.box(8 * u, 13 * u, beamZ - rideZ, M.black, { at: [d * 26 * u, y, (beamZ + rideZ) / 2], bevel: 0.8 });
      b.box(64 * u, 14 * u, 10 * u, M.gray, { at: [0, y, beamZ], bevel: 1.2 * u });
      if (!small) for (const d of [-1, 1]) b.screw(d * 12, y, beamZ + 5, 2.6);
    }
    // the nut on the long screw, the rod that guides the ring, and the motor that turns its screw
    b.box(24 * u, 15 * u, 17 * u, M.brass, { at: [0, railY[0], screwZ], bevel: 1.2 * u });
    b.rod([-side, railY[1], beamZ], [-side, railY[0], beamZ], 2.6 * u, M.rod);
    b.box(19 * u, 19 * u, 19 * u, M.black, { at: [side, railY[0], beamZ + 2 * u], bevel: 1.4 * u });
    b.lathe([[7 * u, 0], [7 * u, 2.4 * u], [3 * u, 2.4 * u], [0, 2 * u]], M.turned, { at: [side, railY[0], beamZ + 11.5 * u], bevel: 0.4, segs: 18 });
  });
  const lift = k.part((b) => void b.thread(3.4 * u, lead, span, M.steel, { rot: [-Math.PI / 2, 0, 0], segs: 9 }), { at: [side, railY[1], beamZ] }, bridge);
  const head = k.part(
    (b) => {
      b.lathe([[21, 0], [21, 9], [15.6, 9], [15.6, 0]].map(([r, h]): V2 => [r! * u, h! * u]), M.turned, { at: [0, 0, beamZ - 4.5 * u], bevel: 0.8, segs: 40 });
      b.box(12 * u, 20 * u, 11 * u, M.black, { at: [-side, 0, beamZ], bevel: 1.2 * u });
      b.box(12 * u, 16 * u, 11 * u, M.brass, { at: [side, 0, beamZ], bevel: 1.2 * u });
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
  const skyline = `${n} passages from ${readmes} READMEs`;
  const examples = ask.examples.map((text) => `Example: ${text}`);
  if (!small) {
    s.label('README', 12, { at: [-102, bars[1]!.y - 4, deck], ink: 'light' });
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
      aim[i] = scores ? 14 * u + 50 * u * match : rest[i]!;
      hue[i] = scores ? clamp(match * 2) - 1 : 0;
      // (a tile that is waiting already will hear of this in its turn)
      if (wait[i]! <= 0) wait[i] = Math.hypot(x[i]! - fromX, y[i]! - fromY) / spread + 0.001;
    }
    r.quoted.forEach((i, place) => {
      hue[i] = 1;
      if (r.answered && scores) aim[i] = (76 - place * 4) * u;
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

  // ------------------------------------------------------------------ what the parts are
  const ring = k.tell({ x: 0, y: 0, z: beamZ + 5 * u, w: 44 * u, h: 44 * u, name: 'Reading ring', plain: 'Travels to the passage that matches the question best.', exact: 'Best BM25 score of all passages; two screws move the ring' });
  k.tell({ x: 0, y: railY[0], z: screwZ, w: k.w - 20 * u, h: 14 * u, name: 'Long screw', plain: 'Turns, and its brass nut takes the bridge along to the left or right.', exact: 'A screw with a long lead, driven by the motor at its end' });
  const found: Region = { x: 0, y: 0, z: 0, w: tile.w, h: tile.h, name: '', plain: '' };
  k.at = (px, py, from) => {
    if (Math.hypot(px - seenAt(ring.x, ring.y, ring.z, from).x, py - seenAt(ring.x, ring.y, ring.z, from).y) < 26 * u) return null;
    const i = look(px, py);
    if (i < 0) return null;
    found.x = x[i]!;
    found.y = y[i]!;
    found.z = goal[i]!;
    found.name = 'One passage';
    found.plain = `A sentence from the README of ${passages[i]!.repo} that the search can quote.`;
    found.exact = now.scores ? `BM25 score for this question: ${now.scores[i]!.toFixed(1)}` : 'Ranked with BM25, in the browser';
    return found;
  };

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
        set.tint(spot[i]!, v > 0 ? HUE.red : HUE.graphite, v > 0 ? v : v * -0.74);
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
    // the nuts move because the screws turn
    drive.rotation.x = screwTurn(headX.x, lead);
    lift.rotation.y = screwTurn(headY.x, lead);
    ring.x = headX.x;
    ring.y = headY.x;
    k.say(spoken());

    const named = over >= 0 && hovered > 0.12 ? over : at === reached ? at : -1;
    flips[0]!.show(0, headline(named));
    flips[1]!.show(0, named < 0 ? '' : passages[named]!.repo);
    flips[2]!.show(0, named < 0 ? '' : passages[named]!.section, 0.06);
    for (const bar of flips) moving = bar.step(dt, all) || moving;
    return moving || !headX.still || !headY.still || since < 0.3;
  }

  function spoken(): string {
    if (picked >= 0) return 'The ring marks the tapped tile. The bars name its README and section.';
    if (!now.scores) return 'Each tile is one passage. The longer ones stand higher.';
    if (now.answered && best < 0) return 'No passage matches well enough, so nothing is quoted.';
    if (now.answered) return now.quoted.length === 1 ? 'The answer quotes the red one, the best match. The ring marks it.' : 'The answer quotes the red ones. The ring marks the best match.';
    return best < 0 ? 'No passage shares a word with this yet.' : 'The better a passage matches, the higher its tile rises.';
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

export default { ...SIZE.wide, reach: [594, 45], build } satisfies RigModule;
