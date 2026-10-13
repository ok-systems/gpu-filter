# Frozen shopping query evaluation

Model 0.6.0; suite phrasing-v2. Targets were frozen before inference; use: regression informed by previous benchmark findings.

| Backend | Cohort | Cases | Exact parses | Correct clarifications | Rejections of parseable intent | Incorrect accepted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| cpu | contract | 40 | 38 | 0 | 2 | 0 |
| cpu | clarify | 20 | 0 | 20 | 0 | 0 |
| rules | contract | 40 | 39 | 0 | 1 | 0 |
| rules | clarify | 20 | 0 | 20 | 0 | 0 |

## Learned model failures

- **phrasing-07 / neutral-phrasing / unnecessary-rejection**: Find green tanks for me, please.
  - Diagnostics: unknown-term; unknown tokens: none.
- **phrasing-34 / neutral-phrasing / unnecessary-rejection**: A few grey jackets for women please.
  - Diagnostics: ambiguous-size; unknown tokens: none.

## Limits

- Assistant-authored prospective targets, not human-independent labels or real-user traffic.
- Suites whose findings informed this candidate are regression checks, not independent accuracy measurements.
- Exact nonempty queries absent from the generated splits and prior fixtures recorded by each freeze audit; thematic/template overlap can remain.
- Empty/whitespace are reused API boundary controls, not independent language queries.
- Learned-only oversized input controls are scored separately by modelPreflightControl; rules have no equivalent length cap, so their acceptance on these rows is not a semantic safety failure.
- CPU/rules quality comparison only; this is not a WebGPU performance or portability benchmark.
- Catalogue match sets are derived from manually authored filters and the shared matcher, not independent human product relevance judgments.

Full expected/actual filters, spans, match counts and source hashes: report.json.
