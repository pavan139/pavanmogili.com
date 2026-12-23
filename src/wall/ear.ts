/**
 * What an instrument sounds like follows from how it moves. After every picture this looks at
 * where each solid part is and works out which of them have just touched something:
 *
 *  - a part that loses its speed within a moment has landed. The speed it lost is the force;
 *  - one that slows down gently and stops has been set down by a careful hand;
 *  - a drum or a lever that stops turning has come to rest too;
 *  - a gear ticks once for every tooth that goes by.
 *
 * Its finish and its shape are read from its own surface and corners, so a hit says "a flat dark
 * tile was set down", and foley.ts decides what that sounds like in this instrument. No instrument
 * has to know about any of this. It only moves, and what is heard is in step with what is seen
 * because it is the same thing.
 *
 * All of it is measured in the instrument's own frame and in the units it was designed in. When the
 * page moves it, or lets it rise out of the wall, none of its parts has moved; and it sounds the
 * same in a small window as in a large one.
 *
 * (Nothing here needs a browser: tests/ear.test.mjs runs it as it is.)
 */
/** Everything is made of metal. This is how it is finished: raw, light, black, brass, or the red one. */
export type Stuff = 'steel' | 'light' | 'dark' | 'brass' | 'red';
/** ('gear' is a tooth that goes by, and 'turn' whatever came to rest by turning) */
export type Shape = 'ball' | 'block' | 'tile' | 'plate' | 'sheet' | 'rod' | 'gear' | 'turn';

export interface Hit {
  stuff: Stuff;
  shape: Shape;
  /** 0 to 1 */
  force: number;
  /** it was set down, and did not fall */
  soft: boolean;
  /** how large the part is, in units, and how many copies of it there are */
  size: number;
  copies: number;
  /** How many of them (or of the teeth of this gear) touch something in a second, just now. Those
      that move as one, like the links of a chain, count as one or two. */
  crowd: number;
  /** where it is, in px from the middle of the instrument, y upward */
  x: number;
  y: number;
  /** when it happened, in seconds after the picture before (0 if there is no telling) */
  late: number;
}

/** What it reads of a part: see Copies and Part in parts.ts. */
export interface Solid {
  readonly max: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly visible: boolean;
  readonly parent: { readonly visible: boolean; readonly parent: Solid['parent'] } | null;
  readonly matrixWorld: { readonly elements: ArrayLike<number> };
  readonly geometry: {
    readonly instanceCount: number;
    readonly attributes: Record<string, { readonly array: ArrayLike<number>; readonly count: number; readonly version: number }>;
    readonly userData: { teeth?: number };
  };
}

/** An instrument laid out for a narrow window has about this much smaller parts, and they have less
    of a way to go. They are measured as if they had their full size. */
const GROWN = 1.5;
/** units per second: slower than this nothing lands, and faster than this it was put elsewhere */
const SLOW = 38;
const FAST = 2600;
/** What lies this far behind the wall is being got ready for its next round: nobody sees it, so
    nobody hears it. For so many seconds after it came out it cannot have landed either: part of
    that move was made back there. */
const BEHIND = -30;
const OUT = 0.13;
/** the speed that counts at a landing is that of the last moments before it, in seconds */
const MOMENT = 0.09;
/** the speed at which a landing is as loud as it gets */
const HARD = 1500;
/** a part that was this fast, and has come down to a crawl without a blow, has been set down */
const BRISK = 13;
const CRAWL = 8;
const SETTLE = 1.5;
/** and it stays there: what swings is slow for a moment too, where it turns back (seconds) */
const STAYS = 0.035;
/** A set-down counts as much as a blow that took this much speed: at the least, and how much more
    if the part came fast. A turn that ends softly is always the same. */
const SET = { least: 30, more: 130, fast: 500 };
const FLAP = 70;
/** nothing turns this far from one picture to the next: it was put back by a step of its pattern */
const STEP = 0.6;
/** a part does not touch twice within this time (unless the second touch is this much harder), and
    is not set down twice within a longer one */
const APART = 0.07;
const HARDER = 1.5;
const AGAIN = 0.3;
/** copies that touch in a second, from which on they are a crowd: fewer pictures than that in
    which any of them did, and they move as one */
