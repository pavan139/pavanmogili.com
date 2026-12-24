/**
 * The page without its 3D, on the built site (dist/), served like Cloudflare Pages with
 * _headers live. Run by `npm run check` (or `node --test tests/e2e/`).
 *
 * A browser without JavaScript, without WebGL 2 or without graphics hardware gets the same
 * words and links, and still pictures of the instruments. So does paper. Every page here fails
 * on console errors or warnings, page errors, failed or third-party requests and CSP violations.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { openPage, OUT, printed, startHarness } from './harness.mjs';

const SCREENS = `${OUT}/screens`;
mkdirSync(SCREENS, { recursive: true });
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

let h;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.close();
});

async function clean(p) {
  const problems = await p.collect();
  await p.close();
  assert.deepEqual(problems, [], `problems on the page:\n  ${problems.join('\n  ')}`);
}

const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

/** Everything a recruiter needs is there and visible. */
const complete = (page) =>
  page.evaluate(() => {
    const vis = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.01 && s.color !== 'rgba(0, 0, 0, 0)';
    };
    return {
      name: vis('#main h1'),
      job: vis('.hero .job'),
      email: vis('#main a[href^="mailto:"]'),
      linkedin: vis('#main a[href*="linkedin.com"]'),
      github: vis('#main a[href*="github.com/pavan139"]'),
      sections: ['work', 'path', 'projects', 'ask', 'contact'].filter((id) => !vis(`#${id}`)),
    };
  });
const COMPLETE = { name: true, job: true, email: true, linkedin: true, github: true, sections: [] };

/** Scrolls the page from top to bottom, so that every lazy picture is fetched, and lists the ones that cannot be seen. */
const stills = async (page) => {
  const n = await page.locator('img.still').count();
  const missing = [];
  for (let i = 0; i < n; i++) {
    const img = page.locator('img.still').nth(i);
    await img.scrollIntoViewIfNeeded();
    const ok = await img.evaluate(async (el) => {
      await el.decode().catch(() => {});
      const r = el.getBoundingClientRect();
      // it lies on its section, whose background would cover it, and under its caption
      const over = (a, b, x, y) => {
        const here = document.elementsFromPoint(x, y);
        return !here.includes(b) || (here.includes(a) && here.indexOf(a) < here.indexOf(b));
      };
      const caption = el.closest('figure').querySelector('figcaption');
      const c = caption.getBoundingClientRect();
      const seen = over(el, el.closest('[data-band]'), r.left + r.width / 2, r.top + r.height / 2) && over(caption, el, c.left + 4, c.top + 8);
      // (it is described in words next to it, for the drawn instrument too)
      const words = el.closest('[data-rig]').querySelector('.visually-hidden') ?? caption;
      return el.naturalWidth > 0 && r.width > 0 && seen && words.textContent.length > 20;
    });
    if (!ok) missing.push(await img.getAttribute('src'));
  }
  return { n, missing };
};

