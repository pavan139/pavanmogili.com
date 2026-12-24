/**
 * The sound of the page, fetched when somebody asks for it. It listens to the instruments in the
 * window (ear.ts), looks up what their parts are heard as (foley.ts), gives each contact its note,
 * and lets a few of them be played (voice.ts).
 *
 * A few: one or two a second at the most, so each can ring out. The instrument in the middle of
 * the window, or under the pointer, is in front, and the ones around it are faint. What an
 * instrument is about comes first, and small things keep out of its way. Whatever repeats itself
 * gets softer and is left out now and then, so there are phrases and rests and never a clock. And
 * while the page is scrolled the instruments keep still: only the lift in the margin is heard.
 */
// (with their endings, because the tests run this file as it is)
import { CROWD, Ear, type Hit, type Solid } from './ear.ts';
import { type Heard, SILENT, askedBy, bedOf, heardAs } from './foley.ts';
import { type Contact, type Thing, thingOf } from './takes.ts';
import { Voice } from './voice.ts';

/**
 * Nearly everything is heard because it moves. But a tune, or a thing that touches something while
 * all of it swings, cannot be left to that. For these an instrument asks itself, in the picture in
 * which it touches:
 *
 *     this.kit.note?.(3, x, y);
 *     this.kit.note?.('cup', x, y, 0.8);
 *
 * A number is a note: 0 is the lowest, and every step after it the next one of a scale on which
 * any two sound well together. A name is one of the THINGS in takes.ts, on the ground of this
 * instrument. `x` and `y` are its place in the instrument; `force` is 1 if not given, and 0.1 a
 * whisper. (There is no `note` before somebody has asked for sound.)
 */
export type Note = (what: number | Thing, x: number, y: number, force?: number) => void;

/** An instrument in the window: what it is made of, and its place on the page in px. */
export interface Near {
  /** the file name of the instrument */
  readonly name: string;
  readonly kit: {
    readonly solids: readonly Solid[];
    readonly scale: number;
    readonly small?: boolean;
    /** (its height tells how far the instrument has risen out of the wall) */
    readonly root?: { readonly scale: { readonly z: number } };
    note?: Note;
  };
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
/** The window on the page in px, and the pointer if it is over it. */
export interface View {
  top: number;
  width: number;
  height: number;
  pointer: { x: number; y: number } | null;
}

/** contacts a second in the long run, and how many of them can come close together */
const RATE = 1.25;
const ONCE = 2.5;
/** a detail is only played when there is this much room left for it */
const ROOM = 1.7;
/** and not within this time after something that matters, in seconds */
const HUSH = 0.25;
/** what was just heard is fresh again after about this many seconds */
const FRESH = 3;
/** Things that land close on each other die away, instead of hammering: each one is softer by so
    many dB for every one that was heard within about this many seconds before it. */
const CLOSE = { within: 0.4, db: -2.5 };
/** Of a great many that land, one can be told from the rest now and then: this many seconds apart,
    and how loud, in dB. */
const CLOSER = { from: 0.45, to: 1.6, db: -6 };
/** A wheel is only heard while it goes slowly. The faster its teeth go by the softer they are (dB),
    up to this many a second. So it is the last few that are heard, one by one, as it stops. */
const WHIR = { from: 2, to: 7, db: -26 };
/** Wheels that run in each other tick at the same time: no more than one tooth in so many seconds. */
const TICK = 0.12;
/** Who has a lot to say says it more softly. An instrument is as loud as it is meant to be when it
    is heard this much (a single contact counts 1, over the last seconds), and is moved half of the
    way there, by this many dB at the most. */
const EVEN = { over: 6, much: 3, by: 3 };
/** from the middle of the window: at this share of the way to its edge an instrument is half as loud */
const HALF = 0.24;
/** What runs down the whole page beside all the others (the lift) is always as near as this. */
const ASIDE = 0.4;
/** The page runs past at so many px a second: the instruments are half as loud, and it takes them
    so many seconds to begin again once it stands. */
const PASSING = 420;
const AGAIN = 0.7;
/** One leans in to listen: from left to right an instrument takes at least this share of the window. */
const WIDE = 0.6;

/** How loud what was asked for is, in dB: a note, and a thing. */
const NOTES = -1;
const THING = 0;
const gain = (db: number): number => 10 ** (db / 20);
/** what is softer than this is not worth the trouble */
const FAINT = gain(-44);

/** Which of its notes, by its place from left (-1) to right (1): what is further right is higher. */
function noteOf(thing: Thing, x: number, stray = 0): number {
  const { from, to } = thingOf(thing);
  return Math.max(from, Math.min(to, Math.round(from + (to - from) * (0.5 + x * 0.42) + stray)));
}

/** What to play for a note that was asked for: a tongue of steel, or the thing itself. */
function asked(name: string, what: number | Thing): Contact {
  const usual = { size: 40, soft: false, firm: 0.3 };
  if (typeof what === 'string') return { ...usual, thing: what, bed: bedOf(name), step: noteOf(what, 0) };
  return { ...usual, thing: 'tongue', bed: 'chest', step: what };
}

/** What is kept of an instrument while it is near. */
interface Listened {
  ear: Ear;
  near: number;
  /** how often each thing was heard lately, and its last note */
  tired: Map<Thing, number>;
  last: number;
  /** teeth that went by, and when the next one can be heard */
  teeth: number;
  tick: number;
  /** when the next one of a crowd can be told from the rest */
  closer: number;
  /** how much of it was heard lately, and what that does to its level */
  heard: number;
  level: number;
  /** what it has asked for since the last picture */
  asked: { what: number | Thing; x: number; force: number }[];
}
interface Wanted {
  hit: Hit;
  as: Heard;
  from: Listened;
  /** from left to right: in the window, and in its instrument */
  x: number;
  at: number;
  near: number;
  weight: number;
}

export class Sound {
  private readonly ctx: BaseAudioContext;
  private readonly voice: Voice;
  private readonly known = new WeakMap<object, Listened>();
  private readonly wanted: Wanted[] = [];
  /** contacts that may still be played; time fills it up again */
  private left = ONCE;
  private hushed = 0;
  /** how many were just heard */
  private just = 0;
  private on = false;
  /** where the page was in the last picture, and how much it stands still: 0 to 1 */
  private top = 0;
  private still = 1;
  private marked = 0;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.voice = new Voice(ctx);
    for (const what of ['down', 'up'] as const) this.voice.prepare(touchOf(what, 0));
  }

