/**
 * The rig bench: one rig on a bare page, with the clock under control. Development only (it is
 * not part of the build). `npm run dev`, then /bench/?rig=model
 *
 *   rig    file name in src/wall/rigs
 *   w, h   size of the window to draw (default 1200 by 760)
 *   width  width of the slot in px (default: the rig's own)
 *   small  1 to use the rig's narrow layout
 *   night  1 for the dark page
 *   q      low, mid or high
 *   ex, ey where the eye is, as a share of the window from its middle (default 0, 0)
 *   wall   color of the page, hex
 *   live   1 to run in real time
 *
 * window.bench.at(t) runs the rig to second t in fixed steps, draws, and resolves.
 */
import { HUE } from '../src/wall/surf';
import { Kit, type Frame, type RigModule } from '../src/wall/rig';
import { Stage, type Quality } from '../src/wall/stage';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const rigs = import.meta.glob<{ default: RigModule }>('../src/wall/rigs/*.ts');

async function main() {
  await Promise.all([document.fonts.load('600 40px "Instrument Sans"'), document.fonts.load('700 40px "Instrument Sans"')]);
  const canvas = document.querySelector('canvas')!;
  const W = num('w', 1200);
  const H = num('h', 760);
  const dpr = num('dpr', devicePixelRatio);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  const stage = new Stage(canvas, (q.get('q') as Quality) ?? 'high');
  const night = num('night', 0);
  stage.setNight(night);
  stage.resize(W, H, dpr);
  stage.setWall(W, [{ top: -600, bottom: H + 600, color: q.has('wall') ? parseInt(q.get('wall')!, 16) : night ? HUE.pageNight : HUE.page }]);

  const load = rigs[`../src/wall/rigs/${q.get('rig')}.ts`];
  if (!load) throw new Error('no such rig; there are ' + Object.keys(rigs).join(', '));
  const mod = (await load()).default;
  const small = q.get('small') === '1' && !!mod.small;
  const [w0, h0] = small ? mod.small! : (mod.size ?? [num('width', W - 80), num('height', H - 80)]);
  const width = num('width', w0);
  const scale = width / w0;
  const kit = new Kit(stage, w0, h0, small, scale, null);
  kit.left = kit.right = (W - width) / 2 / scale;
  const t0 = performance.now();
  const rig = await mod.build(kit);
  kit.finish();
  const built = performance.now() - t0;
  kit.root.position.set(W / 2, -H / 2, 0);
  kit.root.scale.setScalar(scale);
  stage.scene.add(kit.root);

  const far = Math.max(H, 700) * 1.35;
  const f: Frame = { t: 0, dt: 0, seen: num('seen', 0.5), calm: q.get('calm') === '1', night, pointer: { x: num('px', 0), y: num('py', 0), over: q.has('px'), down: false }, eye: { x: (num('ex', 0) * W) / scale, y: (-num('ey', 0) * H) / scale, z: far / scale } };
  const draw = () => stage.render({ top: 0, width: W, height: H, eyeX: W / 2 + num('ex', 0) * W, eyeY: H / 2 + num('ey', 0) * H, eyeZ: far });
  const step = (dt: number) => {
    f.dt = dt;
    f.t += dt;
    rig.update?.(f);
  };
  step(1 / 60);
  draw();
  const api = {
    stage,
    kit,
    rig,
    frame: f,
    /** ms it took to build */
    built,
    /** one step in time, without a picture (motion.mjs) */
    step,
    at(t: number) {
      while (f.t < t - 1e-6) step(1 / 60);
      draw();
      return { t: f.t, ...stage.stats, labels: stage.labels.used };
    },
    draw,
    /** the wall with nothing on it (stills.mjs) */
    bare() {
      kit.root.visible = false;
      draw();
      kit.root.visible = true;
    },
    ready: true,
  };
  (window as unknown as { bench: typeof api }).bench = api;
  if (q.get('live') === '1') {
    let last = performance.now();
    canvas.addEventListener('pointermove', (e) => {
      f.pointer.over = true;
      f.pointer.x = (e.offsetX - W / 2) / scale;
      f.pointer.y = (H / 2 - e.offsetY) / scale;
    });
    canvas.addEventListener('click', (e) => rig.press?.((e.offsetX - W / 2) / scale, (H / 2 - e.offsetY) / scale));
    const loop = (now: number) => {
      step(Math.min(0.05, (now - last) / 1000));
      last = now;
      draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}
main().catch((e) => {
  console.error(e);
  (window as unknown as { bench: unknown }).bench = { error: String(e?.stack ?? e) };
});
