/**
 * What is heard of the page's moving parts.
 *
 * First src/wall/ear.ts, on parts that are made up: each test moves one the way an instrument
 * would, sixty times a second, and looks at what was heard. Then the table that says what each
 * instrument is made of (src/wall/foley.ts), and the sounds themselves (src/wall/takes.ts).
 *
 *   node --test tests/ear.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { topics } from '../src/content.ts';
import { CROWD, Ear, shapeOf, stuffOf } from '../src/wall/ear.ts';
import { NAMES, SILENT, askedBy, bedOf, heardAs } from '../src/wall/foley.ts';
import { Sound } from '../src/wall/sound.ts';
import { HUE, M } from '../src/wall/surf.ts';
import { GROUNDS, LEVEL, PEAK, RATE, THINGS, dice, done, loudness, note, take, unpack } from '../src/wall/takes.ts';

/** A solid as the wall builds it: its corners, its material, and a place and turn for each copy. */
function solid({ size = [20, 20, 20], ball = false, metal = 0, color = 0xffffff, copies = 1, teeth } = {}) {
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
    aCol: { array: new Uint8Array(n * 4).map((_, i) => (i % 4 === 3 ? 255 : (color >> (16 - 8 * (i % 4))) & 255)), count: n, version: 0 },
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
    /** a bar that rolls over, about x */
    roll(i, px, py, turn) {
      x.set([1, 0, 0, px], i * 4);
      y.set([0, Math.cos(turn), -Math.sin(turn), py], i * 4);
      z.set([0, Math.sin(turn), Math.cos(turn), 0], i * 4);
      for (const [, a] of rows) a.version++;
    },
  };
}

const FRAME = 1 / 60;
/**
 * Moves the solids by `move(t)` and returns everything that was heard, with the time of the
 * picture. `stand(t)` tells where the instrument is on the page, and how far it has risen out of
 * the wall; and it can be shown larger or smaller than it was designed.
 */
function hear(solids, seconds, move, dt = FRAME, { scale = 1, small = false, stand = () => [0, 0, 1] } = {}) {
  const all = [solids].flat();
  /** (what the page does with the whole instrument: see Kit and page.ts) */
  const place = (t) => {
    const [cx, cy, risen] = stand(t);
    for (const s of all) s.matrixWorld.elements = [scale, 0, 0, 0, 0, scale, 0, 0, 0, 0, scale * risen, 0, cx, cy, 0, 1];
    return [cx, cy, risen];
  };
  move(0);
  place(0);
  const ear = new Ear(all, scale, small);
  const heard = [];
  for (let t = dt; t < seconds; t += dt) {
    move(t);
    for (const h of ear.listen(dt, ...place(t))) heard.push({ t, ...h });
  }
  return { heard };
}
const ease = (k) => k * k * (3 - 2 * k);
const list = (heard) => JSON.stringify(heard.map((h) => [Number(h.t.toFixed(3)), h.shape, h.soft ? 'soft' : 'hard', Number(h.force.toFixed(2))]));

