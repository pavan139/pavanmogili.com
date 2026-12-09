/**
 * The tabletop's question box and its concepts, on the built site (dist/), served like
 * Cloudflare Pages with _headers live. Run by `npm run check` (or `node --test tests/e2e/`).
 *
 *  - The first stop has a question box: a real search over the project READMEs. A question
 *    the READMEs answer gets verbatim quotes, each with a link to its source; one they do
 *    not answer gets a refusal and no quote. Enter in the field and the Ask button both ask.
 *  - Every stop has one paragraph, and every stop after the first names the concept it
 *    teaches by the engineer's term. The question box belongs to the first stop only.
 *  - The words pinned to the model never overlap one another, even on a phone.
 *    (tests/e2e/fit.test.mjs checks that, and every edge, at every stop and size.)
 *  - The lane is a circuit: Next on the last stop rolls forwards, round to the first.
 *  - Play walks the tour by itself and stops when the visitor starts reading.
 *  - A click on the model replays the stop.
 *  - At the last stop the view draws back to the whole table, each part named on it, and
 *    a part's name goes to its first stop.
 *  - The picture and the canvas are the same size in pixels at awkward sizes and scales.
 *
 * One page for the whole file (the world is slow to reveal under software GL); the tests
 * run in order and the last one fails on anything the page complained about.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { openPage, startHarness, waitForWorld } from './harness.mjs';

const DESKTOP = { width: 1440, height: 900 };
/** The marble and the panel move at software-GL speed: wait on the page, never on the clock. */
const SLOW = 180000;

let h;
let p;
let page;
before(async () => {
  h = await startHarness();
  p = await openPage(h, { viewport: DESKTOP });
  page = p.page;
  await page.goto(`${h.base}?view=world&quality=test`, { waitUntil: 'load' });
  await waitForWorld(page);
  await page.click('[data-enter]');
  await page.waitForFunction(() => document.documentElement.classList.contains('is-entered') && !!window.__run && !!document.querySelector('.run-title')?.textContent, null, { timeout: SLOW, polling: 250 });
});
after(async () => {
  await p?.close().catch(() => {});
  await h?.close();
});

/** What the panel shows right now. `shown` means laid out and not hidden, not just present. */
const panel = () =>
  page.evaluate(() => {
    const shown = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
    };
    const text = (sel) => document.querySelector(sel)?.textContent.trim() ?? '';
    return {
      title: text('.run-title'),
      firstTitle: window.__run.beats[0].title,
      term: text('.run-term'),
      termShown: shown('.run-term'),
      body: text('.run-body'),
      askShown: shown('.run-ask'),
    };
  });

/** What the question box answered. */
const answered = () =>
  page.evaluate(() => {
    const out = document.querySelector('.run-ask-out');
    const answers = [...out.querySelectorAll('.answer')];
    return {
      answers: answers.length,
      // an answer is a quote with words in it and a link to where it came from
      sourced: answers.filter((a) => a.querySelector('blockquote')?.textContent.trim() && a.querySelector('a[href]')).length,
      quotes: out.querySelectorAll('.answer blockquote').length,
      refusals: out.querySelectorAll('.answer-refusal').length,
      text: out.textContent,
    };
  });

