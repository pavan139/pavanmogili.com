/**
 * Shared harness for the browser tests: one Chrome, one Pages-like server, pages that record
 * every problem (console errors and warnings, page errors, failed requests, third-party
 * requests, CSP violations), and a tiny PNG decoder for pixel checks.
 *
 * Chrome: CHROME_PATH or /usr/bin/google-chrome, with WebGL drawn in software (SwiftShader).
 * The page would show such a browser its still pictures, so tests that want the 3D ask for it
 * with ?wall=low. Judge the pictures, never the frame rate, on a machine without graphics
 * hardware.
 */
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright-core';
import { serve } from '../serve.mjs';

export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome';
export const GL_ARGS = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'];
export const OUT = process.env.CHECK_OUT || 'tests/.out';
/** How long drawing something in 3D may take in software on a shared machine with two cores. */
export const SLOW = Number(process.env.SLOW_MS || 120000);

/** Driver chatter under SwiftShader that says nothing about the site. */
const NOISE = /GPU stall due to ReadPixels|GL Driver Message|KHR_parallel_shader_compile|Automatic fallback to software WebGL|swiftshader|WebGL: CONTEXT_LOST_WEBGL|loseContext/i;

export async function startHarness({ root = 'dist', mode = 'pages' } = {}) {
  const server = await serve({ root, port: Number(process.env.CHECK_PORT || 0), mode });
  const browser = await chromium.launch({ executablePath: CHROME, args: GL_ARGS });
  return {
    server,
    browser,
    base: server.url,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}

/**
 * A page with every problem recorded in `problems`. Options: viewport, mobile (touch,
 * isMobile, DPR 3 unless dpr given), js, reducedMotion, forcedColors, init (scripts run before
 * any page script), dpr, type (the default size of the browser's text in px, 16 unless given).
 */
export async function openPage(h, { viewport = { width: 1440, height: 900 }, mobile = false, js = true, reducedMotion = 'no-preference', forcedColors = 'none', init = [], dpr, type } = {}) {
  const ctx = await h.browser.newContext({
    viewport,
    deviceScaleFactor: dpr ?? (mobile ? 3 : 1),
    isMobile: mobile,
    hasTouch: mobile,
    javaScriptEnabled: js,
    reducedMotion,
    forcedColors,
  });
  const origin = new URL(h.base).origin;
  const problems = [];
  await ctx.addInitScript(() => {
    window.__csp = [];
    addEventListener('securitypolicyviolation', (e) => window.__csp.push(`${e.violatedDirective} blocked ${e.blockedURI || 'inline'}`));
  });
  for (const fn of init) await ctx.addInitScript(fn);
  // 3D pages drawn in software on a loaded machine: actions get 60 s, navigations 120 s
  ctx.setDefaultTimeout(60000);
  ctx.setDefaultNavigationTimeout(120000);
  const page = await ctx.newPage();
  if (type) await (await ctx.newCDPSession(page)).send('Page.setFontSizes', { fontSizes: { standard: type, fixed: Math.round(type * 0.8) } });
  page.on('console', (m) => {
    const type = m.type();
    if ((type === 'error' || type === 'warning') && !NOISE.test(m.text())) problems.push(`console ${type}: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('requestfailed', (r) => {
    const why = r.failure()?.errorText ?? '';
    // (with JavaScript off a browser refuses to fetch scripts, the ones the page announces too)
    if (!/ERR_ABORTED/.test(why) && (js || why !== 'csp')) problems.push(`request failed: ${r.url()} (${why})`);
  });
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !/^(data|blob|about):/.test(u)) problems.push(`third-party request: ${u}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) problems.push(`HTTP ${r.status()}: ${r.url()}`);
  });
  return {
    page,
    ctx,
    problems,
    /** CSP violations seen by the page, added to problems; call before closing. */
    async collect() {
      if (js) {
        const csp = await page.evaluate(() => window.__csp ?? []).catch(() => []);
        for (const v of csp) problems.push(`CSP violation: ${v}`);
      }
      return problems;
    },
    close: () => ctx.close(),
  };
}

// -----------------------------------------------------------------------------------------
// The page drawn in 3D. With ?wall=low in the address it hangs its wall on window.wall
// -----------------------------------------------------------------------------------------

/** Opens the page in 3D and waits for the first picture. Works on a Page or a Frame. */
export const drawn = (page) => page.waitForSelector('html.is-solid', { state: 'attached', timeout: SLOW });

/** Waits until this many more frames have been drawn. (It draws none while nothing moves.) */
export async function frames(page, n = 2) {
  const to = await page.evaluate((more) => {
    const { wall } = window;
    if (wall.wanted !== undefined) wall.wanted = more;
    wall.wake();
    return wall.frames + more;
  }, n);
  await page.waitForFunction((last) => (window.wall.wanted === undefined ? window.wall.frames >= last : !window.wall.wanted) || (window.wall.wake(), false), to, { timeout: SLOW, polling: 60 });
}

/** Does something while the wall goes on without drawing: a frame takes half a second in software. */
export async function undrawn(page, fn) {
  await page.evaluate(() => {
    const { wall } = window;
    (wall.were ??= []).push(wall.draw);
    wall.draw = () => {};
  });
  try {
    return await fn();
  } finally {
    await page.evaluate(() => (window.wall.draw = window.wall.were.pop()));
  }
}

/** Lets the wall do its work this many times, whether it draws anything or not. */
export const ticks = (page, n = 3) =>
  page.evaluate(async (left) => {
    window.wall.wake();
    while (left--) await new Promise(requestAnimationFrame);
  }, n);

/**
 * Everything stands out of the wall at once, a quarter of the pixels is drawn, and from here on
 * only the frames that a test asks for (see frames). The others are counted and left out, so that
 * the page runs as smoothly as it does for a visitor.
 */
export async function hurry(page) {
  await page.evaluate(() => {
    const { wall } = window;
    if (wall.wanted === undefined) {
      const { draw } = wall;
      wall.wanted = 0;
      wall.draw = function (...at) {
        if (!wall.wanted) return void wall.frames++;
        wall.wanted--;
        draw.apply(wall, at);
      };
    }
    for (const s of wall.slots) {
      s.rise.set(1);
      // (one that is built already is only scaled while it rises)
      if (s.kit) s.kit.root.scale.z = s.kit.scale;
    }
    for (const r of wall.raised) r.settle();
    wall.pace.scale = 0.5;
    // (half a pixel for each px of the page: a visitor's wall never goes down to that)
    wall.pace.ratio = () => 0.5;
    wall.stale = true;
  });
  await frames(page);
}

/** The names of the instruments on the page, in order. */
export const rigs = (page, sel = '[data-rig]') => page.evaluate((s) => [...document.querySelectorAll(s)].map((el) => el.dataset.rig), sel);

/**
 * Brings an instrument to the middle of the window, waits until it is built, and runs it ahead
 * by some seconds, because a second of it takes far longer than that to draw in software.
 */
export async function bring(page, name, ahead = 0) {
  const state = await undrawn(page, async () => {
    await page.evaluate((n) => {
      const r = document.querySelector(`[data-rig="${n}"]`).getBoundingClientRect();
      window.scrollTo({ top: scrollY + r.top + r.height / 2 - innerHeight / 2, behavior: 'instant' });
      window.wall.wake();
    }, name);
    await page.waitForFunction((n) => {
      const s = window.wall.slots.find((q) => q.name === n);
      return s && (s.state === 'ready' || s.state === 'failed');
    }, name, { timeout: SLOW, polling: 60 });
    return page.evaluate(([n, s]) => {
      const slot = window.wall.slots.find((q) => q.name === n);
      if (slot.state === 'ready') {
        // risen from the page, and at work
        slot.rise.set(1);
        slot.kit.root.scale.z = slot.kit.scale;
        window.wall.skip(n, s);
      }
      return slot.state;
    }, [name, ahead]);
  });
  await frames(page, 1);
  return state;
}

/** On paper: what of the page is missing, or too light to be read, and what should not be there. */
export const printed = (page) =>
  page.evaluate(() => {
    const wrong = [];
    const light = (color) => {
      const [r, g, b, a = 1] = color.match(/[\d.]+/g).map(Number);
      return a < 0.9 || r + g + b > 330;
    };
    for (const el of document.querySelectorAll('h1, h2, h3, h4, main p, main dt, main dd, main summary, .path span, .actions a, .profiles a, .ways a')) {
      const s = getComputedStyle(el);
      // (some of it belongs to the page in 3D, and some to a case that is closed)
      if (!el.getBoundingClientRect().width || !el.textContent.trim()) continue;
      if (light(s.color)) wrong.push(`${el.tagName} "${el.textContent.trim().slice(0, 40)}" is ${s.color}`);
    }
    for (const sel of ['h1', '.role', '.actions .key', '#work-title', '.ways a']) if (!document.querySelector(sel)?.getBoundingClientRect().width) wrong.push(`${sel} is missing`);
    for (const sel of ['.bar', '.wall', '.skip', '.ask-form', '.offer', '.says']) if (document.querySelector(sel).getBoundingClientRect().width) wrong.push(`${sel} is printed`);
    if (getComputedStyle(document.querySelector('.hero')).clipPath !== 'none') wrong.push('a piece of the first screen is cut out');
    const stills = [...document.querySelectorAll('.still')];
    const none = stills.filter((el) => !el.getBoundingClientRect().width).length;
    if (none) wrong.push(`${none} of ${stills.length} still pictures are missing`);
    return wrong;
  });

/** Where every solid part of an instrument is, in one string: the same one if nothing has moved. */
export const pose = (page, name) =>
  page.evaluate((n) => {
    const { kit } = window.wall.slots.find((q) => q.name === n);
    let hash = 0;
    const take = (list) => {
      for (const v of list) hash = (Math.imul(hash, 31) + Math.round(v * 1000)) | 0;
    };
    for (const s of kit.solids) {
      take([s.position.x, s.position.y, s.position.z, s.rotation.x, s.rotation.y, s.rotation.z, s.visible, s.shown]);
      for (const row of [s.x, s.y, s.z]) take(row);
    }
    return `${kit.solids.length} parts, ${hash}`;
  }, name);

// -----------------------------------------------------------------------------------------
// PNG decoding (8-bit RGB or RGBA, not interlaced: what Chrome writes)
// -----------------------------------------------------------------------------------------
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let o = 8;
  let width = 0;
  let height = 0;
  let type = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const name = buf.toString('ascii', o + 4, o + 8);
    const data = buf.subarray(o + 8, o + 8 + len);
    if (name === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[12] !== 0) throw new Error('only 8-bit, non-interlaced PNGs');
      type = data[9];
    } else if (name === 'IDAT') idat.push(data);
    else if (name === 'IEND') break;
    o += 12 + len;
  }
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0;
  if (!bpp) throw new Error(`PNG color type ${type} not supported`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = new Uint8Array(width * height * 4);
  const prev = new Uint8Array(stride);
  const line = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0;
      const b = prev[i];
      const c = i >= bpp ? prev[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = v & 255;
    }
    for (let x = 0; x < width; x++) {
      const d = (y * width + x) * 4;
      out[d] = line[x * bpp];
      out[d + 1] = line[x * bpp + 1];
      out[d + 2] = line[x * bpp + 2];
      out[d + 3] = bpp === 4 ? line[x * bpp + 3] : 255;
    }
    prev.set(line);
  }
  return { width, height, data: out };
}

/** Luminance spread and number of colors of an image: is anything actually drawn? */
export function imageStats(img) {
  let sum = 0;
  let sum2 = 0;
  const colors = new Set();
  const n = img.width * img.height;
  for (let i = 0; i < n; i++) {
    const r = img.data[i * 4];
    const g = img.data[i * 4 + 1];
    const b = img.data[i * 4 + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += l;
    sum2 += l * l;
    if (i % 7 === 0) colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
  }
  const mean = sum / n;
  return { mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)), colors: colors.size };
}

/** Fraction of pixels that differ by more than `tol` in any channel. */
export function diffFraction(a, b, tol = 8) {
  if (a.width !== b.width || a.height !== b.height) return 1;
  let diff = 0;
  const n = a.width * a.height;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (Math.abs(a.data[o] - b.data[o]) > tol || Math.abs(a.data[o + 1] - b.data[o + 1]) > tol || Math.abs(a.data[o + 2] - b.data[o + 2]) > tol) diff++;
  }
  return diff / n;
}
