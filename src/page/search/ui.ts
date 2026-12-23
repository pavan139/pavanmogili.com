import { publish } from './live';
import { highlight, scoreWhileTyping, search, type Answer } from './search';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function renderAnswer(a: Answer): string {
  if (!a.query.trim()) return '';
  if (a.refused) {
    return `<div class="answer-refusal"><p><strong>The search found no passage that matches “${esc(a.query)}”.</strong></p></div>`;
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

/** the passages quoted on the page: they stay there until the next question is asked */
let quoted: number[] = [];

/** Answers a question on the page. */
export function run(query: string): void {
  const answer = search(query);
  const out = document.querySelector<HTMLElement>('[data-ask-results]');
  if (out) {
    out.innerHTML = renderAnswer(answer);
    // it starts below the tiles, which in most windows is out of sight
    out.querySelector('.answer, .answer-refusal')?.scrollIntoView({ block: 'nearest' });
  }
  quoted = answer.hits.map((h) => h.at);
  publish({ scores: query.trim() ? answer.scores : null, quoted, answered: true });
}

/** Follows someone typing. The answer waits until the question is asked; the tiles do not. */
export function follow(query: string): void {
  publish({ scores: query.trim() ? scoreWhileTyping(query) : null, quoted, answered: false });
}
