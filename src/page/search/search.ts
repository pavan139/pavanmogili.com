/**
 * The search on the page: BM25 over sentences from the project READMEs. No model and no server.
 * It only returns sentences that stand word for word in a README, checks that before it shows
 * them, and says so when nothing scores high enough.
 */
import corpus from '../../generated/corpus.json';

export interface Passage {
  repo: string;
  section: string;
  anchor: string;
  text: string;
}

export interface Hit extends Passage {
  /** its place in the corpus */
  at: number;
  score: number;
  terms: string[];
  verified: boolean;
  url: string;
}

export interface Answer {
  query: string;
  hits: Hit[];
  refused: boolean;
  /** how well each passage matches, in the order of the corpus: 0 for not at all */
  scores: Float32Array;
}

const STOP = new Set(
  'a an and are as at be but by can do does did for from had has have how i if in into is it its me my of on or so that the their them then there these they this to was we were what when where which who why will with you your about after again all also am any because been before being both each few further here just more most no nor not now only other our out over own same should some such than too under until up very would could pavan pavans his he work works'.split(
    ' ',
  ),
);

/** Folds word forms together so "refuses", "refused" and "refusal" meet. */
const FOLD: Record<string, string> = {
  refus: 'refus',
  refusal: 'refus',
  abstain: 'abstain',
  abstention: 'abstain',
  abstains: 'abstain',
  duplicat: 'duplic',
  duplicate: 'duplic',
  dedup: 'duplic',
  deduplication: 'duplic',
  retriev: 'retriev',
  retrieval: 'retriev',
  evaluat: 'eval',
  evaluation: 'eval',
  evals: 'eval',
  crash: 'crash',
  crashes: 'crash',
  batching: 'batch',
  batched: 'batch',
  microbatching: 'batch',
};

/** Words a visitor might use that the READMEs say differently. */
const EXPAND: Record<string, string[]> = {
  rag: ['retriev'],
  hallucinat: ['quot', 'verifi', 'refus'],
  injection: ['scope', 'instruction', 'capabil'],
  prompt: ['instruction', 'text'],
  partition: ['minority', 'leader', 'heal'],
  raft: ['leader', 'commit', 'partition'],
  exact: ['verbatim'],
  quote: ['verbatim', 'citation'],
  citation: ['quot', 'cite'],
  speed: ['timing', 'latency'],
  fast: ['timing', 'latency'],
  win: ['correct', 'exhaust'],
  crash: ['exit', 'restart', 'recover'],
  retry: ['redeliver', 'duplic'],
  stale: ['knowledge', 'correction', 'time'],
  leak: ['future', 'observ'],
  drift: ['shift', 'alert'],
  family: ['lineage', 'famili'],
  benchmark: ['leaderboard', 'item'],
};

function stem(w: string): string {
  if (FOLD[w]) return FOLD[w];
  let s = w;
  if (s.length > 5) s = s.replace(/(ations?|ingly|edly|ments?|ings?|ness)$/, '');
  if (s.length > 4) s = s.replace(/(ies)$/, 'y').replace(/(es|ed|ly|s)$/, '');
  return FOLD[s] ?? s;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9.%/@-]+/)
    .flatMap((t) => (/^[0-9.%/]+$/.test(t) ? [t.replace(/\.$/, '')] : t.split(/[.@/-]+/)))
    .filter((t) => t && !STOP.has(t) && (t.length > 1 || /\d/.test(t)))
    .map(stem);
}

export const passages = (corpus as { passages: Passage[] }).passages;
const docs = (corpus as { docs: Record<string, { title: string; text: string }> }).docs;

// index
const docTokens = passages.map((p) => tokenize(`${p.text} ${p.text}`).concat(tokenize(`${p.repo} ${p.section}`)));
const df = new Map<string, number>();
for (const toks of docTokens) for (const t of new Set(toks)) df.set(t, (df.get(t) ?? 0) + 1);
const N = passages.length;
const avgLen = docTokens.reduce((a, t) => a + t.length, 0) / N;
/** what a word is worth that `n` of the passages contain */
const rarity = (n: number) => Math.log(1 + (N - n + 0.5) / (n + 0.5));
const idf = (t: string) => rarity(df.get(t) ?? 0);
const k1 = 1.2;
const b = 0.75;
/** BM25: what a word worth `w` adds to a passage of `length` words that contains it `f` times. */
const bm25 = (w: number, f: number, length: number) => w * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * length) / avgLen)));