  /** On, or off (it goes out softly). */
  turn(on: boolean, now = this.ctx.currentTime): void {
    this.on = on;
    this.voice.level.gain.setTargetAtTime(on ? 1 : 0, now, on ? 0.01 : 0.08);
  }

  /** After every picture: what has touched since the one before? */
  listen(dt: number, all: readonly Near[], view: View, now = this.ctx.currentTime): void {
    const { wanted, voice } = this;
    voice.next(now);
    wanted.length = 0;
    this.left = Math.min(ONCE, this.left + dt * RATE);
    this.just *= Math.exp(-dt / CLOSE.within);
    const { pointer, top, width: W, height: H } = view;
    const stands = 1 / (1 + ((top - this.top) / dt / PASSING) ** 2);
    this.top = top;
    this.still += (stands - this.still) * (1 - Math.exp(-dt / (stands < this.still ? 0.05 : AGAIN)));
    const aside = (n: Near) => n.h > H * 2;
    const chosen = pointer && all.find((n) => !aside(n) && pointer.x > n.x && pointer.x < n.x + n.w && pointer.y > n.y && pointer.y < n.y + n.h);
    for (const n of all) {
      const e = this.known.get(n.kit) ?? this.meet(n);
      const cx = n.x + n.w / 2;
      const cy = n.y + n.h / 2;
      // how far it is from where the visitor looks, as a share of the way to the edge of the window
      const dx = Math.max(0, Math.abs(cx - W / 2) - n.w / 2) / (W / 2);
      const dy = Math.max(0, Math.abs(cy - top - H * 0.48) - n.h / 2) / (H / 2);
      const away = chosen ? (n === chosen ? 0 : 0.5 + Math.hypot(dx, dy) / 2) : Math.hypot(dx, dy);
      const near = aside(n) ? ASIDE : 1 / (1 + (away / HALF) ** 2);
      e.near += (near - e.near) * (1 - Math.exp(-dt / 0.25));
      const close = e.near * (aside(n) ? 1 : this.still ** 2);
      for (const [k, v] of e.tired) e.tired.set(k, v * Math.exp(-dt / FRESH));
      e.heard *= Math.exp(-dt / EVEN.over);
      e.level = gain(Math.max(-EVEN.by, Math.min(EVEN.by, -6 * Math.log10((e.heard + 0.5) / EVEN.much))));
      const { root, scale } = n.kit;
      const wide = aside(n) ? 1 : Math.max(1, (WIDE * W) / n.w);
      const across = (x: number) => (cx + x * wide) / (W / 2) - 1;
      const hits = e.ear.listen(dt, cx, -cy, root ? Math.max(1e-3, root.scale.z / scale) : 1);
      // (what an instrument asks for itself is a tune, and a tune goes on while the page is moved)
      for (const { what, x, force } of e.asked) voice.strike(asked(n.name, what), across(x * scale), e.near * gain(typeof what === 'number' ? NOTES : THING) * force, 1, now + 0.004);
      e.asked.length = 0;
      // what has begun to move is going to be heard: time to work out its sound, in all its notes
      for (const f of e.ear.fresh) {
        const { thing, bed, loud } = heardAs(n.name, f);
        const { from, to } = thingOf(thing);
        if (loud > SILENT) for (let step = from; step <= to; step++) voice.prepare({ thing, bed, size: f.size, soft: f.shape !== 'gear', firm: 0.3, step });
      }
      for (const hit of hits) {
        // what lies outside of the window is not heard
        const out = Math.max(Math.abs((cx + hit.x) / (W / 2) - 1), Math.abs((cy - hit.y - top) / (H / 2) - 1));
        const near = close * Math.max(0, Math.min(1, (1.25 - out) / 0.25));
        if (near < 0.03) continue;
        const as = heardAs(n.name, hit);
        if (as.loud <= SILENT) continue;
        const w: Wanted = { hit, as, from: e, x: across(hit.x), at: Math.max(-1, Math.min(1, hit.x / (n.w / 2))), near, weight: near * gain(as.loud) * (0.2 + hit.force) };
        if (hit.shape === 'gear') this.tooth(w, now);
        else if (hit.crowd > CROWD) this.oneOfMany(w, now);
        else wanted.push(w);
      }
    }
    wanted.sort((a, b) => b.weight - a.weight);
    let last: Wanted | null = null;
    for (const w of wanted) if (this.choose(w, last, now)) last = w;
  }

