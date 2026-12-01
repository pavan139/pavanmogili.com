# Architecture

A static site: one HTML page, rendered at build time from `src/content.ts`, plus a 3D
tabletop that loads on demand. No server, no trackers, no third-party requests.

## The two views

- **Classic** (`src/classic/`): complete HTML for crawlers, no-JS visitors, reduced motion,
  and devices without WebGL 2. `render.ts` runs inside the Vite build and writes the page,
  its metadata and JSON-LD. `search/` is a small in-browser search over the project READMEs.
  It opens with a picture of the table (`public/plate.webp`, a screenshot of the whole-table
  view that ends in bare paper on every side) and, where the tabletop can run, a button that
  opens it.
- **Tabletop** (`src/run/`): the request run. `src/main.ts` picks the view, and imports
  `src/app.ts` (and with it three.js) only when the tabletop is chosen, and only after the
  browser has painted the page once: the first paint belongs to the words.

## The request run (`src/run/`)

One marble, a request, follows a fixed lane across the table. Its position is a single
number `s`, the distance along the lane. Everything else is a function of `s`:

| File | What it does |
|---|---|
| `track.ts` | The lane: four rows joined by half-circle turns, and a way back along the left edge that closes it into a circuit of length `LOOP`. `at(s)` gives position and heading; `S(row, x)` converts a point on a row to `s`. |
| `beats.ts` | The 23 stops: where the marble rests and how the camera frames it. Each stop's title and paragraph come from `src/tour.ts`; its term, figures and caveats from `src/content.ts`. |
| `stations/a.ts` to `d.ts` | The mechanisms, grouped by part of the system: retrieval, inference, agents, evaluation and product. Each station returns `update(s, t, marble)` and poses its parts from `s`, so scrubbing backwards plays them in reverse. |
| `stations/ask.ts`, `site.ts` | The first stop's search field, and the site around the stations: the rings where the request rests, the model's cap and portals, the short line behind the request. |
| `stage.ts` | Renderer, the lamp, the shadow frustum that follows the view, the camera rig, ambient occlusion, and one post pass (Khronos Neutral tone map, the picture's fade into the page, and the ink-and-wash finish described under "The look"). |
| `ui.ts`, `run.css` | The tour's words (all of them HTML type), where on the page the picture goes (`insets`), the words pinned to the model and the pass that sets them in lines (`place`), Back, Play and Next, the line of stops, the whole-table view's names. |
| `kit.ts` | Palette, materials, the static-geometry batcher, and the little lettering that is printed on an object (a book's spine, the model's own name). |
| `index.ts` | Boot, input (stops, wheel and drag scrubbing, keys, turning the table), raising and sinking the sections, the frame loop, and resolution scaling. |

### Why it stays smooth

- No physics and no WebAssembly. The marble eases to its target with a critically damped
  spring and a speed limit of 11 table units a second.
- Static geometry is merged into one mesh per material in each section. Moving parts are a
  few dozen small meshes; the search tiles, the 128 pins and the 1,151 pegs are instanced.
  A section that is down is hidden, so a stop draws one mechanism.
- The shadow map follows the view. At a stop it covers just that area and stays sharp at
  2048 pixels (1536 on low tiers); it widens for the whole table. It snaps to whole texels
  so edges do not crawl.
- Programs are compiled before the reveal. Labels write a style only when they move.
- `src/perf/` picks a pixel budget per device tier before anything 3D loads; the loop then
  trades resolution for frame time and gives it back when there is room.
- Reduced motion: no rolling, no camera moves, no idle loops, no opening. Each stop is a
  still.
- The picture is drawn at exactly the canvas's size in pixels (`applyRatio` rounds down, as
  the canvas does). The finish reads depth unfiltered, pixel by pixel, and its taps are a
  whole number of pixels apart. If the two grids differed by one pixel, a tap would round
  one way on one side and the other way on the other, and the slope of every flat surface
  would be drawn as an edge. A browser test holds the sizes equal at awkward screen scales.

### Light and finish

- Boxes have softened edges (`boxGeo` in `kit.ts`), so edges catch light like cut card.
  Thin plates stay plain boxes.
