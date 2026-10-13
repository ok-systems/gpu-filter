# Public parsing API

This package coordinates the reusable parsers and inference runtimes. It owns API
validation, backend selection, result formatting, model downloads and caching.
Neural computation stays in `model-cpu`/`model-webgpu`; semantic decoding stays in
`parser-model`; catalogue matching stays outside this package.

## Start with parse.ts

```ts
const request = validateRequest(query, options);
const startedAt = performance.now();
const execution = await executeBackend(request, startedAt);
return formatOutput(request, execution, startedAt);
```

`index.ts` only exports this function and the existing public types.

## Follow the responsibilities

| File | Responsibility |
| --- | --- |
| `types.ts` | Public options, diagnostics, source spans, metadata and response types |
| `request.ts` | Validate caller arguments, resolve defaults and check model input limits |
| `backends.ts` | Execute rules or the learned path: preflight → load → predict → decode |
| `output.ts` | Assemble completed or stopped responses and total parse timing |
| `source-spans.ts` | Map token roles to filter fields and merge whitespace-adjacent spans |
| `diagnostics.ts` | Format parser issues, baseline notices and backend failure messages |
| `model-assets.ts` | Read files/fetch URLs, validate manifests, verify hashes and share downloads |
| `model-loader.ts` | Cache CPU/GPU runtimes and recreate an unhealthy GPU instance |

Backend execution returns either an analysis with model/timing metadata, or a
stopped result with a diagnostic. Output formatting turns this into the public
response. It does not run parsers or infer backend success from the requested option.

## Behavior to preserve

- `auto` runs rules and includes the baseline notice. Explicit model requests never
  fall back to rules or another inference runtime.
- Empty/oversized model inputs stop before downloading assets or claiming inference.
- Initialization and inference failures have distinct diagnostics, empty filters,
  null backend/model, and total parse time only.
- Successfully executed queries retain actual backend metadata even when decoding
  requires clarification. Diagnostics retain original UTF-16 offsets.
- `modelLoadMs` includes model preflight and loading. `inferenceMs` covers prediction;
  semantic decoding and output formatting contribute to `parseMs`.
- CPU and GPU share verified assets. Failed downloads/initializations can be retried.
  A lost/disposed GPU instance is released before the loader replaces it.

Known asset URLs stay in `model-assets.ts` so Vite can rewrite them. Source Node
execution reads disk files; built libraries can fetch embedded asset URLs, and the
static demo fetches emitted assets.

## Verification

Run `npm run check` and `npm run build`. `/gpu-validation.html` checks real browser
logit/parser parity, concurrent calls and disposal/recreation. Refactoring results
are recorded separately in `models/tiny-filter/gpu-filter-refactor-validation.json`;
they are regression/equivalence checks, not independent accuracy measurements.
