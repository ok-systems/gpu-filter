# Benchmarks

Keep evaluation code, frozen targets, results and analysis here, separate from
`apps/` (product/demo), `training/` (training code), `data/training/` (generated
training data), `data/vuori-catalogue/` (source/evidence), and `models/` (exports).

- `query-understanding/`: query accuracy, clarification, vocabulary and catalogue
  matching checks. Run `npm run benchmark:queries`.
- `performance/`: reserved for future CPU/WebGPU timing and device compatibility
  measurements. Query evaluation is not a speed benchmark.

Existing `scripts/evaluate-*.ts` and `tests/fixtures/` remain historical development
checks. New prospective evaluation lives here. Do not mix benchmark targets with
training labels or present a tuned regression suite as independent evaluation.
