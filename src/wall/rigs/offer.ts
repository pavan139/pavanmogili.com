/**
 * The offer: a sign that is let down on two wires and asks whether the page may be heard.
 *
 * It carries a loudspeaker made of rings. While it waits, one slow ripple after another runs from
 * the middle to the rim, and a steel ball lies at the rim behind a red latch. When the sound is
 * switched on the cup in the middle rings, and the ripple runs out through the rings and on across
 * the page. The latch opens, the rings sink into a funnel, and the ball rolls in, over one ring
 * after another. All the while the sign is pulled up again: whoever has answered wants to go on.
 *
 * The words and the two buttons are in the page (see offer() in src/page/render.ts). They are drawn
 * here, and the buttons are kept exactly over their keys.
 */
import type { V2 } from '../build';
import { circle, rrect, soften } from '../build';
import type { Copies } from '../parts';
import { clamp, type Frame, type Kit, mix, ramp, type Rig, type RigModule, seenAt, Spring } from '../rig';
import { Group } from '../solid';
import { HUE, M, type Surf } from '../surf';

/** the ball, how far it is from one ring to the next, and how thick a ring is */
const BALL = 10;
const PITCH = 12.8;
const ROUND = 5.5;
/** the cup in the middle */
const CUP = 17;
/** how far the middle of the funnel lies below its rim */
const DEEP = 50;
/** how far a ring rises on one side and sinks on the other as it turns */
const TILT = 21;
/** thickness of the sign, and how far the can of the loudspeaker stands out behind it */
const THICK = 34;
const CAN = 25;
/** the sign is laid out for a phone below this width (.offer in page.css) */
const NARROW = 360;
/** the ball lies here, as an angle, and rolls clockwise */
const START = 2.2;

/** how many times faster than the seconds in this file it goes */
const PACE = 1.7;
/** seconds after "yes": the cup rings, the latch opens, and the ball starts */
const RINGS = 0.14;
const OPENS = 0.05;
const ROLLS = 0.3;
/** seconds after an answer until the sign begins to rise, and until it is out of the window */
const STAYS = { yes: 0.5, no: 0.12 };
const RISES = 1.15;
/** how long the ball stays in the outermost groove, and what share of that in each one after it */
const FIRST = 0.5;
const LESS = 0.845;
/** seconds the ripple takes from one ring to the next */
const RUNS = 0.085;
/** The tune: a note for each groove that the ball hops into, from the outermost to the last. (Steps
    of a scale: see Note in sound.ts. On a phone there are fewer rings, and it begins further on.) */
const TUNE = [2, 4, 5, 4, 6, 7, 9, 8, 10];

/** what the sign is painted with, by day and by night */
const PAINT = [
  { plate: 0x34363a, no: 0x5a5d62, ring: 0xf0f1f2 },
  { plate: 0x3e4045, no: 0x5d6066, ring: 0xe4e6e8 },
] as const;

const RING: Surf = { ...M.white, r: 0.46, k: 0.35 };

/** Anything between this and this many seconds ago, as a share of the way. */
const since = (t: number, a: number, b: number) => ramp(a, b, t);

class Offer implements Rig {
  private readonly sign = new Group();
  private readonly rings: Copies[] = [];
  private readonly heights: Spring[] = [];
  /** how each ring leans: how much it rises toward the right, and toward the top */
  private readonly leans: [Spring, Spring][] = [];
  private readonly cup: Copies;
  private readonly cupAt = new Spring(0, 0, 90);
  private readonly ball: Copies;
  private readonly latch: Copies;
  private readonly keys: Copies;
  private readonly wires: Copies;
  /** the outer edge of the outermost ring, which is also where the ball lies */
  private readonly rim: number;
  /** middle of the loudspeaker */
  private readonly my: number;
  private readonly low: number;
  /** the two buttons: middle, size, and how far each is pressed */
  private readonly spots: { el: HTMLElement; x: number; y: number; w: number; up: Spring; left: number }[];
  /** when the sound was asked for, and when the sign begins to rise */
  private yes = -1;
  private gone = -1;
  /** the moment of the answer, on this clock and on that of the browser */
  private readonly answered = { t: 0, at: 0 };
  /** how far it hangs above its place, and how it swings */
  private drop = 1;
  private t = 0;
  private readonly leanX = new Spring(0, 0, 26, 0.5);
  private readonly leanY = new Spring(0, 0, 26, 0.5);
  private night = -1;
  private readonly over: HTMLElement | null;
  private readonly from = { x: 0, y: 0 };
  private asked = 0;
  private done = false;

