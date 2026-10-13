# Readable WebGPU inference

Start with `src/index.ts`. Setup follows four steps:

```ts
const model = validateManifest(manifest);
const weights = readWeights(model, bytes);
const context = await WebGpuContext.create(gpu);
const program = await ModelProgram.create({ context, manifest: model, weights, shader });
return new ModelRuntime(context, program, model);
```

The entry point also releases resources if setup fails. The public API remains
`createWebGpuModel()`, returning `predict()`, `forward()`, `usable`, `adapterInfo`
and synchronous `dispose()`.

## Follow one query

`ModelRuntime.predict()` encodes a sentence, awaits `forward()` and converts its
scores to labeled tokens. `forward()` snapshots the caller's IDs and queues the
whole operation, so concurrent queries cannot interfere with device error scopes.
Empty input skips GPU work; invalid IDs are rejected without poisoning the queue.

`InferenceRun.execute()` shows the actual network and transfer sequence:

```ts
this.allocateBuffers();
this.uploadTokenIds();
// Create the command encoder.
this.recordEmbedding();
this.recordConvolution("conv1");
this.recordConvolution("conv2");
this.recordClassifier();
this.recordOutputCopy();
this.submit();
return await this.readLogits();
```

Each record method adds a compute pass to the command encoder. Nothing executes
until `submit()`. Readback waits for the scores, copies them out of mapped GPU
memory and unmaps the buffer. A `finally` block destroys all temporary buffers,
including partially allocated ones on failure.

## Responsibilities and ownership

| File | Owns or handles |
| --- | --- |
| `webgpu-context.ts` | Hardware adapter/device, health, paired GPU error scopes, device disposal |
| `model-program.ts` | Persistent weights, shader compilation, named pipelines and layer dimensions/offsets |
| `inference-run.ts` | One query's temporary buffers, layer dispatches, submission and score readback |
| `model-runtime.ts` | Encoding, serialized requests, score interpretation and public lifecycle |
| `shader.ts` | Embedding, width-three convolution/ReLU and classifier mathematics |
| `types.ts`, `errors.ts` | Contracts and diagnostic error codes |

Both convolutions share the same compute pipeline but use different weights and
input widths. Byte offsets in the export become float offsets for WGSL indexing.
Binding order and the 64-invocation workgroup size are documented beside their CPU
setup. Layer widths come from the validated manifest.

Disposing the runtime releases persistent weights and its device. Requests still
queued reject; in-flight failures release their temporary resources. The public
model loader can recreate a lost or disposed runtime.

## Validation

`npm run check` covers runtime behavior, failure cleanup and benchmark integrity.
Run `/gpu-validation.html` in a real browser for PyTorch/CPU logit parity, full
parser output agreement, concurrent input isolation and disposal/recreation.
These are runtime regression checks, not an independent accuracy measurement.

Recorded browser regression results: `models/tiny-filter/webgpu-refactor-validation.json`.
