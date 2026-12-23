/**
 * PlanDesk: a saved test case, replayed.
 *
 * The bar at the top rolls over to the question, and the year in it stands out. The editions for
 * that year come forward on the rack, the cited pages rise out of them, and the quote in the
 * answer is compared with the page letter by letter: a head goes to and fro, one line each way,
 * and the pairs that agree close behind it. Then the two drums turn to the recorded outcomes,
 * with the publications and without them.
 *
 * It plays the case that is open in the list under it; until one is chosen it goes through them
 * all. Everything shown comes from src/page/plandesk-replay.json.
 */
import cases from '../../page/plandesk-replay.json';
import { SIZE, clamp, ease, type Frame, type Kit, ramp, type Rig, type RigModule, Spring } from '../rig';
import { Flips } from '../shared';
import { HUE, M } from '../surf';

const PUBS = [
  { no: '590-A', title: ['Contributions', 'to IRAs'] },
  { no: '590-B', title: ['Distributions', 'from IRAs'] },
  { no: '560', title: ['Plans for', 'small business'] },
] as const;
const YEARS = [2024, 2025] as const;

/**
 * Seconds from the start of a case until the year stands out, the books come forward, the pages
 * rise, and the reading begins. A case starts when the bar at the top is halfway over.
 */
const YEAR = 0.8;
const PULL = 0.9;
const RAISE = 1.5;
const READ = 2.1;
/** how long it rests when it is done, and how long it takes to clear the desk */
const HOLD = 3.2;
const LEAVE = 1.1;
/** books and letters move as a wave: seconds from one to the next */
const BOOKS = 0.07;
const LETTERS = 0.03;
/**
 * The head: px a second, how long it waits until the first letters of a line have turned, and how
 * long the next line waits until the last pair behind it has closed.
 */
