# Frozen shopping query evaluation

Model 0.6.0; suite prices-v1. Targets were frozen before inference; use: prospective frozen evaluation.

| Backend | Cohort | Cases | Exact parses | Correct clarifications | Rejections of parseable intent | Incorrect accepted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| cpu | contract | 40 | 38 | 0 | 2 | 0 |
| cpu | clarify | 20 | 0 | 20 | 0 | 0 |
| rules | contract | 40 | 39 | 0 | 1 | 0 |
| rules | clarify | 20 | 0 | 20 | 0 | 0 |

## Learned model failures

- **price-19 / explicit-price-grammar / unnecessary-rejection**: Please find socks for 21.85 USD exactly.
  - Diagnostics: unknown-term; unknown tokens: none.
- **price-28 / explicit-price-grammar / unnecessary-rejection**: Trousers between 89.15 EUR–176.85 EUR please.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: eur-176.

## Limits

- Assistant-authored prospective targets, not human-independent labels or real-user traffic.
- Suites whose findings informed this candidate are regression checks, not independent accuracy measurements.
- Exact nonempty queries absent from the generated splits and prior fixtures recorded by each freeze audit; thematic/template overlap can remain.
- Empty/whitespace are reused API boundary controls, not independent language queries.
- Learned-only oversized input controls are scored separately by modelPreflightControl; rules have no equivalent length cap, so their acceptance on these rows is not a semantic safety failure.
- CPU/rules quality comparison only; this is not a WebGPU performance or portability benchmark.
- Catalogue match sets are derived from manually authored filters and the shared matcher, not independent human product relevance judgments.

Full expected/actual filters, spans, match counts and source hashes: report.json.
