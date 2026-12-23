/**
 * What an instrument sounds like follows from how it moves. After every picture this looks at
 * where each solid part is and works out which of them have just touched something:
 *
 *  - a part that loses its speed within a moment has landed. The speed it lost is the force;
 *  - one that slows down gently and stops has been set down, and is heard only faintly;
 *  - a drum or a lever that stops turning has landed too;
 *  - a gear ticks once for every tooth that goes by.
 *
 * The shape and the material of the part decide what it sounds like (see KINDS in voice.ts), and
 * small parts sound higher than large ones. No instrument has to know about any of this. It only
 * moves, and what is heard is in step with what is seen because it is the same thing.
 *
 * (Nothing here needs a browser: tests/ear.test.mjs runs it as it is.)
 */
export type Kind = 'ball' | 'key' | 'tap' | 'tick' | 'thud' | 'flap';

export interface Hit {
  kind: Kind;
  /** 0 to 1 */
  force: number;
  /** how large the part is, in px */
  size: number;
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

/** px per second: slower than this nothing is heard, and faster than this it was put elsewhere */
const SLOW = 38;
const FAST = 7000;
/** the speed that counts at a landing is that of the last moments before it, in seconds */
const MOMENT = 0.09;
/** the speed at which a landing is as loud as it gets */
const HARD = 1500;
/** a part that was this fast, and has come down to a crawl without a blow, has been set down */
const BRISK = 45;
const CRAWL = 9;
const SETTLE = 0.45;
/** a part does not land twice within this time */
const APART = 0.07;
/** more teeth a second than this are heard as every second or third of them */
const TEETH = 21;
/** px: lamps, pins and screws are too small to be heard */
const TINY = 5;

class Body {
  readonly solid: Solid;
  readonly kind: Kind;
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
  /** the fastest it was since it last touched something */
  readonly best: Float32Array;
  /** how far it has turned since the last tooth, and how long ago it was heard */
  readonly arc: Float32Array;
  readonly since: Float32Array;
  readonly known: Uint8Array;

  constructor(solid: Solid, scale: number) {
    this.solid = solid;
    const n = solid.max;
    const { attributes: a, userData } = solid.geometry;
    const p = a.position!;
    const s = a.aSrf!;
    // (every few corners of a large solid say as much about it as all of them)
    const step = Math.max(1, Math.floor(p.count / 900));
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    let metal = 0;
    let seen = 0;
    for (let i = 0; i < p.count; i += step) {
      for (let c = 0; c < 3; c++) {
        const v = p.array[i * 3 + c]!;
        if (v < low[c]!) low[c] = v;
        if (v > high[c]!) high[c] = v;
      }
      metal += s.array[i * 4 + 1]! / 255;
      seen++;
    }
    metal /= seen;
    const size = [0, 1, 2].map((c) => (high[c]! - low[c]!) * scale);
    const middle = [0, 1, 2].map((c) => (high[c]! + low[c]!) / 2);
    // a ball has all its corners at the same distance from its middle
    const r = size[0]! / 2 / scale;
    let round = Math.abs(size[0]! - size[1]!) < size[0]! * 0.06 && Math.abs(size[0]! - size[2]!) < size[0]! * 0.06;
    for (let i = 0; round && i < p.count; i += step) {
      const d = Math.hypot(p.array[i * 3]! - middle[0]!, p.array[i * 3 + 1]! - middle[1]!, p.array[i * 3 + 2]! - middle[2]!);
      if (Math.abs(d - r) > r * 0.08) round = false;
    }
    this.size = Math.cbrt(size[0]! * size[1]! * size[2]!);
    this.reach = size.sort((q, w) => q - w)[1]! / 2;
    this.teeth = userData.teeth ?? 0;
    this.kind = round ? 'ball' : metal > 0.55 ? (this.size < 30 ? 'tick' : 'thud') : this.size < 21 ? 'key' : this.size < 62 ? 'tap' : 'thud';
    this.at = new Float32Array(n * 3);
    this.turn = new Float32Array(n * 9);
    this.way = new Float32Array(n * 3);
    this.went = new Float32Array(n);
    this.spun = new Float32Array(n);
    this.best = new Float32Array(n);
    this.arc = new Float32Array(n);
    this.since = new Float32Array(n).fill(1);
    this.known = new Uint8Array(n);
  }
}

const shown = (s: Solid): boolean => {
  for (let o: Solid['parent'] | Solid = s; o; o = o.parent) if (!o.visible) return false;
  return true;
};

const version = (s: Solid): number => {
  const { iX, iY, iZ } = s.geometry.attributes;
  return iX!.version + iY!.version + iZ!.version;
};

export class Ear {
  /** what was heard in the last picture; the list is used again for the next one */
  readonly hits: Hit[] = [];
  /** how much is rolling (balls) and how much is running along a rail, 0 to 1 */
  rolling = 0;
  sliding = 0;
  private readonly solids: readonly Solid[];
  private readonly scale: number;
  /** most parts never move, and nothing is kept of one until it does */
  private readonly bodies: (Body | null)[];
  /** the matrix and the version of its places that each part had in the last picture */
  private readonly last: Float32Array;
  private readonly version: number[];
  private readonly awake: number[];