describe('the page without 3D', () => {
  for (const [label, viewport, mobile] of [
    ['phone', PHONE, true],
    ['desktop', DESKTOP, false],
  ]) {
    it(`opens with the name, the job and the way to the work (${label})`, async () => {
      const p = await openPage(h, { viewport, mobile, reducedMotion: 'reduce' });
      const { page } = p;
      await page.goto(h.base, { waitUntil: 'load' });
      // (this browser draws WebGL in software, so it gets the still pictures: the page decides that
      // once it has been drawn for the first time, which can be a moment after it is loaded)
      await page.waitForSelector('html.is-flat', { state: 'attached' });
      // nothing moves here, so there is nothing to switch off and nothing to hear
      assert.ok(await page.locator('[data-motion-switch]').isHidden(), 'the motion switch is hidden');
      assert.ok(await page.locator('[data-sound]').isHidden(), 'the sound switch is hidden');
      assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Pavan Reddy Mogili');
      assert.deepEqual(await complete(page), COMPLETE);
      // (on a phone the first instrument stands under the name, and the way to the work is in the bar)
      const first = await page.evaluate((way) => ['.name', '.role', '.job', way].map((s) => Math.round(innerHeight - document.querySelector(s).getBoundingClientRect().bottom)), mobile ? '.sections [href="#work"]' : '.actions');
      assert.ok(first.every((room) => room >= 0), `the name, role, job and the way to the work are on the first screen (${first})`);
      await page.getByRole('link', { name: mobile ? 'Work' : 'Selected work', exact: true }).click();
      await page.waitForFunction(() => location.hash === '#work' && scrollY > 0);
      await page.waitForTimeout(100);
      const clears = await page.evaluate(() => document.querySelector('#work-title').getBoundingClientRect().top >= document.querySelector('.bar').getBoundingClientRect().bottom);
      assert.ok(clears, 'the heading stops below the bar');
      assert.ok(await noOverflow(page), 'horizontal overflow');
      await clean(p);
    });

    it(`is complete with JavaScript off, with a picture of every instrument (${label})`, async () => {
      const p = await openPage(h, { viewport, mobile, js: false });
      await p.page.goto(h.base, { waitUntil: 'load' });
      assert.deepEqual(await complete(p.page), COMPLETE);
      assert.ok(await noOverflow(p.page), 'horizontal overflow');
      const { n, missing } = await stills(p.page);
      assert.ok(n >= 29, `${n} still pictures`);
      assert.deepEqual(missing, [], 'pictures that did not load or are covered');
      await p.page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await p.page.screenshot({ path: `${SCREENS}/nojs-${viewport.width}x${viewport.height}.png`, fullPage: true });
      await clean(p);
    });
  }

  it('is the fallback without WebGL 2, whatever the address asks for', async () => {
    const p = await openPage(h, {
      viewport: DESKTOP,
      init: [
        () => {
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
            return /webgl/i.test(type) ? null : get.call(this, type, ...rest);
          };
        },
      ],
    });
    const scripts = [];
    p.page.on('request', (r) => r.resourceType() === 'script' && scripts.push(new URL(r.url()).pathname));
    await p.page.goto(`${h.base}?wall=high`, { waitUntil: 'load' });
    await p.page.waitForSelector('html.is-flat', { state: 'attached' });
    assert.deepEqual(await complete(p.page), COMPLETE);
    await p.page.waitForTimeout(500);
    // (the page itself names the engine, so that everybody else has it early)
    const named = await p.page.evaluate(() => [...document.querySelectorAll('script[src], link[as="script"]')].map((el) => new URL(el.src || el.href).pathname));
    assert.deepEqual(scripts.filter((s) => !named.includes(s)), [], 'no instrument is fetched');
    assert.deepEqual((await stills(p.page)).missing, []);
    await clean(p);
  });

  it('keeps the two work links on one row on a 320px-wide screen', async () => {
    const p = await openPage(h, { viewport: { width: 320, height: 720 }, mobile: true, js: false });
    await p.page.goto(h.base, { waitUntil: 'load' });
    const top = await p.page.locator('.hero .actions a').evaluateAll((links) => links.map((a) => a.getBoundingClientRect().top));
    assert.equal(top.length, 2);
    assert.equal(top[0], top[1]);
    assert.ok(await noOverflow(p.page), 'horizontal overflow');
    await clean(p);
  });

  it('is black steel at first, and a switch turns the lights up', async () => {
    const p = await openPage(h, { viewport: DESKTOP });
    const { page } = p;
    await page.goto(h.base, { waitUntil: 'load' });
    const wall = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor]);
    assert.deepEqual(await wall(), ['night', 'rgb(27, 28, 31)']);
    // the button names what it switches to
    await page.getByRole('button', { name: 'Day colors', exact: true }).click();
    assert.deepEqual(await wall(), ['day', 'rgb(223, 225, 227)']);
    await page.getByRole('button', { name: 'Night colors', exact: true }).click();
    assert.equal((await wall())[0], 'night');
    await clean(p);
  });

  it('opens a saved PlanDesk case, and loads the full comparison only when asked for', async () => {
    const p = await openPage(h, { viewport: PHONE, mobile: true });
    const { page } = p;
    const explorerRequests = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/plandesk/')) explorerRequests.push(path);
    });
    await page.goto(h.base, { waitUntil: 'load' });
    await page.getByRole('link', { name: 'PlanDesk example', exact: true }).click();
    const open = page.locator('#plandesk-demo details[open]');
    assert.equal(await open.count(), 1, 'one case is open');
    assert.equal(await open.locator('.answer-of').count(), 2, 'with and without the publications');
    assert.ok(await open.locator('blockquote').first().isVisible(), 'the checked quote is there at once');
    assert.match(await open.locator('figcaption a').first().getAttribute('href'), /^https:\/\/www\.irs\.gov\//, 'and links to its page');
    // another case opens below the first: if that one closed, the page would jump up under the finger
    const second = page.locator('#plandesk-demo summary').nth(1);
    await second.scrollIntoViewIfNeeded();
    const top = () => second.evaluate((el) => el.getBoundingClientRect().top);
    const was = await top();
    await second.click();
    assert.equal(await open.count(), 2, 'both cases are open');
    assert.ok(Math.abs((await top()) - was) < 2, `the line that was pressed moved from ${was} to ${await top()}`);
    assert.deepEqual(explorerRequests, []);

    await page.getByRole('link', { name: 'Compare all 42 cases' }).click();
    const questions = page.getByRole('combobox', { name: 'Evaluation question' });
    await questions.waitFor({ state: 'visible' });
    assert.equal(await questions.locator('option').count(), 42);
    assert.equal(await page.getByLabel('First run').locator('option').count(), 4);
    await questions.selectOption('abstain-hsa');
    assert.deepEqual(await page.locator('.outcome').allTextContents(), ['Correctly refused', 'Should have refused']);
    assert.equal(explorerRequests.filter((path) => path.endsWith('/recorded-evals.json')).length, 1);
    await clean(p);
  });

  it('has room for larger type, when the browser is set to it', async () => {
    for (const type of [20, 24, 32]) {
      for (const [width, mobile] of [[320, true], [390, true], [1024, false], [1280, false], [1440, false]]) {
        const p = await openPage(h, { viewport: { width, height: 800 }, mobile, dpr: 1, type });
        await p.page.goto(h.base, { waitUntil: 'load' });
        await p.page.evaluate(() => document.fonts.ready);
        const m = await p.page.evaluate(() => {
          // the words in the bar, from left to right
          const words = [...document.querySelectorAll('.bar-name, .sections a, .bar-tools > *')].map((el) => el.getBoundingClientRect()).filter((r) => r.width);
          const touching = words.flatMap((a, i) => words.slice(i + 1).filter((b) => a.left < b.right - 9 && b.left < a.right - 9 && a.top < b.bottom - 9 && b.top < a.bottom - 9));
          return { type: getComputedStyle(document.documentElement).fontSize, wide: document.documentElement.scrollWidth, words: words.length, touching: touching.length };
        });
        assert.equal(m.type, `${type}px`);
        assert.ok(m.words >= 6, `${m.words} words in the bar`);
        assert.ok(m.wide <= width + 1, `${type}px type: the page is ${m.wide}px wide in a window of ${width}px`);
        assert.equal(m.touching, 0, `${type}px type at ${width}px: words of the bar lie on each other`);
        await clean(p);
      }
    }
  });

  it('is what a Windows contrast theme gets, in its own colors', async () => {
    const p = await openPage(h, { viewport: DESKTOP, forcedColors: 'active' });
    const { page } = p;
    await page.goto(`${h.base}?wall=low`, { waitUntil: 'load' });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.flat), 'forced-colors');
    assert.deepEqual(await complete(page), COMPLETE);
    // without an edge of its own a key would look like plain text
    assert.notEqual(await page.locator('.actions .key').first().evaluate((el) => getComputedStyle(el).borderTopWidth), '0px');
    await clean(p);
  });

  it('prints in dark ink on white, by day and by night', async () => {
    for (const night of [false, true]) {
      const p = await openPage(h, { viewport: DESKTOP });
      const { page } = p;
      await page.goto(h.base, { waitUntil: 'load' });
      if (!night) await page.getByRole('button', { name: 'Day colors' }).click();
      await page.emulateMedia({ media: 'print' });
      assert.deepEqual(await printed(page), []);
      await clean(p);
    }
  });

  it('shows the not-found page for an address that does not exist', async () => {
    const p = await openPage(h, { viewport: PHONE, mobile: true });
    const res = await p.page.goto(`${h.base}no-such-page`, { waitUntil: 'load' });
    assert.equal(res.status(), 404);
    assert.equal(await p.page.getByRole('heading', { level: 1 }).textContent(), 'Page not found');
    assert.ok(await p.page.getByRole('link', { name: 'Back to the portfolio' }).isVisible());
    const problems = (await p.collect()).filter((x) => !/404/.test(x));
    await p.close();
    assert.deepEqual(problems, []);
  });
});
