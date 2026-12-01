const controls = document.querySelector('#comparison');
const status = document.querySelector('#status');
const responses = document.querySelector('#responses');
const template = document.querySelector('#response');

function renderResponse(run, response) {
  const article = template.content.cloneNode(true);
  article.querySelector('h3').textContent = run.label;
  const outcome = article.querySelector('.outcome');
  outcome.textContent = response.outcome;
  if (!response.correct) outcome.dataset.result = 'miss';
  article.querySelector('.answer').textContent = response.answer;

  for (const citation of response.citations) {
    const figure = document.createElement('figure');
    const quote = document.createElement('blockquote');
    quote.textContent = citation.quote;
    const caption = document.createElement('figcaption');
    const source = document.createElement('a');
    source.href = citation.href;
    source.textContent = citation.source;
    caption.append('Verified IRS quote from ', source);
    figure.append(quote, caption);
    article.querySelector('.citations').append(figure);
  }

  const year = response.year === null ? 'No year filter' : `IRS edition filter: ${response.year}`;
  article.querySelector('.metadata').textContent = `${year}. Recorded response time: ${response.latency.toFixed(2)} s.`;
  return article;
}

async function start() {
  status.textContent = 'Loading recorded runs…';
  const response = await fetch('./recorded-evals.json');
  if (!response.ok) throw new Error('Could not load recorded runs');
  const { cases, runs } = await response.json();
  const question = controls.querySelector('[name="question"]');
  const first = controls.querySelector('[name="first"]');
  const second = controls.querySelector('[name="second"]');
  question.append(...cases.map(({ question, id }) => new Option(question, id)));
  for (const select of [first, second]) {
    select.append(...runs.map(({ label }, index) => new Option(label, `${index}`)));
  }
  second.selectedIndex = 1;
  question.value = 'ira-limit-2025-50plus';

  function render() {
    const item = cases[question.selectedIndex];
    document.querySelector('#case-title').textContent = item.question;
    responses.replaceChildren(...[first.selectedIndex, second.selectedIndex].map(index => (
      renderResponse(runs[index], item.responses[index])
    )));
  }

  const table = document.querySelector('#benchmark tbody');
  for (const run of runs) {
    const row = table.insertRow();
    for (const text of [run.label, run.accuracy, run.support, run.refusals, run.latency]) {
      row.insertCell().textContent = text;
    }
  }

  controls.addEventListener('change', render);
  render();
  controls.hidden = false;
  document.querySelector('#case').hidden = false;
  document.querySelector('#benchmark').hidden = false;
  status.textContent = '';
}

start().catch(() => {
  status.textContent = 'The saved runs couldn’t load. The evaluation report above has the full results.';
});
