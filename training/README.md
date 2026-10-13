# Offline training

The current model lives in `models/tiny-filter/`; its immutable export version is
0.6.1. Dataset files live in `data/training/`. Paths and commands have no model
version suffixes; metadata retains versions and hashes for provenance.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r training/requirements-lock.txt
npm run generate:training
npm run train:model
npm run test:model
```

Generation composes catalogue-grounded compact, conversational and list examples,
then adds neutral phrasing/currency, explicit prices and neutral `for` contexts.
The helpers are named by purpose. `lineage.json` preserves intermediate manifests
and reserved hashes needed to reproduce the current corpus without intermediate
dataset directories. Direct execution without `--fresh` reproduces the historical
corpus: every stage is checked against its recorded split hashes, so changed inputs
fail before replacing output.

After refreshing or retagging the catalogue, use `npm run generate:training`.
This generates from current inputs, excludes all currently reserved evaluation hashes
at every stage, and writes a new manifest with the actual source, split and generator
hashes. The npm command includes `--fresh` by default; historical `lineage.json` is unchanged.
Use `npm run generate:training -- --dry-run` to validate without writing, or
`npm run generate:training -- --verify` to reproduce and compare a saved fresh dataset.
For strict historical reproduction, run
`node --max-old-space-size=8192 training/generate.ts --verify` directly.
Use `--output-dir=/path/to/dataset` to generate or verify in a separate directory. Generation never
trains the model or changes frozen benchmark targets.

Source styles use deterministic SHA-256 train/validation/test buckets (80/10/10).
Template families are separately held out. Queries are deduplicated across splits,
materials are balanced, and vocabulary comes only from training queries. Reserved
query hashes in `evaluation-exclusions.json` prevent benchmark text entering training.
Benchmark targets are never read by the generator. The catalogue base generator
uses the shared price value grammar to construct expected money fields; price
augmentation builds its targets directly from amounts and operators. Labels are
segment annotations, never model predictions.

The CPU PyTorch trainer uses fixed seeds, deterministic operations, two threads
and 32 epochs. It selects checkpoints by validation macro F1, then evaluates the
test split. It verifies dataset hashes before training. Reproducibility is expected
on the same environment, not guaranteed across software or hardware changes.

The model has a 24-wide embedding, two width-3 32-channel convolution/ReLU layers,
and a 21-label classifier. Padding is masked after each convolution. Portable
float32 weights, tensor contracts, parity fixtures and reports are tracked;
generated JSONL and the current `training/checkpoints/tiny-filter.pt` are ignored.
Synthetic token/sequence accuracy differs from complete filter accuracy. See
[price grammar](grammar.md), [CPU inference](../docs/cpu-parser.md), and
[WebGPU inference](../docs/webgpu-parser.md).
