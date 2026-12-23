/**
 * The sounds. Nothing is recorded: each one is a small solid being struck, worked out when the
 * sound is switched on. The blow is a push that lasts as long as the two things stay in touch, a
 * little noise comes with it, and the few tones the solid has ring on for some thousandths of a
 * second. They are made to be heard from close by and at a low level. All of them are short, a
 * light touch is duller than a firm one, and no two are the same.
 *
 * With headphones each one comes from where its part is on the page.
 */
import type { Hit, Kind } from './ear';

interface Struck {
  /** how long the two things touch, in ms, and how loud the blow itself is */
  blow: readonly [ms: number, loud: number];
  /** the tones it rings with: Hz, how loud, and the ms in which each falls to a third */
  rings: readonly (readonly [hz: number, loud: number, ms: number])[];
  /** the noise of the contact: from and to which Hz, how loud, and how long */
  breath: readonly [low: number, high: number, loud: number, ms: number];
  /** a second and lighter touch: after how many ms, and how loud */
  again?: readonly [ms: number, loud: number];
  /** the size in px of the part that sounds exactly like this, and how much its size matters */
  size: number;
  bend: number;
  loud: number;
}

const KINDS: Record<Kind, Struck> = {
  // two balls touching: nearly all of it is the blow, and the tray under them gives a little body
  ball: {
    blow: [0.3, 1],
    rings: [[540, 0.16, 13], [1280, 0.3, 8], [2350, 0.46, 5], [3900, 0.4, 3], [5900, 0.2, 1.8]],
    breath: [2600, 9000, 0.12, 0.9],
    size: 13,
    bend: 0.4,
    loud: 0.62,
  },
  // a small key that comes to its stop
  key: {
    blow: [0.74, 0.6],
    rings: [[212, 0.4, 24], [398, 0.62, 19], [790, 0.62, 12], [1480, 0.44, 7], [2700, 0.26, 4], [4300, 0.1, 2.4]],
    breath: [1300, 6500, 0.3, 2.2],
    again: [7, 0.24],
    size: 16,
    bend: 0.36,
    loud: 0.62,
  },
  // a tile laid down
  tap: {
    blow: [0.66, 0.6],
    rings: [[264, 0.36, 28], [540, 0.8, 20], [1060, 0.7, 12], [1980, 0.44, 7], [3300, 0.22, 4], [5100, 0.08, 2.4]],
    breath: [1000, 6500, 0.26, 2.6],
    size: 34,
    bend: 0.4,
    loud: 0.6,
  },
  // one tooth of a gear going past the next, and dropping behind it
  tick: {
    blow: [0.26, 0.9],
    rings: [[760, 0.16, 8], [1780, 0.42, 5], [3050, 0.5, 3.4], [4700, 0.34, 2.2]],
    breath: [2400, 9500, 0.18, 0.8],
    again: [3.6, 0.45],
    size: 16,
    bend: 0.36,
    loud: 0.44,
  },
  // something heavy that comes to rest
  thud: {
    blow: [2.4, 0.5],
    rings: [[92, 0.6, 52], [158, 0.9, 42], [305, 0.8, 27], [590, 0.44, 15], [1180, 0.2, 8], [2300, 0.07, 4]],
    breath: [300, 3000, 0.2, 5],
    size: 90,
    bend: 0.28,
    loud: 0.7,
  },
  // the side of a drum falling into its place
  flap: {
    blow: [0.5, 0.42],
    rings: [[310, 0.22, 16], [720, 0.42, 10], [1480, 0.4, 6], [2700, 0.28, 3.6], [4300, 0.12, 2.2]],
    breath: [1100, 6000, 0.62, 3.6],
    again: [9, 0.22],
    size: 32,
    bend: 0.32,
    loud: 0.5,
  },
};
/** versions of each, so that nothing is heard twice in quite the same way */
const TAKES = 6;
const LENGTH = 0.3;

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

/** Noise between two frequencies. */
function band(rate: number, low: number, high: number, roll: () => number): () => number {
  const a = 1 - Math.exp((-2 * Math.PI * high) / rate);
  const b = 1 - Math.exp((-2 * Math.PI * low) / rate);
  let p = 0;
  let p2 = 0;
  let q = 0;
  return () => {
    p += a * (roll() * 2 - 1 - p);
    p2 += a * (p - p2);
    q += b * (p2 - q);
    return p2 - q;
  };
}

type Samples = Float32Array<ArrayBuffer>;

