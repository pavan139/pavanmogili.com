/**
 * Every word, number and link on the site lives in this file.
 *
 * Edit text here and run `npm run build`. The build renders this file into the static HTML, so
 * search engines and visitors without JavaScript see everything. The 3D instruments read their
 * numbers and names from here too, or from the files the projects published.
 *
 * Rules the copy follows (keep them when editing; tests/lint checks most of them):
 *  - Every number keeps its denominator and the caveat that came with it.
 *  - Lab numbers come from deterministic fixtures and synthetic data. Say so.
 *  - One Fidelity job title: Senior Data Scientist. "Applied AI Engineer" is the headline.
 *  - No phone number, no home city.
 *  - Use Pavan's voice to describe his work and plain language to explain the systems.
 *    Recorded examples and example queries are quoted as they are.
 *  - American spelling.
 */

// ---------------------------------------------------------------------------------------
// One-line toggles
// ---------------------------------------------------------------------------------------

export const toggles = {
  /** Show the doctoral program on the career path. Off until Pavan decides. */
  showDoctorate: false,
  /** Show the portrait next to the contact links. */
  showPhoto: true,
};

// ---------------------------------------------------------------------------------------
// Site and person
// ---------------------------------------------------------------------------------------

export const site = {
  url: 'https://pavanmogili.com/',
  title: 'Pavan Reddy Mogili | Applied AI Engineer',
  description:
    'Pavan Reddy Mogili is a Senior Data Scientist at Fidelity Investments. He builds and tests LLM applications: retrieval, evaluation, and AI agents.',
  ogTitle: 'Pavan Reddy Mogili – Applied AI Engineer',
  ogDescription:
    'Projects by Pavan Reddy Mogili on retrieval, LLM evaluation, and AI agents, most with public code.',
  ogImage: 'https://pavanmogili.com/og.png',
  ogImageAlt:
    'Pavan Reddy Mogili, Applied AI Engineer. The name in solid letters beside a working model of a language model.',
  updated: '2026-12-23',
  updatedLabel: 'December 23, 2026',
  /** The browser's own bar: the wall by day and by night (--wall in page.css). */
  themeColor: { day: '#dfe1e3', night: '#1b1c1f' },
};

export const person = {
  name: 'Pavan Reddy Mogili',
  alternateName: 'Pavan Mogili',
  shortName: 'Pavan',
  role: 'Applied AI Engineer',
  jobTitle: 'Senior Data Scientist',
  employer: 'Fidelity Investments',
  /** The head of the one-page view: one short statement, and what it covers. */
  summary: 'I build and test applications that use language models.',
  lede: 'I work on retrieval, LLM evaluation, and what happens when an agent’s tool call fails.',
  openTo: 'I’m open to roles in applied AI, LLM platforms, and ML infrastructure.',
  email: 'pavanreddy139@gmail.com',
  links: {
    github: 'https://github.com/pavan139',
    linkedin: 'https://www.linkedin.com/in/pavan-reddy-mogili/',
  },
  /** Public GitHub avatar, copied into public/ at build time. */
  photo: 'pavan-reddy-mogili.jpg',
  photoAlt: 'Portrait of Pavan Reddy Mogili',
  knowsAbout: [
    'Large language models',
    'Retrieval-augmented generation',
    'LLM evaluation',
    'AI agents',
    'LLM inference',
    'Machine learning',
    'Python',
  ],
};

// ---------------------------------------------------------------------------------------
// The first screen's instrument: a small language model, running in the page (src/lm)
// ---------------------------------------------------------------------------------------

export const model = {
  alt: 'A language model built as a machine. Four layers of white keys show its attention, a column of drums shows the likeliest next tokens, and a rail carries the text it writes.',
  /** {params} and {terms} are filled in from the trained model and the list below */
  caption:
    'This language model has {params} weights and runs in the browser. It was trained on the {terms} definitions further down the page and writes them one token at a time.',
  heat: 'At temperature 0 it recites them. At higher settings it starts to make things up.',
  pause: 'Pause',
  resume: 'Resume',
  next: 'Next term',
  temperature: 'Temperature',
};

// ---------------------------------------------------------------------------------------
// The other instruments (src/wall/rigs). `alt` says what stands there, for anyone who cannot
// see it; `caption` says what its movement means. Each lab has its own line under `shows`.
// ---------------------------------------------------------------------------------------

