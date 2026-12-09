import { highlight, search, type Answer } from './search';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderAnswer(a: Answer): string {
  if (!a.query.trim()) return '';
  if (a.refused) {
    return `<div class="answer-refusal"><p><strong>No passage in the project READMEs matches “${esc(a.query)}”.</strong></p></div>`;
  }
  const items = a.hits
    .map(
      (h) => `<div class="answer">
        <blockquote cite="${h.url}"><p>${highlight(h.text, h.terms)}</p></blockquote>
        <p class="answer-meta">Quoted from <a href="${h.url}">${esc(h.repo)} README, ${esc(h.section)}</a></p>
      </div>`,
    )
    .join('');
  // (how many READMEs the quotes come from, not how many were searched)
  const from = new Set(a.hits.map((h) => h.repo)).size;
  return `<p class="answer-summary">${a.hits.length} matching passage${a.hits.length > 1 ? 's' : ''} from ${from} README${from > 1 ? 's' : ''}.</p>${items}`;
}

export function run(query: string): void {
  const out = document.querySelector<HTMLElement>('[data-ask-results]');
  if (out) out.innerHTML = renderAnswer(search(query));
}