/** One take of a sound: the push drives every tone the solid has, and is heard itself. */
function struck(rate: number, s: Struck, roll: () => number): Samples {
  const n = Math.ceil(rate * LENGTH);
  const out = new Float32Array(n);
  const [ms, loud] = s.blow;
  const [low, high, airy, long] = s.breath;
  const push = new Float32Array(Math.ceil(rate * 0.05));
  const touches: [number, number][] = [[0, 1]];
  if (s.again) touches.push([(s.again[0] * (0.75 + roll() * 0.5)) / 1000, s.again[1] * (0.6 + roll() * 0.7)]);
  const air = band(rate, low, high, roll);
  for (const [at, k] of touches) {
    const T = (ms * (0.88 + roll() * 0.24)) / 1000;
    const from = Math.round(at * rate);
    for (let i = 0; i < T * rate; i++) {
      const w = (i / rate / T) * Math.PI;
      push[from + i]! += k * Math.sin(w) ** 2;
      // (what reaches the ear of the push is how fast it changes)
      out[from + i]! += k * loud * Math.sin(2 * w);
    }
    const tail = Math.min(n - from, Math.ceil((rate * long * 8) / 1000));
    for (let i = 0; i < tail; i++) {
      const t = i / rate;
      const v = k * airy * 3 * air() * Math.exp((-t * 1000) / long) * (1 - Math.exp(-t / 0.0003));
      out[from + i]! += v;
      if (from + i < push.length) push[from + i]! += v * 0.25;
    }
  }
  const ring = new Float32Array(n);
  for (const [hz, a, fall] of s.rings) {
    // struck a little off the middle each time, a tone comes out stronger or weaker
    const w = (2 * Math.PI * hz * (1 + (roll() - 0.5) * 0.05)) / rate;
    const r = Math.exp(-1000 / (fall * (0.85 + roll() * 0.3) * rate));
    const c = 2 * r * Math.cos(w);
    const d = r * r;
    let y1 = 0;
    let y2 = 0;
    let top = 0;
    const end = Math.min(n, Math.ceil((rate * (fall * 9 + 50)) / 1000));
    for (let i = 0; i < end; i++) {
      const y = c * y1 - d * y2 + (push[i] ?? 0);
      y2 = y1;
      y1 = y;
      ring[i] = y;
      top = Math.max(top, Math.abs(y));
    }
    const k = (a * (0.65 + roll() * 0.6)) / (top || 1);
    for (let i = 0; i < end; i++) out[i]! += ring[i]! * k;
  }
  // (each take ends at nothing, and all of them are equally strong)
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const tail = Math.ceil(rate * 0.03);
  for (let i = 0; i < n; i++) out[i]! *= Math.min(1, (n - i) / tail) / peak;
  return out;
}

/** Balls rolling in a tray: tiny touches, too close together to be told apart. It runs round. */
function rolling(rate: number, roll: () => number): Samples {
  const n = Math.ceil(rate * 2.6);
  const out = new Float32Array(n);
  for (let g = 0; g < 1500; g++) {
    const at = Math.floor(roll() * n);
    const fall = 0.002 + 0.0045 * roll();
    const w = (2 * Math.PI * (320 + 1300 * roll() * roll())) / rate;
    const r = Math.exp(-1 / (fall * rate));
    const c = r * Math.cos(w);
    const s = r * Math.sin(w);
    let x = 0;
    let y = 0.15 + 0.85 * roll() ** 4;
    const m = Math.ceil(rate * fall * 7);
    for (let i = 0; i < m; i++) {
      out[(at + i) % n]! += x;
      [x, y] = [x * c + y * s, y * c - x * s];
    }
  }
  return level(out, 0.1);
}

/** A carriage running along its rail. */
function sliding(rate: number, roll: () => number): Samples {
  const n = Math.ceil(rate * 2.2);
  const lap = Math.ceil(rate * 0.2);
  const air = band(rate, 160, 1100, roll);
  const raw = Float32Array.from({ length: n + lap }, air);
  const out = raw.slice(0, n);
  // (the end is blended into the beginning, so it runs round without a seam)
  for (let i = 0; i < lap; i++) out[i] = raw[i]! * Math.sqrt(i / lap) + raw[n + i]! * Math.sqrt(1 - i / lap);
  return level(out, 0.1);
}

