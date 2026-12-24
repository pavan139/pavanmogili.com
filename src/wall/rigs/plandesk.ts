/**
 * PlanDesk: a saved test case, replayed.
 *
 * The question rolls in at the top. The year in it sets the dial, the editions of that year rise,
 * and a fetcher pulls the cited page out of its book. Then the quote in the answer is compared
 * with that page letter by letter: the red frame goes to and fro, one line each way, and the pairs
 * that agree close behind it. The drums at the bottom show what is being done, and in the end the
 * recorded outcomes, with the publications and without them. Each step sets off before the one
 * before it has come to rest, so something is on its way at any moment.
 *
 * What drives what:
 *  - year: dial, chain, gear, rack, and a slide with a cam for each edition. Each book stands on
 *    a roller, and the slide has one place for 2024, for neither, for 2025, and for both;
 *  - page: a motor turns the long screw, which takes the fetcher from book to book. A gear on
 *    it moves a toothed bar down into the book and up again, with the page in its jaws;
 *  - reading: another screw moves the frame, whose wedges press the pairs together.
 *
 * It plays the case that is open in the list under it; until one is chosen it goes through them
 * all. Everything shown comes from src/page/plandesk-replay.json.
 */
import cases from '../../page/plandesk-replay.json';
import { type Builder, rrect, slot, type V2 } from '../build';
import { carriage, Chain, LYING, motor, pillow, pivot, rail } from '../machine';
import { meshed, rackOutline, rolling, screwTurn, sprocketRadius, TAU } from '../mechanics';
import { SIZE, ease, type Frame, glide, type Kit, lasting, type Region, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate } from '../shared';
import { HUE, M } from '../surf';

const PUBS = [
  { no: '590-A', title: ['Contributions', 'to IRAs'] },
  { no: '590-B', title: ['Distributions', 'from IRAs'] },
  { no: '560', title: ['Plans for', 'small business'] },
] as const;
const YEARS = [2024, 2025] as const;
/** the places of the year slide, in steps from the middle one: it goes left for 2025, and further for both */
const PLACES = { 2024: 1, none: 0, 2025: -1, both: -2 } as const;

/**
 * seconds: what the page waits for when the outcome is there, the frame for a new line of letters,
 * and a new line for the frame; and by how much the first line of a quote is ahead of the jaws
 */
const SHOWN = 0.4;
const WAIT = 0.42;
const CLOSE = 0.35;
const EARLY = 0.45;
/** seconds from one letter to the next when they turn */
const LETTERS = 0.022;
/**
 * px a second: the fetcher along its rail and up and down, the year slide, and the reading frame
 * (large, and on a phone). With `pace` that is as fast as their threads and teeth can be followed:
 * from one picture to the next they go on by a third of a tooth.
 */
const SPEED = { along: 290, up: [84, 60], slide: 34, read: [390, 300] } as const;

/** what the outcome means, in plain words */
const MEANS: Record<string, string> = {
  'Correct and supported': 'Every letter agrees, so the answer stands on its source.',
  'Correctly refused': 'The publications do not give this number, so PlanDesk declines.',
  'Refused an answerable question': 'The page had the answer, but PlanDesk declined. This is a miss.',
};

interface Cite {
  book: number;
  page: string;
  source: string;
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

/** Something a motor moves: it gets going slowly, runs at an even speed, and is set down softly. */
class Drive {
  to: number;
  /** where it is sent next, while it is still under way */
  private next: number | null = null;
  private from: number;
  private t = 1;
  private time = 1;
  constructor(
    public x: number,
    private readonly speed: number,
    private readonly soft = 0.6,
  ) {
    this.from = this.to = x;
  }
  /** Set off, as soon as it stands still, and say in how many seconds it will be there. */
  go(to: number): number {
    const { left } = this;
    const way = Math.abs(to - this.to);
    const time = way < 0.01 ? 0 : lasting(way, this.speed, this.soft);
    if (left) this.next = to;
    else if (time) {
      this.from = this.to;
      this.to = to;
      this.t = 0;
      this.time = time;
    }
    return left + time;
  }
  /** seconds until it stands still */
  get left(): number {
    return this.time - this.t;
  }
  step(dt: number, all: boolean): number {
    this.t = all ? this.time : Math.min(this.time, this.t + dt);
    if (this.next !== null && this.t === this.time) {
      const to = this.next;
      this.next = null;
      this.go(to);
      if (all) this.t = this.time;
    }
    return (this.x = this.from + (this.to - this.from) * glide(this.t, this.time, this.soft));
  }
}

/** A drive screw along x with three steep threads, so that it moves fast without spinning. One turn takes a nut `lead` px. */
function screwBar(k: Kit, x0: number, x1: number, y: number, z: number, r: number, lead: number) {
  const long = x1 - x0;
  return k.part(
    (b) => {
      b.in({ rot: LYING }, (q) => {
        q.cyl(r * 0.7, long, M.black, { segs: 12, bevel: 0.4 });
        for (const i of [0, 1, 2]) q.helix(r * 0.68, r * 0.42, long - 16, (long - 16) / lead, M.rod, { at: [0, 0, 8], phase: (i / 3) * TAU, radial: 5, step: 14 });
      });
    },
    { at: [x0, y, z] },
  );
}

/**
 * What a shaft along x runs in: a bearing at `from` and one at `to`, and beyond the first of them a
 * motor on a block. Its axis is `high` above z.
 */
function shaft(b: Builder, from: number, to: number, y: number, z: number, high: number, r: number, m: { w: number; long: number }): void {
  const deep = m.w < 20 ? 5 : 8;
  const out = Math.sign(from - to);
  const w = Math.min(m.w, high * 2);
  const foot = high - w / 2;
  for (const x of [from, to]) pillow(b, x, y, z, r, high, { deep });
  b.in({ at: [from + out * (deep / 2 + 8), y, z], rot: [0, 0, out > 0 ? Math.PI : 0] }, (q) => {
    if (foot > 0.5) q.box(m.long, w, foot, M.graphite, { at: [-m.long / 2, 0, foot / 2], bevel: 0.8 });
    motor(q, w, m.long, { at: [0, 0, foot], shaft: 6 });
    // the coupling
    q.cyl(r * 1.55, 6, M.turned, { at: [1.5, 0, high], rot: LYING, segs: 16, bevel: 0.5 });
  });
}

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const W = k.w;
  const top = k.h / 2;
  const half = W / 2;