export function search(query: string, limit = 3): Answer {
  const q = tokenize(query);
  const weights = new Map<string, number>();
  for (const t of q) weights.set(t, Math.max(weights.get(t) ?? 0, 1));
  for (const t of q) for (const [k, extra] of Object.entries(EXPAND)) if (t.startsWith(k)) for (const e of extra) if (!weights.has(e)) weights.set(e, 0.45);

  const scores = new Float32Array(N);
  const scored: { i: number; score: number; terms: string[]; core: number }[] = [];
  docTokens.forEach((toks, i) => {
    const tf = new Map<string, number>();
    for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    let core = 0;
    const terms: string[] = [];
    for (const [t, w] of weights) {
      // allow prefix matches for longer words ("verif" finds "verified")
      let f = tf.get(t) ?? 0;
      if (!f && t.length >= 5) for (const [k, v] of tf) if (k.startsWith(t) || t.startsWith(k)) f += k.length >= 5 ? v : 0;
      if (!f) continue;
      score += bm25(idf(t), f, toks.length) * w;
      if (w === 1) core += idf(t);
      terms.push(t);
    }
    scores[i] = score;
    if (score > 0) scored.push({ i, score, terms, core });
  });
  scored.sort((a, b2) => b2.score - a.score);

  // a sentence that shares too little with the question is no answer, however often it says the
  // little it shares
  const asked = [...weights].filter(([, w]) => w === 1).reduce((a, [t]) => a + idf(t), 0);
  const fit = scored.filter((s) => s.core >= asked * 0.34);
  const best = fit[0];
  const refused = !best || best.score < 3.2;

  const hits: Hit[] = [];
  const perRepo = new Map<string, number>();
  if (!refused) {
    for (const s of fit) {
      if (s.score < best.score * 0.42) break;
      const p = passages[s.i];
      if ((perRepo.get(p.repo) ?? 0) >= 2) continue;
      perRepo.set(p.repo, (perRepo.get(p.repo) ?? 0) + 1);
      const verified = docs[p.repo]?.text.includes(p.text) ?? false;
      if (!verified) continue;
      hits.push({
        ...p,
        at: s.i,
        score: s.score,
        terms: s.terms,
        verified,
        url: `https://github.com/pavan139/${p.repo}${p.anchor ? `#${p.anchor}` : ''}`,
      });
      if (hits.length >= limit) break;
    }
  }
  return { query, hits, refused: refused || !hits.length, scores };
}

/**
 * How well each passage matches a question that is still being typed. Its last word may not be
 * finished, so it stands for every word that begins this way, and the scores change with each
 * letter. This is for the tiles under the field: answers come from `search` alone.
 */
export function scoreWhileTyping(query: string): Float32Array {
  const { scores } = search(query);
  const start = /[a-z0-9]+$/.exec(query.toLowerCase())?.[0];
  if (!start) return scores;
  const before = search(query.slice(0, -start.length)).scores;
  // (indexed words have lost their endings: "refused" is there as "refus")
  const begins = (t: string) => t.startsWith(start) || (t.length >= 5 && start.startsWith(t));
  const found = docTokens.map((toks) => toks.filter(begins).length);
  const worth = rarity(found.filter(Boolean).length);
  return scores.map((s, i) => Math.max(s, before[i] + bm25(worth, found[i], docTokens[i].length)));
}

/** Wraps the words that matched in <mark>. Input is escaped first. */
export function highlight(text: string, terms: string[]): string {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return escaped.replace(/[A-Za-z0-9][A-Za-z0-9.%-]*/g, (word) => {
    const w = stem(word.toLowerCase().replace(/[.%-]+$/, ''));
    const hit = terms.some((t) => w === t || (t.length >= 5 && (w.startsWith(t) || t.startsWith(w)) && w.length >= 5));
    return hit ? `<mark>${word}</mark>` : word;
  });
}