export interface Instrument {
  alt: string;
  caption: string;
}

export const instruments = {
  plandesk: {
    alt: 'Six IRS publications on a rack. The cited pages stand out of their books, and a row of letter keys compares the quotation with the page.',
    caption: 'The rack replays one saved test case. It pulls the editions for the year in the question, raises the cited pages, and checks the quotation letter by letter.',
  },
  lineages: {
    alt: 'A tray holding 1,151 balls, one for each leaderboard entry, with 332 of them in red. A caliper under it opens from 1.4 to 2.0.',
    caption: 'Each ball is one leaderboard entry. The 332 red ones share a model family, the 632 white ones belong to 126 other families, and 187 dark ones have no family label. The caliper shows how much larger the standard errors come out once families are counted.',
  },
  turtledove: {
    alt: 'A phone next to a panel with 32 sockets. The panel stays locked until the approval switch on the phone is thrown.',
    caption: 'The panel has one socket for each of the 32 tools. None of them connects until a partner approves the assistant on their iPhone.',
  },
  request: {
    alt: 'A track that carries one request past the sources, the model, the tools, and the final check.',
    caption: 'One request passes the sources, the model, the tools, and the check before it becomes an answer.',
  },
  retrieval: {
    alt: 'Small spheres on steel stems, one for each passage, with rods joining a red question to the passages nearest to it.',
    caption: 'Each sphere is a passage from the project READMEs, placed by its embedding. The less similar it is to the question, the darker it goes, and rods join the question to the five nearest.',
  },
  inference: {
    alt: 'A press that checks four drafted word tiles at once and lets the accepted ones through to a tape.',
    caption: 'A small model drafts four tokens and the larger one checks them in a single pass. Accepted tokens move on, and the first rejected one is replaced.',
  },
  agents: {
    alt: 'Two pin tumbler locks, cut open, and a key with a red bow. The key opens the lock it was cut for, a fixed number of times.',
    caption: 'The key is a signed token for one resource and a fixed number of uses. A replayed request and a different resource both leave the bolt shut.',
  },
  evaluation: {
    alt: 'Test cases passing under a comparator, with a gate that drops when a planted fault is found.',
    caption: 'Each tile is a test case with a known answer. One in four carries a planted fault, and the gate drops when the comparator finds it.',
  },
  product: {
    alt: 'An assistant with one plug, three apps with the same socket, and an approval switch between them.',
    caption: 'One standard plug fits every app. The connection carries no requests until a person closes the switch.',
  },
  passages: {
    alt: 'A wall of 675 tiles, one for each passage in the project READMEs. Matching passages stand out in red.',
    caption: 'Each tile is one of the 675 passages the search reads. Tiles rise with their match, and the ones it quotes turn red.',
  },
} satisfies Record<string, Instrument>;

/** The rail under the contact section. It is only there when the page is drawn in 3D. */
export const closing: Instrument = {
  alt: 'The first sentence of this page on a rail, cut into the tokens its language model reads. An end token stops against a buffer.',
  caption: 'A language model writes an end token when its text is complete.',
};

// ---------------------------------------------------------------------------------------
// What a visitor learns: the term an engineer would use, and one or two sentences anyone can
// follow. Keep each plain line free of jargon the line does not explain. The language model on
// the first screen is trained on these lines: after changing one, run scripts/site_lm/train.py.
// ---------------------------------------------------------------------------------------

export interface Concept {
  id: string;
  part: string;
  term: string;
  plain: string;
}

export const conceptsIntro = {
  title: 'How LLM applications work',
  text: 'Short explanations of retrieval, inference, tool use, and evaluation. Each instrument runs the idea next to it.',
};