- Everything is matte paint under one lamp, a neutral sky that fills the shadows, and a
  faint fill from the far side. The lamp stands low and to the left (`LAMP` in `stage.ts`,
  43 degrees up), so shadows are long and soft and fall across the paper, to the right, and
  not towards the reader: the bare paper in front of a part, where its name goes, is never
  in shade. It leans towards the pointer (`Stage.lamp`), or drifts slowly where there is no
  pointer: the shadows are the one thing at a stop that moves. Its strength follows its
  height (`LAMP_ON_TABLE`), so the table top stays the colour of the paper wherever it
  stands. Soft shadows take more samples than the library's own five (`evenShadows`), so a
  long shadow across bare paper is an even wash and not hatching.
  Nothing on the table gives off light: there are no emissive materials and no bloom pass.
  Only the marbles and the model's glass pick up a small studio environment, built once at
  start.
- After the scene is drawn: ambient occlusion (`GTAOPass`, at 0.7 resolution) shades the
  places where surfaces meet. Desktop mid and high tiers get it; the low tier and all
  phones do not. If frames run long, it is switched off before resolution is reduced.
  The pass draws the scene a second time, as depth and normals. What is print and not a
  thing (the plan lines, lettering, the rings the request rests in: every mesh that writes
  no depth) is hidden for that draw (`prints` in `Stage.render`). Left in, it is a sheet
  lying a hair above the paper, and each fine line of the plan is shaded as the edge of
  one: the pencil underdrawing comes out as hard, broken black line.
- The whole view is lit evenly at every stop. One mechanism stands out because the others
  are folded away (see "One thing at a time"), not because they are darkened.

### The camera

- **Square to the page.** `cam` in `beats.ts` gives the look-at point and the width and
  depth of table to fit; `SHOT` gives where the camera stands when a stop does not say: 44
  degrees up and straight on. The lanes run level across the page, in line with the words
  beside them. `h` says how tall a subject is, where it is tall.
- **Still at a stop.** Once the request has come to rest the view does not move: no drift,
  and no leaning with the pointer. Only the lamp moves. The words pinned to the model are
  placed from the view, so they are still too.
- **Air on a large screen.** `Stage.frame` fits the framing to the part of the page the
  picture has. On a large picture it does not blow the mechanism up to fill it: a marble is
  never much more than fifty pixels across (`roomy`), so the mechanism stays the size a
  model is and stands in bare paper, which is where its notes go. A phone has no air to
  give, and gets the framing as written.
- **The first screen** is one view of the whole table from its front left corner (`HERO` in
  `run/index.ts`), which turns a few degrees, slowly, and can be turned by hand.

### The look

Paper. One off-white sheet for the ground, white paper for every form, charcoal card for
the heavy parts, and a single colour, vermilion, for the request and for whatever the
request sets to work (`LOOK` in `kit.ts`). Nothing else is coloured, and the ground never
changes colour. A part takes the accent only while the request has it at work: a quoted
sentence, a caught fault. A low lamp under a neutral sky gives long soft shadows, and
ambient occlusion shades where sheets meet. Nothing glows.

#### The page

The site is one sheet of that paper, and the model is an illustration on it. There are no
cards: the words of the tour, the first screen, the one-page view and the 404 page are
printed straight on the page, in a display serif (Instrument Serif) for what is said large
and a sans (Instrument Sans) for what is read, with hairline rules and the one accent.

- **One colour of paper.** `--paper` in `classic.css` and `uPaper` in `stage.ts` are the
  same value. The table top and the floor around it are the same paint, lit to that value,
  and the post pass sets anything within a step or two of it to it exactly. So bare paper
  inside the picture is the page to the last digit, and the picture has no ground of its
  own: only what is drawn shows.
- **No frame.** `UI.insets` says where on the page the picture goes (beside the words on a
  wide screen, above them on a phone, between the two blocks of the first screen) and how
  far each edge fades (`Insets.fade`). The post pass fades the picture into bare paper
  inside each edge (`uFrame`, `uFeather`), with an edge that wanders by a few pixels as a
  wash does. `Stage.frame` centres the subject in the part that is fully there. Outside the
  frame nothing is computed, and the scene itself is drawn with a scissor, so no work is
  done under the words. When the page around the picture changes, the picture glides to its
  new place, but an edge that has to move in does so at once (`crop`): words are coming in
  there, and the picture is out of their way before they arrive.
