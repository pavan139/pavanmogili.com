/**
 * Smoke tests for the built site (dist/), served like Cloudflare Pages with _headers live.
 * Run by `npm run check` (or `node --test tests/e2e/`). One Chrome with software WebGL;
 * every page fails on console errors or warnings, page errors, failed or third-party
 * requests and CSP violations.
 *
 * Soft checks (reported, not failing yet) are marked SOFT: they cover behaviour another lane
 * still has to land; turn them hard when it does.
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { decodePng, diffFraction, imageStats, openPage, OUT, reaches, startHarness, waitForWorld } from './harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const SCREENS = `${OUT}/screens`;
mkdirSync(SCREENS, { recursive: true });
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const soft = (msg) => console.log(`  SOFT  ${msg}`);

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

/** The classic page has everything a recruiter needs, visible. */
async function classicComplete(page) {
  return page.evaluate(() => {
    const vis = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.01;
    };
    return {
      main: vis('#main'),
      name: vis('#main .c-name') || vis('#main h1, #main h2'),
      email: vis('#main a[href^="mailto:"]'),
      linkedin: vis('#main a[href*="linkedin.com"]'),
      github: vis('#main a[href*="github.com/pavan139"]'),
      sections: ['work', 'contact'].every((id) => !!document.getElementById(id)),
    };
  });
}

