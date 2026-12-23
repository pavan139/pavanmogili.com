/**
 * Turtledove: 32 tools behind one approval.
 *
 * The app's MCP server has 32 tools. An assistant may ask for them at any time, but none of them
 * answers until a partner approves the connection on their iPhone. The switch on the phone is
 * that approval, and the panel is an interlock, as in a railway signal box:
 *
 *  - every socket is a tool. Four steel shutters lie over them with their holes between the
 *    sockets, so a plug that tries to go in strikes steel and falls back;
 *  - the switch sends a signal up the cable. The wire pulls a crank, the crank moves the tie rod
 *    that joins the shutters, and the holes come to stand over the sockets;
 *  - the plugs swing in, one after another, and a lamp lights for each full row. The shutters
 *    cannot close over a plug, so when the approval is withdrawn the plugs come out first.
 *
 * A click on the phone throws the switch, and a click on a plug makes that plug try. The two facts
 * it shows, 32 tools and one approval, are in src/content.ts. The tools have no names here: the
 * numbers only count the sockets.
 */
import { circle, rrect, slot, soften, type Builder, type V2 } from '../build';
import { SIZE, clamp, ease, mix, ramp, type Frame, type Kit, type Rig, type RigModule, Spring } from '../rig';
import { Flips, lamps, plate, Track } from '../shared';
import { Grain, HUE, M, type Surf } from '../surf';

const COLS = 8;
const ROWS = 4;
const TOOLS = COLS * ROWS;
/** what the counter says, by the number of tools that are connected */
const CONNECTED = Array.from({ length: TOOLS + 1 }, (_, n) => `${n} of ${TOOLS}`);

/** seconds: until the first approval, how long it stands, and how long the panel then stays shut */
const FIRST = 2.8;
const OPEN = 7.8;
const SHUT = 5.2;
/** a plug tries its luck this long before an approval */
const TRY = 1.9;
/** after a click the instrument leaves the switch alone for this long */
const VISITOR = 14;
/** seconds the signal takes to reach the panel, and a plug to swing in or out */
const SIGNAL = 0.8;
const SWING = 0.46;
/** seconds between one plug and the next: going in, coming out */
const NEXT = { in: 0.085, out: 0.035 };
/** a plug that has got this far is in */
const IN = 0.9;
/** seconds the counter takes for one turn */
const TURN = 0.16;
/** the plugs that try the shutters, one in each round */
const TRIES = [10, 20, 5, 26];
/** how far a waiting plug leans out of the page, and how far one gets against a shut shutter */
const REST = 1.68;
const STOPPED = 0.27;

/** the phone's glass: black, and polished enough to show the room */
const GLASS: Surf = { c: 0x08090b, r: 0.1, m: 0, k: 0.22 };
const LENS: Surf = { c: 0x1d2430, r: 0.08, m: 0.2, k: 1 };
const HOLLOW: Surf = { c: 0x0b0c0e, r: 0.9, m: 0 };
/** darker than the usual steel, so that the white plugs and the phone stand out against it */
const SHUTTER: Surf = { c: 0x969a9f, r: 0.3, m: 1, g: Grain.brushX };
const LEVER: Surf = { c: 0xaeb2b6, r: 0.3, m: 1, g: Grain.brushY };

