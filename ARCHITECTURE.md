# Architecture

A static site: one HTML page, rendered at build time from `src/content.ts`, and a 3D view of
that same page, drawn behind its text once the text is on the screen. No server, no trackers, no
third-party requests.

## The page

`src/page/render.ts` runs inside the Vite build and writes the whole page, its metadata and its
JSON-LD. The page is complete at that point. Everything that happens later adds to it:

1. The browser paints the HTML with `src/page/page.css`.
2. `src/main.ts` sets the lights (black steel until the switch in the bar asks for bright steel) and
   the motion (what the system says until its switch is used), and prepares the search, which loads
   on first use.
3. `src/device.ts` decides whether to draw in 3D: that needs WebGL 2 on graphics hardware. If so,
   the engine (`src/wall/page.ts`) is run after the first paint. If not, the page gets the class
   `is-flat` and shows a still picture in each instrument's place.
4. When the first picture is ready the page gets the class `is-solid`. The style sheet then stops
   painting the wall, the headings and the keys, because the canvas behind the text draws them.
   The text stays where it was, for reading, selecting, finding and screen readers. On a slow line a
   small picture stands in for the first instrument until it is there. If the first picture has not
   come after 20 seconds, the page stays flat.
5. A little later a sign offers sound (`rigs/offer.ts`), once in a visit. It leaves when somebody
   answers it or goes on with anything else.

The layout belongs to the style sheet alone. The engine measures elements by their attributes
and draws what stands there:

| Attribute | What is drawn |
|---|---|
| `data-band` | a stretch of wall in the color of the CSS variable `--wall` |
| `data-raise` | the heading as solid letters, as deep as the value says (in ems) |
| `data-key`, `data-fader` | a link, button or slider as a key or a slider that moves |
| `data-rule` | the line above a paragraph as a steel rod, with a nut that runs along it as the page scrolls |
| `data-rig` | an instrument: the file of that name in `src/wall/rigs/` |

Two pieces have no element in the HTML, because only the page in 3D has them: the lift in the
margin (`rigs/lift.ts`), and the red corners around a part that is being explained.

## The wall (`src/wall/`)

World units are CSS pixels, measured from the top left of the page, with z coming out of the
screen. The eye sits in front of the middle of the window and looks through it as through a
window frame (an off-axis projection). So a point on the wall, z = 0, is drawn exactly where the
style sheet put it, however the page scrolls and however the eye moves, and a point in front of
the wall shifts against it. The eye follows the pointer a little.

| File | What it does |
|---|---|
| `page.ts` | Ties the engine to the page: measures it, gets instruments ready long before they scroll into view, moves the ones in the window, and draws only when something changed. |
| `stage.ts` | The passes of a frame. |
| `gl.ts`, `solid.ts` | The small part of WebGL 2 that the wall needs, and what there is to draw: solids, and groups that carry them. |
| `shader.ts` | One shader for everything solid, one for the bare wall. |
| `env.ts` | The studio that polished parts reflect, one by day and one by night. |
| `build.ts` | Builds solids with softened edges: slabs, turned parts, gears, threads, tubes, letters. |
| `mechanics.ts` | How parts of machines move each other: gears, racks, screws, cams, Geneva wheels, links, chains. |
| `machine.ts` | Such parts, ready to be put together: bearings, rails, gear trains, chains, motors. |
| `parts.ts` | Parts that move, and many copies of one part drawn at once. |
| `rig.ts` | What an instrument is, the kit it is built with, springs and easing. |
| `shared.ts` | Parts several instruments use: plates, dials, lamps, bars that turn over to new text. |
| `surf.ts` | The metals and the few colors. |
| `raise.ts`, `glyph.ts` | Headings as solid letters, from the outlines of the site's own font. |
| `keys.ts` | The page's buttons and sliders as solid parts, and the signs on them (`src/page/marks.ts`). |
| `rails.ts` | The rods above the paragraphs, and the nuts on them. |
| `explain.ts` | Says what an instrument is doing, and what a part of it is. |
| `ear.ts`, `foley.ts`, `takes.ts`, `voice.ts`, `sound.ts` | The sound, described below. |
| `pace.ts` | How finely to draw, from how long frames take. |
| `labels.ts` | Printed lettering: each label is drawn once into one texture, and the shader reads it as ink. When the texture is full, labels that are out of sight make way. |