  /** `scale` is the px a unit of the instrument takes on the page. */
  constructor(solids: readonly Solid[], scale: number) {
    this.solids = solids;
    this.scale = scale;
    this.bodies = solids.map(() => null);
    this.last = new Float32Array(solids.length * 16);
    solids.forEach((s, i) => this.last.set(s.matrixWorld.elements, i * 16));
    this.version = solids.map(version);
    this.awake = solids.map(() => 0);
  }

  /** Call this once for every picture, with the middle of the instrument on the page. */
  listen(dt: number, cx: number, cy: number): readonly Hit[] {
    this.hits.length = 0;
    this.balls = this.fastest = 0;
    this.solids.forEach((s, q) => {
      if (!this.moved(s, q)) return;
      const b = (this.bodies[q] ??= new Body(s, this.scale));
      if (b.size < TINY) return;
      if (!shown(s)) return void b.known.fill(0);
      this.follow(b, dt, cx, cy);
    });
    // (they swell and fade: nothing that rolls starts or stops at once)
    const soon = 1 - Math.exp(-dt / 0.1);
    this.rolling += (1 - Math.exp(-this.balls / 12) - this.rolling) * soon;
    this.sliding += (Math.min(1, this.fastest) - this.sliding) * soon;
    return this.hits;
  }
  private balls = 0;
  private fastest = 0;

  /** Has this part been moved since the last picture, or in it? What has just stopped has landed. */
  private moved(s: Solid, q: number): boolean {
    const v = version(s);
    let changed = v !== this.version[q];
    this.version[q] = v;
    const m = s.matrixWorld.elements;
    for (let i = 0, k = q * 16; i < 16; i++, k++) {
      const e = Math.fround(m[i]!);
      if (e !== this.last[k]) {
        this.last[k] = e;
        changed = true;
      }
    }
    if (changed) this.awake[q] = 2;
    return changed || this.awake[q]!-- > 0;
  }

