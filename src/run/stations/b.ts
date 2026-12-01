/**
 * 02 Inference. servegate (eight requests, one call), the model (sealed), and
 * speculative decoding (a draft guesses ahead, the big model verifies in order).
 * This row runs right to left.
 */
import { Mesh, Vector3 } from 'three';
import { back, boxGeo, clamp, lerp, part, ss, wallText } from '../kit';
import { ROW_Z, S } from '../track';
import type { Ctx, Station } from '../types';

const Z = ROW_Z[1];

export function inference(ctx: Ctx): Station[] {
  const { batch, mats, dyn } = ctx;
  const w = (s: number, xa: number, xb: number) => ss(S(2, xa), S(2, xb), s);

  // ---- servegate -------------------------------------------------------------------------
  ctx.begin('servegate');
  const WAIT = 17.55; // where the marble takes the eighth place
  const GAP = 1.05;
  const gateX = 9.3;
  const slot = (j: number) => WAIT - GAP * (j + 1);
  const ghosts: Mesh[] = [];
  for (let j = 0; j < 7; j++) {
    // a short feeder lane per waiting request, from the back
    batch.box('cardDim', 0.9, 0.022, 3.3, slot(j), Z - 2.4);
    const g = part(ctx.sphere, mats.ghost, slot(j), 0.5, Z - 4);
    ghosts.push(g);
    dyn.add(g);
  }
  // the feeders hang from one intake beam
  batch.box('balsa', 7.6, 0.26, 0.26, (slot(0) + slot(6)) / 2, Z - 4.1, 1.0);
  batch.box('balsa', 0.2, 1.0, 0.2, slot(0) + 0.7, Z - 4.1);
  batch.box('balsa', 0.2, 1.0, 0.2, slot(6) - 0.7, Z - 4.1);
  batch.box('balsa', 0.3, 2.3, 0.3, gateX, Z - 1.2);
  batch.box('balsa', 0.3, 2.3, 0.3, gateX, Z + 1.2);
  batch.box('balsa', 0.8, 0.26, 3.0, gateX, Z, 2.3);
  const boom = part(boxGeo(0.16, 0.2, 2.0), mats.ink, gateX, 0.75, Z);
  const stamp = part(boxGeo(0.62, 0.9, 0.62), mats.ink, gateX, 1.85, Z);
  dyn.add(boom, stamp);
  // the same eight requests served two ways, side by side on a loop:
  // one at a time (the press comes down eight times) and as one batch (it comes down once)
  const tz = Z - 5.9;
  const qx = (k: number) => 15.3 + 0.52 * k;
  const RUN = 5.7;
  batch.box('balsa', 10, 0.06, 0.5, 14.4, tz);
  batch.box('balsa', 10, 0.06, 0.5, 14.4, tz + 1.1);
  const beadsA: Mesh[] = [];
  const beadsB: Mesh[] = [];
  for (let k = 0; k < 8; k++) {
    for (const [list, z] of [
      [beadsA, tz],
      [beadsB, tz + 1.1],
    ] as const) {
      const bead = part(ctx.sphere, mats.ghost, qx(k), 0.28, z);
      bead.scale.setScalar(0.44);
      list.push(bead);
      dyn.add(bead);
    }
  }
  const pressA = part(boxGeo(0.5, 0.5, 0.5), mats.ink, 14.6, 1.0, tz);
  const pressB = part(boxGeo(4.3, 0.5, 0.5), mats.ink, 12.5, 1.0, tz + 1.1);
  dyn.add(pressA, pressB);
  ctx.tag('batch-go', 'One at a time: 8 calls', new Vector3(14.6, 1.25, tz - 0.25), 'up');
  ctx.tag('batch-go', 'As one batch: 1 call', new Vector3(17.6, 0, tz + 1.7), 'down');

  ctx.tag('batch-wait', '7 other requests, waiting', new Vector3(slot(3), 1.0, Z), 'up', new Vector3(slot(3), 1.3, tz - 0.4));
  const tagM2 = new Vector3();
  ctx.tag('batch-wait', 'This request: the 8th', tagM2, 'down');
  ctx.tag('batch-go', '8 requests, 1 model call', new Vector3(gateX, 2.56, Z - 1.5), 'up');

  const servegate: Station = {
    s0: S(2, 24) - 12,
    s1: S(2, 2),
    update(s, t, m) {
      const onRow = s >= S(2, 24) && s <= S(2, -24);
      const mx = onRow ? m.x : s < S(2, 24) ? 99 : -99;
      for (let j = 0; j < 7; j++) {
        const g = ghosts[j];
        // they roll in from the back while the marble comes round the turn
        const arrive = ss(S(2, 24) - 9 + j * 1.1, S(2, 24) - 4 + j * 1.1, s);
        const x = Math.min(slot(j), mx - GAP * (j + 1));
        g.position.set(x, 0.5, lerp(Z - 4, Z, arrive));
        g.rotation.z = -x * 2;
        g.rotation.x = arrive * 8;
        g.scale.setScalar(clamp((x - 3.4) / 0.8)); // inside the model they are out of sight
      }
      boom.position.y = lerp(0.75, 2.05, back(w(s, WAIT - 0.02, WAIT - 0.32)));
      stamp.position.y = 1.85 - 0.55 * w(s, 10.2, 9.3) * (1 - w(s, 6.6, 5.6));
      // the comparison loop: 4 s of serving, then a beat of rest
      // 4 s of serving, a pause, then everything rolls back to the start: no jump at the wrap
      const u = t % 6.4;
      const c = Math.min(u / 4, 1);
      const home = 1 - ss(5.2, 6.4, u);
      for (let k = 0; k < 8; k++) {
        const a = ss(0, 1, clamp(c * 8 - k)) * home;
        beadsA[k].position.x = qx(k) - RUN * a;
        beadsA[k].rotation.z = a * 9;
        const b = ss(0, 1, clamp(c * 8)) * home;
        beadsB[k].position.x = qx(k) - RUN * b;
        beadsB[k].rotation.z = b * 9;
      }
      pressA.position.y = 1.0 - 0.42 * (c < 1 ? Math.sin(Math.PI * ((c * 8) % 1)) ** 6 : 0);
      pressB.position.y = 1.0 - 0.42 * Math.sin(Math.PI * clamp((c - 0.03) / 0.1)) ** 2;
      tagM2.set(m.x, 0, m.z + 0.9);
    },
  };

  // ---- the model ---------------------------------------------------------------------------
  ctx.begin('model');
  // A sealed base the lane runs through, and above it the part you can watch but not open:
  // a stack of layers behind smoked glass. Light climbs the stack when a request is inside.
  const BASE = 2.2;
  const TOP = 7;
  batch.box('ink', 8, BASE, 3.1, 0, Z - 2.45);
  batch.box('ink', 8, BASE, 3.1, 0, Z + 2.45);
  batch.box('ink', 8, BASE - 1.5, 1.8, 0, Z, 1.5);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) batch.box('ink', 0.3, TOP - BASE, 0.3, sx * 3.8, Z + sz * 3.8, BASE);
  dyn.add(wallText('THE MODEL', 0, 1.05, Z + 4.02, { h: 0.5, weight: 700, track: 0.24, color: '#f4f2ec' }));
  const LAYERS = 9;
  const layerY = (i: number) => BASE + 0.4 + i * 0.5;
  const sheets: Mesh[] = [];
  for (let i = 0; i < LAYERS; i++) {
    batch.box('ink', 7.1, 0.12, 7.1, 0, Z, layerY(i));
    if (i === LAYERS - 1) break;
    const sheet = new Mesh(boxGeo(6.9, 0.2, 6.9), mats.live);
    sheet.position.set(0, layerY(i) + 0.31, Z);
    dyn.add(sheet);
    sheets.push(sheet);
  }
  const shell = new Mesh(boxGeo(7.95, TOP - BASE, 7.95), mats.glass);
  shell.position.set(0, (TOP + BASE) / 2, Z);
  shell.renderOrder = 3;
  dyn.add(shell);
  const model: Station = {
    // always animated: it idles with a slow breath and is visible from most of the table
    s0: -1e9,
    s1: 1e9,
    update(s, t) {
      const inside = w(s, 4.6, 3.2) * (1 - w(s, -3.2, -4.6));
      // a wave climbs the layers, each one swelling as the signal passes through it:
      // slow and slight at rest, quicker and fuller during a forward pass
      const rate = lerp(0.9, 4.2, inside);
      for (let i = 0; i < sheets.length; i++) {
        const pulse = Math.max(0, Math.sin(t * rate - i * 0.75)) ** 3;
        sheets[i].scale.y = lerp(0.4 + 0.3 * pulse, 0.45 + 1.2 * pulse, inside);
      }
    },
  };

  // ---- speculative decoding ----------------------------------------------------------------
  ctx.begin('spec');
  const N = 9; // two blocks of four and one bonus token
  const tx = (k: number) => -7.2 - 1.45 * k;
  const rowZ = Z - 2.1;
  const railZ = Z - 3.7;
  batch.box('balsa', 15.4, 0.1, 0.24, -13.2, railZ);
  // the answer is laid out on a bed beside the lane, token by token
  batch.box('cardDim', 13.6, 0.03, 1.5, (tx(0) + tx(8)) / 2, rowZ);
  batch.box('balsa', 0.16, 0.5, 0.5, -5.6, railZ);
  batch.box('balsa', 0.16, 0.5, 0.5, -20.8, railZ);
  const drafter = part(boxGeo(0.7, 0.55, 0.7), mats.card, -6.2, 0.4, railZ);
  dyn.add(drafter);
  const drafts: (Mesh | null)[] = [];
  const finals: Mesh[] = [];
  for (let k = 0; k < N; k++) {
    const own = k === 3 || k === 8; // the big model's own token
    // a guess is grey until the big model has checked it
    const d = k === 8 ? null : part(boxGeo(1.05, 0.07, 1.05), mats.ghost, tx(k), 0.05, rowZ);
    const f = part(boxGeo(1.05, 0.36, 1.05), own ? mats.ink : mats.accent, tx(k), 0.19, rowZ);
    if (own) f.add(part(boxGeo(0.6, 0.05, 0.6), mats.accent, 0, 0.2, 0));
    drafts.push(d);
    finals.push(f);
    if (d) dyn.add(d);
    dyn.add(f);
  }
  // the checker: a dark gantry over the token row, level with the marble
  const gantry = part(boxGeo(0.5, 0.2, 2.1), mats.ink, 0, 1.45, rowZ);
  gantry.add(part(boxGeo(0.14, 1.4, 0.14), mats.ink, 0, -0.75, -0.98), part(boxGeo(0.14, 1.4, 0.14), mats.ink, 0, -0.75, 0.98));
  const head = part(boxGeo(0.5, 0.34, 0.5), mats.ink, 0, -0.3, 0);
  gantry.add(head);
  dyn.add(gantry);

  const tagD = new Vector3();
  ctx.tag('spec-draft', 'Draft: 4 tokens proposed', tagD, 'up');
  ctx.tag('spec-verify', 'Kept', new Vector3(tx(1), 0.37, rowZ - 0.52), 'up');
  ctx.tag('spec-verify', 'Rejected, replaced', new Vector3(tx(3), 0.4, rowZ - 0.52), 'up', new Vector3(tx(3), 1.6, rowZ - 1.05));
  ctx.tag('spec-bonus', 'All 4 kept: 1 extra token', new Vector3(tx(8), 0.4, rowZ - 0.52), 'up', new Vector3(tx(8), 1.6, rowZ - 1.05));
  ctx.tag('spec-bonus', '9 tokens from 2 large-model passes', new Vector3(tx(4), 0, rowZ + 0.75), 'down', new Vector3(tx(4), 0, Z + 1.05));

  const spec: Station = {
    s0: S(2, -2),
    s1: S(2, -24) + 4,
    update(s, t, m) {
      const onRow = s >= S(2, 24) && s <= S(2, -24);
      const mx = onRow ? m.x : s < S(2, 24) ? 99 : -99;
      const d1 = w(s, -4.3, -6.3);
      const d2 = w(s, -11.9, -13.6);
      const dx = lerp(lerp(-6.2, tx(3), d1), tx(7), d2);
      drafter.position.x = dx;
      gantry.position.x = clamp(mx, tx(8) - 0.6, -5.4);
      let dip = 0;
      for (let k = 0; k < N; k++) {
        const x = tx(k);
        const laid = clamp((x + 0.55 - dx) / 0.5);
        const v = w(s, x + 0.95, x + 0.15);
        dip = Math.max(dip, Math.sin(Math.PI * v));
        const d = drafts[k];
        const f = finals[k];
        if (k === 3 && d) {
          // rejected: the guess is flipped off the row and the big model sets its own
          const out = ss(0, 0.55, v);
          d.scale.setScalar(laid * (1 - ss(0.5, 0.9, v)) + 1e-4);
          d.position.set(x, 0.05 + Math.sin(Math.PI * out) * 0.9, rowZ - out * 1.7);
          d.rotation.x = -out * 2.6;
          const drop = ss(0.45, 1, v);
          f.position.y = lerp(1.6, 0.19, drop);
          f.scale.setScalar(drop + 1e-4);
        } else if (d) {
          d.scale.setScalar(laid * (1 - ss(0.3, 0.6, v)) + 1e-4);
          f.scale.set(1, lerp(0.02, 1, back(v)), 1);
          f.position.y = 0.19 * lerp(0.15, 1, v) + (v >= 1 ? 0.05 * Math.max(0, Math.sin(t * 2.4 + k * 0.7)) ** 4 : 0);
          f.visible = v > 0.02;
        } else {
          f.position.y = lerp(1.6, 0.19, v);
          f.scale.setScalar(v + 1e-4);
        }
      }
      head.position.y = -0.3 - dip * 0.45;
      tagD.set(dx, 0.68, railZ - 0.35);
    },
  };

  ctx.begin('base');
  return [servegate, model, spec];
}
