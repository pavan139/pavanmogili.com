/**
 * Listens to the instruments without a loudspeaker: runs them frame by frame, records what the
 * page would play, and measures it.
 *
 *   node bench/listen.mjs [name ...] [--seconds 40] [--out folder] [--small] [--port 5174]
 *
 * One line for each: how many contacts are heard in a second, on average and in the busiest one,
 * the longest silence, the highest peak, and how loud it is (LUFS, as broadcasters measure it: speech
 * on a podcast is at -16, and this should stay far below that). With --out it writes the
 * recordings as WAV files, to be listened to with headphones.
 */
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer } from './shoot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, d) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const values = ['seconds', 'port', 'out'];
const names = args.filter((a, i) => !a.startsWith('--') && !values.includes((args[i - 1] ?? '').slice(2)));
const list = names.length ? names : readdirSync(new URL('../src/wall/rigs/', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
const seconds = Number(opt('seconds', 40));
const out = opt('out', '');
if (out) mkdirSync(out, { recursive: true });
const RATE = 48_000;

const base = await startServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
page.on('pageerror', (e) => console.log('[pageerror]', String(e.stack ?? e).slice(0, 800)));

for (const name of list) {
  const small = has('small');
  await page.goto(`${base}?rig=${name}&w=${small ? 390 : 1440}&h=800&dpr=0.2&q=low${small ? '&small=1' : ''}`);
  await page.waitForFunction(() => window.bench, null, { timeout: 120_000 });
  const r = await page.evaluate(async ([seconds, RATE, W]) => {
    const { bench } = window;
    if (bench.error) return { error: bench.error };
    const { Sound } = await import('/src/wall/sound.ts');
    const { Voice } = await import('/src/wall/voice.ts');
    const { kit } = bench;
    const marks = [];
    const strike = Voice.prototype.strike;
    Voice.prototype.strike = function (h, x, y, loud, at) {
      marks.push([at, h.kind, h.force * loud]);
      return strike.call(this, h, x, y, loud, at);
    };
    const ctx = new OfflineAudioContext(2, (seconds + 0.5) * RATE, RATE);
    const t0 = performance.now();
    const sound = new Sound(ctx);
    const made = performance.now() - t0;
    const [w, h] = [kit.w * kit.scale, kit.h * kit.scale];
    const near = [{ kit, x: kit.root.position.x - w / 2, y: -kit.root.position.y - h / 2, w, h }];
    let cost = 0;
    for (let q = 0; q < seconds * 60; q++) {
      bench.step(1 / 60);
      kit.root.updateMatrixWorld(true);
      const t1 = performance.now();
      sound.listen(1 / 60, near, { top: 0, width: W, height: 800, pointer: null }, q / 60);
      cost += performance.now() - t1;
    }
    const b = await ctx.startRendering();
    // two channels, 16 bits
    const pcm = new Int16Array(b.length * 2);
    const [L, R] = [b.getChannelData(0), b.getChannelData(1)];
    for (let i = 0; i < b.length; i++) {
      pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767;
      pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767;
    }
    // loudness after ITU-R BS.1770: two filters, blocks of 400 ms, and the silent ones left out
    const k = new OfflineAudioContext(2, b.length, RATE);
    const src = k.createBufferSource();
    src.buffer = b;
    const shelf = k.createBiquadFilter();
    Object.assign(shelf, { type: 'highshelf' });
    shelf.frequency.value = 1500;
    shelf.gain.value = 4;
    const pass = k.createBiquadFilter();
    Object.assign(pass, { type: 'highpass' });
    pass.frequency.value = 38;
    pass.Q.value = -6;
    src.connect(shelf).connect(pass).connect(k.destination);
    src.start();
    const f = await k.startRendering();
    const blocks = [];
    for (let i = 0; i + 0.4 * RATE <= f.length; i += 0.1 * RATE) {
      let sum = 0;
      for (const c of [0, 1]) {
        const d = f.getChannelData(c);
        for (let j = i; j < i + 0.4 * RATE; j++) sum += d[j] * d[j];
      }
      blocks.push(sum / (0.4 * RATE));
    }
    const lufs = (v) => -0.691 + 10 * Math.log10(v || 1e-12);
    const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
    const heard = blocks.filter((v) => lufs(v) > -70);
    const gated = heard.filter((v) => lufs(v) > lufs(mean(heard)) - 10);
    let peak = 0;
    for (const v of pcm) peak = Math.max(peak, Math.abs(v) / 32767);
    const bytes = new Uint8Array(pcm.buffer);
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return { marks, made, cost: cost / (seconds * 60), peak: 20 * Math.log10(peak || 1e-9), loud: lufs(mean(gated)), top: lufs(Math.max(...blocks)), pcm: btoa(s) };
  }, [seconds, RATE, small ? 390 : 1440]);
  if (r.error) {
    console.log(`${name}: ${r.error.slice(0, 300)}`);
    continue;
  }
  const at = r.marks.map((m) => m[0]).sort((a, b) => a - b);
  const kinds = {};
  for (const m of r.marks) kinds[m[1]] = (kinds[m[1]] ?? 0) + 1;
  let most = 0;
  let gap = 0;
  for (let i = 0, j = 0; i < at.length; i++) {
    while (at[i] - at[j] > 1) j++;
    most = Math.max(most, i - j + 1);
    gap = Math.max(gap, at[i] - (at[i - 1] ?? 0));
  }
  if (at.length) gap = Math.max(gap, seconds - at.at(-1));
  else gap = seconds;
  console.log(
    `${name.padEnd(26)} ${(at.length / seconds).toFixed(1).padStart(5)} a second, ${String(most).padStart(2)} at the most, silent for ${gap.toFixed(1).padStart(4)} s; peak ${r.peak.toFixed(1).padStart(6)} dB, ${r.loud.toFixed(1).padStart(6)} LUFS (${r.top.toFixed(1)} at its loudest); ${Object.entries(kinds).map((k) => k.join(' ')).join(', ') || 'nothing'}; ${r.cost.toFixed(2)} ms a frame, made in ${r.made.toFixed(0)} ms`,
  );
  if (!out) continue;
  const pcm = Buffer.from(r.pcm, 'base64');
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + pcm.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${out}/${name}.wav`, Buffer.concat([head, pcm]));
}
await browser.close();
process.exit(0);
