# Public parse API

`packages/gpu-filter` is the local importable package. It exports async `parse`
and public types. `npm run build:api` produces ESM plus TypeScript declarations.
The workspace links it as `gpu-filter`; it is not published to npm yet.

```ts
import { parse } from "gpu-filter";

const result = await parse("Charcoal Heather joggers under $120", {
  backend: "rules",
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
| `model` | `null` now; reserved identity/version/parameter count/download size metadata |
| `timing.parseMs` | Parse call wall time, including baseline setup; not GPU execution time |

Error diagnostics prevent automatic product matching. Information about the
auto backend does not. Offsets are half-open UTF-16 ranges: `query.slice(start,
end)` gives the source phrase. Repeated identical phrases retain separate
diagnostic offsets. Spans group adjacent tokens with the same role. Ignored words
and problematic phrases may appear without a filter field.

## Backend behavior

There is **no trained model in this version**.

- `rules`: deterministic parser, actual backend `rules`, model `null`.
- `auto`: currently uses rules with explicit `rules-baseline` information.
- `cpu` or `webgpu`: status `unavailable`, backend `null`, empty filters/spans,
  and an error explaining that the model runtime is not implemented. No device
  is requested, weights loaded, or inference performed.

Future CPU and GPU implementations must use the exported trained model, preserve
the output fields, and report actual backend and model metadata. Explicit GPU
selection must fail transparently when it cannot run. Any automatic fallback
must remain visible through backend reporting and diagnostics.

The rules library's JS download size is not model size. Its timings are not
learned CPU or GPU inference benchmarks.

## Demo composition

The demo imports `parse` by package name. On `status === "ok"`, filters go to
`matchCatalog`; otherwise results are withheld. UI code lives in `apps/demo`,
catalog projection in its Vite config, and parsing in library packages. A learned
backend can later replace rules without moving product matching into the model.
