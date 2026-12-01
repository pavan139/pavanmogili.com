/**
 * The readable layer of the tour: the panel that explains the current stop, the words pinned
 * to the model, and the controls. Everything a visitor reads is HTML type set on the page's
 * own margin; nothing is lettered into the scene at a size that depends on the camera.
 */
import type { Vector3 } from 'three';
import { ask, path, person } from '../content';
import { DISTRICTS, type Beat } from './beats';
import type { Insets, Stage } from './stage';
import type { Place, Tag } from './types';

/** the same test the stylesheets use: the words stand beside the picture, not under it */
export const SIDE = '(min-width: 640px) and (min-aspect-ratio: 5/4)';
/** the names of the parts, shown on the whole table, are registered under this instead of a stop */
export const WIDE = '@wide';

interface TagRec {
  beats: string[];
  el: HTMLElement;
  pos: Vector3;
  /** (a note) a second point its line must stand beyond */
  clear?: Vector3;
  place: Place;
  w: number;
  h: number;
  on: boolean;
  /** keep following its point until this time, while it fades out */
  until: number;
  /** the point it is pinned to, in CSS pixels, and whether that is in front of the camera */
  ax: number;
  ay: number;
  /** how far out its line must be to clear what it was told to (the same as `ay` if nothing) */
  cy: number;
  ok: boolean;
  /** where it is to go this frame */
  nx: number;
  /** where it is drawn, the foot of its leader within it, and the leader's length */
  x: number;
  y: number;
  stem: number;
  len: number;
  /** (a note on a nearer line is drawn over the leader of one further out) */
  z: number;
  shown: boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** the gap a note keeps from the nearest of its row's points, which its leader crosses */
const STEM = 18;
/** the least gap between two notes on one line */
const GAP = 10;

const HINT = 'Arrow keys step through the stops. Scroll or drag to move. Click the model to replay a stop.';
const HINT_WIDE = 'Drag to turn the table. Click a part to go to its stop.';

export class UI {
  panel = el('aside', 'run-panel');
  private kicker = el('p', 'run-kicker');
  private count = el('span', 'run-count');
  /** the count in words, for a screen reader: "Stop 3 of 23" */
  private stop = el('span', 'visually-hidden');
  private title = el('h2', 'run-title');
  private term = el('p', 'run-term');
  private body = el('p', 'run-body');
  private built = el('div', 'run-built');
  private endBox = el('div', 'run-end');
  /** the last stop lists the path that the blocks behind the request stand for, in words */
  private pathBox = el('div', 'run-path');
  private askBox = el('div', 'run-ask');
  private askTries = el('div', 'run-ask-tries');
  private askOut = el('div', 'run-ask-out');
  private text = el('div', 'run-text');
  private hint = el('p', 'run-hint', HINT);
  private rail = el('nav', 'run-rail');
  private back = el('button', 'run-btn run-back', 'Back');
  private next = el('button', 'run-btn run-next', 'Next');
  /** plays the tour hands-free: each stop is held long enough to read its paragraph */
  private play = el('button', 'run-btn run-play');
  /** (a phone) the whole table, from the head of the panel */
  private mapSmall = el('button', 'run-map');
  private map = el('button', 'run-rail-map', 'Whole table');
  private close = el('button', 'run-close');
  private wait = -1;
  private bar = el('div', 'run-progress-fill');
  private chips: HTMLButtonElement[] = [];
  private groups: HTMLElement[] = [];
  private tagLayer = el('div', 'run-tags');
  /** (a phone) an element as tall as the sheet is when it is not opened up: the measure of it */
  private probe = el('div', 'run-sheet-probe');
  private tags: TagRec[] = [];
  private showing: string | null = null;
  private current = -1;
  private pt = { x: 0, y: 0 };
  /** the bar's height and the page margin, in pixels */
  private barH = 52;
  private margin = 24;
  private opened = false;
  /** the words of a stop change after a moment (see setBeat): the wait, and whether to skip it */
  private swap = 0;
  private still = false;
  /** (a wide screen) a project's details, once asked for, are shown at every stop that has them */
  private keep = false;
  private wide = false;

