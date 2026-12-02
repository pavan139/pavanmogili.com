/**
 * 01 Retrieval. PlanDesk (look it up, cite it or refuse) and temporal-rag (facts change).
 * Everything the request touches turns the accent colour.
 */
import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import { back, boxGeo, clamp, lerp, link, part, pingpong, setLink, ss, wallText } from '../kit';
import { ROW_Z, S } from '../track';
import type { Ctx, Station } from '../types';

const Z = ROW_Z[0];

export function retrieval(ctx: Ctx): Station[] {
  const { batch, mats, dyn } = ctx;
  const w = (s: number, xa: number, xb: number) => ss(S(1, xa), S(1, xb), s);

  // ---- PlanDesk ------------------------------------------------------------------------
  ctx.begin('plandesk');
  // the scope check: the marble's lane is open, the Rev. 5 lane ends at a block
  batch.cyl('accent', 0.66, 0.02, -23, Z, 0.022, 40);
  batch.cyl('cardDim', 0.5, 0.024, -23, Z, 0.022, 40);
  const gz = Z - 2.1;
  batch.box('cardDim', 6.2, 0.022, 1.3, -26.2, gz);
  batch.box('balsa', 6.2, 0.17, 0.16, -26.2, gz - 0.73);
  batch.box('balsa', 6.2, 0.17, 0.16, -26.2, gz + 0.73);
  batch.box('ink', 0.3, 1.0, 1.62, -22.95, gz);
  const ghost = part(ctx.sphere, mats.ghost, -29, 0.5, gz);
  dyn.add(ghost);

  // The bookcase and the space of points above it are a section of their own: they stand for
  // the search and fold away once the pages have left, so the source check has the view to itself.
  ctx.begin('shelf');
  // six volumes: two revisions of SP 800-63B, two versions of the CSF, the AI RMF and AI 600-1
  const shelfZ = Z - 4.6;
  batch.box('balsa', 12.6, 0.35, 2.3, -15, shelfZ);
  // a bookcase round the volumes: back board and two ends
  batch.box('balsa', 12.6, 3.0, 0.16, -15, shelfZ - 1.07, 0.35);
  batch.box('balsa', 0.18, 3.0, 2.3, -21.39, shelfZ, 0.35);
  batch.box('balsa', 0.18, 3.0, 2.3, -8.61, shelfZ, 0.35);
  const names = ['63B', '63B', 'CSF', 'CSF', 'AI RMF', '600-1'];
  const editions = ['Rev 3', 'Rev 4', '1.1', '2.0', '1.0', '2024'];
  const volX = (i: number) => -20 + i * 2;
  for (let i = 0; i < 6; i++) {
    batch.box('card', 1.5, 2.7, 1.7, volX(i), shelfZ, 0.35);
    batch.box('cardDim', 1.5, 0.08, 1.7, volX(i), shelfZ, 3.05);
    dyn.add(wallText(`${names[i]}\n${editions[i]}`, volX(i), 2.0, shelfZ + 0.86, { h: 0.33, weight: 700 }));
  }
  const scan = part(boxGeo(0.07, 2.7, 0.07), mats.live, 0, 1.7, shelfZ + 0.9);
  scan.castShadow = scan.receiveShadow = false;
  dyn.add(scan);
  // how well each volume matches the question: a bar that rises as the search passes it
  // (the Rev 4 volume is filtered out: the question names Rev 3)
  const score = [0.95, 0.12, 0.34, 0.28, 0.18, 0.1];
  const bars = score.map((_, i) => {
    const b = part(boxGeo(1.1, 1.3, 0.2).translate(0, 0.65, 0), mats.accent, volX(i), 3.14, shelfZ + 0.6);
    b.castShadow = false;
    dyn.add(b);
    return b;
  });
  // vector space: every page is a point, pages on the same subject sit together, and the
  // question becomes a point too. Search is finding its nearest neighbours.
  const VC = new Vector3(-15, 6.2, shelfZ - 0.1);
  const VH = [3.3, 1.35, 1.0];
  for (const sy of [-1, 1])
    for (const sz of [-1, 1]) batch.box('balsa', VH[0] * 2, 0.05, 0.05, VC.x, VC.z + sz * VH[2], VC.y + sy * VH[1]);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) batch.box('balsa', 0.05, VH[1] * 2, 0.05, VC.x + sx * VH[0], VC.z + sz * VH[2], VC.y - VH[1]);
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) batch.box('balsa', 0.05, 0.05, VH[2] * 2, VC.x + sx * VH[0], VC.z, VC.y + sy * VH[1]);
  for (const sx of [-1, 1]) batch.box('balsa', 0.07, VC.y - VH[1] - 3.35, 0.07, VC.x + sx * VH[0], VC.z - VH[2], 3.35);
  const PER = 34;
  const cloud = new InstancedMesh(ctx.sphere, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), PER * 6);
  cloud.castShadow = false;
  const pts: Vector3[] = [];
  const blob = (v: number) => new Vector3(VC.x + (v - 2.5) * 1.02, VC.y + (((v * 37) % 5) - 2) * 0.2, VC.z + (((v * 53) % 7) - 3) * 0.17);
  {
    const M4 = new Matrix4();
    const tone = new Color('#8f939b');
    let h = 11;
    const rnd = () => ((h = (h * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
    for (let v = 0; v < 6; v++)
      for (let k = 0; k < PER; k++) {
        const c = blob(v);
        const p = new Vector3(c.x + rnd() * 0.46, c.y + rnd() * 0.42, c.z + rnd() * 0.36);
        pts.push(p);
        M4.makeScale(0.085, 0.085, 0.085).setPosition(p);
        cloud.setMatrixAt(pts.length - 1, M4);
        cloud.setColorAt(pts.length - 1, tone);
      }
  }
  dyn.add(cloud);
  // the question lands between the 2024 volumes; its three nearest points are the pages taken
  const qEnd = blob(0).multiplyScalar(0.62).add(blob(2).multiplyScalar(0.38));
  const nearest = (v: number, n: number) =>
    pts
      .slice(v * PER, (v + 1) * PER)
      .sort((a, b) => a.distanceToSquared(qEnd) - b.distanceToSquared(qEnd))
      .slice(0, n);
  const hitAt = [...nearest(0, 2), ...nearest(2, 1)];
  const query = part(ctx.sphere, mats.live, 0, 0, 0);
  query.castShadow = false;
  const hits = hitAt.map((p) => {
    const m = part(ctx.sphere, mats.live, p.x, p.y, p.z);
    m.castShadow = false;
    dyn.add(m);
    return m;
  });
  const rays = hitAt.map(() => link(mats.live));
  dyn.add(query, ...rays);
  ctx.tag('rag-find', 'Vector search', new Vector3(VC.x, VC.y + VH[1], VC.z), 'up');

  // the search itself: a line from the question to the shelf while it looks
  const beam = link(mats.live);
  dyn.add(beam);
  ctx.begin('plandesk');
  // citations: each page on the gate stays tied to the answer as it leaves
  const cites = [0, 1, 2].map(() => link(mats.live));
  dyn.add(...cites);

  // three retrieved pages: out of the Rev 3 volume, along with the marble, onto the gate
  const from = [0, 0, 0];
  const off = [-0.3, 0.3, 0];
  const pages = from.map((v, i) => {
    const m = part(boxGeo(1.0, 0.05, 1.3), mats.accent, volX(v) + off[i], 1.7, shelfZ);
    m.rotation.x = Math.PI / 2;
    dyn.add(m);
    return m;
  });

  // the context window: a tray that travels with the question. Only so much fits on it.
  const tray = part(boxGeo(2.3, 0.07, 1.55), mats.balsa, 0, 1.1, Z);
  tray.add(part(boxGeo(2.3, 0.16, 0.07), mats.balsa, 0, 0.1, -0.74), part(boxGeo(2.3, 0.16, 0.07), mats.balsa, 0, 0.1, 0.74));
  dyn.add(tray);

  // the source check: a boom that lifts once the pages are on the reader
  const gx = -7;
  batch.box('balsa', 0.3, 2.1, 0.3, gx, Z - 1.2);
  batch.box('balsa', 0.3, 2.1, 0.3, gx, Z + 1.2);
  batch.box('balsa', 0.7, 0.26, 3.0, gx, Z, 2.1);
  const boom = part(boxGeo(0.16, 0.2, 2.0), mats.ink, gx, 0.75, Z);
  dyn.add(boom);
  ctx.tag('rag-cite', 'Quote check', new Vector3(gx, 0, Z + 2.25), 'name');

  const tagT = new Vector3();
  ctx.tag('rag-ask', 'Rev. 3 is in scope', tagT, 'down');
  ctx.tag('rag-ask', 'Rev. 5 is out of scope', new Vector3(-22.95, 1.0, gz - 0.81), 'up');
  ctx.tag('rag-find', 'Best matches go to the model', tagT, 'down');
  
  ctx.tag('rag-cite', 'Answer with citations', new Vector3(gx, 2.45, Z - 1.5), 'up');

  const plandesk: Station = {
    s0: S(1, -32),
    s1: S(1, 0),
    update(s, t, m) {
      // the Rev. 5 question rolls up to the block, stops, and is cleared away
      const g = (t * 0.22) % 1;
      ghost.position.x = lerp(-29, -23.6, ss(0, 0.45, g)) - 0.25 * Math.sin(Math.PI * clamp((g - 0.45) / 0.12));
      ghost.rotation.z = -ghost.position.x * 2;
      ghost.scale.setScalar(ss(0, 0.06, g) * (1 - ss(0.82, 0.95, g)));

      const sweep = w(s, -22.2, -17.2);
      const searching = sweep > 0.001 && sweep < 0.999;
      // while the marble rests after the search, the scan keeps passing so the idea stays visible
      const idle = sweep >= 0.999 && s < S(1, -9.5) ? ss(0, 1, pingpong(t * 0.3)) : -1;
      const sx = lerp(-21, -9, idle >= 0 ? idle : sweep);
      scan.position.x = sx;
      scan.visible = searching || idle >= 0;
      for (let i = 0; i < 6; i++) {
        const seen = sweep >= 0.999 ? 1 : ss(volX(i) - 0.7, volX(i) + 0.5, sx);
        const near = idle >= 0 ? Math.max(0, 1 - Math.abs(sx - volX(i)) / 1.2) : 0;
        bars[i].scale.y = Math.max(1e-3, back(seen) * score[i] * (1 + 0.18 * near));
      }
      setLink(beam, m.x, 0.9, m.z - 0.4, sx, 1.9, shelfZ + 0.9, searching ? 0.035 : 0);
      // the question rises into the space and finds its neighbours
      const live = ss(0, 0.08, sweep) * (1 - w(s, -10.6, -8.6));
      const rise = ss(0, 0.6, sweep);
      query.position.set(lerp(m.x, qEnd.x, rise), lerp(0.9, qEnd.y, rise), lerp(m.z, qEnd.z, rise));
      query.scale.setScalar(Math.max(1e-3, live * (0.26 + 0.03 * Math.sin(t * 4))));
      const found = back(ss(0.62, 0.9, sweep)) * live;
      for (let i = 0; i < 3; i++) {
        hits[i].scale.setScalar(Math.max(1e-3, found * 0.19));
        setLink(rays[i], qEnd.x, qEnd.y, qEnd.z, hitAt[i].x, hitAt[i].y, hitAt[i].z, found * 0.028);
      }

      const dock = w(s, -10.6, -8.6);
      tray.position.set(m.x - 1.55, 1.12, Z);
      tray.scale.setScalar(Math.max(1e-3, w(s, -18.2, -17.2) * (1 - dock)));
      for (let i = 0; i < 3; i++) {
        const p = pages[i];
        const a = w(s, -18.6 + i * 0.7, -15.4 + i * 0.7);
        const out = ss(0, 0.45, a);
        const fly = ss(0.35, 1, a);
        const vx = volX(from[i]) + off[i];
        const fx = m.x - 1.05 - i * 0.5;
        const fy = 1.35 + i * 0.17 + Math.sin(t * 1.7 + i) * 0.04;
        const fz = Z - 0.25 * i + 0.2;
        let x = lerp(vx, fx, fly);
        let y = lerp(1.7, fy, fly);
        let z = lerp(lerp(shelfZ, shelfZ + 1.9, out), fz, fly);
        x = lerp(x, gx, dock);
        y = lerp(y, 2.42, dock);
        z = lerp(z, Z + (i - 1) * 0.86, dock);
        p.position.set(x, y, z);
        // (a page still inside its volume is not drawn: the bookcase may be folded away)
        p.visible = a > 0.001;
        p.rotation.x = (1 - fly) * (Math.PI / 2);
        p.rotation.y = (1 - dock) * fly * 0.12 * (i - 1);
        p.scale.setScalar(lerp(1, 0.56, dock));
      }
      boom.position.y = lerp(0.75, 1.95, back(w(s, -8.9, -8.0)));
      const tie = w(s, gx + 0.5, gx + 1.3) * (1 - w(s, gx + 5.5, gx + 8));
      for (let i = 0; i < 3; i++) setLink(cites[i], gx, 2.46, Z + (i - 1) * 0.86, m.x, 0.95, m.z, tie * (0.028 + 0.008 * Math.sin(t * 5 + i * 2)));
      const lift = w(s, -18.4, -17.2) * (1 - w(s, -10.2, -9));
      tagT.set(m.x - 1.2 * lift, 0.1, m.z + 0.95);
    },
  };

  // ---- temporal-rag ----------------------------------------------------------------------
  ctx.begin('temporal');
  // the rail is a calendar: where the marble stands is when the question is asked
  // (far enough behind the lane for the months to be named between the two)
  const railZ = Z - 2.7;
  batch.box('balsa', 15.4, 0.14, 0.42, 10, railZ);
  // week marks between the months
  for (let k = 1; k < 16; k++) if (k % 4) batch.box('ink', 0.035, 0.2, 0.42, 2 + k, railZ);
  ['Jan', 'Feb', 'Mar', 'Apr'].forEach((mth, i) => {
    const x = 4 + i * 4;
    batch.box('ink', 0.07, 0.3, 0.8, x, railZ);
    ctx.tag(['time-then', 'time-now'], mth, new Vector3(x, 0, railZ + 1.1), 'name');
  });
  const pointer = part(boxGeo(0.2, 0.9, 0.2), mats.accent, 3, 0.6, railZ);
  // "now": everything recorded to the left of this line is known when the question is asked
  const now = part(boxGeo(0.05, 0.02, 3.6), mats.live, 3, 0.03, railZ - 1.7);
  now.castShadow = now.receiveShadow = false;
  dyn.add(pointer, now);

  const fileZ = Z - 5.1;
  batch.box('balsa', 9.4, 0.55, 1.5, 11, fileZ);
  const ben = part(boxGeo(3.0, 1.9, 0.14), mats.card, 8.4, 1.5, fileZ);
  const cora = part(boxGeo(3.0, 1.9, 0.14), mats.card, 13.6, -1.2, fileZ);
  ben.add(wallText('Atlas owner: Ben', 0, 0.3, 0.08, { h: 0.3, weight: 700 }), wallText('as known on February 15', 0, -0.3, 0.08, { h: 0.2, opacity: 0.7 }));
  cora.add(wallText('Atlas owner: Cora', 0, 0.3, 0.08, { h: 0.3, weight: 700 }), wallText('correction, recorded in March', 0, -0.3, 0.08, { h: 0.2, opacity: 0.7 }));
  const answer = part(boxGeo(3.2, 0.16, 0.5), mats.accent, 8.4, 0.63, fileZ + 0.55);
  dyn.add(ben, cora, answer);

  const tagP = new Vector3();
  ctx.tag('time-then', 'Asked on February 15', tagP, 'down');
  ctx.tag('time-then', 'Answer then: Ben', new Vector3(8.4, 2.45, fileZ), 'up');
  ctx.tag('time-now', 'Asked after the correction', tagP, 'down');
  ctx.tag('time-now', 'Answer now: Cora', new Vector3(13.6, 2.45, fileZ), 'up');

  const temporal: Station = {
    s0: S(1, 0),
    s1: S(1, 22),
    update(s, _t, m) {
      const px = clamp(m.z > Z - 0.1 ? m.x : s < S(1, 0) ? 2.6 : 17.4, 2.6, 17.4);
      pointer.position.x = px;
      pointer.position.y = 0.6 + 0.05 * Math.sin(_t * 3);
      now.position.x = px;
      const rec = w(s, 12.2, 13.4); // the correction is recorded in March
      cora.position.y = lerp(-1.2, 1.5, back(rec));
      const sw = w(s, 13.0, 14.2);
      answer.position.x = lerp(8.4, 13.6, sw);
      tagP.set(m.z > Z - 0.1 ? m.x : px, 0, Z + 0.9);
    },
  };

  ctx.begin('base');
  return [plandesk, temporal];
}
