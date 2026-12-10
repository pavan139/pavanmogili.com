/**
 * Every word, number and link on the site lives in this file, except the text of the tour's
 * stops, which is in src/tour.ts (it is only needed once the tabletop is open, so it is kept
 * out of what every visitor downloads first).
 *
 * Edit text here and run `npm run build`. The build renders this file into the static
 * HTML (so crawlers and no-JS visitors see everything), and the tabletop's placards and
 * cards read the same values at runtime.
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
    'Pavan Reddy Mogili, Applied AI Engineer. A tabletop drawing of an LLM system.',
  updated: '2026-12-09',
  updatedLabel: 'December 9, 2026',
  themeColor: '#f3f3f3',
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
// The first screen. It is read in a few seconds by someone deciding whether to keep reading,
// so it says who, what the work is, and where he works now, before anything about the table.
// ---------------------------------------------------------------------------------------

export const pitch = {
  line: 'I build and test the parts of an LLM app around the model: search, answer checks, and limits on tool use.',
  now: 'Senior Data Scientist at Fidelity Investments. M.S. in Data Science, Northeastern University.',
  enter: 'Start the tour',
  pageView: 'One page',
};

/** The tabletop illustration and optional tour on the one-page view. */
export const plate = {
  alt: 'A tabletop model of an LLM system, with a track that runs past retrieval, inference, tool permissions, and evaluation.',
  caption: 'The tabletop follows one question through an LLM system, from finding sources to checking the answer.',
  open: 'Open the 3D tour',
};

// ---------------------------------------------------------------------------------------
// What a visitor learns. One concept per stop of the tour: the term an engineer would use,
// and one sentence anyone can follow. The tour shows them at their stops (by id), and the
// one-page view lists them all. Keep each plain line free of jargon the line does not explain.
// ---------------------------------------------------------------------------------------

export interface Concept {
  /** the stop that teaches it (src/run/beats.ts) */
  id: string;
  part: string;
  term: string;
  plain: string;
}

