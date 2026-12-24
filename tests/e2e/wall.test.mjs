/**
 * The page in 3D, on the built site: every instrument is built and drawn at a desktop's and at
 * a phone's size, the words and the solid letters agree, the controls work, and the page stands
 * still when it is asked to.
 *
 * ?wall=low draws it in software at the lowest quality. That is slow, so the tests wait for
 * frames, not for time, and run an instrument ahead without drawing (see hurry and bring in
 * harness.mjs).
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { bring, decodePng, diffFraction, drawn, frames, hurry, imageStats, openPage, OUT, pose, printed, rigs, SLOW, startHarness, ticks, undrawn } from './harness.mjs';

const SCREENS = `${OUT}/screens`;
mkdirSync(SCREENS, { recursive: true });

let h;
before(async () => {
  h = await startHarness();
});
after(async () => {
  await h?.close();
});

async function open(opts, fast = true) {
  const p = await openPage(h, opts);
  await p.page.goto(`${h.base}?wall=low`, { waitUntil: 'load' });
  await drawn(p.page);
  await (fast ? hurry : frames)(p.page);
  return p;
}
async function clean(p) {
  const problems = await p.collect();
  await p.close();
  assert.deepEqual(problems, [], `problems on the page:\n  ${problems.join('\n  ')}`);
}
/** Presses a button. (That takes several frames, which need not be drawn.) */
const press = (page, name) => undrawn(page, () => page.getByRole('button', { name }).click());
/** A picture of one part of the window. */
const picture = (page, sel, path) =>
  undrawn(page, async () => {
    const box = await page.locator(sel).first().boundingBox();
    const { width, height } = page.viewportSize();
    const x = Math.max(0, box.x);
    const y = Math.max(0, box.y);
    return decodePng(await page.screenshot({ path, clip: { x, y, width: Math.min(width - x, box.width), height: Math.min(height - y, box.height) } }));
  });
/** These run on past the left edge of the window: the rail of the words, the shaft of the career, the last sentence. */
const PAST = ['model', 'path', 'end'];
/** The rim of the window beside an instrument at the left: a quarter of the margin, under the bar. */
const rim = (page, name) =>
  undrawn(page, async () => {
    const box = await page.locator(`[data-rig="${name}"]`).boundingBox();
    if (PAST.includes(name) || box.x > 100) return null;
    const y = Math.max(110, box.y);
    const height = Math.min(page.viewportSize().height, box.y + box.height) - y;
    return decodePng(await page.screenshot({ clip: { x: 0, y, width: Math.floor(box.x / 4), height } }));
  });

