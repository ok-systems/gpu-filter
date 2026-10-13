# Current training corpus

`manifest.json` and `samples.json` record the current assistant-generated synthetic
corpus and its provenance. `generated/` holds ignored train/validation/test JSONL
and the tokenizer/label contract. Generate from current catalogue inputs with `npm run generate:training -- --fresh`;
validate reproducibility with `npm run generate:training -- --fresh --verify`.
Without `--fresh`, generation reproduces the historical corpus and requires its
original source hashes.
See [training workflow](../../training/README.md). Frozen query suites are evaluation
artifacts, not labels. Metadata keeps historical version identifiers and hashes.