  // ------------------------------------------------------------------ where things go
  // Books and letters share one grid, from x0 to x1. What drives them stands in the column to its left.
  const cols = small ? 18 : 36;
  const cell = small ? 15 : 636 / 36;
  const x0 = small ? -114 : -288;
  const x1 = x0 + cols * cell;
  const gap = small ? 6 : 8;
  /** how deep a bearing is, and the motors in the column on the left: their size, and where their faces are */
  const bush = small ? 5 : 8;
  const mot = small ? { w: 16, long: 20, x: -157 } : { w: 22, long: 34, x: -332 };

  const askH = small ? 56 : 50;
  const askY = top - askH / 2;
  const outH = 66;
  const outTop = -top + outH;
  const deckH = small ? 104 : 128;
  const deckY = outTop + gap + deckH / 2;
  const rackTop = top - askH - gap;
  const rackBottom = deckY + deckH / 2 + gap;

  // the books, and the slide with the cams they stand on
  const pitch = (x1 - x0) / 6;
  const bookX = (i: number) => x0 + (i + 0.5) * pitch;
  const bookW = pitch - (small ? 5 : 10);
  const bookZ = 12;
  const bookD = small ? 13 : 15;
  const m = small ? 1.1 : 1.5;
  const step = small ? 11 : 23;
  const lift = small ? 5 : 10;
  const roller = small ? 3.4 : 5;
  const slideY = rackBottom + (small ? 13 : 19);
  const camLow = slideY + (small ? 1.6 : 2);
  const bookLow = camLow + roller * 2 + (small ? 2.4 : 4);

  // the fetcher: `reach` is where its jaws are when they are down in a book, and when they are up
  const rise = small ? 26 : 54;
  const pin = small ? { m: 1.9, z: 8, r: 7.6, z2: 7, r2: 6.65 } : { m: 2.7, z: 10, r: 13.5, z2: 8, r2: 10.8 };
  const screwY = rackTop - (small ? 10 : 15);
  const pinY = rackTop - (small ? 25 : 34);
  const high = pinY - pin.r - pin.m - (small ? 1.5 : 2.5);
  const bookH = high - rise - lift - bookLow;
  const reach = { up: high, down: high - rise - (small ? 9 : 17) };
  /** the toothed bar stands this far to the left of the middle of a book */
  const barX = small ? -11 : -26;
  const barZ = bookZ + bookD - 5.6;
  const lead = small ? 90 : 120;

  // the comparator: two rows of letters, the rail over them and the screw under them
  const key = { w: cell - (small ? 1.2 : 1.6), h: small ? 25 : 30 };
  const apart = small ? 5.5 : 8;
  const rowY = [deckY + key.h / 2 + 1.5 + apart, deckY - key.h / 2 - 1.5 - apart] as const;
  const colX = (c: number) => x0 + (c + 0.5) * cell;
  const keyZ = small ? 23 : 27;
  const front = keyZ + key.h / 2;
  const railY = rowY[0] + key.h / 2 + (small ? 10 : 14);
  const leadY = rowY[1] - key.h / 2 - (small ? 10 : 14);
  const headW = cell + (small ? 4 : 5);
  /** the frame waits here, clear of the letters */
  const left = x0 - 0.75 * cell;
  const right = x1 + 0.75 * cell;

  // ------------------------------------------------------------------ the question, on its axle
  const askX = small ? 8 : 20;
  const askW = small ? 316 : 680;
  const askZ = 32;
  plate(s, 0, askY, W, askH, { t: 6, screws: false });
  const axle = small ? 3 : 4;
  shaft(s, askX - askW / 2 - bush / 2 - 1, askX + askW / 2 + bush / 2 + 1, askY, 6, askZ - 6, axle, { w: mot.w, long: small ? 12 : mot.long });
  // (its back is blank, and the text changes when it shows that)
  const ask = k.part(
    (b) => {
      b.slab(askW - 6, askH - 8, 9, M.white, { at: [0, 0, -4.5], r: 3, bevel: 1.2, back: true });
      for (const d of [-1, 1]) b.rod([(d * askW) / 2 - d * 4, 0, 0], [d * (askW / 2 + bush + 3), 0, 0], axle, M.rod);
    },
    { at: [askX, askY, askZ] },
  );
  const asked = k.prints(8, 'dark', ask);
  asked.shown = 0;
  const yearKey = k.part((b) => void b.slab(20, small ? 19 : 23, 9, M.red, { r: 2.5, bevel: 1.2 }), undefined, ask);
  const yearInk = k.prints(1, 'light', yearKey);
  const yearUp = new Spring(0);
  const roll = new Drive(0, 0.75, 0.7);

  // ------------------------------------------------------------------ the rack
  plate(s, 0, (rackTop + rackBottom) / 2, W, rackTop - rackBottom, { t: 8, screws: false });
  for (const [x, y] of [[-1, rackBottom + 9], [1, rackBottom + 9], [1, rackTop - (small ? 27 : 46)]] as const) s.screw(x * (half - 9), y, 8, small ? 2.4 : 3.2, M.steel);
  // guides between the books, with a lip that keeps them in
  const guide = { y0: bookLow + (small ? 8 : 16), y1: bookLow + bookH + lift - (small ? 6 : 12) };
  for (let i = 0; i <= 6; i++) {
    const [x, y, h] = [x0 + i * pitch, (guide.y0 + guide.y1) / 2, guide.y1 - guide.y0];
    const z = bookZ + bookD + 2.6;
    s.box(small ? 2.6 : 5, h, z - 8, M.black, { at: [x, y, (z + 8) / 2], bevel: 0.5 });
    s.slab(small ? 6 : 13, h, 2.6, M.graphite, { at: [x, y, z], r: small ? 1.5 : 3, bevel: 0.8 });
    if (!small) s.screw(x, y + h / 2 - 7, z + 2.6, 2.4, M.steel);
  }

