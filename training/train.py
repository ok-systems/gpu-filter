"""Train locally on generated data; choose checkpoint by validation, test once."""
import argparse
import copy
import hashlib
import json
import platform
import random
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from model import TokenClassifier

ROOT = Path(__file__).resolve().parents[1]


def numeric_key(value):
    # Generator serializes the keys as well via the shared TypeScript tokenizer contract.
    import re
    return "<number>" if re.fullmatch(r"[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?", value) else value


def encode(rows, contract):
    vocabulary = {value: index for index, value in enumerate(contract["vocabulary"])}
    labels = {value: index for index, value in enumerate(contract["labels"])}
    return [([vocabulary.get(numeric_key(t["normalized"]), 1) for t in row["tokens"]],
             [labels[t["label"]] for t in row["tokens"]]) for row in rows]


def collate(rows):
    length = max(len(ids) for ids, _ in rows)
    ids = torch.zeros((len(rows), length), dtype=torch.long)
    targets = torch.full_like(ids, -100)
    for i, (tokens, labels) in enumerate(rows):
        ids[i, :len(tokens)] = torch.tensor(tokens)
        targets[i, :len(labels)] = torch.tensor(labels)
    return ids, targets


@torch.no_grad()
def evaluate(model, rows, label_count):
    model.eval()
    confusion = torch.zeros((label_count, label_count), dtype=torch.long)
    exact = total = 0
    for ids, targets in DataLoader(rows, batch_size=128, collate_fn=collate):
        predicted = model(ids).argmax(-1)
        mask = targets != -100
        confusion += torch.bincount(targets[mask] * label_count + predicted[mask], minlength=label_count ** 2).reshape(label_count, label_count)
        exact += int(((predicted == targets) | ~mask).all(1).sum())
        total += len(ids)
    correct = confusion.diag().double()
    precision = correct / confusion.sum(0).clamp(min=1)
    recall = correct / confusion.sum(1).clamp(min=1)
    f1 = 2 * precision * recall / (precision + recall).clamp(min=1e-12)
    supported = confusion.sum(1) > 0
    return {"tokenAccuracy": float(correct.sum() / confusion.sum()),
            "sequenceAccuracy": exact / total, "macroF1": float(f1[supported].mean()),
            "perLabelF1": f1.tolist(), "labelSupport": confusion.sum(1).tolist(), "examples": total}


