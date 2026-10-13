# Learned CPU parser

The current export is 0.6.1, stored in `models/tiny-filter/`.

`packages/model-cpu` executes the exported embedding → Conv1d/ReLU →
Conv1d/ReLU → linear classifier using typed arrays. Weights are loaded as
little-endian float32 and checked for size, SHA-256, architecture, labels, tensor
shapes/offsets, and finite values. Accumulation uses JavaScript numbers, with
float32 buffers at layer boundaries. Reference-logit differences are expected
at floating-point precision; export fixtures are checked against the recorded PyTorch logits and label IDs.

`packages/parser-model` converts predicted BIO spans into the shared filter
contract. It resolves only complete, exact aliases/named colors; parses prices
in integer cents; checks conflicting facets and numeric shoe sizes; and requires
every token to be accounted for. It does not call the rules parser. Unknown
embedding IDs, orphan `I` labels, and token probabilities below 0.8 require
clarification. This threshold is a conservative heuristic, not a calibrated
confidence guarantee. Filler tokens cannot silently swallow known facet words.

Explicit guards reject unsupported negation, OR across clauses, subjective pricing, and currency
conversion independently of model labels. Negation/OR/conversion reject the
whole request without extracting positive filters. Other rejected requests may
expose partial filters for inspection; callers must only match `status: "ok"`.
Error offsets refer to the original UTF-16 query. Unsupported diagnostic scope
and codes can differ from the rules baseline.

## Assets and API

Call `parse(query, { backend: "cpu" })` to execute the model. The default/`auto`
backend remains rules while model coverage expands; it never silently invokes
CPU or GPU. [Explicit WebGPU is now implemented](webgpu-parser.md). Empty queries
and requests over 128 tokens or 8,192 UTF-16 code units are rejected before
loading/inference, with backend null.

The model loader caches a shared load promise and retries after a load failure.
Node source execution reads local files; Vite resolves known model URLs to local
browser assets. The static demo loads manifest/weights on first CPU use. The ESM
library build embeds both as data URLs, so the built package is self-contained.
Neither path sends queries to a server. Browser loading uses Web Crypto and
requires a secure context (localhost or HTTPS).

`model.downloadBytes` counts the raw manifest and 72,340 weight bytes, not
the ESM bundle's encoded/compressed transfer size. `modelLoadMs` includes initial
loading/validation or the wait for the shared cached promise; `inferenceMs`
includes tokenization, CPU forward pass, argmax and probabilities, excludes
decoding/matching. `parseMs` includes the entire parse call. These are CPU wall
times, not GPU timings or a performance benchmark.

The vocabulary is fixed by training. `namedColors` supplies exact value semantics
for predicted color spans, but cannot teach new embeddings. Unknown names can
require clarification even if supplied in this option. Broad groups need no
catalog configuration; exact named colors require caller injection.

## Evaluation

Run `npm run evaluate:cpu`, or add `-- --write` to regenerate the tracked report
at `models/tiny-filter/cpu-evaluation.json`. The script uses the 50 handwritten
queries excluded from training, compares complete filters and diagnostic codes,
and reports supported coverage, blocked unsupported requests, and wrong accepted
answers separately. It exits nonzero on a wrong accepted answer or an accepted
unsupported request. This is a development validation suite, not a blind test.

Current recorded results are in `models/tiny-filter/cpu-evaluation.json` and
`benchmarks/query-understanding/results/`. These assistant-authored development
and regression targets do not establish general real-user accuracy. Supported
lists and prices are described in [facet lists](facet-lists.md) and the
[price grammar](../training/grammar.md).
