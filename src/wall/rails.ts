/**
 * The lines between paragraphs, as a workshop would make them: steel rods, each with a brass nut
 * that runs along it, and turns, as the page is scrolled. So something moves in every window, also
 * where there are only words.
 *
 *   [data-rule]  has such a rod along its upper edge (its border, for whoever sees the page flat)
 */
import { Builder } from './build';
import { Copies } from './parts';
import { clamp, Spring } from './rig';
import type { Stage } from './stage';
import { M } from './surf';

/** the rod: its thickness, and how far its middle is from the wall */
const ROD = { r: 1.25, z: 6 };
/** the nut: across its corners, and along the rod */
const NUT = { r: 6.2, long: 13 };
/** a nut stays this far from the ends of its rod, and makes a turn on so many px */
const END = 16;
const LEAD = 26;
/** how much later the nut in the next column comes along, as a share of its way */
const LATER = 0.12;
/** as many as are ever seen at once */
const MOST = 24;

interface Rail {
  el: HTMLElement;
  /** its ends and its height, in page px */
  x0: number;
  x1: number;
  y: number;
  column: number;
  /** how far along it the nut is, in px */
  at: Spring;
}

export class Rails {
  private rails: Rail[] = [];
  private readonly rods: Copies;
  private readonly nuts: Copies;

  constructor(
    stage: Stage,
    private readonly root: HTMLElement,
  ) {
    // (made 40 px long, and stretched between its two feet)
    const rod = new Builder();
    rod.rod([-20, 0, ROD.z], [20, 0, ROD.z], ROD.r, M.steel, { segs: 8 });
    for (const d of [-1, 1]) {
      rod.cyl(2.3, ROD.z + 2, M.black, { at: [d * 17.5, 0, 0], segs: 12, bevel: 0.5 });
      rod.cyl(3.4, 1.2, M.steel, { at: [d * 17.5, 0, 0], segs: 14, bevel: 0.4 });
    }
    this.rods = new Copies(rod.geometry(), stage.solid, MOST);
    const nut = new Builder();
    nut.in({ rot: [0, Math.PI / 2, 0] }, (b) => {
      b.cyl(NUT.r, NUT.long * 0.6, M.brass, { at: [0, 0, -NUT.long * 0.3], segs: 6, bevel: 0.8 });
      for (const d of [-1, 1]) b.cyl(NUT.r * 0.66, NUT.long * 0.22, M.brass, { at: [0, 0, d * NUT.long * 0.39 - NUT.long * 0.11], segs: 16, bevel: 0.5, back: true });
    });
    this.nuts = new Copies(nut.geometry(), stage.solid, MOST);
    this.rods.shown = this.nuts.shown = 0;
    stage.scene.add(this.rods, this.nuts);
  }

  /** Where the lines are now. */
  layout(ox: number, oy: number): void {
    const were = new Map(this.rails.map((r) => [r.el, r]));
    this.rails = [];
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-rule]')) {
      const box = el.getBoundingClientRect();
      if (box.width < END * 4) continue;
      const was = were.get(el);
      this.rails.push({ el, x0: box.left - ox, x1: box.right - ox, y: box.top - oy + 0.5, column: Math.round((box.left - ox) / (box.width + 1)), at: was?.at ?? new Spring(0, 0, 90) });
    }
    this.rails.sort((a, b) => a.y - b.y);
  }

  /** Moves the nuts of the lines in sight. True: one of them is still under way. */
  update(dt: number, scroll: number, height: number, calm: boolean): boolean {
    let busy = false;
    let n = 0;
    for (const r of this.rails) {
      const up = (scroll + height - r.y) / height;
      // (out of sight it waits where it comes in, or where it went out)
      const way = (r.x1 - r.x0 - 2 * END) * (calm ? 0 : clamp(up * 1.06 - r.column * LATER));
      if (up < -0.1 || up > 1.1 || n >= MOST) {
        r.at.set(way);
        continue;
      }
      r.at.to = way;
      if (calm) r.at.set(way);
      else if (!r.at.still) {
        r.at.step(dt);
        busy = true;
      }
      const w = r.x1 - r.x0;
      this.rods.at(n, r.x0 + w / 2, -r.y, 0).stretch(n, w - 40);
      this.nuts.pose(n, r.x0 + END + r.at.x, -r.y, ROD.z, (r.at.x / LEAD) * Math.PI * 2, 0, 0);
      n++;
    }
    this.rods.shown = this.nuts.shown = n;
    return busy;
  }
}
