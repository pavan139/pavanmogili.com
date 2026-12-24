/**
 * Every word fits, and every edge lines up. On the built site (dist/), from a small phone to a
 * large desktop. Run by `npm run check` (or `node --test tests/e2e/fit.test.mjs`).
 *
 * At each size:
 *
 *  - Nothing is cut off: no line of text is wider than its box, and the page never scrolls
 *    sideways.
 *  - No text lies on other text.
 *  - One margin. The bar's name, the headline, the section titles, the projects and the footer
 *    all begin on it, to the pixel.
 *  - Type is never small (14px at the least), and everything to tap is 44px high or more, or
 *    has its line to itself. The way to get in touch is always at the upper edge of the window.
 *
 * On a laptop the first window also holds the whole of the first instrument, down to the rail it
 * writes on, and has room for an explanation below that. On a phone it begins right under the name.
 *
 * The flat page is measured: the 3D is drawn behind the same text and changes no layout.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { openPage, startHarness } from './harness.mjs';

const SIZES = [
  { name: 'a small phone', width: 320, height: 568, mobile: true },
  { name: 'a narrow phone', width: 360, height: 680, mobile: true },
  { name: 'a phone', width: 390, height: 844, mobile: true },
  { name: 'a large phone', width: 430, height: 932, mobile: true },
  { name: 'a tablet', width: 768, height: 1024, mobile: true },
  { name: 'half a desktop', width: 900, height: 1000, mobile: false },
  { name: 'a tablet on its side', width: 1024, height: 768, mobile: true },
  { name: 'a large tablet on its side', width: 1180, height: 820, mobile: true },
  { name: 'a small laptop', width: 1280, height: 720, mobile: false },
  { name: 'a low window', width: 1366, height: 650, mobile: false },
  { name: 'an old monitor', width: 1280, height: 960, mobile: false },
  { name: 'a laptop', width: 1440, height: 900, mobile: false },
  { name: 'a desktop', width: 1920, height: 1080, mobile: false },
  { name: 'a large desktop', width: 2560, height: 1440, mobile: false },
];

let h;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.close();
});

/** Everything this file asserts on, measured in the page in one go. */
const measure = (page) =>
  page.evaluate(() => {
    // the still pictures reach past their slots on purpose, to leave room for shadows
    for (const el of document.querySelectorAll('.still')) el.hidden = true;
    for (const el of document.querySelectorAll('details')) el.open = true;
    const shown = (el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const skip = (el) => !!el.closest('.visually-hidden, .skip, noscript, script, style, option');
    const name = (el) => `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''} "${(el.textContent || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 40)}"`;

    // every line of text on the page, with the element that holds it
    const lines = [];
    const small = new Set();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!n.textContent.trim() || skip(el) || !shown(el)) continue;
      if (parseFloat(getComputedStyle(el).fontSize) < 14) small.add(name(el));
      const range = document.createRange();
      range.selectNodeContents(n);
      const fixed = !!el.closest('.bar, .sections');
      for (const r of range.getClientRects()) if (r.width > 1) lines.push({ el, fixed, left: r.left, right: r.right, top: r.top + scrollY, bottom: r.bottom + scrollY });
    }
    // (the bar is over the page: it is compared with itself only)
    const touching = [];
    lines.sort((a, b) => a.top - b.top);
    for (let i = 0; i < lines.length; i++) {
      const a = lines[i];
      // letters fill the middle of their line box
      const pad = (a.bottom - a.top) * 0.22;
      for (let j = i + 1; j < lines.length && lines[j].top < a.bottom - pad; j++) {
        const b = lines[j];
        if (a.fixed !== b.fixed || a.el === b.el) continue;
        const q = (b.bottom - b.top) * 0.22;
        if (b.top + q < a.bottom - pad && a.left < b.right - 1 && b.left < a.right - 1) touching.push(`${name(a.el)} and ${name(b.el)}`);
      }
    }

    const cut = [];
    for (const el of document.querySelectorAll('h1, h2, h3, h4, p, li, dt, dd, a, button, summary, figcaption, blockquote, output, input')) {
      if (skip(el) || !shown(el) || getComputedStyle(el).display === 'inline') continue;
      if (el.scrollWidth > el.clientWidth + 1) cut.push(`${name(el)} (${el.scrollWidth} in ${el.clientWidth})`);
      const r = el.getBoundingClientRect();
      if (!el.closest('.sections') && (r.right > innerWidth + 1 || r.left < -1)) cut.push(`${name(el)} leaves the window`);
    }

    const low = [];
    for (const el of document.querySelectorAll('button, input, summary, .actions a, .profiles a, .bar a, .sections a, .ways a')) {
      if (!skip(el) && shown(el) && el.getBoundingClientRect().height < 43.5) low.push(`${name(el)} (${Math.round(el.getBoundingClientRect().height)}px)`);
    }

    // the controls of the model come with the 3D: they have to end before its wires begin
    const panel = document.querySelector('[data-panel]');
    panel.hidden = false;
    const past = panel.querySelector('output').getBoundingClientRect().right - panel.getBoundingClientRect().right;
    panel.hidden = true;

    const left = (sel) => [...document.querySelectorAll(sel)].filter(shown).map((el) => [name(el), el.getBoundingClientRect().left]);
    // on a tablet the words of the first window stand beside the name, in a column of their own
    const words = '.role, .job, .lede, .hero .actions, .hero .profiles';
    const [big, role] = ['.name', '.role'].map((sel) => document.querySelector(sel).getBoundingClientRect());
    const beside = role.top < big.bottom - 1;
    return {
      width: innerWidth,
      scroll: document.documentElement.scrollWidth,
      margin: parseFloat(getComputedStyle(document.querySelector('.bar')).paddingLeft),
      lefts: left(`.bar-name, .name, ${beside ? '' : `${words}, `}.section:not(.contact) > .title, .section > .intro, .station, .path, .tools, .labs-list, .ask-form, .contact > :first-child, .footer p`),
      column: beside ? { from: role.left, name: big.right, lefts: left(words) } : null,
      tools: document.querySelector('.bar-tools').getBoundingClientRect().right,
      contact: ((el) => shown(el) && el.getBoundingClientRect().right <= innerWidth)(document.querySelector('.sections [href="#contact"]')),
      lines: lines.length,
      touching,
      past,
      small: [...small],
      cut,
      low,
    };
  });

