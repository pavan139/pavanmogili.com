/**
 * Ties the stage to the page: where the wall is which color, which headings stand up, which
 * instruments are near enough to be built, and when a new picture is needed at all.
 *
 *   [data-band]   a stretch of wall; its color is the CSS variable --wall
 *   [data-raise]  a heading drawn as solid letters; the value is their depth in ems
 *   [data-rig]    a slot for an instrument, named after its file in src/wall/rigs
 *   [data-key]    a link or button drawn as a key, and [data-fader], a slider (keys.ts)
 */
import { Keys } from './keys';
import { Pace } from './pace';
import { Kit, type Frame, type Rig, type RigModule, Spring, clamp, eyeDistance } from './rig';
import { headingSurf, Raised } from './raise';
import type { Near, Sound, Touch } from './sound';
import { Stage, type Quality } from './stage';

const RIGS = import.meta.glob<{ default: RigModule }>('./rigs/*.ts');

interface Slot {
  el: HTMLElement;
  name: string;
  /** page px */
  x: number;
  y: number;
  w: number;
  h: number;
  /** idle, then its file is fetched, then it is built, then it moves */
  state: 'idle' | 'loading' | 'loaded' | 'building' | 'ready' | 'failed';
  mod: RigModule | null;
  kit: Kit | null;
  rig: Rig | null;
  /** the size it was built for */
  built: string;
  rise: Spring;
  frame: Frame;
  /** it said it has nothing more to do until something changes */
  resting: boolean;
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
}

/** CSS colors the browser hands back are always rgb(): turn one into a number. */
const probe = document.createElement('i');
function toHex(css: string): number {
  probe.style.color = '';
  probe.style.color = css;
  document.body.append(probe);
  const m = getComputedStyle(probe).color.match(/[\d.]+/g) ?? ['223', '225', '227'];
  probe.remove();
  return (Number(m[0]) << 16) | (Number(m[1]) << 8) | Number(m[2]);
}

/**
 * Pixels drawn for each px of the page, at least. An ordinary screen gets a picture finer than it
 * can show: thin edges and small print gain the most from that.
 */
const LEAST: Record<Quality, number> = { low: 1, mid: 1.25, high: 1.5 };

export class Wall {
  readonly stage: Stage;
  private readonly slots: Slot[] = [];
  private raised: Raised[] = [];
  private readonly keys: Keys;
  private readonly eyeX = new Spring(0, 0, 16);
  private readonly eyeY = new Spring(0, 0, 16);
  private pointer = { x: -1e4, y: -1e4, over: false, down: false };
  private width = 0;
  private height = 0;
  /** pixels of the screen for each px, when the page was last measured */
  private sharp = 0;
  private page = 0;
  private over = 0;
  private lastScroll = -1;
  private last = 0;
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
  private first = true;
  /** frames drawn (for tests) */
  frames = 0;

  constructor(private readonly o: WallOptions) {
    this.calm = o.calm;
    this.stage = new Stage(o.canvas, o.quality);
    this.keys = new Keys(this.stage, o.root, () => this.wake(), () => this.relayout(), (what, x, y) => this.touched(what, x, y));
    this.over = this.touch ? 150 : 100;
    for (const el of o.root.querySelectorAll<HTMLElement>('[data-rig]')) {
      this.slots.push({
        el,
        name: el.dataset.rig!,
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        state: 'idle',
        mod: null,
        kit: null,
        rig: null,
        built: '',
        rise: new Spring(0, 0, 22),
        frame: { t: 0, dt: 0, seen: 0, calm: this.calm, night: 0, pointer: { x: 0, y: 0, over: false, down: false }, eye: { x: 0, y: 0, z: 1000 } },
        resting: false,
      });
    }
  }

