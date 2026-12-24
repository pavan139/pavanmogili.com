/**
 * Turtledove: 32 tools behind one approval.
 *
 * The app's MCP server has 32 tools. An assistant may ask for them at any time, but none of them
 * answers until a partner approves the connection on their iPhone. The switch on the phone is
 * that approval, and the panel is an interlock, as in a railway signal box. Every plug is a tool.
 *
 * What drives what:
 *  - the switch sends a signal up the cable. The wire in it pulls a crank, the crank moves the tie
 *    rod that joins the four gates, and their gaps come to stand under the sockets;
 *  - a motor turns one crank without a stop, and a frame of rods hands its turn on to all the
 *    others, as the coupling rod of a locomotive does. In front of each cam stands such a crank,
 *    and a clutch joins the two for half a turn: the cam lifts its plug. The next half turn lets
 *    it down again. The clutches take hold one after another, so the plugs go in as a wave;
 *  - with the gates shut the plugs come to lean on steel, their clutches slip, and they sink back.
 *    A gate cannot close through a plug, so when the approval ends the plugs come out first.
 *
 * A click on the phone throws the switch, and a click on a plug pushes it up by hand. The two facts
 * it shows, 32 tools and one approval, are in src/content.ts. The tools have no names here: the
 * numbers only count the plugs.
 */
import { type Builder, rrect, slot, soften } from '../build';
import { link } from '../machine';
import { Cam, TAU } from '../mechanics';
import { SIZE, clamp, ease, glide, lasting, mix, pointAt, type Eye, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips, plate, Track } from '../shared';
import { Grain, HUE, M, type Surf } from '../surf';

const COLS = 8;
const ROWS = 4;
const TOOLS = COLS * ROWS;
/** what the counter says, by the number of tools that are connected */
const CONNECTED = Array.from({ length: TOOLS + 1 }, (_, n) => `${n} of ${TOOLS}`);

/** seconds: until the first approval, how long it stands, and how long the panel then stays shut */
const FIRST = 0.3;
const OPEN = 9.4;
const SHUT = 8.8;
/** after a click the instrument leaves the switch alone for this long */
const VISITOR = 20;
/** seconds the signal takes to reach the panel, and from the first plug that sets off to the last */
const SIGNAL = 1.1;
const WAVE = 2;
/** at a shut gate a plug leans on it for this long, and all of them try again after this long */
const LEAN = 0.9;
const AGAIN = 6;

/** degrees: the speed of the motor, per second. A cam rests over REST with its plug down, lifts it over RISE, and rests again */
const SPEED = 170;
const REST = 60;
const RISE = 120;
/** seconds a clutch takes for half a turn. It takes hold softly, and lets go softly */
const SOFT = 0.35;
const HALF = lasting(180, SPEED, SOFT);
/** the wave runs along a row, and a row sets off when this much of the one before it has */
const wave = (i: number): number => ((i % COLS) + Math.floor(i / COLS) * 1.6) / (COLS - 1 + (ROWS - 1) * 1.6);
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** the phone's glass: black, and polished enough to show the room */
const GLASS: Surf = { c: 0x08090b, r: 0.1, m: 0, k: 0.22 };
const LENS: Surf = { c: 0x1d2430, r: 0.08, m: 0.2, k: 1 };
const HOLLOW: Surf = { c: 0x0b0c0e, r: 0.9, m: 0 };
/** darker than the usual steel, so that the plugs and the phone stand out against it */
const CRADLE: Surf = { c: 0x969a9f, r: 0.3, m: 1, g: Grain.brushX };
/** gunmetal, turned: the cranks stand out against the bright cams behind them and against the panel */
const CRANK: Surf = { c: 0x70747a, r: 0.26, m: 1, g: Grain.turned };
const LEVER: Surf = { c: 0xaeb2b6, r: 0.3, m: 1, g: Grain.brushY };