export const concepts: Concept[] = [
  {
    id: 'start',
    part: 'The request',
    term: 'LLM system',
    plain: 'The language model generates a response. The surrounding application finds sources, handles tool requests, and checks the result.',
  },
  {
    id: 'rag-ask',
    part: 'Retrieval',
    term: 'RAG (retrieval-augmented generation)',
    plain: 'The application finds relevant passages and gives them to the model to use when it answers.',
  },
  {
    id: 'rag-find',
    part: 'Retrieval',
    term: 'Embeddings, vector search, context window',
    plain: 'An embedding represents a passage as a vector. Search compares it with the vector for the question. The context window limits how much text the model can read at once.',
  },
  {
    id: 'rag-cite',
    part: 'Retrieval',
    term: 'Grounding and citations',
    plain: 'A citation lets a reader check a claim against its source. When there is too little evidence, the application can decline to answer.',
  },
  {
    id: 'time-then',
    part: 'Retrieval',
    term: 'Temporal retrieval',
    plain: 'The answer can depend on when something happened. Temporal retrieval looks for sources that apply to the date in the question.',
  },
  {
    id: 'time-now',
    part: 'Retrieval',
    term: 'Bitemporal records',
    plain: 'Records track when a fact applied and when it became known. Keeping corrections alongside older records makes it possible to look up what was known on a past date.',
  },
  {
    id: 'batch-wait',
    part: 'Inference',
    term: 'Model serving',
    plain: 'When many people share a model, the serving system queues and schedules their requests.',
  },
  {
    id: 'batch-go',
    part: 'Inference',
    term: 'Batching',
    plain: 'The serving system can group requests that arrive close together into one call to the model.',
  },
  {
    id: 'model',
    part: 'Inference',
    term: 'LLM (large language model)',
    plain: 'A language model generates text one token at a time. It sees private data and tool results only when the application passes them in.',
  },
  {
    id: 'spec-draft',
    part: 'Inference',
    term: 'Tokens and speculative decoding',
    plain: 'A smaller model drafts several pieces of text, called tokens, for the larger model to check in a single pass.',
  },
  {
    id: 'spec-verify',
    part: 'Inference',
    term: 'Draft and verify',
    plain: 'The larger model checks a group of drafted tokens together. Generating those tokens directly would take one pass per token.',
  },
  {
    id: 'spec-bonus',
    part: 'Inference',
    term: 'Exact sampling',
    plain: 'The method preserves the larger model’s distribution over possible outputs while reducing how many passes it needs.',
  },
  {
    id: 'cap-issue',
    part: 'Agents and tools',
    term: 'Tool calling and prompt injection',
    plain: 'A model can request tools such as search or email. The application checks each request’s permissions because text the model reads can contain misleading instructions.',
  },
  {
    id: 'cap-door',
    part: 'Agents and tools',
    term: 'Capability tokens (least privilege)',
    plain: 'In this demo, a signed token lets an agent use one resource a limited number of times. The tool rejects a replayed request and any request for a different resource.',
  },
  {
    id: 'agent-loop',
    part: 'Agents and tools',
    term: 'Agents, chains and LangChain',
    plain: 'A chain follows a fixed sequence. An agent lets the model choose the next step until it finishes or reaches a limit. LangChain can be used to build both.',
  },
  {
    id: 'crash-commit',
    part: 'Agents and tools',
    term: 'Side effects and partial failure',
    plain: 'An application can crash after a transfer goes through but before it records the confirmation. It needs a way to recover without repeating the transfer.',
  },
  {
    id: 'crash-retry',
    part: 'Agents and tools',
    term: 'Idempotency (safe retries)',
    plain: 'With an idempotent operation, a retry has the same effect as the first request. A receiver can make retries safe by keeping a record of the requests it has already applied.',
  },
  {
    id: 'eval-plant',
    part: 'Evaluation',
    term: 'Evals and fault injection',
    plain: 'An evaluation checks how an AI system behaves. Deliberately introducing a known fault tests whether the evaluation catches it.',
  },
  {
    id: 'eval-gate',
    part: 'Evaluation',
    term: 'Release gate',
    plain: 'A release gate runs checks on a proposed change and blocks it if the results fall short of the criteria.',
  },
  {
    id: 'lineage',
    part: 'Evaluation',
    term: 'Benchmark statistics',
    plain: 'Many leaderboard entries share a base model. Treating those entries as independent can make a benchmark result look more certain than it is.',
  },
  {
    id: 'mcp',
    part: 'Product',
    term: 'MCP (Model Context Protocol)',
    plain: 'Model Context Protocol gives an AI assistant a standard way to find the tools an application offers and to call them.',
  },
  {
    id: 'product',
    part: 'Product',
    term: 'Human in the loop',
    plain: 'A person approves an assistant’s access before it can change anything in the app.',
  },
];

