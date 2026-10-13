# Offline training

The active gift/material model uses the separate v2 corpus and output directory:
`npm run generate:training:v2`, then `npm run train:model:v2`. The v1 reproduction
commands below remain available for baseline comparison. See
`docs/gift-material-training.md` for source-style/template separation and current
runtime validation.

This directory owns dataset composition and PyTorch training. It is separate
from product data, browser modules, public API code, and model artifacts.

With Python 3.12 and Node's native TypeScript support:

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r training/requirements-lock.txt
npm run generate:training
npm run train:model
npm run test:model
```

`requirements.txt` lists direct dependencies; `requirements-lock.txt` records the
complete environment used for the committed run. The trainer uses CPU, fixed
random seeds, deterministic PyTorch operations, and two threads. Reproducibility
is expected on the same software/hardware, not promised across platforms.
Training takes 24 epochs and selects weights by validation macro F1. The test
split is evaluated only after checkpoint selection. Training input hashes are
checked against the dataset manifest before starting. Synthetic dataset files
and PyTorch checkpoints are ignored; portable artifacts and reports are tracked.

The classifier has a 24-wide embedding, two 32-channel width-3 convolutions with
ReLU, then a linear token classifier. Numbers share an embedding; their exact
original values stay with source tokens for decoding. ID 0 is padding, ID 1 is
unknown. Padding is cleared after both convolutions to make real token logits
independent of batch padding width. No softmax is needed for argmax predictions.

`models/tiny-filter-v1/` contains float32 little-endian row-major weights,
tensor shapes/offsets, vocabulary/labels, numerical parity fixtures, and the
training report. The exporter reconstructs all tensors from binary and verifies
identical logits. Tests also compare an independent NumPy convolution reference
and check padding invariance. Export fixtures will be reused by CPU/WGSL runtimes.

Metrics measure token labels and fully correct token sequences, **not structured
filters or search results**. Unknown IDs are supported mechanically, but unseen
language, arbitrary unsupported phrases, negation scope, disjunctions, multiple
same-role filters, and adversarial requests need broader data and evaluation.
The handwritten suite remains untouched and is not part of this training run.

The public API now executes these weights through the TypeScript CPU forward
pass and strict span decoder. `cpu-evaluation.json` records end-to-end coverage
on the handwritten development suite, separately from synthetic training metrics.
The native WGSL/WebGPU runtime also executes these weights and shares the CPU
decoder. See `docs/cpu-parser.md` and `docs/webgpu-parser.md` for validation and
known gaps. The original training report preserves the limitations recorded at
training time; runtime evaluation reports describe the current implementations.
