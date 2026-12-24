/**
 * Draws the picture shown when someone shares a link to the site (public/og.jpg, 1200 x 630):
 *
 *   node bench/og.mjs [out] [--ahead 13] [--day]
 *
 * It is the first screen of the page in 3D, cut down to what can still be read at the size of a
 * link preview: the name, the role and the instrument.
 */
import { createRequire } from 'node:module';
import { startServer } from './shoot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);
const out = args[0]?.startsWith('--') || !args[0] ? 'public/og.jpg' : args[0];

const css = `
  :root { --bar-h: 0px; --m: 56px; }
  .bar, .sections, .job, .hero-copy, .panel, .machine figcaption { display: none !important; }
  .hero { grid-template-columns: 372px minmax(0, 1fr) !important; gap: 0 44px !important; box-sizing: border-box; min-height: 0 !important; height: 630px; padding: 34px 40px 26px 56px !important; }
  .hero-head { padding: 14px 0 0 !important; }
  .name { font-size: 126px !important; }
  .role { margin-top: 26px !important; font-size: 34px !important; }
  .machine { padding: 0 !important; }
`;

const base = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 800)));
await page.goto(new URL('/?wall=high', base).href, { waitUntil: 'domcontentloaded' });
await page.addStyleTag({ content: css });
if (args.includes('--day')) await page.evaluate(() => document.querySelector('[data-lights]').click());
await page.waitForSelector('html.is-solid [data-rig="model"].is-built', { state: 'attached', timeout: 120_000 });
// the letters and the instrument stand at their full height at once, because a frame takes seconds here
await page.evaluate((s) => {
  const { wall } = window;
  wall.skip('model', s);
  for (const r of wall.raised) r.settle();
  for (const q of wall.slots) {
    q.rise.set(1);
    if (q.kit) q.kit.root.scale.z = q.kit.scale;
  }
}, Number(opt('ahead', 13)));
await page.waitForFunction((n) => window.wall.frames > n, (await page.evaluate(() => window.wall.frames)) + 3, { timeout: 300_000 });
await page.evaluate(() => window.wall.setPaused(true));
// (a PNG would be three times as large, and some apps leave out a picture of that size)
await page.screenshot(out.endsWith('.jpg') ? { path: out, type: 'jpeg', quality: 92 } : { path: out });
console.log(out, await page.evaluate(() => `${document.documentElement.scrollWidth}px wide`));
await browser.close();
process.exit(0);
