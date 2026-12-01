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
    text: 'The marble is one request to the system around a language model. The search below runs in the browser, with no model and no server.',
  },
  'rag-ask': {
    title: 'Look it up before answering',
    text: 'A search finds the relevant pages first, and the model answers from them instead of from memory. A question outside the indexed years (gray) is refused before retrieval.',
  },
  'rag-find': {
    title: 'Find the pages',
    text: 'Each page is stored as a point, and pages with similar meaning sit close together. The search returns the points nearest the question. Only the top pages fit in the context window.',
  },
  'rag-cite': {
    title: 'Cite a source or refuse',
    text: 'Each quote in the answer is checked word for word against the passage it cites. When no quote verifies, the answer is replaced by a refusal.',
  },
  'time-then': {
    title: 'Facts change over time',
    text: 'The correct answer can depend on the date of the question, so each fact is stored with the dates it applies to. Asked on February 15 who owned Atlas, the record gives Ben.',
  },
  'time-now': {
    title: 'Same question, asked later',
    text: 'In March a correction is recorded: the owner was Cora. It is stored beside the old record, so the answer as known on February 15 can still be retrieved.',
  },
  'batch-wait': {
    title: 'Requests arrive one at a time',
    text: 'A model is shared by many users at once. A gateway in front of it holds each request briefly while others arrive. Here the request takes the eighth place in the queue.',
  },
  'batch-go': {
    title: 'Eight requests, one call',
    text: 'The gateway sends all eight requests to the model as one batch: one model call in place of eight.',
  },
  model: {
    title: 'The model',
    text: 'A language model predicts the next word, repeatedly. On its own it has no access to private data and cannot take actions. The rest of the table is the system around it.',
  },
  'spec-draft': {
    title: 'Draft the next tokens',
    text: 'Text is produced in small pieces called tokens, and each one normally costs a pass of the large model. A small, fast model drafts the next four tokens in advance.',
  },
  'spec-verify': {
    title: 'Verify in order',
    text: 'The large model checks all four drafted tokens in a single pass. It keeps those it accepts and replaces the first one it rejects. Here three are kept and the fourth is replaced.',
  },
  'spec-bonus': {
    title: 'Same output, fewer passes',
    text: 'When all four drafted tokens are kept, the large model adds one more. The output follows its distribution exactly; only the passes are fewer.',
  },
  'cap-issue': {
    title: 'Issue a capability',
    text: 'A model acts by requesting tools. Text it reads can hide instructions (prompt injection), so permission is decided outside the model: an issuer signs a capability for one resource and one use.',
  },
  'cap-door': {
    title: 'One resource, one use',
    text: 'The capability opens only the door it was issued for, one time, and is then spent. A copy presented at a different door (gray) is rejected.',
  },
  'agent-loop': {
    title: 'An agent is a loop',
    text: 'A chain runs a fixed sequence of steps. An agent lets the model choose each next step, in a loop, until the task is done. Frameworks such as LangChain provide the parts for either.',
  },
  'crash-commit': {
    title: 'A tool call that moves money',
    text: 'Some actions cannot be undone, such as moving money. The sender posts a credit and the receiver commits it. The sender then crashes before recording the acknowledgment.',
  },
  'crash-retry': {
    title: 'Retry without a duplicate',
    text: 'After restarting, the sender resends the message. The receiver recognizes it as already applied, so the ledger still holds one entry.',
  },
  'eval-plant': {
    title: 'Inject known faults',
    text: 'Evals are tests of AI behavior. To test a release gate itself, 128 faults of eight types are injected into a deterministic fixture agent. The bar counts the faults the gate catches.',
  },
  'eval-gate': {
    title: 'All injected faults caught',
    text: 'A change reaches users only if it passes the release gate. Here the gate catches all 128 injected faults.',
  },
  lineage: {
    title: 'Count lineages, not checkpoints',
    text: 'Many leaderboard models share a base model. Of 1,151 archived models, 332 (29%) belong to one family, so counting each as independent overstates certainty.',
  },
  mcp: {
    title: 'How a model reaches an app',
    text: 'A standard protocol between assistants and apps. The assistant’s client asks the app’s MCP server which tools it offers, receives the list and calls one. The model has no direct access to the app.',
  },
  product: {
    title: 'A person approves',
    text: 'An assistant has called a tool to add a plan. No change is made until the partner approves; the plan then appears for both.',
  },
  // (the last stop's title is the name, and its text begins with the role and ends with
  // what roles are sought: those are in src/content.ts. This is the sentence between.)
  end: {
    title: '',
    text: 'Builds the system around the model: retrieval, serving, permissions, crash recovery and evals.',
  },
};