def export_model(model, contract, output, parity_rows, version="0.1.0"):
    output.mkdir(parents=True, exist_ok=True)
    blob = bytearray()
    tensors = []
    restored = {}
    for name, tensor in model.state_dict().items():
        array = tensor.detach().cpu().numpy().astype("<f4")
        offset = len(blob)
        blob.extend(array.tobytes(order="C"))
        tensors.append({"name": name, "shape": list(array.shape), "byteOffset": offset, "byteLength": array.nbytes})
        restored[name] = torch.from_numpy(np.frombuffer(blob[offset:], dtype="<f4").copy().reshape(array.shape))
    replica = TokenClassifier(len(contract["vocabulary"]), len(contract["labels"]))
    replica.load_state_dict(restored)
    replica.eval()
    fixtures = []
    max_error = 0.0
    with torch.no_grad():
        for row, (ids, _) in zip(parity_rows, encode(parity_rows, contract)):
            inputs = torch.tensor([ids])
            logits = model(inputs)
            actual = replica(inputs)
            max_error = max(max_error, float((logits - actual).abs().max()))
            fixtures.append({"query": row["query"], "tokenIds": ids, "logits": logits[0].tolist(), "labelIds": logits[0].argmax(-1).tolist()})
    if max_error != 0:
        raise RuntimeError(f"Export changed logits: {max_error}")
    (output / "weights.bin").write_bytes(blob)
    manifest = {"formatVersion": 1, "id": "tiny-filter", "version": version,
                "architecture": {"type": "embedding-conv1d-relu-conv1d-relu-linear", "embeddingWidth": 24,
                                 "hiddenWidth": 32, "kernelSize": 3, "padding": 1,
                                 "paddingMaskAfterEachConv": True, "convConvention": "cross-correlation",
                                 "tensorLayout": "row-major; conv weights [out,in,kernel]"},
                "dtype": "float32", "byteOrder": "little-endian", "parameters": sum(p.numel() for p in model.parameters()),
                "weightsBytes": len(blob), "weightsSha256": hashlib.sha256(blob).hexdigest(),
                "contract": contract, "tensors": tensors, "exportParityMaxAbsoluteError": max_error}
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (output / "parity.json").write_text(json.dumps(fixtures, indent=2) + "\n")
    return manifest


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=24)
    parser.add_argument("--dataset-dir", type=Path, default=ROOT / "data/training")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "models/tiny-filter-v1")
    parser.add_argument("--version", default="0.1.0")
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("epochs must be positive")
    seed = 20261013 if args.version == "0.2.0" else 20261012
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    torch.set_num_threads(2)
    torch.use_deterministic_algorithms(True)
    data_path = args.dataset_dir / "generated"
    contract = json.loads((data_path / "contract.json").read_text())
    dataset_manifest = json.loads((args.dataset_dir / "manifest.json").read_text())
    raw = {}
    for split in ("train", "validation", "test"):
        content = (data_path / f"{split}.jsonl").read_bytes()
        if hashlib.sha256(content).hexdigest() != dataset_manifest["splits"][split]["sha256"]:
            raise RuntimeError(f"Dataset hash mismatch: {split}")
        raw[split] = [json.loads(line) for line in content.splitlines()]
    keys = [set(row["query"].lower().replace("’", "'") for row in raw[split]) for split in raw]
    if any(keys[a] & keys[b] for a in range(3) for b in range(a + 1, 3)):
        raise RuntimeError("Queries overlap across splits")
    if dataset_manifest.get("version") == 2:
        styles = [set(row["styleId"] for row in raw[split]) for split in raw]
        if any(styles[a] & styles[b] for a in range(3) for b in range(a + 1, 3)):
            raise RuntimeError("Styles overlap across splits")
    datasets = {split: encode(rows, contract) for split, rows in raw.items()}
    model = TokenClassifier(len(contract["vocabulary"]), len(contract["labels"]))
    optimizer = torch.optim.Adam(model.parameters(), lr=.003)
    loader = DataLoader(datasets["train"], batch_size=128, shuffle=True, collate_fn=collate,
                        generator=torch.Generator().manual_seed(seed))
    best_score = -1
    best_epoch = 0
    best_state = None
    history = []
    for epoch in range(1, args.epochs + 1):
        model.train()
        losses = []
        for ids, targets in loader:
            optimizer.zero_grad()
            logits = model(ids)
            loss = torch.nn.functional.cross_entropy(logits.reshape(-1, len(contract["labels"])), targets.reshape(-1))
            loss.backward()
            optimizer.step()
            losses.append(float(loss.detach()))
        metrics = evaluate(model, datasets["validation"], len(contract["labels"]))
        history.append({"epoch": epoch, "loss": sum(losses) / len(losses), "validation": metrics})
        print(f"Epoch {epoch:02d}: loss={history[-1]['loss']:.4f}, validation token={metrics['tokenAccuracy']:.4f}, sequence={metrics['sequenceAccuracy']:.4f}", flush=True)
        if metrics["macroF1"] > best_score:
            best_score, best_epoch, best_state = metrics["macroF1"], epoch, copy.deepcopy(model.state_dict())
    model.load_state_dict(best_state)
    model.eval()
    checkpoints = ROOT / "training/checkpoints"
    checkpoints.mkdir(exist_ok=True)
    torch.save(model.state_dict(), checkpoints / f"tiny-filter-{args.version}.pt")
    output = args.output_dir
    exported = export_model(model, contract, output, raw["validation"][:3], args.version)
    report = {"seed": seed, "epochs": args.epochs, "selectedEpoch": best_epoch,
              "selectionMetric": "validation macroF1", "device": "cpu", "python": platform.python_version(),
              "torch": torch.__version__, "numpy": np.__version__, "platform": platform.platform(),
              "parameters": exported["parameters"], "weightsBytes": exported["weightsBytes"],
              "dataset": dataset_manifest, "history": history,
              "validation": evaluate(model, datasets["validation"], len(contract["labels"])),
              "test": evaluate(model, datasets["test"], len(contract["labels"])),
              "limitations": ["Synthetic token-role evaluation only; not end-to-end filter accuracy.",
                              "Synthetic queries with held-out templates; v2 also separates source styles. Not a blind real-user study.",
                              "Unsupported examples cover a small explicit list; arbitrary unseen requests are not validated.",
                              "Runtime validation and end-to-end evaluation are separate from these token-role metrics."]}
    (output / "training-report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({key: report[key] for key in ("selectedEpoch", "parameters", "weightsBytes", "test")}, indent=2))


if __name__ == "__main__":
    main()