  constructor(
    private root: HTMLElement,
    private beats: Beat[],
    private act: { next(): void; back(): void; jump(i: number): void; classic(): void; overview(): void; ask(q: string): string; play(): void; hold(): void },
    /** nothing eases: reduced motion, or stills for a picture */
    still = false,
  ) {
    this.still = still;
    root.removeAttribute('aria-hidden');
    this.panel.setAttribute('role', 'region');
    this.panel.setAttribute('aria-label', 'What this part of the model shows');
    const prog = el('div', 'run-progress');
    prog.append(this.bar);

    // the head: which part of the system, and how far along
    const head = el('div', 'run-head');
    // "3 / 23" is for the eye; the live text reads the same count out as "Stop 3 of 23"
    this.count.setAttribute('aria-hidden', 'true');
    this.mapSmall.type = 'button';
    this.mapSmall.setAttribute('aria-label', 'Whole table');
    this.mapSmall.setAttribute('aria-pressed', 'false');
    this.mapSmall.append(el('i'), el('i'), el('i'), el('i'));
    this.mapSmall.addEventListener('click', () => act.overview());
    head.append(this.kicker, this.stop, this.count, this.mapSmall);
    // one live region for the whole stop: a second one for the count would be read twice
    this.text.setAttribute('aria-live', 'polite');

    // the first stop's search box: a real search, answered in the panel and in the model
    const q = el('input', 'run-ask-q');
    q.type = 'search';
    q.name = 'q';
    q.placeholder = ask.placeholder;
    q.setAttribute('aria-label', ask.label);
    q.maxLength = 140;
    q.autocomplete = 'off';
    q.enterKeyHint = 'search';
    const go = el('button', 'run-btn run-ask-go', 'Search');
    go.type = 'button';
    this.askBox.setAttribute('role', 'search');
    const run = (text: string) => {
      const t = text.trim();
      if (!t) return;
      const h0 = this.panel.offsetHeight;
      this.askOut.innerHTML = this.act.ask(t);
      // the answer needs room: the panel opens up over the picture
      this.setOpen(true, h0);
      requestAnimationFrame(() => this.askOut.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    };
    // three questions to try, each under a short label: the label fills in the whole question
    for (const example of ask.tries) {
      const b = el('button', 'run-ask-try', example.label);
      b.type = 'button';
      b.setAttribute('aria-label', example.q);
      b.addEventListener('click', () => run((q.value = example.q)));
      this.askTries.append(b);
    }
    this.askBox.append(q, go);
    // a button and a key, not a form: a sandboxed frame may not let a form submit
    go.addEventListener('click', () => run(q.value));
    q.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      run(q.value);
    });
    this.askOut.setAttribute('aria-live', 'polite');
    this.text.append(head, this.title, this.term, this.body, this.askBox, this.askTries, this.askOut, this.built, this.endBox, this.pathBox);

    const nav = el('div', 'run-nav');
    this.back.type = this.next.type = this.play.type = 'button';
    this.setPlaying(false);
    this.play.addEventListener('click', () => act.play());
    nav.append(this.back, this.play, this.next);
    // reading at one's own pace takes over from the hands-free tour
    for (const type of ['pointerdown', 'wheel', 'focusin'] as const) this.text.addEventListener(type, () => act.hold(), { passive: true });
    // (a phone) the panel, opened up over the picture, closes again
    this.close.type = 'button';
    this.close.setAttribute('aria-label', 'Close');
    this.close.addEventListener('click', () => this.setOpen(false));
    this.panel.append(prog, this.close, this.text, this.hint, nav);

