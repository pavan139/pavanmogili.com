/**
 * The sound of one thing touching another. Nothing is recorded: every take is worked out from what
 * the thing is, how it is set down, and what it comes to lie on.
 *
 * The page is a machine of steel, and it sounds like the gentlest of them, a music box. A touch is
 * a soft, warm knock, and the steel answers with a note that blooms and dies away. What tells one
 * thing from another is the way it touches (a coin shivers until it lies, a latch gives way and is
 * thrown) and the steel it is made of: a tongue, a tooth of a comb, a bar, a rod, a plate.
 *
 * Four rules keep it easy on the ear:
 *  - every note, and every knock, is of one scale in which any two sound well together. Whatever
 *    happens at the same time on the page, it cannot clash;
 *  - nothing begins at once: each tone swells for a moment first, so there is no click;
 *  - there is next to nothing above 3000 Hz, where the ear is sore, only a breath;
 *  - and the body of every sound lies above 200 Hz, or the small speaker of a phone would play
 *    nothing of it but the scratch.
 *
 * A take costs a few milliseconds, so it is worked out in small steps, with a `yield` after each,
 * and whoever wants one can spread the work over several pictures.
 *
 * (Nothing here needs a browser: the tests and the measurements run it as it is.)
 */
/** (there is so little above 5000 Hz in it that half of the usual rate will do) */
export const RATE = 24_000;
export type Samples = Float32Array<ArrayBuffer>;
/** something that is worked out step by step */
export type Work<T> = Generator<undefined, T>;
/** All steps at once. */
export function done<T>(work: Work<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** The lowest note, in Hz (an F), and the scale: half tones above it, five steps to the octave. */
const LOWEST = 174.61;
const SCALE = [0, 2, 4, 7, 9];
export const pitch = (step: number): number => LOWEST * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] / 12);

/** What steel gives back: for each tone how many times higher than the note it is, how loud (dB),
    and how many seconds it takes to die away. All of it swells for `rise` ms. */
interface Steel {
  rise: number;
  tones: readonly (readonly [times: number, db: number, seconds: number])[];
  /** the breath of the touch itself, in dB, at 300, 800, 1900 and 4200 Hz */
  breath: readonly [number, number, number, number];
}
const STEELS = {
  /** a tongue cut into the lid of a steel drum, under a fingertip */
  tongue: { rise: 2.4, breath: [-30, -36, -46, -60], tones: [[1, 0, 2.3], [1.0017, -7, 1.9], [2, -8, 1.25], [3, -16, 0.75], [4.2, -29, 0.2]] },
  /** a tooth of the comb of a music box, let go by its pin */
  comb: { rise: 0.7, breath: [-44, -38, -34, -36], tones: [[1, 0, 1.15], [1.0024, -9, 0.85], [2, -20, 0.4], [6.27, -25, 0.05]] },
  /** a thick bar over a hollow, under a felt hammer */
  bar: { rise: 1.2, breath: [-34, -34, -42, -52], tones: [[1, 0, 1.5], [1.0014, -10, 1.2], [4, -18, 0.32], [10, -36, 0.05]] },
  /** a thin rod on a thread */
  rod: { rise: 0.9, breath: [-46, -42, -38, -42], tones: [[1, 0, 1.7], [1.0031, -8, 1.3], [2.667, -13, 0.6], [5.4, -27, 0.14]] },
  /** a thin plate: many tones, and none of them for long */
  plate: { rise: 0.8, breath: [-30, -28, -30, -38], tones: [[1, 0, 0.3], [1.5, -3, 0.26], [2, -6, 0.22], [2.667, -9, 0.17], [3.375, -13, 0.13], [4.5, -18, 0.08]] },
  /** a small ball */
  ball: { rise: 0.55, breath: [-34, -32, -36, -46], tones: [[1, 0, 0.11], [2, -13, 0.07], [2.76, -20, 0.03]] },
  /** the works of a watch, heard through its case */
  click: { rise: 0.45, breath: [-28, -26, -25, -33], tones: [[1, 0, 0.026], [1.5, -7, 0.016], [0.375, -5, 0.035]] },
} satisfies Record<string, Steel>;

