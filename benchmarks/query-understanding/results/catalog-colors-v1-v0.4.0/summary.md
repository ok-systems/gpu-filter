# Frozen shopping query evaluation

Model 0.4.0; suite catalog-colors-v1. Targets were frozen before inference.

| Backend | Cohort | Cases | Exact parses | Correct clarifications | Rejections of parseable intent | Incorrect accepted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| cpu | contract | 10 | 6 | 0 | 4 | 0 |
| rules | contract | 10 | 10 | 0 | 0 | 0 |

## Learned model failures

- **catalog-color-02 / exact-catalog-color / unnecessary-rejection**: Find me some joggers in Biscotti Heather.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: some, ..
- **catalog-color-04 / exact-catalog-color / unnecessary-rejection**: Please find joggers that are Blue Sea Heather.
  - Diagnostics: uncertain-model; unknown tokens: ..
- **catalog-color-08 / exact-catalog-color / unnecessary-rejection**: Show some tees in Smokey Taupe please.
  - Diagnostics: uncertain-model; unknown tokens: some, ..
- **catalog-color-10 / exact-catalog-color / unnecessary-rejection**: Please show trousers in Dark Salt.
  - Diagnostics: uncertain-model; unknown tokens: ..

## Limits

- Assistant-authored prospective targets, not human-independent labels or real-user traffic.
- First baseline evaluated with frozen model and targets; do not tune on this suite and continue claiming independence.
- Exact nonempty queries absent from all available v1-v4 generated splits and earlier development fixtures; thematic/template overlap can remain.
- Empty/whitespace are reused API boundary controls, not independent language queries.
- Learned-only oversized input controls are scored separately by modelPreflightControl; rules have no equivalent length cap, so their acceptance on these rows is not a semantic safety failure.
- CPU/rules quality comparison only; this is not a WebGPU performance or portability benchmark.
- Catalogue match sets are derived from manually authored filters and the shared matcher, not independent human product relevance judgments.

Full expected/actual filters, spans, match counts and source hashes: report.json.
