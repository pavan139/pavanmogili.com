/**
 * The sound of one thing touching another.
 *
 * It begins with a recording: a key that goes down, a switch, a latch, a lock, each taken several
 * times from close by (scripts/recordings.py says whose they are). A part of an instrument is
 * heard as one of them, played slower, because what is larger is deeper and takes its time; with
 * its highs rounded off; and in as many touches as it needs to come to rest. What it comes to lie
 * on answers for a moment in its own tone, and that is all of it.
 *
 * Four rules keep it easy on the ear:
 *  - nothing rings. A touch is dry and close, and over after a tenth of a second or so;
 *  - it is warm: there is little above 3000 Hz, where the ear is sore, only as much as it takes to
 *    hear what it is made of;
 *  - its body lies above 200 Hz, or the small speaker of a phone would play nothing of it but the
 *    scratch;
 *  - and no two are alike: each time it is another take, a little faster or slower.
 *
 * A take costs a fraction of a millisecond. It is still worked out in small steps, with a `yield`
 * after each, so that whoever wants many of them can spread the work over several pictures.
 *
 * (Nothing here needs a browser: the tests and the measurements run it as it is.)
 */
import index from '../generated/recordings.json' with { type: 'json' };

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

export type Recording = keyof typeof index;
const recorded = {} as Record<Recording, Samples[]>;

/** Takes in the recordings: a byte for each sample, with finer steps where it is soft. */
export function unpack(file: ArrayBuffer): void {
  const CURVE = 5.5;
  const value = Float32Array.from({ length: 256 }, (_, i) => (Math.sign(i - 128) * (Math.exp((Math.abs(i - 128) / 127) * CURVE) - 1)) / (Math.exp(CURVE) - 1));
  let at = 0;
  for (const [name, lengths] of Object.entries(index))
    recorded[name as Recording] = lengths.map((n) => {
      const bytes = new Int8Array(file, at, n);
      at += n;
      return Float32Array.from(bytes, (b) => value[b + 128]);
    });
}

/** touches one after another: how many ms after the one before, and how hard */
type Steps = readonly (readonly [ms: number, force: number])[];
interface Object {
  /** the recording, how fast it is played (0.5 is an octave deeper), and the tone, in Hz, above
      which there is less and less of it */
  of: Recording;
  speed: number;
  to: number;
  /** a second one that goes along with it: how fast, how loud (dB), and how many ms later */
  and?: readonly [of: Recording, speed: number, db: number, ms: number];
  /** how it is set down, and how it falls: in one touch, if nothing is said */
  set?: Steps;
  fall?: Steps;
  /** every touch is higher than the last one, by so many half tones */
  run?: number;
  /** it has a note, and keeps to it */
  tuned?: boolean;
}
const ONCE: Steps = [[0, 1]];