  private follow(b: Body, dt: number, cx: number, cy: number): void {
    const { solid, at, turn, way, went, spun, best, arc, since, known, kind, size, reach, teeth } = b;
    const m = solid.matrixWorld.elements;
    const { x: X, y: Y, z: Z } = solid;
    const n = Math.min(solid.max, solid.geometry.instanceCount);
    const fade = Math.exp(-dt / MOMENT);
    const settle = Math.exp(-dt / SETTLE);
    // of all the copies that land in the same picture, the two hardest are heard
    let one = -1;
    let two = -1;
    let hard = 0;
    let next = 0;
    let crowd = 0;
    let flap = false;
    for (let i = 0; i < n; i++) {
      const k = i * 4;
      const j = i * 3;
      const a = X[k + 3]!;
      const c = Y[k + 3]!;
      const d = Z[k + 3]!;
      const x = m[0]! * a + m[4]! * c + m[8]! * d + m[12]!;
      const y = m[1]! * a + m[5]! * c + m[9]! * d + m[13]!;
      const z = m[2]! * a + m[6]! * c + m[10]! * d + m[14]!;
      const dx = x - at[j]!;
      const dy = y - at[j + 1]!;
      const dz = z - at[j + 2]!;
      since[i]! += dt;
      const v = Math.hypot(dx, dy, dz) / dt;
      at[j] = x;
      at[j + 1] = y;
      at[j + 2] = z;

      // how far it has turned since the last picture
      const t = i * 9;
      let bend = 0;
      let grown = false;
      const long = Math.hypot(X[k]!, Y[k]!, Z[k]!);
      const deep = Math.hypot(X[k + 2]!, Y[k + 2]!, Z[k + 2]!);
      // (a rod between two points is as long as they are apart: it turns without a sound)
      const rod = Math.abs(deep - long) > long * 0.02;
      for (let e = 0; e < 3; e++) {
        // the heading of the copy, seen through the turn of what it rides on
        const p = X[k + e]!;
        const r = Y[k + e]!;
        const w = Z[k + e]!;
        const hx = m[0]! * p + m[4]! * r + m[8]! * w;
        const hy = m[1]! * p + m[5]! * r + m[9]! * w;
        const hz = m[2]! * p + m[6]! * r + m[10]! * w;
        const o = t + e * 3;
        bend += (hx - turn[o]!) ** 2 + (hy - turn[o + 1]!) ** 2 + (hz - turn[o + 2]!) ** 2;
        if (e === 0 && known[i]) grown = Math.abs(Math.hypot(hx, hy, hz) / (Math.hypot(turn[o]!, turn[o + 1]!, turn[o + 2]!) || 1) - 1) > 0.004;
        turn[o] = hx;
        turn[o + 1] = hy;
        turn[o + 2] = hz;
      }

      if (!known[i] || z < -260 || v > FAST) {
        // it has just appeared, or was put somewhere else
        known[i] = z < -260 ? 0 : 1;
        went[i] = spun[i] = best[i] = arc[i] = 0;
        continue;
      }

      // --- going somewhere
      const along = (dx * way[j]! + dy * way[j + 1]! + dz * way[j + 2]!) / dt;
      const was = went[i]! * fade;
      let lost = 0;
      if (was > SLOW && along < was * 0.25) {
        lost = was - Math.max(0, along);
        went[i] = v;
      } else went[i] = Math.max(v, was);
      if (v > SLOW * 0.5) {
        way[j] = dx / dt / v;
        way[j + 1] = dy / dt / v;
        way[j + 2] = dz / dt / v;
        if (kind === 'ball') this.balls += (v / 800) * (size / 15);
        else if (solid.max === 1) this.fastest = Math.max(this.fastest, (v / 900) * Math.min(1, size / 60));
      }

      // --- turning
      const edge = rod || grown ? 0 : (Math.sqrt(bend / 2) / this.scale / (long || 1)) * reach;
      const spin = edge / dt;
      if (teeth) {
        const step = edge / reach;
        arc[i]! += step;
        const tooth = ((Math.PI * 2) / teeth) * Math.max(1, Math.ceil((step / dt / (Math.PI * 2 * TEETH)) * teeth));
        if (arc[i]! >= tooth) {
          arc[i]! %= tooth;
          // (the moment the tooth went by, not the picture after it: ears are better at this than eyes)
          const late = dt * (1 - Math.min(1, arc[i]! / step));
          if (spin > 6) this.hits.push({ kind: 'tick', force: 0.16 + 0.2 * Math.min(1, spin / 420), size: Math.min(26, 7 + reach * 0.22), x: x - cx, y: y - cy, late });
        }
      } else {
        const before = spun[i]! * fade;
        if (before > SLOW && spin < before * 0.25) {
          // (what turns over is light: it falls into place more softly than something as fast lands)
          if (before - spin > lost) {
            lost = (before - spin) * 0.5;
            flap = true;
          }
          spun[i] = spin;
        } else spun[i] = Math.max(spin, before);
      }

      // --- or it was set down
      const now = teeth ? v : Math.max(v, spin);
      const top = Math.max(now, best[i]! * settle);
      best[i] = top;
      const down = lost < SLOW && now < CRAWL && top > BRISK;
      if (down) lost = SLOW * 0.7 + top * 0.3;
      if (!down && lost < SLOW) continue;
      best[i] = 0;
      if (since[i]! < APART) continue;
      since[i] = 0;
      crowd++;
      if (lost > hard) [two, next, one, hard] = [one, hard, i, lost];
      else if (lost > next) [two, next] = [i, lost];
    }
    for (const [i, lost] of [
      [one, hard],
      [two, next],
    ] as const) {
      if (i < 0) continue;
      const force = Math.min(1, (lost / HARD) ** 0.75 * (1 + Math.log2(crowd) * 0.07));
      this.hits.push({ kind: flap && kind !== 'ball' ? 'flap' : kind, force, size, x: at[i * 3]! - cx, y: at[i * 3 + 1]! - cy, late: 0 });
    }
  }
}
