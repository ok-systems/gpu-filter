# Price grammar: v6 and v6.1

The initial v0.6.0 model introduced explicit comparison paraphrases and two-sided
bounds. It was evaluated against the untouched prices-v1 suite: **38/40** exact
parses and **20/20** correct clarifications, with no incorrect acceptance. Earlier
neutral-word regressions were found, so the initial weights and results were
preserved and a separately versioned v0.6.1 correction was trained.

V6.1 adds independently generated neutral `for` contexts. A tokenizer boundary
fix separates currency codes next to range dashes while retaining original offsets.
These changes were informed by the first price and prior shopping results; those
suites are now regression checks for v6.1, not independent accuracy claims.

| Regression check | V5 | Initial v6 | Corrected v6.1 |
| --- | ---: | ---: | ---: |
| Existing shopping concepts | 120/120 | 110/120 | 120/120 |
| Broader-language shopping intent | 0/60 | 17/60 | 19/60 |
| Earlier phrasing targets | 40/40 | 38/40 | 40/40 |
| Exact catalogue-color targets | 10/10 | 9/10 | 10/10 |
| First price targets | — | 38/40 | 40/40 |

All clarification cases in those suites remain correctly rejected by the learned
model; no incorrect accepted answer or runtime failure was observed. The broader
language cohort still has 41 misses, including other request phrasing, general
spelling correction, material paraphrases and objective budget phrasing that the
new grammar does not implement. This is not unrestricted English understanding.

## Untouched corrected-model check

`prices-v2` contains 20 parse targets and 10 clarification targets authored before
v6.1 inference, separately from the first suite. Its manifest was frozen against
the exported v6.1 weights before evaluation. Audits found no exact nonempty query
overlap across available v1-v6.1 generated data and prior development fixture files.
Benchmark query hashes are reserved for future generators, including normalized
hashes after the currency/dash tokenizer fix. Neither suite's expected filters
was used as a training label or for checkpoint selection.

V6.1 achieves **20/20** exact parses and **10/10** correct clarification, with no
incorrect acceptance. These are assistant-authored, targeted price checks, not
human-independent annotations or real-user traffic. Similar vocabulary/structures
exist in training; exact-text exclusion alone does not establish broad generalization.

- [Fresh prices-v2 results](results/prices-v2-v0.6.1/summary.md)
- [Price regression](results/prices-v1-v0.6.1/summary.md)
- [Shopping regression](results/shopping-v1-v0.6.1/summary.md)
- [Earlier phrasing regression](results/phrasing-v2-v0.6.1/summary.md)
- [Preserved initial v6 results](results/prices-v1-v0.6.0/summary.md)

Runtime changes live in packages/parser-price and tokenizer/parsers; training code
and generated data stay in training/data/training; model exports stay in versioned
models directories; benchmark targets/results remain here. App changes only update
the active model, example and explicit GPU validation page.

The static browser validation covers both price suites, previous phrasing/list
suites, PyTorch fixtures, CPU/GPU output parity and runtime lifecycle. It is a
single browser/adapter correctness check, not a performance/portability benchmark.
Further model tuning informed by prices-v2 must treat it as regression data and
use another untouched suite for a new independent claim.
