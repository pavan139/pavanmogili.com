/**
 * Ties the stage to the page: where the wall is which color, which headings stand up, which
 * instruments are near enough to be built, and when a new picture is needed at all.
 *
 *   [data-band]   a stretch of wall; its color is the CSS variable --wall
 *   [data-raise]  a heading drawn as solid letters; the value is their depth in ems
 *   [data-rule]   a line drawn as a steel rod with a nut on it (rails.ts)
 *   [data-rig]    a slot for an instrument, named after its file in src/wall/rigs
 *   [data-key]    a link or button drawn as a key, and [data-fader], a slider (keys.ts)
 */
import recordings from '../generated/recordings.bin?url';
import { Explainer, partAt, reword, wordsOf } from './explain';
import { Keys } from './keys';
import { Pace } from './pace';
import { Kit, type Frame, PACE, type Region, type Rig, type RigModule, Spring, clamp, dip, ease, eyeDistance, type Wave } from './rig';
import { Rails } from './rails';
import { Raised } from './raise';
import type { Near, Sound, Touch } from './sound';
import { SPEC, Stage, type Quality } from './stage';

const RIGS = import.meta.glob<{ default: RigModule }>('./rigs/*.ts');
/** Fetches an instrument's file ahead of its turn. (Should that fail, the wall will ask again.) */
export const ahead = (name: string): void => void RIGS[`./rigs/${name}.ts`]!().catch(() => {});

interface Slot {
  el: HTMLElement;
  name: string;
  /** page px */
  x: number;
  y: number;
  w: number;
  h: number;
  /** the middle of its instrument */
  cx: number;
  cy: number;
  /** idle, then its file is fetched, then it is laid out, then it is made bit by bit, then it moves */
  state: 'idle' | 'loading' | 'loaded' | 'planning' | 'making' | 'ready' | 'failed';
  mod: RigModule | null;
  kit: Kit | null;
  rig: Rig | null;
  /** the size it was built for */
  built: string;
  rise: Spring;
  frame: Frame;
  /** it said it has nothing more to do until something changes */
  resting: boolean;
  /** the figure it stands in, the line under it, what that says now, and until when it stays */
  figure: Element;
  line: HTMLElement | null;
  said: string;
  until: number;
  /** what the instrument has said last */
  next: string;
  /** how fast its time goes: slower while one of its parts is explained */
  tempo: number;
  /** it runs down the whole page, whatever the height of that is */
  tall: boolean;
  /** px it stands farther to the right than its place, see `fit` */
  aside: number;
}

export interface WallOptions {
  canvas: HTMLCanvasElement;
  root: HTMLElement;
  quality: Quality;
  calm: boolean;
  /** measured frame times may lower the resolution */
  adapt: boolean;
  /** called when this machine cannot draw the page: it is too slow, or the first picture went wrong */
  giveUp(why: string): void;
  /** called when the sounds could not be fetched, so nothing is to be heard after all */
  silent?(): void;
}

/** CSS colors the browser hands back are always rgb(): turn one into a number. */
const probe = document.createElement('i');
const hexes = new Map<string, number>();
function toHex(css: string): number {
  let hex = hexes.get(css);
  if (hex === undefined) {
    probe.style.color = '';
    probe.style.color = css;
    document.body.append(probe);
    const m = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ['223', '225', '227'];
    probe.remove();
    hexes.set(css, (hex = (Number(m[0]) << 16) | (Number(m[1]) << 8) | Number(m[2])));
  }
  return hex;
}

/** A window nobody has touched for this long, in ms, stands still until somebody does. */
const FORGOTTEN = 180_000;
/** The least time between two pictures, in ms: some screens ask for 240 a second. A strong machine
    may draw 120 or 144 of them, the others save their strength. */
const APART: Record<Quality, number> = { low: 9, mid: 9, high: 5 };
/** Scrolling drives the instruments: at this many px a second they run twice as fast, and so on up
    to MOST times faster. Then they run down like a flywheel. */
const PUSH = 800;
const MOST = 3.4;
/** What comes into the window stands already when it is scrolled fast: it stands up this many seconds ahead. */
const AHEAD = 0.45;
/** ms of each picture that go into getting ready what comes next, as many when somebody waits for it, and
    as many until the first instrument stands: nothing else moves yet that could be held up */
const SPARE = 5;
const URGENT = 14;
const FIRST = 48;
/** the visitor asked their browser to fetch little */
const SAVES = !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;

