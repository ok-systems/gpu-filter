# Mixed color/category enumeration

The shared list scope now treats AND, OR and commas within a contiguous identified
color or category list as alternatives. Different facets combine with AND on the
same colorway/variant. Material AND still means every material; mixed material
AND/OR, price OR and alternatives across whole clauses remain unsupported.

The model stays at v0.6.1 with unchanged weights and confidence thresholds.
Model BIO predictions identify spans, and the shared decoder validates scope;
the learned path never invokes the rules parser. No training data or labels were
changed. Runtime code is in packages/parser-rules/src/facet-lists.ts; app build
projection and development fixtures are separate from frozen targets.

The new mixed-facets-v1 suite was frozen before evaluation and audited against
21 generated training split files and existing development fixtures with zero
exact overlaps. Its normalized hashes are reserved for future generators. It
includes the user's motivating query and assistant-authored variations; these
are targeted correctness checks, not independently human-labelled traffic.

Both CPU and rules achieve 8/8 exact supported parses and 6/6 correct
clarifications, with zero incorrect accepted answers. Catalogue variant sets
match the explicit target filters. See
[results](results/mixed-facets/summary.md).

Frozen targets remain unchanged; older models and reports are recoverable from Git history. Development
fixture list-19 and conversation-19 now expect color alternatives. Frozen
phrasing-v2 case phrasing-56 (green AND red jackets) expected rejection under the
old contract; it is superseded and omitted explicitly from current browser
safety validation rather than relabelled. Any future run against unchanged old
targets must describe this contract difference, not claim every old negative
still passes. The new suite is the measurement for the expanded semantics.

The browser validation also runs the 14 new targets alongside the applicable
previous development/price/phrasing targets and extended lists. It is a
single-device correctness check, not a performance or portability benchmark.
The browser report is kept beside these results so historical model validation
reports are preserved. Changes informed by these targets require subsequent
regression reporting and a new untouched suite for independent claims.

Production browser validation on Apple Metal 3 passed all 13 checks with full
CPU/GPU output parity on 286 development/suite queries plus 3 extended lists.
The motivating query returned 129 matching catalogue styles on WebGPU.
`npm run check` passes 122 runtime tests and 7 benchmark grading/integrity tests;
the API and demo production builds pass. These checks did not retrain the model.