const near = (a, b) => Math.abs(a - b) <= 0.6;

describe('fit', () => {
  for (const { name, width, height, mobile } of SIZES) {
    it(`${name} (${width} x ${height})`, async () => {
      const p = await openPage(h, { viewport: { width, height }, mobile, dpr: 1 });
      const { page } = p;
      await page.goto(`${h.base}?wall=off`, { waitUntil: 'load' });
      // (a picture that has not come yet has no width to push anything with)
      await page.evaluate(async () => {
        const portrait = document.querySelector('.portrait img');
        portrait.loading = 'eager';
        await Promise.all([portrait.decode(), document.fonts.ready]);
      });
      const m = await measure(page);
      assert.ok(m.lines > 200, `the whole page is measured (${m.lines} lines)`);
      assert.ok(m.scroll <= width + 1, `the page is ${m.scroll}px wide in a window of ${width}px`);
      assert.deepEqual(m.cut, [], 'cut off');
      assert.deepEqual(m.touching, [], 'text on text');
      assert.deepEqual(m.small, [], 'type under 14px');
      assert.deepEqual(m.low, [], 'controls under 44px');
      assert.ok(m.past <= 0.5, `the controls of the model reach ${Math.round(m.past)}px past their place`);
      assert.deepEqual(
        m.lefts.filter(([, x]) => !near(x, m.margin)).map(([what, x]) => `${what} begins at ${x}, not on the margin (${m.margin})`),
        [],
      );
      if (m.column) {
        assert.ok(m.column.from > m.column.name + 20, `the words begin at ${m.column.from}, the name ends at ${m.column.name}`);
        assert.deepEqual(m.column.lefts.filter(([, x]) => !near(x, m.column.from)), [], 'not in the column beside the name');
      }
      assert.ok(near(m.tools, width - m.margin), `the bar ends at ${m.tools}, not on the margin`);
      assert.ok(m.contact, 'the link to the contact is not among the sections');
      assert.deepEqual(await p.collect(), []);
      await p.close();
    });
  }

  // the sizes are what a browser leaves of common laptop and desktop screens
  for (const [width, height] of [[1366, 650], [1280, 720], [1440, 789], [1512, 830], [1536, 730], [1728, 960], [1920, 950]]) {
    it(`the first instrument is in the window whole (${width} x ${height})`, async () => {
      const p = await openPage(h, { viewport: { width, height }, dpr: 1 });
      await p.page.goto(`${h.base}?wall=off`, { waitUntil: 'load' });
      await p.page.evaluate(() => document.fonts.ready);
      const box = (sel) => p.page.locator(sel).evaluate((el) => el.getBoundingClientRect().toJSON());
      const slot = (await box('.slot-model')).bottom;
      assert.ok(slot <= height + 3, `it ends ${Math.round(slot - height)}px below the window`);
      assert.ok((await box('.hero .profiles')).bottom < slot - 40, 'the rail runs under the text');
      // the explanation of a part is up to two lines long and takes the place of the caption
      const room = height - (await box('.machine figcaption')).top;
      assert.ok(room >= 45, `there are ${Math.round(room)}px for the words under the rail`);
      await p.close();
    });
  }

  // (what a browser leaves of the screen of a phone)
  for (const [width, height] of [[360, 640], [390, 664], [430, 740]]) {
    it(`the first instrument begins right under the name (${width} x ${height})`, async () => {
      const p = await openPage(h, { viewport: { width, height }, mobile: true, dpr: 1 });
      await p.page.goto(`${h.base}?wall=off`, { waitUntil: 'load' });
      await p.page.evaluate(() => document.fonts.ready);
      const box = (sel) => p.page.locator(sel).evaluate((el) => el.getBoundingClientRect().toJSON());
      const slot = await box('.slot-model');
      assert.ok(slot.top > (await box('.job')).bottom && slot.top < height * 0.55, `it begins ${Math.round(slot.top)}px down the window`);
      assert.ok((await box('.lede')).top > slot.bottom, 'the words about the work come after it');
      await p.close();
    });
  }
});