- **Distance pales.** What lies well behind the subject is drawn fainter and washed
  thinner, towards the paper (`uAir`), as in any ink painting.
- **Nothing square and opaque is laid over the canvas.** The words have no background of
  their own: the picture has already faded to paper under them. The two exceptions have
  rounded corners: the patch of paper under a word pinned to the model, and the panel when
  it is opened up over the picture on a phone.
- **The plate** on the one-page view is the same drawing, taken with a fade on every side.
  The paper value was chosen as one a compressed picture holds exactly, so the plate's
  paper is the page's and it needs no frame, border or mask.

The finish is ink and wash, done in the one post pass (`POST_FRAG` in `stage.ts`):

- **The drawing.** A ruled graphite line wherever a surface ends or folds. The depth
  buffer's value is exactly linear across any flat face, so its second difference is zero
  on every plane and non-zero only at silhouettes and creases. Five depth samples find
  every edge with no extra render pass, and lettering, which lies flat on its surface, is
  never outlined. The line keeps its place and width; only its weight varies with the
  tooth of the paper. Nothing is displaced, so no edge wobbles.
- **The paint.** A wash dries darker at its rim: a point darker than the paper around it
  (eight samples on a small ring) is just inside the edge of a darker shape and is
  deepened a little. It can only darken, so it cannot make a halo, and the accent takes no
  part. Washes are slightly uneven, more so in the shade, and pigment settles into the
  paper's tooth in proportion to how dark the wash is. Bare paper carries no pigment, so
  it stays perfectly even.

- **Paper layers.** Where true ambient occlusion does not run (phones, low tiers, or after
  the loop has switched it off), the same pass shades where a sheet meets the table or lies
  on another: the depth buffer with its own blur taken away, over a ring about half a table
  unit across. Mirror-image pairs of taps cancel on any flat face, so a face never shades
  itself, and anything further than a unit or two in front casts nothing. The ring is
  turned by a different angle at each pixel, in a pattern the eye averages.

All of it is measured in CSS pixels, so the paper looks the same on every screen.

### One margin

Everything a visitor reads is set on one page margin (`--m` in `classic.css`): the bar's
name, the first screen, each line of the tour, the one-page view. On the opposite side,
whatever ends a row ends on the same edge: the bar's links, the count of stops, the
project's row, Next. `tests/e2e/fit.test.mjs` holds every one of those edges to the pixel,
on the first screen and at all 23 stops, at five screen sizes.

The tour has two layouts, and the stylesheets and `UI.insets` choose between them by the
same test (`SIDE` in `ui.ts`):

- **Upright (a phone).** The picture above, the words in a sheet below it. The sheet has
  one height at every stop (`--sheet` in `run.css`), so the picture keeps its place and the
  first line of every stop is where the last one was. Every stop's words fit the sheet
  without scrolling, at 390 by 660 and up: `src/tour.ts` is written to that, and the fit
  test measures it. What does not fit by design is behind one tap: a project's row opens
  the panel up over the picture (its description, the full figure, the caveat, the links),
  and so do the answers to a search. The picture keeps its place under it
  (`.run-sheet-probe` is the measure of the closed sheet).
- **Wide.** One column of words on the left margin, the picture beside it, and the line of
  stops under the picture, level with Back and Next.

### The first screen

It is type and one picture, and all of it is in the stylesheet that blocks the first paint
(`classic.css`): the role, the name, one line on the work, one button, three results with
their denominators. Nothing in it waits for the tabletop except the button, which says
"Loading" over a hairline that fills. The picture has the space the words leave: between
the head and the foot of the page on a phone, beside the column on a wide screen
(`UI.insets(true)` measures those boxes).

### The opening

