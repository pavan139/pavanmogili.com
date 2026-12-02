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
    text: 'Follow the marble through an LLM app. At this first stop, the search quotes project READMEs directly in the browser.',
  },
  'rag-ask': {
    title: 'Look it up before answering',
    text: 'PlanDesk finds the NIST edition a question asks about before the model answers. A question about SP 800-63B Rev. 5 stops here: that revision is not in its sources.',
  },
  'rag-find': {
    title: 'Find relevant passages',
    text: 'Embeddings put passages with similar meanings close together. The search finds passages near the question and sends the best matches to the model.',
  },
  'rag-cite': {
    title: 'Check the quote',
    text: 'PlanDesk checks each quote, and each number in the answer, against the cited passage. If they do not match, it declines to answer.',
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
    text: 'If all four tokens pass, the large model adds one more. The output follows the same probability distribution as ordinary decoding.',
  },
  'cap-issue': {
    title: 'Grant limited tool access',
    text: 'Text the model reads can hide instructions. The app controls tool access by signing a token for one resource and one use.',
  },
  'cap-door': {
    title: 'One resource, one use',
    text: 'A tool accepts the token once for the resource it names. A copy presented at a different door is rejected.',
  },
  'agent-loop': {
    title: 'Choosing the next step',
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
    text: 'One family accounts for 332 of 1,151 archived leaderboard models (29%). Treating related models as independent can overstate certainty.',
  },
  mcp: {
    title: 'Finding an app’s tools',
    text: 'MCP gives the assistant a standard way to ask an app which tools it offers and request one of them.',
  },
  product: {
    title: 'The partner approves the plan',
    text: 'The assistant proposes a plan. Once the partner approves, it appears in Turtledove for both people.',
  },
  // (the last stop's title is the name, and its text begins with the role and ends with
  // what roles are sought: those are in src/content.ts. This is the sentence between.)
  end: {
    title: '',
    text: 'Builds and tests the software that lets language models use sources and tools reliably.',
  },
};