export class Wall {
  readonly stage: Stage;
  private readonly slots: Slot[] = [];
  private raised: Raised[] = [];
  private readonly keys: Keys;
  private readonly rails: Rails;
  private readonly explainer: Explainer;
  /** the part that was tapped or reached with the keyboard, and until when it is explained */
  private held: { slot: Slot; part: Region; until: number } | null = null;
  /** the part whose explanation was sent away with Escape, as long as it is pointed at */
  private hushed: Region | null = null;
  /** (Escape was pressed since the last picture) */
  private hush = false;
  private readonly eyeX = new Spring(0, 0, 44);
  private readonly eyeY = new Spring(0, 0, 44);
  private pointer = { x: -1e4, y: -1e4, over: false, down: false };
  private width = 0;
  private height = 0;
  /** pixels of the screen for each px, when the page was last measured */
  private sharp = 0;
  private page = 0;
  private over = 0;
  private lastScroll = -1;
  /** where the page was at the last picture, and at the last look */
  private wasAt = 0;
  private at = NaN;
  /** how fast it goes by, in px a second, and how fast its instruments still are from that */
  private speed = 0;
  private last = 0;
  /** when somebody was last here */
  private seenAt = performance.now();
  /** the shaders are ready, so it can draw */
  private able = false;
  private dirty = 3;
  private raf = 0;
  private running = false;
  private calm: boolean;
  private paused = false;
  private night = 0;
  private readonly pace = new Pace();
  /** the page has to be measured again before the next picture */
  private stale = false;
  /** the next frame is the first after a rest, so the time before it says nothing */
  private rested = true;
  private ended = false;
  /** the sound is on, what makes it (fetched when it is first switched on), and where it goes */
  private loud = false;
  private sound: Sound | null = null;
  private audio: AudioContext | null = null;
  private readonly near: (Near & Slot)[] = [];
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  /** the slot of the lift in the margin: the text has none, because only the page in 3D has a lift */
  private readonly lift = document.createElement('div');
  private first = true;
  /** an instrument has been ready */
  private shown = false;
  /** something was set down on the page: where, and how far the wave from it has come */
  private wave: Wave | null = null;
  /** frames drawn (for tests) */
  frames = 0;

  constructor(private readonly o: WallOptions) {
    this.calm = o.calm;
    this.over = this.touch ? 130 : 100;
    this.page = o.root.offsetHeight;
    this.stage = new Stage(o.canvas, o.quality, this.canvasSize(o.root.clientWidth, innerHeight));
    this.explainer = new Explainer(this.stage);
    this.rails = new Rails(this.stage, o.root);
    this.keys = new Keys(this.stage, o.root, () => this.wake(), () => this.relayout(), (what, x) => this.touched(what, x));
    for (const el of o.root.querySelectorAll<HTMLElement>('[data-rig]')) this.add(el, el.dataset.rig!);
    this.lift.className = 'lift';
    this.lift.ariaHidden = 'true';
    o.root.append(this.lift);
    this.add(this.lift, 'lift');
  }

  /** One more place for an instrument. */
  add(el: HTMLElement, name: string): void {
    this.slots.push({
      el,
      name,
      x: 0,
      y: 0,
      w: 0,
      h: 0,
      cx: 0,
      cy: 0,
      state: 'idle',
      mod: null,
      kit: null,
      rig: null,
      built: '',
      rise: new Spring(0, 0, 80),
      frame: { t: 0, dt: 0, seen: 0, calm: this.calm, night: 0, pointer: { x: 0, y: 0, over: false, down: false }, eye: { x: 0, y: 0, z: 1000 } },
      resting: false,
      figure: el.closest('figure') ?? el,
      line: el.closest('figure')?.querySelector('.says') ?? null,
      said: '',
      until: 0,
      next: '',
      tempo: 1,
      tall: name === 'lift',
      aside: 0,
    });
    if (this.able) this.relayout();
  }

  /** Takes away what `add` has brought. */
  remove(el: HTMLElement): void {
    const s = this.slots.find((q) => q.el === el);
    if (!s) return;
    this.drop(s);
    for (const list of [this.slots, this.near] as Slot[][]) if (list.includes(s)) list.splice(list.indexOf(s), 1);
    this.wake();
  }

  /** How large the canvas is for a window of this size, and how many pixels are drawn for each px. */
  private canvasSize(width: number, height: number): [width: number, height: number, ratio: number, share: number] {
    const H = Math.min(this.page, height + this.over * 2);
    const { least, pixels } = SPEC[this.o.quality];
    return [width, H, this.pace.ratio(Math.max(least, Math.min(devicePixelRatio || 1, 3)), width, H, pixels), this.pace.scale];
  }

  async start(): Promise<void> {
    // the shaders are translated while the page is measured and the first things are built
    let waiting = true;
    const refused = this.stage
      .warm()
      .then(() => null, (err: unknown) => err)
      .finally(() => (waiting = false));
    this.theme();
    this.layout();
    this.listen();
    while (waiting && !this.ended) {
      this.prepare(-this.o.root.getBoundingClientRect().top, URGENT);
      await new Promise((next) => setTimeout(next, 4));
    }
    const why = await refused;
    if (why) throw why;
    this.able = true;
    this.wake();
  }

