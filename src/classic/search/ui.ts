import { highlight, search, type Answer } from './search';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderAnswer(a: Answer): string {
  if (!a.query.trim()) return '';
  if (a.refused) {
    return `<div class="answer-refusal"><p><strong>No matching passage in the project READMEs.</strong></p><p class="answer-summary">Searched ${a.searched} sentences across ${a.readmes} READMEs for “${esc(a.query)}”.</p></div>`;
  }
  const items = a.hits
    .map(
      (h) => `<div class="answer">
        <blockquote cite="${h.url}"><p>${highlight(h.text, h.terms)}</p></blockquote>
        <p class="answer-meta"><span class="answer-verified">Verbatim</span><a href="${h.url}">${esc(h.repo)} README, ${esc(h.section)}</a></p>
      </div>`,
    )
    .join('');
  return `<p class="answer-summary">${a.hits.length} matching quote${a.hits.length > 1 ? 's' : ''} across ${a.readmes} READMEs.</p>${items}`;
}

export function run(query: string): void {
  const out = document.querySelector<HTMLElement>('[data-ask-results]');
  if (out) out.innerHTML = renderAnswer(search(query));
}
