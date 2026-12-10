# Pavan Reddy Mogili

I'm an applied AI engineer, working as a Senior Data Scientist at Fidelity Investments. I build and test applications that use language models: retrieval, LLM evaluation, permission checks on tool calls, and recovery when an agent crashes partway through an action.

I'm open to roles in applied AI, LLM platforms and ML infrastructure. Email me at [pavanreddy139@gmail.com](mailto:pavanreddy139@gmail.com) or find me on [LinkedIn](https://www.linkedin.com/in/pavan-reddy-mogili/). My site is [pavanmogili.com](https://pavanmogili.com).

## PlanDesk

[PlanDesk](https://github.com/pavan139/plandesk) answers questions about U.S. retirement-plan rules from IRS Publications 590-A, 590-B and 560, with a quote from the publication for each answer. It follows the same design as a RAG assistant I built at work, rebuilt on public IRS documents so anyone can check the answers. It calls gpt-5.4-mini and has a FastAPI web demo.

- Retrieval combines BM25 and embeddings and keeps only the edition for the tax year in the question.
- The model has to quote the publication word for word. Each quote is checked against the passage it cites, and if none of them is found there, PlanDesk declines to answer.
- The evaluation has 42 questions written by hand, scored by code with no LLM judge. With gpt-5.4-mini, PlanDesk got 97.1% of the 35 answerable questions right and declined all 7 questions the publications don't cover.
- A simpler RAG setup without the year filter or the quote check also scored 97.1%, because the model picks the right year when both editions are in its context. The filter's measurable effect is narrower: citations come from the edition that matches the question.
- With no IRS sources at all, the same model scored 94.3%, because it already knows most of the limits. But it answered 3 of the 7 out-of-scope questions, and none of its answers can be traced to a source.

The report lists every miss, and CI re-scores the recorded runs as a release gate.

## Count Lineages, Not Checkpoints

[count-lineages](https://github.com/pavan139/count-lineages) is research on LLM benchmarks. Item-level analyses treat every leaderboard model as an independent test-taker, but most share a base model with many others. In an archive of 1,151 Open LLM Leaderboard entries, 29% belong to one base-model family. The project measures what that does to uncertainty in IRT and label-error screens, and includes `modelkin`, a tool that accounts for model families.

- In a simulation matched to that archive, nominal 95% intervals for item difficulty contained the true value only 28 to 37% of the time.
- On the archive's responses, family-level standard errors of item-rest correlations are 1.4 to 2.0 times the model-level ones, and 16 to 52% of the items a screen flags as significantly negative lose significance.
- Against documented label errors in GSM8K-Platinum and MMLU-Redux, lineage-aware scores rank flawed items no better than the usual screen. Lineage changes how much evidence a flag carries, not which items to check first.

The paper source and PDF, analysis code, response matrices and `modelkin` are in the repo. The paper has not been peer reviewed.

## Turtledove

Turtledove is an iPhone app for couples, with shared plans, trips, habits and a journal. I'm designing and building it on my own.

- iOS: SwiftUI with SwiftData, WidgetKit, App Intents for Siri and Shortcuts, and on-device Apple Intelligence for spelling fixes and search by meaning, so those features don't send data to Turtledove's servers.
- Backend: Supabase Postgres with row-level security, transactional pairing, Deno edge functions and a push notification worker.
- A remote MCP server with 32 tools and OAuth 2.1 lets assistants such as ChatGPT and Claude read and add plans. Each connection is approved on the iPhone.

It's in a closed beta on TestFlight. The code is private for now, and I can walk through it in an interview.

## Labs

I built nineteen smaller projects. Most of them center on one way an LLM system fails; a few are about the infrastructure underneath, such as feature stores, streaming, warehouses, registries and consensus. Each has tests, CI and a README that says what the experiments show and what they don't. Most run on fixed scenarios and synthetic data with no required third-party packages, so anyone can rerun them, and their numbers describe how the mechanism behaves rather than model quality.

| Layer | Project | What it does |
| --- | --- | --- |
| Retrieval | [temporal-rag](https://github.com/pavan139/temporal-rag) | Bitemporal retrieval: searches facts by when they applied and when they were recorded, keeps provenance, cites the matching records, and can decline to return a result. It found the exact sources in 19 of 19 tests on synthetic facts; keyword search that favored recent results found 11 of 19. |
| Retrieval | [hard-negative-retrieval](https://github.com/pavan139/hard-negative-retrieval) | Contrastive embedding training with hard-negative mining (plausible but irrelevant matches), then a late-interaction MaxSim index compared with exhaustive search. Recall@5 against exhaustive search goes from 0.74 with one probe and 16 candidates to 1.00 with eight probes and 96 candidates, which search every cluster. |
| Guardrails | [capability-guard](https://github.com/pavan139/capability-guard) | Least-privilege, HMAC-signed tokens that limit what an agent's tool calls can do, with scopes, revocation, quotas and replay protection. It passes all 17 of its adversarial tests. |
| Runtime | [resilient-agent-runtime](https://github.com/pavan139/resilient-agent-runtime) | A transactional outbox and inbox that recover after a crash and check message contents before ignoring a retry. It passes 12 of 12 defined failure cases. |
| Runtime | [agent-arena](https://github.com/pavan139/agent-arena) | Bounded planning agents with typed tools and D* Lite replanning. Across 156 repaired map snapshots it made 5,108 vertex expansions against 13,193 for repeated BFS, at the cost of more edge checks. These count algorithm work; the README makes no wall-clock claim. |
| Serving | [servegate](https://github.com/pavan139/servegate) | A model gateway in Go with deadline-aware microbatching, fair admission across tenants, cancellation and circuit breaking. Batching with size eight cut backend calls from 128 to 16 in a test that counts calls only. In the saved run the batched version took longer, and the order can flip between runs. |
| Serving | [model-ledger](https://github.com/pavan139/model-ledger) | A model registry that tracks each artifact by its contents, records lineage, and supports compare-and-swap promotions and rollback. |
| Serving | [quorum-lab](https://github.com/pavan139/quorum-lab) | Durable Raft in Go, tested under network partitions and restarts with a safety checker. |
| Data | [chronofeature](https://github.com/pavan139/chronofeature) | A point-in-time feature store that keeps future data out of training, with offline/online parity. |
| Data | [eventflow](https://github.com/pavan139/eventflow) | Event-time stream processing with watermarks, retractions, checkpoints and deterministic recovery. |
| Data | [incremental-lakehouse](https://github.com/pavan139/incremental-lakehouse) | An incremental CDC warehouse with schema contracts, lineage and atomic publish. |
| Data | [query-forge](https://github.com/pavan139/query-forge) | A small SQL engine with a join optimizer, checked against SQLite. On the demo query the optimized plan does 805 hash probes where the reference checks 100,644 nested-loop pairs. These are counts of work, and the README makes no timing claim. |
| Evals | [agent-regression](https://github.com/pavan139/agent-regression) | A release check for agents that grades answers and tool traces against independent labels. It caught 128 of 128 injected faults across 8 fault types in a deterministic fixture agent that makes no model calls, and 21 of 21 baseline contracts pass. |
| Evals | [tool-calling-lab](https://github.com/pavan139/tool-calling-lab) | Scores LLM tool calls by running them, then uses the results to prepare data for LoRA supervised fine-tuning and DPO. The training code is an optional extra. |
| Evals | [drift-sentinel](https://github.com/pavan139/drift-sentinel) | Sequential drift monitoring with delayed labels and an alert lifecycle. |
| Model | [speculative-decoding](https://github.com/pavan139/speculative-decoding) | Exact draft-and-verify (rejection) sampling with KV-cache recovery, checked against enumerated target distributions. In one CPU test with tiny untrained models it was about 1.9 times as fast as ordinary cached decoding; timing varies by machine. |
| Model | [constrained-generation](https://github.com/pavan139/constrained-generation) | Grammar-constrained decoding with incremental parsing, token masks and bounded interpreters. |
| Model | [model-router](https://github.com/pavan139/model-router) | Learned routing between a cheaper and a stronger model on simulated responses and costs: 25 of 36 correct against 23 of 36 for always using the large model at budget 180. It loses to always using the small model at tight budgets. |
| Model | [pixel-to-program](https://github.com/pavan139/pixel-to-program) | An encoder-decoder that reads an image and writes the program that draws it. |

## Background

- B.Tech in Computer Engineering, JNTU (2015 to 2019)
- Software Engineer, Cognizant (2019 to 2021), in software and data engineering
- M.S. in Data Science, Northeastern University (2021 to 2023), with a 4.0 GPA. I was a graduate teaching assistant for AI/ML and deep learning.
- Machine Learning Intern, Affinia Therapeutics (2022), working on machine learning for biomedical text
- Senior Data Scientist, Fidelity Investments (2023 to now)
- Doctoral student, University of the Cumberlands (2026 to now). My research interest is how LLMs change everyday work.
- Building Turtledove, an iOS app (2026 to now)

Tools I use:

- AI and LLMs: PyTorch, Hugging Face, RAG, embeddings, LoRA, SFT, DPO, LLM evals, tool calling, MCP, on-device AI
- Backend and data: Python, Go, FastAPI, Pydantic, TypeScript, SQL, PostgreSQL, SQLite, pandas, Snowflake, Supabase
- Infrastructure and apps: Docker, Kubernetes, AWS, GitHub Actions, CI/CD, observability, Swift, SwiftUI, Deno

Away from work I like road trips that end at a national park, and I'm slowly training for a 5K.