test('a ball that falls and lands is heard once, when it lands, on any display', () => {
  for (const hz of [30, 60, 144]) {
    const s = solid({ size: [15, 15, 15], ball: true });
    const land = Math.sqrt((2 * 200) / 1800);
    const { heard } = hear(s, 1.5, (t) => s.put(0, 0, t < land ? 200 - 900 * t * t : 0), 1 / hz);
    assert.equal(heard.length, 1, `${hz} Hz: ${list(heard)}`);
    assert.equal(heard[0].shape, 'ball');
    assert.equal(heard[0].soft, false);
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
  const { heard } = hear(s, 2, (t) => s.put(0, 180 * ease(Math.min(1, t / 0.9)), 0));
  assert.equal(heard.length, 1, list(heard));
  assert.equal(heard[0].soft, true);
  assert.ok(heard[0].force < 0.2, String(heard[0].force));
  assert.ok(heard[0].t > 0.7 && heard[0].t < 1, String(heard[0].t));
});

test('a small and slow one is heard too, and in a narrow window as in a wide one', () => {
  for (const hz of [30, 60, 144]) {
    // 24 units in a second and a half: the slowest that anything here is set down
    const wide = solid({ size: [30, 30, 12] });
    const one = hear(wide, 2.5, (t) => wide.put(0, 24 * ease(Math.min(1, t / 1.5)), 0), 1 / hz).heard;
    assert.equal(one.length, 1, `${hz} Hz: ${list(one)}`);
    // the same laid out for a phone: smaller parts, shorter ways, and shown smaller on top of that
    const phone = solid({ size: [20, 20, 8] });
    const two = hear(phone, 2.5, (t) => phone.put(0, 16 * ease(Math.min(1, t / 1.5)), 0), 1 / hz, { scale: 0.8, small: true }).heard;
    assert.equal(two.length, 1, `${hz} Hz: ${list(two)}`);
    for (const k of ['force', 'size', 't']) assert.ok(Math.abs(one[0][k] / two[0][k] - 1) < 0.02, `${k}: ${one[0][k]} and ${two[0][k]}`);
    assert.equal(one[0].shape, two[0].shape);
  }
});

test('a part that is put somewhere else, or taken out of the page, makes no sound', () => {
  const s = solid({ copies: 2 });
  const { heard } = hear(s, 2, (t) => {
    s.put(0, t < 1 ? 0 : 500, 0);
    s.put(1, 0, 0, t > 0.5 && t < 1.5 ? -900 : 0);
  });
  assert.deepEqual(heard, []);
});

test('nothing is heard of a part that is got ready behind the wall', () => {
  for (const hz of [20, 30, 60]) {
    const s = solid({ size: [60, 60, 12] });
    // it sinks into the wall, is brought back to the start in there, and comes out again
    const { heard } = hear(s, 4, (t) => {
      const down = ease(Math.min(1, Math.max(0, (t - 0.5) / 0.6)));
      const back = Math.min(1, Math.max(0, (t - 1.2) / 0.05));
      const up = ease(Math.min(1, Math.max(0, (t - 1.4) / 0.6)));
      s.put(0, 90 * (1 - back), 0, -80 * (down - up));
    }, 1 / hz);
    assert.deepEqual(heard.filter((h) => !h.soft), [], `${hz} Hz: ${list(heard)}`);
    assert.ok(heard.length <= 1, `${hz} Hz: only that it stands there again: ${list(heard)}`);
  }
});

test('the page may move an instrument, or let it rise out of the wall: none of its parts has moved', () => {
  const s = solid({ size: [60, 60, 12], copies: 3 });
  for (let i = 0; i < 3; i++) s.put(i, i * 70, 0, 30 + i * 20);
  const stand = (t) => [600 + (t > 0.4 ? 200 : 0), -400 - 300 * Math.min(1, Math.max(0, (t - 0.8) / 0.1)), Math.max(0.001, ease(Math.min(1, t / 0.5)))];
  // (something has to change in each picture, or nothing is looked at)
  const other = solid({ size: [3, 3, 1] });
  const { heard } = hear([s, other], 1.5, (t) => other.put(0, t, 0), FRAME, { stand });
  assert.deepEqual(heard, []);
});

test('a harder contact is heard even right after a softer one', () => {
  const s = solid({ size: [30, 30, 12] });
  // it creeps to its place and is set down, and is knocked against its stop a moment later
  const { heard } = hear(s, 2, (t) => s.put(0, t < 0.6 ? 40 * ease(t / 0.6) : t < 0.66 ? 40 : Math.min(76, 40 + 900 * (t - 0.66)), 0));
  assert.deepEqual(heard.map((h) => h.soft), [true, false], list(heard));
  assert.ok(heard[1].t - heard[0].t < 0.12 && heard[1].force > heard[0].force * 1.5, list(heard));
});

test('a gear ticks for every tooth, at the moment it goes by and not a picture later', () => {
  const teeth = 20;
  const s = solid({ size: [80, 80, 8], metal: 1, teeth });
  // half a turn a second is ten teeth
  const { heard } = hear(s, 2.02, (t) => s.put(0, 0, 0, 0, Math.PI * t));
  assert.ok(heard.length >= 19 && heard.length <= 21, `${heard.length} ticks`);
  assert.ok(heard.every((h) => h.shape === 'gear'));
  const at = heard.map((h) => h.t - FRAME + h.late);
  for (let i = 1; i < at.length; i++) assert.ok(Math.abs(at[i] - at[i - 1] - 0.1) < 0.002, `${(at[i] - at[i - 1]).toFixed(4)} s between two teeth`);
});

test('a gear that runs fast does not turn into a buzz', () => {
  const s = solid({ size: [80, 80, 8], metal: 1, teeth: 60 });
  const { heard } = hear(s, 2, (t) => s.put(0, 0, 0, 0, Math.PI * 2 * t));
  assert.ok(heard.length / 2 <= 22, `${heard.length / 2} ticks a second`);
});

test('a gear that only rides along does not tick', () => {
  const s = solid({ size: [40, 40, 8], metal: 1, teeth: 20 });
  const { heard } = hear(s, 2, (t) => s.put(0, 300 * ease(Math.min(1, t)), 0));
  assert.deepEqual(heard.filter((h) => h.shape === 'gear'), []);
});

test('a drum that stops turning is heard', () => {
  const s = solid({ size: [60, 24, 24] });
  const { heard } = hear(s, 1, (t) => s.put(0, 0, 0, 0, Math.min(Math.PI / 2, t * 12)));
  assert.equal(heard.length, 1, list(heard));
  assert.equal(heard[0].shape, 'turn');
});

test('a bar that has turned and is put back by a whole step falls into place once, softly, on any display', () => {
  // (as Flips in shared.ts does it: a quarter turn, and the bar starts over with its first side)
  const force = [30, 60, 144].map((hz) => {
    const s = solid({ size: [60, 24, 24] });
    const { heard } = hear(s, 2.4, (t) => {
      const q = Math.min(1, Math.max(0, (t - 0.2) / 0.6));
      s.roll(0, 0, 0, q < 1 ? ease(q) * (Math.PI / 2) : 0);
    }, 1 / hz);
    assert.equal(heard.length, 1, `${hz} Hz: ${list(heard)}`);
    assert.deepEqual([heard[0].shape, heard[0].soft], ['turn', true], `${hz} Hz: ${list(heard)}`);
    assert.ok(heard[0].t > 0.65 && heard[0].t < 0.95, `${hz} Hz: at ${heard[0].t}`);
    return heard[0].force;
  });
  assert.ok(Math.max(...force) < 0.25, force.join(' '));
  assert.ok(Math.max(...force) - Math.min(...force) < 0.01, `as loud at any rate: ${force.join(' ')}`);
});

test('of many that land together two are heard', () => {
  const s = solid({ size: [15, 15, 15], ball: true, copies: 60 });
  const { heard } = hear(s, 1, (t) => {
    for (let i = 0; i < 60; i++) s.put(i, i * 20, Math.max(0, 300 - 600 * t));
  });
  assert.equal(heard.length, 2, `${heard.length} heard`);
  assert.deepEqual(hear(s, 1, () => {}).heard, []);
});

test('copies that move as one are no crowd, and those that come one after the other are', () => {
  const land = (each) => {
    const s = solid({ size: [16, 16, 8], copies: 40 });
    return hear(s, 2.5, (t) => {
      for (let i = 0; i < 40; i++) s.put(i, i * 20, 60 * (1 - ease(Math.min(1, Math.max(0, (t - i * each) / 0.4)))));
    }).heard;
  };
  const chain = land(0);
  assert.ok(chain.length > 0 && chain.every((h) => h.crowd <= CROWD), list(chain));
  assert.ok(Math.max(...land(0.03).map((h) => h.crowd)) > CROWD * 2);
});

test('screws and lamps are too small to be heard', () => {
  const s = solid({ size: [3, 3, 1] });
  assert.deepEqual(hear(s, 1, (t) => s.put(0, Math.max(0, 100 - 600 * t), 0)).heard, []);
});

test('a part is told apart by its shape and by how it is finished', () => {
  const finish = (s, c = s.c) => stuffOf(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255, s.m);
  const found = Object.fromEntries(['white', 'steel', 'turned', 'black', 'graphite', 'ink', 'brass', 'red'].map((k) => [k, finish(M[k])]));
  assert.deepEqual(found, { white: 'light', steel: 'steel', turned: 'steel', black: 'dark', graphite: 'dark', ink: 'dark', brass: 'brass', red: 'red' });
  assert.equal(finish(M.white, HUE.red), 'red');
  const shapes = [[6, 6, 80], [20, 22, 30], [6, 30, 40], [6, 80, 90], [1, 80, 90]].map((s) => shapeOf(...s));
  assert.deepEqual(shapes, ['rod', 'block', 'tile', 'plate', 'sheet']);
  // and a hit says so
  const s = solid({ size: [6, 80, 90], color: M.red.c, metal: M.red.m });
  const [hit] = hear(s, 2, (t) => s.put(0, 180 * ease(Math.min(1, t / 0.9)), 0)).heard;
  assert.deepEqual([hit.stuff, hit.shape, hit.copies], ['red', 'plate', 1]);
});

// ---------------------------------------------------------------------- what it is heard as

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every instrument on the page has its own row, and neighbors share neither voice nor ground', () => {
  const page = ['src/content.ts', 'src/page/render.ts', 'src/wall/page.ts', 'bench/bench.ts'].map(read).join('\n');
  const rigs = readdirSync(new URL('../src/wall/rigs/', import.meta.url)).filter((f) => f.endsWith('.ts')).map((f) => f.slice(0, -3));
  const used = rigs.filter((name) => new RegExp(`['"]?\\b${name}\\b['"]?`).test(page));
  assert.ok(used.length > 30, `${used.length} instruments found`);
  assert.deepEqual(used.filter((name) => !NAMES.includes(name)), []);
  // what each is about: its loudest thing, and what is nearly as loud
  const parts = [];
  for (const stuff of ['steel', 'light', 'dark', 'brass', 'red']) for (const shape of ['block', 'tile', 'plate', 'sheet', 'rod', 'ball', 'turn', 'gear']) parts.push({ stuff, shape, size: 30, copies: 4 }, { stuff, shape, size: 12, copies: 300 });
  const voice = (name) => {
    const all = parts.map((p) => heardAs(name, p));
    for (const { thing, bed, loud } of all) assert.ok(thing in THINGS && bed in GROUNDS && Number.isFinite(loud), `${name}: ${thing} on ${bed}, ${loud} dB`);
    const top = Math.max(...all.map((h) => h.loud));
    return new Set(all.filter((h) => h.loud > top - 3).map((h) => h.thing));
  };
  // (whoever is a neighbor of whom is decided in content.ts, and the table has to follow it)
  const order = topics.flatMap((t) => [...t.shows.map((s) => s.rig), ...t.labs.map((l) => l.repo)]);
  const first = NAMES.indexOf(order[0]);
  assert.deepEqual(NAMES.slice(first, first + order.length), order, 'the rows are in the order of the page');
  // (the sign and the lift stand apart from the row of the others)
  const row = NAMES.filter((name) => !['offer', 'lift'].includes(name));
  for (let i = 1; i < row.length; i++) {
    const [a, b] = [row[i - 1], row[i]];
    assert.notEqual(bedOf(a), bedOf(b), `${a} and ${b} have the same ground`);
    const both = [...voice(a)].filter((t) => voice(b).has(t));
    assert.deepEqual(both, [], `${a} and ${b} sound alike`);
  }
  for (const name of NAMES) {
    for (const what of askedBy(name)) assert.ok(typeof what === 'number' || what in THINGS, `${name} asks for ${what}`);
  }
  // one that nobody has thought of yet is heard as something, too
  assert.ok(heardAs('nobody', parts[0]).loud > SILENT);
});

