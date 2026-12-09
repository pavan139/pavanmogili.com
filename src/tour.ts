/**
 * The words of the tour, one entry per stop: a title, and one short paragraph on what the
 * part does and what the model on the table shows. Where each stop is, and how it is framed,
 * is in src/run/beats.ts; its term and its figures are in src/content.ts. Figures here repeat
 * those; keep them in step.
 *
 * Each paragraph has to fit on a phone beside its picture, with nothing cut off: about 190
 * characters, about 150 where the stop also shows a project, and less on the first stop,
 * which has the search box. tests/e2e/fit.test.mjs measures it.
 *
 * The rules of src/content.ts apply: every number keeps its denominator and caveat, and the
 * voice is plain and impersonal. This file has no imports, so the copy lint can read it.
 */
export const stops: Record<string, { title: string; text: string }> = {
  start: {
    title: 'One request, start to finish',
    text: 'A marble stands for one request as it moves through an LLM app. Here, search quotes project READMEs in the browser.',
  },
  'rag-ask': {
    title: 'Look it up before answering',
    text: 'PlanDesk finds relevant IRS passages before the model answers. A question about 2030 stops here because that year falls outside the source material.',
  },
  'rag-find': {
    title: 'Find relevant passages',
    text: 'Embeddings put passages with similar meanings close together. The search finds passages near the question and sends the best matches to the model.',
  },
  'rag-cite': {
    title: 'Check the quote',
    text: 'PlanDesk checks each quote against the cited passage. If none matches, it declines to answer.',
  },
  'time-then': {
    title: 'What was known then',
    text: 'The records track when a fact applies and when it was recorded. On February 15, the best available record said Ben owned Atlas.',
  },
  'time-now': {
    title: 'Same question, asked later',
    text: 'A March correction says Cora owned Atlas. Keeping both records lets the search recover what was known on February 15.',
  },
  'batch-wait': {
    title: 'Queue requests for a batch',
    text: 'A gateway briefly holds requests arriving at a shared model so it can send them together. This request is eighth in the queue.',
  },
  'batch-go': {
    title: 'Eight requests, one call',
    text: 'The gateway sends the eight queued requests to the model in a single call.',
  },
  model: {
    title: 'The model',
    text: 'A language model generates text one token at a time. The app supplies any documents or tool results the model needs.',
  },
  'spec-draft': {
    title: 'Draft the next tokens',
    text: 'A large model usually needs one pass per token. Here, a smaller model drafts the next four tokens for the large model to check.',
  },
  'spec-verify': {
    title: 'Check the draft',
    text: 'The large model checks the draft in one pass. It accepts the first three tokens here and replaces the fourth.',
  },
  'spec-bonus': {
    title: 'Same distribution, fewer passes',
    text: 'If all four tokens pass, the large model adds a fifth. The output has the same distribution as ordinary decoding.',
  },
  'cap-issue': {
    title: 'Grant limited tool access',
    text: 'Text the model reads can hide instructions. The app limits tool access by signing a token that names one resource and how often it can be used.',
  },
  'cap-door': {
    title: 'Only the named resource',
    text: 'The tool accepts the token only for the resource it names. It rejects a replayed request and a copy shown at another door.',
  },
  'agent-loop': {
    title: 'The agent picks the next step',
    text: 'A chain follows a fixed sequence. An agent lets the model use each tool result to choose what to do next.',
  },
  'crash-commit': {
    title: 'Credit posted, sender crashes',
    text: 'The receiver records the credit in the ledger. The sender crashes before it can save the acknowledgment.',
  },
  'crash-retry': {
    title: 'Retry without a duplicate',
    text: 'The sender restarts and retries the same message. The receiver recognizes it and leaves the ledger with one entry.',
  },
  'eval-plant': {
    title: 'Test the release checks',
    text: 'Agent Regression introduces 128 faults across eight categories in a deterministic test agent. The bar shows how many the checks catch.',
  },
  'eval-gate': {
    title: 'Block a failing release',
    text: 'The release check catches all 128 injected faults in this test agent. A candidate that fails the check stays out of production.',
  },
  lineage: {
    title: 'Account for model families',
    text: 'One family accounts for 332 of 1,151 leaderboard entries (29%). Treating related models as independent can overstate certainty.',
  },
  mcp: {
    title: 'The assistant finds the tools',
    text: 'MCP gives the assistant a standard way to ask an app which tools it offers and to call one of them.',
  },
  product: {
    title: 'A partner approves the assistant',
    text: 'A partner approves the assistant’s connection on their iPhone. Any plan it adds then appears for both people.',
  },
  // (the last stop's title is the name, and its text begins with the role and ends with
  // what roles are sought: those are in src/content.ts. This is the sentence between.)
  end: {
    title: '',
    text: 'Builds and tests the software that connects language models to sources and tools.',
  },
};