for (const [label, opts, which, atLeast] of [
  ['desktop 1280x800', { viewport: { width: 1280, height: 800 } }, '[data-rig]', 33],
  // (one pixel per CSS pixel: a ninth of the work of a phone's own screen, in the same layout.
  // Those in the labs look the same on every screen)
  ['phone 390x844', { viewport: { width: 390, height: 844 }, mobile: true, dpr: 1 }, '[data-rig]:not(.slot-s)', 14],
]) {
  describe(`the page in 3D (${label})`, () => {
    let p;
    let page;
    before(async () => {
      p = await open(opts, false);
      page = p.page;
    });
    after(async () => {
      await p?.ctx.close().catch(() => {});
    });

    it('draws the name in solid letters where the text is', async () => {
      assert.equal(await page.getByRole('heading', { level: 1 }).textContent(), 'Pavan Reddy Mogili');
      await undrawn(page, () => page.screenshot({ path: `${SCREENS}/first-${label.split(' ')[1]}.png` }));
      const name = imageStats(await picture(page, '#name'));
      assert.ok(name.std > 25, `the letters stand out from the wall (spread ${name.std.toFixed(1)})`);
      // the text underneath is still there to be read, found and selected, but not painted twice
      assert.equal(await page.locator('#name').evaluate((el) => getComputedStyle(el).color), 'rgba(0, 0, 0, 0)');
      const off = await page.evaluate(() => {
        const box = document.querySelector('main').getBoundingClientRect();
        return Math.max(...window.wall.raised.map((r) => Math.abs(r.top - (r.el.getBoundingClientRect().top - box.top))));
      });
      assert.ok(off < 1, `letters are ${off}px off their text`);
    });

    it('cuts the signs of the contact keys out of steel, and puts them where the links have them', async () => {
      await undrawn(page, async () => {
        for (const [sel, n] of [['.profiles', 3], ['.ways', 3]]) {
          await page.locator(`${sel} .key`).first().evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await ticks(page);
          const keys = await page.evaluate((list) => {
            const { left, top } = document.querySelector('main').getBoundingClientRect();
            return window.wall.keys.keys.filter((k) => k.el.closest(list)).map((k) => {
              const r = k.el.querySelector('.mark').getBoundingClientRect();
              const { position, visible, geometry } = k.mark.part;
              return {
                name: k.el.ariaLabel || k.el.textContent.trim(),
                off: Math.hypot(position.x - (r.left - left + r.width / 2), -position.y - (r.top - top + r.height / 2)),
                corners: geometry.attributes.position.count,
                visible,
                painted: getComputedStyle(k.el).color,
              };
            });
          }, sel);
          assert.equal(keys.length, n, `${sel}: ${keys.length} of the ${n} keys have a sign`);
          for (const k of keys) {
            assert.ok(k.name.length > 3, `a key in ${sel} has no name`);
            assert.ok(k.visible && k.corners > 100 && k.off < 1, `${k.name}: ${k.corners} corners, ${k.off.toFixed(1)}px off${k.visible ? '' : ', not shown'}`);
            assert.equal(k.painted, 'rgba(0, 0, 0, 0)', `${k.name} is painted twice`);
          }
        }
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      });
    });

    it('keeps the controls clear of what they control', async () => {
      await page.waitForSelector('[data-panel]:not([hidden])', { timeout: SLOW });
      const [slot, panel, caption] = await page.evaluate(() =>
        ['.slot-model', '[data-panel]', '.machine figcaption'].map((s) => document.querySelector(s).getBoundingClientRect().toJSON()),
      );
      // on a wide page they have a place of their own in it, on a narrow one they stand below it
      if (opts.viewport.width < 1180) assert.ok(panel.top >= slot.bottom, `they begin ${slot.bottom - panel.top}px too high`);
      assert.ok(caption.top >= panel.bottom, `they end ${panel.bottom - caption.top}px too low`);
    });

    it('keeps every instrument and heading at its place in the text', async () => {
      const off = () =>
        page.evaluate(() => {
          const box = document.querySelector('main').getBoundingClientRect();
          const gaps = [
            ...window.wall.slots.filter((s) => s.w).map((s) => [s.name, s.y, s.el]),
            ...window.wall.raised.map((r) => [r.el.textContent, r.top, r.el]),
          ].map(([name, y, el]) => [name, y - (el.getBoundingClientRect().top - box.top)]);
          return { n: gaps.length, wrong: gaps.filter(([, d]) => Math.abs(d) > 1).map(([name, d]) => `${name} is ${d.toFixed(1)}px off`) };
        });
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      await undrawn(page, async () => {
        for (let y = 0; y < height; y += opts.viewport.height) {
          await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
          await ticks(page);
          const { n, wrong } = await off();
          assert.ok(n >= 30, `${n} of them are compared`);
          assert.deepEqual(wrong, [], `at ${y}px`);
        }
        // opening a saved case moves everything below it
        await page.evaluate(() => (document.querySelector('#plandesk-demo details:last-of-type').open = true));
        await ticks(page);
        assert.deepEqual((await off()).wrong, [], 'after a case was opened');
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      });
    });

    it('has a lift in the margin that goes down the window as the page is read', async () => {
      const at = async (share) => {
        await page.evaluate((s) => scrollTo({ top: s * (document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }), share);
        await ticks(page);
        // (it has some weight, so it arrives a moment later)
        await page.waitForFunction(() => window.wall.slots.find((s) => s.name === 'lift').resting, null, { timeout: SLOW, polling: 60 });
        return page.evaluate(() => {
          const { y, kit } = window.wall.slots.find((s) => s.name === 'lift');
          const carriage = kit.root.children.at(-1).children.find((c) => !c.geometry);
          const top = document.querySelector('main').getBoundingClientRect().top + y + kit.h / 2 - carriage.position.y;
          let half = 0;
          for (const { geometry } of carriage.children) for (let i = 1; i < (geometry?.attributes.position.array.length ?? 0); i += 3) half = Math.max(half, geometry.attributes.position.array[i]);
          const bars = [...document.querySelectorAll('.bar, .sections')].map((el) => el.getBoundingClientRect().bottom);
          return { share: top / innerHeight, half, clear: top - half - Math.max(...bars) };
        });
      };
      await undrawn(page, async () => {
        await page.waitForFunction(() => window.wall.slots.find((s) => s.name === 'lift').state === 'ready', null, { timeout: SLOW, polling: 60 });
        const { half, clear } = await at(0);
        assert.ok(half > 12 && clear > 4, `the whole of it (${Math.round(2 * half)}px) is in sight at first, ${Math.round(clear)}px below the bar`);
        // (from where the row of links below the bar has gone up with the page)
        const [top, middle, bottom] = [await at(0.003), await at(0.5), await at(1)].map((q) => q.share);
        assert.ok(top > 0.05 && top < 0.3 && Math.abs(middle - (top + bottom) / 2) < 0.01 && bottom > 0.8 && bottom < 0.98, `it stands at ${[top, middle, bottom].map((q) => q.toFixed(2))} of the window`);
        await at(0);
        // a mouse can draw it along, and the page with it
        const grip = page.locator('.lift-grip');
        assert.equal(await grip.count(), opts.mobile ? 0 : 1);
        if (!opts.mobile) {
          const { x, y, width, height } = await grip.boundingBox();
          await page.mouse.move(x + width / 2, y + height / 2);
          await page.mouse.down();
          await page.mouse.move(x + width / 2, y + height / 2 + 100);
          await page.mouse.up();
          await page.mouse.move(1, 1);
          assert.ok((await page.evaluate(() => scrollY)) > 1000, 'the page follows the lift');
        }
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      });
    });

    it('builds and draws every instrument', async () => {
      await hurry(page);
      const names = await rigs(page, which);
      assert.ok(names.length >= atLeast, `${names.length} instruments`);
      const failed = [];
      const rims = [];
      for (const name of names) {
        const state = await bring(page, name, 6);
        if (state !== 'ready') {
          failed.push(`${name} is ${state}`);
          continue;
        }
        const s = imageStats(await picture(page, `[data-rig="${name}"]`, `${SCREENS}/${label.split(' ')[0]}-${name}.png`));
        // a bare wall has a spread of about 2 and a handful of colors
        if (s.std < 10 || s.colors < 40) failed.push(`${name} looks empty (spread ${s.std.toFixed(1)}, ${s.colors} colors)`);
        // what stands far out of the wall is seen farther out: it has to stay in the window
        const bare = await rim(page, name);
        if (bare) rims.push(imageStats(bare).std);
        if (rims.at(-1) > 6) failed.push(`${name} comes too near to the edge of the window (spread ${rims.pop().toFixed(1)})`);
      }
      assert.ok(rims.length > 6, `${rims.length} instruments stand at the left edge`);
      assert.deepEqual(failed, []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'horizontal overflow');
      const buttons = await page.evaluate(() => [...document.querySelectorAll('[data-parts]')].map((el) => el.ariaLabel));
      assert.ok(buttons.length > 9, `${buttons.length} buttons explain parts`);
      assert.deepEqual(buttons.filter((name, i) => buttons.indexOf(name) < i), [], 'each has a name of its own');
    });

    it('raises the names of the career on their plates', async () => {
      assert.equal(await bring(page, 'path', 6), 'ready');
      const orgs = page.locator('.path .org');
      const n = await orgs.count();
      assert.ok(n >= 4, `${n} names`);
      for (let i = 0; i < n; i++) {
        const org = orgs.nth(i);
        assert.equal(await org.evaluate((el) => getComputedStyle(el).color), 'rgba(0, 0, 0, 0)');
        await org.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await frames(page);
        await org.evaluate((el) => (el.id = 'org-now'));
        const s = imageStats(await picture(page, '#org-now'));
        await org.evaluate((el) => el.removeAttribute('id'));
        assert.ok(s.std > 14, `${await org.textContent()} cannot be read (spread ${s.std.toFixed(1)})`);
      }
    });

    it('keeps every label that is shown when the lettering runs out of room', async () => {
      const r = await page.evaluate(() => {
        const { labels } = window.wall.stage;
        const place = (q) => q.placed && [q.u0, q.v0, q.u1, q.v1].join();
        const shown = new Map([...labels.made.values()].filter((q) => q.users > 0).map((q) => [q, place(q)]));
        const used = labels.used;
        for (let i = 0; i < 5000; i++) labels.get(`revision ${i}`, 600, 0, 12).hold().drop();
        // the spots of a row lie side by side, from end to end
        let gaps = 0;
        for (const { spots } of labels.shelves) {
          let x = 0;
          for (const q of spots) {
            if (q.x !== x) gaps++;
            x += q.w;
          }
          if (x !== 2048) gaps++;
        }
        return { used, shown: shown.size, moved: [...shown].filter(([q, at]) => !at || place(q) !== at).map(([q]) => q.text), gaps };
      });
      assert.ok(r.shown > 100, `${r.shown} labels are shown`);
      assert.deepEqual(r.moved, []);
      assert.equal(r.gaps, 0);
      assert.ok(r.used < 0.6, `they take ${(r.used * 100).toFixed(0)}% of the room`);
      await frames(page);
    });

    it('raised nothing on the page', async () => {
      assert.deepEqual(await p.collect(), []);
    });
  });
}

/**
 * Waits until the page draws nothing more. (Soft movements take a second or two to end. In
 * software that would be minutes of pictures, so all but the last are left out.)
 */
async function rest(page) {
  const still = () => page.waitForFunction(() => !window.wall.running, null, { timeout: SLOW, polling: 100 });
  await undrawn(page, still);
  await frames(page, 1);
  await still();
}

describe('the controls', () => {
  it('pause the language model, change its term and set its temperature, by keyboard', async () => {
    const p = await open({ viewport: { width: 1280, height: 800 } });
    const { page } = p;
    await page.waitForSelector('[data-panel]:not([hidden])', { timeout: SLOW });
    const pause = page.locator('[data-model-pause]');
    await pause.focus();
    await page.keyboard.press('Enter');
    assert.equal(await pause.textContent(), 'Resume');
    await page.keyboard.press('Space');
    assert.equal(await pause.textContent(), 'Pause');
    const heat = page.getByRole('slider', { name: 'Temperature' });
    assert.equal(await heat.inputValue(), '0');
    await heat.focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('[data-model-heat-value]').textContent(), '0.2');
    await press(page, 'Next term');
    await frames(page);
    await clean(p);
  });

  it('explain a part that is pointed at in the place of the lines, and give the place back', async () => {
    const point = (name) =>
      page.evaluate((n) => {
        const s = window.wall.slots.find((q) => q.name === n);
        const { eye } = s.frame;
        const part = s.kit.parts.find((r) => r.w > 0);
        const page = document.querySelector('.page').getBoundingClientRect();
        const out = eye.z / (eye.z - part.z);
        const at = (v, e) => (e + (v - e) * out) * s.kit.scale;
        return { x: page.left + s.cx + at(part.x, eye.x), y: page.top + s.cy - at(part.y, eye.y), name: part.name };
      }, name);
    // what can be read under an instrument: the explanation, or the lines
    const read = (name) =>
      page.evaluate((n) => {
        const { figure } = window.wall.slots.find((q) => q.name === n);
        const seen = (el) => el && getComputedStyle(el).opacity;
        const words = document.querySelector('.tells');
        const r = words?.getBoundingClientRect();
        return { words: seen(words), says: words?.textContent, lines: seen(figure.querySelector('figcaption')), inside: !!r && r.top >= 0 && r.bottom <= innerHeight, page: document.documentElement.scrollHeight };
      }, name);
    const shows = (name, words) =>
      page.waitForFunction(
        ([n, w]) => {
          const { figure } = window.wall.slots.find((q) => q.name === n);
          const el = document.querySelector('.tells');
          return w ? el && getComputedStyle(el).opacity === '1' : !el && getComputedStyle(figure.querySelector('figcaption')).opacity === '1';
        },
        [name, words],
        { timeout: SLOW, polling: 100 },
      );
    const tempo = (name) => page.evaluate((n) => window.wall.slots.find((q) => q.name === n).tempo, name);
    let p = await open({ viewport: { width: 1280, height: 800 } });
    let { page } = p;
    for (const name of ['plandesk', 'request']) {
      await bring(page, name, 2);
      await frames(page, 2);
      const before = await read(name);
      const at = await point(name);
      await page.mouse.move(at.x, at.y);
      await shows(name, true);
      const during = await read(name);
      assert.ok(during.says.startsWith(`${at.name}. `), during.says);
      assert.ok((await tempo(name)) < 0.9, `${name} slows down for the reader`);
      assert.equal(during.lines, '0', `${name}: the lines have made room`);
      assert.equal(during.page, before.page, `${name}: nothing on the page moves for it`);
      // Escape sends it away while the pointer rests, and a second time does not call it back
      if (name === 'request') await page.keyboard.press('Escape');
      else await page.mouse.move(2, 2);
      await shows(name, false);
      if (name === 'request') {
        await page.keyboard.press('Escape');
        const slow = await tempo(name);
        await frames(page, 6);
        await shows(name, false);
        assert.ok((await tempo(name)) > slow, 'and goes on at its own pace');
      }
    }
    // whatever passes under the bar is not pointed at
    await page.mouse.move(640, 20);
    assert.equal(await page.evaluate(() => window.wall.pointer.over), false, 'the pointer is on the bar');
    // by keyboard, one part after another
    const parts = await page.evaluate(() => window.wall.slots.find((q) => q.name === 'request').kit.parts.filter((r) => r.w > 0).map((r) => r.name));
    const step = page.locator('[data-rig="request"] [data-parts]');
    await step.focus();
    for (const part of parts.slice(0, 2)) {
      await page.keyboard.press('Enter');
      await page.waitForFunction((n) => document.querySelector('.tells.is-on')?.textContent.startsWith(`${n}. `), part, { timeout: SLOW, polling: 100 });
    }
    assert.ok((await step.boundingBox()).height >= 44, 'the button is seen while the keyboard is on it');
    assert.equal(await step.getAttribute('aria-label'), 'Explain the next part of More projects');
    await page.keyboard.press('Tab');
    await shows('request', false);
    await clean(p);
    // an instrument that fills the window of a phone: the words are in the window all the same
    p = await open({ viewport: { width: 390, height: 664 }, mobile: true, dpr: 1 });
    ({ page } = p);
    await bring(page, 'model', 2);
    await frames(page, 2);
    const at = await point('model');
    await page.touchscreen.tap(at.x, at.y);
    await shows('model', true);
    const during = await read('model');
    assert.ok(during.says.startsWith(`${at.name}. `) && during.inside, `${JSON.stringify(during)}`);
    await clean(p);
  });

  it('hold the language model where it is, also when the window changes', async () => {
    const p = await open({ viewport: { width: 1280, height: 800 } });
    const { page } = p;
    await bring(page, 'model', 3);
    const pause = page.locator('[data-model-pause]');
    await pause.click();
    await rest(page);
    const still = async (when) => {
      const was = await pose(page, 'model');
      await page.evaluate(() => window.wall.skip('model', 3));
      assert.equal(await pose(page, 'model'), was, `it went on ${when}`);
      assert.equal(await pause.textContent(), 'Resume', when);
    };
    await still('after Pause');
    // in another width it is built again
    await page.setViewportSize({ width: 1180, height: 800 });
    await frames(page, 2);
    await bring(page, 'model');
    await rest(page);
    await still('in a narrower window');
    const was = await pose(page, 'model');
    await pause.click();
    assert.equal(await pause.textContent(), 'Pause');
    await page.evaluate(() => window.wall.skip('model', 3));
    assert.notEqual(await pose(page, 'model'), was, 'it goes on when it is told to');
    await clean(p);
  });

  it('switch the lights of the whole wall', async () => {
    const p = await open({ viewport: { width: 900, height: 700 } });
    const { page } = p;
    const light = async () => imageStats(await picture(page, 'body')).mean;
    const night = await light();
    await press(page, 'Day colors');
    await frames(page, 3);
    const day = await light();
    assert.ok(day > 170 && night < 90, `day ${day.toFixed(0)}, night ${night.toFixed(0)}`);
    // on paper there is no wall: the words that were drawn as solids are printed
    await page.emulateMedia({ media: 'print' });
    assert.deepEqual(await printed(page), []);
    await clean(p);
  });
});