  /** An instrument that has come near for the first time. */
  private meet(n: Near): Listened {
    const e: Listened = { ear: new Ear(n.kit.solids, n.kit.scale, n.kit.small), near: 0, tired: new Map(), last: NaN, teeth: 0, tick: 0, closer: 0, heard: EVEN.much, level: 1, asked: [] };
    this.known.set(n.kit, e);
    n.kit.note = (what, x, _y, force = 1) => void (this.on && e.asked.push({ what, x, force }));
    // (what is asked for must not be late, so all of it is worked out ahead)
    for (const what of askedBy(n.name)) this.voice.prepare(asked(n.name, what));
    return e;
  }

  /** Is this one played? What matters nearly always is, a detail only when there is room for it. */
  private choose(w: Wanted, last: Wanted | null, now: number): boolean {
    const { hit, as, from, near } = w;
    const front = as.loud > -3.5;
    const tired = from.tired.get(as.thing) ?? 0;
    if (this.left < (last || !front ? ROOM : 1) || (!front && now < this.hushed)) return false;
    if (Math.random() * (1 + (tired / (front ? 3.5 : 1.3)) ** 2) > 1) return false;
    if (front) this.hushed = now + HUSH;
    // (a set-down is all in the hand, a fall in the speed: both are measured against their usual)
    const force = hit.soft ? (hit.force / 0.14) ** 0.5 : (hit.force / 0.35) ** 0.45;
    const loud = as.loud - tired * 1.2 + this.just * CLOSE.db + (Math.random() - 0.5) * 2 - (last ? 5 : 0);
    // (a detail hardly takes anything away from what comes after it)
    this.just += gain(Math.min(0, as.loud));
    // two that land in the same picture are played one after the other, like a chord on a harp
    this.play(w, near * gain(loud) * force, now + 0.004 + (last ? 0.05 + Math.random() * 0.06 : 0));
    return true;
  }

