# Query understanding benchmark

The frozen shopping-v1 suite has 250 assistant-authored cases, labeled before
inference against model v0.4.0. The model weights, parser and demo are unchanged.
It is a prospective local evaluation, not human-independent annotation or a
sample of real-user traffic.

A separate `catalog-colors-v1` supplement adds ten source-grounded exact color-name
queries, independently frozen before evaluating those queries. It was authored
after the main baseline run, without changing the model or parser. Its results
remain separate from the main cohort denominators.

## Directories

- `suites/`: frozen query text, expected complete filters/clarification, and hash
  manifest. The manifest records the baseline model and overlap audit.
- `results/shopping-v1-v0.4.0/`: machine-readable outputs/provenance and a readable
  summary. Product match sets use the fixed 753-style catalogue and derived tags.
- `suite.ts`, `freeze.ts`: target validation and pre-inference freeze/audit.
- `scoring.ts`, `scoring.test.ts`: grading independent of model implementation.
- `run.ts`: CPU learned model and rules reference execution.
- `analysis.md`: findings and suggested next work, without tuning the baseline.

## Expectations

120 cases combine existing filter concepts; 60 express clear, representable
intent through broader phrasing, price composition or obvious typos; 70 should
request clarification. The broader-language cohort intentionally measures desired
coverage beyond the implemented grammar. These cohorts are reported separately;
no overall score should be presented as real-user accuracy.

Exact filters are compared with order-insensitive facet sets, default availability
and single-material equivalence normalized. Dropped or added constraints are wrong
answers even when they accidentally produce the same products. Partial filters
with clarification are never treated as applied searches. Runtime failure is
reported separately and cannot improve the clarification score.

The overlap audit scanned every available v1-v4 generated train/validation/test
split and earlier JSON development fixtures. There are no exact nonempty query
overlaps. Empty/whitespace are reused API controls and are not independent language
queries; v3 training includes an empty query. Similar concepts/templates can still
occur in training. Hashes of all nonempty queries are reserved in
`training/evaluation-exclusions.json` for future generators; their targets are not
training data. The freeze manifest records the audited generated file hashes.

## Run

```sh
npm run benchmark:queries
npm run benchmark:queries -- --gate-acceptance
npm run benchmark:queries -- --suite=catalog-colors-v1
npm run test:benchmarks
npm run check
```

The runner verifies the frozen suite and baseline weight hashes before inference.
Reports include expected/actual filters, diagnostics, original spans, unknown model
tokens, hypothetical matching variant counts and source hashes. Re-running updates
execution timestamps/provenance and should retain the same scores on unchanged
inputs. The optional gate fails on learned incorrect acceptance or runtime failure,
not on coverage misses. Ordinary unit tests validate scoring and target integrity;
they do not require model accuracy to match the authored targets.

`freeze.ts` is a one-time authoring operation, refuses overwrite, and must run
before inference. A new evaluation requires a new suite/version; `--suite=<id>` selects its
matching JSON and manifest files. Do not amend these targets after seeing outputs. Once findings
inform training or decoder changes, subsequent use is regression testing; author
another untouched suite before making a new independent accuracy claim.

Learned-only input limits differ from rules limits: accepting the 129-token black
list is a rules capability difference, not a semantic safety bug. The other rules
acceptance, `Please show me some.`, incorrectly turns an empty intent into a broad
search and is a real issue. The report flags preflight controls separately.

CPU quality results do not establish WebGPU speed or device compatibility. Those
belong in `benchmarks/performance/`.

## V5 candidate and fresh suite

Use `--candidate=0.5.0` to run shopping-v1 or catalog-colors-v1 as explicit
regression checks against the active v5 model. Results write to versioned v0.5.0
folders and cannot overwrite frozen v4 results. `--suite=phrasing-v2` needs no
candidate override: it was frozen against v5 before inference. See
[v5-analysis.md](v5-analysis.md). The freeze tool accepts `--model=5` and audits
v1-v5 generated data; `--audit-only` checks overlap without freezing.

## Price candidates

`--candidate=0.6.1` evaluates older suites as explicit regressions. `--suite=prices-v2`
selects the untouched corrected-model check without a candidate override. The first
v6 weights/results and all v5 results remain preserved. The freeze tool accepts
`--model=6.1` and audits all recorded generated versions through v6.1. See
[v6-analysis.md](v6-analysis.md).
