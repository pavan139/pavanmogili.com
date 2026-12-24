/**
 * Does an instrument look alive? Somebody who flicks past sees it for half a second, and in that
 * time has to see it at work. This runs one instrument after another by the visitor's clock, draws
 * it every fifth of a second, and compares each picture with the one before:
 *
 *   node bench/alive.mjs [name ...] [--small] [--seconds 40] [--least 1]
 *
 * For each: how much of the picture changes in a fifth of a second (the median), for which share of
 * the time that is less than `least` percent, the longest such stretch, and where on the
 * instrument's own clock the longest ones are.
 */
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer } from './shoot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, d) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const names = args.filter((a, i) => !a.startsWith('--') && !['seconds', 'least', 'port'].includes((args[i - 1] ?? '').slice(2)));
// (the sign and the lift are not machines at work, and these three are laid out by the page)
const ELSEWHERE = ['offer', 'lift', 'path', 'portrait', 'end'];
const list = names.length ? names : readdirSync(new URL('../src/wall/rigs/', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3)).filter((n) => !ELSEWHERE.includes(n));
const seconds = Number(opt('seconds', 40));
const least = Number(opt('least', 1));
const small = has('small');
const EVERY = 0.2;

const base = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
for (const name of list) {
  const page = await browser.newPage({ viewport: { width: 400, height: 300 } });
  page.setDefaultTimeout(120_000);
  page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 800)));
  await page.goto(`${base}?rig=${name}&w=${small ? 390 : 800}&h=${small ? 460 : 620}&dpr=0.5&q=low${small ? '&small=1' : ''}`);
  await page.waitForFunction(() => window.bench);
  const r = await page.evaluate(async ([seconds, EVERY]) => {
    const { bench } = window;
    if (bench.error) return { error: bench.error };
    const { kit, pace } = bench;
    const { gl, canvas } = bench.stage.gl;
    const across = (units, all) => Math.min(all, Math.round(units * kit.scale * 0.5));
    const [w, h] = [across(kit.w, canvas.width), across(kit.h, canvas.height)];
    let [was, now] = [new Uint8Array(w * h * 4), new Uint8Array(w * h * 4)];
    const look = (into) => {
      bench.draw();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels((canvas.width - w) >> 1, (canvas.height - h) >> 1, w, h, gl.RGBA, gl.UNSIGNED_BYTE, into);
    };
    while (bench.frame.t < bench.begin) bench.step(1 / 30);
    look(was);
    const share = [];
    const at = [];
    for (let t = 0; t < seconds; t += EVERY) {
      at.push(bench.frame.t);
      for (let i = 0; i < 60 * EVERY; i++) bench.step(pace / 60);
      look(now);
      let n = 0;
      for (let i = 0; i < now.length; i += 4) if (Math.abs(now[i] - was[i]) + Math.abs(now[i + 1] - was[i + 1]) + Math.abs(now[i + 2] - was[i + 2]) > 36) n++;
      share.push((n / (w * h)) * 100);
      [was, now] = [now, was];
      if (share.length % 25 === 0) await new Promise((next) => setTimeout(next));
    }
    return { share, at, pace, built: bench.built };
  }, [seconds, EVERY]);
  await page.close();
  if (r.error) {
    console.log(`${name}: ${r.error.slice(0, 300)}`);
    continue;
  }
  const sorted = [...r.share].sort((a, b) => a - b);
  const at = (k) => sorted[Math.floor(k * (sorted.length - 1))].toFixed(1);
  // the stretches in which hardly anything is seen to move
  const rests = [];
  let from = -1;
  [...r.share, 100].forEach((v, i) => {
    if (v < least && from < 0) from = i;
    if (v < least || from < 0) return;
    rests.push([from, i]);
    from = -1;
  });
  rests.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  const still = rests.reduce((sum, [a, b]) => sum + b - a, 0) / r.share.length;
  console.log(
    `${name.padEnd(24)} pace ${r.pace}; changes ${at(0.5).padStart(4)} % (a tenth of the time under ${at(0.1)} %); still ${(still * 100).toFixed(0).padStart(3)} % of the time, ${((rests[0]?.[1] - rests[0]?.[0] || 0) * EVERY).toFixed(1)} s at the most` +
      (rests.length ? `; by its clock ${rests.slice(0, 5).map(([a, b]) => `${r.at[a].toFixed(1)}-${(r.at[b] ?? r.at.at(-1)).toFixed(1)}`).join(', ')}` : ''),
  );
}
await browser.close();
process.exit(0);
