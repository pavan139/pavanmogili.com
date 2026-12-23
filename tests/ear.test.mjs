/**
 * What the page hears of its moving parts (src/wall/ear.ts), on parts that are made up: each test
 * moves one the way an instrument would, sixty times a second, and looks at what was heard.
 *
 *   node --test tests/ear.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ear } from '../src/wall/ear.ts';

/** A solid as the wall builds it: its corners, its material, and a place and turn for each copy. */
function solid({ size = [20, 20, 20], ball = false, metal = 0, copies = 1, teeth } = {}) {
  const corners = [];
  if (ball) for (let i = 0; i < 200; i++) {
    const [a, b] = [i * 2.4, Math.acos(1 - (2 * (i + 0.5)) / 200)];
    corners.push((size[0] / 2) * Math.cos(a) * Math.sin(b), (size[0] / 2) * Math.sin(a) * Math.sin(b), (size[0] / 2) * Math.cos(b));
  }
  else for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) corners.push((x * size[0]) / 2, (y * size[1]) / 2, (z * size[2]) / 2);
  const n = corners.length / 3;
  const rows = ['iX', 'iY', 'iZ'].map((name, r) => [name, { array: new Float32Array(copies * 4).map((_, i) => (i % 4 === r ? 1 : 0)), count: copies, version: 0 }]);
  const attributes = {
    position: { array: new Float32Array(corners), count: n, version: 0 },
    aSrf: { array: new Uint8Array(n * 4).map((_, i) => (i % 4 === 1 ? metal * 255 : 0)), count: n, version: 0 },
    ...Object.fromEntries(rows),
  };
  const [x, y, z] = rows.map((r) => r[1].array);
  return {
    max: copies, x, y, z, visible: true, parent: null,
    matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
    geometry: { instanceCount: copies, attributes, userData: teeth ? { teeth } : {} },
    put(i, px, py, pz = 0, turn = 0) {
      x.set([Math.cos(turn), -Math.sin(turn), 0, px], i * 4);
      y.set([Math.sin(turn), Math.cos(turn), 0, py], i * 4);
      z.set([0, 0, 1, pz], i * 4);
      for (const [, a] of rows) a.version++;
    },
  };
}

const FRAME = 1 / 60;
/** Moves the solids by `move(t)` and returns everything that was heard, with the time of the picture. */
function hear(solids, seconds, move, dt = FRAME) {
  const all = [solids].flat();
  move(0);
  const ear = new Ear(all, 1);
  const heard = [];
  let rolling = 0;
  for (let t = dt; t < seconds; t += dt) {
    move(t);
    for (const h of ear.listen(dt, 0, 0)) heard.push({ t, ...h });
    rolling = Math.max(rolling, ear.rolling);
  }
  return { heard, rolling };
}

test('a ball that falls and lands is heard once, when it lands, on any display', () => {
  for (const hz of [30, 60, 144]) {
    const s = solid({ size: [15, 15, 15], ball: true });
    const land = Math.sqrt((2 * 200) / 1800);
    const { heard } = hear(s, 1.5, (t) => s.put(0, 0, t < land ? 200 - 900 * t * t : 0), 1 / hz);
    assert.equal(heard.length, 1, `${hz} Hz: ${JSON.stringify(heard)}`);
    assert.equal(heard[0].kind, 'ball');
    assert.ok(Math.abs(heard[0].t - land) < 0.05, `${hz} Hz: at ${heard[0].t}, landed at ${land}`);
  }
});

test('the faster it lands, the louder', () => {
  const force = (v) => {
    const s = solid();
    return hear(s, 1, (t) => s.put(0, Math.max(0, 100 - v * t), 0)).heard[0].force;
  };
  assert.ok(force(200) < force(600) && force(600) < force(1200), [200, 600, 1200].map(force).join(' '));
});

test('one that slows down gently and stops is set down: heard once, and faintly', () => {
  const s = solid({ size: [40, 40, 10] });
  const ease = (k) => k * k * (3 - 2 * k);
  const { heard } = hear(s, 2, (t) => s.put(0, 180 * ease(Math.min(1, t / 0.9)), 0));
  assert.equal(heard.length, 1, JSON.stringify(heard));
  assert.ok(heard[0].force < 0.2, String(heard[0].force));
  assert.ok(heard[0].t > 0.7 && heard[0].t < 1, String(heard[0].t));
});

test('a part that is put somewhere else, or taken out of the page, makes no sound', () => {
  const s = solid({ copies: 2 });
  const { heard } = hear(s, 2, (t) => {
    s.put(0, t < 1 ? 0 : 500, 0);
    s.put(1, 0, 0, t > 0.5 && t < 1.5 ? -900 : 0);
  });
  assert.deepEqual(heard, []);
});

test('a gear ticks for every tooth, at the moment it goes by and not a picture later', () => {
  const teeth = 20;
  const s = solid({ size: [80, 80, 8], metal: 1, teeth });
  // half a turn a second is ten teeth
  const { heard } = hear(s, 2.02, (t) => s.put(0, 0, 0, 0, Math.PI * t));
  assert.ok(heard.length >= 19 && heard.length <= 21, `${heard.length} ticks`);
  assert.ok(heard.every((h) => h.kind === 'tick'));
  const at = heard.map((h) => h.t - FRAME + h.late);
  for (let i = 1; i < at.length; i++) assert.ok(Math.abs(at[i] - at[i - 1] - 0.1) < 0.002, `${(at[i] - at[i - 1]).toFixed(4)} s between two teeth`);
});

test('a gear that runs fast does not turn into a buzz', () => {
  const s = solid({ size: [80, 80, 8], metal: 1, teeth: 60 });
  const { heard } = hear(s, 2, (t) => s.put(0, 0, 0, 0, Math.PI * 2 * t));
  assert.ok(heard.length / 2 <= 22, `${heard.length / 2} ticks a second`);
});

test('a drum that stops turning is heard', () => {
  const s = solid({ size: [60, 24, 24] });
  const { heard } = hear(s, 1, (t) => s.put(0, 0, 0, 0, Math.min(Math.PI / 2, t * 12)));
  assert.equal(heard.length, 1, JSON.stringify(heard));
  assert.equal(heard[0].kind, 'flap');
});

test('of many that land together two are heard, and balls that roll are heard rolling', () => {
  const s = solid({ size: [15, 15, 15], ball: true, copies: 60 });
  const { heard, rolling } = hear(s, 1, (t) => {
    for (let i = 0; i < 60; i++) s.put(i, i * 20, Math.max(0, 300 - 600 * t));
  });
  assert.equal(heard.length, 2, `${heard.length} heard`);
  assert.ok(rolling > 0.5, String(rolling));
  const still = hear(s, 1, () => {});
  assert.deepEqual([still.heard, still.rolling], [[], 0]);
});

test('screws and lamps are too small to be heard', () => {
  const s = solid({ size: [3, 3, 1] });
  assert.deepEqual(hear(s, 1, (t) => s.put(0, Math.max(0, 100 - 600 * t), 0)).heard, []);
});
