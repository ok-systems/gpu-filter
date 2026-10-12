# Tiny filter model v0.1.0

These are actual learned parameters from local PyTorch training. The browser
and public API execute them through explicit CPU or native WGSL/WebGPU backends.

- `weights.bin`: portable float32 tensor values, no pickle or executable model.
- `manifest.json`: architecture, tensor offsets/shapes, hash, token vocabulary,
  BIO label IDs, and parameter/download sizes.
- `parity.json`: query token IDs and reference logits for runtime verification.
- `training-report.json`: dataset lineage, validation history, checkpoint
  selection, test metrics, environment, and limitations.
- `cpu-evaluation.json`: complete-filter coverage and rejection behavior of the
  TypeScript CPU parser on the separate handwritten development suite.
- `webgpu-evaluation.json`: real-browser GPU/CPU/PyTorch parity, adapter/model/
  shader identity, full handwritten API comparisons and lifecycle checks.

Only weights and manifest are runtime inputs. Reports and parity fixtures stay
outside production downloads. Source tokenization uses the shared TypeScript
tokenizer; numeric normalized tokens map to `<number>`, absent vocabulary tokens
map to `<unk>`. Implementations must preserve original tokens for decoding.

Synthetic metrics do not establish real-world parser accuracy. The model predicts
semantic spans; `packages/parser-model` decodes and validates them.
See `training/README.md` for reproduction and `docs/cpu-parser.md` for runtime
behavior, numerical parity, and coverage limitations.
See `docs/webgpu-parser.md` for the WGSL runtime and browser verification.
