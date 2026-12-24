/**
 * The lift: a small carriage that rides down the margin of the page with the window, and shows how
 * far down one is. It can be drawn along the page with the mouse.
 *
 * What drives what: a toothed rack runs down the whole wall, beside a polished rod. The carriage
 * slides on the rod, and its brass pinion rolls on the rack, so it turns by exactly as much as the
 * page is scrolled. A small wheel on the pinion's shaft turns the two large ones, more slowly.
 *
 * The page makes its slot (page.ts): as wide as the margin and as high as the page. Only the
 * lengths of rack in sight are drawn, and they are moved along by whole lengths.
 */
import { bearing, pivot, Train } from '../machine';
import { circle, slot } from '../build';
import { pitchRadius, rackOutline, rolling } from '../mechanics';
import { clamp, eyeDistance, type Kit, type Rig, type RigModule } from '../rig';
import { Group } from '../solid';
import { M } from '../surf';

/** teeth of the pinion, of the small wheel on its shaft, and of the large ones */
const TEETH = { pinion: 13, small: 12, large: 27 };
/** how much of a gap is closed in a second: the carriage has some weight */
const HASTE = 13;

function build(k: Kit): Rig {
  // (small enough to leave some air between it and the machines at the right end of the text)
  const u = clamp(k.w / 78, 0.36, 1.1);
  const module = (24 * u) / TEETH.pinion;
  const R = pitchRadius(TEETH.pinion, module);
  const pitch = Math.PI * module;
  // (an even number, so that a length ends in the middle of a gap at both ends)
  const teeth = 2 * Math.round((115 * u + 30) / pitch);
  const long = teeth * pitch;
  // far enough in that nothing that stands out of the wall leans out of the window
  const far = eyeDistance(innerHeight);
  const lean = (z: number) => ((k.w / 2 + k.left) / 2 / far) * z;
  const axis = Math.min(k.w / 2 - 26 * u - 1 - lean(16 * u), -k.w / 2 + 48 * u);
  const all = new Group();
  all.position.x = axis;
  k.root.add(all);

  // ------------------------------------------------------------------ the track
  const over = 160;
  const n = Math.ceil((innerHeight + 2 * over) / long) + 2;
  const track = k.copies(
    n,
    (b) => {
      b.prism(rackOutline(-long / 2 - pitch / 2, long / 2 - pitch / 2, module, 7 * u), 6.5 * u, M.steel, { at: [R, 0, 3.5 * u], rot: [0, 0, Math.PI / 2], bevel: u < 0.6 ? 0 : Math.min(0.7, 0.8 * u) });
      b.rod([-18 * u, -long / 2, 7.5 * u], [-18 * u, long / 2, 7.5 * u], 2.3 * u, M.rod, { segs: 12 });
      // its foot, screwed to the wall
      b.slab(46 * u, 12 * u, 3.2 * u, M.black, { at: [1 * u, 0, 0], r: 2 * u, bevel: 0.7 });
      b.slab(8 * u, 9 * u, 3 * u, M.black, { at: [-18 * u, 0, 3 * u], r: 1 * u, bevel: 0.6 });
      for (const x of [-9, 6]) b.screw(x * u, 0, 3.2 * u, 2.4 * u, M.steel);
    },
    all,
  );

  // ------------------------------------------------------------------ the carriage
  const car = new Group();
  all.add(car);
  const apart = ((TEETH.small + TEETH.large) * 1.06 * u) / 2;
  const reach = apart + (TEETH.large * 1.06 * u) / 2 + 1.06 * u;
  const end = reach + 7 * u;
  const train = new Train(
    k,
    0,
    0,
    1.06 * u,
    [
      { teeth: TEETH.pinion, module, z: 4 * u, t: 6 * u, surf: M.brass },
      { teeth: TEETH.small, on: 0, z: 11 * u, t: 3 * u, surf: M.steel },
      { teeth: TEETH.large, from: 1, toward: Math.PI / 2, z: 11 * u, t: 2.6 * u, surf: M.steel, spokes: 5 },
      { teeth: TEETH.large, from: 1, toward: -Math.PI / 2, z: 11 * u, t: 2.6 * u, surf: M.steel, spokes: 5 },
    ],
    car,
  );
  k.part(
    (b) => {
      for (const d of [-1, 1]) {
        // the sleeve on the rod, and the arm that reaches over to a roller behind the rack
        b.rod([-18 * u, d * end - 7 * u, 7.5 * u], [-18 * u, d * end + 7 * u, 7.5 * u], 4 * u, M.gray, { segs: 16 });
        for (const e of [-1, 1]) b.rod([-18 * u, d * end + e * 7 * u - 0.6 * u, 7.5 * u], [-18 * u, d * end + e * 7 * u + 0.6 * u, 7.5 * u], 4.6 * u, M.brass, { segs: 16 });
        b.prism(slot(-18 * u, d * end, 22 * u, d * end, 9 * u, 6), 4 * u, M.graphite, { at: [0, 0, 11 * u], bevel: 0.8 });
        bearing(b, 4.2 * u, 1.5 * u, 6 * u, { at: [R + 7 * u + 4.2 * u, d * end, 4.4 * u], balls: 0 });
        b.screw(-18 * u, d * end, 15 * u, 2.6 * u, M.steel);
        pivot(b, 22 * u, d * end, 14.6 * u, 1.6 * u, 2.4 * u);
      }
      // the bridge the shafts run in
      b.prism(slot(0, -end, 0, end, 9 * u, 7), 3.6 * u, M.steelY, { at: [0, 0, 17 * u], bevel: Math.min(1, 1.1 * u), holes: [0, apart, -apart].map((y) => circle(2.9 * u, 0, y, 14)) });
      for (const y of [apart, -apart]) b.lathe([[2.9 * u, 0], [2.9 * u, 3 * u], [1.4 * u, 3 * u], [0, 2.6 * u]], M.brass, { at: [0, y, 17.2 * u], bevel: 0.4, segs: 16 });
      for (const d of [-1, 1]) {
        b.cyl(3.2 * u, 3 * u, M.black, { at: [0, d * end, 14.6 * u], segs: 14 });
        b.screw(0, d * end, 20.4 * u, 2.6 * u, M.black);
      }
      // where one is
      b.lathe([[5.6 * u, 0], [5.6 * u, 2 * u], [4.4 * u, 3 * u], [0, 3 * u]], M.red, { at: [0, 0, 20.4 * u], bevel: 0.5, segs: 26 });
      b.cyl(2.8 * u, 4 * u, M.turned, { at: [0, 0, 16.6 * u], segs: 14 });
    },
    undefined,
    car,
  );

  // ------------------------------------------------------------------ the mouse
  const grip = k.slot && matchMedia('(pointer: fine)').matches ? document.createElement('i') : null;
  const off = new AbortController();
  const room = 24 + end + 8 * u;
  // (in a narrow window the links stand in a row below the bar, and go up with the page)
  const above = document.querySelectorAll('.bar, .sections');
  const bar = () => Math.max(0, ...[...above].map((el) => el.getBoundingClientRect().bottom));
  /** the way the page can be scrolled, and the way the carriage goes down the window meanwhile */
  const ways = () => ({ page: Math.max(1, document.documentElement.scrollHeight - innerHeight), window: Math.max(1, innerHeight - bar() - 2 * room) });
  if (grip) {
    grip.className = 'lift-grip';
    k.slot!.append(grip);
    let held: { y: number; from: number } | null = null;
    const on = (type: string, fn: (e: PointerEvent) => void) => grip.addEventListener(type, fn as EventListener, { signal: off.signal });
    on('pointerdown', (e) => {
      grip.setPointerCapture(e.pointerId);
      held = { y: e.clientY, from: scrollY };
      e.preventDefault();
    });
    on('pointermove', (e) => {
      if (!held) return;
      const w = ways();
      scrollTo({ top: held.from + ((e.clientY - held.y) * w.page) / w.window, behavior: 'instant' });
    });
    for (const type of ['pointerup', 'pointercancel']) on(type, () => (held = null));
  }

  /** (from the top of the slot, downward) */
  let at = -1;
  return {
    update(f) {
      const vh = innerHeight;
      const top = -k.slot!.getBoundingClientRect().top;
      const w = ways();
      const least = bar();
      const to = top + least + room + clamp(scrollY / w.page) * w.window;
      const was = at;
      // it never falls out of the window, however fast somebody scrolls
      // (while the page is paused, no time passes: then it goes where the page goes)
      at = at < 0 || f.calm || !f.dt ? to : clamp(to + (at - to) * Math.exp(-HASTE * f.dt), top + least + room * 0.7, top + vh - room * 0.7);
      if (Math.abs(at - to) < 0.05) at = to;
      const y = k.h / 2 - at;
      car.position.y = y;
      // (a tooth of the rack stands in the middle of each length of it)
      train.turn(rolling((k.h - long) / 2 - y, R, TEETH.pinion, 0));
      if (grip) grip.style.transform = `translateY(${(at - end).toFixed(1)}px)`;
      const first = Math.floor((top - over) / long);
      for (let i = 0; i < n; i++) track.at(i, 0, k.h / 2 - (first + i + 0.5) * long, 0);
      return at !== to || at !== was;
    },
    dispose() {
      off.abort();
      grip?.remove();
    },
  };
}

export default { build } satisfies RigModule;
