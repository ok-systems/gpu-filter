# Work boundaries

Keep areas of work separated in directories:

- `apps/`: demo/app UI and its browser build.
- `packages/`: reusable API, parsers, inference runtimes, adapters and matcher.
- `training/`: training code; `data/training/`: generated training data/manifests.
- `data/vuori-catalogue/`: captured source facts and derived tagging/evidence.
- `models/`: versioned exported model artifacts and historical development reports.
- `benchmarks/query-understanding/`: frozen query suites, evaluation code, results and analysis.
- `benchmarks/performance/`: controlled speed/device benchmarks.

Preserve historical source/model artifacts. New benchmark targets must be frozen
before evaluation and must not become training labels. Reserve their normalized
query hashes for future generators. After benchmark findings inform implementation
or training, describe later evaluations as regression results and use a new
untouched suite for a new independent claim. State assistant-authored versus
real-user/human-labeled provenance clearly.

Use `npm run check` for TypeScript, runtime tests and benchmark grading/integrity
tests. Accuracy measurements are explicit benchmark commands, separate from tests
of evaluation correctness. Do not silently retrain or tune to improve a frozen
benchmark during evaluation work.