    // wide screens: every stop on one line under the picture, grouped by part of the system
    const rail = this.rail;
    rail.setAttribute('aria-label', 'All stops');
    const line = el('div', 'run-rail-line');
    let dots: HTMLElement | null = null;
    let last = -1;
    beats.forEach((b, i) => {
      if (b.district !== last) {
        last = b.district;
        const group = el('div', 'run-rail-group');
        dots = el('div', 'run-rail-dots');
        group.append(dots, el('span', 'run-rail-name', DISTRICTS[b.district]));
        line.append(group);
        this.groups.push(group);
      }
      const d = el('button', 'run-rail-dot');
      d.type = 'button';
      d.dataset.tip = b.title;
      d.setAttribute('aria-label', `Stop ${i + 1}, ${DISTRICTS[b.district]}: ${b.title}`);
      d.addEventListener('click', () => act.jump(i));
      dots!.append(d);
      this.chips.push(d);
      // (a group is as wide as it has stops, so every stop on the line is the same width)
      dots!.parentElement!.style.flexGrow = String(dots!.childElementCount);
    });
    this.map.type = 'button';
    this.map.setAttribute('aria-pressed', 'false');
    this.map.addEventListener('click', () => act.overview());
    rail.append(line, this.map);

    // the words on the model repeat what the panel says: they are for the eye only
    this.tagLayer.setAttribute('aria-hidden', 'true');
    root.append(this.tagLayer, rail, this.panel, this.probe);
    this.back.addEventListener('click', () => act.back());
    this.next.addEventListener('click', () => act.next());
    // a touch on the picture puts an opened panel away
    root.addEventListener('pointerdown', (e) => {
      if (this.opened && !(e.target as HTMLElement).closest('.run-panel')) this.setOpen(false);
    });
  }

  tag(beat: string | string[], text: string, pos: Vector3, place: Place = 'up', opts: { act?: () => void; clear?: Vector3 } = {}): Tag {
    const { act, clear } = opts;
    const note = place === 'up' || place === 'down';
    const e = el(act ? 'button' : 'span', `run-tag ${note ? `run-note run-note-${place}` : 'run-name'}${act ? ' run-part' : ''}`, text);
    if (act) {
      // (the keyboard has its own way to every stop: the keys, and the line of stops)
      (e as HTMLButtonElement).type = 'button';
      e.tabIndex = -1;
      e.addEventListener('click', act);
      // "03 Agents and tools": where there is no room for the name, the number stands for it
      const m = /^(\d+)\s+(.+)$/.exec(text);
      if (m) e.replaceChildren(el('b', '', m[1]), el('span', '', ` ${m[2]}`));
    }
    this.tagLayer.append(e);
    const rec: TagRec = { beats: ([] as string[]).concat(beat), el: e, pos, clear, place, w: 0, h: 0, on: false, until: 0, ax: 0, ay: 0, cy: 0, ok: false, nx: 0, x: NaN, y: NaN, stem: NaN, len: NaN, z: 0, shown: false };
    this.tags.push(rec);
    return {
      // (a note that counts is first written at its widest, and keeps that width: a figure
      // that changes never moves the note, or the ones beside it)
      set: (t: string) => {
        if (e.textContent === t) return;
        if (rec.w) e.style.minWidth = `${rec.w}px`;
        e.textContent = t;
      },
    };
  }

