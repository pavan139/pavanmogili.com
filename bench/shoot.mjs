/**
 * Pictures of a rig from the bench, without a GPU:
 *
 *   node bench/shoot.mjs <out> "rig=model&w=1200&h=760" [--t 1,2.5,4] [--dpr 1] [--port 5174]
 *
 * Writes <out>-t1.png and so on. Starts the dev server if nothing answers on the port.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(`--${n}`) ? args[args.indexOf(`--${n}`) + 1] : d);

/** The address of the bench, on a dev server that is started if none answers on the port. */
export async function startServer(port = opt('port', '5174')) {
  const base = `http://127.0.0.1:${port}/bench/`;
  const up = () => fetch(base).then((r) => r.ok, () => false);
  if (await up()) return base;
  const root = fileURLToPath(new URL('..', import.meta.url));
  const server = spawn('npx', ['vite', '--configLoader', 'runner', '--port', port, '--strictPort'], { cwd: root, stdio: 'ignore', detached: true, env: { ...process.env, HMR: 'off' } });
  server.unref();
  for (let i = 0; i < 80 && !(await up()); i++) await new Promise((r) => setTimeout(r, 250));
  return base;
}

/** Everything below runs only when this file is started itself (stills.mjs borrows the server). */
if (process.argv[1] === fileURLToPath(import.meta.url)) await shoot();

async function shoot() {
  const [out, query = ''] = args;
  const base = await startServer();
  const p = new URLSearchParams(query);
  const w = Number(p.get('w') ?? 1200);
  const h = Number(p.get('h') ?? 760);
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: Number(opt('dpr', 1)) });
  // (on a busy machine a picture can take minutes)
  page.setDefaultTimeout(240_000);
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type()) && !/swiftshader|GPU stall|software WebGL|GL Driver/i.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 1500));
  });
  page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 1500)));
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.bench, null, { timeout: 120_000 });
  const error = await page.evaluate(() => window.bench.error);
  if (error) {
    console.log(error);
    await browser.close();
    process.exit(1);
  }
  for (const t of String(opt('t', '1')).split(',')) {
    const t0 = Date.now();
    const info = await page.evaluate((v) => window.bench.at(v), Number(t));
    await page.screenshot({ path: `${out}-t${t}.png` });
    console.log(`t=${t} calls=${info.calls} triangles=${info.triangles} labels=${info.labels.toFixed(2)} (${Date.now() - t0} ms)`);
  }
  await browser.close();
}
