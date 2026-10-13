# Tiny filter model v0.2.0

Archived learned CPU/WebGPU model for the expanded gift/material contract.
`weights.bin` and `manifest.json` are runtime inputs; `parity.json` supplies
PyTorch reference logits. `training-report.json` records source/style/template
separation and token metrics. `cpu-evaluation.json` preserves original-query
coverage; `tag-evaluation.json` evaluates new concepts; `webgpu-evaluation.json`
records the real browser comparison. Reports are not included in model downloads.

The original v0.1.0 model remains in the sibling v1 directory.
See `docs/gift-material-training.md` for semantics, reproduction and limits.