// ---------------------------------------------------------------------------------------
// The layers of the system, which group the labs
// ---------------------------------------------------------------------------------------

export type LayerId = 'retrieval' | 'guardrails' | 'runtime' | 'serving' | 'data' | 'evals';

export interface Layer {
  id: LayerId;
  name: string;
  /** what the layer is for */
  job: string;
}

export const layers: Layer[] = [
  { id: 'retrieval', name: 'Retrieval', job: 'Finds the sources the model reads.' },
  { id: 'guardrails', name: 'Guardrails', job: 'Checks tool permissions and verifies quotations.' },
  { id: 'runtime', name: 'Runtime', job: 'Recovers after a crash without repeating work.' },
  { id: 'serving', name: 'Serving', job: 'Queues requests and sends them to the model in batches.' },
  { id: 'data', name: 'Data', job: 'Tracks when events happened and when the system learned about them.' },
  { id: 'evals', name: 'Evals', job: 'Tests whether changes break expected behavior.' },
];

// ---------------------------------------------------------------------------------------
// Failures, each handled by one layer (listed with that layer's labs)
// ---------------------------------------------------------------------------------------

export interface Failure {
  name: string;
  layer: LayerId;
  /** what the layer does with it */
  caught: string;
}

export const failures: Failure[] = [
  {
    name: 'Prompt injection',
    layer: 'guardrails',
    caught: 'Text the agent reads tells it to write to private notes. The tool denies the write because the agent has no permission for those notes.',
  },
  {
    name: 'Fabricated quote',
    layer: 'guardrails',
    caught: 'PlanDesk checks each quotation against the cited passage and declines to answer if none match.',
  },
  {
    name: 'Stale fact',
    layer: 'retrieval',
    caught: 'For a question about February 15, the lookup uses the record as it was known that day. A later correction stays in the history.',
  },
  {
    name: 'Out-of-scope question',
    layer: 'retrieval',
    caught: 'PlanDesk declines a question about 2030 because the 2024 and 2025 publications do not give that year’s limit.',
  },
  {
    name: 'Lost acknowledgment',
    layer: 'runtime',
    caught: 'The receiver matches the retried message to the credit it already recorded and skips the duplicate.',
  },
  {
    name: 'Traffic spike',
    layer: 'serving',
    caught: 'The gateway accounts for deadlines and gives clients a fair turn as it groups requests into batches. In the saved run, 128 requests took 16 backend calls.',
  },
  {
    name: 'Network partition',
    layer: 'serving',
    caught: 'A write that only reaches a minority of nodes never becomes a committed entry.',
  },
  {
    name: 'Future data leak',
    layer: 'data',
    caught:
      'The feature store leaves out a purchase that was recorded after the decision it would feed. Its cutoff accounts for when the event happened, when it was observed, and which import contained it.',
  },
  {
    name: 'Bad release',
    layer: 'evals',
    caught: 'The release check exits with status 1. A failed or missing case blocks the release.',
  },
  {
    name: 'Related leaderboard models',
    layer: 'evals',
    caught:
      'Grouping related models by family made the standard errors of item-rest correlations 1.4 to 2.0 times as large as treating each model as independent.',
  },
];

// ---------------------------------------------------------------------------------------
// Selected work
// ---------------------------------------------------------------------------------------

export const plandesk = {
  name: 'PlanDesk',
  kind: 'RAG and LLM evaluation',
  href: 'https://github.com/pavan139/plandesk',
  summary:
    'I built PlanDesk to answer questions about U.S. retirement-plan rules. It looks up archived IRS publications for the year in the question and checks each quote against the original text.',
  points: [
    'PlanDesk searches the relevant editions of IRS Publications 590-A, 590-B, and 560. It ranks the passages by combining BM25 keyword search and embeddings with reciprocal rank fusion.',
    'PlanDesk checks each quotation word for word against the cited passage. It declines to answer if none match.',
    'The evaluation uses 42 questions written by hand during development, with no held-out test set. Code scores the answers using fixed rules.',
  ],
  result:
    'With GPT-5.4-mini, PlanDesk answered 34 of the 35 answerable questions correctly and declined all 7 questions the publications don’t cover.',
  contrast:
    'A simpler RAG setup without the year filter or the quote check scored the same on this set. Without any IRS sources, the same model answered 33 of 35 correctly, but it also answered 3 of the 7 out-of-scope questions with no source to check.',
  replayReport: 'https://github.com/pavan139/plandesk/blob/1316d1e4b936b04c82bc70407dcd105d485e5973/evals/REPORT.md',
  replayRuns: 'https://github.com/pavan139/plandesk/tree/1316d1e4b936b04c82bc70407dcd105d485e5973/evals/results',
};

