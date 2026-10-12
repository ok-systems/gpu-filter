# gpu-filter

Turn natural-language clothing searches into structured filters with a small
model running in the browser. The current baseline includes the shared filter
contract, a rules parser with token offsets, handwritten evaluation queries, and
deterministic catalog matching. Model training, WebGPU inference, and the demo
UI are the next stages; they are not implemented yet.

## Layout

```text
data/vuori-catalogue/        Captured product data and its Python importer
packages/core/src/          Shared filter types, validation, and pure matcher
packages/catalog-vuori/src/ Source-specific catalog adapter and field mappings
packages/tokenizer/src/     Text tokens, normalization, and original offsets
packages/parser-rules/src/  Rules baseline and explicit vocabulary/aliases
packages/search/src/        Parser-independent query-to-catalog composition
tests/fixtures/queries.json 50 handwritten parser targets with expected issues
tests/                     Core behavior and real-snapshot integration checks
scripts/search-catalogue.ts Structured-filter CLI example
scripts/search-query.ts     Natural-language CLI with token-role inspection
scripts/evaluate-rules.ts   Exact-filter-and-issue baseline evaluation
docs/filter-contract.md    Semantics and supported vocabulary
docs/rules-parser.md       Rules grammar, configuration, and limitations
```

The core imports no Vuori data, Node APIs, model code, or UI code. The adapter
projects the stored snapshot into a smaller generic catalog, without modifying
the original. Both synchronous and asynchronous parsers can supply the same
`ParseResult` to the search layer; inference backends and the demo can be added
independently. Rules and tokenizer modules import no data files or Node APIs.

## Run

Use Node.js 22.18+ (native TypeScript support) and npm:

```sh
npm ci
npm run check
npm run search:catalogue
npm run search:query -- 'black joggers under $120'
npm run evaluate:rules
```

The default search finds available men's black joggers under $120. Supply an
explicit filter as JSON to try another search:

```sh
npm run search:catalogue -- '{"categories":["leggings"],"genders":["womens"],"sizes":["M"]}'
```

Both search CLIs return matching styles, colorway/variant counts, and a
representative variant's price, image, and product link. `search:catalogue`
accepts structured JSON; `search:query` accepts natural language and also shows
filters, token roles/offsets, and issues. Queries with issues return
`needs-clarification`, no results, and CLI exit code 2. The matcher requires no
network calls; images are remote references inherited from the snapshot.

## Validation

`npm run check` runs strict TypeScript checking and Node's test runner. Checks
cover cross-variant false positives, stock status, exact price boundaries,
currency mismatches, feature conjunction, color-name/group differences, and
representative result consistency. Integration checks preserve all 3,859 source
variants and evaluate all 50 handwritten filter-and-issue targets. Additional
tests exercise new combinations, Unicode offsets, money precision, and blocked
searches. `evaluate:rules` reports exact matches on the handwritten development
suite. The baseline was built against that suite; this is not an independent
generalization measurement or trained-model accuracy claim.

## Next stages

1. Minimal browser demo showing filters, token roles, issues, and matching products.
2. Synthetic training generator and tiny PyTorch token classifier.
3. Exported model and TypeScript CPU inference with numerical parity checks.
4. WGSL/WebGPU inference, quantization, and measured CPU/GPU benchmarks.

Keep synthetic training data separate from `tests/fixtures/queries.json`; the
handwritten suite is an evaluation set, not training input.
