# gpu-filter

Turn natural-language clothing searches into structured filters with a small
model running in the browser. The first milestone establishes the shared filter
contract, handwritten evaluation queries, and deterministic catalog matching.
Natural-language parsing, model training, WebGPU inference, and the demo UI are
the next stages; they are not implemented yet.

## Layout

```text
data/vuori-catalogue/        Captured product data and its Python importer
packages/core/src/          Shared filter types, validation, and pure matcher
packages/catalog-vuori/src/ Source-specific catalog adapter and field mappings
tests/fixtures/queries.json 50 handwritten parser targets with expected issues
tests/                     Core behavior and real-snapshot integration checks
scripts/search-catalogue.ts Structured-filter CLI example
docs/filter-contract.md    Semantics and supported vocabulary
```

The core imports no Vuori data, Node APIs, model code, or UI code. The adapter
projects the stored snapshot into a smaller generic catalog, without modifying
the original. Future parsers produce the same `ParseResult`; inference backends
and the demo can be added independently.

## Run

Use Node.js 22.18+ (native TypeScript support) and npm:

```sh
npm ci
npm run check
npm run search:catalogue
```

The default search finds available men's black joggers under $120. Supply an
explicit filter as JSON to try another search:

```sh
npm run search:catalogue -- '{"categories":["leggings"],"genders":["womens"],"sizes":["M"]}'
```

The CLI returns matching styles, colorway/variant counts, and a representative
variant's price, image, and product link. It accepts **structured filters**, not
natural-language input. The matcher requires no network calls; images are remote
references inherited from the snapshot.

## Validation

`npm run check` runs strict TypeScript checking and Node's test runner. Checks
cover cross-variant false positives, stock status, exact price boundaries,
currency mismatches, feature conjunction, color-name/group differences, and
representative result consistency. Integration checks preserve all 3,859 source
variants and validate all handwritten filter targets. Those fixtures become
parser accuracy tests once a parser exists; validating their schema is not a
claim that natural-language parsing already works.

## Next stages

1. Rules parser and tokenizer with source offsets; evaluate against handwritten
   targets, including unsupported/ambiguous phrases.
2. Minimal browser demo showing filters and matching products.
3. Synthetic training generator and tiny PyTorch token classifier.
4. Exported model and TypeScript CPU inference with numerical parity checks.
5. WGSL/WebGPU inference, quantization, and measured CPU/GPU benchmarks.

Keep synthetic training data separate from `tests/fixtures/queries.json`; the
handwritten suite is an evaluation set, not training input.