export const CROWD = 7;
/** more teeth a second than this are heard as every second or third of them */
const TEETH = 12;
/** lamps, pins and screws are too small to be heard */
const TINY = 5;
/** the first time a part moves its corners have to be read: no more parts than this in one picture */
const READ = 3;

/** The finish, by what a corner says: its color and how much of a metal it is, all 0 to 1. */
export function stuffOf(red: number, green: number, blue: number, metal: number): Stuff {
  if (red - blue > 0.2) return green - blue < 0.2 ? 'red' : 'brass';
  if (Math.max(red, green, blue) < 0.42) return 'dark';
  return metal > 0.95 ? 'steel' : 'light';
}

/** The shape, from the three sides of the box around a part, the shortest first. */
export function shapeOf(a: number, b: number, c: number): Shape {
  if (c > b * 3.2) return 'rod';
  if (a > b * 0.42) return 'block';
  if (b * c < 3600) return 'tile';
  return a < b * 0.05 ? 'sheet' : 'plate';
}

class Body {
  readonly solid: Solid;
  readonly stuff: Stuff;
  readonly shape: Shape;
  readonly size: number;
  /** from the axis it turns about to its edge */
  readonly reach: number;
  readonly teeth: number;
  /** what follows is kept for each copy: its place, its heading, and which way it was going */
  readonly at: Float32Array;
  readonly turn: Float32Array;
  readonly way: Float32Array;
  /** the fastest it was in the last moments, going and turning */
  readonly went: Float32Array;
  readonly spun: Float32Array;
  /** the fastest it was since it last touched something, and how long it has only crawled */
  readonly best: Float32Array;
  readonly slow: Float32Array;
  /** how far it has turned since the last tooth */
  readonly arc: Float32Array;
  /** when it touched last, and how hard */
  readonly since: Float32Array;
  readonly last: Float32Array;
  /** when it was behind the wall, or was put somewhere else */
  readonly out: Float32Array;
  readonly known: Uint8Array;
  /** its numbers in the last picture: a copy that lies still is passed over */
  readonly raw: Float32Array;
  /** landings of its copies in a second, lately, the same with no more than two in each picture,
      and when that was worked out */
  crowd = 0;
  flow = 0;
  then = 0;

  constructor(solid: Solid, grown: number) {
    this.solid = solid;
    const n = solid.max;
    const { attributes: a, userData } = solid.geometry;
    const p = a.position;
    const s = a.aSrf.array;
    const color = a.aCol?.array;
    // (every few corners of a large solid say as much about it as all of them)
    const step = Math.max(1, Math.floor(p.count / 900));
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    const share: Partial<Record<Stuff, number>> = {};
    let seen = 0;
    for (let i = 0; i < p.count; i += step) {
      for (let c = 0; c < 3; c++) {
        const v = p.array[i * 3 + c];
        if (v < low[c]) low[c] = v;
        if (v > high[c]) high[c] = v;
      }
      const k = i * 4;
      const stuff = stuffOf((color?.[k] ?? 0) / 255, (color?.[k + 1] ?? 0) / 255, (color?.[k + 2] ?? 0) / 255, s[k + 1] / 255);
      share[stuff] = (share[stuff] ?? 0) + 1;
      seen++;
    }
    const size = [0, 1, 2].map((c) => (high[c] - low[c]) * grown);
    const middle = [0, 1, 2].map((c) => (high[c] + low[c]) / 2);
    // a ball has all its corners at the same distance from its middle
    const r = size[0] / 2 / grown;
    let round = Math.abs(size[0] - size[1]) < size[0] * 0.06 && Math.abs(size[0] - size[2]) < size[0] * 0.06;
    for (let i = 0; round && i < p.count; i += step) {
      const d = Math.hypot(p.array[i * 3] - middle[0], p.array[i * 3 + 1] - middle[1], p.array[i * 3 + 2] - middle[2]);
      if (Math.abs(d - r) > r * 0.08) round = false;
    }
    // how most of it is finished; but red is only ever the part that all of this is about
    const most = (Object.keys(share) as Stuff[]).sort((q, w) => share[w]! - share[q]!);
    this.stuff = (share.red ?? 0) > seen * 0.12 ? 'red' : most[0];
    this.size = Math.cbrt(size[0] * size[1] * size[2]);
    size.sort((q, w) => q - w);
    this.reach = size[1] / 2;
    this.teeth = userData.teeth ?? 0;
    this.shape = round ? 'ball' : shapeOf(size[0], size[1], size[2]);
    this.at = new Float32Array(n * 3);
    this.turn = new Float32Array(n * 9);
    this.way = new Float32Array(n * 3);
    this.went = new Float32Array(n);
    this.spun = new Float32Array(n);
    this.best = new Float32Array(n);
    this.slow = new Float32Array(n);
    this.arc = new Float32Array(n);
    this.since = new Float32Array(n).fill(-1);
    this.last = new Float32Array(n);
    this.out = new Float32Array(n).fill(-1);
    this.known = new Uint8Array(n);
    this.raw = new Float32Array(n * 12);
  }
}