/** touches one after another: how many ms after the one before, and how hard */
type Steps = readonly (readonly [ms: number, force: number])[];
interface Object {
  steel: keyof typeof STEELS;
  /** its notes, as steps of the scale: the lowest and the highest */
  from: number;
  to: number;
  /** how loud its note is, and how loud the knock under it, in dB */
  note: number;
  knock: number;
  /** how long its note lasts against that of others of the same steel */
  lasts?: number;
  /** how it is set down, and how it falls */
  set?: Steps;
  fall?: Steps;
  /** every touch has a note of its own, so many steps after the last one */
  run?: number;
  /** what is heard of it before it touches, gliding on its rail or on the air under it, in dB */
  glide?: number;
  /** the air in a hole that it closes: from which tone to which, in Hz, and for how many ms */
  pop?: readonly [from: number, to: number, ms: number];
}

const HAND: Steps = [[0, 0.28], [22, 1]];
const DROP: Steps = [[0, 1], [70, 0.2]];
/** At this tone, in Hz, a thing of the size of a hand is half as loud as at high ones. */
const PALM = 200;

/** What tells them apart is the steel, how high, in how many touches, and how much of a knock. */
export const THINGS = {
  // --- small and exact
  /** a piece of type set into the stick */
  type: { steel: 'comb', from: 5, to: 10, note: -3, knock: 0, lasts: 0.85, set: [[0, 0.22], [24, 1]] },
  /** a thin pin in its hole, one of many */
  pin: { steel: 'comb', from: 10, to: 14, note: 0, knock: -13, lasts: 0.4, set: [[0, 1]], fall: [[0, 1]] },
  /** a small piece of brass, such as a pin in a lock: one, two */
  brass: { steel: 'comb', from: 9, to: 13, note: 0, knock: -8, lasts: 0.6, set: [[0, 0.5], [58, 1]], fall: [[0, 0.6], [44, 1]] },
  /** a tooth of a small gear that drops behind the next */
  tooth: { steel: 'click', from: 11, to: 13, note: 0, knock: -9, set: [[0, 1]], fall: [[0, 1]] },
  /** a drum with letters on it that drops into its next notch */
  notch: { steel: 'ball', from: 6, to: 9, note: -3, knock: -2, set: [[0, 0.3], [12, 1]], fall: [[0, 0.3], [9, 1]] },
  /** a steel ball: it bounces, faster and faster */
  ball: { steel: 'ball', from: 8, to: 13, note: 0, knock: -8, set: [[0, 1], [46, 0.14]], fall: [[0, 1], [172, 0.44], [112, 0.2], [73, 0.09], [47, 0.04]] },
  /** a heavier one that lies down softly, and then touches the one next to it */
  boule: { steel: 'ball', from: 4, to: 8, note: -1, knock: -3, lasts: 1.9, set: [[0, 1], [88, 0.2]], fall: [[0, 1], [140, 0.28], [84, 0.1]] },
  /** a coin that comes to lie, faster and faster */
  coin: { steel: 'rod', from: 9, to: 13, note: 0, knock: -11, lasts: 0.3, set: [[0, 0.5], [104, 1], [76, 0.62], [55, 0.4], [40, 0.26], [29, 0.16], [21, 0.1], [15, 0.06]] },

  // --- thin and long
  /** a thin steel rod, held in the hand */
  rod: { steel: 'rod', from: 5, to: 9, note: 0, knock: -10, set: [[0, 0.25], [30, 1]] },
  /** a few laths on one rivet that close one after another */
  lath: { steel: 'bar', from: 4, to: 9, note: 0, knock: -7, lasts: 0.35, run: 1, set: [[0, 0.45], [74, 0.75], [68, 1], [80, 0.4]], fall: [[0, 0.6], [60, 1], [66, 0.4]] },
  /** a length of chain let down link by link */
  chain: { steel: 'ball', from: 6, to: 11, note: -3, knock: -3, run: -1, set: [[0, 0.4], [46, 0.6], [34, 0.42], [51, 1], [37, 0.5], [54, 0.26]], fall: [[0, 0.7], [33, 1], [38, 0.45], [47, 0.2]] },
  /** thin sheets that come down on their own air */
  shim: { steel: 'plate', from: 6, to: 10, note: -5, knock: -5, lasts: 0.75, glide: -15, set: [[0, 0.35], [19, 1], [17, 0.28]] },
  /** the blades of a shutter: across, and shut */
  blade: { steel: 'bar', from: 4, to: 8, note: -2, knock: -4, lasts: 0.6, glide: -12, set: [[0, 0.24], [42, 1]] },

  // --- flat
  /** a flat piece of steel that comes to lie on another */
  plate: { steel: 'plate', from: 3, to: 7, note: 0, knock: -3, set: [[0, 0.4], [33, 1], [20, 0.26]] },
  /** a ring, held on one side until it lies */
  ring: { steel: 'rod', from: 5, to: 9, note: 0, knock: -7, lasts: 0.7, set: [[0, 0.45], [96, 1], [67, 0.4], [47, 0.2], [33, 0.1]] },
  /** the lid of a tin that closes on its own air */
  lid: { steel: 'plate', from: 2, to: 6, note: -4, knock: -3, pop: [330, 220, 46], set: [[0, 0.25], [37, 1]] },
  /** a thick plate let down flat, on its own cushion of air */
  slab: { steel: 'tongue', from: 1, to: 5, note: -4, knock: 0, lasts: 0.85, glide: -17, set: [[0, 0.18], [40, 1]] },

  // --- blocks and weights
  /** two blocks ground so flat that they glide along each other before they hold */
  gauge: { steel: 'bar', from: 3, to: 7, note: -1, knock: -3, lasts: 0.5, glide: -14, set: [[0, 0.14], [48, 1]] },
  /** a brass weight that is put on a scale */
  weight: { steel: 'tongue', from: 3, to: 7, note: -3, knock: -1, lasts: 0.6, set: [[0, 0.28], [38, 1]] },
  /** a turned peg that sinks into a hole it just fits: first the air, then the end of the hole */
  peg: { steel: 'tongue', from: 4, to: 8, note: -4, knock: -7, lasts: 0.4, pop: [196, 392, 42], set: [[0, 0.16], [44, 1]] },
  /** a weighted piece on a felt foot: one edge, and the other */
  pawn: { steel: 'bar', from: 2, to: 6, note: -4, knock: -1, lasts: 0.5, set: [[0, 0.5], [56, 1]] },
  /** steel on a foot of rubber */
  puck: { steel: 'tongue', from: 0, to: 4, note: -5, knock: 0, lasts: 0.35, set: [[0, 0.26], [40, 1]] },
  /** something heavy made of iron, let down slowly */
  iron: { steel: 'tongue', from: 0, to: 3, note: -3, knock: -1, set: [[0, 0.22], [36, 1]] },

  // --- mechanisms
  /** the key of a heavy machine on a soft spring: a light touch on the way, then its stop */
  key: { steel: 'click', from: 6, to: 8, note: -10, knock: 0, set: [[0, 0.2], [26, 1]], fall: [[0, 0.26], [17, 1]] },
  /** a latch or a switch: it gives way, and then its spring throws it */
  latch: { steel: 'click', from: 8, to: 11, note: -2, knock: -2, set: [[0, 0.34], [43, 1]], fall: [[0, 0.34], [36, 1]] },
  /** the bolt of a safe: it runs in oil, and stands */
  bolt: { steel: 'tongue', from: 0, to: 4, note: -4, knock: 0, lasts: 0.5, glide: -14, set: [[0, 0.26], [48, 0.34], [38, 1]] },
  /** a plug, or the knife of a big switch, that is pressed between two springs */
  plug: { steel: 'bar', from: 2, to: 6, note: -3, knock: 0, lasts: 0.4, glide: -17, set: [[0, 0.28], [56, 1]] },

  // --- hardly anything but a note
  tongue: { steel: 'tongue', from: 0, to: 12, note: 0, knock: -20, set: [[0, 1]], fall: [[0, 1]] },
  tine: { steel: 'comb', from: 5, to: 14, note: 0, knock: -24, set: [[0, 1]], fall: [[0, 1]] },
  /** a deep steel cup with a ball in it */
  cup: { steel: 'tongue', from: 0, to: 0, note: 0, knock: -2, pop: [262, 175, 90], set: [[0, 1], [128, 0.16], [80, 0.07]], fall: [[0, 1], [128, 0.16], [80, 0.07]] },
} satisfies Record<string, Object>;
export type Thing = keyof typeof THINGS;
/** (the same without what TypeScript knows of each single one) */
export const thingOf = (name: Thing): Object => THINGS[name];

