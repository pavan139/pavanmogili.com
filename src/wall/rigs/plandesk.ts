/**
 * PlanDesk: a saved test case, replayed.
 *
 * The question arrives on a bar, and the year in it stands out. The editions for that year come
 * forward on the rack, the cited pages rise out of them, and the quote in the answer is
 * compared with the page letter by letter. Then the two drums turn to the recorded outcomes,
 * with the publications and without them.
 *
 * It plays the case that is open in the list under it; until one is chosen it goes through them
 * all. Everything shown comes from src/page/plandesk-replay.json.
 */
import cases from '../../page/plandesk-replay.json';
import { SIZE, clamp, ease, type Frame, type Kit, mix, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

const PUBS = [
  { no: '590-A', title: ['Contributions', 'to IRAs'] },
  { no: '590-B', title: ['Distributions', 'from IRAs'] },
  { no: '560', title: ['Plans for', 'small business'] },
] as const;
const YEARS = [2024, 2025] as const;

/** seconds from the start of a case until the pages stand, then per line, and at the end */
const PULL = 0.9;
const RAISE = 1.7;
const READ = 2.5;
const FLIP = 0.4;
const PER_LETTER = 0.034;
const HOLD = 8;
/** the time a case takes to clear the desk */
const LEAVE = 0.8;

interface Cite {
  book: number;
  page: string;
  lines: string[];
}

/** Breaks a text between words so that no line is longer than n. */
function wrap(text: string, n: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > n) {
      out.push(line);
      line = '';
    }
    line += (line ? ' ' : '') + word;
  }
  return [...out, line];
}

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const W = k.w;
  const top = k.h / 2;

  // ------------------------------------------------------------------ where things go
  const cols = small ? 15 : 30;
  const barH = small ? 60 : 50;
  const barY = top - barH / 2;
  const bookW = small ? 51 : 112;
  const bookH = small ? 88 : 164;
  const bookD = small ? 9 : 14;
  const pitch = small ? 57 : 122;
  const rise = small ? 21 : 40;
  const rackH = bookH + rise + (small ? 22 : 30);
  const gap = small ? 8 : 14;
  const rackY = top - barH - gap - rackH / 2;
  const shelf = rackY - rackH / 2 + (small ? 13 : 17);
  const bookY = shelf + bookH / 2;
  const bookX = (i: number) => (i - 2.5) * pitch;

  const cell = small ? 23.2 : 24.4;
  const key = { w: cell - 1.8, h: small ? 30 : 34 };
  const deckH = small ? 138 : 162;
  const deckY = rackY - rackH / 2 - gap - deckH / 2;
  /** (in a small window the rail under the keys leans over the print below it: more room there) */
  const keysY = deckY + (small ? 4 : 0);
  /** the two rows stand apart until the letters in them have been compared */
  const apart = small ? 7 : 9;
  const rowY = [keysY + key.h / 2 + 1.5 + apart, keysY - key.h / 2 - 1.5 - apart] as const;
  const colX = (c: number) => (c - (cols - 1) / 2) * cell;
  const deck = 9;
  const keyZ = deck + key.h / 2 + 3;

  const drumH = small ? 26 : 36;
  const drumW = small ? W - 108 : W / 2 - 14;
  const outTop = deckY - deckH / 2 - (small ? 7 : 14);

  // ------------------------------------------------------------------ what never moves
  // the rack: a back plate, a ledge, and two bars that keep the books in
  s.slab(W, rackH, 8, M.graphite, { at: [0, rackY, 0], r: 5, bevel: 1.2 });
  s.box(W - 8, small ? 7 : 9, bookD + 26, M.steel, { at: [0, shelf - (small ? 4 : 5), 8 + (bookD + 26) / 2], bevel: 1 });
  s.box(W - 8, small ? 11 : 15, 3.4, M.steel, { at: [0, shelf + (small ? 1 : 2), bookD + 34], bevel: 1 });
  for (const x of [-1, 1]) {
    s.screw(x * (W / 2 - 9), rackY + rackH / 2 - 9, 8, 3.4, M.steel);
    s.box(6, rackH - 26, bookD + 24, M.black, { at: [x * (W / 2 - 4), rackY - 12, 8 + (bookD + 24) / 2], bevel: 1 });
  }
  // the bar the question slides onto
  for (const y of [-1, 1]) s.rod([-W / 2, barY + y * (barH / 2 - 7), 9], [W / 2, barY + y * (barH / 2 - 7), 9], 3, M.rod);
  for (const x of [-1, 1]) s.slab(12, barH, 16, M.black, { at: [x * (W / 2 - 6), barY, 0], r: 3 });

  // the comparator: two rows of letter keys, the bar they close on, and the rails of the head
  s.slab(W, deckH, deck, M.graphite, { at: [0, deckY, 0], r: 5, bevel: 1.2 });
  const small12 = small ? 11 : 12;
  s.label('Quote in the answer', small12, { at: [-W / 2 + 15, deckY + deckH / 2 - (small ? 14 : 20), deck], ink: 'light', weight: 500 });
  s.label('Page in the publication', small12, { at: [-W / 2 + 15, deckY - deckH / 2 + (small ? 7 : 12), deck], ink: 'light', weight: 500 });
  s.box(cols * cell + 4, 2.6, keyZ - deck, M.steel, { at: [0, keysY, deck + (keyZ - deck) / 2], bevel: 0.6 });
  const railY = [rowY[0] + key.h / 2 + 5, rowY[1] - key.h / 2 - 5] as const;
  const railZ = keyZ + key.h / 2 - 3;
  for (const y of railY) {
    s.rod([-W / 2 + 6, y, railZ], [W / 2 - 6, y, railZ], 2.4, M.rod);
    for (const x of [-1, 1]) s.cyl(3.4, railZ + 2.6, M.steel, { at: [x * (W / 2 - 7), y, 0], segs: 12 });
  }

  // the outcomes
  const outs = small
    ? ['PlanDesk', 'Closed book'].map((label, i) => {
        const y = outTop - 18 - i * 32;
        return { x: (W - drumW) / 2 - 5, y, label, lx: -W / 2 + 10, ly: y - 5 };
      })
    : [
        { x: -W / 4 + 1, y: outTop - 42, label: 'PlanDesk', lx: -W / 2 + 14, ly: outTop - 16 },
        { x: W / 4 - 1, y: outTop - 42, label: 'Closed book', lx: 16, ly: outTop - 16 },
      ];
  const outZ = drumH / 2 + 10;
  s.slab(W, small ? 68 : 72, 7, M.graphite, { at: [0, outTop - 34, 0], r: 5, bevel: 1.2 });
  for (const o of outs) {
    s.label(o.label, small ? 13 : 12.5, { at: [o.lx, o.ly, 7], ink: 'light', weight: 600 });
    s.rod([o.x - drumW / 2 + 1, o.y, outZ], [o.x + drumW / 2 - 1, o.y, outZ], 3.6, M.rod);
    for (const d of [-1, 1]) s.box(5, 17, outZ + 5, M.steel, { at: [o.x + d * (drumW / 2 - 3), o.y, (outZ + 5) / 2], bevel: 1 });
  }

  // ------------------------------------------------------------------ the books and their pages
  const books = PUBS.flatMap((p, i) =>
    YEARS.map((year, j) => {
      const n = i * 2 + j;
      const x0 = -bookW / 2 + (small ? 9 : 18);
      const part = k.part(
        (b) => {
          b.slab(bookW - 2, bookH - 3, bookD, { ...M.card, p: 0 }, { r: 1.5, bevel: 0.6 });
          // page edges, as fine steps down the open side
          for (let q = 1; q < 5; q++) b.box(0.5, bookH - 4, 0.6, M.gray, { at: [bookW / 2 - 0.8, 0, (q * bookD) / 5], bevel: 0 });
          b.slab(bookW, bookH, 1.6, M.white, { at: [0, 0, bookD], r: 2, bevel: 0.6 });
          b.slab(small ? 5 : 9, bookH, bookD + 2.4, { ...M.ink, p: 0 }, { at: [-bookW / 2 + (small ? 2.4 : 4.4), 0, 0], r: 1.6, bevel: 0.8 });
          const z = bookD + 1.6;
          if (!small) b.label('Publication', 10.5, { at: [x0, bookH / 2 - 21, z], weight: 500 });
          b.label(p.no, small ? 14 : 30, { at: [x0, bookH / 2 - (small ? 19 : 48), z], weight: 700, max: bookW - (small ? 11 : 24) });
          if (!small) p.title.forEach((line, q) => b.label(line, 11.5, { at: [x0, bookH / 2 - 68 - q * 14, z], weight: 500 }));
          b.label(String(year), small ? 13 : 21, { at: [x0, -bookH / 2 + (small ? 9 : 14), z], weight: 600 });
        },
        { at: [bookX(n), bookY, 12] },
      );
      return { part, year, no: p.no, x: bookX(n), on: true, dim: 0, tip: new Spring(0, 0, 90, 0.75) };
    }),
  );
  // at most two pages are cited in a case; each has its own card
  const tabW = small ? 24 : 40;
  const pages = [0, 1].map((j) => {
    const card = k.part((b) => {
      b.slab(bookW - 7, bookH - 8, 1.6, M.paper, { r: 1.5, bevel: 0.4 });
      for (let q = 0; q < (small ? 3 : 5); q++) b.box(bookW * (q % 3 === 2 ? 0.5 : 0.72), 1.5, 0.4, M.gray, { at: [q % 3 === 2 ? -bookW * 0.11 : 0, bookH / 2 - (small ? 11 : 14) - q * (small ? 5 : 6.5), 1.7], bevel: 0 });
      b.slab(tabW, small ? 15 : 21, 4.4, M.red, { at: [(j ? 1 : -1) * (bookW / 2 - tabW / 2 - (small ? 1 : 9)), bookH / 2 - 2, 0], r: 2.5, bevel: 0.9 });
    });
    const no = k.prints(1, 'light', card);
    return { card, no, tx: (j ? 1 : -1) * (bookW / 2 - tabW / 2 - (small ? 1 : 9)), up: new Spring(0, 0, 90, 0.72), book: -1 };
  });

  // ------------------------------------------------------------------ the question
  const bar = k.part((b) => void b.slab(W - 30, barH - 8, 9, M.white, { r: 3, bevel: 1.2 }));
  const asked = k.prints(8, 'dark', bar);
  const yearKey = k.part((b) => void b.slab(20, small ? 21 : 23, 9, M.red, { r: 2.5, bevel: 1.2 }), undefined, bar);
  const yearInk = k.prints(1, 'light', yearKey);
  const barIn = new Spring(1, 1, 60, 0.9);
  const yearUp = new Spring(0, 0, 160, 0.6);

  // ------------------------------------------------------------------ the letters
  const keys = new Flips(k, cols * 2, { ...key, px: small ? 16 : 18 });
  /** which columns agree, and how far each has closed */
  const shut = new Float32Array(cols);
  const shutNow = new Float32Array(cols);
  const headW = cell + 5;
  const head = k.part((b) => {
    const h = railY[0] - railY[1];
    const z = keyZ + key.h / 2;
    const y = (railY[0] + railY[1]) / 2;
    for (const d of [-1, 1]) {
      b.box(4, h, 8, M.red, { at: [(d * (headW + 4)) / 2, y, z + 5], bevel: 1.2 });
      b.box(headW + 8, 11, 13, M.red, { at: [0, y + (d * h) / 2, z + 1.5], bevel: 1.6 });
      b.screw((-headW / 2) * 0.62, y + (d * h) / 2, z + 8, 2.2, M.steel);
      b.screw((headW / 2) * 0.62, y + (d * h) / 2, z + 8, 2.2, M.steel);
    }
  });
  const headX = new Spring(colX(0) - cell * 1.1, colX(0) - cell * 1.1, 420, 0.95);
  /** its long ways, which it takes in an even glide: from where to where, and from when until when */
  const way = { from: 0, to: 0, at: 0, end: 0 };
  const glide = (to: number, seconds: number) => void Object.assign(way, { from: headX.x, to, at: clock, end: clock + seconds });

  // ------------------------------------------------------------------ the outcome drums
  const drums = new Flips(k, 2, { w: drumW - 16, h: drumH, px: small ? 14 : 17 });
  outs.forEach((o, i) => drums.at(i, o.x, o.y, outZ));

  // ------------------------------------------------------------------ playing a case
  const parsed = cases.map((c) => ({
    question: c.question,
    outcomes: c.responses.map((r) => r.outcome),
    cites: c.responses[0]!.citations.map((q): Cite => {
      const m = /Pub\. (\S+) \((\d+)\), PDF p\. (\d+)/.exec(q.source)!;
      return { book: books.findIndex((b) => b.no === m[1] && b.year === Number(m[2])), page: m[3]!, lines: wrap(q.quote, cols) };
    }),
  }));
  let which = -1;
  let clock = 0;
  let line = -1;
  let lineAt = 0;
  let chosen = false;
  let done = false;
  let calm = false;
  /** the case that comes next, while this one clears the desk, and when it began to */
  let next = -1;
  let leftAt = 0;
  /** every line of every quote of this case, and the page it is on */
  let script: { text: string; page: number }[] = [];

  function load(i: number): void {
    which = (i + parsed.length) % parsed.length;
    const c = parsed[which]!;
    clock = 0;
    line = -1;
    done = false;
    next = -1;
    script = c.cites.flatMap((q, page) => q.lines.map((text) => ({ text, page })));
    // the question, with its year on a key of its own
    const px = small ? 14 : 16;
    const rows = wrap(c.question, small ? 46 : 92);
    const lead = small ? 17 : 19;
    let year = '';
    for (let i = 0; i < asked.max; i++) asked.at(i, 0, 0, -900, 0);
    rows.forEach((text, r) => {
      const y = ((rows.length - 1) / 2 - r) * lead;
      const at = /\b20\d\d\b/.exec(text);
      const parts = at ? [text.slice(0, at.index).trim(), text.slice(at.index + 4).trim()] : [text];
      const wide = parts.map((t) => (t ? k.print(t, px, 500).w * px : 0));
      // (a comma after the year stays close to it)
      const tight = /^\p{P}/u.test(parts[1] ?? '') ? 7 : 0;
      const gap = at ? k.print(at[0], px, 600).w * px + 34 - tight : 0;
      let x = -(wide.reduce((a, b) => a + b, gap)) / 2;
      parts.forEach((t, i) => {
        if (t) asked.print(r * 2 + i, k.print(t, px, 500), px, x + wide[i]! / 2, y, 9.3);
        x += wide[i]!;
        if (i || !at) return;
        year = at[0];
        yearKey.stretch(0, gap + tight - 20 - 18);
        yearKey.position.set(x + (gap + tight) / 2, y, 2);
        yearInk.print(0, k.print(year, px, 600), px, 0, 0, 9.4);
        x += gap;
      });
    });
    yearKey.visible = !!year;
    yearUp.set(0);
    barIn.set(1).to = 0;
    // which editions the question calls for: those of its year, or all of them
    const want = Number(year);
    for (const b of books) b.on = !want || b.year === want;
    pages.forEach((p, j) => {
      const q = c.cites[j];
      p.up.set(0);
      p.book = q ? q.book : -1;
      p.card.visible = false;
      if (!q) return;
      const label = small ? q.page : `p. ${q.page}`;
      p.no.print(0, k.print(label, small ? 11 : 13.5, 600), small ? 11 : 13.5, p.tx, bookH / 2 - (small ? 0 : 1), 4.7);
    });
    show('');
    outcomes(['', '']);
    glide(colX(0) - cell * 1.1, 0.6);
  }

  /** The pages go back into their books and the question slides off. Then the next case comes. */
  function leave(i: number): void {
    if (calm) return load(i);
    if (next < 0) leftAt = clock;
    next = i;
    barIn.to = -1;
    yearUp.to = 0;
    show('');
    outcomes(['', '']);
    glide(colX(0) - cell * 1.1, 0.7);
  }

  /** Turn the letter keys to a new line. */
  function show(text: string): void {
    const pad = Math.floor((cols - text.length) / 2);
    for (let i = 0; i < keys.n; i++) keys.show(i, (text[(i % cols) - pad] ?? '').trim(), (i % cols) * 0.008 + (i >= cols ? 0.05 : 0));
    shut.fill(0);
    read = -1;
  }
  const outcomes = (text: string[]) => text.forEach((t, i) => drums.show(i, t));
  /** the last column the head has passed */
  let read = -1;

  function advance(dt: number): void {
    clock += dt;
    if (next >= 0) {
      if (clock > leftAt + LEAVE) load(next);
      return;
    }
    // without the publications there is nothing to check: that answer is in at once
    if (clock > PULL) drums.show(1, parsed[which]!.outcomes[1]!);
    if (done) {
      if (clock > lineAt + HOLD) leave(chosen ? which : which + 1);
      return;
    }
    if (clock < READ) return;
    const text = script[line]?.text ?? '';
    const pad = Math.floor((cols - text.length) / 2);
    const since = clock - lineAt - FLIP;
    if (line < 0 || since > text.length * PER_LETTER + 0.25) {
      line++;
      lineAt = clock;
      if (line >= script.length) {
        done = true;
        outcomes(parsed[which]!.outcomes);
        glide(colX(cols - 1) + cell * 1.1, 0.5);
        return;
      }
      show(script[line]!.text);
      // (its result stands out against the other one, so it says what it is waiting for)
      drums.show(0, `Checking line ${line + 1} of ${script.length}`);
      glide(colX(Math.floor((cols - script[line]!.text.length) / 2)) - cell, FLIP);
      return;
    }
    const at = Math.floor(since / PER_LETTER);
    if (at < 0) return;
    const c = Math.min(at, text.length - 1);
    headX.to = colX(pad + c);
    // each pair that agrees closes, as a zipper does behind its slider
    for (let q = Math.max(0, read + 1); q <= c; q++) shut[pad + q] = 1;
    read = c;
  }

  // ------------------------------------------------------------------ drawing it
  function draw(f: Frame, all: boolean): void {
    const dt = f.dt;
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));
    // the question comes in from the left, drops onto its rods, and leaves on the right
    const q = to(barIn);
    bar.position.set(-q * (W + (q > 0 ? k.left : k.right) + 40), barY, 12 + Math.sin(clamp(Math.abs(q)) * Math.PI) * 6);
    if (next < 0 && (clock > 0.55 || all)) yearUp.to = 1;
    yearKey.position.z = 2 + to(yearUp) * 8;

    books.forEach((b, i) => {
      const over = f.pointer.over && Math.abs(f.pointer.x - b.x) < bookW / 2 && Math.abs(f.pointer.y - bookY) < bookH / 2;
      const pulled = all || (next < 0 && clock > PULL + (i % 2) * 0.08 + Math.floor(i / 2) * 0.05);
      const goal = 12 + (pulled && b.on ? (small ? 20 : 34) : 0) + (over ? 9 : 0);
      b.dim = ease(b.dim, pulled && !b.on ? 0.42 : 0, all ? 1e4 : 7, dt);
      b.part.paint(HUE.gray, b.dim);
      const z = ease(b.part.position.z, goal, all ? 1e4 : 9, dt);
      b.tip.to = over ? -0.09 : 0;
      b.part.position.z = z;
      b.part.rotation.x = to(b.tip);
    });
    pages.forEach((p, j) => {
      if (p.book < 0) return;
      const b = books[p.book]!;
      p.up.to = all || (next < 0 && clock > RAISE + j * 0.22) ? 1 : 0;
      const up = to(p.up);
      const reading = !done && line >= 0 && script[line]?.page === j;
      p.card.visible = up > 0.02;
      p.card.position.set(b.x, bookY + up * (rise + (reading ? 4 : 0)) - 2, b.part.position.z + bookD - 3.4 - j * 2.4);
    });

    for (let c = 0; c < cols; c++) shutNow[c] = ease(shutNow[c]!, shut[c]!, all ? 1e4 : 26, dt);
    for (let i = 0; i < keys.n; i++) {
      const r = i < cols ? 0 : 1;
      keys.at(i, colX(i % cols), rowY[r]! + (r ? 1 : -1) * shutNow[i % cols]! * apart, keyZ);
    }
    keys.step(dt, all);
    if (way.end && !all) {
      headX.set(mix(way.from, way.to, ramp(way.at, way.end, clock)));
      if (clock >= way.end) way.end = 0;
    }
    head.position.x = to(headX);

    drums.step(dt, all);
  }

  // ------------------------------------------------------------------ the list under it
  const listEl = document.querySelector('#plandesk-demo');
  const onToggle = (e: Event) => {
    const el = e.target as HTMLDetailsElement;
    if (!el.open) return;
    const i = cases.findIndex((c) => el.id === `plandesk-${c.id}`);
    if (i < 0) return;
    chosen = true;
    leave(i);
    settled = false;
    k.wake();
  };
  listEl?.addEventListener('toggle', onToggle, true);

  load(0);
  let settled = false;
  return {
    update(f) {
      calm = f.calm;
      if (f.calm) {
        // one full line, checked, and the outcomes
        if (settled) return false;
        settled = true;
        // (a case that was on its way is here at once)
        if (next >= 0) load(next);
        line = script.reduce((best, q, i) => (q.text.length > script[best]!.text.length ? i : best), 0);
        const text = script[line]!.text;
        show(text);
        const pad = Math.floor((cols - text.length) / 2);
        for (let c = 0; c < text.length; c++) shut[pad + c] = 1;
        headX.to = colX(cols - 1) + cell * 1.1;
        outcomes(parsed[which]!.outcomes);
        done = true;
        // it goes on from here when things move again: the pages are up, and the line has been read
        clock = lineAt = Math.max(clock, READ);
        way.end = 0;
        draw(f, true);
        return false;
      }
      settled = false;
      advance(f.dt);
      draw(f, false);
      return true;
    },
    press() {
      chosen = false;
      settled = false;
      leave(which + 1);
    },
    dispose: () => listEl?.removeEventListener('toggle', onToggle, true),
  };
}

export default { ...SIZE.l, build } satisfies RigModule;