function build(k: Kit): Rig {
  const small = k.small;
  const s = k.still;
  const top = k.h / 2;

  // ------------------------------------------------------------------ where things go
  // the phone: upright beside the panel, or on its side above it. `z` is its back, `t` its depth
  const phone = small ? { x: 0, y: top - 69, w: 296, h: 138, r: 27, z: 14, t: 18 } : { x: -265, y: top - 236, w: 222, h: 464, r: 42, z: 20, t: 24 };
  const under = phone.y - phone.h / 2;
  const face = phone.z + phone.t + 2.5;
  const sheet = small ? { x: 24, y: phone.y, w: 226, h: 115, r: 18, t: 4 } : { x: phone.x, y: under + 116, w: 196, h: 206, r: 30, t: 5 };
  /** the opening the switch runs in, and how far it runs */
  const sw = small ? { x: 80, y: phone.y - 24, w: 90, h: 45 } : { x: phone.x + 33, y: sheet.y - 58, w: 104, h: 54 };
  const run = sw.w - sw.h;

  const panel = small ? { x: 0, y: -78, w: k.w, h: 264, t: 10 } : { x: k.w / 2 - 246, y: 0, w: 492, h: 552, t: 12 };
  const left = panel.x - panel.w / 2;
  const right = panel.x + panel.w / 2;
  const ceiling = panel.y + panel.h / 2;
  const headY = ceiling - (small ? 15 : 24);
  const pitch = small ? 36 : 48;
  const sockX = (c: number) => left + (small ? 50 : 83) + c * pitch;
  /**
   * A row, from its top down: the block with the sockets, the gate under it, a gap, the pin of a
   * plug, its body, and the roller it stands on. Then the cam that lifts it, and the crank of that.
   */
  const row = small
    ? { block: 8, gate: 3.6, gap: 2, pin: 8, r: 2.2, w: 24, h: 14, roller: 2.6, base: 3.8, lift: 8.6, disk: 5.4, arm: 4.2, bar: 3.4, slit: 7 }
    : { block: 18, gate: 6, gap: 4.6, pin: 22, r: 4.4, w: 32, h: 25, roller: 4.6, base: 6.4, lift: 16.6, disk: 9, arm: 6.2, bar: 5.6, slit: 12 };
  const rowTop = (r: number) => ceiling - (small ? 27 : 56) - r * (small ? 58.5 : 124);
  const gateY = -row.block - 0.8 - row.gate / 2;
  const restY = gateY - row.gate / 2 - row.gap - row.pin;
  /** from the top of a row: the axes of the rollers when the plugs are down, and those of the cams */
  const rollY = restY - row.h - row.roller - (small ? 0.4 : 1.6);
  const camY = rollY - row.roller - row.base;
  /** heights: what the plugs stand in, the cams and rollers, the cranks in front of them, and the rods on those */
  const bed = panel.t;
  const camZ = bed + (small ? 1 : 2);
  const camT = small ? 3 : 5;
  const diskZ = camZ + camT + 1;
  const barZ = diskZ + (small ? 2 : 4) + 0.4;
  const pinZ = bed + (small ? 7 : 13);
  const frontZ = bed + (small ? 13 : 23);
  /** the gates slide this far to either side of the middle */
  const slide = pitch / 4;

  /** the crank: its pivot, where along x the wire is tied to it, and the arm down to the tie rod */
  const crank = small ? { x: left + 24, y: headY - 2, wire: 15, down: 22 } : { x: left + 31, y: headY - 6, wire: -54, down: 58 };
  const crankZ = bed + (small ? 8 : 12);

  // ------------------------------------------------------------------ the phone on its cradle
  const cradle = small ? { w: 150, y: under - 5, h: 9 } : { w: 132, y: under - 6, h: 12 };
  s.prism(rrect(cradle.w, small ? 40 : 170, 6), phone.z - 3, M.alu, { at: [phone.x, under + (small ? 8 : -2), 0], bevel: 1.2 });
  s.box(cradle.w, cradle.h, face + 6, CRADLE, { at: [phone.x, cradle.y, (face + 6) / 2], bevel: 1.2 });
  s.slab(cradle.w, cradle.h + 8, 4, CRADLE, { at: [phone.x, cradle.y + 4, face + 2], r: 3, bevel: 1.2 });
  if (!small) for (const d of [-1, 1]) s.screw(phone.x + d * (cradle.w / 2 - 13), under - 72, phone.z - 3, 4, M.steel);
  // (built upright, then laid on its side)
  s.in({ at: [phone.x, phone.y, phone.z], rot: [0, 0, small ? Math.PI / 2 : 0] }, (b) => handset(b, Math.min(phone.w, phone.h), Math.max(phone.w, phone.h), phone.t, phone.r));

  // the approval sheet, with the opening the switch runs in
  const sy = sw.y - sheet.y;
  s.prism(rrect(sheet.w, sheet.h, sheet.r), sheet.t, M.white, {
    at: [sheet.x, sheet.y, face],
    bevel: 1.4,
    holes: [slot(sw.x - sheet.x - run / 2, sy, sw.x - sheet.x + run / 2, sy, sw.h, 14)],
  });
  s.slab(sw.w + 6, sw.h + 6, 0.8, HOLLOW, { at: [sw.x, sw.y, face], bevel: 0 });
  const px = small ? 17 : 22.5;
  const tx = sheet.x - sheet.w / 2 + 16;
  const ty = sheet.y + sheet.h / 2 - (small ? 25 : 42);
  s.label('An assistant', px, { at: [tx, ty, face + sheet.t] });
  s.label('asks for access', px, { at: [tx, ty - px * 1.22, face + sheet.t] });
  s.label('Allow', small ? 17 : 20, { at: [tx, sw.y - (small ? 6 : 7), face + sheet.t] });
  if (!small) s.label('Turtledove', 21, { at: [phone.x, phone.y + 93, face], ink: 'light', align: 'center' });

  /** the switch: a turned knob on a dark seat, and the red tongue it draws out behind it */
  const knob = k.part((b) => {
    const r = sw.h / 2;
    const h = small ? 14 : 20;
    b.slab(run + r, sw.h + 1, 1.2, M.red, { at: [-(run + r) / 2, 0, 0], bevel: 0 });
    b.cyl(r + 0.5, 1.4, M.ink, { at: [0, 0, 1.2], segs: 40, bevel: 0.3 });
    b.lathe([[r * 0.88, 2.4], [r * 0.88, h - 1], [r * 0.8, h], [r * 0.72, h], [r * 0.62, h - 1.8], [0, h - 3]], M.turned, { segs: 44, bevel: 0.7 });
  });

  // ------------------------------------------------------------------ the panel
  plate(s, panel.x, panel.y, panel.w, panel.h, { t: panel.t });
  s.label('MCP server', small ? 12 : 14, { at: [sockX(0) - row.w / 2 + (small ? 12 : 0), headY - 5, panel.t], ink: 'light' });
  /** between two plugs, and outside the first and the last of a row */
  const between = (i: number) => sockX(0) + (i - 0.5) * pitch;
  const bedW = COLS * pitch + (small ? 4 : 8);
  const bedX = sockX((COLS - 1) / 2);
  for (let r = 0; r < ROWS; r++) {
    const y = rowTop(r);
    // the block: a back, a top, and in front of them the walls between the sockets
    s.box(bedW, row.block, 3, HOLLOW, { at: [bedX, y - row.block / 2, bed + 1.5], bevel: 0 });
    s.box(bedW, row.block * 0.34, frontZ - bed, M.black, { at: [bedX, y - row.block * 0.17, (bed + frontZ) / 2], bevel: 0.8 });
    for (let i = 0; i <= COLS; i++) {
      const end = i % COLS ? 0 : row.slit / 2;
      const x = between(i) + (i ? -end : end) * 0.5;
      s.box(pitch - row.slit - end, row.block, frontZ - bed + 0.6, M.black, { at: [x, y - row.block / 2, (bed + frontZ + 0.6) / 2], bevel: 0.8 });
      // and what the bodies slide between
      const high = row.h * 1.05;
      s.box(pitch - row.w - (small ? 3 : 4), high, frontZ - bed - (small ? 3 : 5), M.black, { at: [between(i), y + restY - row.h / 2 + row.lift * 0.42, (bed + frontZ - (small ? 3 : 5)) / 2], bevel: 0.9 });
      if (!small) s.screw(between(i), y + restY - row.h / 2 + row.lift * 0.42, frontZ - 5, 2.4, M.steel);
    }
    // lips that keep the gate on its way
    for (const i of [1, 4, 7]) s.box(small ? 7 : 11, row.gate + (small ? 3 : 5), small ? 1.4 : 2, M.black, { at: [between(i), y + gateY - (small ? 0.5 : 1), frontZ + (small ? 0.9 : 1.6)], bevel: 0.5 });
  }

  /** the four gates and the tie rod that joins them are one piece: open, a gap stands under every socket */
  const gates = k.part((b) => {
    const a = crank.x - (small ? 4 : 8);
    const z = sockX(COLS - 1) + pitch / 2 - row.slit / 2 - slide;
    for (let r = 0; r < ROWS; r++) {
      const y = rowTop(r) + gateY;
      b.box(z - a, row.gate, small ? 2 : 4, M.steel, { at: [(a + z) / 2, y, bed + (small ? 2.4 : 5)], bevel: 0.6 });
      for (let i = 1; i <= COLS; i++) b.box(pitch - row.slit, row.gate, frontZ - bed - (small ? 3.4 : 7), M.steel, { at: [between(i) - slide, y, (bed + frontZ + (small ? 3.4 : 7)) / 2], bevel: 0.8 });
    }
    const [y1, y0] = [Math.max(rowTop(0) + gateY, crank.y - crank.down) + (small ? 4 : 9), rowTop(ROWS - 1) + gateY - (small ? 4 : 9)];
    b.slab(small ? 9 : 15, y1 - y0, small ? 3 : 4, LEVER, { at: [crank.x, (y0 + y1) / 2, bed + (small ? 3.4 : 7)], r: 4 });
    for (let r = small ? 1 : 0; r < ROWS; r++) b.screw(crank.x, rowTop(r) + gateY, bed + (small ? 6.4 : 11), small ? 2.4 : 4);
  });

  s.cyl(small ? 4 : 7, crankZ - panel.t, M.turned, { at: [crank.x, crank.y, panel.t], segs: 14 });
  const bell = k.part(
    (b) => {
      const { wire: a, down: d } = crank;
      const w = small ? 5 : 9;
      const e = w * 0.7;
      const m = Math.sign(a);
      b.prism(soften([[a + m * e, -e], [m * w * 1.6, -w * 1.6], [m * e, -d - e], [-m * e, -d - e], [-m * w * 1.5, w * 1.5], [a + m * e, e]], w, 4), 5, LEVER, { bevel: 1 });
      b.lathe([[w * 1.05, 5], [w * 1.05, 8], [0, 8]], M.turned, { segs: 20 });
      b.screw(0, 0, 8, w * 0.5);
      b.screw(0, -d, 5, w * 0.45);
      b.screw(a, 0, 5, w * 0.45);
    },
    { at: [crank.x, crank.y, crankZ] },
  );

  // ------------------------------------------------------------------ the plugs, and what lifts them
  /** a cam: its plug is down when it hangs, and up when it stands on its head, half a turn later */
  const cam = new Cam(
    (part) => {
      const off = Math.abs(((((0.25 - part) % 1) + 1) % 1) * 360 - 180);
      return row.lift * (0.5 + 0.5 * Math.cos(Math.PI * clamp((off - REST / 2) / RISE)));
    },
    row.base,
    row.roller,
  );
  const cams = k.copies(TOOLS, (b) => void b.prism(cam.outline(small ? 32 : 44), camT, M.turned, { bevel: 0.6 }));
  const plugs = k.copies(TOOLS, (b) => {
    // from the lower end of its pin: the pin of a jack plug, with a dark ring, up to its round tip
    b.in({ rot: [-Math.PI / 2, 0, 0], at: [0, 0, pinZ] }, (q) => {
      const [p, l] = [row.r, row.pin];
      q.lathe([[p, 0], [p, l - p * 1.1], [p * 0.62, l - p * 0.3], [0, l]], M.brass, { segs: small ? 9 : 14, bevel: 0.5 });
      if (!small) q.lathe([[p * 1.04, l * 0.5], [p * 1.04, l * 0.6]], M.ink, { segs: 14, bevel: 0 });
      q.cyl(p * 1.7, small ? 1.6 : 3, M.steel, { at: [0, 0, -0.4], segs: small ? 9 : 14, bevel: 0.4 });
    });
    const back = small ? 1 : 2;
    b.box(row.w, row.h, frontZ - bed - back + 1, M.white, { at: [0, -row.h / 2, (bed + back + frontZ + 1) / 2], bevel: small ? 1 : 1.8 });
    const down = rollY - restY;
    b.box(row.roller * 1.1, -down - row.h + 3, camT, M.gray, { at: [0, (down - row.h + 3) / 2, camZ + camT / 2], bevel: 0.3 });
    b.cyl(row.roller, camT, M.brass, { at: [0, down, camZ + 0.4], segs: small ? 10 : 16, bevel: 0.5 });
  });
  const numbers = k.prints(TOOLS, 'dark');
  const size = small ? 11 : 14.5;
  for (let i = 0; i < TOOLS; i++) numbers.print(i, k.print(String(i + 1), size, 650), size, 0, 0, frontZ + 1.3);
  /** (the middle of a line of print is not the middle of its sheet: how far off it is) */
  const drop = Float32Array.from({ length: TOOLS }, (_, i) => numbers.y[i * 4 + 3]! - row.h / 2);

  // the cranks: one on every cam, and at the end of each row one that joins it to the others
  const lastX = sockX(COLS - 1) + (small ? 27 : 45);
  const disks = k.copies(TOOLS + ROWS, (b) => {
    b.cyl(row.disk, barZ - diskZ - 0.4, CRANK, { segs: small ? 14 : 22, bevel: 0.7 });
    b.cyl(row.disk * 0.3, barZ - diskZ - 0.1, M.black, { segs: 10, bevel: 0.2 });
  });
  for (let i = 0; i < TOOLS + ROWS; i++) {
    const r = i < TOOLS ? Math.floor(i / COLS) : i - TOOLS;
    disks.at(i, i < TOOLS ? sockX(i % COLS) : lastX, rowTop(r) + camY, diskZ);
  }
  const rods = k.part((b) => {
    const t = small ? 2.4 : 4;
    for (let r = 0; r < ROWS; r++) {
      const y = rowTop(r) + camY;
      link(b, lastX - sockX(0), row.bar, t, M.steel, { at: [sockX(0), y, 0], solid: true, bore: 0.5 });
      for (let c = 0; c <= COLS; c++) b.cyl(row.bar * 0.32, t + (small ? 0.8 : 1.4), M.brass, { at: [c < COLS ? sockX(c) : lastX, y, 0], segs: 10, bevel: 0.3 });
    }
    const [y0, y1] = [rowTop(ROWS - 1) + camY, rowTop(0) + camY];
    b.slab(row.bar, y1 - y0, t * 0.8, M.steel, { at: [lastX, (y0 + y1) / 2, 0], bevel: 0.6 });
  });
  // the motor, seen from the front: its shaft is the axis of the last crank
  const motor = { y: rowTop(ROWS - 1) + camY, w: small ? 18 : 34 };
  s.slab(motor.w, motor.w, diskZ - 1 - bed, M.gray, { at: [lastX, motor.y, bed], r: 3, bevel: 1.2 });
  for (const i of [-1, 1]) for (const j of [-1, 1]) s.screw(lastX + i * motor.w * 0.37, motor.y + j * motor.w * 0.37, diskZ - 1, small ? 1.4 : 2.4, M.steel);
  for (let r = 0; r < ROWS - 1; r++) s.cyl(row.disk * 0.8, diskZ - bed, M.turned, { at: [lastX, rowTop(r) + camY, bed], segs: 14, bevel: 0.6 });

  const count = new Flips(k, 1, { w: small ? 62 : 84, h: small ? 18 : 24, px: small ? 12 : 15 });
  // (it stands higher than the print beside it, and so it is seen further up: it makes up for that)
  count.at(0, right - (small ? 51 : 79), headY * (small ? 0.985 : 0.979), panel.t + (small ? 10 : 14));
  s.label('Tools connected', small ? 11 : 13, { at: [right - (small ? 88 : 132), headY - 4.5, panel.t], ink: 'light', weight: 500, align: 'right' });

  // ------------------------------------------------------------------ the cable, and the wire in it
  const wireX = crank.x + crank.wire;
  const wireZ = crankZ + 2.5;
  /** where the cable leaves the cradle, and where its wire comes out at the other end */
  const start = small ? cradle.y : cradle.y - 38;
  const end = small ? crank.y + 15 : crank.y - 38;
  const cableR = small ? 4 : 6.5;
  const bend = small ? 13 : 30;
  const track = new Track([[phone.x + (small ? 3 - cradle.w / 2 : 40), start, 24], [wireX, start, small ? wireZ : 20], [wireX, end, wireZ]], bend);
  const links = k.copies(small ? 30 : 72, (b) => void b.cyl(cableR, 1, { ...M.rubber, r: 0.55 }, { bevel: 0, segs: 12 }));
  const step = track.length / links.max;
  for (let i = 0; i < links.max; i++) {
    const a = track.at(i * step);
    const b = track.at((i + 1) * step);
    // (in the bend it runs far into its neighbors, so that no gap opens on the outside)
    const chord = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const e = -(chord < step - 1e-6 ? cableR * Math.tan(step / bend) : 0.1) / chord;
    links.aim(i, mix(a.x, b.x, e), mix(a.y, b.y, e), mix(a.z, b.z, e), mix(b.x, a.x, e), mix(b.y, a.y, e), mix(b.z, a.z, e));
  }
  if (!small) {
    s.box(40, 26, 26, M.black, { at: [phone.x + 32, start, phone.z + 10], bevel: 2 });
    s.cyl(9, 12, M.steel, { at: [phone.x + 50, start, 24], rot: [0, Math.PI / 2, 0], segs: 6 });
    // clips that hold it off the wall, and the sleeve its wire comes out of
    for (const y of [-150, 0, 140]) {
      const { z } = track.at(track.length - (end - y));
      s.box(19, 11, z, M.black, { at: [wireX, y, z / 2] });
      s.box(19, 11, 5, M.black, { at: [wireX, y, z + cableR + 1], bevel: 1.4 });
    }
    s.box(30, 16, wireZ + 4, M.black, { at: [wireX + 9, end - 4, (wireZ + 4) / 2], bevel: 1.4 });
    s.cyl(9, 26, M.steel, { at: [wireX, end - 14, wireZ], rot: [-Math.PI / 2, 0, 0], segs: 6 });
  }
  const wire = k.part((b) => void b.rod([0, 0, 0], [0, small ? 24 : -44, 0], small ? 1.2 : 1.8, M.rod, { segs: 8 }));

  // ------------------------------------------------------------------ what its parts say
  const rowsH = rowTop(0) - rowTop(ROWS - 1);
  k.tell({ x: sheet.x, y: sheet.y, z: face + sheet.t, w: sheet.w, h: sheet.h, name: 'Phone request', plain: 'An assistant asks for access, and a partner decides with this switch.', exact: 'Each assistant connects through OAuth' });
  k.tell({ x: small ? phone.x - 64 : wireX, y: (start + end) / 2, z: 22, w: small ? 30 : 26, h: small ? 24 : end - start, name: 'Cable', plain: 'It carries the approval from the phone to the panel. It turns red as the signal passes.', exact: 'A wire in a sleeve (a Bowden cable)' });
  k.tell({ x: crank.x, y: (rowTop(0) + rowTop(ROWS - 1)) / 2 + gateY, z: bed + 12, w: small ? 14 : 24, h: rowsH + (small ? 20 : 36), name: 'Tie rod', plain: 'The crank at its top moves it sideways, and all four gates move with it.', exact: 'One approval opens the way for all 32 tools' });
  for (let r = 0; r < ROWS; r++) k.tell({ x: bedX, y: rowTop(r) + gateY, z: frontZ, w: bedW, h: row.gate + (small ? 6 : 8), name: 'Gate', plain: 'A steel bar with gaps. Closed, it stands between the plugs and their sockets.', exact: 'No tool answers before the connection is approved' });
  for (let r = 0; r < ROWS; r++) k.tell({ x: bedX, y: rowTop(r) + restY + row.lift / 2 - row.h / 2, z: frontZ, w: bedW, h: row.h + row.lift, name: 'Plugs', plain: 'Each plug is one tool that the assistant can use once it is connected.', exact: '32 tools on a Model Context Protocol (MCP) server' });
  for (let r = 0; r < ROWS; r++) k.tell({ x: bedX, y: rowTop(r) + camY, z: barZ, w: bedW, h: row.disk * 2 + 4, name: 'Cams and rods', plain: 'The rods never stand still. A clutch joins each cam to them for half a turn, and the cam lifts its plug.', exact: 'Cranks in parallel, each with a half-turn clutch that slips at a shut gate' });
  k.tell({ x: lastX, y: motor.y, z: barZ, w: motor.w, h: motor.w, name: 'Motor', plain: 'It turns one crank all the time, and the rods turn the others.', exact: 'One motor and 36 cranks' });
  k.tell({ x: right - (small ? 51 : 79), y: headY, z: bed + 26, w: small ? 62 : 84, h: small ? 18 : 24, name: 'Counter', plain: 'How many of the tools are connected now.', exact: 'One approval covers all 32' });

  // ------------------------------------------------------------------ its state
  let on = false;
  /** seconds until the switch is thrown again, by itself */
  let wait = FIRST;
  const thumb = new Spring(0);
  const lure = new Spring(0);
  const dip = new Spring(0, 0, 120);
  /** the cable, link by link from the phone: which of them carry the approval, and how red they are */
  const live = new Float32Array(links.max);
  const red = new Float32Array(links.max);
  let moved = 0;
  const lever = new Spring(0, 0, 26);
  /** the crank of the motor, which never stops, and where it is when everything is connected */
  const DONE = 4.16;
  let crankAt = DONE;
  /** whether the plugs are sent in, and for how many seconds they have been sent in or out */
  let sent = false;
  let gone = 0;
  /** each cam: whether its plug is to be up, whether it was after the last half turn, and the seconds of the one it makes now, or -1 */
  const wanted = new Uint8Array(TOOLS);
  const made = new Uint8Array(TOOLS);
  const since = new Float32Array(TOOLS).fill(-1);
  /** how far a cam turns until its plug comes to lean on a shut gate, how far it has, and the seconds since they began to try */
  const stop = rad(180 - REST / 2 - (Math.acos((2 * row.gap) / row.lift - 1) / Math.PI) * RISE);
  const leans = Array.from({ length: TOOLS }, () => new Spring(0, 0, 70));
  let tries = -1;
  /** whether a plug is in the way of the gates, or on its way there, and the plugs that somebody pushes */
  let blocked = false;
  const pushed = new Float32Array(TOOLS);
  const push = Array.from({ length: TOOLS }, () => new Spring(0, 0, 90));

  function toggle(hold: number): void {
    on = !on;
    wait = hold;
  }
  const onPhone = (x: number, y: number) => (small ? y > ceiling : x < left - 40);
  let eye: Eye = { x: 0, y: 0, z: 1215 };
  /** The plug that is seen at a point, or -1. */
  function plugAt(px: number, py: number): number {
    const { x, y } = pointAt(px, py, frontZ, eye);
    const c = Math.round((x - sockX(0)) / pitch);
    if (c < 0 || c >= COLS) return -1;
    for (let r = 0; r < ROWS; r++) if (y < rowTop(r) + gateY - row.gate && y > rowTop(r) + restY - row.h - 4) return r * COLS + c;
    return -1;
  }

  function draw({ dt, pointer }: Frame, all: boolean): void {
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));

    // the switch gives under a finger, and leans the other way when it is pointed at
    const touched = pointer.over && onPhone(pointer.x, pointer.y);
    thumb.to = on ? 1 : 0;
    dip.to = touched && pointer.down ? 1 : 0;
    lure.to = touched && !pointer.down ? 0.07 : 0;
    const at = mix(to(lure), 1 - lure.x, to(thumb));
    knob.position.set(sw.x + (at - 0.5) * run, sw.y, face + 0.9 - to(dip) * 1.6);

    // the signal runs along the cable link by link, and so does the end of it
    if (all) live.fill(on ? 1 : 0);
    else
      for (moved += (dt * links.max) / SIGNAL; moved >= 1; moved--) {
        live.copyWithin(1, 0, links.max - 1);
        live[0] = thumb.x > 0.7 ? 1 : 0;
      }
    for (let i = 0; i < links.max; i++) {
      red[i] = all ? live[i]! : ease(red[i]!, live[i]!, 8, dt);
      links.tint(i, HUE.red, red[i]!);
    }
    const approved = live[links.max - 1] === 1;

    // the crank follows it and takes the gates along, but never while a plug is in their way
    lever.to = approved || (!all && lever.to && blocked) ? 1 : 0;
    const open = to(lever);
    const x = (open - 0.5) * 2 * slide;
    const turn = Math.asin(clamp(x / crank.down, -1, 1));
    gates.position.x = x;
    bell.rotation.z = turn;
    wire.position.set(crank.x + crank.wire * Math.cos(turn), crank.y + crank.wire * Math.sin(turn), wireZ);

    // the motor hands its turn on to all the cranks
    crankAt = all ? DONE : (crankAt + rad(SPEED) * dt) % TAU;
    rods.position.set(row.arm * Math.cos(crankAt), row.arm * Math.sin(crankAt), barZ);

    // the plugs are sent in as soon as the gates will be out of their way, and out when the approval ends
    if (sent !== (approved && (sent || open + lever.v * 0.3 > 0.95))) {
      sent = !sent;
      gone = 0;
    }
    gone += dt;
    // with the gates shut they try all the same, again and again
    tries = on || open > 0.3 ? -0.2 : tries > AGAIN ? 0 : tries + dt;

    blocked = false;
    let connected = 0;
    const over = pointer.over && !touched && open < 0.05 ? plugAt(pointer.x, pointer.y) : -1;
    for (let i = 0; i < TOOLS; i++) {
      const px = sockX(i % COLS);
      const y = rowTop(Math.floor(i / COLS));
      // the wave comes past, the clutch takes hold, and after half a turn it lets go
      const later = wave(i) * WAVE;
      if (all || gone >= later) wanted[i] = sent ? 1 : 0;
      if (all) made[i] = wanted[i]!;
      if (all || (since[i]! < 0 && made[i] === wanted[i])) since[i] = -1;
      else if ((since[i] = Math.max(0, since[i]!) + dt) >= HALF) {
        made[i]! ^= 1;
        since[i] = -1;
      }
      leans[i]!.to = tries >= later && tries < later + LEAN ? stop : 0;
      const by = (made[i]! + (since[i]! < 0 ? 0 : glide(since[i]!, HALF, SOFT))) * Math.PI + to(leans[i]!);
      cams.pose(i, px, y + camY, camZ, 0, 0, by);
      const lift = cam.out(by) - row.base - row.roller;
      if (lift > row.gap * 0.6 || (since[i]! >= 0 && !made[i])) blocked = true;
      // (a finger lifts a plug off its cam, as far as a shut gate lets it)
      pushed[i]! -= dt;
      push[i]!.to = open < 0.05 ? (pushed[i]! > 0 ? row.gap : i === over ? row.gap * 0.4 : 0) : 0;
      const up = Math.max(lift, to(push[i]!));
      plugs.at(i, px, y + restY + up, 0);
      numbers.slide(i, px, y + restY + up + drop[i]!);
      if (lift > row.lift * 0.6) connected++;
    }
    count.show(0, CONNECTED[connected]!).step(dt, all);

    if (on) k.say(connected === TOOLS ? 'All 32 tools are connected, because a partner said yes.' : 'A partner allows it on the phone. The gates open, and the tools connect.');
    else if (lever.to || open > 0.3) k.say('The switch is off again. The plugs come out, and the gates shut.');
    else k.say(all ? 'An assistant asks for access. The gates are shut.' : 'Without approval, the plugs stop at the gates.');
  }

  let first = true;
  return {
    update(f) {
      eye = f.eye;
      if (f.calm) {
        // the approval stands and every plug is in, until the visitor throws the switch
        if (first) on = true;
        first = false;
        draw(f, true);
        return false;
      }
      wait -= f.dt;
      if (wait <= 0) toggle(on ? SHUT : OPEN);
      draw(f, first);
      first = false;
      return true;
    },
    press(x, y) {
      const i = onPhone(x, y) || lever.x > 0.05 ? -1 : plugAt(x, y);
      if (i < 0) return toggle(VISITOR);
      wait = Math.max(wait, 6);
      pushed[i] = 1.6;
    },
  };
}