export const conceptsIntro = {
  title: 'How LLM applications work',
  text: 'Short explanations of retrieval, inference, tool use, and evaluation, in the order they appear in the tour.',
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
        what: 'It searches facts by when they applied and when they were recorded, cites the matching records, and can decline to return a result.',
        result: 'It found the exact sources in 19 of 19 tests on synthetic facts. Keyword search that favored recent results found 11 of 19.',
      },
      {
        repo: 'hard-negative-retrieval',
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
        what: 'It uses a transactional outbox and inbox to recover after a crash, and it checks message contents before ignoring a retry.',
        result: 'It passed 12 of 12 defined failure cases, including one where the process exits right after the receiver commits.',
      },
      {
        repo: 'agent-arena',
        what: 'It tests planning agents that use typed tools and update a route with D* Lite, with repeated breadth-first search as the reference.',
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
        what: 'A model gateway that batches requests by deadline, gives tenants a fair turn, and supports cancellation and circuit breaking.',
        result: 'In the saved run, batching cut backend calls from 128 to 16.',
      },
      {
        repo: 'quorum-lab',
        what: 'It tests Raft during network splits and restarts and checks the committed entries for consistency.',
      },
      {
        repo: 'model-ledger',
        what: 'A model registry that tracks each artifact by its contents, records lineage, and supports compare-and-swap promotions and rollback.',
      },
    ],
  },
  {
    layer: 'data',
    title: 'Data',
    note: 'Keeps training and serving data consistent over time.',
    labs: [
      { repo: 'chronofeature', what: 'A point-in-time feature store that uses only data available at the training cutoff.' },
      { repo: 'incremental-lakehouse', what: 'It captures database changes, sets aside records that break the schema, and publishes updates atomically.' },
      { repo: 'eventflow', what: 'It processes events by when they happened, handles late corrections, and skips duplicates during replay.' },
      { repo: 'query-forge', what: 'A small SQL engine with a join optimizer, checked against SQLite.' },
    ],
  },
  {
    layer: 'evals',
    title: 'Evals',
    note: 'Checks agent behavior before a release.',
    labs: [
      {
        repo: 'agent-regression',
        what: 'A release check for agents that scores their answers and tool traces against independently generated expected results.',
        result: 'It caught 128 of 128 injected faults across 8 fault types in a deterministic arithmetic agent that makes no model calls.',
      },
      { repo: 'drift-sentinel', what: 'It tracks drift as new data arrives, handles delayed labels, and manages alerts as conditions change.' },
      {
        repo: 'tool-calling-lab',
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
        what: 'It checks that draft-and-verify sampling preserves the target distribution by listing every possible outcome.',
        result: 'In one CPU test with tiny untrained models, it was about 1.9 times as fast as ordinary cached decoding. Timing varies by machine.',
      },
      {
        repo: 'constrained-generation',
        what: 'It restricts which tokens can come next based on a grammar and the current state, and it checks syntax and meaning separately.',
      },
      {
        repo: 'model-router',
        what: 'It learns when to choose a cheaper or stronger model under a budget and calibrates that choice on held-out data.',
        result: 'On 36 test cases with simulated responses and costs, at a budget of 180 units it solved 25 (24 to 27 across five arrival orders), and always using the large model solved 23. At a budget of 40 it solved 5 to 8, and always using the small model solved 8 to 12.',
      },
      {
        repo: 'pixel-to-program',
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
  /** (the tour, on a phone) three of those questions, each under a label short enough for one row */
  tries: [
    { label: 'Refusals', q: 'How does PlanDesk refuse?' },
    { label: 'Dead letters', q: 'Does a dead letter prove nothing happened?' },
    { label: 'Minority leader', q: 'What does a minority leader do?' },
  ],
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

// ---------------------------------------------------------------------------------------
// The tabletop: one card per project, shown at the stop that models it. The id is the
// repository name. Same truth rules as everything above.
// ---------------------------------------------------------------------------------------

export interface Exhibit {
  id: string;
  name: string;
  line: string;
  figure: string;
  figureText: string;
  /** the figure with its denominator, short enough for one line on a phone */
  short: string;
  caveat: string;
  links: { label: string; href: string }[];
}

const repo = (name: string) => ({ label: 'View code', href: `https://github.com/pavan139/${name}` });

export const exhibits: Exhibit[] = [
  {
    id: 'plandesk',
    name: 'PlanDesk',
    line: 'PlanDesk answers questions about U.S. retirement-plan rules using IRS Publications 590-A, 590-B, and 560. Each quotation is checked against its source.',
    figure: '34 of 35',
    figureText: 'answerable questions correct with GPT-5.4-mini, and all 7 out-of-scope questions declined. A simpler RAG setup scored the same.',
    short: '34 of 35 answerable questions correct',
    caveat:
      'The evaluation used 42 questions written during development and fixed scoring rules. It did not use a held-out test set.',
    links: [repo('plandesk'), { label: 'See the saved run', href: 'https://github.com/pavan139/plandesk/blob/main/evals/results/full__gpt-5.4-mini.json' }],
  },
  {
    id: 'count-lineages',
    name: 'Count Lineages, Not Checkpoints',
    line: 'Many leaderboard entries share a base model. Treating them as independent can make a benchmark look more certain than it is.',
    figure: '28 to 37%',
    figureText:
      'of the time, 95% intervals for question difficulty contained the true value when related models were treated as independent. The simulation used 1,151 Open LLM Leaderboard entries.',
    short: '332 of 1,151 entries (29%) in one family',
    caveat:
      'Accounting for families made the standard errors of item-rest correlations 1.4 to 2.0 times as large. It did not improve the ranking of flawed questions. The draft has not been peer reviewed.',
    links: [repo('count-lineages'), { label: 'The paper (PDF)', href: 'https://github.com/pavan139/count-lineages/blob/main/rewrite/main.pdf' }],
  },
  {
    id: 'capability-guard',
    name: 'capability-guard',
    line: 'Tool calls require HMAC-signed permission tokens that can be narrowed. An agent cannot acquire a new permission through text in a request.',
    figure: '17 of 17',
    figureText: 'adversarial tests pass. The demo makes one allowed 24-byte write, then rejects a replayed request and a request for a resource it was not granted.',
    short: '17 of 17 adversarial tests',
    caveat: 'HMAC uses a shared secret. Anyone who steals a bearer token can use the permissions it still carries.',
    links: [repo('capability-guard')],
  },
  {
    id: 'servegate',
    name: 'servegate',
    line: 'The gateway batches requests by deadline, gives tenants a fair turn, and supports cancellation and circuit breaking.',
    figure: '128 to 16',
    figureText: 'backend calls for 128 requests from 16 clients in the saved run. Batches of one took 128 calls. Batches of eight took 16.',
    short: '128 to 16 backend calls for 128 requests',
    caveat: 'The test counts backend calls made by the queue and batcher against a fixed CPU workload. It reports call counts only, and the batched count can vary a little between runs, because a partial batch goes out when its collection window ends.',
    links: [repo('servegate')],
  },
  {
    id: 'temporal-rag',
    name: 'temporal-rag',
    line: 'The search takes into account when a fact applied, when it was recorded, and which version of the records the question asks about.',
    figure: '19 of 19',
    figureText: 'tests found the exact sources using synthetic facts. Keyword search that favored recent results found 11 of 19.',
    short: '19 of 19 exact source sets, on synthetic facts',
    caveat: 'A correction leaves earlier versions available. The test checks only which sources the search returns.',
    links: [repo('temporal-rag')],
  },
  {
    id: 'resilient-agent-runtime',
    name: 'resilient-agent-runtime',
    line: 'A transactional outbox and inbox let the runtime recover after a crash. It compares message contents before ignoring a retry.',
    figure: '12 of 12',
    figureText: 'defined failure cases passed. One test exits the process after the receiver commits.',
    short: '12 of 12 defined failure cases',
    caveat: 'A dead-letter message can still correspond to an action that already happened.',
    links: [repo('resilient-agent-runtime')],
  },
  {
    id: 'speculative-decoding',
    name: 'speculative-decoding',
    line: 'Draft-and-verify sampling uses KV-cache rollback. The test checks the result against a target distribution whose outcomes can all be listed.',
    figure: 'About 1.9x',
    figureText: 'as fast as ordinary cached decoding, by median time per request.',
    short: '1.9x as fast in one tiny-model CPU test',
    caveat: 'The timing comes from one fixed-order CPU test with tiny, untrained models. It is not a result for trained models or GPUs.',
    links: [repo('speculative-decoding')],
  },
];
