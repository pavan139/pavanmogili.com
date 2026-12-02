/**
 * Build-time renderer for the static HTML: the <head> metadata, the page shell (bar, world
 * layer, intro card) and the one-page portfolio, all from src/content.ts. Runs inside the
 * Vite config, never in the browser. The one-page portfolio is the default homepage.
 */
import {
  ask,
  contact,
  doctorate,
  failures,
  footer,
  labGroups,
  labsIntro,
  layers,
  lineages,
  path,
  person,
  plandesk,
  proof,
  pitch,
  plate,
  concepts,
  conceptsIntro,
  site,
  toggles,
  turtledove,
  type Failure,
  type LabGroup,
} from '../content';
import plandeskCases from './plandesk-replay.json';
import plandeskRecorded from '../../public/plandesk/recorded-evals.json';

export const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const gh = (repo: string) => `https://github.com/pavan139/${repo}`;
const mailto = `mailto:${person.email}`;

function emailLink(label: string, className?: string): string {
  const classAttr = className ? ` class="${esc(className)}"` : '';
  // Keep the public contact links usable when Cloudflare's email decoder cannot run.
  return `<!--email_off--><a${classAttr} href="${esc(mailto)}">${esc(label)}</a><!--/email_off-->`;
}

// ---------------------------------------------------------------------------------------
// <head> metadata (the head itself is owned by PERF; this is only the content part)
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
  <meta property="og:image:type" content="image/png">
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
// Shell: the bar, the world layer and the intro card
// ---------------------------------------------------------------------------------------

function bar(): string {
  return `<header class="bar">
  <a class="bar-name" href="#main" data-view-link="classic">${esc(person.name)}</a>
  <nav class="bar-tools" aria-label="Contact and views">
    ${emailLink('Email', 'bar-link when-world')}
    <a class="bar-link bar-wide when-world" href="${person.links.github}" rel="me noopener" target="_blank">GitHub</a>
    <a class="bar-link bar-wide when-world" href="${person.links.linkedin}" rel="me noopener" target="_blank">LinkedIn</a>
    <button class="bar-button" type="button" data-view-toggle hidden>
      <span class="when-world">${esc(pitch.pageView)}</span><span class="when-classic">Tabletop view</span>
    </button>
  </nav>
</header>`;
}

function world(): string {
  // The canvas and the world's own overlays (labels, cards) are created at runtime.
  return `<div class="world-layer" id="world" data-world aria-hidden="true"></div>`;
}

// The first screen of the tabletop view. Its words are type on the page: the name, one line
// on the work, three results with their denominators, and one button. The picture has the
// part of the page the words leave free (see UI.insets in src/run/ui.ts).
function intro(): string {
  return `<section class="intro" id="intro" aria-label="Introduction" data-intro>
  <div class="intro-copy">
    <div class="intro-top">
      <p class="intro-kicker">${esc(person.role)}</p>
      <!-- [html-validate-disable-next prefer-native-element: Each mutually exclusive view needs a level-one heading.] -->
      <div class="intro-name" id="intro-name" role="heading" aria-level="1">${esc(person.name)}</div>
      <p class="intro-lede">${esc(pitch.line)}</p>
    </div>
    <div class="intro-foot">
      <div class="intro-actions">
        <button class="btn btn-primary intro-enter" type="button" data-enter disabled><span data-enter-label>Loading</span></button>
        <progress class="intro-progress" max="100" value="0" aria-label="Loading the tabletop" data-progress></progress>
      </div>
      <ul class="intro-proof" aria-label="Recorded results">
${pitch.proof.map((p) => `        <li><strong>${esc(p.figure)}</strong><span>${esc(p.short)}</span></li>`).join('\n')}
      </ul>
      <p class="intro-now">${esc(pitch.now)} <span class="intro-open">${esc(person.openTo)}</span></p>
    </div>
  </div>
</section>`;
}

// ---------------------------------------------------------------------------------------
// Classic view
// ---------------------------------------------------------------------------------------

