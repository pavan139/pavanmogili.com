/**
 * Pictures of the page itself, without a GPU:
 *
 *   node bench/page.mjs <out> [--w 1440] [--h 900] [--dpr 1] [--q low|mid|high|off] [--port 5174]
 *                             [--day] [--calm] [--phone]
 *                             [--scroll 0,900]                 one picture per position
 *                             [--rig plandesk] [--ahead 6]     one instrument in its place, 6 s on
 *
 * With --rig the page is scrolled until the instrument stands in the middle, and the picture is
 * cut to it (add --window for the whole window). Needs the dev server (npm run dev, or
 * bench/shoot.mjs, which starts one).
 */
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, d) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const [out] = args;
const phone = has('phone');
const w = Number(opt('w', phone ? 390 : 1440));
const h = Number(opt('h', phone ? 844 : 900));
const q = opt('q', 'mid');

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const context = await browser.newContext({
  viewport: { width: w, height: h },
  deviceScaleFactor: Number(opt('dpr', phone ? 2 : 1)),
  reducedMotion: has('calm') ? 'reduce' : 'no-preference',
  hasTouch: phone,
  isMobile: phone,
});
const page = await context.newPage();
// (on a busy machine a picture can take minutes)
page.setDefaultTimeout(240_000);
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type()) && !/swiftshader|GPU stall|software WebGL|GL Driver|preload|KHR_parallel/i.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 900));
});
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 1200)));
await page.goto(`http://127.0.0.1:${opt('port', '5174')}/?wall=${q}`);
await page.waitForSelector(q === 'off' ? 'html.is-flat' : 'html.is-solid', { timeout: 120_000 });
if (has('day')) await page.evaluate(() => document.querySelector('[data-lights]').click());

const rig = opt('rig', null);
if (rig) {
  const slot = page.locator(`[data-rig="${rig}"]`);
  await slot.evaluate((el) => {
    const r = el.getBoundingClientRect();
    window.scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: 'instant' });
  });
  await page.waitForSelector(`[data-rig="${rig}"].is-built`, { timeout: 120_000 });
  await page.evaluate(([name, s]) => window.wall.skip(name, s), [rig, Number(opt('ahead', 0))]);
  // until a few frames have been drawn after it rose from the page
  await page.waitForTimeout(Number(opt('wait', 5000)));
  const box = await slot.boundingBox();
  const m = 40;
  const x = Math.max(0, box.x - m);
  const y = Math.max(0, box.y - m);
  const clip = { x, y, width: Math.min(w - x, box.width + m * 2), height: Math.min(h - y, box.height + m * 2) };
  // (a frame takes a second or more here, and the camera would wait for a gap between them)
  await page.evaluate(() => window.wall?.setPaused(true));
  await page.screenshot({ path: `${out}.png`, ...(has('window') ? {} : { clip }) });
} else {
  for (const y of String(opt('scroll', '0')).split(',')) {
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: 'instant' }), Number(y));
    await page.waitForTimeout(Number(opt('wait', 4000)));
    await page.evaluate(() => window.wall?.setPaused(true));
    await page.screenshot({ path: `${out}-${y}.png`, fullPage: has('full') });
    await page.evaluate(() => window.wall?.setPaused(false));
  }
}
console.log(await page.evaluate(() => ({ height: document.documentElement.scrollHeight, state: document.documentElement.className, built: [...document.querySelectorAll('.is-built')].map((e) => e.dataset.rig) })));
await browser.close();