### A frame

1. **Shadow map.** It lies flat on the wall: each texel is where a ray of the key light would
   meet the wall, and holds how far out the ray was stopped.
2. **Where the rays leave the solids again**, in a coarser map. It says how blurred a shadow is:
   sharp where a part touches what it falls on, softer farther away.
3. **A picture from the front**, holding color and height, averaged into smaller and smaller
   copies. Each point reads from it how much of the room it can see and what color light its
   neighbors throw at it. Polished parts reflect it.
4. **The light on the bare wall.** The wall is flat, so its light can be worked out in smaller
   maps: room light and the blur of each shadow change slowly across it, and take few points with
   many samples each. The rays stopped above the wall are averaged beforehand, so a wide shadow is
   as smooth as a narrow one.
5. **The light on the solids**, in a coarser picture of its own. How much light arrives changes
   slowly across a face and is nearly all of the work.
6. **The picture itself**, as fine as the screen: edges, brushing, highlights and lettering. Each
   pixel takes the light that was found on its own face. The tone map is in the shader, so there is
   no pass after it.

The sampling patterns are fixed, so there is no noise to shimmer or to smooth away. Where a
surface turns within a pixel, as every bevel does, its reflection is blurred to match, or edges
would break up into dots. Brushed steel mirrors the room drawn out across its lines, and the edges
of a part are cut bright.

### Why it stays smooth

- Everything that never moves in an instrument is one mesh. Everything that does is instanced.
- Everything is made ahead of time, the closest first: 5 ms of each frame go into fetching, building
  and sending to the graphics card what comes next, solid by solid, until the whole page is ready.
  So nobody comes to an empty place, however fast the page is scrolled, and no frame waits for it.
- Instruments out of the window are hidden and stand still. One with nothing left to do sleeps until
  the pointer or the page moves. With nothing moving, no frames are drawn at all.
- The canvas is the size of the window plus a margin. It travels with the page while it scrolls,
  so text and solids never part. For the same reason nothing that is drawn in 3D may stick to the
  window: it would trail behind its text.
- There is no 3D library. The renderer is as large as the wall needs, so a slow phone has little to
  read before the first picture. Shaders are translated side by side while the files of the first
  instrument arrive.
- An ordinary screen gets a picture finer than it can show, which helps thin edges and small print.
  Drawing is capped at a number of pixels for each quality. `pace.ts` lowers the resolution when
  frames run late and gives it back when there is room. A phone that saves power draws 30 frames a
  second whatever is asked of it, and is recognized and left alone. If no resolution is low
  enough, the page goes back to its still pictures. It does the same when the graphics context is
  lost.

### Why it never looks like a picture

Somebody who flicks through the page in ten seconds sees each instrument for half a second, and has to
see it at work.

- What scrolls into the window stands up before it gets there, and earlier the faster the page goes.
- The story of an instrument does not begin when it is seen: it is in the middle of something then
  (`begin` in its module).
- Each has a pace of its own (`pace`), about twice as fast as its file is written, and scrolling
  drives it: at 800 px a second it runs twice as fast again. It runs down as the page comes to rest.
- `bench/alive.mjs` runs an instrument and says for how long nothing in it is seen to move.

## The instruments (`src/wall/rigs/`)

Each is one file that builds its parts at a fixed design size and moves them. The page scales it
to its slot. Many have a second layout for narrow slots, because print has to stay legible on a
phone. `rigs/README.md` is the guide to writing one, and `plandesk.ts` the example to read first.

What they show is computed, replayed or taken from the source named in the head of each file.
With less motion switched on, an instrument shows a finished state at once and rests. That is also
the state its still picture is taken in.

### Mechanics

The instruments are machines, and each is made so that it could run: a motor turns a shaft, the shaft
turns a wheel, and what the instrument shows is moved by the last part in that chain. An instrument
sets one of them in motion, and `mechanics.ts` gives the places of the others, so teeth stay in mesh
and a nut moves by the lead of its screw. The unit tests hold it to that. The page itself runs a
machine too: scrolling moves the lift, whose pinion rolls on a rack without slipping.