  /**
   * Where the picture goes: the part of the page the words leave free. It fades into the
   * paper inside each edge of that (`fade`: left, top, right, bottom).
   */
  insets(intro = false): Insets {
    const side = matchMedia(SIDE).matches;
    // the labels are measured again whenever the layout may have changed (a web font arriving,
    // a turned phone)
    for (const t of this.tags) t.w = 0;
    this.barH = document.querySelector<HTMLElement>('.bar')?.offsetHeight ?? 52;
    this.margin = parseFloat(getComputedStyle(this.tagLayer).paddingLeft) || 24;
    if (intro) {
      // The first screen. Upright: the picture is between the words at the head of the page
      // and those at its foot. Wide: beside the column of words.
      const box = (sel: string) => document.querySelector<HTMLElement>(sel)?.getBoundingClientRect();
      if (side) return { left: (box('.intro-copy')?.right ?? 0) - 16, top: 0, right: 0, bottom: 0, fade: [72, 72, 40, 130] };
      const head = box('.intro-top');
      const foot = box('.intro-foot');
      return { left: 0, right: 0, top: (head?.bottom ?? this.barH) + 6, bottom: Math.max(0, innerHeight - (foot?.top ?? innerHeight)) + 6, fade: [24, 20, 24, 20] };
    }
    // Layout boxes, not painted ones: the panel slides in when the tour opens, and a
    // measurement taken in the middle of that would frame every stop off-centre.
    const p = this.panel;
    if (side) {
      const rail = this.rail;
      return { left: p.offsetLeft + p.offsetWidth, top: this.barH, right: 0, bottom: rail.offsetHeight ? Math.max(0, innerHeight - rail.offsetTop) : 0, fade: [64, 40, 48, 40] };
    }
    // (the sheet's own height, not the panel's: opened up, or on its way back, the panel lies
    // over the picture, and the picture keeps its place)
    return { left: 0, right: 0, top: this.barH, bottom: this.probe.offsetHeight || p.offsetHeight, fade: [16, 36, 16, 36] };
  }

  /**
   * Open the panel up to all it has to say (a project's details, the answers to a search), or
   * put it back. On a phone it grows over the picture, and the picture keeps its place.
   */
  private setOpen(on: boolean, from = this.panel.offsetHeight) {
    if (on !== this.opened) {
      this.opened = on;
      this.panel.classList.toggle('is-open', on);
      this.built.querySelector('.run-built-row')?.setAttribute('aria-expanded', String(on));
      if (!on) this.text.scrollTop = 0;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia(SIDE).matches) return;
    const to = this.panel.offsetHeight;
    if (from > 0 && Math.abs(to - from) > 2) this.panel.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 380, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
  }

  /** returns true when the stop changed */
  setBeat(i: number): boolean {
    if (i === this.current) return false;
    const first = this.current < 0;
    this.current = i;
    const b = this.beats[i];
    // the controls and the line of stops answer at once
    this.back.disabled = i === 0;
    const go = b.end ? 'Start over' : i === 0 ? 'Start' : 'Next';
    this.next.textContent = go;
    // the name is the visible text, without the arrow the stylesheet draws after it
    this.next.setAttribute('aria-label', go);
    this.bar.style.transform = `scaleX(${i / (this.beats.length - 1)})`;
    this.chips.forEach((c, k) => {
      c.classList.toggle('is-on', k === i);
      c.classList.toggle('is-done', k < i);
      if (k === i) c.setAttribute('aria-current', 'step');
      else c.removeAttribute('aria-current');
    });
    this.groups.forEach((g, k) => g.classList.toggle('is-on', k === b.district));
    // The words: those of the stop being left go first, quickly, and then the new ones come
    // in, so one stop's words are never cut to the next's. (Moving fast through several
    // stops, the words wait until the last of them.)
    clearTimeout(this.swap);
    if (first || this.still) this.fill(i);
    else {
      this.text.classList.remove('is-in');
      this.text.classList.add('is-out');
      this.swap = window.setTimeout(() => this.fill(this.current), 130);
    }
    return true;
  }