describe('less motion', () => {
  it('is one press away, and so is all of it again', async () => {
    const p = await open({ viewport: { width: 900, height: 700 } });
    const { page } = p;
    await bring(page, 'model', 2);
    await press(page, 'Pause all motion');
    await rest(page);
    assert.equal(await page.locator('[data-model-pause]').isVisible(), false, 'there is nothing left to pause');
    // the keys still work: the next definition, finished
    const words = () => picture(page, '[data-rig="model"]');
    const first = await words();
    await press(page, 'Next term');
    await frames(page);
    await rest(page);
    assert.ok(diffFraction(first, await words()) > 0.01, 'the next term is on the rail');
    await press(page, 'Play all motion');
    const from = await page.evaluate(() => window.wall.frames);
    await page.waitForFunction((n) => window.wall.frames > n + 8, from, { timeout: SLOW, polling: 100 });
    await clean(p);
  });

  it('shows every instrument finished, and then draws nothing more', async () => {
    const p = await open({ viewport: { width: 900, height: 700 }, reducedMotion: 'reduce' });
    const { page } = p;
    for (const name of ['model', 'plandesk', 'retrieval', 'servegate']) {
      await bring(page, name);
      await rest(page);
      const from = await page.evaluate(() => window.wall.frames);
      const a = decodePng(await page.screenshot());
      await page.waitForTimeout(1500);
      const b = decodePng(await page.screenshot());
      assert.equal(await page.evaluate(() => window.wall.frames), from, `${name}: frames were drawn with nothing to show`);
      assert.ok(diffFraction(a, b) < 0.001, `${name} moved`);
    }
    await clean(p);
  });
});

