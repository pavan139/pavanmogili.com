/**
 * Most of the words, numbers and links on the site.
 *
 * Edit text here and run `npm run build`. The build renders this file into the static HTML, so
 * search engines and visitors without JavaScript see everything. The 3D instruments read their
 * numbers and names from here too, or from the files the projects published.
 *
 * What is not here: headings and the PlanDesk cases are in src/page/render.ts, the messages of
 * the search in src/page/search/ui.ts, the words printed on an instrument in its own file in
 * src/wall/rigs/, and the page that compares the PlanDesk runs in public/plandesk/.
 *
 * Rules the copy follows (keep them when editing; tests/lint checks most of them):
 *  - Every number keeps its denominator and the caveat that came with it.
 *  - Lab numbers come from deterministic fixtures and synthetic data. Say so.
 *  - One Fidelity job title: Senior Data Scientist. "Applied AI Engineer" is the headline.
 *  - No phone number, no home city.
 *  - Use Pavan's voice to describe his work and plain language to explain the systems.
 *    Saved answers and example queries are quoted as they are.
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
  ogImage: 'https://pavanmogili.com/og.jpg',
  ogImageAlt:
    'Pavan Reddy Mogili, Applied AI Engineer. The name in solid letters beside a machine that shows a small language model at work.',
  updated: '2026-12-23',
  updatedLabel: 'December 23, 2026',
  /** The browser's own bar: the wall (--wall in page.css). */
  themeColor: '#1b1c1f',
};

export const person = {
  name: 'Pavan Reddy Mogili',
  alternateName: 'Pavan Mogili',
  shortName: 'Pavan',
  role: 'Applied AI Engineer',
  jobTitle: 'Senior Data Scientist',
  employer: 'Fidelity Investments',
  /** The text beside the name on the first screen: one short statement, and what it covers. */
  summary: 'I build and test applications that use language models.',
  lede: 'I work on retrieval, LLM evaluation, and what happens when an agent’s tool call fails.',
  openTo: 'I’m open to roles in applied AI, LLM platforms, and ML infrastructure.',
  email: 'pavanreddy139@gmail.com',
  links: {
    github: 'https://github.com/pavan139',
    linkedin: 'https://www.linkedin.com/in/pavan-reddy-mogili/',
  },
  /** In public/, as .png and as .webp: the profile picture on GitHub. After a change, run scripts/portrait.py. */
  photo: 'pavan-reddy-mogili.png',
  photoAlt: 'Pixel-art portrait of Pavan Reddy Mogili, smiling, in a dark hoodie, with headphones around the neck',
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
  alt: 'A language model built as a machine. Four consoles of keys, one for each layer, show its attention, a column of drums shows the likeliest next tokens, and a belt carries the text it writes.',
  /** {params} and {terms} are filled in from the trained model and the list below */
  caption:
    'This language model has {params} weights and runs in the browser. It guesses each next word from the words before it. Above temperature 0 it makes things up.',
  /** what is printed on the instrument */
  attention: 'attention: which earlier words matter',
  forward: 'feed-forward',
  comes: 'What comes next',
  sofar: 'The text so far',
  point: 'point at any part',
  tap: 'tap any part',
  /**
   * What each part says when somebody points at it: its name, what it does in words anybody
   * knows, and then the terms and numbers. The braces are filled in from the running model.
   */
  tells: {
    wires: {
      name: 'The wires',
      plain: 'They carry the newest word up from layer to layer. Each layer reads them and adds what it found.',
      exact: 'The residual stream, {dim} numbers wide.',
    },
    reader: { name: 'The reading head', plain: 'Each new word is read here and sent up the wires to the four layers.', exact: '' },
    next: {
      name: 'What comes next',
      plain: 'The model scores every piece of text it knows. The likeliest ones are shown here, and a press on one of them makes the model say it.',
      exact: 'A softmax over {vocab} tokens, with the {top} likeliest on show.',
    },
    head: {
      name: 'Layer {layer}, attention head {head}',
      plain: 'Each row is a word. The keys in it are the words before it and, at the end, the word itself. The taller the key, the more the word draws on it.',
      exact: 'Here {newest} looks most at {other}, with {share} of its attention.',
      own: 'Here {newest} looks most at itself, with {share} of its attention.',
    },
    key: { name: '{one} looks at {other}', own: '{one} looks at itself', plain: 'It gives that word {share} of its attention.', exact: 'Layer {layer}, attention head {head}.' },
    units: {
      name: 'Layer {layer}, feed-forward',
      plain: 'After looking back, the layer works on the newest word by itself. The pins that rise are the units that respond to it.',
      exact: '{ff} units in each layer.',
    },
    candidate: {
      plain: 'The model gives it a chance of {share} to come next. A press makes the model say it.',
      only: 'The model gives it a chance of {share} to come next.',
      /** at temperature 0 nothing is left to chance; above it, the shares are the odds of the draw */
      exact: 'Rank {rank} of {vocab} tokens. The chance is the one at temperature 1. At 0, the likeliest is always taken.',
      drawn: 'Rank {rank} of {vocab} tokens. At temperature {heat}, the next one is drawn from the {top} likeliest.',
    },
    token: {
      newest: 'This is the newest piece of the text. The earlier ones it draws on most stand up in red.',
      given: 'This piece was given to the model. The keys in its color show where later words looked back at it.',
      own: 'The model wrote this piece itself. The ones it draws on most stand up in red.',
      exact: 'Token {place} of the text.',
    },
  },
  pause: 'Pause',
  resume: 'Resume',
  next: 'Next term',
  temperature: 'Temperature',
  /** said to screen readers when the key above was pressed */
  now: 'The model is writing the definition of {term}.',
};

