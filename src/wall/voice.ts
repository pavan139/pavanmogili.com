/**
 * Plays what takes.ts works out. It keeps a few takes of every voice, gives each one its place
 * left or right in the window, and puts all of them into one small, soft room.
 *
 * Working out a take costs a millisecond or so. That is done in the background, a sixteenth of the
 * time between two pictures, beginning with the parts that have just started to move, and nothing
 * at all is worked out before somebody asks for sound.
 */
import { type Contact, RATE, type Samples, type Work, depth, dice, take, thingOf } from './takes.ts';

/** takes of each voice, so that nothing is heard twice in quite the same way */
const TAKES = 3;
/** voices that are kept; the one that was not heard for the longest time goes first */
const KEPT = 110;
/** places across the window */
const ACROSS = 9;
/** How loud all of it is, and the highest peak there can be (-13 dB). What is right in front comes to
    about -18 dB: at half the volume of a phone, that is a soft keyboard on the same table. */
const LOUD = 0.55;
const CEILING = 0.22;
/** The room: how loud it is against what is heard at first hand, in dB, how many seconds it takes to
    die away, how many to answer in full, and between which tones it answers, in Hz. The highest go
    first, as they do in any room with a carpet in it. */
const ROOM = { db: -17, lasts: 0.4, swell: 0.008, from: 240, to: 3600, dark: 1300 };

/** The share of the time that goes into takes, and the least and the most of it for each picture, in
    ms (a slow machine draws fewer pictures, and does more for each). */
const SHARE = 0.06;
const [LEAST, MOST] = [1, 10];
/** how late a contact may be if its first take was not ready, in seconds */
const LATE = 0.1;
/** What is further right is a little higher, and nothing is ever at quite the same height: by so many
    half tones, at the edge of the window and by chance. */
const HIGHER = { right: 1.3, chance: 0.8 };

interface Job {
  key: string;
  work: Work<Samples>;
  /** what to do with it, and by when it is of no use any more */
  play: ((take: AudioBuffer, at: number) => void) | null;
  until: number;
}