describe('classic view', () => {
  for (const [label, viewport, mobile] of [
    ['phone', PHONE, true],
    ['desktop', DESKTOP, false],
  ]) {
    it(`lands on the scrollable portfolio on a tabletop-capable device (${label})`, async () => {
      const p = await openPage(h, {
        viewport,
        mobile,
        init: [() => {
          // Exercise the tabletop-capable path even on a headless machine without a GPU.
          const getContext = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
            if (kind === 'webgl2' && !this.isConnected) {
              return { getExtension: () => null, getParameter: () => 'Test hardware renderer' };
            }
            return getContext.call(this, kind, ...options);
          };
          localStorage.setItem('pavanmogili:view', 'world');
        }],
      });
      const { page } = p;
      await page.goto(h.base, { waitUntil: 'load' });
      assert.ok(await page.locator('html.classic #main').isVisible(), 'the portfolio is the landing view');
      const tabletop = page.getByRole('button', { name: 'Tabletop view', exact: true });
      assert.ok(await tabletop.isVisible(), 'the tabletop is available');
      assert.equal(await tabletop.getAttribute('aria-pressed'), null, 'the button names its destination');
      assert.equal(await page.locator('[data-world] canvas').count(), 0, 'the world should not load on the homepage');
      assert.ok(await page.locator('#main .c-name').evaluate((name) => name.getBoundingClientRect().bottom < innerHeight));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.getByRole('link', { name: 'Selected work', exact: true }).click();
      await page.waitForFunction(() => location.hash === '#work' && scrollY > 0);
      const titleClearsNav = await page.locator('#work-title').evaluate((title) => (
        title.getBoundingClientRect().top >= document.querySelector('.c-nav').getBoundingClientRect().bottom
      ));
      assert.ok(titleClearsNav, 'the selected work heading clears the sticky navigation');
      assert.ok(await page.locator('#work #plandesk-title').isVisible());
      assert.ok(await noOverflow(page), 'horizontal overflow');
      await clean(p);
    });

    it(`is complete with JavaScript off (${label})`, async () => {
      const p = await openPage(h, { viewport, mobile, js: false });
      await p.page.goto(h.base, { waitUntil: 'load' });
      const c = await classicComplete(p.page);
      assert.deepEqual(c, { main: true, name: true, email: true, linkedin: true, github: true, sections: true });
      assert.ok(await noOverflow(p.page), 'horizontal overflow');
      await p.page.screenshot({ path: `${SCREENS}/classic-nojs-${viewport.width}x${viewport.height}.png`, fullPage: true });
      await clean(p);
    });
  }

  it('opens by default under reduced motion', async () => {
    const p = await openPage(h, { viewport: PHONE, mobile: true, reducedMotion: 'reduce' });
    await p.page.goto(h.base, { waitUntil: 'load' });
    await p.page.waitForTimeout(500);
    assert.ok(await p.page.evaluate(() => document.documentElement.classList.contains('classic')), 'html.classic expected');
    assert.equal(await p.page.evaluate(() => !!document.querySelector('[data-world] canvas')), false, 'the world should not load');
    await clean(p);
  });

  it('keeps the two work actions together on a 320px-wide screen', async () => {
    const p = await openPage(h, { viewport: { width: 320, height: 720 }, mobile: true, js: false });
    const { page } = p;
    await page.goto(h.base, { waitUntil: 'load' });
    const top = await page.locator('.c-hero .c-actions a').evaluateAll((links) => (
      links.map((link) => link.getBoundingClientRect().top)
    ));
    assert.equal(top.length, 2);
    assert.equal(top[0], top[1]);
    assert.ok(await noOverflow(page), 'horizontal overflow');
    await clean(p);
  });

  it('is the fallback without WebGL 2', async () => {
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
    await p.page.goto(`${h.base}?view=world`, { waitUntil: 'load' });
    await p.page.waitForTimeout(800);
    const s = await p.page.evaluate(() => ({
      classic: document.documentElement.classList.contains('classic'),
      toggleHidden: document.querySelector('[data-view-toggle]')?.hidden ?? true,
    }));
    assert.deepEqual(s, { classic: true, toggleHidden: true });
    assert.deepEqual(await classicComplete(p.page), { main: true, name: true, email: true, linkedin: true, github: true, sections: true });
    await clean(p);
  });

  it('loads the recorded PlanDesk comparison only when opened', async () => {
    const p = await openPage(h, { viewport: PHONE, mobile: true });
    const { page } = p;
    const explorerRequests = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/plandesk/')) explorerRequests.push(path);
    });
    await page.goto(h.base, { waitUntil: 'load' });
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Pavan Reddy Mogili');
    assert.deepEqual(explorerRequests, []);

    await page.getByRole('link', { name: 'PlanDesk example', exact: true }).click();
    const example = page.locator('#plandesk-demo details[open]');
    assert.equal(await example.count(), 1);
    assert.equal(await example.locator('.exchange').count(), 2);
    assert.ok(await example.locator('blockquote').first().isVisible(), 'the homepage immediately shows a sourced comparison');
    assert.deepEqual(explorerRequests, []);

    // expectations come from the recorded data itself, so they cannot drift from it
    const data = JSON.parse(readFileSync(join(ROOT, 'public', 'plandesk', 'recorded-evals.json'), 'utf8'));
    await page.getByRole('link', { name: `Compare all ${data.cases.length} cases` }).click();
    const questions = page.getByRole('combobox', { name: 'Evaluation question' });
    await questions.waitFor({ state: 'visible' });
    assert.equal(await questions.locator('option').count(), data.cases.length);
    assert.equal(await page.getByLabel('First run').locator('option').count(), data.runs.length);
    const refusal = data.cases.find((c) => c.responses[0].outcome === 'Correctly refused' && c.responses[1].outcome !== 'Correctly refused')
      ?? data.cases.find((c) => c.responses[0].outcome === 'Correctly refused');
    await questions.selectOption(refusal.id);
    assert.deepEqual(await page.locator('.outcome').allTextContents(), [refusal.responses[0].outcome, refusal.responses[1].outcome]);
    assert.equal(explorerRequests.filter((path) => path.endsWith('/recorded-evals.json')).length, 1);
    await clean(p);
  });
});

