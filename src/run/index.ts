/**
 * The request run. One marble (a request) follows a path through the system around a
 * language model. The visitor moves it stop by stop (Next, arrow keys) or scrubs it
 * (wheel, drag). Every mechanism is a function of where the marble is, so it plays
 * forwards and backwards, and nothing moves faster than the eye can follow.
 */
import './run.css';
import { type BufferGeometry, Group, Mesh, MeshBasicMaterial, Object3D, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Bus } from '../lib/bus';
import type { Perf } from '../perf';
import { SHOT, beats } from './beats';
import { Batch, PAL, clamp, lerp, makeMats, planGeo, ss, tinted, type Mats } from './kit';
import { Stage, TABLE, type Framing } from './stage';
import { agents } from './stations/c';
import { evaluation } from './stations/d';
import { inference } from './stations/b';
import { retrieval } from './stations/a';
import { asking } from './stations/ask';
import { site } from './stations/site';
import { search } from '../classic/search/search';
import { renderAnswer } from '../classic/search/ui';
import { LANES, LOOP, ROW_Z, TOTAL, TRACK_W, at, buildTrack, ribbon } from './track';
import type { Ctx, Station } from './types';
import { UI, WIDE } from './ui';

export interface RunHandle {
  engine: { setActive(on: boolean): void };
}

const MAX_SPEED = 11; // table units per second: brisk, never a blur
const SMOOTH = 0.42;
/** before the tour the request runs the circuit on its own, a little slower than a visitor would send it */
const CRUISE = 7.5;
/** the opening: the drawing takes this long to appear, the paint follows */
const DRAW_S = 1.5;
const WASH_AFTER = 0.7;
const WASH_S = 1.8;

