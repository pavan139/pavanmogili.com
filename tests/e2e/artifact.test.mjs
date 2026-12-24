/**
 * The site inside a sandboxed frame, as when a preview of it is opened on a Claude artifact
 * page: no cross-origin isolation, motion sensors blocked, and none of our own _headers.
 * tests/serve.mjs --artifact imitates that host; these tests run the page there.
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { bring, drawn, openPage, OUT, startHarness } from './harness.mjs';

const SCREENS = `${OUT}/screens`;
mkdirSync(SCREENS, { recursive: true });

let h;
before(async () => {
  h = await startHarness({ mode: 'artifact' });
});
after(async () => {
  await h?.close();
});

/** The host page's own warning about its sandbox flags is the host's, not the site's. */
const HOST_NOISE = /iframe which has both allow-scripts and allow-same-origin/;

describe('in a sandboxed frame', () => {
  for (const [label, opts] of [
    ['desktop 1280x800', { viewport: { width: 1280, height: 800 } }],
    ['phone 390x844', { viewport: { width: 390, height: 844 }, mobile: true, dpr: 1 }],
  ]) {
    it(`draws the page and an instrument in 3D (${label})`, async () => {
      const p = await openPage(h, opts);
      await p.page.goto(`${h.base}__artifact`, { waitUntil: 'load' });
      const el = await p.page.waitForSelector('#frame');
      const f = await el.contentFrame();
      await f.waitForLoadState('load');
      await drawn(f);
      assert.equal(await bring(f, 'plandesk', 6), 'ready');
      await p.page.screenshot({ path: `${SCREENS}/frame-${label.split(' ')[1]}.png` });
      const problems = (await p.collect()).filter((x) => !HOST_NOISE.test(x));
      await p.close();
      assert.deepEqual(problems, [], `problems on the page:\n  ${problems.join('\n  ')}`);
    });
  }
});
