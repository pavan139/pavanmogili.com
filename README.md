# pavanmogili.com

[![The first screen: the name in solid steel letters beside a language model built as a machine](public/og.jpg)](https://pavanmogili.com/)

The personal site of Pavan Reddy Mogili: a one-page portfolio in which every section has a
machine, drawn in 3D, that shows how a part of an LLM application behaves. The first one is a
small language model that runs in the page. The site is static: no server, no trackers, no
third-party requests.

## What it is

- **The page is a wall.** It is an ordinary scrolling page with ordinary text. Behind the text a
  canvas draws the same page as a steel wall that solid parts are mounted on: the headings, the
  buttons and 33 instruments. Whatever lies on the wall is drawn exactly where the style sheet
  puts it, so text and solids share one layout. The signs of Gmail, LinkedIn and GitHub are cut
  from steel, the career has nameplates, and in the margin a small lift runs down a rack as the
  page scrolls.
- **The language model.** The first screen shows a transformer with 111,168 weights at work. It
  was trained on the 22 definitions further down the page, and it writes them token by token in
  the browser. The keys show its attention, the pins its feed-forward activations, and the drums
  its likeliest next tokens, all read from the numbers it computed. Pointing at a key prints
  which token looks at which, and how much. The third head of layer 4 has learned to look one
  token back, so its high keys form a diagonal. A slider sets the temperature, and the odds on
  the drums change with it.
- **The instruments.** One stands beside each selected project, each topic, each lab, the career
  path, the search and the ways to get in touch, and one closes the page. They read their numbers
  from `src/content.ts`, from files the projects published, or work them out as they run: the
  PlanDesk one replays saved test cases, and the one for speculative decoding accepts and rejects
  tokens by the published rule.
- **Mechanics.** Every instrument is built like a machine that could run. Gears have involute teeth
  and stay in mesh, a nut moves by the lead of its screw, a rod keeps its length, and a cam lifts
  what rests on it. `src/wall/mechanics.ts` works out how such parts move each other, and the tests
  check it. Each runs at a pace of its own, and faster while the page scrolls past it.
- **Explanations.** The line under an instrument says what is happening at that moment. Pointing
  at a part, tapping it or reaching it with the keyboard shows what it stands for, first in plain
  words and then with the terms and numbers. The story of an instrument waits until it is in view.
- **Sound.** It is off until somebody switches it on, on the sign that appears once the page has
  opened or in the bar. The page watches how its parts move, and what touches something else is
  heard, once or twice a second, as a soft and dry click, tick or knock. They are made from
  recordings of keys, switches, latches and locks by Josh Comeau (`public/sounds.txt` has the
  license).
- **Light.** One key light from the top left, soft shadows, and the reflections of a studio in the
  metal. The wall is black steel at first, and a switch in the bar turns it to bright steel. There
  is one accent color, red, for the thing being followed.
- **The portrait** under Contact is Pavan's GitHub picture, built from 6,702 pins in a steel ring.
  The relief is as deep as the face it shows.
- **Search.** It runs in the browser over the project READMEs, with no model and no server. It
  answers with quotes and links, or refuses when there is nothing to quote.
- **Without 3D** the page is complete: the same words and links, and a still picture of each
  instrument, except for the rails under Experience and Contact, which are only drawn in 3D. That
  is what a browser without JavaScript, WebGL 2 or graphics hardware gets.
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
src/content.ts       most of the copy: words, numbers and links
src/main.ts          entry: the switches in the bar, the search, and the 3D, fetched after the text
src/device.ts        decides whether this browser draws the page in 3D, and how finely
src/page/            render.ts writes the HTML in the build; page.css; search/
src/wall/            the 3D engine: the page as a wall, and the parts to build with
src/wall/rigs/       the instruments, one file each, fetched as they come near the window
src/lm/              the language model's forward pass
src/generated/       the search corpus and its map, the letter outlines, the portrait, the weights
bench/               for working on instruments: pictures, a motion check, and what they sound like
scripts/             the corpus and post-build steps, and what fills src/generated/
sources/readmes/     the project READMEs that the search reads
tests/               what `npm run check` runs
public/              files copied as they are: fonts, icons, still pictures, `_headers`
```

To change the copy, edit `src/content.ts` and rebuild. Section headings and the PlanDesk test cases
are in `src/page/render.ts`, the PlanDesk results page is `public/plandesk/index.html`, and what is
printed on an instrument stands in its own file. The content lint fails the build when the copy
breaks its rules.

Some files are made from others and committed. They have to be made again when those change:

| After a change to | Run |
|---|---|
| a definition in `concepts` (`src/content.ts`) | `python scripts/site_lm/train.py`: the model recites them |
| a README in `sources/readmes/` | `npm run corpus`, then `python scripts/embed.py` for the map of passages |
| an example question of the search | `python scripts/embed.py` |
| `public/pavan-reddy-mogili.png` | `python scripts/portrait.py` |
| the font | `python scripts/glyphs.py`, for the outlines of the solid letters |
| which recordings the sounds are made of | `python scripts/recordings.py` |

The head of each Python script says what it needs. `scripts/build-corpus.mjs` leaves a few
sentences of the READMEs out of the search, and lists them with the reasons.

After changing an instrument, run `node bench/alive.mjs <name>`, which says how much of it is seen
to move, `node bench/motion.mjs <name>`, which finds parts that jerk, `node bench/listen.mjs <name>`,
which says what is heard of it, and `npm run stills <name>` for its still picture. `node bench/og.mjs` draws `public/og.jpg`, the picture for link previews, from the
first screen. `node scripts/lighthouse.mjs` measures how the page opens.

## The copy

The copy is plain. Pavan's own introductions, project summaries and contact lines are in the
first person; explanations are impersonal and say what a part does. The copy does not address
the reader ("you", "your"), ask questions, exclaim, boast, or use a comparison where an
explanation belongs. Every number keeps its denominator and its caveat. Saved answers and
example queries are quoted as they are.

`tests/lint/rules.mjs` holds the rules and the reason for each: the voice of the copy, words and
symbols that the site does not use, and limits for the style sheets. The build fails and names
every string or style that breaks one.

## Checks

`npm run check` runs six steps:

1. **Types.** `tsc` on the source, the build's configuration and the bench.
2. **Unit tests.** The language model has to write all 22 definitions word for word from the
   committed weights. Gears have to stay in mesh, and rods have to keep their length. Made-up parts
   are moved to see what is heard of them, and the sounds themselves are measured: nothing rings,
   nothing is shrill, and one is about as loud as the other. The rule that adapts the resolution is run on simulated
   machines: fast, slow, saving power and hopeless. The map of passages in the retrieval instrument
   has to match the corpus that the search reads.
3. **Build.** `npm run build`. After Vite, `scripts/postbuild.mjs` checks the byte budgets in
   `tests/budgets.json`, then runs the content lint in `tests/lint/`. A failure in either fails
   the build.
4. **Content.** The content lint once more, with its warnings taken as errors.
5. **HTML validation.** `html-validate` on every page in `dist/`.
6. **Browser tests.** `tests/e2e/` drives headless Chrome against a local server that applies
   `dist/_headers`. It checks the page without JavaScript, without WebGL and with less motion;
   that every instrument is built and drawn at a desktop's size, and all but the labs at a phone's;
   the controls, the switches, the sound and the search; the page inside a sandboxed frame; and, at
   fourteen sizes from a small phone to a large desktop, that no word is cut off or covered and every
   edge is on the margin. Chrome is found through `CHROME_PATH`, or at `/usr/bin/google-chrome`.

`npm run check:quick` stops after step 5.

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