  /** how high the slide lifts a roller at u. Each edition is up or down in each of the four places of the slide. */
  const bumps: V2[] = [[bookX(0) - 2 * step, 0]];
  const flat = small ? 0.5 : 1.2;
  for (let i = 0; i < 6; i += 2) {
    const [x, y] = [bookX(i), bookX(i + 1)];
    bumps.push([x - step - flat, 1], [x - step + flat, 1], [x - flat, 0], [x + step + flat, 0], [x + 2 * step - flat, 1], [x + 2 * step + flat, 1]);
    bumps.push([y - step - flat, 0], [y + flat, 0], [y + step - flat, 1], [y + 2 * step + flat, 1]);
  }
  const lifted = (u: number): number => {
    if (u <= bumps[0]![0]) return bumps[0]![1] * lift;
    for (let i = 1; i < bumps.length; i++) {
      const [p, q] = [bumps[i - 1]!, bumps[i]!];
      if (u <= q[0]) return lift * (p[1] + (q[1] - p[1]) * (0.5 - 0.5 * Math.cos((Math.PI * (u - p[0])) / Math.max(1e-6, q[0] - p[0]))));
    }
    return lift;
  };
  /** the gear that moves the slide, and the chain from the dial to it */
  const gear = small ? { x: -130, y: slideY + 6.6, z: 12, r: 6.6 } : { x: -304, y: slideY + 13.5, z: 18, r: 13.5 };
  const slideZ = 13;
  const teethZ = 20.4;
  const strip = { from: gear.x - step - 6, to: gear.x + 2 * step + 6 };
  const slideTo = bookX(5) + 2 * step + roller + 2;
  const slides = k.part((b) => {
    const edge: V2[] = [];
    for (let u = slideTo; u >= strip.from; u -= small ? 1.6 : 2.4) {
      // (the profile lies a roller's radius inside the way of the roller's middle)
      const slope = (lifted(u + 0.05) - lifted(u - 0.05)) / 0.1;
      const l = Math.hypot(slope, 1);
      edge.push([u + (slope / l) * roller, camLow - slideY + roller + lifted(u) - roller / l]);
    }
    const low = -(small ? 9 : 13);
    const mid = low / 2 + 0.4;
    const pins = [0, 2, 4].map((i) => bookX(i) + pitch / 2);
    b.prism([[strip.from, low], [slideTo, low], ...edge], 6, M.steel, {
      bevel: 0.7,
      holes: pins.map((x) => slot(x - step - 1, mid, x + 2 * step + 1, mid, small ? 3.8 : 6, 6)),
    });
    b.prism(rackOutline(strip.from, strip.to, m, -low - 1.5), 5, M.gray, { at: [0, 0, teethZ - slideZ], bevel: 0.4 });
    for (const x of [strip.from + 5, strip.to - 5]) b.screw(x, low / 2 - 1, teethZ - slideZ + 5, small ? 1.6 : 2.4, M.steel);
  });
  // (it slides on pins that stand still in its slots)
  for (const i of [0, 2, 4]) pivot(s, bookX(i) + pitch / 2, slideY - (small ? 4.5 : 6.5) + 0.4, 8, small ? 1.7 : 2.8, 14);
  const gearPart = k.part((b) => void b.gear({ teeth: gear.z, r: gear.r, t: 5, hub: small ? 3 : 5 }, M.brass, { hubSurf: M.turned }), { at: [gear.x, gear.y, teethZ] });
  s.cyl(small ? 1.8 : 3, 27, M.turned, { at: [gear.x, gear.y, 8], segs: 12 });

  const link = small ? 6.2 : 10;
  const [few, many] = [8, 14];
  const dial = { x: small ? -147 : -333, y: gear.y + (small ? 74 : 116), r: small ? 26 : 41, z: 36 };
  const chain = new Chain(k, [{ x: dial.x, y: dial.y, teeth: many }, { x: gear.x, y: gear.y, teeth: few }], link, 29.5);
  // the dial, on posts over its chain wheel
  for (const a of [0.9, 2.6, 4.1, 5.6]) s.cyl(small ? 1.4 : 2.2, dial.z - 8, M.black, { at: [dial.x + (dial.r - (small ? 2.5 : 4)) * Math.cos(a), dial.y + (dial.r - (small ? 2.5 : 4)) * Math.sin(a), 8], segs: 10 });
  s.cyl(dial.r, 3, M.white, { at: [dial.x, dial.y, dial.z], bevel: 0.8, back: true });
  /** how far the dial turns when the slide moves by 1 px */
  const ratio = sprocketRadius(few, link) / sprocketRadius(many, link) / gear.r;
  const zero = 1.98;
  for (const [place, text] of [[1, small ? '’24' : '2024'], [-1, small ? '’25' : '2025'], [-2, small ? 'all' : 'both']] as const) {
    const a = zero + place * step * ratio;
    const d = dial.r * 0.61;
    s.label(text, 11, { at: [dial.x + d * Math.cos(a), dial.y + d * Math.sin(a) - 4, dial.z + 3], align: 'center', weight: 650 });
  }
  // (a stroke for the place where neither edition is up)
  s.sheet(dial.r * 0.3, 1.4, { c: M.inks.dark, r: 0.6, m: 0 }, { at: [dial.x + dial.r * 0.72 * Math.cos(zero), dial.y + dial.r * 0.72 * Math.sin(zero), dial.z + 3.2], rot: [0, 0, zero] });
  s.label('Year', small ? 12 : 13, { at: [dial.x, dial.y + dial.r + (small ? 6 : 9), 8], ink: 'light', align: 'center', weight: 600 });
  const knob = k.part(
    (b) => {
      // (its hand ends before the print, which it would cover otherwise)
      const r = dial.r * 0.18;
      b.lathe([[r, 0], [r, 4], [r * 0.8, 5], [0, 5]], { ...M.black, g: 11 }, { bevel: 0.7 });
      b.slab(dial.r * 0.28, small ? 2 : 3, 6, M.red, { at: [dial.r * 0.12, 0, 0.3], r: 1, bevel: 0.6 });
    },
    { at: [dial.x, dial.y, dial.z + 3] },
  );