// ---------------------------------------------------------------------- and the sounds

const { buffer, byteOffset, length } = readFileSync(new URL('../src/generated/recordings.bin', import.meta.url));
const recordings = buffer.slice(byteOffset, byteOffset + length);
unpack(recordings);

/** Everything there is, set down and dropped, each on several grounds. (The tongue only comes on one.) */
function* everything() {
  const beds = Object.keys(GROUNDS);
  let i = 0;
  for (const thing of Object.keys(THINGS)) for (const soft of [true, false]) for (let k = 0; k < 3; k++) {
    i++;
    const usual = { thing, bed: beds[i % beds.length], size: 10 + ((i * 17) % 60), soft, firm: soft ? 0.3 : 0.75, higher: 0 };
    const contact = thing === 'tongue' ? { ...usual, bed: 'chest', size: 40, higher: note(2 + (i % 9)) } : usual;
    yield [`${thing} on ${contact.bed}, ${soft ? 'set down' : 'dropped'}`, contact];
  }
}
const most = (x) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('every recording is used, and all of them are in the file', () => {
  const used = new Set(Object.values(THINGS).flatMap((t) => [t.of, ...(t.and ? [t.and[0]] : [])]));
  const index = JSON.parse(read('src/generated/recordings.json'));
  assert.deepEqual(Object.keys(index).filter((name) => !used.has(name)), []);
  assert.equal(Object.values(index).flat().reduce((a, b) => a + b), recordings.byteLength);
});