  async start(): Promise<void> {
    await this.stage.warm();
    this.theme();
    this.layout();
    const onMove = (e: PointerEvent) => {
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.over = e.pointerType !== 'touch';
      this.wake();
    };
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('pointerdown', (e) => {
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.down = true;
      if (this.loud) {
        const box = this.o.root.getBoundingClientRect();
        const [x, y] = [e.clientX - box.left, e.clientY - box.top];
        if (this.raised.some((r) => r.group.visible && r.holds(x, y))) this.touched('letter', x, y);
      }
      this.wake();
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
    addEventListener('scroll', () => this.wake(), { passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stop();
      else this.wake();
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
    this.wake();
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
   * browser let a page make sounds. What makes them is fetched the first time.
   */
  setSound(on: boolean): void {
    this.loud = on;
    if (on && !this.audio) {
      const audio = (this.audio = new AudioContext());
      import('./sound').then(
        ({ Sound }) => {
          if (this.ended) return;
          this.sound = new Sound(audio);
          this.sound.turn(this.loud);
          // the first thing to be heard, so nobody has to wait to find out whether it works
          this.sound.touch('down', 0.5, 0.9);
        },
        (err) => console.warn('[wall] the sounds could not be fetched', err),
      );
    }
    this.sound?.turn(on);
    if (on) this.sound?.touch('down', 0.5, 0.9);
    this.hear();
  }
  /** The loudspeaker is only held on to while there is something to hear. */
  private hear(): void {
    const { audio } = this;
    if (!audio || audio.state === 'closed') return;
    if (this.loud && !document.hidden) void audio.resume();
    else setTimeout(() => (!this.loud || document.hidden) && audio.state === 'running' && void audio.suspend(), document.hidden ? 0 : 400);
  }
  /** One of the page's own controls was touched, here on the page. */
  private touched(what: Touch, x: number, y: number): void {
    if (!this.loud || this.audio?.state !== 'running') return;
    this.sound?.touch(what, (x / this.width) * 2 - 1, 1 - ((y - Math.max(0, this.lastScroll)) / this.height) * 2);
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
    this.o.root.style.background = '';
    // (it would keep its memory as long as it has a size)
    this.o.canvas.width = this.o.canvas.height = 1;
  }

  wake(): void {
    this.dirty = Math.max(this.dirty, 2);
    // (there is nothing to draw on before the page has been measured once)
    if (this.running || this.ended || document.hidden || !this.height) return;
    this.running = true;
    this.rested = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }
  private stop(): void {
    cancelAnimationFrame(this.raf);
    this.running = false;
    this.sound?.rest();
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
    const H = Math.min(this.page, this.height + this.over * 2);
    this.stage.resize(w, H, this.pace.ratio(Math.max(LEAST[this.o.quality], Math.min(this.sharp || 1, 2)), w, H, this.stage.budget));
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
        const r = new Raised(this.stage, el, headingSurf, box.left, box.top, el.tagName === 'H1');
        this.colorOf(r);
        if (was || this.calm) r.settle();
        return r;
      });
    for (const r of were.values()) r.dispose();

    this.keys.layout(box.left, box.top);

    for (const s of this.slots) {
      const r = s.el.getBoundingClientRect();
      s.x = r.left - box.left;
      s.y = r.top - box.top;
      s.w = r.width;
      s.h = r.height;
      if (s.state === 'ready' && s.built !== this.sizeKey(s)) this.drop(s);
      else if (s.kit) this.putAt(s);
    }
    this.lastScroll = -1;
  }
  /** What an instrument is built for: its size, and how far it is to the edges of the window, where some rails end. */
  private sizeKey(s: Slot): string {
    return [s.w, s.h, s.x, this.width - s.x - s.w].map(Math.round).join(' ');
  }
  private putAt(s: Slot): void {
    s.kit!.root.position.set(s.x + s.w / 2, -(s.y + s.h / 2), 0);
  }
  private drop(s: Slot): void {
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

  private async build(s: Slot, mod: RigModule): Promise<void> {
    s.state = 'building';
    let made: Kit | null = null;
    try {
      const key = this.sizeKey(s);
      const small = !!mod.small && s.w < (mod.breakAt ?? 560);
      const size = small ? mod.small! : mod.size;
      // a rig without a size of its own is laid out in the slot's own pixels
      const [w0, h0] = size ?? [s.w, s.h];
      const scale = size ? Math.min(s.w / w0, s.h / h0) : 1;
      const kit = (made = new Kit(this.stage, w0, h0, small, scale, s.el));
      kit.left = s.x / scale;
      kit.right = (this.width - s.x - s.w) / scale;
      kit.wake = () => {
        s.resting = false;
        this.wake();
      };
      const rig = await mod.build(kit);
      kit.finish();
      if (this.ended || key !== this.sizeKey(s)) {
        rig.dispose?.();
        kit.dispose();
        s.state = 'loaded';
        this.wake();
        return;
      }
      s.kit = kit;
      s.rig = rig;
      s.built = key;
      s.state = 'ready';
      s.resting = false;
      // it comes out of the wall as it scrolls into view; one that is out already stays out
      if (this.calm) s.rise.set(1);
      kit.root.scale.set(scale, scale, scale * Math.max(0.001, s.rise.x));
      this.putAt(s);
      this.stage.scene.add(kit.root);
      s.el.classList.add('is-built');
      // a rig may show controls of its own: measure them too
      this.relayout();
    } catch (err) {
      if (made !== s.kit) made?.dispose();
      this.fail(s, err);
    }
    this.wake();
  }

  private click(e: MouseEvent): void {
    if ((e.target as HTMLElement).closest('a, button, input, select, summary, label')) return;
    const box = this.o.root.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    for (const s of this.slots) {
      if (!s.rig?.press || x < s.x || x > s.x + s.w || y < s.y || y > s.y + s.h) continue;
      const k = s.kit!.scale;
      s.rig.press((x - s.x - s.w / 2) / k, (s.y + s.h / 2 - y) / k);
      s.resting = false;
      this.wake();
    }
  }

  private readonly tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const raw = now - this.last;
    this.last = now;
    const dt = clamp(raw / 1000, 0.001, 0.05);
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
    if (scroll !== this.lastScroll) {
      this.lastScroll = scroll;
      this.dirty = 2;
    }

    // the eye drifts a little with the pointer
    const p = this.pointer;
    const follow = p.over && !this.calm;
    this.eyeX.to = follow ? (p.x / this.width - 0.5) * this.width * 0.16 : 0;
    this.eyeY.to = follow ? (p.y / vh - 0.5) * vh * 0.16 : 0;
    if (!this.eyeX.still || !this.eyeY.still) {
      this.eyeX.step(dt);
      this.eyeY.step(dt);
      busy = true;
    }
    const px = p.x - box.left;
    const py = p.y - box.top;
    const far = eyeDistance(vh, this.calm);

    // headings
    for (const r of this.raised) {
      const seen = r.bottom > scroll - 60 && r.top < scroll + vh + 60;
      r.group.visible = seen;
      if (!seen) continue;
      if (r.top < scroll + vh * 0.92) r.rise(this.first ? 0.15 : 0);
      if (r.update(dt, px, py, !this.calm && (p.over || (p.down && this.touch)), !this.calm && p.down)) busy = true;
    }

    if (this.keys.update(dt, px, py, p.over)) busy = true;

    // instruments: fetch and build them before they arrive, move only the ones in the window
    let next: Slot | null = null;
    let nearest = 0.9;
    this.near.length = 0;
    for (const s of this.slots) {
      if (!s.w) continue;
      // how far it is outside of the window, in windows
      const away = Math.max(scroll - s.y - s.h, s.y - scroll - vh) / vh;
      if (away < 2.5 && s.state === 'idle') void this.load(s);
      if (away < nearest && s.state === 'loaded') [next, nearest] = [s, away];
      if (s.state !== 'ready') continue;
      const seen = s.y + s.h > scroll - 160 && s.y < scroll + vh + 160;
      const kit = s.kit!;
      kit.root.visible = seen;
      if (!seen) continue;
      this.near.push(s as Near & Slot);
      const f = s.frame;
      if (s.y < scroll + vh * 0.94) s.rise.to = 1;
      if (!s.rise.still) {
        busy = true;
        kit.root.scale.z = kit.scale * Math.max(0.001, s.rise.step(dt));
      }
      const inside = p.over || p.down;
      const was = f.pointer.over;
      f.pointer.x = (px - s.x - s.w / 2) / kit.scale;
      f.pointer.y = (s.y + s.h / 2 - py) / kit.scale;
      f.pointer.over = inside && px > s.x && px < s.x + s.w && py > s.y && py < s.y + s.h;
      f.pointer.down = p.down && f.pointer.over;
      // (one more time when the pointer has left: something may have to go back)
      if (f.pointer.over || was) s.resting = false;
      f.eye.x = (this.width / 2 + this.eyeX.x - s.x - s.w / 2) / kit.scale;
      f.eye.y = (s.y + s.h / 2 - scroll - vh / 2 - this.eyeY.x) / kit.scale;
      f.eye.z = far / kit.scale;
      f.seen = clamp((scroll + vh - s.y) / (vh + s.h));
      f.night = this.night;
      f.calm = this.calm;
      f.dt = this.paused ? 0 : dt;
      f.t += f.dt;
      if (s.resting && !this.dirty) continue;
      if (this.paused && !this.dirty) continue;
      try {
        s.resting = s.rig!.update?.(f) === false || this.calm;
      } catch (err) {
        this.fail(s, err);
        continue;
      }
      if (!s.resting && !this.paused) busy = true;
    }

    // building one takes a frame or two, so they take turns, the one closest to the eye first
    if (next) {
      void this.build(next, next.mod!);
      // (such a frame says nothing about how fast this machine draws)
      this.rested = true;
      busy = true;
    }

    if (busy) this.dirty = Math.max(this.dirty, 1);
    if (this.dirty > 0) {
      this.dirty--;
      this.draw(scroll, vh, far);
      if (this.loud && !this.calm && !this.paused && this.audio?.state === 'running')
        this.sound?.listen(dt, this.near, { top: scroll, width: this.width, height: vh, pointer: p.over ? { x: px, y: py } : null });
      if (this.first) {
        const fault = this.stage.fault();
        if (fault) return this.o.giveUp(fault);
        this.first = false;
        document.documentElement.classList.add('is-solid');
      }
    } else if (!busy) {
      // nothing is moving: rest until something does
      this.stop();
    }
  };

  private draw(scroll: number, vh: number, far: number): void {
    const H = Math.min(this.page, this.height + this.over * 2);
    const top = Math.round(clamp(scroll - (H - vh) / 2, 0, Math.max(0, this.page - H)));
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
