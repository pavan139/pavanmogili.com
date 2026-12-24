/**
 * Build-time renderer for the static HTML: the <head> metadata and the whole page, all from
 * src/content.ts. Runs inside the Vite config, never in the browser.
 *
 * Every 3D instrument has a slot here (see slot()): an element that keeps its place in the
 * layout, says what stands there, and holds a still picture for browsers that draw no 3D.
 */
import {
  ask,
  concepts,
  closing,
  contact,
  doctorate,
  footer,
  instruments,
  lineages,
  model,
  more,
  offer,
  path,
  pathNote,
  person,
  plandesk,
  site,
  toggles,
  tools,
  topics,
  turtledove,
  type Instrument,
  type Lab,
  type Topic,
} from '../content';
import corpus from '../generated/corpus.json';
import lm from '../generated/site-lm.json';
import { type Mark, marks } from './marks';
import plandeskCases from './plandesk-replay.json';

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const gh = (repo: string) => `https://github.com/pavan139/${repo}`;
const mailto = `mailto:${person.email}`;

function emailLink(label: string, attrs = '', before = ''): string {
  // Keep the public contact links usable when Cloudflare's email decoder cannot run.
  return `<!--email_off--><a${attrs} href="${esc(mailto)}">${before}${esc(label)}</a><!--/email_off-->`;
}
/** The sign of a place, for the key that leads there. */
const sign = (name: Mark): string => `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="${marks[name]}"/></svg>`;

// ---------------------------------------------------------------------------------------
// <head> metadata (the rest of the head is in index.html)
// ---------------------------------------------------------------------------------------

export function renderMeta(): string {
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${site.url}#website`,
        url: site.url,
        name: person.name,
        inLanguage: 'en',
        publisher: { '@id': `${site.url}#person` },
      },
      {
        '@type': 'ProfilePage',
        '@id': `${site.url}#profile`,
        url: site.url,
        name: site.ogTitle,
        inLanguage: 'en',
        dateModified: site.updated,
        isPartOf: { '@id': `${site.url}#website` },
        mainEntity: { '@id': `${site.url}#person` },
      },
      {
        '@type': 'Person',
        '@id': `${site.url}#person`,
        name: person.name,
        alternateName: person.alternateName,
        jobTitle: person.jobTitle,
        worksFor: { '@type': 'Organization', name: person.employer, url: 'https://www.fidelity.com/' },
        description: `${person.role} working on retrieval-augmented generation, LLM evaluation, AI agents, and inference.`,
        url: site.url,
        image: `${site.url}${person.photo}`,
        email: mailto,
        alumniOf: { '@type': 'CollegeOrUniversity', name: 'Northeastern University', url: 'https://www.northeastern.edu/' },
        knowsAbout: person.knowsAbout,
        sameAs: [person.links.github, person.links.linkedin],
      },
    ],
  };
  return `<title>${esc(site.title)}</title>
  <meta name="description" content="${esc(site.description)}">
  <link rel="canonical" href="${site.url}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="author" content="${esc(person.name)}">
  <meta name="theme-color" content="${site.themeColor}">
  <meta property="og:type" content="profile">
  <meta property="og:site_name" content="${esc(person.name)}">
  <meta property="og:locale" content="en_US">
  <meta property="og:url" content="${site.url}">
  <meta property="og:title" content="${esc(site.ogTitle)}">
  <meta property="og:description" content="${esc(site.ogDescription)}">
  <meta property="og:image" content="${site.ogImage}">
  <meta property="og:image:type" content="image/jpeg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${esc(site.ogImageAlt)}">
  <meta property="profile:first_name" content="Pavan">
  <meta property="profile:last_name" content="Mogili">
  <meta property="profile:username" content="pavan139">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(site.ogTitle)}">
  <meta name="twitter:description" content="${esc(site.ogDescription)}">
  <meta name="twitter:image" content="${site.ogImage}">
  <meta name="twitter:image:alt" content="${esc(site.ogImageAlt)}">
  <script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}

// ---------------------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------------------

/** A heading cut from solid letters. The value is how far it stands out, in ems. */
const raise = (depth: number) => `data-raise="${depth}"`;

type SlotSize = 'model' | 'l' | 'm' | 's' | 'wide';
/**
 * The slot sizes in page.css, and of the still picture for each. The larger ones have a second
 * picture for phones; `below` is the width of the window from which it is the first.
 */
const STILL: Record<SlotSize, readonly [w: number, h: number, phone?: { w: number; h: number; below: number }]> = {
  model: [1040, 900, { w: 360, h: 691, below: 640 }],
  l: [760, 560, { w: 360, h: 420, below: 640 }],
  m: [620, 480, { w: 360, h: 320, below: 640 }],
  s: [360, 240],
  wide: [1200, 330, { w: 360, h: 420, below: 987 }],
};

/**
 * Where an instrument stands. `rig` is its file in src/wall/rigs. The still picture is only
 * fetched when the page is not drawn in 3D (it is not displayed otherwise).
 */
function slot(rig: string, size: SlotSize, says = '', inside = '', name = ''): string {
  const [w, h, phone] = STILL[size];
  const img = `<img class="still" src="./stills/${rig}.webp" width="${w}" height="${h}" alt="" loading="lazy" decoding="async">`;
  const still = phone ? `<picture><source media="(max-width: ${phone.below - 1}px)" srcset="./stills/${rig}-phone.webp" width="${phone.w}" height="${phone.h}">${img}</picture>` : img;
  // (drawn or photographed, it is the same instrument: its description belongs to the slot)
  // (the first one can be a while in coming: src/main.ts puts a small picture there)
  return `<div class="slot slot-${size}" data-rig="${rig}"${name && ` data-name="${esc(name)}"`}${size === 'model' ? ` data-sketch="${rig}"` : ''}>
      ${still}${says && `<p class="visually-hidden">${esc(says)}</p>`}${inside}
    </div>`;
}

function instrument(id: keyof typeof instruments, size: SlotSize, inside = ''): string {
  const it: Instrument = instruments[id];
  const fill = (s: string) => s.replace('{passages}', String(corpus.passages.length));
  return `<figure class="figure">
    ${slot(id, size, fill(it.alt), inside, it.name)}
    <p class="says" aria-hidden="true"></p>
    <figcaption>${esc(fill(it.caption))}</figcaption>
  </figure>`;
}

/** A line over a paragraph or an entry: src/wall/rails.ts makes a steel rod of it. */
const RULE = ' data-rule';
const list = (items: string[], cls: string) => `<ul class="${cls}">${items.map((s) => `<li${RULE}>${esc(s)}</li>`).join('')}</ul>`;

// ---------------------------------------------------------------------------------------
// The bar
// ---------------------------------------------------------------------------------------

const SECTIONS = [
  ['work', 'Work'],
  ['path', 'Experience'],
  ['projects', 'Projects'],
  ['ask', 'Search'],
  ['contact', 'Contact'],
] as const;

function bar(): string {
  return `<header class="bar" data-bar>
  <a class="bar-name" href="#main">${esc(person.name)}</a>
  <div class="bar-tools">
    <button class="bar-button bar-sound" type="button" data-sound aria-label="Turn sound on" hidden>Sound</button>
    <button class="bar-button bar-motion" type="button" data-motion-switch aria-label="Pause all motion" hidden>Pause</button>
    <button class="bar-button bar-lights" type="button" data-lights aria-label="Night colors" hidden>Night</button>
    ${emailLink('Email', ' class="bar-link"')}
  </div>
