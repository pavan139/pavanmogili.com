/**
 * Looks for jerks. A still picture cannot show them, so this runs an instrument frame by frame,
 * without drawing it, and reports every solid part that moves, turns, grows or vanishes at once
 * while it is in sight:
 *
 *   node bench/motion.mjs [name ...] [--seconds 60] [--small] [--calm] [--night] [--all]
 *
 * One line per part and kind of jerk, with the first times it happens. It also says for how long
 * at the most nothing moves, how far parts reach out of the page, how long it takes to build and
 * what a step costs. At the end all motion is switched off and on again: it has to stand still at
 * once, and then go on.
 */
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer } from './shoot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, d) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const values = ['seconds', 'port'];
const names = args.filter((a, i) => !a.startsWith('--') && !values.includes((args[i - 1] ?? '').slice(2)));
const list = names.length ? names : readdirSync(new URL('../src/wall/rigs/', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
const seconds = Number(opt('seconds', 60));
/** the window the instrument stands in the middle of; what is outside of it is not looked at */
const WIDE = has('small') ? 390 : 1440;

const base = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 800)));

for (const name of list) {
  // (few pixels, so the one picture the bench draws costs nothing)
  await page.goto(`${base}?rig=${name}&w=${WIDE}&h=700&dpr=0.2&q=low${has('small') ? '&small=1' : ''}${has('calm') ? '&calm=1' : ''}${has('night') ? '&night=1' : ''}`);
  await page.waitForFunction(() => window.bench, null, { timeout: 120_000 });
  const r = await page.evaluate(([seconds, WIDE]) => {
    const { bench } = window;
    if (bench.error) return { error: bench.error };
    const { kit } = bench;
    const parts = [];
    const walk = (o) => {
      if (o.geometry?.attributes?.iX) parts.push(o);
      o.children.forEach(walk);
    };
    walk(kit.root);
    const boxes = new Map();
    /** the smallest box around one copy of a part */
    const boxOf = (m) => {
      if (boxes.has(m)) return boxes.get(m);
      const { array } = m.geometry.attributes.position;
      const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      array.forEach((v, i) => {
        min[i % 3] = Math.min(min[i % 3], v);
        max[i % 3] = Math.max(max[i % 3], v);
      });
      const b = { min: { x: min[0], y: min[1], z: min[2] }, max: { x: max[0], y: max[1], z: max[2] } };
      boxes.set(m, b);
      return b;
    };
    const solid = (m) => m.material !== bench.stage.ink && m.material !== bench.stage.glass;
    const label = (m) => {
      const b = boxOf(m);
      return `${m.max > 1 ? `${m.max} copies` : 'part'} ${Math.round(b.max.x - b.min.x)}x${Math.round(b.max.y - b.min.y)}x${Math.round(b.max.z - b.min.z)}`;
    };
    /** a square bar that has rolled a quarter turn looks as it did (Flips) */
    const square = new Map();
    /** from the middle of a part to its end */
    const half = new Map();
    for (const m of parts) {
      const b = boxOf(m);
      square.set(m, Math.abs(b.max.y - b.min.y - (b.max.z - b.min.z)) < 1);
      half.set(m, Math.max(-b.min.x, b.max.x));
    }
    const inSight = (m) => {
      for (let o = m; o; o = o.parent) if (!o.visible) return false;
      return true;
    };
    /** where one copy is: place, size, heading, growth */
    const look = (m, i, e) => {
      const k = i * 4;
      const X = m.x, Y = m.y, Z = m.z;
      const w = m.matrixWorld.elements;
      const col = (c) => {
        const a = X[k + c], b = Y[k + c], d = Z[k + c], one = c === 3 ? 1 : 0;
        return [w[0] * a + w[4] * b + w[8] * d + w[12] * one, w[1] * a + w[5] * b + w[9] * d + w[13] * one, w[2] * a + w[6] * b + w[10] * d + w[14] * one];
      };
      const at = col(3);
      const ax = col(0), az = col(2);
      const size = Math.hypot(...ax);
      return {
        at,
        size,
        ax: ax.map((v) => v / (size || 1)),
        az: az.map((v) => v / (Math.hypot(...az) || 1)),
        // (copies that are never stretched share one entry)
        w: e?.[k] ?? 0,
        h: e?.[k + 1] ?? 0,
      };
    };
    const u = kit.root.scale.x;
    const was = new Map();
    const found = new Map();
    const note = (m, i, what, t, much) => {
      const key = `${what}|${parts.indexOf(m)}`;
      const f = found.get(key) ?? { what, part: `#${parts.indexOf(m)} ${label(m)}`, n: 0, times: [], most: 0, copies: new Set() };
      f.n++;
      f.copies.add(i);
      if (f.times.length < 6 && f.times[f.times.length - 1] !== t) f.times.push(t);
      f.most = Math.max(f.most, much);
      found.set(key, f);
    };
    let still = 0;
    let longest = 0;
    let since = 0;
    let top = 0;
    let bad = 0;
    let wide = 0;
    let cost = 0;
    let slowest = 0;
    const steps = Math.round(seconds * 60);
    // (a picture of the visitor's is a longer step for the instrument: see `pace` in rig.ts)
    const beat = bench.pace / 60;
    for (let q = 0; q < steps; q++) {
      const t0 = performance.now();
      bench.step(beat);
      const ms = performance.now() - t0;
      cost += ms;
      slowest = Math.max(slowest, ms);
      kit.root.updateMatrixWorld(true);
      const t = Number(bench.frame.t.toFixed(2));
      let moved = false;
      for (const m of parts) {
        const seen = inSight(m);
        const e = m.geometry.attributes.iExt?.array;
        const n = m.geometry.instanceCount;
        let before = was.get(m);
        if (!before) was.set(m, (before = []));
        for (let i = 0; i < m.max; i++) {
          const b = before[i];
          const now = seen && i < n ? look(m, i, e) : null;
          const aside = now ? Math.abs(now.at[0] - kit.root.position.x) : 0;
          const there = now && now.size > 0.02 * u && now.at[2] > -30 * u && aside < WIDE / 2 + (half.get(m) + now.w / 2) * now.size;
          if (now && now.at.some(Number.isNaN)) bad++;
          if (there) {
            top = Math.max(top, now.at[2] / u);
            wide = Math.max(wide, aside / u - kit.w / 2);
          }
          const cur = there ? now : null;
          before[i] = cur && { ...cur, d: b ? Math.hypot(cur.at[0] - b.at[0], cur.at[1] - b.at[1], cur.at[2] - b.at[2]) / u : 0 };
          if (cur && b) {
            const d = before[i].d;
            if (d > 0.02 || Math.abs(cur.w - b.w) > 0.02 || Math.abs(cur.h - b.h) > 0.02 || cur.ax[0] !== b.ax[0] || cur.az[2] !== b.az[2]) moved = true;
            if (!solid(m) || q < 3) continue;
            // a jump: much farther than in the frame before
            if (d > 9 && d > 3 * b.d + 5) note(m, i, 'jumps', t, d);
            const turn = Math.acos(Math.min(1, cur.ax[0] * b.ax[0] + cur.ax[1] * b.ax[1] + cur.ax[2] * b.ax[2]));
            const tilt = Math.acos(Math.min(1, cur.az[0] * b.az[0] + cur.az[1] * b.az[1] + cur.az[2] * b.az[2]));
            if (Math.max(turn, tilt) > 0.7 && !(square.get(m) && turn < 0.01 && Math.abs(tilt - Math.PI / 2) < 0.15)) note(m, i, 'turns', t, Math.max(turn, tilt));
            if (Math.abs(cur.w - b.w) > 14 || Math.abs(cur.h - b.h) > 14) note(m, i, 'grows', t, Math.max(Math.abs(cur.w - b.w), Math.abs(cur.h - b.h)));
            if (cur.size / b.size > 1.5 || b.size / cur.size > 1.5) note(m, i, 'swells', t, cur.size / b.size);
          } else if (solid(m) && q > 3 && (cur ? cur.at[2] > 3 * u && cur.size > 0.3 * u : b && b.at[2] > 3 * u && b.size > 0.3 * u)) {
            note(m, i, cur ? 'appears' : 'vanishes', t, (cur ?? b).at[2] / u);
          }
        }
      }
      if (moved) {
        if (still > longest) [longest, since] = [still, t];
        still = 0;
      } else still += 1 / 60; // (the visitor's seconds)
    }
    if (still > longest) [longest, since] = [still, seconds];

    // the switch in the bar: every place, size and tint of every copy, as one string of numbers
    const all = () => {
      kit.root.updateMatrixWorld(true);
      return parts.flatMap((m) => (inSight(m) ? [m.matrixWorld.elements, ...['iX', 'iY', 'iZ', 'iTint', 'iExt'].map((n) => m.geometry.attributes[n]?.array ?? [])].map((a) => Array.from(a, (v) => Math.round(v * 50)).join()) : [''])).join('|');
    };
    const turn = [];
    if (!bench.frame.calm) {
      bench.frame.calm = true;
      for (let i = 0; i < 3; i++) bench.step(1 / 60);
      const settled = all();
      for (let i = 0; i < 90; i++) bench.step(1 / 60);
      if (all() !== settled) turn.push('still moves after motion is switched off');
      bench.frame.calm = false;
      let moves = false;
      for (let i = 0; i < 60 * 25 && !moves; i++) {
        bench.step(1 / 60);
        moves = i % 30 === 29 && all() !== settled;
      }
      if (!moves) turn.push('does not go on when motion is switched on again');
    }
    return {
      turn,
      built: bench.built.toFixed(0),
      parts: parts.length,
      copies: parts.reduce((a, m) => a + m.max, 0),
      found: [...found.values()].map((f) => ({ ...f, copies: f.copies.size })),
      longest: longest.toFixed(1),
      since,
      top: Math.round(top),
      wide: Math.round(wide),
      bad,
      cost: (cost / steps).toFixed(3),
      slowest: slowest.toFixed(1),
    };
  }, [seconds, WIDE]);
  if (r.error) {
    console.log(`${name}: ${r.error.slice(0, 300)}`);
    continue;
  }
  console.log(`${name.padEnd(26)} ${r.parts} parts, ${r.copies} copies; longest rest ${r.longest} s (to ${r.since} s); reaches ${r.top} px out${r.wide > 0 ? `, ${r.wide} px past the slot's side` : ''}; built in ${r.built} ms, ${r.cost} ms a step, ${r.slowest} at the most${r.bad ? `; ${r.bad} places are not numbers` : ''}`);
  for (const t of r.turn) console.log(`    ${t}`);
  for (const f of r.found) console.log(`    ${f.what.padEnd(8)} ${f.part}: ${f.n} times, ${f.copies} of them, most ${f.most.toFixed(1)}, at ${f.times.join(' ')} s`);
}
await browser.close();
process.exit(0);