export const lineages = {
  name: 'Count Lineages, Not Checkpoints',
  kind: 'Research on LLM benchmarks',
  href: 'https://github.com/pavan139/count-lineages',
  paper: 'https://github.com/pavan139/count-lineages/blob/main/rewrite/main.pdf',
  notebook: 'https://colab.research.google.com/github/pavan139/count-lineages/blob/main/notebooks/figure2-coverage.ipynb',
  release: 'https://github.com/pavan139/count-lineages/releases/tag/modelkin-v0.1.0',
  summary:
    'Many entries on an LLM leaderboard share a base model. I studied how that changes estimates of question difficulty and built modelkin to account for model families.',
  panelCaption: 'In that archive, 332 of the 1,151 entries (29%) came from one model family.',
  findings: [
    'In a simulation based on an archive of 1,151 Open LLM Leaderboard entries, 95% confidence intervals for question difficulty contained the true value only 28 to 37% of the time when every model was treated as independent.',
    'Accounting for model families made the standard errors of item-rest correlations 1.4 to 2.0 times as large as treating each model as independent.',
    'Accounting for model families did not improve the ranking of flawed benchmark questions compared with the usual screening method.',
  ],
  status: 'The research draft, code, and data are public. The draft has not been peer reviewed.',
};

export const turtledove = {
  name: 'Turtledove',
  kind: 'iOS app in development',
  href: 'https://turtledove-for-two.vercel.app/',
  hrefLabel: 'Visit Turtledove',
  summary: 'I’m building an iOS app for couples to make plans, track habits, organize trips, and keep a shared journal.',
  points: [
    'The iOS app supports widgets, Siri, App Intents, and on-device Apple Intelligence.',
    'Supabase Postgres uses row-level security to control access to shared data.',
    'A Model Context Protocol (MCP) server gives AI assistants 32 tools. Each assistant connects through OAuth, and a partner approves that connection on their iPhone.',
  ],
  status: 'Turtledove is in a closed TestFlight beta, with a private codebase.',
};

// ---------------------------------------------------------------------------------------
// The labs, grouped by layer (and one group on the model itself)
// ---------------------------------------------------------------------------------------

export interface Lab {
  repo: string;
  what: string;
  /** what the lab's instrument shows, as a caption */
  shows: string;
  /** A verified result, with its caveat. Empty when there is no number worth quoting. */
  result?: string;
}

export interface LabGroup {
  layer: LayerId | 'model';
  title: string;
  note: string;
  labs: Lab[];
}

export const labsIntro = {
  title: 'Labs',
  text: 'I built these smaller projects to work through one problem at a time, such as a search that returns outdated facts or a tool action that runs twice. A few are about infrastructure, including data pipelines, Raft, and a SQL engine. They use synthetic data and fixed scenarios, and each number comes from the test described with it.',
};