// ---------------------------------------------------------------------------------------
// The other instruments (src/wall/rigs). `alt` says what stands there, for anyone who cannot
// see it; `caption` says how to read it, not what the text beside it says already. Each lab has
// its own line under `shows`. {passages} is filled in from the search index.
// ---------------------------------------------------------------------------------------

export interface Instrument {
  alt: string;
  caption: string;
  /** what it is called, where the heading above it names another one */
  name?: string;
}

export const instruments = {
  plandesk: {
    alt: 'Three IRS publications on a rack, each in its 2024 and 2025 edition. The cited page stands out of its book, and a row of letter keys compares the quote with the page.',
    caption: 'The rack replays the test cases listed below. The year in the question lifts the matching editions, or all six when no year is named. A fetcher pulls out each cited page, and the quote is checked against it letter by letter.',
  },
  lineages: {
    alt: 'A tray holding 1,151 balls, one for each leaderboard entry, with 332 of them in red. A caliper under it opens from 1.4 to 2.0.',
    caption: 'Each ball is one leaderboard entry: red for the largest family, bright steel for the other 126, and gunmetal for entries with no family label. The caliper shows how many times as large the standard errors of item-rest correlations are once entries are grouped by family.',
  },
  turtledove: {
    alt: 'A phone next to a panel with 32 sockets. The panel stays locked until the approval switch on the phone is thrown.',
    caption: 'Steel gates keep the 32 sockets closed until the request on the phone is allowed. Then a motor turns the cams, and the plugs go in one after another.',
  },
  request: {
    alt: 'A line of carriers under a row of cams. It takes one request past the sources, the model, the tools, and the final check.',
    caption: 'The red carrier is one request. Each stop adds something to it, and what it carries at the end is the answer.',
  },
  retrieval: {
    alt: 'Small spheres on steel stems, one for each passage, with rods joining a red question to the passages nearest to it.',
    caption: 'Each sphere is a passage from the project READMEs, placed by its embedding. The less similar it is to the question, the darker it goes, and rods join the question to the five nearest.',
  },
  inference: {
    alt: 'A press that checks four drafted word tiles at once and lets the accepted ones through to a tape.',
    caption: 'The press is the language model from the first screen. It checks four drafted tokens in one stroke, keeps the ones it would have written, and replaces the first one it would not.',
  },
  agents: {
    alt: 'Two pin tumbler locks, cut open, and a key with a red bow. The key opens the lock it was cut for, a fixed number of times.',
    caption: 'The cuts on the key fit the lock of note a and no other. A counter shows the uses left, and a raised tab marks each request number that has been used.',
  },
  evaluation: {
    alt: 'Test cases passing under a balance, with a gate that drops when an answer is wrong.',
    caption: 'Each tile is a test case with a known answer. One wrong answer drops the gate and sends the release back, and the next version starts again at the first case.',
  },
  product: {
    alt: 'An assistant with one plug, three apps with the same socket, and an approval switch between them.',
    caption: 'One standard plug fits every app. The connection carries no requests until a person closes the switch.',
    name: 'MCP',
  },
  passages: {
    alt: 'A wall of {passages} tiles, one for each passage the search reads. Matching passages stand out in red.',
    caption: 'Each tile is one of the {passages} passages the search reads. The better a passage matches, the higher its tile rises, and the quoted ones turn red.',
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
    plain: 'Exact sampling accepts and replaces drafts by a rule that leaves every possible text as likely as if the larger model had written it alone.',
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
    plain: 'A capability token is a signed permission to use one resource a limited number of times. The tool rejects a replayed request and any request for a different resource.',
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
    'A quote has to match the cited passage word for word, or it is thrown out. When no quote is left, PlanDesk declines to answer.',
    'The evaluation uses 42 questions written by hand during development, with no held-out test set. Code scores the answers using fixed rules.',
  ],
  result:
    'In a test of 42 questions with GPT-5.4-mini, PlanDesk answered 34 of the 35 answerable ones correctly and declined all 7 that the publications don’t cover.',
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
    'Many entries on an LLM leaderboard share a base model. I studied how that changes estimates of question difficulty and built modelkin, a Python tool that accounts for model families.',
  archive: 'In an archive of the Open LLM Leaderboard, 332 of the 1,151 entries (29%) came from one model family.',
  findings: [
    'In a simulation based on the same archive, 95% confidence intervals for question difficulty contained the true value only 28 to 37% of the time when every model was treated as independent.',
    'Item-rest correlations are a common check for flawed questions. With models grouped by family, their standard errors are 1.4 to 2.0 times as large as when every model counts on its own.',
    'Accounting for model families did not improve the ranking of flawed benchmark questions compared with the usual screening method.',
  ],
  status: 'The paper, code, and data are public. The paper has not been peer reviewed.',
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
// More projects: one topic after another, in the order in which an LLM application handles a
// request. A topic has a large instrument that shows its idea, the terms that belong to it (from
// `concepts` above), and the labs, each with an instrument of its own.
// ---------------------------------------------------------------------------------------

export interface Lab {
  repo: string;
  /** what goes wrong without it, in words anybody knows */
  problem: string;
  what: string;
  /** what the lab's instrument shows, as a caption */
  shows: string;
  /** A verified result, with its caveat. Empty when there is no number worth quoting. */
  result?: string;
}

export interface Topic {
  id: string;
  title: string;
  /** what the topic is about, for somebody who has never heard of it */
  lead: string;
  /** the instruments that show its idea, each with what is said beside it (the first has the lead) */
  shows: readonly { rig: keyof typeof instruments; text?: string }[];
  /** the parts of `concepts` that are explained here */
  parts: readonly string[];
  /** the selected work that is built this way: what the link says, where it goes, and the rest of the sentence */
  used?: readonly [says: string, to: string, rest: string];
  labs: Lab[];
}

export const more = {
  title: 'More projects',
  text: 'I built these smaller projects to work through one problem at a time. They follow a request through an LLM application, which finds sources, runs the model, calls tools, and checks the result. The last group is about the data and the servers underneath.',
  note: 'The projects use synthetic data and fixed scenarios, and each result comes from the test described with it.',
  /** added when the page is drawn in 3D */
  solid: 'Point at any part of a machine, or tap it, and the line below says what it is.',
  /** the fold with the definitions of a topic */
  terms: 'Terms in plain words',
};

export const topics: Topic[] = [
  {
    id: 'retrieval',
    title: 'Retrieval',
    lead: 'A language model has not read private documents or anything written after its training. Retrieval finds the passages that matter and hands them to the model with the question.',
    shows: [{ rig: 'retrieval' }],
    parts: ['Retrieval'],
    used: ['PlanDesk', '#plandesk-title', 'answers questions this way.'],
    labs: [
      {
        repo: 'temporal-rag',
        problem: 'Facts get corrected, and some questions are about what was known on a past date.',
        shows: 'The same question is asked twice, as known in February and as known in March. The correction lies on top of the record it corrects.',
        what: 'A retriever that finds what applied on one date as it was known on another, and cites the records it used. When records conflict, it declines to answer.',
        result: 'It found the exact sources in 19 of 19 tests on synthetic facts. Keyword search that favored recent results found 11 of 19.',
      },
      {
        repo: 'hard-negative-retrieval',
        problem: 'The wrong document can look almost like the right one.',
        shows: 'The 96 documents lie in 8 clusters. Each probe opens one more cluster to the search.',
        what: 'Embeddings trained against plausible but irrelevant matches, and a MaxSim index measured against exhaustive search.',
        result:
          'On a 96-document test corpus, recall@5 against exhaustive search rose from 0.74 with one probe and 16 candidates to 1.00 with eight probes and 96 candidates, which search every cluster. Exhaustive search itself ranked the right document first for 74 of 128 queries.',
      },
    ],
  },
  {
    id: 'inference',
    title: 'Inference',
    lead: 'Inference means running a trained model. It writes one token at a time, a token being a word or a piece of one, so the work is about speed, about what it may write next, and about which model to run.',
    shows: [{ rig: 'inference' }],
    parts: ['Inference'],
    labs: [
      {
        repo: 'speculative-decoding',
        problem: 'A large model is slow because it runs once for every token.',
        shows: 'Each token has two probabilities: q from the draft model and p from the target model. A draft is accepted with probability min(1, p/q). After a rejection, a token is drawn from where p is larger than q. The five tokens and their odds are an example.',
        what: 'Draft-and-verify sampling, checked against the exact target distribution by listing every possible outcome.',
        result: 'In one CPU test with tiny untrained models, it was about 1.9 times as fast as ordinary cached decoding. Timing varies by machine.',
      },
      {
        repo: 'constrained-generation',
        problem: 'A model can write a program that breaks the grammar or the rules of the board.',
        shows: 'A program for a robot is written one token at a time. The grammar and the robot’s place on the board decide which keys may come next, and the others stay locked.',
        what: 'A decoder that allows only the tokens that the grammar and the current state permit. Syntax and meaning are checked separately, because a valid program can still do the wrong thing.',
      },
      {
        repo: 'model-router',
        problem: 'A large model costs more, and many questions do not need it.',
        shows: 'Each question goes to the small or the large model, and the cost comes out of a budget of 180 units. The trays compare the router with always using one of the two. The order and the split are an example.',
        what: 'A router that learns when the small model is good enough and when to pay for the large one, within a budget. Its threshold is set on held-out data.',
        result: 'On 36 test cases with simulated responses and costs, it solved 25 with a budget of 180 units, and always using the large model solved 23. Over five arrival orders it solved 24 to 27. With only 40 units it did worse than always using the small model: 5 to 8 solved against 8 to 12.',
      },
      {
        repo: 'servegate',
        problem: 'Many requests arrive at the same moment.',
        shows: 'Each pair of tubes is one tenant. The shaft takes their requests in turn and sends eight at a time to the model, as one call.',
        what: 'A model gateway that batches requests by deadline, gives tenants a fair turn, and supports cancellation and circuit breaking.',
        result: 'In the saved run, batches of eight cut backend calls from 128 to 16. The test counts calls only. The batched version took longer in that run, and the order can flip between runs.',
      },
      {
        repo: 'pixel-to-program',
        problem: 'An image does not say how it was drawn.',
        shows: 'A program is read back one instruction at a time and redraws the 32 by 32 image.',
        what: 'An encoder-decoder reads an image and writes a program to recreate it. Running the program shows how well it matched.',
      },
    ],
  },
  {
    id: 'agents',
    title: 'Agents and tools',
    lead: 'An agent is a model that can act: it asks an application to search, send, or change something. Each request needs a limit, because text the model reads can mislead it.',
    shows: [
      { rig: 'agents' },
      { rig: 'product', text: 'Model Context Protocol (MCP) gives an assistant one standard way to find and call the tools of an app, and a person approves the connection first.' },
    ],
    parts: ['Agents and tools', 'Product'],
    used: ['Turtledove', '#turtledove-title', 'connects assistants this way.'],
    labs: [
      {
        repo: 'capability-guard',
        problem: 'Text that an agent reads can tell it to do what nobody asked for.',
        shows: 'The helper’s permission was made from the agent’s. Each write is charged to both, and when either one is used up or canceled, nothing moves.',
        what: 'A permission check for an agent’s tool calls, built on HMAC-signed tokens. Each token has a quota and can be narrowed or revoked, and a replayed request is refused.',
        result: 'It passed all 17 of its adversarial tests.',
      },
      {
        repo: 'resilient-agent-runtime',
        problem: 'A program can crash after a payment and before it has noted that it paid.',
        shows: 'A credit of 7 pushes the slide and turns the balance. Its receipt is lost, so it is sent again. The slide has already moved, and the balance stays at 7.',
        what: 'A transactional outbox and inbox for agent actions. After a crash the same message is sent again, and the receiver checks its contents before it ignores the retry.',
        result: 'It passed 12 of 12 defined failure cases, including one where the process exits right after the receiver commits.',
      },
      {
        repo: 'agent-arena',
        problem: 'The map changes while an agent is on its way.',
        shows: 'The route is replanned around a new wall. D* Lite repairs the part that changed, and breadth-first search starts over. The counters add up the cells each one expands on this map.',
        what: 'Planning agents that work through typed tools, where every move is checked against a schema, its permissions, and a budget. A second experiment repairs routes with D* Lite when the map changes and compares each one with a fresh breadth-first search.',
        result: 'Across 156 map snapshots, D* Lite expanded 5,108 cells and breadth-first search expanded 13,193. D* Lite inspected more edges, 102,522 against 52,268.',
      },
      {
        repo: 'tool-calling-lab',
        problem: 'A tool call can look correct and still do the wrong thing.',
        shows: 'Each proposed tool call is run, and the result decides whether it is kept as a chosen or a rejected example.',
        what: 'A scorer that runs each tool call instead of only parsing it. The results become training data for supervised fine-tuning with LoRA and for direct preference optimization (DPO).',
      },
    ],
  },
  {
    id: 'evaluation',
    title: 'Evaluation',
    lead: 'An AI system can be wrong without raising an error. An evaluation runs it on cases with known answers, and a failed case blocks the release.',
    shows: [{ rig: 'evaluation' }],
    parts: ['Evaluation'],
    used: ['The leaderboard research', '#lineages-title', 'is about how far such results can be trusted.'],
    labs: [
      {
        repo: 'agent-regression',
        problem: 'A small change can break an agent without anybody noticing.',
        shows: 'Faults are planted one type at a time to test the check, and it catches all 128. The fields are equally large because the README gives only the total.',
        what: 'A release check for agents that scores their answers and tool traces against independently generated expected results.',
        result: 'It caught 128 of 128 injected faults across 8 fault types in a deterministic arithmetic agent that makes no model calls.',
      },
      {
        repo: 'drift-sentinel',
        problem: 'Incoming data can slowly stop looking like the data a model was built for.',
        shows: 'Incoming data shifts away from its reference. An alert opens once several looks in a row show the shift, and closes when it is gone.',
        what: 'A monitor for incoming data. It joins predictions with labels that arrive late, and it opens an alert only after a shift has lasted.',
      },
      {
        repo: 'model-ledger',
        problem: 'Two jobs can try to release a model at the same time.',
        shows: 'Two jobs try to promote a model from the same revision. One wins, and the other has to read again.',
        what: 'A model registry that identifies each artifact by its contents and records its lineage. Promotions use compare-and-swap, so a job that read an outdated revision is refused.',
      },
    ],
  },
  {
    id: 'data',
    title: 'Data and servers',
    lead: 'Models and agents stand on ordinary data systems. These projects deal with events that arrive late, rows that break the schema, queries that do too much work, and servers that lose contact.',
    shows: [],
    parts: [],
    labs: [
      {
        repo: 'chronofeature',
        problem: 'Training data must not contain what was only learned later.',
        shows: 'A purchase made at 10 was seen at 15. A decision at 12 leaves it out, and a decision at 20 can use it.',
        what: 'A point-in-time feature store. Training rows use only what was known when each decision was made.',
      },
      {
        repo: 'incremental-lakehouse',
        problem: 'Some rows arrive broken, and nobody should read half an update.',
        shows: 'New rows are staged first. Rows that break the schema are set aside, and the rest are published in one move.',
        what: 'An incremental warehouse for database changes. Records that break the schema are set aside, and readers keep the last published version until a whole batch replaces it in one transaction.',
      },
      {
        repo: 'eventflow',
        problem: 'Events arrive late, out of order, or twice.',
        shows: 'Each bar is an event and turns the sum by its value. A late 5 corrects the posted 7 to 12. Its duplicate and an event after closing are stopped.',
        what: 'A stream processor that goes by when events happened, not by when they arrived. A late event can correct a total that was already published, and a replayed one is skipped.',
      },
      {
        repo: 'query-forge',
        problem: 'The order in which a query is worked out decides how much work it takes.',
        shows: 'A query with two joins runs in two plans side by side, and one join is drawn. The reference plan compares every pair of rows. The optimized plan filters first and joins through hash tables. The counters cover both joins and count work, not time.',
        what: 'A small SQL engine with a join optimizer, checked against SQLite.',
      },
      {
        repo: 'quorum-lab',
        problem: 'Servers lose contact with each other and still have to agree on one history.',
        shows: 'A network partition leaves a leader with one follower. Its red entry reaches two of five servers and never counts. The other three commit their own.',
        what: 'A Raft implementation in Go, run through network partitions and restarts. A checker verifies that committed entries stay consistent.',
      },
    ],
  },
];

// ---------------------------------------------------------------------------------------
// The search
// ---------------------------------------------------------------------------------------

export const ask = {
  title: 'Search the project READMEs',
  text: 'Search finds passages in the project READMEs and links each one to its source. It runs in the browser, and no model writes the answer.',
  placeholder: 'Project or topic',
  label: 'Search the project READMEs',
  needsJs: 'The search needs JavaScript.',
  failed: 'The search could not be loaded. Press Search to try again.',
  examples: ['How does PlanDesk check a quote?', 'What blocks a release?', 'What can drift monitoring miss?', 'Does the learned router always win?'],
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

/** Under the stacks along the path. They are only there when the page is drawn in 3D. */
export const pathNote = 'Each step adds a layer, up to the four of the language model on the first screen.';

/** The tools Pavan lists on his GitHub profile, in his order. */
export const tools = {
  title: 'Tools I use',
  groups: [
    { name: 'AI and LLMs', items: ['PyTorch', 'Hugging Face', 'RAG', 'embeddings', 'LoRA', 'SFT', 'DPO', 'LLM evals', 'tool calling', 'MCP', 'on-device AI'] },
    { name: 'Backend and data', items: ['Python', 'Go', 'FastAPI', 'Pydantic', 'TypeScript', 'SQL', 'PostgreSQL', 'SQLite', 'pandas', 'Snowflake', 'Supabase'] },
    { name: 'Infrastructure and apps', items: ['Docker', 'Kubernetes', 'AWS', 'GitHub Actions', 'CI/CD', 'observability', 'Swift', 'SwiftUI', 'Deno'] },
  ],
};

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
  source: 'https://github.com/pavan139/pavanmogili.com',
  sourceCta: 'Source code of this page',
};

/** The sign that is let down over the first window: src/wall/rigs/offer.ts */
export const offer = {
  title: 'This page has sound',
  text: 'Soft clicks and ticks, in step with the machines.',
  /** the same, broken for a phone */
  lines: ['Soft clicks and ticks,', 'in step with the machines.'],
  yes: 'Turn on sound',
  no: 'Not now',
};

export const footer = {
  colophon: 'This site uses no cookies and no tracking.',
};