  // ------------------------------------------------------------------ the books
  // (two covers with a slot between them, open at the top, on a stem with a roller)
  const bodies = k.copies(6, (b) => {
    const [spine, back] = [small ? 4 : 8, 7];
    b.slab(bookW - 2, bookH - 2, back, { ...M.card, p: 0 }, { at: [0, bookH / 2, 0], bevel: 0.6 });
    for (const [x, w, y, h] of [[bookW / 2 - 2, 2.4, bookH / 2, bookH - 4], [0, bookW - 4, 3, 4]] as const) b.box(w, h, bookD - back, { ...M.gray, p: 0 }, { at: [x, y, (bookD + back) / 2], bevel: 0.3 });
    b.slab(bookW, bookH, 1.8, M.white, { at: [0, bookH / 2, bookD], r: 2, bevel: 0.7 });
    b.slab(spine, bookH, bookD + 2.4, { ...M.ink, p: 0 }, { at: [-bookW / 2 + spine / 2, bookH / 2, 0], r: 1.4, bevel: 0.7 });
    const axle = camLow + roller - bookLow;
    b.box(roller * 1.1, 2 - axle, 3, M.gray, { at: [0, (2 + axle) / 2, 1.6], bevel: 0.4 });
    b.cyl(roller, 4, M.brass, { at: [0, axle, 3], segs: 20, bevel: 0.6 });
    b.cyl(roller * 0.42, 1, M.turned, { at: [0, axle, 7], segs: 10, bevel: 0.3 });
  });
  const covers = k.prints(30, 'dark');
  /** where each line of print is while its book is down */
  const home = Array.from({ length: 30 }, () => [0, 0] as [number, number]);
  let lines = 0;
  const books = PUBS.flatMap((p, i) =>
    YEARS.map((year, j) => {
      const n = i * 2 + j;
      const from = lines;
      const x = bookX(n) - bookW / 2 + (small ? 6 : 13);
      const room = bookX(n) + bookW / 2 - x - (small ? 2.5 : 5.5);
      const say = (text: string, px: number, weight: number, y: number) => {
        const line = k.print(text, px, weight);
        const size = Math.min(px, room / line.w);
        covers.print(lines, line, size, x + (line.w * size) / 2, bookLow + y + size * 0.35, bookZ + bookD + 2);
        home[lines] = [covers.x[lines * 4 + 3]!, covers.y[lines * 4 + 3]!];
        lines++;
      };
      if (!small) say('Publication', 11, 500, bookH - 22);
      say(p.no, small ? 13 : 24, 700, bookH - (small ? 17 : 49));
      if (!small) p.title.forEach((line, q) => say(line, 11.5, 500, bookH - 69 - q * 14.5));
      say(String(year), small ? 12.5 : 21, 600, small ? 8 : 14);
      return { year, no: p.no, x: bookX(n), from, to: lines, on: true, dim: 0, near: new Spring(0, 0, 90) };
    }),
  );
  covers.shown = lines;

  // ------------------------------------------------------------------ the fetcher
  const railX = [x0 - (small ? 4 : 6), half - 6] as const;
  const railHigh = small ? 5 : 7;
  rail(s, railX[0], pinY, railX[1], pinY, { z: 8, w: small ? 7 : 10, h: railHigh, step: small ? 60 : 106 });
  const screwZ = small ? 15 : 16;
  const thick = small ? 3 : 4.2;
  shaft(s, mot.x + bush / 2 + 8, half - bush, screwY, 8, screwZ - 8, thick, mot);
  const along = screwBar(k, mot.x + 4, half - 4, screwY, screwZ, thick, lead);
  /** on the fetcher, from the middle of a book: the gear on the bar, and the one on the motor */
  const pinAt = barX + pin.r;
  const motAt = pinAt + pin.r + pin.r2;
  const car = k.part((b) => {
    const h = small ? 17 : 23;
    const [a, z] = [barX - (small ? 9 : 15), motAt + (small ? 9 : 14)];
    const mid = (a + z) / 2;
    b.in({ at: [mid, 0, 8] }, (q) => carriage(q, z - a, h, barZ - 9.4, { w: small ? 7.6 : 10.8, screws: false }));
    // the face of the motor, and the idler that keeps the bar on its gear
    b.box(h - 2, h, 2.4, M.black, { at: [motAt, 0, barZ - 1.4], bevel: 0.6 });
    for (const i of [-1, 1]) for (const j of [-1, 1]) b.screw(motAt + i * (h / 2 - 4), j * (h / 2 - 3.4), barZ - 0.2, small ? 1.2 : 1.8, M.steel);
    b.cyl(pin.r * 0.34, 10, M.turned, { at: [pinAt, 0, barZ - 2], segs: 14 });
    for (const j of [-1, 1]) b.lathe([[pin.r * 0.34, 0], [pin.r * 0.34, 7.4], [pin.r * 0.14, 7.4], [0, 7]], M.turned, { at: [barX - pin.m * 2.2 - (small ? 2 : 4) - pin.r * 0.34, j * h * 0.3, barZ - 1.4], segs: 14, bevel: 0.5 });
    // the nut on the screw
    b.box(small ? 12 : 20, small ? 9 : 13, small ? 8 : 10, M.brass, { at: [motAt, screwY - pinY, screwZ], bevel: 1 });
  });
  const pinPart = k.part((b) => void b.gear({ teeth: pin.z, r: pin.r, t: 5 }, M.brass, { hubSurf: M.turned }), { at: [pinAt, 0, barZ + 0.4] }, car);
  const motPart = k.part((b) => void b.gear({ teeth: pin.z2, r: pin.r2, t: 5 }, M.steel, { hubSurf: M.turned }), { at: [motAt, 0, barZ + 0.4] }, car);
  const long = reach.up - reach.down + pinY - reach.up + (small ? 9 : 15);
  // (the origin is where the jaws hold the top of the page, and a tooth stands there)
  const bar = k.part(
    (b) => {
      const back = pin.m * 2.2 + (small ? 2 : 4);
      b.prism(rackOutline(-long, -(small ? 4 : 8), pin.m, back), 5, M.steel, { rot: [0, 0, -Math.PI / 2], bevel: 0.4, back: true });
      const w = small ? 9 : 18;
      b.slab(w, small ? 8 : 13, 5, M.black, { at: [-back / 2, 0, 0], r: 1.5, bevel: 0.8 });
      for (const d of small ? [0] : [-1, 1]) b.screw(-back / 2 + d * 5, 0, 5, small ? 1.6 : 2, M.steel);
    },
    { at: [barX, 0, barZ] },
    car,
  );
  const tab = small ? { w: 20, h: 14, x: 7, px: 11 } : { w: 48, h: 20, x: 18, px: 13.5 };
  const page = k.part((b) => {
    const w = bookW - (small ? 9 : 18);
    const x = small ? 1.5 : 2;
    b.slab(w, bookH * 0.7, 1.4, M.paper, { at: [x, -bookH * 0.35 + 2, 1.6], r: 1.5, bevel: 0.4, back: true });
    for (let q = 0; q < (small ? 2 : 5); q++) {
      const l = w * (q % 3 === 2 ? 0.5 : 0.8);
      b.box(l, small ? 1 : 1.5, 0.4, M.gray, { at: [x - (w * 0.8 - l) / 2, -(small ? 19 : 26) - q * (small ? 5 : 7), 3.1], bevel: 0 });
    }
    b.slab(tab.w, tab.h, 3.6, M.red, { at: [tab.x, -tab.h / 2 + 3, 1.2], r: 2.5, bevel: 0.9 });
  });
  const pageNo = k.prints(1, 'light', page);