  constructor(private readonly kit: Kit) {
    const { w, h } = kit;
    const small = w < NARROW;
    // (high enough for its back to clear everything that stands on the page behind it)
    this.low = small ? 86 : 122;
    const n = small ? 8 : 10;
    this.rim = CUP + n * PITCH;
    this.my = h / 2 - (small ? 22 : 26) - this.rim - 8;
    kit.root.add(this.sign);

    // the sign, with a round opening
    this.plate = kit.part((b) => {
      b.prism(rrect(w, h, 12), THICK, M.graphite, { holes: [circle(this.rim + 1.5, 0, this.my, 96)], bevel: 3.2, round: 4, back: true });
      // the can behind the rings, so nobody looks through the gaps
      b.lathe([[this.rim + 2, -CAN + 2], [this.rim + 2, 0]], { ...M.black, p: 0 }, { at: [0, this.my, 0], segs: 48 });
      b.slab(this.rim * 2 + 4, this.rim * 2 + 4, 4, { ...M.rubber, p: 0 }, { at: [0, this.my, -CAN], r: this.rim });
      // what the wires are held by
      for (const s of [-1, 1]) {
        b.slab(26, 16, 9, { ...M.steel, p: 0 }, { at: [s * w * 0.36, h / 2 - 1, THICK / 2 - 5], r: 3, bevel: 1.2 });
      }
    }, undefined, this.sign);

    // the rings: round bars bent to a circle, one inside the other like those of a gyroscope, so
    // each can turn any way it likes without touching its neighbors
    for (let i = 0; i < n; i++) {
      const r = this.middle(i);
      const round: V2[] = Array.from({ length: 13 }, (_, k) => [r - ROUND * Math.cos((k / 6) * Math.PI), -ROUND * Math.sin((k / 6) * Math.PI)]);
      this.rings.push(kit.part((b) => b.lathe(round.reverse(), RING, { segs: Math.round(44 + r * 0.5), bevel: 0 }), undefined, this.sign));
      this.heights.push(new Spring(0, 0, 150));
      this.leans.push([new Spring(0, 0, 60), new Spring(0, 0, 60)]);
    }
    this.cup = kit.part(
      (b) => b.lathe([[CUP - 0.8, -12], [CUP - 0.8, -1.6], [CUP - 2.6, 0], [CUP - 5, -0.8], [9.4, -5], [5, -7.6], [0, -8.6]], M.turned, { segs: 48, bevel: 0.4 }),
      { at: [0, this.my, THICK] },
      this.sign,
    );
    this.ball = kit.part((b) => b.ball(BALL, M.chrome, { segs: 40 }), undefined, this.sign);

    // the latch turns about a screw on the sign and holds the ball with its nose
    const out = this.rim + 17;
    this.latch = kit.part(
      (b) => {
        b.prism(soften([[-8.5, -8.5], [8.5, -8.5], [9.5, 8], [3.6, 30], [-3.2, 30], [-8.5, 10]], 7, 5), 8, { c: HUE.red, r: 0.5, m: 0, k: 0.1, g: 1 }, { bevel: 2, round: 3, crease: 60 });
        b.screw(0, 0, 8, 4.8, M.steel);
      },
      { at: [Math.cos(START - 0.2) * out, this.my + Math.sin(START - 0.2) * out, THICK] },
      this.sign,
    );

    this.wires = kit.copies(2, (b) => b.cyl(1.5, 1, M.rod, { bevel: 0, segs: 8 }), this.sign);
    for (const [i, s] of [-1, 1].entries()) this.wires.aim(i, s * w * 0.36, h / 2 - 1, THICK / 2, s * w * 0.36, h / 2 + 2200, THICK / 2);

    // the keys and what is written on them
    const slot = kit.slot!;
    const wide = small ? [160, 112] : [172, 124];
    const y = -h / 2 + (small ? 22 : 28) + 25;
    const full = wide[0]! + wide[1]! + 12;
    this.spots = [...slot.querySelectorAll<HTMLElement>('button')].map((el, i) => ({ el, x: i ? full / 2 - wide[1]! / 2 : -full / 2 + wide[0]! / 2, y, w: wide[i]!, up: new Spring(11, 11, 420), left: 0 }));
    this.keys = kit.copies(2, (b) => b.slab(20, 20, 17, { ...M.white, k: 0.3 }, { r: 7, bevel: 1.9, round: 3, at: [0, 0, -17] }), this.sign);
    const lines = [...slot.querySelectorAll('p')].flatMap((p, i) => (p.dataset.lines && small ? p.dataset.lines.split('|') : [p.textContent!]).map((text) => ({ text, i })));
    const first = this.my - this.rim - (small ? 32 : 38);
    const words = kit.prints(lines.length, 'light', this.sign);
    lines.forEach(({ text, i }, j) => words.print(j, kit.print(text, i ? 14.5 : 22, i ? 500 : 700), i ? 14.5 : 22, 0, first - (i ? 9 + j * 19 : 0), THICK + 0.3));
    this.labels = this.spots.map(({ el }, i) => ({ on: kit.prints(1, i ? 'light' : 'dark', this.sign), print: kit.print(el.textContent!.trim(), 16) }));

    // what is written on the page under the sign makes way for it
    this.over = document.querySelector<HTMLElement>('.hero');
    if (this.over) {
      const a = slot.getBoundingClientRect();
      const b = this.over.getBoundingClientRect();
      this.from.x = a.left - b.left + a.width / 2;
      this.from.y = a.top - b.top + a.height / 2;
    }
    this.spots.forEach((s, i) => {
      s.el.addEventListener('pointerdown', () => (s.left = 0.24));
      s.el.addEventListener('click', () => this.answer(i === 0));
    });
  }
  private readonly plate: Copies;
  private readonly labels: { on: Copies; print: ReturnType<Kit['print']> }[];