  /** set the words of a stop */
  private fill(i: number) {
    const b = this.beats[i];
    this.text.classList.remove('is-out');
    // a new stop starts closed on a phone; on a wide screen details once asked for stay on
    const open = this.keep && !!b.built && matchMedia(SIDE).matches;
    if (open !== this.opened) this.setOpen(open);
    this.kicker.textContent = b.kicker;
    this.count.textContent = `${i + 1} / ${this.beats.length}`;
    this.stop.textContent = `Stop ${i + 1} of ${this.beats.length}`;
    this.title.textContent = b.title;
    this.term.textContent = b.term ?? '';
    this.term.hidden = !b.term;
    this.body.textContent = b.text;
    this.askBox.hidden = this.askTries.hidden = this.askOut.hidden = i !== 0;
    this.built.replaceChildren();
    this.built.hidden = !b.built;
    if (b.built) {
      const k = b.built;
      // one line of evidence, always in view; the rest opens under it
      const row = el('button', 'run-built-row');
      row.type = 'button';
      row.setAttribute('aria-expanded', String(this.opened));
      const words = el('span', 'run-built-words');
      words.append(el('strong', 'run-built-name', k.name), el('span', 'run-built-short', k.short));
      row.append(words, el('span', 'run-built-icon'));
      row.addEventListener('click', () => {
        this.setOpen(!this.opened);
        this.keep = this.opened;
      });
      const more = el('div', 'run-built-more');
      const fig = el('p', 'run-figure');
      fig.append(el('strong', '', k.figure), document.createTextNode(` ${k.figureText}`));
      const links = el('p', 'run-links');
      for (const l of k.links) {
        const a = el('a', '', l.label);
        a.href = l.href;
        a.target = '_blank';
        a.rel = 'noopener';
        links.append(a);
      }
      more.append(el('p', 'run-line', k.line), fig, el('p', 'run-caveat', k.caveat), links);
      this.built.append(row, more);
    }
    this.endBox.replaceChildren();
    this.endBox.hidden = !b.end;
    this.pathBox.replaceChildren();
    this.pathBox.hidden = !b.end;
    if (b.end) {
      const mk = (label: string, href: string, primary = false) => {
        const a = el('a', primary ? 'run-btn run-btn-solid' : 'run-btn', label);
        a.href = href;
        if (!href.startsWith('mailto:')) {
          a.target = '_blank';
          a.rel = 'noopener';
        }
        return a;
      };
      this.endBox.append(mk('Email', `mailto:${person.email}`, true), mk('GitHub', person.links.github), mk('LinkedIn', person.links.linkedin));
      // most recent first: the tallest block, nearest the request
      const list = el('ol', 'run-path-list');
      for (const p of [...path].reverse()) {
        const li = el('li', 'run-path-step');
        li.append(el('span', 'run-path-years', p.years), el('span', 'run-path-org', p.org));
        list.append(li);
      }
      const all = el('button', 'run-path-all', 'One-page view');
      all.type = 'button';
      all.addEventListener('click', () => this.act.classic());
      this.pathBox.append(list, all);
    }
    this.text.classList.remove('is-in');
    void this.text.offsetWidth;
    this.text.classList.add('is-in');
    this.text.scrollTop = 0;
  }

  /** the hands-free tour is running (or not) */
  setPlaying(on: boolean) {
    this.play.setAttribute('aria-pressed', String(on));
    this.play.setAttribute('aria-label', on ? 'Pause the tour' : 'Play the tour');
    this.play.title = on ? 'Pause' : 'Play the tour';
    this.panel.classList.toggle('is-playing', on);
    if (!on) this.setWait(0);
  }

  /** how much of this stop's reading time has passed, 0 to 1: the Next button fills with it */
  setWait(u: number) {
    const v = Math.round(Math.max(0, Math.min(1, u)) * 200) / 200;
    if (v === this.wait) return;
    this.wait = v;
    this.next.style.setProperty('--wait', String(v));
  }

  setOverview(on: boolean) {
    this.wide = on;
    this.root.classList.toggle('is-wide', on);
    for (const b of [this.map, this.mapSmall]) b.setAttribute('aria-pressed', String(on));
    this.map.textContent = on ? 'Back to the stop' : 'Whole table';
    this.mapSmall.setAttribute('aria-label', on ? 'Back to the stop' : 'Whole table');
    this.hint.textContent = on ? HINT_WIDE : HINT;
    if (on) this.setOpen(false);
  }