  private play(w: Wanted, loud: number, at: number): void {
    const { hit, as, from: e, near } = w;
    this.left--;
    e.tired.set(as.thing, (e.tired.get(as.thing) ?? 0) + 1);
    if (loud < FAINT) return;
    // no note comes twice in a row
    let step = noteOf(as.thing, w.at, (Math.random() - 0.5) * 2.4);
    const { from, to } = thingOf(as.thing);
    if (step === e.last && to > from) step += step === to ? -1 : step === from ? 1 : Math.random() < 0.5 ? 1 : -1;
    e.last = step;
    // (counted as if it was heard from up close: what is far away does not get louder for it)
    e.heard += (loud / near) ** 2;
    const firm = hit.soft ? hit.force * 2.2 : 0.3 + hit.force * 0.7;
    this.voice.strike({ thing: as.thing, bed: as.bed, size: hit.size, soft: hit.soft, firm, step }, w.x, loud * e.level, near * (0.5 + 0.5 * firm), at);
  }

  /** A tooth goes by. No two of a wheel are cut quite alike, they come and go as it turns (it never
      runs quite true), and the longer it runs, the less of it is heard: it must not be a clock. */
  private tooth({ hit, as, from: e, x, near }: Wanted, now: number): void {
    if (now + hit.late < e.tick) return;
    e.tick = now + hit.late + TICK;
    const tired = e.tired.get(as.thing) ?? 0;
    e.tired.set(as.thing, tired + 0.3);
    const cut = Math.sin(++e.teeth * 2.4) * 2 + Math.sin(e.teeth * 0.43) * 4;
    const whir = WHIR.db * Math.max(0, Math.min(1, (hit.crowd - WHIR.from) / (WHIR.to - WHIR.from)));
    const loud = near * gain(as.loud + cut + whir - tired * 1.5);
    if (loud < FAINT) return;
    const { from, to } = thingOf(as.thing);
    this.voice.strike({ ...as, size: hit.size, soft: false, firm: 0.3, step: from + (e.teeth % (to - from + 1)) }, x, loud, near * 0.4, now + 0.004 + hit.late);
  }

  /** One of a great many. All of them together would be a rustle, so it is one now and then. */
  private oneOfMany(w: Wanted, now: number): void {
    const { as, from: e, near } = w;
    if (now < e.closer || now < this.hushed || this.left < ROOM) return;
    if (e.closer) this.play(w, near * gain(as.loud + CLOSER.db + (Math.random() - 0.5) * 4), now + 0.004);
    e.closer = now + CLOSER.from + Math.random() * (CLOSER.to - CLOSER.from);
  }

  /** One of the page's own controls was touched, at `x` from left to right in the window, -1 to 1. */
  touch(what: Touch, x: number, now = this.ctx.currentTime): void {
    if (what === 'mark') {
      if (now < this.marked) return;
      this.marked = now + 0.09;
    }
    this.voice.strike(touchOf(what, x), x, gain(TOUCH[what].loud), 0.7, now + 0.002, 2);
    this.voice.hurry();
  }
}

/** A key goes down or comes up, a slider passes a mark, a letter of a heading is pushed in. */
export type Touch = 'down' | 'up' | 'mark' | 'letter';
/** The letters of a heading and the marks of a slider are played like an instrument, low to high. */
const TOUCH: Record<Touch, { loud: number; thing: Thing; soft: boolean; size: number }> = {
  down: { loud: -4, thing: 'key', soft: false, size: 46 },
  up: { loud: -15, thing: 'key', soft: true, size: 18 },
  mark: { loud: -11, thing: 'tine', soft: false, size: 17 },
  letter: { loud: -3, thing: 'tongue', soft: false, size: 64 },
};
function touchOf(what: Touch, x: number): Contact {
  const { thing, soft, size } = TOUCH[what];
  return { thing, soft, size, bed: 'leather', firm: 0.3, step: noteOf(thing, x) };
}