  /** the middle of a ring, from the middle of the loudspeaker */
  private middle(i: number): number {
    return CUP + (i + 0.5) * PITCH;
  }

  private answer(yes: boolean): void {
    if (this.yes >= 0 || this.gone >= 0) return;
    this.spots[yes ? 0 : 1]!.left = 0.3;
    if (yes) this.yes = this.t;
    this.leave(yes ? STAYS.yes : STAYS.no);
  }
  private leave(after: number): void {
    this.gone = this.t + after;
    this.answered.t = this.t;
    this.answered.at = performance.now();
    // (nothing is moved out of sight, so whoever has scrolled away from it would keep it)
    this.timer = window.setTimeout(() => this.finish(), ((after + RISES) / PACE) * 1000 + 300);
    this.kit.wake();
  }
  private timer = 0;
  /** It is out of the window: the page is whole again. */
  private finish(): void {
    if (this.done) return;
    this.done = true;
    clearTimeout(this.timer);
    if (this.over) this.over.style.clipPath = '';
    this.kit.slot!.dispatchEvent(new Event('gone', { bubbles: true }));
  }
  /** It hangs in its place. Only then is it in the way of what is written behind it. */
  private there = false;
  /** A press on the loudspeaker is a "yes" too. */
  press(x: number, y: number): void {
    if (this.there && Math.hypot(x, y - this.my) < this.rim + 24) this.spots[0]?.el.click();
  }

  /** Where the ball is, this long after it was let go: how far out, how far round, and in which groove. */
  private path(t: number): { r: number; a: number; groove: number } {
    let left = t;
    let stay = FIRST;
    let a = START;
    const n = this.rings.length;
    for (let k = n; k >= 1; k--) {
      const r = CUP + k * PITCH;
      const q = clamp(left / stay);
      // it gets going slowly, and is faster in every groove
      const speed = mix(250, 470, (n - k) / n);
      const way = k === n ? speed * stay * (q * q * q * (1 - q / 2)) * 1.1 : speed * stay * q;
      a -= way / r;
      if (left < stay) return { r: r - PITCH * ramp(0.62, 1, q), a, groove: k };
      left -= stay;
      stay *= LESS;
    }
    return { r: CUP, a, groove: 1 };
  }