describe('sound', () => {
  it('is off until somebody asks for it, and goes when it is told to', async () => {
    const count = () => {
      window.heard = { contexts: 0, struck: 0, audio: null };
      window.AudioContext = class extends window.AudioContext {
        constructor(...a) {
          super(...a);
          window.heard.contexts++;
          window.heard.audio = this;
        }
      };
      const { start } = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function (...a) {
        if (!this.loop) window.heard.struck++;
        return start.apply(this, a);
      };
    };
    const p = await openPage(h, { viewport: { width: 900, height: 700 }, init: [count] });
    const { page } = p;
    await page.goto(`${h.base}?wall=low`, { waitUntil: 'load' });
    await drawn(page);
    await hurry(page);
    await bring(page, 'model', 2);
    assert.equal(await page.evaluate(() => window.heard.contexts), 0, 'nothing is made before the click');
    // the line is down just then: the button says so, and the next press asks again. Two things have
    // to come: what plays the sounds, and what they are made of
    const files = [/\/sound-[^/]*\.js$/, /\/recordings-[^/]*\.bin$/];
    for (const [i, file] of files.entries()) {
      await page.route(file, (route) => route.abort());
      await page.getByRole('button', { name: 'Turn sound on' }).click();
      await page.waitForFunction((n) => window.heard.contexts === n && window.heard.audio.state === 'closed', i + 1, { timeout: SLOW, polling: 100 });
      await page.unroute(file);
    }
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    // the press itself is heard first, and then the instrument in the window (about once a second)
    await page.waitForFunction(() => window.heard.struck > 2 && window.heard.audio.state === 'running', null, { timeout: SLOW, polling: 100 });
    await page.getByRole('button', { name: 'Mute all sound' }).click();
    await page.waitForFunction(() => window.heard.audio.state === 'suspended', null, { timeout: SLOW, polling: 100 });
    const struck = await page.evaluate(() => window.heard.struck);
    await frames(page, 6);
    assert.deepEqual(await page.evaluate(() => [window.heard.contexts, window.heard.struck]), [files.length + 1, struck]);
    const problems = (await p.collect()).filter((s) => !/sound-|recordings-|the sounds could not be fetched|ERR_FAILED/.test(s));
    await p.close();
    assert.deepEqual(problems, []);
  });

  /** Opens the page and waits until the sign hangs there. (It swings a little, so it is pressed where it is just now.) */
  const signed = async (init) => {
    const p = await openPage(h, { viewport: { width: 700, height: 700 } });
    const { page } = p;
    const sign = page.locator('[data-offer]');
    await init?.(page);
    await page.goto(`${h.base}?wall=low&ask`, { waitUntil: 'load' });
    await sign.waitFor({ timeout: SLOW });
    await hurry(page);
    const gone = async () => {
      // it goes by the clock, however slowly the page is drawn
      await sign.waitFor({ state: 'hidden', timeout: 15_000 });
      await page.waitForFunction(() => !window.wall.slots.some((s) => s.name === 'offer'), null, { timeout: 5000 });
      assert.equal(await page.locator('.hero').evaluate((el) => el.style.clipPath), '', 'the words under it are whole again');
    };
    return { p, page, sign, gone };
  };
  const hangs = async (page) => {
    await page.waitForFunction(() => window.wall.slots.find((s) => s.name === 'offer')?.state === 'ready', null, { timeout: SLOW, polling: 60 });
    await page.evaluate(() => window.wall.skip('offer', 3));
  };
  /** Is the sign in the way of what lies behind it? */
  const covers = (page) =>
    page.evaluate(() => {
      const r = document.querySelector('[data-offer]').getBoundingClientRect();
      return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('[data-offer]');
    });

  it('is offered by a sign, which leaves right after any answer and does not come back', async () => {
    for (const [answer, word] of [['yes', 'Mute'], ['no', 'Sound'], ['a press beside it', 'Sound'], ['reading on', 'Sound'], ['the next key', 'Sound']]) {
      const { p, page, sign, gone } = await signed();
      if (answer === 'yes') {
        assert.equal(await covers(page), false, 'on its way down it is not in the way');
        await page.mouse.click(4, 420);
        assert.ok(await sign.isVisible(), 'a touch of the page is not an answer yet');
      }
      await hangs(page);
      if (answer === 'yes') {
        assert.equal(await covers(page), true, 'nothing behind it can be pressed by mistake');
        await page.emulateMedia({ media: 'print' });
        assert.deepEqual(await printed(page), []);
        await page.emulateMedia({ media: 'screen' });
        await hangs(page);
      }
      if (answer === 'reading on') await page.evaluate(() => scrollTo({ top: 2400, behavior: 'instant' }));
      else if (answer === 'the next key') {
        // past its two buttons, to what lies behind it
        await page.locator('[data-offer-no]').focus();
        await page.keyboard.press('Tab');
        assert.ok(await page.evaluate(() => !!document.activeElement.closest('main a, main button') && !document.activeElement.closest('[data-offer]')), 'the keyboard is caught in the sign');
      } else {
        const at = await page.evaluate((a) => {
          const r = document.querySelector(`[data-offer-${a}]`)?.getBoundingClientRect();
          return r ? [r.left + r.width / 2, r.top + r.height / 2] : [4, 420];
        }, answer.replace(/ .*/, ''));
        await page.mouse.click(...at);
        // (a phone that is turned just then does not call it back)
        if (answer === 'a press beside it') await page.setViewportSize({ width: 660, height: 700 });
      }
      await gone();
      assert.equal(await page.locator('[data-sound]').textContent(), word, `after ${answer}`);
      if (answer === 'no') {
        await page.reload({ waitUntil: 'load' });
        await drawn(page);
        await page.waitForTimeout(1600);
        assert.ok(await sign.isHidden(), 'it asks once in each tab');
      }
      await clean(p);
    }
  });

  it('calls the sign back when it is answered before it has come', async () => {
    let send;
    const late = new Promise((done) => (send = done));
    const { p, page, sign, gone } = await signed((page) => page.route(/\/offer-[^/]*\.js$/, (route) => late.then(() => route.continue())));
    assert.equal(await page.locator('[data-offer-no]').isVisible(), false, 'nobody gets to a button that is not there yet');
    await page.keyboard.press('Escape');
    await gone();
    send();
    await page.waitForTimeout(600);
    assert.ok(await sign.isHidden());
    assert.equal(await page.evaluate(() => window.wall.slots.some((s) => s.name === 'offer')), false);
    await clean(p);
  });

  it('keeps the sign away from somebody who is already at a key of the page', async () => {
    const p = await openPage(h, { viewport: { width: 700, height: 700 } });
    const { page } = p;
    let send;
    const late = new Promise((done) => (send = done));
    await page.route(/\/page-[^/]*\.js$/, (route) => late.then(() => route.continue()));
    await page.goto(`${h.base}?wall=low&ask`, { waitUntil: 'domcontentloaded' });
    // (without going there: it stays away from whoever reads on as well)
    await page.locator('.actions .key').first().evaluate((el) => el.focus({ preventScroll: true }));
    send();
    await drawn(page);
    await page.waitForTimeout(1600);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.ok(await page.locator('[data-offer]').isHidden());
    assert.equal(await page.evaluate(() => sessionStorage.getItem('asked')), null, 'it may ask another time');
    await clean(p);
  });
});