/** What it comes to lie on gives the knock its body: how deep it is, as a step of the scale, how
    long it lasts, and how soft it is. */
interface Ground {
  step: number;
  lasts: number;
  soft: number;
}
export const GROUNDS = {
  felt: { step: 0, lasts: 0.8, soft: 1.8 },
  leather: { step: 2, lasts: 1, soft: 1.3 },
  rubber: { step: -1, lasts: 0.65, soft: 2.1 },
  /** a steel case lined with thin wood */
  chest: { step: 3, lasts: 1.35, soft: 1 },
  /** the case of a machine: hollow, of sheet steel */
  case: { step: 4, lasts: 1.15, soft: 0.8 },
  /** a thick steel plate on feet */
  plate: { step: 5, lasts: 0.85, soft: 0.7 },
  /** the pan of a scale: thin, and hung up */
  pan: { step: 6, lasts: 1.6, soft: 0.7 },
  /** a small tray held in the hand */
  stick: { step: 3, lasts: 0.8, soft: 0.9 },
  /** a steel tube that stands on end */
  tube: { step: 1, lasts: 1.7, soft: 0.9 },
} satisfies Record<string, Ground>;
export type Bed = keyof typeof GROUNDS;
/** The tones of a knock, in the way of those of STEELS. */
const KNOCK = [[0.5, -14, 0.15], [1, 0, 0.14], [1.5, -2, 0.11], [2.25, -5, 0.085], [3, -10, 0.06], [4.5, -20, 0.035]] as const;
const THUD = [-22, -27, -38, -56] as const;