function classicHero(): string {
  const receipts = proof
    .map(
      (p) => `<li><span class="figure">${esc(p.figure)}</span> <span>${esc(p.text)} <a href="${p.href}">${esc(p.linkText)}</a></span></li>`,
    )
    .join('');
  return `<section class="c-hero" aria-labelledby="c-name">
    <div>
      <h1 class="c-name" id="c-name">${esc(person.name)}</h1>
      <p class="c-role"><strong>${esc(person.role)}</strong><span class="c-current">${esc(person.jobTitle)} at ${esc(person.employer)}</span></p>
      <p class="c-thesis">${esc(person.summary)}</p>
      <p class="c-lede">${esc(person.lede)}</p>
      <div class="c-hero-links">
        <ul class="c-actions" aria-label="Featured work">
          <li><a class="btn btn-primary" href="#work">Selected work</a></li>
          <li><a class="btn" href="#plandesk-demo">PlanDesk example</a></li>
        </ul>
        <ul class="c-profile-links" aria-label="Contact and profiles">
          <li>${emailLink(contact.emailCta)}</li>
          <li><a href="${person.links.linkedin}" rel="me">LinkedIn</a></li>
          <li><a href="${person.links.github}" rel="me">GitHub</a></li>
        </ul>
      </div>
      <p class="c-open">${esc(person.openTo)}</p>
    </div>
    <aside class="c-hero-evidence" aria-labelledby="hero-results-title">
      <h2 id="hero-results-title">Project results</h2>
      <ul class="c-proof">${receipts}</ul>
    </aside>
  </section>`;
}

function plandeskReplay(): string {
  const cases = plandeskCases.map((item, index) => {
    const open = index === 0 ? ' open' : '';
    const responses = item.responses.map((response) => {
      const citations = response.citations.map((citation) => `
        <figure class="ex-quote">
          <blockquote><p><mark>${esc(citation.quote)}</mark></p></blockquote>
          <figcaption><a href="${esc(citation.href)}">${esc(citation.source)}</a></figcaption>
        </figure>`).join('');
      return `<div class="exchange">
        <p><span class="who">${esc(response.system)}</span> <strong>${esc(response.outcome)}</strong></p>
        <p>${esc(response.answer)}</p>${citations}
      </div>`;
    }).join('');
    return `<details class="replay-case" name="plandesk-cases" id="plandesk-${esc(item.id)}"${open}>
      <summary>${esc(item.name)}</summary>
      <p class="ex-q">${esc(item.question)}</p>
      <div class="replay-comparison">${responses}</div>
    </details>`;
  }).join('');
  return `<section class="replay" id="plandesk-demo" aria-labelledby="plandesk-demo-title">
    <h4 id="plandesk-demo-title">PlanDesk test examples</h4>
    <p class="muted">Saved answers from the recorded runs: PlanDesk with GPT-5.4-mini next to a baseline on the same question, with their scores and links to the cited pages of the NIST PDFs.</p>
    ${cases}
    <p class="replay-sources"><a href="./plandesk/">Compare all ${plandeskRecorded.cases.length} cases</a> · <a href="${plandesk.replayReport}">Full evaluation report</a> · <a href="${plandesk.replayRuns}">Recorded run files</a></p>
  </section>`;
}

