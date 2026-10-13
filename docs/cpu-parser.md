# Learned CPU parser

The active model is now v0.2.0, with 21 labels for gift/material support. The
historical results below describe v1. See `docs/gift-material-training.md` and
`models/tiny-filter-v2/cpu-evaluation.json` for current semantics/results.

`packages/model-cpu` executes the exported embedding → Conv1d/ReLU →
Conv1d/ReLU → linear classifier using typed arrays. Weights are loaded as
little-endian float32 and checked for size, SHA-256, architecture, labels, tensor
shapes/offsets, and finite values. Accumulation uses JavaScript numbers, with
float32 buffers at layer boundaries. Reference-logit differences are expected
at floating-point precision; the three export fixtures have a maximum absolute
error of 0.0000076294 and identical argmax label IDs.

`packages/parser-model` converts predicted BIO spans into the shared filter
contract. It resolves only complete, exact aliases/named colors; parses prices
in integer cents; checks conflicting facets and numeric shoe sizes; and requires
every token to be accounted for. It does not call the rules parser. Unknown
embedding IDs, orphan `I` labels, and token probabilities below 0.8 require
clarification. This threshold is a conservative heuristic, not a calibrated
confidence guarantee. Filler tokens cannot silently swallow known facet words.

Explicit guards reject negation, OR expressions, subjective pricing, and currency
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

`model.downloadBytes` is the raw manifest plus weights size (59,742 bytes), not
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
at `models/tiny-filter-v1/cpu-evaluation.json`. The script uses the 50 handwritten
queries excluded from training, compares complete filters and diagnostic codes,
and reports supported coverage, blocked unsupported requests, and wrong accepted
answers separately. It exits nonzero on a wrong accepted answer or an accepted
unsupported request. This is a development validation suite, not a blind test.

Current result: 32/39 supported queries accepted with exact filters, 7 blocked,
11/11 unsupported requests blocked, 0 incorrect accepted answers. Exact filters
and diagnostic codes match in 37/50 cases. The 7 supported rejections are:

- `green boardshorts`
- `shorts up to $80`
- `leggings between $80 and $120`
- `pants for exactly $128`
- `show sold-out black shorts too`
- `size 32 pants`
- `XS women's hoodies`

This narrower coverage is why auto remains rules. Training currently lacks some
price/availability forms and bare-size/short contexts. Expand training coverage
and use additional independent evaluation before changing the default. The
WGSL runtime now shares this decoder and matches CPU/PyTorch parity, with the
actual GPU backend reported. Quantization and benchmarks follow.
