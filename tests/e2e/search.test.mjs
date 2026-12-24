/**
 * The search over the project READMEs, on the built site. It runs in the browser: a question
 * the READMEs answer gets quotations, word for word, each with a link to its source; one they
 * do not answer gets a plain refusal and no quotation.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { openPage, startHarness } from './harness.mjs';

const corpus = readFileSync('src/generated/corpus.json', 'utf8').replace(/\s+/g, ' ');

let h;
let p;
let page;
before(async () => {
  h = await startHarness();
  p = await openPage(h, { viewport: { width: 1440, height: 900 } });
  page = p.page;
  await page.goto(`${h.base}?wall=off`, { waitUntil: 'load' });
});
after(async () => {
  await p?.close().catch(() => {});
  await h?.close();
});

/** What the search answered. */
const answered = () =>
  page.evaluate(() => {
    const out = document.querySelector('[data-ask-results]');
    const answers = [...out.querySelectorAll('.answer')];
    return {
      quotes: answers.map((a) => a.querySelector('blockquote')?.textContent.trim() ?? ''),
      links: answers.map((a) => a.querySelector('a[href]')?.href ?? ''),
      refusals: out.querySelectorAll('.answer-refusal').length,
      text: out.textContent,
    };
  });
const field = () => page.getByRole('searchbox', { name: 'Search the project READMEs' });

describe('search', () => {
  it('answers with linked quotations, word for word (Enter in the field)', async () => {
    await field().fill('How does PlanDesk refuse?');
    await field().press('Enter');
    await page.waitForSelector('[data-ask-results] .answer');
    const a = await answered();
    assert.ok(a.quotes.length >= 1, 'at least one quotation');
    for (const q of a.quotes) assert.ok(corpus.includes(JSON.stringify(q).slice(1, -1).replace(/\s+/g, ' ')), `not in the READMEs: "${q}"`);
    for (const l of a.links) assert.match(l, /^https:\/\/github\.com\/pavan139\//);
    assert.ok(a.text.includes('Quoted from'), 'each quotation names its source');
    assert.equal(a.refusals, 0, 'an answered question is not also refused');
  });

  it('refuses a question nothing answers (the Search button)', async () => {
    await field().fill('What is the weather on Mars?');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.waitForSelector('[data-ask-results] .answer-refusal');
    const a = await answered();
    assert.equal(a.refusals, 1);
    assert.equal(a.quotes.length, 0, 'a refusal quotes nothing');
  });

  it('brings the answer into the window', async () => {
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(viewport);
      // as after a click on "Search" in the bar
      await page.evaluate(() => document.querySelector('#ask').scrollIntoView({ behavior: 'instant' }));
      await field().fill('How does Raft elect a leader?');
      await field().press('Enter');
      await page.waitForFunction(() => {
        const r = document.querySelector('[data-ask-results] .answer')?.getBoundingClientRect();
        return r && r.top > 0 && r.bottom <= innerHeight;
      }, null, { timeout: 5000 });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  it('says that it could not be loaded, and works when it is asked again', async () => {
    const q = await openPage(h, { viewport: { width: 1280, height: 800 } });
    const script = /\/assets\/ui-[^/]*\.js$/;
    const blocked = [];
    await q.page.route(script, (route) => {
      blocked.push(route.request().url());
      return route.abort('connectionfailed');
    });
    await q.page.goto(`${h.base}?wall=off`, { waitUntil: 'load' });
    const input = q.page.getByRole('searchbox');
    await input.fill('raft');
    await input.press('Enter');
    await q.page.waitForSelector('[data-ask-results] .answer-refusal');
    assert.ok(blocked.length, 'the script of the search was asked for');
    await q.page.unroute(script);
    await input.press('Enter');
    await q.page.waitForSelector('[data-ask-results] .answer');
    await q.close();
  });

  it('answers every example question', async () => {
    for (const key of await page.locator('[data-ask]').all()) {
      const q = await key.textContent();
      await key.click();
      await page.waitForFunction((want) => document.querySelector('#ask-input').value === want && document.querySelector('[data-ask-results] .answer'), q);
      assert.equal((await answered()).refusals, 0, q);
    }
  });

  it('raised nothing on the page', async () => {
    assert.deepEqual(await p.collect(), []);
  });
});
