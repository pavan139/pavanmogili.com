# pavanmogili.com

The personal site of Pavan Reddy Mogili: a one-page portfolio and a working 3D model of the
system around a language model, toured stop by stop, made with three.js. It is static
and runs in the browser only: no server, no trackers, no third-party requests.

## What it is

- **The tour.** A marble stands for one request and rolls through 23 stops. Each stop shows one
  mechanism, which rises from the table when the marble heads for it and sinks back when the
  marble moves on. A stop has a title, the term an engineer would use for what it teaches, and
  one short paragraph. A stop that shows a project carries one line of evidence, the project
  and its figure with the denominator; what the project is, the full figure, its caveat and
  its links open under that line. The last stop is the response, and from there the lane runs
  back to the first: the tour is a circuit.
- **The first stop is a search of the project READMEs.** It runs in the browser over the READMEs of the projects
  on the site, with no model and no server. It answers by quoting those READMEs, or refuses
  when there is nothing to quote.
- **The first screen** is type and one picture: the name, one line on the work, one button,
  the current job, and the model of the whole system. All of the type is in the first paint,
  and the picture appears as soon as it is ready. The request sets off round the circuit and
  every mechanism works as it passes. A drag turns the table.
- **One margin.** The bar, the first screen, the tour and the one-page view share one page
  margin, and every line of words begins on it. On a phone the picture is above and the words
  are in a sheet of one height below it, so nothing jumps from stop to stop. On a wide screen
  the words are one column on the left margin, the picture is beside it, and the line of
  stops runs under the picture, level with Back and Next. Every stop's words fit a phone
  without scrolling, and a browser test measures that at every stop.
- **Every word is type.** Nothing a visitor has to read is lettered into the 3D scene. Words
  on the model are HTML pinned to points in it. A note is a few words joined to its point by
  a fine leader, and all the notes on one side of a mechanism stand on one line. A name sits
  on the part it names. At a stop the view is square to the page and still, so the words do
  not move; only the lamp does.
- **The table is a plan, and its parts are pop-ups.** A part that is folded away leaves its
  outline on the table, so a stop shows one mechanism standing in a drawing of all the
  others. It stands up the way folded card does when a book opens, swinging on a hinge at
  its own foot.
- **Hands-free.** Play walks the tour on its own, holding each stop for as long as its
  paragraph takes to read. On a phone a swipe steps to the next stop or back. A click or tap
  on the model plays the current stop again.
- **Whole table** raises everything again and names the five parts of the system on it. A
  name goes to the first stop of its part; a drag turns the table. The tour ends there: a
  moment after the request reaches the last stop, the view draws back to the whole table.
- **One flat page.** The page is a plain light gray (`#f3f3f3`). There are no cards. The
  model has no frame and no ground of its own: the table top is the page's own color, and the
  picture fades evenly into the page at its edges. All type is one sans (Instrument Sans),
  with hairline rules and one accent color.
- **Plain shading, under a low lamp.** A neutral ground, white forms, charcoal for the heavy
  parts, and one accent, vermilion, for the request and whatever it sets to work. Every form
  has a thin gray outline. One low lamp throws long soft shadows across the table and leans
  towards the pointer. There is no grain, dither or noise in the picture, and nothing pulses.
- **The one-page view** is the default homepage. It starts with the role and selected work,
  then offers the tabletop, concepts, labs, search, experience and contact as the visitor
  scrolls. The tabletop also opens from the header. Under reduced motion each tabletop stop
  is a still: no rolling and no camera moves.

`ARCHITECTURE.md` explains how the code fits together.

## Run it

Needs Node 22 (see `.nvmrc`) and npm.

```bash
npm ci
npm run dev           # dev server at http://127.0.0.1:5174
npm run build         # corpus, Vite build, then byte budgets and content lint; writes dist/
npm run serve         # serves dist/ on port 4174 with the headers from dist/_headers
npm run preview       # Vite's own preview of dist/, also on port 4174
npm run typecheck     # tsc --noEmit
npm run check         # the gate, described below
npm run check:quick   # the gate without the browser tests
npm run test:smoke    # the browser tests alone, against the dist/ already built
npm run corpus        # rebuilds the search corpus from sources/readmes/
npm run budgets       # byte budgets and content lint alone, on the dist/ already built
```

`?view=world` or `?view=classic` forces a view. In the tabletop, `?at=<n>` starts at stop `n`,
counting from 0.

## How it is organised