/** Numbers that look random and are the same every time. */
export function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const db = (v: number): number => 10 ** (v / 20);

/** Noise around four tones, made once and read from another place each time. */
const COLORS = [300, 800, 1900, 4200];
const LONG = 1 << 14;
let noise: Float32Array[] | undefined;
function* colors(): Work<Float32Array[]> {
  if (noise) return noise;
  const roll = dice(5);
  const all: Float32Array[] = [];
  for (const hz of COLORS) {
    const out = new Float32Array(LONG);
    const w = (2 * Math.PI * hz) / RATE;
    const r = Math.exp(-w / 2.2);
    const c = 2 * r * Math.cos(w);
    let y1 = 0;
    let y2 = 0;
    let sum = 0;
    for (let i = -500; i < LONG; i++) {
      const y = c * y1 - r * r * y2 + roll() * 2 - 1;
      y2 = y1;
      y1 = y;
      if (i < 0) continue;
      out[i] = y;
      sum += y * y;
      if (i % 4000 === 0) yield;
    }
    const k = 1 / Math.sqrt(sum / LONG);
    for (let i = 0; i < LONG; i++) out[i] *= k;
    all.push(out);
    yield;
  }
  return (noise = all);
}

export interface Contact {
  thing: Thing;
  bed: Bed;
  /** of the part, in the units of its instrument: what is larger is deeper */
  size: number;
  /** it was set down, and did not fall */
  soft: boolean;
  /** 0 to 1: a light touch swells longer and is duller than a firm one */
  firm: number;
  /** its note, as a step of the scale */
  step: number;
}

