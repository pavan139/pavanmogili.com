/**
 * The portrait: one steel pin for every pixel of the picture, 6,700 of them, in a turned case.
 *
 * What drives what: a motor behind the wall turns the crown at the side, and a pinion on the shaft of
 * that turns the fluted ring, 15 turns for one. They never stop. Behind the pins a steel form in the
 * shape of the head comes forward and pushes them out, the nose first and the shoulders last. The
 * face then stays as it is: whatever moves in a face draws the eye away from it.
 *
 * A tap lets the form go all the way back, and the picture is flat; the next one brings it out again.
 * Pins give way to the pointer and come back slowly, as if in oil.
 *
 * Colors and heights are worked out from the picture by scripts/portrait.py. (The picture itself is
 * an ordinary image in the page: it is seen where there is no 3D, and carries the description.)
 */
import data from '../../generated/portrait.json';
import { circle, type V2 } from '../build';
import { LYING } from '../machine';
import { TAU } from '../mechanics';
import { clamp, eyeDistance, pointAt, Spring, type Kit, type Rig, type RigModule } from '../rig';
import { Grain, M, type Surf } from '../surf';

/** It is drawn 400 units wide. From pin to pin, and how much of that is pin: */
const WIDE = 400;
const PITCH = 3.42;
const PIN = 0.93;
/** from the wall: the floor the pins come out of, their tops when nothing pushes them, the lip that holds the outermost ones, and the front of the ring */
const Z = { floor: 7, flat: 15, lip: 18.5, ring: 32 };
/** radii: the edge of the lip, the slope down to it, the ring, and the case */
const R = { lip: PITCH * (data.reach - 1), slope: 170, ring: 190, case: 199 };
const FLUTES = 60;
/** how far the ring turns in a second, how often the crown turns for one turn of it, and where the ring stands when nothing moves */
const TURN = 0.4;
const RATIO = 15;
const REST = 1.25;
/** (few enough that they are not seen to run backward) */
const RIBS = 12;
/** the top of a pin leans with the slope of the relief, by no more than this */
const LEAN = 0.42;
/** the form does not hit a pin, it takes it along over this many units */
const TAKE = 2.5;
/** the dent under the pointer, and the ring of dents that runs out from a tap */
const DENT = { deep: 11, wide: 30 };
const WAVE = { deep: 6, wide: 15, speed: 190, last: 1.7 };

/** Black that mirrors nothing: next to the picture any reflection of it would look like a stain. */
const DULL: Surf = { c: 0x141518, r: 0.62, m: 0.2, g: Grain.powder };
/** Anodized: the color of the pin, with a sheen. */
const SKIN: Surf = { c: 0xffffff, r: 0.42, m: 0.45, k: 0.12 };

