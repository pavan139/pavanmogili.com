/**
 * Listens to the instruments without a loudspeaker: runs them frame by frame, records what the
 * page would play, and measures it.
 *
 *   node bench/listen.mjs [name ...] [--seconds 40] [--out folder] [--small] [--hz 60] [--port 5174]
 *
 * For each: how many contacts are heard in a second, on average and in the busiest one (the teeth
 * of wheels apart), the longest silence, the highest peak, and how loud it is (LUFS, as
 * broadcasters measure it: speech on a podcast is at -16; here it should be -52 to -44). And below
 * that what the parts were heard as, with the voice first that was heard most: if that is not what
 * one sees, the row of the instrument in src/wall/foley.ts has to be changed. With --out it writes
 * what was heard as WAV files, to be listened to with headphones.
 */
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { startServer } from './shoot.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const args = process.argv.slice(2);
const has = (n) => args.includes(`--${n}`);
const opt = (n, d) => (has(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const values = ['seconds', 'port', 'out', 'hz'];
const names = args.filter((a, i) => !a.startsWith('--') && !values.includes((args[i - 1] ?? '').slice(2)));
// (the lift needs a page to run along)
const list = names.length ? names : readdirSync(new URL('../src/wall/rigs/', import.meta.url)).filter((f) => f.endsWith('.ts') && f !== 'lift.ts').map((f) => f.slice(0, -3));
const seconds = Number(opt('seconds', 40));
const hz = Number(opt('hz', 60));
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
  const r = await page.evaluate(async ([name, seconds, hz, RATE, W]) => {
    const { bench } = window;
    if (bench.error) return { error: bench.error };
    const { Sound } = await import('/src/wall/sound.ts');
    const { Voice } = await import('/src/wall/voice.ts');
    const { kit, frame } = bench;
    const marks = [];
    const strike = Voice.prototype.strike;
    Voice.prototype.strike = function (c, x, loud, ...rest) {
      marks.push([rest[1], c.thing === 'tooth' ? 'tooth' : 'one', `${c.thing} on ${c.bed}`, 20 * Math.log10(loud)]);
      return strike.call(this, c, x, loud, ...rest);
    };
    /** Somebody is there: the sign is answered, and the page is scrolled past the career path. */
    const visit = (t) => {
      if (name === 'offer' && Math.abs(t - 3.5) < 0.4 / hz) document.querySelector('button').click();
      if (name !== 'path') return;
      const stops = [0.05, 0.02, 0.07, 0.11, 0.14, 0.18, 0.12, 0.08];
      const [from, to] = [stops[Math.floor(t / 4) % 8], stops[(Math.floor(t / 4) + 1) % 8]];
      const q = Math.min(1, (t % 4) / 0.8);
      frame.seen = from + (to - from) * q * q * (3 - 2 * q);
    };
    const file = await (await fetch('/src/generated/recordings.bin')).arrayBuffer();
    const ctx = new OfflineAudioContext(2, (seconds + 0.5) * RATE, RATE);
    const t0 = performance.now();
    const sound = new Sound(ctx, file);
    sound.turn(true, 0);
    const made = performance.now() - t0;
    const [w, h] = [kit.w * kit.scale, kit.h * kit.scale];
    const near = [{ name, kit, x: kit.root.position.x - w / 2, y: -kit.root.position.y - h / 2, w, h }];
    let cost = 0;
    let most = 0;
    for (let q = 0; q < seconds * hz; q++) {
      visit(q / hz);
      bench.step(1 / hz);
      kit.root.updateMatrixWorld(true);
      const t1 = performance.now();
      sound.listen(1 / hz, near, { top: 0, width: W, height: 800, pointer: null }, q / hz);
      const ms = performance.now() - t1;
      cost += ms;
      most = Math.max(most, ms);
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
    return { marks, made, cost: cost / (seconds * hz), most, peak: 20 * Math.log10(peak || 1e-9), loud: lufs(mean(gated)), top: lufs(Math.max(...blocks)), pcm: btoa(s) };
  }, [name, seconds, hz, RATE, small ? 390 : 1440]);
  if (r.error) {
    console.log(`${name}: ${r.error.slice(0, 300)}`);
    continue;
  }
  const at = r.marks.filter((m) => m[1] === 'one').map((m) => m[0]).sort((a, b) => a - b);
  const count = (kind) => (r.marks.filter((m) => m[1] === kind).length / seconds).toFixed(1);
  let busiest = 0;
  let gap = 0;
  for (let i = 0, j = 0; i < at.length; i++) {
    while (at[i] - at[j] > 1) j++;
    busiest = Math.max(busiest, i - j + 1);
    gap = Math.max(gap, at[i] - (at[i - 1] ?? 0));
  }
  gap = at.length ? Math.max(gap, seconds - at.at(-1)) : seconds;
  console.log(
    `${name.padEnd(26)} ${count('one').padStart(4)} a second, ${busiest} at the most, silent for ${gap.toFixed(1).padStart(4)} s (and ${count('tooth')} teeth); peak ${r.peak.toFixed(1).padStart(6)} dB, ${r.loud.toFixed(1).padStart(6)} LUFS (${r.top.toFixed(1)} at its loudest); ${r.cost.toFixed(2)} ms a frame, ${r.most.toFixed(1)} at the most, made in ${r.made.toFixed(0)} ms`,
  );
  // what it was heard as: how often, and how loud on average
  const voices = {};
  for (const [, , what, db] of r.marks) (voices[what] ??= []).push(db);
  const energy = (l) => l.reduce((s, v) => s + 10 ** (v / 10), 0);
  for (const [what, l] of Object.entries(voices).sort((a, b) => energy(b[1]) - energy(a[1])))
    console.log(`    ${what.padEnd(30)} ${String(l.length).padStart(4)} times, ${(10 * Math.log10(energy(l) / l.length)).toFixed(0).padStart(3)} dB`);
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