No movement starts or stops with a jolt, and nothing is thrown, shaken or dropped.
`rigs/README.md` has the rules.

### What a part is

An instrument says a line whenever it does something new (`kit.say`), and names its parts
(`kit.tell`): where the part is, what it is in plain words, and the exact terms and numbers.
`explain.ts` shows the line under the instrument, and in its place the words of a part when it is
pointed at, tapped, or reached with the keyboard. When that place is outside the window, as on a
phone, the words stand at the lower edge of the window. For the keyboard and for screen readers each
instrument has a button that goes from part to part, seen while it has the focus. Escape sends an
explanation away.

### Sound

It is fetched when the sign offers it, or when somebody switches it on.

1. `ear.ts` looks at where the parts are after every picture and works out which of them have just
   been set down, have touched something, stopped, or turned by a tooth. An instrument does not have
   to know about it.
2. `foley.ts` says what the parts of each instrument are heard as, and on what they are set down.
   Neighbors on the page share neither.
3. `takes.ts` makes the sound of one such contact from a recording: a key, a switch, a latch or a
   lock, played slower for a larger part, with its highs rounded off, in as many touches as the part
   needs to come to rest. What it lies on answers for a moment. Nothing rings, and no two are alike.
4. `sound.ts` chooses. One or two contacts a second are heard, from the instrument in the middle of
   the window, or under the pointer. While the page is scrolled only the lift is heard.
5. `voice.ts` plays them, from the left or the right as they stand in the window, in a small room.

`scripts/recordings.py` cuts the recordings out of an open package (its license is in
`public/sounds.txt`) and packs them into `src/generated/recordings.bin`: 32 of them in four takes
each, a byte to a sample.

## The language model (`src/lm/`, `scripts/site_lm/`)

A transformer with 4 layers, 4 heads and 111,168 weights. `train.py` teaches it the 22
definitions in `src/content.ts`: fed a term, it writes the definition one token at a time. The
weights are committed (`src/generated/site-lm.bin`), and `model.ts` is the forward pass in plain
TypeScript. It keeps what it computed on the way, so the instrument on the first screen
(`rigs/model.ts`) draws the numbers the model used. A unit test makes it recite every definition
from the committed weights.

It knows nothing but those sentences, and the page says so. At a temperature above 0 it draws
from its 12 likeliest tokens and starts to make things up.

## The search (`src/page/search/`)

`scripts/build-corpus.mjs` cuts the READMEs in `sources/readmes/` into sentences with their
sections and links (`src/generated/corpus.json`). The browser ranks them by the words of the
question and quotes the best ones, or refuses when nothing matches well enough. No model writes
the answer. `scripts/embed.py` gives the same passages a place on the map that the retrieval
instrument shows.

## PlanDesk's results

`public/plandesk/` is a page of its own with every saved answer of the evaluation
(`recorded-evals.json`), written by hand and without a build step.

## Pictures

`bench/` is for looking at the work without a GPU. `shoot.mjs` takes one instrument at any second,
size, light and angle; `page.mjs` takes the page; `stills.mjs` takes the still pictures for the
flat page and cuts them out, so they stand on a light wall and on a dark one. It draws each
instrument on two walls of different colors and works out from the difference how much of the wall
shows through each pixel. `og.mjs` draws the picture for link previews from the first screen.

A still picture cannot show a jerk, so `motion.mjs` runs an instrument frame by frame without
drawing it and reports every part that jumps, spins or vanishes at once while it is in sight. It
also switches all motion off and on again, and times how long the instrument takes to build.
`listen.mjs` does the same for the ear: it records an instrument and says what is heard of it, how
often and how loud.

## Checks

`npm run check` checks the types, runs the unit tests (the language model, the mechanics, the sound,
`pace.ts` on simulated machines, and the map of passages against the corpus), builds, checks byte
budgets and the copy rules (`tests/lint/`), validates the HTML, and runs the browser tests
(`tests/e2e/`) on the built site under its own security policy. The README lists what they cover.

A machine without graphics hardware draws WebGL in software, where one frame can take seconds. The
tests therefore wait for frames and never for time, and they run an instrument ahead without
drawing it (`Wall.skip`).
