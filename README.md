# pavanmogili.com

[![The first screen: the name in solid letters beside a language model built as a machine](public/og.png)](https://pavanmogili.com/)

The personal site of Pavan Reddy Mogili: a one-page portfolio in which every section has a
working 3D instrument that shows how a part of an LLM application behaves. The first one is a
small language model that runs in the page. The site is static: no server, no trackers, no
third-party requests.

## What it is

- **The page is a wall.** It is an ordinary scrolling page with ordinary text. Behind the text a
  canvas draws the same page as a wall that solid parts are mounted on: the headings, the
  buttons and 32 instruments. Whatever lies on the wall is drawn exactly where the style sheet
  puts it, so text and solids share one layout.
- **The language model.** The first screen shows a transformer with 111,216 weights at work. It
  was trained on the 22 definitions further down the page, and it writes them token by token in
  the browser. The keys show its attention, the pins its feed-forward activations, and the drums
  its likeliest next tokens, all read from the numbers it computed. Pointing at a key prints
  which token looks at which, and how much. The third head of layer 4 has learned to look one
  token back, so its high keys form a diagonal. A slider sets the temperature, and the odds on
  the drums change with it.
- **The instruments.** One stands beside each selected project, each group of concepts, each lab,
  the career path and the search, and one closes the page. They read their numbers from
  `src/content.ts`, from files the projects published, or work them out as they run: the PlanDesk
  one replays recorded test cases, and the one for speculative decoding accepts and rejects
  tokens by the published rule.
- **Light.** One key light from the top left, soft shadows, reflections of a studio in the metal,
  and a day and a night version. There is one accent color, red, for the thing being followed.
  There is no grain, dither or glow, and nothing pulses.
- **Search.** It runs in the browser over the project READMEs, with no model and no server. It
  answers with quotations and links, or refuses when there is nothing to quote.
- **Without 3D** the page is complete: the same words and links, and a still picture of each
  instrument. That is what a browser without JavaScript, WebGL 2 or graphics hardware gets.
- **Without motion** every instrument shows a finished state and stands still. A system set to
  reduce motion starts the page that way, and a switch in the bar turns it off or on for anyone.

`ARCHITECTURE.md` explains how the code fits together, and `src/wall/rigs/README.md` how to
write an instrument.

## Run it

Needs Node 22 (see `.nvmrc`) and npm.

```bash
npm ci
npm run dev           # dev server at http://127.0.0.1:5174
npm run build         # corpus, Vite build, then byte budgets and content lint; writes dist/
npm run serve         # serves dist/ on port 4174 with the headers from dist/_headers
npm run preview       # Vite's own preview of dist/, also on port 4174
npm run typecheck     # tsc --noEmit
npm run check         # everything a change has to pass, described below
npm run check:quick   # the same without the browser tests
npm run test:smoke    # the browser tests alone, against the dist/ already built
npm run corpus        # rebuilds the search corpus from sources/readmes/
npm run budgets       # byte budgets and content lint alone, on the dist/ already built
npm run stills        # takes the still picture of every instrument again
```

`?wall=low`, `?wall=mid` or `?wall=high` pins the quality of the 3D and draws it even in
software, and `?wall=off` shows the page without it.

## How it is organized

```text
index.html           page shell; the build fills in the metadata and the page
src/content.ts       every word, number and link
src/main.ts          entry: the switches in the bar, the search, and the 3D, fetched after the text
src/device.ts        decides whether this browser draws the page in 3D, and how finely
src/page/            render.ts writes the HTML in the build; page.css; search/
src/wall/            the 3D engine: the page as a wall, and the parts to build with
src/wall/rigs/       the instruments, one file each, fetched as they come near the window
src/lm/              the language model's forward pass
src/generated/       the search corpus, the letter outlines, the model's weights
bench/               for working on instruments: pictures of one or of the page, and a motion check
scripts/             the corpus and post-build steps, and the training run of the model
sources/readmes/     the project READMEs that the search reads
tests/               what `npm run check` runs
public/              files copied as they are: fonts, icons, still pictures, `_headers`
```

To change the copy, edit `src/content.ts` and rebuild. The content lint fails the build when the
copy breaks its rules. If a definition under "How LLM applications work" changes, train the model
again, because it recites them: `python scripts/site_lm/train.py` (its header says what to
install).

After changing an instrument, run `node bench/motion.mjs <name>`, which finds parts that jerk, and
`npm run stills <name>` for its still picture. `node bench/og.mjs` draws `public/og.png`, the
picture for link previews, from the first screen.

## The copy

The copy is plain. Pavan's own introductions, project summaries and contact lines are in the
first person; explanations are impersonal and say what a part does. The copy does not address
the reader ("you", "your"), ask questions, exclaim, boast, or use a comparison where an
explanation belongs. Every number keeps its denominator and its caveat. Recorded examples and
example queries are quoted as they are.

`tests/lint/rules.mjs` holds the rules. `VOICE_RULES` checks every string of `src/content.ts` and
names the one that breaks a rule. Three more lists keep out the common marks of a generated page.
`SLOP_TEXT` (every file in `dist/` and the source's string literals) bans "quiet" and "real",
arrows, sparkles, Instrument Serif, dithering and fade-in-on-scroll. `SLOP_COPY` (the site's own
words) bans separator dots, numbered sections, boasting and sentences under three words.
`SLOP_STYLE` (every stylesheet) bans italics, a display serif, colored left borders, pills and
rounded cards, glows, pulses, small uppercase labels, separator dots and arrows drawn in CSS.
Cream colors fail anywhere.

## Checks

`npm run check` runs four steps:

1. **Unit tests.** The language model has to write all 22 definitions word for word from the
   committed weights. The rule that adapts the resolution is run on simulated machines: fast,
   slow, saving power and hopeless. The map of passages in the retrieval instrument has to match
   the corpus that the search reads.
2. **Build.** `npm run build`. After Vite, `scripts/postbuild.mjs` checks the byte budgets in
   `tests/budgets.json`, then runs the content lint in `tests/lint/`. A failure in either fails
   the build.
3. **HTML validation.** `html-validate` on every page in `dist/`.
4. **Browser tests.** `tests/e2e/` drives headless Chrome against a local server that applies
   `dist/_headers`. It checks the page without JavaScript, without WebGL and with less motion;
   that every instrument is built and drawn at a desktop's and a phone's size; the controls, the
   two switches and the search; the page inside a sandboxed frame; and, at ten sizes from a small
   phone to a large desktop, that no word is cut off or covered and every edge is on the margin.
   Chrome is found through `CHROME_PATH`, or at `/usr/bin/google-chrome`.

`npm run check:quick` stops after step 3.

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
