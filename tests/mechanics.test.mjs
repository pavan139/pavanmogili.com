/**
 * The mechanics of the instruments (src/wall/mechanics.ts): parts that run in each other may touch
 * but not cut into each other, at any moment of their movement.
 *
 *   node --test tests/mechanics.test.mjs
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { angleTo, Cam, gearOutline, Geneva, joint, Loop, meshed, meshedInside, pawlDrop, pitchRadius, Planetary, rackOutline, ratchetOutline, ringOutline, rolling, screwTurn, slider, sprocketOutline, sprocketRadius, TAU } from '../src/wall/mechanics.ts';

const { PI, cos, sin, hypot } = Math;
const turned = (p, a, x = 0, y = 0) => p.map(([u, v]) => [x + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a)]);

/** How deep a point lies inside an outline (0 when it is outside). */
function depth([x, y], poly) {
  let inside = false;
  let near = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const l = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
    const k = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l));
    near = Math.min(near, hypot(x - ax - k * (bx - ax), y - ay - k * (by - ay)));
  }
  return inside ? near : 0;
}
/** How far two solid outlines cut into each other. */
const cuts = (a, b) => Math.max(...a.map((p) => depth(p, b)), ...b.map((p) => depth(p, a)));

test('gears mesh at any moment, and without play to spare', () => {
  const m = 4;
  for (const [z1, z2, toward] of [[12, 40, 0], [18, 18, 0.7], [24, 61, PI / 2], [16, 16, -2.2]]) {
    const [r1, r2] = [pitchRadius(z1, m), pitchRadius(z2, m)];
    const [x, y] = [(r1 + r2) * cos(toward), (r1 + r2) * sin(toward)];
    const [one, two] = [gearOutline(z1, r1), gearOutline(z2, r2)];
    for (let i = 0; i < 6; i++) {
      const turn = 0.3 + (i / 6) * (TAU / z1);
      const mate = meshed(turn, z1, z2, toward);
      const a = turned(one, turn);
      assert.ok(cuts(a, turned(two, mate, x, y)) < 0.06 * m, `${z1} and ${z2} teeth cut into each other by ${cuts(a, turned(two, mate, x, y)).toFixed(2)} px`);
      // half a tooth further they could not turn at all
      assert.ok(cuts(a, turned(two, mate + PI / z2, x, y)) > 0.5 * m, 'this would notice teeth that stand on each other');
      for (const off of [-1, 1]) assert.ok(cuts(a, turned(two, mate + (off * 0.14 * TAU) / z2, x, y)) > 0.05 * m, 'the teeth stand in the middle of the gaps');
    }
  }
  assert.ok(Math.abs(meshed(1, 20, 40, 0) - meshed(0, 20, 40, 0) + 0.5) < 1e-9, 'twice the teeth, half the speed, the other way');
});

test('a pinion rolls on its rack', () => {
  const m = 3;
  const z = 17;
  const r = pitchRadius(z, m);
  for (const [toward, flip] of [[-PI / 2, 0], [PI / 2, PI]])
    for (let way = 0; way < PI * m; way += 0.7) {
      // (the rack below the pinion moves along x, the one above it the other way)
      const rack = turned(rackOutline(-60, 60, m, 12).map(([x, y]) => [x + way, y]), flip, r * cos(toward), r * sin(toward));
      const gear = turned(gearOutline(z, r), rolling(way, r, z, toward));
      const c = Math.max(...gear.map((p) => depth(p, rack)));
      assert.ok(c < 0.08 * m, `cuts in by ${c.toFixed(2)} px after ${way.toFixed(1)} px`);
    }
  assert.ok(Math.abs(rolling(TAU * r, r, z, 0) - rolling(0, r, z, 0) - TAU) < 1e-9, 'one turn is one circumference');
});

test('planets run between the sun and the ring', () => {
  const m = 3;
  const p = new Planetary(18, 15);
  assert.equal(p.ring, 48);
  const [rs, rp, rr] = [p.sun, p.planet, p.ring].map((t) => pitchRadius(t, m));
  const hole = turned(ringOutline(p.ring, rr), p.phase);
  for (let sun = 0; sun < 3; sun += 0.23)
    for (let i = 0; i < 3; i++) {
      const toward = p.carrier(sun) + (i / 3) * TAU;
      const planet = turned(gearOutline(p.planet, rp), p.turn(sun, toward), (rs + rp) * cos(toward), (rs + rp) * sin(toward));
      assert.ok(cuts(planet, turned(gearOutline(p.sun, rs), sun)) < 0.08 * m);
      const out = Math.max(...planet.map((q) => (depth(q, hole) ? 0 : 1)));
      assert.equal(out, 0, 'a planet stays inside the ring');
      const inside = meshedInside(p.phase, p.ring, p.planet, toward);
      const off = (((p.turn(sun, toward) - inside) * p.planet) / TAU) % 1;
      assert.ok(Math.min(Math.abs(off), 1 - Math.abs(off)) < 1e-6, 'and in step with it');
    }
});

