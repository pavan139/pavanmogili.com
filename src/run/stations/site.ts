/**
 * The site around the stations: a ring where the request rests at each stop, the model's cap
 * and tunnel portals, and a short line behind the request that shows where it came from.
 */
import { Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Beat } from '../beats';
import { PAL } from '../kit';
import { LOOP, ROW_Z, at, laneAt, ribbon } from '../track';
import type { Ctx } from '../types';

/** how much of the path behind the request stays drawn */
const TAIL = 12;

export function site(ctx: Ctx, beats: Beat[]): { trail(s: number, lapped: boolean): void } {
  const { batch, dyn } = ctx;
  const p = new Vector3();

  // a ring where the marble rests; each belongs to its own length of the lane
  beats.forEach((b, i) => {
    if (b.id === 'model' || b.id === 'rag-ask' || i === 0 || i === beats.length - 1) return;
    at(b.s, p);
    ctx.begin(`lane${laneAt(b.s)}`);
    batch.cyl('grey', 0.66, 0.016, p.x, p.z, 0.022, 36);
    batch.cyl('cardDim', 0.56, 0.02, p.x, p.z, 0.022, 36);
  });

  // the model: a cap, and a portal where the lane goes in and comes out
  ctx.begin('model');
  const Z = ROW_Z[1];
  for (const side of [-1, 1]) {
    batch.box('balsa', 0.24, 1.75, 0.24, side * 4.06, Z - 1.05);
    batch.box('balsa', 0.24, 1.75, 0.24, side * 4.06, Z + 1.05);
    batch.box('balsa', 0.24, 0.24, 2.34, side * 4.06, Z, 1.6);
  }
  batch.box('ink', 8.5, 0.3, 8.5, 0, Z, 7);
  ctx.begin('base');

  // the last stretch of the path, drawn in the request's colour behind the marble
  // (the ribbon runs one tail's length past the seam of the circuit, so a marble that has come
  // round keeps the stretch behind it)
  const geo = ribbon(-0.05, 0.062, 0.05, 0.062, 0, LOOP + TAIL);
  const per = geo.index!.count / 6 / (LOOP + TAIL);
  // its own material, pulled towards the camera, so it can never fight the pads under it
  const line = new Mesh(geo, new MeshStandardMaterial({ color: PAL.accent, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  line.receiveShadow = true;
  line.frustumCulled = false;
  line.renderOrder = 1;
  geo.setDrawRange(0, 0);
  dyn.add(line);
  let last = -1;
  return {
    trail(s, lapped) {
      const head = lapped && s < TAIL ? s + LOOP : s;
      const n = Math.floor(head * per);
      if (n === last) return;
      const n0 = Math.max(0, Math.floor((head - TAIL) * per));
      geo.setDrawRange(n0 * 6, ((last = n) - n0) * 6);
    },
  };
}
