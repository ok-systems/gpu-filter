# Current training corpus

`manifest.json` and `samples.json` record the current assistant-generated synthetic
corpus and its provenance. `generated/` holds ignored train/validation/test JSONL
and the tokenizer/label contract. Generate with `npm run generate:training`;
validate reproducibility with `npm run generate:training -- --verify`.
See [training workflow](../../training/README.md). Frozen query suites are evaluation
artifacts, not labels. Metadata keeps historical version identifiers and hashes.