/** What tells them apart is what was recorded, how large it seems, and in how many touches it comes to rest. */
export const THINGS = {
  // --- small and exact
  /** a piece of type set into the stick */
  type: { of: 'uhk-soft:down', speed: 1, to: 5000 },
  /** a thin pin in its hole, one of many */
  pin: { of: 'raddy-medium:down', speed: 0.78, to: 3200 },
  /** a small piece of brass, such as a pin in a lock */
  brass: { of: 'lock-closed:down', speed: 0.56, to: 2800 },
  /** a tooth of a small gear that drops behind the next */
  tooth: { of: 'raddy-low:up', speed: 1.1, to: 4000 },
  /** a drum with letters on it that drops into its next notch */
  notch: { of: 'synth-off:down', speed: 1, to: 4000 },
  /** a steel ball: it bounces, faster and faster */
  ball: { of: 'treadmill-pitched:up', speed: 0.92, to: 4400, set: [[0, 1], [58, 0.16]], fall: [[0, 1], [150, 0.42], [98, 0.19], [64, 0.09]] },
  /** a heavier one that lies down softly, and then touches the one next to it */
  boule: { of: 'treadmill-pitched:up', speed: 0.58, to: 3000, set: [[0, 1], [92, 0.2]], fall: [[0, 1], [132, 0.28], [84, 0.1]] },
  /** a coin that comes to lie, faster and faster */
  coin: { of: 'treadmill-sharp:up', speed: 0.95, to: 3800, set: [[0, 0.5], [92, 1], [68, 0.6], [50, 0.38], [37, 0.24], [27, 0.14]] },

  // --- thin and long
  /** a thin steel rod, held in the hand */
  rod: { of: 'treadmill-flinty:down', speed: 0.62, to: 4200, set: [[0, 0.22], [30, 1]] },
  /** a few laths on one rivet that close one after another */
  lath: { of: 'hi75-soft:up', speed: 0.8, to: 4200, run: 1.5, set: [[0, 0.45], [62, 0.75], [57, 1], [66, 0.4]], fall: [[0, 0.6], [50, 1], [56, 0.4]] },
  /** a length of chain let down link by link */
  chain: { of: 'raddy-high:down', speed: 0.62, to: 4000, run: -0.7, set: [[0, 0.4], [42, 0.6], [31, 0.42], [46, 1], [34, 0.5], [49, 0.26]], fall: [[0, 0.7], [30, 1], [35, 0.45], [43, 0.2]] },
  /** thin sheets that come down on their own air */
  shim: { of: 'asus-kbd-soft:up', speed: 1.1, to: 4000 },
  /** the blades of a shutter: across, and shut */
  blade: { of: 'camera-latch:down', speed: 0.85, to: 3600 },

  // --- flat
  /** a flat piece of steel that comes to lie on another */
  plate: { of: 'hi75-hard:up', speed: 0.62, to: 3600, and: ['halo-space:up', 0.7, -7, 6] },
  /** a ring, held on one side until it lies */
  ring: { of: 'sd-clicky:down', speed: 0.72, to: 4200, set: [[0, 0.45], [86, 1], [60, 0.4], [42, 0.2], [30, 0.1]] },
  /** the lid of a tin that closes on its own air */
  lid: { of: 'popper-empty:up', speed: 0.6, to: 3400 },
  /** a thick plate let down flat, on its own cushion of air */
  slab: { of: 'uhk-space:down', speed: 0.52, to: 2800, and: ['asus-kbd-medium:down', 0.75, -6, 5] },

  // --- blocks and weights
  /** two blocks ground so flat that they glide along each other before they hold */
  gauge: { of: 'hi75-space:up', speed: 0.7, to: 3800 },
  /** a brass weight that is put on a scale */
  weight: { of: 'led-blacklight:down', speed: 0.7, to: 3400 },
  /** a turned peg that sinks into a hole it just fits: first the air, then the end of the hole */
  peg: { of: 'heated-blanket:up', speed: 0.8, to: 3000, set: [[0, 0.3], [46, 1]] },
  /** a weighted piece on a felt foot: one edge, and the other */
  pawn: { of: 'uhk-space:down', speed: 0.7, to: 3200, set: [[0, 0.4], [54, 1]] },
  /** steel on a foot of rubber */
  puck: { of: 'low-thumps:up', speed: 1.15, to: 2400, and: ['uhk-soft:up', 0.8, -14, 2] },
  /** something heavy made of iron, let down slowly */
  iron: { of: 'asus-kbd-hard:down', speed: 0.6, to: 2800, and: ['low-thumps:down', 0.8, -8, 4] },

  // --- mechanisms
  /** the key of a heavy machine on a soft spring */
  key: { of: 'uhk-medium:down', speed: 0.85, to: 4000 },
  /** and the same key on its way up */
  lift: { of: 'uhk-medium:up', speed: 0.85, to: 3600 },
  /** a latch or a switch: it gives way, and then its spring throws it */
  latch: { of: 'guitar-toggle-off:up', speed: 0.72, to: 3500 },
  /** the bolt of a safe: it runs in oil, and stands */
  bolt: { of: 'asus-kbd-space:up', speed: 0.55, to: 3000, and: ['low-thumps:down', 0.7, -9, 8], set: [[0, 0.24], [62, 1]] },
  /** a plug, or the knife of a big switch, that is pressed between two springs */
  plug: { of: 'ergo-mx:down', speed: 0.7, to: 3600 },

  // --- what is played like an instrument
  /** a tongue of steel with a hand on it: the one thing here that has a note, for a moment */
  tongue: { of: 'sd-resonant:up', speed: 0.7, to: 2800, tuned: true },
  /** one step of a wheel that has a detent for each */
  tine: { of: 'hi75-knob:down', speed: 1, to: 4400 },
  /** a deep steel cup with a ball in it */
  cup: { of: 'popper-empty:up', speed: 0.5, to: 2800, and: ['low-thumps:up', 0.7, -3, 3], set: [[0, 1], [128, 0.16], [80, 0.07]], fall: [[0, 1], [128, 0.16], [80, 0.07]] },
} satisfies Record<string, Object>;
export type Thing = keyof typeof THINGS;
/** (the same without what TypeScript knows of each single one) */
export const thingOf = (name: Thing): Object => THINGS[name];

