# Tiny filter model v0.1.0

These are actual learned parameters from local PyTorch training. They are not
yet executed by the browser API.

- `weights.bin`: portable float32 tensor values, no pickle or executable model.
- `manifest.json`: architecture, tensor offsets/shapes, hash, token vocabulary,
  BIO label IDs, and parameter/download sizes.
- `parity.json`: query token IDs and reference logits for runtime verification.
- `training-report.json`: dataset lineage, validation history, checkpoint
  selection, test metrics, environment, and limitations.

Only weights and manifest are runtime inputs. Reports and parity fixtures stay
outside production downloads. Source tokenization uses the shared TypeScript
tokenizer; numeric normalized tokens map to `<number>`, absent vocabulary tokens
map to `<unk>`. Implementations must preserve original tokens for decoding.

Synthetic metrics do not establish real-world parser accuracy. The model predicts
semantic spans; structured filters and diagnostic codes still need a decoder.
See `training/README.md` for reproduction and the next runtime stage.