  // ------------------------------------------------------------------ the comparator
  const hole = { w: cols * cell + 6, h: 2 * (rowY[0] - deckY) + key.h * 1.42 };
  const mid = (x0 + x1) / 2;
  s.prism(rrect(W, deckH, 5), 8, M.graphite, { at: [0, deckY, 0], bevel: 1.2, holes: [rrect(hole.w, hole.h, 3, mid, 0)] });
  s.box(hole.w + 4, hole.h + 4, 1, M.black, { at: [mid, deckY, 0.7], bevel: 0 });
  // the bar the pairs close on, and the ends of it
  s.box(hole.w + 4, 2.4, front - 14, M.steel, { at: [mid, deckY, 6 + (front - 14) / 2], bevel: 0.6 });
  ['Quote', 'Page'].forEach((t, r) => s.label(t, small ? 12 : 13.5, { at: [-half + (small ? 4 : 7), rowY[r]! - 5, 8], ink: 'light', weight: 600, max: small ? 32 : 50 }));
  const slim = small ? 3 : 4.2;
  const readZ = small ? 17 : 19;
  rail(s, -half + (small ? 40 : 60), railY, half - 5, railY, { z: 8, w: small ? 6 : 9, h: small ? 4.5 : 6.5, step: small ? 60 : 106 });
  shaft(s, mot.x + bush / 2 + 8, half - bush / 2 - 2, leadY, 8, readZ - 8, slim, mot);
  const reads = screwBar(k, mot.x + 4, half - 1, leadY, readZ, slim, lead);
  const keys = new Flips(k, cols * 2, { ...key, px: small ? 12.5 : 15.5, pad: 1 });
  /** which pairs agree, how far each has closed, and the seconds until it opens for a new line */
  const agree = new Uint8Array(cols);
  const shut = Array.from({ length: cols }, () => new Spring(0, 0, 150));
  const opens = new Float32Array(cols);
  const head = k.part((b) => {
    const t = small ? 3 : 4;
    const w = headW + t * 2;
    const h = railY - leadY;
    const face = front + 3.5;
    b.in({ at: [0, railY - deckY, 8] }, (q) => carriage(q, w, small ? 11 : 15, small ? 9 : 12, { w: small ? 6.6 : 9.8, screws: false }));
    b.box(small ? 12 : 16, small ? 9 : 12, small ? 9 : 12, M.brass, { at: [0, leadY - deckY, readZ], bevel: 1 });
    for (const d of [-1, 1]) {
      const y = (d > 0 ? railY : leadY) - deckY;
      const low = d > 0 ? (small ? 17 : 20) : readZ + (small ? 6 : 8);
      b.box(w * 0.7, small ? 8 : 10, face - low + 1, M.gray, { at: [0, y, (face + low + 1) / 2], bevel: 0.8 });
      b.slab(w, small ? 11 : 14, 5, M.red, { at: [0, y, face], r: 2, bevel: 1 });
      for (const e of [-1, 1]) b.screw(e * w * 0.28, y, face + 5, small ? 1.6 : 2.2, M.steel);
      b.box(t, h - 8, 5, M.red, { at: [(d * (headW + t)) / 2, 0, face + 2.5], bevel: 1 });
    }
  });
  const readSpeed = SPEED.read[small ? 1 : 0];
  const headX = new Drive(left, readSpeed, 0.5);

  // ------------------------------------------------------------------ the outcomes
  plate(s, 0, outTop - outH / 2, W, outH, { t: 6, screws: false });
  const drumH = small ? 23 : 28;
  const outZ = 6 + drumH * 0.71 + 1.5;
  const outs = [0, 1].map((i) =>
    small
      ? { x: 47, y: outTop - 18 - i * 29, w: 236, d: 1, label: ['PlanDesk', 'Closed book'][i]!, lx: -half + 7, ly: outTop - 22 - i * 29 }
      : { x: (i ? 1 : -1) * 170, y: outTop - 43, w: 292, d: i ? 1 : -1, label: ['PlanDesk, with the publications', 'Closed book, without them'][i]!, lx: i ? 24 : -316, ly: outTop - 20 },
  );
  for (const o of outs) {
    s.label(o.label, small ? 12 : 12.5, { at: [o.lx, o.ly, 6], ink: 'light', weight: 600, max: small ? 66 : 290 });
    s.rod([o.x - o.w / 2 - 12, o.y, outZ], [o.x + o.w / 2 + 12, o.y, outZ], 3.4, M.rod);
    if (small) for (const d of [-1, 1]) pillow(s, o.x + d * (o.w / 2 + 5), o.y, 6, 3, outZ - 6, { deep: 5 });
    else shaft(s, o.x - (o.w / 2 + 5) * -o.d, o.x - (o.w / 2 + 5) * o.d, o.y, 6, outZ - 6, 3.4, { w: 22, long: 26 });
  }
  const drums = new Flips(k, 2, { w: outs[0]!.w - 6, h: drumH, px: small ? 13.5 : 15.5, time: 0.8 });
  outs.forEach((o, i) => drums.at(i, o.x, o.y, outZ));