describe('tabletop view', () => {
  it('reveals, steps by keyboard and by Next, scrubs back, toggles to classic and back (1440x900)', async () => {
    const p = await openPage(h, { viewport: DESKTOP });
    const { page } = p;
    await page.goto(`${h.base}?view=world&test`, { waitUntil: 'load' });
    await waitForWorld(page);
    // the name is type on the page, there from the first paint: nothing stands in for it
    assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Pavan Reddy Mogili');
    const headline = await page.evaluate(() => {
      const el = document.querySelector('.intro-name');
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return { shown: s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) === 1, onScreen: r.width > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
    });
    assert.deepEqual(headline, { shown: true, onScreen: true }, 'the headline is on the first screen');
    await page.screenshot({ path: `${SCREENS}/world-intro-1440x900.png` });

    await page.click('[data-enter]');
    await page.waitForTimeout(600);
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('is-entered')), 'html.is-entered after Start');
    const canvas = decodePng(await page.locator('[data-world] canvas').screenshot());
    const stats = imageStats(canvas);
    assert.ok(stats.std > 4 && stats.colours > 24, `the canvas looks blank (std ${stats.std.toFixed(1)}, ${stats.colours} colours)`);

    assert.ok(await reaches(page, 1, () => page.keyboard.press('ArrowRight')), 'ArrowRight rolls the marble to the next stop');
    assert.ok(await reaches(page, 2, () => page.click('.run-next')), 'Next rolls the marble to the next stop');
    assert.ok(await reaches(page, 1, () => page.keyboard.press('ArrowLeft')), 'ArrowLeft rolls it back');
    await page.screenshot({ path: `${SCREENS}/world-stop-1440x900.png` });
    // text stays readable: the paragraph at 16px or more, the notes pinned to the model at 14px or more
    const sizes = await page.evaluate(() => ({
      body: parseFloat(getComputedStyle(document.querySelector('.run-body')).fontSize),
      note: parseFloat(getComputedStyle(document.querySelector('.run-note')).fontSize),
    }));
    assert.ok(sizes.body >= 16 && sizes.note >= 14, `text too small (paragraph ${sizes.body}px, notes ${sizes.note}px)`);

    const onePage = page.getByRole('button', { name: 'One page', exact: true });
    assert.equal(await onePage.getAttribute('aria-pressed'), null, 'the return button names its destination');
    await onePage.press('Enter');
    await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => document.documentElement.classList.contains('classic')), 'the toggle shows the classic view');
    await page.screenshot({ path: `${SCREENS}/classic-js-1440x900.png` });
    await page.getByRole('button', { name: 'Tabletop view', exact: true }).press('Space');
    await page.waitForTimeout(300);
    assert.ok(await reaches(page, 2, () => page.keyboard.press('ArrowRight')), 'the tabletop runs again after coming back');
    await clean(p);
  });

  it('reveals and steps by tapping Next on a phone, text at 16px (390x844)', async () => {
    // DPR 2 rather than 3: a third of the pixels for software GL, same layout
    const p = await openPage(h, { viewport: PHONE, mobile: true, dpr: 2 });
    const { page } = p;
    await page.goto(`${h.base}?view=world&test`, { waitUntil: 'load' });
    await waitForWorld(page);
    assert.ok(await noOverflow(page), 'horizontal overflow');
    await page.screenshot({ path: `${SCREENS}/world-intro-390x844.png` });
    await page.tap('[data-enter]');
    await page.waitForTimeout(600);
    assert.ok(await reaches(page, 1, () => page.tap('.run-next')), 'tapping Next rolls the marble to the next stop');
    const layout = await page.evaluate(() => {
      const panel = document.querySelector('.run-panel').getBoundingClientRect();
      const next = document.querySelector('.run-next').getBoundingClientRect();
      return {
        body: parseFloat(getComputedStyle(document.querySelector('.run-body')).fontSize),
        nextH: next.height,
        nextVisible: next.bottom <= innerHeight + 1,
        free: panel.top / innerHeight,
      };
    });
    assert.ok(layout.body >= 16, `body text is ${layout.body}px`);
    assert.ok(layout.nextH >= 44 && layout.nextVisible, 'Next is a full-size tap target on screen');
    assert.ok(layout.free >= 0.5, `the model keeps at least half the screen (${(layout.free * 100).toFixed(0)}%)`);
    await page.screenshot({ path: `${SCREENS}/world-stop-390x844.png` });
    await clean(p);
  });

  it('keeps still under reduced motion when the tabletop is chosen', async () => {
    const p = await openPage(h, { viewport: DESKTOP, reducedMotion: 'reduce' });
    const { page } = p;
    await page.goto(`${h.base}?view=world&test`, { waitUntil: 'load' });
    await waitForWorld(page);
    await page.click('[data-enter]');
    await page.waitForTimeout(1500);
    const shot = async () => decodePng(await page.locator('[data-world] canvas').screenshot());
    const a = await shot();
    await page.waitForTimeout(1200);
    const b = await shot();
    const d = diffFraction(a, b);
    if (d > 0.005) soft(`under reduced motion ${(d * 100).toFixed(1)}% of the canvas changed in 1.2 s with no input`);
    await clean(p);
  });
});