The first screen starts as bare paper (the page behind the canvas is the same colour, so
the canvas arrives without a step). The same post pass then makes the picture: `uDraw`
sweeps the graphite lines, and whatever is ink, across from the top left corner of the
picture's own place on the page, and `uWash` follows with the paint. `Stage.setDrawn` sets
both; the frame loop in `index.ts`
drives them for about three seconds, and entering the tour finishes them at once. When the
picture is made the request sets off round the circuit at `CRUISE` units a second, so every
mechanism works in turn for as long as the first screen is up. On entering, it comes in to
the first stop off the way back.

Crowds of small pieces (the sentence tiles, the leaderboard pegs) are given a lighter
tone than they would otherwise have, because the drawn line darkens small forms most.

### The first stop is a real search

`stations/ask.ts` lays out one tile per sentence of the README corpus
(`src/generated/corpus.json`), grouped by repository. The panel's question box calls the
same `search()` as the one-page view (`src/classic/search/search.ts`). The tiles it quotes
stand up and are tied to the request; when it finds nothing to quote, nothing stands, and
the panel and the label on the model say so.

### Turning the table

On the first screen and in the whole-table view a drag turns the table, with momentum
(`orbit` in `run/index.ts`). In the whole-table view a click on a part goes to the stop
nearest the click (`visit`). Back at a stop, the table faces front again.

### The end

The last stop is the response, back where the request began. A moment after the request
comes to rest there (`finale` in `run/index.ts`), the view draws back to the whole table:
every part stands up again in a wave along the path, and the five parts of the system are
named on it. Going on, or back, leaves that view as it would leave the "Whole table" view at
any other stop.
Under reduced motion the last stop stays a still.

### One thing at a time

Every station, and each of the five lengths of lane, is built into its own group
(`ctx.begin(name)` in the station files, `Batch.section` in `kit.ts`). A group lies flat
inside the table until the request heads for one of its stops, then stands up; when the
request moves on it folds back. `SHOWS` in `run/index.ts` maps each stop to its group, and
`raise` moves the groups each frame. The first
screen shows the whole machine; on entering it folds into the table as a wave along the
path. "Whole table" raises everything again.

A mechanism stands up as a pop-up does (`popUp` in `run/index.ts`). Every point swings on a
hinge at its own foot, from lying flat on the page to upright: one shear matrix on the
group, so a box passes through every parallelogram on the way, as folded card does when a
book opens. It settles a little past upright and back. The lengths of lane are not card:
they rise straight out of the table.

A group that is down leaves its plan on the paper. `Batch` records the footprint of every
box and cylinder that stands on the table (`plans`), `planGeo` in `kit.ts` turns those
loops into fine ruled strips, and `raise` fades each plan out as its group comes up. The
lanes' plans are their two kerbs and their stop rings. So the table is a drawing of the
whole system, and a part rises out of its own outline. The plan is a pencil underdrawing,
far fainter than anything standing (`PLAN_INK`), and it is for a picture wide enough to
show the neighbouring parts whole. An upright picture (a phone) would show a corner of
one and an arc of another, which reads as smudges, so there the paper round a mechanism
is left bare.

### The lane is a circuit