describe('while the wall is on its way', () => {
  it('shows a small picture of the first instrument, in the shape that the window needs', async () => {
    for (const [width, height, file, comes] of [[390, 844, 'model-phone-small.webp', true], [1280, 800, 'model-small.webp', false]]) {
      const p = await openPage(h, { viewport: { width, height }, dpr: 1 });
      const { page } = p;
      let send;
      const late = new Promise((done) => (send = done));
      await page.route(/\/page-[^/]*\.js$/, (route) => late.then(() => (comes ? route.continue() : route.abort())));
      const below = width < 640;
      await page.goto(`${h.base}?wall=low${below ? '#contact' : ''}`, { waitUntil: 'domcontentloaded' });
      const small = page.locator('[data-rig="model"] .sketch');
      const large = page.locator('[data-rig="model"] .still:not(.sketch)');
      if (below) {
        // (whoever comes in further down gets it when they go up)
        await page.waitForTimeout(1500);
        assert.equal(await small.count(), 0);
        await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      }
      await small.waitFor({ timeout: 10_000 });
      assert.ok((await small.getAttribute('src')).endsWith(`/${file}`), await small.getAttribute('src'));
      assert.ok(await small.evaluate((el) => el.naturalWidth > 300));
      assert.equal(await large.isVisible(), false);
      send();
      // either the instrument takes its place or, when there will be none, the large picture
      await small.waitFor({ state: 'detached', timeout: SLOW });
      assert.equal(await page.evaluate(() => document.documentElement.classList.contains('is-flat')), !comes);
      assert.equal(await large.isVisible(), !comes);
      const problems = (await p.collect()).filter((s) => comes || !/could not be drawn in 3D|ERR_FAILED/.test(s));
      await p.close();
      assert.deepEqual(problems, []);
    }
  });
});

