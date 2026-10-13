# Query-understanding benchmarks

Frozen targets live in `suites/`; retained current-model measurements live in
`results/`. Filenames use descriptive names while original frozen IDs and JSON
bytes remain unchanged. `paths.ts` maps those IDs to files. The price suites are
`prices-original` (initial price grammar) and `prices` (separate later freeze).
Other suites are `shopping`, `catalog-colors`, `phrasing`, and `mixed-facets`.

```sh
npm run test:benchmarks
npm run benchmark:queries -- --suite=shopping --candidate=0.6.1
npm run benchmark:queries -- --suite=prices --candidate=0.6.1
```

Tests validate grading and frozen integrity without measuring accuracy. Explicit
benchmark commands measure accuracy and write results. `--gate-acceptance` rejects
wrong/unsupported acceptance or runtime failures. `--candidate` must match active
model metadata. Without it, the model weights must match the suite's freeze record;
that original record alone does not make a repeated evaluation independent.

Targets are predominantly assistant-authored, not human-independent labels or
real-user traffic; the mixed-facet suite includes the user's motivating query.
Findings that informed implementation make subsequent evaluations regression
checks. New independent claims need new untouched targets frozen before inference.
Never convert targets into training labels; reserve normalized query hashes.

`freeze.ts --suite=<new-name>` refuses overwriting a frozen suite, audits all
current generated splits and development fixtures for exact overlap, records
hashes/provenance, and reserves query hashes. Existing freeze records retain their
historical audits, including paths of now-removed intermediate datasets. Current
source/runtime behavior can differ from historical targets; retain those targets
and report contract differences rather than relabeling them.
See [price provenance](price-analysis.md) and [mixed facets](mixed-facets-analysis.md).