test('every thing sounds: clean, about as loud as the others, and never twice the same', () => {
  const roll = dice(3);
  for (const [what, contact] of everything()) {
    const [one, two] = [done(take(contact, roll)), done(take(contact, roll))];
    assert.ok(one.every(Number.isFinite), what);
    // (what is over in a moment has a higher peak for it, and is held back by that)
    assert.ok(loudness(one) < LEVEL * 1.02 && loudness(one) > LEVEL * 0.4, `${what}: ${loudness(one)}`);
    assert.ok(most(one) < PEAK * 1.01, `${what}: a peak of ${most(one)}`);
    for (const k of [0, one.length - 1]) assert.ok(Math.abs(one[k]) < 0.004, `${what}: a click where it begins or ends`);
    assert.ok(one.length !== two.length || one.some((v, k) => v !== two[k]), `${what}: twice the same`);
  }
});

test('nothing rings: a touch is over in a moment, however many it takes to come to rest', () => {
  const roll = dice(5);
  for (const [what, contact] of everything()) {
    const { set, fall = set } = THINGS[contact.thing];
    const touches = (contact.soft ? set : fall) ?? [[0, 1]];
    const steps = touches.reduce((sum, [ms]) => sum + ms, 0) * 1.12;
    const ms = (done(take(contact, roll)).length / RATE) * 1000;
    assert.ok(ms < steps + 260, `${what}: ${ms.toFixed(0)} ms, and the last touch came after ${steps.toFixed(0)}`);
  }
});

