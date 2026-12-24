# Writing an instrument

Every file in this folder is one instrument. It is fetched when its slot (`data-rig="name"` in
`src/page/render.ts`) comes near the window, built once, and moved only while it is in view.
`plandesk.ts` is the one to read first. `model.ts` is the instrument on the first screen.

## The kit

Units are pixels at the design size, with 0, 0, 0 in the middle of the slot: x to the right, y up,
z out of the page toward the viewer. The page is the plane z = 0, and everything is mounted on it.

```ts
import { SIZE, type Kit, type Rig, type RigModule } from '../rig';
import { M } from '../surf';

function build(k: Kit): Rig {
  k.still.slab(580, 200, 8, M.graphite, { at: [0, 0, 0], r: 5 });   // never moves
  const arm = k.part((b) => void b.box(60, 8, 8, M.steel));          // moves on its own
  const keys = k.copies(30, (b) => void b.box(20, 20, 20, M.steel)); // many copies of one solid
  return { update(f) { arm.position.x = 100 * Math.sin(f.t); } };
}
// it goes 1.8 times as fast as its numbers say, and has been at work for 0.6 seconds when it is first seen
export default { ...SIZE.m, pace: 1.8, begin: 0.6, build } satisfies RigModule;
```

| Where | What |
| --- | --- |
| `../rig.ts` | `SIZE`, `Kit`, `Frame`, `Rig`, `Spring`, `clamp`, `mix`, `ramp`, `ease`, `blend` (two colors), `dice`, and `seenAt`, `pointAt`, `eyeDistance` (where the eye is) |
| `../build.ts` | `Builder`: slab, box, prism, lathe, cyl, rod, tube, ball, gear, thread, screw, helix, letters, label |
| `../mechanics.ts` | how parts move each other: `meshed`, `rolling`, `screwTurn`, `wormWheel`, `slider`, `joint`, `Cam`, `Geneva`, `Planetary`, `Loop`, and the outlines of gears, racks, ratchets and sprockets |
| `../machine.ts` | parts ready to be put together: `bearing`, `flange`, `pillow`, `rail`, `carriage`, `link`, `pivot`, `standoff`, `coil`, `cylinder`, `motor`, `knob`, `handwheel`, `strokes`, and `Train`, `Chain`, `Belt`, which move |
| `../parts.ts` | `Copies` and `Part`: at, lift, slide, pose, aim (a rod between two moving points), tint, stretch, print |
| `../shared.ts` | `plate` (the plate an instrument is mounted on), `Dial` (a gauge with a needle), `lamps`, `Flips` (bars that roll over to new text), `Track` (paths with round corners), `Round` (the clock of a story that repeats, which a click hurries) |
| `../surf.ts` | `M` (metals) and `HUE` (colors) |

And the kit itself has `k.say(text)`, the line under the instrument, and `k.tell({ x, y, z, w, h, name,
plain, exact })`, which explains a part.

