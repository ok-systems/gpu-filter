# Shared model contract and inference helpers

Both CPU and WebGPU use these pure TypeScript operations. `src/index.ts` keeps
the existing import surface and lists the responsibilities in execution order.

| File | Responsibility |
| --- | --- |
| `types.ts` | Exported model manifest and token prediction types |
| `manifest.ts` | Validate the supported export format and tensor layout |
| `weights.ts` | Read little-endian float32 weights and reject non-finite values |
| `encoder.ts` | Tokenize queries, map words/numbers to IDs and enforce input limits |
| `predictions.ts` | Validate logits, select token labels and compute confidence |

## Read manifest validation from top to bottom

`validateManifest()` checks:

1. Metadata: format version, identity, float32 encoding and weight hash format.
2. Architecture: the embedding/convolution/classifier network this runtime supports.
3. Token contract: tokenizer, vocabulary, special IDs and original-offset convention.
4. Labels: the exact BIO label sequence for contract version 1 or 2.
5. Tensor layout: expected dimensions, unique names and consecutive byte ranges.
6. Totals: declared file size and parameter count agree with those byte ranges.

`nextByteOffset` is where the next tensor must begin. `seenTensorNames` prevents
repeated tensors. `expectedByteLength` is the tensor's parameter count multiplied
by four bytes per float32 value. `totalWeightBytes` is checked against the manifest.

Validation returns the original manifest without changing it. The loader separately
verifies the actual file's SHA-256; manifest validation checks the hash's format.

## Follow a query

`createEncoder()` produces original-offset tokens and vocabulary IDs. Numeric
spellings share the `<number>` ID; their original values remain in the tokens.
Both runtimes return one score per token and label. `predictionsFromLogits()` selects
the highest-scoring label and calculates its softmax probability. The probability
is a model confidence score, not a calibrated correctness guarantee. Semantic
filter decoding remains in `packages/parser-model`.

`npm run check` verifies schema rejection, earlier contract support, CPU/PyTorch
parity, parser behavior and benchmark integrity. Actual GPU parity is checked
through the demo's `/gpu-validation.html` harness.

Browser regression record: `models/tiny-filter/model-shared-refactor-validation.json`.