/** How much there is of it between two tones, in Hz. */
function between(x, low, high) {
  let sum = 0;
  // (one sine and one cosine for every 40 Hz is close enough for sounds that end in a moment)
  for (let hz = low; hz < high; hz += 40) {
    const c2 = 2 * Math.cos((2 * Math.PI * hz) / RATE);
    let a = 0;
    let b = 0;
    for (let i = 0; i < x.length; i++) [a, b] = [x[i] + c2 * a - b, a];
    sum += a * a + b * b - c2 * a * b;
  }
  return sum;
}

test('it is easy on the ear: warm, with hardly anything sharp in it, and within the reach of a phone', () => {
  const roll = dice(8);
  for (const [what, contact] of everything()) {
    const x = done(take(contact, roll));
    const [low, body, sharp] = [between(x, 60, 300), between(x, 300, 5000), between(x, 5000, 11_000)];
    const db = (v) => 10 * Math.log10(v / (low + body + sharp));
    assert.ok(db(sharp) < -11, `${what}: ${db(sharp).toFixed(0)} dB of it above 5000 Hz`);
    // (its small speaker plays next to nothing below 300 Hz)
    assert.ok(db(body) > -13, `${what}: only ${db(body).toFixed(0)} dB of it above 300 Hz`);
  }
});

