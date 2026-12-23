/**
 * How finely the wall is drawn, on machines that are made up: src/wall/pace.ts is fed the frame
 * times a display and a graphics processor of a given speed would produce.
 *
 *   node --test tests/pace.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pace } from '../src/wall/pace.ts';

/**
 * Runs `seconds` on a display that refreshes `hz` times a second. `cost(scale, t)` is how long
 * a frame takes to draw, in ms. Work that does not fit piles up, and the browser leaves out a
 * frame when it is a whole refresh behind.
 */
function run(pace, { hz = 60, seconds = 20, cost, every }) {
  const beat = 1000 / hz;
  let t = 0;
  let late = 0;
  let changes = 0;
  let last = 0;
  let sum = 0;
  while (t < seconds * 1000) {
    late = Math.max(0, late + cost(pace.scale, t / 1000) - beat);
    const skipped = Math.floor(late / beat);
    late -= skipped * beat;
    let ms = beat * (1 + skipped);
    ms = every ? every(ms, t / 1000) : ms;
    t += ms;
    const verdict = pace.frame(ms);
    if (verdict === 'change') changes++;
    if (verdict === 'stop') return { stopped: t / 1000, changes };
    if (t > (seconds - 5) * 1000) {
      last++;
      sum += ms;
    }
  }
  return { stopped: 0, changes, ms: sum / last };
}
/** a part of the work is the same at any resolution, the rest goes with the number of pixels */
const gpu = (fixed, pixels) => (scale) => fixed + pixels * scale ** 2;
/** the same for the page on a sharp screen, where the budget decides how many pixels there are. The
    light, two thirds of the work, goes with the scale, and edges and print with those pixels. */
const canvas = (pace, { width, height, dpr, budget }, fixed, full) => {
  const at = () => pace.ratio(dpr, width, height, budget);
  const most = at() ** 2;
  return () => fixed + (full - fixed) * ((2 * pace.scale ** 2 + at() ** 2 / most) / 3);
};

test('a fast machine keeps every pixel', () => {
  for (const hz of [60, 120, 144]) {
    const pace = new Pace();
    const r = run(pace, { hz, cost: gpu(2, 4) });
    assert.deepEqual([pace.scale, r.changes, r.stopped], [1, 0, 0]);
  }
});

test('a slower one draws fewer pixels until its frames are on time', () => {
  for (const [fixed, pixels] of [[4, 18], [4, 30], [6, 45]]) {
    const pace = new Pace();
    const r = run(pace, { seconds: 120, cost: gpu(fixed, pixels) });
    assert.equal(r.stopped, 0);
    assert.ok(r.ms < 19, `${r.ms.toFixed(1)} ms a frame`);
    // and not many fewer than it has to
    const could = Math.sqrt((1000 / 60 - fixed) / pixels);
    assert.ok(pace.scale > could * 0.78 && pace.scale < 1, `drawn at ${pace.scale.toFixed(2)}, could be ${could.toFixed(2)}`);
    // it settles: tries for more get rare
    assert.ok(r.changes < 16, `${r.changes} changes in two minutes`);
  }
});

test('on a sharp screen a step down is one as well, although the budget has cut the picture before', () => {
  for (const [width, height, budget] of [[1440, 1100, 5.2e6], [1920, 1280, 5.2e6], [2560, 1640, 8.4e6]]) {
    for (const full of [30, 40, 60]) {
      const pace = new Pace();
      const r = run(pace, { seconds: 60, cost: canvas(pace, { width, height, dpr: 2, budget }, 4, full) });
      const at = pace.ratio(2, width, height, budget);
      assert.equal(r.stopped, 0, `${width}x${height}, ${full} ms at first: gave up`);
      // (print stays legible: it never gets fewer pixels than the page has)
      assert.ok(at >= 1, `${width}x${height}, ${full} ms at first: ${at.toFixed(2)} pixels for each px`);
      assert.ok(r.ms < 21, `${width}x${height}, ${full} ms at first: ${r.ms.toFixed(1)} ms a frame in the end`);
    }
  }
});

test('a machine that is far behind is helped within a second or two', () => {
  for (const [fixed, pixels] of [[4, 60], [6, 110]]) {
    const pace = new Pace();
    const r = run(pace, { seconds: 2.6, cost: gpu(fixed, pixels) });
    const full = fixed + pixels;
    assert.ok(fixed + pixels * pace.scale ** 2 < full * 0.36, `${full} ms at first, ${(fixed + pixels * pace.scale ** 2).toFixed(0)} ms after ${2.6} s`);
    assert.ok(r.changes <= 3, `${r.changes} changes`);
  }
});

test('the odd long frame costs no resolution', () => {
  const pace = new Pace();
  const r = run(pace, { cost: gpu(3, 5), every: (ms, t) => (Math.floor(t / 0.4) !== Math.floor((t + ms / 1000) / 0.4) ? 140 : ms) });
  assert.deepEqual([pace.scale, r.changes], [1, 0]);
});

test('a phone that saves power keeps its pixels: it draws 30 frames a second in any case', () => {
  const pace = new Pace();
  const r = run(pace, { hz: 30, cost: gpu(3, 5) });
  assert.equal(pace.scale, 1);
  assert.equal(r.stopped, 0);
  assert.ok(r.changes <= 3, `${r.changes} changes`);
});

test('a slower machine on such a screen ends no coarser than it has to', () => {
  for (const full of [44, 50, 60, 80]) {
    const pace = new Pace();
    const r = run(pace, { hz: 30, seconds: 120, cost: gpu(4, full - 4) });
    // what still fits into the 33 ms this screen shows a picture for
    const could = Math.sqrt((1000 / 30 - 4) / (full - 4));
    assert.equal(r.stopped, 0);
    // (one picture in eight or so may come late, as on any other screen)
    assert.ok(r.ms < 39, `${full} ms at first: ${r.ms.toFixed(1)} ms a frame in the end`);
    assert.ok(pace.scale > could * 0.78, `${full} ms at first: drawn at ${pace.scale.toFixed(2)}, could be ${could.toFixed(2)}`);
  }
});

test('a display that only waits for whole refreshes is not taken for one that saves power', () => {
  // two steps in a row take the same time here, and the third is twice as fast
  const pace = new Pace();
  const cost = gpu(4, 36);
  const r = run(pace, { seconds: 60, cost: (scale) => Math.ceil(cost(scale) / (1000 / 60) - 1e-9) * (1000 / 60) });
  assert.ok(r.ms < 19, `${r.ms.toFixed(1)} ms a frame, drawn at ${pace.scale.toFixed(2)}`);
});

test('pixels come back when there is room again', () => {
  const pace = new Pace();
  run(pace, { seconds: 60, cost: (scale, t) => gpu(4, t < 6 ? 34 : 8)(scale) });
  assert.equal(pace.scale, 1);
});

test('a machine that cannot do this is let off soon', () => {
  // drawn in software
  const soft = run(new Pace(), { cost: () => 700 });
  assert.ok(soft.stopped > 0 && soft.stopped < 9, `after ${soft.stopped} s`);
  // slow at any resolution, and slow because of something other than pixels
  assert.ok(run(new Pace(), { seconds: 90, cost: gpu(60, 90) }).stopped > 0);
  assert.ok(run(new Pace(), { seconds: 90, cost: gpu(80, 0) }).stopped > 0);
});

test('one tab that comes back from the background is not a slow machine', () => {
  const pace = new Pace();
  const r = run(pace, { cost: gpu(3, 5), every: (ms, t) => (t > 5 && t < 5.02 ? 60000 : ms) });
  assert.deepEqual([pace.scale, r.stopped], [1, 0]);
});