  /**
   * Which words are on the model: a stop's (by its id) once the request is there, the names
   * of the parts on the whole table, or none while the view is on its way somewhere.
   */
  show(id: string | null) {
    if (this.wide) id = WIDE;
    if (id === this.showing) return;
    this.showing = id;
    const now = performance.now();
    for (const t of this.tags) {
      const on = id != null && t.beats.includes(id);
      if (on === t.on) continue;
      t.on = on;
      if (!on) t.until = now + 240;
      t.el.classList.toggle('is-on', on);
    }
  }

  /**
   * Pin the words to the model. A name sits on its point. Notes are set as a drawing's are:
   * all those above a mechanism stand on one line, all those below it on another, each over
   * its own point with a fine vertical leader down (or up) to it.
   */
  place(stage: Stage) {
    const now = performance.now();
    const W = stage.width;
    const ins = stage.insets;
    const lo = Math.ceil(Math.max(ins.left + 8, this.margin));
    const hi = Math.floor(W - Math.max((ins.right ?? 0) + 8, this.margin));
    const top = Math.max(ins.top, this.barH) + 4;
    const bottom = stage.height - ins.bottom - 4;
    const up: TagRec[] = [];
    const down: TagRec[] = [];
    const names: TagRec[] = [];
    for (const t of this.tags) {
      if (!t.on && now > t.until) {
        if (t.shown) {
          t.shown = false;
          t.el.style.visibility = 'hidden';
        }
        continue;
      }
      if (!t.w) {
        // (whole pixels, rounded up: a word set to the pixel is sharp, and never past its margin)
        const r = t.el.getBoundingClientRect();
        t.w = Math.ceil(r.width);
        t.h = Math.ceil(r.height);
        t.x = NaN;
      }
      const dx = t.x - t.ax;
      const dy = t.y - t.ay;
      if (t.clear) stage.project(t.clear, this.pt);
      const cy = this.pt.y;
      t.ok = stage.project(t.pos, this.pt);
      t.ax = Math.round(this.pt.x);
      t.ay = Math.round(this.pt.y);
      t.cy = t.clear ? (t.place === 'up' ? Math.min(t.ay, cy) : Math.max(t.ay, cy)) : t.ay;
      // a word belongs to a point in the picture: where its point is not, it is not either
      if (t.ax < ins.left + 2 || t.ax > W - (ins.right ?? 0) - 2 || t.ay < top - 4 || t.ay > bottom + 4) t.ok = false;
      if (!t.ok) {
        // (or behind the camera: there is nowhere to put it)
        if (t.shown) {
          t.shown = false;
          t.el.style.visibility = 'hidden';
        }
      } else if (!t.on && !Number.isNaN(dx)) {
        // on its way out: it goes with its point, as it stood
        this.put(t, t.ax + dx, t.ay + dy, t.stem, t.len, t.z);
      } else if (t.place === 'up') up.push(t);
      else if (t.place === 'down') down.push(t);
      else {
        const x = t.place === 'name' ? t.ax - t.w / 2 : t.place === 'start' ? t.ax : t.ax - t.w;
        t.nx = clamp(x, lo, Math.max(lo, hi - t.w));
        names.push(t);
      }
    }
    // names that stand on one line (a row of parts, each named in front of it) part where
    // they would touch, by the same amount each way
    const line = (t: TagRec) => Math.round(t.ay / 6);
    names.sort((a, b) => line(a) - line(b) || a.ax - b.ax);
    for (let i = 0, j = 0; i < names.length; i = j) {
      while (j < names.length && line(names[j]) === line(names[i])) j++;
      if (j - i > 1) this.part(names.slice(i, j), lo, hi, 5);
    }
    for (const t of names) this.put(t, Math.round(t.nx), Math.round(t.ay - t.h / 2), 0, 0);
    this.row(up, -1, lo, hi, top, bottom);
    this.row(down, 1, lo, hi, top, bottom);
  }