```text
index.html           page shell; the build fills in the metadata and the one-page view
src/content.ts       every word, number and link, and the concepts the stops teach
src/tour.ts          the title and the one paragraph of each stop of the tour
src/main.ts          entry: picks the view, loads the tabletop only when it is chosen
src/app.ts           boots the tabletop
src/perf/            device tier and pixel budget, decided before anything 3D loads
src/lib/bus.ts       small event bus between the page shell and the tabletop
src/classic/         the one-page view: render.ts runs in the build, search/ is the search
src/generated/       corpus.json, the README sentences the search can quote
src/run/             the tabletop
  index.ts           boot, input, the frame loop, SHOWS (which group each stop raises)
  track.ts           the lane the marble follows
  beats.ts           the 23 stops: where the marble rests, and the camera
  stations/          the mechanisms: ask.ts (the search), a.ts to d.ts, site.ts
  stage.ts           renderer, light, shadows, camera, the post pass
  kit.ts             the palette (LOOK), materials, geometry helpers
  ui.ts, run.css     the tour's words, the words pinned to the model, the controls
```

`src/classic/classic.css` is the stylesheet that blocks the first paint: the tokens, the bar,
the first screen and the one-page view. `src/run/run.css` is the tour's, and arrives with the
tabletop.

Outside `src/`: `scripts/` holds the corpus and post-build steps, `tests/` the gate, `public/`
the files copied as they are (fonts, icons, `_headers`, and two pictures of the table: `og.png`
for link previews and `plate.webp` for the one-page view), and `sources/readmes/`
the READMEs the search reads. Both pictures are screenshots of the tabletop itself and need
taking again when its look changes. The plate ends in the page's own color on every side, so
on the one-page view it has no frame either.

To change the copy, edit `src/content.ts` (or `src/tour.ts` for the paragraph of a stop, which
has to fit a phone: the head of that file gives the budget) and rebuild. The build renders it into the one-page view, and the tabletop reads the same records.
The content lint fails the build when the copy breaks its rules.

The copy is plain. Pavan's own introductions, project summaries and contact lines are in the
first person; explanations of the system are impersonal and say what a part does and what the
model on the table shows. The copy does not address the reader ("you", "your"), ask
questions, exclaim, boast, or use a comparison where an explanation belongs. Every number
keeps its denominator and its caveat. Recorded examples and example queries are quoted as
they are. `VOICE_RULES` in `tests/lint/rules.mjs` checks every string of both files, and names
the string that breaks a rule. Three more lists there keep out the common marks of a
generated page. `SLOP_TEXT` (every file in `dist/` and the source's string literals) bans
"quiet" and "real", arrows, sparkles, Instrument Serif, dithering and fade-in-on-scroll.
`SLOP_COPY` (the site's own words) bans separator dots, numbered sections, boasting and
sentences under three words. `SLOP_STYLE` (every stylesheet) bans italics, a display serif,
colored left borders, pills and rounded cards, glows, pulses, small uppercase labels, separator
dots and arrows drawn in CSS. Cream colors fail anywhere, written as hex, `rgb()`, `hsl()` or
`oklch()`, and by name in a stylesheet.

## The gate

`npm run check` is the gate every change must pass. It runs three steps in order:

1. **Build.** `npm run build`. After Vite, `scripts/postbuild.mjs` checks the byte budgets in
   `tests/budgets.json`, then runs the content lint in `tests/lint/` (banned copy, emoji,
   truth rules, the voice of the copy, JSON-LD, anchors, CSP hazards). A failure in either
   fails the build.
2. **HTML validation.** `html-validate` on every page in `dist/`.
3. **Browser tests.** `tests/e2e/` drives headless Chrome against a local server that applies
   `dist/_headers`. It covers the one-page view under reduced motion and without WebGL 2, the
   tabletop by keyboard, Next and scrubbing at 1440x900 and by tapping Next at 390x844, the
   question box, the closed circuit, the hands-free tour, the replay, the whole-table view,
   the pixel grid of the picture at awkward screen scales, and the site inside a sandboxed
   frame. `fit.test.mjs` is about layout alone: on the first screen and at every stop, at
   three phone sizes and two desktop sizes, no word is cut off, every stop's words fit
   without scrolling, every edge is on the page margin to the pixel, and no two words pinned
   to the model touch. Chrome is found through `CHROME_PATH`, or at
   `/usr/bin/google-chrome`.

`npm run check:quick` stops after step 2.

## Deploying

The site is a folder of static files, so any static host can serve it.

- Build command: `npm run build`
- Output directory: `dist`
- Node version: 22 (on Cloudflare Pages, set `NODE_VERSION = 22`)

`dist/_headers` sets the Content Security Policy and long cache lifetimes for hashed assets
and fonts, in the format Cloudflare Pages reads. A host that ignores the file still serves a
working site, without the security policy and the caching. `dist/404.html` is the not-found
page.

When attaching `pavanmogili.com` on Cloudflare, leave the domain's mail records (MX and TXT)
as they are: email for the domain depends on them.
