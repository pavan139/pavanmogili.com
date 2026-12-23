/**
 * The frame around the portrait. The photo is an ordinary image that lies over the wall, so
 * anything inside the slot is hidden behind it: only what stands around its edges is seen.
 *
 * Four steel bars, mitered at the corners, stand off the wall on short posts with a cap screw in
 * each corner. Between them and the photo runs a lower lip of graphite, wide enough that the
 * bars, which are closer to the eye, never seem to reach over the photo.
 */
import { rrect, type V2 } from '../build';
import { clamp, type Kit, type Rig, type RigModule } from '../rig';
import { M } from '../surf';

/** from the wall: the back of the lip, the back of the bars, and their front */
const Z = { lip: 7, bar: 11, front: 21 };
/** half the seam between two bars */
const SEAM = 0.25;
/** px from the wall to the eye: about 1200, and twice as far for a visitor who asked for less motion */
const EYE = 1400;

function build(k: Kit): Rig {
  const { w, h, left, right } = k;
  // The eye is in front of the middle of the window, so what stands off the wall appears this
  // much farther out for every px it is away from there.
  const lean = Z.front / EYE;
  /** the frame's width on each side: less where the window leaves less room beside the photo */
  const wide = clamp(Math.min(left, right) - (lean * (w + left + right)) / 2 - 4, 12, 20);
  const lip = wide * 0.34;

  // standing a little toward the middle of the window, the frame is seen all around the photo
  k.still.in({ at: [(-lean * (left - right)) / 2, 0, 0] }, (b) => {
    b.prism(rrect(w + wide * 1.4, h + wide * 1.4, 2), Z.bar - Z.lip, M.graphite, { at: [0, 0, Z.lip], bevel: 0.6, holes: [rrect(w - 30, h - 30)] });

    const x0 = w / 2 + lip;
    const y0 = h / 2 + lip;
    const x1 = w / 2 + wide;
    const y1 = h / 2 + wide;
    for (const d of [-1, 1]) {
      const across: V2[] = [[SEAM - x1, d * y1], [x1 - SEAM, d * y1], [x0 - SEAM, d * y0], [SEAM - x0, d * y0]];
      const upright: V2[] = [[d * x1, SEAM - y1], [d * x1, y1 - SEAM], [d * x0, y0 - SEAM], [d * x0, SEAM - y0]];
      b.prism(across, Z.front - Z.bar, M.steel, { at: [0, 0, Z.bar], bevel: 0.9 });
      b.prism(upright, Z.front - Z.bar, M.steelY, { at: [0, 0, Z.bar], bevel: 0.9 });
      for (const e of [-1, 1]) {
        const x = (d * (x0 + x1)) / 2;
        const y = (e * (y0 + y1)) / 2;
        b.cyl(4, Z.lip, M.rod, { at: [x, y, 0], segs: 14 });
        b.screw(x, y, Z.front, (wide - lip) * 0.27);
      }
    }
  });
  return {};
}

export default { build } satisfies RigModule;