  private listen(): void {
    // (whoever is on the bar does not point at what passes under it)
    const onWall = (e: PointerEvent) => this.o.root.contains(e.target as Node);
    const onMove = (e: PointerEvent) => {
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.over = e.pointerType !== 'touch' && onWall(e);
      this.visited();
    };
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', (e) => {
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.down = onWall(e);
      this.visited();
    }, { passive: true });
    for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => {
      this.pointer.down = false;
      if (this.touch) this.pointer.over = false;
      this.wake();
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => {
      this.pointer.over = false;
      this.wake();
    });
    for (const n of ['scroll', 'keydown', 'focus']) addEventListener(n, () => this.visited(), { passive: true });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      this.held = null;
      this.hush = true;
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stop();
      else this.visited();
      this.hear();
    });
    // the page moves under the canvas when text reflows, a fold opens or a picture arrives
    new ResizeObserver(() => this.relayout()).observe(this.o.root);
    // (a window that only gets taller leaves the page as it is)
    addEventListener('resize', () => this.relayout());
    // a browser that translates the page changes the words of its headings
    const words = new MutationObserver(() => this.relayout());
    for (const el of this.o.root.querySelectorAll('[data-raise]')) words.observe(el, { childList: true, characterData: true, subtree: true });
    this.o.root.addEventListener('click', (e) => this.click(e));
  }

  /** Read the colors again after the lights change. */
  theme(): void {
    this.night = document.documentElement.dataset.theme === 'night' ? 1 : 0;
    this.stage.setNight(this.night);
    this.keys.setNight(this.night > 0.5);
    this.bands();
    for (const r of this.raised) this.colorOf(r);
    this.wake();
  }
  private colorOf(r: Raised): void {
    r.paint(toHex(getComputedStyle(r.el).getPropertyValue('--letters') || '#1c1d20'));
  }

  /**
   * The moving parts can be heard, or not. This has to be called from a click: only then does a
   * browser let a page make sounds.
   */
  setSound(on: boolean): void {
    this.loud = on;
    if (on && !this.audio) {
      const audio = (this.audio = new AudioContext());
      this.sounds().then(
        ([{ Sound }, file]) => {
          if (this.ended) return;
          this.sound = new Sound(audio, file);
          this.sound.turn(this.loud);
          // the first thing to be heard, so nobody has to wait to find out whether it works
          this.sound.touch('down', 0.5);
        },
        (err) => {
          console.warn('[wall] the sounds could not be fetched', err);
          if (this.ended) return;
          // (the next press asks for them again)
          void audio.close();
          this.audio = null;
          this.loud = false;
          this.o.silent?.();
        },
      );
    }
    this.sound?.turn(on);
    if (on) this.sound?.touch('down', 0.5);
    this.hear();
  }
  /** Somebody is asked about sound just now: time to fetch it, so that it is there when the answer is yes. */
  expectSound(): void {
    if (!SAVES) this.sounds().catch(() => {});
  }
  /** What plays the sounds, and the recordings they are made of. */
  private sounds(): Promise<[typeof import('./sound'), ArrayBuffer]> {
    const file = async () => {
      const r = await fetch(recordings);
      if (!r.ok) throw new Error(`${recordings}: ${r.status}`);
      return r.arrayBuffer();
    };
    return (this.heard ??= Promise.all([import('./sound'), file()]).catch((err) => {
      // whoever comes next asks for them again
      this.heard = null;
      throw err;
    }));
  }
  private heard: Promise<[typeof import('./sound'), ArrayBuffer]> | null = null;
  /** The loudspeaker is only held on to while there is something to hear. */
  private hear(): void {
    const { audio } = this;
    if (!audio || audio.state === 'closed') return;
    if (this.loud && !document.hidden) void audio.resume();
    else setTimeout(() => (!this.loud || document.hidden) && audio.state === 'running' && void audio.suspend(), document.hidden ? 0 : 400);
  }
  /** One of the page's own controls was touched, so far from the left. */
  private touched(what: Touch, x: number): void {
    if (this.loud && this.audio?.state === 'running') this.sound?.touch(what, (x / this.width) * 2 - 1);
  }

  /** Less motion: instruments show a settled state and stand still. */
  setCalm(calm: boolean): void {
    this.calm = calm;
    for (const s of this.slots) s.resting = false;
    if (calm) {
      // whatever is still on its way out of the wall is out now
      for (const r of this.raised) r.settle();
      for (const s of this.slots) {
        s.rise.set(1);
        if (s.kit) s.kit.root.scale.z = s.kit.scale;
      }
    }
    // (some controls come and go with it)
    this.relayout();
  }
  /** (pictures) The instruments stop where they are. */
  setPaused(p: boolean): void {
    this.paused = p;
    this.wake();
  }

  /** (tests and pictures) Runs one instrument ahead by this many seconds without drawing it. */
  skip(name: string, seconds: number): boolean {
    const s = this.slots.find((q) => q.name === name && q.rig);
    if (!s) return false;
    const f = s.frame;
    f.dt = 1 / 30;
    for (let t = 0; t < seconds; t += f.dt) {
      f.t += f.dt;
      s.rig!.update?.(f);
    }
    s.resting = false;
    this.wake();
    return true;
  }

  /** Take everything down: the page goes on flat. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.stop();
    void this.audio?.close();
    for (const s of this.slots) this.drop(s);
    this.stage.dispose();
    this.lift.remove();
    this.o.root.style.background = '';
    // (it would keep its memory as long as it has a size)
    this.o.canvas.width = this.o.canvas.height = 1;
  }

  /** Somebody is here. */
  private visited(): void {
    this.seenAt = performance.now();
    this.wake();
  }
  wake(): void {
    this.dirty = Math.max(this.dirty, 2);
    if (this.running || this.ended || document.hidden || !this.able) return;
    this.running = true;
    this.rested = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }
  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.running = false;
  }

  /** (Done in the tick, just before it draws: a canvas that changes size loses its picture.) */
  private relayout(): void {
    this.stale = true;
    this.wake();
  }

  private bands(): void {
    const box = this.o.root.getBoundingClientRect();
    const list = [...this.o.root.querySelectorAll<HTMLElement>('[data-band]')].map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top - box.top, bottom: r.bottom - box.top, color: toHex(getComputedStyle(el).getPropertyValue('--wall') || '#dfe1e3') };
    });
    if (!list.length) return;
    // the space between two sections belongs to the one above it
    list.forEach((b, i) => (b.bottom = list[i + 1]?.top ?? b.bottom + 900));
    list[0]!.top = -900;
    this.stage.setWall(this.o.root.clientWidth, list);
    // the same stretches behind the canvas: on a phone, scrolling can get ahead of the drawing
    const css = (hex: number) => `#${hex.toString(16).padStart(6, '0')}`;
    this.o.root.style.background = `linear-gradient(${list.map((b) => `${css(b.color)} ${b.top.toFixed(1)}px ${b.bottom.toFixed(1)}px`).join(', ')})`;
  }

  /** Measure the page. Cheap enough to run whenever anything might have moved. */
  private layout(): void {
    const root = this.o.root;
    const box = root.getBoundingClientRect();
    const w = root.clientWidth;
    const h = window.innerHeight;
    const wide = w !== this.width;
    this.width = w;
    this.page = root.offsetHeight;
    this.sharp = devicePixelRatio;
    // a phone's address bar comes and goes: only a clear change of height counts there
    if (wide || Math.abs(h - this.height) > (this.touch ? 130 : 0)) this.height = h;
    const size = this.canvasSize(w, this.height);
    const H = size[1];
    this.stage.resize(...size);
    const c = this.o.canvas;
    c.style.width = `${w}px`;
    c.style.height = `${H}px`;
    this.bands();

    // cutting a heading out takes time: one that only moved is moved
    const were = new Map(this.raised.map((r) => [r.el, r]));
    this.raised = [...root.querySelectorAll<HTMLElement>('[data-raise]')]
      .filter((e) => e.offsetParent !== null)
      .map((el) => {
        const was = were.get(el);
        if (was?.follow(box.left, box.top)) {
          were.delete(el);
          return was;
        }
        const r = new Raised(this.stage, el, box.left, box.top, el.tagName === 'H1');
        this.colorOf(r);
        if (was || this.calm) r.settle();
        return r;
      });
    for (const r of were.values()) r.dispose();

    this.keys.layout(box.left, box.top);
    this.rails.layout(box.left, box.top);

    for (const s of this.slots) {
      const r = s.el.getBoundingClientRect();
      s.x = r.left - box.left;
      s.y = r.top - box.top;
      s.w = r.width;
      s.h = r.height;
      if (s.kit && s.built !== this.sizeKey(s)) this.drop(s);
      else if (s.kit) this.putAt(s);
    }
    this.lastScroll = -1;
  }
  /** What an instrument is built for: its size, how far it is to the edges of the window, where some rails
      end, and for one that has to stay clear of the lift roughly the distance of the eye. */
  private sizeKey(s: Slot): string {
    return [s.w, s.tall ? this.height : s.h, s.x, this.width - s.x - s.w, s.mod?.reach ? eyeDistance(this.height) / 80 : 0].map(Math.round).join(' ');
  }
  private putAt(s: Slot): void {
    const { w, h, scale, root } = s.kit!;
    // (one that is drawn smaller than its slot stays at the top left, or as far aside as it has to)
    const full = s.tall ? 1 : Math.min(s.w / w, s.h / h);
    s.cx = s.x + s.w / 2 - (w * (full - scale)) / 2 + s.aside;
    s.cy = s.y + (s.tall ? h : s.h) / 2 - (s.tall ? 0 : (h * (full - scale)) / 2);
    root.position.set(s.cx, -s.cy, 0);
  }
  /**
   * How large an instrument `w` wide can be, up to `full`, and how far aside it has to stand for it to
   * stay in the window and clear of the lift. What stands out of the wall is seen farther from the
   * middle of the window than it is, so the parts at both ends lean over the margins.
   */
  private fit(s: Slot, w: number, full: number, [x, z]: readonly [number, number]): [scale: number, aside: number] {
    const margin = this.slots.find((q) => q.tall)?.w ?? 0;
    const far = eyeDistance(this.height);
    const mid = this.width / 2;
    // (a quarter of the left margin stays free. On the right the lift begins after a fifth of it)
    const [left, right] = [margin / 4, this.width - margin * 0.8];
    for (let scale = full; ; scale *= 0.995) {
      const spare = w * (full - scale);
      const at = s.x + (s.w - spare) / 2;
      // between these two its middle has to be, for its ends to be seen between those
      const out = 1 - (z * scale) / far;
      const from = mid - (mid - left) * out + x * scale;
      const to = mid + (right - mid) * out - x * scale;
      const aside = clamp(from - at, 0, spare);
      if (scale < full * 0.9 || (at + aside >= from && at + aside <= to)) return [scale, aside];
    }
  }
  private drop(s: Slot): void {
    if (s.kit) this.explainer.leave(s.kit);
    if (this.held?.slot === s) this.held = null;
    s.rig?.dispose?.();
    s.kit?.dispose();
    s.kit = s.rig = null;
    s.state = s.mod ? 'loaded' : 'idle';
    s.el.classList.remove('is-built');
  }

  private async load(s: Slot): Promise<void> {
    s.state = 'loading';
    try {
      s.mod = (await RIGS[`./rigs/${s.name}.ts`]!()).default;
      s.state = 'loaded';
    } catch (err) {
      this.fail(s, err);
    }
    this.wake();
  }

  /** An instrument that cannot be fetched, built or moved makes room for its still picture. */
  private fail(s: Slot, err: unknown): void {
    console.warn(`[wall] ${s.name} is shown as a picture`, err);
    try {
      this.drop(s);
    } catch {
      // (what broke once may break again on its way out)
    }
    s.kit = s.rig = s.mod = null;
    s.state = 'failed';
    s.el.classList.remove('is-built');
    s.el.classList.add('is-failed');
  }

  /** Lays an instrument out in its slot. (What it is made of is made in `make`.) */
  private async plan(s: Slot, mod: RigModule): Promise<void> {
    s.state = 'planning';
    let made: Kit | null = null;
    try {
      const key = this.sizeKey(s);
      const small = !!mod.small && s.w < (mod.breakAt ?? 560);
      const size = small ? mod.small! : mod.size;
      // a rig without a size of its own is laid out in the slot's own pixels
      const [w0, h0] = size ?? [s.w, s.h];
      const full = size ? Math.min(s.w / w0, s.h / h0) : 1;
      const [scale, aside] = mod.reach && !small ? this.fit(s, w0, full, mod.reach) : [full, 0];
      s.aside = aside;
      const kit = (made = new Kit(this.stage, w0, h0, small, scale, s.el));
      kit.left = (s.x + aside) / scale;
      kit.right = (this.width - s.x - aside) / scale - w0;
      kit.wake = () => {
        s.resting = false;
        this.wake();
      };
      kit.splash = (x, y) => {
        // (not while it runs up behind the scenes)
        if (s.state !== 'ready') return;
        this.wave = { x: s.cx + x * scale, y: s.cy - y * scale, r: 0 };
        this.wake();
      };
      kit.say = (text) => (s.next = text);
      const rig = await mod.build(kit);
      kit.finish();
      // (it was taken away meanwhile, or its place has another size)
      if (this.ended || !this.slots.includes(s) || key !== this.sizeKey(s)) {
        rig.dispose?.();
        kit.dispose();
        s.state = 'loaded';
        this.wake();
        return;
      }
      s.kit = kit;
      s.rig = rig;
      s.built = key;
      s.state = 'making';
      Object.assign(s.frame, { t: 0, dt: 0, calm: this.calm, night: this.night });
    } catch (err) {
      if (made !== s.kit) made?.dispose();
      this.fail(s, err);
    }
    this.wake();
  }

  /** Goes on making an instrument until the time is up: its solids, their way to the graphics card, and its first steps. */
  private make(s: Slot, until: number): void {
    const kit = s.kit!;
    const f = s.frame;
    try {
      if (!kit.work(until) || !kit.send(until)) return;
      // nobody comes to an instrument that only just sets off
      const begin = this.calm ? 0 : (s.mod!.begin ?? 0);
      f.dt = 1 / 30;
      while (f.t < begin) {
        if (performance.now() >= until) return;
        f.t += f.dt;
        s.rig!.update?.(f);
      }
    } catch (err) {
      return this.fail(s, err);
    }
    s.state = 'ready';
    s.resting = false;
    this.shown = true;
    // it comes out of the wall as it scrolls into view; one that is out already stays out
    if (this.calm) s.rise.set(1);
    kit.root.scale.set(kit.scale, kit.scale, kit.scale * Math.max(0.001, s.rise.x));
    this.putAt(s);
    this.stage.scene.add(kit.root);
    s.el.classList.add('is-built');
    if (kit.parts.length) this.stepper(s);
    // (some show controls of their own now: measure them too)
    if (s.figure.querySelector('[data-key], [data-fader]')) this.relayout();
    this.wake();
  }

  /** A button for the keyboard, seen only when it has the focus: it goes through the parts of an instrument. */
  private stepper(s: Slot): void {
    if (s.el.querySelector('[data-parts]')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'visually-hidden';
    button.dataset.parts = '';
    button.textContent = 'Explain the next part';
    const what = s.el.dataset.name ?? s.el.closest('li, article, section')?.querySelector('h2, h3, h4')?.textContent ?? 'the language model';
    button.ariaLabel = `${button.textContent} of ${what}`;
    const status = document.createElement('span');
    status.className = 'visually-hidden';
    status.role = 'status';
    s.el.append(button, status);
    let next = 0;
    button.addEventListener('click', () => {
      const parts = s.kit?.parts.filter((p) => p.w > 0) ?? [];
      const part = parts[next++ % parts.length];
      if (!part) return;
      this.held = { slot: s, part, until: Infinity };
      status.textContent = wordsOf(part);
      this.visited();
    });
    button.addEventListener('blur', () => {
      next = 0;
      if (this.held?.slot === s) this.held = null;
      this.wake();
    });
  }

  private click(e: MouseEvent): void {
    // (the button for the keyboard has just chosen a part)
    if (this.touch && !(e.target as HTMLElement).closest('[data-parts]')) this.held = null;
    if ((e.target as HTMLElement).closest('a, button, input, select, summary, label')) return;
    const box = this.o.root.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    // (a letter that is pushed in is heard; a finger that only scrolls past does not touch it)
    if (this.raised.some((r) => r.group.visible && r.holds(x, y))) this.touched('letter', x);
    for (const s of this.slots) {
      if (!s.rig || x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) continue;
      const k = s.kit!.scale;
      const [rx, ry] = [(x - s.cx) / k, (s.cy - y) / k];
      // a finger cannot point without pressing, so what it touched is explained for a while
      const part = this.touch ? partAt(s.kit!, rx, ry, s.frame.eye) : null;
      // (as long as it takes to read)
      if (part) this.held = { slot: s, part, until: performance.now() + 3000 + 60 * wordsOf(part).length };
      s.rig.press?.(rx, ry);
      s.resting = false;
      this.wake();
    }
  }

  /**
   * Gets everything ready long before it comes into the window, the closest first: fetches the files
   * of the instruments, cuts the letters of the headings, makes the instruments. It stops after `ms`
   * and goes on with the next picture, so the page never waits for it. False: nothing is left to do.
   */
  private prepare(scroll: number, ms: number): boolean {
    const from = performance.now();
    const vh = this.height;
    // (most people go on down: what lies above counts twice as far)
    const away = (top: number, bottom: number) => Math.max(0, top - scroll - vh, (scroll - bottom) * 2) / vh;
    const box = this.o.root.getBoundingClientRect();
    for (;;) {
      let far = Infinity;
      let cut: Raised | null = null;
      for (const r of this.raised) {
        const d = r.ready ? Infinity : away(r.top, r.bottom);
        if (d < far) [cut, far] = [r, d];
      }
      let next: Slot | null = null;
      let fetching = 0;
      let wanted: Slot | null = null;
      let first = Infinity;
      /** somebody looks at the place of an instrument that is not there yet */
      let awaited = false;
      for (const s of this.slots) {
        // (the lift can wait until something is there to be seen)
        if (!s.w || (s.tall && !this.near.length)) continue;
        const d = s.tall ? 0.1 : away(s.y, s.y + s.h);
        if (d === 0 && s.state !== 'ready' && s.state !== 'failed') awaited = true;
        if (s.state === 'loading') fetching++;
        else if (s.state === 'idle' && d < first) [wanted, first] = [s, d];
        else if ((s.state === 'loaded' || s.state === 'making') && d < far) [next, far] = [s, d];
      }
      // (neither the first picture nor the first instrument is held up by files that nobody needs yet,
      // and whoever saves data only gets what is near)
      const due = first === 0 || this.shown || !awaited;
      if (wanted && due && fetching < 4 && (first < 1 || (!this.first && (first < 2 || !SAVES)))) {
        void this.load(wanted);
        continue;
      }
      if (!next && !cut) return false;
      const until = from + (far > 0 ? ms : this.shown ? URGENT : FIRST);
      if (performance.now() >= until) return true;
      if (!next) cut!.cutOut(box.left, box.top);
      else if (next.state === 'loaded') void this.plan(next, next.mod!);
      else this.make(next, until);
    }
  }

  private readonly tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const raw = now - this.last;
    if (raw < APART[this.o.quality]) return;
    this.last = now;
    // (a picture that comes late makes up for the time it took)
    const dt = clamp(raw / 1000, 0.001, 0.1);
    if (this.o.adapt && !this.rested) {
      const verdict = this.pace.frame(raw);
      if (verdict === 'stop') return this.o.giveUp('too-slow');
      if (verdict === 'change') this.stale = true;
    }
    this.rested = false;
    // (a window that was moved to a sharper screen says nothing about it)
    if (this.stale || devicePixelRatio !== this.sharp) {
      this.stale = false;
      this.layout();
    }
    const box = this.o.root.getBoundingClientRect();
    const scroll = -box.top;
    const vh = this.height;
    let busy = false;
    const from = performance.now();
    const more = this.prepare(scroll, SPARE);
    // (after a long step the time of this picture says nothing about how fast this machine draws)
    if (performance.now() - from > SPARE * 2) this.rested = true;
    // whatever nobody looks at rests; what is heard goes on
    const still = this.paused || (!this.loud && now - this.seenAt > FORGOTTEN);
    if (scroll !== this.lastScroll) {
      this.lastScroll = scroll;
      this.dirty = 2;
    }

    // how fast the page goes by. (A jump to another place is no way)
    const way = this.calm || Math.abs(scroll - this.at) > vh * 2 ? 0 : (scroll - this.at || 0) / dt;
    this.at = scroll;
    this.speed = ease(this.speed, clamp(way, -6000, 6000), Math.abs(way) > Math.abs(this.speed) ? 16 : 2.6, dt);
    if (Math.abs(this.speed) < 5) this.speed = 0;
    const drive = 1 + Math.min(MOST - 1, Math.abs(this.speed) / PUSH);
    /** what is so far below the window, or above it, will soon be in it */
    const ahead = Math.min(vh * 1.5, Math.max(Math.abs(way), Math.abs(this.speed)) * AHEAD);
    const [above, below] = this.speed < 0 ? [ahead, 0] : [0, ahead];

    // the eye drifts a little with the pointer. When the page moves it falls behind, so whatever
    // stands out of the wall leans, and swings back
    const p = this.pointer;
    const follow = p.over && !this.calm;
    this.eyeX.to = follow ? (p.x / this.width - 0.5) * this.width * 0.16 : 0;
    this.eyeY.to = (follow ? (p.y / vh - 0.5) * vh * 0.16 : 0) - clamp(this.speed * 0.06, -0.24 * vh, 0.24 * vh);
    if (!this.eyeX.still || !this.eyeY.still) {
      this.eyeX.step(dt);
      this.eyeY.step(dt);
      busy = true;
    }
    const px = p.x - box.left;
    const py = p.y - box.top;
    const far = eyeDistance(vh, this.calm);

    if (this.wave) {
      busy = true;
      this.wave.r += dt * 1300;
      if (this.wave.r > Math.max(this.width, vh) * 1.4) this.wave = null;
    }
    const { wave } = this;

    // headings
    for (const r of this.raised) {
      const seen = r.ready && r.bottom > scroll - 60 && r.top < scroll + vh + 60;
      r.group.visible = seen;
      if (!r.ready) continue;
      if (r.top < scroll + vh * 0.96 + below) r.rise(this.first ? 0.1 : 0);
      if (r.update(dt, px, py, !this.calm && (p.over || (p.down && this.touch)), !this.calm && p.down, wave) && seen) busy = true;
    }

    if (this.keys.update(dt, px, py, p.over, wave, scroll - 60, scroll + vh + 60)) busy = true;
    if (this.rails.update(dt, scroll, vh, this.calm)) busy = true;

    // only the instruments in the window move
    this.near.length = 0;
    if (this.held && (now > this.held.until || this.held.slot.state !== 'ready')) this.held = null;
    let asked: Slot | null = this.held?.slot ?? null;
    let part: Region | null = this.held?.part ?? null;
    for (const s of this.slots) {
      if (!s.w || s.state !== 'ready') continue;
      const seen = s.y + s.h > scroll - 160 && s.y < scroll + vh + 160;
      const kit = s.kit!;
      kit.root.visible = seen;
      if (s.y < scroll + vh * 1.1 + below && s.y + s.h > scroll - above) s.rise.to = 1;
      if (!s.rise.still || (seen && wave)) {
        if (seen) busy = true;
        kit.root.scale.z = kit.scale * Math.max(0.001, s.rise.step(dt)) * (1 - 0.25 * dip(wave, s.cx, s.cy, s.w / 3));
      }
      if (!seen) continue;
      this.near.push(s as Near & Slot);
      const f = s.frame;
      const inside = p.over || p.down;
      const was = f.pointer.over;
      f.pointer.x = (px - s.cx) / kit.scale;
      f.pointer.y = (s.cy - py) / kit.scale;
      f.pointer.over = inside && px > s.x && px < s.x + s.w && py > s.y && py < s.y + s.h;
      f.pointer.down = p.down && f.pointer.over;
      // (one more time when the pointer has left: something may have to go back)
      if (f.pointer.over || was) s.resting = false;
      f.eye.x = (this.width / 2 + this.eyeX.x - s.cx) / kit.scale;
      f.eye.y = (s.cy - scroll - vh / 2 - this.eyeY.x) / kit.scale;
      f.eye.z = far / kit.scale;
      if (f.pointer.over && p.over && !this.held) [asked, part] = [s, partAt(kit, f.pointer.x, f.pointer.y, f.eye)];
      f.seen = clamp((scroll + vh - s.y) / (vh + s.h));
      f.night = this.night;
      f.calm = this.calm;
      s.tempo = ease(s.tempo, asked === s && part && part !== this.hushed ? kit.tempo : 1, 5, dt);
      this.speak(s, now);
      if ((s.resting || still) && !this.dirty) continue;
      // its own clock: how fast it is, and how fast the page goes by. (No step is long: see Frame.)
      const time = still ? 0 : Math.min(0.3, dt * (s.mod!.pace ?? PACE) * s.tempo * drive);
      const steps = Math.max(1, Math.ceil(time / 0.05 - 1e-3));
      f.dt = time / steps;
      try {
        for (let i = 0; i < steps && (!i || !s.resting); i++) {
          f.t += f.dt;
          s.resting = s.rig!.update?.(f) === false || this.calm;
        }
      } catch (err) {
        this.fail(s, err);
        continue;
      }
      if (!s.resting && !still) busy = true;
    }

    // (nothing is explained that is out of sight, or that was sent away)
    if (this.held && !this.near.includes(this.held.slot as Near & Slot)) {
      if (this.held.until < Infinity) this.held = null;
      part = null;
    }
    if (this.hush) [this.hush, this.hushed] = [false, part];
    if (part !== this.hushed || this.held) this.hushed = null;
    else part = null;
    if (this.explainer.update(dt, asked?.kit ?? null, part, asked?.figure ?? null, !!this.held)) busy = true;
    if (this.held && this.held.until < Infinity) busy = true;

    if (busy) this.dirty = Math.max(this.dirty, 1);
    if (this.dirty > 0) {
      this.dirty--;
      this.draw(scroll, vh, far);
      if (this.loud && !this.calm && !still && this.audio?.state === 'running')
        this.sound?.listen(dt, this.near, { top: scroll, width: this.width, height: vh, pointer: p.over ? { x: px, y: py } : null });
      if (this.first) {
        const fault = this.stage.fault();
        if (fault) return this.o.giveUp(fault);
        this.first = false;
        document.documentElement.classList.add('is-solid');
      }
    } else if (!busy && !more) {
      // nothing is moving, and everything is ready: rest until something does
      this.stop();
    }
  };

  /** The line under an instrument: each stays for as long as it takes to read, then comes the newest one. */
  private speak(s: Slot, now: number): void {
    if (s.next === s.said || !s.line || (now < s.until && !this.calm)) return;
    s.said = s.next;
    s.until = now + 900 + 28 * s.said.length;
    reword(s.line, () => (s.line!.textContent = s.said));
  }

  private draw(scroll: number, vh: number, far: number): void {
    const H = Math.min(this.page, this.height + this.over * 2);
    // a little ahead in the direction of travel: a phone scrolls faster than it can draw
    const lead = clamp((scroll - this.wasAt) * 1.5, 20 - this.over, this.over - 20);
    this.wasAt = scroll;
    const top = Math.round(clamp(scroll + lead - (H - vh) / 2, 0, Math.max(0, this.page - H)));
    this.o.canvas.style.transform = `translate3d(0, ${top}px, 0)`;
    this.stage.render({
      top,
      width: this.width,
      height: H,
      eyeX: this.width / 2 + this.eyeX.x,
      eyeY: scroll + vh / 2 + this.eyeY.x,
      eyeZ: far,
    });
    this.frames++;
  }
}