const shown = (s: Solid): boolean => {
  for (let o: Solid['parent'] | Solid = s; o; o = o.parent) if (!o.visible) return false;
  return true;
};

const version = (s: Solid): number => {
  const { iX, iY, iZ } = s.geometry.attributes;
  return iX.version + iY.version + iZ.version;
};

/** A part that has just been seen to move, and how many copies of it there are. */
export interface Fresh {
  stuff: Stuff;
  shape: Shape;
  size: number;
  copies: number;
}

export class Ear {
  /** what was heard in the last picture; the list is used again for the next one */
  readonly hits: Hit[] = [];
  /** the parts that moved in it for the first time: they will be heard soon */
  readonly fresh: Fresh[] = [];
  private readonly solids: readonly Solid[];
  /** px on the page for each unit of the instrument, and how much its parts are enlarged */
  private readonly scale: number;
  private readonly grown: number;
  /** most parts never move, and nothing is kept of one until it does */
  private readonly bodies: (Body | null)[];
  /** the matrix and the version of its places that each part had in the last picture */
  private readonly last: Float32Array;
  private readonly version: number[];
  private readonly awake: number[];
  private clock = 0;

  /** `scale` is the px a unit of the instrument takes on the page; `small`, it is laid out for a narrow one. */
  constructor(solids: readonly Solid[], scale: number, small = false) {
    this.solids = solids;
    this.scale = scale;
    this.grown = small ? GROWN : 1;
    this.bodies = solids.map(() => null);
    this.last = new Float32Array(solids.length * 16);
    solids.forEach((s, i) => this.last.set(s.matrixWorld.elements, i * 16));
    this.version = solids.map(version);
    this.awake = solids.map(() => 0);
  }

  /**
   * Call this once for every picture, with the middle of the instrument on the page, and how far it
   * has risen out of the wall: 1 when it stands there.
   */
  listen(dt: number, cx: number, cy: number, risen = 1): readonly Hit[] {
    this.hits.length = this.fresh.length = 0;
    this.clock += dt;
    let read = READ;
    this.solids.forEach((s, q) => {
      const how = this.moved(s, q);
      if (!how) return;
      let b = this.bodies[q];
      if (!b) {
        if (!read) return void (this.awake[q] = 6);
        read--;
        b = this.bodies[q] = new Body(s, this.grown);
        if (b.size >= TINY) this.fresh.push({ stuff: b.stuff, shape: b.teeth ? 'gear' : b.shape, size: b.size, copies: s.max });
      }
      if (b.size < TINY) return;
      if (!shown(s)) return void b.known.fill(0);
      this.follow(b, dt, cx, cy, risen, how === 2);
    });
    return this.hits;
  }