The response comes back to where the request began. After the last stop the lane turns
and runs back along the left edge to the first (`track.ts`), so `s` wraps at `LOOP`:
"Start over" on the last stop rolls on round instead of rewinding, the camera blends from
the last stop's framing to the first's on the way, and the line behind the request crosses
the seam with it (`site.ts` draws the ribbon one tail's length past `LOOP`). The way back
is raised while the request is on it, and a few units either side.

### Hands-free, swipe and replay

- **Play** (`ui.ts`, and `playing` in `index.ts`) walks the stops on its own. A stop is held
  for as long as its paragraph takes to read (`hold`: 4.5 to 11 seconds by word count), and
  the Next button fills while it waits. Going on by hand keeps it playing;
  going back, jumping, turning the table, scrubbing or touching the panel's text hands the
  pace back.
- **From stop to stop** the words change in two beats (`UI.setBeat`): those of the stop
  being left fade, then the new ones rise in, a line at a time. The controls and the line
  of stops answer at once. On entering, the first screen's words are gone before the
  tour's arrive.
- **Swipe.** A touch drag still scrubs the request along the lane, and letting go settles it
  at the next stop in the direction of the swipe. A mouse drag stays a free scrub.
- **Replay.** A click or tap on the model at a stop sends the request back a short way and
  brings it in again (`replay`). Every mechanism is a function of where the request is, so
  it simply rewinds.

### Words on the model

Nothing a visitor has to read is lettered into the scene, because its size there would
depend on the camera. Words on the model are HTML, pinned to points in it (`ctx.tag`), and
there are two kinds:

- **A note** is a few words about what is happening, above or below its point (`up`,
  `down`), joined to it by a fine vertical leader that ends in a dot. Its point is on the
  thing it is about (the far top edge of a box, so the dot touches the box and the note
  stands clear above it), never in the air beside it.
- **A name** is what a part is called, set on the point itself (`name`), beginning at it
  (`start`) or ending at it (`end`).

`UI.place` projects the points each frame and sets the words the way a drawing's are set:

- All the notes on one side of a mechanism stand on one line (`row`), each over its own
  point; two that would touch part by the same amount (`fit`). The line stands clear of the
  nearest point, or of a second point a note is given to clear (the top of the frame its
  own point is inside, say). A note that would have to leave its own point to make room
  goes on a second line further out, and its leader passes behind the first line.
- Names that stand on one line part in the same way.
- Everything is rounded to whole pixels, kept inside the page margin and the picture, and
  stands on a small patch of the page's paper, so no line of the drawing runs through a
  word. A word whose point is outside the picture is not shown.
- A stop's words come on once the request has all but come to rest there, when the view is
  nearly still, and go when it is well on its way (`worded` in `run/index.ts`).

The whole-table view names the five parts of the system in the same way; there a name is
also a button that goes to the first stop of its part (on a phone, where the table is
small, the part's number stands for its name). The little lettering that is left in the
scene is printed on an object as part of it: the spines of the publications, the two
record cards, the model's own name.

### What a visitor learns

Each stop has a title, the term an engineer would use for what it teaches (`concepts` in
`src/content.ts`), and one short paragraph (`src/tour.ts`). A stop that shows a project
carries one line of evidence: the project and its figure, with the denominator. The
one-page view lists every term with a longer explanation under "Concepts in plain
language".

## Adding or changing a stop

1. Put its place and camera in `beats.ts`, its title and paragraph in `src/tour.ts`, its
   concept in `concepts` (`src/content.ts`), and any figure in `src/content.ts`. Add the stop
   to `SHOWS` in `run/index.ts`. The paragraph has a budget (see the head of `src/tour.ts`):
   it must fit a phone's sheet.
2. Build the mechanism in the matching `stations/*.ts` file, after `ctx.begin(name)` with
   the group named in `SHOWS`: static boxes through `ctx.batch`, moving parts through
   `part(...)`, notes and names through `ctx.tag(...)`.
3. Drive it from `s` inside `update`. Use `S(row, x)` so timings follow the marble.
4. Run `node --test tests/e2e/fit.test.mjs` (after a build): it says which words are cut
   off, which notes touch, and which edge is off the margin, at which size.

## Checks

`npm run check` builds, validates the HTML, checks byte budgets and the copy rules
(`tests/lint/`), and runs browser tests (`tests/e2e/`) on desktop and phone sizes, in the
classic view, the tabletop, and a sandboxed frame like the Claude artifact viewer. One of
them, `fit.test.mjs`, is about nothing but layout: every word fits, every edge is on the
margin, and no two words on the model touch, at every stop and five sizes.

## Pictures and film

The tabletop hangs a small handle on `window.__run` for the tests and for taking pictures:
go to a stop (`goto`), hold a camera of one's own (`look`), hold the opening or the pop-up
at one moment (`draw`, `fold`), and read where the request is (`s`).

- `?shots` is for stills: nothing eases, and every stop is as it is at rest.
- `?film` is for moving pictures. The frame loop does not run by itself: time moves only
  when `__run.film(ms)` is called, which draws one frame that much later. A script that
  calls it once per frame, steps the page's CSS animations by the same amount and takes a
  screenshot gets a film at an exact frame rate, however slowly the machine draws.

`public/og.png` and `public/plate.webp` are pictures of the tabletop taken this way.
