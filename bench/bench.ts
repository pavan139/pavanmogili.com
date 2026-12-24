/**
 * The rig bench: one rig on a bare page, with the clock under control. Development only (it is
 * not part of the build). `npm run dev`, then /bench/?rig=model
 *
 *   rig    file name in src/wall/rigs
 *   w, h   size of the window to draw (default 1200 by 760)
 *   width  width of the slot in px (default: the rig's own)
 *   small  1 to use the rig's narrow layout
 *   night  0 for the page with the lights turned up (default 1)
 *   q      low, mid or high
 *   ex, ey where the eye is, as a share of the window from its middle (default 0, 0)
 *   wall   color of the page, hex
 *   live   1 to run in real time
 *
 * window.bench.at(t) runs the rig to second t of its own clock in fixed steps, draws, and resolves.
 * (For whoever looks at it that clock runs `bench.pace` times as fast.) The line the instrument says
 * and the part under the pointer stand at the bottom of the window.
 */
import { offer } from '../src/content';
import { HUE } from '../src/wall/surf';
import { partAt } from '../src/wall/explain';
import { Kit, PACE, type Frame, type RigModule } from '../src/wall/rig';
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
  const stage = new Stage(canvas, (q.get('q') as Quality) ?? 'high', [W, H, dpr]);
  const night = num('night', 1);
  stage.setNight(night);
  stage.setWall(W, [{ top: -600, bottom: H + 600, color: q.has('wall') ? parseInt(q.get('wall')!, 16) : night ? HUE.pageNight : HUE.page }]);

  const load = rigs[`../src/wall/rigs/${q.get('rig')}.ts`];
  if (!load) throw new Error('no such rig; there are ' + Object.keys(rigs).join(', '));
  const mod = (await load()).default;
  const small = q.get('small') === '1' && !!mod.small;
  const [w0, h0] = small ? mod.small! : (mod.size ?? [num('width', W - 80), num('height', H - 80)]);
  const width = num('width', w0);
  const scale = width / w0;
  // (the offer draws the words and buttons it finds in its slot)
  let slot: HTMLElement | null = null;
  if (q.get('rig') === 'offer') {
    slot = document.createElement('div');
    slot.innerHTML = `<p>${offer.title}</p><p data-lines="${offer.lines.join('|')}">${offer.text}</p><button>${offer.yes}</button><button>${offer.no}</button>`;
    Object.assign(slot.style, { position: 'absolute', left: '0', top: '0', opacity: '0' });
    document.body.append(slot);
  }
  const kit = new Kit(stage, w0, h0, small || (!!slot && w0 < 360), scale, slot);
  kit.left = kit.right = (W - width) / 2 / scale;
  let said = '';
  kit.say = (text) => (said = text);
  const line = document.createElement('p');
  Object.assign(line.style, { position: 'absolute', left: '12px', bottom: '6px', margin: '0', maxWidth: `${W - 24}px`, font: '500 13px/1.35 "Instrument Sans"', color: night || q.get('wall')?.startsWith('2') ? '#d9dbde' : '#1c1d1f' });
  document.body.append(line);
  const t0 = performance.now();
  const rig = await mod.build(kit);
  kit.finish();
  const planned = performance.now() - t0;
  // (the page makes it in steps of a few ms: the longest of them is what can hold up a picture)
  let longest = 0;
  for (let more = true; more; ) {
    const from = performance.now();
    more = !kit.work(from + 4);
    longest = Math.max(longest, performance.now() - from);
  }
  const built = performance.now() - t0;
  kit.root.position.set(W / 2, -H / 2, 0);
  kit.root.scale.setScalar(scale);
  stage.scene.add(kit.root);

  const far = Math.max(H, 700) * 1.35;
  const f: Frame = { t: 0, dt: 0, seen: num('seen', 0.5), calm: q.get('calm') === '1', night, pointer: { x: num('px', 0), y: num('py', 0), over: q.has('px'), down: false }, eye: { x: (num('ex', 0) * W) / scale, y: (-num('ey', 0) * H) / scale, z: far / scale } };
  /** what is said of the part under the pointer */
  const told = (): string => {
    const r = f.pointer.over ? partAt(kit, f.pointer.x, f.pointer.y, f.eye) : null;
    return r ? [r.name, r.plain, r.exact].map((s) => (typeof s === 'function' ? s() : (s ?? ''))).join(' | ') : '';
  };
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
    /** ms it took to build, those of them that `build` itself took, and the longest step after that */
    built,
    planned,
    longest,
    /** its clock against that of the visitor, and how far it is when it is first seen */
    pace: mod.pace ?? PACE,
    begin: mod.begin ?? 0,
    /** one step in time, without a picture (motion.mjs) */
    step,
    at(t: number) {
      while (f.t < t - 1e-6) step(1 / 60);
      draw();
      line.textContent = said;
      return { t: f.t, ...stage.stats, labels: stage.labels.used };
    },
    /** to second t, and there a tap ('p') or the pointer coming to rest ('m') at a place on the rig */
    go(t: number, what?: 'p' | 'm', x = 0, y = 0) {
      while (f.t < t - 1e-6) step(1 / 60);
      Object.assign(f.pointer, { over: what === 'm', x, y });
      if (what === 'p') rig.press?.(x, y);
      const info = this.at(f.t + (what ? 0.35 : 0));
      const words = told();
      line.textContent = words || said;
      return { ...info, said, told: words };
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
      step(Math.min(0.05, (now - last) / 1000) * api.pace);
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
