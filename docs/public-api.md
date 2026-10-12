# Public parse API

`packages/gpu-filter` is the local importable package. It exports async `parse`
and public types. `npm run build:api` produces ESM plus TypeScript declarations.
The workspace links it as `gpu-filter`; it is not published to npm yet.

```ts
import { parse } from "gpu-filter";

const result = await parse("Charcoal Heather joggers under $120", {
  backend: "cpu",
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
| `model` | CPU model identity/version/parameter count/raw asset bytes; otherwise `null` |
| `timing.parseMs` | Entire parse call wall time; not GPU execution time |
| `timing.modelLoadMs` | CPU model load/validation or cached promise wait |
| `timing.inferenceMs` | CPU tokenization, forward pass and prediction; excludes decoding/matching |

Error diagnostics prevent automatic product matching. Information about the
auto backend does not. Offsets are half-open UTF-16 ranges: `query.slice(start,
end)` gives the source phrase. Repeated identical phrases retain separate
diagnostic offsets. Spans group adjacent tokens with the same role. Ignored words
and problematic phrases may appear without a filter field.

## Backend behavior

The exported trained model now runs locally through the TypeScript CPU runtime.

- `rules`: deterministic parser, actual backend `rules`, model `null`.
- `auto`: currently uses rules with explicit `rules-baseline` information.
- `cpu`: runs the trained model, decodes predicted spans, and reports actual
  backend/model metadata. Uncertain or unsupported expressions require
  clarification; no rules fallback occurs. Weights load once and are checked
  for integrity. Loading failures return `unavailable` with backend/model null.
- `webgpu`: status `unavailable`, backend `null`, empty filters/spans,
  and an error explaining that the GPU runtime is not implemented.

Future GPU implementations must use the exported trained model, preserve
the output fields, and report actual backend and model metadata. Explicit GPU
selection must fail transparently when it cannot run. Any automatic fallback
must remain visible through backend reporting and diagnostics.

The rules library's JS download size is not model size. Its timings are not
learned CPU or GPU inference benchmarks.

CPU queries are limited to 128 tokens and 8,192 UTF-16 code units. Oversized
requests require clarification before inference. The learned vocabulary is
fixed: injecting named colors does not add new embeddings. The standalone ESM
build embeds model assets; the demo loads local asset URLs on first CPU use.
See [CPU behavior and measured coverage](cpu-parser.md) for confidence checks,
asset sizes, evaluation results, and known gaps.

## Demo composition

The demo imports `parse` by package name. On `status === "ok"`, filters go to
`matchCatalog`; otherwise results are withheld. UI code lives in `apps/demo`,
catalog projection in its Vite config, and parsing in library packages. A learned
backend can later replace rules without moving product matching into the model.
