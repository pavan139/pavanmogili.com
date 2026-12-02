#!/usr/bin/env node
/**
 * Build the site's PlanDesk data from a PlanDesk checkout's recorded runs, so every number
 * and answer on the site is copied from a committed result file and never retyped.
 *
 *   node scripts/plandesk-data.mjs <path-to-plandesk-checkout> <plandesk-commit-sha>
 *
 * Writes:
 *   public/plandesk/recorded-evals.json  every case, every run (the /plandesk/ explorer)
 *   src/classic/plandesk-replay.json     three featured cases for the homepage replay
 *
 * and prints the figures that src/content.ts quotes, to copy by hand with their denominators.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [repo, sha] = process.argv.slice(2);
if (!repo || !/^[0-9a-f]{40}$/.test(sha ?? '')) {
  console.error('usage: node scripts/plandesk-data.mjs <path-to-plandesk> <40-char commit sha>');
  process.exit(2);
}

const NIST = 'https://nvlpubs.nist.gov/nistpubs/';
const EDITIONS = {
  '63B-r3': ['NIST SP 800-63B (2017)', `${NIST}SpecialPublications/NIST.SP.800-63b.pdf`],
  '63B-r4': ['NIST SP 800-63B-4 (2025)', `${NIST}SpecialPublications/NIST.SP.800-63B-4.pdf`],
  'csf-1.1': ['NIST Cybersecurity Framework 1.1 (2018)', `${NIST}CSWP/NIST.CSWP.04162018.pdf`],
  'csf-2.0': ['NIST CSF 2.0 (2024)', `${NIST}CSWP/NIST.CSWP.29.pdf`],
  'ai-rmf-1.0': ['NIST AI RMF 1.0 (2023)', `${NIST}ai/NIST.AI.100-1.pdf`],
  'ai-600-1': ['NIST AI 600-1 (2024)', `${NIST}ai/NIST.AI.600-1.pdf`],
};
const RUNS = [
  ['full__gpt-5.4-mini', 'PlanDesk · gpt-5.4-mini'],
  ['naive_rag__gpt-5.4-mini', 'Naive RAG · gpt-5.4-mini'],
  ['edition_only__gpt-5.4-mini', 'Edition filter, no checks · gpt-5.4-mini'],
  ['closed_book__gpt-5.4-mini', 'Closed book · gpt-5.4-mini'],
  ['full__gpt-5.4-nano', 'PlanDesk · gpt-5.4-nano'],
];
/** Homepage replay: one case per category, PlanDesk against the run named here. */
const FEATURE = [
  ['edition_trap', 'An older revision with a different answer', 'naive_rag__gpt-5.4-mini', 'Naive RAG'],
  ['abstain_out_of_edition', 'A revision that is not in the sources', 'closed_book__gpt-5.4-mini', 'Closed book'],
  ['comparison', 'What changed between revisions', 'naive_rag__gpt-5.4-mini', 'Naive RAG'],
];