/** What it comes to lie on answers in one or two tones: how high, in Hz, for how many ms, and how
    loud against the touch itself, in dB. And what is soft takes some of the highs away. */
interface Ground {
  tones: readonly (readonly [hz: number, ms: number, db: number])[];
  soft: number;
}
export const GROUNDS = {
  felt: { tones: [[210, 26, -15]], soft: 0.66 },
  leather: { tones: [[240, 32, -14]], soft: 0.8 },
  rubber: { tones: [[190, 22, -14]], soft: 0.66 },
  /** a steel case lined with thin wood */
  chest: { tones: [[320, 52, -11], [650, 34, -16]], soft: 0.9 },
  /** the case of a machine: hollow, of sheet steel */
  case: { tones: [[430, 46, -12], [1120, 26, -16]], soft: 1 },
  /** a thick steel plate on feet */
  plate: { tones: [[860, 42, -13], [2050, 22, -18]], soft: 1 },
  /** the pan of a scale: thin, and hung up */
  pan: { tones: [[1180, 80, -14]], soft: 1 },
  /** a small tray held in the hand */
  stick: { tones: [[590, 28, -12]], soft: 0.95 },
  /** a steel tube that stands on end */
  tube: { tones: [[280, 60, -11], [840, 44, -13]], soft: 0.9 },
} satisfies Record<string, Ground>;
export type Bed = keyof typeof GROUNDS;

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

/** The few notes there are: steps of a scale in which any two sound well together, in half tones. */
const SCALE = [0, 2, 4, 7, 9];
export const note = (step: number): number => Math.floor(step / 5) * 12 + SCALE[((step % 5) + 5) % 5];

export interface Contact {
  thing: Thing;
  bed: Bed;
  /** of the part, in the units of its instrument: what is larger is deeper */
  size: number;
  /** it was set down, and did not fall */
  soft: boolean;
  /** 0 to 1: a light touch is duller than a firm one */
  firm: number;
  /** how much higher than usual, in half tones */
  higher: number;
}

/** Larger things are deeper: by so many half tones. */
export const depth = (size: number): number => Math.max(-3, Math.min(3, Math.round(Math.log2(40 / size) * 1.6)));

/** The longest that anything lasts, in seconds. */
const LASTS = 0.9;