  update(f: Frame): boolean {
    const { dt } = f;
    const { w, h } = this.kit;
    const small = w < NARROW;
    this.t += dt;
    // (once it is answered it goes by the clock, however slowly this machine draws)
    if (this.gone >= 0) this.t = Math.max(this.t, this.answered.t + ((performance.now() - this.answered.at) / 1000) * PACE);
    const t = this.t;
    if (!this.asked) this.asked = f.eye.y;
    // whoever goes on reading does not have to answer
    if (this.gone < 0 && Math.abs(f.eye.y - this.asked) > 420) this.leave(0);

    // let down, and pulled up again
    const down = since(t, 0.15, 2.1);
    const up = this.gone < 0 ? 0 : since(t, this.gone, this.gone + RISES);
    this.drop = (1 - down) * (h + 420) + up * (h + 620);
    if (up === 1) {
      this.finish();
      return false;
    }
    const there = down > 0.98 && this.gone < 0;
    if (there !== this.there) this.kit.slot!.style.pointerEvents = (this.there = there) ? 'auto' : '';

    // the rings: a slow wave while it waits, then the ripple, and the funnel
    const n = this.rings.length;
    const y = this.yes < 0 ? -1 : t - this.yes;
    // they turn in a wave while it waits, and come to rest one after the other, from the outside in
    const idle = (i: number) => (y < 0 ? since(t, 1.5 + i * 0.05, 3.8 + i * 0.05) : 1 - since(y, (n - 1 - i) * 0.07, 0.62 + (n - 1 - i) * 0.07));
    const px = f.pointer.x;
    const py = f.pointer.y - this.my;
    const reach = f.pointer.over ? Math.hypot(px, py) : 1e4;
    const roll = y < ROLLS ? null : this.path(y - ROLLS);
    const splash = y - RINGS;
    if (splash >= 0 && !this.rung) {
      this.rung = true;
      this.kit.note?.('cup', 0, this.my);
      this.kit.splash(0, this.my);
      this.cupAt.v -= 90;
    }
    const at = (i: number): number => {
      // (0 is the cup, 1 the innermost ring)
      const share = i / n;
      let z = -DEEP * (1 - share) * (y < 0 ? 0 : since(y, 0.1 + share * 0.2, 0.8 + share * 0.2));
      if (splash >= 0) {
        const q = splash - i * RUNS;
        if (q > 0) z += 13 * Math.sin(q * 5.4) * Math.exp(-q * 2.1) * (1 - Math.exp(-q * 9));
      }
      return z;
    };
    const heights = this.heights.map((s, i) => {
      const r = this.middle(i);
      let z = at(i + 1);
      // a ring gives way under the ball
      if (roll) z -= 2.4 * Math.exp(-(((roll.r - r) / PITCH) ** 2) * 1.4);
      s.to = z;
      const now = s.step(dt);
      // the wave goes round, each ring a little behind the one outside it; a finger pushes them down
      const free = idle(i);
      const rise = ((TILT * free) / r) * Math.min(1, ((n - 1 - i) / (n - 1)) * 1.8);
      const turn = t * 0.85 + i * 0.42;
      const push = y < 0 && i < n - 1 ? (15 * free * Math.exp(-(((reach - r) / 34) ** 2))) / (r * Math.max(reach, 1)) : 0;
      const [a, b] = this.leans[i]!;
      a.to = rise * Math.cos(turn) - push * px;
      b.to = rise * Math.sin(turn) - push * py;
      const gx = a.step(dt);
      const gy = b.step(dt);
      this.rings[i]!.pose(0, 0, this.my, THICK - ROUND + now, Math.asin(clamp(Math.hypot(gx, gy), 0, 0.95)), 0, Math.atan2(-gx, gy));
      return now;
    });
    this.cupAt.to = at(0);
    const cup = this.cupAt.step(dt);
    this.cup.position.z = THICK + cup;

    // the ball
    const { r, a } = roll ?? { r: this.rim, a: START };
    const bx = r * Math.cos(a);
    const by = r * Math.sin(a);
    // it lies on whichever of the rings it touches
    let z = -1e3;
    const touch = (m: number, on: number) => {
      const d = r - m;
      const q = (BALL + ROUND) ** 2 - d * d;
      if (q > 0) z = Math.max(z, on - ROUND + Math.sqrt(q));
    };
    heights.forEach((on, i) => touch(this.middle(i), on));
    touch(this.rim + 1.5 + ROUND, 0);
    this.ball.position.set(bx, this.my + by, THICK + z);
    if (roll && roll.groove < this.groove) {
      this.kit.note?.(TUNE[TUNE.length - roll.groove]!, bx, by, 0.8 + 0.2 * (1 - roll.groove / n));
      this.kit.note?.('ball', bx, by, 0.12);
    }
    this.groove = roll?.groove ?? n;

    // the latch swings out of the way
    const open = y < 0 ? 0 : since(y, OPENS, OPENS + 0.45);
    this.latch.rotation.z = START - 0.2 + Math.PI / 2 + 0.1 - 1.15 * open;
    if (open > 0.4 && !this.opened) {
      this.opened = true;
      this.kit.note?.('latch', this.latch.position.x, this.latch.position.y, 0.5);
    }

    // the sign hangs on wires: it gives a little toward the ball and the pointer
    const heavy = y >= 0 ? 0.016 : 0.006;
    this.leanX.to = (-by / this.rim) * heavy * 0.8 + (splash > 0 ? 0.012 * Math.sin(splash * 6) * Math.exp(-splash * 2.4) : 0);
    this.leanY.to = (bx / this.rim) * heavy + (f.pointer.over && y < 0 ? clamp(px / w, -0.5, 0.5) * 0.02 : 0);
    const sway = Math.sin(t * 1.7 + 0.4) * 0.008 * (1 - since(t, 1.2, 4.6));
    this.sign.position.set(sway * 160, this.drop, this.low);
    const turn = 0.1 * Math.sin(t * 0.8) * since(t, 1.2, 4);
    this.sign.rotation.set(this.leanX.step(dt) - 0.05, this.leanY.step(dt) + turn, sway * 0.6);

    // the keys, and the buttons over them
    if (this.night !== f.night) {
      this.night = f.night;
      const paint = PAINT[f.night > 0.5 ? 1 : 0];
      this.plate.tint(0, paint.plate);
      for (const r of this.rings) r.tint(0, paint.ring);
      this.keys.tint(1, paint.no);
    }
    this.spots.forEach((s, i) => {
      s.left -= dt;
      const over = f.pointer.over && Math.abs(f.pointer.x - s.x) < s.w / 2 && Math.abs(f.pointer.y - s.y) < 25;
      s.up.to = s.left > 0 || (over && f.pointer.down) ? 3.5 : over ? 14 : 11;
      const z = THICK + s.up.step(dt);
      this.keys.at(i, s.x, s.y, z);
      this.keys.stretch(i, s.w - 20, 30);
      const { on, print } = this.labels[i]!;
      on.print(0, print, 16, s.x, s.y, z + 0.3);
      const seen = seenAt(s.x, s.y + this.drop, this.low + z, f.eye);
      const big = f.eye.z / (f.eye.z - this.low - z);
      s.el.style.transform = `translate(${(seen.x - s.w / 2).toFixed(1)}px, ${(-seen.y - 25).toFixed(1)}px) scale(${big.toFixed(3)})`;
      s.el.style.width = `${s.w}px`;
    });
    this.makeWay(f, w, h, small);
    return true;
  }
  private rung = false;
  private opened = false;
  private groove = 0;