</header>
<nav class="sections" aria-label="Sections"><ul>${SECTIONS.map(([id, name]) => `<li><a href="#${id}">${name}</a></li>`).join('')}</ul></nav>`;
}

// ---------------------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------------------

function hero(): string {
  const caption = model.caption
    .replace('{params}', lm.config.params.toLocaleString('en-US'))
    .replace('{terms}', String(concepts.length));
  const controls = `
      <div class="panel" data-panel hidden>
        <button class="key" type="button" data-key data-model-pause>${esc(model.pause)}</button>
        <button class="key" type="button" data-key data-model-next>${esc(model.next)}</button>
        <div class="fader"><label for="model-heat">${esc(model.temperature)}</label> <input id="model-heat" type="range" min="0" max="1.5" step="0.05" value="0" data-fader data-model-heat> <output for="model-heat" aria-live="off" data-model-heat-value>0</output></div>
        <p class="visually-hidden" role="status" data-model-status></p>
      </div>`;
  // (on a phone the instrument comes right after the name, so that it is in the first window)
  return `<section class="hero" data-band aria-labelledby="name">
    <div class="hero-head">
      <h1 class="name" id="name" ${raise(0.17)}>${person.name.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ')}</h1>
      <p class="role">${esc(person.role)}</p>
      <p class="job">${esc(person.jobTitle)} at ${esc(person.employer)}</p>
    </div>
    <figure class="machine">
      ${slot('model', 'model', model.alt, controls)}
      <figcaption>${esc(caption)}</figcaption>
    </figure>
    <div class="hero-copy">
      <p class="lede">${esc(person.summary)} ${esc(person.lede)}</p>
      <ul class="actions" aria-label="Featured work">
        <li><a class="key key-ink" data-key="ink" href="#work">Selected work</a></li>
        <li><a class="key" data-key href="#plandesk-demo">PlanDesk example</a></li>
      </ul>
      <p class="open">${esc(person.openTo)}</p>
      <ul class="profiles" aria-label="Contact and profiles">
        <li>${emailLink('', ` class="key key-sign" data-key aria-label="${esc(contact.emailCta)}"`, sign('gmail'))}</li>
        <li><a class="key key-sign" data-key href="${person.links.linkedin}" rel="me" aria-label="${esc(contact.linkedinCta)}">${sign('linkedin')}</a></li>
        <li><a class="key key-sign" data-key href="${person.links.github}" rel="me" aria-label="${esc(contact.githubCta)}">${sign('github')}</a></li>
      </ul>
    </div>
  </section>`;
}

/** The sign that asks whether the page may be heard. src/main.ts has it let down once the wall stands. */
function offerSign(): string {
  return `<section class="offer" aria-labelledby="offer-title" aria-describedby="offer-text" data-offer hidden>
    <p class="visually-hidden" id="offer-title">${esc(offer.title)}</p>
    <p class="visually-hidden" id="offer-text" data-lines="${esc(offer.lines.join('|'))}">${esc(offer.text)}</p>
    <button type="button" data-offer-yes>${esc(offer.yes)}</button>
    <button type="button" data-offer-no>${esc(offer.no)}</button>
  </section>`;
}

function plandeskReplay(): string {
  const cases = plandeskCases
    .map((item, index) => {
      const responses = item.responses
        .map((r) => {
          const quotes = r.citations
            .map(
              (c) => `
          <figure class="quote">
            <blockquote><p>${esc(c.quote)}</p></blockquote>
            <figcaption><a href="${esc(c.href)}">${esc(c.source)}</a></figcaption>
          </figure>`,
            )
            .join('');
          return `<div class="answer-of">
          <p><span class="who">${esc(r.system)}</span> <strong>${esc(r.outcome)}</strong></p>
          <p>${esc(r.answer)}</p>${quotes}
        </div>`;
        })
        .join('');
      return `<details class="case" id="plandesk-${esc(item.id)}"${index === 0 ? ' open' : ''}${RULE}>
        <summary>${esc(item.name)}</summary>
        <p class="case-q">${esc(item.question)}</p>
        <div class="case-answers">${responses}</div>
      </details>`;
    })
    .join('');
  return `<section class="replay" id="plandesk-demo" aria-labelledby="plandesk-demo-title">
      <h4 id="plandesk-demo-title">PlanDesk test cases</h4>
      <p class="muted">Three of the 42 test questions, with the answers that GPT-5.4-mini gave. PlanDesk had the IRS passages to work from. “Closed book” is the same model without them. Each quote links to its page in the publication.</p>
      ${cases}
      <p class="links"><a href="./plandesk/">Compare all 42 cases</a> <a href="${plandesk.replayReport}">Full evaluation report</a> <a href="${plandesk.replayRuns}">Saved run files</a></p>
    </section>`;
}

function work(): string {
  return `<section class="section" id="work" data-band aria-labelledby="work-title">
  <h2 class="title" id="work-title" ${raise(0.12)}>Selected work</h2>
  <article class="station" aria-labelledby="plandesk-title">
    <div class="station-head">
      <h3 id="plandesk-title" class="station-title" ${raise(0.1)}>${esc(plandesk.name)}</h3>
      <p class="kind">${esc(plandesk.kind)}</p>
    </div>
    ${instrument('plandesk', 'l')}
    <div class="station-copy">
      <p class="lead">${esc(plandesk.summary)}</p>
      <p>${esc(plandesk.result)}</p>
      <p class="muted">${esc(plandesk.contrast)}</p>
      <p class="links"><a href="${plandesk.href}">PlanDesk on GitHub</a></p>
    </div>
    ${list(plandesk.points, 'points')}
    ${plandeskReplay()}
  </article>
  <article class="station station-flip" aria-labelledby="lineages-title">
    <div class="station-head">
      <h3 id="lineages-title" class="station-title station-title-long" ${raise(0.1)}>${esc(lineages.name)}</h3>
      <p class="kind">${esc(lineages.kind)}</p>
    </div>
    ${instrument('lineages', 'l')}
    <div class="station-copy">
      <p class="lead">${esc(lineages.summary)}</p>
      <p class="muted">${esc(lineages.archive)}</p>
      <p class="muted">${esc(lineages.status)}</p>
      <p class="links"><a href="${lineages.paper}">Read the paper (PDF)</a> <a href="${lineages.href}">Code and data on GitHub</a> <a href="${lineages.notebook}">Reproduce Figure 2 in Colab</a> <a href="${lineages.release}">modelkin release</a></p>
    </div>
    ${list(lineages.findings, 'points')}
  </article>
  <article class="station" aria-labelledby="turtledove-title">
    <div class="station-head">
      <h3 id="turtledove-title" class="station-title" ${raise(0.1)}>${esc(turtledove.name)}</h3>
      <p class="kind">${esc(turtledove.kind)}</p>
    </div>
    ${instrument('turtledove', 'l')}
    <div class="station-copy">
      <p class="lead">${esc(turtledove.summary)}</p>
      <p class="muted">${esc(turtledove.status)}</p>
      <p class="links"><a href="${turtledove.href}">${esc(turtledove.hrefLabel)}</a></p>
    </div>
    ${list(turtledove.points, 'points')}
  </article>
</section>`;
}

function pathSection(): string {
  const all = [...path, ...(toggles.showDoctorate ? [doctorate] : [])];
  const steps = all
    .sort((a, b) => Number(a.start) - Number(b.start))
    .map((s) => `<li data-stop><span class="org">${esc(s.org)}</span> <span class="years">${esc(s.years)}</span>${s.what ? ` <span class="what">${esc(s.what)}</span>` : ''}</li>`)
    .join('');
  return `<section class="section" id="path" data-band aria-labelledby="path-title">
  <h2 class="title" id="path-title" ${raise(0.12)}>Experience</h2>
  <div class="path" data-rig="path"><ol>${steps}</ol></div>
  ${all.length === lm.config.layers ? `<p class="path-note">${esc(pathNote)}</p>` : ''}
  <div class="tools">
    <h3>${esc(tools.title)}</h3>
    <dl>${tools.groups.map((g) => `<div${RULE}><dt>${esc(g.name)}</dt><dd>${esc(g.items.join(', '))}</dd></div>`).join('')}</dl>
  </div>
</section>`;
}

function lab(l: Lab): string {
  return `<li class="lab" id="lab-${l.repo}">
        <h4><a href="${gh(l.repo)}">${esc(l.repo)}</a></h4>
        <p class="problem">${esc(l.problem)}</p>
        <p>${esc(l.what)}${l.result ? ` <span class="result">${esc(l.result)}</span>` : ''}</p>
        <figure class="figure">
          ${slot(l.repo, 's')}
          <p class="says" aria-hidden="true"></p>
          <figcaption>${esc(l.shows)}</figcaption>
        </figure>
      </li>`;
}

/** The definitions of a topic, folded away: the language model on the first screen writes them. */
function terms(t: Topic): string {
  const items = concepts.filter((c) => t.parts.includes(c.part));
  if (!items.length) return '';
  return `<details class="fold"><summary>${esc(more.terms)}</summary><dl class="terms">${items.map((c) => `<div><dt>${esc(c.term)}</dt><dd>${esc(c.plain)}</dd></div>`).join('')}</dl></details>`;
}

/** A topic: its idea beside a large instrument, then the labs. Every other one is on a dark wall.
    (In one column the instrument comes first, right after the title.) */
function topic(t: Topic, i: number): string {
  const [first, ...others] = t.shows;
  const used = t.used ? `<p class="used"><a href="${t.used[1]}">${esc(t.used[0])}</a> ${esc(t.used[2])}</p>` : '';
  const head = `<div class="station-head"><h3 class="part-title" id="${t.id}-title" ${raise(0.1)}>${esc(t.title)}</h3></div>`;
  const copy = `<div class="station-copy">
      <p class="lead">${esc(t.lead)}</p>
      ${others.length ? '' : used}
      ${terms(t)}
    </div>`;
  const idea = first
    ? `<div class="station${i % 2 ? ' station-flip' : ''}">
    ${head}
    ${instrument(first.rig, 'm')}
    ${copy}
  </div>`
    : `<div class="topic-words">
    ${head}
    ${copy}
  </div>`;
  const further = others
    .map(
      (o, k) => `<div class="station${(i + k) % 2 ? '' : ' station-flip'}">
    ${instrument(o.rig, 'm')}
    <div class="station-copy"><p class="lead">${esc(o.text ?? '')}</p>${used}</div>
  </div>`,
    )
    .join('\n  ');
  return `<section class="section topic${i % 2 ? '' : ' topic-dark'}${first ? '' : ' topic-short'}" id="${t.id}" data-band aria-labelledby="${t.id}-title">
  ${idea}
  ${further}
  <ul class="labs-list labs-${t.labs.length}" role="list">${t.labs.map(lab).join('')}</ul>
</section>`;
}

function projectsSection(): string {
  const said = new Set(['The request', ...topics.flatMap((t) => t.parts)]);
  const lost = concepts.find((c) => !said.has(c.part));
  if (lost) throw new Error(`no topic explains the part "${lost.part}"`);
  return `<section class="projects" id="projects" aria-labelledby="projects-title">
  <div class="section" id="labs" data-band>
    <h2 class="title" id="projects-title" ${raise(0.12)}>${esc(more.title)}</h2>
    <div class="station">
      ${instrument('request', 'm')}
      <div class="station-copy">
        <p class="lead">${esc(more.text)}</p>
        <p class="muted">${esc(more.note)} <span class="if-solid">${esc(more.solid)}</span></p>
        <ul class="index" aria-label="Topics">${topics.map((t) => `<li${RULE}><a href="#${t.id}">${esc(t.title)}</a></li>`).join('')}</ul>
      </div>
    </div>
  </div>
  ${topics.map(topic).join('\n  ')}
</section>`;
}

function askSection(): string {
  const examples = ask.examples.map((q) => `<li><button class="key key-small" type="button" data-key data-ask="${esc(q)}" disabled>${esc(q)}</button></li>`).join('');
  return `<section class="section" id="ask" data-band aria-labelledby="ask-title">
  <h2 class="title" id="ask-title" ${raise(0.12)}>${esc(ask.title)}</h2>
  <p class="intro">${esc(ask.text)}</p>
  <form class="ask-form" role="search" data-ask-form action="#ask">
    <label class="visually-hidden" for="ask-input">${esc(ask.label)}</label>
    <input class="ask-input" id="ask-input" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(ask.placeholder)}" disabled>
    <button class="key key-ink" type="submit" data-key="ink" disabled>Search</button>
  </form>
  <p class="muted needs-js">${esc(ask.needsJs)}</p>
  <ul class="ask-examples" aria-label="Example questions">${examples}</ul>
  ${instrument('passages', 'wide')}
  <div class="ask-results" data-ask-results data-failed="${esc(ask.failed)}" aria-live="polite"></div>