/** Larger things knock deeper: by so many steps of the scale. */
export const depth = (size: number): number => Math.max(-3, Math.min(3, Math.round(Math.log2(40 / size) * 1.6)));

/** The longest that anything lasts, in seconds. */
const LASTS = 2.4;

/** One take of a contact. No two are the same, and all are about equally loud. */
export function* take(c: Contact, roll: () => number): Work<Samples> {
  const airs = yield* colors();
  const S: Object = THINGS[c.thing];
  const { rise, tones, breath }: Steel = STEELS[S.steel];
  const G: Ground = GROUNDS[c.bed];
  const near = (x: number, by: number) => x * (1 + (roll() * 2 - 1) * by);
  const steps: Steps = c.soft ? (S.set ?? HAND) : (S.fall ?? S.set ?? DROP);
  const gentle = 1.7 * 0.45 ** c.firm;
  const out = new Float32Array(Math.ceil(RATE * LASTS));
  const n = out.length;

  /** A tone that swells for `rise` ms and has died away after so many seconds. */
  const sing = (from: number, hz: number, loud: number, seconds: number, rise: number): void => {
    const w = (2 * Math.PI * hz) / RATE;
    // (what is no larger than a hand can hardly give back a low tone)
    const amp = loud / (1 + (PALM / hz) ** 2);
    if (w > 2.2 || amp < 1e-4) return;
    const c2 = 2 * Math.cos(w);
    const at = roll() * 0.6;
    let a = Math.sin(at - w);
    let b = Math.sin(at);
    const fall = 10 ** (-3 / (seconds * RATE));
    const up = Math.exp(-1000 / (rise * RATE));
    const end = Math.min(n, from + Math.ceil(seconds * 1.2 * RATE));
    let e = amp;
    let u = 1;
    for (let i = from; i < end; i++) {
      const s = c2 * b - a;
      a = b;
      b = s;
      u *= up;
      e *= fall;
      out[i] += s * e * (1 - u) * (1 - u);
    }
  };
  /** Noise that swells for `rise` ms and falls for `fall` ms. */
  const puff = (from: number, band: number, amp: number, rise: number, fall: number): void => {
    if (amp < 1e-4) return;
    const x = airs[band];
    let o = Math.floor(roll() * LONG);
    const up = Math.exp(-1000 / (rise * RATE));
    const down = Math.exp(-1000 / (fall * RATE));
    const end = Math.min(n, from + Math.ceil((fall * 6 + rise * 3) * 0.001 * RATE));
    let e = amp;
    let u = 1;
    for (let i = from; i < end; i++) {
      u *= up;
      e *= down;
      out[i] += x[o] * e * (1 - u) * (1 - u);
      o = (o + 1) & (LONG - 1);
    }
  };

  // when it touches, and how hard
  let at = 0.002 + (S.glide === undefined || !c.soft ? 0 : 0.03);
  const touches = steps.map(([ms, force]) => {
    at += near(ms, 0.14) / 1000;
    return { from: Math.round(at * RATE), force: force === 1 ? 1 : near(force, 0.2) };
  });
  const main = touches.find((t) => t.force === 1) ?? touches[0];

  // --- its note
  const loud = db(S.note);
  for (const [i, { from, force }] of touches.entries()) {
    const hz = pitch(c.step + (S.run ?? 0) * i);
    // (what is lower lasts longer)
    const long = (S.lasts ?? 1) * (440 / hz) ** 0.4;
    const swell = rise * gentle * (1.4 - 0.4 * force);
    for (const [times, v, seconds] of tones) {
      // (a light touch reaches the high tones less)
      const amp = loud * force * db(v) * near(1, 0.14) * force ** (Math.log2(Math.max(1, times)) * 0.35) * c.firm ** (Math.log2(Math.max(1, times)) * 0.18);
      sing(from, hz * times, amp, Math.min(LASTS, seconds * long * (times < 1.1 ? 1 : near(1, 0.1))), swell);
    }
    breath.forEach((v, band) => puff(from, band, loud * force * db(v) * near(1, 0.25), swell * 0.7, 3 + 3 / (band + 1)));
    yield;
  }

  // --- the knock under it
  const deep = pitch(G.step + depth(c.size));
  const under = db(S.knock);
  for (const { from, force } of touches) {
    for (const [times, v, seconds] of KNOCK) {
      const hz = deep * times;
      // (the softer the ground, the less there is of the high ones)
      const amp = under * force * db(v - Math.max(0, Math.log2(hz / 330)) * 5 * (G.soft - 0.6)) * near(1, 0.2);
      sing(from, hz * near(1, 0.004), amp, seconds * G.lasts * near(1, 0.12), 1.3 * G.soft * gentle);
    }
    THUD.forEach((v, band) => puff(from, band, under * force * db(v - band * 4 * (G.soft - 0.6)) * near(1, 0.25), 1.4 * G.soft * gentle, 9 / (1 + band * 0.5)));
    yield;
  }

  // --- what is heard of it on the way
  if (S.glide !== undefined && c.soft) {
    const long = Math.min(90, (main.from / RATE) * 1000);
    const from = Math.max(0, main.from - Math.ceil(long * 0.001 * RATE));
    for (const band of [0, 1]) puff(from, band, db(S.glide - 9 - band * 5) * near(1, 0.2), long * 0.4, long * 0.3);
    yield;
  }
  if (S.pop) {
    const [low, high, ms] = S.pop;
    const long = near(ms, 0.12) * 0.001 * RATE;
    let turn = 0;
    for (let i = 0; main.from + i < n && i < long * 5; i++) {
      turn += (2 * Math.PI * (high + (low - high) * Math.exp((-3 * i) / long))) / RATE;
      out[main.from + i] += 0.55 * Math.sin(turn) * (1 - Math.exp(-i / (0.0022 * RATE))) ** 2 * Math.exp((-1.6 * i) / long);
    }
    yield;
  }
  return finish(out, 0.1);
}