export async function bootRun(opts: { perf: Perf; bus: Bus; root: HTMLElement; onProgress(p: number, label: string): void }): Promise<RunHandle> {
  const { perf, bus, root } = opts;
  const params = new URLSearchParams(location.search);
  const shots = params.has('shots');
  // (for filming: time stands still until it is stepped, one frame at a time, from outside)
  const film = params.has('film');
  let filmed = 0;
  const clock = () => (film ? filmed : performance.now());
  // (and a wait is a wait on that clock)
  const due: [number, () => void][] = [];
  const after = (ms: number, fn: () => void) => (film ? due.push([filmed + ms, fn]) : setTimeout(fn, ms));
  // reduced motion: no rolling, no camera moves, no idle loops. Each stop is a still.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const snap = shots || calm;
  const timing: Record<string, number> = { start: performance.now() };
  opts.onProgress(0.15, 'Loading');
  await Promise.all([document.fonts.load("700 96px 'Instrument Sans'"), document.fonts.load("600 96px 'Instrument Sans'")]).catch(() => {});
  timing.fonts = performance.now();
  opts.onProgress(0.35, 'Building the table');

  const mats = makeMats();
  // phones keep the ink-and-wash finish but skip ambient occlusion: it is the costliest pass per pixel
  const settings = shots || film
    ? { pixelBudget: 4e6, msaa: 4, post: Number(params.get('post') ?? 2), shadows: true }
    : perf.device.coarse
      ? { ...perf.settings, post: Math.min(perf.settings.post, 1) }
      : perf.settings;
  const stage = new Stage(root, mats, settings);
  // the lane, the pads and the table's edge are the same paper as the ground, a tone darker
  stage.painted(mats.cardDim, 0.86);
  const batch = new Batch();
  const dyn = new Group();

  let s = beats[0].s;
  let target = s;
  // once the marble has been round the circuit, the trail behind it may cross the seam
  let lapped = false;
  let vel = 0;
  let nav: number | null = 0;
  let entered = false;
  let enteredAt = 0;
  // seconds since the picture began to be made (see the opening, in the frame loop)
  let opening = snap ? 1e3 : -0.35;
  if (!snap) stage.setDrawn(0, 0);
  // whether the request has left the start on its own, before the tour
  let roamed = false;
  let active = true;
  let snapAll = true;

  let wide = false;
  let wideAt = 0;
  /** a replay in progress: where the request is to come back to */
  let again: number | null = null;
  const stopIndex = (dir: 1 | -1) => {
    // (during a replay the request is on its way back to a stop: that stop is where it is)
    const from = again ?? target;
    if (dir > 0) {
      const i = beats.findIndex((b) => b.s > from + 0.05);
      return i < 0 ? beats.length - 1 : i;
    }
    for (let i = beats.length - 1; i >= 0; i--) if (beats[i].s < from - 0.05) return i;
    return 0;
  };
  const setWide = (on: boolean) => {
    if (wide === on) return;
    ui.setOverview((wide = on));
    wideAt = clock();
  };
  const go = (i: number) => {
    setWide(false);
    again = null;
    nav = i;
    target = beats[i].s;
    // a long way off: cut there (a short fade), arriving from just before the stop so its
    // mechanism still plays, instead of racing the camera across the table
    if (Math.abs(target - s) > 34) {
      const from = clamp(target - 7 * Math.sign(target - s), 0, TOTAL);
      const cut = () => {
        s = from;
        vel = 0;
        snapAll = true;
        stage.snap();
        root.classList.remove('is-cut');
      };
      target = s;
      if (snap) cut();
      else {
        root.classList.add('is-cut');
        after(240, () => {
          cut();
          target = beats[i].s;
        });
      }
      if (snap) target = beats[i].s;
    }
  };
  // from the last stop the request does not jump back: it rolls on, round the way back,
  // into the stop it started from
  const onward = () => {
    waited = 0;
    if ((again ?? target) < beats[beats.length - 1].s - 0.05) return go(stopIndex(1));
    setWide(false);
    again = null;
    nav = 0;
    target = LOOP + beats[0].s;
  };
  // ---- the hands-free tour ---------------------------------------------------------------
  // Play walks the stops on its own. Each is held for as long as its paragraph takes to read,
  // and the Next button fills while it waits. Going on by hand keeps it playing;
  // anything else (going back, reading the panel, turning the table) hands the pace back.
  let playing = false;
  let waited = 0;
  const hold = (i: number) => clamp(2.4 + beats[i].text.split(/\s+/).length * 0.27, 4.5, 11);
  const setPlaying = (on: boolean) => {
    if (playing === on) return;
    playing = on;
    waited = 0;
    ui.setPlaying(on);
  };
  const ui = new UI(root, beats, {
    next: onward,
    back: () => {
      setPlaying(false);
      go(stopIndex(-1));
    },
    jump: (i) => {
      setPlaying(false);
      go(i);
    },
    classic: () => document.querySelector<HTMLButtonElement>('[data-view-toggle]')?.click(),
    overview: () => {
      setPlaying(false);
      setWide(!wide);
    },
    play: () => {
      setPlaying(!playing);
      // from the last stop, playing starts the circuit again
      if (playing && nav === beats.length - 1) onward();
    },
    hold: () => setPlaying(false),
    // the first stop's question: the real search, shown in the model as well as in the panel
    ask: (q) => {
      const a = search(q);
      live.show(a);
      return renderAnswer(a);
    },
  }, snap || film);

  // ---- one thing at a time ---------------------------------------------------------------
  // Every station, and each length of the lane, is built into its own group. A group lies
  // flat inside the table until the request heads for it, then rises; afterwards it sinks
  // back. So a stop shows one mechanism, and the whole table is a view you ask for.
  interface Section {
    root: Group;
    /** the merged, unmoving structure */
    still: Group;
    /** moving parts and printed text */
    moving: Group;
    /** its outline on the paper, shown while it is folded away */
    plan?: Mesh;
  }
  const sections = new Map<string, Section>();
  const sectionOf = (key: string) => {
    let x = sections.get(key);
    if (!x) {
      x = { root: new Group(), still: new Group(), moving: new Group() };
      x.root.add(x.still, x.moving);
      sections.set(key, x);
    }
    return x;
  };
  const batches: Batch[] = [batch];
  let building = 'base';
  // stations add their moving parts here; they land in whichever section is being built
  const parts = {
    add(...o: Object3D[]) {
      (building === 'base' ? dyn : sectionOf(building).moving).add(...o);
      return parts;
    },
  } as unknown as Group;
  const ctx: Ctx = {
    batch,
    mats,
    dyn: parts,
    sphere: new SphereGeometry(0.5, 32, 20),
    tag: (b, t, p, place, clear) => ui.tag(b, t, p, place, { clear }),
    begin(key) {
      building = key;
      for (const b of batches) b.section = key;
    },
  };
  // each part of the system is built with its own hue: its accent parts and everything
  // that is at work there. The request, its path and the site around it keep the request's blue.
  const zones: [Batch, Mats][] = [];
  // the parts at work carry the request's colour: the one colour on the table
  const work = tinted(PAL.work);
  const zone = (): Ctx => {
    const zb = new Batch();
    const zm: Mats = { ...mats, accent: work, live: work };
    zones.push([zb, zm]);
    batches.push(zb);
    return { ...ctx, batch: zb, mats: zm };
  };
  const stations: Station[] = [...retrieval(zone()), ...inference(zone()), ...agents(zone()), ...evaluation(zone())];
  const live = asking(zone(), beats[0].s);
  stations.push(live.station);
  const wasOn = stations.map(() => false);
  LANES.forEach(([a, b], i) => {
    ctx.begin(`lane${i}`);
    buildTrack(batch, a, b);
  });
  ctx.begin('base');
  const around = site(ctx, beats);

  // the slab under the printed top
  batch.box('cardDim', TABLE.w + 0.8, 2.6, TABLE.d + 0.8, 0, 0, -3.0);
  const R = ROW_Z;
  ctx.begin('lane0');
  batch.cyl('accent', 0.66, 0.02, -30.5, R[0], 0.022, 40);
  batch.cyl('cardDim', 0.5, 0.024, -30.5, R[0], 0.022, 40);
  ctx.begin('base');
  // The five parts of the system are named on the view of the whole table, in type, each
  // beside its row. A name is also a way in: it goes to the first stop of its part.
  const part = (n: number, x: number, row: number, place: 'start' | 'end') => {
    const first = beats.findIndex((b) => b.district === n);
    ui.tag(WIDE, beats[first].kicker, new Vector3(x, 0, R[row] + 4.0), place, { act: () => go(first) });
  };
  part(1, -20.4, 0, 'start');
  part(2, 24.4, 1, 'end');
  part(3, -24.4, 2, 'start');
  part(4, 24.4, 3, 'end');
  part(5, -7.4, 3, 'end');

  const placeBuilt = (built: Map<string, Group>) => {
    for (const [key, g] of built) (key === 'base' ? stage.world : sectionOf(key).still).add(g);
  };
  placeBuilt(batch.build(mats));
  stage.world.add(dyn);
  for (const [zb, zm] of zones) placeBuilt(zb.build(zm));
  for (const x of sections.values()) stage.world.add(x.root);

  // ---- the plan --------------------------------------------------------------------------
  // The table is a drawing of the whole system. A part that is folded away leaves its plan
  // on the paper in fine ruled line, so a stop shows one mechanism standing in the map of
  // all the others, and a part rises out of its own outline.
  const PLAN_LINE = 0.027;
  const planInk = new MeshBasicMaterial({ color: '#555a64', transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const planOf = (key: string, geo: BufferGeometry) => {
    const mesh = new Mesh(geo, planInk.clone());
    mesh.position.y = 0.014;
    mesh.visible = false;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    stage.world.add(mesh);
    sectionOf(key).plan = mesh;
  };
  const loops = new Map<string, number[][]>();
  for (const b of batches) for (const [key, list] of b.plans) loops.set(key, [...(loops.get(key) ?? []), ...list]);
  LANES.forEach(([a, b], i) => {
    // a length of lane: its two kerbs, and a ring at each stop on it
    const e = TRACK_W / 2 + 0.16;
    const h = PLAN_LINE / 2;
    const parts = [ribbon(-e - h, 0, -e + h, 0, a, b), ribbon(e - h, 0, e + h, 0, a, b)].map((g) => {
      const flat = g.toNonIndexed();
      flat.deleteAttribute('uv');
      flat.deleteAttribute('normal');
      return flat;
    });
    const rings = loops.get(`lane${i}`);
    if (rings) parts.push(planGeo(rings, PLAN_LINE));
    loops.delete(`lane${i}`);
    planOf(`lane${i}`, mergeGeometries(parts, false)!);
  });
  for (const [key, list] of loops) planOf(key, planGeo(list, PLAN_LINE));
  /**
   * How dark the plan is drawn: a pencil underdrawing, far fainter than the outline of anything
   * standing. It is for a picture wide enough to show the neighbouring parts whole. An upright
   * one (a phone) shows only a corner of this and an arc of that, which reads as smudges, so
   * there the paper round a mechanism is left bare.
   */
  const PLAN_INK = 0.2;
  // which section each stop shows
  const SHOWS: Record<string, string> = {
    start: 'ask',
    'rag-ask': 'plandesk',
    'rag-find': 'plandesk+shelf',
    'rag-cite': 'plandesk',
    'time-then': 'temporal',
    'time-now': 'temporal',
    'batch-wait': 'servegate',
    'batch-go': 'servegate',
    model: 'model',
    'spec-draft': 'spec',
    'spec-verify': 'spec',
    'spec-bonus': 'spec',
    'cap-issue': 'capability',
    'cap-door': 'capability',
    'agent-loop': 'loop',
    'crash-commit': 'runtime',
    'crash-retry': 'runtime',
    'eval-plant': 'regression',
    'eval-gate': 'regression',
    lineage: 'lineages',
    mcp: 'turtledove',
    product: 'turtledove',
    end: 'end',
  };
  // (a stop may stand more than one section up: "a+b")
  const shown = new Map(Object.entries(SHOWS).map(([id, list]) => [id, new Set(list.split('+'))]));
  const risen = new Map<string, number>();
  /** how far each section should be up: 1 standing, 0 flat inside the table */
  const goalOf = (key: string, showing: Set<string> | undefined, order: number) => {
    // the whole table comes up as a wave along the path, not all at once
    if (wide && (snap || clock() - wideAt >= order * 55)) return 1;
    const lane = key.startsWith('lane');
    // the first screen shows the whole machine. On entering, it folds into the table as a
    // wave along the path, and from then on each part stands only while the request needs it
    if (!entered) return 1;
    if (!snap && clock() - enteredAt < 250 + order * 45) return 1;
    if (lane) {
      // a length of lane is out while the request is on it, and a little before and after
      const n = Number(key.slice(4));
      const [a, b] = LANES[n];
      const on = ss(a - 14, a - 9, s) * (1 - ss(b + 8, b + 13, s));
      // the circuit is closed: the way back is in view from the first stops, and the first
      // row from the end of the way back
      if (n === 4) return Math.max(on, 1 - ss(10, 15, s));
      if (n === 0) return Math.max(on, ss(LOOP - 14, LOOP - 9, s));
      return on;
    }
    return showing?.has(key) ? 1 : 0;
  };
  const settle = (u: number) => {
    const c = 1.1;
    const v = u - 1;
    return 1 + (c + 1) * v * v * v + c * v * v;
  };
  /** a length of lane rises out of the table, and sinks back into it */
  const lift = (g: Group, e: number) => {
    g.scale.y = Math.max(e, 0.002);
    g.position.y = -0.45 * (1 - Math.min(e, 1));
  };
  /**
   * A mechanism stands up as a pop-up does. Every point swings on a hinge at its own foot,
   * from lying flat on the page (away from the reader) to upright, so a box passes through
   * every parallelogram on the way, exactly as folded card does when a book opens. `e` is
   * 0 flat, 1 upright; a little past 1 it leans forward, which is the card settling.
   * (Flat, it slips under the surface of the table, so nothing is left lying on the paper.)
   */
  const popUp = (g: Group, e: number) => {
    const a = e * (Math.PI / 2);
    const up = Math.max(Math.sin(a), 0.002);
    g.matrixAutoUpdate = false;
    g.matrix.set(1, 0, 0, 0, 0, up, 0, 0.006 - 0.5 * (1 - ss(0, 0.22, e)), 0, -Math.cos(a), 1, 0, 0, 0, 0, 1);
    g.matrixWorldNeedsUpdate = true;
  };
  /** (for pictures: every standing part held at one moment of standing up) */
  let held: number | null = null;
  const raise = (dt: number, now: boolean) => {
    const showing = shown.get(beats[nav ?? nearest()].id);
    const planned = stage.width >= stage.height;
    let order = 0;
    for (const [key, x] of sections) {
      const goal = goalOf(key, showing, order++);
      const from = risen.get(key) ?? goal;
      const k = now ? goal : from + clamp(goal - from, -dt / 0.6, dt / 0.9);
      risen.set(key, k);
      x.root.visible = k > 0.002;
      if (x.plan) {
        // the outline is on the paper only while the part itself is not standing on it
        const ink = planned ? 1 - ss(0.04, 0.6, k) : 0;
        x.plan.visible = ink > 0.01;
        (x.plan.material as MeshBasicMaterial).opacity = ink * PLAN_INK;
      }
      if (key.startsWith('lane')) {
        lift(x.still, settle(clamp(k * 1.3)));
        lift(x.moving, settle(clamp(k * 1.3 - 0.3)));
      } else {
        // one hinged piece: the structure and its working parts stand up together
        const e = held ?? settle(clamp(k * 1.15));
        popUp(x.still, e);
        popUp(x.moving, e);
      }
    }
  };
  timing.built = performance.now();
  opts.onProgress(0.7, 'Warming up');

  // ---- input: stops for clarity, scrubbing for play ----------------------------------------
  const canvas = stage.renderer.domElement;
  const scrub = (d: number) => {
    if (!entered) return;
    setPlaying(false);
    setWide(false);
    again = null;
    nav = null;
    // past the last stop the path carries on, round to the first
    target = clamp(target + d, beats[0].s, LOOP + beats[0].s);
  };
  root.addEventListener(
    'wheel',
    (e) => {
      if ((e.target as HTMLElement).closest('.run-text')) return;
      e.preventDefault();
      scrub(clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -90, 90) * 0.03);
    },
    { passive: false },
  );
  // On the first screen and in the whole-table view a drag turns the table, with a little
  // momentum, and in the whole-table view a click on a part goes to it.
  const orbit = { yaw: 0, pitch: 0, spin: 0 };
  let moved = 0;
  const visit = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    let best = -1;
    let bd = 110;
    for (let i = 0; i < beats.length; i++) {
      at(beats[i].s, p0);
      if (!stage.project(p0, pt)) continue;
      const d = Math.hypot(pt.x - (x - r.left), pt.y - (y - r.top));
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    if (best >= 0) go(best);
  };
  let drag: { id: number; x: number; y: number; touch: boolean; from: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    moved = 0;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', from: target };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (!entered || wide) {
      orbit.spin = -dx * 0.2;
      orbit.yaw = clamp(orbit.yaw + orbit.spin, -80, 80);
      orbit.pitch = clamp(orbit.pitch + dy * 0.12, -14, 16);
      return;
    }
    // drag left or up to go on, right or down to go back
    scrub(-(Math.abs(dx) > Math.abs(dy) ? dx : dy) * 0.035);
  });
  const endDrag = () => (drag = null);
  // A tap on the model at a stop plays its mechanism again: the request rolls back a little way
  // and comes in once more. Everything is a function of where it is, so it simply rewinds.
  const replay = () => {
    if (nav == null || nav === 0 || calm || again != null || s !== target) return;
    again = target;
    target = Math.max(beats[nav - 1].s, target - 9);
  };
  canvas.addEventListener('pointerup', (e) => {
    if (wide && drag && moved < 8) visit(e.clientX, e.clientY);
    else if (entered && !wide && drag && moved < 8) replay();
    // a finger lets go at a stop: the next one in the direction of the swipe
    else if (entered && !wide && drag?.touch && moved > 24 && target !== drag.from) {
      if (target > drag.from) onward();
      else go(stopIndex(-1));
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', endDrag);
  addEventListener('keydown', (e) => {
    if (!active || !entered || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.target as HTMLElement;
    if (el.closest('input, textarea, select, a, [contenteditable]')) return;
    const onButton = !!el.closest('button');
    const k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || (!onButton && (k === ' ' || k === 'Enter'))) {
      waited = 0;
      go(stopIndex(1));
    } else {
      if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp') go(stopIndex(-1));
      else if (k === 'Home') go(0);
      else if (k >= '1' && k <= '5') go(beats.findIndex((b) => b.district === Number(k)));
      else if (k === 'End') go(beats.length - 1);
      else return;
      setPlaying(false);
    }
    e.preventDefault();
  });
  bus.on('enter', () => {
    entered = true;
    enteredAt = clock();
    // an impatient visitor does not wait for the picture
    opening = 1e3;
    stage.setDrawn(1, 1);
    if (roamed) {
      // the request is somewhere on the circuit: it comes in to the first stop off the way back
      s = LOOP - 11;
      vel = 0;
      target = LOOP + beats[0].s;
      lapped = true;
      snapAll = true;
      roamed = false;
    }
    // only the panel's footprint changes here; the camera flies from the overview to the start
    requestAnimationFrame(() => (stage.insets = ui.insets(false)));
    const want = linked ? Number(linked[1]) - 1 : 0;
    if (want > 0 && want < beats.length) go(want);
  });

  // ---- frame ----------------------------------------------------------------------------------
  const m = new Vector3();
  const p0 = new Vector3();
  const p1 = new Vector3();
  const pt = { x: 0, y: 0 };
  const frameAt = (out: Framing) => {
    let i = 0;
    while (i < beats.length - 2 && s > beats[i + 1].s) i++;
    let a = beats[i];
    let b = beats[i + 1];
    let u = clamp((s - a.s) / (b.s - a.s));
    // on the way back (after the last stop, or before the first) the view goes from the
    // last stop's to the first's
    const last = beats[beats.length - 1];
    if (s > last.s || s < beats[0].s) {
      a = last;
      b = beats[0];
      u = clamp(((s < b.s ? s + LOOP : s) - a.s) / (LOOP + b.s - a.s));
    }
    const e = u * u * (3 - 2 * u);
    at(a.s, p0);
    at(b.s, p1);
    out.x = m.x + lerp(a.cam.x - p0.x, b.cam.x - p1.x, e);
    out.z = m.z + lerp(a.cam.z - p0.z, b.cam.z - p1.z, e);
    const upright = stage.width < stage.height;
    out.w = lerp((upright && a.cam.wp) || a.cam.w, (upright && b.cam.wp) || b.cam.w, e);
    out.d = lerp(a.cam.d, b.cam.d, e);
    out.pitch = lerp(a.cam.pitch ?? SHOT.pitch, b.cam.pitch ?? SHOT.pitch, e);
    out.yaw = lerp(a.cam.yaw ?? 0, b.cam.yaw ?? 0, e);
    out.h = lerp(a.cam.h ?? SHOT.h, b.cam.h ?? SHOT.h, e);
  };
  const nearest = () => {
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i < beats.length; i++) {
      let d = beats[i].s - s;
      if (d < -LOOP / 2) d += LOOP; // the first stop is ahead of a request on the way back
      const cost = d >= 0 ? d * 0.6 : -d; // lean towards the stop ahead
      if (cost < bd) {
        bd = cost;
        best = i;
      }
    }
    return best;
  };
  const f: Framing = { x: 0, z: 0, w: 10, d: 10 };
  let look: Framing | null = null;
  const resize = () => {
    stage.resize(root.clientWidth || innerWidth, root.clientHeight || innerHeight);
    stage.insets = ui.insets(!entered);
  };
  addEventListener('resize', resize);
  resize();

  // a ring spreads on the table where the marble comes to rest at a stop
  const ping = new Mesh(new RingGeometry(0.62, 0.7, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: mats.live.color, transparent: true, opacity: 0, depthWrite: false }));
  ping.position.y = 0.058;
  ping.renderOrder = 1;
  ping.visible = false;
  dyn.add(ping);
  let pingAt = -10;
  let rolling = false;

  // the first screen's view of the whole machine: from the front left corner, a little above
  const HERO = { x: 0, z: 0.5, w: 112, d: 84, pitch: 40, yaw: -24 };
  // on a mouse or trackpad the lamp leans towards the pointer, so the shadows answer it
  let lookX = 0;
  let lookY = 0;
  if (!calm && matchMedia('(pointer: fine)').matches)
    addEventListener(
      'pointermove',
      (e) => {
        lookX = e.clientX / innerWidth - 0.5;
        lookY = e.clientY / innerHeight - 0.5;
      },
      { passive: true },
    );
  /** at the last stop the view draws back to the whole table, once, a moment after arriving */
  let rested = 0;
  let finale = false;
  let measure = 0;
  /** whether the current stop's words are on the model */
  let worded = false;
  // the address remembers the stop (#s12), so a reload or a shared link comes back to it
  const remember = (i: number) => {
    try {
      history.replaceState(null, '', `#s${i + 1}`);
    } catch {
      /* sandboxed frames may refuse */
    }
  };
  const linked = /^#s(\d+)$/.exec(location.hash);

  let last = clock();
  let slow = 0;
  let fast = 0;
  let ups = 0;
  let acc = 0;
  let n = 0;
  let raf = 0;
  const tick = (now: number) => {
    raf = active && !film ? requestAnimationFrame(tick) : 0;
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(raw, 0.05);
    const t = calm ? 0 : now / 1000;

    // The opening: bare paper, then the drawing, then the paint. Once the picture is made the
    // request sets off round the circuit, and every part of the machine works as it passes.
    if (opening < 1e3) {
      opening += dt;
      const ease = (u: number) => {
        const c = clamp(u);
        return c * c * (3 - 2 * c);
      };
      stage.setDrawn(ease(opening / DRAW_S), ease((opening - WASH_AFTER) / WASH_S));
      if (opening > WASH_AFTER + WASH_S) opening = 1e3;
    } else if (!entered && !snap) {
      target += dt * CRUISE;
      roamed = true;
    }

    // critically damped approach to the target, with a speed limit
    const omega = 2 / SMOOTH;
    const x = omega * dt;
    const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = clamp(s - target, -MAX_SPEED * SMOOTH, MAX_SPEED * SMOOTH);
    const temp = (vel + omega * change) * dt;
    vel = (vel - omega * temp) * k;
    s = s - change + (change + temp) * k;
    if (calm || (Math.abs(target - s) < 0.002 && Math.abs(vel) < 0.01)) {
      s = target;
      vel = 0;
    }

    // (a replay: back as far as it was sent, then in again)
    if (again != null && Math.abs(s - target) < 0.06) {
      target = again;
      again = null;
    }
    // the circuit closes: the end of the way back is the start
    if (s >= LOOP) {
      s -= LOOP;
      target -= LOOP;
      lapped = true;
    }
    at(s, m);
    stage.setMarble(m);
    around.trail(s, lapped);
    if (s !== target) rolling = true;
    else if (rolling) {
      rolling = false;
      if (!calm && nav != null) {
        pingAt = t;
        ping.position.set(m.x, 0.058, m.z);
      }
    }
    const ph = (t - pingAt) / 0.9;
    ping.visible = ph >= 0 && ph < 1;
    if (ping.visible) {
      ping.scale.setScalar(1 + ph * 2.6);
      (ping.material as MeshBasicMaterial).opacity = (1 - ph) * 0.45;
    }
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const on = s >= st.s0 - 3 && s <= st.s1 + 3;
      if (on || wasOn[i] || snapAll) st.update(s, t, m);
      wasOn[i] = on;
    }
    snapAll = false;
    const here = nav ?? nearest();
    if (ui.setBeat(here)) {
      measure = 2;
      if (entered) remember(here);
    }
    // a stop's words are on the model once the request has all but come to rest there (by
    // then the view is nearly still), and they stay until it is well on its way again
    let off = Math.abs(s - beats[here].s);
    if (off > LOOP / 2) off = LOOP - off;
    worded = entered && off < (worded ? 2.4 : 0.8);
    ui.show(worded ? beats[here].id : null);
    if (measure && !--measure) stage.insets = ui.insets(!entered);
    // The last stop: the response is back where the request began. A moment after it comes to
    // rest the view draws back to the whole table, every part standing, with the name in front.
    if (nav === beats.length - 1 && s === target && entered && !calm) {
      rested += dt;
      if (!finale && rested > 2.4) {
        finale = true;
        setWide(true);
      }
    } else {
      rested = 0;
      finale = false;
    }
    if (playing) {
      // the wait starts when the request has come to rest at a stop
      if (s === target && nav != null && !wide) {
        waited += dt;
        const need = hold(nav);
        ui.setWait(waited / need);
        if (waited >= need) {
          if (nav >= beats.length - 1) setPlaying(false);
          else onward();
        }
      } else {
        waited = 0;
        ui.setWait(0);
      }
    }

    if (!drag) {
      // a turn of the table coasts to a stop; back at a stop, the table faces front again
      orbit.yaw = clamp(orbit.yaw + orbit.spin, -80, 80);
      orbit.spin *= Math.exp(-4 * dt);
      if (entered && !wide) {
        const back = 1 - Math.exp(-5 * dt);
        orbit.yaw = lerp(orbit.yaw, 0, back);
        orbit.pitch = lerp(orbit.pitch, 0, back);
        orbit.spin = 0;
      }
    }
    if (entered) {
      frameAt(f);
      if (wide) {
        f.yaw = 0;
        f.h = 2.4;
        // the whole table, from wherever the request is: every lane, and the way back that
        // closes the circuit
        f.x = 0;
        f.z = 1;
        f.w = 92;
        f.d = 58;
        f.pitch = 44;
      }
      const since = (now - enteredAt) / 1000;
      // the lamp leans towards the pointer; where there is none, it drifts on its own
      if (!calm) stage.lamp(perf.device.coarse ? Math.sin(t * 0.21) * 0.5 : lookX * 1.6 + Math.sin(t * 0.17) * 0.2, perf.device.coarse ? Math.sin(t * 0.13 + 1) * 0.6 : -lookY * 2);
      // At a stop the view is still: the table is square to the page, and the words pinned
      // to the model stay where they are. Only the lamp moves. (The whole table can be
      // turned by hand.)
      f.yaw = (f.yaw ?? 0) + orbit.yaw;
      f.pitch = (f.pitch ?? SHOT.pitch) + orbit.pitch;
      // the fly-in from the overview eases in as well as out
      stage.frame(f, dt, snap ? 1e3 : 0.25 + 2.4 * ss(0, 1, since) + 1.9 * ss(1.2, 3.4, since));
    } else {
      // The first screen: the whole machine at work, seen from one corner like a model on a
      // table. It turns a few degrees, slowly, and can be turned by hand.
      f.h = 2.4;
      f.x = HERO.x;
      f.z = HERO.z;
      f.w = HERO.w;
      f.d = HERO.d;
      f.pitch = HERO.pitch + orbit.pitch;
      f.yaw = HERO.yaw + (calm ? 0 : Math.sin(t * 0.1) * 2.5) + orbit.yaw;
      if (!calm) stage.lamp(perf.device.coarse ? Math.sin(t * 0.21) * 0.5 : lookX * 1.6 + Math.sin(t * 0.17) * 0.2, perf.device.coarse ? Math.sin(t * 0.13 + 1) * 0.6 : -lookY * 2);
      stage.frame(f, dt, snap ? 1e3 : 2);
    }
    if (look) stage.frame(look, dt, 1e3);
    ui.place(stage);
    raise(dt, snap);
    stage.render();

    // keep it smooth: trade resolution for frame time, and give it back when there is room
    if (!shots && !film && !perf.pinned) {
      acc += raw;
      if (++n === 45) {
        const avg = acc / n;
        acc = n = 0;
        if (avg > 0.023) {
          fast = 0;
          // frames running long: ambient occlusion goes first, then resolution
          if (++slow >= 2 && stage.hasAO) {
            stage.ao = false;
            slow = 0;
          } else if (slow >= 2 && stage.scale > 0.6) {
            stage.scale *= 0.85;
            stage.applyRatio();
            slow = 0;
          }
        } else if (avg < 0.0125) {
          slow = 0;
          // give resolution back rarely and at most twice, so it never flips back and forth
          if (++fast >= 18 && stage.scale < 1 && ups < 2) {
            ups++;
            stage.scale = Math.min(1, stage.scale * 1.1);
            stage.applyRatio();
            fast = 0;
          }
        } else slow = fast = 0;
      }
    }
  };

  const setActive = (on: boolean) => {
    active = on && !document.hidden;
    if (active && !raf && !film) {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    }
  };
  let wanted = true;
  document.addEventListener('visibilitychange', () => setActive(wanted));
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

  // compile every program and upload every texture before the reveal
  stage.frame({ x: 0, z: 2, w: 90, d: 76 }, 0.016, 1e3);
  await stage.renderer.compileAsync(stage.scene, stage.camera).catch(() => {});
  timing.compiled = performance.now();
  tick(clock());
  timing.ready = performance.now();
  opts.onProgress(1, 'Ready');

  const jump = params.get('at');
  const api = {
    goto(i: number) {
      entered = true;
      enteredAt = -1e6;
      opening = 1e3;
      roamed = false;
      stage.setDrawn(1, 1);
      document.documentElement.classList.add('is-entered');
      resize();
      s = target = beats[i].s;
      vel = 0;
      nav = i;
      snapAll = true;
    },
    seek(v: number) {
      s = target = v;
      nav = null;
      snapAll = true;
    },
    get s() {
      return s;
    },
    /** hold the camera on a framing of one's own (for pictures) */
    look(f: Framing | null) {
      look = f;
    },
    /** hold every standing part at a given moment of standing up (for pictures of it) */
    fold(e: number | null) {
      held = e;
    },
    /** (with ?film) one frame on: time moves by `ms`, and the picture is drawn once */
    film(ms: number) {
      // (in steps no longer than a frame at thirty a second, so slow motion is never needed)
      for (let left = ms; left > 0.01; left -= 33.4) {
        tick((filmed += Math.min(left, 33.4)));
        for (let i = due.length - 1; i >= 0; i--) if (due[i][0] <= filmed) due.splice(i, 1)[0][1]();
      }
    },
    /** hold the opening at a given moment (for pictures of it) */
    draw(ink: number, wash: number) {
      opening = 1e3;
      stage.setDrawn(ink, wash);
    },
    beats,
    stage,
    timing,
  };
  (window as unknown as { __run: typeof api }).__run = api;
  if (jump != null) api.goto(clamp(Number(jump) || 0, 0, beats.length - 1));

  return {
    engine: {
      setActive(on: boolean) {
        wanted = on;
        setActive(on);
      },
    },
  };
}
