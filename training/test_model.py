"""Numerical tests for padding and the portable exported artifact."""
import hashlib
import json
import unittest
import os
from pathlib import Path
import numpy as np
import torch
from model import TokenClassifier

ROOT = Path(__file__).resolve().parents[1]


class ModelTests(unittest.TestCase):
    def test_padding_does_not_change_real_token_logits(self):
        torch.manual_seed(42)
        model = TokenClassifier(20, 17).eval()
        with torch.no_grad():
            short = model(torch.tensor([[2, 4, 7]]))
            batched = model(torch.tensor([[2, 4, 7, 0, 0], [2, 3, 4, 5, 6]]))
        torch.testing.assert_close(short[0], batched[0, :3], rtol=1e-6, atol=1e-6)

    def test_export_offsets_hash_and_parity(self):
        path = ROOT / os.environ.get("MODEL_DIR", "models/tiny-filter")
        manifest = json.loads((path / "manifest.json").read_text())
        blob = (path / "weights.bin").read_bytes()
        self.assertEqual(hashlib.sha256(blob).hexdigest(), manifest["weightsSha256"])
        self.assertEqual(len(blob), manifest["weightsBytes"])
        model = TokenClassifier(len(manifest["contract"]["vocabulary"]), len(manifest["contract"]["labels"]))
        state = {}
        offset = 0
        for tensor in manifest["tensors"]:
            self.assertEqual(tensor["byteOffset"], offset)
            end = offset + tensor["byteLength"]
            array = np.frombuffer(blob[offset:end], dtype="<f4").copy().reshape(tensor["shape"])
            state[tensor["name"]] = torch.from_numpy(array)
            offset = end
        self.assertEqual(offset, len(blob))
        self.assertEqual(sum(t.numel() for t in state.values()), manifest["parameters"])
        model.load_state_dict(state)
        model.eval()
        with torch.no_grad():
            for fixture in json.loads((path / "parity.json").read_text()):
                logits = model(torch.tensor([fixture["tokenIds"]]))[0]
                torch.testing.assert_close(logits, torch.tensor(fixture["logits"]), rtol=0, atol=0)
                self.assertEqual(logits.argmax(-1).tolist(), fixture["labelIds"])
                # Independent NumPy cross-correlation catches tensor order and activation mistakes.
                x = state["embedding.weight"].numpy()[fixture["tokenIds"]]
                for layer in ("conv1", "conv2"):
                    weights = state[f"{layer}.weight"].numpy()
                    bias = state[f"{layer}.bias"].numpy()
                    padded = np.pad(x, ((1, 1), (0, 0)))
                    x = np.stack([np.maximum(0, bias + np.einsum("oik,ki->o", weights, padded[i:i + 3])) for i in range(len(x))])
                expected = x @ state["classifier.weight"].numpy().T + state["classifier.bias"].numpy()
                # Independent float32 kernels accumulate in different orders.
                # Match the CPU/browser parity tolerance; export round-trip above stays exact.
                np.testing.assert_allclose(logits.numpy(), expected, rtol=1e-5, atol=5e-5)
                np.testing.assert_array_equal(expected.argmax(-1), fixture["labelIds"])


if __name__ == "__main__":
    unittest.main()