test('rods keep their length', () => {
  for (let a = 0; a < TAU; a += 0.3) {
    const x = slider(a, 20, 70, 6);
    assert.ok(Math.abs(hypot(x - 20 * cos(a), 6 - 20 * sin(a)) - 70) < 1e-9);
    const p = [20 * cos(a), 20 * sin(a)];
    for (const side of [1, -1]) {
      const j = joint(p, [60, 10], 50, 45, side);
      assert.ok(Math.abs(hypot(j[0] - p[0], j[1] - p[1]) - 50) < 1e-9);
      assert.ok(Math.abs(hypot(j[0] - 60, j[1] - 10) - 45) < 1e-9);
      assert.equal(Math.sign(sin(angleTo(p, j) - angleTo(p, [60, 10]))), side);
    }
  }
  assert.ok(Math.abs(screwTurn(12, 12) + TAU) < 1e-9);
});

test('a roller stays on its cam', () => {
  const cam = new Cam((t) => 12 * (0.5 - 0.5 * cos(TAU * t)) ** 2, 22, 7);
  const shape = cam.outline(240);
  for (let turn = 0; turn < TAU; turn += 0.2) {
    const y = cam.out(turn);
    const near = Math.min(...turned(shape, turn).map(([u, v]) => hypot(u, v - y)));
    assert.ok(Math.abs(near - 7) < 0.15, `the roller is ${(near - 7).toFixed(2)} px off its cam`);
  }
});

test('a Geneva wheel moves on by one place and then stands still', () => {
  const g = new Geneva(6, 80, 4);
  let was = g.turn(-PI);
  let still = 0;
  for (let d = -PI; d <= PI; d += 0.01) {
    const now = g.turn(d);
    assert.ok(now <= was + 1e-9 && was - now < 0.05, 'it never jumps');
    if (now === was) still++;
    was = now;
    // the pin is either outside of the wheel or in a slot
    const pin = [g.pinAt * cos(d), g.pinAt * sin(d)];
    assert.ok(depth(pin, turned(g.outline(), now, g.apart, 0)) < 0.01, `the pin is in the metal at ${d.toFixed(2)}`);
  }
  assert.ok(Math.abs(g.turn(PI) - g.turn(-PI) + TAU / 6) < 0.02, 'one place each time round');
  assert.ok(still > 300, 'it rests most of the time');
});

test('a pawl lies on its ratchet', () => {
  const shape = ratchetOutline(16, 40, 6);
  for (let turn = 0.01; turn < 1; turn += 0.037) {
    const tip = 40 - pawlDrop(turn, 16, 6, PI / 2);
    const inside = depth([0, tip - 0.6], turned(shape, turn));
    const above = depth([0, tip + 0.9], turned(shape, turn));
    assert.ok(inside > 0 && above === 0, `it floats or cuts in at ${turn.toFixed(2)}`);
  }
});

test('a belt touches every wheel and closes', () => {
  const wheels = [{ x: 0, y: 0, r: 30 }, { x: 160, y: -10, r: 18 }, { x: 90, y: 90, r: 24 }];
  const belt = new Loop(wheels);
  let was = belt.at(0);
  let way = 0;
  for (let s = 0.5; s <= belt.long + 1e-6; s += 0.5) {
    const p = { ...belt.at(s) };
    const step = hypot(p.x - was.x, p.y - was.y);
    assert.ok(step < 0.52, 'no gaps');
    for (const w of wheels) assert.ok(hypot(p.x - w.x, p.y - w.y) > w.r - 1e-6, 'it runs outside of every wheel');
    way += step;
    was = p;
  }
  assert.ok(Math.abs(way - belt.long) < 1);
  // a chain sits in the gaps of its wheel
  const r = sprocketRadius(19, 12);
  const wheel = sprocketOutline(19, 12, 3.4);
  for (let i = 0; i < 19; i++) assert.equal(depth([r * cos((i * TAU) / 19), r * sin((i * TAU) / 19)], wheel), 0);
});