function work(): string {
  const results = plandesk.results.map((r) => `<li><span class="figure">${esc(r.figure)}</span> ${esc(r.text)}</li>`).join('');
  const points = plandesk.points.map((s) => `<li>${esc(s)}</li>`).join('');
  const findings = lineages.findings.map((f) => `<li>${esc(f)}</li>`).join('');
  const td = turtledove.points.map((p) => `<li>${esc(p)}</li>`).join('');
  return `<section class="c-section" id="work" aria-labelledby="work-title">
  <h2 class="c-title" id="work-title">Selected work</h2>
  <article class="c-work" aria-labelledby="plandesk-title">
    <h3 id="plandesk-title"><a href="${plandesk.href}">${esc(plandesk.name)}</a> <span class="kind">${esc(plandesk.kind)}</span></h3>
    <p>${esc(plandesk.summary)}</p>
    <ul class="c-results">${results}</ul>
    <p class="muted">${esc(plandesk.contrast)}</p>
    <ul class="c-points">${points}</ul>
    ${plandeskReplay()}
  </article>
  <article class="c-work" aria-labelledby="lineages-title">
    <h3 id="lineages-title"><a href="${lineages.href}">${esc(lineages.name)}</a> <span class="kind">${esc(lineages.kind)}</span></h3>
    <p>${esc(lineages.summary)}</p>
    <ul class="c-points">${findings}</ul>
    <p class="muted">${esc(lineages.panelCaption)}</p>
    <p class="muted">${esc(lineages.status)} <a href="${lineages.paper}">Read the paper (PDF)</a></p>
    <p><a href="${lineages.notebook}">Reproduce Figure 2 in Colab</a> · <a href="${lineages.release}">modelkin release</a></p>
  </article>
  <article class="c-work" aria-labelledby="turtledove-title">
    <h3 id="turtledove-title"><a href="${turtledove.href}">${esc(turtledove.name)}</a> <span class="kind">${esc(turtledove.kind)}</span></h3>
    <p>${esc(turtledove.summary)}</p>
    <ul class="c-points">${td}</ul>
    <p class="muted">${esc(turtledove.status)} <a href="${turtledove.href}">${esc(turtledove.hrefLabel)}</a></p>
  </article>
</section>`;
}

function handles(f: Failure): string {
  return `<li><strong>${esc(f.name)}.</strong> ${esc(f.caught)} <a href="${f.repo}">${esc(f.repoLabel)}</a>${esc(f.receipt.slice(f.receipt.indexOf(':')))}</li>`;
}

function labGroup(g: LabGroup): string {
  const layer = layers.find((l) => l.id === g.layer);
  const catches = failures.filter((f) => f.layer === g.layer);
  const labs = g.labs
    .map(
      (l) => `<li><a class="lab" href="${gh(l.repo)}">${esc(l.repo)}</a>. ${esc(l.what)}${
        l.result ? ` <span class="result">${esc(l.result)}</span>` : ''
      }</li>`,
    )
    .join('');
  return `<section class="c-layer" id="layer-${g.layer}" aria-labelledby="layer-${g.layer}-title">
    <h3 id="layer-${g.layer}-title">${esc(g.title)} <span class="kind">${esc(layer ? layer.job : g.note)}</span></h3>
    ${catches.length ? `<ul class="c-handles">${catches.map(handles).join('')}</ul>` : ''}
    <ul class="c-labs">${labs}</ul>
  </section>`;
}

function conceptsSection(): string {
  const parts = [...new Set(concepts.map((c) => c.part))];
  const groups = parts
    .map(
      (part) => `    <div class="c-concepts-part">
      <h3 class="c-concepts-name">${esc(part)}</h3>
      <dl class="c-concepts-list">
${concepts
  .filter((c) => c.part === part)
  .map((c) => `        <div><dt>${esc(c.term)}</dt><dd>${esc(c.plain)}</dd></div>`)
  .join('\n')}
      </dl>
    </div>`,
    )
    .join('\n');
  return `<section class="c-section" id="concepts" aria-labelledby="concepts-title">
  <h2 class="c-title" id="concepts-title">${esc(conceptsIntro.title)}</h2>
  <p class="c-intro">${esc(conceptsIntro.text)}</p>
  <div class="c-concepts">
${groups}
  </div>
</section>`;
}

function labsSection(): string {
  return `<section class="c-section" id="labs" aria-labelledby="labs-title">
  <h2 class="c-title" id="labs-title">${esc(labsIntro.title)}</h2>
  <p class="c-intro">${esc(labsIntro.text)}</p>
  ${labGroups.map(labGroup).join('')}
</section>`;
}

function askSection(): string {
  const examples = ask.examples.map((q) => `<li><button class="chip" type="button" data-ask="${esc(q)}">${esc(q)}</button></li>`).join('');
  return `<section class="c-section" id="ask" aria-labelledby="ask-title">
  <h2 class="c-title" id="ask-title">${esc(ask.title)}</h2>
  <p class="c-intro">${esc(ask.text)}</p>
  <form class="ask-form" role="search" data-ask-form action="#ask">
    <label class="visually-hidden" for="ask-input">${esc(ask.label)}</label>
    <input class="ask-input" id="ask-input" name="q" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(ask.placeholder)}" disabled>
    <button class="btn" type="submit" disabled>Search</button>
  </form>
  <ul class="ask-examples" aria-label="Example questions">${examples}</ul>
  <div class="ask-results" data-ask-results aria-live="polite"></div>
  <noscript><p class="muted">Turn on JavaScript to search the project READMEs.</p></noscript>
</section>`;
}

