# Frozen shopping query evaluation

Model 0.6.0; suite catalog-colors-v1. Targets were frozen before inference; use: regression informed by previous benchmark findings.

| Backend | Cohort | Cases | Exact parses | Correct clarifications | Rejections of parseable intent | Incorrect accepted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| cpu | contract | 10 | 9 | 0 | 1 | 0 |
| rules | contract | 10 | 10 | 0 | 0 | 0 |

## Learned model failures

- **catalog-color-09 / exact-catalog-color / unnecessary-rejection**: Can I get a Salty Air tee?
  - Diagnostics: unknown-term, uncertain-model; unknown tokens: none.

## Limits

- Assistant-authored prospective targets, not human-independent labels or real-user traffic.
- Suites whose findings informed this candidate are regression checks, not independent accuracy measurements.
- Exact nonempty queries absent from the generated splits and prior fixtures recorded by each freeze audit; thematic/template overlap can remain.
- Empty/whitespace are reused API boundary controls, not independent language queries.
- Learned-only oversized input controls are scored separately by modelPreflightControl; rules have no equivalent length cap, so their acceptance on these rows is not a semantic safety failure.
- CPU/rules quality comparison only; this is not a WebGPU performance or portability benchmark.
- Catalogue match sets are derived from manually authored filters and the shared matcher, not independent human product relevance judgments.

Full expected/actual filters, spans, match counts and source hashes: report.json.