/** One take of a contact. No two are the same, and all are about equally loud. */
export function* take(c: Contact, roll: () => number): Work<Samples> {
  const S: Object = THINGS[c.thing];
  const G: Ground = GROUNDS[c.bed];
  const near = (x: number, by: number) => x * (1 + (roll() * 2 - 1) * by);
  const steps: Steps = c.soft ? (S.set ?? ONCE) : (S.fall ?? S.set ?? ONCE);
  const all = new Float32Array(Math.ceil(RATE * LASTS));
  let last = 0;

  /** One of the takes of a recording, so many times as fast, with less and less of it above `to`. */
  const play = (name: Recording, from: number, speed: number, loud: number, to: number): void => {
    const takes = recorded[name];
    const x = takes[Math.floor(roll() * takes.length)];
    // (two poles at the same place, which is as gentle as it gets)
    const share = 1 - Math.exp((-2 * Math.PI * Math.min(to, RATE * 0.4)) / RATE);
    let a = 0;
    let b = 0;
    const end = Math.min(all.length - from, Math.ceil(x.length / speed) + 60);
    last = Math.max(last, from + end);
    for (let i = 0; i < end; i++) {
      const at = i * speed;
      const k = Math.floor(at);
      const q = at - k;
      const [p0, p1, p2, p3] = [x[k - 1] ?? 0, x[k] ?? 0, x[k + 1] ?? 0, x[k + 2] ?? 0];
      const v = p1 + 0.5 * q * (p2 - p0 + q * (2 * p0 - 5 * p1 + 4 * p2 - p3 + q * (3 * (p1 - p2) + p3 - p0)));
      a += share * (v - a);
      b += share * (a - b);
      all[from + i] += b * loud;
    }
  };

  const pitch = 2 ** ((c.higher + depth(c.size) * 0.9) / 12);
  const stray = S.tuned ? 0.002 : 0.05;
  const bright = S.to * G.soft * (0.66 + 0.3 * c.firm);
  let at = 0;
  for (const [i, [ms, force]] of steps.entries()) {
    at += (near(ms, 0.12) / 1000) * RATE;
    const hard = force === 1 ? 1 : near(force, 0.2);
    const speed = near(S.speed * pitch * 2 ** (((S.run ?? 0) * i) / 12), stray);
    // (a lighter touch is duller, too)
    const to = bright * (0.55 + 0.45 * Math.sqrt(hard));
    play(S.of, Math.round(at), speed, hard, to);
    if (S.and) play(S.and[0], Math.round(at + (S.and[3] / 1000) * RATE), near(S.and[1] * pitch, 0.02), hard * db(S.and[2]), to);
    yield;
  }

  // what it lies on is set going by the touch, and answers
  const out = all.subarray(0, Math.min(all.length, last + Math.ceil(RATE * 0.09)));
  const n = out.length;
  const dry = loudness(out);
  const wet = new Float32Array(n);
  for (const [hz, ms, v] of G.tones) {
    const w = (2 * Math.PI * near(hz, 0.02)) / RATE;
    const r = 10 ** (-3 / ((ms / 1000) * RATE * 1.5));
    const c2 = 2 * r * Math.cos(w);
    let a = 0;
    let b = 0;
    for (let i = 0; i < n; i++) {
      const y = out[i] + c2 * a - r * r * b;
      b = a;
      a = y;
      wet[i] = y;
    }
    const k = (db(v) * dry) / loudness(wet);
    for (let i = 0; i < n; i++) out[i] += wet[i] * k;
    yield;
  }
  return finish(out);
}

/** How loud a take is, and its highest peak: what is very short stays a little softer. */
export const LEVEL = 0.022;
export const PEAK = 0.3;

/** Makes it as loud as the others, and cuts it where it has died away. */
export function finish(x: Float32Array): Samples {
  let top = 0;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const k = Math.min(LEVEL / loudness(x), PEAK / top);
  let end = x.length;
  while (end > 1 && Math.abs(x[end - 1] * k) < 0.0003) end--;
  const tail = Math.min(end, Math.ceil(RATE * 0.012));
  const out = x.slice(0, end) as Samples;
  for (let i = 0; i < end; i++) out[i] *= k * Math.min(1, (end - i) / tail);
  return out;
}

/** About how loud it sounds: that of its loudest tenth of a second, and low tones count for less. */
export function loudness(x: Float32Array): number {
  const a = Math.exp((-2 * Math.PI * 250) / RATE);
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
  return Math.sqrt(most / wide) || 1e-9;
}