  // ------------------------------------------------------------------ what its parts say
  const cars: Region = { x: 0, y: pinY, z: barZ, w: small ? 34 : 66, h: small ? 18 : 30, name: 'Page fetcher', plain: 'It drives to the right book, takes hold of the cited page, and pulls it up.', exact: 'Retrieval: BM25 and embeddings, joined by reciprocal rank fusion' };
  const paper: Region = { x: 0, y: high - rise / 2, z: barZ + 3, w: 0, h: rise, name: 'Cited page', plain: 'The page the answer quotes from. Its number is on the red tab.', exact: () => script[line]?.source ?? '' };
  const frame: Region = { x: left, y: deckY, z: front + 8, w: headW + 8, h: railY - leadY + 12, name: 'Reading frame', plain: 'It passes along the line, and each pair of letters that agrees closes behind it.', exact: 'A quote counts only if it is in the passage word for word' };
  k.tell({ x: askX, y: askY, z: askZ + 5, w: askW, h: askH - 8, name: 'Question', plain: 'One of the saved test questions. The year in it decides which books are used.', exact: `${cases.length} of the 42 test cases are replayed here` });
  k.tell({ x: dial.x, y: dial.y, z: dial.z, w: dial.r * 2, h: dial.r * 2, name: 'Year dial', plain: 'It is set to the year in the question. Its chain moves the slide under the books.', exact: 'Year filter: only passages from that edition are searched' });
  k.tell({ x: mid, y: slideY - 1, z: 19, w: x1 - x0, h: small ? 16 : 24, name: 'Edition slide', plain: 'Its bumps lift the books of the right year and leave the others down.', exact: 'A linear cam with four places: 2024, neither, 2025, both' });
  k.tell({ x: mid, y: bookLow + bookH / 2, z: bookZ + bookD, w: x1 - x0, h: bookH, name: 'IRS publications', plain: 'Three official books on retirement plans, each in its 2024 and 2025 edition.', exact: '6 PDFs, cut into 1,822 passages with year and page' });
  k.tell(paper);
  k.tell(cars);
  k.tell({ x: mid, y: rowY[0], z: front, w: x1 - x0, h: key.h, name: 'Quoted text', plain: 'What the model claims the publication says, one letter on each block.', exact: `Shown ${cols} characters at a time` });
  k.tell({ x: mid, y: rowY[1], z: front, w: x1 - x0, h: key.h, name: 'Page text', plain: 'What the publication says, letter by letter.', exact: 'Text taken from the PDF of the edition' });
  k.tell(frame);
  k.tell({ x: outs[0]!.x, y: outs[0]!.y, z: outZ + drumH / 2, w: outs[0]!.w, h: drumH, name: 'PlanDesk', plain: 'How PlanDesk’s answer was scored. It had to quote a page.', exact: '34 of 35 answerable questions correct, 7 of 7 others declined' });
  k.tell({ x: outs[1]!.x, y: outs[1]!.y, z: outZ + drumH / 2, w: outs[1]!.w, h: drumH, name: 'Closed book', plain: 'The same model without any publications. It has no source to show.', exact: '33 of 35 correct, and 3 of 7 out-of-scope questions answered' });

  // ------------------------------------------------------------------ playing a case
  const parsed = cases.map((c) => ({
    question: c.question,
    year: /\b20\d\d\b/.exec(c.question)?.[0] ?? '',
    outcomes: c.responses.map((r) => r.outcome),
    cites: c.responses[0]!.citations.map((q): Cite => {
      const m = /Pub\. (\S+) \((\d+)\), PDF p\. (\d+)/.exec(q.source)!;
      return { book: books.findIndex((b) => b.no === m[1] && b.year === Number(m[2])), page: m[3]!, source: q.source, lines: wrap(q.quote, cols) };
    }),
  }));
  type Case = (typeof parsed)[number];
  let which = -1;
  /** every line of every quote of this case, and where it is from; and the line that is read now */
  let script: { text: string; source: string }[] = [];
  let line = -1;
  /** what happens next, step by step: each step says how many seconds the next one waits for it */
  let steps: (() => number)[] = [];
  let wait = 0;
  /** the visitor opened a case in the list: it is played until something else is asked for */
  let chosen = false;
  /** the case that comes after this one, if somebody asked for it */
  let asks = -1;
  /** what is under way is brought to its end a little sooner then, until the question turns */
  let hurried = false;
  let hurry = 1;

  const slide = new Drive(PLACES.none, SPEED.slide / step);
  const carX = new Drive(bookX(4), SPEED.along);
  const jaws = new Drive(reach.up, SPEED.up[small ? 1 : 0], 0.5);
  /** the page is in the jaws */
  let held = false;
  /** the question is turning over, and its back is not in sight yet */
  let turning = false;
  /** the head has set off along this line */
  let off = false;