const SPEED = 450;
const WAIT = 0.42;
const CLOSE = 0.6;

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
  // the rods the question lies on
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
      return { part, year, no: p.no, x: bookX(n), on: true, out: false, dim: 0, z: new Spring(12, 12, 80), tip: new Spring(0, 0, 120) };
    }),
  );
  // at most two pages are cited in a case; each has its own card, which waits inside the book
  const tabW = small ? 24 : 40;
  const inside = -12;
  const pages = [0, 1].map((j) => {
    const card = k.part((b) => {
      b.slab(bookW - 7, bookH - 20, 1.6, M.paper, { at: [0, 6, 0], r: 1.5, bevel: 0.4 });
      for (let q = 0; q < (small ? 3 : 5); q++) b.box(bookW * (q % 3 === 2 ? 0.5 : 0.72), 1.5, 0.4, M.gray, { at: [q % 3 === 2 ? -bookW * 0.11 : 0, bookH / 2 - (small ? 11 : 14) - q * (small ? 5 : 6.5), 1.7], bevel: 0 });
      b.slab(tabW, small ? 15 : 21, 4.4, M.red, { at: [(j ? 1 : -1) * (bookW / 2 - tabW / 2 - (small ? 1 : 9)), bookH / 2 - 2, 0], r: 2.5, bevel: 0.9 });
    });
    const no = k.prints(1, 'light', card);
    return { card, no, tx: (j ? 1 : -1) * (bookW / 2 - tabW / 2 - (small ? 1 : 9)), up: new Spring(inside), on: false };
  });

  // ------------------------------------------------------------------ the question
  // (it turns about its middle, and its back is blank)
  const bar = k.part((b) => void b.slab(W - 30, barH - 8, 9, M.white, { at: [0, 0, -4.5], r: 3, bevel: 1.2, back: true }));
  const asked = k.prints(8, 'dark', bar);
  asked.shown = 0;
  const yearKey = k.part((b) => void b.slab(20, small ? 21 : 23, 9, M.red, { r: 2.5, bevel: 1.2 }), undefined, bar);
  const yearInk = k.prints(1, 'light', yearKey);
  const yearUp = new Spring(0);
  /** the question names a year */
  let dated = false;
  /** how far the bar has rolled (0 to 1), and how far it is off its rods, t seconds after half a turn */
  const rolled = (t: number) => ramp(-LEAVE, LEAVE, t);
  const lifted = (t: number) => ramp(-LEAVE, -0.2 * LEAVE, t) - ramp(0.2 * LEAVE, LEAVE, t);

  // ------------------------------------------------------------------ the letters
  const keys = new Flips(k, cols * 2, { ...key, px: small ? 16 : 18 });
  /** which pairs agree, how far each has closed, and the seconds until it opens for a new line */
  const agree = new Uint8Array(cols);
  const shut = Array.from({ length: cols }, () => new Spring(0, 0, 150));
  const opens = new Float32Array(cols);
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
  /** beside the letters: where it ends, and where it waits, clear of the corners of those that turn */
  const end = (cols / 2 + 0.6) * cell;
  const far = (cols / 2 + 0.75) * cell;
  /** where it is going: below zero is to the left */
  let goal = -far;
  const headX = new Spring(goal, goal, 150);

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
  let clock = LEAVE;
  let line = -1;
  /** the head has set off along this line */
  let off = false;
  /** when the next step is due: the head sets off, the next line comes, or the case is over */
  let until = 0;
  let chosen = false;
  let done = false;
  let calm = false;
  /** the case that comes next, while the desk is cleared for it, and since when */
  let next = 0;
  let leftAt = LEAVE;
  /** every line of every quote of this case, and the page it is on */
  let script: { text: string; page: number }[] = [];

  function load(i: number): void {
    which = (i + parsed.length) % parsed.length;
    const c = parsed[which]!;
    clock = 0;
    line = -1;
    until = READ;
    done = false;
    next = -1;
    script = c.cites.flatMap((q, page) => q.lines.map((text) => ({ text, page })));
    // (it goes to and fro, and is to end on the right)
    goal = script.length % 2 ? -far : far;
    // the question, with its year on a key of its own
    const px = small ? 14 : 16;
    const rows = wrap(c.question, small ? 46 : 92);
    const lead = small ? 17 : 19;
    let year = '';
    let n = 0;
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
        if (t) asked.print(n++, k.print(t, px, 500), px, x + wide[i]! / 2, y, 4.8);
        x += wide[i]!;
        if (i || !at) return;
        year = at[0];
        yearKey.stretch(0, gap + tight - 20 - 18);
        yearKey.position.set(x + (gap + tight) / 2, y, 0);
        yearInk.print(0, k.print(year, px, 600), px, 0, 0, 9.4);
        x += gap;
      });
    });
    asked.shown = n;
    dated = !!year;
    // which editions the question calls for: those of its year, or all of them
    for (const b of books) b.on = !dated || b.year === Number(year);
    pages.forEach((p, j) => {
      const q = c.cites[j];
      p.up.set(inside);
      p.on = !!q;
      if (!q) return;
      books[q.book]!.part.add(p.card);
      const label = small ? q.page : `p. ${q.page}`;
      p.no.print(0, k.print(label, small ? 11 : 13.5, 600), small ? 11 : 13.5, p.tx, bookH / 2 - (small ? 0 : 1), 4.7);
    });
  }

  /** The pages go back into their books and the bar begins to roll. Then the next case comes. */
  function leave(i: number): void {
    show('');
    outcomes(['', '']);
    if (calm) return load(i);
    // (not before the bar has been set down)
    if (next < 0) leftAt = Math.max(clock, LEAVE);
    next = i;
  }

  /** the first column of a line, which stands in the middle */
  const pad = (text: string) => Math.floor((cols - text.length) / 2);

  /** Turn the letter keys to a new line, as a wave that starts at the head. */
  function show(text: string): void {
    for (let c = 0; c < cols; c++) {
      const letter = (text[c - pad(text)] ?? '').trim();
      opens[c] = (Math.abs(colX(c) - headX.x) / cell) * LETTERS;
      // (a pair opens before it turns, or its corners would touch)
      keys.show(c, letter, opens[c]! + 0.06).show(c + cols, letter, opens[c]! + 0.11);
    }
    agree.fill(0);
    off = false;
  }
  const outcomes = (text: string[]) => text.forEach((t, i) => drums.show(i, t));

  function advance(dt: number): void {
    clock += dt;
    if (next >= 0) {
      const over = clock - leftAt - LEAVE;
      if (over < 0) return;
      load(next);
      clock = over;
      return;
    }
    // without the publications there is nothing to check: that answer is in at once
    if (clock > PULL) drums.show(1, parsed[which]!.outcomes[1]!);
    // each pair that agrees closes, as a zipper does behind its slider
    const text = script[line]?.text ?? '';
    for (let c = pad(text); off && c < pad(text) + text.length; c++) {
      if ((headX.x - colX(c)) * Math.sign(goal) > -headW / 2) agree[c] = 1;
    }
    if (clock < until) return;
    if (done) return leave(chosen ? which : which + 1);
    if (text && !off) {
      off = true;
      // to the other side, past the letters of this line and of the one that comes after it
      const after = script[line + 1];
      goal = after ? -Math.sign(goal) * (far - Math.min(pad(text), pad(after.text)) * cell) : end;
      until = clock + Math.abs(goal - headX.to) / SPEED + CLOSE;
      return;
    }
    line++;
    if (line < script.length) {
      show(script[line]!.text);
      // (its result stands out against the other one, so it says what it is waiting for)
      drums.show(0, `Checking line ${line + 1} of ${script.length}`);
      until = clock + WAIT;
    } else {
      done = true;
      outcomes(parsed[which]!.outcomes);
      until = clock + HOLD;
    }
  }

  // ------------------------------------------------------------------ drawing it
  function draw(f: Frame, all: boolean): void {
    const dt = f.dt;
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));
    // the bar is lifted off its rods and rolls over; the text on it changes when it shows its back
    const going = next < 0 ? -LEAVE : clock - leftAt - LEAVE;
    bar.position.set(0, barY, 16.5 + (lifted(clock) + lifted(going)) * (barH / 2));
    bar.rotation.x = (rolled(clock) + rolled(going)) * Math.PI * 2;
    yearUp.to = next < 0 && (clock > YEAR || all) ? 1 : 0;
    yearKey.position.z = -2.5 + to(yearUp) * 8;
    // (nobody sees it behind the bar: there it goes to where the next question has its year)
    yearKey.visible = dated && Math.cos(bar.rotation.x) > -0.8;

    books.forEach((b, i) => {
      const over = f.pointer.over && Math.abs(f.pointer.x - b.x) < bookW / 2 && Math.abs(f.pointer.y - bookY) < bookH / 2;
      if (all || clock > (next < 0 ? PULL : leftAt) + i * BOOKS) b.out = next < 0;
      b.dim = ease(b.dim, b.out && !b.on ? 0.42 : 0, all ? 1e4 : 7, dt);
      b.part.paint(HUE.gray, b.dim);
      b.z.to = 12 + (b.out && b.on ? (small ? 20 : 34) : 0) + (over ? 9 : 0);
      b.tip.to = over ? -0.09 : 0;
      b.part.position.z = to(b.z);
      b.part.rotation.x = to(b.tip);
    });
    pages.forEach((p, j) => {
      // (the one that is being read stands a little higher)
      const reading = !done && line >= 0 && script[line]!.page === j;
      p.up.to = all || (next < 0 && clock > RAISE + j * 0.2) ? rise - 2 + (reading ? 4 : 0) : inside;
      p.card.position.set(0, to(p.up), bookD - 3.4 - j * 2.4);
      // (nobody sees it while it is all inside: there it goes from one book to another)
      p.card.visible = p.on && p.up.x > inside + 1;
    });

    for (let c = 0; c < cols; c++) {
      const pair = shut[c]!;
      if (opens[c]! > 0) opens[c]! -= dt;
      if (all || opens[c]! <= 0) pair.to = agree[c]!;
      const near = to(pair) * apart;
      keys.at(c, colX(c), rowY[0] - near, keyZ).at(c + cols, colX(c), rowY[1] + near, keyZ);
    }
    keys.step(dt, all);
    // the place the head is drawn to goes along at an even speed
    headX.to = all ? goal : headX.to + clamp(goal - headX.to, -SPEED * dt, SPEED * dt);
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
        const { text } = script[line]!;
        show(text);
        agree.fill(1, pad(text), pad(text) + text.length);
        goal = end;
        outcomes(parsed[which]!.outcomes);
        done = true;
        // it goes on from here when things move again: the pages are up, and the line has been read
        clock = Math.max(clock, READ);
        until = clock + HOLD;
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