  /**
   * Has this part been moved since the last picture, or in the few before it (what has just
   * stopped has landed)? 2 if all of it was, 1 if only some of its copies were.
   */
  private moved(s: Solid, q: number): 0 | 1 | 2 {
    const v = version(s);
    let changed = v !== this.version[q];
    let whole = false;
    this.version[q] = v;
    const m = s.matrixWorld.elements;
    for (let i = 0, k = q * 16; i < 16; i++, k++) {
      const e = Math.fround(m[i]);
      if (e !== this.last[k]) {
        this.last[k] = e;
        changed = whole = true;
      }
    }
    if (changed) this.awake[q] = 6;
    return whole ? 2 : changed || this.awake[q]-- > 0 ? 1 : 0;
  }

  private follow(b: Body, dt: number, cx: number, cy: number, risen: number, whole: boolean): void {
    const { solid, at, turn, way, went, spun, best, slow, arc, since, last, out, known, raw, stuff, shape, size, reach, teeth } = b;
    const { clock, grown } = this;
    const unit = grown / this.scale;
    const m = solid.matrixWorld.elements;
    const { x: X, y: Y, z: Z } = solid;
    const n = Math.min(solid.max, solid.geometry.instanceCount);
    const fade = Math.exp(-dt / MOMENT);
    const settle = Math.exp(-dt / SETTLE);
    const gone = Math.exp((b.then - clock) / 0.4);
    b.crowd *= gone;
    b.flow *= gone;
    b.then = clock;
    // of all the copies that touch something in the same picture, the two hardest are heard
    let one = -1;
    let two = -1;
    let hard = 0;
    let next = 0;
    let many = 0;
    // (what each of the two did: 1 it was set down, 2 it turned)
    let how1 = 0;
    let how2 = 0;
    for (let i = 0; i < n; i++) {
      const k = i * 4;
      const j = i * 3;
      const w = i * 12;
      let same = !whole;
      let turned = whole || !known[i];
      for (let e = 0; e < 4; e++) {
        if (X[k + e] === raw[w + e] && Y[k + e] === raw[w + 4 + e] && Z[k + e] === raw[w + 8 + e]) continue;
        raw[w + e] = X[k + e];
        raw[w + 4 + e] = Y[k + e];
        raw[w + 8 + e] = Z[k + e];
        same = false;
        if (e < 3) turned = true;
      }
      if (same && known[i] && !best[i]) continue;
      const a = X[k + 3];
      const c = Y[k + 3];
      const d = Z[k + 3];
      const x = (m[0] * a + m[4] * c + m[8] * d + m[12] - cx) * unit;
      const y = (m[1] * a + m[5] * c + m[9] * d + m[13] - cy) * unit;
      const z = ((m[2] * a + m[6] * c + m[10] * d + m[14]) / risen) * unit;
      const dx = x - at[j];
      const dy = y - at[j + 1];
      const dz = z - at[j + 2];
      const v = Math.hypot(dx, dy, dz) / dt;
      at[j] = x;
      at[j + 1] = y;
      at[j + 2] = z;

      // how far it has turned since the last picture
      let bend = 0;
      let long = 1;
      if (turned) {
        long = Math.hypot(X[k], Y[k], Z[k]) || 1;
        const deep = Math.hypot(X[k + 2], Y[k + 2], Z[k + 2]);
        for (let e = 0; e < 3; e++) {
          // the heading of the copy, seen through the turn of what it rides on
          const p = X[k + e];
          const r = Y[k + e];
          const q = Z[k + e];
          const hx = m[0] * p + m[4] * r + m[8] * q;
          const hy = m[1] * p + m[5] * r + m[9] * q;
          const hz = (m[2] * p + m[6] * r + m[10] * q) / risen;
          const o = i * 9 + e * 3;
          bend += (hx - turn[o]) ** 2 + (hy - turn[o + 1]) ** 2 + (hz - turn[o + 2]) ** 2;
          // (one that grows or shrinks does not turn)
          if (e === 0 && known[i] && Math.abs(Math.hypot(hx, hy, hz) / (Math.hypot(turn[o], turn[o + 1], turn[o + 2]) || 1) - 1) > 0.004) bend = -Infinity;
          turn[o] = hx;
          turn[o + 1] = hy;
          turn[o + 2] = hz;
        }
        // (a rod between two points is as long as they are apart: it turns without a sound)
        if (bend < 0 || Math.abs(deep - long) > long * 0.02) bend = 0;
      }

      const hidden = z < BEHIND * grown;
      if (!known[i] || hidden || v > FAST) {
        // it has just appeared, or was put somewhere else
        if (hidden || known[i]) out[i] = clock;
        known[i] = hidden ? 0 : 1;
        went[i] = spun[i] = best[i] = slow[i] = arc[i] = 0;
        continue;
      }

      // --- going somewhere
      const along = (dx * way[j] + dy * way[j + 1] + dz * way[j + 2]) / dt;
      const was = went[i] * fade;
      let lost = 0;
      let how = 0;
      if (was > SLOW && along < was * 0.25) {
        lost = was - Math.max(0, along);
        went[i] = v;
      } else went[i] = Math.max(v, was);
      if (v > SLOW * 0.5) {
        way[j] = dx / dt / v;
        way[j + 1] = dy / dt / v;
        way[j + 2] = dz / dt / v;
      }

      // --- turning
      const angle = Math.sqrt(bend / 2) / this.scale / long;
      const back = angle > STEP;
      const edge = back ? 0 : angle * reach;
      const spin = edge / dt;
      if (back) {
        // (a bar that has shown its next side starts over with the first one, which looks the same)
      } else if (teeth) {
        const step = edge / reach;
        arc[i] += step;
        const tooth = ((Math.PI * 2) / teeth) * Math.max(1, Math.ceil((step / dt / (Math.PI * 2 * TEETH)) * teeth));
        if (arc[i] >= tooth) {
          arc[i] %= tooth;
          // (the moment the tooth went by, not the picture after it: ears are better at this than eyes)
          const late = dt * (1 - Math.min(1, arc[i] / step));
          if (spin > 6) this.hits.push({ stuff, shape: 'gear', force: 0.2 + 0.3 * Math.min(1, spin / 300), soft: false, size, copies: solid.max, crowd: (step / dt / (Math.PI * 2)) * teeth, x: x / unit, y: y / unit, late });
        }
      } else {
        const before = spun[i] * fade;
        if (before > SLOW && spin < before * 0.25) {
          // (what turns over is light: it falls into place more softly than something as fast lands)
          if (before - spin > lost) {
            lost = (before - spin) * 0.5;
            how = 2;
          }
          spun[i] = spin;
        } else spun[i] = Math.max(spin, before);
      }

      // --- or it was set down
      const now = teeth ? v : Math.max(v, spin);
      const top = Math.max(now, best[i] * settle);
      best[i] = same && top < 1 ? 0 : top;
      slow[i] = now < Math.min(CRAWL, top * 0.2) ? slow[i] + dt : 0;
      if (lost < SLOW && slow[i] >= STAYS && top > BRISK) {
        best[i] = 0;
        if (clock - since[i] < AGAIN) continue;
        how = !teeth && spun[i] > went[i] ? 3 : 1;
        // the faster a hand was on its way, the more of it is left at the end
        lost = how === 3 ? FLAP : SET.least + SET.more * Math.min(1, top / SET.fast) ** 0.7;
      }
      if (lost < SLOW) continue;
      best[i] = slow[i] = 0;
      if (how % 2 === 0 && clock - out[i] < OUT) continue;
      if (clock - since[i] < APART && lost < last[i] * HARDER) continue;
      since[i] = clock;
      last[i] = lost;
      many++;
      if (lost > hard) [two, next, how2, one, hard, how1] = [one, hard, how1, i, lost, how];
      else if (lost > next) [two, next, how2] = [i, lost, how];
    }
    b.crowd += many / 0.4;
    b.flow += Math.min(2, many) / 0.4;
    const crowd = b.flow > CROWD ? b.crowd : b.flow;
    for (const [i, lost, how] of [
      [one, hard, how1],
      [two, next, how2],
    ]) {
      if (i < 0) continue;
      const force = Math.min(1, (lost / HARD) ** 0.65);
      this.hits.push({ stuff, shape: how > 1 && shape !== 'ball' ? 'turn' : shape, force, soft: how % 2 === 1, size, copies: solid.max, crowd, x: at[i * 3] / unit, y: at[i * 3 + 1] / unit, late: 0 });
    }
  }
}