/** How far a plug has got, 0 to 1, when the shutter is shut: it strikes, bounces and falls back. */
function strike(t: number): number {
  if (t < 0.3) return (t / 0.3) ** 2;
  if (t < 0.52) return 1 - 0.2 * Math.sin(((t - 0.3) / 0.22) * Math.PI);
  return 1 - ramp(0.52, 1.1, t);
}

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
  const sockX = (c: number) => left + (small ? 57 : 83) + c * pitch;
  const sockY = (r: number) => ceiling - (small ? 40 : 70) - r * (small ? 58.5 : 122);
  /** radius and half length of a plug's body, radius and length of its pin, length of its arm */
  const plug = small ? { r: 9, half: 7, pin: 4.4, len: 9, arm: 30 } : { r: 13, half: 12, pin: 6.2, len: 18, arm: 60 };
  const barH = small ? 25 : 40;
  const hole = small ? 9 : 12.4;
  /** heights: the bed the sockets are let into, the shutter on it, and the hinges of the plugs */
  const bedZ = panel.t + (small ? 8 : 11);
  const shutZ = bedZ + 1;
  const shutT = small ? 3 : 4;
  const hingeZ = shutZ + shutT + 1 + plug.half;
  /** the shutters slide this far to either side of the middle */
  const slide = pitch / 4;

  /** the crank: its pivot, where along x the wire is tied to it, and the arm down to the tie rod */
  const crank = small ? { x: left + 24, y: headY - 2, wire: 15, down: 24 } : { x: left + 31, y: headY - 6, wire: -54, down: 58 };
  const crankZ = shutZ + shutT * 2 + 1;

  // ------------------------------------------------------------------ the phone on its cradle
  const cradle = small ? { w: 150, y: under - 5, h: 9 } : { w: 132, y: under - 6, h: 12 };
  s.prism(rrect(cradle.w, small ? 40 : 170, 6), phone.z - 3, M.alu, { at: [phone.x, under + (small ? 8 : -2), 0], bevel: 1.2 });
  s.box(cradle.w, cradle.h, face + 6, SHUTTER, { at: [phone.x, cradle.y, (face + 6) / 2], bevel: 1.2 });
  s.slab(cradle.w, cradle.h + 8, 4, SHUTTER, { at: [phone.x, cradle.y + 4, face + 2], r: 3, bevel: 1.2 });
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
  s.label('MCP server', small ? 12 : 14, { at: [sockX(0) - plug.r, headY - 5, panel.t], ink: 'light' });
  /** the round holes of one row as outlines, `off` px from the sockets, in a bar around x */
  const holes = (x: number, off: number): V2[][] => Array.from({ length: COLS }, (_, c) => circle(hole, sockX(c) + off - x, 0, 22));
  // (shut, the first hole stands outside the first socket)
  const bed = { a: sockX(0) - pitch / 2 - hole - 4, b: sockX(COLS - 1) + hole + 6 };
  const bedX = (bed.a + bed.b) / 2;
  for (let r = 0; r < ROWS; r++) {
    const y = sockY(r);
    s.prism(rrect(bed.b - bed.a, barH + 5, 3), bedZ - panel.t, M.alu, { at: [bedX, y, panel.t], holes: holes(bedX, 0), bevel: 0.8 });
    for (let c = 0; c < COLS; c++) {
      s.cyl(hole, 1, HOLLOW, { at: [sockX(c), y, panel.t], segs: 14, bevel: 0 });
      s.lathe([[hole, 0], [hole, bedZ - panel.t], [plug.pin * 1.36, bedZ - panel.t], [plug.pin * 1.36, 1]], M.turned, { at: [sockX(c), y, panel.t], segs: 18, bevel: 0.6 });
    }
    // clips that keep the shutter on its bed
    const clipZ = shutZ + shutT + 3;
    for (const c of [0.5, 3.5, 6.5])
      for (const d of [-1, 1]) s.box(small ? 8 : 12, small ? 5 : 7, clipZ - panel.t, M.black, { at: [sockX(c), y + d * (barH / 2 + 1), (clipZ + panel.t) / 2], bevel: 0.8 });
    // the rod the plugs of this row are hinged on
    const hy = y - plug.arm;
    const x0 = sockX(0) - pitch * 0.46;
    s.rod([x0, hy, hingeZ], [bed.b, hy, hingeZ], small ? 2 : 3, M.rod, { segs: 10 });
    for (const x of [x0 + 1, sockX(3.5), bed.b - 1]) s.box(small ? 4 : 6, small ? 9 : 14, hingeZ + 5 - panel.t, M.black, { at: [x, hy, (hingeZ + 5 + panel.t) / 2] });
  }

  /** the four shutters and the tie rod that joins them are one piece */
  const shutters = k.part((b) => {
    const a = crank.x - (small ? 5 : 8);
    const z = sockX(COLS - 1) + hole + 2 + slide;
    const x = (a + z) / 2;
    for (let r = 0; r < ROWS; r++) {
      b.prism(rrect(z - a, barH, 3), shutT, SHUTTER, { at: [x, sockY(r), shutZ], holes: holes(x, -slide), bevel: 0.8 });
      b.screw(crank.x, sockY(r), shutZ + shutT * 2, small ? 3 : 4.4);
    }
    const y1 = crank.y - crank.down + (small ? 5 : 9);
    const y0 = sockY(ROWS - 1) - barH / 2 + 2;
    b.slab(small ? 9 : 15, y1 - y0, shutT, LEVER, { at: [crank.x, (y0 + y1) / 2, shutZ + shutT], r: 5 });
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

  // ------------------------------------------------------------------ the plugs, each on an arm
  const plugs = k.copies(TOOLS, (b) => {
    const { r, half, pin, len, arm } = plug;
    const w = small ? 3 : 4.5;
    b.in({ at: [0, arm, 0] }, (q) => {
      // the pin of a jack plug: a round tip and a dark ring
      q.lathe([[0, -half - len], [pin * 0.5, -half - len + 0.6], [pin, -half - len + pin * 0.8], [pin, -half]], M.rod, { segs: 12, bevel: 0.6 });
      q.lathe([[pin * 1.03, -half - len * 0.42], [pin * 1.03, -half - len * 0.3]], M.ink, { segs: 12, bevel: 0 });
      q.lathe([[pin, -half], [r - 1, -half], [r, -half + 1], [r, half - 2.4], [r - 2.4, half], [0, half]], M.white, { segs: 20, bevel: 0.6 });
      q.lathe([[r, -half * 0.3], [r + 1.4, -half * 0.3], [r + 1.4, half * 0.3], [r, half * 0.3]], M.steel, { segs: 20, bevel: 0.5 });
    });
    b.prism([[-w * 1.3, 0], [w * 1.3, 0], [w * 0.8, arm - r], [-w * 0.8, arm - r]], w, LEVER, { at: [0, 0, -w / 2], bevel: 0.7 });
    b.cyl(w * 1.4, w * 3, M.steel, { at: [-w * 1.5, 0, 0], rot: [0, Math.PI / 2, 0], segs: 12 });
  });
  const numbers = k.prints(TOOLS, 'dark');
  /** (the middle of a line of print is not the middle of its sheet: how far off it is) */
  const drop = new Float32Array(TOOLS);
  for (let i = 0; i < TOOLS; i++) {
    const size = small ? 10.5 : 14;
    numbers.print(i, k.print(String(i + 1), size, 600), size, 0, 0, 0);
    drop[i] = numbers.y[i * 4 + 3]!;
  }
  /** Lean a plug out by this angle; at 0 it is home. */
  function lean(i: number, a: number): void {
    const x = sockX(i % COLS);
    const y = sockY(Math.floor(i / COLS)) - plug.arm;
    const up = plug.arm + drop[i]!;
    const out = plug.half + 0.3;
    plugs.pose(i, x, y, hingeZ, a, 0, 0);
    numbers.pose(i, x, y + up * Math.cos(a) - out * Math.sin(a), hingeZ + up * Math.sin(a) + out * Math.cos(a), a, 0, 0);
  }

  const lights = lamps(k, ROWS, small ? 5 : 7);
  for (let r = 0; r < ROWS; r++) lights.at(r, right - (small ? 10 : 14), sockY(r), panel.t);

  const count = new Flips(k, 1, { w: small ? 62 : 84, h: small ? 18 : 24, px: small ? 12 : 15, time: TURN });
  count.at(0, right - (small ? 51 : 79), headY, panel.t + (small ? 10 : 14));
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

  // ------------------------------------------------------------------ its state
  let on = false;
  /** seconds until the switch is thrown again, by itself */
  let wait = FIRST;
  const thumb = new Spring(0, 0, 260, 0.78);
  const dip = new Spring(0, 0, 420, 0.8);
  /** the cable, link by link from the phone: which of them carry the approval */
  const live = new Float32Array(links.max);
  let moved = 0;
  const lever = new Spring(0, 0, 110, 0.85);
  /** the shutters stand open, and for how long they have, or have not */
  let clear = false;
  let since = 9;
  /** how far each plug is in, whether the visitor holds it out, and how near the pointer is */
  const home = new Float32Array(TOOLS);
  const held = new Uint8Array(TOOLS);
  const near = new Float32Array(TOOLS);
  const glow = new Float32Array(ROWS);
  /** the plug that is trying a shut shutter, and for how long it has */
  const tried = { i: -1, t: 0, round: 0 };

  function toggle(hold: number): void {
    on = !on;
    wait = hold;
    if (on) held.fill(0);
  }
  function attempt(i: number): void {
    tried.i = i;
    tried.t = 0;
  }
  const onPhone = (x: number, y: number) => (small ? y > ceiling : x < left);
  /** The plug at a point, or -1. */
  function plugAt(x: number, y: number): number {
    const c = Math.round((x - sockX(0)) / pitch);
    if (c < 0 || c >= COLS) return -1;
    for (let r = 0; r < ROWS; r++) if (y < sockY(r) + barH / 2 && y > sockY(r) - plug.arm - plug.half * 2) return r * COLS + c;
    return -1;
  }

  function draw({ dt, pointer }: Frame, all: boolean): void {
    const to = (v: Spring) => (all ? v.set(v.to).x : v.step(dt));

    // the switch gives under a finger, and leans the other way when it is pointed at
    const touched = pointer.over && onPhone(pointer.x, pointer.y);
    thumb.to = on ? 1 : 0;
    dip.to = touched && pointer.down ? 1 : 0;
    const lure = touched && !pointer.down ? 0.07 : 0;
    const at = mix(lure, 1 - lure, clamp(to(thumb), -0.015, 1.015));
    knob.position.set(sw.x + (at - 0.5) * run, sw.y, face + 0.9 - to(dip) * 1.6);

    // the signal runs along the cable link by link, and so does the end of it
    if (all) live.fill(on ? 1 : 0);
    else
      for (moved += (dt * links.max) / SIGNAL; moved >= 1; moved--) {
        live.copyWithin(1, 0, links.max - 1);
        live[0] = thumb.x > 0.7 ? 1 : 0;
      }
    for (let i = 0; i < links.max; i++) links.tint(i, HUE.red, live[i]!);
    const approved = live[links.max - 1] === 1;

    // the crank follows it and takes the shutters along, but never while a plug is in
    let out = 0;
    for (let i = 0; i < TOOLS; i++) if (home[i]! < 0.02) out++;
    if (approved) lever.to = 1;
    else if (out === TOOLS || all) lever.to = 0;
    const open = to(lever);
    const x = (open - 0.5) * 2 * slide;
    const turn = Math.asin(clamp(x / crank.down, -1, 1));
    shutters.position.x = x;
    bell.rotation.z = turn;
    wire.position.set(crank.x + crank.wire * Math.cos(turn), crank.y + crank.wire * Math.sin(turn), wireZ);

    // the plugs
    if (clear !== (approved && open > 0.97)) {
      clear = !clear;
      since = 0;
    }
    since += dt;
    if (tried.i >= 0 && (tried.t += dt) > 1.2) tried.i = -1;
    const over = pointer.over && !touched ? plugAt(pointer.x, pointer.y) : -1;
    let connected = 0;
    for (let r = 0; r < ROWS; r++) {
      let full = 0;
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        const goal = clear && !held[i] ? 1 : 0;
        const start = (c + r * 1.6) * (clear ? NEXT.in : NEXT.out);
        if (all) home[i] = goal;
        else if (since > start) home[i] = clamp(home[i]! + (goal ? dt : -dt) / SWING);
        if (home[i]! > IN) full++;
        // (the counter takes a moment to turn, so it counts the plugs that will be in by then)
        if (home[i]! + ((goal ? 1 : -1) * clamp(since + TURN - start, 0, TURN)) / SWING > IN) connected++;
        near[i] = ease(near[i]!, i === over ? 1 : 0, all ? 1e4 : 12, dt);
        const a = i === tried.i ? mix(REST, STOPPED, strike(tried.t)) : REST * (1 - ramp(0, 1, home[i]!));
        lean(i, a + near[i]! * (a > REST / 2 ? -0.16 : 0.12));
      }
      glow[r] = ease(glow[r]!, full === COLS ? 1 : 0, all ? 1e4 : 12, dt);
      lights.glow(r, glow[r]!);
    }
    count.show(0, CONNECTED[connected]!).step(dt, all);
  }

  let first = true;
  return {
    update(f) {
      if (f.calm) {
        // the approval stands and every plug is in, until the visitor throws the switch
        if (first) on = true;
        first = false;
        draw(f, true);
        return false;
      }
      const before = wait;
      wait -= f.dt;
      if (!on && before > TRY && wait <= TRY) attempt(TRIES[tried.round++ % TRIES.length]!);
      if (wait <= 0) toggle(on ? SHUT : OPEN);
      draw(f, first);
      first = false;
      return true;
    },
    press(x, y) {
      const i = onPhone(x, y) ? -1 : plugAt(x, y);
      if (i < 0) return toggle(VISITOR);
      wait = Math.max(wait, 5);
      if (clear) held[i] = held[i] ? 0 : 1;
      else attempt(i);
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

export default { ...SIZE.l, build } satisfies RigModule;