function level(out: Samples, rms: number): Samples {
  let sum = 0;
  for (const v of out) sum += v * v;
  const k = rms / Math.sqrt(sum / out.length);
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

/** where a sound can come from: this many places across the window, and two above each other */
const ACROSS = 7;

interface Lane {
  gain: GainNode;
  tone: BiquadFilterNode;
}

export class Voice {
  /** everything goes through here: 0 is silence, 1 the level it is meant for */
  readonly level: GainNode;
  private readonly takes = {} as Record<Kind, AudioBuffer[]>;
  private readonly places: AudioNode[] = [];
  private readonly room: GainNode;
  private readonly balls: Lane;
  private readonly slide: Lane;
  private readonly roll = dice(7);
  private last: AudioBuffer | null = null;

  constructor(
    private readonly ctx: BaseAudioContext,
    /** place the sounds in space, for two ears; without it they are only left or right */
    space: boolean,
  ) {
    const rate = ctx.sampleRate;
    const { roll } = this;
    const buffer = (...data: Samples[]): AudioBuffer => {
      const b = ctx.createBuffer(data.length, data[0]!.length, rate);
      data.forEach((d, c) => b.copyToChannel(d, c));
      return b;
    };
    for (const kind of Object.keys(KINDS) as Kind[]) this.takes[kind] = Array.from({ length: TAKES }, () => buffer(struck(rate, KINDS[kind], roll)));

    // the way out: nothing sharp, nothing sudden, and not much of it
    this.level = ctx.createGain();
    const soft = ctx.createBiquadFilter();
    soft.type = 'peaking';
    soft.frequency.value = 3400;
    soft.Q.value = 0.7;
    soft.gain.value = -2.5;
    const top = ctx.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = 10_000;
    top.Q.value = 0.4;
    const hold = ctx.createDynamicsCompressor();
    hold.threshold.value = -13;
    hold.knee.value = 9;
    hold.ratio.value = 6;
    hold.attack.value = 0.001;
    hold.release.value = 0.12;
    const out = ctx.createGain();
    out.gain.value = 0.38;
    this.level.connect(soft).connect(top).connect(hold).connect(out).connect(ctx.destination);

    // a small room with soft walls
    this.room = ctx.createGain();
    this.room.gain.value = 0.13;
    const walls = ctx.createConvolver();
    const ear = () => {
      const n = Math.ceil(rate * 0.24);
      const out = new Float32Array(n);
      const air = band(rate, 160, 2100, roll);
      for (let i = 0; i < n; i++) out[i] = air() * Math.exp(-i / rate / 0.036) * Math.min(1, i / rate / 0.006);
      for (const [t, a] of [[0.0067, 0.42], [0.0109, 0.3], [0.0171, 0.22], [0.0248, 0.15]] as const) out[Math.floor((t + roll() * 0.0024) * rate)]! += a;
      return out;
    };
    walls.buffer = buffer(ear(), ear());
    this.room.connect(walls).connect(this.level);

    for (let i = 0; i < ACROSS * 2; i++) {
      const x = ((i % ACROSS) / (ACROSS - 1)) * 2 - 1;
      const up = i < ACROSS ? 1 : -1;
      if (space) {
        // an arm's length away, on an arc in front of the listener
        const p = ctx.createPanner();
        p.panningModel = 'HRTF';
        p.rolloffFactor = 0;
        p.positionX.value = Math.sin(x * 1.05);
        p.positionY.value = up * 0.3;
        p.positionZ.value = -Math.cos(x * 1.05);
        p.connect(this.level);
        this.places.push(p);
      } else {
        const p = ctx.createStereoPanner();
        p.pan.value = x * 0.7;
        p.connect(this.level);
        this.places.push(p);
      }
    }

    const lane = (data: Samples): Lane => {
      const src = ctx.createBufferSource();
      src.buffer = buffer(data);
      src.loop = true;
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.Q.value = 0.3;
      tone.frequency.value = 400;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(tone).connect(gain).connect(this.level);
      src.start();
      return { gain, tone };
    };
    this.balls = lane(rolling(rate, roll));
    this.slide = lane(sliding(rate, roll));
  }

  /** One contact. `x` and `y` are its place in the window, -1 to 1, y upward. */
  strike(h: Hit, x: number, y: number, loud: number, at: number): void {
    const s = KINDS[h.kind];
    const { ctx, roll } = this;
    const takes = this.takes[h.kind];
    let take = takes[Math.floor(roll() * takes.length)]!;
    if (take === this.last) take = takes[(takes.indexOf(take) + 1) % takes.length]!;
    this.last = take;
    const src = ctx.createBufferSource();
    src.buffer = take;
    src.playbackRate.value = Math.max(0.55, Math.min(1.8, (s.size / h.size) ** s.bend)) * (0.965 + roll() * 0.07);
    // a light touch is dull, a firm one bright
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.Q.value = 0.2;
    tone.frequency.value = 1700 + 9000 * h.force ** 0.8;
    const gain = ctx.createGain();
    gain.gain.value = s.loud * loud * (0.1 + 0.9 * h.force ** 0.8);
    const across = Math.round(((Math.max(-1, Math.min(1, x)) + 1) / 2) * (ACROSS - 1));
    src.connect(tone).connect(gain).connect(this.places[across + (y >= 0 ? 0 : ACROSS)]!);
    gain.connect(this.room);
    src.start(at);
  }

  /** How much is rolling and sliding just now, each 0 to 1. */
  run(balls: number, slide: number, at: number): void {
    for (const [lane, v, loud, low, high] of [
      [this.balls, balls, 0.1, 500, 1900],
      [this.slide, slide, 0.055, 260, 900],
    ] as const) {
      lane.gain.gain.setTargetAtTime(v < 0.004 ? 0 : v * loud, at, 0.05);
      lane.tone.frequency.setTargetAtTime(low + high * v, at, 0.05);
    }
  }
}