function pathSection(): string {
  const steps = [...path, ...(toggles.showDoctorate ? [doctorate] : [])]
    .sort((a, b) => Number(a.start) - Number(b.start))
    .map((s) => `<li><span class="years">${esc(s.years)}</span> <span class="org">${esc(s.org)}</span>${s.what ? ` <span class="what">${esc(s.what)}</span>` : ''}</li>`)
    .join('');
  return `<section class="c-section" id="path" aria-labelledby="path-title">
  <h2 class="c-title" id="path-title">Experience</h2>
  <p class="c-intro">${esc(person.focus)} I use ${esc(person.language)} for AI work.</p>
  <ol class="c-path">${steps}<li><span class="years">Now</span> <span class="org">${esc(turtledove.name)}</span> <span class="what">${esc(person.building)}</span></li></ol>
</section>`;
}

function contactSection(): string {
  const photo = toggles.showPhoto
    ? `<picture class="c-photo"><source srcset="./${person.photo.replace(/\.jpg$/, '.webp')}" type="image/webp"><img src="./${person.photo}" width="320" height="320" alt="${esc(person.photoAlt)}" loading="lazy" decoding="async"></picture>`
    : '';
  return `<section class="c-section c-contact" id="contact" aria-labelledby="contact-title">
  ${photo}
  <div>
    <h2 class="c-title" id="contact-title">${esc(contact.title)}</h2>
    <p>${esc(contact.text)} ${esc(person.openTo)}</p>
    <p class="c-email">${emailLink(person.email)}</p>
    <ul class="c-actions">
      <li>${emailLink(contact.emailCta, 'btn btn-primary')}</li>
      <li><a class="btn" href="${person.links.linkedin}" rel="me">${esc(contact.linkedinCta)}</a></li>
      <li><a class="btn" href="${person.links.github}" rel="me">${esc(contact.githubCta)}</a></li>
    </ul>
  </div>
</section>`;
}

function classic(): string {
  return `<main class="classic" id="main" tabindex="-1">
  ${classicHero()}
  <nav class="c-nav" aria-label="Sections"><ul><li><a href="#work">Work</a></li><li><a href="#concepts">Concepts</a></li><li><a href="#labs">Labs</a></li><li><a href="#ask">Search</a></li><li><a href="#path">Experience</a></li><li><a href="#contact">Contact</a></li></ul></nav>
  ${work()}
  <figure class="c-plate">
    <img src="./plate.webp" srcset="./plate-800.webp 800w, ./plate.webp 1600w" sizes="(min-width: 64rem) 60rem, 100vw" width="1600" height="747" alt="${esc(plate.alt)}" loading="lazy" decoding="async">
    <figcaption>${esc(plate.caption)} <button class="c-plate-open" type="button" data-view-link="world" hidden>${esc(plate.open)}</button></figcaption>
  </figure>
  ${conceptsSection()}
  ${labsSection()}
  ${askSection()}
  ${pathSection()}
  ${contactSection()}
  <footer class="c-footer"><p>© 2026 ${esc(person.name)}. ${esc(footer.colophon)} Updated <time datetime="${site.updated}">${esc(site.updatedLabel)}</time>.</p></footer>
</main>`;
}

export function renderBody(): string {
  return `<a class="skip" href="#main" data-view-link="classic">Skip to the one-page view</a>
${bar()}
${world()}
${intro()}
${classic()}
<div class="visually-hidden" data-live aria-live="polite"></div>`;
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
  <p class="code">404</p>
  <h1>Page not found</h1>
  <p>The link may be old or the address may have changed.</p>
  <p><a href="/">Back to the portfolio</a></p>
</main>
</body>
</html>
`;
}