/** An upright phone, its back at z = 0: a steel band with its keys, the glass, and the camera. */
function handset(b: Builder, w: number, h: number, t: number, r: number): void {
  const rim = w * 0.034;
  b.prism(rrect(w, h, r), t, M.black, { side: M.steelY, bevel: t * 0.27, round: 3, back: true });
  b.prism(rrect(w - rim * 2, h - rim * 2, r - rim), 2.5, GLASS, { at: [0, 0, t], bevel: 1.4 });
  const keys = [[-1, 0.32, 0.056], [-1, 0.215, 0.09], [-1, 0.103, 0.09], [1, 0.185, 0.146]] as const;
  for (const [side, y, l] of keys) b.box(3.4, l * h, t / 3, M.steelY, { at: [(side * w) / 2, y * h, t / 2], bevel: 1.1 });
  const island = { w: w * 0.28, h: w * 0.082 };
  const lens = island.h * 0.27;
  b.in({ at: [0, h / 2 - w * 0.13, t + 2.5] }, (q) => {
    q.prism(rrect(island.w, island.h, island.h / 2), 0.6, HOLLOW, { bevel: 0.3 });
    q.lathe([[lens, 0], [lens, 1.1], [lens * 0.7, 1.1], [0, 0.8]], LENS, { at: [island.w / 2 - island.h / 2, 0, 0.5], segs: 16, bevel: 0.2 });
  });
}

export default { ...SIZE.l, pace: 2, begin: 0.55, build } satisfies RigModule;
