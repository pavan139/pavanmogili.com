import { Cable, Dial, lamps, plate } from '../shared';
import type { Kit, Rig, RigModule } from '../rig';
import { M } from '../surf';
import { circle } from '../build';

function build(k: Kit): Rig {
  const s = k.still;
  plate(s, 0, 0, 620, 420, { holes: [circle(24, 200, 120)] });
  const d = new Dial(k, { at: [-180, 60, 8], r: 90, marks: [[0, '0'], [0.25, '25'], [0.5, '50'], [0.75, '75'], [1, '100']], text: 'recall' });
  const e = new Dial(k, { at: [10, 90, 8], r: 40, ticks: 20 });
  const l = lamps(k, 4, 8);
  for (let i = 0; i < 4; i++) l.at(i, -60 + i * 40, -20, 8).glow(i, i % 2);
  const l2 = lamps(k, 2, 8, 0xf4f6f8);
  for (let i = 0; i < 2; i++) l2.at(i, 120 + i * 40, -20, 8).glow(i, i % 2);
  const c = new Cable(k, 26, 5);
  const plug = k.part((b) => void b.slab(40, 24, 18, M.white, { r: 4 }));
  s.cyl(14, 22, M.steel, { at: [-240, -140, 8] });
  const rods = k.copies(3, (b) => void b.cyl(2, 1, M.rod, { bevel: 0, segs: 10 }));
  return {
    update(f) {
      d.show(0.5 + 0.4 * Math.sin(f.t));
      e.show(0.8);
      d.step(f.dt);
      e.step(f.dt);
      const x = 160 + 60 * Math.sin(f.t);
      plug.position.set(x, -120, 12);
      c.set([-240, -140, 30], [0, 0, 60], [x - 20, -120, 21], [-90, -60, 10]);
      for (let i = 0; i < 3; i++) rods.aim(i, 200, 120, 20, 240 + 20 * i, 160 - 60 * i, 40 * i);
    },
  };
}
export default { size: [700, 480], build } satisfies RigModule;
