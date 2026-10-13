# Public parse API

`packages/gpu-filter` is the local importable package. It exports async `parse`
and public types. `npm run build:api` produces ESM plus TypeScript declarations.
The workspace links it as `gpu-filter`; it is not published to npm yet.

```ts
import { parse } from "gpu-filter";

const result = await parse("Charcoal Heather joggers under $120", {
  backend: "webgpu",
  currency: "USD",
  namedColors: ["Charcoal Heather"],
});
```

## Inputs

- `query`: original text. Offsets refer to this exact string.
- `backend`: `auto` (default), `rules`, `cpu`, or `webgpu`.
- `currency`: USD (default), EUR, or GBP for bare amounts; explicit currency in
  the query takes precedence.
- `namedColors`: optional source-specific vocabulary, supplied by callers.
  Broad color groups work without it; exact named colors require injection.

The v0.2.0 model added `gift: true` and `materials` filters. Gift eligibility
means an explicitly classified accessory variant priced strictly below $100 USD;
stock is checked separately. Materials are an AND list of evidenced presence on
one colorway, including components. Percentages, mandatory blends and organic/
recycled material qualifiers are not inferred. See [v2 semantics and training](gift-material-training.md).

No product data is bundled into the library. Parsing never filters products or
fetches catalog data; matching is a separate core operation.

## Output

| Field | Meaning |
| --- | --- |
| `status` | `ok`, `needs-clarification`, or `unavailable` |
| `filters` | Shared filter contract; may contain partial facets needing clarification |
| `diagnostics` | Codes, severity, messages, and source offsets where applicable |
| `spans` | Original text spans with roles, offsets, and associated filter fields |
| `backend` | Actual backend used, or `null` if none ran |
| `requestedBackend` | Caller selection, including `auto` |
| `model` | Learned model identity/version/parameter count/raw asset bytes; otherwise `null` |
| `timing.parseMs` | Entire parse call wall time; not GPU execution time |
| `timing.modelLoadMs` | Model load/validation, GPU initialization or cached promise wait |
| `timing.inferenceMs` | Tokenization, forward pass/readback and prediction; excludes decoding/matching |

Error diagnostics prevent automatic product matching. Information about the
auto backend does not. Offsets are half-open UTF-16 ranges: `query.slice(start,
end)` gives the source phrase. Repeated identical phrases retain separate
diagnostic offsets. Spans group adjacent tokens with the same role. Ignored words
and problematic phrases may appear without a filter field.

## Backend behavior

The exported trained model runs locally through TypeScript CPU or native WebGPU/WGSL.

- `rules`: deterministic parser, actual backend `rules`, model `null`.
- `auto`: currently uses rules with explicit `rules-baseline` information.
- `cpu`: runs the trained model, decodes predicted spans, and reports actual
  backend/model metadata. Uncertain or unsupported expressions require
  clarification; no rules fallback occurs. Weights load once and are checked
  for integrity. Loading failures return `unavailable` with backend/model null.
- `webgpu`: runs the learned operations in WGSL on the browser's adapter and
  shares CPU's strict span decoder. Missing capability, a reported software
  adapter, initialization failure or failed inference returns `unavailable`
  with backend/model null, empty filters/spans, and an explicit diagnostic.
  No CPU/rules fallback occurs. A lost runtime is recreated on the next call.

Both learned runtimes use the exported trained model and report actual backend
and model metadata. GPU inference timing includes submission, queuing and
readback; it is not pure GPU execution time or a performance benchmark.

The rules library's JS download size is not model size. Its timings are not
learned CPU or GPU inference benchmarks.

Learned queries are limited to 128 tokens and 8,192 UTF-16 code units. Empty and
oversized requests require clarification before inference with backend/model
null. The learned vocabulary is fixed: injecting named colors does not add new
embeddings. The standalone ESM build embeds model assets; the demo loads local
asset URLs on first learned-backend use.
See [CPU behavior and measured coverage](cpu-parser.md) for confidence checks,
asset sizes, evaluation results, and known gaps. [WebGPU behavior and validation](webgpu-parser.md)
describes GPU availability, resource ownership, and numerical parity.

## Demo composition

The demo imports `parse` by package name. On `status === "ok"`, filters go to
`matchCatalog`; otherwise results are withheld. UI code lives in `apps/demo`,
catalog projection in its Vite config, and parsing in library packages. Matching
stays independent of the selected parser and its inference runtime.

The v0.3.0 model added conversational phrasing, socks and adjacent color
alternatives. See [conversational filters](conversational-filters.md).

The v0.4.0 model added lists of colors/categories/materials and the
`materialsAny` field for alternatives. See [facet lists](facet-lists.md).

The v0.5.0 model broadened neutral words, punctuation and known currency
wording. Filler-only rules/auto searches now require clarification. Explicit
structured empty filters remain valid. See `training/v5.md`.

The active v0.6.1 model supports explicit price paraphrases and complementary
bounds joined by AND/BUT. Inclusive/exclusive semantics and currency/precision
checks are documented in `training/v6.md`. Price OR across clauses remains unsupported.