export const labGroups: LabGroup[] = [
  {
    layer: 'retrieval',
    title: 'Retrieval',
    note: 'Finds the sources the model reads.',
    labs: [
      {
        repo: 'temporal-rag',
        shows: 'The same question is asked twice, as known in February and as known in March. The correction lies on top of the record it corrects.',
        what: 'It searches facts by when they applied and when they were recorded, cites the matching records, and can decline to return a result.',
        result: 'It found the exact sources in 19 of 19 tests on synthetic facts. Keyword search that favored recent results found 11 of 19.',
      },
      {
        repo: 'hard-negative-retrieval',
        shows: 'The 96 documents lie in 8 clusters. Each probe opens one more cluster to the search.',
        what: 'It trains embeddings against plausible but irrelevant matches, then compares a MaxSim-based index with exhaustive search.',
        result:
          'On a 96-document test corpus, recall@5 against exhaustive search rose from 0.74 with one probe to 1.00 with eight probes, which search every cluster. Exhaustive search itself ranked the right document first for 74 of 128 queries.',
      },
    ],
  },
  {
    layer: 'guardrails',
    title: 'Guardrails',
    note: 'Checks what an agent is allowed to do.',
    labs: [
      {
        repo: 'capability-guard',
        shows: 'The key was cut for one note and one write. Turning it again, or in another lock, moves nothing.',
        what: 'It uses HMAC-signed tokens to limit what an agent’s tool calls can do. Permissions can be narrowed or revoked, and tokens have quotas and replay protection.',
        result: 'It passed all 17 of its adversarial tests.',
      },
    ],
  },
  {
    layer: 'runtime',
    title: 'Runtime',
    note: 'Handles failures partway through an operation.',
    labs: [
      {
        repo: 'resilient-agent-runtime',
        shows: 'A credit is sent, its receipt is lost, and it is sent again. The inbox matches the retry and the balance stays at 7.',
        what: 'It uses a transactional outbox and inbox to recover after a crash, and it checks message contents before ignoring a retry.',
        result: 'It passed 12 of 12 defined failure cases, including one where the process exits right after the receiver commits.',
      },
      {
        repo: 'agent-arena',
        shows: 'The route is replanned around a new wall. D* Lite repairs the part that changed, and breadth-first search starts over. The counters add up the cells each one expands on this map.',
        what: 'It tests planning agents that use typed tools and update a route with D* Lite, with repeated breadth-first search as the reference.',
        result: 'Across 156 map snapshots, D* Lite expanded 5,108 cells and breadth-first search expanded 13,193. D* Lite inspected more edges, 102,522 against 52,268.',
      },
    ],
  },
  {
    layer: 'serving',
    title: 'Serving',
    note: 'Manages traffic on its way to the model.',
    labs: [
      {
        repo: 'servegate',
        shows: 'Requests wait in their own lanes. The gateway takes a fair share from each and sends eight at a time.',
        what: 'A model gateway that batches requests by deadline, gives tenants a fair turn, and supports cancellation and circuit breaking.',
        result: 'In the saved run, batching cut backend calls from 128 to 16.',
      },
      {
        repo: 'quorum-lab',
        shows: 'A split leaves a leader with one follower of four. Its entry reaches both but is never committed.',
        what: 'It tests Raft during network splits and restarts and checks the committed entries for consistency.',
      },
      {
        repo: 'model-ledger',
        shows: 'Two jobs try to promote a model from the same revision. One wins, and the other has to read again.',
        what: 'A model registry that tracks each artifact by its contents, records lineage, and supports compare-and-swap promotions and rollback.',
      },
    ],
  },
  {
    layer: 'data',
    title: 'Data',
    note: 'Keeps training and serving data consistent over time.',
    labs: [
      {
        repo: 'chronofeature',
        shows: 'A purchase made at 10 was seen at 15. A decision at 12 leaves it out, and a decision at 20 can use it.',
        what: 'A point-in-time feature store that uses only data available at the training cutoff.',
      },
      {
        repo: 'incremental-lakehouse',
        shows: 'New rows are staged first. Rows that break the schema are set aside, and the rest are published in one move.',
        what: 'It captures database changes, sets aside records that break the schema, and publishes updates atomically.',
      },
      {
        repo: 'eventflow',
        shows: 'A window sums the events that happened inside it. A late event takes back the first total and posts the corrected one.',
        what: 'It processes events by when they happened, handles late corrections, and skips duplicates during replay.',
      },
      {
        repo: 'query-forge',
        shows: 'The same join runs twice, first by comparing every pair and then through a hash table.',
        what: 'A small SQL engine with a join optimizer, checked against SQLite.',
      },
    ],
  },
  {
    layer: 'evals',
    title: 'Evals',
    note: 'Checks agent behavior before a release.',
    labs: [
      {
        repo: 'agent-regression',
        shows: 'Faults are planted one type at a time, and the check has to stop all 128 before a release goes out. The even rows are a layout, not the count of each type.',
        what: 'A release check for agents that scores their answers and tool traces against independently generated expected results.',
        result: 'It caught 128 of 128 injected faults across 8 fault types in a deterministic arithmetic agent that makes no model calls.',
      },
      {
        repo: 'drift-sentinel',
        shows: 'Incoming data shifts away from its reference. An alert opens after the shift lasts and closes once it is gone.',
        what: 'It tracks drift as new data arrives, handles delayed labels, and manages alerts as conditions change.',
      },
      {
        repo: 'tool-calling-lab',
        shows: 'Each proposed tool call is run, and the result decides whether it is kept as a chosen or a rejected example.',
        what: 'It scores tool calls by running them, then uses the results to prepare data for LoRA supervised fine-tuning and direct preference optimization (DPO).',
      },
    ],
  },
  {
    layer: 'model',
    title: 'Model behavior',
    note: 'How the model samples, what it is allowed to output, and which model answers.',
    labs: [
      {
        repo: 'speculative-decoding',
        shows: 'A draft token is accepted with probability min(1, p/q). A rejected one is drawn again from what is left.',
        what: 'It checks that draft-and-verify sampling preserves the target distribution by listing every possible outcome.',
        result: 'In one CPU test with tiny untrained models, it was about 1.9 times as fast as ordinary cached decoding. Timing varies by machine.',
      },
      {
        repo: 'constrained-generation',
        shows: 'The grammar and the board decide which tokens may come next. The others are locked down.',
        what: 'It restricts which tokens can come next based on a grammar and the current state, and it checks syntax and meaning separately.',
      },
      {
        repo: 'model-router',
        shows: 'Each question goes to the small or the large model, and the cost comes out of a budget of 180 units.',
        what: 'It learns when to choose a cheaper or stronger model under a budget and calibrates that choice on held-out data.',
        result: 'On 36 test cases with simulated responses and costs, at a budget of 180 units it solved 25 (24 to 27 across five arrival orders), and always using the large model solved 23. At a budget of 40 it solved 5 to 8, and always using the small model solved 8 to 12.',
      },
      {
        repo: 'pixel-to-program',
        shows: 'A program is read back one instruction at a time and redraws the 32 by 32 image.',
        what: 'An encoder-decoder reads an image and writes a program to recreate it. Running the program shows how well it matched.',
      },
    ],
  },
];