/** Makes it as loud as `want`, rounds off what stands out, and cuts it where it has died away. */
export function finish(x: Float32Array, want: number): Samples {
  const k = want / loudness(x);
  for (let i = 0; i < x.length; i++) x[i] = TOP * Math.tanh((x[i] * k) / TOP);
  let end = x.length;
  while (end > 1 && Math.abs(x[end - 1]) < 0.0004) end--;
  const tail = Math.min(end, Math.ceil(RATE * 0.03));
  const out = x.slice(0, end) as Samples;
  for (let i = 0; i < end; i++) out[i] *= Math.min(1, (end - i) / tail);
  return out;
}
const TOP = 0.42;

/** About how loud it sounds: that of its loudest tenth of a second, and low tones count for less. */
export function loudness(x: Float32Array): number {
  const a = Math.exp((-2 * Math.PI * 200) / RATE);
  const wide = Math.round(RATE * 0.1);
  const y = new Float32Array(x.length);
  let last = 0;
  let v = 0;
  let sum = 0;
  let most = 0;
  for (let i = 0; i < x.length; i++) {
    v = a * (v + x[i] - last);
    last = x[i];
    y[i] = v * v;
    sum += y[i] - (y[i - wide] ?? 0);
    most = Math.max(most, sum);
  }
  return Math.sqrt(most / (0.02 * RATE));
}
