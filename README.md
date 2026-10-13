# gpu-filter

Turn natural-language clothing searches into structured filters with a small
model running in the browser. The current baseline includes the shared filter
contract, an importable async API, a rules parser with source spans, handwritten
evaluation queries, deterministic catalog matching, and a local browser demo.
A tiny trained token classifier now runs locally through CPU and WebGPU backends
of the public API and demo, with native WGSL for every learned GPU operation.

## Layout

```text
data/vuori-catalogue/        Captured product data and its Python importer
data/vuori-catalogue/expanded/ Expanded source capture and derived gift/material corpus
data/training/              Synthetic dataset manifest and labeled samples
training/                   Dataset generator and offline PyTorch trainer
models/tiny-filter-v1/      Learned weights, tensor contract, parity, and report
models/tiny-filter-v6.1/    Active price model; earlier versions retained for comparison
packages/core/src/          Shared filter types, validation, and pure matcher
packages/catalog-vuori/src/ Source-specific catalog adapter and field mappings
packages/tokenizer/src/     Text tokens, normalization, and original offsets
packages/parser-rules/src/  Rules baseline and explicit vocabulary/aliases
packages/model-cpu/src/     Typed-array forward pass for exported learned weights
packages/model-shared/src/  Model contract, tensor checks, encoding and predictions
packages/model-webgpu/src/  Native WGSL forward pass and GPU resource lifecycle
packages/parser-model/src/  Model span decoding and strict validation
packages/search/src/        Parser-independent query-to-catalog composition
packages/gpu-filter/src/    Public async parse API and truthful backend reporting
apps/demo/                 Vite browser playground and build-time data projection
benchmarks/query-understanding/ Frozen query targets, evaluation code, reports and analysis
benchmarks/performance/     Future controlled timing and device benchmarks
apps/demo/gpu-validation.html Browser-run GPU/CPU/PyTorch parity checks
tests/fixtures/queries.json 50 handwritten parser targets with expected issues
tests/                     Core behavior and real-snapshot integration checks
scripts/search-catalogue.ts Structured-filter CLI example
scripts/search-query.ts     Natural-language CLI with token-role inspection
scripts/evaluate-rules.ts   Exact-filter-and-issue baseline evaluation
scripts/evaluate-cpu.ts     Learned end-to-end coverage and rejection evaluation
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
npm run dev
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

`npm run dev` serves the browser demo at `http://127.0.0.1:5173/` with product
cards, examples, filter chips, source spans, diagnostics, and JSON inspection.

## Library API

Build the local workspace package with `npm run build:api`, then import it by
its final package name:

```ts
import { parse } from "gpu-filter";

const result = await parse("cotton gifts under $100", {
  backend: "webgpu",
  currency: "USD",
});

console.log(result.filters);
console.log(result.diagnostics);
console.log(result.spans);
console.log(result.backend);
```

This local/private package has not been published to npm. Explicit `cpu` runs
the trained model with model metadata and inference timing. Explicit `webgpu`
runs the same learned layers in WGSL in a supporting browser; capability or
inference failures are reported with no hidden fallback. Default `auto` selects
rules with an informational diagnostic while model coverage expands. Node
callers should select CPU in this environment.
See [the public contract](docs/public-api.md).

`npm run build` builds the ESM library with declarations and the static demo.
The demo defaults to WebGPU inference and includes a generic catalog projection; raw snapshots and the Python
importer stay outside browser assets.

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

1. Expand independent evaluation and handling of unseen vocabulary/qualifiers.
2. Quantization and numerical validation of the smaller model.
3. Measured CPU/GPU benchmarks and broader browser/device verification.

The offline training milestone is documented in [training/README.md](training/README.md).
CPU behavior and evaluation are documented in [docs/cpu-parser.md](docs/cpu-parser.md).
WebGPU behavior and verification are documented in [docs/webgpu-parser.md](docs/webgpu-parser.md).
Run `npm run evaluate:cpu` to inspect exact filters, coverage gaps, and blocked requests.
Gift/material v2 training and matching use the 753-style expanded capture; see
[docs/gift-material-training.md](docs/gift-material-training.md). The original
100-style source and v1 weights remain reproducible comparison artifacts.

Keep synthetic training data separate from `tests/fixtures/queries.json`; the
handwritten suite is an evaluation set, not training input.

Conversational phrasing and color alternatives: [guide](docs/conversational-filters.md).

Variable-length colors, categories and material alternatives: [guide](docs/facet-lists.md).

Fresh query evaluation: `npm run benchmark:queries`. See
[benchmark findings](benchmarks/query-understanding/analysis.md) and
[directory boundaries](benchmarks/README.md). Training targets, app code and
benchmark targets/results stay in separate areas.

V5 phrasing improvements: [training notes](training/v5.md) and
[regression/fresh evaluation](benchmarks/query-understanding/v5-analysis.md).
For the active candidate use `npm run benchmark:queries -- --candidate=0.5.0`;
for the untouched phrasing suite use `npm run benchmark:queries -- --suite=phrasing-v2`.

Explicit price comparisons and ranges: [training/grammar](training/v6.md),
[regression and untouched evaluation](benchmarks/query-understanding/v6-analysis.md).
Active regression command: `npm run benchmark:queries -- --candidate=0.6.1`.
Untouched price check: `npm run benchmark:queries -- --suite=prices-v2`.