// ---------------------------------------------------------------------------------------
// Ask my work
// ---------------------------------------------------------------------------------------

export const ask = {
  title: 'Search the project READMEs',
  text: 'Find matching excerpts in the project READMEs. Search runs in the browser and links each result to its source.',
  placeholder: 'Project or topic',
  label: 'Search the project READMEs',
  examples: ['How does PlanDesk refuse?', 'Does a dead letter prove nothing happened?', 'Is recall 1.00 a win?', 'What does a minority leader do?'],
};

// ---------------------------------------------------------------------------------------
// Path (oldest first)
// ---------------------------------------------------------------------------------------

export interface PathStep {
  years: string;
  start: string;
  org: string;
  what?: string;
}

export const path: PathStep[] = [
  { years: '2019 to 2021', start: '2019', org: 'Cognizant', what: 'Software Engineer, working on software and data engineering projects' },
  {
    years: '2021 to 2023',
    start: '2021',
    org: 'Northeastern University',
    what: 'M.S. in Data Science, and graduate teaching assistant for courses in AI, machine learning, and deep learning',
  },
  { years: '2022', start: '2022', org: 'Affinia Therapeutics', what: 'Machine Learning Intern, working with biomedical text' },
  { years: '2023 to present', start: '2023', org: 'Fidelity Investments', what: 'Senior Data Scientist' },
];

/** Only rendered when toggles.showDoctorate is true. */
export const doctorate: PathStep = {
  years: '2026 to now',
  start: '2026',
  org: 'University of the Cumberlands',
  what: 'Doctoral program',
};

// ---------------------------------------------------------------------------------------
// Contact and footer
// ---------------------------------------------------------------------------------------

export const contact = {
  title: 'Contact',
  text: 'Email is the easiest way to reach me.',
  emailCta: 'Email',
  linkedinCta: 'LinkedIn',
  githubCta: 'GitHub',
};

export const footer = {
  colophon: 'The portfolio runs in the browser without tracking or cookies.',
};
