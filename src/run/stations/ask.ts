/**
 * The first stop is a real search, not a picture of one. Every tile is one sentence from the
 * READMEs of the repositories on this site, standing with the others from its repository.
 * A question typed into the panel is answered by the same code as the one-page view: no
 * model, no server. The search passes over every sentence, the ones it quotes stand up and
 * are tied to the request, and when there is nothing to quote, nothing stands: a refusal.
 */
import { Color, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3 } from 'three';
import type { Answer } from '../../classic/search/search';
import corpus from '../../generated/corpus.json';
import { PAL, back, boxGeo, bump, link, setLink, ss } from '../kit';
import { ROW_Z } from '../track';
import type { Ctx, Station } from '../types';

const passages = (corpus as { passages: { repo: string; text: string }[] }).passages;

export function asking(ctx: Ctx, at: number): { station: Station; show(a: Answer): void } {
  const { mats, dyn } = ctx;
  ctx.begin('ask');

  // one plot per repository, in a grid in front of the lane; one tile per sentence
  const repos = [...new Set(passages.map((p) => p.repo))];
  const COLS = 7;
  const X0 = -35.1;
  const Z0 = ROW_Z[0] + 3.0;
  const CELL_X = 1.96;
  const CELL_Z = 1.62;
  const STEP = 0.2;
  const seen = new Map<string, number>();
  const pos: [number, number][] = passages.map((p) => {
    const r = repos.indexOf(p.repo);
    const k = seen.get(p.repo) ?? 0;
    seen.set(p.repo, k + 1);
    return [X0 + (r % COLS) * CELL_X + (k % 8) * STEP, Z0 + Math.floor(r / COLS) * CELL_Z + Math.floor(k / 8) * STEP];
  });
  const W = COLS * CELL_X;
  const tiles = new InstancedMesh(boxGeo(0.15, 0.15, 0.15).translate(0, 0.075, 0), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }), passages.length);
  tiles.castShadow = true;
  tiles.receiveShadow = true;
  const white = new Color('#c9cbcf');
  const quoted = new Color(PAL.work);
  for (let i = 0; i < passages.length; i++) tiles.setColorAt(i, white);
  dyn.add(tiles);
  const ties = [0, 1, 2].map(() => link(mats.live));
  dyn.add(...ties);
  // one label, under the field and clear of the marble: what the field is, then what the search did
  const tagAt = new Vector3(X0 + W / 2 - 0.2, 0, Z0 + 3 * CELL_Z + 0.1);
  const tag = ctx.tag('start', `${passages.length} sentences from ${repos.length} READMEs`, tagAt, 'down');

  let hits: number[] = [];
  let asked = -1e9;
  let clock = 0;
  let settled = false;
  let painted = true;
  const M = new Matrix4();
  const station: Station = {
    s0: -10,
    s1: at + 4,
    update(_s, t, m) {
      clock = t;
      const p = t - asked;
      if (settled && p > 2.6) return;
      for (let i = 0; i < passages.length; i++) {
        const [x, z] = pos[i];
        // the search passes over every sentence: a ripple crosses the field
        const u = ((x - X0) / W) * 0.6;
        let h = 1 + bump(u, u + 0.08, u + 0.14, u + 0.34, p) * 2.2;
        // the sentences it quotes stand up, and stand a little wider than the rest
        const up = hits.includes(i) ? back(ss(0.9, 1.6, p)) : 0;
        h += up * 15;
        M.makeScale(1 + up * 0.7, h, 1 + up * 0.7).setPosition(x, 0, z);
        tiles.setMatrixAt(i, M);
      }
      tiles.instanceMatrix.needsUpdate = true;
      if (!painted && p > 0.9) {
        for (const i of hits) tiles.setColorAt(i, quoted);
        tiles.instanceColor!.needsUpdate = true;
        painted = true;
      }
      // and each is tied to the request that asked
      const grow = ss(1.3, 1.9, p);
      ties.forEach((tie, j) => {
        const i = hits[j];
        if (i === undefined) setLink(tie, 0, 0, 0, 0, 0, 0, 0);
        else setLink(tie, m.x, 0.5, m.z, pos[i][0], 2.2, pos[i][1], 0.035 * grow);
      });
      settled = p > 2.6;
    },
  };
  ctx.begin('base');
  return {
    station,
    show(a) {
      for (const i of hits) tiles.setColorAt(i, white);
      hits = a.hits.map((h) => passages.findIndex((p) => p.repo === h.repo && p.text === h.text)).filter((i) => i >= 0);
      tiles.instanceColor!.needsUpdate = true;
      asked = clock;
      settled = false;
      painted = hits.length === 0;
      tag.set(a.refused || !hits.length ? `Refused: none of ${a.searched} sentences answers that` : `${hits.length} of ${a.searched} sentences quoted`);
    },
  };
}
