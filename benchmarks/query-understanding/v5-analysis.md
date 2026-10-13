# V5 phrasing improvements

The rules empty-intent guard is fixed. Filler-only requests now require
clarification and the search composition returns no products. Explicit structured
empty filters remain valid; only unrecognized natural-language intent is blocked.
The model's confidence threshold and strict semantic guards remain unchanged.

## Regression results informed by v4 findings

V4 benchmark findings guided this milestone, so these are regression comparisons,
not new independent measurements. All original v4 result files remain unchanged.

| Check | V4 | V5 |
| --- | ---: | ---: |
| Existing-concept shopping queries: exact filters | 81/120 | 120/120 |
| Broader-language shopping queries: exact filters | 0/60 | 0/60 |
| Shopping clarification cases correctly rejected | 70/70 | 70/70 |
| Exact catalogue-color queries: exact filters | 6/10 | 10/10 |
| Learned incorrect accepted answers | 0 | 0 |

[Shopping regression](results/shopping-v1-v0.5.0/summary.md) and
[colour regression](results/catalog-colors-v1-v0.5.0/summary.md) include expected
and actual filters, diagnostics, source spans and catalogue variant comparisons.
Rules now reject `Please show me some.`. Their remaining acceptance of the long
black list reflects a different input-length capability from the learned model.

## Untouched phrasing suite

`phrasing-v2` has 40 parse targets and 20 clarification targets, authored before
v5 inference. Its manifest and baseline weights were frozen before evaluation.
An audit found no exact nonempty query overlap in the available v1-v5 generated
splits or prior development fixture files. Exact query hashes are reserved for
future generation. These assistant-authored targets test neutral words, punctuation,
currency names/codes and constraint preservation; they are not real-user traffic
or independently human-labelled targets.

V5 parses **40/40** with exact filters and correctly rejects **20/20**, with no
incorrect acceptance or runtime failure. See [fresh results](results/phrasing-v2-v0.5.0/summary.md).
Targets were not used to train or select the model. Similar concepts and language
structures remain shared with training; this limited suite does not establish
coverage for unseen color words, arbitrary typos, price paraphrases or new intent.

## Next work

The earlier broader-language cohort remains unimplemented. Add two-sided price
clauses and common explicit price paraphrases as a separate contract/grammar and
training milestone. General typo handling needs its own ambiguity policy. The
benchmark is now a regression asset; any further tuning informed by phrasing-v2
requires another untouched suite for a new independent accuracy claim.

Performance/device measurements remain in the separate benchmarks/performance
area; these quality results are not GPU speed claims. Demo polish remains separate
from parser/training work.