test('the few notes are of one scale, in which any two sound well together', () => {
  for (let a = -2; a < 15; a++) for (let b = a + 1; b < 15; b++) {
    const half = (note(b) - note(a)) % 12;
    // no half tone, and no tritone: these are the ones that rub
    assert.ok(note(b) > note(a) && ![1, 6, 11].includes(half), `steps ${a} and ${b} are ${half} half tones apart`);
  }
});

test('a note is in tune, and dies away', () => {
  // (what was recorded has a tone of 345 Hz)
  const pitch = (step) => 345 * THINGS.tongue.speed * 2 ** (note(step) / 12);
  for (const step of [0, 3, 7, 11]) {
    const x = done(take({ thing: 'tongue', bed: 'chest', size: 40, soft: false, firm: 0.3, higher: note(step) }, dice(9)));
    const much = (hz) => {
      let [a, b] = [0, 0];
      for (let i = 0; i < x.length; i++) {
        a += x[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
        b += x[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
      }
      return Math.hypot(a, b);
    };
    const cents = Array.from({ length: 81 }, (_, i) => (i - 40) * 5);
    const best = cents.reduce((p, c) => (much(pitch(step) * 2 ** (c / 1200)) > much(pitch(step) * 2 ** (p / 1200)) ? c : p));
    assert.ok(Math.abs(best) <= 25, `step ${step} is ${best} cents off`);
    assert.ok(x.length < RATE * 0.4, `step ${step} rings on for ${(x.length / RATE).toFixed(2)} s`);
  }
});

// ---------------------------------------------------------------------- what is played of all that

/** As much of an audio context as is needed to see what is played, and when. */
function loudspeaker() {
  const played = [];
  const value = () => ({ value: 0, setTargetAtTime() {} });
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    createBuffer: (_, length) => ({ length, getChannelData: () => new Float32Array(length), copyToChannel() {} }),
  };
  const node = () => ({ connect: (to) => to, gain: value(), frequency: value(), Q: value(), delayTime: value(), playbackRate: value(), start: (at) => played.push(at) });
  for (const what of ['Gain', 'BiquadFilter', 'WaveShaper', 'Convolver', 'ChannelMerger', 'Delay', 'BufferSource']) ctx[`create${what}`] = node;
  return { ctx, played };
}

/** Four blocks of an instrument that are set down again and again, much too often, while somebody reads. */
function visit(seconds, { top = () => 0, name = 'inference' } = {}) {
  const s = solid({ size: [40, 40, 14], copies: 4, metal: 1, color: 0x8a8d92 });
  s.matrixWorld.elements[12] = 600;
  s.matrixWorld.elements[13] = -400;
  const near = [{ name, kit: { solids: [s], scale: 1 }, x: 300, y: 200, w: 600, h: 400 }];
  const { ctx, played } = loudspeaker();
  const sound = new Sound(ctx, recordings);
  sound.turn(true);
  const from = played.length;
  for (let t = 0; t < seconds; t += FRAME) {
    for (let i = 0; i < 4; i++) s.put(i, i * 90 - 135, 60 * Math.abs(((t + i * 0.13) % 1) - 0.5) ** 0.5, 20);
    ctx.currentTime = t;
    sound.listen(FRAME, near, { top: top(t), width: 1200, height: 800, pointer: null });
  }
  return played.slice(from);
}

test('it stays calm: about one touch a second is heard, however much goes on', () => {
  const played = visit(40);
  assert.ok(played.length > 12, `only ${played.length} in 40 s`);
  assert.ok(played.length < 70, `${played.length} in 40 s`);
  for (const at of played) {
    const close = played.filter((t) => t >= at && t < at + 1).length;
    assert.ok(close <= 5, `${close} within the second from ${at.toFixed(1)} s on`);
  }
});

test('while the page runs past, the instruments keep still, and begin again when it stands', () => {
  // it goes up and down, so that the instrument is in the window all the time
  const top = (t) => (t < 20 ? 90 * Math.sin(t * 30) : 0);
  const played = visit(40, { top });
  const [during, after] = [played.filter((t) => t < 20).length, played.filter((t) => t > 21).length];
  assert.ok(during <= 2 && after > 6, `${during} while it was scrolled, ${after} after that`);
});