function build(k: Kit): Rig {
  const { size, first, step, pins, high } = data;
  const [cx, cy] = data.middle as [number, number];
  const colors = data.colors.map((c) => parseInt(c, 16));
  const height = (i: number, j: number) => (i < 0 || j < 0 || i >= size || j >= size || high[j * size + i] === ' ' ? 0 : (high.charCodeAt(j * size + i) - first) * step);

  // As seen by the eye, from pin to pin it is a whole number of the screen's pixels. Otherwise the
  // gaps between them would be wider in some places than in others, and make a pattern.
  const near = 1 / (1 - (Z.flat * k.w) / WIDE / eyeDistance(window.innerHeight));
  const ratio = window.devicePixelRatio || 1;
  const scale = Math.max(1, Math.floor((PITCH * k.w * ratio) / WIDE + 0.05)) / ratio / PITCH / near;

  k.still.in({ scale }, (b) => {
    // the case, and the slope that goes down to the lip
    b.lathe([[R.case, 0], [R.case, 11], [R.case - 3, 15], [R.ring + 1.5, 15], [R.ring + 1.5, 6]], M.black, { bevel: 1, segs: 96 });
    const foot = R.lip + 5;
    b.lathe([[R.slope - 1, 2], [R.slope - 1, Z.ring - 3], [R.slope - 3, Z.ring - 3], [foot, Z.lip], [R.lip, Z.lip], [R.lip, Z.flat + 1]], DULL, { bevel: 0.6, segs: 96 });
    b.prism(circle(R.lip + 8, 0, 0, 72), Z.floor, M.ink, { bevel: 0 });
    // strokes are engraved on the slope, as steep as it is
    const fall = Math.atan2(Z.ring - 3 - Z.lip, R.slope - 3 - foot);
    for (let i = 0; i < 60; i++) {
      const long = i % 5 ? 3 : 5.6;
      b.in({ rot: [0, 0, (i / 60) * TAU] }, (q) => {
        q.in({ at: [R.slope - 4, 0, Z.ring - 3 - Math.tan(fall)], rot: [0, -fall, 0] }, (p) => void p.sheet(long, i % 5 ? 0.7 : 1.5, { c: M.inks.light, r: 0.6, m: 0, p: 0 }, { at: [-long / 2, 0, 0.3] }));
      });
    }
    // the mark that shows how far the ring is turned, and the tube of the crown
    b.prism([[-5, 0], [0, -8], [5, 0]], 2, M.red, { at: [0, R.case - 1, 14.5], bevel: 0.5 });
    b.cyl(6, 8, M.black, { at: [R.case - 3, 0, 11], rot: LYING, segs: 24, bevel: 0.6 });
  });

  // ---- the ring: fluted like that of a watch, and polished ----
  const inner = R.slope + 4;
  const down = Math.atan2(9, R.ring - inner);
  const bar = Math.hypot(9, R.ring - inner);
  const ring = k.part(
    (b) => {
      b.teeth = FLUTES;
      b.lathe([[R.ring, 7], [R.ring, Z.ring - 12], [inner, Z.ring - 11]], DULL, { bevel: 0.4, segs: 96 });
      b.lathe([[inner + 1, Z.ring - 0.8], [inner + 1, Z.ring], [R.slope + 1, Z.ring], [R.slope + 1, 8]], M.turned, { bevel: 0.7, segs: 96 });
      b.lathe([[inner + 1, Z.ring - 6], [inner + 1, Z.ring - 0.8]], DULL, { bevel: 0, segs: 96 });
      // each flute has two flanks. They widen with the ring, and it falls toward its edge.
      const tip = 0.42;
      const half = Math.tan(Math.PI / FLUTES) / Math.cos(tip);
      for (let i = 0; i < FLUTES; i++)
        b.in({ rot: [0, 0, (i / FLUTES) * TAU] }, (q) => {
          q.in({ at: [inner, 0, Z.ring - 1.4], rot: [0, down, 0] }, (p) => {
            for (const d of [-1, 1]) {
              const flank: V2[] = [[0, 0], [bar, 0], [bar, d * half * R.ring], [0, d * half * inner]];
              p.prism(flank, 5, M.chrome, { at: [0, 0, 0], rot: [-d * tip, 0, 0], bevel: 0 });
            }
          });
        });
    },
    { scale },
  );

  // ---- the crown ----
  const crown = k.part(
    (b) => {
      b.in({ rot: LYING }, (q) => {
        q.lathe([[8, 0], [10.2, 1.4], [10.2, 12.6], [9, 14.4], [0, 14.4]], M.steel, { bevel: 0.6, segs: 48 });
        for (let i = 0; i < RIBS; i++) q.box(2.2, 2.9, 10.8, M.steel, { at: [10.5 * Math.cos((i / RIBS) * TAU), 10.5 * Math.sin((i / RIBS) * TAU), 7], rot: [0, 0, (i / RIBS) * TAU], bevel: 0.7 });
        q.lathe([[5.4, 14.2], [5.4, 15.6], [0, 16]], M.turned, { bevel: 0.5, segs: 28 });
      });
    },
    { at: [(R.case + 3) * scale, 0, 11 * scale], scale },
  );

  // ---- the pins ----
  const at: { x: number; y: number; h: number; tx: number; ty: number }[] = [];
  const paint: number[] = [];
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const c = pins[j * size + i]!;
      if (c === ' ') continue;
      const [h, l, r, u, d] = [height(i, j), height(i - 1, j), height(i + 1, j), height(i, j - 1), height(i, j + 1)];
      // (a pin whose side is seen stays straight: its foot would show)
      const most = Math.min(LEAN, 1.1 / Math.max(1, h - Math.min(l, r, u, d)));
      const slope = (a: number, z: number) => clamp((0.3 * (a - z)) / PITCH, -most, most);
      at.push({ x: (i - cx) * PITCH, y: (cy - j) * PITCH, h, tx: slope(l, r), ty: slope(d, u) });
      paint.push(colors[c.charCodeAt(0) - first]!);
    }
  const n = at.length;
  const top = at.reduce((a, p) => Math.max(a, p.h), 0);
  // (a unit long, from the top down: how long one is follows from where its top is)
  const w = (PITCH * PIN) / 2;
  const field = k.copies(n, (b) => void b.prism([[-w, -w], [w, -w], [w, w], [-w, w]], 1, SKIN, { at: [0, 0, -1], bevel: 0 }));
  field.scale.setScalar(scale);
  at.forEach((p, i) => field.at(i, p.x, p.y, Z.flat).tint(i, paint[i]!));
  const { x: X, y: Y, z: ZZ } = field;
  /** how far each one is pressed in */
  const dent = new Float32Array(n);

  /** how far the form is out, 0 flat to 1 full */
  const lift = new Spring(0, 1, 4.5);
  const px = new Spring(0, 0, 90);
  const py = new Spring(0, 0, 90);
  const press = new Spring(0, 0, 60);
  let wave: { x: number; y: number; t: number } | null = null;
  /** every pin is where it belongs */
  let settled = false;
  /** how far the ring is turned */
  let turned = 0;

  /** Turns the ring, and the crown that drives it. */
  const turn = (): void => {
    ring.rotation.z = -turned;
    crown.rotation.x = (turned * RATIO) % TAU;
  };

  /** Puts every pin where the form and the finger hold it, and says whether any of them is still on its way. */
  const place = (dt: number): boolean => {
    /** the form behind the pins stands this far back */
    const back = (1 - lift.x) * (top + TAKE);
    const fast = 1 - Math.exp(-14 * dt);
    const slow = 1 - Math.exp(-2.6 * dt);
    const finger = press.x > 0.002;
    let moving = false;
    for (let i = 0; i < n; i++) {
      const p = at[i]!;
      const over = p.h - back;
      const up = over <= -TAKE ? 0 : over >= TAKE ? over : (over + TAKE) ** 2 / (4 * TAKE);
      let want = finger ? DENT.deep * press.x * Math.exp(-((p.x - px.x) ** 2 + (p.y - py.x) ** 2) / DENT.wide ** 2) : 0;
      if (wave) {
        const far = (Math.hypot(p.x - wave.x, p.y - wave.y) - wave.t * WAVE.speed) / WAVE.wide;
        if (Math.abs(far) < 2.5) want += WAVE.deep * (1 - wave.t / WAVE.last) ** 2 * Math.exp(-far * far);
      }
      const was = dent[i]!;
      const now = (dent[i] = was + (want - was) * (want > was ? fast : slow));
      if (Math.abs(now - was) > 0.004) moving = true;
      const z = Math.max(Z.floor + 2, Z.flat + up - now);
      const long = z - Z.floor + 3;
      const lean = p.h > 0 ? up / p.h : 0;
      const o = i * 4;
      X[o + 2] = p.tx * lean * long;
      Y[o + 2] = p.ty * lean * long;
      ZZ[o] = -p.tx * lean;
      ZZ[o + 1] = -p.ty * lean;
      ZZ[o + 2] = long;
      ZZ[o + 3] = z;
    }
    field.moved();
    return moving;
  };

  return {
    update(f) {
      if (f.calm) {
        lift.set(1);
        dent.fill(0);
        wave = null;
        turned = REST;
        turn();
        place(0);
        return false;
      }
      // where the pointer is, on the pins and not on the wall behind them
      const q = pointAt(f.pointer.x, f.pointer.y, (Z.flat + 18 * lift.x) * scale, f.eye);
      const over = f.pointer.over && Math.hypot(q.x, q.y) < R.lip * scale;
      press.to = over ? 1 : 0;
      if (over) {
        [px.to, py.to] = [q.x / scale, q.y / scale];
        if (press.x < 0.02) {
          px.set(px.to);
          py.set(py.to);
        }
      }
      lift.step(f.dt);
      px.step(f.dt);
      py.step(f.dt);
      press.step(f.dt);
      if (wave && (wave.t += f.dt) > WAVE.last) wave = null;
      turned += TURN * f.dt;
      turn();
      // (there are 6,700 pins, so they are only placed while something moves them)
      const moves = !lift.still || !press.still || press.x > 0.002 || !!wave;
      if (moves || !settled) settled = !place(f.dt) && !moves;
      return true;
    },
    press(x, y) {
      lift.to = lift.to > 0.5 ? 0 : 1;
      wave = { x: x / scale, y: y / scale, t: 0 };
    },
  };
}

export default { pace: 1.7, begin: 0.9, build } satisfies RigModule;