export class Voice {
  /** everything goes through here: 0 is silence, 1 the level it is meant for */
  readonly level: GainNode;
  private readonly ctx: BaseAudioContext;
  private readonly kept = new Map<string, AudioBuffer[]>();
  private readonly places: AudioNode[] = [];
  private readonly place: (i: number) => AudioNode;
  private readonly jobs: Job[] = [];
  private readonly roll = dice(7);

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const { roll } = this;
    const filter = (type: BiquadFilterType, hz: number, q: number, gain = 0): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      f.gain.value = gain;
      return f;
    };
    const amp = (v: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };

    // The way out. The last step bends over what would be too loud, so whatever happens at once, it
    // never gets past CEILING.
    this.level = amp(0);
    const bend = ctx.createWaveShaper();
    bend.curve = Float32Array.from({ length: 4097 }, (_, i) => CEILING * Math.tanh((i / 2048 - 1) / CEILING));
    this.level
      .connect(filter('highpass', 90, 0.6))
      .connect(amp(LOUD))
      .connect(bend)
      .connect(ctx.destination);

    // (Takes are all at one rate and the browser fits them to the loudspeaker's. A room is not
    // fitted: it has to have that rate to begin with.)
    const { sampleRate: rate } = ctx;
    const walls = ctx.createConvolver();
    walls.normalize = false;
    const room = ctx.createBuffer(2, Math.ceil(rate * ROOM.lasts), rate);
    const share = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate);
    const under = share(ROOM.from);
    for (const side of [0, 1]) {
      const out = room.getChannelData(side);
      let [a, b, c, all, dull] = [0, 0, 0, 0, 0];
      for (let i = 0; i < out.length; i++) {
        const t = i / rate;
        if (i % 64 === 0) dull = share(ROOM.dark + (ROOM.to - ROOM.dark) * Math.exp((-4 * t) / ROOM.lasts));
        a += dull * (roll() * 2 - 1 - a);
        b += dull * (a - b);
        c += under * (b - c);
        const v = (b - c) * 10 ** ((-3 * t) / ROOM.lasts) * Math.min(1, t / ROOM.swell);
        out[i] = v;
        all += v * v;
      }
      const k = 10 ** (ROOM.db / 20) / Math.sqrt(all);
      for (let i = 0; i < out.length; i++) out[i] *= k;
    }
    walls.buffer = room;
    walls.connect(this.level);

    // Two ears a hand apart: what is on the right reaches the left one a little later, softer, and
    // duller.
    this.place = (i) => {
      const x = (i / (ACROSS - 1)) * 2 - 1;
      const into = amp(1);
      const both = ctx.createChannelMerger(2);
      [-x, x].forEach((far, side) => {
        const away = Math.max(0, far);
        const late = ctx.createDelay(0.002);
        late.delayTime.value = away * 0.0004;
        into
          .connect(filter('highshelf', 2600, 0, -7 * away))
          .connect(late)
          .connect(amp(0.71 * 10 ** ((far > 0 ? -5 * far : -2 * far) / 20)))
          .connect(both, 0, side);
      });
      both.connect(this.level);
      both.connect(walls);
      return into;
    };
  }

  /** Call this once for every picture: it goes on with the takes that are still missing. */
  next(now: number): void {
    const t = performance.now();
    const end = t + Math.max(LEAST, Math.min(MOST, (t - this.last) * SHARE));
    this.last = t;
    while (this.jobs.length && performance.now() < end) this.step(now);
  }
  private last = 0;

  /** Something waits to be played, and there may be no next picture: the page can stand still. */
  hurry(): void {
    if (this.busy) return;
    this.busy = true;
    const from = performance.now();
    const go = (): void => {
      const t = performance.now();
      // (a machine that has so much else to do does the rest of it in one go)
      const end = t - from > 60 ? Infinity : t + 5;
      while (this.jobs[0]?.play && performance.now() < end) this.step(this.ctx.currentTime);
      this.busy = !!this.jobs[0]?.play;
      if (this.busy) setTimeout(go);
    };
    go();
  }
  private busy = false;

  private step(now: number): void {
    const { jobs, kept } = this;
    const { key, work, play, until } = jobs[0];
    const step = work.next();
    if (!step.done) return;
    jobs.shift();
    const one = this.ctx.createBuffer(1, step.value.length, RATE);
    one.copyToChannel(step.value, 0);
    if (!kept.has(key)) kept.set(key, []);
    kept.get(key)!.push(one);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
    if (now < until) play?.(one, now + 0.004);
  }

  /** This voice is going to be needed, so there should be a first take of it. */
  prepare(c: Contact): void {
    if (!this.kept.has(voiceOf(c).key)) this.make(c);
  }

  /** One more take, when its turn comes; at once, if there is something to `play`. */
  private make(c: Contact, play: Job['play'] = null, until = 0): void {
    const { jobs } = this;
    const { key, firm } = voiceOf(c);
    const waits = jobs.findIndex((j) => j.key === key);
    if (waits >= 0 && !play) return;
    const work = waits < 0 ? take({ ...c, firm }, this.roll) : jobs.splice(waits, 1)[0].work;
    jobs[play ? 'unshift' : 'push']({ key, work, play, until });
  }

  /** One contact, at `x` across the window (-1 to 1); `bright` is 1 from close by and 0 from afar.
      Rather than later than `late` it is not played. */
  strike(c: Contact, x: number, loud: number, bright: number, at: number, late = LATE): void {
    const { ctx, roll, kept } = this;
    const { key } = voiceOf(c);
    const play = (one: AudioBuffer, at: number): void => {
      const src = ctx.createBufferSource();
      src.buffer = one;
      if (!thingOf(c.thing).tuned) src.playbackRate.value = 2 ** ((x * HIGHER.right + (roll() * 2 - 1) * HIGHER.chance) / 12);
      const gain = ctx.createGain();
      gain.gain.value = loud;
      const tone = ctx.createBiquadFilter();
      tone.frequency.value = 1100 + 8000 * bright;
      tone.Q.value = 0.3;
      const i = Math.round(((Math.max(-1, Math.min(1, x)) + 1) / 2) * (ACROSS - 1));
      src.connect(tone).connect(gain).connect((this.places[i] ??= this.place(i)));
      src.start(at);
    };
    const takes = kept.get(key);
    if (!takes?.length) return this.make(c, play, at + late);
    if (takes.length < TAKES) this.make(c);
    // (any of them but the last one played, which stands at the end)
    const [one] = takes.splice(Math.floor(roll() * Math.max(1, takes.length - 1)), 1);
    takes.push(one);
    kept.delete(key);
    kept.set(key, takes);
    play(one, at);
  }
}

/** Parts that go equally deep share their takes, and so do touches of nearly the same force. */
function voiceOf(c: Contact): { key: string; firm: number } {
  const firm = c.firm < 0.5 ? 0.3 : 0.75;
  return { key: [c.thing, c.bed, depth(c.size), c.soft, firm, c.higher].join(), firm };
}