  /** Nothing that is written on the page shows through the sign. */
  private makeWay(f: Frame, w: number, h: number, small: boolean): void {
    if (!this.over) return;
    const box = [1e4, 1e4, -1e4, -1e4];
    for (const z of [this.low + (small ? 4 : 0), this.low + THICK])
      for (const s of [-1, 1]) {
        const p = seenAt((s * w) / 2, (s * h) / 2 + this.drop, z, f.eye);
        box[0] = Math.min(box[0]!, p.x);
        box[1] = Math.min(box[1]!, -p.y);
        box[2] = Math.max(box[2]!, p.x);
        box[3] = Math.max(box[3]!, -p.y);
      }
    const [a, b, c, d] = box.map((v, i) => Math.round(v + (i % 2 ? this.from.y : this.from.x)));
    const path = `path(evenodd, "M-99 -999H9999V9999H-99Z M${a} ${b}H${c}V${d}H${a}Z")`;
    if (path !== this.was) this.over.style.clipPath = this.was = path;
  }
  private was = '';

  dispose(): void {
    // (it was on its way up when the window changed: it is not built again to ask once more)
    if (this.gone >= 0) this.finish();
    clearTimeout(this.timer);
    this.kit.slot!.style.pointerEvents = '';
    if (this.over) this.over.style.clipPath = '';
  }
}

export default { pace: PACE, build: (kit) => new Offer(kit) } satisfies RigModule;
