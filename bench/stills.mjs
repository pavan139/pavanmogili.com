/**
 * Takes the still picture of every instrument, for browsers that draw no 3D:
 *
 *   node bench/stills.mjs [name ...]        all of them, or only these; writes public/stills/
 *
 * Run it after changing an instrument. Each one is shown as it is with less motion, which is a
 * settled state that explains itself. The larger ones have a second layout for phones, and so a
 * second picture.
 *
 * The pictures are cut out, so that they stand on a light wall and on a dark one. An instrument
 * is drawn on two walls of different colors, and each wall is drawn bare: where the two pictures
 * differ by as much as the bare walls do, the wall shows through, and where they are the same,
 * it does not. In between lie the shadows. That gives each pixel its opacity and its own color.
 * (Steel mirrors the wall, but it is not clear: whatever has a color of its own is solid, and
 * mirrors the first of the two walls.)
 *
 * The page's first instrument also gets a small picture, which stands in its place while the 3D is
 * on its way (.sketch in page.css).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer } from './shoot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
/** room round the slot for shadows, as a share of its size (.still in page.css has the same) */
const BLEED = 0.1;
const WALLS = ['1b1c1f', 'dfe1e3'];
/** width of the small picture, and how good it is */
const SMALL = [780, 0.42];
const QUALITY = 0.62;
/** the largest a file may get, in KB (tests/budgets.json allows a little more): beyond it, it is
    encoded again with less */
const LARGEST = 190;
const OUT = 'public/stills';

const base = await startServer();
const html = await fetch(new URL('/', base)).then((r) => r.text());
// (the page says which pictures it wants, and in which size: slot() in src/page/render.ts)
const sketches = [...html.matchAll(/data-sketch="\.\/stills\/([\w-]+)-small\.webp"/g)].map((m) => m[1]);
const all = [...html.matchAll(/\.\/stills\/(([\w-]+?)(-phone)?)\.webp" width="(\d+)" height="(\d+)"/g)].map(([, file, name, phone, w, h]) => ({ file, name, phone: !!phone, w: Number(w), h: Number(h) }));
const only = process.argv.slice(2);
const list = only.length ? all.filter((r) => only.includes(r.name)) : all;
if (!list.length) throw new Error(`nothing to draw; there are ${[...new Set(all.map((r) => r.name))].join(', ')}`);
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 800)));
let bytes = 0;
for (const { file, name, phone, w, h } of list) {
  const W = Math.round(w * (1 + 2 * BLEED));
  const H = Math.round(h * (1 + 2 * BLEED));
  const shots = [];
  for (const wall of WALLS) {
    await page.setViewportSize({ width: W, height: H });
    await page.goto(`${base}?rig=${name}&w=${W}&h=${H}&width=${w}&height=${h}&dpr=${phone ? 2 : w > 900 ? 1.25 : 1.5}&q=high&calm=1&wall=${wall}${phone ? '&small=1' : ''}`);
    await page.waitForFunction(() => window.bench, null, { timeout: 120_000 });
    shots.push(
      await page.evaluate(() => {
        if (window.bench.error) throw new Error(window.bench.error);
        const canvas = document.querySelector('canvas');
        window.bench.at(0.5);
        const picture = canvas.toDataURL('image/png');
        window.bench.bare();
        return [picture, canvas.toDataURL('image/png')];
      }),
    );
  }
  const files = await page.evaluate(
    async ([[[a, wallA], [b, wallB]], sizes, largest]) => {
      const pixels = async (url) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = new OffscreenCanvas(img.width, img.height);
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, img.width, img.height);
      };
      const [p, q, wp, wq] = [await pixels(a), await pixels(b), await pixels(wallA), await pixels(wallB)];
      const out = new ImageData(p.width, p.height);
      // (a shadow that is longer than the picture fades out before the edge)
      const rim = 0.045 * Math.min(p.width, p.height);
      for (let i = 0; i < p.data.length; i += 4) {
        const x = (i / 4) % p.width;
        const y = Math.floor(i / 4 / p.width);
        const edge = Math.min(1, x / rim, y / rim, (p.width - 1 - x) / rim, (p.height - 1 - y) / rim);
        // how much of the wall comes through, over the three channels
        let through = 0;
        for (let c = i; c < i + 3; c++) through += (p.data[c] - q.data[c]) / (wp.data[c] - wq.data[c]) / 3;
        // (in steps of three, and solid when nearly so: the file is a third smaller for it)
        let alpha = (Math.round((1 - through) * edge * 85) * 3) / 255;
        alpha = alpha > 0.98 ? 1 : alpha < 0.02 ? 0 : alpha;
        if (edge === 1 && alpha > 0.3 && Math.max(p.data[i], p.data[i + 1], p.data[i + 2]) - (1 - alpha) * wp.data[i + 1] > 8) alpha = 1;
        for (let c = i; c < i + 3; c++) out.data[c] = alpha ? Math.min(255, Math.max(0, (p.data[c] - (1 - alpha) * wp.data[c]) / alpha)) : 0;
        out.data[i + 3] = Math.round(alpha * 255);
      }
      const c = new OffscreenCanvas(p.width, p.height);
      c.getContext('2d').putImageData(out, 0, 0);
      const files = [];
      for (const [width, quality] of sizes) {
        const d = new OffscreenCanvas(width || c.width, Math.round((c.height * (width || c.width)) / c.width));
        const g = d.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(c, 0, 0, d.width, d.height);
        let blob = await d.convertToBlob({ type: 'image/webp', quality });
        for (let q = quality - 0.04; blob.size > largest * 1024 && q > 0.3; q -= 0.04) blob = await d.convertToBlob({ type: 'image/webp', quality: q });
        let s = '';
        for (const x of new Uint8Array(await blob.arrayBuffer())) s += String.fromCharCode(x);
        files.push(btoa(s));
      }
      return files;
    },
    [shots, [[0, QUALITY], ...(sketches.includes(file) ? [SMALL] : [])], LARGEST],
  );
  files.forEach((f, i) => {
    const data = Buffer.from(f, 'base64');
    const as = i ? `${file}-small` : file;
    bytes += data.length;
    writeFileSync(`${OUT}/${as}.webp`, data);
    console.log(`${as.padEnd(26)} ${String(Math.round(data.length / 1024)).padStart(4)} KB`);
  });
}
console.log(`${list.length} pictures, ${Math.round(bytes / 1024)} KB`);
await browser.close();
process.exit(0);