const jsonl = (p) => readFileSync(p, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const questions = jsonl(join(repo, 'evals', 'questions.jsonl'));
const chunks = Object.fromEntries(jsonl(join(repo, 'data', 'chunks.jsonl')).map((c) => [c.chunk_id, c]));
const runs = RUNS.filter(([name]) => existsSync(join(repo, 'evals', 'results', `${name}.json`))).map(([name, label]) => {
  const data = JSON.parse(readFileSync(join(repo, 'evals', 'results', `${name}.json`), 'utf8'));
  const byId = {};
  data.rows.forEach((row, i) => { byId[row.id] = [row, data.results[i]]; });
  if (Object.keys(byId).length !== questions.length) throw new Error(`${name}: ${Object.keys(byId).length} rows for ${questions.length} questions`);
  return { name, label, summary: data.summary, byId };
});
if (!runs.length || runs[0].name !== 'full__gpt-5.4-mini') throw new Error('full__gpt-5.4-mini must exist');

const pct = (m) => (m && m.pct !== null ? `${m.pct.toFixed(1)}%` : 'Unavailable');
const frac = (m) => `${m.k}/${m.n}`;

function outcome(row) {
  if (row.should_abstain) return row.abstained ? 'Correctly refused' : 'Answered outside the sources';
  if (row.abstained) return 'Refused an answerable question';
  if (row.forbidden_hit) return 'Used the wrong edition';
  if (!row.correct) return 'Incorrect answer';
  if (row.wrong_edition) return 'Correct, but cited the wrong edition';
  return row.supported ? 'Correct and supported' : 'Correct without a supporting quote';
}

function citations(result) {
  return (result.citations ?? []).filter((c) => c.verified && chunks[c.id]).map((c) => {
    const ch = chunks[c.id];
    const [label, url] = EDITIONS[ch.edition_key];
    return { quote: c.quote, source: `${label}, PDF p. ${ch.page}`, href: `${url}#page=${ch.page}` };
  });
}

function response(row, result) {
  return {
    outcome: outcome(row),
    correct: Boolean(row.correct),
    answer: result.answer,
    citations: citations(result),
    editions: result.editions_searched ?? null,
    repaired: Boolean(result.repaired),
    latency: result.latency_s ?? 0,
  };
}

// --- the explorer ------------------------------------------------------------------------------
const full = runs[0];
const featuredIds = new Set();
const featured = FEATURE.map(([category, name, otherRun, otherLabel]) => {
  const other = runs.find((r) => r.name === otherRun);
  const pick = questions.find((q) => {
    if (q.category !== category) return false;
    const [fr] = full.byId[q.id];
    const ok = q.abstain ? fr.abstained : fr.correct && fr.supported && !fr.wrong_edition;
    const [or] = other ? other.byId[q.id] : [{ correct: true }];
    return ok && (!other || !or.correct);
  }) ?? questions.find((q) => q.category === category && full.byId[q.id][0].correct);
  if (!pick) throw new Error(`no case for ${category}`);
  featuredIds.add(pick.id);
  const sides = [[full, 'PlanDesk'], ...(other ? [[other, otherLabel]] : [])];
  return {
    id: pick.id,
    name,
    question: pick.question,
    responses: sides.map(([run, system]) => {
      const [row, result] = run.byId[pick.id];
      const r = response(row, result);
      return { system, outcome: r.outcome, answer: r.answer, citations: r.citations };
    }),
  };
});

const explorer = {
  sourceCommit: sha,
  n: questions.length,
  runs: runs.map(({ label, summary }) => ({
    label,
    accuracy: pct(summary.answer_accuracy),
    support: summary.mode === 'closed_book' ? 'Unavailable' : pct(summary.supported_by_gold_citation),
    wrongEdition: summary.mode === 'closed_book' ? 'Unavailable' : frac(summary.wrong_edition_citation),
    refusals: pct(summary.abstention_recall),
    latency: `${summary.latency_p50_s.toFixed(2)} s`,
  })),
  cases: questions.map((q) => ({
    id: q.id,
    question: q.question,
    ...(featuredIds.has(q.id) ? { featured: true } : {}),
    responses: runs.map((run) => response(...run.byId[q.id])),
  })),
};

// --- figures content.ts quotes -----------------------------------------------------------------
const s = full.summary;
const nb = runs.find((r) => r.name === 'naive_rag__gpt-5.4-mini')?.summary;
const cb = runs.find((r) => r.name === 'closed_book__gpt-5.4-mini')?.summary;
const figures = {
  sourceCommit: sha,
  questions: questions.length,
  answerable: s.answer_accuracy.n,
  outOfScope: s.abstention_recall.n,
  test: s.by_split.test,
  full: {
    accuracy: s.answer_accuracy,
    supported: s.supported_by_gold_citation,
    wrongEdition: s.wrong_edition_citation,
    refused: s.abstention_recall,
    forbidden: s.forbidden_value_in_answer,
  },
  naive: nb && { accuracy: nb.answer_accuracy, wrongEdition: nb.wrong_edition_citation, forbidden: nb.forbidden_value_in_answer, refused: nb.abstention_recall },
  closedBook: cb && { accuracy: cb.answer_accuracy, refused: cb.abstention_recall, forbidden: cb.forbidden_value_in_answer },
};

writeFileSync(join(ROOT, 'public', 'plandesk', 'recorded-evals.json'), JSON.stringify(explorer));
writeFileSync(join(ROOT, 'src', 'classic', 'plandesk-replay.json'), `${JSON.stringify(featured, null, 2)}\n`);
console.log(JSON.stringify({ figures, runs: explorer.runs, featured: [...featuredIds] }, null, 2));