  /** Print the question, with its year on a key of its own. */
  function print(c: Case): void {
    const px = small ? 13 : 16;
    const lead = small ? 16 : 18;
    const rows = wrap(c.question, small ? 47 : 84);
    let n = 0;
    rows.forEach((text, r) => {
      const y = ((rows.length - 1) / 2 - r) * lead;
      const at = text.indexOf(c.year);
      const parts = c.year && at >= 0 ? [text.slice(0, at).trim(), text.slice(at + 4).trim()] : [text];
      const wide = parts.map((t) => (t ? k.print(t, px, 550).w * px : 0));
      // (a comma after the year stays close to it)
      const tight = /^\p{P}/u.test(parts[1] ?? '') ? 4.5 : 0;
      const gap = parts.length > 1 ? k.print(c.year, px, 650).w * px + 34 - tight : 0;
      let x = -wide.reduce((a, b) => a + b, gap) / 2;
      parts.forEach((t, i) => {
        if (t) asked.print(n++, k.print(t, px, 550), px, x + wide[i]! / 2, y, 4.8);
        x += wide[i]!;
        if (i || !gap) return;
        yearKey.stretch(0, gap + tight - 20 - 18);
        yearKey.position.set(x + (gap + tight) / 2, y, 0);
        yearInk.print(0, k.print(c.year, px, 650), px, 0, 0, 9.4);
        x += gap;
      });
    });
    asked.shown = n;
  }

  /** the first column of a line, which stands in the middle */
  const pad = (text: string) => Math.floor((cols - text.length) / 2);
  /** Turn the letters to a new line, as a wave that starts at the frame, or that follows it. */
  function show(text: string, behind = false): void {
    for (let c = 0; c < cols; c++) {
      const letter = (text[c - pad(text)] ?? '').trim();
      const far = Math.abs(colX(c) - headX.x) / cell;
      opens[c] = behind ? 0.32 + (far * cell) / readSpeed : far * LETTERS;
      // (a pair opens before it turns, or its corners would touch)
      keys.show(c, letter, opens[c]! + 0.06).show(c + cols, letter, opens[c]! + 0.11);
    }
    agree.fill(0);
    off = false;
  }
  const results = (text: string[]) => text.forEach((t, i) => drums.show(i, t));

  /** The question is turned over, and behind it is this one. */
  function load(i: number): void {
    which = (i + parsed.length) % parsed.length;
    const c = parsed[which]!;
    line = -1;
    script = c.cites.flatMap((q) => q.lines.map((text) => ({ text, source: q.source })));
    // which editions the question calls for: those of its year, or all of them
    for (const b of books) b.on = !c.year || b.year === Number(c.year);
    print(c);
  }
  function hold(q: Cite): void {
    pageNo.print(0, k.print(small ? q.page : `p. ${q.page}`, tab.px, 650), tab.px, tab.x, 3 - tab.h / 2, 5.1);
    held = true;
  }

  /**
   * From one case to the next: the page goes back, the question turns over, and the next one is
   * worked through. Each step sets off a little before the one before it has come to rest.
   */
  function plan(i: number): (() => number)[] {
    const c = parsed[(i + parsed.length) % parsed.length]!;
    const place = c.year ? PLACES[c.year as '2024' | '2025'] : PLACES.both;
    const list: (() => number)[] = [];
    if (which >= 0)
      list.push(
        // (when somebody asks for it in the middle of something, that comes to its end first)
        () => Math.max(jaws.left, carX.left, headX.left, slide.left),
        () => {
          jaws.go(reach.down);
          return 0.3;
        },
        () => {
          // the frame goes back to where the next quote begins, and behind it the letters are cleared
          const back = headX.x > mid;
          show('', back);
          if (back) headX.go(left);
          return (back ? 1.6 : 1.2) - (small ? 0.4 : 0);
        },
        () => {
          yearUp.to = 0;
          slide.go(PLACES.none);
          return 0.6;
        },
      );
    list.push(
      () => {
        turning = true;
        return roll.go(roll.x + 1) / 2;
      },
      () => {
        held = turning = hurried = false;
        load(i);
        jaws.go(reach.up);
        k.say(c.year ? `It asks about ${c.year}, so only the ${c.year} editions are searched.` : 'It names no year, so both editions are searched.');
        return roll.left * 0.6;
      },
      () => {
        yearUp.to = 1;
        results([c.year ? `Searching ${c.year} editions` : 'Searching both editions', c.outcomes[1]!]);
        slide.go(place);
        return small ? 0.4 : 0.6;
      },
    );
    let n = 0;
    const checking = (at: number) => drums.show(0, `Checking line ${at + 1} of ${script.length}`);
    c.cites.forEach((q, j) => {
      const book = books[q.book]!;
      const before = c.cites[j - 1];
      const fetching = () => drums.show(0, `Fetching page ${q.page}`);
      if (before)
        list.push(() => {
          fetching();
          k.say('A second quote names a page of its own, so that is fetched too.');
          return jaws.go(reach.down) - (before.book === q.book ? EARLY : 0);
        });
      if (before && before.book !== q.book)
        list.push(() => {
          held = false;
          show('');
          return jaws.go(reach.up) * 0.55;
        });
      if (before?.book !== q.book)
        list.push(
          () => {
            if (!before) k.say(`The cited page is in Publication ${book.no}. The fetcher goes there.`);
            // (the bar is on its way down when it gets there)
            return Math.max(0, carX.go(book.x) - 0.45);
          },
          () => {
            fetching();
            return jaws.go(reach.down) - EARLY;
          },
        );
      q.lines.forEach((text, r) => {
        const at = n++;
        const last = r === q.lines.length - 1;
        list.push(() => {
          line = at;
          show(text);
          return r ? WAIT : EARLY;
        });
        // (the first letters are on their way when the jaws close on the page)
        if (!r)
          list.push(() => {
            hold(q);
            checking(at);
            k.say('The quote is compared with the page, letter by letter.');
            return jaws.go(reach.up) * 0.45;
          });
        list.push(() => {
          // to the other side, past the letters of this line and of the one that comes after it
          off = true;
          const after = script[at + 1];
          const room = after ? Math.min(pad(text), pad(after.text)) * cell : 0;
          const time = headX.go(headX.x < mid ? right - room : left + room);
          // (the page goes back while the frame is on the last stretch)
          return last && c.cites[j + 1] ? time * 0.75 : time - 0.1;
        });
        if (!last)
          list.push(() => {
            checking(at + 1);
            return CLOSE;
          });
      });
    });
    list.push(() => {
      results(c.outcomes);
      k.say(MEANS[c.outcomes[0]!] ?? 'The recorded outcome is on the drum.');
      return SHOWN;
    });
    return list;
  }