</section>`;
}

function contactSection(): string {
  const photo = toggles.showPhoto
    ? `<div class="portrait" data-rig="portrait"><picture><source srcset="./${person.photo.replace(/\.png$/, '.webp')}" type="image/webp"><img src="./${person.photo}" width="800" height="800" alt="${esc(person.photoAlt)}" loading="lazy" decoding="async"></picture></div>`
    : '';
  return `<section class="section contact" id="contact" data-band aria-labelledby="contact-title">
  ${photo}
  <div>
    <h2 class="title" id="contact-title" ${raise(0.12)}>${esc(contact.title)}</h2>
    <p>${esc(contact.text)}</p>
    <ul class="ways">
      <li>${emailLink(person.email, ' class="key key-red key-large" data-key="red"', sign('gmail'))}</li>
      <li><a class="key key-large" data-key href="${person.links.linkedin}" rel="me">${sign('linkedin')}${esc(contact.linkedinCta)}</a></li>
      <li><a class="key key-large" data-key href="${person.links.github}" rel="me">${sign('github')}${esc(contact.githubCta)}</a></li>
    </ul>
    <p class="links"><a href="${contact.source}">${esc(contact.sourceCta)}</a></p>
  </div>
  <figure class="closing">
    <div class="rail" data-rig="end"><p class="visually-hidden">${esc(closing.alt)}</p></div>
    <figcaption>${esc(closing.caption)}</figcaption>
  </figure>
</section>`;
}

export function renderBody(): string {
  return `<a class="skip" href="#main">Skip to the content</a>
${bar()}
<main class="page" id="main" tabindex="-1">
  <canvas class="wall" data-wall aria-hidden="true" hidden></canvas>
  ${offerSign()}
  ${hero()}
  ${work()}
  ${pathSection()}
  ${projectsSection()}
  ${askSection()}
  ${contactSection()}
  <footer class="footer" data-band><p>© 2026 ${esc(person.name)}. ${esc(footer.colophon)} Updated <time datetime="${site.updated}">${esc(site.updatedLabel)}</time>.</p></footer>
</main>`;
}

export function render404(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found | ${esc(person.name)}</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/404.css">
</head>
<body>
<main>
  <h1>Page not found</h1>
  <p>The link may be old or the address may have changed.</p>
  <p><a href="/">Back to the portfolio</a></p>
</main>
</body>
</html>
`;
}