Write both the way an engineer would annotate a demo: name the operation and give the number ("Two
probes find 4.6 of five"), and leave out what the metal does. The moving parts show that already.

`slab`, `prism`, `letters`, `cyl`, `gear` and `lathe` stand on z = 0 of where they are put; `box` and
`ball` are centered on their middle. A `cyl` points out of the page until it is turned with `rot`.

Things to know:

- **The view.** The eye is in front of the middle of the window, about 1,200 px away, so a point at
  height z is seen shifted away from the middle of the window by its distance times z / 1200. At the
  edge of a wide window something 50 px high shifts by about 30 px, and it covers what lies beside
  it. Leave room next to tall parts, and never put small print right beside or under one. The first
  column of a wide window ends at the edge of it, and beside the last one runs the lift. If something
  tall stands at either end, export its place as `reach: [x, z]`, and the page draws the instrument a
  little smaller there and moves it in.
- **The pointer** is given on the plane of the page. Anything that stands above it is hit where it is
  seen: `pointAt(f.pointer.x, f.pointer.y, height, f.eye)` is the point at that height under the
  pointer.
- **Labels** are ink on a surface: give `label` the z of that surface. Keep them at 11 px or more in
  the size they are shown. For text that changes use `Flips` or `k.prints` with `k.print`.
- **The wall changes color** with the lights: black steel at first, bright steel by day. Print on
  parts, never on the bare wall.
- **Paint** (`tint`, `paint`) covers a whole part. A surface with `p: 0` keeps its own color.
- **Cost.** Each `part`, `copies` and `prints` is one draw call in each of up to six passes, and the
  bench prints the sum over all passes. By that count a lab should stay under 60 calls and 90,000
  triangles, a larger instrument under 120 and 260,000. Put everything that never moves in
  `k.still`. A ball or a cylinder that is small on the screen needs few segments (`segs: 10`).
- **Built ahead, in small steps.** `build` only says what there is to make. The functions given to
  `part`, `copies` and `glass` run a little later, a few milliseconds at a time, while somebody may be
  scrolling. So what they read must not change after `build`, and whatever needs a finished solid
  (its `geometry`, say) goes into `k.later(() => ...)`.
- **No allocations in `update`** beyond a few numbers: it runs 60 times a second.
- **`f.calm`** means the visitor asked for less motion: show the finished state at once and return
  false. It is also the state the still pictures are taken in, so it has to explain itself.
- **Returning false** from `update` puts the instrument to sleep until the page moves or `k.wake()` is
  called, and its clock stops. Do that when it is finished, not in a pause between two steps.
- **Sound** needs nothing from you. `../ear.ts` watches how the solids move and works out which of
  them have been set down, have touched something, stopped turning or turned by a tooth. The shape
  and the material decide what that sounds like. A part that is only moved from here to there out of
  sight should be hidden meanwhile, or it is heard to stop.
- Coplanar faces flicker. Lift one of them by 0.5.

Things that surprise:

- A `Spring` moves only when it is stepped, with `f.dt`.
- Turned and knurled grain (`g`) runs around the middle of the part it is on. A turned plate that
  stands off to one side needs a part of its own, or a copy that is posed there.
- `Flips` start blank. `flips.show(row, text).step(0, true)` puts the first text up at once. A bar
  that rolls over needs a fifth of its height free in front of it and behind it.
- The housing of a `Dial` goes into `k.still`, and its needle covers the number it points at.
- `Copies.print` never turns a label. `Copies.printFace` does, about x: for a side of a drum.
- A `prism` with holes needs two bevels between one hole and the next, and between a hole and the
  outline. Closer than that, holes are filled in.
- `lathe` rounds over steps of up to about 28 degrees. Steeper ones are hard edges.
- Polished steel beside something red looks red. Brushed steel does not.
- A part that waits just below the surface of another one still stands in the way of the light and
  leaves a thin line on white enamel. Parts that wait belong far behind the page, at z = -900.
- Numbers that count up have no end on a page that stays open. A sign fits its text to its width, but
  look at the instrument an hour in (`--t 3600`) once.
- Red paint is a little less glossy than other paint, or it would look pink from the front.

## How they should look

They are one family: precision machines, finished like a fine watch or a camera. Everything is metal.

- Plates are black or blackened steel, finely brushed. What moves is steel. Brass is for bushings,
  nuts and the odd small wheel. The edges of every part are cut bright, which the shader does.
- Red is for the one thing being followed (the request, the match, the fault). Never for decoration.
- Everything is held by something: a rod, a rail, a bracket, a screw.
- Fill the slot from edge to edge, and stay inside it: the lift runs in the margin. An empty plate
  with a small object in the middle looks unfinished.
- Use depth: something at 10, something at 30, one thing at 60.
- Few kinds of parts, well made and in line with each other. A machine looks complex because each of
  its parts has a job, not because there are many.
- What it shows is true. Numbers come from the data, the README or a computation in the rig.

## How they work

Somebody who builds machines should be able to follow the force from the motor to the last part.

- **One thing drives, the rest follows.** Set one angle or one way, and take the others from
  `mechanics.ts`. Never give two parts that touch each other a time curve each.
- **Gears** that mesh have the same module, and their axes stand `r1 + r2` apart. `Train` sees to it.
- **A nut** moves by the lead of its screw per turn. A steep thread (a lead of 30 to 60) turns calmly.
- **What slides has a guide, what turns has a bearing**, and what is pushed out is brought back by a
  spring, its weight or a second push.
- **Nothing passes through anything.** Look at the closest moment from the side (`ex`, `ey`).
- A wheel must not turn by more than a third of a tooth from one picture to the next, or it seems to
  stand still or to run backward.

## How they move

Briskly, and without a jolt. Somebody who flicks past sees an instrument for half a second, and has to
see it at work in that time. Somebody who stays should enjoy the way it does it.

- **Always at work.** Whenever somebody looks, something large enough to be noticed is moving:
  `node bench/alive.mjs` measures it. Nothing waits at the end of a round. What drives the rest (a
  shaft, a belt, a flywheel) keeps turning through every pause between two steps, and there is no
  pause longer than 0.4 of the visitor's seconds in which nothing else moves.
- **A pace of its own.** `pace` in the module says how many times faster than the numbers in the file
  its time goes: about 1.6 for a press or a thick plate, 2 for levers and wheels, 2.2 for pins, balls
  and tiles. `begin` is the second of its own clock at which it is first seen. It should be in
  the middle of something then.
- **No jolts.** Nothing starts or stops from one picture to the next. What moves, moves with `ramp`
  or a `Spring`, never in proportion to the time, and never with `ease` (that is for light and color).
  What only turns, all the time, turns evenly.
- **Hand over.** The next movement sets off before the one before it comes to rest, so the eye is led
  on. The beat is even: steps of a kind take the same time.
- **Many things move as a wave.** Each sets off a little after its neighbor.
- **Touching is soft.** What meets something solid slows down before it, leans on it, and does not
  bounce. Balls roll to their places and nudge the ones that lie there. They do not rain.
- **Nothing shakes, rattles, flickers or flashes.** A refusal is a part that comes up against a stop,
  leans on it, and goes back. Color and light fade.
- **What goes back to the start** does so in sight, as softly as everything else, or behind the wall,
  and the next round begins meanwhile.
- **While the page is scrolled** the page lets the time of every instrument run faster still, the
  faster the scroll. `dt` stays under 1/20: the page takes several steps for one picture then.
- The pointer and a press get the same treatment: the answer comes at once, and softly.

## Looking at one

```sh
node bench/shoot.mjs out "rig=plandesk&w=900&h=640" --t 1,5,12 --dpr 1.5   # on its own
node bench/shoot.mjs out "rig=quorum-lab&w=460&h=340&wall=26282c" --t 3     # a lab, on its dark band
node bench/page.mjs out --rig plandesk --ahead 6                            # in its place on the page
```

The bench takes `night=1`, `small=1`, `calm=1`, `ex` and `ey` (where the eye is, from -0.5 to 0.5) and
`px`, `py` (the pointer). See the top of `bench/bench.ts`.

```sh
node bench/alive.mjs plandesk --small   # how much of it is seen to move, and when it seems to stand still
node bench/motion.mjs plandesk          # every part that jerks, and what a step costs
node bench/listen.mjs plandesk --out .  # how much of it is heard, how loud, and a recording
```
