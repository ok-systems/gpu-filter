# Local WebGPU model inference

The active v0.2.0 model adds gift/material labels and uses manifest-driven output
dimensions. Historical v1 metrics below remain comparison evidence. Current
results live in `models/tiny-filter-v2/webgpu-evaluation.json` and the v2 guide
at `docs/gift-material-training.md`.

```ts
import { parse } from "gpu-filter";

const result = await parse("men’s black joggers under $120", {
  backend: "webgpu",
  currency: "USD",
});
console.log(result.backend);     // "webgpu" when inference succeeds
console.log(result.filters);
console.log(result.diagnostics);
console.log(result.spans);
console.log(result.model);
```

`packages/model-webgpu` runs every learned operation in WGSL: embedding lookup,
two width-3 Conv1d/ReLU layers, and the final linear classifier. Tokenization,
argmax/probabilities, and deterministic span-to-filter validation use the same
shared code as CPU. There is no inference server or runtime ML framework.
The exported 13,225 float32 parameters are uploaded directly; quantization is a
later milestone. Known model URLs are bundled exactly as for CPU.

## Runtime boundaries

- `packages/model-shared`: model contract, tensor validation, numeric-token
  normalization, input limits, encoding, and prediction interpretation.
- `packages/model-cpu`: synchronous typed-array forward pass/reference.
- `packages/model-webgpu`: device lifecycle, WGSL, GPU buffers and dispatches.
- `packages/parser-model`: strict semantic decoding shared by learned backends.
- `packages/gpu-filter`: async API, asset caching/integrity and truthful results.
- `apps/demo/gpu-validation.html`: explicit browser-run validation harness.

One device, trained-weight buffer, bind-group layout, and three compute pipelines
are cached. A forward pass dispatches embedding, convolution twice, then the
classifier, followed by logit readback. Each query owns fresh IDs, intermediate
outputs, uniform parameters, and a staging buffer. They are destroyed after
readback or failure. Out-of-range neighbor positions are zero at each layer;
there is no materialized batch padding to leak into short queries.

Concurrent requests queue on the model so GPU error scopes cannot interfere.
IDs are copied before queuing. Invalid requests do not poison the queue.
Compilation messages, validation/out-of-memory scopes, device loss and non-finite
outputs are checked. A lost/disposed runtime is discarded by the public loader;
the next call tries a new device. There is no retry or fallback inside a failed
query. Initialization failures destroy the device; disposal also frees weights.

## Availability and reporting

WebGPU requires a supporting browser in a secure context (HTTPS or localhost).
The runtime requests a low-power adapter without optional features. It rejects
an adapter reported as a software fallback. This Node setup has no native
WebGPU device; use `backend: "cpu"` for local Node inference.

Explicit `webgpu` returns `unavailable`, backend/model null, empty filters/spans,
and a diagnostic if capability, initialization, or inference fails. No CPU or
rules result is substituted. `backend-unavailable`, `gpu-initialization-failed`,
`gpu-device-lost`, `gpu-inference-failed`, and generic model-loading failures
describe different failure stages. A failed forward pass may have submitted GPU
work, but returns no successful backend/result. Empty and oversized requests
require clarification before loading or inference, also with backend null.

`auto` remains the rules baseline while model coverage expands. The playground
defaults to explicit WebGPU and offers CPU/rules as manual choices. Metadata
identifies the actual backend and trained model. `inferenceMs` is wall time for
tokenization, queued work, GPU submission/compute/readback, and predictions; it
is not pure GPU execution time. No speed advantage is claimed. Model asset size
is the same 59,742 raw bytes as CPU, independent of shader/API bundle size.

## Browser verification

Run `npm run dev`, open `http://127.0.0.1:5173/gpu-validation.html`, and click
**Run GPU validation**. The same page is included in the static build. It checks:

1. All exported PyTorch logits and argmax IDs within floating-point tolerance.
2. CPU parity for empty, short, Unicode, numeric, unknown and 128-token inputs.
3. Concurrent submissions, mutable queued inputs, and recovery after bad IDs.
4. Complete status, filters, diagnostic text/offsets and source-span equality
   with CPU for all 50 handwritten development queries.
5. Rejection of empty/oversized requests without claiming GPU inference.
6. Disposal, failure of the old runtime, and recreation through the public API.

The tracked `models/tiny-filter-v1/webgpu-evaluation.json` records the verified
browser/adapter, model and shader hashes, checks, and numerical differences.
On the Apple Metal-3 adapter, maximum absolute GPU/CPU and GPU/PyTorch logit
differences were 0.0000076294; all 50 complete API outputs agreed with CPU.
This is one browser/adapter, not a cross-browser portability or performance
benchmark. Device recreation uses explicit disposal, not a real driver failure.

GPU execution preserves existing model limitations: 32/39 supported handwritten
queries accepted with exact filters, 7 blocked, all 11 unsupported queries
blocked, and no incorrect accepted answer in that suite. See
[the CPU coverage report](cpu-parser.md) for the seven supported rejections.
Broader training/evaluation, quantization, and measured CPU/GPU performance are
the next stages.

Implementation references: [WebGPU API/type definitions](https://gpuweb.github.io/types/interfaces/GPUDevice)
and [WGSL specification](https://www.w3.org/TR/WGSL/).