describe('tabletop question box and concepts', () => {
  it('answers a question with verbatim, linked quotes and refuses one the READMEs do not answer (1440x900)', async () => {
    await page.waitForSelector('.run-ask-q', { state: 'visible', timeout: SLOW });
    await page.waitForSelector('.run-ask-go', { state: 'visible', timeout: SLOW });

    // Enter in the field asks
    await page.fill('.run-ask-q', 'How does PlanDesk refuse?');
    await page.press('.run-ask-q', 'Enter');
    await page.waitForSelector('.run-ask-out .answer', { state: 'visible', timeout: SLOW });
    const quoted = await answered();
    assert.ok(quoted.answers >= 1, 'at least one answer');
    assert.equal(quoted.sourced, quoted.answers, `every answer has a quote and a link (${quoted.sourced} of ${quoted.answers})`);
    assert.ok(quoted.text.includes('Quoted from'), `each quote names its source: ${quoted.text.slice(0, 200)}`);
    assert.equal(quoted.refusals, 0, 'an answered question is not also refused');

    // the Ask button asks, and a question nothing answers is refused rather than guessed at
    await page.fill('.run-ask-q', 'What is the weather on Mars?');
    await page.click('.run-ask-go');
    await page.waitForSelector('.run-ask-out .answer-refusal', { state: 'visible', timeout: SLOW });
    const refused = await answered();
    assert.equal(refused.refusals, 1, 'one refusal');
    assert.equal(refused.quotes, 0, 'a refusal quotes nothing');
  });

  it('explains the first stop in a paragraph, and names a concept on the next, where the question box is gone (1440x900)', async () => {
    const first = await panel();
    assert.equal(first.title, first.firstTitle, 'the panel is on the first stop');
    assert.ok(first.body, 'the first stop has its paragraph (.run-body)');
    assert.equal(first.termShown, false, 'the first stop sets the scene: it has no term of its own');
    assert.ok(first.askShown, 'the question box shows on the first stop');

    // arrow keys typed into a field stay in the field, so let go of the question box first
    await page.evaluate(() => document.activeElement?.blur?.());
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(
      (was) => {
        const now = document.querySelector('.run-title')?.textContent.trim();
        return !!now && now !== was;
      },
      first.title,
      { timeout: SLOW, polling: 250 },
    );
    const next = await panel();
    assert.notEqual(next.title, first.title, 'ArrowRight moves the panel to the next stop');
    assert.ok(next.termShown && next.term, `the next stop names its concept (.run-term on "${next.title}")`);
    assert.ok(next.body, 'and has its paragraph');
    assert.equal(next.askShown, false, 'the question box is hidden after the first stop');
  });

  it('keeps the labels pinned to the model off one another and inside the screen (390x844)', async () => {
    // a phone is where they are most crowded; these stops pin two or three labels each
    await page.setViewportSize({ width: 390, height: 844 });
    for (const id of ['spec-bonus', 'cap-door', 'lineage', 'mcp', 'product']) {
      const i = await page.evaluate((stop) => {
        const k = window.__run.beats.findIndex((b) => b.id === stop);
        window.__run.goto(k);
        return k;
      }, id);
      assert.ok(i >= 0, `there is a stop called ${id}`);
      const clear = (n) => {
        // not before the panel has reached this stop: until then the labels are the last stop's
        if (!document.querySelector('.run-text > .visually-hidden')?.textContent.trim().startsWith(`Stop ${n} of`)) return false;
        const boxes = [...document.querySelectorAll('.run-tag.is-on')].filter((e) => getComputedStyle(e).visibility !== 'hidden').map((e) => e.getBoundingClientRect());
        if (boxes.length < 2) return false;
        for (let a = 0; a < boxes.length; a++) {
          if (boxes[a].left < 0 || boxes[a].right > innerWidth || boxes[a].top < 0) return false;
          for (let b = a + 1; b < boxes.length; b++) {
            if (boxes[a].left < boxes[b].right && boxes[b].left < boxes[a].right && boxes[a].top < boxes[b].bottom && boxes[b].top < boxes[a].bottom) return false;
          }
        }
        return true;
      };
      await page.waitForFunction(clear, i + 1, { timeout: 60000, polling: 250 }).catch(() => assert.fail(`labels overlap or leave the screen at stop "${id}"`));
    }
    await page.setViewportSize(DESKTOP);
  });

  it('closes the lane into a circuit: Next on the last stop rolls on round to the first (1440x900)', async () => {
    const n = await page.evaluate(() => {
      window.__run.goto(window.__run.beats.length - 1);
      return window.__run.beats.length;
    });
    await page.waitForFunction((k) => document.querySelector('.run-text > .visually-hidden')?.textContent.trim().startsWith(`Stop ${k} of`), n, { timeout: SLOW, polling: 250 });
    const end = await page.evaluate(() => window.__run.s);
    await page.click('.run-nav .run-next');
    // forwards, past the end of the route and onto the way back: not a rewind
    await page.waitForFunction((was) => window.__run.s > was + 2, end, { timeout: SLOW, polling: 50 });
    await page.waitForFunction(() => Math.abs(window.__run.s - window.__run.beats[0].s) < 0.05, null, { timeout: SLOW, polling: 250 });
    const back = await panel();
    assert.equal(back.title, back.firstTitle, 'the panel is on the first stop again');
    assert.ok((await page.textContent('.run-text > .visually-hidden')).trim().startsWith('Stop 1 of'), 'the panel reads stop 1');
  });

  it('plays the tour hands-free, and hands the pace back when the text is touched (1440x900)', async () => {
    await page.evaluate(() => window.__run.goto(1));
    await page.waitForFunction(() => document.querySelector('.run-text > .visually-hidden')?.textContent.trim().startsWith('Stop 2 of'), null, { timeout: SLOW, polling: 250 });
    const play = page.locator('.run-nav .run-play');
    assert.equal(await play.getAttribute('aria-pressed'), 'false');
    await play.click();
    assert.equal(await play.getAttribute('aria-pressed'), 'true');
    assert.equal(await play.getAttribute('aria-label'), 'Pause the tour');
    // it waits at the stop (the Next button fills), then goes on by itself
    await page.waitForFunction(() => Number(document.querySelector('.run-nav .run-next').style.getPropertyValue('--wait')) > 0.1, null, { timeout: SLOW, polling: 100 });
    await page.waitForFunction(() => document.querySelector('.run-text > .visually-hidden')?.textContent.trim().startsWith('Stop 3 of'), null, { timeout: SLOW, polling: 250 });
    await page.click('.run-body');
    assert.equal(await play.getAttribute('aria-pressed'), 'false', 'reading the panel pauses the tour');
    assert.equal(await page.evaluate(() => document.querySelector('.run-nav .run-next').style.getPropertyValue('--wait')), '0');
  });

  it('plays a stop again when the model is clicked: the request rewinds and comes back in (1440x900)', async () => {
    const at = await page.evaluate(() => {
      const r = window.__run;
      const i = r.beats.findIndex((b) => b.id === 'model');
      r.goto(i);
      return { i, s: r.beats[i].s };
    });
    await page.waitForFunction((k) => document.querySelector('.run-text > .visually-hidden')?.textContent.trim().startsWith(`Stop ${k} of`), at.i + 1, { timeout: SLOW, polling: 250 });
    await page.mouse.click(1000, 520);
    await page.waitForFunction((stop) => window.__run.s < stop - 3, at.s, { timeout: SLOW, polling: 50 });
    await page.waitForFunction((stop) => Math.abs(window.__run.s - stop) < 0.05, at.s, { timeout: SLOW, polling: 250 });
    assert.ok((await page.textContent('.run-text > .visually-hidden')).trim().startsWith(`Stop ${at.i + 1} of`), 'the panel stays on the stop');
  });

  it('draws back to the whole table at the last stop, names its five parts, and a name goes to its part (1440x900)', async () => {
    const n = await page.evaluate(() => {
      window.__run.goto(window.__run.beats.length - 1);
      return window.__run.beats.length;
    });
    await page.waitForFunction((k) => document.querySelector('.run-text > .visually-hidden')?.textContent.trim().startsWith(`Stop ${k} of`), n, { timeout: SLOW, polling: 250 });
    // a moment after the request comes to rest: the whole table, with the parts named on it
    const wide = () => document.querySelector('[data-world]').classList.contains('is-wide');
    await page.waitForFunction(wide, null, { timeout: SLOW, polling: 250 });
    const parts = () => [...document.querySelectorAll('.run-part.is-on')].filter((e) => getComputedStyle(e).visibility !== 'hidden').map((e) => e.textContent.trim());
    await page.waitForFunction((count) => [...document.querySelectorAll('.run-part.is-on')].filter((e) => getComputedStyle(e).visibility !== 'hidden').length === count, 5, { timeout: SLOW, polling: 250 });
    assert.deepEqual((await page.evaluate(parts)).sort(), ['Agents and tools', 'Evaluation', 'Inference', 'Product', 'Retrieval']);
    assert.equal(await page.getAttribute('.run-rail-map', 'aria-pressed'), 'true', 'the whole-table button shows that it is on');
    // a part's name is the way to its first stop
    const first = await page.evaluate(() => window.__run.beats.findIndex((b) => b.district === 3));
    await page.evaluate(() => [...document.querySelectorAll('.run-part.is-on')].find((e) => e.textContent.includes('Agents')).click());
    await page.waitForFunction((k) => !document.querySelector('[data-world]').classList.contains('is-wide') && Math.abs(window.__run.s - window.__run.beats[k].s) < 0.05, first, { timeout: SLOW, polling: 250 });
    assert.ok((await page.textContent('.run-text > .visually-hidden')).trim().startsWith(`Stop ${first + 1} of`), 'the panel is on the first stop of that part');
  });

  it('draws the picture on the same grid of pixels as the screen at every size (the ink lines depend on it)', async () => {
    // The finish reads the picture's depth pixel by pixel. If the picture and the canvas were
    // rounded to different sizes (as at these scales they once were), every flat surface was
    // shaded as if it were an edge.
    for (const [width, height] of [
      [1366, 768],
      [1281, 801],
      [412, 915],
    ]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(([w, hh]) => window.__run.stage.width === w && window.__run.stage.height === hh, [width, height], { timeout: SLOW, polling: 100 });
      for (const scale of [1, 0.85, 0.7225]) {
        const sizes = await page.evaluate(async (k) => {
          const st = window.__run.stage;
          st.scale = k;
          st.applyRatio();
          // (the depth texture takes its new size when the picture is next drawn)
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const c = st.renderer.domElement;
          return { canvas: [c.width, c.height], picture: [st.rt.width, st.rt.height], depth: [st.rt.depthTexture.image.width, st.rt.depthTexture.image.height] };
        }, scale);
        assert.deepEqual(sizes.picture, sizes.canvas, `picture and canvas differ at ${width}x${height}, scale ${scale}`);
        assert.deepEqual(sizes.depth, sizes.canvas, `depth and canvas differ at ${width}x${height}, scale ${scale}`);
      }
    }
    await page.evaluate(() => {
      window.__run.stage.scale = 1;
      window.__run.stage.applyRatio();
    });
    await page.setViewportSize(DESKTOP);
  });

  it('ran without console errors, failed or third-party requests, or CSP violations', async () => {
    const problems = await p.collect();
    assert.deepEqual(problems, [], `problems on the page:\n  ${problems.join('\n  ')}`);
  });
});
