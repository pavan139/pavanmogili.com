/**
 * Every word fits, and every edge lines up. On the built site (dist/), at the sizes people
 * hold it: four phones (two of them short, as a phone is inside an app's own browser), a
 * small laptop and a desktop. Run by `npm run check` (or `node --test tests/e2e/fit.test.mjs`).
 *
 * At each size, on the first screen and at every one of the tour's stops:
 *
 *  - Nothing is cut off. No line of text is wider than its box, and the stop's words fit
 *    their panel without scrolling (src/tour.ts is written to that budget).
 *  - One margin. Everything that begins a line begins on the page margin, to the pixel: the
 *    bar's name, the part of the system, the title, the term, the paragraph, the project,
 *    the first button. Everything that ends a row ends on the opposite edge of its column.
 *  - The words on the model keep clear of one another, of the page's own words and of the
 *    edges of the picture; and the notes on one side of a mechanism stand on one line (two,
 *    where they could not all be on one).
 *  - Type is never small: 16px for the paragraph on a phone, 13px for a note, 11px at least
 *    for anything.
 *
 * And on the whole table, the names of the five parts keep clear of one another (on a phone,
 * a part is named by its first word).
 *
 * And on the one-page view, at a phone's size and two desktop sizes: the bar's name stands
 * over the left edge of the text below it, and every section begins on that edge.
 *
 * Reduced motion is on, so nothing is measured in the middle of a transition; the layout is
 * the same with it off.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { openPage, startHarness, waitForWorld } from './harness.mjs';

const SIZES = [
  { name: 'a phone inside an app (390 x 600)', width: 390, height: 600, mobile: true },
  { name: 'a short phone (390 x 660)', width: 390, height: 660, mobile: true },
  { name: 'a narrow phone (360 x 680)', width: 360, height: 680, mobile: true },
  { name: 'a large phone (430 x 880)', width: 430, height: 880, mobile: true },
  { name: 'a small laptop (1280 x 720)', width: 1280, height: 720, mobile: false },
  { name: 'a desktop (1440 x 900)', width: 1440, height: 900, mobile: false },
];

let h;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.close();
});

/** Two frames: the tour has laid the stop out and pinned its words to the model. */
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Everything this file asserts on, measured in the page in one go. */
const measure = (page) =>
  page.evaluate(() => {
    const shown = (el) => {
      if (!el) return false;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const all = (sel) => [...document.querySelectorAll(sel)].filter(shown);
    const one = (sel) => all(sel)[0] ?? null;
    const entered = document.documentElement.classList.contains('is-entered');
    const side = matchMedia('(min-width: 640px) and (min-aspect-ratio: 5/4)').matches;
    const root = entered ? '.run-panel' : '.intro';
    // lines of text that are wider than the box they are in
    const cut = [];
    for (const el of all(`${root} :is(h1, h2, p, span, strong, button, a, li, input)`)) {
      // (text only: a control drawn without words has nothing to cut off)
      if (el.classList.contains('visually-hidden') || !(el.textContent || el.placeholder || '').trim()) continue;
      if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') cut.push(`${el.className || el.tagName}: "${(el.textContent || el.placeholder || '').trim().slice(0, 40)}"`);
    }
    const sizes = {};
    for (const [key, sel] of Object.entries({ body: '.run-body', title: '.run-title', term: '.run-term', note: '.run-note.is-on', name: '.run-name.is-on', lede: '.intro-lede', now: '.intro-now' })) {
      const el = one(sel);
      if (el) sizes[key] = parseFloat(getComputedStyle(el).fontSize);
    }
    const text = document.querySelector('.run-text');
    const panel = one('.run-panel');
    const tags = all('.run-tag.is-on').map((el) => ({ ...box(el), text: el.textContent, note: el.classList.contains('run-note'), up: el.classList.contains('run-note-up'), down: el.classList.contains('run-note-down') }));
    const lefts = {};
    const rights = {};
    if (entered) {
      for (const [key, sel] of Object.entries({ name: '.bar-name', title: '.run-title', term: '.run-term', body: '.run-body', ask: '.run-ask', built: '.run-built', end: '.run-end', back: '.run-back' })) {
        const el = one(sel);
        if (el) lefts[key] = box(el).left;
      }
      for (const [key, sel] of Object.entries({ head: '.run-head', ask: '.run-ask', built: '.run-built', end: '.run-end', next: '.run-nav .run-next' })) {
        const el = one(sel);
        if (el) rights[key] = box(el).right;
      }
    } else {
      for (const [key, sel] of Object.entries({ name: '.intro-name', lede: '.intro-lede', enter: '.intro-enter', now: '.intro-now' })) {
        const el = one(sel);
        if (el) lefts[key] = box(el).left;
      }
    }
    const tools = one('.bar-tools');
    const title = one('.run-title');
    return {
      entered,
      side,
      width: innerWidth,
      height: innerHeight,
      margin: parseFloat(getComputedStyle(document.querySelector('.bar')).paddingLeft),
      cut,
      sizes,
      overflow: entered && text ? text.scrollHeight - text.clientHeight : 0,
      titleLines: title ? Math.round(box(title).height / parseFloat(getComputedStyle(title).lineHeight)) : 0,
      panel: panel ? box(panel) : null,
      bar: box(document.querySelector('.bar')),
      rail: one('.run-rail') ? box(one('.run-rail')) : null,
      tools: tools ? box(tools) : null,
      tags,
      lefts,
      rights,
      introTop: one('.intro-top') ? box(one('.intro-top')) : null,
      introFoot: one('.intro-foot') ? box(one('.intro-foot')) : null,
      introName: one('.intro-name') ? { ...box(one('.intro-name')), scroll: one('.intro-name').scrollWidth, client: one('.intro-name').clientWidth } : null,
    };
  });

const near = (a, b, by = 0.6) => Math.abs(a - b) <= by;
const overlap = (a, b, gap = 0) => a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;

for (const size of SIZES) {
  describe(`fit: ${size.name}`, () => {
    let p;
    let page;
    let beats;
    const problems = [];
    before(async () => {
      p = await openPage(h, { viewport: { width: size.width, height: size.height }, mobile: size.mobile, dpr: 1, reducedMotion: 'reduce' });
      page = p.page;
      await page.goto(`${h.base}?view=world&quality=test`, { waitUntil: 'load' });
      await waitForWorld(page);
      await page.evaluate(() => document.fonts.ready);
      beats = await page.evaluate(() => window.__run.beats.map((b) => ({ id: b.id, title: b.title })));
    });
    after(async () => {
      await p?.close().catch(() => {});
    });

    it('the first screen: the words are on one margin, nothing is cut off, and the picture has room', async () => {
      await settle(page);
      const m = await measure(page);
      assert.deepEqual(m.cut, [], 'no line is wider than its box');
      assert.ok(m.introName.scroll <= m.introName.client + 1, `the name fits its line (${m.introName.scroll} in ${m.introName.client})`);
      assert.ok(m.introName.right <= m.width - m.margin + 1, 'the name ends inside the margin');
      for (const [key, left] of Object.entries(m.lefts)) assert.ok(near(left, m.margin), `${key} begins on the margin (${left} vs ${m.margin})`);
      assert.ok(m.introFoot.bottom <= m.height + 0.5, 'the foot of the page is on the page');
      assert.ok(m.introTop.top >= m.bar.bottom - 0.5, 'the head of the page is under the bar');
      if (!m.side) assert.ok(m.introFoot.top - m.introTop.bottom >= 150, `the picture has room between the words (${Math.round(m.introFoot.top - m.introTop.bottom)}px)`);
      assert.ok(near(m.tools.right, m.width - m.margin), `the bar's links end on the margin (${m.tools.right})`);
      assert.ok(m.tools.left >= m.margin - 0.5, 'the bar fits the page');
      for (const [key, min] of Object.entries({ lede: 15, now: 12 })) if (m.sizes[key]) assert.ok(m.sizes[key] >= min, `${key} is at least ${min}px (${m.sizes[key]})`);
    });

    it('every stop: the words fit, the edges line up, and the words on the model keep clear', async () => {
      for (let i = 0; i < beats.length; i++) {
        await page.evaluate((k) => window.__run.goto(k), i);
        await settle(page);
        const m = await measure(page);
        const at = `stop ${i + 1} (${beats[i].id})`;
        const bad = (msg) => problems.push(`${at}: ${msg}`);
        if (m.cut.length) bad(`cut off: ${m.cut.join('; ')}`);
        if (m.overflow > 1) bad(`its words overflow the panel by ${m.overflow}px`);
        if (m.titleLines > 2) bad(`the title runs to ${m.titleLines} lines`);
        // one margin
        for (const [key, left] of Object.entries(m.lefts)) if (!near(left, m.margin)) bad(`${key} begins at ${left}, not on the margin (${m.margin})`);
        const edge = m.side ? m.panel.right : m.width - m.margin;
        for (const [key, right] of Object.entries(m.rights)) if (!near(right, edge)) bad(`${key} ends at ${right}, not on the column's edge (${edge})`);
        if (!near(m.tools.right, m.width - m.margin)) bad(`the bar's links end at ${m.tools.right}`);
        // type
        const least = m.side ? { body: 16, title: 28, term: 13, note: 13, name: 11 } : { body: 15, title: 26, term: 13, note: 13, name: 11 };
        for (const [key, min] of Object.entries(least)) if (m.sizes[key] != null && m.sizes[key] < min - 0.01) bad(`${key} is ${m.sizes[key]}px, under ${min}px`);
        // the words on the model
        const frame = m.side ? { left: m.panel.right, top: m.bar.bottom, right: m.width, bottom: m.rail ? m.rail.top : m.height } : { left: 0, top: m.bar.bottom, right: m.width, bottom: m.panel.top };
        for (const t of m.tags) {
          if (t.left < Math.max(frame.left, m.margin) - 0.6 || t.right > frame.right - m.margin + 0.6) bad(`"${t.text}" leaves the picture sideways (${t.left} to ${t.right})`);
          if (t.top < frame.top - 0.6 || t.bottom > frame.bottom + 0.6) bad(`"${t.text}" leaves the picture (${t.top} to ${t.bottom}, picture ${frame.top} to ${frame.bottom})`);
        }
        for (let a = 0; a < m.tags.length; a++) for (let b = a + 1; b < m.tags.length; b++) if (overlap(m.tags[a], m.tags[b], 2)) bad(`"${m.tags[a].text}" and "${m.tags[b].text}" touch`);
        for (const key of ['up', 'down']) {
          const rows = new Set(m.tags.filter((t) => t[key]).map((t) => Math.round(t.top)));
          if (rows.size > 2) bad(`the notes ${key === 'up' ? 'above' : 'below'} the mechanism stand on ${rows.size} lines`);
        }
      }
      assert.deepEqual(problems, []);
    });

    it('the whole table: the names of the five parts keep clear of one another, inside the picture', async () => {
      // (a phone has the button at the head of the panel, a wide screen at the end of the line of stops)
      await page.evaluate(() => [...document.querySelectorAll('.run-map, .run-rail-map')].find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').click());
      await page.waitForFunction(() => [...document.querySelectorAll('.run-part.is-on')].filter((e) => getComputedStyle(e).visibility !== 'hidden').length === 5, null, { timeout: 60_000, polling: 100 });
      await settle(page);
      const m = await measure(page);
      const parts = m.tags.filter((t) => !t.note);
      assert.equal(parts.length, 5, `five names on the whole table (${parts.map((t) => t.text).join(', ')})`);
      const frame = m.side ? { left: m.panel.right, top: m.bar.bottom, right: m.width, bottom: m.rail ? m.rail.top : m.height } : { left: 0, top: m.bar.bottom, right: m.width, bottom: m.panel.top };
      for (const t of parts) {
        assert.ok(t.left >= frame.left - 0.6 && t.right <= frame.right + 0.6 && t.top >= frame.top - 0.6 && t.bottom <= frame.bottom + 0.6, `"${t.text}" is inside the picture`);
      }
      for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) assert.ok(!overlap(parts[a], parts[b], 2), `"${parts[a].text}" and "${parts[b].text}" keep clear`);
    });

    it('the page raised nothing', async () => {
      assert.deepEqual(await p.collect(), []);
    });
  });
}

describe('fit: the one-page view', () => {
  for (const [label, width, height] of [
    ['a phone', 390, 844],
    ['a small laptop', 1280, 720],
    ['a large desktop', 1920, 1080],
  ]) {
    it(`the bar's name stands over the text's left edge, and every section begins on it (${label}, ${width} x ${height})`, async () => {
      const p = await openPage(h, { viewport: { width, height }, mobile: width < 600, dpr: 1 });
      await p.page.goto(`${h.base}?view=classic`, { waitUntil: 'load' });
      await p.page.evaluate(() => document.fonts.ready);
      const m = await p.page.evaluate(() => {
        const left = (sel) => [...document.querySelectorAll(sel)].map((el) => el.getBoundingClientRect().left);
        return {
          bar: left('.bar-name')[0],
          tools: document.querySelector('.bar-tools').getBoundingClientRect().right,
          main: document.querySelector('main.classic').getBoundingClientRect(),
          pad: parseFloat(getComputedStyle(document.querySelector('main.classic')).paddingLeft),
          // (the last section sets its words beside a portrait: the section begins on the edge, its title does not)
          lefts: left('.c-name, .c-role, .c-thesis, .c-lede, .c-hero .c-actions, .c-section:not(.c-contact) > .c-title, .c-contact, .c-work, .c-layer, .c-nav ul, .c-footer'),
          overflow: document.documentElement.scrollWidth - innerWidth,
        };
      });
      const edge = m.main.left + m.pad;
      assert.ok(near(m.bar, edge), `the bar's name begins at ${m.bar}, the text at ${edge}`);
      assert.ok(near(m.tools, m.main.right - m.pad) || m.tools <= m.main.right - m.pad, `the bar's links end at ${m.tools}, the column at ${m.main.right - m.pad}`);
      for (const l of m.lefts) assert.ok(near(l, edge), `something begins at ${l}, not on the text's edge (${edge})`);
      assert.ok(m.overflow <= 1, 'nothing is wider than the page');
      assert.deepEqual(await p.collect(), []);
      await p.close();
    });
  }
});