  /** the notes on one side of a mechanism: above (-1) or below (1) their points */
  private row(list: TagRec[], dir: 1 | -1, lo: number, hi: number, top: number, bottom: number) {
    if (!list.length) return;
    list.sort((a, b) => a.ax - b.ax);
    // They stand on one line where they can. A note that would have to leave its own point
    // to make room goes on a second line, further out, and its leader passes behind the first.
    const lines: TagRec[][] = [];
    for (const t of list) {
      let home = lines.find((line) => this.fit([...line, t], lo, hi));
      if (!home) lines.push((home = []));
      home.push(t);
    }
    let h = 0;
    let edge = dir < 0 ? Infinity : -Infinity;
    for (const t of list) {
      h = Math.max(h, t.h);
      edge = dir < 0 ? Math.min(edge, t.cy - STEM) : Math.max(edge, t.cy + STEM);
    }
    // the line stands clear of the nearest point, and the outermost line is inside the picture
    const step = h + 6;
    const n = lines.length;
    edge = dir < 0 ? Math.max(edge, top + h + (n - 1) * step) : Math.min(edge, bottom - h - (n - 1) * step);
    lines.forEach((line, k) => {
      this.fit(line, lo, hi);
      const e = edge + dir * k * step;
      for (const t of line) {
        const x = Math.round(t.nx);
        this.put(t, x, Math.round(dir < 0 ? e - t.h : e), Math.round(clamp(t.ax - x, 9, t.w - 9)), Math.max(0, Math.round(dir < 0 ? t.ay - e : e - t.ay)), n - k);
      }
    });
  }

  /**
   * Set the notes of one line (in order, left to right) each over its own point, parting any
   * two that would touch. False when one would have to leave its point to make room.
   */
  private fit(line: TagRec[], lo: number, hi: number): boolean {
    const solo = (t: TagRec) => clamp(t.ax - t.w / 2, lo, Math.max(lo, hi - t.w));
    for (const t of line) t.nx = solo(t);
    this.part(line, lo, hi, GAP);
    if (line[0].nx < lo - 0.5) return false;
    for (const t of line) {
      const over = (x: number) => t.ax >= x + 8.5 && t.ax <= x + t.w - 8.5;
      if (over(solo(t)) && !over(t.nx)) return false;
    }
    return true;
  }

  /**
   * Part the words of one line (in order, left to right, each already where it would stand
   * alone): any two that would touch move apart by the same amount, and then none may pass
   * the one before it or either margin.
   */
  private part(line: TagRec[], lo: number, hi: number, gap: number) {
    const n = line.length;
    for (let i = 1; i < n; i++) {
      const over = line[i - 1].nx + line[i - 1].w + gap - line[i].nx;
      if (over > 0) {
        line[i - 1].nx -= over / 2;
        line[i].nx += over / 2;
      }
    }
    line[0].nx = Math.max(line[0].nx, lo);
    for (let i = 1; i < n; i++) line[i].nx = Math.max(line[i].nx, line[i - 1].nx + line[i - 1].w + gap);
    line[n - 1].nx = Math.min(line[n - 1].nx, Math.max(lo, hi - line[n - 1].w));
    for (let i = n - 2; i >= 0; i--) line[i].nx = Math.min(line[i].nx, line[i + 1].nx - gap - line[i].w);
  }

  private put(t: TagRec, x: number, y: number, stem: number, len: number, z = 0) {
    if (!t.shown) {
      t.shown = true;
      t.el.style.visibility = 'visible';
    }
    if (x === t.x && y === t.y && stem === t.stem && len === t.len && z === t.z) return; // nothing moved: no style write
    t.x = x;
    t.y = y;
    t.stem = stem;
    t.len = len;
    t.z = z;
    t.el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    t.el.style.setProperty('--stem', `${stem}px`);
    t.el.style.setProperty('--len', `${len}px`);
    t.el.style.zIndex = String(z);
  }
}