  function advance(dt: number): void {
    // each pair that agrees closes, as a zipper does behind its slider
    const text = script[line]?.text ?? '';
    const way = Math.sign(headX.to - headX.x);
    for (let c = pad(text); off && c < pad(text) + text.length; c++) if (!way || (headX.x - colX(c)) * way > headW / 2) agree[c] = 1;
    // (a question that is turning over is seen first, whatever was asked for meanwhile)
    if (asks >= 0 && !turning) {
      steps = plan(asks);
      asks = -1;
      wait = 0;
    }
    for (wait -= dt; wait <= 0; wait += steps.shift()!()) if (!steps.length) steps = plan(chosen ? which : which + 1);
  }

  // ------------------------------------------------------------------ drawing it
  function draw(f: Frame, dt: number, all: boolean): void {
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));
    ask.rotation.x = roll.step(dt, all) * Math.PI * 2;
    yearKey.position.z = -2.5 + to(yearUp) * 8;
    // (nobody sees it behind the bar: there it goes to where the next question has its year)
    yearKey.visible = !!parsed[which]?.year && Math.cos(ask.rotation.x) > -0.8;

    // the dial, the chain, the gear and the slide go together
    const at = slide.step(dt, all) * step;
    const turn = at / gear.r;
    knob.rotation.z = zero + at * ratio;
    chain.run(turn * sprocketRadius(few, link));
    slides.position.set(at, slideY, slideZ);
    gearPart.rotation.z = rolling(at - gear.x, gear.r, gear.z, -Math.PI / 2);

    // each book stands on it, and gives a little under the pointer
    const [px, py] = [f.pointer.x, f.pointer.y];
    books.forEach((b, i) => {
      const over = f.pointer.over && Math.abs(px - b.x) < bookW / 2 && py > bookLow && py < bookLow + bookH;
      b.near.to = over ? (small ? 1.5 : 3) : 0;
      const y = lifted(b.x - at) + to(b.near);
      bodies.at(i, b.x, bookLow + y, bookZ);
      for (let q = b.from; q < b.to; q++) covers.slide(q, home[q]![0], home[q]![1] + y);
      const down = yearUp.to && !b.on ? 0.5 : 0;
      if (Math.abs(b.dim - down) > 1e-3 || all) bodies.tint(i, HUE.gray, (b.dim = ease(b.dim, down, all ? 1e4 : 4, dt)));
    });

    const x = carX.step(dt, all);
    const y = jaws.step(dt, all);
    car.position.set(x, pinY, 0);
    along.rotation.x = screwTurn(x, lead);
    bar.position.y = y - pinY;
    pinPart.rotation.z = rolling(pinY - y, pin.r, pin.z, Math.PI);
    motPart.rotation.z = meshed(pinPart.rotation.z, pin.z, pin.z2, 0);
    page.visible = held;
    page.position.set(x, y, barZ);
    cars.x = x + (small ? 2 : -8);
    paper.x = x;
    paper.w = held && y > reach.down + rise / 2 ? bookW : 0;

    const read = headX.step(dt, all);
    head.position.set(read, deckY, 0);
    reads.rotation.x = screwTurn(read, lead);
    frame.x = read;
    for (let c = 0; c < cols; c++) {
      const pair = shut[c]!;
      if (opens[c]! > 0) opens[c]! -= dt;
      if (all || opens[c]! <= 0) pair.to = agree[c]!;
      const near = to(pair) * apart;
      keys.at(c, colX(c), rowY[0] - near, keyZ).at(c + cols, colX(c), rowY[1] + near, keyZ);
    }
    keys.step(dt, all);
    drums.step(dt, all);
  }

  /** The end of a case at once: the page is up, and its longest line has been read. */
  function finish(i: number): void {
    load(i);
    const c = parsed[which]!;
    const long = c.cites.flatMap((q) => q.lines.map((text) => ({ q, text }))).reduce((a, b) => (b.text.length > a.text.length ? b : a));
    line = script.findIndex((l) => l.text === long.text);
    slide.go(c.year ? PLACES[c.year as '2024' | '2025'] : PLACES.both);
    carX.go(books[long.q.book]!.x);
    jaws.go(reach.up);
    headX.go(right);
    hold(long.q);
    show(long.text);
    agree.fill(1, pad(long.text), pad(long.text) + long.text.length);
    yearUp.to = 1;
    results(c.outcomes);
    k.say(MEANS[c.outcomes[0]!]!);
    roll.go(Math.round(roll.to));
    turning = hurried = false;
    asks = -1;
    steps = [];
    wait = SHOWN;
  }

  // ------------------------------------------------------------------ the list under it
  let settled = false;
  const listEl = document.querySelector('#plandesk-demo');
  const onToggle = (e: Event) => {
    const el = e.target as HTMLDetailsElement;
    if (!el.open) return;
    const i = cases.findIndex((c) => el.id === `plandesk-${c.id}`);
    if (i < 0) return;
    chosen = hurried = true;
    asks = i;
    settled = false;
    k.wake();
  };
  listEl?.addEventListener('toggle', onToggle, true);

  return {
    update(f) {
      if (f.calm) {
        if (settled) return false;
        settled = true;
        finish(asks >= 0 ? asks : Math.max(which, 0));
        draw(f, f.dt, true);
        return false;
      }
      settled = false;
      hurry = ease(hurry, hurried ? 1.5 : 1, 2, f.dt);
      const dt = f.dt * hurry;
      advance(dt);
      draw(f, dt, false);
      return true;
    },
    press() {
      chosen = settled = false;
      hurried = true;
      asks = which + 1;
      results(['', '']);
    },
    dispose: () => listEl?.removeEventListener('toggle', onToggle, true),
  };
}

export default { ...SIZE.l, reach: [377, 50], pace: 2, begin: 1.15, build } satisfies RigModule;