describe('when the graphics fail', () => {
  it('goes back to the flat page, with its words and pictures', async () => {
    const p = await open({ viewport: { width: 1280, height: 800 } });
    const { page } = p;
    await page.locator('[data-sound]').click();
    await page.evaluate(() => window.wall.stage.gl.gl.getExtension('WEBGL_lose_context').loseContext());
    await page.waitForSelector('html.is-flat', { state: 'attached' });
    const s = await page.evaluate(() => ({
      solid: document.documentElement.classList.contains('is-solid'),
      canvas: document.querySelector('[data-wall]').hidden,
      loud: document.documentElement.hasAttribute('data-loud'),
      name: getComputedStyle(document.querySelector('#name')).color,
      still: document.querySelector('[data-rig="model"] .still').getBoundingClientRect().width > 100,
      parts: [...document.querySelectorAll('[data-parts]')].map((el) => el.getClientRects().length),
    }));
    assert.ok(s.parts.length > 0, 'an instrument was built');
    assert.deepEqual(s, { solid: false, canvas: true, loud: false, name: 'rgb(223, 226, 229)', still: true, parts: s.parts.map(() => 0) });
    assert.equal(await page.locator('[data-motion-switch]').isVisible(), false, 'nothing is left that could stand still');
    assert.equal(await page.locator('[data-sound]').isVisible(), false, 'or be heard');
    await clean(p);
  });

  it('shows the flat page when the driver refuses a shader', async () => {
    const refuse = () => {
      const { shaderSource } = WebGL2RenderingContext.prototype;
      WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
        shaderSource.call(this, shader, source.includes('uEnv') ? `${source}\nthis is no shader` : source);
      };
    };
    const p = await openPage(h, { viewport: { width: 1280, height: 800 }, init: [refuse] });
    const { page } = p;
    await page.goto(`${h.base}?wall=low`, { waitUntil: 'load' });
    await page.waitForSelector('html.is-flat', { state: 'attached', timeout: SLOW });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.flat), 'shader-refused');
    assert.equal(await page.locator('[data-rig="model"] .still').isVisible(), true);
    assert.equal(await page.locator('[data-motion-switch]').isVisible(), false);
    assert.equal(await page.locator('[data-sound]').isVisible(), false);
    // (the console says why, and that is all that went wrong)
    const problems = (await p.collect()).filter((s) => !/a shader was refused/.test(s));
    await p.close();
    assert.deepEqual(problems, []);
  });

  it('shows a picture of one instrument that breaks, and draws the others', async () => {
    const p = await openPage(h, { viewport: { width: 1280, height: 800 } });
    const { page } = p;
    const broken = (body) => (route) => route.fulfill({ contentType: 'text/javascript', body: `export default { size: [760, 560], ${body} };` });
    await page.route(/\/plandesk-[^/]*\.js$/, broken("build() { throw new Error('on purpose'); }"));
    await page.route(/\/lineages-[^/]*\.js$/, broken("build: () => ({ update() { throw new Error('on purpose'); } })"));
    await page.goto(`${h.base}?wall=low`, { waitUntil: 'load' });
    await drawn(page);
    for (const name of ['plandesk', 'lineages']) {
      await page.locator(`[data-rig="${name}"]`).scrollIntoViewIfNeeded();
      await page.waitForSelector(`[data-rig="${name}"].is-failed`, { state: 'attached', timeout: SLOW });
      assert.equal(await page.locator(`[data-rig="${name}"] .still`).isVisible(), true, `the picture of ${name}`);
    }
    assert.equal(await bring(page, 'turtledove', 2), 'ready');
    await frames(page);
    const problems = await p.collect();
    await p.close();
    assert.equal(problems.length, 2, problems.join('\n'));
    for (const s of problems) assert.match(s, /\[wall\] (plandesk|lineages) is shown as a picture/);
  });
});
